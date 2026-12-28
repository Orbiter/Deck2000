'use strict';
// Exercise the same lazy loader and worker source as the editor and IDE.
// Use local files, a fresh context and a real offline MicroPython compiler.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto').webcrypto;
const {resolveObjectURL}=require('node:buffer');
const {context,S,D,T,E,src,plan,template,worker,nano,pico}=require('./check_components.cjs');
const {firmware:F,robots,settings,models,pages,mechanism:M,profiles}=vm.runInContext(
  '({firmware:DeckFirmware,robots:DeckRobotConfigs,settings:DeckServoSettings,models:modelCatalog,'+
  'pages:DeckPages.entries,mechanism:DeckMechanism,profiles:DeckCapabilities})',context);

function targets() {
  const modes=new Set(profiles.controllers.flatMap(d=>[d.kind,...d.examples]));
  assert.equal(modes.size,13);
  for (const mode of modes) {
    const p=profiles.firmware(mode);
    const python=['duo','pi','pico'].includes(mode);
    assert.equal(p.python,python);
    assert.equal(F.program(mode).id,mode);
    for (const edited of [true,false]) {
      const session=F.worker(mode,edited),names=new Set(session.library.map(f=>f.name));
      assert.equal(names.size,session.library.length);
      assert.equal(names.has('DeckPythonSession'),python);
      assert.equal(names.has('DeckLoadMicroPython'),python);
      assert.equal(names.has('DeckLEDC'),mode==='esp32');
      assert.equal(names.has('DeckSoftPWM'),['nano','esp8266','esp12e'].includes(mode));
      assert.equal(names.has('DeckSketch'),!python && (edited || p.component));
      assert.equal(names.has('DeckCompile'),!python && !edited && p.component);
      assert.equal(names.has('DeckRobot'),mode==='duo');
      assert.equal(session.run.name==='DeckComponentRun',p.component);
      if (p.component) assert.equal(session.processor.name,python?'DeckPicoProgram':'DeckArduinoProgram');
      if (p.backend==='avr') assert.equal(session.processor.name,edited?'DeckSketchCPU':'DeckAvr');
    }
  }
  assert.equal(F.label('motion'),'AVR subset');
  assert.match(F.label('stride'),/WebAssembly/);
  assert.match(F.label('stride',true),/bytecode/);
  assert.equal(F.label('duo',true),F.label('pico'));
  for (const mode of ['bench','fixture']) {
    assert.equal(F.program(mode),undefined);
    assert.throws(()=>S.workerSource(mode,true),/cannot run/);
  }
  for (const mode of ['__proto__','constructor','typo']) assert.throws(()=>S.workerSource(mode),/Unsupported/);
}

