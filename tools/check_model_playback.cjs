'use strict';

// Exercise the real frame clock, joint solver, template controls and scene.
// No server, worker, firmware, circuit or browser animation timing required.
const assert=require('node:assert/strict');
const {fixture,read}=require('./model_workspace_fixture.cjs');
const Store=require('../docs/lib/design-store.js');
const app=fixture();
const entry=id=>app.entries.find(e=>e.id===id);
const near=(x,y,label='value')=>assert(Math.abs(x-y)<1e-8,label+' '+x+' vs '+y);
function pose(model) {
  const values=[];
  model.group.traverse(o=>values.push(...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray(),+o.visible));
  assert(values.every(Number.isFinite));
  return values;
}
function same(model,expected,label) {
  const actual=pose(model);
  assert.equal(actual.length,expected.length);
  for (let i=0;i<actual.length;i++) near(actual[i],expected[i],label+' #'+i);
}
function copy(item,edit,source=item) {
  const {model}=Store.copy('models','Playback copy',{model:item.assembly.model,source:source?.id});
  edit?.(model);
  const design=app.catalog.personalModel(model,source);
  design.assembly.persistence={bind(){},save(){}};
  return design;
}
async function open(item) {
  const scene=await app.open(item);
  const ui=app.editorHost(),workspace=ui.open(item,scene);
  await workspace.ready;
  const {clock,model}=ui.active;
  const control=key=>ui.find('[data-motion="'+key+'"]');
  const input=(key,value)=>{
    const el=ui.find(key);
    el.value=String(value);
    el.oninput();
  };
  return {scene,workspace,ui,clock,model,control,input,
    async close() {
      workspace.close();
      await scene.view.loading;
      scene.close();
    }};
}
async function demos() {
  for (const [id,label,ms] of [
    ['robot-twin-gripper','Grip',800],['feetech-st3215','Swing',900],
    ['robot-duo','Walk',800],['robot-stride','Walk',400],['chick','Hop ×3',195]
  ]) {
    const item=copy(entry(id));
    const {ui,scene,workspace,clock,model,control,input,close}=await open(item);
    const original=JSON.stringify(workspace.session.data);
    const home=pose(model);
    assert.equal(clock.source.label,label);
    assert(!ui.find('.model-transport').hidden);
    control('play').click();
    assert(clock.playing);
    app.tick(ms);
    near(clock.time,ms);
    const moved=pose(model);
    assert.notDeepEqual(home,moved);
    control('play').click();
    assert(!clock.playing);
    assert.equal(control('play').textContent,'Resume');
    assert(control('stop').hidden && control('latest').hidden);
    app.tick(800);
    same(model,moved,'paused '+id);
    control('step').click();
    near(clock.time,ms+1000/60);
    control('prev').click();
    near(clock.time,ms);
    same(model,moved,'previous '+id);
    control('replay').click();
    near(clock.time,0);
    assert(clock.playing);
    app.tick(ms);
    same(model,moved,'replay '+id);
    for (let i=0;i<5;i++) {
      input('.motion-time input',ms/2);
      input('.motion-time input',ms);
    }
    same(model,moved,'absolute seek '+id);
    control('play').click();
    await scene.get('.explode-toggle').onclick();
    assert(!clock.playing);
    assert.notDeepEqual(pose(model),moved);
    app.tick(93);
    await scene.get('.explode-toggle').onclick();
    same(model,moved,'paused inspection '+id);
    if (scene.get('.lid-toggle')) {
      await scene.get('.lid-toggle').onclick();
      await scene.get('.lid-toggle').onclick();
      same(model,moved,'paused lid '+id);
    }
    const speed=ui.find('.motion-speed');
    speed.value='0.5';
    speed.onchange();
    control('play').click();
    app.tick(50);
    near(clock.time,ms+25);
    input('.motion-time input',ms);
    same(model,moved,'resume '+id);
    control('reset').click();
    assert(!clock.active);
    same(model,home,'reset '+id);
    if (id==='chick') {
      const [pan,nod,beak]=scene.pip.inputs;
      pan.value=12;
      nod.value=5;
      beak.value=4;
      nod.oninput();
      const trimmed=pose(model);
      ui.button('move').click();
      same(model,home,'manual PIP construction');
      ui.button('select').click();
      same(model,trimmed,'manual PIP cancel');
      speed.value='0.25';
      speed.onchange();
      const picker=ui.find('.motion-source');
      picker.value='chirp';
      picker.onchange();
      control('play').click();
      assert.equal(clock.source.id,'chirp');
      app.tick(780);
      near(clock.time,195);
      assert.notDeepEqual(pose(model),trimmed);
      app.tick(3000);
      assert(!clock.playing);
      near(clock.time,780);
      same(model,trimmed,'chirp end');
      control('reset').click();
      same(model,home,'PIP reset');
      const jaw=clock.sources.find(s=>s.joint?.child==='beak-jaw');
      assert.equal(jaw.min,0);
      assert.equal(jaw.max,14);
      for (const degrees of [0,2,7,14]) near(jaw.valueAt(jaw.timeAt(degrees)),degrees);
    } else {
      const {duration,loop}=clock.source;
      clock.rate(1);
      clock.play();
      app.tick(duration+73);
      near(clock.time,loop+73);
      const repeated=pose(model);
      clock.seek(loop+73);
      same(model,repeated,'loop '+id);
    }
    assert.equal(JSON.stringify(workspace.session.data),original);
    assert(!workspace.session.canUndo);
    control('play').click();
    await close();
  }
}

