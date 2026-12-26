'use strict';
// Exercise the actual offline loader with the browser worker globals and
// no network, Node filesystem or Python installation in the guest.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const reference=require('./simulation/duo-reference.json');
const lib=vm.createContext({structuredClone});
require('./simulation/build_duo.cjs').check();
for (const name of ['lib/circuit','lib/board','circuits/catalog','circuits/robots',
  ...['source','environment','sensors','sensor-programs','mobile','dc-plan','dc-programs','drivetrain','components','servos','mechanism','esp32','esp8266','instruments','fixtures','power','interface-plan','peripherals','interface-programs','behaviors','duo-plan','duo-program','duo','duo-leg','leg','robot','vendor/micropython','mpu6050','engine','recording'].map(s=>'lib/simulation/'+s)]) {
  const file=path.resolve(__dirname,'../docs',name+'.js');
  vm.runInContext(fs.readFileSync(file,'utf8'),lib,{filename:file});
}
const {S,B,catalog,doc,R}=vm.runInContext('({S:DeckSimulation,B:DeckBoard,catalog:DeckCircuitCatalog,doc:DeckCircuitDocuments.get("robot-duo"),R:DeckRecording})',lib);
const copy=()=>B.create(catalog,doc);
const board=copy(), before=JSON.stringify(board);
const plan=(data=board,options={},fault=false)=>S.plan(data.circuit,catalog,'run',fault,options);
const normal=plan();
assert.ok(!normal.problem,normal.problem);
assert.equal(normal.mode,'duo');
assert.equal(normal.support.controller,'Raspberry Pi Pico 2');
assert.equal(normal.support.runtime,'MicroPython · WebAssembly');
assert.equal(normal.controller,'pico');
assert.equal(normal.routing.bus[0].upstream,normal.index.get('pico/6'));
assert.equal(normal.routing.bus[1].upstream,normal.index.get('pico/7'));
for (const [i,line] of normal.routing.bus.entries()) {
  assert.ok(line.connected && line.range===line.upstream);
  assert.equal(line.downstream,normal.index.get('imu/'+(4-i)));
  assert.equal(line.upstream,normal.index.get('breadboard/J'+(26+i)));
}
for (const [i,no] of ['9','10','11','12','14','15'].entries()) {
  assert.equal(normal.index.get('pico/'+no),normal.routing.gpio[i+6]);
  assert.equal(normal.routing.servos[i].input,normal.routing.gpio[i+6]);
}
const original=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../docs/models/robot-duo/circuit.json'),'utf8'));
assert.deepEqual(structuredClone(doc),original);

