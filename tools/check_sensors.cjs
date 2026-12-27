'use strict';

// Exercise the shipping templates, planner, blob worker and both language
// runtimes. No files outside the offline site are needed to run a program.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,E,P,B,src,checkPython,template,plan,worker,nano,pico}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const CD=vm.runInContext('DeckCircuitDesigner',context);
const examples=CD.sources().filter(x=>x.template);
async function scene(id,options={}) {
  const data=await CD.clone(examples.find(s=>s.id==='simulation-'+id));
  CD.check(data);
  const p=plan(data.circuit,{...data.layout.simulation,...options});
  assert.ok(!p.problem,p.problem);
  return {p,doc:data.circuit};
}
const sensor=s=>s.environment.sensors[0];
async function until(run,to) {
  while (!run.frame.done && run.frame.now<to) await run.send('step');
  return run.frame;
}
const edit=(run,world)=>run.send('trigger',{world});
const log=s=>s.serial.map(m=>m.text).join(' ');
const input=(board,id,environment)=>plan(template(board,'electronics_'+id),{environment});
async function checkTemplates(board) {
  const isPico=board===pico;
  const ids=['as5600','bh1750_gy302','bmp180_gy68','gy271_qmc5883l','vl53l0x','rain_sensor_yl83',
    'sound_lm393','grove_piezo_vibration','hc_sr04'];
  const values={distance:200,lux:750,north:90,angle:90,pressure:700,temperature:15};
  for (const id of ids) {
    const p=input(board,id,values);
    if (isPico) checkPython(p.routing.source,true);
    const run=await worker(p),frame=await until(run,250);
    const data=sensor(frame);
    assert.ok(data.count && frame.serial.length,id);
    if (id==='as5600') {
      assert.equal(data.value,1024);
      assert.match(log(frame),/Angle deg 90/);
      await edit(run,{magnet:0});
      assert.match(log(await until(run,600)),/Magnet missing/);
    } else if (id==='bh1750_gy302') {
      assert.equal(data.value,750);
      assert.deepEqual(frame.transactions.at(-1).data,[3,132]);
      await edit(run,{lux:42});
      assert.equal(sensor(await until(run,350)).value,750);
      assert.ok(Math.abs(sensor(await until(run,370)).value-42)<.5);
    } else if (id==='bmp180_gy68') {
      assert.match(log(frame),/Temperature C 15.*Pressure hPa 700/);
      const prefix=p.routing.sensors[0].id+'/';
      assert.equal(p.channels.read(prefix+'temperature',frame),15);
      assert.equal(p.channels.read(prefix+'pressure',frame),700);
      const raw=frame.transactions.filter(t=>t.read).slice(-2);
      assert.deepEqual(raw[0].data,[108,250]);
      assert.deepEqual(raw[1].data,[93,47]);
      await edit(run,{temperature:-10,pressure:300});
      assert.match(log(await until(run,610)),/Temperature C -10.*Pressure hPa 299\.99/);
    } else if (id==='gy271_qmc5883l') {
      assert.deepEqual(data.value,[0,35,-20]);
      assert.deepEqual(frame.transactions.at(-1).data.slice(0,6),[0,0,104,16,160,246]);
      await edit(run,{field:240});
      assert.match(log(await until(run,670)),/Overflow/);
      assert.equal(p.channels.read(p.routing.sensors[0].id+'/fieldY',run.frame),null);
    } else if (id==='vl53l0x') {
      assert.equal(data.value,200);
      assert.match(log(frame),/Distance mm 200/);
      assert.deepEqual(frame.transactions.at(-1).data,[0,200]);
      await edit(run,{side:500});
      const missed=await until(run,600);
      assert.match(log(missed),/No return/);
      assert.equal(sensor(missed).value,null);
      assert.equal(p.channels.read(p.routing.sensors[0].id+'/range',missed),null);
    } else if (id==='hc_sr04') {
      const {pin,out,trig}=p.routing.sensors[0];
      const edges=net=>frame.edges.filter(e=>e.net===net);
      const echo=edges(p.routing.gpio[pin]).slice(-2);
      assert.equal(edges(p.routing.gpio[trig]).at(-1).ms,.01);
      assert.equal(edges(out).at(-2).value,5);
      assert.equal(echo[0].value,isPico?2.9375:5);
      const us=Math.round(400000/(331.3+.606*15));
      assert.equal(Math.round((echo[1].ms-echo[0].ms)*1000),us);
      assert.match(log(frame),/cm 20/);
      await edit(run,{distance:500,width:0});
      assert.match(log(await until(run,570)),/no echo/);
    } else {
      const {kind,out}=p.routing.sensors[0];
      const high=kind==='vibration',v=isPico?3.3:5;
      assert.equal(frame.voltage[out],high?0:v);
      await edit(run,{wet:50,noise:50,shake:50});
      const active=await until(run,540);
      assert.equal(active.voltage[out],high?v:0);
      assert.match(log(active),/active (1|True)/);
    }
  }
}

