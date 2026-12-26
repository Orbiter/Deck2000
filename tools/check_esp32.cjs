'use strict';

// Exercise the shipping offline worker, including editor clones and the
// Code Studio compiler. Expected contacts are independent of the planner.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,P,B,src,template,plan,worker}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const designer=vm.runInContext('DeckCircuitDesigner',context);
const dev='electronics_esp32_s3_devkitc_1',hel='electronics_heltec_wifi_lora_32_v4';
const build=code=>src.build('esp32','/test.ino',code);
const sketch=setup=>build('void setup(){'+setup+'} void loop(){delay(100);}');
const state=(doc,name,opts)=>S.plan(doc,D,name,false,opts);
const endpoint=(doc,id,no)=>doc.links.flatMap(l=>[l.a,l.b]).find(a=>a[0]===id && a[1]===no);
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  return w.frame;
}

async function pairings(board) {
  const examples=designer.examples.filter(e=>e.id.startsWith(board+'--'));
  const all=[...T.keys()].filter(k=>k.startsWith(board+'--'));
  const ready=all.filter(k=>!plan(P.prepare(B.create(D,T.get(k))).circuit).problem);
  assert.equal(all.length,76);
  assert.ok(all.includes(board+'--electronics_ams1117'));
  assert.equal(ready.length,all.length);
  assert.deepEqual(Array.from(examples,e=>e.id).sort(),ready.sort());
  for (const {id} of examples) {
    const data=await designer.clone(designer.sources().find(e=>e.id===id));
    designer.check(data);
    for (const name of data.circuit.states) {
      const p=state(data.circuit,name),r=p.routing;
      assert.ok(!p.problem,id+' · '+p.problem);
      if (p.mode==='fixture') {assert.ok((await worker(p)).frame.complete);continue;}
      assert.equal(p.mode,'esp32');
      assert.equal(r.logic,3.3);
      assert.equal(r.contacts[4],board===dev?'J1.4':'J3.15');
      assert.equal(r.contacts[board===dev?7:33],board===dev?'J1.7':'J2.12');
      if (r.i2c) {
        assert.deepEqual([r.i2c.sda,r.i2c.scl],board===dev?[8,9]:[47,48]);
        assert.ok(r.source.includes('Wire.begin('+r.i2c.sda+', '+r.i2c.scl+', 100000)'));
      }
      const image=await build(r.source);
      const f=await until(await worker(p,image),210);
      assert.equal(image.intBits,32);
      assert.equal(f.warning,'');
      if (r.i2c) assert.ok(f.transactions.length && f.transactions.every(t=>t.ack));
      if (r.button) assert.equal(f.serial[0].text,'GPIO4 switch closed '+Number(name==='closed'));
      if (r.leds.length) {
        assert.ok(f.readings[0].lit);
        assert.equal(f.voltage[r.gpio[4]],3.3);
      }
      if (r.oled) {
        assert.equal(f.oled.ram.filter(Boolean).length,96);
        assert.equal(f.oled.on,true);
      }
      if (r.panels.length) {
        assert.equal(f.screens.length,id.endsWith('--chain')?2:1);
        assert.ok(f.screens.every(s=>s.rows.every(b=>b===170)));
        assert.equal(f.voltage[r.gpio[5]],3.3);
        assert.equal(f.voltage[r.panels[0].cs],5);
      }
      if (r.servos.length && !r.pca && !r.servos[0].rds) assert.equal(f.servos[0].width,1750);
      if (r.dc) {
        assert.ok(f.drivetrain.motors.every(m=>m.rpm>0));
        assert.ok(r.source.includes('ledcAttach(4, 1000, 8)'));
        if (r.dc.encoders.length) assert.ok(f.drivetrain.motors[0].count>0);
      }
      if (id.endsWith('gy271_qmc5883l')) assert.equal(f.serial[2].text,'Field uT -20.00');
      if (id.endsWith('bmp180_gy68')) assert.match(f.serial[0].text,/20.00 Pressure hPa 1013/);
      if (id.endsWith('hc_sr04')) assert.match(f.serial[0].text,/GPIO5 cm 50/);
    }
  }
  console.log(board+' · ran all '+ready.length+' editor examples with compiled sketches and all switch states.');
}

