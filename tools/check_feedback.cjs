'use strict';

// Independent checks of the sampled source model in the file:// worker.
// Resistances, currents and thresholds below are synthetic experiments.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,B,R,src,plan,worker,nano,pico,template}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
for (const name of ['lib/circuit-designer','lib/simulation/duo','lib/simulation/power-view','lib/simulation/study']) load(name);
const {designer,robot,study,view}=vm.runInContext(
  '({designer:DeckCircuitDesigner,robot:DeckRobotSettings,study:DeckStudy,view:DeckPowerPanel})',context);
const example=id=>designer.clone(designer.sources().find(e=>e.id===id));
const near=(v,w,tol=1e-8)=>assert.ok(Number.isFinite(v) && Math.abs(v-w)<tol,v+' ≠ '+w);
const source=(id,resistanceOhm,extra={})=>({power:{sources:[{id,resistanceOhm,feedback:true,...extra}]}});
const feed=(p,f,id)=>f.power.feeds[p.routing.power.sources.findIndex(s=>s.id===id)];
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  const f=w.frame;
  assert.equal(f.now,t);
  for (const list of [f.power.feeds,f.power.loads]) for (const unit of ['mw','mwh'])
    near(f.power[unit],list.reduce((v,l)=>v+l[unit],0),1e-7);
  return f;
}

async function network() {
  // An unloaded converter is modeled as lossless with a fixed ratio.
  // The actual LED current flows through the series resistor only once.
  const led=template(nano,'electronics_mb102_breadboard');
  const p=plan(led,source('controller-usb',50)),w=await worker(p),f=await until(w,120);
  const v=(5-50*.019+2*50/1010)/(1+50/1010);
  near(f.power.feeds[0].volts,v);
  near(f.voltage[p.routing.gpio[9]],v);
  near(f.readings[0].ma,1000*(v-2)/1010);
  near((await until(w,1100)).power.feeds[0].volts,5-50*.019);
  const matrix=template(nano,'display_max7219_8x8');
  const m=await worker(plan(matrix,source('power',10)));
  const screen=await until(m,.5);
  assert.ok(screen.power.feeds[0].minV<5 && screen.screens[0].enabled);
  const d=B.create(D);
  d.circuit.instances.push({id:'esp',definition:'electronics_esp32_s3_devkitc_1'}, {id:'pc',definition:'usb'},
    ...['a','b'].map(id=>({id,definition:'resistor',parameters:{resistanceOhm:1000}})));
  const wire=(a,b)=>B.connect(d,D,a.split('/'),b.split('/'));
  wire('esp/usb','pc/usb');
  wire('esp/J1.1','a/1');wire('a/2','esp/J1.4');
  wire('esp/J1.4','b/1');wire('b/2','esp/J1.22');
  const adc=await src.build('esp32','/read.ino',
    'void setup(){delay(9); Serial.println(analogReadMilliVolts(4));} void loop(){delay(10);}');
  const test=await worker(plan(d.circuit,source('pc',10)),adc);
  const usb=(5-10*.06)/(1+10*(3.3/5)**2/2000);
  near(test.frame.power.feeds[0].volts,usb);
  assert.equal(Number(test.frame.serial[0].text),Math.round(1650*usb/5));
  const unknown=plan(template(pico,'electronics_433mhz_receiver'),source('power',10,{cutoffV:5}));
  const partial=feed(unknown,(await worker(unknown)).frame,'power');
  assert.equal(partial.feedback,false);
  assert.equal(partial.minV,null);
  assert.ok(unknown.routing.power.sources.find(s=>s.id==='power').suspended);
}

