'use strict';

// Independent acceptance baseline for the model workspace. Keep this runnable
// on a checkout without a browser, a circuit, a firmware runtime or a server.
const assert = require('node:assert/strict');
const Store = require('../docs/lib/design-store.js');
const {fixture,read,control} = require('./model_workspace_fixture.cjs');
const app = fixture();
app.script('lib/workspace/files.js');
const {T,entries,catalog,mechanics,drafts,load} = app;
const store = Store.open(app.vfs,'models',catalog.validatePersonalModel);
const fresh = app.freshDrafts();

// Model v1 instances, printable instances, resolved joints, layout-only joints,
// selective inspection action. A joint adds a screw and an insert to the scene.
const inventory = {
  chick:                [62,32,38,38,'cover'],
  cube:                 [12,12,0,0],
  cyberpi4:             [27,15,8,0,'rear'],
  cyberrack:            [29,28,0,0],
  deck9:                [33,6,8,8],
  'deck9-case':         [39,28,34,22,'lid'],
  'feetech-st3215':     [13,4,4,0],
  'matrix-16x16':       [6,4,8,8,'guard'],
  'matrix-8x32':        [9,7,16,16,'guard'],
  'matrix-8x8':         [5,3,8,8,'guard'],
  rat01:                [185,68,36,20,'lid'],
  'rat01-pack':         [185,68,36,20,'lid'],
  'rat01-sprint':       [147,57,24,16,'lid'],
  'rat01-mini':         [110,47,20,12,'lid'],
  rds3218:              [10,6,10,0],
  'robot-duo':          [66,16,4,0,'deck'],
  'robot-gripper':      [6,4,4,4],
  'robot-pan-tilt':     [23,7,4,4],
  'robot-stride':       [35,16,8,0,'deck'],
  'robot-twin-gripper': [9,5,4,4]
};
const motions = {
  'robot-twin-gripper':{label:'Grip',motion:'twinGripperMotion',period:3200},
  'feetech-st3215':{label:'Swing',motion:'feetechJointMotion',period:3600},
  'robot-duo':{label:'Walk',motion:'duoMotion',period:3200,ramp:800},
  'robot-stride':{label:'Walk',motion:'strideMotion',period:1600,ramp:450}
};
const close = (a,b,label)=>assert(Math.abs(a-b)<1e-7,label+' expected '+b+', got '+a);
const plain = value=>JSON.parse(JSON.stringify(value));
const sorted = items=>[...items].sort();
const prints = new Set();

