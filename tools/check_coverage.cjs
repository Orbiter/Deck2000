'use strict';
// Check every editor pairing against the selected simulation profile. Use
// --full to additionally boot the actual offline worker for every state.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,P,B,src,template,plan,worker,nano,pico}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const {designer,reg}=vm.runInContext('({designer:DeckCircuitDesigner,reg:DeckBehaviors})',context);
const pi='electronics_raspberry_pi_4b';
const run=(board,device,options)=>worker(plan(template(board,device),options));
const reading=f=>Object.values(f.instruments)[0];
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  return w.frame;
}

async function inventory() {
  const full=process.argv.includes('--full');
  for (const id of Object.keys(D.definitions)) assert.ok(reg.device(D.version,id)?.kind,id);
  const items=new Map(designer.examples.map(item=>[item.id,item]));
  assert.equal(items.size,designer.examples.length);
  items.set(designer.example,{id:designer.example});
  const templates=new Map(designer.sources().map(p=>[p.id,p]));
  const controllers=new Set(),covered=new Set();
  let total=0,programs=0,tests=0,complete=0,workers=0;
  for (const [id,original] of T) {
    const item=items.get(id);
    assert.ok(item,id);
    const data=await designer.clone(templates.get(id));
    designer.check(data);
    const doc=data.circuit;
    for (const part of doc.instances) covered.add(part.definition);
    for (const state of original.states) {
      const p=S.plan(doc,D,state,false,data.layout.simulation),r=p.routing;
      const label=id+' · '+state;
      assert.ok(!p.problem,label+' · '+p.problem);
      if (state===original.states[0]) {
        assert.equal(!!item.fixture,!p.controller,label);
        if (p.controller) {
          programs++;
          if (r.power.loads.every(l=>l.baseMa!=null)) complete++;
        }
      }
      if (p.controller) controllers.add(doc.instances.find(part=>part.id===p.controller).definition);
      else {
        tests++;
        assert.equal(p.mode,'fixture');
        assert.equal(S.program(p.mode,r),undefined);
        assert.ok(!r.power);
      }
      if (p.mode==='pi') {
        src.checkDuo(r.source,true);
        assert.equal(r.contacts[2],'3');assert.equal(r.contacts[3],'5');assert.equal(r.contacts[18],'12');
        assert.ok(!r.contacts[0] && !r.contacts[1]);
      }
      total++;
      if (full || p.mode==='fixture' || [nano,pico].includes(id.split('--')[0]) &&
          (r.instruments || r.fan || r.sts || r.relay || r.button || r.servos?.some(s=>s.rds))) {
        try {
          const w=await worker(p);
          const f=await until(w,p.mode==='fixture'?10:110);
          if (!p.controller) assert.ok(reading(f),label);
          if (r.fan) assert.match(reading(f),/100% duty/);
          if (r.sts) assert.match(reading(f),/goal 2304 · 0 packet errors/);
          if (r.instruments) assert.ok(f.transactions.some(t=>t.ack),label);
          if (r.button) assert.ok(f.serial[0].text.endsWith(state==='closed'?'1':'0'),label);
          workers++;
        } catch (e) {throw Error(label+' · '+e.message,{cause:e});}
      }
    }
  }
  assert.deepEqual(Object.keys(D.definitions).filter(k=>!covered.has(k)),['electronics_18650_cell']);
  assert.deepEqual([controllers.size,T.size,total,programs,tests,complete],[13,972,1100,825,259,101]);
  console.log(controllers.size+' boards · '+programs+' programmable templates · '+tests+' connection tests · '+workers+' worker starts.');
}

