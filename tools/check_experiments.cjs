'use strict';
// Exercise the same offline Blob and message protocol as My Circuits, the
// IDE and the measurement runner. Only the browser transport is replaced.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {resolveObjectURL}=require('node:buffer');
const {Worker:Thread}=require('node:worker_threads');
const {context,S,D,T,R,E,B,src,template,plan,nano,pico}=require('./check_components.cjs');
const study=vm.runInContext('DeckStudy',context);
const json=x=>JSON.parse(JSON.stringify(x));

function conditions() {
  const doc=template(nano,'electronics_hc_sr501');
  const normal=plan(doc),fault=S.plan(doc,D,'run',true);
  const snapshot=E.capture(fault);
  assert.ok(fault.resolved.document.links.length<snapshot.circuit.links.length);
  assert.deepEqual(json(snapshot.circuit),json(doc));
  assert.equal(snapshot.fault,true);
  assert.equal(E.restore(snapshot,normal,{}).problem,'');
  const rebuilt=E.rebuild(json(snapshot));
  assert.ok(!rebuilt.resolved.connected(rebuilt.out,rebuilt.input));
  assert.ok(normal.resolved.connected(normal.out,normal.input));
  const run={now:20,actions:[0,10,10,20]};
  const record=E.finish(snapshot,run);
  run.actions.reverse();
  assert.deepEqual(json(record.run.actions),[0,10,10,20]);
  assert.throws(()=>E.prepare(normal,{replay:record}),/settings changed/);
  assert.throws(()=>E.finish(snapshot,run),/input/);
  assert.throws(()=>E.finish(snapshot,{...run,complete:false}),/Incomplete/);
  assert.throws(()=>E.finish(snapshot,{now:20,actions:Array(4097).fill(10)}),/recording/);
  const bench=B.create(D).circuit;
  const leads=E.capture(plan(bench,{drive:'breadboard/A3',ground:'breadboard/A8'}));
  const restore=E.restore(leads,plan(bench),{});
  assert.equal(restore.problem,'');
  assert.equal(restore.options.drive,'breadboard/A3');
  assert.equal(restore.options.ground,'breadboard/A8');
  const timeline=E.finish(leads,{now:5,actions:[true,null,false].map(value=>({ms:5,value}))});
  assert.ok(!E.same(timeline.run.actions,json(timeline.run.actions).reverse()));
  const duo=B.create(D,T.get('robot-duo')).circuit;
  const leg=vm.runInContext('DeckRobotSettings.defaults()',context);
  const rig=plan(duo,{leg,scale:.5});
  const saved=E.capture(rig);
  const restored=E.restore(saved,plan(duo),{});
  assert.equal(restored.problem,'');
  assert.equal(restored.options.leg.side,'robot');
  assert.equal(restored.options.scale,.5);
  assert.ok(E.matches(E.capture(E.rebuild(saved)),saved));
}

function matching() {
  const doc=template(nano,'motor_sg90'),p=plan(doc),s=E.capture(p);
  const renamed=json(doc);
  renamed.instances[0].label='New display label';
  assert.ok(E.matches(s,E.capture(plan(renamed))));
  assert.equal(E.restore(s,plan(renamed),{}).problem,'');
  renamed.instances[0].parameters={futureSetting:1};
  assert.ok(!E.sameCircuit(doc,renamed));
  assert.ok(Object.isFrozen(s.options.drives[0]) && Object.isFrozen(s.circuit.instances));
  const loaded=plan(doc,{drives:[{...p.options.drives[0],payloadG:15}]});
  const heavier=E.capture(loaded);
  assert.ok(E.compatible(s,heavier));
  assert.ok(!E.matches(s,heavier));
  assert.match(E.restore(heavier,p,{}).problem,/settings changed/);
  assert.match(E.restore({...s,options:{...s.options,futureSetting:true}},p,{}).problem,/settings changed/);
  assert.ok(!E.compatible({...s,behaviorVersion:2},s));
  assert.ok(!E.compatible({...s,fault:true},s));
  const reordered=Object.fromEntries(Object.entries(json(s)).reverse());
  reordered.options=Object.fromEntries(Object.entries(reordered.options).reverse());
  assert.ok(E.matches(reordered,s));
  const record=E.finish(s,{now:20,actions:[{ms:10,value:{serial:'hello'}}]});
  assert.ok(Object.isFrozen(record.run.actions[0].value));
  p.options.drives[0].payloadG=42;
  doc.instances[0].label='Edited';
  assert.equal(s.options.drives[0].payloadG,0);
  assert.notEqual(s.circuit.instances[0].label,'Edited');
  assert.throws(()=>E.prepare(p,{replay:record}),/changed/);
  assert.throws(()=>E.rebuild({...s,controller:'other'}),/Incompatible/);
  assert.throws(()=>E.validate({...record,run:{now:10,actions:[{ms:0,value:{id:'missing',motion:true}}]}},doc.id),/input/);
  const rejectTarget=patch=>assert.throws(()=>E.validate({...record,snapshot:{...s,...patch}},doc.id),/controller program/);
  rejectTarget({controller:'servo'});
  rejectTarget({mode:'esp32'});
  rejectTarget({controller:{id:s.controller}});
  assert.throws(()=>E.validate({...record,snapshot:{...s,state:'not-a-state'}},doc.id),/state/);
}