// Run every controller in the real DUO worker. A profile name or a change
// in the editor alone does not demonstrate a working feedback loop.
async function duoTargets() {
  const doc=T.get('robot-duo'),leg=vm.runInContext('DeckRobotSettings.defaults()',context);
  const before=JSON.stringify(doc),modes=new Set();
  const prepare=(id,settings={...leg,highStep:false})=>plan(doc,{duo:{duoTarget:id,leg:settings,cycles:1,scale:1}});
  const motors=doc.instances.filter(p=>p.definition==='motor_sg90').map(p=>p.id);
  const observe=async(p,program)=>{
    const run={now:4270,actions:[],continuous:true};
    const ids=['duo/calibration','duo/feedback','forward','left-roll/period','duo/trim','ground/0','ground/1',...motors.map(id=>id+'/width')];
    const {message}=E.prepare({...p,program},{observation:{times:[1550,3250,4270],ids,run}});
    const session=await worker({...p,routing:message.routing},program,message.replay,message.measure);
    const series=session.frame.series;
    if (!program) {
      assert.ok(series.some(s=>s.id.startsWith('ground/') && s.values.some(h=>h>0 && h<=1)));
      const trim=series.find(s=>s.id==='duo/trim').values;
      assert.equal(trim[0],null);
      assert.ok(trim.slice(1).every(n=>Number.isFinite(n) && Math.abs(n)<=2) && trim[1]!==trim[2]);
    }
    return series.filter(s=>!s.id.startsWith('ground/') && s.id!=='duo/trim').map(s=>s.values.at(-1));
  };
  for (const {id,kind,board} of profiles.controllers) {
    const p=prepare(id);
    assert.ok(!p.problem,p.problem);
    assert.equal(p.routing.duo.id,id);
    assert.equal(src.extension(p.mode),board.program.python?'.py':'.ino');
    assert.equal(p.support.controller,profiles.current(id).label);
    modes.add(p.mode);
    const pins=kind==='pico'?[6,7,8,9,10,11]:kind==='nano'?[2,3,4,5,6,7]:
      kind==='pi'?[17,27,22,23,24,25]:kind==='esp32'?
        (id.includes('heltec')?[4,5,6,2,33,15]:[4,5,6,7,15,16]):[0,1,2,3,4,5];
    assert.deepEqual([...p.routing.duo.outputs],pins);
    pins.forEach((pin,i)=>assert.equal(p.routing.gpio[pin],p.index.get(motors[i]+'/PWM')));
    const snapshot=E.capture(p);
    const saved=E.finish(snapshot,{now:4270,actions:[],continuous:true});
    assert.equal(E.rebuild(saved.snapshot).mode,p.mode);
    if (id!==pico) {
      assert.throws(()=>E.prepare(prepare(pico),{replay:saved}),/changed/);
      assert.throws(()=>E.finish({...snapshot,options:{...snapshot.options,duoTarget:pico}},saved.run),/controller/);
    }
    const [cal,count,forward,period,...widths]=await observe(p);
    assert.equal(cal,100);
    assert.equal(count,160);
    assert.ok(forward>165 && widths.every(n=>n>=1250 && n<=1750));
    const bridge=kind==='esp8266'||kind==='esp12e';
    assert.ok(Math.abs(period-(bridge?19988.48:20000))<1e-5);
    // Sample the default gait above the first ridge on both swings.
    const high=prepare(id,leg);
    const run={now:4210,actions:[],continuous:true};
    const observation={times:[3450,4210],ids:['clearance/0','clearance/1'],run};
    const {message}=E.prepare(high,{observation});
    const test=await worker({...high,routing:message.routing},undefined,message.replay,message.measure);
    for (const i of [0,1]) {
      const {values}=test.frame.series.find(row=>row.id==='clearance/'+i);
      assert.ok(values[i]>10 && values[1-i]<.5,id+' foot '+i+' gaps '+values);
    }
    if (kind==='nano') {
      const source=S.program(p.mode,p.routing).source.replace('float scale = duoScale() * ramp;', 'float scale = 0;')
        .replace('duoScale() ? trim','0 ? trim');
      const image=await src.build(p.mode,'/neutral.ino',source);
      assert.ok(Math.abs((await observe(p,image))[2])<1);
      await assert.rejects(worker(prepare(pico),image),/firmware target/);
    }
  }
  assert.equal(modes.size,13);
  assert.equal(JSON.stringify(doc),before);
  assert.match(prepare('motor_sg90').problem,/controller/);
  // Faults must reach the running sketch, including over the external
  // adapter. Both a rejected startup and an active shutdown leave PWM off.
  for (const duoTarget of [nano,'electronics_esp12e_esp8266','electronics_raspberry_pi_4b']) {
    const fault=failure=>S.plan(doc,D,'run',true,{duoTarget,leg,failure});
    const open=await worker(fault('sda'));
    assert.ok(open.frame.done && open.frame.failure && !open.frame.enabled);
    const tilted=await worker(fault('tilt'));
    for (let i=0;i<165 && !tilted.frame.released;i++) await tilted.send('step');
    assert.match(tilted.frame.failure,/Tilt or rate limit/);
    assert.equal(tilted.frame.active,0);
    assert.equal(tilted.frame.released,6);
  }
  console.log('DUO · all 13 controller profiles drove six outputs under live feedback with a loaded torso.');
}

function presets() {
  for (const [id,label] of Object.entries(D.entries)) if (label.bundle==='robots') {
    assert.equal(robots.get(id).source,id);
    const doc=T.get(id);
    const expected=id==='robot-duo'?'duo':id==='robot-stride'?'stride':undefined;
    assert.equal(robots.dedicated(id,doc.instances)?.mode,expected);
    if (expected) {
      const parts=doc.instances.filter(p=>p.definition!=='motor_sg90');
      assert.equal(robots.dedicated(id,parts),undefined);
      assert.equal(robots.dedicated(id,doc.instances.filter(p=>p.definition!==robots.get(id).controller)),undefined);
    }
  }
  assert.equal(robots.get('constructor'),undefined);
  assert.throws(()=>{robots.pip.hinges[0].pivot[0]=23;},TypeError);
  const a=M.capture(models.chick,'chick',[],pages);
  a.joints.find(j=>j.child==='neck-yoke').pivot[0]=45;
  assert.equal(M.capture(models.chick,'chick',[],pages).joints.find(j=>j.child==='neck-yoke').pivot[0],0);
  assert.equal(robots.get('rat01').rover.mass,450);
  assert.equal(robots.get('rat01-mini').rover.mass,240);
  assert.equal(robots.get('rat01-sprint').rover.mass,300);
  const assembly=M.capture(models['robot-stride'],'robot-stride',T.get('robot-stride').instances,pages);
  const doc=structuredClone(T.get('robot-stride'));
  // An opaque circuit ID cannot change handedness. A local calibration wins.
  const body='front-right-hip',id='joint1';
  const swap=pin=>{if (pin?.[0]===body) pin[0]=id;};
  doc.instances.find(p=>p.id===body).id=id;
  assembly.bindings.find(b=>b.body===body).device=id;
  for (const link of [...doc.links,...doc.requirements]) for (const pin of [link.a,link.b,link.through]) swap(pin);
  for (const bus of doc.buses) for (const line of bus.lines) line.contacts.forEach(swap);
  function gain(drives) {
    const p=plan(doc,{assembly,drives});
    assert.ok(!p.problem,p.problem);
    return p.routing.drives.find(d=>d.id===id).gain;
  }
  assert.equal(gain(),-10);
  assert.equal(gain([{...settings.defaults(id),gain:-8}]),-8);
  assert.equal(gain(),-10);
  assert.equal(plan(doc,{assembly,components:true}).mode,'nano');
}

