'use strict';

const assert=require('node:assert/strict');
const vm=require('node:vm');
const {B,D,T,S,R,plan,template,worker,context,nano,pico,E,src}=require('./check_components.cjs');
const {pot,tolerance,footprint}=vm.runInContext(
  '({pot:DeckPotentiometer,tolerance:DeckTolerance,footprint:DeckFootprints.electronics_potentiometer})',context);
const id='electronics_potentiometer',registry=B.generators(D);
assert.match(vm.runInContext('DeckPages.entries.electronics_potentiometer.aliases',context),/\bpoti\b/);
const part=doc=>doc.instances.find(p=>p.definition===id);
const dial=(doc,percent)=>{part(doc).parameters.wiperPercent=percent;return doc;};
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.000002,actual+' V vs '+expected+' V');
assert.deepEqual(structuredClone(footprint.pins),{'1':[20,86],'2':[40,86],'3':[60,86]});
assert.deepEqual([...footprint.posts],['1','2','3']);
assert.deepEqual({...registry.defaults(id)},{resistanceOhm:10000,wiperPercent:50});
for (const v of [-1,100.1,NaN,Infinity,'10',null]) assert.throws(()=>registry.resolve(id,{wiperPercent:v}));
for (const v of [0,-5,Infinity]) assert.throws(()=>registry.resolve(id,{resistanceOhm:v}));
for (const position of [0,12.5,50,100]) {
  const values={wiperPercent:position,resistanceOhm:40000};
  const {properties}=registry.resolve(id,values);
  assert.deepEqual([...pot.split(values)],[position*400,(100-position)*400]);
  assert.ok(properties.visual.svg.includes('data-wiper="'+position+'"'));
  assert.ok(properties.visual.svg.includes('rotate('+(position*2.7-135)+' 40 40)'));
  assert.deepEqual({...properties.electrical},values);
}

async function run(doc,settings) {
  const p=plan(doc,settings);
  assert.ok(!p.problem,p.problem);
  const w=await worker(p);
  while (w.frame.now<115 && !w.frame.done) await w.send('step');
  return {p,f:w.frame,volts:w.frame.voltage[p.resolved.net(part(doc),'2')]};
}
async function replay(p,w) {
  const end=await w.send('stop');
  const saved=JSON.parse(JSON.stringify(E.finish(E.capture(p),end)));
  R.validate({version:1,kind:'simulation',saved:1,...saved},p.base.document.id);
  const again=await worker(E.rebuild(saved.snapshot),undefined,saved.run);
  while (!again.frame.done) await again.send('step');
  for (const key of ['operating','adc','serial','actions','edges','voltage','readings','electrical','power'])
    assert.deepEqual(again.frame[key],end[key],key);
  return saved;
}