// Use a real message port and a fresh JS isolate per experiment. The
// bootstrap is fixed test code. Only the shipped worker Blob runs in the
// guest. Project data and edited programs cross the port by structured clone.
async function bootstrap() {
  const {parentPort,workerData}=require('node:worker_threads');
  const vm=require('node:vm');
  const guest=vm.createContext({console,performance,setTimeout,clearTimeout,clearInterval,
    URL,atob,TextDecoder,TextEncoder,WorkerGlobalScope:class {},crypto:require('node:crypto').webcrypto,
    setInterval(){throw Error('Use virtual steps only.');},
    postMessage:data=>parentPort.postMessage(data)});
  guest.self=guest;
  vm.runInContext(await workerData.text(),guest);
  parentPort.on('message',data=>guest.onmessage({data}));
}
let workers=0;
class Worker {
  constructor(url) {
    this.thread=new Thread('('+bootstrap+')()',{eval:true,workerData:resolveObjectURL(url)});
    this.thread.on('message',data=>this.onmessage({data}));
    this.thread.on('error',error=>this.onerror(error));
    this.thread.on('messageerror',error=>this.onmessageerror(error));
    workers++;
  }
  postMessage(value) {this.thread.postMessage(value);}
  terminate() {workers--;this.thread.terminate();}
}
Object.assign(context,{Blob,URL,Worker,setTimeout,clearTimeout});
async function execute(p,replay,inputs=[]) {
  const pool=E.workers(p);
  const {worker,snapshot}=pool.start(p,{step:true,replay});
  pool.close();
  function receive(type,value) {
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No worker reply to '+(type||'start'))),10000);
      worker.onerror=worker.onmessageerror=error=>{clearTimeout(timer);reject(error);};
      worker.onmessage=({data})=>{
        clearTimeout(timer);
        if (data.error) reject(Error(data.error));
        else resolve(data);
      };
      if (type) worker.postMessage({type,value});
    });
  }
  try {
    let frame=await receive();
    for (const value of inputs) frame=await receive('trigger',value);
    while (!frame.done && frame.now<100) frame=await receive('step');
    if (!frame.done) frame=await receive('stop');
    return {frame,record:E.finish(snapshot,frame)};
  } finally {worker.terminate();}
}

async function execution() {
  const doc=template(nano,'motor_sg90'),p=plan(doc);
  p.program=await src.build(p.mode,'/bench.ino',`#include <Servo.h>
Servo motor;
void setup() {
  Serial.begin(115200);
  motor.attach(9);
}
void loop() {
  while (Serial.available()) {
    int key = Serial.read();
    motor.writeMicroseconds(key == 'R' ? 1625 : 1375);
  }
  delay(5);
}`);
  const {record,frame}=await execute(p,null,[{serial:'L'},{serial:'R'}]);
  assert.deepEqual(json(record.run.actions),[{ms:10,value:{serial:'L'}},{ms:10,value:{serial:'R'}}]);
  assert.equal(frame.servos[0].width,1625);
  assert.deepEqual(Object.keys(record.run),['now','actions']);
  assert.deepEqual(Object.keys(record.snapshot.program),['source','revision','path']);
  assert.ok(!('routing' in record.snapshot));
  const saved=json({version:1,kind:'simulation',saved:1,...record});
  R.validate(saved,doc.id);
  saved.run.instructions=['ignore'];
  saved.routing={};
  saved.program={custom:true,source:'ignore'};
  const q=E.rebuild(saved.snapshot,p.program);
  const {message}=E.prepare(q,{step:true,replay:saved});
  assert.equal(message.program,p.program);
  assert.equal(message.routing,q.routing);
  assert.deepEqual(Object.keys(message.replay),['now','actions']);
  const replay=await execute(q,saved);
  assert.deepEqual(replay.frame.servos,frame.servos);
  assert.deepEqual(replay.frame.power,frame.power);
  assert.ok(E.same(record,replay.record));
  for (const change of [{source:'changed'},{path:'/different.ino'},{inputs:'changed'}]) {
    const program={...p.program,...change};
    assert.throws(()=>E.prepare({...p,program},{replay:saved}),/program changed/);
    assert.throws(()=>E.rebuild(saved.snapshot,program),/program changed/);
  }
  const output=study.model(q).outputs.get('servo/angle');
  const measure={ids:[output.id],times:[0,50,100]};
  for (const times of [[],[1,1],[9,2],[-1],[101],[.1]])
    assert.throws(()=>E.prepare(q,{observation:{...measure,times,run:record.run}}),/observation/);
  const runner=study.runner(q);
  try {
    const [a,b]=await Promise.all([runner.evaluate(q,record.run,measure),runner.evaluate(q,record.run,measure)]);
    assert.deepEqual(a,b);
    assert.equal(a.series[0].values.at(-1),frame.servos[0].angle);
    const flipped=await runner.evaluate(q,{now:record.run.now,actions:[...record.run.actions].reverse()},measure);
    assert.ok(flipped.series[0].values.at(-1)*a.series[0].values.at(-1)<0);
    const pending=runner.evaluate(q,record.run,measure);
    runner.close();
    await assert.rejects(pending,/Cancelled/);
    await assert.rejects(runner.evaluate(q,record.run,measure),/Cancelled/);
  } finally {runner.close();}
  assert.equal(workers,0);
}

async function isolatedRuns() {
  // Exercise the same worker boundary with two other execution backends.
  for (const p of [plan(template(nano,'electronics_hc_sr501')),plan(template(pico,'motor_sg90'))]) {
    const {record,frame}=await execute(p);
    const saved=json(record);
    const {frame:again}=await execute(E.rebuild(saved.snapshot),saved);
    assert.deepEqual(frame.power,again.power);
    for (const id of p.channels.outputs.keys())
      assert.equal(p.channels.read(id,frame),p.channels.read(id,again),p.mode+' · '+id);
  }
  assert.equal(workers,0);
}

async function check() {
  conditions();
  matching();
  await execution();
  await isolatedRuns();
  console.log('Verified isolated worker threads, immutable experiments, fault and rig restore, edited firmware, replay, sampled observations and cancellation.');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