async function inspections() {
  const item=entry('robot-duo');
  const card=await app.open(item);
  const play=card.get('.motion-toggle');
  await play.onclick();
  app.tick(160);
  const step=pose(card.model);
  card.visible(false);
  app.tick(400);
  same(card.model,step,'offscreen card');
  assert.equal(play.getAttribute('aria-pressed'),'false');
  card.visible(true);
  await card.view.loading;
  card.close();

  const {clock,model,scene,close}=await open(item);
  app.reduce(false);
  clock.play();
  app.tick(640);
  const paused=pose(model);
  const explode=scene.get('.explode-toggle');
  await explode.onclick();
  app.tick(360);
  assert(!clock.playing);
  near(clock.time,640);
  const slider=scene.get('input');
  assert.equal(+slider.value,50);
  slider.value=30;
  slider.oninput();
  const adjusted=pose(model);
  app.tick(800);
  same(model,adjusted,'slider supersedes transition');
  await explode.onclick();
  app.tick(240);
  same(model,paused,'reassemble at paused frame');
  await scene.get('.lid-toggle').onclick();
  app.tick(300);
  clock.play();
  same(model,paused,'playing cancels lid');
  app.tick(50);
  near(clock.time,690);
  await explode.onclick();
  app.tick(80);
  await close();
  app.reduce(true);
}

async function sweep() {
  const {ui,scene,workspace,clock,model,control,input,close}=await open(entry('robot-pan-tilt'));
  const {session}=workspace;
  const home=pose(model),node=id=>model.group.getObjectByName(id);
  const camera=node('camera'),position=camera.position.clone();
  const original=JSON.stringify(session.data);
  session.select('camera');
  assert.equal(clock.source.id,'sweep/cradle');
  input('.motion-travel input',30);
  const pivot=new app.T.Vector3(-27.1,0,68);
  const expected=position.clone().sub(pivot).applyAxisAngle(new app.T.Vector3(1,0,0),Math.PI/6).add(pivot);
  near(camera.position.distanceTo(expected),0,'attached camera');
  const tilted=pose(model);
  const time=clock.time;
  session.select('deck');
  near(clock.time,time);
  same(model,tilted,'selection');
  const handle=ui.find('.motion-handle');
  scene.canvas.clientWidth=scene.canvas.clientHeight=64;
  app.tick(0);
  assert(scene.canvas.pixels.some((v,i)=>i%4===3 && v===255));
  assert(!handle.hidden);
  const point=pivot.clone().add(model.group.position).project(ui.active.camera);
  near(parseFloat(handle.style.left),(1+point.x)*50,'handle x');
  near(parseFloat(handle.style.top),(1-point.y)*50,'handle y');
  const space=(overrides={})=>scene.article.emit('keydown',{target:scene.canvas,key:' ',...overrides});
  space({target:handle});
  space({repeat:true});
  space({ctrlKey:true});
  assert(!clock.playing);
  space();
  assert(clock.playing);
  space();
  assert(!clock.playing);
  near(clock.time,time);
  scene.canvas.clientWidth=scene.canvas.clientHeight=0;
  const drag={button:0,preventDefault(){},pointerId:1,clientX:0};
  handle.onpointerdown(drag);
  handle.onpointermove({...drag,clientX:500});
  near(ui.find('.motion-travel input').valueAsNumber,90);
  handle.onpointercancel(drag);
  same(model,tilted,'cancel handle');
  handle.onkeydown({key:'ArrowLeft',preventDefault(){}});
  near(ui.find('.motion-travel input').valueAsNumber,29);
  assert.equal(JSON.stringify(session.data),original);
  assert(!session.editable);
  ui.button('download').click();
  assert.equal(JSON.stringify(JSON.parse(await workspace.exported.blob.text())),original);
  const chooser=ui.find('.motion-source');
  chooser.value='sweep/deck';
  chooser.onchange();
  same(model,home,'source change');
  control('play').click();
  app.tick(650);
  const running=pose(model);
  ui.button('move').click();
  same(model,home,'construction');
  app.tick(500);
  ui.button('select').click();
  assert(clock.playing);
  same(model,running,'cancel construction');
  const x=ui.find('.position').children[0].lastChild;
  x.onfocus();
  same(model,home,'coordinate focus');
  x.onblur();
  same(model,running,'coordinate cancel');
  assert(clock.playing);
  x.onfocus();
  x.value=Number(x.value)+1;
  x.onchange();
  x.onblur();
  await new Promise(resolve=>setImmediate(resolve));
  assert(!clock.active && !clock.playing);
  assert.equal(clock.time,0);
  assert.equal(session.revision,1);
  assert.equal(session.focusedId,'deck');
  assert.equal(node('camera'),camera);
  session.undo();
  await new Promise(resolve=>setImmediate(resolve));
  same(model,home,'undo');
  assert(!clock.active);
  clock.play();
  app.tick(250);
  await scene.get('.explode-toggle').onclick();
  clock.seek(1000);
  assert.equal(scene.get('.explode-toggle').textContent,'Explode');
  near(ui.find('.motion-travel input').valueAsNumber,90);
  await close();
}

