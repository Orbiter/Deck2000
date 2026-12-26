'use strict';

// Exercise the offline editor, planner, sketch compiler and worker together.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,P,B,src,template,plan,worker}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const designer=vm.runInContext('DeckCircuitDesigner',context);
const mini='electronics_d1_mini_esp8266_usb_c',lite='electronics_d1_mini_lite_esp8285';
const node='electronics_nodemcu_lolin_v3',bare='electronics_esp12e_esp8266';
const pads=['R4','R3','L5','L6','L4','L3'];
const boards=new Map([[mini,pads],[lite,pads],[node,['R3','R2','R9','R10','R8','R1']],
  [bare,['19','20','6','7','5','4']]]);
const build=(code,mode='esp8266')=>src.build(mode,'/test.ino',code);
const sketch=(setup,mode)=>build('void setup(){'+setup+'} void loop(){delay(100);}',mode);
const clone=id=>designer.clone(designer.sources().find(e=>e.id===id));
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  return w.frame;
}
async function pairings(board,pins) {
  const ids=designer.examples.filter(e=>e.id.startsWith(board+'--')).map(e=>e.id);
  const ready=[...T.keys()].filter(k=>k.startsWith(board+'--') && !plan(P.prepare(B.create(D,T.get(k))).circuit).problem);
  assert.equal(ready.length,[...T.keys()].filter(k=>k.startsWith(board+'--')).length);
  assert.deepEqual(Array.from(ids).sort(),ready.sort());
  for (const id of ids) {
    const data=await clone(id);
    designer.check(data);
    for (const state of data.circuit.states) {
      const p=S.plan(data.circuit,D,state),r=p.routing;
      assert.ok(!p.problem,id+' · '+p.problem);
      if (p.mode==='fixture') {assert.ok((await worker(p)).frame.complete);continue;}
      assert.equal(p.mode,board===bare?'esp12e':'esp8266');
      assert.equal(r.logic,3.3);
      assert.deepEqual(Object.keys(r.contacts),['4','5','12','13','14','16']);
      assert.deepEqual(Object.values(r.contacts),pins);
      const image=await build(r.source,p.mode);
      assert.equal(image.intBits,32);
      const f=await until(await worker(p,image),210);
      assert.equal(f.warning,'');
      if (r.i2c) {
        assert.match(r.source,/Wire.begin\(4, 5\)/);
        assert.ok(f.transactions.length && f.transactions.every(t=>t.ack));
      }
      if (r.button) assert.equal(f.serial[0].text,'GPIO14 switch closed '+Number(state==='closed'));
      if (r.leds.length) {
        assert.ok(f.readings.some(l=>l.lit));
        assert.equal(f.voltage[r.gpio[14]],3.3);
      }
      if (r.servos.length && !r.pca && !r.servos[0].rds) assert.equal(f.servos[0].width,1750);
      if (r.dc) {
        assert.ok(f.drivetrain.motors.every(m=>m.rpm>0));
        assert.match(r.source,/analogWrite\(/);
        if (r.dc.encoders.length) assert.ok(f.drivetrain.motors[0].count>0);
      }
    }
  }
  const doc=template(board,'motor_sg90');
  const load=p=>p.routing.power.loads.find(l=>l.id==='controller');
  const p=plan(doc),controller=load(p);
  assert.equal(controller.baseMa,null);
  assert.equal((await worker(p)).frame.power.feeds[controller.feed].unknown,1);
  const q=plan(doc,{power:{loads:[{id:'controller',baseMa:48,measured:true}]}});
  assert.equal(load(q).origin,'Measured input');
  assert.ok(Math.abs((await worker(q)).frame.power.feeds[controller.feed].ma-48)<1e-8);
  // The new boards have no assumed controller draw. A user measurement
  // enables supply feedback, which must also reach the observed GPIO.
  const led=template(board,'electronics_mb102_breadboard');
  const sources=[{id:board===bare?'esp-rail':'controller-usb',resistanceOhm:2,feedback:true}];
  const partial=plan(led,{power:{sources}});
  assert.equal((await worker(partial)).frame.power.feeds[0].feedback,false);
  const known=plan(led,{power:{sources,loads:[{id:'controller',baseMa:48,measured:true}]}});
  const sample=(await worker(known)).frame;
  assert.ok(sample.power.feeds[0].feedback);
  const high=sample.voltage[known.routing.gpio[14]];
  assert.ok(high>3 && high<3.3);
  console.log(board+' · ran all '+ready.length+' pairings, both switch states and supply feedback with a controller current input.');
}

function harness() {
  const broken=change=>{
    const c=template(bare,'motor_sg90');
    change(c,Object.fromEntries(c.instances.map(i=>[i.id,i])));
    const p=plan(c);
    assert.ok(p.problem);
    return p.problem;
  };
  for (const id of ['resistor','resistor-2','resistor-3','resistor-4','resistor-5'])
    assert.match(broken((c,x)=>x[id].parameters.resistanceOhm=100),/pull/);
  for (const id of ['capacitor','capacitor-2'])
    assert.match(broken((c,x)=>x[id].parameters.capacitanceF=1e-6),/bypass/);
  assert.match(broken((c,x)=>x['esp-rail'].parameters.voltageV=5),/above-nominal-voltage|3.3 V/);
  assert.match(broken(c=>c.links=c.links.filter(l=>l.b[0]!=='esp-uart' || l.b[1]!=='TX')),/console/);
  assert.match(broken(c=>{
    for (const l of c.links) if (l.b[0]==='esp-uart' && l.b[1]!=='GND') l.b[1]=l.b[1]==='TX'?'RX':'TX';
  }),/console/);
}

async function programs() {
  const doc=template(mini,'electronics_mb102_breadboard');
  const endpoint=doc.links.flatMap(l=>[l.a,l.b]).find(a=>a[0]==='breadboard' && a[1]==='J13');
  endpoint[1]='J12';
  const p=plan(doc);
  assert.match(p.routing.source,/digitalWrite\(12, high\)/);
  assert.ok((await worker(p)).frame.readings[0].lit);
  const image=await build('#define LED D6\nvoid setup(){Serial.begin(9600);int a=70000;Serial.println(a);'+
    'analogWriteRange(100);analogWrite(LED,25);delay(2);analogWriteFreq(500);delay(4);'+
    'analogWriteResolution(10);analogWrite(LED,1023);delay(1);digitalWrite(LED,LOW);} void loop(){delay(10);}');
  const f=await until(await worker(p,image),40);
  assert.equal(f.serial[0].text,'70000');
  const edges=f.edges.filter(e=>e.net===p.routing.gpio[12]);
  for (const ms of [.25,2.5,4.5,7]) assert.ok(edges.some(e=>e.value===0 && e.ms===ms),JSON.stringify(edges));
  assert.equal(edges.at(-1).ms,7);
  const conversions=await sketch('Serial.println(map(5,0,10,0,255));Serial.println(lowByte(0x1234));'+
    'Serial.println(highByte(0x1234));Serial.println(bitRead(32,5));Serial.println(degrees(radians(90)));');
  assert.deepEqual((await worker(p,conversions)).frame.serial.map(x=>x.text),['127','52','18','1','90.00']);
  const pull=await sketch('pinMode(D0,INPUT_PULLDOWN_16);pinMode(D1,INPUT_PULLUP);Serial.println(digitalRead(D0)*10+digitalRead(D1));');
  assert.equal((await worker(p,pull)).frame.serial[0].text,'1');
  for (const code of ['analogRead(12);','ledcAttach(12,500,8);','Wire.begin(4);','Serial.print(3'])
    await assert.rejects(sketch(code),/Line/);
  await assert.rejects(sketch('pinMode(D6,OUTPUT);','esp12e'),/D6/);
  await assert.rejects(sketch('analogWriteRange(1023);','nano'),/Unknown function/);
  for (const [code,error] of [['pinMode(D3,OUTPUT);',/GPIO/],['pinMode(D0,INPUT_PULLUP);',/GPIO16/],
    ['analogWriteFreq(50);',/frequency/],['analogWrite(D6,256);',/duty/],['analogWriteResolution(17);',/bits/],
    ['analogWriteRange(0);',/range/]]) await assert.rejects(worker(p,await sketch(code)),error);
  const bus=plan(template(node,'electronics_bh1750_gy302'));
  await worker(bus,await sketch('Wire.begin();Wire.begin(SDA,SCL);Wire.begin(D2,D1);'));
  await assert.rejects(worker(bus,await sketch('Wire.begin(D1,D2);')),/Wire.begin\(4, 5\)/);
  await assert.rejects(worker(bus,await sketch('pinMode(D2,OUTPUT);')),/I²C/);
  const servo=plan(template(lite,'motor_sg90'));
  const motor=await build('#include <Servo.h>\nServo s;void setup(){s.attach(D5);s.write(180);'+
    'Serial.println(s.readMicroseconds());s.detach();s.attach(D5,800,2200);s.write(45);'+
    'Serial.println(s.read());Serial.println(s.attached());}void loop(){delay(10);}');
  const run=await until(await worker(servo,motor),80);
  assert.deepEqual(run.serial.map(x=>x.text),['2000','45','1']);
  assert.equal(run.servos[0].width,1150);
}

async function consoleInput() {
  const {circuit:doc,layout}=await clone('simulation-serial-servo');
  const p=plan(doc,layout.simulation),w=await worker(p);
  assert.ok(p.routing.serialServo);
  for (const [command,width] of [['L\r\n',1250],['R',1750],['C\n',1500]]) {
    await w.send('trigger',{serial:command});
    const f=await until(w,w.frame.now+100);
    assert.equal(f.servos[0].width,width);
    assert.equal(f.serial.at(-1).text,'Command (us) '+width);
    assert.equal(f.queued,0);
  }
  const draft=p.routing.source.replace('write(135)','write(120)');
  const edited=await worker(p,await build(draft));
  await edited.send('trigger',{serial:'R'});
  assert.equal((await until(edited,100)).servos[0].width,1667);
  const run=await w.send('stop'),snapshot=R.inputs(doc,doc.states[0],p,false);
  const project={version:1,kind:'simulation',saved:1,snapshot,run};
  R.validate(project,doc.id);
  const again=await until(await worker(p,null,run),run.now);
  for (const key of ['serial','servos','actions','queued','dropped']) assert.deepEqual(again[key],run[key]);
  for (const value of [{serial:''},{serial:'x'.repeat(65)},{serial:'\x00'},{serial:'L',world:{angle:90}}]) {
    run.actions[0].value=value;
    assert.throws(()=>R.validate(project,doc.id),/Invalid simulation input/);
    await assert.rejects((await worker(p)).send('trigger',value),/Invalid serial input/);
  }
  const edit=await worker(p,await sketch('delay(50);Serial.println(Serial.available());Serial.println(Serial.peek());Serial.println(Serial.read());'));
  await edit.send('trigger',{serial:'x'.repeat(64)});
  await edit.send('trigger',{serial:'ab'});
  const f=await until(edit,100);
  assert.deepEqual(f.serial.map(s=>s.text),['64','120','120']);
  assert.deepEqual([f.queued,f.dropped],[63,2]);
}

(async()=>{
  for (const [board,pins] of boards) await pairings(board,pins);
  harness();
  await programs();
  await consoleInput();
  console.log('Verified ESP-12E run wiring, remapped pins, software PWM, servo timing, rejected firmware, serial input and replay.');
})().catch(error=>{console.error(error);process.exitCode=1;});
