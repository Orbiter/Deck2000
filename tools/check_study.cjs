'use strict';

// Synthetic readings exercise inference and hold-out isolation. They do
// not establish the accuracy of any hardware or supply model.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,E,plan,worker,src}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const {designer,A,rig}=vm.runInContext('({designer:DeckCircuitDesigner,A:DeckStudy,rig:DeckRobotSettings})',context);
const evaluate=async(p,replay,measure)=>(await worker(p,p.program,replay,measure)).frame;
const near=(x,y,tol=1e-8)=>assert.ok(Number.isFinite(x) && Math.abs(x-y)<tol,x+' ≠ '+y);
const axis=(id,min,max,count=3)=>({id,min,max,count});
const capture=(p,now,actions=[])=>E.finish(E.capture(p),{now,actions});
async function setup(id,now=1000,options={},actions=[]) {
  const d=await designer.clone(designer.sources().find(e=>e.id===id));
  designer.check(d);
  const doc=d.circuit,opt={...d.layout.simulation,...options},state=doc.states.at(-1);
  const p=S.plan(doc,D,state,false,opt);
  assert.ok(!p.problem,p.problem);
  return {doc,p,opt,state,current:capture(p,now,actions)};
}
async function replay(id,key,now,opt,actions) {
  const {p,current}=await setup(id,now,opt,actions);
  const out=A.model(p).outputs.get(key);
  assert.ok(out,key);
  const w=await worker(p,null,current.run);
  while (!w.frame.done) await w.send('step');
  const times=[1,21,Math.floor(now/2),now];
  const result=await evaluate(p,current.run,{ids:[out.id],times});
  near(result.series[0].values.at(-1),p.channels.read(key,w.frame));
  return result.series[0].values.at(-1);
}
async function calibration() {
  const {doc,state,p,opt,current}=await setup('simulation-pan-tilt');
  const original=JSON.stringify([doc,p.options,opt]);
  // Generate the transient with the current assembly masses. Keep the
  // independent settled-angle observations fixed across mass revisions.
  const reference=plan(doc,{...opt,drives:[{...p.routing.drives[0],centerUs:1550}]});
  const times=[100,200,500,850];
  const trace=await evaluate(reference,current.run,{times,ids:['pan/angle']});
  const rows=times.map((ms,i)=>ms+','+trace.series[0].values[i].toFixed(4));
  const t={...current,name:'Synthetic A',role:'fit',metric:'pan/angle',label:'Pan',unit:'°',
    points:A.points('ms,value\n'+rows.join('\n'),1000),
    tolerance:.1,volts:4.8,feed:'power',saved:1,notes:'Fixture'};
  const hold={...t,name:'B',role:'check',points:[[300,17.73],[900,-26.68]]};
  const axes=[axis('pan/centerUs',1400,1600,5)];
  const config={goal:'fit',axes};
  await assert.rejects(A.search(p,current,[t],config,async()=>({
    series:[{id:t.metric,unit:t.unit,values:[0,null,0,0]}]
  })),/Missing reading/);
  const calls=[];
  const fit=await A.search(p,current,[hold,t],config,(q,run,m)=>{
    calls.push(m.times.join(','));
    return evaluate(q,run,m);
  });
  assert.equal(fit.best.params[0],1550);
  assert.ok(fit.base.score>40 && fit.best.score<.01);
  assert.ok(fit.passed && fit.checks===1 && fit.viable===1);
  assert.deepEqual(calls.slice(-2),['300,900','300,900']);
  assert.ok(calls.slice(0,-2).every(t=>t==='100,200,500,850'));
  const contradictory={...hold,points:[[300,22.2],[900,-22.2]]};
  const repeat=await A.search(p,current,[t,contradictory],config,evaluate);
  assert.ok(!repeat.passed);
  assert.equal(repeat.best.params[0],1550);
  const fitted=A.apply(opt,p,axes,fit.best.params);
  assert.equal(fitted.drives[0].centerUs,1550);
  assert.equal(fitted.drives.length,1);
  const next=plan(doc,fitted);
  assert.equal(next.routing.drives[1].centerUs,1500);
  assert.equal(JSON.stringify([doc,p.options,opt]),original);
  const calibrated=plan(doc,{...fitted,drives:[{...fitted.drives[0],idleMa:5,freeMa:55,stallMa:560}]});
  const currents=A.model(calibrated).fields;
  assert.equal(currents.get('pan/idleMa').value,5);
  assert.ok(!currents.has('tilt/idleMa'));
  const second=plan(doc,{...fitted,drives:[{...fitted.drives[0],payloadG:50}]});
  const loaded={...hold,...capture(second,1000),points:[[300,17.7]]};
  let checkLoad=0;
  await A.search(p,current,[t,loaded],config,(q,run,m)=>{
    if (m.times[0]===300) {assert.equal(q.routing.drives[0].payloadG,50);checkLoad++;}
    return evaluate(q,run,m);
  });
  assert.equal(checkLoad,2);
  const pair=await A.search(p,current,[t],{...config,axes:[...axes,axis('pan/gain',10,12,2)]},evaluate);
  assert.equal(pair.rows.length,11);
  const range=await A.search(p,current,[{...t,tolerance:100}],config,evaluate);
  assert.equal(range.viable,5);
  assert.deepEqual([...range.spans[0]],[1400,1600]);
  for (const data of ['ms,value','','1','1,0\n1,1','4,0\n3,1','2,NaN','-1,3','3,','1.2,0','1001,2','4,1,1','0,Infinity'])
    assert.throws(()=>A.points(data,1000));
  for (const bad of [{volts:-1},{role:'verify'},{name:''},{tolerance:0},{points:[[10,Infinity]]}])
    assert.throws(()=>A.trial({...t,...bad},doc.id));
  const other=structuredClone(t);
  other.snapshot.program.source+=' ';
  await assert.rejects(A.search(p,current,[other],config,evaluate),/matching/);
  const invalid=structuredClone(t);
  invalid.run.actions=[{ms:30,value:{dc:{lock:'bogus'}}}];
  assert.throws(()=>A.trial(invalid,doc.id));
  for (const bad of [[axis('pan/centerUs',1600,1400)], [axis('__proto__',0,1)], [axes[0],axes[0]],
    [axis('pan/centerUs',1400,1600,15),axis('pan/gain',10,12,15)]])
    await assert.rejects(A.search(p,current,[t],{...config,axes:bad},evaluate));
  await assert.rejects(A.search(p,current,[t],config,async()=>{throw Object.assign(Error('Cancelled'),{name:'AbortError'});}),/Cancelled/);
  const robust=await A.search(p,current,[],{goal:'target',target:-26.7,metric:'pan/angle',robust:true,
    axes:[...axes,axis('pan/payloadG',0,50)]},evaluate);
  assert.equal(robust.best.params[0],1550);
  assert.equal(robust.best.scenarios.length,3);
  assert.ok(robust.best.scenarios.every(s=>Number.isFinite(s.value)));
  const target={goal:'target',target:-26.7,metric:'pan/angle',axes};
  assert.ok(!(await A.search(p,current,[],{...target,margin:1},evaluate)).overlap);
  assert.ok((await A.search(p,current,[],{...target,margin:3},evaluate)).overlap);
  await assert.rejects(A.search(p,current,[],{...target,margin:-1},evaluate),/prediction error/);
  return t;
}
async function controls() {
  const {p,doc,opt,state,current}=await setup('rat01-sprint',500);
  const axes=[axis('program/forward',0,240,4)];
  const cfg={goal:'min',metric:'energy',axes,limit:{metric:'forward',kind:'min',value:25}};
  const result=await A.search(p,current,[],cfg,evaluate);
  assert.match(result.rows.find(row=>row.params[0]===0).reason,/constraint/);
  assert.ok(result.best.scenarios[0].constraint>=25);
  const applied=A.apply(opt,p,axes,result.best.params);
  const q=S.plan(doc,D,state,false,applied);
  assert.ok(q.routing.source.includes('else forward = '+result.best.params[0]+';'));
  const measure=A.model(q).outputs.get('energy');
  near((await evaluate(q,current.run,{ids:[measure.id],times:[500]})).series[0].values[0],result.best.value);
  const custom=await src.build('esp32','/roll.ino',p.routing.source);
  const linked={...p,program:custom};
  assert.ok(!A.model(linked).fields.has(axes[0].id));
  await assert.rejects(A.search(linked,capture(linked,500),[],cfg,evaluate));
  const edited=await src.build('esp32','/roll.ino',p.routing.source.replace('else forward = 165;', 'else forward = 80;'));
  const assigned={...p,program:edited};
  const fixed=await A.search(assigned,capture(assigned,500),[],{
    goal:'max',metric:'forward',axes:[axis('chassis/grip',.6,.8,2)]},evaluate);
  near(fixed.base.value,result.rows.find(r=>r.params[0]===80).scenarios[0].constraint);
  assert.ok(fixed.base.value<result.base.scenarios[0].constraint);
  const bad={...applied,tuning:{forward:'0;'}};
  assert.ok(S.plan(doc,D,state,false,bad).problem);
  const pip=await setup('chick',1050);
  const hops=await A.search(pip.p,pip.current,[],{goal:'min',metric:'forward',axes:[axis('program/nod',-12,12)]},evaluate);
  assert.equal(hops.best.params[0],-12);
  assert.ok(hops.best.value<0 && hops.base.value>0);
  assert.ok(!A.model(pip.p).outputs.has('energy'));
  assert.ok(A.model(pip.p).outputs.has('feed/servo-supply/mwh'));
  const robot=await setup('robot-duo',2200,{leg:rig.defaults()});
  const recorded=structuredClone(robot.current.snapshot);
  recorded.options.leg.playback=true;
  assert.ok(!A.matches(robot.current.snapshot,recorded));
  const torso=A.model(robot.p).fields.get('mass/0');
  assert.match(torso.label,/Torso/);
  const heavier=A.apply(robot.opt,robot.p,[axis('mass/0',torso.min,torso.max)],[torso.value+1]);
  near(plan(robot.doc,heavier).routing.leg.grams[0],torso.value+1);
  await assert.rejects(A.search(robot.p,robot.current,[],{goal:'fit',axes:[axis('scale',0,1)]},evaluate),/gait/);
  const settings=A.apply(robot.opt,robot.p,[axis('scale',0,1),axis('leg/friction',0,1)],[.5,.7]);
  const updated=plan(robot.doc,settings);
  near(updated.routing.scale,.5);near(updated.routing.leg.friction,.7);
  assert.ok(!plan(robot.doc,{...settings,leg:undefined}).routing.leg);
  const power=await setup('simulation-power-pixels',2200);
  const panel={goal:'min',metric:'feed/power/avg',axes:[axis('load/matrix/fullMa',10,60)]};
  const budget=await A.search(power.p,power.current,[],panel,evaluate);
  assert.ok(budget.base.reason.includes('budget') && !budget.best.reason);
  const conf=A.apply(power.opt,power.p,panel.axes,budget.best.params);
  assert.equal(conf.power.loads[0].measured,false);
  assert.equal(conf.power.sources[0].limitMa,200);
}
async function storage(t) {
  const id='design-'+'a'.repeat(32);
  t=structuredClone(t);t.snapshot.circuit.id=id;
  let file=null,n=0;
  const fail=code=>{throw Object.assign(Error(code),{code});};
  const fs={
    readFile:async()=>file?structuredClone(file):fail('ENOENT'),
    write:async(path,text,opts)=>{
      assert.equal(path,'/user_simulations/'+id+'/calibration.json');
      if (opts.exclusive && file) fail('EEXIST');
      if (!opts.exclusive && opts.expectedFile.mtime!==file.mtime) fail('ESTALE');
      file={bytes:new TextEncoder().encode(text),mtime:++n};
      return {mtime:n};
    }
  };
  const db={fileSystem:fs,mkdir:async()=>{}};
  assert.throws(()=>A.open(db,'../'));
  const a=A.open(db,id),b=A.open(db,id);
  const book={...await a.read(),trials:[t],report:'Synthetic run'};
  await b.read();
  await a.save(book);
  await assert.rejects(b.save(book),/another tab/);
  assert.deepEqual(structuredClone(await b.read()),book);
  await a.save({...book,report:'second'});
  await assert.rejects(b.save(book),/another tab/);
  await assert.rejects(a.save({...book,trials:[t,t]}),/different trial name/);
}
(async()=>{
  const t=await calibration();
  await storage(t);
  await controls();
  await replay('robot-duo','imu/0',1900,{leg:rig.defaults()});
  await replay('robot-stride','forward',1300,{},[{ms:350,value:'4'}]);
  await replay('rat01','forward',440,{},[{ms:200,value:{dc:{steer:'L'}}}]);
  await replay('rat01-mini','feed/drive-pack/avg',440);
  await replay('chick','pip/peak',1000);
  console.log('Verified physical trial storage, synthetic fit, isolated validation, constrained and robust optimization, controller settings and replay.');
})().catch(error=>{console.error(error);process.exitCode=1;});
