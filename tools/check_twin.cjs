'use strict';

// The published traces and every generated measurement below are synthetic.
// Only independent physical recordings belong in a user's validation file.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context}=require('./check_components.cjs');
const {assert,near,evaluate,sample,robot,E}=require('./simulation/study_fixtures.cjs');
const T=vm.runInContext('DeckTwin',context);

async function main() {
  // The published reference CSV is the original empty-holder experiment.
  const p=await sample('robot-duo',{duo:{cycles:1,scale:.25,leg:{...robot.defaults(),cell:false}}});
  const before=JSON.stringify(E.capture(p));
  const result=await T.run(p,evaluate);
  const {A,B,control}=result;
  assert.equal(JSON.stringify(E.capture(p)),before);
  assert.equal(result.timesMs.length,492);
  assert.equal(result.channels.length,14);
  assert.equal(result.channels.find(c=>c.id==='imu/2').unit,'°/s');
  assert.equal(result.control.afterMs,2315);
  assert.deepEqual([A.summary.calibration,B.summary.feedback,A.summary.released],[100,188,6]);
  near(A.summary.peak,1.1827743276566098);
  near(B.summary.peak,2.536001226090682);
  assert.equal(A.summary.delay,450);
  assert.equal(B.summary.delay,280);
  assert.ok(A.summary.energy<B.summary.energy);
  assert.ok(A.summary.contacts.concat(B.summary.contacts).every(c=>c.start && !c.events.length));
  assert.equal(control.after['imu/2'],1.96);
  assert.equal(A.after['imu/2'],4.97);
  assert.equal(control.after['left-roll/command'],1522);
  assert.equal(A.after['left-roll/command'],1521);
  assert.equal(result.candidate.scale,.5);
  assert.equal(result.record.snapshot.program.source,result.candidate.program.source);
  assert.equal(T.assess(result,null).status,'Physical validation pending');
  assert.deepEqual([result.mass.placements,result.mass.measured,result.mass.overrides],[74,26,0]);
  near(result.mass.modelG,224.95);
  near(result.mass.measuredG,128.59);
  const loaded=await T.run(await sample('robot-duo',{duo:{cycles:1,scale:.25,leg:robot.defaults()}}),evaluate);
  assert.deepEqual([loaded.mass.placements,loaded.mass.measured],[75,27]);
  near(loaded.mass.modelG,269.65);
  near(loaded.mass.measuredG,173.29);
  assert.equal(loaded.control.afterMs,2332);
  assert.notEqual(loaded.control.after['left-roll/command'],loaded.A.after['left-roll/command']);
  const floor={...p.options.terrain,objects:[]};
  T.setup({...p,options:{...p.options,terrain:floor}});
  for (const patch of [{fault:true},{program:{custom:true}},{options:{...p.options,scale:.5}},
    {options:{...p.options,terrain:{...floor,grip:40}}},
    {options:{...p.options,terrain:{...floor,objects:p.options.terrain.objects.slice(1)}}},
    {options:{...p.options,leg:{...p.options.leg,playback:true}}}])
    assert.throws(()=>T.setup({...p,...patch}),/starter/);
  const csv=T.csv(result);
  const file=path.join(__dirname,'../concepts/circuits/duo-simulated.csv');
  const published=csv.replace(/\r/g,'').replace(/-?\d+\.\d+(?:e[+-]?\d+)?/gi,s=>String(+Number(s).toFixed(6)));
  if (process.argv.includes('--write')) fs.writeFileSync(file,published);
  const lines=fs.readFileSync(file,'utf8').trimEnd().split(/\r?\n/);
  const reference=csv.trimEnd().split(/\r?\n/);
  assert.equal(lines.length,985);
  assert.equal(lines[0],reference[0]);
  for (let i=1;i<lines.length;i++) {
    const [label,time,...values]=lines[i].split(',');
    const [gait,ms,...expected]=reference[i].split(',');
    assert.equal(label,gait);
    assert.equal(time,ms);
    assert.equal(values.length,expected.length);
    values.forEach((v,j)=>assert.ok(v && Math.abs(+v-expected[j])<=1e-6,'Reference drift in row '+i));
  }
  await evidence(result);
  console.log('Verified DUO A/B, live feedback, deterministic replay, release and validation evidence.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});

async function evidence(result) {
  const limits=Object.fromEntries(T.metrics.map(({key,unit})=>[key,unit==='ms'?
    {limit:50,uncertainty:10}:{limit:2,uncertainty:.05}]));
  const protocol={limits,minChange:.1,basis:'Test fixture',setup:'Synthetic checks only'};
  const now=Date.now();
  const book=T.register(result,protocol,now);
  const calibration={id:book.id,trials:[]};
  const score=(trials,patch={})=>T.assess(result,{...book,trials,...patch},calibration);
  const header=T.csv().split('\r\n')[0];
  const rows=T.csv(result).trimEnd().split('\r\n').slice(1);
  function trial(name,gait,offset) {
    const data=rows.filter(s=>s.startsWith(gait+',')).map(s=>{
      const [,ms,...v]=s.split(',');
      v[6]=Number(v[6])+offset;
      return [ms,...v].join(',');
    });
    const date=new Date(now-new Date(now).getTimezoneOffset()*60000).toISOString().slice(0,10);
    return {name,gait,saved:now,physical:true,date,notes:'Fixture',text:[header,...data].join('\n')};
  }
  const a=trial('a','A',.02),b=trial('b','B',.03);
  const group=[a,b,trial('c','A',.04),trial('d','B',.05)];
  assert.throws(()=>T.read(T.csv()),/Fill/);
  assert.throws(()=>T.read(T.csv(result)),/500/);
  assert.throws(()=>T.read(a.text.replace('1450,','1451,')),/10 ms/);
  assert.throws(()=>T.read(a.text.replace('ms,','s,')),/template/);
  assert.throws(()=>score([a,{...a,name:'copy'}]),/Duplicate/);
  assert.throws(()=>score([{...a,physical:false}]),/independent/);
  assert.throws(()=>score([{...a,saved:now-1}]),/independent/);
  assert.throws(()=>score([trial('fake','A',0)]),/simulation cannot/);
  assert.throws(()=>score([],{reference:{...result,candidate:null}}),/registration/);
  assert.throws(()=>T.register(result,{...protocol,limits:{...limits,contact:{limit:20,uncertainty:1}}}),/timing/);
  assert.equal(score([a,b]).decision,'Inconclusive');
  const passed=score(group);
  near(passed.margin,.19);
  assert.match(passed.status,/sustained contact/);
  assert.match(passed.decision,/A has lower/);
  assert.equal(score(group,{protocol:{...protocol,minChange:1.2}}).decision,'Inconclusive');
  const overlap=score(group.concat(trial('extra','B',1.25)));
  assert.equal(overlap.decision,'Inconclusive');
  const failed=score(group.concat(trial('bad','A',1.96)));
  assert.equal(failed.status,'Outside registered limits');
  assert.equal(failed.decision,'Inconclusive');
  function change(t,index,value) {
    return {...t,text:t.text.split('\n').map((line,i)=>{
      if (!i) return line;
      const cells=line.split(',');
      cells[index]=value;
      return cells.join(',');
    }).join('\n')};
  }
  const unloaded=score([change(a,10,0)]).trials[0];
  assert.equal(unloaded.errors.contact,'mismatch');
  assert.equal(unloaded.worst.load.id,'normal/0');
  assert.equal(unloaded.worst.load.actual,0);
  assert.equal(unloaded.worst.load.expected,Math.max(...result.A.data['normal/0']));
  assert.equal(unloaded.worst.load.ms,T.times[result.A.data['normal/0'].indexOf(unloaded.worst.load.expected)]);
  assert.equal(score([change(a,3,0),...group.slice(1)]).decision,'Inconclusive');
  const logged=T.read(a.text);
  assert.throws(()=>T.assess(result,{...book,trials:[a]},{id:book.id,trials:[{
    role:'fit',metric:'roll',points:T.times.map((t,i)=>[t,logged.roll[i]])}]}),/calibration data/);
  await storage(structuredClone({...book,trials:group}));
}

async function storage(book) {
  const id='design-'+'a'.repeat(32);
  book.id=book.reference.record.snapshot.circuit.id=id;
  let file=null;
  const fail=code=>{throw Object.assign(Error(code),{code});};
  const db={mkdir:async()=>{},fileSystem:{
    readFile:async()=>file?structuredClone(file):fail('ENOENT'),
    write:async(path,text,opts)=>{
      assert.equal(path,'/user_simulations/'+id+'/validation.json');
      if (opts.exclusive && file) fail('EEXIST');
      if (!opts.exclusive && opts.expectedFile.mtime!==file.mtime) fail('ESTALE');
      file={bytes:new TextEncoder().encode(text),mtime:(file?.mtime||0)+1};
      return {mtime:file.mtime};
    }
  }};
  const a=T.open(db,id),b=T.open(db,id);
  await assert.rejects(a.save(book),/Reload/);
  assert.equal(await a.read(),null);
  await b.read();
  await a.save(book);
  await assert.rejects(b.save(book),/another tab/);
  const saved=await b.read();
  assert.ok(E.same(saved,book));
  assert.match(T.assess(book.reference,saved,{id,trials:[]}).decision,/A has lower/);
  await a.save(book);
  await assert.rejects(b.save(book),/another tab/);
  await assert.rejects(a.save({...book,id:'different'}));
}
