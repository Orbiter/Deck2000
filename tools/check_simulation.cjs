'use strict';
// Exercise the shipped files directly. No compiler, browser or hardware needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {checkInputs,compile} = require('./simulation/build_nano.cjs');
const image = checkInputs();
const context = vm.createContext({structuredClone,TextEncoder,TextDecoder,crypto:require('node:crypto').webcrypto});
const modules=require('../docs/lib/simulation/modules.js');
for (const name of ['lib/workspace/files','lib/circuit','lib/capabilities','lib/board-geometry','lib/circuit-connections','lib/axial-resistor','lib/potentiometer','lib/component-generators','lib/board','circuits/catalog','lib/breadboard-parts','lib/placement','circuits/electronics_hc_sr501',
  'circuits/electronics_mb102_breadboard','circuits/display_max7219_8x8',
  'circuits/robots','circuits/electronics_mpu6050_gy521_compact',
  ...modules.engine]) {
  const file = path.join(__dirname,'../docs',name+'.js');
  vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
}
const {S,motionRun,avr,B,lib,guide} = vm.runInContext(`({
  S:DeckSimulation, motionRun:DeckMotionRun, avr:DeckAvr, B:DeckBoard, lib:DeckCircuitCatalog,
  guide:DeckCircuitDocuments.get('electronics_arduino_nano_v3--electronics_hc_sr501')
})`,context);
async function check() {
const original = JSON.stringify(guide);
const make = ()=>B.create(lib,guide);
const plan = (data,fault=false,state='run')=>S.plan(data.circuit,lib,state,fault);
const ready = plan(make());
assert.ok(!ready.problem,ready.problem);
assert.equal(ready.input,'controller/12');
assert.equal(ready.out,'hc_sr501/OUT');
assert.equal(ready.routing.inputNet,ready.routing.outputNet);

function exercise(test,step=10,program=image) {
  assert.ok(!test.problem,test.problem);
  const run = motionRun(test.routing,program,avr);
  const advance = ms=>{
    while (ms>0) { const delta = Math.min(step,ms); run.advance(delta); ms-=delta; }
  };
  advance(10);
  run.trigger();
  advance(500);
  run.trigger(); // still HIGH, extend the pulse
  advance(999);
  assert.equal(run.snapshot().out,true);
  advance(1);
  assert.equal(run.snapshot().out,false);
  advance(100);
  run.trigger();
  advance(30);
  return structuredClone(run.snapshot());
}

const trace = exercise(ready);
assert.deepEqual(trace.serial.map(line=>line.text),['Ready','Motion','Motion']);
assert.deepEqual(trace.edges.map(e=>e.ms),[10,1510,1610]);
assert.ok(trace.serial[1].ms>=10 && trace.serial[1].ms<20);
for (const step of [1,17,100]) assert.deepEqual(exercise(ready,step),trace);
// Verify that the program's compiled data and code actually drive the monitor.
const changed = structuredClone(image);
changed.sram[0] = 'T'.charCodeAt(0);
assert.equal(exercise(ready,10,changed).serial[0].text,'Teady');
assert.throws(()=>avr({...image,entry:0,flash:[0,0]},()=>false,()=>{}).advance(1),/opcode/);
assert.throws(()=>motionRun(ready.routing,image,avr).advance(101),/time step/);

function floating(test) {
  const open = exercise(test);
  assert.equal(open.input,null);
  assert.deepEqual(open.edges,trace.edges);
  assert.deepEqual(open.serial,[]);
}
const edit = make();
const signal = edit.circuit.links.find(l=>l.b[1]==='OUT');
const saved = JSON.stringify(edit);
floating(plan(edit,true));
assert.equal(JSON.stringify(edit),saved);
B.eraseLink(edit,signal.id);
floating(plan(edit));
assert.equal(JSON.stringify(guide),original);

const routed = make();
B.route(routed,lib,signal.id,['breadboard','A1']);
assert.deepEqual(exercise(plan(routed)),trace);
floating(plan(routed,true));
const jumper = routed.circuit.links.find(l=>l.b[1]==='OUT');
jumper.a[1] = 'E2';
floating(plan(routed));
jumper.a[1] = 'E1';
assert.deepEqual(exercise(plan(JSON.parse(JSON.stringify(routed)))),trace);
routed.circuit.states.push('open');
jumper.states = ['run'];
floating(plan(routed,false,'open'));
assert.deepEqual(exercise(plan(routed)),trace);

// Wire new instances in the opposite direction with no source or bus metadata.
const blank = B.create(lib);
const host = B.add(blank,lib,image.controller), pir = B.add(blank,lib,image.sensor);
const usb = B.add(blank,lib,'usb');
const link = (a,b)=>B.connect(blank,lib,a,b);
link([host,'usb'],[usb,'usb']);
link([pir,'GND'],[host,'4']);
link([pir,'VCC'],[host,'27']);
link([pir,'OUT'],['breadboard','C8']);
link(['breadboard','B8'],[host,'12']);
assert.deepEqual(exercise(plan(blank)),trace);
link([host,'12'],[host,'29']);
assert.match(plan(blank).problem,/overlap/);
for (const pin of ['GND','VCC','usb']) {
  const bad = make();
  B.eraseLink(bad,bad.circuit.links.find(l=>l.b[1]===pin).id);
  assert.match(plan(bad).problem,/USB|power/);
}
const extra = make();
B.add(extra,lib,'motor_sg90');
assert.match(plan(extra).problem,/power and return/);
assert.equal(plan(B.create(lib)).mode,'bench');

// Run the exact blob-worker entry point with a controlled timer.
let tick, last;
const worker = vm.createContext({
  setInterval:fn=>{tick=fn; return 1;},clearInterval:()=>{tick=null;},
  postMessage:msg=>{last=structuredClone(msg);}
});
vm.runInContext(S.workerSource(),worker);
const send = (type,args={})=>worker.onmessage({data:{type,...args}});
await send('start',{routing:ready.routing,step:true});
assert.ok(last.paused && !tick);
await send('trigger');
await send('step');
assert.equal(last.now,20);
assert.equal(last.serial.at(-1).text,'Motion');
await send('resume');
await tick();
assert.equal(last.now,20,'Only one automatic frame in flight');
await send('displayed');
await tick();
assert.equal(last.now,40);
await send('pause');
assert.ok(last.paused && !tick);
await send('stop');
const recorded=last;
await send('start',{routing:ready.routing,replay:recorded,step:false});
await send('displayed');
await tick();
assert.ok(last.done && !tick);
for (const key of ['serial','edges','actions','now']) assert.deepEqual(last[key],recorded[key]);
console.log('Verified Nano sketch execution, simulated time, replay, power checks, open wires and breadboard routing.');

const {network,programs,templates,recordings,experiment} = vm.runInContext(`({
  network:DeckNetwork,programs:DeckNanoPrograms,templates:DeckCircuitDocuments,recordings:DeckRecording,experiment:DeckExperiment
})`,context);
function copy(template) {
  return B.create(lib,templates.get('electronics_arduino_nano_v3--'+template));
}
function start(data,fault=false,ms=10) {
  const p = plan(data,fault);
  assert.ok(!p.problem,p.problem);
  const run = network(p.routing,programs[p.mode],avr);
  run.advance(ms);
  return run;
}
const board = ()=>copy('electronics_mb102_breadboard');
const blink = board(), led = run=>run.snapshot().readings.find(p=>p.led);
const P=vm.runInContext('DeckPlacement',context);
const attached=P.prepare(blink);
assert.equal(led(start(attached)).lit,true);
P.mount(attached,'led','breadboard','C27');
assert.equal(led(start(attached)).lit,false);
P.mount(attached,'led','breadboard','C5');
assert.equal(led(start(attached)).lit,true);
assert.equal(led(start(attached,true)).lit,false);
const pluggedPir=P.prepare(make());
assert.deepEqual(exercise(plan(pluggedPir)),exercise(ready));
P.connect(pluggedPir,['controller','1'],['breadboard','A30'],{});
assert.match(plan(pluggedPir).problem,/outside/);
for (const example of [copy('electronics_mpu6050_gy521_compact'),B.create(lib,templates.get('robot-stride'))]) {
  const routed=plan(P.prepare(example));
  assert.ok(!routed.problem,routed.problem);
  assert.equal(routed.mode,plan(example).mode);
}
for (const chain of [false,true]) {
  const display=P.prepare(copy('display_max7219_8x8'+(chain?'--chain':'')));
  assert.equal(start(display,false,.5).snapshot().pulses,chain?448:224);
}
const lamp = start(blink);
assert.equal(led(lamp).lit,true);
assert.ok(Math.abs(led(lamp).ma-3000/1010)<1e-6);
for (let i=0;i<10;i++) lamp.advance(100);
assert.equal(led(lamp).lit,false);
for (let i=0;i<10;i++) lamp.advance(100);
assert.equal(led(lamp).lit,true);
assert.equal(led(start(blink,true)).lit,false);
const resistor = blink.circuit.instances.find(p=>p.definition==='resistor');
resistor.parameters.resistanceOhm=2000;
assert.ok(Math.abs(led(start(blink)).ma-3000/2010)<1e-6);
const rail=blink.circuit.links.find(l=>l.kind==='rail');
B.eraseLink(blink,rail.id);
assert.equal(led(start(blink)).lit,false,'No automatic rail continuity');
const reversed=board();
for (const link of reversed.circuit.links) if (link.a[0]==='led')
  link.a[1]=link.a[1]==='anode'?'cathode':'anode';
assert.match(start(reversed).snapshot().warning,/reverse/);
const bypass=board();
B.connect(bypass,lib,['resistor','1'],['resistor','2']);
assert.match(plan(bypass).problem,/short/);
bypass.circuit.requirements=[]; // Also check a handmade circuit without guide checks.
assert.throws(()=>start(bypass),/series resistor/);

// Reuse the passive simulation capability with a different physical
// profile. No default contact names or implicit rail continuity carry over.
{
  const {define}=require('./breadboards.cjs');
  const grid=define({columns:9,banks:['KLM','NOP'],leads:['L2','K8']});
  const catalog={...lib,definitions:{...lib.definitions,[B.board]:grid}};
  const data=B.create(catalog);
  for (const [a,b] of [['K2','K5'],['M5','M8']]) {
    const id=B.add(data,catalog,'resistor');
    data.circuit.instances.find(p=>p.id===id).parameters={resistanceOhm:1000};
    B.connect(data,catalog,['breadboard',a],[id,'1']);
    B.connect(data,catalog,['breadboard',b],[id,'2']);
  }
  const custom=S.plan(data.circuit,catalog,'run');
  assert.ok(!custom.problem,custom.problem);
  assert.equal(custom.options.drive,'breadboard/L2');
  assert.equal(custom.options.ground,'breadboard/K8');
  const bench=network(custom.routing,programs[custom.mode],avr);
  bench.advance(10);
  assert.equal(bench.snapshot().voltage[custom.index.get('breadboard/L5')],2.5);
  assert.equal(bench.snapshot().voltage[custom.index.get('breadboard/N5')],undefined);
}
const passive=B.create(lib);
const clip=n=>['breadboard',n];
function branch(a,b) {
  const id=B.add(passive,lib,'resistor');
  passive.circuit.instances.find(p=>p.id===id).parameters={resistanceOhm:1000};
  B.connect(passive,lib,clip(a),[id,'1']);
  B.connect(passive,lib,clip(b),[id,'2']);
}
branch('B1','B2');
branch('C2','C6');
const bench=plan(passive);
const middle=bench.index.get('breadboard/E2');
const run=start(passive);
assert.equal(run.snapshot().voltage[middle],2.5);
assert.equal(run.snapshot().voltage[bench.index.get('breadboard/F2')],undefined);
run.trigger(false);
assert.equal(run.snapshot().voltage[middle],0);
run.trigger(null);
assert.equal(run.snapshot().voltage[middle],0,'Grounded through the lower resistor');
const bare=start(B.create(lib));
bare.trigger(null);
assert.equal(Object.values(bare.snapshot().voltage).filter(v=>v===null).length,1);
B.connect(passive,lib,clip('E1'),clip('E6'));
assert.throws(()=>start(passive),/shorted/);

for (const chain of [false,true]) {
  const data=copy('display_max7219_8x8'+(chain?'--chain':''));
  const check=(test,expected)=>{
    const snapshot=start(test,false,.5).snapshot();
    assert.equal(snapshot.pulses,chain?448:224);
    assert.equal(snapshot.loads,14);
    assert.equal(snapshot.screens.length,chain?2:1);
    for (const [i,screen] of snapshot.screens.entries()) {
      assert.equal(screen.enabled,expected[i]);
      assert.deepEqual([...screen.rows],expected[i]?[129,66,36,24,24,36,66,129]:Array(8).fill(0));
    }
  };
  check(data,[true,true]);
  const clock=data.circuit.links.find(l=>l.a.join('/')==='controller/6' && l.b[1]==='5');
  B.route(data,lib,clock.id,['breadboard','A1']);
  check(data,[true,true]);
  const off=start(data,true,.5).snapshot();
  assert.ok(off.screens.every(display=>display.frames===0 && !display.enabled));
  if (chain) {
    const broken=structuredClone(data);
    B.eraseLink(broken,broken.circuit.links.find(l=>l.a[1]==='8' && l.b[1]==='3').id);
    check(broken,[true,false]);
  }
  B.eraseLink(data,clock.id);
  check(data,[false,false]);
  B.connect(data,lib,['controller','6'],['controller','12']);
  assert.match(plan(data).problem,/Conflicting/);
}
console.log('Verified physical clip and rail continuity, DC drives, LED loads and actual AVR output for both matrix programs.');

// The two API-level sketches use the same commands, clock and blob worker
// as the AVR tests. All expectations below refer to physical contacts.
const {controller,mpu}=vm.runInContext('({controller:DeckController,mpu:DeckMPU6050})',context);
const stride=()=>B.create(lib,templates.get('robot-stride'));
const gyro=()=>copy('electronics_mpu6050_gy521_compact');
function api(p) {
  assert.ok(!p.problem,p.problem);
  assert.match(p.support.runtime,/WebAssembly/);
  const run=controller(p.routing,programs[p.mode],mpu);
  return {
    send:run.trigger,
    after(ms,step=100) {
      while (ms>0) { const delta=Math.min(step,ms); run.advance(delta); ms-=delta; }
      return structuredClone(run.snapshot());
    }
  };
}
const walk=plan(stride());
assert.equal(walk.support.controller,'Classic Nano V3');
assert.equal(walk.support.accuracy,'Estimated SG90 dynamics · 4.8 V reference');
assert.equal(walk.support.connectivity,'Resolved');
assert.equal(walk.support.program,'STRIDE');
assert.equal(walk.index.get('nano/12'),walk.index.get('rear-right-knee/PWM'));
const robot=api(walk);
const atRest=robot.after(40);
assert.match(atRest.serial[0].text,/1 = small cycle/);
assert.deepEqual(atRest.servos.map(s=>s.pin),[2,3,4,5,6,7,8,9]);
for (const [i,s] of atRest.servos.entries()) {
  assert.equal(s.width,1500);
  assert.equal(s.period,20000);
  assert.equal(s.count,2);
  assert.deepEqual(atRest.edges.filter(e=>e.net===s.input && e.ms<40 && e.value===5)
    .map(e=>e.ms),[i*1.5,20+i*1.5]);
}
const widths=s=>s.servos.map(v=>v.width);
// Independent geometric reference. Solve the triangle at the hip and knee
// directly from leg reach, instead of rotating the links as the sketch does.
function referencePose(cycles,ms) {
  const scale=Math.min(1,ms/450,(cycles*1600-ms)/450)*(cycles===1 ? .25 : 1);
  const {PI,acos,atan2,cos,sin,hypot}=Math;
  const degrees=radians=>radians*180/PI;
  const pulses=[];
  for (let leg=0;leg<4;leg++) {
    const sign=leg<2?-1:1, direction=leg%2===0?10:-10;
    const phase=(ms/1600+([1,2].includes(leg) ? .5 : 0))%1;
    const swing=PI*(phase-.6)/.4;
    const y=sign*7+8*scale*(phase<.6?phase/.3-1:cos(swing));
    const z=74-(phase<.6?0:7*scale*sin(swing)**2);
    const reach=hypot(y,z);
    const hip=degrees(acos((45.2**2+reach**2-40**2)/(2*45.2*reach)));
    const knee=degrees(acos((40**2+45.2**2-reach**2)/(2*45.2*40)));
    for (const delta of [degrees(atan2(y,z))+sign*(hip-32.75934),sign*(58.637322+knee-180)])
      pulses.push(Math.max(1250,Math.min(1750,Math.round(1500+direction*delta))));
  }
  return pulses;
}
for (const cycles of [1,4]) {
  const gait=api(walk);
  gait.after(40);
  gait.send(String(cycles));
  for (let ms=0;ms<=cycles*1600;ms+=20)
    assert.deepEqual(widths(gait.after(20)),referencePose(cycles,ms),'STRIDE command '+cycles+' at '+ms+' ms');
}
robot.send('1');
assert.deepEqual(widths(robot.after(20)),Array(8).fill(1500));
assert.deepEqual(widths(robot.after(500)),[1501,1500,1524,1455,1521,1454,1499,1500]);
assert.deepEqual(widths(robot.after(1100)),Array(8).fill(1500));
robot.send('4');
assert.deepEqual(widths(robot.after(520)),[1502,1501,1588,1333,1577,1329,1498,1499]);
assert.ok(robot.after(5700).servos.some(s=>s.width!==1500));
const end=robot.after(200);
assert.deepEqual(widths(end),Array(8).fill(1500));
assert.ok(end.servos.every(s=>s.min>=1250 && s.max<=1750 && s.min<s.max));
robot.send('4');
robot.after(500);
robot.send('x');
assert.deepEqual(widths(robot.after(40)),Array(8).fill(1500));
assert.throws(()=>robot.send('7'),/command/);
function moving(p) {
  const run=api(p);
  run.after(40);
  run.send('4');
  return run.after(520).servos;
}
const commanded=moving(walk);
for (const [i,s] of commanded.entries()) {
  const doc=stride().circuit, before=JSON.stringify(doc);
  const fault=S.plan(doc,lib,'run',true,{failure:s.id});
  assert.equal(fault.support.connectivity,'Open servo input');
  assert.equal(fault.routing.openedPin,i+2);
  const opened=moving(fault);
  assert.equal(opened[i].count,0);
  assert.equal(opened[i].pin,null);
  for (const [j,pulse] of commanded.entries()) if (i!==j) {
    for (const key of ['pin','width','count','min','max','period','rise']) assert.equal(opened[j][key],pulse[key]);
  }
  assert.equal(JSON.stringify(doc),before);
}
const rerouted=stride();
const knee=rerouted.circuit.links.find(l=>l.b.join('/')==='rear-right-knee/PWM');
B.route(rerouted,lib,knee.id,clip('A1'));
assert.equal(moving(plan(rerouted)).at(-1).pin,9);
B.eraseLink(rerouted,knee.id);
assert.equal(moving(plan(rerouted)).at(-1).pin,null);
const short=stride();
B.connect(short,lib,['nano','5'],['nano','12']);
assert.match(plan(short).problem,/bridged|overlap|short/);
const powerLoss=stride();
B.eraseLink(powerLoss,powerLoss.circuit.links.find(l=>l.b.join('/')==='front-left-hip/+').id);
assert.match(plan(powerLoss).problem,/supply/);
assert.match(S.plan(stride().circuit,{...lib,version:2}).problem,/catalog/);

// The device accepts a sample source independent of the clock or controller.
const samples=[];
const chip=mpu(t=>{samples.push(t);return {gyro:[-1,2,500],accel:[0,-1,1]};});
function read(reg,n,t) { chip.write([reg],t); return [...chip.read(n,t)]; }
assert.deepEqual(read(0x75,1,0),[0x68]);
assert.deepEqual(read(0x43,6,0),Array(6).fill(0));
chip.write([0x6b,1],100);
assert.deepEqual(read(0x43,6,240),[255,125,1,6,127,255]);
assert.deepEqual(read(0x3b,6,320),[0,0,192,0,64,0]);
assert.deepEqual(samples,[225]);
chip.write([0x19,1,3,8,8],400);
assert.deepEqual(read(0x3b,6,2500),[0,0,224,0,32,0]);
assert.deepEqual(read(0x43,6,2600),[255,191,0,131,127,238]);
assert.deepEqual(samples,[225,2400]);
chip.write([0x6b,128],3000);
assert.deepEqual(read(0x6b,1,3000),[64]);
assert.throws(()=>chip.write([0x7f,0],4000),/Unsupported/);

const bus=plan(gyro());
assert.equal(bus.routing.address,0x68);
assert.ok(bus.support.devices.includes('MPU6050 registers'));
const mixed=gyro();
const unsupported=B.add(mixed,lib,'electronics_raspberry_pi_pico2');
mixed.circuit.states.push('bench');
mixed.circuit.instances.find(p=>p.id===unsupported).disconnectedIn=['bench'];
assert.ok(plan(mixed).support.missing.includes(unsupported));
assert.equal(plan(mixed,false,'bench').support.state,'bench');
assert.equal(plan(mixed,false,'bench').mode,'imu');
const sensor=api(bus);
sensor.send([1,-2,250]);
assert.equal(sensor.after(100).serial.length,0);
assert.equal(sensor.after(1).serial[0].text,'X Y Z (deg/s)');
const waiting=sensor.after(100);
assert.equal(waiting.reads,0);
assert.equal(bus.channels.read('imu/countsY',waiting),null);
const first=sensor.after(1);
assert.deepEqual(first.transactions.map(t=>[t.register,t.read,t.restart,t.stop,t.ack]),[
  [0x6b,false,false,true,true],[0x1b,false,false,true,true],
  [0x43,false,false,false,true],[0x43,true,true,true,true]
]);
assert.deepEqual(first.transactions.at(-1).bytes,[0,131,254,250,127,238]);
assert.equal(bus.channels.read('imu/gyroY',first),-2);
assert.equal(bus.channels.read('imu/countsY',first),-262);
assert.equal(first.serial.at(-1).text,'1.00 -2.00 250.00');
assert.equal(first.sampled,200580+125);
for (const l of bus.routing.bus) {
  assert.ok(l.connected && l.upstream!==l.downstream);
  const segment=n=>first.edges.filter(e=>e.net===n).map(e=>[e.ms,e.value>0]);
  assert.ok(segment(l.upstream).length>20);
  assert.deepEqual(segment(l.upstream),segment(l.downstream));
  assert.equal(first.voltage[l.upstream],5);
  assert.equal(first.voltage[l.downstream],3.3);
}
sensor.send([-250,3,0]);
assert.equal(sensor.after(101).serial.at(-1).text,'-250.00 3.00 0.00');
assert.throws(()=>sensor.send([Infinity,0,1]),/angular/);
const precise=api(bus);
precise.send([1,-2,250]);
assert.deepEqual(precise.after(202,1),first);
for (const [p,input] of [[walk,'4'],[bus,[-50,50,2]]]) {
  const fine=api(p), coarse=api(p);
  fine.send(input); coarse.send(input);
  assert.deepEqual(fine.after(6500,7),coarse.after(6500,100));
}
function noReply(p) {
  const run=api(p).after(350);
  assert.equal(run.transactions.length,1);
  assert.equal(run.transactions[0].ack,false);
  assert.equal(run.serial[0].text,'Check GY-521 at 0x68');
  assert.ok(run.halted && !run.reads);
}
for (const failure of ['sda','scl','address']) {
  const data=gyro(), before=JSON.stringify(data);
  const p=S.plan(data.circuit,lib,'run',true,{failure});
  assert.equal(p.routing.address,failure==='address'?0x69:0x68);
  noReply(p);
  assert.equal(JSON.stringify(data),before);
}
const alternate=gyro();
const ad0=alternate.circuit.links.find(l=>l.a.join('/')==='mpu6050_gy521_compact/7');
ad0.b=['controller','17'];
noReply(plan(alternate));
B.eraseLink(alternate,ad0.id);
assert.match(plan(alternate).problem,/AD0/);
const through=gyro();
const sda=through.circuit.links.find(l=>l.a.join('/')==='level/LV1');
B.route(through,lib,sda.id,clip('A1'));
assert.equal(api(plan(through)).after(220).reads,1);
B.eraseLink(through,sda.id);
noReply(plan(through));
for (const pin of ['HV1','HV2','LV1','LV2']) {
  const data=gyro();
  const link=data.circuit.links.find(l=>[l.a,l.b].some(p=>p.join('/')==='level/'+pin));
  B.eraseLink(data,link.id);
  noReply(plan(data));
}
const crossed=gyro();
for (const side of ['LV','HV']) {
  for (const l of crossed.circuit.links) for (const pin of [l.a,l.b])
    if (pin[0]==='level' && [side+'1',side+'2'].includes(pin[1])) pin[1]=side+(pin[1].endsWith('1')?2:1);
  if (side==='LV') noReply(plan(crossed));
}
assert.equal(api(plan(crossed)).after(220).reads,1);
const direct=gyro();
B.connect(direct,lib,['level','HV1'],['level','LV1']);
assert.match(plan(direct).problem,/bypass|short/);
const lost=gyro();
B.eraseLink(lost,lost.circuit.links.find(l=>l.b.join('/')==='level/LV').id);
assert.match(plan(lost).problem,/converter/);

for (const [p,value,bad] of [[walk,'4','2'],[bus,[-7,41,23],[0,0,-251]]]) {
  const {mode,routing}=p;
  vm.runInContext(S.workerSource(mode),worker);
  await send('start',{routing,step:true});
  await send('trigger',{value});
  for (let i=0;i<30;i++) await send('step');
  await send('stop');
  const log=last;
  assert.ok(log.done && log.complete && !log.error);
  assert.deepEqual(log.actions,[{ms:10,value}]);
  await send('start',{routing,replay:log,step:false});
  for (let i=0;tick && i<20;i++) { await send('displayed'); await tick(); }
  assert.ok(last.done && !tick);
  for (const k of ['serial','edges','actions','now','servos','transactions','gyro']) assert.deepEqual(last[k],log[k]);
  const id=p.base.document.id;
  const project={version:1,kind:'simulation',saved:1,snapshot:experiment.capture(p),run:log};
  recordings.validate(project,id);
  assert.throws(()=>recordings.validate({...project,run:{...log,actions:[{ms:1,value:bad}]}},id),/input/);
}
console.log('Verified STRIDE commands, eight routed PWM inputs, GY-521 samples, level shifting, I²C faults and worker replay.');

// Exercise edited source through exactly the worker string used over file://.
const sources=vm.runInContext('DeckSources',context);
async function sketch(data,source,steps=1,input) {
  const {mode,routing,problem}=plan(data);
  assert.ok(!problem,problem);
  const program=await sources.build(mode,'/program.ino',source??programs[mode].source);
  vm.runInContext(S.workerSource(mode,true),worker);
  await send('start',{routing,program,step:true});
  if (input!==undefined) await send('trigger',{value:input});
  for (let i=1;i<steps && !last.error && !last.done;i++) await send('step');
  assert.ok(!last.error,last.error);
  return last;
}
const source=programs.blink.source;
for (const ms of [1000,200]) {
  const result=await sketch(board(),source.replaceAll('1000',String(ms))
    .replace('delay('+ms+')','Serial.println(millis()); delay('+ms+')'),200);
  assert.deepEqual(result.serial.map(v=>v.ms),Array.from({length:1+1000/ms},(_,i)=>i*2*ms));
  assert.equal(result.serial.at(-1).text,'2000');
  const net=plan(board()).routing.gpio[9];
  assert.deepEqual(result.edges.filter(e=>e.net===net && e.ms>0).map(e=>e.ms),
    Array.from({length:2000/ms},(_,i)=>(i+1)*ms));
  assert.equal(result.readings.find(r=>r.led).lit,true);
}
assert.deepEqual((await sketch(make(),programs.motion.source.replace('Motion','Detected'),10,true)).serial.map(v=>v.text),['Ready','Detected']);
for (const name of ['matrix','chain']) {
  const result=await sketch(copy('display_max7219_8x8'+(name==='chain'?'--chain':'')),null,50);
  assert.equal(result.pulses,name==='chain'?448:224);
  assert.ok(result.screens.every(s=>s.enabled));
  for (const screen of result.screens) assert.deepEqual(screen.rows,[129,66,36,24,24,36,66,129]);
}
const measured=await sketch(gyro(),null,32,[1,-2,250]);
assert.match(measured.serial.at(-1).text,/1\.00.*-2\.00.*250\.00/);
assert.ok(measured.reads>=1);
const silent=await sketch(gyro(),`#include <Wire.h>
void setup(){Wire.begin(); Wire.beginTransmission(0x68); Wire.endTransmission();
  Wire.beginTransmission(0x68); Wire.write(0x75); Wire.endTransmission(false);
  Wire.requestFrom(0x68,1);}
void loop(){delay(10);}`);
assert.equal(silent.reads,1);
assert.deepEqual(silent.serial,[]);
assert.equal(silent.transactions[0].register,undefined);
assert.deepEqual(silent.transactions.at(-1).bytes,[0x68]);
await assert.rejects(sketch(gyro(),'void setup(){Wire.requestFrom(0x68,1);} void loop(){}'),/Wire.begin/);
const movement=await sketch(stride(),null,55,'1');
// Only the first pulse starts at the frame boundary. Each subsequent
// channel starts after its predecessors' varying pulse lengths.
assert.equal(movement.servos[0].period,20000);
assert.ok(movement.servos.every(s=>Math.abs(s.period-20000)<100 && s.count>20));
assert.ok(movement.servos.some(s=>s.width!==1500));
const helper=await sketch(board(),`int doubleIt(int v) { delay(10); return v*2; }
void setup(){ Serial.begin(115200); }
void loop(){ static int index=0; int a[2]={5,7}; Serial.println(doubleIt(a[index%2])); index++; }`,3);
assert.deepEqual(helper.serial.map(v=>v.text),['10','14','10']);
for (const [bad,match] of [
  ['void setup(){}',/void loop/],['#include <SD.h>',/Line 1/],
  [source.replace('1000','typo'),/Line 11.*typo/],[source.replace('delay(1000);','delay(1000)'),/Expected ;/],
  [source.replace('delay','unknown'),/Unknown function/],[source.replace('ledPin, HIGH','13, HIGH'),/outside/]
]) await assert.rejects(sources.build('blink','/test.ino',bad),match);
await assert.rejects(sketch(board(),'void setup(){} void loop(){while(true){}}'),/did not yield/);
await assert.rejects(sketch(board(),'void setup(){} void loop(){int a[2]; a[2]=3;}'),/out of bounds/);
await assert.rejects(sources.build('blink','/duo.py',source),/ino/);
assert.ok(!sources.valid('/demo/../bad.ino','blink'));
const changedSketch=await sources.build('blink','/test.ino',source.replaceAll('1000','200'));
assert.notEqual(changedSketch.inputs,await sources.revision('blink','/test.ino',source));
assert.equal(experiment.capture({...plan(board()),program:changedSketch}).program.revision,changedSketch.inputs);
console.log('Verified edited Blink at 1000 and 200 ms, motion, both matrices, STRIDE, IMU, serial output, diagnostics and loop limits.');

// Optional contributor check. Compare the same two source files with AVR
// GCC using the standalone output runtime and the browser compiler.
if (process.argv.includes('--native')) {
  for (const ms of [1000,200]) {
    const text=source.replaceAll('1000',String(ms));
    const native=compile('blink',text);
    const edited=await sources.build('blink','/Blink.ino',text);
    const edges=(cpu,program)=>{
      const times=[];
      let previous=false;
      const guest=cpu(program,()=>false,()=>{},(cycle,pin,value)=>{
        if (pin===9 && value!==previous) times.push(cycle/16000);
        previous=value;
      });
      for (let t=1;t<=21;t++) guest.advance(t*1600000);
      return times;
    };
    const exact=edges(avr,native), modeled=edges(context.DeckSketchCPU,edited);
    assert.equal(modeled.length,1+2000/ms);
    assert.equal(exact.length,modeled.length);
    const delta=Math.max(...modeled.map((t,i)=>Math.abs(t-exact[i])));
    assert.ok(delta<.2);
    console.log('Blink '+ms+' ms · maximum D9 difference from the standalone AVR build '+delta.toFixed(3)+' ms over 2.1 s.');
  }
}
async function sourceTest() {
  const id='design-'+'c'.repeat(32);
  const {database}=require('./check_infrastructure.cjs');
  Object.assign(context,{EventTarget,Uint8Array,Blob,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../docs/lib/workspace/vfs.js'),'utf8'),context);
  const vfs=new context.VirtualFileSystem(database());
  const one=sources.open(vfs,id,plan(board())), two=sources.open(vfs,id,plan(board()));
  assert.equal(await one.read(),'');
  const first=await one.copy();
  assert.equal(await one.source(first),source);
  assert.equal(await two.read(),first);
  const second=await one.copy();
  assert.notEqual(first,second);
  assert.deepEqual([...await one.files()],[first,second].sort());
  await assert.rejects(two.assign(''),/changed elsewhere/);
  const incompatible=sources.open(vfs,id,walk);
  await assert.rejects(incompatible.read(),/does not match/);
  await assert.rejects(one.assign('/test.py'),/ino/);
  await vfs.fileSystem.rm(second);
  await assert.rejects(one.source(second),/missing/);
  await one.assign('');
  assert.equal(await two.read(),'');
  console.log('Verified source copies, assignment changes, conflicts, mismatched profiles and missing files.');
}
await sourceTest();

async function recordingTest() {
  const id='design-'+'a'.repeat(32);
  const data=board();
  data.circuit.id=id;
  const snapshot=experiment.capture(plan(data));
  let file;
  const vfs={mkdir:async()=>{},fileSystem:{
    async readFile() {
      if (!file) throw Object.assign(Error(),{code:'ENOENT'});
      return file;
    },
    async write(path,text,options) {
      assert.equal(path,'/user_simulations/'+id+'/project.json');
      if (file) assert.equal(options.expectedFile.mtime,file.mtime,'stale write');
      else assert.equal(options.exclusive,true);
      file={bytes:new TextEncoder().encode(text),mtime:(file?.mtime||0)+1};
      return {mtime:file.mtime};
    }
  }};
  const one=recordings.open(vfs,id), two=recordings.open(vfs,id);
  assert.equal(await one.read(),null);
  const run={now:20,actions:[]};
  const record=experiment.finish(snapshot,run);
  const saved=await one.save(record);
  assert.equal(JSON.stringify(await two.read()),JSON.stringify(saved));
  await one.save(record);
  await assert.rejects(two.save(record),/stale write/);
  file={bytes:new TextEncoder().encode('{}'),mtime:3};
  await assert.rejects(two.read(),/Invalid simulation/);
  await assert.rejects(two.save(record),/unavailable/);
  file=null;
  assert.equal(await two.read(),null);
  await two.save(record);
  assert.equal((await one.read()).run.now,20);
  assert.throws(()=>recordings.validate({...saved,run:{now:10,actions:[20]}},id),/input/);
  assert.throws(()=>recordings.open(vfs,'../elsewhere'),/ID/);
  console.log('Verified run storage, replay data validation and stale write protection.');
}
await recordingTest();
}
check().catch(error=>{console.error(error);process.exitCode=1;});