async function devices() {
  const button=plan(template(pi,'electronics_kcd1'));
  const floating=button.routing.source.replace(', Pin.PULL_UP','');
  await assert.rejects(worker(button,{custom:true,source:floating,adapter:S.program('pi').adapter}),/floating/);
  const doc=template(pi,'electronics_ads1115');
  const w=await worker(plan(doc));
  assert.equal(reading(w.frame),'13200 counts · 1.6500 V');
  doc.instances.find(p=>p.id==='resistor').parameters.resistanceOhm=20000;
  assert.equal(reading((await worker(plan(doc))).frame),'8800 counts · 1.1000 V');
  const shunt=await run(nano,'electronics_ina219');
  assert.match(reading(shunt.frame),/4.995 V · 50.0 mA/);
  assert.match(shunt.frame.serial[1].text,/Current mA 50.00/);
  const regulated=template(pico,'electronics_ams1117'),ldo=plan(regulated);
  const feed=ldo.routing.power.sources.findIndex(s=>s.id==='power');
  const nominal=(await worker(ldo)).frame;
  assert.match(nominal.instruments.ina219,/3.297 V · 33.0 mA/);
  assert.ok(Math.abs(nominal.power.feeds[feed].ma-3300/100.1)<.001);
  assert.equal(nominal.power.feeds[feed].unknown,1);
  // Large trial resistance forces the regulator into dropout. Solve
  // I = (5 - 1.2 - 20 * (I + .001)) / (100 + .1) independently.
  const sag=plan(regulated,{power:{sources:[{id:'power',resistanceOhm:20,feedback:true}],
    loads:[{id:'ams1117',baseMa:1,measured:false}]}});
  const loaded=(await worker(sag)).frame;
  assert.ok(Math.abs(loaded.power.feeds[feed].ma-(1+3780/120.1))<.001);
  assert.ok(loaded.voltage[sag.routing.ldo.output]<3.2);
  assert.match(reading((await run(pi,'electronics_usb_c_pd_trigger')).frame),/5 V contract/);
  for (const b of [nano,pi,pico]) {
    const servos=(await until(await run(b,'motor_sg90--pca'),130)).servos;
    assert.ok(servos[0].angle>20 && servos[1].angle< -20);
    assert.ok(Math.abs(servos[0].width-1747.04)<.01 && Math.abs(servos[1].width-1249.28)<.01);
    const rds=await run(b,'motor_rds3218--pca');
    assert.ok(Math.abs((await until(rds,130)).servos[0].width-1551.84)<.01);
    const fan=await run(b,'fan_040_040_10');
    assert.match(reading(await until(fan,610)),/60% duty · 77.0% relative speed/);
    const servo=await run(b,'motor_feetech_st3215_c018');
    assert.match(reading(await until(servo,300)),/2304 \/ 4095 · goal 2304 · 0 packet errors/);
  }
  const relay=await run(nano,'electronics_relay_5v_1ch');
  assert.match(reading(relay.frame),/LOW · COM–NC/);
  assert.match(reading(await until(relay,2050)),/HIGH · COM–NO/);
  assert.match(reading((await run(pi,'electronics_relay_5v_1ch',{activeLow:true})).frame),/LOW · COM–NO/);
  const program=plan(template(nano,'motor_feetech_st3215_c018'));
  const damaged=program.routing.source.replace('adapter.write(251);','adapter.write(250);');
  const image=await src.build('nano','/servo.ino',damaged);
  assert.match(reading(await until(await worker(program,image),100)),/1 packet error/);
  console.log('Verified divider response, shunt readings, regulated output, PD status, dual servo timing, fan inertia, relay polarity and ST packets.');
}

async function connections() {
  const display=template(pi,'display_raspberry_pi_touch_2_5inch'),p=plan(display);
  const w=await worker(p);
  await w.send('trigger',{touch:[20,70]});
  await until(w,230);
  const {media,now,actions}=await w.send('stop');
  assert.deepEqual(media,{frame:2,touch:[20,70]});
  const recording={version:1,kind:'simulation',saved:1,snapshot:R.inputs(display,'run',p,false),run:{now,actions}};
  R.validate(recording,display.id);
  const replay=await worker(p,null,recording.run);
  assert.deepEqual((await until(replay,now)).media,media);
  actions[0].value.touch[0]=101;
  assert.throws(()=>R.validate(recording,display.id),/input/);
  const supply=template(nano,'electronics_d24v50f5--holder');
  for (const [state,v] of [['verify-input',11.1],['verify-output',5]]) {
    const f=(await worker(S.plan(supply,D,state))).frame;
    assert.ok(Object.values(f.instruments).includes(v+' V · nominal, open circuit'));
  }
  const bypass=structuredClone(T.get(nano+'--electronics_d24v50f5--holder'));
  bypass.links.push({id:'bypass',kind:'wire',a:['fuse-2','1'],b:['fuse-2','2'],states:['run']});
  assert.ok(plan(bypass).problem);
  const pd=structuredClone(T.get(nano+'--electronics_usb_c_pd_trigger'));
  pd.links.find(l=>l.a[0]==='meter').states=['run','measure'];
  assert.ok(plan(pd).problem);
  for (const device of ['electronics_18650_cell','electronics_3s_18650_holder']) {
    const d=B.create(D);
    d.circuit.instances.push({id:'battery',definition:device});
    assert.match(reading((await worker(plan(d.circuit))).frame),/Isolated/);
    B.connect(d,D,['battery','+'],['breadboard','A1']);
    assert.ok(plan(d.circuit).problem);
  }
  for (const [board,device,state,pin] of [
    [pi,'display_hdmi_9inch_pcb800168','run','touchboard/USB'],
    [pi,'display_raspberry_pi_touch_2_7inch','run','touch/GND'],
    [pi,'electronics_ov5647_wide','run','controller/camera'],
    [pi,'electronics_ads1115','run','ads1115/5'],
    [pi,'electronics_pca9685','run','pca9685/T1'],
    [pi,'fan_040_040_10','run','fan/PWM'],
    [pi,'electronics_relay_5v_1ch','run','tc4420/6'],
    [nano,'electronics_header_1x8','unpowered','header_1x8/1'],
    [nano,'electronics_lm2596','verify-output','meter/−'],
    [nano,'electronics_tp4056_usb_c','charge','pack/+'],
    [nano,'electronics_d24v50f5--holder','run','fuse-2/2']
  ]) {
    const doc=structuredClone(T.get(board+'--'+device));
    assert.ok(!S.plan(doc,D,state).problem,device);
    doc.links=doc.links.filter(l=>![l.a,l.b].some(e=>e.join('/')===pin));
    assert.ok(S.plan(doc,D,state).problem,'Missing '+pin+' in '+device);
  }
  console.log('Verified touch replay, meter states, isolation and rejected open circuits and missing cables.');
}
(async()=>{await devices();await connections();await inventory();})().catch(e=>{console.error(e);process.exitCode=1;});

