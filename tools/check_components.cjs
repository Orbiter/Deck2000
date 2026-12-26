'use strict';
// Run the offline component planner, generated Arduino / Python programs and
// the exact blob-worker entry point without a browser or development server.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const crypto=require('node:crypto').webcrypto;
const context=vm.createContext({structuredClone,crypto,TextEncoder,TextDecoder,console});
function load(name) {
  const file=path.resolve(__dirname,'../docs',name+'.js');
  vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
}
for (const name of ['lib/pages','lib/three.min','lib/assembly','lib/mechanics','lib/catalog','parts/catalog','components/catalog','models/catalog','lib/circuit','lib/board','circuits/catalog','lib/breadboard-parts','lib/placement',
  ...['nano-program','avr','breadboard','network','esp32','power','interface-plan','peripherals','interface-programs','behaviors','environment','sensors','sensor-programs','mobile','dc-plan','dc-programs','drivetrain','components','shapes','servos','runtime','mechanism','duo-leg','leg','robot','duo-plan','duo-program',
    'vendor/micropython','mpu6050','controller','engine','recording','sketch','source'].map(s=>'lib/simulation/'+s)]) load(name);
const {S,B,D,T,P,M,R,src,models,pages}=vm.runInContext('({S:DeckSimulation,B:DeckBoard,D:DeckCircuitCatalog,'+
  'T:DeckCircuitDocuments,P:DeckPlacement,M:DeckMechanism,R:DeckRecording,src:DeckSources,models:modelCatalog,pages:DeckPages.entries})',context);
const nano='electronics_arduino_nano_v3',pico='electronics_raspberry_pi_pico2',imu='electronics_mpu6050_gy521_compact';
for (const bundle of new Set(Object.values(D.entries).map(item=>item.bundle))) load('circuits/'+bundle);
const template=(board,device)=>P.prepare(B.create(D,T.get(board+'--'+device))).circuit;
const plan=(doc,options={})=>S.plan(doc,D,doc.states[0],false,options);
async function worker(p,program,replay,measure) {
  assert.ok(!p.problem,p.problem);
  let frame;
  const w=vm.createContext({URL,atob,TextDecoder,TextEncoder,console,performance,
    WorkerGlobalScope:class {},crypto,setTimeout,clearTimeout,setInterval,clearInterval,
    postMessage:msg=>{frame=structuredClone(msg);}});
  w.self=w;
  vm.runInContext(S.workerSource(p.mode,!!program),w);
  async function send(type,value) {
    await w.onmessage({data:structuredClone({type,value,...(type==='start'?{routing:p.routing,step:true,program,replay,measure}:{})})});
    if (frame.error) throw Error(frame.error);
    return frame;
  }
  await send('start');
  return {send,get frame(){return frame;}};
}

function mixed() {
  const data=B.create(D);
  const add=(id,definition,parameters)=>data.circuit.instances.push({id,definition,...(parameters?{parameters}:{})});
  const wire=(a,b)=>B.connect(data,D,a.split('/'),b.split('/'));
  add('host',nano);add('pc','usb');wire('host/usb','pc/usb');
  add('battery','power',{voltageV:4.8});wire('battery/−','host/29');
  for (const [id,pin] of [['pan','7'],['tilt','8']]) {
    add(id,'motor_sg90');wire(id+'/+','battery/+');wire(id+'/GND','host/4');
    wire(id+'/PWM','breadboard/A'+pin);wire('breadboard/E'+pin,'host/'+pin);
  }
  add('light','led');add('limiter','resistor',{resistanceOhm:1000});
  wire('host/13','limiter/1');wire('limiter/2','light/anode');wire('light/cathode','host/4');
  add('motion','electronics_hc_sr501');
  wire('motion/VCC','host/27');wire('motion/GND','host/4');wire('motion/OUT','host/9');
  add('level','level');wire('level/LV','host/17');wire('level/HV','host/27');wire('level/GND','host/4');
  wire('level/HV1','host/23');wire('level/HV2','host/24');
  for (const id of ['left','right']) {
    add(id,imu);wire(id+'/1','host/27');wire(id+'/2','host/4');
    wire(id+'/7',id==='left'?'host/4':'host/17');wire(id+'/4','level/LV1');wire(id+'/3','level/LV2');
  }
  return data.circuit;
}

