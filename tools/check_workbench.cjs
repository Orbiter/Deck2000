'use strict';
// Exercise the shared presentation boundary against real catalog projects,
// worker frames and viewer meshes. The optional browser pass uses file://.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,load,plan,worker}=require('./check_components.cjs');
const tools=require('../docs/lib/workbench-tools.js');

async function projects() {
  // check_components has already loaded every circuit bundle and the engine.
  vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
  load('lib/board-view');
  load('lib/circuit-designer');
  const designer=vm.runInContext('DeckCircuitDesigner',context);
  const clone=id=>designer.clone(designer.sources().find(e=>e.id===id));
  const copy=await clone('simulation-pan-tilt');
  const p=plan(copy.circuit,copy.layout.simulation);
  assert.ok(!p.problem,p.problem);
  const {devices,bodies}=tools.project(p);
  assert.equal(devices.get('pan'),bodies.get('pan'));
  assert.ok([...bodies.values()].some(r=>!r.part));
  const readings=tools.readings(p,'pan').map(c=>c.id);
  assert.ok(readings.includes('voltage/pan/PWM') && readings.includes('pan/angle'));
  assert.ok(!readings.some(id=>id.startsWith('tilt/')));
  const before=JSON.stringify(copy);
  const run=await worker(p),first=run.frame;
  const frames=tools.timeline(3);
  frames.append(first);
  frames.append(first);
  frames.append(await run.send('step'));
  assert.equal(frames.length,2);
  assert.equal(frames.index(first),0);
  const now=run.frame.now;
  assert.ok(Number.isFinite(p.channels.read('pan/angle',frames.at(0))));
  assert.equal(run.frame.now,now);
  frames.append(await run.send('step'));
  frames.append(await run.send('step'));
  assert.equal(frames.index(first),-1);
  assert.equal(frames.length,3);
  frames.append(await run.send('stop'));
  assert.equal(frames.at(-1),run.frame);
  assert.equal(frames.length,3);
  frames.append(first);
  assert.equal(frames.length,1);
  frames.append(null);
  assert.equal(frames.length,0);
  assert.equal(JSON.stringify(copy),before);

  // Identical text is insufficient to link two independently named objects.
  const renamed=tools.project({resolved:{parts:[{id:'camera'},{id:'pan'}]}},
    {bodies:[{id:'pan'},{id:'other'}],bindings:[{device:'camera',body:'pan'}]});
  assert.equal(renamed.bodies.get('pan'),renamed.devices.get('camera'));
  assert.equal(renamed.devices.get('pan').body,undefined);
  const duo=await clone('robot-duo');
  const robot=plan(duo.circuit,{duo:vm.runInContext('({...DeckRobotConfigs.duo.defaults,leg:DeckRobotSettings.defaults()})',context)});
  assert.ok(!robot.problem,robot.problem);
  const fixture=tools.project(robot);
  assert.equal(fixture.devices.get('pico').body.id,'pico');
  assert.equal(fixture.devices.get('left-roll').body.id,'left-roll');
  assert.ok(tools.readings(robot,'imu').some(c=>c.id==='imu/0'));
  assert.equal(fixture.devices.get('usb').body,undefined);
  const motion=plan((await clone(designer.example)).circuit);
  assert.ok(tools.readings(motion,'hc_sr501').some(c=>c.id==='motion'));
}

function pick() {
  load('lib/workbench-tools');
  const {THREE:T,selection}=vm.runInContext('({THREE,selection:DeckWorkbenchTools.selection})',context);
  const scene=new T.Group(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10);
  camera.position.z=3;
  const layers=['rear','front'].map((id,i)=>{
    const node=new T.OBJLoader().parse('v -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n');
    node.children[0].material=new T.MeshStandardMaterial();
    node.position.z=i;
    scene.add(node);
    return {id,node};
  });
  const canvas={addEventListener(k,f){this[k]=f;},removeEventListener(k){delete this[k];},
    getBoundingClientRect:()=>({left:10,top:15,width:100,height:100})};
  const clicks=[],picker=selection(id=>clicks.push(id));
  const detach=picker.attach(canvas,scene,camera,layers,()=>{});
  function click(dx=0) {
    canvas.pointerdown({button:0,clientX:60,clientY:65});
    canvas.pointerup({clientX:60+dx,clientY:65});
  }
  click();
  click(8);
  layers[1].node.position.x=2;
  click();
  assert.deepEqual(clicks,['front','rear']);
  const color=layers[0].node.children[0].material.emissive;
  const original=color.clone();
  picker.select('rear');
  assert.ok(!color.equals(original));
  detach();
  assert.ok(color.equals(original));
  assert.equal(canvas.pointerup,undefined);
}

