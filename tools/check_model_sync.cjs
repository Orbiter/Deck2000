'use strict';

// Simulate edits on the mounted workspace and force out-of-order delivery.
// No circuit, worker, network, GPU context or real animation delay.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {fixture,read}=require('./model_workspace_fixture.cjs');
const app=fixture();
const later=()=>new Promise(resolve=>setImmediate(resolve));
async function until(test) {
  for (let i=0;i<2000;i++) {
    if (test()) return;
    await new Promise(resolve=>setTimeout(resolve,1));
  }
  assert.fail('Timed out waiting for the workspace');
}
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' vs '+y);
function pose(model) {
  const values=[];
  model.group.traverse(o=>values.push(...o.position.toArray(),...o.quaternion.toArray(),+o.visible));
  return values;
}
function same(model,expected) {
  const actual=pose(model);
  assert.equal(actual.length,expected.length);
  for (let i=0;i<actual.length;i++) near(actual[i],expected[i]);
}

function staleFrames() {
  const queue=[];
  const clock=vm.runInNewContext(read('lib/model-playback.js')+
    '\nDeckModelPlayback.create(()=>{},()=>{})',{
    performance:{now:()=>0},requestAnimationFrame:fn=>queue.push(fn),cancelAnimationFrame() {}
  });
  const samples=[];
  const source=id=>({id,duration:500,sample:ms=>samples.push([id,ms]),end() {}});
  clock.install([source('A')]);
  clock.play();
  clock.install([source('B')]);
  clock.play();
  queue.shift()(150);
  assert.deepEqual(samples,[['A',0],['B',0]]);
  assert.equal(queue.length,1);
  queue.shift()(35);
  assert.deepEqual(samples.at(-1),['B',35]);
  const phases=[];
  clock.transition(100,t=>phases.push(t));
  assert(clock.active && !clock.playing);
  queue.shift()(100); // Superseded playback.
  queue.shift()(25);
  assert.deepEqual(phases,[0,.25]);
  assert.equal(clock.time,35);
  clock.transition(50,t=>phases.push(1-t));
  queue.shift()(80); // Superseded inspection.
  queue.shift()(50);
  assert.deepEqual(phases,[0,.25,1,0]);
  assert.equal(clock.time,35);
  clock.transition(0,t=>phases.push(t));
  assert(!queue.length);
  assert.equal(phases.at(-1),1);
  clock.play();
  queue.shift()(10);
  assert.deepEqual(samples.at(-1),['B',45]);
  clock.reset();
  queue.shift()(90);
  assert(!queue.length && !clock.active && !clock.playing);
}

async function setup(id,item=app.entries.find(e=>e.id===id)) {
  const scene=await app.open(item),ui=app.editorHost(),work=ui.open(item,scene);
  await work.ready;
  const {model,clock}=ui.active,{find,button}=ui;
  const session=work.session;
  const mounted=()=>until(()=>ui.active.session.ready && ui.active.session.resolved===session.resolved);
  const close=async ()=>{
    work.close();
    await scene.view.loading;
    await later();
    scene.close();
  };
  function escape() {
    let consumed=0;
    scene.article.emit('keydown',{target:scene.canvas,key:'Escape',preventDefault(){consumed++;}});
    assert.equal(consumed,1,'One Escape must unwind exactly one workspace action');
  }
  return {scene,ui,work,session,model,clock,find,button,mounted,close,escape};
}

