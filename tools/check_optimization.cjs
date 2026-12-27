'use strict';

// Independent analytical checks and full electrical, firmware and body runs.
const {assert,near,capture,evaluate,sample,lab,U,robot,O,S,D,E,src}=require('./simulation/study_fixtures.cjs');
const top='part/resistor/ohm',bottom='part/resistor-2/ohm',tap='voltage/breadboard/A5';
const goal=(id,kind='min',target=null,measure='end')=>({id,measure,kind,target,scale:1,error:null});
const limit=(id,low,high,measure='end')=>({id,measure,low,high,error:null});
function config(p,ids,first,overrides={}) {
  const m=O.model(p);
  return {version:1,seed:42,budget:16,axes:ids.map(id=>O.domain(m.fields.get(id))),
    goals:[first],limits:[],robust:null,...overrides};
}
function variation(p,ids) {
  const m=U.model(p);
  return {method:'corners',seed:42,count:8,axes:ids.map(id=>U.domain(m.fields.get(id)))};
}
async function divider() {
  const p=await sample('divider'),m=O.model(p),record=capture(p,50);
  const c=config(p,[top],goal(tap,'target',2));
  Object.assign(c.axes[0],{low:1000,high:2000,step:250});
  const original=JSON.stringify([p.base.document,p.options,p.routing,record,c]);
  const r=await O.search(p,record,c,evaluate);
  assert.ok(r.exhaustive);
  assert.equal(r.rows.length,5);
  assert.equal(r.replays,5);
  near(r.base.ranges[0].value,2.5);
  near(r.best.values[0],1500);
  near(r.best.score,0);
  assert.equal(r.base.front,false);
  const patch=await O.verify(p,record,c,r.best,undefined,evaluate);
  assert.equal(patch.circuit.instances.find(b=>b.id==='resistor').parameters.resistanceOhm,1500);
  assert.deepEqual(patch.replay.run,record.run);
  assert.equal(JSON.stringify([p.base.document,p.options,p.routing,record,c]),original);
  const fake=structuredClone(r.best);
  fake.builds[0].readings[0]=42;
  await assert.rejects(O.verify(p,record,c,fake,undefined,evaluate),/reproduce/);
  const other=structuredClone(record);
  const part=other.snapshot.circuit.instances.find(p=>p.id==='resistor');
  part.label='Divider input';
  near((await O.search(p,other,c,evaluate)).best.values[0],r.best.values[0]);
  part.parameters.resistanceOhm=1500;
  await assert.rejects(O.search(p,other,c,evaluate),/current circuit/);
  const dual={...c,goals:[c.goals[0],{...goal('resistor/ma'),scale:10}]};
  const trade=await O.search(p,record,dual,evaluate);
  near(trade.best.values[0],1500);
  assert.deepEqual(Array.from(trade.rows.filter(q=>q.front),q=>q.values[0]),[1500,1750,2000]);
  const cap=limit('resistor/ma',null,2,'max');
  const bound=await O.search(p,record,{...c,limits:[cap,limit(tap,1.9,2.2)]},evaluate);
  assert.equal(bound.eligible.length,1);
  assert.equal(bound.best.values[0],1500);
  const impossible=await O.search(p,record,{...c,limits:[{...cap,error:.1},limit(tap,1.9,2.2)]},evaluate);
  assert.equal(impossible.best,undefined);
  assert.ok(impossible.rows.every(row=>row.reason));
  const margin=await O.search(p,record,{...c,goals:[{...c.goals[0],error:.25}]},evaluate);
  assert.ok(margin.overlap);
  const excluded=await O.search(p,record,{...c,axes:[{...c.axes[0],low:1250}],goals:[goal(tap,'max')]},evaluate);
  assert.equal(excluded.base.inBounds,false);
  assert.equal(excluded.best.values[0],1250);
  const two=config(p,[top,bottom],goal(tap,'target',2.5));
  two.axes.forEach(a=>a.step=500);
  const ties=await O.search(p,record,two,evaluate);
  assert.equal(ties.best,ties.base);
  assert.equal(ties.rows.length,9);
  return {p,c,record,m};
}
async function robust({p,c,record,m}) {
  const robust=variation(p,[top,bottom]);
  const cfg={...c,robust};
  const r=await O.search(p,record,cfg,evaluate);
  assert.equal(r.replays,25);
  near(r.best.values[0],1500);
  near(r.best.ranges[0].low,5*950/(1575+950));
  near(r.best.ranges[0].high,5*1050/(1425+1050));
  const patch=await O.verify(p,record,cfg,r.best,undefined,evaluate);
  const applied=patch.circuit.instances.filter(b=>b.definition==='resistor');
  assert.deepEqual(Array.from(applied,b=>b.parameters.resistanceOhm),[1500,1000]);
  const rejected=await O.search(p,record,{...cfg,limits:[limit(tap,1.9,2.1)]},evaluate);
  assert.equal(rejected.best,undefined);
  const table=O.exportRows(r,cfg,m);
  assert.equal(table.length,26);
  assert.ok(table.every(row=>row.length===table[0].length));
  assert.match(lab.csv(table),/1575,950/);
  robust.axes.forEach(a=>a.lot='B');
  const batch=await O.search(p,record,cfg,evaluate);
  near(batch.best.score,0);
  assert.equal(batch.replays,15);
  const sampled=await O.search(p,record,{...cfg,robust:{...robust,method:'sample',count:4}},evaluate);
  near(sampled.best.score,0);
  assert.equal(sampled.replays,25);
}
async function negative({p,c,record,m}) {
  for (const patch of [{budget:129},{seed:-1},{axes:[]},{axes:[...c.axes,...c.axes]},
    {axes:[{...c.axes[0],step:300}]},{axes:[{...c.axes[0],low:-2}]},{axes:[{...c.axes[0],id:'power'}]},
    {goals:[]},{goals:[goal('unknown')]},{goals:[{...goal(tap),scale:0}]},
    {goals:[goal(tap,'target',NaN)]},{limits:[limit(tap,5,1)]},{limits:[limit(tap,null,null)]},
    {budget:128,robust:variation(p,[top,bottom])}]) assert.throws(()=>O.validate({...c,...patch},m));
  async function block(...args) {
    const data=await evaluate(...args);
    const ohm=args[0].routing.resistors[0].ohm;
    if (ohm===1000) data.over=true;
    if (ohm===1250) data.series[0].values[0]=null;
    if (ohm===1500) data.warning='Open lead';
    if (ohm===1750) throw Error('Program stopped.');
    if (ohm===2000) data.partial=true;
    return data;
  }
  const rejected=await O.search(p,record,{...c,goals:[goal(tap,'min',null,'min')]},block);
  assert.equal(rejected.eligible.length,1);
  assert.equal(rejected.best.values[0],2000);
  assert.ok(rejected.best.partial);
  await assert.rejects(O.verify(p,record,c,rejected.rows[2],undefined,evaluate),/eligible/);
  let calls=0;
  await assert.rejects(O.search(p,record,c,(...args)=>{
    if (calls++) throw Object.assign(Error('Cancelled'),{name:'AbortError'});
    return evaluate(...args);
  }),/Cancelled/);
  assert.equal(calls,2);
  const rated=structuredClone(p.base.document);
  rated.instances.find(b=>b.id==='resistor-2').parameters.powerW=.0045;
  const limited=S.plan(rated,D,rated.states[0]);
  const result=await O.search(limited,capture(limited,20),c,evaluate);
  assert.match(result.base.reason,/rating/);
  assert.equal(result.best.values[0],1500);
}

