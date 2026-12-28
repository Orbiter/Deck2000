'use strict';
// Exercise the shared presentation boundary against real catalog projects,
// worker frames and viewer meshes. The optional browser pass uses file://.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,templates,checkCircuit,load,plan,worker}=require('./check_components.cjs');
const tools=require('../docs/lib/workbench-tools.js');
load('lib/simulation/sync');

// Run the actual panel against a small offline view. Delay builds and
// deliver worker messages by hand so races do not depend on clock timing.
async function synchronization() {
  const {B,D,T,nano}=require('./check_components.cjs');
  const {Element,nodes,document,window,Option}=require('./simulation/editor_page.cjs').page('user_circuits.html');
  nodes.get('simulate').hidden=false;
  const streams=[];
  Object.assign(context,{performance,URL,Blob,AbortController,setTimeout,clearTimeout,document,window,Option,
    Worker:class {
      constructor(){streams.push(this);}
      postMessage(message){this.message=message;}
      terminate(){this.stopped=true;}
    }
  });
  for (const name of require('../docs/lib/simulation/modules.js').editor)
    if (name!=='lib/simulation/sync') load(name);
  const {open,mount,scope}=vm.runInContext(
    '({open:DeckCircuitSession.open,mount:DeckSimulationPanel,scope:DeckSimulationSync.scope})',context);
  function deferred() {
    let resolve,reject;
    const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});
    return {promise,resolve,reject};
  }
  const source=scope(),run=scope();
  const old=source.begin(),live=run.begin(),current=source.begin();
  assert.ok(!old() && live() && current());
  run.cancel();
  assert.ok(!live() && current());

  const data=B.create(D,T.get(nano+'--motor_sg90'));
  data.circuit.id='design-'+'a'.repeat(32);
  data.circuit.states.push('other');
  data.layout.simulation={components:true};
  const errors=[];
  let build,drawn;
  let marked,readVoltage;
  const canvas={svg:new Element(),draw(edits){drawn=edits.result;},
    mark(active){marked=active;readVoltage=null;},refresh(fn){readVoltage=fn;}};
  const panel=mount(canvas,null,{build:()=>build,error:message=>errors.push(message)});
  const draw=edits=>panel.draw(edits);
  const edits=open(data,{onChange:draw});
  draw(edits);
  const original=panel.plan;
  assert.ok(!original.problem,original.problem);
  assert.equal(original.base,drawn);
  const chooser=nodes.get('sim-probe');
  const option=id=>chooser.options.find(o=>o.value===id).text;
  assert.equal(option('controller/12'),'controller/12 · D9');
  assert.equal(option('breadboard/I5'),'breadboard/I5 (controller/12 · D9)');
  assert.equal(marked,original.resolved);
  assert.equal(readVoltage,null);
  assert.ok(panel.probe('breadboard/J5'));
  assert.equal(chooser.value,'breadboard/J5');
  assert.match(nodes.get('sim-path').textContent,/^breadboard\/J5, controller\/12 · D9, servo\/PWM/);
  const firstBuild=deferred();
  build=firstBuild.promise;
  const starting=panel.run();
  assert.equal(nodes.get('sim-state').textContent,'Starting…');
  assert.ok(nodes.get('sim-run').disabled && nodes.get('sim-step').disabled);
  await panel.run();
  edits.setOperatingState('other');
  assert.equal(panel.plan.base,drawn);
  assert.notEqual(panel.plan,original);
  edits.setOperatingState('run');
  firstBuild.resolve();
  await starting;
  assert.equal(streams.length,0,'A late compile cannot restart a revisited state');
  const cancelled=deferred();
  build=cancelled.promise;
  const pendingStart=panel.run();
  assert.ok(!nodes.get('sim-stop').disabled);
  await nodes.get('sim-stop').click();
  cancelled.resolve();
  await pendingStart;
  assert.equal(streams.length,0,'Stop cancels a pending launch');
  assert.equal(nodes.get('sim-state').textContent,'Idle');
  await panel.run();
  const stream=streams[0],active=panel.plan;
  const real=await worker(active);
  stream.onmessage({data:real.frame});
  assert.equal(typeof readVoltage,'function');
  assert.equal(readVoltage(marked.net('servo/PWM')),readVoltage(marked.net('controller/12')));
  await real.send('stop');
  const status=()=>nodes.get('sim-state').textContent;
  assert.equal(status(),'Paused');
  const wire=edits.result.links.find(link=>link.id==='w1');
  const color=B.colors.find(c=>c!==edits.data.layout.colors[B.positionKey(wire.id)]);
  edits.setWireColor(wire.id,color);
  draw(edits);
  assert.equal(drawn,edits.result);
  assert.equal(panel.plan.base,drawn);
  assert.ok(edits.undo() && edits.redo());
  assert.equal(panel.plan,active);
  assert.equal(status(),'Paused');
  assert.ok(!stream.stopped);
  panel.hide();
  assert.equal(marked,undefined);
  assert.equal(readVoltage,null);
  panel.show(edits);
  assert.equal(marked,active.resolved);
  assert.equal(typeof readVoltage,'function');
  assert.equal(panel.plan,active);
  edits.moveWireEnd(wire.id,'a',['breadboard','I6']);
  assert.equal(readVoltage,null);
  assert.equal(marked,panel.plan.resolved);
  assert.doesNotMatch(nodes.get('sim-path').textContent,/servo\/PWM/);
  assert.ok(stream.stopped);
  assert.equal(panel.plan.base,drawn);
  assert.equal(status(),'Idle');
  stream.onmessage({data:{error:'Late frame'}});
  stream.onerror({message:'Late worker failure'});
  assert.deepEqual(errors,[]);
  assert.ok(edits.undo());
  assert.equal(panel.plan.base,edits.result);
  assert.notEqual(panel.plan,active);
  await panel.run();
  edits.setSimulationSettings({components:true,servos:{}});
  assert.ok(streams.at(-1).stopped);
  assert.ok(edits.undo());
  await panel.run();
  panel.programChanged();
  assert.ok(streams.at(-1).stopped);
  assert.equal(status(),'Idle');

  const hiddenBuild=deferred();
  build=hiddenBuild.promise;
  const count=streams.length,hidden=panel.run();
  panel.hide();
  panel.show(edits);
  hiddenBuild.resolve();
  await hidden;
  assert.equal(streams.length,count);
  await panel.run();
  window.emit('pagehide');
  assert.ok(streams.at(-1).stopped);
  window.emit('pageshow',{persisted:true});
  assert.equal(status(),'Idle');

  const pending=deferred();
  const confirmed=open(edits.data,{onChange:draw,persistence:{save:()=>pending.promise}});
  const before=panel.plan;
  draw(confirmed);
  assert.notEqual(panel.plan,before,'A reopened design has its own simulation');
  await panel.run();
  const last=streams.at(-1),published=panel.plan;
  const move=confirmed.moveWireEnd(wire.id,'a',['breadboard','I6']);
  pending.reject(Error('Stale file'));
  await assert.rejects(move,/Stale file/);
  assert.equal(panel.plan,published);
  assert.ok(!last.stopped);
  panel.detach();
  assert.ok(last.stopped);
  assert.equal(panel.plan,null);
  assert.deepEqual(errors,[]);
  // A workspace notification for another file must leave the run alone.
  // Never poll or load a saved source into a draft-backed panel.
  const pathName='/test.ino';
  const file=text=>({bytes:new TextEncoder().encode(text),mtime:1});
  let code='void setup(){} void loop(){ delay(5); }',notify;
  const assignment=JSON.stringify({version:1,controller:original.controller,mode:original.mode,path:pathName});
  const vfs={
    addEventListener(event,listener){if (event==='change') notify=listener;},
    ls:async()=>['test.ino'],
    fileSystem:{async readFile(path) {
      if (path.endsWith('/source.json')) return file(assignment);
      if (path===pathName && code!=null) return file(code);
      throw Object.assign(Error('Missing'),{code:'ENOENT'});
    }}
  };
  Object.assign(context.window,{vfs,vfsReady:Promise.resolve(vfs)});
  const personal=mount(canvas,async()=>true);
  personal.draw(edits);
  await personal.run();
  const running=streams.at(-1);
  assert.equal(personal.plan.program.source,code);
  await notify();
  assert.ok(!running.stopped);
  code=code.replace('5','15');
  await notify();
  assert.ok(running.stopped);
  assert.equal(status(),'Idle');
  await personal.run();
  assert.equal(personal.plan.program.source,code);

  // The earlier lookup finishes last, after a newer refresh of the same
  // circuit. Its old text must not replace the new program or clear a run.
  const slow=deferred(),started=deferred();
  const read=vfs.fileSystem.readFile;
  vfs.fileSystem.readFile=path=>{
    if (path!==pathName) return read(path);
    started.resolve();
    return slow.promise;
  };
  personal.programChanged();
  await started.promise;
  vfs.fileSystem.readFile=read;
  personal.programChanged();
  await personal.run();
  const fresh=streams.at(-1);
  slow.resolve(file('old source'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(personal.plan.program.source,code);
  assert.ok(!fresh.stopped);
  code=null;
  await notify();
  assert.ok(fresh.stopped);
  await personal.run();
  assert.equal(streams.at(-1),fresh);
  assert.match(nodes.get('sim-problem').textContent,/missing/);
  code='void setup(){} void loop(){ delay(25); }';
  await notify();
  await personal.run();
  assert.equal(personal.plan.program.source,code);
  assert.notEqual(streams.at(-1),fresh);
  personal.detach();
  console.log('Verified synchronized drawings, state, settings, history, rejected writes and stale builds, worker frames and saved program updates.');
}

async function projects() {
  // check_components has already loaded every circuit bundle and the engine.
  vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
  const {clone}=templates;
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
  const motion=plan((await clone(templates.motion)).circuit);
  assert.ok(tools.readings(motion,'hc_sr501').some(c=>c.id==='motion'));
}

function pick() {
  load('lib/model-scene');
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
  camera.updateMatrixWorld();
  const meshes=layers.map(({id,node})=>{
    const mesh=node.children[0];
    mesh.userData.instanceId=id;
    return mesh;
  });
  const projection=camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const detach=picker.attach(canvas,{model:{group:scene,meshes},projection},()=>{});
  function click(dx=0) {
    canvas.pointerdown({button:0,clientX:60,clientY:65});
    canvas.pointerup({clientX:60+dx,clientY:65});
  }
  click();
  click(8);
  const event={button:0,clientX:60,clientY:65,pointerId:1};
  canvas.pointerdown(event);
  canvas.pointermove({...event,clientX:72});
  canvas.pointerup(event);
  canvas.pointerdown(event);
  canvas.pointercancel(event);
  canvas.pointerup(event);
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
  load('lib/circuit-creation');
  const {creation,designs}=vm.runInContext(
    '({creation:DeckCircuitCreation,designs:DeckDesignStore})',context);
  const vfs=new context.VirtualFileSystem(database());
  const store=designs.open(vfs,'circuits',checkCircuit);
  const boards=new Set(),full=process.argv.includes('--full');
  let launched=0,sketches=0,runs=0;
  for (const id of ['','__proto__','../models','constructor','simulation-pan-tilt'])
    await assert.rejects(creation.trial(id),/no programmable/);
  for (const [id,entry] of Object.entries(D.entries)) {
    if (entry.fixture || !entry.guide.startsWith('wiring/')) {
      await assert.rejects(creation.trial(id),/no programmable/);
      continue;
    }
    const before=JSON.stringify(T.get(id));
    const example=await creation.trial(id);
    const {mode,source,path,data,states}=example;
    assert.equal(data.source,id);
    assert.equal(example.guide,entry.guide);
    assert.equal(JSON.stringify(T.get(id)),before);
    assert.notEqual(data.id,id);
    assert.equal(data.id,data.circuit.id);
    assert.ok(states.length && states.includes(data.circuit.states[0]),id);
    const sketch=await templates.guideSketch(id);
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
  const example=await creation.trial(nano+'--motor_sg90');
  const {data,mode,path}=example;
  const edited=example.source.replace('1250','1450');
  assert.notEqual(edited,example.source);
  const program=await src.build(mode,path,edited);
  await assert.rejects(creation.save(vfs,' ',data,example,program),/name/);
  await assert.rejects(creation.save(vfs,'Wrong target',data,example,{...program,id:'pico'}),/Verify/);
  await assert.rejects(creation.save(vfs,'Wrong controller',data,{...example,controller:'other'},program),/circuit checks/);
  await assert.rejects(creation.save(vfs,'Wrong state',data,example,program,'unknown'),/circuit checks/);
  assert.equal((await store.list()).entries.length,0);
  const id=await creation.save(vfs,'First test',data,example,program);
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
  assert.equal((await creation.trial(data.source)).source,example.source);
  // A collision during the related write must roll back even the program.
  const collision='design-'+'a'.repeat(32);
  const oldCrypto=context.crypto;
  context.crypto={getRandomValues:bytes=>bytes.fill(0xaa)};
  try {
    await vfs.fileSystem.write('/user_circuits/'+collision+'.json','existing',{implicitParents:true});
    await assert.rejects(creation.save(vfs,'Collision',data,example,program),/already in use/);
    await assert.rejects(vfs.fileSystem.readFile('/user_simulations/'+collision+'/source.json'),{code:'ENOENT'});
  } finally { context.crypto=oldCrypto; }
  console.log(launched+' wiring variants · '+sketches+' guide sketches · '+runs+' worker starts · atomic circuit and source save.');
}

// Exercise the actual layout, including tabs that used to resize the dock
// and the stacked layout on narrow screens.
async function checkDockLayout(page) {
  const original=page.viewportSize();
  await page.locator('#program-code .ace_content').waitFor();
  const bounds=()=>page.evaluate(()=>['wb-stage','wb-board','wb-dock','wb-right'].map(id=>{
    const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();
    return {x,y,width,height};
  }));
  for (const size of [original,{width:960,height:850},{width:390,height:844}]) {
    await page.setViewportSize(size);
    await page.locator('#wb-dock > .wb-tabs').evaluate(el=>el.scrollIntoView({block:'center'}));
    const before=await bounds(),[stage,board,dock]=before;
    assert.ok(board.width>0 && board.height>0);
    assert.ok(size.width>1090?dock.x>=stage.x+stage.width:dock.y>=stage.y+stage.height);
    const tabs=await page.locator('[data-dock]:visible').evaluateAll(nodes=>nodes.map(b=>b.dataset.dock));
    assert.ok(['program','serial','lab','signals'].every(id=>tabs.includes(id)));
    for (const id of [...tabs.filter(id=>id!=='program'),'program']) {
      await page.locator('[data-dock="'+id+'"]').click();
      assert.equal(await page.locator('#wb-'+id).getAttribute('hidden'),null);
      assert.deepEqual(await bounds(),before,'Panel moved on '+id+' at '+size.width+'px');
    }
  }
  await page.setViewportSize(original);
  await page.evaluate(()=>window.scrollTo(0,0));
}

// A synthetic pointer event addressed straight to a plug cannot catch an
// overlay stealing the hit, an incorrect viewBox, or a stale screen transform.
// Aim at the visible contact centres in CSS pixels after fitting and zooming.
async function checkPlugHits(page,root,status) {
  const url=new URL('simulation.html?template=electronics_arduino_nano_v3--electronics_potentiometer',root);
  const find=selector=>page.locator(selector);
  const plug=pin=>find('[data-socket="breadboard/'+pin+'"]');
  const terminal=pin=>find('[data-end="breadboard/'+pin+'"] .terminal');
  async function center(pin) {
    const box=await terminal(pin).boundingBox();
    assert.ok(box && box.width>0 && box.height>0,'Missing contact '+pin);
    return [box.x+box.width/2,box.y+box.height/2];
  }
  async function drag(from,to) {
    const point=await center(from);
    assert.ok(await plug(from).evaluate((node,[x,y])=>document.elementFromPoint(x,y)===node,point),
      'Cannot grab the visible plug at '+from);
    await page.mouse.move(...point);
    await page.mouse.down();
    await page.mouse.move(...await center(to),{steps:8});
    await page.mouse.up();
  }
  await page.goto(url.href);
  await status('Idle');
  await find('#sim-step').click();
  await status('Paused');
  await checkDockLayout(page);
  await find('#fit').click();
  // Use the CSS coordinates of the rotated/scaled dial. Turning it
  // must leave the saved half-travel setting and the clock alone.
  const dial=find('[data-operate="potentiometer"]');
  const coords=await dial.evaluate(node=>[[40,22],[25,37]].map(([x,y])=>{
    const p=new DOMPoint(x,y).matrixTransform(node.getScreenCTM());
    return [p.x,p.y];
  }));
  const time=await find('#sim-clock').textContent();
  await page.mouse.move(...coords[0]);
  await page.mouse.down();
  await page.mouse.move(...coords[1],{steps:6});
  await page.mouse.up();
  await page.waitForFunction(()=>Math.abs(+document.getElementById('sim-wiper').value-17)<5);
  assert.equal(await find('#sim-clock').textContent(),time);
  assert.ok(await find('#undo').isDisabled());
  await find('#sim-wiper').press('Home');
  await page.waitForFunction(()=>document.getElementById('sim-operating-value').textContent==='0%');
  await find('#sim-operating-default').click();
  await page.waitForFunction(()=>document.getElementById('sim-operating-value').textContent==='50%');
  await page.mouse.click(...await center('C5'));
  await find('#wire-contact .wire-entry').click();
  assert.equal(await find('#inspect-part').inputValue(),'breadboard');
  assert.equal(await find('#inspect-pin').inputValue(),'C5');
  await find('#inspect-pin').selectOption('B5');
  await find('[data-end="breadboard/B5"][data-current]').waitFor();
  assert.match(await find('#inspect-detail').textContent(),/No plug/);
  assert.ok(await find('[data-inspected]').count()>0);
  assert.ok(await find('#undo').isDisabled());
  await status('Paused');
  await find('#fit').click();
  await find('#tool-probe').click();
  await page.mouse.click(...await center('C5'));
  assert.equal(await find('#sim-probe').inputValue(),'breadboard/C5');
  await find('#circuit-board').press('w');
  await page.mouse.click(...await center('A29'));
  await find('[data-side=controls]').click();
  assert.equal(await find('#tool-wire').getAttribute('aria-pressed'),'true');
  await find('#circuit-board').press('Escape');
  await find('#tool-pan').click();
  await drag('C5','B5');
  assert.ok(await find('#undo').isDisabled());
  await find('#tool-select').click();
  await find('#fit').click();
  await drag('C5','D20');
  await plug('C5').waitFor();
  assert.ok(await find('#undo').isDisabled());
  await status('Paused');
  await drag('C5','B5');
  await plug('B5').waitFor();
  await status('Idle');
  await find('#zoom-in').click();
  await drag('D20','B20');
  await plug('B20').waitFor();
  await find('#undo').click();
  await plug('D20').waitFor();
  await plug('B5').waitFor();
  await find('#undo').click();
  await plug('C5').waitFor();
  assert.ok(await find('#undo').isDisabled());
  await find('#add-component').click();
  await find('#find-parts').fill('resistor');
  await find('#electronics [data-definition=resistor]').click();
  const dialog=find('dialog.component-configurator');
  await dialog.getByRole('button',{name:'1 kΩ',exact:true}).click();
  await dialog.getByRole('button',{name:'Add to circuit'}).click();
  await find('#placed [data-instance=resistor]').waitFor();
  await find('#component-detail').getByRole('button',{name:'Lift'}).click();
  await find('#component-detail').getByRole('button',{name:'Rotate 90°'}).waitFor();
  await find('#undo').click();
  await find('#undo').click();
  await find('#placed [data-instance=resistor]').waitFor({state:'detached'});
  assert.ok(await find('#undo').isDisabled());

  url.searchParams.set('template','electronics_arduino_nano_v3--motor_sg90');
  await page.goto(url.href);
  await status('Idle');
  await find('#fit').click();
  const pwm=find('[data-plug="w1"][data-contact="servo/PWM"]');
  await pwm.dragTo(terminal('A29'));
  await plug('A29').waitFor();
  await find('#undo').click();
  await pwm.waitFor();
  // Dispatch to the browser's real focus target after each selection.
  for (const [target,key] of [[pwm,'Backspace'],[find('#links [data-wire="w1"]'),'Delete']]) {
    await target.click();
    assert.ok(await find('#circuit-board').evaluate(node=>node===document.activeElement));
    await page.keyboard.press(key);
    await pwm.waitFor({state:'detached'});
    await find('#undo').click();
    await pwm.waitFor();
  }
  await find('[data-contact="servo/GND"]').last().click();
  await find('#net [data-wire="w2"]').click();
  assert.equal(await find('#wire-end').inputValue(),'b');
  await find('#end-part').selectOption('breadboard');
  await find('#end-pin').selectOption('I5');
  assert.ok(await find('#move-end').isDisabled());
  await find('#end-pin').selectOption('A29');
  await find('#move-end').click();
  assert.equal(await plug('A29').getAttribute('data-plug'),'w2');
  assert.equal(await find('[data-contact="servo/GND"]').getAttribute('data-plug'),'w4');
  await find('#undo').click();
  assert.ok(await find('#undo').isDisabled());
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
    const status=expected=>page.waitForFunction(value=>document.getElementById('sim-state').textContent===value,expected);
    // Direct launches have no gallery history. The guide link moves into
    // the navigation bar before the workbench can show its controls.
    const root=pathToFileURL(path.resolve(__dirname,'../docs/index.html'));
    await checkPlugHits(page,root,status);
    await page.goto(new URL('simulation.html?template=electronics_esp32_s3_devkitc_1--display_ssd1306_096',root).href);
    await page.waitForSelector('#bench:not([hidden]), #wb-error:not([hidden])');
    assert.equal(await find('#wb-error').textContent(),'');
    assert.equal(await find('#source-guide').getAttribute('href'),'wiring/esp32-s3-devkitc-1-to-ssd1306-oled-display-i2c.html');
    await click('#sim-step');
    await status('Paused');
    assert.deepEqual(errors,[]);
    await page.goto(new URL('simulation.html?template=electronics_arduino_nano_v3--motor_sg90',root).href);
    await page.waitForSelector('#bench:not([hidden]), #wb-error:not([hidden])');
    assert.equal(await find('#wb-error').textContent(),'');
    const guide=find('.object-bar #source-guide');
    assert.equal(await guide.innerText(),'Wiring guide');
    assert.equal(await guide.getAttribute('href'),'wiring/arduino-nano-v3-to-sg90-servo.html');
    await click('#show-clips');
    assert.equal(await find('#show-clips').getAttribute('aria-pressed'),'true');
    assert.equal(await find('#circuit-board[data-clips]').count(),1);
    await click('#show-clips');
    assert.equal(await find('#circuit-board[data-clips]').count(),0);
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
    assert.match(await find('#undo').getAttribute('title'),/Undo wire move/);
    await click('#undo');
    await plug.waitFor();
    assert.match(await find('#redo').getAttribute('title'),/Redo wire move/);
    await find('#circuit-board').press('Control+y');
    await find('[data-socket="breadboard/I6"]').waitFor();
    await find('#circuit-board').press('Control+z');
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
    await click('#undo');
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
    await page.waitForFunction(()=>document.getElementById('sim-clock').textContent==='0.200 s');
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
    const first=await find('#sim-clock').textContent();
    const surface=find('#sim-model-scene');
    await page.waitForFunction(()=>!document.getElementById('sim-model-note').textContent.includes('Loading model geometry'));
    if (await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))) {
      await surface.locator('canvas').waitFor();
      assert.equal(await surface.locator('canvas').count(),1);
    } else await surface.locator('svg').waitFor();
    await click('#sim-explode');
    assert.equal(await find('#sim-explode').getAttribute('aria-pressed'),'true');
    await click('#sim-explode');
    assert.equal(await find('#sim-explode').getAttribute('aria-pressed'),'false');
    assert.equal(await find('#sim-clock').textContent(),first);
    await click('#sim-step');
    await page.waitForFunction(()=>!document.getElementById('wb-prev').disabled);
    const last=await find('#sim-clock').textContent();
    assert.notEqual(first,last);
    await click('#wb-prev');
    await status('Review');
    assert.equal(await find('#sim-clock').textContent(),first);
    assert.ok(await find('#sim-run').isDisabled());
    await click('#wb-latest');
    await status('Paused');
    assert.equal(await find('#sim-clock').textContent(),last);
    await click('#sim-stop');
    await status('Stopped');
    await click('#sim-replay');
    await status('Stopped');
    assert.equal(await find('#sim-clock').textContent(),last);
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
    await click('#sim-edit-source');
    await find('#program-editor:not([hidden]) .ace_content').waitFor();
    const text=await page.evaluate(()=>ace.edit('program-code').getValue());
    await page.evaluate(()=>ace.edit('program-code').setValue('void setup() {',-1));
    await click('#program-save');
    await find('#program-result[data-error]').waitFor();
    assert.ok(await find('#program-editor').isVisible());
    await page.evaluate(code=>ace.edit('program-code').setValue(code+'\n// workbench test\n',-1),text);
    await click('#program-verify');
    await find('#program-result:not([data-error])').waitFor();
    await click('#program-save');
    await page.waitForFunction(()=>document.getElementById('sim-code').textContent.includes('workbench test'));
    await click('#wb-stage [data-view=board]');
    await page.waitForFunction(async()=>(await (await window.vfsReady).get('simulation.layout').catch(()=>null))?.view==='board');
    await page.reload();
    await find('#sim-run').waitFor();
    assert.equal(await find('#wb-views').getAttribute('data-layout'),'board');
    await page.setViewportSize({width:375,height:812});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const projectUrl=page.url();
    const board=await find('#circuit-board').elementHandle();
    async function checkCircuitTabs(current) {
      const tabs=find('.object-bar .object-nav');
      await tabs.waitFor();
      assert.deepEqual(await tabs.locator('button:visible').allTextContents(),['Design','Program','Lab','Robot','Analysis']);
      assert.equal(await tabs.locator('[aria-current]').innerText(),current);
      assert.equal(page.url(),projectUrl);
      assert.ok(await board.evaluate(node=>node===document.getElementById('circuit-board')));
    }
    await click('#wb-design');
    await checkCircuitTabs('Design');
    await click('#wb-laboratory');
    await checkCircuitTabs('Lab');
    await find('#lab-tool').selectOption('scope');
    await click('#wb-scenes [data-view=model]');
    await click('#lab-probes button:first-child');
    await find('#wb-views[data-layout=split] #circuit-board').waitFor();
    await find('#lab-pin').selectOption('tilt/PWM');
    await find('[data-end="tilt/PWM"][data-lab-pin~="A"]').waitFor();
    await click('#sim-step');
    await status('Paused');
    await click('#sim-step');
    await click('#wb-prev');
    await status('Review');
    assert.equal(await find('#lab-right').textContent(),'10 ms');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click('#wb-latest');
    await click('#sim-reset');
    await click('#wb-analysis');
    await checkCircuitTabs('Analysis');
    await click('#wb-robot');
    await checkCircuitTabs('Robot');
    await click('#sim-open-program');
    await checkCircuitTabs('Program');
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
    await find('#program-code .ace_content').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('template'),template);
    assert.ok(await find('#wb-controls').isVisible());
    assert.match(await find('#wb-source-title').innerText(),/Simulation example/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await click('#source-guide');
    await visit('arduino-nano-v3-to-max7219-8x8-led-matrix');
    await page.setViewportSize({width:1360,height:940});
    await click('[data-simulate]');
    await find('#program-code .ace_content').waitFor();
    assert.match(await find('#wb-source-title').innerText(),/Guide sketch/);
    assert.ok((await find('#program-code').boundingBox()).x>(await find('#wb-board').boundingBox()).x);
    const initial=await page.evaluate(()=>ace.edit('program-code').getValue());
    await click('#sim-step');
    await status('Paused');
    const edit=text=>page.evaluate(value=>ace.edit('program-code').setValue(value,-1),text);
    await edit('void setup() { %%% }');
    await status('Idle');
    await click('#sim-run');
    await find('#program-result[data-error]').waitFor();
    page.once('dialog',dialog=>dialog.accept());
    await click('#program-restore');
    assert.equal(await page.evaluate(()=>ace.edit('program-code').getValue()),initial);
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
  await synchronization();
  console.log('Verified workbench frame review, project bindings, observation channels, 3D picking and selection cleanup.');
  if (process.argv.includes('--browser')) await browser();
})().catch(error=>{console.error(error);process.exitCode=1;});
