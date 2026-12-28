'use strict';

// Compare displayed geometry with independent world coordinates at the same
// worker times. Use real Three.js meshes, cameras and pick rays. Only the
// GPU draw call and browser controls are replaced here.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,templates,S,D,load,worker}=require('./check_components.cjs');
const {Element,Option}=require('./simulation/editor_page.cjs').page('simulation.html');
const T=context.THREE;
let contexts=0,draws=0;
class Renderer {
  constructor() { contexts++; this.domElement={}; }
  setSize(width,height) { Object.assign(this.domElement,{width,height}); }
  render(scene,camera) {
    scene.updateMatrixWorld();
    assert(camera.isOrthographicCamera);
    draws++;
  }
}
function createElement(tag) {
  const element=new Element(tag);
  if (tag==='canvas') element.getContext=type=>{
    assert.equal(type,'2d');
    return {clearRect(){},drawImage(){}};
  };
  return element;
}
const document={
  documentElement:{dataset:{}},createElement,createElementNS:(ns,tag)=>createElement(tag),
  head:{append(script){
    const file=script.src;
    if (/^(parts|components|models)\/mesh-|^models\/[\w-]+\/motion\.js$|^lib\/model-scene\.js$/.test(file)) {
      document.currentScript=script;
      load(file.slice(0,-3));
    }
    script.onload();
  }}
};
Object.assign(context,{THREE:{...T,WebGLRenderer:Renderer},document,Option,window:{WebGL2RenderingContext:true},
  Blob,DecompressionStream,atob,Response,devicePixelRatio:1});
for (const name of ['workbench-tools','simulation/environment-view','simulation/joint-fields','simulation/robot-view',
    'simulation/mechanism-view','simulation/leg-view']) load('lib/'+name);
const get=expr=>vm.runInContext(expr,context);
const preview=get('DeckMechanismPreview');
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' vs '+b);
const equal=(a,b)=>a.forEach((v,i)=>near(v,b[i]));
async function until(w,ms) {
  while (!w.frame.done && w.frame.now<ms) await w.send('step');
  assert(w.frame.now>=ms);
  return w.frame;
}

function controls() {
  const elements=new Map();
  function el(id) {
    if (!elements.has(id)) elements.set(id,new Element());
    return elements.get(id);
  }
  const rack=new Element();
  rack.insertBefore=node=>{if (node.textContent==='Reset view') rack.reset=node;else rack.lid=node;};
  rack.append(el('explode'));
  let selected,view;
  const selection=get('DeckWorkbenchTools.selection')(id=>selected=id);
  const attach=selection.attach;
  selection.attach=(canvas,v,redraw)=>{
    view=v;
    return attach(canvas,v,redraw);
  };
  return {el,rack,selection,get view(){return view;},get selected(){return selected;}};
}

// This follows the mechanical convention independently of the view adapter.
// Point transformations act about the hip, axle or cam before translation.
function position(point,id,m) {
  if (!m) return point;
  let [x,y,z]=point;
  const turn=(a,b,r)=>[a*Math.cos(r)-b*Math.sin(r),a*Math.sin(r)+b*Math.cos(r)];
  if (m.kind==='pip') {
    if (id.startsWith('spring-')) z=50+(z-50)*(1-m.lift/25);
    else if (!id.startsWith('foot-') && id!=='slider') z-=m.lift;
    [y,z]=turn(y+6.5,z-112,m.lean);
    return [x,y-6.5-112*m.lean-m.distance,z+112+m.flight];
  }
  if (m.kind==='stride') {
    [y,z]=turn(y,z-80,m.pitch);
    [z,x]=turn(z,x,m.roll);
    z+=80;
  } else {
    y-=m.offset;
    [z,x]=turn(z,x,m.roll||0);
    [y,z]=turn(y,z,m.pitch||0);
  }
  [x,y]=turn(x,y,m.yaw);
  return [x+m.x,y+m.y,z+(m.z||0)];
}