async function adaptive() {
  const p=await sample('rc'),r=capture(p,100),c=config(p,[top,'part/capacitor/farad'],
    goal('capacitor/capacitorV','target',3.5),{budget:28});
  const first=await O.search(p,r,c,evaluate);
  const second=await O.search(p,r,c,evaluate);
  assert.deepEqual(first,second);
  assert.equal(first.rows.length,28);
  assert.ok(first.rows.some(row=>row.stage==='Refine'));
  assert.ok(first.best.score<first.base.score/10);
  assert.equal(new Set(first.rows.map(q=>q.values.join(','))).size,28);
  const patch=await O.verify(p,r,c,first.best,p.options,evaluate);
  const restored=S.plan(patch.circuit,D,p.base.state,false,patch.settings);
  assert.ok(E.matches(patch.replay.snapshot,E.capture(restored)));
  const nano=await sample('nano-rc');
  const source=S.program(nano.mode,nano.routing).source;
  nano.program=await src.build('nano','/bench.ino',source.replace('delay(100)','delay(180)'));
  const n=capture(nano,100);
  const tuning=config(nano,[top],goal('capacitor/capacitorV','target',3.8));
  const result=await O.search(nano,n,tuning,evaluate);
  assert.ok(result.best.index);
  const next=await O.verify(nano,n,tuning,result.best,nano.options,evaluate);
  assert.equal(next.replay.snapshot.program.source,nano.program.source);
  nano.program=await src.build('nano','/bench.ino',source);
  await assert.rejects(O.search(nano,n,tuning,evaluate),/current circuit/);
}
async function robots() {
  const p=await sample('simulation-rover-sprint'),record=capture(p,300);
  const c=config(p,['program/forward'],goal('forward','max'),{budget:8,limits:[limit('energy',null,.14)]});
  const r=await O.search(p,record,c,evaluate);
  assert.ok(r.best.index && r.best.values[0]>165 && r.best.ranges[1].value<=.14);
  assert.ok(r.rows.some(q=>q.reason));
  assert.ok(r.rows.every(q=>Number.isInteger(q.values[0])));
  const patch=await O.verify(p,record,c,r.best,p.options,evaluate);
  assert.equal(patch.settings.tuning.forward,r.best.values[0]);
  assert.notEqual(patch.replay.snapshot.program.source,record.snapshot.program.source);
  assert.ok(E.matches(E.capture(S.plan(p.base.document,D,p.base.state,false,patch.settings)),patch.replay.snapshot));
  assert.ok(!O.model({...p,program:{source:'assigned'}}).fields.has('program/forward'));
  assert.ok(!O.model(p).fields.has('chassis/grip'));
  const robotPlan=await sample('robot-duo',{leg:robot.defaults()});
  const gait=config(robotPlan,['scale'],goal('peakRoll'),{limits:[limit('forward',.1,null)]});
  const run=capture(robotPlan,2200);
  const ranked=await O.search(robotPlan,run,gait,evaluate);
  assert.ok(ranked.exhaustive);
  assert.equal(ranked.rows.length,5);
  assert.ok(ranked.rows.find(r=>r.values[0]===0).reason);
  assert.ok(ranked.best.values[0]>0 && ranked.best.ranges[1].value>=.1);
  const chosen=await O.verify(robotPlan,run,gait,ranked.best,{},evaluate);
  assert.equal(chosen.settings.duo.scale,ranked.best.values[0]);
  assert.ok(E.matches(E.capture(S.plan(robotPlan.base.document,D,robotPlan.base.state,false,chosen.settings)),chosen.replay.snapshot));
  const tilt=await sample('simulation-pan-tilt');
  const pan=config(tilt,['pan/centerUs'],goal('pan/angle','target',14),{budget:8,robust:variation(tilt,['pan/speedDps'])});
  const drive=capture(tilt,450);
  const test=await O.search(tilt,drive,pan,evaluate);
  assert.ok(test.best.score<test.base.score);
  const settings=await O.verify(tilt,drive,pan,test.best,{},evaluate);
  assert.equal(settings.settings.drives.length,1);
  assert.equal(settings.settings.drives[0].centerUs,test.best.values[0]);
  assert.equal(settings.settings.drives[0].speedDps,tilt.options.drives[0].speedDps);
}
async function storage({record,c}) {
  const id='design-'+'a'.repeat(32);
  record=structuredClone(record);
  record.snapshot.circuit.id=id;
  const data={id,record,config:c,version:1};
  let file=null;
  const fail=code=>{throw Object.assign(Error(code),{code});};
  const db={mkdir:async()=>{},fileSystem:{
    readFile:async()=>file?structuredClone(file):fail('ENOENT'),
    write:async(path,text,opts)=>{
      assert.equal(path,'/user_simulations/'+id+'/optimization.json');
      if (opts.exclusive && file) fail('EEXIST');
      if (!opts.exclusive && opts.expectedFile.mtime!==file.mtime) fail('ESTALE');
      file={bytes:new TextEncoder().encode(text),mtime:(file?.mtime||0)+1};
      return {mtime:file.mtime};
    }
  }};
  const a=O.open(db,id),b=O.open(db,id);
  await assert.rejects(a.save(data),/Read/);
  assert.equal(await a.read(),null);
  await b.read();
  await a.save(data);
  await assert.rejects(b.save(data),/Another tab/);
  assert.deepEqual(structuredClone(await b.read()),structuredClone(data));
  await a.save(data);
  await assert.rejects(b.save(data),/Another tab/);
  await assert.rejects(a.save({...data,config:{...c,budget:0}}));
}
(async()=>{
  const example=await divider();
  await robust(example);
  await negative(example);
  await adaptive();
  await robots();
  await storage(example);
  console.log('Verified adaptive and discrete optimization, constraints, Pareto tradeoffs, tolerances, circuit and robot replay, rejection and storage.');
})().catch(error=>{console.error(error);process.exitCode=1;});