async function synchronize() {
  const {scene,ui,session,model,clock,find,button,mounted,close}=await setup('robot-pan-tilt');
  const status=find('.dynamics-status'),history=find('.dynamics-history select');
  const run=button('run-test'),panel=find('.dynamics-panel'),summary=find('.motion-state');
  const test=()=>button('test').click();
  const camera=()=>model.group.getObjectByName('camera');
  const original=JSON.stringify(session.data),home=pose(model);
  session.select('camera');
  test();
  button('dynamics').click();
  find('.dynamics-partial input').checked=true;
  const gravity=find('.dynamics-gravity');
  gravity.value='0';
  const torque=find('.dynamics-vectors').children[2].children[1].lastChild;
  const apply=value=>{torque.value=String(value);panel.oninput({target:torque});};
  // Explicit cancellation and a second run with different inputs, both
  // before the previous computation reaches its next yield.
  apply(1);
  const stale=run.click();
  apply(2);
  const current=run.click();
  await Promise.all([stale,current]);
  assert.equal(history.options.length,1);
  assert.match(summary.textContent,/Run 1.*revision 0/);
  near(clock.source.live.torque[0],2);
  const effort=clock.source.record.result.peakEffort;
  const first=clock.source;
  app.tick(130);
  const moving=pose(model);
  assert.notDeepEqual(moving,home);
  const view=ui.active.state;
  const node=camera();
  // Hiding the inspector leaves the result active. Move temporarily
  // restores neutral. Cancelling returns to the exact running sample.
  button('move').click();
  assert(!clock.active && find('.lift-panel').hidden);
  assert.match(summary.textContent,/Editing at rest/);
  same(model,home);
  app.tick(180);
  button('select').click();
  assert(clock.playing);
  near(clock.time,130);
  same(model,moving);
  assert.equal(ui.active.state,view);
  clock.pause();
  const y=find('.position').children[1].lastChild;
  y.onfocus();
  same(model,home);
  y.onblur();
  assert(!clock.playing && clock.active);
  same(model,moving);

  // Colors persist with the model. Selection and transparency do not.
  const color=find('.model-color input');
  color.value='#123abc';
  button('color').click();
  await mounted();
  assert.equal(session.revision,1);
  assert.equal(session.physicalRevision,0);
  assert.equal(session.undoLabel,'color');
  session.select('deck');
  assert.equal(camera(),node);
  const mesh=model.bodies.find(b=>b.instance.id==='camera').piece.meshes[0];
  assert.equal(mesh.material.color.getHexString(),'123abc');
  button('transparent-all').click();
  assert(mesh.userData.faded);
  button('transparent-reset').click();
  assert(!mesh.userData.faded);
  session.undo();
  session.redo();
  await mounted();
  assert.equal(session.revision,3);
  assert.equal(session.physicalRevision,0);
  assert.equal(clock.source,first);
  near(clock.time,130);
  same(model,moving);
  clock.play();
  session.select('camera');
  button('default-color').click();
  assert.equal(session.selected.color,undefined);
  assert.equal(session.revision,4);
  assert.equal(session.physicalRevision,0);
  assert(clock.playing);
  app.tick(30);
  near(clock.time,160);
  session.select('camera');
  test();
  assert.equal(find('.dynamics-target select').value,'camera');
  apply(3);
  assert(!clock.active && !clock.sources.includes(first));
  assert(find('.dynamics-report').hidden);
  assert.match(status.textContent,/Settings changed/);
  await run.click();
  near(clock.source.live.torque[0],3);
  assert.notEqual(clock.source.record.result.peakEffort,effort);
  assert.equal(history.options.length,2);
  const step=find('[data-motion="step"]');
  step.click();
  assert(!clock.playing);
  near(clock.time,10);
  find('[data-motion="reset"]').click();
  same(model,home);
  assert(!clock.active && !clock.playing);
  assert.equal(clock.source.record.number,2);
  clock.play();
  app.tick(130);
  const second=pose(model);
  // A real geometry edit invalidates the run. Undo restores geometry,
  // but no old callback is allowed to start playback on the new revision.
  button('move').click();
  const start=session.selected.position[1];
  session.set('position',1,start+2);
  await mounted();
  app.tick(30);
  assert(!clock.active && !clock.sources.some(s=>s.id==='test'));
  assert.equal(session.physicalRevision,1);
  assert.equal(session.undoLabel,'move');
  assert.equal(session.focusedId,'camera');
  near(camera().position.y,start+2);
  assert.equal(camera(),node);
  session.undo();
  await mounted();
  assert.equal(session.physicalRevision,2);
  assert(!clock.active);
  same(model,home);
  session.redo();
  await mounted();
  assert.equal(session.physicalRevision,3);
  test();
  assert.equal(torque.value,'3');
  assert(!find('.dynamics-partial input').checked);
  assert.match(status.textContent,/Model changed/);

  // A run cannot be accepted across edit + undo, even with equal inputs.
  find('.dynamics-partial input').checked=true;
  const pending=run.click();
  session.remove();
  session.undo();
  await pending;
  await mounted();
  assert(!clock.active);
  assert.equal(history.options.length,2);
  session.redo();
  await mounted();
  assert(!camera());
  const edited=JSON.stringify(session.data);
  const pivot=session.focusedId,revision=session.revision;
  test();
  assert.match(status.textContent,/target changed/);
  history.value='2';
  button('replay-test').click();
  await mounted();
  assert(session.reviewing && !session.editable);
  assert.equal(JSON.stringify(session.data),edited);
  assert.equal(session.revision,revision);
  assert.equal(session.focusedId,'camera');
  assert(find('.dynamics-settings').disabled);
  assert(button('download').disabled);
  assert.match(summary.textContent,/Read-only replay 2.*revision 0/);
  assert(run.hidden && !find('[data-motion="replay"]').disabled);
  assert(!session.undo() && !session.redo() && !session.remove() && !session.color('#000000'));
  app.tick(130);
  same(model,second);
  clock.seek(300);
  find('[data-motion="replay"]').click();
  assert(session.reviewing && clock.playing);
  near(clock.time,0);
  app.tick(130);
  same(model,second);
  assert.equal(session.revision,revision);
  test();
  await mounted();
  assert(!session.reviewing && session.editable);
  assert.equal(session.focusedId,pivot);
  assert(!camera() && !clock.active);
  assert.equal(JSON.stringify(session.data),edited);
  assert.equal(session.revision,revision);
  assert(session.canUndo);
  assert(!find('.dynamics-settings').disabled);
  assert.equal(scene.canvas,ui.active.canvas);
  session.reset();
  await mounted();
  assert.equal(JSON.stringify(session.data),original);
  same(model,home);
  test();
  history.value='1';
  button('replay-test').click();
  await mounted();
  assert(clock.playing && session.reviewing);
  await close();
  assert(!session.reviewing && !clock.active);
  assert.equal(JSON.stringify(session.data),original);
}