function checkRoutes() {
  assert.deepEqual(sorted(entries.map(item=>item.id)),sorted(Object.keys(inventory)));
  const grid = read('deck2000_models.html'), personal = read('user_models.html');
  const interactive = read('lib/interactive.js').replaceAll('\\"','"');
  for (const file of ['lib/designs.js','lib/circuit-gallery.js','lib/workbench.js','lib/model-electronics.js']) {
    assert.doesNotMatch(read(file),/(?:simulation|user_circuits)\.html\?model=|params\.(?:get|has)\(['"]model['"]\)|\.showModal\(.*model/);
  }
  for (const page of [grid,personal,interactive]) {
    assert(page.includes('lib/model-scene.js') && page.indexOf('lib/model-scene.js')<page.indexOf('lib/viewer.js'));
    assert.equal(page.match(/<template id="model-workspace">/g)?.length,1);
    assert.equal(page.match(/class="model-workspace"/g)?.length,1);
    const [bar,...extra]=page.match(/<section class="model-transport"[\s\S]*?<\/section>/g);
    assert(!extra.length && bar.includes('data-action="run-test"'));
    assert.deepEqual([...bar.matchAll(/data-motion="([^"]+)"/g)].map(m=>m[1]),
      ['play','step','stop','reset','replay','prev','next','latest']);
    assert.doesNotMatch(page,/data-views="[^"]*\b(?:editor|model)\b/);
    for (const lazy of ['lib/editor-controls.js','lib/navigation.js','lib/editor.js','lib/model-session.js',
      'lib/model-workspace.js','lib/model-motion.js','lib/model-dynamics.js','lib/model-tests.js','lib/model-electronics.js','lib/model-simulations.js','lib/model-setup.js','lib/model-perspectives.js'])
      assert(!page.includes(lazy),lazy);
    assert.doesNotMatch(page,/data-action="(?:return-circuit|electronics)"|class="model-connect"/);
    for (const control of ['model-workspace','model-toolbar','assembly-tree','workspace-parts','model-tabs','assembly-views','lid-toggle','explode-toggle','edit-model','get-stl'])
      assert(page.includes(control),'Missing model control '+control);
    for (const action of ['browse','snap','fasten','duplicate','remove','test','simulate','lift','load','dynamics','target','run-test',
      'replay-test','color','default-color','transparent-selection','undo','redo','reset','download'])
      assert(page.includes('data-action="'+action+'"'),'Missing '+action);
    const navigation=page.match(/<nav class="model-perspectives" aria-label="Model perspectives">([\s\S]*?)<\/nav>/);
    assert(navigation);
    assert(navigation[1].includes('class="model-configuration" aria-label="Simulation setup"'));
    for (const field of ['search','source','name','open','cancel','error'])
      assert(navigation[1].includes('model-circuit-'+field));
    assert.deepEqual([...navigation[1].matchAll(/data-action="([^"]+)"/g)].map(m=>m[1]),
      ['perspective-model','simulate','perspective-wiring','perspective-program','perspective-lab','perspective-analysis']);
  }
  for (const id of ['rat01','chick',...Object.keys(motions)]) {
    const file = 'models/'+id+'/motion.js';
    for (const page of [grid,personal,interactive]) assert(page.includes(file),file);
    const preset=app.lookup('DeckModelPlayback').preset(id);
    const expected=motions[id];
    if (expected) {
      assert.equal(preset.motion,app.lookup(expected.motion),id);
      for (const key of ['label','period','ramp']) assert.equal(preset[key],expected[key],id+' '+key);
    }
  }
  for (const {id,assembly} of entries) {
    const {path,viewer,editor} = app.pages[id];
    assert.equal(viewer,path.replace('.html','-3d.html'));
    assert.equal(editor,path.replace('.html','-editor.html'));
    assert(grid.includes('href="'+viewer+'#simulate=1" class="btn primary simulate-model">Simulate</a>'),id);
    assert(read(path).includes('href="../'+viewer+'#simulate=1" class="btn primary simulate-model">Simulate</a>'),id);
    // Both signs of zero serialize as 0 in a downloaded model.
    const source = JSON.parse(read('models/'+id+'/model.json'),(_,v)=>v===0?0:v);
    assert.deepEqual(plain(assembly.model),source,id);
    for (const [file,mode] of [[path,null],[viewer,'viewer'],[editor,'edit']]) {
      const html = read(file);
      for (const link of ['deck2000_models.html',path,viewer,editor,'models/'+id+'/model.json'])
        assert(html.includes('href="../'+link+'"'),file+' missing '+link);
      if (mode) {
        assert(html.includes('data-item="'+id+'"') && html.includes('data-mode="'+mode+'"'),file);
        assert(html.includes('src="../lib/reference.js"'),file);
      }
    }
    for (const link of [path,viewer]) assert(grid.includes('href="'+link+'"'),link);
  }
}

// Enumerate expected options independently of the presence of the selectors.
// The blank removes the bezel and display. Each omitted LiDAR replaces a
// six-piece stack with one mirrored grille. Driver choice comes last.
function* builds(item) {
  const {id} = item;
  const rat = id.startsWith('rat01'), lidar = ['rat01','rat01-pack'].includes(id);
  assert.equal(!!item.blank,rat);
  assert.equal(!!item.withL9110S,rat);
  assert.equal(!!item.lidar,lidar);
  if (lidar) assert.deepEqual(sorted(Object.keys(item.lidar)),['front','none','rear']);
  for (const end of lidar ? ['both','front','rear','none'] : ['both']) {
    const base = end==='both' ? item : item.lidar[end];
    for (const blank of rat ? [false,true] : [false]) for (const swap of rat ? [false,true] : [false]) {
      const panel = blank ? base.blank : base;
      const build = swap ? item.withL9110S(panel) : panel;
      const key = id+(blank?'-blank':'')+(end==='both'?'':'-lidar-'+end)+(swap?'-l9110s':'');
      assert.equal(build.assembly.draftId,key);
      const options=[blank && 'panel=blank',end!=='both' && 'lidar='+end,swap && 'driver=l9110s'].filter(Boolean).join('&');
      const from='design-'+'a'.repeat(32);
      assert.equal(build.assembly.build,options);
      assert.equal(catalog.simulationLink(app.pages[id].viewer,options),
        app.pages[id].viewer+'#'+(options?options+'&':'')+'simulate=1');
      assert.equal(catalog.snapshotBuild({model:id,name:build.assembly.model.name}),options);
      assert.equal(catalog.modelLink({model:id,build:options},app.pages,from),
        app.pages[id].editor+'#'+(options?options+'&':'')+'from='+from);
      assert.equal(build.files.json.name,key+'.json');
      const [count,prints] = inventory[id];
      const parts = build.assembly.model.instances;
      const omitted = end==='none' ? 2 : Number(end!=='both');
      assert.equal(parts.length,count-2*blank-5*omitted,key);
      assert.equal(build.bill.count,prints-blank,key);
      if (rat) {
        const has = name=>parts.some(p=>p.id===name);
        assert.equal(parts.some(p=>p.part==='plate_blank_044_034_008'),blank,key);
        assert.equal(parts.some(p=>p.part==='mount_ssd1306_044_034_020'),!blank,key);
        for (const side of ['front','rear']) if (lidar) {
          const present = end==='both' || end===side;
          assert.equal(has(side+'-lidar-tile'),present,key);
          assert.equal(has(side+'-left-upper'),!present,key);
        }
        const drivers = parts.filter(p=>['electronics_l9110s','electronics_drv8833'].includes(p.helper));
        assert.equal(drivers.length,id==='rat01-mini'?2:1,key);
        for (const driver of drivers)
          assert.equal(driver.helper,swap?'electronics_l9110s':'electronics_drv8833',key);
        if (swap) assert.match(build.description,/mechanical fit only/i);
      }
      yield build;
    }
  }
}

function checkAssembly(build,id) {
  const {assembly:{model,mechanics:library},bill,files:{json:file}} = build;
  const [,,joints,warnings,cover] = inventory[id];
  assert.equal(file.cover?.label,cover);
  assert.deepEqual(file.json,model);
  const resolved = mechanics.resolve(model,library);
  assert.deepEqual([...resolved.issues],[]);
  assert.equal(resolved.connections.length,joints);
  assert.equal(resolved.warnings.length,warnings);
  assert.equal(resolved.connections.filter(j=>j.layoutOnly).length,warnings);
  const expected = new Map(model.instances.map(p=>[p.id,p]));
  for (const j of model.mechanics?.joints || []) for (const role of ['insert','screw']) {
    expected.set(j.id+'/'+role,{helper:j[role],owner:j.through.instance});
  }
  assert.equal(expected.size,model.instances.length+2*joints);
  assert.equal(file.layers.length,expected.size);
  assert.deepEqual(sorted(file.layers.map(l=>l.instance.id)),sorted(expected.keys()));
  for (const {instance,encoded} of file.layers) {
    assert(encoded,instance.id);
    const p = expected.get(instance.id);
    assert.equal(instance.helper,p.helper,instance.id);
    assert.equal(instance.part,p.part,instance.id);
    assert.equal(instance.owner,p.owner,instance.id);
  }
  const seen = new Set();
  for (const row of [...bill.parts,...bill.helpers]) {
    assert.equal(row.quantity,row.instanceIds.length);
    assert(row.quantity>0);
    if (row.part) assert(row.file.name.endsWith('.stl') && row.file.encoded,row.part);
    for (const key of row.instanceIds) {
      assert(!seen.has(key),key);
      seen.add(key);
      const p = expected.get(key);
      assert.equal(row.part || row.id,p.part || p.helper,key);
      assert.equal(row.variant,p.variant,key);
    }
  }
  assert.deepEqual(sorted(seen),sorted(expected.keys()));
  assert.equal(bill.count+bill.helperCount,expected.size);
  return resolved;
}

async function checkPrints({bill}) {
  for (const {file,part,variant} of bill.parts) {
    if (!variant) assert.equal(file.name,part+'.stl');
    if (prints.has(file.name)) continue;
    const stl = Buffer.from(await (await catalog.read(file)).arrayBuffer());
    // Binary STL has an 80-byte header and a count followed by 50 bytes per triangle.
    assert(stl.length>84,file.name);
    assert.equal(stl.length,84+50*stl.readUInt32LE(80),file.name);
    prints.add(file.name);
  }
}

function checkDraft({assembly}) {
  const {model} = assembly, draft = drafts.draftFor(assembly);
  const before = plain(model);
  assert.deepEqual(plain(draft.data),before);
  const [first,anchor] = model.instances;
  const ids = [first.id,anchor.id];
  draft.selectMany([...ids,'missing',first.id]);
  assert.deepEqual([...draft.selection],ids);
  assert.equal(draft.selected.id,anchor.id);
  const [x,y,z] = first.position, [u,v] = anchor.position;
  const previous = app.storage.size;
  draft.set('rotation',2,90);
  assert.equal(app.storage.size,previous+1,'Each build needs a distinct draft');
  assert.deepEqual(plain(draft.selected.position),plain(anchor.position));
  draft.data.instances[0].position.forEach((value,i)=>close(value,[u-y+v,v+x-u,z][i],'group pivot'));
  const rotated = plain(draft.data);
  const revision = {'rat01':'.lidar','rat01-pack':'.lidar','rat01-mini':'.frame2',
    'rat01-sprint':'.inlays',cyberpi4:'.inlays','deck9-case':'.inlays'}[model.id] || '';
  const key = 'deck2000.draft.v1.'+assembly.draftId+revision;
  assert.deepEqual(JSON.parse(app.storage.get(key)),rotated,key);
  assert.deepEqual(plain(fresh.draftFor(assembly).data),rotated,'cold restore');
  assert(!('selection' in rotated));
  draft.select(first.id);
  draft.undo();
  assert.deepEqual([...draft.selection],ids);
  assert.deepEqual(plain(draft.data),before);
  draft.redo();
  assert.deepEqual(plain(draft.data),rotated);
  draft.undo();
  assert.deepEqual(plain(model),before);
  if (model.id==='cube') {
    const invalid = JSON.stringify({...before,instances:[]});
    app.storage.set(key,invalid);
    assert.deepEqual(plain(app.freshDrafts().draftFor(assembly).data),before,'invalid draft fallback');
    assert.equal(app.storage.get(key),invalid,'Opening must not overwrite an invalid draft');
    app.storage.set(key,JSON.stringify(before));
  }
}

async function checkPersonal(item,build) {
  const record = await store.create('Copy of '+build.assembly.draftId,{source:item.id,model:build.assembly.model,build:build.assembly.build});
  const session = store.session(record);
  const personal = catalog.personalModel(record.data.model,item);
  checkAssembly(personal,item.id);
  personal.assembly.persistence={save:model=>session.save({...session.data,model})};
  const draft = drafts.draftFor(personal.assembly);
  assert.notEqual(draft.source,record.data.model,'A session must own its snapshot of the personal file');
  const size = app.storage.size;
  draft.set('position',0,draft.selected.position[0]+1);
  assert(await session.flush());
  const {data} = await store.read(record.data.id);
  assert.equal(data.source,item.id);
  assert.equal(data.build||'',build.assembly.build);
  assert.equal(Store.copy('models','Another copy',data).build,data.build);
  assert.equal(catalog.modelLink({model:data.id,build:data.build},app.pages),'user_models.html?edit='+data.id);
  assert(!('build' in data.model));
  assert.deepEqual(data.model,plain(draft.data));
  assert.equal(app.storage.size,size,'Personal edits must stay out of catalog drafts');
  draft.undo();
  assert(await session.flush());
  const restored = await store.read(data.id);
  assert.deepEqual(restored.data.model,plain(record.data.model));
  const reopened = catalog.personalModel(restored.data.model,item);
  checkAssembly(reopened,item.id);
  assert.deepEqual(plain(reopened.files.json.json.instances),plain(build.assembly.model.instances));

  // Direct personal links may open before the gallery paints. Exercise the
  // editor entry for every stored variant and return to Select in place.
  reopened.assembly.build=restored.data.build;
  reopened.assembly.persistence={bind(){},save(){assert.fail('Opening a personal model wrote to storage');}};
  const card=await app.open(reopened,false),ui=app.editorHost();
  const work=ui.open(reopened,card,true);
  await work.ready;
  const {model,clock}=ui.active;
  card.checkInputs('workspace');
  checkPlacement(model,reopened.files.json);
  assert(ui.commands.moving() && !ui.active.session.inspect);
  const first=restored.data.model.instances[0].id;
  assert.equal(work.session.focusedId,first);
  ui.button('select').click();
  assert(!ui.commands.moving() && ui.active.session.inspect);
  assert.equal(work.session.focusedId,first);
  assert(ui.active.model===model && ui.active.clock===clock && ui.active.canvas===card.canvas);
  assert.deepEqual(plain(work.bill),plain(build.bill));
  await card.get('.download').onclick();
  assert.deepEqual(JSON.parse(await work.exported.blob.text()),restored.data.model);
  work.close();
  assert.equal(model.group.children.length,0);
  card.checkInputs('gallery');
  card.close();
  return 'user_models/'+data.id+'.json';
}

// Preserve local transforms including embedded servo shafts, scale and
// visibility. Rendering may recenter the outer group while inspecting a model.
function pose(model) {
  const values = [];
  model.group.traverse(node=>{
    if (node!==model.group) values.push(...node.position.toArray(),...node.quaternion.toArray(),
      ...node.scale.toArray(),Number(node.visible));
  });
  assert(values.every(Number.isFinite),'Invalid preview transform');
  return values;
}
function restored(model,initial,label) {
  const after = pose(model);
  assert.equal(after.length,initial.length,label);
  after.forEach((value,i)=>close(value,initial[i],label+' transform '+i));
}
function position(model,id) {
  const node = model.group.getObjectByName(id);
  assert(node,'Missing node '+id);
  return node.position.clone();
}
function checkPlacement(model,file) {
  assert.equal(model.group.children.length,file.layers.length);
  model.group.children.forEach((node,i)=>{
    const p = file.layers[i].instance;
    assert.equal(node.name,p.id);
    close(node.position.distanceTo(new T.Vector3(...p.position)),0,p.id+' center');
    const [x,y,z] = p.rotation.map(n=>n*Math.PI/180);
    const X = new T.Vector3(1,0,0), Y = new T.Vector3(0,1,0), Z = new T.Vector3(0,0,1);
    for (const axis of [X,Y]) {
      const expected = axis.clone().applyAxisAngle(X,x).applyAxisAngle(Y,y).applyAxisAngle(Z,z);
      close(axis.clone().applyQuaternion(node.quaternion).distanceTo(expected),0,p.id+' axes');
    }
  });
}

async function checkCover(scene,file,home) {
  const {model,get} = scene, {json,cover} = file;
  const button = get('.lid-toggle');
  assert.equal(button.textContent,'Open '+cover.label);
  await button.onclick();
  assert.equal(button.textContent,'Close '+cover.label);
  if (cover.rat) {
    const mini = json.id==='rat01-mini';
    const delta = id=>position(model,id).sub(new T.Vector3(...json.instances.find(p=>p.id===id).position));
    const roof = delta(mini?'shell-pod':'lid');
    close(roof.z,mini?86:124,'roof lift');
    close(roof.y,mini?60:104,'roof travel');
    close(delta(mini?'floor':'base').length(),0,'base');
    close(Math.abs(delta('front-left-lock').y),3.65,'latch release');
  } else {
    const seats = new Map((json.mechanics?.joints || []).map(j=>[j.id+'/insert',j.seat.instance]));
    for (const {instance:p} of file.layers) {
      const moves = cover.parts.includes(seats.get(p.id) || p.owner || p.id);
      const delta = position(model,p.id).sub(new T.Vector3(...p.position));
      if (moves && cover.withdraw && p.id.endsWith('/screw')) close(delta.length(),cover.withdraw,p.id);
      else close(delta.distanceTo(new T.Vector3(...(moves?cover.travel:[0,0,0]))),0,p.id);
    }
  }
  assert.notDeepEqual(pose(model),home);
  await button.onclick();
  restored(model,home,cover.label);
  if (cover.rat) for (const key of ['.drive-toggle','.wall-toggle']) {
    const mode = get(key), range = get('.drive-spacing').querySelector('input');
    assert.equal(mode.disabled,false);
    mode.onclick();
    assert.equal(mode.textContent,'Full model');
    const mini=json.id==='rat01-mini';
    const motor=mini?'front-right-motor':'right-motor';
    const mount=mini?'front-right-mount':'right-saddle';
    const wall=mini?'front':'right-wall';
    const check=key==='.drive-toggle'?mount:wall;
    assert.equal(model.group.getObjectByName(motor).visible,key==='.drive-toggle');
    assert(!model.group.getObjectByName(mini?'shell-pod':'lid').visible);
    assert(model.group.getObjectByName(check).visible);
    const separated=position(model,check);
    range.value=0;
    range.oninput();
    checkPlacement(model,file);
    const travel=separated.distanceTo(position(model,check));
    close(travel,key==='.drive-toggle'?(mini?15:30):(mini?24:25),check+' inspection travel');
    range.value=100;
    range.oninput();
    close(separated.distanceTo(position(model,check)),0,'No accumulated offset');
    mode.onclick();
    assert.equal(get('.drive-spacing').hidden,true);
    restored(model,home,key);
  }
}

function checkGrip(model,file,sign=1) {
  const origin = id=>new T.Vector3(...file.json.instances.find(p=>p.id===id).position);
  for (const side of ['a','b']) {
    const pivot = origin('horn-'+side), claw = 'claw-'+side;
    const angle = sign*(side==='a'?-14:14)*Math.PI/180;
    const expected = origin(claw).sub(pivot).applyAxisAngle(new T.Vector3(0,0,1),angle).add(pivot);
    close(position(model,claw).distanceTo(expected),0,claw+' about its horn');
    close(position(model,'horn-'+side).distanceTo(pivot),0,'horn pivot');
    close(position(model,'servo-'+side).distanceTo(origin('servo-'+side)),0,'servo housing');
  }
}
async function checkPlayback(scene,file,animation,home) {
  const {model,get} = scene;
  const play = get('.motion-toggle');
  assert.equal(play.textContent,animation.label);
  await play.onclick();
  assert.equal(play.textContent,'Stop');
  app.tick(animation.period/4);
  const atQuarter = pose(model);
  assert.notDeepEqual(atQuarter,home);
  const origin = id=>new T.Vector3(...file.json.instances.find(p=>p.id===id).position);
  const moved = id=>position(model,id).distanceTo(origin(id))>1e-5;
  switch (file.json.id) {
    case 'robot-twin-gripper':
      checkGrip(model,file);
      app.tick(animation.period/2);
      checkGrip(model,file,-1);
      break;
    case 'feetech-st3215': {
      const pivot = new T.Vector3(0,0,40);
      const expected = origin('yoke').sub(pivot).applyAxisAngle(new T.Vector3(0,1,0),55*Math.PI/180).add(pivot);
      close(position(model,'yoke').distanceTo(expected),0,'swing');
      assert(!moved('servo'));
      break;
    }
    case 'robot-duo':
      assert(moved('left-foot') && moved('right-foot'));
      break;
    case 'robot-stride':
      for (const end of ['front','rear']) for (const side of ['left','right'])
        assert(moved(end+'-'+side+'-link'));
      assert(!moved('deck'));
      break;
  }
  await play.onclick();
  restored(model,home,animation.label);
  await play.onclick();
  app.tick(animation.period/4);
  restored(model,atQuarter,animation.label+' replay');
  scene.view.restoreAssembly();
  app.tick(25);
  restored(model,home,animation.label+' cancel');
}

function checkPip({pip,model,view},home) {
  const [pan,nod,beak,,cut] = pip.inputs;
  pip.moods[2].onclick();
  assert.equal(pip.moods[2].getAttribute('aria-pressed'),'true');
  cut.checked=true;
  cut.onchange();
  assert.equal(model.group.getObjectByName('head-name').visible,false);
  for (const control of [pan,nod,beak]) {
    control.value=10;
    control.oninput();
  }
  assert.notDeepEqual(pose(model),home);
  view.restoreAssembly();
  restored(model,home,'cutaway');
  for (const key of ['[data-hop]','[data-chirp]']) {
    pip.querySelector(key).onclick();
    app.tick(195);
    assert.notDeepEqual(pose(model),home);
    view.restoreAssembly();
    app.tick(25);
    restored(model,home,key);
  }
}

async function checkScene(build) {
  const file = build.files.json;
  const animation = motions[file.json.id];
  const scene = await app.open(build);
  const {canvas,model,get,view} = scene;
  checkPlacement(model,file);
  const home = pose(model);
  if (file.json.id==='cube') {
    canvas.clientWidth=canvas.clientHeight=64;
    app.tick(0);
    assert(canvas.pixels.some((v,i)=>i%4===3 && v===255),'Empty software fallback');
  }
  const explode = get('.explode-toggle');
  await explode.onclick();
  assert.equal(explode.textContent,'Assemble');
  const spread = pose(model);
  assert.notDeepEqual(spread,home);
  const spacing = get('input');
  spacing.value=50;
  spacing.oninput();
  assert.notDeepEqual(pose(model),spread);
  assert.notDeepEqual(pose(model),home);
  assert.deepEqual(await scene.download(),plain(file.json),'Download while exploded');
  await explode.onclick();
  restored(model,home,'assemble');
  await explode.onclick();
  restored(model,spread,'repeat explosion');
  view.restoreAssembly();
  restored(model,home,'inspection reset');
  if (file.cover) await checkCover(scene,file,home);
  if (animation) await checkPlayback(scene,file,animation,home);
  if (file.json.id==='chick') checkPip(scene,home);
  scene.close();
  restored(model,home,'exit');
}

// A camera is present in Pan and Tilt but it has no declared fastened path
// to the base. Test the actual supported load path and the unsupported one.
function checkLoad(build,{connections}) {
  const parts = build.assembly.model.instances;
  const point = id=>({id,point:new T.Vector3(...parts.find(p=>p.id===id).position)});
  const test = (id,values)=>load.analyze(parts,connections,point(id),point('left'),{torque:0,force:1,...values});
  assert.deepEqual(sorted(load.connected('base',connections)),['base','left','right']);
  assert.match(test('camera').error,/no fastened path/i);
  assert.match(test('left').error,/different parts/i);
  const loose = test('base');
  assert(loose.relative && loose.free && loose.travel===undefined);
  // Synthetic spring constants just for this comparison, never installation data.
  for (const force of [1,2]) {
    const result = test('base',{force,stiffness:10,rotational:100});
    assert(!result.relative && !result.free);
    assert.equal(result.rows.length,4);
    close(result.travel,force*1.175,'linear compliance');
    assert(result.rows.every(row=>row.ratio===null),'Missing failure limits');
  }
}

// Compare the existing simulator snapshot with the editor and the scene.
// The solver attaches inserts to their seats and screws to the through part.
function checkSnapshot(build,resolved) {
  const {model} = build.assembly;
  const snapshot = app.mechanism.capture(model,model.id,[],app.pages);
  assert.equal(snapshot.bindings.length,0);
  const rig = app.mechanism.prepare(snapshot,[]);
  const bodies = new Map(rig.bodies.map(b=>[b.id,b]));
  const {layers} = build.files.json;
  assert.equal(bodies.size,layers.length);
  for (const {instance:p} of layers) {
    const body = bodies.get(p.id);
    assert.deepEqual(plain(body.position),plain(p.position),p.id);
    assert.deepEqual(plain(body.rotation),plain(p.rotation),p.id);
    const key=p.helper||p.part;
    assert.equal(body.helper||body.part,key);
    const mass=app.pages[key]?.mass;
    if (mass && !body.variant) {
      assert.equal(body.mass.grams,mass.grams);
      assert.equal(body.mass.status,mass.status);
    }
  }
  for (const joint of resolved.connections) {
    assert.equal(bodies.get(joint.id+'/insert').owner,joint.seat.instance);
    assert.equal(bodies.get(joint.id+'/screw').owner,joint.through.instance);
  }
  const {unknown,centerMm,inertiaKgM2} = rig.properties;
  assert.deepEqual(sorted(unknown),sorted(rig.bodies.filter(b=>!b.mass).map(b=>b.id)));
  assert([...centerMm,...inertiaKgM2].every(Number.isFinite));
  return rig;
}

// Use the same angle input as joint preview. No controller, assigned pins,
// motor characteristics or simulated power are required for a prescribed pose.
function previewPose(rig,angles) {
  const servos = Object.keys(angles).map(id=>({id}));
  const bindings = servos.map(({id})=>({body:id,device:id}));
  const tree = app.kinematics({...rig,bindings},servos);
  return tree.snapshot(Object.values(angles).map(n=>n*Math.PI/180),servos.map(()=>0));
}

async function checkPanTilt(rig) {
  const pose = previewPose(rig,{pan:90,tilt:30});
  const camera = pose.find(p=>p.id==='camera');
  // The camera is 9.5 mm forward of the 68 mm tilt axis. Turn the whole
  // cradle around Z after tilting it around X.
  [9.5*Math.cos(Math.PI/6),0,68-4.75].forEach((n,i)=>close(camera.position[i],n,'camera'));
  const box = {replaceChildren(el) { this.svg=el; }};
  const explode = {...control(),parentElement:{insertBefore() {}}};
  const note = {};
  const elements = {'model-scene':box,'model-note':note,'rigid-mark':control(),explode};
  const preview = app.preview(id=>elements[id],rig);
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(note.textContent,/WebGL unavailable.*body centers/);
  const projected = ()=>box.svg.children.map(dot=>[dot.getAttribute('cx'),dot.getAttribute('cy')].map(Number));
  const neutral = projected();
  assert.equal(neutral.length,rig.bodies.length);
  preview.draw(pose);
  const moving = projected();
  assert(moving.flat().every(Number.isFinite));
  const index = rig.bodies.findIndex(b=>b.id==='camera');
  assert.notDeepEqual(moving[index],neutral[index]);
  explode.onclick();
  assert.notDeepEqual(projected(),moving);
  explode.onclick();
  assert.deepEqual(projected(),moving);
  preview.dispose();
}

// Compare edited animation with the independent joint solver.
async function checkEditedGrip(build) {
  const draft = drafts.draftFor(build.assembly);
  draft.select('claw-a');
  draft.set('position',1,draft.selected.position[1]+1);
  const edited = catalog.personalModel(draft.data,build);
  const file = edited.files.json;
  const scene = await app.open(edited);
  const home = pose(scene.model);
  const grip = app.lookup(motions['robot-twin-gripper'].motion)(scene.model);
  grip(.25);
  checkGrip(scene.model,file);
  const rig = checkSnapshot(edited,mechanics.resolve(draft.data,build.assembly.mechanics));
  const poses = previewPose(rig,{'servo-a':-14,'servo-b':-14});
  for (const id of ['claw-a','claw-b','horn-a','horn-b']) {
    const p = poses.find(node=>node.id===id);
    close(position(scene.model,id).distanceTo(new T.Vector3(...p.position)),0,'solver and Grip '+id);
  }
  grip(0);
  restored(scene.model,home,'edited grip');
  scene.close();
  draft.undo();
  assert.equal(draft.selected.id,'claw-a');
  assert.deepEqual(plain(draft.data),plain(build.assembly.model));
}

async function checkSession() {
  const {assembly}=entries.find(m=>m.id==='robot-duo');
  let resolutions=0;
  const session=app.sessions.open({...assembly,resolve:data=>{
    resolutions++;
    return assembly.resolve(data);
  }});
  const initial=session.resolved;
  assert.equal(initial,assembly.neutral);
  assert(Object.isFrozen(session.source.instances[0].position));
  assert.throws(()=>session.source.instances[0].position[0]++,TypeError);
  const screw='deck-front-left/screw',insert='deck-front-left/insert';
  const updates=[];
  const detach=session.subscribe((state,event)=>updates.push([event,state.revision,state.focusedId]));
  session.select(insert);
  assert.equal(session.selected.id,'hips');
  assert.equal(initial.describe(insert,app.pages).mass.grams,.3);
  session.select(screw);
  assert.equal(session.selected.id,'expansion');
  assert.equal(initial.describe(screw).joint.id,'deck-front-left');
  assert.deepEqual(updates,[['selection',0,insert],['selection',0,screw]]);
  assert.throws(()=>session.remove(),/editing/);
  const writes=[];
  session.edit({save:model=>{writes.push(model);}});
  assert.equal(session.focusedId,screw);
  assert.equal(session.resolved,initial);
  assert.equal(session.revision,0,'Opening tools must not invalidate an unchanged assembly');
  session.selectMany(['expansion',screw],true);
  assert.equal(session.selection.length,0,'A group pick toggles each owner once');
  session.selectMany(['hips','expansion']);
  assert.equal(resolutions,0);
  assert.equal(writes.length,0);
  const before=app.mechanism.captureResolved(session.resolved,[],app.pages);
  session.duplicate();
  assert.equal(resolutions,1);
  assert.equal(session.resolved.analysis.connections.length,8);
  assert.equal(session.resolved.bill.count,initial.bill.count+2);
  assert.equal(session.resolved.layers.length,initial.layers.length+10);
  const after=app.mechanism.captureResolved(session.resolved,[],app.pages);
  assert.equal(after.bodies.length,before.bodies.length+10);
  assert.deepEqual(plain(after),plain(app.mechanism.capture(session.data,'robot-duo',[],app.pages)));
  after.cover.parts.length=0;
  assert(session.resolved.cover.parts.length>0);
  session.select('pico');
  assert.equal(resolutions,1);
  session.undo();
  assert.equal(resolutions,1,'Undo to the catalog can reuse the neutral source');
  assert.equal(session.resolved,initial);
  assert.deepEqual([...session.selection],['hips','expansion']);
  assert.equal(session.selected.id,'expansion');
  session.redo();
  assert.equal(session.selected.id,'pico');
  assert.equal(resolutions,2);
  assert.equal(writes.length,3);
  assert.equal(writes.at(-1),session.data);
  const count=updates.length;
  detach();
  session.select('hips');
  assert.equal(updates.length,count);

  // A writer may accept edits synchronously, reject a revision or delay
  // confirmation. Selection, changed data and the history move atomically.
  let finish;
  const delayed=app.sessions.open(assembly).edit({save:()=>new Promise(resolve=>{finish=resolve;})});
  const revision=delayed.revision;
  const pending=delayed.duplicate();
  delayed.select('pico');
  assert.equal(delayed.selected.id,'hips');
  assert.equal(delayed.resolved,initial);
  finish(false);
  await assert.rejects(pending,/could not be saved/);
  assert.equal(delayed.revision,revision);
  assert(!delayed.canUndo);
  const accepted=delayed.duplicate();
  finish(true);
  await accepted;
  assert.equal(delayed.revision,revision+1);
  assert(delayed.canUndo);
  assert.equal(delayed.selected.id,'hips-2');

  // Return from inspection to an existing draft without discarding history
  // or confusing a new personal file writer with the previous one.
  const personal={...assembly,persistence:{save:model=>writes.push(model)}};
  const inspecting=app.sessions.open(personal);
  inspecting.select('pico');
  const draft=drafts.draftFor(personal,inspecting);
  assert.equal(draft,inspecting);
  draft.remove();
  const second=app.sessions.open(personal);
  second.select(screw);
  assert.equal(drafts.draftFor(personal,second),draft);
  assert.equal(draft.focusedId,screw);
  assert.equal(draft.selected.id,'expansion');
  second.select('pico');
  drafts.draftFor(personal,second);
  assert.equal(draft.focusedId,screw,'A removed inspection target cannot replace the pivot');
  assert.equal(draft.revision,1);
  draft.undo();
  assert.equal(draft.selected.id,'pico');
  const reopened=drafts.draftFor({...personal,persistence:{save(){}}});
  assert.notEqual(reopened,draft);
  assert(!reopened.canRedo);

  // The read-only entry must not display or overwrite an earlier local
  // edit, even when the first construction command is a field change.
  const build={...assembly,draftId:'deferred-resume'};
  const key='deck2000.draft.v1.'+build.draftId;
  const saved=plain(build.model);
  const pico=saved.instances.find(p=>p.id==='pico');
  pico.position[0]+=4;
  app.storage.set(key,JSON.stringify(saved));
  const preview=drafts.workspace(build,false);
  preview.select('pico');
  assert.equal(preview.selected.position[0],pico.position[0]-4);
  assert.equal(preview.set('position',0,pico.position[0]+1),false);
  assert.equal(preview.selected.position[0],pico.position[0]);
  assert(!preview.canUndo);
  assert.equal(app.storage.get(key),JSON.stringify(saved));
  assert(preview.set('position',0,pico.position[0]+1));
  assert(preview.canUndo);
  assert.equal(drafts.workspace(build,true),preview);
  preview.undo();
  assert.equal(preview.selected.position[0],pico.position[0]);
  app.storage.delete(key);
}

async function checkEditorBindings() {
  const item=entries.find(m=>m.id==='robot-duo');
  const scene=await app.open(item);
  const ui=app.editorHost();
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  const workspace=ui.open(item,scene);
  const {session}=workspace;
  await workspace.ready;
  for (const [role,owner] of [['insert','hips'],['screw','expansion']]) {
    const id='deck-front-left/'+role;
    ui.active.session.pick(id);
    assert.equal(ui.active.session.focused.name,id);
    assert.equal(ui.active.session.selected.name,owner);
    const mesh=scene.model.bodies.find(b=>b.instance.id===id).piece.meshes[0];
    assert.equal(mesh.userData.instanceId,owner);
    assert.equal(mesh.userData.componentId,id);
    assert.equal(mesh.material.color.getHexString(),'00c6ba');
  }
  assert.equal(workspace.highlighted,session.focusedId);
  const row=workspace.bill.helpers.find(r=>r.instanceIds.includes(session.focusedId));
  assert.equal(row.id,'screw_m3_06');
  assert.equal(ui.find('.model-mass').textContent,'0.6 g · estimated · Moves with expansion');
  ui.button('move').click();
  await settle();
  const instance=ui.find('.instance');
  assert.equal(instance.value,'expansion');
  assert.equal(ui.active.session.selected.name,instance.value);
  const mounted=ui.active.session.selected;
  let removed=false;
  mounted.addEventListener('removed',()=>{removed=true;});
  ui.commands.select(['hips','expansion']);
  await settle();
  assert.equal(removed,false,'Selection must preserve the mounted assembly');
  assert.equal(ui.active.session.selected,mounted);
  ui.commands.commit('position',[2,-6,184.5]);
  await settle();
  assert.equal(ui.active.session.selected.position.x,2);
  assert.equal(session.resolved.analysis.connections.length,4);
  instance.value='pico';
  instance.onchange();
  assert.equal(session.selected.id,'pico');
  ui.button('undo').click();
  await settle();
  assert.deepEqual([...session.selection],['hips','expansion']);
  assert.equal(instance.value,'expansion');
  assert.equal(ui.active.session.selected.name,instance.value);
  assert.equal(ui.active.session.selected.position.x,0);
  assert.equal(ui.find('.position').children[0].lastChild.valueAsNumber,0);
  session.select('expansion');
  session.set('position',0,3);
  assert.equal(session.resolved.analysis.issues.length,4);
  assert.equal(ui.button('download').disabled,true);
  session.undo();
  await settle();
  assert.equal(ui.button('download').disabled,false);
  ui.button('test').click();
  ui.button('test').click();
  ui.button('download').click();
  assert.deepEqual(JSON.parse(await workspace.exported.blob.text()),plain(session.source));
  workspace.close();
  session.select('pico');
  assert.equal(instance.value,'expansion','Closed editor retained a selection listener');
  await settle();
  scene.close();
}

async function checkMountedGrip() {
  const sourceItem=entries.find(m=>m.id==='robot-twin-gripper');
  const item={...sourceItem,assembly:{...sourceItem.assembly,draftId:'new-gripper'}};
  const animation=motions[item.id];
  const scene=await app.open(item);
  const ui=app.editorHost();
  const workspace=ui.open(item,scene);
  await workspace.ready;
  const {session}=workspace;
  const {canvas,model,state}=ui.active;
  assert.equal(session.selected,undefined);
  assert(!session.editable,'Opening a published view must not activate draft storage');
  const play=scene.get('.motion-toggle');
  const source=plain(session.data);
  const home=pose(model);
  const clawRow=ui.find('.tree-rows').children.flatMap(g=>g.children).find(b=>b.dataset.instance==='claw-a');
  clawRow.click();
  const originalY=session.selected.position[1];
  const y=ui.find('.position').children[1].lastChild;
  assert.equal(y.valueAsNumber,originalY);
  Object.assign(state,{angle:1.04,elevation:.42,zoom:1.7});
  model.group.position.x+=4;
  const camera=plain(state),pan=model.group.position.clone();
  const stable=()=>{
    assert.equal(ui.active.canvas,canvas);
    assert.equal(ui.active.model,model);
    assert.deepEqual(plain(state),camera);
    assert.equal(model.group.position.distanceTo(pan),0,'Grip changed the pan');
    assert.equal(workspace.highlighted,'claw-a');
    assert.equal(ui.find('.instance').value,'claw-a');
    assert.equal(ui.active.session.selected.name,'claw-a');
    assert.equal(ui.find('.edit-heading h2').textContent,'claw-a');
  };
  await play.onclick();
  app.tick(animation.period/4);
  checkGrip(model,{json:session.data});
  ui.active.session.pick('claw-b');
  assert.equal(workspace.highlighted,'claw-b');
  checkGrip(model,{json:session.data});
  ui.active.session.pick('claw-a');
  stable();
  assert.equal(y.valueAsNumber,originalY);
  await play.onclick();
  restored(model,home,'Grip stop');
  assert(!session.editable);
  assert.equal(session.revision,0);
  ui.button('move').click();
  y.value=originalY+1;
  y.onchange();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(session.selected.position[1],originalY+1);
  stable();
  const edited=pose(model);
  await play.onclick();
  app.tick(animation.period/4);
  checkGrip(model,{json:session.data});
  stable();
  assert.equal(ui.find('.tree-rows').children.flatMap(g=>g.children).find(b=>b.dataset.instance==='claw-a'),clawRow);
  workspace.panel('parts');
  workspace.panel('properties');
  stable();
  await scene.get('.download').onclick();
  assert.deepEqual(JSON.parse(await workspace.exported.blob.text()),plain(session.data));
  await play.onclick();
  restored(model,edited,'Grip on edited placement');
  ui.button('undo').click();
  await new Promise(resolve=>setImmediate(resolve));
  stable();
  assert.deepEqual(plain(session.data),source);
  restored(model,home,'Grip undo');
  assert.equal(y.valueAsNumber,originalY);
  await play.onclick();
  app.tick(animation.period/4);
  ui.button('remove').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(play.textContent,'Grip');
  assert.equal(play.disabled,true,'Missing claw should disable motion');
  assert.equal(workspace.bill.count,item.bill.count-1);
  ui.button('undo').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(play.disabled,false);
  stable();
  await play.onclick();
  workspace.close();
  await new Promise(resolve=>setImmediate(resolve));
  scene.close();
}

// Repeat inspection using the combined surface, including build variants.
// Each opens without a selected part and with independent storage.
async function checkWorkspaceBuild(build) {
  const {assembly}=build;
  const item={...build,assembly:{...assembly,draftId:'mounted-'+assembly.draftId}};
  const animation=motions[assembly.model.id];
  const scene=await app.open(item);
  scene.checkInputs('gallery');
  const installed=scene.model.bodies.map(body=>body.piece);
  const ui=app.editorHost();
  const workspace=ui.open(item,scene);
  await workspace.ready;
  const {model,session}=ui.active;
  scene.checkInputs('workspace');
  assert.throws(()=>scene.view.mountWorkspace({}),/already open/);
  assert(model===scene.model,'Workspace replaced the mounted scene');
  const sameNodes=()=>assert(installed.every((piece,i)=>model.group.children[i]===piece.group),
    'Inspection replaced an installed node');
  sameNodes();
  assert(session.ready,assembly.draftId);
  const file=build.files.json;
  const original=JSON.stringify([file.json,file.neutral.analysis.pieces,workspace.bill]);
  const gridFrame=model.group.position.clone();
  const {state}=ui.active;
  Object.assign(state,{angle:1.04,elevation:.42,zoom:1.7});
  model.group.position.add(new T.Vector3(4,-3,2));
  const camera=plain(state), center=model.group.position.clone(), size=model.extent.clone();
  function restoredCamera() {
    assert(ui.active.model===model && ui.active.state===state);
    assert.deepEqual(plain(state),camera);
    close(model.group.position.distanceTo(center),0,'Restore pan');
    close(model.extent.distanceTo(size),0,'Restore framing');
    sameNodes();
  }
  checkPlacement(model,file);
  const home=pose(model);
  const explode=scene.get('.explode-toggle');
  await explode.onclick();
  const spread=pose(model);
  assert.notDeepEqual(spread,home);
  const selected=assembly.model.instances.at(-1).id;
  session.pick(selected);
  ui.button('transparent-selection').click();
  const selectedMesh=model.bodies.find(b=>b.instance.id===selected).piece.meshes[0];
  assert(selectedMesh.userData.faded);
  assert.equal(selectedMesh.material.color.getHexString(),'00c6ba');
  await scene.get('.download').onclick();
  assert.deepEqual(JSON.parse(await workspace.exported.blob.text()),plain(file.json));
  assert.equal(workspace.highlighted,selected);
  restored(model,spread,'Selection in exploded view');
  await explode.onclick();
  restored(model,home,'Workspace reassembly');
  restoredCamera();
  if (file.cover) await checkCover({...scene,model},file,home);
  restoredCamera();
  if (animation) await checkPlayback({...scene,model},file,animation,home);
  if (file.json.id==='chick') {
    const pan=scene.pip.inputs[0];
    pan.value=15;
    pan.oninput();
    const turned=pose(model);
    await explode.onclick();
    await explode.onclick();
    restored(model,turned,'PIP head position after inspection');
    scene.view.restoreAssembly();
    restored(model,home,'PIP neutral position');
    const shell=model.bodies.find(b=>b.instance.id==='head-shell').piece.meshes[0];
    const {material}=shell, original=material.opacity;
    ui.button('transparent-all').click();
    checkPip({...scene,model},home);
    close(material.opacity,original*.24,'Cutaway lost user transparency');
    ui.button('transparent-reset').click();
    close(material.opacity,original,'Shell opacity');
    ui.button('transparent-selection').click();
  }
  restoredCamera();
  assert(selectedMesh.userData.faded);
  assert.equal(JSON.stringify([workspace.session.data,workspace.session.resolved.analysis.pieces,workspace.bill]),original);
  assert.equal(workspace.session.revision,0);
  assert.equal(workspace.session.focusedId,selected);
  assert(!workspace.session.editable);
  const registry=app.lookup('DeckModelSimulations');
  const mechanical=registry.select(assembly).kind==='mechanics';
  const setup=ui.find('.model-configuration');
  assert.equal(setup.value,'auto',assembly.draftId);
  assert.deepEqual(Array.from(setup.children,option=>option.value),
    ['auto',...registry.describe(assembly).configurations.map(c=>c.id),'circuits'],assembly.draftId);
  assert(ui.find('.model-circuits').hidden);
  const modelButton=ui.button('perspective-model'),simulate=ui.button('simulate');
  assert.equal(modelButton.getAttribute('aria-current'),'location');
  assert(!modelButton.hidden && !simulate.hidden);
  assert(!ui.button('perspective-wiring').hidden);
  for (const name of ['program','lab','analysis'])
    assert.equal(ui.button('perspective-'+name).hidden,mechanical,assembly.draftId+' '+name);
  if (mechanical) {
    await ui.button('simulate').onclick();
    assert.equal(simulate.getAttribute('aria-current'),'location');
    assert.equal(modelButton.getAttribute('aria-pressed'),'false');
    assert(!ui.find('.lift-panel').hidden && !ui.find('.dynamics-panel').hidden,assembly.draftId);
    assert(ui.find('.static-tests').hidden);
    assert.equal(app.lookup('typeof DeckCircuitWorkspace'),'undefined');
    modelButton.click();
    assert.equal(modelButton.getAttribute('aria-current'),'location');
    assert.equal(simulate.getAttribute('aria-current'),null);
    assert(ui.find('.lift-panel').hidden);
    ui.button('test').click();
    assert.equal(simulate.getAttribute('aria-current'),'location');
    ui.button('test').click();
    assert.equal(modelButton.getAttribute('aria-current'),'location');
    assert(ui.find('.lift-panel').hidden);
    assert.equal(workspace.session.revision,0);
    assert.equal(workspace.session.focusedId,selected);
    restoredCamera();
  }
  workspace.close();
  scene.checkInputs('gallery');
  assert(await scene.view.loading===model);
  sameNodes();
  assert(!selectedMesh.userData.faded);
  close(model.group.position.distanceTo(gridFrame),0,'Restore original gallery frame');
  await new Promise(resolve=>setImmediate(resolve));
  scene.close();
}

// Drive the actual pointer listener through two visible layers, then
// close with an update still queued. No synthetic instance IDs for picks.
async function checkPicking() {
  const item=entries.find(m=>m.id==='cube');
  const scene=await app.open(item);
  const {canvas,panel,article,model}=scene;
  // A pointer from the card must not follow the canvas into a workspace.
  const touch={button:0,target:canvas,pointerId:7,pointerType:'touch',clientX:440,clientY:350};
  canvas.emit('pointerdown',touch);
  const ui=app.editorHost();
  const workspace=ui.open(item,scene);
  await workspace.ready;
  canvas.clientWidth=canvas.clientHeight=64;
  app.tick(0);
  assert(canvas.pixels.some((v,i)=>i%4===3 && v===255));
  const camera=ui.active.camera;
  const angle=ui.active.state.angle;
  canvas.emit('pointermove',{...touch,clientX:510});
  close(ui.active.state.angle,angle,'Stale gallery gesture');
  workspace.session.select('rear-bottom');
  const secondTouch={...touch,pointerId:8,clientX:560};
  panel.emit('pointerdown',touch);
  panel.emit('pointerdown',secondTouch);
  const initialZoom=ui.active.state.zoom;
  canvas.emit('pointermove',{...secondTouch,clientX:620});
  canvas.emit('pointerup',touch);
  canvas.emit('pointerup',secondTouch);
  close(ui.active.state.zoom,initialZoom*1.5,'One pinch');
  assert.equal(workspace.session.focusedId,'rear-bottom','A pinch must preserve the selection');
  canvas.emit('dblclick');
  app.tick(0);
  close(ui.active.state.zoom,initialZoom,'Reset after pinch');
  const event={button:0,target:canvas,pointerId:1,clientX:500,clientY:350};
  function tap(expected) {
    panel.emit('pointerdown',event);
    canvas.emit('pointerup',event);
    assert.equal(workspace.session.focusedId,expected);
    assert.equal(workspace.highlighted,expected);
    assert.equal(ui.active.session.focused.name,expected);
  }
  tap('front-top');
  const face=model.group.getObjectByName('front-top');
  ui.button('transparent-selection').click();
  tap('rear-bottom');
  ui.button('transparent-all').click();
  tap('front-top');
  ui.button('transparent-reset').click();
  face.visible=false;
  tap('rear-bottom');
  face.visible=true;
  tap('front-top');
  article.emit('keydown',{target:canvas,key:'f'});
  app.tick(0);
  assert(ui.active.camera===camera);
  assert(ui.active.state.zoom>model.initial.zoom);
  const pan=model.group.position.clone(), zoom=ui.active.state.zoom;
  app.reduce(false);
  await scene.get('.explode-toggle').onclick();
  app.tick(250);
  assert.notEqual(position(model,'front-top').distanceTo(new T.Vector3(...item.assembly.neutral.describe('front-top').instance.position)),0);
  scene.view.restoreAssembly();
  app.tick(2000);
  checkPlacement(model,item.files.json);
  close(model.group.position.distanceTo(pan),0,'Interrupted explosion changed the pan');
  close(ui.active.state.zoom,zoom,'Interrupted explosion changed the zoom');
  app.reduce(true);
  scene.get('.reset').onclick();
  app.tick(0);
  tap('front-top');
  ui.button('move').click();
  ui.find('.grid-step').value=1;
  const before=pose(model);
  panel.emit('pointerdown',{...event,altKey:true});
  canvas.emit('pointermove',{...event,clientX:560});
  assert.equal(model.group.children.length,13,'Alt-drag should show a copy');
  canvas.emit('pointercancel',event);
  restored(model,before,'Cancelled copy');
  function escape() {
    let count=0;
    article.emit('keydown',{target:canvas,key:'Escape',preventDefault(){count++;}});
    return count;
  }
  ui.button('tree').click();
  assert.equal(escape(),1);
  assert(ui.commands.moving(),'Closing the tree should preserve Move');
  assert.equal(escape(),1);
  assert(!ui.commands.moving());
  assert.equal(workspace.session.focusedId,'front-top');
  assert.equal(escape(),1);
  assert.equal(workspace.session.focusedId,undefined);
  assert.equal(escape(),0,'The page can now return to the gallery');
  tap('front-top');
  workspace.close();
  assert.equal(panel.listeners.get('pointerdown').size,0);
  assert.equal(canvas.listeners.get('pointerup').size,0);
  await scene.view.loading;
  scene.close();

  // Direct entry can mount before the first intersection event. A closed
  // workspace must neither finish the old load nor keep its nodes alive.
  const direct=await app.open(item,false);
  const first=ui.open(item,direct);
  first.close();
  await first.ready;
  const second=ui.open(item,direct);
  await second.ready;
  first.close();
  direct.checkInputs('workspace');
  const root=ui.active.model.group;
  assert.equal(root.children.length,12);
  second.close();
  assert.equal(root.children.length,0);
  direct.close();
}

async function checkSceneLifetime() {
  const scenes=app.lookup('DeckModelScene');
  const {assembly}=entries.find(m=>m.id==='robot-twin-gripper');
  const {neutral}=assembly, first=scenes.create(), second=scenes.create();
  const changed=structuredClone(assembly.model);
  changed.instances[0].position[0]+=5;
  const next=assembly.resolve(changed);
  const obsolete=first.mount(neutral);
  const [model,other]=await Promise.all([first.mount(next),second.mount(neutral)]);
  assert.equal(await obsolete,undefined,'An obsolete load reached the scene');
  checkPlacement(model,{layers:next.layers});
  checkPlacement(other,{layers:neutral.layers});
  assert(model.meshes[0].geometry===other.meshes[0].geometry);
  assert(model.meshes[0].material!==other.meshes[0].material);
  const node=model.group.children[0];
  assert(await first.mount(neutral)===model);
  assert(model.group.children[0]===node);
  const grip=app.lookup('twinGripperMotion')(model);
  grip(.25);
  const jaw=pose(model);
  const inspection=scenes.inspection(model,{...model.initial},'explode');
  inspection.apply(.25);
  inspection.apply(1);
  inspection.restore();
  restored(model,jaw,'Inspection of a moving pose');
  checkGrip(model,{json:neutral.model});
  const bad={...neutral,layers:[{...neutral.layers[0],encoded:null}]};
  await assert.rejects(first.mount(bad),/Missing mesh data/);
  restored(model,jaw,'Failed load changed the active scene');
  const pending=first.mount(next);
  first.dispose();
  assert.equal(await pending,undefined);
  assert.equal(model.group.children.length,0);
  checkPlacement(other,{layers:neutral.layers});
  second.dispose();
}

async function main() {
  checkRoutes();
  await checkSceneLifetime();
  const copies=[];
  for (const item of entries) for (const build of builds(item)) {
    const {id} = item;
    try {
      const before = JSON.stringify([build.assembly.model,build.bill]);
      const resolved = checkAssembly(build,id);
      await checkPrints(build);
      const rig = checkSnapshot(build,resolved);
      if (id==='robot-pan-tilt') {
        checkLoad(build,resolved);
        await checkPanTilt(rig);
      }
      await checkScene(build);
      checkDraft(build);
      if (id==='robot-twin-gripper') await checkEditedGrip(build);
      copies.push(await checkPersonal(item,build));
      assert(JSON.stringify([build.assembly.model,build.bill])===before,'Model or bill changed');
    } catch (error) {
      console.error('Failed build',build.assembly.draftId);
      throw error;
    }
  }
  assert.equal(copies.length,56);
  await checkSession();
  await checkPicking();
  await checkEditorBindings();
  await checkMountedGrip();
  for (const item of entries) for (const build of builds(item)) await checkWorkspaceBuild(build);
  assert.deepEqual(sorted(await app.vfs.ls('/')),sorted(['user_models/',...copies]),
    'Only explicit model saves may create files');
  console.log('Verified '+entries.length+' catalog models, '+copies.length+' builds, '+prints.size+
    ' STL downloads, gallery and personal mounts, touch, picking, scene reuse, edited Grip, hardware, inspections, playback, drafts, loads and graphics fallbacks.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
