'use strict';

// Independent static and time-domain references. The only browser services
// in the workspace cases come from the offline model host.
const assert=require('node:assert/strict');
const {fixture,read}=require('./model_workspace_fixture.cjs');
const app=fixture(),D=app.lookup('DeckModelDynamics'),M=app.mechanism;
const pan=app.entries.find(m=>m.id==='robot-pan-tilt');
const pose=(frame,id)=>frame.mechanism.find(b=>b.id===id);
const at=(result,ms)=>result.frames.find(f=>f.ms===ms);
const near=(x,y,tol=1e-8)=>assert(Math.abs(x-y)<tol,x+' vs '+y);
const later=()=>new Promise(resolve=>setImmediate(resolve));

function statics() {
  // A 12 N axial force at the center of a single 300 N/mm spring.
  const part=id=>({id,position:[0,0,id==='load'?12:0]});
  const end=id=>({id,point:new app.T.Vector3(...part(id).position)});
  const bolt={id:'bolt',axis:[0,0,-1],origin:[0,0,0],through:{instance:'load'},seat:{instance:'base'}};
  const result=app.load.analyze([part('base'),part('load')],[bolt],end('load'),end('base'),
    {force:12,torque:0,stiffness:300,rotational:100,pullout:24});
  near(result.travel,.04);
  near(result.rows[0].tension,12);
  near(result.rows[0].ratio,.5);
}

const mass=grams=>({grams,status:'estimated'});
function arm(kind='revolute') {
  return {version:1,source:'reference',bindings:[],bodies:[
    {id:'motor',helper:'motor_sg90',position:[0,0,0],rotation:[0,0,0],mass:mass(10)},
    {id:'tip',part:'test-point',position:[100,0,0],rotation:[0,0,90],mass:mass(100)}
  ],joints:[{child:'tip',parent:'motor',kind,axis:'Z',driver:'motor',pivot:[0,0,0],travel:90}]};
}
const test=(change={})=>({version:1,support:'fixed',target:'tip',durationMs:100,gravity:0,
  pointMm:[0,0,0],forceN:[0,0,0],torqueMNm:[0,0,0],...change});
const settings=(load={},more={})=>({load:test(load),mode:'all',runMs:200,...more});