async function drive() {
  const d=template(nano,'motor_n20');
  const p=plan(d,source('power',4)),channel=p.routing.dc.channels[0];
  const sketch=await src.build('nano','/drive.ino',
    'void setup(){pinMode(10, OUTPUT);analogWrite(9,255);} void loop(){delay(50);}');
  const w=await worker(p,sketch);
  await w.send('trigger',{dc:{lock:'motor'}});
  const locked=await until(w,160),s=feed(p,locked,'power');
  // Independently solve the series path with 1.7 mA of driver overhead.
  const v=(6-4*.0017)/(1+4*.65/6);
  near(s.volts,v);near(s.ma,1.7+650*v/6);
  near(locked.voltage[channel.supplyNet],v);
  near(Math.max(...channel.out.map(n=>locked.voltage[n])),v);
  near(locked.drivetrain.motors[0].current,650*v/6);
  near(feed(p,locked,'controller-usb').volts,5);
  await w.send('trigger',{dc:{lock:null}});
  const free=await until(w,400);
  assert.ok(feed(p,free,'power').volts>s.volts);
  assert.ok(free.drivetrain.motors[0].rpm>0);
  const run=await w.send('stop');
  const replay=await until(await worker(p,sketch,run),400);
  assert.deepEqual(replay.power,run.power);
  assert.deepEqual(replay.drivetrain,run.drivetrain);
  const rover=await example('rat01-sprint');
  async function trial(r,state='drive-on') {
    const p=S.plan(rover.circuit,D,state,false,{...rover.layout.simulation,...source('drive-pack',r)});
    return until(await worker(p),500);
  }
  const fast=await trial(0),slow=await trial(2),off=await trial(2,'drive-off');
  assert.ok(slow.drivetrain.body.distance>0 && slow.drivetrain.body.distance<fast.drivetrain.body.distance);
  near(off.drivetrain.body.distance,0);
  near(off.power.feeds[1].ma,0);
  near(off.power.feeds[1].volts,3);
  near(slow.power.feeds[0].volts,5);
}

async function servos() {
  const d=await example('simulation-servo-sag');
  designer.check(d);
  const {circuit,layout:{simulation:opt}}=d;
  const p=plan(circuit,opt),ideal=plan(circuit,{...opt,power:{}});
  const w=await worker(p);
  const sag=await until(w,60),normal=await until(await worker(ideal),60);
  assert.ok(sag.servos[0].angle<normal.servos[0].angle-1);
  assert.equal(sag.servos[0].width,normal.servos[0].width);
  near(feed(p,sag,'usb').ma,19);
  const rail=feed(p,sag,'power');
  assert.ok(rail.volts<4.8 && rail.volts>rail.minV && rail.overMs>0);
  assert.equal(rail.trace.length,3);
  near(Math.min(...rail.trace),rail.minV);
  await w.send('pause');
  assert.deepEqual(w.frame.power,sag.power);
  const run=await w.send('stop'),snapshot=R.inputs(circuit,circuit.states[0],p,false);
  const saved={version:1,kind:'simulation',saved:1,snapshot,run:{actions:[],now:run.now}};
  R.validate(saved,circuit.id);
  const replay=await until(await worker(p,null,run),60);
  assert.deepEqual(run.power,replay.power);
  assert.deepEqual(run.servos,replay.servos);
  const output=study.model(p).outputs.get('feed/power/volts');
  const measured=await worker(p,null,run,{...output,times:[0,1,7,23,29,60]});
  near(measured.frame.values.at(-1),rail.volts);
  near(measured.frame.values[1],4.784);
  const axis=[{id:'feed/power/resistanceOhm'}];
  const settings=study.apply(opt,p,axis,[0]);
  near(settings.power.sources[0].resistanceOhm,0);
  near(opt.power.sources[0].resistanceOhm,2);
  // Fit a second, known resistance using terminal samples alone.
  const reference=plan(circuit,study.apply(opt,p,axis,[1]));
  const times=[10,28,40,60];
  const sample=await worker(reference,null,run,{...output,times});
  const trial={...saved,name:'Servo supply',role:'fit',metric:output.id,label:output.label,unit:output.unit,
    feed:'power',volts:4.8,tolerance:.001,notes:'Synthetic input',
    points:times.map((ms,i)=>[ms,sample.frame.values[i]])};
  const fit=await study.search(p,saved,[trial],{goal:'fit',axes:[{...axis[0],min:0,max:2,count:3}]},
    async(q,run,measure)=>(await worker(q,null,run,measure)).frame);
  near(fit.best.params[0],1);
  near(fit.best.score,0);
  assert.deepEqual((await until(await worker(plan(circuit,settings)),60)).servos,normal.servos);
  assert.equal(study.matches(snapshot,R.inputs(circuit,circuit.states[0],ideal,false)),false);
  for (const patch of [{feedback:'yes'},{cutoffV:0},{stopMa:-4},{resistanceOhm:Infinity}]) {
    const record=structuredClone(saved);
    Object.assign(record.snapshot.options.power.sources[0],patch);
    assert.throws(()=>R.validate(record,circuit.id));
    assert.ok(plan(circuit,record.snapshot.options).problem);
  }
  for (const [extra,ms,reason] of [[{cutoffV:4},23,'Undervoltage'],[{stopMa:200},23,'Overcurrent'],
    [{capacityMah:.00001},5,'Capacity exhausted'],[{resistanceOhm:2000},1,'Voltage collapse']]) {
    const test=plan(circuit,{...opt,...source('power',2,extra)});
    const result=await until(await worker(test),ms);
    assert.ok(result.done && result.complete);
    assert.equal(result.power.trip.reason,reason);
    assert.deepEqual((await until(await worker(test,null,result),ms)).power,result.power);
    await assert.rejects(worker(test,null,run,{...output,times:[60]}),new RegExp(reason));
  }
  const duo=await example('robot-duo');
  async function gait(r) {
    const leg={...robot.defaults(),torqueMNm:60};
    const p=plan(duo.circuit,{leg,scale:1,...source('servo-supply',r)});
    return until(await worker(p),3700);
  }
  const a=await gait(0),b=await gait(2);
  assert.notDeepEqual(a.imuBytes,b.imuBytes);
  assert.notDeepEqual(a.servos.map(s=>s.command),b.servos.map(s=>s.command));
  assert.ok(Math.abs(a.leg.attitude[0]-b.leg.attitude[0])>.01);
}