async function cancelDrag() {
  const {scene,session,model,clock,find,button,mounted,close,escape}=await setup('cube');
  const {canvas,panel}=scene;
  canvas.clientWidth=canvas.clientHeight=64;
  app.tick(0);
  session.select('front-top');
  button('test').click();
  button('dynamics').click();
  const run=button('run-test');
  await run.click();
  assert(clock.playing,find('.dynamics-status').textContent);
  app.tick(100);
  const moving=pose(model);
  button('move').click();
  app.tick(0);
  find('.grid-step').value=1;
  const event={button:0,target:canvas,pointerId:1,clientX:500,clientY:350};
  panel.emit('pointerdown',{...event,altKey:true});
  canvas.emit('pointermove',{...event,clientX:560});
  assert.equal(model.group.children.length,13);
  canvas.emit('pointercancel',event);
  assert(clock.playing);
  near(clock.time,100);
  same(model,moving);
  assert.equal(session.revision,0);
  button('move').click();
  escape();
  assert(clock.playing);
  same(model,moving);
  button('move').click();
  find('[data-motion="reset"]').click();
  button('select').click();
  assert(!clock.active);

  // The result should survive even a persisted appearance edit during integration.
  button('test').click();
  const duration=find('.dynamics-run');
  duration.value='100';
  find('.dynamics-panel').oninput({target:duration});
  const pending=run.click();
  button('test').click();
  session.color('#884400');
  await pending;
  await mounted();
  assert.equal(session.revision,1);
  assert.equal(session.physicalRevision,0);
  assert.equal(clock.source.record.number,2);
  assert.equal(clock.source.duration,100);
  button('test').click();
  await run.click();
  await run.click();
  const history=find('.dynamics-history select');
  assert.deepEqual(Array.from(history.options,option=>option.value),['4','3','2']);
  button('test-reset').click();
  assert(!clock.active);
  assert.equal(duration.value,'500');
  assert.equal(history.options.length,3);
  history.value='3';
  button('replay-test').click();
  button('test').click();
  await mounted();
  assert(!clock.active && !session.reviewing);
  button('move').click();
  app.tick(0);
  panel.emit('pointerdown',{...event,altKey:true});
  canvas.emit('pointermove',{...event,clientX:560});
  assert.equal(model.group.children.length,13);
  const y=session.selected.position[1]+4;
  session.set('position',1,y);
  await mounted();
  canvas.emit('pointerup',event);
  await mounted();
  assert.equal(session.physicalRevision,1);
  assert.equal(session.undoLabel,'move');
  near(session.selected.position[1],y);
  assert.equal(model.group.children.length,12);
  await close();
}