async function switches() {
  const sw='electronics_kcd1';
  const examples=[...T.values()].filter(c=>c.pairing?.device===sw);
  assert.equal(examples.length,13);
  for (const {pairing} of examples) {
    const doc=template(pairing.controller,sw);
    for (const state of ['open','closed']) {
      const p=S.plan(doc,D,state),w=await worker(p),c=p.routing.controls[0],closed=state==='closed';
      assert.equal(c.kind,'closed');
      assert.equal(c.initial,closed);
      assert.equal(p.base.switchClosed(p.base.find(sw)[0]),closed);
      assert.equal(w.frame.voltage[c.net],closed?0:p.routing.logic);
      const f=await w.send('trigger',{id:c.id,closed:!closed});
      assert.equal(f.voltage[c.net],closed?p.routing.logic:0);
      assert.equal(p.channels.read(c.id+'/closed',f),Number(!closed));
      if (pairing.controller===nano) {
        while (w.frame.now<510) await w.send('step');
        assert.equal(w.frame.serial.at(-1).text,'D9 switch closed '+Number(!closed));
        await replay(p,w);
      }
    }
  }
  const rat=plan(T.get('rat01'));
  assert.ok(rat.routing.supply && !rat.routing.controls);
  const value={id:rat.base.find(sw)[0].id,closed:true};
  assert.throws(()=>E.finish(E.capture(rat),{now:20,actions:[{ms:10,value}]}),/Invalid simulation input/);
  await assert.rejects((await worker(rat)).send('trigger',value),/Invalid device input/);
}
async function check() {
  await switches();
  const examples=[...T.values()].filter(c=>c.pairing?.device===id);
  assert.equal(examples.length,13);
  for (const {pairing} of examples) {
    const controller=pairing.controller;
    const doc=template(controller,id);
    assert.deepEqual({...part(doc).parameters},{resistanceOhm:10000,wiperPercent:50});
    assert.equal(doc.links.filter(l=>l.kind==='seat' && l.a[0]===part(doc).id).length,3,controller);
    const live=plan(doc),w=await worker(live);
    const change=await w.send('trigger',{id:part(doc).id,wiperPercent:25});
    assert.equal(change.now,10);
    assert.equal(live.channels.read('potentiometer/wiperPercent',change),25);
    // The ADS1115 already completed its first conversion. Its next
    // conversion follows the 500 ms delay in the generated program.
    if (controller!==nano) assert.equal(change.instrumentData.ads1115.counts,13200);
    while (w.frame.now<550) await w.send('step');
    if (controller===nano) assert.equal(live.channels.read('potentiometer/adc',w.frame),256);
    else assert.equal(w.frame.instrumentData.ads1115.counts,6600);
    for (const position of [0,25,50,100]) {
      const {p,f,volts}=await run(dial(doc,position));
      near(volts,(controller===nano?5:3.3)*position/100);
      if (controller===nano) assert.equal(f.serial[0].text,'A0 '+Math.round(1023*position/100));
      else assert.equal(f.instrumentData.ads1115.counts,264*position);
      assert.ok(p.channels.outputs.has('voltage/'+part(doc).id+'/2'));
    }
  }
  // With 5 kΩ in parallel with the bottom 5 kΩ, the tap is one third
  // of the supply. Use a manually constructed standalone breadboard.
  const data=B.create(D);
  const source=B.add(data,D,'power',{voltageV:6}),dialId=B.add(data,D,id);
  const load=B.add(data,D,'resistor',{resistanceOhm:5000});
  B.connect(data,D,[source,'+'],[dialId,'3']);
  B.connect(data,D,[source,'−'],[dialId,'1']);
  B.connect(data,D,[dialId,'2'],[load,'1']);
  B.connect(data,D,[source,'−'],[load,'2']);
  // A second instance on the same rails has its own ratio and no load.
  const second=B.add(data,D,id,{resistanceOhm:50000,wiperPercent:75});
  B.connect(data,D,[source,'+'],[second,'3']);
  B.connect(data,D,[source,'−'],[second,'1']);
  const loaded=await run(data.circuit);
  near(loaded.volts,2);
  const other=data.circuit.instances.find(p=>p.id===second);
  near(loaded.f.voltage[loaded.p.resolved.net(other,'2')],4.5);
  assert.equal(loaded.p.mode,'bench');
  const bench=await worker(loaded.p);
  await bench.send('trigger',{id:dialId,wiperPercent:25});
  near(bench.frame.voltage[loaded.p.resolved.net(part(data.circuit),'2')],6/5.5);
  await bench.send('trigger',{id:second,wiperPercent:12.5});
  near(bench.frame.voltage[loaded.p.resolved.net(other,'2')],.75);
  assert.deepEqual(bench.frame.operating,[25,12.5]);
  const saved=await replay(loaded.p,bench);
  assert.deepEqual((await worker(loaded.p)).frame.operating,[50,75]);
  assert.deepEqual(saved.run.actions.map(a=>a.ms),[10,10]);
  for (const value of [{id:second,wiperPercent:-1},{id:second,wiperPercent:101},{id:second,wiperPercent:'25'},
    {id:second,wiperPercent:40,closed:false},{id:second,closed:true},{id:load,wiperPercent:50},
    {id:'unknown',wiperPercent:50},{id:second,resistanceOhm:1}]) {
    assert.throws(()=>E.finish(saved.snapshot,{now:10,actions:[{ms:10,value}]}),/Invalid simulation input/);
    await assert.rejects((await worker(loaded.p)).send('trigger',value),/Invalid operating input/);
  }
  // The solution at a source change retains the capacitor's charge. Only
  // subsequent steps integrate the new resistance into its voltage.
  const cap=B.add(data,D,'capacitor',{capacitanceF:.00001});
  B.connect(data,D,[dialId,'2'],[cap,'1']);
  B.connect(data,D,[source,'−'],[cap,'2']);
  const rc=plan(data.circuit),transient=await worker(rc);
  const charge=()=>transient.frame.readings.find(b=>b.id===cap).chargeUc;
  const before=charge();
  await transient.send('trigger',{id:dialId,wiperPercent:85});
  near(charge(),before);
  await transient.send('step');
  assert.ok(charge()>before);
  await replay(rc,transient);
  const doc=dial(template(nano,id),25);
  part(doc).parameters.tolerancePercent=10;
  part(doc).parameters.powerW=.001;
  const {p,f}=await run(doc);
  assert.match(f.warning,/exceeded/);
  const study=tolerance.model(p),field='part/potentiometer/ohm';
  assert.equal(study.fields.get(field).percent,10);
  const changed=tolerance.variant(p,E.capture(p),study,[{id:field}],[12000]);
  assert.deepEqual(Array.from(changed.routing.resistors,b=>b.ohm),[3000,9000]);
  assert.deepEqual(Array.from(p.routing.resistors,b=>b.ohm),[2500,7500]);
  const variant=await worker(changed);
  await variant.send('trigger',{id:'potentiometer',wiperPercent:100});
  assert.deepEqual(variant.frame.readings.map(b=>b.ohm),[12000,.001]);
  await variant.send('trigger',{id:'potentiometer',wiperPercent:12.5});
  assert.deepEqual(variant.frame.readings.map(b=>b.ohm),[1500,10500]);
  assert.deepEqual(Array.from(p.routing.resistors,b=>b.ohm),[2500,7500]);
  const unsafe=await src.build('nano','/test.ino','void setup(){pinMode(A0,OUTPUT);} void loop(){delay(100);}');
  await assert.rejects(worker(p,unsafe),/high-impedance/);
  const invalid=template(pico,id);
  part(invalid).parameters.wiperPercent=101;
  assert.match(plan(invalid).problem,/wiperPercent/);
  const broken=structuredClone(T.get(pico+'--'+id));
  broken.links=broken.links.filter(l=>l.b[0]!=='potentiometer'||l.b[1]!=='2');
  assert.ok(plan(broken).problem);
  console.log('Live wipers and GPIO switches · 13 controllers, loaded and transient dividers, replay, tolerances and rejected inputs.');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