function registerChecks() {
  const {world,chip}=vm.runInContext('({world:DeckEnvironment,chip:DeckI2CInstrument})',context);
  const spec=input(pico,'vl53l0x',{distance:333}).routing;
  const scene=world(spec),events=[];
  const tof=chip(spec.sensors[0],scene,(at,fn)=>events.push(()=>fn(at)));
  function read(reg,n=1) {tof.write([reg],0);return Array.from(tof.read(n,0));}
  assert.deepEqual(read(192),[238]);
  assert.throws(()=>read(254),/Unsupported/);
  assert.throws(()=>tof.write([0,9],0),/Unsupported/);
  tof.write([0,1],0);
  assert.deepEqual(read(19),[0]);
  assert.deepEqual(read(30,2),[255,255]);
  events.shift()();
  assert.equal(scene.snapshot(33000).sensors[0].us,33000);
  assert.deepEqual(read(19),[4]);
  assert.deepEqual(read(30,2),[1,77]);
  tof.write([11,1],33000);
  assert.deepEqual(read(19),[0]);
  assert.equal(events.length,0);
  tof.write([0,2],33000);
  scene.change({distance:700});
  events.shift()();
  assert.deepEqual(read(30,2),[2,188]);
  tof.write([0,0],67000);
  scene.change({distance:900});
  events.shift()();
  assert.deepEqual(read(30,2),[2,188]);
  assert.equal(events.length,0);
}
// Run the actual Arduino examples from the wiring guides in the
// editable component profile. Test values differ from the default scene.
async function guidePrograms() {
  load('lib/wiring');
  const W=vm.runInContext('DeckWiring',context);
  const boards=[nano,'electronics_esp32_s3_devkitc_1','electronics_heltec_wifi_lora_32_v4',
    'electronics_d1_mini_esp8266_usb_c','electronics_d1_mini_lite_esp8285',
    'electronics_nodemcu_lolin_v3','electronics_esp12e_esp8266'];
  const expected={
    as5600:/90\.00 deg  AGC 64/,bh1750_gy302:/500\.00 lx/,bmp180_gy68:/-10\.00 C   700\.00 hPa/,
    gy271_qmc5883l:/XYZ uT  0\.00  35\.00  -20\.00  XY deg  90\.00/,
    mpu6050_gy521_compact:/X Y Z.*0\.00 0\.00 0\.00/,
    hc_sr501:/Ready/,rain_sensor_yl83:/Ready/,sound_lm393:/Ready/,grove_piezo_vibration:/Ready/
  };
  let count=0;
  for (const board of boards) for (const [part,output] of Object.entries(expected)) {
    const id='electronics_'+part;
    const ex=W.profile(id).connect(W.profile(board)).example;
    assert.ok(ex.title.includes('Arduino'));
    assert.equal(await CD.guideSketch(board+'--'+id),ex.code);
    const p=plan(template(board,id),{components:true,environment:{temperature:-10,pressure:700,north:90,angle:90}});
    const run=await worker(p,await src.build(p.mode,'/guide.ino',ex.code));
    const f=await until(run,550);
    assert.match(log(f),output,board+' · '+id+' · '+log(f));
    assert.ok(f.transactions.every(t=>t.ack));
    if (part==='as5600') {
      await edit(run,{angle:180,agc:92});
      assert.match(log(await until(run,760)),/180.00 deg  AGC 92/);
    }
    if (part==='bmp180_gy68') {
      assert.ok(f.serial[0].ms>=36 && f.transactions.some(t=>t.bytes[0]===244 && t.bytes[1]===244));
      await edit(run,{temperature:20,pressure:1013});
      assert.match(log(await until(run,1150)),/20\.00 C   1013\.00 hPa/);
    }
    count++;
  }
  const q=plan(template(boards[3],'electronics_bh1750_gy302'));
  const missing=await src.build(q.mode,'/missing.ino','#include <Adafruit_BMP085.h>\nAdafruit_BMP085 bmp;'+
    'void setup(){Wire.begin();Serial.println(bmp.begin(BMP085_STANDARD));} void loop(){delay(10);}');
  const absent=await until(await worker(q,missing),20);
  assert.equal(absent.serial[0].text,'0');
  assert.equal(absent.transactions.at(-1).ack,false);
  console.log('Verified '+count+' unchanged Arduino sensor sketches, compensated pressure, conversion timing and missing sensor.');
}

