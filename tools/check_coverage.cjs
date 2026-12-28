'use strict';
// Check every editor pairing against the selected simulation profile. Use
// --full to additionally boot the actual offline worker for every state.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,templates,checkCircuit,load,S,D,T,R,E,P,B,src,checkPython,template,plan,worker,nano,pico}=require('./check_components.cjs');
vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
const {forResult,signals:boardSignals}=vm.runInContext('DeckBoardContacts',context);
const {reg}=vm.runInContext('({reg:DeckCapabilities})',context);
const pi='electronics_raspberry_pi_4b';
const run=(board,device,options)=>worker(plan(template(board,device),options));
const reading=f=>Object.values(f.instruments)[0];
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  return w.frame;
}

function roundTrip(doc,state,settings,p,label,frame) {
  // Use the editor's saved-run comparison after serializing and replanning.
  // Direct worker replay alone skips both the saved data and restore gate.
  const record=E.finish(E.capture(p),frame);
  const saved=JSON.parse(JSON.stringify({version:1,kind:'simulation',saved:1,...record}));
  R.validate(saved,doc.id);
  const reopened=JSON.parse(JSON.stringify({doc,settings}));
  const current=S.plan(reopened.doc,D,state,false,reopened.settings);
  assert.ok(!current.problem,label+' · '+current.problem);
  const restored=E.restore(saved.snapshot,current,reopened.settings);
  assert.ok(!restored.problem,label+' · '+restored.problem);
  const rebuilt=E.rebuild(saved.snapshot);
  assert.ok(E.matches(saved.snapshot,E.capture(rebuilt)),'Cannot restore '+label);
  const message=structuredClone(E.prepare(current,{replay:saved}).message);
  assert.deepEqual(message.replay,saved.run,label);
  assert.deepEqual(message.routing,structuredClone(p.routing),label);
}

function equivalentPlans(doc,state,settings,p,label) {
  // Compare the worker inputs, including the generated program. Display
  // labels may appear on sources and loads but cannot change their behavior.
  const inputs=plan=>JSON.parse(JSON.stringify([plan.mode,plan.controller,plan.routing],
    (key,value)=>key==='label'?undefined:value));
  const expected=inputs(p);
  const reversed={...doc,links:[...doc.links].reverse()};
  const renamed={...doc,instances:doc.instances.map(part=>({...part,label:'Display '+part.id}))};
  for (const [change,circuit] of [['link order',reversed],['labels',renamed]]) {
    const alt=S.plan(circuit,D,state,false,settings);
    assert.ok(!alt.problem,label+' · '+change+' · '+alt.problem);
    assert.deepEqual(inputs(alt),expected,label+' · '+change);
  }
}