async function dynamics() {
  // A 0.1 kg point mass 0.1 m from the origin. Izz = 0.001 kg m².
  // 2 mN m accelerates it at 2 rad/s² for 100 ms, then it coasts.
  const config=settings({torqueMNm:[0,0,2]});
  const spin=await D.run(arm(),config);
  near(pose(at(spin,100),'tip').value,.01*180/Math.PI);
  near(pose(at(spin,200),'tip').value,.03*180/Math.PI);
  near(at(spin,200).rigid.kinetic,.02);
  near(at(spin,100).rigid.torque[2],0);
  assert.deepEqual(spin.frames,(await D.run(arm(),config)).frames);
  const local=await D.run(arm(),settings({pointMm:[10,0,0],forceN:[.1,0,0]}));
  near(at(local,0).rigid.loadPoint[1],10);
  assert(pose(at(local,50),'tip').value<0);

  const slide=arm('prismatic');
  const pulse=await D.run(slide,settings({forceN:[0,0,.2],durationMs:73}));
  near(pose(at(pulse,73),'tip').value,1000*.073**2);
  near(pose(at(pulse,200),'tip').value,1000*(.073**2+2*.073*.127));
  const drop=await D.run(slide,settings({gravity:9.81}));
  near(pose(at(drop,100),'tip').value,-49.05);
  slide.joints[0].limits=[-8,3];
  const stopped=await D.run(slide,settings({gravity:9.81}));
  near(pose(at(stopped,200),'tip').value,-8);
  near(at(stopped,200).rigid.kinetic,0);
  assert(at(stopped,200).stops.includes('motor'));
  await assert.rejects(D.run(slide,settings({},{mode:'drive/tip',travel:5})),/travel/);
  // Two equal masses on a common shaft travel in opposite directions.
  // Their weights cancel, while both contribute to the reflected inertia.
  const pair=arm('prismatic');
  pair.bodies.push({...pair.bodies[1],id:'counter',position:[-100,0,0]});
  pair.joints.push({...pair.joints[0],child:'counter',travel:-90,limits:[-3,6]});
  const balanced=await D.run(pair,settings({gravity:9.81,forceN:[0,0,.2]}));
  near(pose(at(balanced,50),'tip').value,1.25);
  near(pose(at(balanced,50),'counter').value,-1.25);
  near(pose(at(balanced,100),'tip').value,3);

  // The drive is imposed exactly, even with an opposing external torque.
  const prescribed=settings({torqueMNm:[0,0,-2]},{mode:'drive/tip',travel:30});
  const driven=await D.run(arm(),prescribed);
  near(pose(at(driven,100),'tip').value,30);
  near(pose(at(driven,200),'tip').value,0);
  near(driven.peakEffort,2+Math.PI/12*(10*Math.PI)**2,.05);

  const flight=await D.run(arm(),settings({support:'free',forceN:[.11,0,0],gravity:9.81},{mode:'hold'}));
  const start=flight.frames[0].rigid,end=flight.frames.at(-1).rigid;
  near(end.center[0]-start.center[0],15);
  near(end.center[2]-start.center[2],-196.2);
  near(end.speed[0],100);
  near(end.speed[2],-1962);
  const floating=await D.run(arm(),settings({support:'free'},{mode:'drive/tip',travel:20}));
  for (const {rigid} of floating.frames) {
    near(Math.hypot(...rigid.speed),0);
    near(Math.hypot(...rigid.angular),0);
  }
  await assert.rejects(D.run(arm(),settings({},{mode:'hold'})),/cannot move/);
  await assert.rejects(D.run(arm(),settings({target:'motor',forceN:[1,0,0]})),/fixed link/);
  await assert.rejects(D.run(arm(),settings({gravity:-1})),/gravity/);
  await assert.rejects(D.run(arm(),settings({},{runMs:50})),/load must end/);
  const bad=arm();
  bad.bodies[1].position=[0,0,0];
  await assert.rejects(D.run(bad,settings()),/Singular/);
  await assert.rejects(D.run(bad,prescribed),/inertia on motor/);
  bad.bodies.shift();
  bad.joints=[];
  await assert.rejects(D.run(bad,settings({support:'free'})),/inertia/);
  assert.equal(await D.run(arm(),config,()=>false),undefined);
}

async function catalog() {
  let total=0;
  for (const item of app.entries) {
    const panels=[item,...Object.values(item.lidar||{})].flatMap(b=>b.blank?[b,b.blank]:[b]);
    for (const build of item.withL9110S?panels.flatMap(b=>[b,item.withL9110S(b)]):panels) {
      total++;
      const assembly=M.captureResolved(build.assembly.neutral,[],app.pages);
      const load=test({target:assembly.bodies[0].id,support:'free',gravity:9.81,durationMs:10});
      const result=await D.run(assembly,{load,runMs:20,mode:'hold',partial:true});
      const [start,,end]=result.frames;
      near(end.rigid.center[2]-start.rigid.center[2],-1.962);
      near(end.rigid.speed[2],-196.2);
      for (const [i,b] of start.mechanism.entries()) near(end.mechanism[i].position[2]-b.position[2],-1.962);
    }
  }
  assert.equal(total,56);
}

