'use strict';
// Reference results from closed-form step responses. Exercise the real
// placement, resolver, compiler, stringified workers and replay planner.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,templates,B,D,P,E,worker,load,plan,src}=require('./check_components.cjs');
load('lib/laboratory');
const {lab,network}=vm.runInContext('({lab:DeckLab,network:DeckNetwork})',context);
const example=(kind='rc')=>templates.laboratory(kind);
function build(data,options={}) {
  const p=plan(data.circuit,{electrical:{...data.layout.simulation.electrical,...options}});
  assert.ok(!p.problem,p.problem);
  return p;
}
async function until(w,ms) {
  while (w.frame.now<ms && !w.frame.done) await w.send('step');
  assert.equal(w.frame.now,ms);
  return w.frame;
}
function near(actual,expected,error=1e-8) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<=error,actual+' vs '+expected+' ± '+error);
}
const read=(frame,id='capacitor')=>frame.readings.find(p=>p.id===id);
const charge=(ms,R=1001)=>5*(1-Math.exp(-ms*.001/(R*.0001)));
function wire(data,id,pin,socket) {
  B.connect(data,D,[id,pin],['breadboard',socket]);
}

async function charging() {
  const data=example(),p=build(data);
  assert.equal(p.mode,'bench');
  assert.equal(lab.resistance(p,p.routing.drive,p.routing.ground,network),null);
  const automatic=plan(data.circuit);
  assert.ok(E.same(automatic.options.electrical,p.options.electrical));
  const w=await worker(p),first=await until(w,100),c=read(first),r=read(first,'resistor');
  near(c.capacitorV,charge(100),.001);
  near(c.volts,5-r.volts);
  near(r.ma,c.ma);
  near(c.volts-c.capacitorV,c.ma*.001);
  near(c.peakMa,5000/1001);
  near(c.chargeUc,100*c.capacitorV);
  near(c.storedMj,.05*c.capacitorV**2);
  near(c.storedMj+r.heatMj+c.heatMj,5*c.chargeUc/1000,.002);
  near(first.power.feeds[0].ma,c.ma);
  near(first.electrical.leadMa,c.ma);
  near(first.electrical.lossMw,r.lossMw+c.lossMw);
  near(p.channels.read('capacitor/storedMj',first),c.storedMj);
  assert.equal(first.electrical.trace.length,101);
  const finer=read(await until(await worker(build(data,{stepUs:50})),100));
  assert.ok(Math.abs(finer.capacitorV-charge(100))<Math.abs(c.capacitorV-charge(100))*.51);
  const limited=await until(await worker(build(data,{leadOhm:1000})),100);
  near(read(limited).capacitorV,charge(100,2001),.001);
  near(limited.power.feeds[0].ma,read(limited).ma);
  const sag=plan(data.circuit,{power:{sources:[{id:'@lead',feedback:true,resistanceOhm:100}]}});
  const loaded=await until(await worker(sag),100);
  near(read(loaded).capacitorV,charge(100,1101),.005);
  near(loaded.power.feeds[0].ma,read(loaded).ma);
  assert.ok(loaded.voltage[sag.routing.drive]<5);
  const release=await worker(p);
  const before=read(release.frame).capacitorV;
  await release.send('trigger',null);
  const held=await until(release,30);
  near(read(held).capacitorV,before);
  near(held.electrical.leadMa,0);
  const off=await w.send('trigger',false);
  near(read(off).capacitorV,c.capacitorV);
  assert.ok(read(off).ma<0 && read(off).mw<0 && read(off).lossMw>0);
  const end=await until(w,200);
  near(read(end).capacitorV,c.capacitorV*Math.exp(-100/100.1),.001);
  const run=await w.send('stop'),snapshot=E.capture(p);
  E.validate({snapshot,run},data.circuit.id);
  const rebuilt=E.rebuild(JSON.parse(JSON.stringify(snapshot)));
  const replay=await until(await worker(rebuilt,null,run),200);
  assert.deepEqual(replay.readings,end.readings);
  assert.deepEqual(replay.electrical,end.electrical);
  const times=[0,1,7,10,95,100,200],ids=['capacitor/chargeUc','electrical/stored','resistor/ma'];
  const {message}=E.prepare(p,{observation:{run,times,ids}});
  const {series}=(await worker(rebuilt,null,message.replay,message.measure)).frame;
  for (const [i,id] of ids.entries()) near(series[i].values.at(-1),p.channels.read(id,end));
  near(series[0].values[5],c.chargeUc);
  assert.ok(series[2].values[5]<0);
  const broken=structuredClone(snapshot);
  broken.options.electrical.stepUs=0;
  assert.throws(()=>E.validate({snapshot:broken,run},data.circuit.id),/electrical/);
  const pulse=lab.burst(p,50,50,2);
  const samples=(await worker(p,null,pulse,{times:[50,100,150,200],ids:['capacitor/capacitorV']})).frame.series[0].values;
  const decay=Math.exp(-50/100.1);
  near(samples[0],charge(50),.001);
  near(samples[3],charge(50)*(1+decay**2)*decay,.002);
}