async function editor() {
  const loaded=new Set();
  class CompilerWorker {
    constructor(url) {this.script=resolveObjectURL(url).text();}
    async postMessage(source) {
      const guest=vm.createContext({URL,atob,TextDecoder,TextEncoder,console,performance,
        WorkerGlobalScope:class {},crypto,setTimeout,clearTimeout,postMessage:data=>this.onmessage({data})});
      guest.self=guest;
      try {
        vm.runInContext(await this.script,guest);
        await guest.onmessage({data:source});
      } catch (error) {this.onerror(error);}
    }
    terminate() {}
  }
  const offline=vm.createContext({URL,Blob,TextDecoder,TextEncoder,crypto,structuredClone,console,
    setTimeout,clearTimeout,Worker:CompilerWorker,
    document:{createElement:()=>({}),head:{append(script){load(script.src);script.onload();}}}});
  function load(src) {
    assert.match(src,/^lib\/[a-z\d./-]+\.js$|^circuits\/catalog\.js$/);
    assert.ok(!loaded.has(src),src+' loaded twice');
    loaded.add(src);
    const file=path.join(__dirname,'../docs',src);
    vm.runInContext(fs.readFileSync(file,'utf8'),offline,{filename:file});
  }
  for (const file of ['lib/resources','lib/workspace/files','lib/pages','lib/circuit','lib/capabilities','circuits/catalog','lib/board-geometry','lib/circuit-connections','lib/axial-resistor','lib/potentiometer','lib/component-generators','lib/component-configurator','lib/board','lib/breadboard-parts',
    'lib/placement','lib/edit-history','lib/circuit-session','lib/model-simulations','lib/circuit-templates','lib/circuit-creation']) load(file+'.js');
  const templates=vm.runInContext('DeckCircuitTemplates',offline);
  assert.ok(![...loaded].some(name=>name.startsWith('lib/simulation/')));
  await Promise.all([templates.loadSimulator(),templates.loadSimulator()]);
  assert.ok(loaded.has('lib/simulation/modules.js'));
  const {runtime,src}=vm.runInContext('({runtime:DeckFirmware,src:DeckSources})',offline);
  assert.ok(runtime.ready('nano') && !runtime.ready('pico'));
  assert.throws(()=>runtime.worker('pi'),/Load the offline/);
  const ino=await src.build('nano','/test.ino','void setup(){} void loop(){delay(1);}');
  assert.ok(!runtime.ready('duo'));
  await Promise.all(['duo','pico','pi'].map(runtime.load));
  const code='from time import sleep_us\ndef run():\n    sleep_us(1234)\n    print("awake")';
  const image=await src.build('pico','/test.py',code);
  await assert.rejects(src.build('duo','/test.py',code),/unsupported|expected/i);
  await assert.rejects(src.build('pi','/test.py',code+'\n    3 +'),/syntax/i);
  const p=plan(template(pico,'motor_sg90'),{components:true});
  await assert.rejects(worker(p,ino),/firmware target/);
  await assert.rejects(worker(p,{...image,id:'pi'}),/firmware target/);
  await assert.rejects(worker({...p,routing:{...p.routing,python:false}},image),/firmware target/);
  const w=await worker(p,{...image,adapter:'invalid adapter'});
  assert.equal(w.frame.done,true);
  assert.deepEqual(w.frame.serial,[{ms:1.234,text:'awake'}]);
  const inspected=await worker(p,image,null,null,globalThis,true);
  assert.deepEqual(inspected.frame.debug.wake,{us:0,duration:1234});
  assert.equal(inspected.frame.now,0);
  const completed=await inspected.send('debugStep','into');
  assert.equal(completed.done,true);
  assert.deepEqual(completed.serial,w.frame.serial);
  const failing=await src.build('pico','/fault.py',code+'\n    print(1 / 0)');
  await assert.rejects(worker(p,failing),/division by zero|ZeroDivisionError/);
  assert.deepEqual((await worker(p,image)).frame.serial,w.frame.serial);
}

(async()=>{
  targets();
  presets();
  await duoTargets();
  await editor();
  console.log('Verified 13 firmware profiles, robot presets, personal drive bindings, lazy loading, compiler isolation and MicroPython suspension.');
})().catch(error=>{console.error(error);process.exitCode=1;});