async function workspace() {
  const scene=await app.open(pan),ui=app.editorHost();
  const {find,button}=ui;
  const input=(name,value)=>({name,defaultValue:String(value),validity:{},
    get valueAsNumber() {return Number(this.value);},
    hasAttribute:key=>key==='min' && !['force','torque'].includes(name)});
  const inputs=[input('force',1),input('torque',0),input('stiffness',10),input('rotational',100)];
  find('.load-fields').querySelectorAll=()=>inputs;
  const work=ui.open(pan,scene);
  await work.ready;
  const {session}=work,{clock,model}=ui.active;
  const camera=model.group.getObjectByName('camera'),home=camera.position.clone();
  const original=JSON.stringify(session.data),initial=pan.assembly.model;
  const pos=id=>new app.T.Vector3(...initial.instances.find(b=>b.id===id).position);
  session.select('camera');
  button('test').click();
  assert.match(find('.test-note').textContent,/alone/);
  const probe=ui.active.session.probe;
  probe.pick('base',pos('base'),false)(10);
  assert.equal(session.focusedId,'base');
  near(model.group.getObjectByName('left').position.z,pos('left').z+10);
  button('load').click();
  session.select('left');
  assert.match(find('.test-note').textContent,/Linear joint springs/);
  assert(find('.test-results').children.some(r=>r.textContent.includes('Z travel 1.175 mm')));
  session.select('camera');
  assert.match(find('.test-note').textContent,/No fastened path/);
  button('dynamics').click();
  const target=find('.dynamics-target select'),mode=find('.dynamics-mode');
  const run=button('run-test'),message=find('.dynamics-status');
  assert.equal(target.value,'camera');
  assert.equal(mode.value,'drive/cradle');
  assert.match(find('.dynamics-omitted p').textContent,/camera/);
  await run.click();
  assert.match(message.textContent,/missing masses/);
  assert(!clock.active);
  button('test').click();
  assert(!session.editable);
  assert.equal(JSON.stringify(session.data),original);

  // Add a synthetic test mass, then move the payload on the same canvas.
  const details=find('.model-mechanism');
  details.open=true;
  details.ontoggle();
  find('#model-body-mass').value='12';
  find('#model-mass-source').value='estimated';
  find('#model-apply-joint').click();
  await later();
  assert.equal(session.undoLabel,'mechanism');
  session.set('position',1,home.y+2);
  await later();
  const edited=JSON.stringify(session.data),neutral=camera.position.clone();
  near(neutral.y,home.y+2);
  const moved=M.prepare(M.captureResolved(session.resolved,[],app.pages),[]);
  const before=M.prepare(M.captureResolved(pan.assembly.neutral,[],app.pages),[]);
  near(moved.properties.massKg-before.properties.massKg,.012);
  near(moved.properties.centerMm[1],(before.properties.centerMm[1]*before.properties.massKg+
    .012*moved.bodies.find(b=>b.id==='camera').position[1])/moved.properties.massKg);
  assert.equal(camera,model.group.getObjectByName('camera'));
  clock.choose('sweep/cradle');
  clock.seek(clock.source.timeAt(30));
  const atThirty=camera.position.clone();
  clock.reset();
  button('test').click();
  button('dynamics').click();
  assert.doesNotMatch(find('.dynamics-omitted p').textContent,/camera/);
  find('.dynamics-partial input').checked=true;
  mode.value='drive/cradle';
  mode.onchange();
  find('.dynamics-drive input').value='30';
  find('.dynamics-gravity').value='0';
  await run.click();
  assert.equal(clock.source.id,'test',message.textContent);
  assert(clock.playing);
  app.tick(250);
  clock.pause();
  scene.canvas.clientWidth=scene.canvas.clientHeight=64;
  app.tick(0);
  const marker=scene.panel.children.find(n=>n.className==='motion-marker mass-center');
  assert(!marker.hidden);
  const projection=new app.T.Vector3(...clock.source.live.center).add(model.group.position).project(ui.active.camera);
  near(parseFloat(marker.style.top),(1-projection.y)*50);
  scene.canvas.clientWidth=scene.canvas.clientHeight=0;
  near(camera.position.distanceTo(atThirty),0);
  assert.match(find('.dynamics-joints').textContent,/cradle 30°/);
  assert.match(find('.dynamics-effort').textContent,/tilt drive torque/);
  const explode=scene.get('.explode-toggle');
  await explode.onclick();
  await explode.onclick();
  near(camera.position.distanceTo(atThirty),0);
  find('[data-motion="step"]').click();
  near(clock.time,260);
  find('[data-motion="prev"]').click();
  near(clock.time,250);
  find('[data-motion="replay"]').click();
  assert(clock.playing);
  near(clock.time,0);
  clock.seek(250);
  session.select('base');
  assert.equal(target.value,'camera');
  near(camera.position.distanceTo(atThirty),0);
  assert.equal(JSON.stringify(session.data),edited);
  assert.equal(session.undoLabel,'move');
  button('target').click();
  assert.equal(target.value,'base');
  assert(!clock.sources.some(s=>s.id==='test'));
  near(camera.position.distanceTo(neutral),0);

  const support=find('.dynamics-support');
  support.value='free';
  support.onchange();
  mode.value='hold';
  mode.onchange();
  find('.dynamics-gravity').value='9.81';
  const center=model.group.position.clone();
  await run.click();
  clock.seek(100);
  near(clock.source.live.speed[2],-981);
  near(camera.position.z-neutral.z,-49.05);
  near(model.group.position.z-center.z,49.05);
  find('.dynamics-panel').oninput();
  near(camera.position.distanceTo(neutral),0);
  near(model.group.position.distanceTo(center),0);
  assert(!clock.active);
  const cancelled=run.click();
  assert.equal(run.textContent,'Cancel');
  assert.match(find('.motion-state').textContent,/Calculating/);
  assert(find('[data-motion="play"]').hidden && find('.motion-time').hidden);
  await run.click();
  await cancelled;
  assert.equal(run.textContent,'Run test');
  assert.match(message.textContent,/cancelled/);
  assert(!clock.active);
  const obsolete=run.click();
  session.undo();
  await obsolete;
  await later();
  assert(!clock.active && find('.lift-panel').hidden);
  near(camera.position.distanceTo(home),0);
  session.undo();
  await later();
  assert.equal(JSON.stringify(session.data),original);
  button('test').click();
  button('dynamics').click();
  find('.dynamics-partial input').checked=true;
  const pending=run.click();
  work.close();
  await pending;
  await scene.view.loading;
  scene.close();
}