async function programs() {
  const doc=template(dev,'electronics_mb102_breadboard');
  endpoint(doc,'controller','J1.4')[1]='J1.8';
  const p=plan(doc);
  assert.match(p.routing.source,/digitalWrite\(15, high\)/);
  assert.equal((await worker(p)).frame.readings[0].lit,true);
  const old=await sketch('pinMode(4,OUTPUT);digitalWrite(4,HIGH);');
  assert.equal((await worker(p,old)).frame.readings[0].lit,false);
  const pwm=await sketch([
    'int value=70000; unsigned u=400000; Serial.println(value+u);',
    'ledcAttach(15,1000,8); ledcWrite(15,64); Serial.println(ledcRead(15));',
    'Serial.println(ledcReadFreq(15)); delay(12); ledcDetach(15);'
  ].join('\n'));
  const w=await worker(p,pwm);
  assert.deepEqual(w.frame.serial.map(s=>s.text),['470000','64','1000']);
  const edges=w.frame.edges.filter(e=>e.net===p.routing.gpio[15]);
  assert.ok(edges.some(e=>e.value===0 && e.ms===.25));
  assert.equal((await until(w,30)).voltage[p.routing.gpio[15]],null);
  const raw=await sketch('ledcAttach(4,50,14);ledcWrite(4,1229);');
  const servo=await worker(plan(template(hel,'motor_sg90')),raw);
  const pulse=(await until(servo,50)).servos[0];
  assert.equal(pulse.period,20000);
  assert.ok(Math.abs(pulse.width-1500)<1);
  const adc=await sketch('pinMode(4,INPUT_PULLUP); Serial.println(analogRead(4));'+
    'pinMode(4,INPUT_PULLDOWN); Serial.println(analogReadMilliVolts(4));');
  assert.deepEqual((await worker(p,adc)).frame.serial.map(x=>x.text),['4095','0']);
  const data=B.create(D);
  data.circuit.instances.push({id:'esp',definition:dev},{id:'pc',definition:'usb'},
    ...['a','b'].map(id=>({id,definition:'resistor',parameters:{resistanceOhm:1000}})));
  const wire=(a,b)=>B.connect(data,D,a.split('/'),b.split('/'));
  wire('esp/usb','pc/usb');
  wire('esp/J1.1','a/1');wire('a/2','esp/J1.4');
  wire('esp/J1.4','b/1');wire('b/2','esp/J1.22');
  const meter=await sketch('Serial.println(analogReadMilliVolts(4));');
  assert.equal((await worker(plan(data.circuit),meter)).frame.serial[0].text,'1650');
  data.circuit.links=data.circuit.links.filter(l=>![l.a,l.b].some(e=>e[0]==='b'));
  endpoint(data.circuit,'esp','J1.1')[1]='J1.21';
  await assert.rejects(worker(plan(data.circuit),meter),/0–3.3 V/);
  const half=await worker(p,await sketch('analogWrite(15,128);'));
  assert.ok(half.frame.edges.some(e=>e.net===p.routing.gpio[15] && e.ms===.5 && e.value===0));
  const helBus=plan(template(hel,'electronics_vl53l0x'));
  for (const call of ['Wire.begin();','Wire.begin(48,47);','Wire.begin(8,9);'])
    await assert.rejects(worker(helBus,await sketch(call)),/Wire.begin\(47, 48\)/);
  await assert.rejects(worker(helBus,await sketch('pinMode(47, OUTPUT);')),/I²C bus/);
  await assert.rejects(worker(p,await sketch('ledcAttach(15,1000,8);ledcWrite(15,256);')),/duty/);
  await assert.rejects(worker(p,await sketch('ledcAttach(15,20000,14);')),/clock/);
  await assert.rejects(worker(p,await sketch('ledcWrite(15,1);')),/Attach LEDC/);
  await assert.rejects(worker(p,await sketch('for (int i=4; i<13; i++) ledcAttach(i,1000,8);')),/eight/);
  await assert.rejects(worker(p,await sketch('pinMode(35,OUTPUT);')),/GPIO/);
  await assert.rejects(worker(p,await sketch('analogRead(15);')),/ADC1/);
  await assert.rejects(worker(plan(template(hel,'electronics_kcd1')),await sketch('pinMode(4,OUTPUT);')),/conflicts/);
  await assert.rejects(sketch('ledcSetup(0,1000,8);'),/Unknown function/);
  await assert.rejects(sketch('Wire.begin(1);'),/argument count/);
  await assert.rejects(src.build('nano','/test.ino',raw.source),/Unknown function/);
  endpoint(doc,'controller','J1.8')[1]='J3.10';
  assert.match(plan(doc).problem,/GPIO38/);
  const unsafe=template(hel,'electronics_hc_sr04');
  unsafe.instances.find(p=>p.id==='resistor').parameters.resistanceOhm=100;
  assert.match(plan(unsafe).problem,/divider/);
  const display=template(dev,'display_max7219_8x8');
  display.instances.find(p=>p.id==='capacitor').parameters.capacitanceF=1e-8;
  assert.match(plan(display).problem,/bypass/);
  console.log('Verified remapped pins, 32-bit integers, PWM edges, servo timing, pulls, ADC and rejected programs and wiring.');
}