async function check() {
  const advance=async (test,ms)=>{
    while (test.frame.now<ms) await test.send('step');
    return test.frame;
  };
  const doc=mixed(),before=JSON.stringify(doc),p=plan(doc);
  assert.ok(!p.problem,p.problem);
  assert.equal(p.mode,'nano');
  assert.deepEqual(Array.from(p.routing.servos,s=>s.pin),[4,5]);
  assert.deepEqual(Array.from(p.routing.imus,s=>s.address),[104,105]);
  assert.match(p.routing.source,/motor4.attach\(4\)/);
  assert.match(p.routing.source,/pinMode\(6, INPUT\)/);
  const image=await src.build('nano','/mixed.ino',p.routing.source.replace('1250 + 500 * high','1100 + 500 * high'));
  const run=await worker(p,image);
  // The initial neutral frame starts while setup is still configuring the IMUs.
  assert.deepEqual(run.frame.servos.map(s=>s.width),[1500,1500]);
  await run.send('step');
  await run.send('step');
  assert.deepEqual(run.frame.servos.map(s=>s.width),[1600,1750]);
  assert.ok(run.frame.readings[0].lit);
  assert.equal(run.frame.transactions.length,6);
  await run.send('trigger',{id:'left',gyro:[1,0,0]});
  await run.send('trigger',{id:'right',gyro:[2,0,0]});
  await run.send('trigger',{id:'motion',motion:true});
  for (let i=0;i<50;i++) await run.send('step');
  assert.equal(run.frame.now,530);
  assert.deepEqual(run.frame.servos.map(s=>s.period),[20000,20000]);
  assert.equal(run.frame.readings[0].lit,false);
  assert.ok(run.frame.serial.some(e=>e.text==='D6 1'));
  const values=run.frame.transactions.filter(e=>e.read).slice(-2);
  assert.deepEqual(values.map(t=>[t.id,t.data]),[['left',[0,131]],['right',[1,6]]]);
  const stopped=await run.send('stop');
  p.program=image;
  const snapshot=R.inputs(doc,'run',p,false);
  R.validate({version:1,kind:'simulation',saved:1,snapshot,run:stopped},doc.id);
  const replay=await worker(p,image,stopped);
  while (!replay.frame.done) await replay.send('step');
  for (const key of ['serial','servos','transactions','edges','actions']) assert.deepEqual(replay.frame[key],stopped[key],key);
  assert.equal(JSON.stringify(doc),before);
  const fault=(id,no,to)=>{
    const bad=structuredClone(doc);
    bad.links.find(l=>l.a.join('/')===id+'/'+no).b=to.split('/');
    return plan(bad).problem;
  };
  assert.match(fault('right',7,'host/4'),/Duplicate I²C address/);
  assert.match(fault('right',4,'level/LV2'),/SDA/);
  assert.match(fault('tilt','+','host/27'),/power/);
  assert.match(fault('pan','PWM','host/4'),/GPIO/);
  const badProgram=await src.build('nano','/bad.ino','void setup(){ pinMode(6, OUTPUT); } void loop(){}');
  await assert.rejects(worker(p,badProgram),/sensor output/);
  console.log('Mixed circuit · remapped PWM, PIR, LED, two independent IMUs, negative checks and deterministic replay.');

  for (const [board,pin,mode] of [[nano,9,'nano'],[pico,6,'pico']]) {
    const single=plan(template(board,'motor_sg90'));
    assert.equal(single.mode,mode);
    const test=await worker(single);
    assert.equal(test.frame.servos[0].pin,pin);
    assert.equal(test.frame.servos[0].width,1750);
    for (let i=0;i<52;i++) await test.send('step');
    assert.equal(test.frame.servos[0].width,1250);
    await advance(test,550);
    assert.ok(test.frame.servos[0].angle>0 && test.frame.servos[0].target<0);
    const detach=mode==='nano'?
      '#include <Servo.h>\nServo drive;\nvoid setup(){drive.attach(9);drive.writeMicroseconds(1750);delay(120);drive.detach();}\nvoid loop(){delay(100);}':
      'from machine import Pin, PWM\nfrom time import sleep_ms\ndef run():\n    drive = PWM(Pin(6), freq=50, duty_ns=1750000)\n    sleep_ms(120)\n    drive.deinit()\n    sleep_ms(200)\n';
    if (mode==='pico') src.checkDuo(detach,true);
    const release=await worker(single,mode==='nano'?await src.build(mode,'/detach.ino',detach):
      {...S.program(mode),source:detach,custom:true});
    const off=(await advance(release,180)).servos[0];
    assert.equal(off.target,null);
    assert.ok(off.angle>20 && off.width===null && off.count===6);
    assert.equal(off.status,'Released');
    assert.equal(off.torque,0);
    for (const device of ['electronics_hc_sr501','electronics_mb102_breadboard',imu]) {
      const prepared=plan(template(board,device),{components:true});
      if (mode==='pico') src.checkDuo(prepared.routing.source,true);
      const result=(await worker(prepared)).frame;
      if (device===imu) assert.ok(result.transactions.some(t=>t.read && t.ack));
      else if (device.includes('breadboard')) assert.ok(result.readings[0].lit);
      else assert.ok(result.serial[0].text.endsWith(' 0'));
    }
  }
  // A mounted sensor keeps its orientation even without a servo.
  const fixed=template(nano,imu);
  const fixedIMU={version:1,source:'fixed',joints:[],bindings:[],bodies:[
    {id:'sensor',helper:imu,position:[0,0,0],rotation:[90,0,0]}
  ]};
  const fixedPlan=plan(fixed,{assembly:fixedIMU});
  const readY=await src.build('nano','/accel.ino',fixedPlan.routing.source.replace('Wire.write(67)','Wire.write(61)'));
  const still=await worker(fixedPlan,readY);
  assert.deepEqual(still.frame.transactions.at(-1).data,[64,0]);
  assert.equal(still.frame.mechanism[0].value,0);
  const chain=plan(template(nano,'display_max7219_8x8--chain'),{components:true});
  const display=await worker(chain);
  assert.ok(display.frame.screens.every(s=>s.enabled && s.rows.every(n=>n===170)));
  assert.equal((await display.send('step')).now,20);
  console.log('Nano and Pico 2 programs · servo, motion, LED, IMU and Nano display chain.');

  for (const model of Object.values(models)) {
    const spec=M.compile(M.capture(model,model.id,[],pages),[]);
    assert.equal(spec.bodies.length,model.instances.length+2*(model.mechanics?.joints.length||0));
    if (model.id==='deck9-case') assert.equal(M.capture(model,model.id,[],pages).cover.label,'lid');
    assert.equal(spec.joints.length,spec.bodies.length);
  }
  const model=models['robot-pan-tilt'];
  const assembly=M.capture(model,model.id,doc.instances,pages);
  assert.deepEqual(Array.from(assembly.bindings,b=>b.body),['pan','tilt']);
  assert.ok(assembly.bodies.some(b=>b.mass===null));
  assert.ok(assembly.bodies.some(b=>b.mass?.status==='estimated'));
  assert.equal(M.capture(model,model.id,[{id:'one',definition:'motor_sg90'}],pages).bindings.length,0);
  const linked=plan(doc,{assembly});
  const body=(frame,id)=>frame.mechanism.find(b=>b.id===id);
  const preview=await worker(linked);
  assert.equal(body(preview.frame,'deck').value,0);
  await preview.send('step');
  await preview.send('step');
  assert.ok(Math.abs(body(preview.frame,'deck').value)<1e-8);
  assert.equal(preview.frame.servos[0].target,0);
  await advance(preview,70);
  const pan=preview.frame.servos[0];
  assert.ok(pan.angle>0 && pan.angle<pan.target);
  assert.equal(body(preview.frame,'deck').value,pan.angle);
  assert.equal(body(preview.frame,'base').value,0);
  assert.notDeepEqual(body(preview.frame,'camera').position,[0,-9.5,68]);
  assert.ok(body(await preview.send('step'),'deck').value>pan.angle);
  // A camera changes the X gravity moment and the Z-axis inertia. Its
  // weight must not create a gravity torque around the vertical axis.
  const camera=structuredClone(assembly);
  const initialMass=assembly.bodies.find(b=>b.id==='camera').mass?.grams||0;
  camera.bodies.find(b=>b.id==='camera').mass={grams:initialMass+50,status:'estimated'};
  const heavy=await advance(await worker(plan(doc,{assembly:camera})),70);
  assert.ok(heavy.servos[0].angle<pan.angle);
  assert.ok(Math.abs(heavy.servos[0].gravity)<1e-8);
  assert.ok(heavy.servos[1].gravity>preview.frame.servos[1].gravity+3);
  assert.equal(assembly.bodies.find(b=>b.id==='camera').mass?.grams||0,initialMass);
  const linear=structuredClone(assembly);
  Object.assign(linear.joints.find(j=>j.child==='cradle'),{kind:'prismatic',travel:-45});
  const slider=await worker(plan(doc,{assembly:linear}));
  await advance(slider,70);
  assert.ok(slider.frame.servos[1].angle>0);
  assert.equal(body(slider.frame,'cradle').value,-slider.frame.servos[1].angle/2);
  linear.joints.push({child:'pan',parent:'deck',kind:'fixed'});
  assert.match(plan(doc,{assembly:linear}).problem,/parent chain/);
  // A gyro fixed to the pan deck sees angular motion at the instant
  // Wire samples it. A sketch can use that reading to command tilt.
  const feedback=structuredClone(assembly);
  feedback.bodies.push({id:'deck-imu',helper:imu,position:[0,0,45],rotation:[0,0,0],mass:null});
  feedback.bindings.push({body:'deck-imu',device:'left'});
  feedback.joints.push({child:'deck-imu',parent:'deck',kind:'fixed'});
  const program=await src.build('nano','/feedback.ino',`#include <Servo.h>
#include <Wire.h>
Servo pan;
Servo tilt;
void setup() {
  Wire.begin();
  pan.attach(4);
  tilt.attach(5);
  pan.writeMicroseconds(1750);
  Wire.beginTransmission(104);
  Wire.write(107);
  Wire.write(0);
  Wire.endTransmission();
  delay(45);
  Wire.beginTransmission(104);
  Wire.write(71);
  Wire.endTransmission();
  Wire.requestFrom(104, 2);
  if (Wire.read() > 0) tilt.writeMicroseconds(1250);
}
void loop() { delay(100); }`);
  const linkedRun=await worker(plan(doc,{assembly:feedback}),program);
  await advance(linkedRun,50);
  const [hi,lo]=linkedRun.frame.transactions.at(-1).data;
  assert.ok(hi*256+lo>0 && hi*256+lo<=32767);
  await advance(linkedRun,70);
  assert.equal(linkedRun.frame.servos[1].width,1250);
  const control=await worker(plan(doc,{assembly}),program);
  await advance(control,70);
  assert.equal(control.frame.servos[1].width,1500);
  console.log('Mounted IMU feedback · body rotation → register read → program → second actuator.');
  // Two receivers on one input retain independent calibrations and loads.
  const shared=mixed();
  shared.links.find(l=>l.a.join('/')==='tilt/PWM').b=['breadboard','B7'];
  const drive={...p.routing.drives[1],gain:-10,payloadG:20,minDeg:-15};
  assert.match(plan(shared,{drives:[drive,drive]}).problem,/Duplicate/);
  const two=await worker(plan(shared,{drives:[drive]}));
  const [a,b]=(await advance(two,200)).servos;
  assert.equal(a.pin,b.pin);
  assert.equal(a.width,b.width);
  assert.ok(a.angle>20 && b.angle<0 && b.angle>=-15 && b.clipped && b.gravity<0);
  assert.equal(a.gravity,0);
  const twin=M.capture(models['robot-twin-gripper'],'robot-twin-gripper',doc.instances,pages);
  twin.bindings=[{device:'pan',body:'servo-a'},{device:'tilt',body:'servo-b'}];
  const grip=await worker(plan(doc,{assembly:twin}));
  const jaws=await advance(grip,220);
  assert.equal(jaws.servos[0].width,1625);
  assert.ok(body(jaws,'claw-a').value>10 && body(jaws,'claw-b').value< -10);
  assert.ok(Math.abs(body(jaws,'claw-a').position[0]+body(jaws,'claw-b').position[0])<.001);
  assert.deepEqual(body(jaws,'horn-a').position,[-25,0,28.9]);
  const stride=T.get('robot-stride');
  const legs=M.capture(models['robot-stride'],'robot-stride',stride.instances,pages);
  const gait=plan(stride,{assembly:legs});
  assert.equal(gait.mode,'stride');
  const partial=await src.build('stride','/partial.ino','#include <Servo.h>\nServo one; Servo two;\n'+
    'void setup(){ one.attach(2); two.attach(3); delay(41); one.detach(); }\nvoid loop(){delay(100);}');
  const pair=(await advance(await worker(gait,partial),100)).servos;
  assert.equal(pair[0].status,'Released');
  assert.equal(pair[0].count,2);
  assert.equal(pair[1].count,5);
  assert.equal(pair[1].period,20000);
  const walk=await worker(gait);
  await walk.send('trigger','4');
  const pose=await advance(walk,420);
  assert.ok(pose.servos.every(s=>s.count>0 && Math.abs(s.gravity)>0 && s.turns>0));
  for (const s of pose.servos) {
    const id=s.id.replace(/-hip$/,'-link').replace(/-knee$/,'-lever');
    assert.equal(body(pose,id).value,s.angle);
  }
  assert.notDeepEqual(body(pose,'front-left-knee').position,legs.bodies.find(b=>b.id==='front-left-knee').position);
  const open=S.plan(stride,D,stride.states[0],true,{assembly:legs,failure:'front-left-hip'});
  const faulted=(await advance(await worker(open),80)).servos;
  assert.equal(faulted.find(s=>s.id==='front-left-hip').target,null);
  assert.equal(faulted.filter(s=>s.count).length,7);
  console.log('Verified shared PWM, independent calibration, mirrored gripper and eight driven STRIDE joints.');
  const removed=P.prepare(B.create(D,T.get(nano+'--motor_sg90')));
  removed.layout.simulation={drives:[{id:'servo'}],assembly:{bindings:[{device:'servo',body:'pan'}]}};
  P.remove(removed,'servo');
  assert.equal(removed.layout.simulation.assembly.bindings.length,0);
  assert.equal(removed.layout.simulation.drives.length,0);
  assert.equal(assembly.bindings.length,2);
  console.log(Object.keys(models).length+' model definitions · mass provenance, binding, fixed, revolute and prismatic joints.');
  // Catch planner exceptions and accidental expansion to incompatible boards
  // across every published topology, including inactive-state components.
  const allowed=new Set(['chick','robot-duo','robot-stride',nano+'--display_max7219_8x8',nano+'--display_max7219_8x8--chain']);
  const esp32=['electronics_esp32_s3_devkitc_1','electronics_heltec_wifi_lora_32_v4'];
  for (const board of esp32) for (const device of ['display_max7219_8x8','display_max7219_8x8--chain','display_ssd1306_096','electronics_kcd1'])
    allowed.add(board+'--'+device);
  for (const id of ['rat01','rat01-mini','rat01-sprint']) allowed.add(id);
  for (const board of [nano,pico,...esp32]) for (const device of ['electronics_hc_sr501','electronics_mb102_breadboard',imu,'motor_sg90',
    'display_max7219_8x8','display_max7219_8x8--chain','display_ssd1306_096','display_st7789_130',
    'display_grove_lcd_16x2_white_blue','display_ws2812b_8x8','display_ws2812b_16x16','display_ws2812b_8x32',
    'electronics_hw069_tm1637','electronics_esp32_2432s028r','electronics_l76k_gnss',
    'electronics_mp3_tf_16p','electronics_hw104_pam8403','electronics_433mhz_receiver','electronics_433mhz_transmitter',
    'electronics_vl53l0x','electronics_as5600','electronics_bh1750_gy302','electronics_bmp180_gy68',
    'electronics_gy271_qmc5883l','electronics_sound_lm393','electronics_grove_piezo_vibration',
    'electronics_rain_sensor_yl83','electronics_hc_sr04','electronics_drv8833','electronics_tb6612fng','electronics_l9110s',
    'motor_jgy370','motor_tt_dual_shaft','motor_n20','motor_n20_encoder','motor_n20_m4_55',
    'motor_n20--tb','motor_n20_encoder--tb','motor_n20_m4_55--tb'])
    allowed.add(board+'--'+device);
  const supported=new Set();
  let states=0;
  for (const [id,original] of T) {
    const {circuit}=P.prepare(B.create(D,original));
    for (const state of circuit.states) {
      const result=S.plan(circuit,D,state);
      states++;
      if (result.problem) continue;
      assert.ok(result.routing && result.controller,id+' · '+state);
      const {sources,loads}=result.routing.power;
      assert.ok(sources.length && sources.every(s=>Number.isFinite(s.v) && s.v>0),id);
      assert.equal(new Set(loads.map(l=>l.id)).size,loads.length,id);
      assert.ok(loads.length && loads.every(l=>sources[l.feed] && Number.isFinite(l.v) &&
        l.v>0 && (l.baseMa===null || Number.isFinite(l.baseMa))),id);
      supported.add(id);
    }
  }
  assert.deepEqual(supported,allowed);
  console.log(T.size+' templates · '+states+' states · '+supported.size+' executable circuit templates.');
}
module.exports={context,load,S,D,T,R,P,B,src,template,plan,worker,nano,pico};
if (require.main===module) check().catch(e=>{console.error(e);process.exitCode=1;});