async function winding() {
  const data=example('rlc'),p=build(data),w=await worker(p);
  // R = 30 Ω + 1 Ω ESR, L = 1 H, C = 100 µF.
  const alpha=15.5,omega=Math.sqrt(1e4-alpha**2);
  for (const ms of [10,20,30,40,60,100]) {
    const f=await until(w,ms),t=ms*.001;
    const k=5*Math.exp(-alpha*t),s=Math.sin(omega*t);
    near(read(f).capacitorV,5-k*(Math.cos(omega*t)+alpha*s/omega),.04);
    near(read(f).ma,1000*k*s/omega,.5);
    near(read(f,'resistor').storedMj,read(f).ma**2/2000);
    if (ms===30) assert.ok(read(f).capacitorV>7.9);
    if (ms===40) assert.ok(read(f).ma<0);
  }
  await assert.rejects(w.send('trigger',null),/Open winding/);
  const rl=example('rlc');
  rl.circuit.instances.pop();
  rl.circuit.links.splice(-2);
  wire(rl,'breadboard','A5','A6');
  const f=await until(await worker(build(rl)),30);
  near(read(f,'resistor').ma,5000/30*(1-Math.exp(-.9)),.08);
  const cfg=rl.layout.simulation.electrical;
  for (const windings of [[...cfg.windings,...cfg.windings],[{id:'missing',mH:1}],[{id:'resistor',mH:-1}]])
    assert.match(plan(rl.circuit,{electrical:{...cfg,windings}}).problem,/winding/);
}

async function combinations() {
  const led=example();
  led.circuit.instances.push({id:'lamp',definition:'led'});
  wire(led,'lamp','anode','A5');
  wire(led,'lamp','cathode','A6');
  const w=await worker(build(led));
  assert.equal(read(w.frame,'lamp').lit,false);
  const lit=await until(w,120);
  near(read(lit,'lamp').ma,3000/1010);
  assert.ok(read(lit,'lamp').lit);
  near(lit.power.feeds[0].ma,read(lit,'resistor').ma);
  const open=example();
  open.circuit.instances.push({id:'lamp',definition:'led'});
  wire(open,'lamp','anode','A1');
  const lamp=read((await worker(build(open))).frame,'lamp');
  assert.equal(lamp.lit,false);
  assert.equal(lamp.volts,null);
  assert.equal(lamp.ma,null);
  near(lamp.heatMj,0);
  const parallel=example();
  parallel.circuit.instances.push({id:'second',definition:'capacitor',parameters:{capacitanceF:.0001}});
  wire(parallel,'second','1','A5');
  wire(parallel,'second','2','A6');
  const pair=await until(await worker(build(parallel)),100);
  near(read(pair).capacitorV,charge(100,2001),.001);
  near(read(pair,'resistor').ma,2*read(pair).ma);
  const floating=example();
  const cap=floating.circuit.instances.at(-1);
  floating.circuit.links.splice(-2);
  const fp=build(floating),idle=(await worker(fp)).frame;
  assert.ok(read(idle).floating);
  assert.equal(fp.channels.read('voltage/capacitor/1',idle),null);
  cap.parameters.capacitanceF=0;
  assert.match(plan(floating.circuit).problem,/capacitance/i);
  const hot=example();
  hot.circuit.instances.find(b=>b.definition==='resistor').parameters.powerW=.01;
  assert.match((await worker(build(hot))).frame.warning,/0.01 W/);
  const rated=example('rlc');
  rated.circuit.instances.at(-1).parameters.ratingV=6;
  await assert.rejects(until(await worker(build(rated)),30),/exceeds its 6 V rating/);
  const reversed=example();
  reversed.circuit.instances.at(-1).definition='polarized-capacitor';
  for (const link of reversed.circuit.links.slice(-2)) link.a[1]=link.a[1]==='1'?'−':'+';
  await assert.rejects(worker(build(reversed)),/reverse biased/);
}

async function controller() {
  const p=build(example('nano-rc'));
  assert.equal(p.mode,'nano');
  assert.match(p.routing.source,/pinMode\(A0, INPUT\)/);
  assert.equal((await until(await worker(p),100)).serial[0].text,'A0 646');
  const program=await src.build('nano','/filter.ino',
    'void setup(){ Serial.begin(115200); analogWrite(9,128); } void loop(){ delay(100); Serial.println(analogRead(A0)); }');
  const f=await until(await worker(p,program),500);
  near(read(f).capacitorV,2.5,.04);
  near(+f.serial.at(-1).text,read(f).volts/5*1023,.51);
  assert.equal(f.electrical.trace.length,321);
  const edges=f.edges.filter(e=>e.net===p.routing.gpio[9]);
  near(edges.at(-1).ms-edges.at(-3).ms,1000/490,.002);
  const over=example('nano-rc');
  over.circuit.instances.find(b=>b.definition==='resistor').parameters.resistanceOhm=30;
  const ringing=build(over,{windings:[{id:'resistor',mH:1000}]});
  await assert.rejects(until(await worker(ringing),30),/GPIO14.*0–5 V/);
  const invalid=await src.build('nano','/bad.ino','void setup(){ analogRead(12); } void loop(){delay(1);}');
  await assert.rejects(worker(p,invalid),/A0–A5/);
}

(async()=>{
  await charging();
  await winding();
  await combinations();
  await controller();
  console.log('Verified RC, RL and RLC responses, mesh and LED loads, power, polarity, replay, Nano PWM and ADC.');
})().catch(error=>{console.error(error);process.exitCode=1;});
