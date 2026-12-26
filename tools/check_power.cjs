'use strict';

// Independent energy balances and the shipping offline worker, including
// the same editor clones and source adapters used in Code Studio.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,P,B,src,template,plan,worker,nano,pico}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
load('lib/simulation/duo');
const designer=vm.runInContext('DeckCircuitDesigner',context);
const esp='electronics_esp32_s3_devkitc_1';
const near=(v,w,tol=1e-8)=>assert.ok(Number.isFinite(v) && Math.abs(v-w)<tol,v+' ≠ '+w);
const feed=(p,f,id)=>f.power.feeds[p.routing.power.sources.findIndex(s=>s.id===id)];
const loadOf=(p,f,kind)=>f.power.loads[p.routing.power.loads.findIndex(l=>l.kind===kind)];
const sum=list=>list.reduce((a,b)=>a+b,0);
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  const f=w.frame,q=f.power;
  near(q.mwh,sum(q.feeds.map(x=>x.mwh)));
  near(q.mwh,sum(q.loads.map(x=>x.mwh)));
  near(q.mw,sum(q.loads.map(x=>x.mw)));
  near(q.mwh,q.avg*f.now/3600000);
  return f;
}
async function example(id) {
  const d=await designer.clone(designer.sources().find(e=>e.id===id));
  designer.check(d);
  return d;
}
function integration() {
  const meter=vm.runInContext('DeckPower',context)({
    sources:[{v:5,limitMa:55,capacityMah:100,resistanceOhm:1},{v:6}],
    loads:[{id:'a',v:3.3,feed:0,baseMa:0},{id:'b',v:6,feed:1,baseMa:0}]
  });
  // Two non-overlapping pulses, submitted by independent solvers in
  // reverse order. The zero-length spike must never register as a peak.
  meter.set('b',10,200);meter.set('b',20,0);
  meter.set('a',0,500);meter.set('a',0,100);meter.set('a',10,0);
  const mid=meter.snapshot(5);
  near(mid.mw,330);near(mid.feeds[0].ma,66);
  const result=meter.snapshot(20);
  near(result.mw,0);near(result.peak,1200);near(result.avg,765);
  near(result.history[0],765);near(result.mwh,15300/3600000);
  near(result.feeds[0].overMs,10);near(result.feeds[0].minV,4.934);
  near(result.feeds[0].remaining,100-660/3600000);
  assert.deepEqual(result,meter.snapshot(20));
  assert.equal(meter.snapshot(5000).history.length,150);
}
async function network() {
  const d=B.create(D);
  const ohm=B.add(d,D,'resistor');
  d.circuit.instances.find(p=>p.id===ohm).parameters={resistanceOhm:1000};
  B.connect(d,D,[ohm,'1'],['breadboard','E1']);
  B.connect(d,D,[ohm,'2'],['breadboard','E6']);
  const lead=plan(d.circuit),test=await worker(lead);
  await test.send('trigger',true);
  near(feed(lead,await until(test,200),'@lead').ma,5);
  await test.send('trigger',null);
  near((await until(test,400)).power.mw,0);
  const doc=template(nano,'electronics_mb102_breadboard'),p=plan(doc);
  const f=await until(await worker(p),200),ma=19+3000/1010;
  near(f.power.mw,5*ma);
  near(f.power.feeds[0].mah,ma*200/3600000);
  near((await until(await worker(S.plan(doc,D,'run',true)),200)).power.mw,95);
  const p2=plan(template(nano,'electronics_hc_sr501')),pir=await worker(p2);
  near(pir.frame.power.mw,5*19.05);
  await pir.send('trigger');
  near((await until(pir,300)).power.mw,5*19.2);
  const matrix=plan(template(nano,'display_max7219_8x8'));
  const m=await until(await worker(matrix),1);
  near(loadOf(matrix,m,'matrix').ma,.15+(155-.15)*16/64/31);
}
async function pixels() {
  const d=await example('simulation-power-pixels'),doc=d.circuit,opt=d.layout.simulation;
  const p=plan(doc,opt),w=await worker(p),f=await until(w,2200),panel=feed(p,f,'power');
  const step=64*59*4/255;
  // 64 pixels at 800 kbit/s plus 300 µs latch, then 500 ms sleep.
  const times=[504.44,1006.66,1508.88,2011.1];
  near(panel.ma,64+4*step);near(panel.peak,panel.ma);
  near(panel.avg,64+step*sum(times.map(t=>2200-t))/2200);
  near(panel.minV,5-.2*panel.peak/1000);near(panel.overMs,2200-times[2]);
  near(panel.remaining,1000-panel.mah);near(panel.hours,panel.remaining/panel.avg);
  near(feed(p,f,'controller-usb').avg,12.427);
  near(f.power.peak,(panel.ma+12.427)*5);
  near(sum(f.power.history)/110,f.power.avg);
  const run=await w.send('stop'),snapshot=R.inputs(doc,doc.states[0],p,false);
  const recording={version:1,kind:'simulation',saved:1,snapshot,run};
  R.validate(recording,doc.id);
  assert.deepEqual((await until(await worker(p,null,run),run.now)).power,run.power);
  const source=p.routing.source.replace('level = 0','level = 16');
  src.checkDuo(source,true);
  const edit=await worker(p,{custom:true,source,adapter:S.program('pico').adapter});
  near(feed(p,await until(edit,100),'power').peak,panel.peak);
  const ref={id:'matrix',baseMa:0,fullMa:45,measured:true};
  const power={sources:[{id:'power',capacityMah:.001}],loads:[ref]};
  const q=plan(doc,{...opt,power}),data=feed(q,await until(await worker(q),2200),'power');
  near(data.peak,64*45*16/255);near(data.remaining,0);near(data.hours,0);
  assert.equal(q.routing.power.loads.find(l=>l.id==='matrix').origin,'Measured input');
  for (const bad of [{loads:[ref,ref]},{sources:[{id:'power',capacityMah:-1}]},
    {sources:[{id:'matrix'}]},{servo:{idleMa:5,freeMa:50,stallMa:15}},
    {loads:[{...ref,baseMa:NaN}]},{loads:[{...ref,baseMa:50}]},{sources:null}]) {
    assert.ok(plan(doc,{...opt,power:bad}).problem);
    const copy=structuredClone(recording);
    copy.snapshot.options.power=bad;
    assert.throws(()=>R.validate(copy,doc.id));
  }
  d.layout.simulation.power=power;
  P.remove(d,'matrix');
  assert.equal(d.layout.simulation.power.loads?.length||0,0);
}

