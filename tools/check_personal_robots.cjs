'use strict';

// Exercise the same project creation, snapshot, circuit planner and worker
// as My Designs, without needing a browser or touching any personal files.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,templates,checkCircuit,load,S,D,B,R,E,worker,src,nano,template}=require('./check_components.cjs');
const Store=require('../docs/lib/design-store.js');
vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
const {physical,M,models,pages,study,leg,whole}=vm.runInContext(
  '({physical:DeckPhysical,M:DeckMechanism,models:modelCatalog,pages:DeckPages.entries,'+
  'study:DeckStudy,leg:DeckLegSettings,whole:DeckRobotSettings})',context);
const near=(x,y,tol=1e-8)=>assert.ok(Math.abs(x-y)<tol,x+' ≠ '+y);
function plan(data,settings=data.layout.simulation) {
  return S.plan(data.circuit,D,data.circuit.states[0],false,settings);
}
async function advance(w,ms) {
  while (!w.frame.done && w.frame.now<ms) await w.send('step');
  assert.ok(w.frame.now>=ms);
  return w.frame;
}
const saved=d=>JSON.parse(JSON.stringify(d));
function checkMass() {
  const shape=[0,0,0,1,2,3,0,0,0],rotation=[0,0,90];
  const bodies=[-10,10].map(x=>({shape,rotation,position:[x,0,0],mass:{grams:500,status:'measured'}}));
  const {centerMm,inertiaKgM2:I}=physical.properties(bodies);
  assert.deepEqual(saved(centerMm),[0,0,0]);
  [2,101,103,0,0,0].forEach((value,i)=>near(I[i]*1e6,value));
  const missing={id:'empty'};
  const unknown=physical.properties([missing]);
  assert.equal(unknown.centerMm,null);
  assert.equal(unknown.inertiaKgM2,null);
  assert.deepEqual(Array.from(unknown.unknown),['empty']);
  const partial=physical.properties([...bodies,missing]);
  near(partial.massKg,1);
  assert.deepEqual(Array.from(partial.unknown),['empty']);
  assert.deepEqual(saved(partial.inertiaKgM2),saved(I));
}
async function project(source) {
  const record=Store.copy('models','My '+source,{source,model:models[source]});
  record.updated=10;
  const pick=templates.forModel(record);
  const template=await templates.clone(pick.id),before=JSON.stringify(template);
  const data=saved(Store.copy('circuits','My project',await templates.project(template,record)));
  assert.equal(JSON.stringify(template),before);
  checkCircuit(data);
  const p=plan(data);
  assert.ok(!p.problem,source+' '+p.problem);
  assert.equal(p.options.assembly.model,record.id);
  assert.equal(p.options.assembly.source,source);
  assert.equal(data.layout.simulation.followModel,true);
  assert.ok(p.routing.mechanism.properties.massKg>0);
  return {data,record,p,template};
}
// Exercise the real panel against the generated IDs without WebGL. This
// also covers configuring a mechanism before its wiring passes inspection.
async function editor(data,record) {
  class Element {
    constructor() {this.children=[];this.value='';this.dataset={};}
    get value() {return this.v;}
    set value(v) {this.v=String(v);}
    append(child) {this.children.push(child);}
    remove() {}
    add(choice) {if (!this.children.length) this.value=choice.value;this.append(choice);}
    replaceChildren(...children) {this.children=children;}
    setAttribute(k,v) {this[k]=v;}
  }
  context.Option=class {constructor(text,value) {this.text=text;this.value=value;}};
  const create=context.document.createElement;
  context.document.createElement=tag=>tag==='script'?create():new Element();
  context.document.createElementNS=()=>new Element();
  let source=saved(record),focus;
  context.DeckDesignStore=Store;
  context.window={addEventListener(event,callback){if (event==='focus') focus=callback;},
    vfsReady:{ls:async()=>source?[source.id+'.json']:[],fileSystem:{
      async readFile(path) {
        assert.equal(path,'/user_models/'+source.id+'.json');
        return {bytes:new TextEncoder().encode(JSON.stringify(source))};
      }
    }}};
  const settled=()=>new Promise(resolve=>setImmediate(resolve));
  const template=require('node:fs').readFileSync(__dirname+'/../docs/simulation.html','utf8');
  const controls=new Map();
  for (const [,id] of template.matchAll(/id="sim-([^"]+)"/g)) {
    assert.ok(!controls.has(id),'Duplicate simulator control '+id);
    controls.set(id,new Element());
  }
  const el=id=>{assert.ok(controls.has(id),id);return controls.get(id);};
  el('explode').parentElement={insertBefore(){}};
  const add=(parent,tag,style,text)=>{const e=new Element();e.textContent=text;parent.append(e);return e;};
  load('lib/simulation/joint-fields');
  load('lib/model-scene');
  load('lib/simulation/robot-view');
  load('lib/simulation/mechanism-view');
  let updated;
  const panel=vm.runInContext('DeckMechanismPanel',context)(el,add,change=>updated=change);
  const a=M.capture(models['robot-pan-tilt'],'robot-pan-tilt',data.circuit.instances,pages);
  panel.configure(data.circuit,{problem:'draft'},{assembly:a});
  const slots=require('node:fs').readFileSync(__dirname+'/workspace/simulator.html','utf8');
  assert.match(slots,/<template data-slot="MODEL_PREVIEW">\s*<div id="sim-preview"/);
  assert.match(template,/<div id="sim-preview"/);
  assert.ok(!el('preview').hidden);
  assert.match(el('model-title').textContent,/Preview only/);
  const scene=el('model-scene').children[0];
  const pose=()=>scene.children.map(c=>[c.cx,c.cy]);
  const neutral=pose();
  el('child').value='deck';
  el('child').onchange();
  const stats=()=>el('model-balance').children.map(e=>e.textContent);
  const balance=stats();
  assert.match(balance[2],/measured .* g.*estimated .* g.*unknown/);
  assert.match(el('mass-note').textContent,/Saved catalog weight · uniform printed solid/);
  const stored=saved(a);
  el('body-mass').value=110;
  el('mass-source').value='measured';
  el('joints').oninput({target:el('body-mass')});
  assert.match(stats()[0],/Draft/);
  assert.notEqual(stats()[1],balance[1]);
  assert.match(el('mass-note').textContent,/Draft weight/);
  el('body-mass').value='';
  el('joints').oninput({target:el('body-mass')});
  assert.match(el('mass-note').textContent,/Unknown weight/);
  assert.ok(stats().some(line=>line?.includes('deck')));
  el('revert-joint').onclick();
  assert.deepEqual(stats(),balance);
  assert.deepEqual(saved(a),stored);
  assert.equal(el('joint-kind').value,'revolute');
  assert.ok(el('rig-map').children[0].children.length>a.bodies.length);
  el('min').value=-5;
  el('max').value=4;
  el('scrub').value=3;
  el('joints').oninput({target:el('scrub')});
  assert.equal(el('model-error').textContent,'');
  assert.equal(el('scrub-label').textContent,'3.0°');
  assert.notDeepEqual(pose(),neutral);
  assert.ok(el('rig-map').children[0].children.some(c=>c.class==='ghost'));
  el('apply-joint').onclick();
  assert.deepEqual(saved(updated.assembly.joints.find(j=>j.child==='deck').limits),[-5,4]);
  assert.equal(a.joints.find(j=>j.child==='deck').limits,undefined);
  el('parent').value='cradle';
  el('apply-joint').onclick();
  assert.match(el('model-error').textContent,/parent chain/);

  updated=null;
  panel.configure(data.circuit,{problem:'draft'},data.layout.simulation);
  await settled();
  assert.match(el('revision').textContent,/Up to date/);
  assert.equal(updated,null);
  source.updated++;
  source.model.instances.find(b=>b.id==='pan').position[0]+=7;
  await focus();
  await settled();
  assert.equal(el('model-error').textContent,'');
  assert.equal(updated.assembly.joints.find(j=>j.child==='deck').pivot[0],7);
  const pinned={...updated,followModel:false};
  updated=null;
  source.updated++;
  panel.configure(data.circuit,{problem:'draft'},pinned);
  await settled();
  assert.equal(updated,null);
  el('sync-model').onclick();
  assert.equal(updated.assembly.updated,source.updated);
  source=null;
  focus();
  await settled();
  assert.match(el('revision').textContent,/snapshot is still usable/);
  assert.ok(!plan(data,updated).problem);
}
async function program(data,p,record) {
  const {database}=require('./check_infrastructure.cjs');
  Object.assign(context,{Blob,EventTarget,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})}});
  for (const script of ['lib/workspace/vfs','lib/design-store','lib/simulation/sync','lib/circuit-creation']) load(script);
  const creation=vm.runInContext('DeckCircuitCreation',context);
  const vfs=new context.VirtualFileSystem(database());
  const from=src.open(vfs,data.id,p);
  await from.read();
  const text=p.routing.source+'\n// personal edit\n';
  const original=await from.copy(text);
  const {id,warning}=await creation.personal(vfs,'Second robot',{data},record);
  assert.equal(warning,undefined);
  const target=src.open(vfs,id,p);
  const path=await target.read();
  assert.ok(path.startsWith('/user_simulations/'+id+'/'));
  assert.notEqual(path,original);
  assert.equal(await target.read(),path);
  assert.equal(await target.source(path),text);
  assert.equal(await from.read(),original);
  await vfs.fileSystem.rm(original);
  const missing=await creation.personal(vfs,'Third robot',{data},record);
  assert.match(missing.warning,/missing/);
  assert.equal(await src.open(vfs,missing.id,p).read(),'');
}
async function projects() {
  for (const id of ['rat01','rat01-mini','rat01-sprint','chick','robot-stride','robot-twin-gripper']) {
    const {p,data,template}=await project(id);
    if (id.startsWith('rat')) {
      // Going through My Models and My Circuits changes the storage IDs,
      // never the physical bodies, payload allowance or axle dynamics.
      const drive=d=>S.plan(d.circuit,D,'drive-on',false,d.layout.simulation);
      const original=drive(template),copy=drive(data);
      for (const test of [original,copy]) assert.ok(!test.problem,test.problem);
      const a=original.routing,b=copy.routing;
      assert.deepEqual(saved(a.mechanism.bodies),saved(b.mechanism.bodies),id);
      assert.equal(a.dc.cfg.mass,b.dc.cfg.mass);
      assert.equal(original.options.inertiaRevision,copy.options.inertiaRevision);
      const current=E.capture(original),legacy=saved(current);
      legacy.options.inertiaRevision=vm.runInContext('DeckPhysicalCatalog.revision',context);
      assert.ok(!E.matches(legacy,current),'Do not replay older axle dynamics');
      assert.ok(!study.matches(current,legacy),'Do not mix incompatible calibration trials');
      for (const r of [a,b]) {
        near(r.dc.knownMass,r.mechanism.properties.massKg*1000);
        near(r.mobile.grams,r.dc.knownMass+r.dc.cfg.mass);
        assert.ok(r.dc.yawInertia>0,id);
      }
      near(a.dc.yawInertia,b.dc.yawInertia);
      const before=await advance(await worker(original),240);
      const after=await advance(await worker(copy),240);
      assert.ok(before.drivetrain.body.distance>0,id);
      assert.deepEqual(after.drivetrain,before.drivetrain,id);
    }
    if (id==='rat01') {
      const a=data.layout.simulation.assembly;
      const driver=a.bodies.find(b=>b.helper==='electronics_drv8833');
      driver.helper='electronics_l9110s';
      a.bindings=a.bindings.filter(b=>b.body!==driver.id);
      assert.match(plan(data).problem,/driver type/);
    }
    if (id==='robot-twin-gripper') assert.equal(p.routing.mechanism.joints.filter(j=>j.kind==='revolute').length,2);
    else assert.ok(p.routing.mobile.enabled,id);
  }
  const {data,record,p}=await project('robot-pan-tilt');
  await editor(data,record);
  await program(data,p,record);
  const a=data.layout.simulation.assembly;
  // New model-owned stops and measured masses must reach the running
  // circuit. Updating a copy must leave the previous experiment unchanged.
  const linked=saved(record),before=saved(a);
  const neutral=vm.runInContext('DeckCatalog',context).resolveModel(linked.model,linked.source);
  const mechanism=linked.model.mechanism=M.definition(neutral,a);
  mechanism.joints.find(j=>j.child==='deck').limits=[-2,2];
  mechanism.masses.push({body:'camera',grams:10.45,status:'measured'});
  linked.updated++;
  const changed=plan(await templates.project(data,linked));
  assert.ok(!changed.problem,changed.problem);
  assert.equal(changed.routing.mechanism.bodies.find(b=>b.id==='camera').mass.grams,10.45);
  const result=await advance(await worker(changed),220);
  const displaced=result.mechanism.find(b=>b.id==='deck').value;
  assert.ok(displaced>1 && displaced<=2,displaced);
  assert.deepEqual(saved(a),before);
  const joint=a.joints.find(j=>j.child==='deck');
  joint.limits=[-3,4];
  const tilt=a.joints.find(j=>j.child==='cradle');
  Object.assign(tilt,{kind:'prismatic',travel:-45,limits:[-2,1]});
  Object.assign(a.bodies.find(b=>b.id==='camera'),{mass:{grams:11,status:'measured'},override:true});
  const bad=saved(a);
  bad.joints.find(j=>j.child==='deck').limits=[2,10];
  assert.throws(()=>M.compile(bad,data.circuit.instances),/stops/);
  const pan=record.model.instances.find(b=>b.id==='pan');
  pan.position[0]+=10;
  record.updated++;
  const edited=await templates.project(data,record);
  const output=plan(edited);
  assert.ok(!output.problem,output.problem);
  const rig=output.routing.mechanism;
  assert.equal(rig.joints.find(j=>j.child==='deck').pivot[0],joint.pivot[0]+10);
  assert.equal(rig.bodies.find(b=>b.id==='camera').mass.grams,11);
  const f=await advance(await worker(output),220);
  const angle=id=>f.mechanism.find(b=>b.id===id).value;
  // Backlash and gravity can prevent reaching the exact mechanical stop.
  assert.ok(angle('deck')>3 && angle('deck')<=4);
  assert.ok(angle('cradle')<-1 && angle('cradle')>=-2,angle('cradle'));
  assert.equal(p.mode,'nano');
  const independent=Store.copy('models','Arm',{model:record.model});
  const fresh=await templates.project(data,independent);
  assert.equal(plan(fresh).routing.mechanism.joints.filter(j=>j.kind!=='fixed').length,0);
  const own=fresh.layout.simulation.assembly;
  own.joints.push({...joint,limits:[-1,2]});
  const custom=plan(fresh);
  const image=await src.build('nano','/personal.ino',custom.routing.source);
  const step=await advance(await worker(custom,image),200);
  const value=step.mechanism.find(b=>b.id==='deck').value;
  assert.ok(value>1 && value<=2,value);
  B.remove(fresh,D,'pan');
  assert.ok(!own.bindings.some(b=>b.device==='pan'));
}
async function customDrive() {
  // A standalone mechanism built from two helpers, with no robot preset.
  const circuit=template(nano,'motor_n20');
  const instances=['motor_n20','wheel_tt_065'].map((helper,i)=>({
    helper,id:i?'disc':'motor',position:[i*30,0,20],rotation:[0,0,0]}));
  const record=Store.copy('models','Turntable',{model:{instances}});
  record.updated=11;
  const data=await templates.project({circuit,layout:{}},record);
  const a=data.layout.simulation.assembly;
  assert.equal(a.source,record.id);
  a.joints.push({child:'disc',parent:'motor',driver:'motor',axis:'X',kind:'revolute',
    travel:-90,limits:[-12,7],pivot:[30,0,20]});
  const f=await advance(await worker(plan(data)),180);
  near(f.mechanism.find(b=>b.id==='disc').value,-12);
  near(f.drivetrain.motors[0].turns,12/360);
  const {data:rover}=await project('rat01-sprint');
  const settings=rover.layout.simulation;
  // Remove the preset identity and disable obstacles. Motion still comes
  // from real PWM, wheel assignments and the assembly mass distribution.
  settings.assembly.source=settings.assembly.model;
  delete settings.mobile;
  const drive=S.plan(rover.circuit,D,'drive-on',false,settings);
  assert.ok(!drive.problem,drive.problem);
  assert.equal(drive.routing.mobile.kind,'rover');
  assert.equal(drive.routing.mobile.enabled,false);
  const sample=await advance(await worker(drive),500);
  assert.ok(sample.drivetrain.body.distance>0);
  assert.ok(sample.mechanism.some(b=>b.id==='left-wheel' && Math.abs(b.value)>0));
}
async function personalMeshes(fixture,leg) {
  Object.assign(context,{Blob,DecompressionStream,Response,atob});
  context.document.head.append=script=>{
    assert.match(script.src,/^(parts|components)\/mesh-[\w-]+\.js$/);
    context.document.currentScript=script;
    script.remove=()=>{};
    load(script.src.slice(0,-3));
    script.onload();
  };
  load('lib/simulation/leg-view');
  const view=await vm.runInContext('DeckLegAssembly',context)(fixture);
  const added=view.group.getObjectByName('extra');
  assert.ok(added);
  assert.deepEqual(saved(added.position.toArray()),[35,0,220]);
  view.frame(leg,'explode');
  assert.notDeepEqual(saved(added.position.toArray()),[35,0,220]);
  view.frame(leg);
  assert.deepEqual(saved(added.position.toArray()),[35,0,220]);
}
async function duo() {
  const {record,data,p}=await project('robot-duo');
  const original=whole.fixture();
  assert.equal(p.mode,'duo');
  assert.equal(p.routing.fixture.groups.length,15);
  assert.equal(p.routing.fixture.cell.instance.mass.grams,44.7);
  for (const [i,g] of p.routing.fixture.groups.entries()) {
    const expected=original.groups[i];
    near(g.massKg,expected.massKg);
    g.centerMm.forEach((v,k)=>near(v,expected.centerMm[k],1e-5));
    g.inertiaKgM2.forEach((v,k)=>near(v,expected.inertiaKgM2[k],1e-10));
  }
  const model=record.model;
  model.instances.push({id:'extra',helper:'electronics_18650_cell',position:[35,0,220],rotation:[0,0,0]});
  model.instances.find(b=>b.id==='imu').position[0]-=4;
  model.instances.find(b=>b.id==='range').rotation[2]=90;
  record.updated++;
  const updated=await templates.project(data,record);
  const q=plan(updated),rig=q.routing.fixture;
  assert.ok(!q.problem,q.problem);
  assert.ok(!rig.cell,'Do not add another cell to a personal assembly that already includes one');
  near(q.routing.rangeDir[0],1);
  near(rig.imu[0],original.imu[0]-4);
  const torso=rig.groups[0],base=original.groups[0];
  near(torso.massKg,base.massKg+.0447);
  near(torso.centerMm[0],(base.massKg*base.centerMm[0]+.0447*35-.00175*4)/torso.massKg,1e-5);
  assert.equal(rig.groups.flatMap(g=>g.members).length,75);
  const snapshot=E.capture(p);
  const current=E.capture(q);
  assert.equal(study.matches(snapshot,current),false);
  const w=await worker(q);
  const frame=await advance(w,1600);
  await personalMeshes(rig,frame.leg);
  near(frame.leg.massG,q.options.leg.grams.reduce((sum,n)=>sum+n,0));
  const run=await w.send('stop');
  R.validate({version:1,kind:'simulation',snapshot:current,saved:123,run},updated.circuit.id);
  const replay=await advance(await worker(plan(updated,current.options),null,run),run.now);
  assert.deepEqual(replay.leg,run.leg);
  const a=updated.layout.simulation.assembly;
  a.joints.push({child:'extra',parent:'left-knee',kind:'fixed'});
  const leftSettings={...updated.layout.simulation,leg:leg.defaults('left')};
  assert.match(plan(updated,leftSettings).problem,/solver range/);
  a.bodies.find(b=>b.id==='extra').mass={grams:8,status:'estimated'};
  const one=plan(updated,leftSettings);
  assert.ok(!one.problem,one.problem);
  assert.ok(one.routing.fixture.groups.find(g=>g.id==='carrier').members.some(m=>m.instance.id==='extra'));
  a.joints.pop();
  const left=a.bindings.find(b=>b.body==='left-upper-motor'),right=a.bindings.find(b=>b.body==='right-roll');
  [left.body,right.body]=[right.body,left.body];
  assert.equal(plan(updated).routing.fixture.motors[0],right.device);
  a.bodies.find(b=>b.id==='left-foot').position[2]++;
  assert.match(plan(updated).problem,/four-bar/);
  assert.equal(original.groups[0].massKg,base.massKg);
}
(async()=>{
  checkMass();
  await projects();
  await customDrive();
  await duo();
  console.log('Verified personal projects, program copies, model updates, joint previews, shaft stops, rovers, DUO meshes, mass tensors, sensors and replay.');
})().catch(error=>{console.error(error);process.exitCode=1;});