async function mechanism(id) {
  const {circuit,layout}=await templates.clone(id);
  const plan=S.plan(circuit,D,id.startsWith('rat')?'drive-on':circuit.states[0],false,layout.simulation);
  assert(!plan.problem,plan.problem);
  const {assembly}=plan.options,{dc,mobile,terrain}=plan.routing;
  const ui=controls(),{el,selection,rack}=ui;
  const state={angle:-1.05,elevation:.42,zoom:1};
  const open=()=>preview(el,assembly,{rover:dc?.rover,mobile:mobile?.enabled,terrain,selection,hasTarget:true,state});
  const app=open();
  const w=await worker(plan);
  if (id==='robot-stride') {
    const rest=await until(w,350);
    assert.equal(rest.mobile.contacts,4);
    await w.send('trigger','4');
  }
  const f=await until(w,id==='robot-stride'?1200:500);
  const saved=JSON.stringify(f);
  const sample=()=>app.draw(f.mechanism,f.mobile,f.environment,f.rigid?.center);
  sample();
  await app.ready;
  assert(ui.view,el('model-note').textContent);
  const {model,camera,canvas,world}=ui.view;
  const neutral=JSON.stringify(assembly);
  assert.equal(model.bodies.length,assembly.bodies.length);
  assert.equal(model.sourceId,assembly.source);
  const byId=new Map(f.mechanism.map(b=>[b.id,b]));
  const locations=()=>model.bodies.map(({piece})=>piece.group.getWorldPosition(new T.Vector3()).toArray());
  const posed=locations();
  const check=()=>model.bodies.forEach(({piece,instance,owner},i)=>{
    const pose=byId.get(instance.id);
    const origin=pose?.position||instance.position;
    equal(posed[i],position(origin,owner,f.mobile));
    // Include a point away from the origin to check basis order and the
    // actuator rotation, including the compressed spring's nonuniform scale.
    const rest=new T.Group();
    get('placeInstance')(rest,instance);
    const p=new T.Vector3(2,-4,7).applyQuaternion(rest.quaternion).toArray();
    const point=origin.map((v,k)=>v+(pose?p.reduce((s,n,j)=>s+n*pose.basis[j][k],0):p[k]));
    const moved=piece.group.localToWorld(new T.Vector3(2,-4,7)).toArray();
    equal(moved,position(point,owner,f.mobile));
  });
  check();
  const assertRestored=()=>locations().forEach((p,i)=>equal(p,posed[i]));
  el('explode').click();
  assert(locations().some((p,i)=>Math.abs(p[2]-posed[i][2])>1));
  sample();
  el('explode').click();
  assertRestored();
  if (assembly.cover) {
    assert(!rack.lid.hidden);
    rack.lid.click();
    assert(locations().some((p,i)=>p.some((v,j)=>Math.abs(v-posed[i][j])>5)));
    rack.lid.click();
    assertRestored();
  }
  app.draw();
  sample();
  assertRestored();
  assert.equal(JSON.stringify(assembly),neutral);
  assert.equal(JSON.stringify(f),saved,'Drawing mutated the worker frame');
  assert.equal(ui.view.camera,camera);
  const box=el('model-scene');
  const event={target:canvas,pointerId:3,button:0,clientX:500,clientY:350};
  box.emit('pointerdown',event);
  box.emit('pointermove',{...event,clientX:560});
  box.emit('pointerup',event);
  box.emit('wheel',{deltaY:-100});
  assert(state.angle!==-1.05 && state.zoom>1);
  const moved={...state};
  if (id==='simulation-pan-tilt') {
    const cameraBody=model.bodies.find(b=>b.instance.id==='camera');
    const material=cameraBody.piece.meshes[0].material;
    selection.select('camera');
    assert.equal(material.emissive.getHex(),0xb87504);
    // Pick a real visible triangle in the assembled, posed model.
    for (const {piece} of model.bodies) {
      const p=piece.group.getWorldPosition(new T.Vector3()).project(camera);
      const event={button:0,pointerId:2,clientX:500*(1+p.x),clientY:350*(1-p.y)};
      canvas.emit('pointerdown',event);
      canvas.emit('pointerup',event);
      if (ui.selected) break;
    }
    assert(byId.has(ui.selected));
    assert.equal(world.children.length,1);
    el('rigid-mark').checked=true;
    app.draw(f.mechanism,null,null,[1,2,3]);
    el('rigid-mark').emit('change');
    assert(world.children[0].visible);
    equal(world.children[0].position.toArray(),[1,2,3]);
  }
  app.dispose();
  assert.equal(world.children.length,0);
  assert.equal(model.group.children.length,0);
  assert.equal(canvas.listeners.get('pointerdown').size,0);
  assert.equal(box.listeners.get('wheel').size,0);
  assert.equal(box.onpointerdown,null);
  if (id==='simulation-pan-tilt') {
    const next=open();
    await next.ready;
    assert.deepEqual(state,moved);
    rack.reset.click();
    assert.deepEqual(state,{angle:-1.05,elevation:.42,zoom:1});
    next.dispose();
  }
  console.log(id+' · '+posed.length+' placements at '+f.now+' ms');
}