// Exercise the shared instrument with the same callbacks as both editors.
async function panel() {
  const elements=new Map();
  class Node {
    constructor() {this.options=[];this.value='';this.style={};this.dataset={};}
    set id(id) {elements.set(id,this);}
    replaceChildren() {this.options.length=0;}
    setAttribute(k,v) {this[k]=v;}
    before() {}
    add(option) {this.options.push(option);}
  }
  context.Option=class {constructor(label,value){this.label=label;this.value=value;}};
  const el=k=>elements.get('sim-'+k);
  for (const id of ['power','power-body','power-warning','power-total','clear-power']) new Node().id='sim-'+id;
  const add=parentElement=>Object.assign(new Node(),{parentElement});
  const {circuit,layout}=await example('simulation-servo-sag');
  let saved=layout.simulation;
  const save=next=>{saved=next;};
  const ui=view(el,add,add,save),p=plan(circuit,saved);
  ui.configure(circuit,p,saved);
  assert.equal(el('power-feed').value,'power');
  assert.ok(el('power-feedback').checked);
  const f=await until(await worker(p),60);
  ui.draw(f,true);
  assert.ok(el('power-feedback').disabled);
  assert.equal(el('power-minimum').textContent,feed(p,f,'power').minV.toFixed(3)+' V');
  ui.draw(f,false);
  el('power-cutoffV').value='4';
  el('power-apply').onclick();
  assert.equal(saved.power.sources[0].cutoffV,4);
  const q=plan(circuit,saved);
  ui.configure(circuit,q,saved);
  ui.draw(await until(await worker(q),23),false);
  assert.match(el('power-warning').textContent,/Undervoltage/);
  el('power-feedback').checked=false;
  el('power-feedback').onchange();
  el('power-apply').onclick();
  assert.equal(saved.power.sources[0].feedback,undefined);
  assert.equal(saved.power.sources[0].cutoffV,undefined);
  near(saved.power.sources[0].resistanceOhm,2);
  const studio=view(el,add,add,null);
  studio.configure(circuit,plan(circuit,saved),saved);
  studio.draw(null,false);
  assert.ok(el('power-feedback').disabled);
}

(async()=>{
  await network();await drive();await servos();await panel();
  console.log('Verified supply feedback through LED current, ADC, PWM, motion, DUO control, isolation, power stops, energy, calibration and replay.');
})().catch(error=>{console.error(error);process.exitCode=1;});