async function personalMass() {
  const store=require('../docs/lib/design-store.js').open(app.vfs,'models',app.catalog.validatePersonalModel);
  const source=app.entries.find(e=>e.id==='robot-pan-tilt');
  const entry=await store.create('Test rig',{source:source.id,model:source.assembly.model});
  const writer=store.session(entry);
  const item=app.catalog.personalModel(entry.data.model,source);
  let writes=0;
  item.assembly.persistence={bind(){},save(model){writes++;return writer.save({...writer.data,model});}};
  const {session,model,clock,find,button,mounted,close,escape}=await setup(source.id,item);
  session.select('camera');
  const test=()=>button('test').click();
  const run=async()=>{
    find('.dynamics-partial input').checked=true;
    await button('run-test').click();
    assert(clock.playing,find('.dynamics-status').textContent);
    return clock.source.record.result;
  };
  test();
  button('dynamics').click();
  const first=await run();
  app.tick(100);
  const old=pose(model);
  test();
  const panel=find('.model-mechanism');
  panel.open=true;
  panel.ontoggle();
  const grams=find('#model-body-mass');
  grams.value='100';
  find('.mechanism-fields').oninput({target:grams});
  assert.equal(writes,0);
  same(model,old);
  find('#model-apply-joint').click();
  await mounted();
  assert.equal(session.physicalRevision,1);
  assert.equal(writes,1);
  assert(!clock.active);
  test();
  assert.equal(find('.dynamics-mode').value,'drive/cradle');
  const second=await run();
  assert.notEqual(first.peakEffort,second.peakEffort);
  assert.equal(second.rig.bodies.find(b=>b.id==='camera').mass.grams,100);
  test();
  session.select('cradle');
  find('#model-axis').value='Z';
  find('#model-apply-joint').click();
  await mounted();
  assert.equal(session.physicalRevision,2);
  test();
  assert.match(find('.dynamics-status').textContent,/driven joint changed/);
  assert.equal(find('.dynamics-mode').value,'');
  await writer.flush();
  const saved=JSON.stringify(writer.data);
  find('.dynamics-history select').value='1';
  button('replay-test').click();
  await mounted();
  app.tick(100);
  same(model,old);
  assert(!session.reset());
  escape();
  await mounted();
  assert.equal(session.focusedId,'cradle');
  assert.equal(find('.dynamics-mode').value,'');
  assert.equal(writes,2);
  assert.equal(JSON.stringify(writer.data),saved);
  await close();
}

async function main() {
  staleFrames();
  await synchronize();
  await cancelDrag();
  await personalMass();
  console.log('Verified mechanical revisions, cancelled edits, visual changes, load recalculation, stale callbacks and read-only replay.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