// Check the direct launch inventory against the shipped planner and the
// source assignment read by a freshly opened personal workbench.
async function wiring() {
  const {D,T,S,src,checkPython,nano}=require('./check_components.cjs');
  const {database}=require('./check_infrastructure.cjs');
  Object.assign(context,{Blob,EventTarget,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})}});
  load('lib/workspace/vfs');
  load('lib/design-store');
  load('lib/wiring');
  load('lib/wiring-experiment');
  const {trial,designer,designs}=vm.runInContext(
    '({trial:DeckWiringExperiment,designer:DeckCircuitDesigner,designs:DeckDesignStore})',context);
  const vfs=new context.VirtualFileSystem(database());
  const store=designs.open(vfs,'circuits',designer.check);
  const boards=new Set(),full=process.argv.includes('--full');
  let launched=0,sketches=0,runs=0;
  for (const id of ['','__proto__','../models','constructor','simulation-pan-tilt'])
    await assert.rejects(trial.prepare(id),/no programmable/);
  for (const [id,entry] of Object.entries(D.entries)) {
    if (entry.fixture || !entry.guide.startsWith('wiring/')) {
      await assert.rejects(trial.prepare(id),/no programmable/);
      continue;
    }
    const before=JSON.stringify(T.get(id));
    const example=await trial.prepare(id);
    const {mode,source,path,data,states}=example;
    assert.equal(data.source,id);
    assert.equal(example.guide,entry.guide);
    assert.equal(JSON.stringify(T.get(id)),before);
    assert.notEqual(data.id,id);
    assert.equal(data.id,data.circuit.id);
    assert.ok(states.length && states.includes(data.circuit.states[0]),id);
    const sketch=await designer.guideSketch(id);
    if (sketch) {assert.equal(source,sketch);sketches++;}
    const python=path.endsWith('.py');
    if (python) checkPython(source,true);
    const program=python?{id:mode,custom:true,source}:await src.build(mode,path,source);
    const board=id.split('--')[0];
    for (const state of data.circuit.states) {
      const p=S.plan(data.circuit,D,state,false,data.layout.simulation);
      assert.equal(states.includes(state),!!p.controller,id+' '+state);
      if (!p.controller) continue;
      assert.equal(p.controller,example.controller);
      assert.equal(p.mode,mode);
      if (full || !boards.has(board)) {
        const run=await worker(p,program);
        assert.ok(run.frame.paused,id);
        runs++;
      }
    }
    boards.add(board);
    launched++;
  }
  assert.equal(boards.size,13);
  assert.ok(sketches>0 && sketches<launched);
  assert.equal((await store.list()).entries.length,0);
  const example=await trial.prepare(nano+'--motor_sg90');
  const {data,mode,path}=example;
  const edited=example.source.replace('1250','1450');
  assert.notEqual(edited,example.source);
  const program=await src.build(mode,path,edited);
  await assert.rejects(trial.save(vfs,' ',data,example,program),/name/);
  await assert.rejects(trial.save(vfs,'Wrong target',data,example,{...program,id:'pico'}),/Verify/);
  const id=await trial.save(vfs,'First test',data,example,program);
  const saved=(await store.read(id)).data;
  assert.notEqual(saved.id,data.id);
  assert.equal(saved.source,data.source);
  assert.equal(saved.name,'First test');
  const p=plan(saved.circuit,saved.layout.simulation);
  const link=src.open(vfs,id,p);
  const file=await link.read();
  assert.ok(file.startsWith('/user_simulations/'+id+'/'));
  assert.equal(await link.source(file),edited);
  const run=await worker(p,await src.build(p.mode,file,await link.source(file)));
  assert.equal(run.frame.servos[0].width,1950);
  assert.equal((await trial.prepare(data.source)).source,example.source);
  // A collision during the related write must roll back even the program.
  const collision='design-'+'a'.repeat(32);
  const oldCrypto=context.crypto;
  context.crypto={getRandomValues:bytes=>bytes.fill(0xaa)};
  try {
    await vfs.fileSystem.write('/user_circuits/'+collision+'.json','existing',{implicitParents:true});
    await assert.rejects(trial.save(vfs,'Collision',data,example,program),/already in use/);
    await assert.rejects(vfs.fileSystem.readFile('/user_simulations/'+collision+'/source.json'),{code:'ENOENT'});
  } finally { context.crypto=oldCrypto; }
  console.log(launched+' wiring variants · '+sketches+' guide sketches · '+runs+' worker starts · atomic circuit and source save.');
}