async function check() {
  await guidePrograms();
  registerChecks();
  await checkTemplates(nano);
  await checkTemplates(pico);
  console.log('Verified 18 sensor programs, conversion timing, compensation, GPIO polarities, echoes and Pico divider voltage.');
  const pir=await worker(input(pico,'hc_sr501',{warm:1}));
  assert.match(log(await until(pir,550)),/GP6 1/);
  assert.match(log(await until(pir,1150)),/GP6 0/);
  await edit(pir,{side:40});
  assert.equal(sensor(await until(pir,1250)).value,true);
  const invalid=template(pico,'electronics_hc_sr04');
  invalid.instances.find(p=>p.definition==='resistor').parameters.resistanceOhm=470;
  assert.ok(plan(invalid).problem);
  const badPlate=template(nano,'electronics_rain_sensor_yl83');
  badPlate.links=badPlate.links.filter(l=>l.a[0]!=='rain_plate');
  assert.ok(plan(badPlate).problem);
  const crossed=template(nano,'electronics_vl53l0x');
  const contact=crossed.links.flatMap(l=>[l.a,l.b]).find(e=>e[0]==='vl53l0x' && e[1]==='3');
  contact[1]='4';
  assert.ok(plan(crossed).problem);
  assert.ok(input(nano,'vl53l0x',{distance:Infinity}).problem);
  const short=input(nano,'hc_sr04');
  const image=await src.build('nano','/short.ino',short.routing.source.replace('delayMicroseconds(10)','delayMicroseconds(9)'));
  assert.match(log(await until(await worker(short,image),50)),/no echo/);
  const scan=await scene('sonar-scan'),runner=await worker(scan.p);
  assert.equal(sensor(runner.frame).value,1250);
  assert.equal(sensor(await until(runner,650)).value,540);
  assert.equal(sensor(runner.frame).beam.hit,'Wall');
  const encoder=B.create(D,T.get(pico+'--electronics_as5600'));
  const motor=B.add(encoder,D,'motor_sg90'),power=B.add(encoder,D,'power');
  encoder.circuit.instances.find(p=>p.id===power).parameters={voltageV:4.8};
  B.connect(encoder,D,[power,'−'],['controller','8']);
  B.connect(encoder,D,[motor,'PWM'],['controller','9']);
  B.connect(encoder,D,[motor,'+'],[power,'+']);
  B.connect(encoder,D,[motor,'GND'],[power,'−']);
  const id=encoder.circuit.instances.find(p=>p.definition==='electronics_as5600').id;
  const servo=await worker(plan(P.prepare(encoder).circuit,{followers:[{id,servo:motor}]}));
  const measured=await until(servo,500);
  assert.ok(measured.servos[0].angle>20);
  assert.ok(Math.abs(sensor(measured).value*360/4096-measured.servos[0].angle)<.05);
  const gate=await scene('pico-obstacle');
  const test=await worker(gate.p);
  assert.equal(sensor(test.frame).value,undefined);
  await until(test,200);
  assert.equal(test.frame.servos[0].angle,0);
  await edit(test,{distance:160});
  assert.equal(sensor(test.frame).value,500);
  assert.equal(sensor(await until(test,240)).value,160);
  assert.ok((await until(test,400)).servos[0].angle>20);
  await edit(test,{width:0});
  assert.equal(sensor(await until(test,650)).value,null);
  assert.ok(Math.abs(test.frame.servos[0].angle)<1);
  await edit(test,{width:220,sweep:220,scatter:5});
  await until(test,780);
  const stopped=await test.send('stop');
  const snapshot=E.capture(gate.p);
  const project={version:1,kind:'simulation',saved:1,snapshot,run:stopped};
  R.validate(project,gate.doc.id);
  const broken=structuredClone(project);
  broken.run.actions[0].value.world.distance=-10;
  assert.throws(()=>R.validate(broken,gate.doc.id),/input/);
  const repeated=await worker(gate.p,null,stopped);
  const result=await until(repeated,stopped.now);
  for (const key of ['environment','transactions','serial','servos','actions','edges'])
    assert.deepEqual(result[key],stopped[key],key);
  console.log('Verified warm target motion, bad wiring, short triggers, scanned target, automatic servo response and replay.');

  // A conventional Pico bus with independent addresses and a physical
  // sensor looking back (+Y). Rotate the mount to face a target or floor.
  const data=B.create(D,T.get(pico+'--electronics_vl53l0x'));
  const light=B.add(data,D,'electronics_bh1750_gy302');
  for (const k of ['1','2','3','4']) B.connect(data,D,[light,k],['vl53l0x',k]);
  const circuit=P.prepare(data).circuit;
  const assembly={version:1,source:'bench',bindings:[],joints:[],bodies:[
    {id:'vl53l0x',helper:'electronics_vl53l0x',position:[0,-100,100],rotation:[90,0,180]}
  ]};
  const mounted=async()=>until(await worker(plan(circuit,{assembly})),230);
  const rear=await mounted();
  assert.equal(sensor(rear).value,null);
  assert.match(log(rear),/Light lx 500/);
  assembly.bodies[0].rotation=[90,0,0];
  assert.equal(sensor(await mounted()).value,400);
  assembly.bodies[0].rotation=[180,0,0];
  const floor=sensor(await mounted());
  assert.equal(floor.beam.hit,'Floor');
  assert.equal(floor.value,100);
  const extra=B.add(data,D,'electronics_vl53l0x');
  for (const k of ['1','2','3','4']) B.connect(data,D,[extra,k],['vl53l0x',k]);
  assert.match(plan(data.circuit).problem,/Duplicate I²C/);
  console.log('Verified shared I²C, address collisions, mounting direction, floor intersection and sensor offset.');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