// A user's single part has neither a preset nor a timeline until the test.
async function personal() {
  const {model}=require('../docs/lib/design-store.js').copy('models','Single strut',{
    model:app.entries.find(e=>e.id==='cube').assembly.model
  });
  model.instances=model.instances.slice(0,1);
  const item=app.catalog.personalModel(model);
  item.assembly.persistence={bind(){},save(){assert.fail('Testing saved an edit');}};
  const scene=await app.open(item),ui=app.editorHost(),work=ui.open(item,scene);
  await work.ready;
  const bar=ui.find('.model-transport');
  assert(bar.hidden);
  ui.button('test').click();
  ui.button('dynamics').click();
  assert(!bar.hidden && !ui.button('run-test').hidden && ui.find('.motion-time').hidden);
  assert.equal(ui.find('.dynamics-support').value,'free');
  const forceZ=ui.find('.dynamics-vectors').children[1].children[3].lastChild;
  forceZ.value='0.01';
  await ui.button('run-test').click();
  const {clock}=ui.active;
  assert(!bar.hidden && clock.playing,ui.find('.dynamics-status').textContent);
  clock.seek(50);
  near(clock.source.live.force[2],.01);
  clock.seek(100);
  near(clock.source.live.force[2],0);
  const shift=bar.children.find(n=>n.className==='motion-offset');
  assert(!shift.hidden && shift.textContent.includes('ΔXYZ'));
  ui.button('test-reset').click();
  assert(!bar.hidden && !ui.button('run-test').hidden && shift.hidden && !clock.sources.length);
  assert(ui.find('.motion-time').hidden && ui.find('[data-motion="play"]').hidden);
  ui.button('test').click();
  assert(bar.hidden);
  assert(!work.session.canUndo);
  work.close();
  await scene.view.loading;
  scene.close();
}

async function main() {
  assert.match(read('lib/library.js'),/model-dynamics.*model-tests/);
  statics();
  await dynamics();
  await catalog();
  await workspace();
  await personal();
  console.log('Verified standalone statics, gravity, timed force and torque, drive effort, stops, free flight on 56 builds, Pan and Tilt, reset and cancellation.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