async function references() {
  const d=template(pico,'electronics_433mhz_receiver');
  const power={sources:[{id:'power',capacityMah:200,resistanceOhm:1}]};
  const p=plan(d,{power}),f=await until(await worker(p),100);
  const unknown=feed(p,f,'power');
  assert.equal(unknown.unknown,1);
  assert.equal(unknown.hours,null);
  assert.equal(unknown.minV,null);
  assert.equal(loadOf(p,f,'radioRX').ma,null);
  power.loads=[{id:'433mhz_receiver',baseMa:6,measured:true}];
  const q=plan(d,{power}),known=feed(q,await until(await worker(q),100),'power');
  near(known.ma,6);near(known.hours,200/6-100/3600000);
  const tx=plan(template(esp,'electronics_433mhz_transmitter'));
  // DATA high for 42 ms in 1.2 s, independent of the final sampled level.
  const sent=feed(tx,await until(await worker(tx),1200),'power');
  near(sent.avg,20*42/1200);near(sent.ma,0);near(sent.peak,20);
  const enc=plan(template(nano,'motor_n20_encoder'),{power:{
    loads:[{id:'encoder',baseMa:2,measured:false}]}});
  const m=await until(await worker(enc),100);
  near(feed(enc,m,'controller-usb').ma,19+2*3.3/5);
  near(feed(enc,m,'power').peak,671.7);
  const bridge=plan(template(esp,'motor_n20--tb'),{power:{loads:[
    {id:'tb6612fng',baseMa:3,measured:true},{id:'tb6612fng/logic',baseMa:2,measured:true}
  ]}});
  const drive=await until(await worker(bridge),100);
  near(feed(bridge,drive,'controller-usb').ma,60+2*3.3/5);
  near(feed(bridge,drive,'power').peak,653);
  const sw=template(esp,'electronics_kcd1');
  for (const state of ['open','closed']) {
    const input=await worker(S.plan(sw,D,state));
    near(input.frame.power.mw,300+(state==='open'?0:3.3**2/45));
  }
  const screen=plan(template(esp,'display_ssd1306_096'));
  const glyph=await until(await worker(screen),100);
  near(loadOf(screen,glyph,'oled').ma,1+38*768/8192);
  const display=plan(template(esp,'electronics_esp32_2432s028r'));
  const usb=display.routing.power;
  const displayFeed=usb.loads.find(l=>l.kind==='cyd').feed;
  assert.notEqual(displayFeed,usb.main);
  assert.equal(usb.sources[displayFeed].v,usb.sources[usb.main].v);
}
async function instruments() {
  const cases=[
    ['electronics_gy271_qmc5883l','compass',.1],
    ['electronics_l76k_gnss','gnss',29],
    ['electronics_as5600','angle',6.5],
    ['electronics_bh1750_gy302','light',.12],
    ['electronics_vl53l0x','range',19],
    ['electronics_bmp180_gy68','pressure',.0001]
  ];
  for (const [id,kind,ma] of cases) {
    const p=plan(template(pico,id));
    const at100=loadOf(p,await until(await worker(p),100),kind);
    near(at100.ma,ma);
    if (kind==='pressure') {
      // The generated sketch issues two separate 4.5 ms conversions.
      near(at100.peak,.65);
      near(at100.mwh*3600000,3.3*(.65*9+.0001*91));
    }
    const change={
      range:['bytes([2])','bytes([1])',.006],
      light:['bytes([16])','bytes([32])',.00001],
      compass:['13, 9, bytes([1])','13, 9, bytes([13])',.85]
    }[kind];
    if (!change) continue;
    const source=p.routing.source.replace(change[0],change[1]);
    src.checkDuo(source,true);
    const w=await worker(p,{custom:true,source,adapter:S.program('pico').adapter});
    const result=loadOf(p,await until(w,200),kind);
    near(result.ma,change[2]);
    if (kind==='range') near(result.mwh*3600000,3.3*(19*33+.006*167));
    if (kind==='light') near(result.mwh*3600000,3.3*(.12*120+.00001*80));
  }
}
async function motors() {
  const p=plan(template(nano,'motor_n20'));
  async function drive(duty) {
    return worker(p,await src.build('nano','/brake.ino','void setup(){pinMode(10, OUTPUT);analogWrite(9,'+
      duty+');delay(250);digitalWrite(10,HIGH);} void loop(){delay(100);}'));
  }
  const brake=await drive(255);
  near(feed(p,await until(brake,240),'power').ma,65+1.7,.1);
  const f=await until(brake,280);
  assert.ok(f.drivetrain.motors[0].current>0);
  near(feed(p,f,'power').ma,1.7);
  const locked=await drive(255);
  await locked.send('trigger',{dc:{lock:'motor'}});
  near(feed(p,await until(locked,180),'power').ma,651.7);
  const pwm=await drive(128);
  await pwm.send('trigger',{dc:{lock:'motor'}});
  const before=feed(p,await until(pwm,100),'power');
  const half=feed(p,await until(pwm,200),'power');
  near(half.peak,651.7);
  // The second 100 ms spans 49 complete PWM cycles with a locked rotor.
  near((half.mah-before.mah)*36000,650*128/255+1.7);
  for (const id of ['rat01','rat01-mini','rat01-sprint']) {
    const d=await example(id);
    for (const state of ['drive-off','drive-on']) {
      const q=S.plan(d.circuit,D,state,false,d.layout.simulation),r=await until(await worker(q),200);
      const pack=feed(q,r,'drive-pack');
      if (state==='drive-off') {near(pack.peak,0);near(pack.mah,0);}
      else assert.ok(pack.peak>300);
      assert.ok(feed(q,r,'logic-5v').ma>60);
    }
  }
}
async function servos() {
  const d=await example('robot-duo');
  for (const robot of [false,true]) {
    const leg=vm.runInContext((robot?'DeckRobotSettings':'DeckLegSettings')+'.defaults()',context);
    const p=plan(d.circuit,{leg}),w=await worker(p),f=await until(w,2150);
    const motors=feed(p,f,'servo-supply');
    assert.equal(motors.unknown,robot?0:3);
    assert.ok(motors.peak>24);
    near(feed(p,f,'usb').ma,12.427+3.9+.006*3.3/5);
    if (robot) near(feed(p,await until(w,6800),'servo-supply').ma,24);
  }
  const stride=await example('robot-stride');
  const servo={idleMa:7,freeMa:80,stallMa:400};
  const opt={...stride.layout.simulation,power:{servo}};
  const drives=structuredClone(plan(stride.circuit,opt).options.drives);
  Object.assign(drives[0],{idleMa:9,freeMa:80,stallMa:500});
  const p=plan(stride.circuit,{...opt,drives}),w=await worker(p);
  near(feed(p,w.frame,'servo-supply').ma,7*7+9);
  await w.send('trigger','4');
  assert.ok(feed(p,await until(w,400),'servo-supply').peak>58);
}
async function check() {
  integration();
  await network();await pixels();await references();await instruments();
  console.log('Verified source attribution, DC loads, sensor conversions, timed display and radio activity, budgets, energy, unknowns, edited code and replay.');
  await motors();await servos();
  console.log('Verified drive isolation, braking, PWM, blocked rotors, encoder logic, STRIDE and both DUO mechanical solvers.');
}
check().catch(e=>{console.error(e);process.exitCode=1;});