async function biped() {
  const ui=controls(),{el,selection}=ui;
  const scene=get('DeckLegScene')(el,selection);
  const {circuit}=await templates.clone('robot-duo');
  const settings=get('DeckRobotSettings.defaults()');
  settings.payloadG=25;
  settings.offsetMm=12;
  const plan=S.plan(circuit,D,circuit.states[0],false,{duo:{...get('DeckRobotConfigs.duo.defaults'),leg:settings}});
  const w=await worker(plan),f=await until(w,1760);
  assert(f.leg.history.length && f.leg.normal.some(n=>n>0));
  const saved=JSON.stringify(f);
  const terrain={objects:[{id:'ball',x:10,y:15,z:12,radius:12}]};
  const paint=scene.configure(plan.routing.fixture,settings,terrain);
  scene.draw(f.leg);
  await paint;
  assert(ui.view,el('leg-caption').textContent);
  const {model,world,canvas,camera}=ui.view;
  assert.equal(model.bodies.length,75);
  const cell=()=>model.group.getObjectByName('duo-cell').position.toArray();
  equal(cell(),[4,23,207.2]);
  assert.ok(Math.abs(f.leg.massG-294.65)<1e-6);
  const imu=()=>model.group.getObjectByName('imu').getWorldPosition(new T.Vector3()).toArray();
  const expected=new T.Vector3(25.4,-23.91,203.124-164).applyQuaternion(model.group.quaternion)
    .add(new T.Vector3(...f.leg.position));
  equal(imu(),expected.toArray());
  const [objects,grid,payload]=world.children;
  assert(grid.visible && payload.visible);
  const marker=new T.Vector3(12,0,215-164).applyQuaternion(model.group.quaternion).add(new T.Vector3(...f.leg.position));
  equal(payload.position.toArray(),marker.toArray());
  scene.draw({...f.leg,collisions:{objects:[{id:'ball',center:[10,11,12]}]}});
  equal(objects.children[0].position.toArray(),[10,11,12]);
  el('leg-deck').click();
  assert(!objects.visible && !payload.visible);
  equal(cell(),[4,23,261.2]);
  el('leg-deck').click();
  equal(cell(),[4,23,207.2]);
  assert(objects.visible && payload.visible);
  equal(imu(),expected.toArray());
  el('leg-explode').click();
  assert(!grid.visible);
  el('leg-explode').click();
  scene.draw(f.leg);
  assert.equal(ui.view.camera,camera);
  equal(cell(),[4,23,207.2]);
  equal(imu(),expected.toArray());
  assert.equal(JSON.stringify(f),saved);
  const fixture=get('DeckLegFixtures.left'),options=get('DeckLegSettings.defaults()');
  const leg=get('DeckLeg')(fixture,options).snapshot();
  const ready=scene.configure(fixture,options);
  scene.draw(leg);
  await ready;
  assert.notEqual(ui.view.canvas,canvas);
  assert.equal(canvas.listeners.get('pointerdown').size,0);
  assert.equal(el('leg-scene').children.length,1);
  assert(el('leg-deck').hidden);
  assert.equal(ui.view.model.bodies.length,fixture.groups.reduce((n,g)=>n+g.members.length,0));
  scene.dispose();
  assert.equal(el('leg-scene').children.length,0);
  console.log('DUO · IMU, deck load, terrain, contact history and leg switch at '+f.now+' ms');
}

async function reconfigure() {
  const {circuit,layout}=await templates.clone('simulation-pan-tilt');
  const ui=controls(),{el,selection}=ui;
  const add=(parent,tag,style,text)=>{
    const node=new Element(tag);
    node.textContent=text;
    parent.append(node);
    return node;
  };
  const panel=get('DeckMechanismPanel')(el,add,null,selection);
  const configure=options=>{
    const plan=S.plan(circuit,D,circuit.states[0],false,options);
    assert(!plan.problem,plan.problem);
    panel.configure(circuit,plan,options);
  };
  configure(layout.simulation);
  for (let i=0;i<200 && !ui.view;i++) await new Promise(resolve=>setTimeout(resolve,5));
  assert(ui.view,el('model-note').textContent);
  const {canvas,camera}=ui.view;
  el('model-scene').emit('wheel',{deltaY:-100});
  const state={...ui.view.state};
  const next=structuredClone(layout.simulation);
  next.assembly.joints.find(j=>j.child==='cradle').limits=[-8,8];
  configure(next);
  assert.equal(canvas,el('model-scene').lastChild);
  assert.equal(ui.view.camera,camera);
  assert.deepEqual({...ui.view.state},state);
  assert.equal(el('model-scene').listeners.get('wheel').size,1);
  panel.detach();
  assert.equal(canvas.listeners.get('pointerdown').size,0);
}

async function recovery() {
  const {layout}=await templates.clone('rat01');
  const ui=controls(),{el,selection,rack}=ui;
  const open=()=>preview(el,layout.simulation.assembly,{rover:true,selection});
  const delayed=open();
  delayed.dispose();
  context.window.WebGL2RenderingContext=false;
  const flat=open();
  await Promise.all([flat.ready,delayed.ready]);
  assert(!ui.view,'Superseded mount took the canvas');
  const svg=el('model-scene').firstChild;
  const positions=()=>svg.children.map(dot=>[dot.cx,dot.cy]);
  const start=positions();
  rack.lid.click();
  assert.notDeepEqual(positions(),start);
  rack.lid.click();
  assert.deepEqual(positions(),start);
  assert.match(el('model-note').textContent,/body centers/);
  flat.dispose();
  context.window.WebGL2RenderingContext=true;
  const missing=structuredClone(layout.simulation.assembly);
  missing.bodies[0].part='absent';
  delete missing.bodies[0].helper;
  const failed=preview(el,missing,{rover:true,selection});
  await failed.ready;
  assert.match(el('model-note').textContent,/Mesh unavailable.*body centers/);
  failed.dispose();
}

async function main() {
  for (const id of ['simulation-pan-tilt','simulation-twin-gripper','chick','robot-stride','rat01','rat01-sprint','rat01-mini'])
    await mechanism(id);
  await biped();
  await reconfigure();
  await recovery();
  assert.equal(contexts,1);
  assert(draws>50);
  console.log('Verified worker poses, mobile transforms, shared rendering, camera continuity, selection and cleanup.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