function context() {
  const c=vm.createContext({URL,atob,TextDecoder,TextEncoder,console,performance,
    WorkerGlobalScope:class {},crypto:require('node:crypto').webcrypto,
    setTimeout,clearTimeout,setInterval,clearInterval});
  c.self=c;
  return c;
}
const runtime=vm.runInContext('[DeckTerrain,DeckWorldVector,DeckWorldFields,DeckWorldValid,DeckEnvironment,DeckI2CInstrument,DeckLoadMicroPython,DeckDuo,DeckMPU6050,DeckActuator,DeckServoSystem,DeckDrive,DeckLeg,DeckRobotIMU,DeckRobot].map(f=>f.toString()).join("\\n")',lib);
const compiled=new vm.Script(runtime);
async function start(p=normal,image=S.program('duo')) {
  assert.ok(!p.problem,p.problem);
  const c=context();
  compiled.runInContext(c);
  const run=await c.DeckDuo(p.routing,image,c.DeckMPU6050);
  return async (ms,input)=>{
    if (input) run.trigger(input);
    while (!run.finished && run.now<ms) await run.advance(Math.min(100,ms-run.now));
    return structuredClone(run.snapshot(true));
  };
}
async function replay(p,recording) {
  const c=context();
  let tick,last;
  c.setInterval=fn=>{tick=fn; return 1;};
  c.clearInterval=()=>{tick=null;};
  c.postMessage=data=>{last=structuredClone(data);};
  vm.runInContext(S.workerSource('duo'),c);
  const send=(type,args)=>c.onmessage({data:{type,...args}});
  await send('start',{routing:p.routing,replay:recording,step:!recording});
  if (!recording) {
    assert.equal(last.now,10);
    assert.ok(last.paused && !tick);
    await send('step');
    assert.equal(last.now,20);
    await send('resume');
  }
  const robot=p.options.leg?.side==='robot';
  for (let i=0;tick && i<350;i++) {
    await send('displayed');
    await tick();
    if (!recording && last.now===1700) await send('trigger',{value:robot?-1:[10,0,-12]});
    if (!recording && last.now===2300) await send('trigger',{value:robot?1:[0,0,0]});
    if (!recording && robot && last.now===2600) {
      await send('pause');
      assert.equal(last.paused,true);
      await send('step');
      assert.equal(last.now,2610);
      await send('resume');
    }
  }
  assert.ok(last.done && !tick,last.error);
  return last;
}
async function robotChecks(id) {
  const base=vm.runInContext('DeckRobotSettings.defaults()',lib);
  const test=(options={},failure)=>plan(board,{leg:{...base,...options},failure},!!failure);
  const run=async (o,f)=> (await start(test(o,f)))(7000);
  const event=(s,key,ms)=>s.trace.find(r=>r.event===key && r.ms===ms);
  const trial=await run(), level=await run({pushN:0});
  assert.equal(trial.now,6363);
  assert.equal(trial.feedback,188);
  assert.equal(trial.phase,'Complete');
  assert.equal(trial.leg.angle.length,6);
  assert.ok(trial.leg.released && trial.leg.torque.every(t=>t===0));
  assert.equal(trial.trace.at(-1).ms,6363);
  assert.ok(trial.trace.every((r,i)=>r.sampledUs<=r.ms*1000 && (!i || r.ms>=trial.trace[i-1].ms)));
  assert.deepEqual(trial.trace.filter(r=>r.ms<=2300),level.trace.filter(r=>r.ms<=2300));
  const measured=event(trial,'IMU',2315);
  assert.equal(measured.sampledUs,2315000);
  assert.notDeepEqual(measured.imuBytes,event(level,'IMU',2315).imuBytes);
  assert.notDeepEqual(event(trial,'Controller',2315).outputUs,event(level,'Controller',2315).outputUs);
  // A change in the editor must reach both the PWM outputs and the
  // simulated mechanism. The calibrated IMU then observes the new motion.
  const image=S.program('duo');
  const still={...image,custom:true,source:image.source.replace('duration = PERIOD*cycles','scale = 0\n        duration = PERIOD*cycles')};
  const noGait=await (await start(test(),still))(7000);
  assert.equal(noGait.released,6);
  assert.deepEqual(event(noGait,'Controller',2315).outputUs,Array(6).fill(1500));
  assert.notDeepEqual(event(noGait,'Controller',2315).outputUs,event(trial,'Controller',2315).outputUs);
  assert.notDeepEqual(event(noGait,'IMU',2315).imuBytes,measured.imuBytes);
  const broken=await run({},'break-sda');
  assert.ok(event(broken,'NACK',2315) && !event(broken,'Controller',2315));
  assert.equal(broken.released,6);
  assert.equal(broken.phase,'Shutdown');
  assert.ok((await run({},'sda')).leg.held);
  const p=test();
  const live=await replay(p), again=await replay(p,live);
  assert.deepEqual(live.trace,again.trace);
  assert.deepEqual(live.leg,again.leg);
  const snapshot=R.inputs({...board.circuit,id},'run',p,false);
  const project={version:1,kind:'simulation',saved:1,snapshot,run:live};
  R.validate(project,id);
  assert.throws(()=>R.validate({...project,run:{...live,actions:[{ms:2000,value:[1,0,0]}]}},id),/input/);
  assert.ok(test({support:'none'}).problem);
  assert.ok(test({pushN:Infinity}).problem);
  assert.ok(test({grams:base.grams.slice(1)}).problem);
  for (const playback of [false,true]) {
    const nominal=playback?await run({playback}):trial;
    const slick=await run({playback,friction:.08});
    const loaded=await run({playback,payloadG:50});
    assert.ok(slick.leg.slip[0]>nominal.leg.slip[0]);
    assert.ok(loaded.leg.peakForce>nominal.leg.peakForce);
    if (playback) for (const s of [nominal,slick,loaded])
      assert.deepEqual(s.trace.filter(t=>t.event==='Reference').map(t=>[t.ms,...t.outputUs]),reference.slice(0,-1));
    assert.ok(nominal.trace.some(t=>t.supportN>0));
    assert.ok(nominal.trace.some(t=>t.feetN.every(n=>n>0)));
  }
  const free=await run({support:'free'});
  assert.equal(free.leg.fallen,false);
  assert.ok(free.trace.every(t=>!t.supportN && !t.supportNm));
  const fall=await run({support:'free',pushN:2});
  assert.ok(fall.leg.fallen && fall.leg.position[2]<80 && fall.leg.chassis>0);
  // Changing the torso mass can change which guard trips first. Check
  // the actual accelerometer sample against the limits in duo.py.
  const fault=fall.trace.find(t=>t.event==='Fault');
  const bytes=Buffer.from(fault.imuBytes);
  const [ax,ay,az]=[0,2,4].map(i=>bytes.readInt16BE(i)/16384);
  const magnitude=Math.hypot(ax,ay,az);
  assert.equal(fall.failure,az<=0 || magnitude<=.5 || magnitude>=1.5
    ? 'Invalid gravity vector' : 'Tilt or rate limit');
  console.log('Free fall test at '+fault.ms+' ms · '+magnitude.toFixed(3)+' g · '+fall.failure);
  assert.ok(fall.released===6 && fall.trace.some(t=>t.event==='Passive'));
  console.log('Verified whole DUO, disturbance → IMU → live PWM, SDA interruption, pause, replay, recorded gait, load, slip, shutdown and fall.');
}
async function check() {
  const originalImage=S.program('duo');
  const edited={...originalImage,custom:true,source:originalImage.source.replace('PERIOD = 3200','PERIOD = 1600')
    .replace('bias = calibrate',"print('Edited')\n    bias = calibrate")};
  const sources=vm.runInContext('DeckSources',lib);
  const guard=plan(board,{guard:true});
  const guardImage=S.program('duo',guard.routing);
  sources.checkDuo(guardImage.source);
  const guarded=await start(guard);
  assert.equal((await guarded(1740)).environment.sensors[0].value,446);
  const stop=await guarded(3000,{world:{distance:220}});
  assert.ok(stop.serial.some(e=>e.text==='Obstacle mm 166'));
  assert.ok(stop.now<2400 && stop.released===6 && !stop.active);
  const empty=plan(board,{guard:true,environment:{width:0}});
  const blind=await (await start(empty,{...guardImage,custom:true}))(2400);
  assert.ok(blind.serial.some(e=>e.text.includes('No return')));
  assert.equal(blind.released,6);
  const isolated=copy();
  B.eraseLink(isolated,'w64');
  const nack=await (await start(plan(isolated,{guard:true})))(1800);
  assert.match(nack.failure,/I2C register write failed/);
  assert.ok(!nack.rangeConnected && !nack.enabled);
  const body=vm.runInContext('DeckRobotSettings.defaults()',lib);
  const mounted=await start(plan(board,{leg:body,guard:true}));
  const initial=(await mounted(1150)).environment.sensors[0].beam;
  const moving=await mounted(1600);
  assert.notDeepEqual(moving.environment.sensors[0].beam.origin,initial.origin);
  assert.ok(moving.trace.some(row=>row.rangeMm>0));
  console.log('Verified mounted DUO range, obstacle and no-return responses, edited program and independent range NACK.');
  sources.checkDuo(edited.source);
  for (const text of ['import js','from sys import modules','exec("pass")','x = _deck','f = globals()','x = bus.__class__'])
    assert.throws(()=>sources.checkDuo(edited.source+'\n    '+text));
  const result=await (await start(normal,edited))(6000);
  assert.ok(result.serial.some(e=>e.text==='Edited'));
  assert.equal(result.released,6);
  assert.ok(result.now>3500 && result.now<3600);
  const unfinished={...edited,source:edited.source.replace('channel.deinit()', 'pass')};
  const attached=await (await start(normal,unfinished))(6000);
  assert.equal(attached.active,6);
  assert.equal(attached.phase,'Outputs attached');
  assert.match(attached.failure,/still attached/);
  console.log('Verified changed DUO period, print output, missing PWM cleanup and restricted imports.');
  const advance=await start();
  const pre=await advance(1149);
  assert.equal(pre.calibration,100);
  assert.equal(pre.enabled,0);
  for (const [ms,...pulses] of reference) {
    const s=await advance(ms);
    assert.equal(s.now,ms);
    assert.deepEqual(s.servos.map(v=>v.command??0),pulses,'CPython reference at '+ms+' ms');
  }
  const done=await advance(5500);
  assert.equal(done.phase,'Complete');
  assert.equal(done.environment.sensors[0].count,undefined);
  assert.equal(done.identity,104);
  assert.equal(done.feedback,188);
  assert.equal(done.released,6);
  assert.equal(done.active,0);
  assert.ok(done.servos.every(s=>s.period===20000 && s.count===201 && s.min<1500 && s.max>1500));
  const neutral=await (await start(plan(board,{scale:0})))(5500);
  assert.ok(neutral.servos.every(s=>s.min===1500 && s.max===1500));
  const full=await (await start(plan(board,{cycles:4,scale:1})))(15000);
  assert.equal(full.phase,'Complete');
  assert.equal(full.released,6);
  assert.ok(full.now>14000);
  const roll=async degrees=>{
    const jump=await start();
    await jump(1550);
    const s=await jump(2050,[degrees,0,0]);
    return s.servos[2].command;
  };
  assert.ok(await roll(-10)>await roll(0) && await roll(0)>await roll(10),'Roll feedback direction');
  for (const [fault,reason,active] of [
    ['identity','Expected MPU-6050',false],['sda','No reply',false],['scl','No reply',false],
    ['moving','level and stationary',false],['tilt','Tilt or rate',true],['rate','Tilt or rate',true],
    ['invalid','Invalid gravity',true],['deadline','Control deadline missed',true],['loss','No reply',true]
  ]) {
    const s=await (await start(plan(board,{failure:fault},true)))(2000);
    assert.ok(s.failure.includes(reason),fault+' '+s.failure);
    assert.equal(s.phase,active?'Shutdown':'Startup failed');
    assert.equal(s.enabled,active?6:0);
    assert.equal(s.released,s.enabled);
    assert.equal(s.active,0);
    if (fault==='deadline') assert.equal(s.interval,61);
  }
  const tilted=await start();
  await tilted(1600);
  assert.equal((await tilted(1650,[0,22,0])).released,6);
  const missing=id=>{
    const d=copy();
    B.eraseLink(d,id);
    return plan(d);
  };
  for (const id of ['w1','w52','w57','w60','w65','w66','w68','w69','w70'])
    assert.ok(missing(id).problem,'Expected power fault at '+id);
  for (const id of ['w50','w51','w46','w47']) {
    const s=await (await start(missing(id)))(100);
    assert.equal(s.phase,'Startup failed');
    assert.match(s.failure,/No reply/);
  }
  const open=await (await start(missing('w67')))(1800);
  assert.equal(open.servos[0].count,0);
  assert.ok(open.servos.slice(1).every(s=>s.count>0));
  const bypass=copy();
  B.connect(bypass,catalog,['servo-main-fuse','1'],['servo-main-fuse','2']);
  assert.ok(plan(bypass).problem);
  const battery=copy();
  delete battery.circuit.instances.find(p=>p.id==='battery').disconnectedIn;
  assert.ok(plan(battery).problem);
  assert.equal(JSON.stringify(board),before);
  const log=await replay(normal);
  assert.equal(log.actions.length,2);
  const repeated=await replay(normal,log);
  for (const k of ['actions','serial','phase','now','servos','edges','feedback','released'])
    assert.deepEqual(repeated[k],log[k]);
  const id='design-'+'a'.repeat(32);
  const snapshot=R.inputs({...board.circuit,id},'run',normal,false);
  const project={version:1,kind:'simulation',saved:1,snapshot,run:log};
  R.validate(project,id);
  assert.throws(()=>R.validate({...project,run:{...log,actions:[{ms:30,value:[0,0,151]}]}},id),/input/);
  assert.equal(snapshot.program.source,fs.readFileSync(path.resolve(__dirname,'../docs/models/robot-duo/duo.py'),'utf8'));
  assert.ok(normal.mechanical && !normal.routing.leg);
  const leg=vm.runInContext('DeckLegSettings.defaults()',lib);
  const loaded=plan(board,{leg,scale:.5});
  const run=await start(loaded);
  assert.ok((await run(1149)).leg.held);
  assert.deepEqual((await run(1170)).leg.pulse,[null,null,null]);
  assert.deepEqual((await run(1172)).leg.pulse,[1500,1500,1500]);
  const walking=await run(2150);
  assert.ok(walking.leg.stroke>.1 && walking.leg.peakForce>0 && walking.leg.travel>1);
  assert.ok(walking.leg.angle.every(Number.isFinite));
  const coast=await run(5163);
  assert.equal(coast.phase,'Released');
  assert.ok(coast.leg.released && coast.leg.torque.every(n=>n===0));
  const rest=await run(6000);
  assert.equal(rest.now,5763);
  assert.equal(rest.phase,'Complete');
  assert.notDeepEqual(rest.leg.angle,coast.leg.angle);
  const heavier=await (await start(plan(board,{leg:{...leg,payloadG:100},scale:.5})))(6000);
  assert.deepEqual(heavier.servos,rest.servos,'The stationary IMU input is independent of the mechanical load');
  assert.ok(heavier.leg.peakForce>rest.leg.peakForce && heavier.leg.stroke<rest.leg.stroke);
  for (const [grams,s] of [[25,rest],[100,heavier]])
    console.log('DUO left leg · 50% · '+grams+' g · '+s.leg.stroke.toFixed(2)+' mm stroke · '+s.leg.peakForce.toFixed(2)+' N peak');
  const longest=plan(board,{leg,cycles:4,scale:1});
  const multi=await (await start(longest))(16000);
  assert.equal(multi.now,full.now+600);
  assert.equal(multi.leg.history.length,200);
  R.validate({...project,snapshot:R.inputs({...board.circuit,id},'run',longest,false),
    run:{now:multi.now,actions:[]}},id);
  const disconnect=copy();
  B.eraseLink(disconnect,'w67');
  const floating=await (await start(plan(disconnect,{leg})))(2000);
  assert.equal(floating.leg.command[0],null);
  assert.equal(floating.leg.torque[0],0);
  const swapped=copy();
  const [a,b]=['w67','w71'].map(id=>swapped.circuit.links.find(l=>l.id===id));
  [a.a,b.a]=[b.a,a.a];
  const crossed=await (await start(plan(swapped,{leg,scale:.5})))(2150);
  assert.notEqual(walking.leg.pulse[0],walking.leg.pulse[1]);
  assert.deepEqual(crossed.leg.pulse, [walking.leg.pulse[1],walking.leg.pulse[0],walking.leg.pulse[2]]);
  const right=vm.runInContext('DeckLegSettings.defaults("right")',lib);
  const r=await (await start(plan(board,{leg:{...right,delayMs:0,deadbandUs:0}})))(2150);
  assert.deepEqual(r.leg.pulse,r.servos.slice(3).map(s=>s.width));
  for (const failure of ['sda','deadline']) {
    const s=await (await start(plan(board,{leg,failure},true)))(3000);
    assert.equal(s.leg.held,failure==='sda');
    assert.equal(s.leg.released,failure==='deadline');
    assert.deepEqual(s.leg.torque,[0,0,0]);
  }
  const saved=await replay(loaded);
  assert.deepEqual((await replay(loaded,saved)).leg,saved.leg);
  const loadedProject={...project,run:saved,snapshot:R.inputs({...board.circuit,id},'run',loaded,false)};
  R.validate(loadedProject,id);
  loadedProject.snapshot.options.leg={...leg,grams:[-1,...leg.grams.slice(1)]};
  assert.throws(()=>R.validate(loadedProject,id),/DUO/);
  await robotChecks(id);
  console.log('Verified DUO MicroPython, desktop trace, IMU, power, six PWM paths, faults, both leg bindings, release and worker replay.');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