function capabilities() {
  reg.validate(D);
  assert.equal(Object.keys(D.definitions).length,121);
  assert.equal(reg.controllers.length,13);
  assert.ok(Object.isFrozen(reg.controllers));
  assert.equal(reg.device(D.version+1,nano),undefined);
  assert.throws(()=>reg.validate({...D,version:D.version+1}),/Unsupported/);
  const defs={...D.definitions};
  const check=()=>reg.validate({...D,definitions:defs});
  defs.unknown=D.definitions[nano];
  assert.throws(check,/capabilities for unknown/);
  delete defs.unknown;
  delete defs[nano];
  assert.throws(check,/Orphan/);
  defs[nano]=structuredClone(D.definitions[nano]);
  delete defs[nano].contacts['5'];
  assert.throws(check,/contact/);
  for (const mode of ['bench','fixture','unsupported','constructor']) {
    assert.equal(reg.firmware(mode),undefined);
    assert.equal(src.valid('/Sketch.ino',mode),false);
    assert.equal(S.program(mode),undefined);
  }

  // The documented catalog is an independent check of physical contact
  // numbers. Unlike this test, a planner must never parse a pin caption.
  const relabeled=structuredClone(D);
  for (const {id,kind,board,examples} of reg.controllers) {
    const {rails,gpio,pins,railPins,program}=board;
    assert.equal(program,reg.firmware(kind));
    assert.ok(Object.isFrozen(gpio) && Object.isFrozen(rails) && Object.isFrozen(program));
    const contacts=D.definitions[id].contacts;
    for (const [pin,n] of Object.entries(gpio)) {
      assert.equal(pins[n],pin);
      const expected=id===nano?(n>=14?'A'+(n-14):'D'+n):(id===pico?'GP':'GPIO')+n;
      assert.equal(contacts[pin].label,expected,id+'/'+pin);
    }
    for (const [pin,v] of Object.entries(rails)) {
      assert.ok(railPins[v].includes(pin));
      assert.equal(({GND:0,'3V3':3.3,'5V':5,VBUS:5,VU:5})[contacts[pin].label],v,id+'/'+pin);
    }
    const python=id===pico || id.startsWith('electronics_raspberry_pi_');
    for (const mode of [kind,...examples]) {
      assert.equal(src.valid('/Sketch.ino',mode),!python);
      assert.equal(src.valid('/main.py',mode),python);
    }
    const doc=template(id,'motor_sg90'),options={components:true};
    const before=plan(doc,options);
    assert.ok(!before.problem,before.problem);
    for (const c of Object.values(relabeled.definitions[id].contacts)) c.label='GPIO13';
    const after=S.plan(doc,relabeled,doc.states[0],false,options);
    assert.ok(!after.problem,after.problem);
    assert.deepEqual(after.routing,before.routing,id+' changed when contact labels changed');
    assert.equal(after.mode,kind);
  }
  for (const [id,pins] of [[nano,['25','26']],[pico,['TP4','TP5']],[pi,['27','28']],
      ['electronics_esp12e_esp8266',['16','17','18']]]) {
    for (const pin of pins) assert.ok(!Object.hasOwn(reg.current(id).board.gpio,pin),id+'/'+pin);
  }

  const screen='electronics_esp32_2432s028r',motor='motor_n20_encoder';
  const inv=reg.inventory(D.version,[{id:'display',definition:screen},{id:'drive',definition:motor},
    {id:'unknown',definition:'electronics_unknown'}]);
  assert.equal(inv.hosts.length,0);
  assert.deepEqual([...inv.missing],['unknown']);
  inv.find('motor').pop();
  assert.equal(inv.find('motor').length,1);
  assert.equal(inv.get('drive').joint,'dc');
  assert.equal(inv.get('drive').loads[0].pin,'4');
  assert.equal(reg.current('motor_sg90').joint,'servo');
  assert.equal(reg.current('motor_rds3218').servo.current,null);
  assert.equal(reg.current('motor_feetech_st3215_c018').joint,null);
  const tb=reg.current('electronics_tb6612fng');
  assert.ok(tb.bridge && Object.isFrozen(tb.loads[1]));
  assert.deepEqual(Array.from(tb.loads,l=>[l.pin,l.suffix]),[['1',''],['2','/logic']]);
  assert.equal(reg.current('electronics_18650_cell').fixture,true);
  console.log('Verified contact maps, firmware, component roles and rejection of missing or stale capabilities.');
}

function signalMarkers() {
  const servo=plan(template(nano,'motor_sg90'),{components:true});
  const {pins,wires,focus}=boardSignals(servo,'servo/PWM');
  // The jumper and D9 share a clip with J5. Only the jumper and post are in use.
  assert.equal(servo.resolved.net('breadboard/J5'),focus);
  assert.equal(pins.get('breadboard/I5'),focus);
  assert.equal(pins.get('controller/12'),focus);
  assert.ok([...wires.values()].includes(focus));
  assert.ok(!pins.has('breadboard/J5') && !pins.has('breadboard/J13'));
  assert.ok(!pins.has('controller/15') && !pins.has('breadboard/H2'));
  const tapped=boardSignals(servo,'breadboard/J5');
  assert.equal(tapped.pins.get('breadboard/J5'),focus);
  assert.equal(tapped.pins.size,pins.size+1);

  // Two component legs can share a clip without a jumper.
  const led=plan(template(nano,'electronics_mb102_breadboard'));
  const shared=boardSignals(led,'controller/12').pins;
  assert.ok(shared.has('led/anode') && shared.has('resistor/2'));
  assert.ok(!shared.has('breadboard/A5'));

  const blank=plan(B.create(D).circuit);
  const leads=boardSignals(blank,'breadboard/E1');
  assert.deepEqual([...leads.pins.keys()].sort(),['breadboard/A1','breadboard/A6','breadboard/E1']);
  assert.equal(leads.pins.get('breadboard/E1'),leads.pins.get('breadboard/A1'));
}