async function rovers() {
  for (const id of ['rat01','rat01-mini','rat01-sprint']) {
    const data=await designer.clone(designer.sources().find(e=>e.id===id));
    designer.check(data);
    const doc=data.circuit,opts=data.layout.simulation;
    const run=state(doc,'drive-on',opts),idle=state(doc,'drive-off',opts);
    const mini=id==='rat01-mini',r=run.routing;
    assert.equal(doc.instances.find(p=>p.id==='controller').definition,dev);
    assert.ok(!run.problem && !idle.problem);
    assert.equal(r.dc.channels.length,mini?4:2);
    assert.deepEqual([...new Set(r.dc.inputs)],[4,5,6,7]);
    assert.equal(r.supply.v,mini?6:3);
    assert.ok(r.supply.assumed);
    assert.equal(r.rails[r.supply.output],r.supply.v);
    assert.equal(idle.routing.rails[idle.routing.supply.output],undefined);
    assert.equal(r.source,idle.routing.source);
    const still=await until(await worker(idle),250);
    assert.ok(still.serial[0].text.includes('GPIO16 cm'));
    assert.ok(still.drivetrain.motors.every(m=>m.rpm===0 && m.current===0));
    const w=await worker(run);
    const f=await until(w,350);
    assert.ok(f.drivetrain.body.distance>10);
    assert.ok(f.drivetrain.motors.every(m=>m.rpm>5));
    assert.ok(f.oled.on && f.oled.ram.some(v=>v));
    if (id==='rat01') {
      const [,front,rear]=f.environment.sensors;
      assert.ok(front.value>500 && rear.value===null);
      assert.ok(front.beam.dir[1]<-.99 && rear.beam.dir[1]>.99);
      assert.ok(f.transactions.some(t=>t.address===48 && t.id===front.id));
      assert.ok(f.transactions.some(t=>t.address===49 && t.id===rear.id));
      const conflict=await sketch('Wire.begin();Wire.beginTransmission(0x29);Wire.endTransmission();');
      await assert.rejects(worker(run,conflict),/collision/);
      await assert.rejects(worker(run,await sketch('pinMode(10, OUTPUT);digitalWrite(10, HIGH);')),/Release XSHUT/);
    }
    await w.send('trigger',{dc:{steer:'L'}});
    assert.ok((await until(w,620)).drivetrain.body.rate<-.1);
    await w.send('trigger',{world:{distance:280}});
    assert.ok((await until(w,860)).drivetrain.motors.every(m=>m.status==='Brake'));
    const record=await w.send('stop');
    const snapshot=R.inputs(doc,'drive-on',run,false);
    R.validate({version:1,kind:'simulation',saved:1,snapshot,run:record},doc.id);
    const replay=await until(await worker(run,null,record),record.now);
    for (const key of ['serial','mechanism','drivetrain','environment','oled','actions'])
      assert.deepEqual(replay[key],record[key]);
    const edit=await build(r.source.replace(' < 1450',' < 7000'));
    assert.equal((await until(await worker(run,edit),220)).drivetrain.body.distance,0);
    for (const change of [
      d=>{d.instances.find(p=>p.id==='drive-pack').parameters={voltageV:12};},
      d=>{d.links=d.links.filter(l=>!l.a.includes('drive-fuse'));},
      d=>{d.instances.find(p=>p.id.endsWith('-bulk')).parameters.ratingV=1;},
      d=>{d.links.find(l=>l.kind==='switch').kind='wire';},
      d=>{d.instances.find(p=>p.id==='echo-high').parameters.resistanceOhm=47;}
    ]) {
      const bad=structuredClone(doc);
      change(bad);
      assert.ok(state(bad,'drive-on',opts).problem,'Unsafe edited rover '+id+' · '+change);
    }
  }
  console.log('Verified three ESP32-S3 assemblies, drive isolation, ranging, OLED, edited stops, steering, rejected faults and replay.');
}

(async()=>{
  for (const board of [dev,hel]) await pairings(board);
  await programs();
  await rovers();
})().catch(e=>{console.error(e);process.exitCode=1;});