async function custom() {
  // A fresh user design with no catalog source. Two outputs share one
  // drive, one translates in reverse and carries the second and its load.
  const item=copy(entry('robot-pan-tilt'),model=>{
    model.mechanism={version:1,masses:[],joints:[
      {child:'deck',parent:'pan',driver:'pan',kind:'prismatic',axis:'Y',pivotLocal:[0,0,0],travel:-45,limits:[-4,9]},
      {child:'cradle',parent:'deck',kind:'revolute',driver:'pan',axis:'X',travel:90,pivotLocal:[0,0,0],limits:[-10,6]},
      {child:'camera',parent:'cradle',kind:'fixed'}
    ]};
  },null);
  const {ui,clock,model,input,control,close}=await open(item);
  assert.equal(clock.sources.length,2);
  const [slide,tilt]=clock.sources;
  near(slide.min,-3);
  near(slide.max,5);
  near(tilt.min,-10);
  near(tilt.max,6);
  assert.equal(slide.unit,' mm');
  for (const s of [slide,tilt]) for (const v of [s.min,s.min/2,0,s.max/2,s.max])
    near(s.valueAt(s.timeAt(v)),v,'inverse '+s.id);
  const node=id=>model.group.getObjectByName(id);
  const y=node('deck').position.y;
  const pivot=tilt.anchor();
  const home=pose(model);
  clock.choose(slide.id);
  input('.motion-travel input',9);
  near(node('deck').position.y-y,5);
  assert.match(ui.find('.motion-travel output').textContent,/5.0 mm/);
  const end=pose(model);
  clock.choose(tilt.id);
  input('.motion-travel input',-10);
  same(model,end,'shared shaft');
  near(tilt.anchor().y-pivot.y,5,'translated hinge');
  clock.seek(-10);
  near(clock.time,0);
  same(model,home,'neutral');
  clock.seek(tilt.duration*2);
  near(clock.time,tilt.duration);
  assert(control('step').disabled);
  control('reset').click();
  same(model,home,'custom reset');
  await close();
}

async function compatibility() {
  const grip=entry('robot-twin-gripper');
  const explicit=copy(grip,model=>{
    const neutral=app.catalog.resolveModel(model,grip.id);
    model.mechanism=app.mechanism.definition(neutral,app.mechanism.captureResolved(neutral,[],app.pages));
  });
  const matching=await open(explicit);
  assert.equal(matching.clock.source.id,'demo');
  await matching.close();
  const altered=copy(grip,model=>{
    model.mechanism=structuredClone(explicit.assembly.model.mechanism);
    model.mechanism.joints.find(j=>j.child==='claw-a').limits=[-3,3];
  });
  for (const [item,reason] of [
    [copy(grip,m=>{m.instances=m.instances.filter(p=>p.id!=='claw-a');}),/Missing component .*claw-a/],
    [altered,/joint on .*claw-a/]
  ]) {
    const {ui,scene,model,clock,close}=await open(item);
    assert(scene.get('.motion-toggle').disabled);
    assert.match(ui.find('.motion-note').textContent,reason);
    assert(!clock.sources.some(s=>s.id==='demo'));
    const intact=clock.sources.find(s=>s.id==='sweep/claw-b');
    assert(intact);
    if (item===altered) near(clock.sources.find(s=>s.id==='sweep/claw-a').max,3);
    const home=pose(model);
    clock.play(intact.id);
    app.tick(850);
    assert.notDeepEqual(pose(model),home);
    await close();
  }
  const missing=await open(copy(entry('robot-pan-tilt'),m=>{
    m.instances=m.instances.filter(p=>p.id!=='tilt');
  }));
  assert.match(missing.ui.find('.motion-note').textContent,/cradle.*tilt/);
  assert.equal(missing.clock.source.id,'sweep/deck');
  await missing.close();
  const {ui,clock,close}=await open(entry('cube'));
  assert(ui.find('.model-transport').hidden);
  assert(!clock.sources.length);
  await close();
}

async function main() {
  for (const file of ['deck2000_models.html','user_models.html','lib/interactive.js']) {
    const source=read(file);
    assert.match(source,/model-playback\.js.*viewer\.js/s,file);
    assert.match(source,/model-transport/,file);
    assert.doesNotMatch(source,/model-motion\.js/,file);
  }
  await demos();
  await inspections();
  await sweep();
  await custom();
  await compatibility();
  console.log('Verified shared playback, five demonstrations, inspection, handle, edit recovery, coupled sweeps and incompatible clones.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