async function inventory() {
  capabilities();
  signalMarkers();
  const full=process.argv.includes('--full');
  for (const id of Object.keys(D.definitions)) assert.ok(reg.device(D.version,id)?.kind,id);
  const items=new Map(templates.examples.map(item=>[item.id,item]));
  assert.equal(items.size,templates.examples.length);
  items.set(templates.motion,{id:templates.motion});
  const controllers=new Set(),covered=new Set();
  let total=0,programs=0,tests=0,complete=0,workers=0;
  for (const [id,original] of T) {
    const item=items.get(id);
    assert.ok(item,id);
    const data=await templates.clone(id);
    checkCircuit(data);
    const doc=data.circuit;
    for (const part of doc.instances) covered.add(part.definition);
    for (const state of original.states) {
      const p=S.plan(doc,D,state,false,data.layout.simulation),r=p.routing;
      const label=id+' · '+state;
      assert.ok(!p.problem,label+' · '+p.problem);
      const contacts=forResult(p.resolved);
      for (const key of p.index.keys()) {
        assert.equal(contacts.get(key).net,p.resolved.net(key),label);
        assert.ok(contacts.endpoint(key).startsWith(key),label+' missing '+key);
      }
      const {pins,wires}=boardSignals(p);
      for (const [id,net] of wires) {
        const link=contacts.link(id);
        assert.notEqual(link.kind,'cable');
        assert.equal(net,p.resolved.net(link.a),label);
        assert.equal(net,p.resolved.net(link.b),label);
      }
      for (const [key,net] of pins) {
        assert.equal(net,p.resolved.net(key),label);
        assert.ok(p.resolved.connections(key).some(l=>l.kind!=='rail' && l.kind!=='cable') ||
          key===p.options?.drive || key===p.options?.ground,
          label+' colored an empty contact '+key);
      }
      assert.ok(p.channels.outputs.size,label+' has no observation channels');
      for (const [id,channel] of p.channels.outputs) {
        assert.ok(Object.isFrozen(channel) && id && channel.id===id && channel.label && channel.unit && channel.group,label);
        assert.ok(!('path' in channel || 'factor' in channel),label);
      }
      const active=reg.inventory(D.version,p.resolved.parts);
      assert.equal(active.missing.length,0,label);
      assert.equal(active.connectionTest(doc.scope),p.mode==='fixture',label);
      assert.equal(!!reg.firmware(p.mode),!!p.controller,label);
      let frame={now:0,actions:[]};
      equivalentPlans(doc,state,data.layout.simulation,p,label);
      if (state===original.states[0]) {
        assert.equal(!!D.entries[id].fixture,!p.controller,label);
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
        checkPython(r.source,true);
        assert.equal(r.contacts[2],'3');assert.equal(r.contacts[3],'5');assert.equal(r.contacts[18],'12');
        assert.ok(!r.contacts[0] && !r.contacts[1]);
      }
      total++;
      if (full || p.mode==='fixture' || [nano,pico].includes(id.split('--')[0]) &&
          (r.instruments || r.fan || r.sts || r.relay || r.button || r.servos?.some(s=>s.rds))) {
        try {
          const w=await worker(p);
          const f=await until(w,p.mode==='fixture'?10:110);
          for (const id of p.channels.outputs.keys()) {
            const value=p.channels.read(id,f);
            assert.ok(value===null || Number.isFinite(value),label+' · '+id);
          }
          if (!p.controller) assert.ok(reading(f),label);
          if (r.fan) assert.match(reading(f),/100% duty/);
          if (r.sts) assert.match(reading(f),/goal 2304 · 0 packet errors/);
          if (r.instruments) assert.ok(f.transactions.some(t=>t.ack),label);
          if (r.button) assert.ok(f.serial[0].text.endsWith(state==='closed'?'1':'0'),label);
          frame=f.done?f:await w.send('stop');
          workers++;
        } catch (e) {throw Error(label+' · '+e.message,{cause:e});}
      }
      roundTrip(doc,state,data.layout.simulation,p,label,frame);
    }
  }
  assert.deepEqual(Object.keys(D.definitions).filter(k=>!covered.has(k)),['electronics_18650_cell']);
  assert.deepEqual([controllers.size,T.size,total,programs,tests,complete],[13,1011,1139,864,259,107]);
  console.log(controllers.size+' boards · '+programs+' programmable templates · '+tests+' connection tests · '+total+' restore, order and label checks · '+workers+' worker starts.');
}

async function devices() {
  const button=plan(template(pi,'electronics_kcd1'));
  const floating=button.routing.source.replace(', Pin.PULL_UP','');
  await assert.rejects(worker(button,{custom:true,source:floating,id:'pi'}),/floating/);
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
  const recording={version:1,kind:'simulation',saved:1,snapshot:E.capture(p),run:{now,actions}};
  R.validate(recording,display.id);
  const unplugged=structuredClone(recording);
  unplugged.snapshot.circuit.instances.find(p=>p.definition==='display_raspberry_pi_touch_2_5inch').disconnectedIn=['run'];
  assert.throws(()=>R.validate(unplugged,display.id),/input/);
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
    if (device==='electronics_18650_cell') {
      assert.throws(()=>B.connect(d,D,['battery','+'],['breadboard','A1']),/disconnected/);
      // The planner must also reject a malformed file imported directly.
      d.circuit.links.push({id:'invalid',kind:'wire',a:['battery','+'],b:['breadboard','A1']});
    } else B.connect(d,D,['battery','+'],['breadboard','A1']);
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