async function browser() {
  const {chromium}=require('playwright-core');
  const {pathToFileURL}=require('node:url');
  const path=require('node:path');
  const app=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    const page=await app.newPage({viewport:{width:1360,height:940}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const find=selector=>page.locator(selector),click=selector=>find(selector).click();
    const status=expected=>page.waitForFunction(value=>document.getElementById('wb-status').textContent===value,expected);
    // Direct launches have no gallery history. The guide link moves into
    // the navigation bar before the workbench can show its controls.
    const root=pathToFileURL(path.resolve(__dirname,'../docs/index.html'));
    await page.goto(new URL('simulation.html?template=electronics_arduino_nano_v3--motor_sg90',root).href);
    await page.waitForSelector('#bench:not([hidden]), #wb-error:not([hidden])');
    assert.equal(await find('#wb-error').textContent(),'');
    const guide=find('.object-bar #wb-edit');
    assert.equal(await guide.innerText(),'Wiring guide');
    assert.equal(await guide.getAttribute('href'),'wiring/arduino-nano-v3-to-sg90-servo.html');
    const empty=find('#circuit-board :is([data-end="breadboard/J5"],[data-end="breadboard/J13"],[data-end="controller/15"])');
    const neutral=()=>empty.evaluateAll(nodes=>nodes.length===3 && nodes.every(n=>!n.dataset.signal && !n.dataset.probed));
    assert.ok(await neutral());
    await click('#sim-step');
    await status('Paused');
    assert.ok(await neutral());
    assert.ok(await find('[data-end="breadboard/I5"]').getAttribute('data-signal'));
    const plug=find('[data-socket="breadboard/I5"]');
    await plug.dragTo(find('[data-end="breadboard/I6"]'));
    await status('Idle');
    await find('[data-socket="breadboard/I6"]').waitFor();
    await click('#wb-undo');
    await plug.waitFor();
    await guide.click();
    assert.equal(page.url(),new URL('wiring/arduino-nano-v3-to-sg90-servo.html',root).href);
    await page.goto(root.href);
    await click('#nav-user_circuits');
    await click('a[href="simulation.html"]');
    await click('#wb-starters button:has-text("DUO biped")');
    await status('Idle');
    await click('[data-dock=twin]');
    await click('#twin-run');
    await page.waitForFunction(()=>document.getElementById('twin-state').textContent.includes('Software checks passed'));
    assert.match(await find('#twin-state').innerText(),/Physical validation pending/);
    assert.ok(await find('#twin-export').isEnabled());
    await click('#twin-protocol summary');
    await find('#twin-setup').fill('Browser fixture');
    await find('#twin-basis').fill('Test limits only');
    for (const field of await find('#twin-limits input').all())
      await field.fill((await field.getAttribute('aria-label'))?.endsWith('limit')?'12':'10');
    await click('#twin-lock');
    await page.waitForFunction(()=>document.getElementById('twin-locked').textContent.includes('Registered'));
    assert.ok(await find('#twin-trial').isEnabled());
    await find('#wb-project').selectOption('');
    await click('#wb-starters button:has-text("Nano RC filter")');
    await status('Idle');
    assert.ok(await find('[data-dock=twin]').isHidden());
    await click('[data-dock=debug]');
    await click('#sim-debug-start');
    await status('Paused');
    await find('#sim-debug-code .debug-row[data-current=true]').waitFor();
    assert.match(await find('#sim-debug-location').innerText(),/setup/);
    const serial=find('#sim-debug-code .debug-row').filter({hasText:'Serial.print("A0 "'});
    await serial.locator('button').click();
    await page.waitForFunction(()=>document.querySelector('#sim-debug-breaks').textContent.includes('Breakpoints ·'));
    await click('#sim-debug-resume');
    await page.waitForFunction(()=>document.querySelector('#sim-debug-status').textContent.includes('Breakpoint · 100 ms'));
    await find('#sim-debug-watch').fill('high');
    assert.match(await find('#sim-debug-values').innerText(),/high.*true/);
    await click('#sim-debug-stop');
    await status('Stopped');
    assert.ok(await find('#sim-replay').isDisabled());
    await find('#wb-project').selectOption('');
    await click('#wb-starters button:has-text("RC charging")');
    await status('Idle');
    await find('#sim-electrical-apply').waitFor();
    await click('#sim-step');
    await status('Paused');
    assert.match(await find('#sim-electrical-charge').innerText(),/0\.47\d+ V/);
    assert.equal(await find('#sim-electrical-rows tr').count(),2);
    assert.match(await find('#sim-electrical-voltage').getAttribute('d'),/^M.*L/);
    assert.ok(await find('#sim-electrical-apply').isDisabled());
    await click('#sim-stop');
    await status('Stopped');
    await find('#wb-project').selectOption('');
    await click('#wb-starters button:has-text("Voltage divider")');
    await find('#sim-run').waitFor();
    await click('#sim-step');
    await status('Paused');
    assert.equal(await find('#lab-value').innerText(),'2.5 V');
    await find('#lab-mode').selectOption('resistance');
    assert.equal(await find('#lab-value').innerText(),'1000 Ω');
    await click('#sim-stop');
    await status('Stopped');
    await click('[data-dock="tolerance"]');
    await find('#sim-tolerance-method').selectOption('corners');
    await find('#sim-tolerance-low').fill('2.4');
    await find('#sim-tolerance-high').fill('2.6');
    await click('#sim-tolerance-run');
    await page.waitForFunction(()=>document.querySelector('#sim-tolerance-status').textContent.includes('Finished'));
    assert.equal(await find('#sim-tolerance-result tbody tr').count(),5);
    assert.equal(await find('#sim-tolerance-result tbody .tolerance-alert').count(),2);
    await find('#sim-tolerance-result tbody button').nth(1).click();
    assert.match(await find('.tolerance-detail').innerText(),/Build 1 · 2.5 V/);
    await click('#sim-tolerance-save');
    await find('#sim-tolerance-restore').waitFor();
    await click('[data-dock="opt"]');
    await find('#sim-opt-axes [data-field=step]').fill('100');
    await click('#sim-opt-import');
    await click('#sim-opt-run');
    await page.waitForFunction(()=>document.querySelector('#sim-opt-status').textContent.includes('Finished'));
    assert.equal(await find('#sim-opt-result tbody tr').count(),11);
    assert.match(await find('.opt-detail').innerText(),/1000 → 1500/);
    await click('#sim-opt-save');
    await find('#sim-opt-restore').waitFor();
    await click('#sim-opt-apply');
    await page.waitForFunction(()=>document.querySelector('#sim-opt-status').textContent.includes('Applied'));
    await status('Stopped');
    await click('[data-dock="lab"]');
    await find('#lab-mode').selectOption('volts');
    assert.equal(await find('#lab-value').innerText(),'2 V');
    await click('#wb-undo');
    await status('Idle');
    await click('#sim-step');
    await status('Paused');
    assert.equal(await find('#lab-value').innerText(),'2.5 V');
    await click('#sim-stop');
    await status('Stopped');
    await click('[data-dock="measurements"]');
    await click('#me-example');
    await click('#me-preview');
    await find('#me-review').waitFor();
    assert.equal(await find('#me-confirm').isVisible(),false);
    await click('#me-clear');
    await find('#me-text').fill('ms,voltage/breadboard/A5,resistor/ma\n0,2.52,2.5\n5,2.49,\n10,2.5,2.52');
    await click('#me-parse');
    await click('#me-add');
    for (const field of await find('#me-fields input').all()) await field.fill('0.03');
    const inputs={name:'Offline fixture',specimen:'Test',instrument:'Synthetic',volts:'5',notes:'Browser regression fixture'};
    for (const [k,v] of Object.entries(inputs)) await find('#me-'+k).fill(v);
    await click('#me-preview');
    await find('#me-confirm').waitFor();
    assert.match(await find('#me-title').innerText(),/2 \/ 2 within tolerance/);
    await find('#me-real').check();
    await click('#me-save');
    await find('#me-log summary').waitFor();
    await click('#me-reload');
    await find('#me-reload:enabled').waitFor();
    await click('#me-log summary');
    await click('#me-log button:has-text("Compare again")');
    await find('#me-review').waitFor();
    assert.match(await find('#me-count').innerText(),/2 \/ 16/);
    await click('[data-dock="lab"]');
    await find('#lab-tool').selectOption('generator');
    await click('#lab-burst');
    await page.waitForFunction(()=>document.getElementById('wb-clock').textContent==='0.200 s');
    await status('Stopped');
    assert.equal(await find('#lab-results tbody td').nth(1).innerText(),'50');
    await click('#lab-size');
    assert.ok(!await find('#wb-stage').isVisible());
    await click('#lab-size');
    await find('#lab-tool').selectOption('scope');
    await click('#lab-probes button:first-child');
    await find('#lab-pin').selectOption('breadboard/A5');
    assert.equal(await find('#sim-probe').inputValue(),'breadboard/A5');
    await find('#lab-tool').selectOption('logger');
    const download=page.waitForEvent('download');
    await click('#lab-export');
    assert.match((await download).suggestedFilename(),/^lab-logger-.*csv$/);
    await find('#wb-project').selectOption('');
    await click('#wb-starters button:has-text("Pan and tilt")');
    await status('Idle');
    await find('#sim-run').waitFor();
    assert.equal(await find('#wb-views').getAttribute('data-layout'),'split');
    await click('#wb-tree button:has-text("pan · pan")');
    assert.equal(await find('[data-current][data-part]').getAttribute('data-part'),'pan');
    assert.equal(await find('#sim-probe').inputValue(),'pan/PWM');
    await click('#sim-step');
    await status('Paused');
    const first=await find('#wb-clock').textContent();
    await click('#sim-step');
    await page.waitForFunction(()=>!document.getElementById('wb-prev').disabled);
    const last=await find('#wb-clock').textContent();
    assert.notEqual(first,last);
    await click('#wb-prev');
    await status('Review');
    assert.equal(await find('#wb-clock').textContent(),first);
    assert.ok(await find('#sim-run').isDisabled());
    await click('#wb-latest');
    await status('Paused');
    assert.equal(await find('#wb-clock').textContent(),last);
    await click('#sim-stop');
    await status('Stopped');
    await click('#sim-replay');
    await status('Stopped');
    assert.equal(await find('#wb-clock').textContent(),last);
    await click('[data-dock=mechanics]');
    assert.match(await find('#sim-rigid-overview').innerText(),/3 rigid links.*31 parts/);
    await find('#sim-rigid-support').selectOption('free');
    await find('#sim-rigid-gravity').fill('9.81');
    await click('#sim-rigid-apply');
    await status('Idle');
    await click('#sim-rigid-mark');
    await click('#sim-step');
    await status('Paused');
    assert.match(await find('#sim-rigid-live').innerText(),/-98\.1/);
    await click('#sim-stop');
    await status('Stopped');
    await click('#sim-rigid-reset');
    await status('Idle');
    assert.equal(await find('#sim-rigid-status').innerText(),'Fixed base');
    await click('[data-dock=world]');
    await click('#sim-terrain-title');
    await find('#sim-terrain-layout').selectOption('drop');
    await find('#sim-terrain-part').waitFor();
    assert.equal(await find('#sim-terrain-part').inputValue(),'cradle');
    await click('#sim-step');
    await status('Paused');
    assert.match(await find('#sim-moving').innerText(),/Ball 2.*98\.1 mm/);
    await click('#sim-stop');
    await status('Stopped');
    await click('#sim-world-default');
    await status('Idle');
    await click('[data-dock=program]');
    await click('#sim-copy-source');
    await click('#wb-write');
    const text=await find('#wb-editor').inputValue();
    await find('#wb-editor').fill('void setup() {');
    await click('#wb-commit');
    await page.waitForFunction(()=>!document.getElementById('wb-commit').disabled &&
      !!document.getElementById('wb-build').textContent);
    assert.ok(await find('#wb-editor').isVisible());
    await find('#wb-editor').fill(text+'\n// workbench test\n');
    await click('#wb-commit');
    await page.waitForFunction(()=>document.getElementById('sim-code').textContent.includes('workbench test'));
    await click('#wb-stage [data-view=board]');
    await page.waitForFunction(async()=>(await (await window.vfsReady).get('simulation.layout').catch(()=>null))?.view==='board');
    await page.reload();
    await find('#sim-run').waitFor();
    assert.equal(await find('#wb-views').getAttribute('data-layout'),'board');
    await page.setViewportSize({width:375,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    async function checkCircuitTabs(current) {
      const tabs=find('.object-bar .object-nav');
      await tabs.waitFor();
      assert.deepEqual(await tabs.locator('a,button').allTextContents(),['Edit Circuit','Workbench']);
      assert.equal(await tabs.locator('[aria-current]').innerText(),current);
    }
    await checkCircuitTabs('Workbench');
    await click('#wb-edit');
    await checkCircuitTabs('Edit Circuit');
    await click('#open-workbench');
    await checkCircuitTabs('Workbench');
    await find('#sim-run').waitFor();
    // Enter through a shared guide and carry its selected physical variant
    // into the experiment without writing a design or touching a saved sketch.
    const visit=file=>page.goto(pathToFileURL(path.resolve(__dirname,'../docs/wiring',file+'.html')).href);
    const files=()=>page.evaluate(async()=>(await (await window.vfsReady).ls('/')).filter(f=>!f.endsWith('/')).sort());
    const before=await files();
    await visit('arduino-nano-v3-to-axial-fan');
    const template='electronics_arduino_nano_v3--fan_060_060_10';
    await find('.wiring-actions [data-variant]').selectOption(template);
    await click('[data-simulate]');
    await find('#wb-code .ace_content').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('template'),template);
    assert.ok(await find('#wb-controls').isVisible());
    assert.match(await find('#wb-source-title').innerText(),/Simulation example/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click('#wb-edit');
    await visit('arduino-nano-v3-to-max7219-8x8-led-matrix');
    await page.setViewportSize({width:1360,height:940});
    await click('[data-simulate]');
    await find('#wb-code .ace_content').waitFor();
    assert.match(await find('#wb-source-title').innerText(),/Guide sketch/);
    assert.ok((await find('#wb-code').boundingBox()).x>(await find('#wb-board').boundingBox()).x);
    const initial=await page.evaluate(()=>ace.edit('wb-code').getValue());
    await click('#sim-step');
    await status('Paused');
    const edit=text=>page.evaluate(value=>ace.edit('wb-code').setValue(value,-1),text);
    await edit('void setup() { %%% }');
    await status('Idle');
    await click('#sim-run');
    await find('#wb-result[data-error]').waitFor();
    page.once('dialog',dialog=>dialog.accept());
    await click('#wb-restore');
    assert.equal(await page.evaluate(()=>ace.edit('wb-code').getValue()),initial);
    const draft='void setup(){ Serial.begin(115200); }\nvoid loop(){ Serial.println(412); delay(100); }';
    await edit(draft);
    await click('#sim-step');
    await status('Paused');
    await click('[data-dock=serial]');
    assert.match(await find('#sim-serial').innerText(),/412/);
    await click('#sim-reset');
    assert.deepEqual(await files(),before);
    page.once('dialog',dialog=>dialog.accept('Matrix test'));
    await click('#wb-keep');
    await page.waitForURL(/simulation\.html\?circuit=design-/);
    await page.waitForFunction(()=>document.getElementById('sim-code').textContent.includes('412'));
    assert.equal(await find('#sim-code').textContent(),draft);
    assert.equal((await files()).length,before.length+3);
    assert.deepEqual(errors,[]);
  } finally {await app.close();}
}

(async()=>{
  await projects();
  await wiring();
  pick();
  console.log('Verified workbench frame review, project bindings, observation channels, 3D picking and selection cleanup.');
  if (process.argv.includes('--browser')) await browser();
})().catch(error=>{console.error(error);process.exitCode=1;});
