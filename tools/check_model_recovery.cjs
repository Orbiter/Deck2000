'use strict';

// Isolate the two tabs and keep the underlying browser files in common.
// Use real workbench commands, storage revisions and undo histories.
const assert=require('node:assert/strict');
const {fixture}=require('./model_workspace_fixture.cjs');
const {offline,database,root}=require('./simulation/editor_host.cjs');

function localDrafts() {
  const app=fixture();
  const item=app.entries.find(m=>m.id==='rat01');
  const build=item.withL9110S(item.lidar.rear.blank).assembly;
  const key='deck2000.draft.v1.rat01-blank-lidar-rear-l9110s.lidar';
  const inspect=app.drafts.workspace(build,false);
  assert(!inspect.editable && !app.storage.size);
  const a=app.freshDrafts().draftFor(build),b=app.freshDrafts().draftFor(build);
  const x=a.selected.position[0];
  a.set('position',0,x+1);
  const saved=app.storage.get(key);
  b.checkDraft();
  assert.equal(b.recovery,'reload');
  b.set('position',0,x+2);
  assert(b.unsaved && b.canUndo);
  b.undo();
  b.redo();
  assert.equal(b.selected.position[0],x+2);
  assert.equal(app.storage.get(key),saved);
  b.recoverDraft();
  assert(!b.unsaved && !b.canUndo && !b.canRedo);
  assert.equal(b.selected.position[0],x+1);
  assert.equal(app.storage.size,1);
  assert.equal(inspect.data.instances[0].position[0],x);
  app.storage.set(key,'{broken');
  const invalid=app.freshDrafts().draftFor(build);
  invalid.set('position',0,x+4);
  invalid.recoverDraft();
  assert.equal(invalid.recovery,'invalid');
  assert(invalid.unsaved && invalid.canUndo);
  assert.equal(invalid.selected.position[0],x+4);
  assert.equal(app.storage.get(key),'{broken');
  app.storage.set(key,saved);
  invalid.recoverDraft();
  const storage=app.lookup('localStorage'),write=storage.setItem;
  storage.setItem=()=>{throw Error('Storage full');};
  invalid.set('position',0,x+5);
  assert.equal(invalid.recovery,'retry');
  storage.setItem=write;
  invalid.recoverDraft();
  assert(!invalid.unsaved && invalid.canUndo);
  assert.equal(app.freshDrafts().draftFor(build).selected.position[0],x+5);

  // The original PCB catalog used printable references. A draft can contain
  // a positioned board with a custom instance ID alongside other edits.
  const layout=JSON.parse(app.storage.get(key));
  const board={id:'rear-pcb',part:'pcb_perfboard_030_070_01p6',position:[8,2,6],rotation:[0,0,90]};
  layout.instances.push(board);
  const bytes=JSON.stringify(layout);
  app.storage.set(key,bytes);
  const restored=app.freshDrafts().draftFor(build);
  const {part,...pose}=board;
  assert.deepEqual(structuredClone(restored.data.instances.at(-1)),{...pose,helper:part});
  assert.equal(app.storage.get(key),bytes);
  assert.equal(app.storage.size,1);
}

async function navigation() {
  const {run,context}=offline('simulation.html');
  const nav=run('DeckObjectNavigation');
  const saved=context.history.state={gallery:{id:'rat01'}};
  context.history.replaceState=(state,title,url)=>{
    assert.equal(state,saved);
    context.location.href=url.href;
  };
  const root=context.location.href;
  for (const path of ['models/rat-01-modular-robot-rover-3d.html#driver=l9110s&lidar=front&from=design-a&',
      'user_models.html?view=design-b#','user_models.html?edit=design-c#']) {
    const expected=new URL(path.replace(/[#&]$/,''),root);
    context.location.href=new URL(path+'simulate=1',root);
    assert(nav.consumeSimulation());
    assert.equal(context.location.href,expected.href);
    assert(!nav.consumeSimulation());
  }
  context.location.hash='simulate=0';
  assert(!nav.consumeSimulation());
  context.location.href=root;
  const calls=[],writes=[];
  context.location.assign=href=>calls.push(href);
  function writer() {
    const session={guarded:true,flush:()=>new Promise(resolve=>writes.push(ok=>{
      session.guarded=!ok;
      resolve(ok);
    }))};
    return nav.protect(session);
  }
  const model=writer(),circuit=writer();
  const link={href:'deck2000_models.html',closest:()=>link,hasAttribute:()=>false};
  context.document.emit('click',{target:link});
  assert.equal(writes.length,2);
  writes[0](true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,0);
  writes[1](false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,0);
  context.document.emit('click',{target:link});
  writes[2](true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[link.href]);
  model();
  circuit();
}

async function personal() {
  const db=database();
  const seed=offline('simulation.html','',db);
  const {run,vfs,store}=seed;
  const templates=run('DeckCircuitTemplates');
  await Promise.all([templates.loadModels(),templates.loadSimulator()]);
  const designs=run('DeckDesignStore'),catalog=run('DeckCatalog');
  const models=designs.open(vfs,'models',catalog.validatePersonalModel);
  const rat=fixture().entries.find(m=>m.id==='rat01');
  const alternate=rat.withL9110S(rat.lidar.front.blank).assembly;
  const variant=await run('DeckCircuitCreation').personal(vfs,'Alternate',null,
    {model:alternate.model,build:alternate.build,source:rat.id});
  const variantEntry=await store.read(variant.id);
  const a=variantEntry.data.layout.simulation.assembly;
  assert.equal(a.build,'panel=blank&lidar=front&driver=l9110s');
  assert(a.bodies.some(b=>b.helper==='electronics_l9110s'));
  assert.equal(catalog.modelLink({...a,build:'panel=blank&from=wrong'},run('DeckPages.entries')),undefined);
  const host=offline('simulation.html','?circuit='+variant.id,db);
  host.load('lib/workbench.js');
  const url=run('DeckPages.entries').rat01.editor+'#'+a.build+'&from='+variant.id;
  await host.until(()=>host.el('wb-assembly').href===new URL(url,root).href);
  assert(host.el('sim-sync-model').disabled,'A default refresh would erase the variant');
  assert.equal(host.workers.length,0);
  host.window.emit('pagehide');
  assert.equal((await store.read(variant.id)).file.mtime,variantEntry.file.mtime);
  const original=run('modelCatalog["robot-pan-tilt"]');
  const record=await models.create('My camera',{model:original,source:original.id});
  const id=record.data.id;
  const path='/user_models/'+id+'.json';
  const revision=designs.modelRevision(record);
  const wiring=await templates.starter('simulation-pan-tilt');
  const project=await templates.project(wiring,{...record.data,...revision});
  const snapshot=project.layout.simulation.assembly;
  assert.equal(snapshot.modelFile.id,record.file.fileId);
  const following=await store.create('Following',project);
  project.layout.simulation.followModel=false;
  const pinned=await store.create('Pinned',project);
  const saved=async entry=>(await store.read(entry.data.id)).data.layout.simulation;
  const open=async(entry,file='simulation.html')=>{
    const host=offline(file,(file==='simulation.html'?'?circuit=':'?edit=')+entry.data.id,db);
    if (file==='simulation.html') host.load('lib/workbench.js');
    else await host.run('DeckDesigns.circuits()');
    await host.until(()=>host.el('sim-state').textContent==='Idle' && host.el('sim-revision').textContent);
    assert.equal(host.el('wb-error').textContent,'');
    assert.equal(host.workers.length,0);
    return host;
  };
  const writer=models.session(record),stale=models.session(await models.read(id));
  function move(session,delta) {
    const data=structuredClone(session.data);
    data.model.instances.find(p=>p.id==='camera').position[2]+=delta;
    session.save(data);
  }
  move(writer,1);
  move(writer,2);
  assert(await writer.flush());
  assert(writer.revision.updated>revision.updated);
  move(stale,7);
  assert(!await stale.flush());
  assert.equal(stale.state,'conflict');
  const recovered=await stale.copy('Recovered');
  assert(!stale.guarded && recovered.data.id!==id);
  const camera=data=>data.model.instances.find(p=>p.id==='camera').position[2];
  assert.equal(camera(recovered.data),camera(record.data)+7);
  assert.equal(camera((await models.read(id)).data),camera(record.data)+3);

  const fixed=await open(pinned,'user_circuits.html');
  await fixed.until(()=>fixed.el('sim-revision').textContent.includes('changed'));
  assert.equal(fixed.el('wb-assembly').href,new URL('user_models.html?edit='+id+'#from='+pinned.data.id,root).href);
  assert.equal(fixed.el('sim-edit-model').href,fixed.el('wb-assembly').href);
  assert.equal((await saved(pinned)).assembly.updated,revision.updated);
  assert.equal((await store.read(pinned.data.id)).file.mtime,pinned.file.mtime);
  fixed.window.emit('pagehide');

  const live=await open(following);
  await live.until(async()=>(await saved(following)).assembly.updated===writer.revision.updated);
  assert.equal((await saved(following)).assembly.modelFile.mtime,writer.revision.modelFile.mtime);
  await live.undo.click();
  await live.until(async()=>(await saved(following)).assembly.updated===revision.updated);
  live.window.emit('focus');
  await live.until(()=>live.el('sim-revision').textContent.includes('changed'));
  assert.equal((await saved(following)).assembly.updated,revision.updated);
  await live.redo.click();
  await live.until(async()=>(await saved(following)).assembly.updated===writer.revision.updated);
  const before=await store.read(following.data.id);
  const updated=await models.read(id);
  await models.remove(updated);
  live.window.emit('focus');
  await live.until(()=>live.el('wb-revision').textContent.includes('unavailable'));
  assert(live.el('sim-sync-model').disabled && live.el('sim-edit-model').hidden);
  assert.equal(live.el('wb-assembly').href,new URL('user_models.html',root).href);
  assert.equal(live.el('sim-state').textContent,'Idle');
  assert.equal((await store.read(following.data.id)).file.mtime,before.file.mtime);
  live.window.emit('pagehide');
  const replacement=structuredClone(updated.data);
  replacement.updated++;
  replacement.model.instances.find(p=>p.id==='camera').position[2]+=4;
  await vfs.fileSystem.write(path,JSON.stringify(replacement));
  const other=await open(following);
  await other.until(()=>other.el('wb-revision').textContent.includes('Check source'));
  assert.match(other.el('sim-revision').textContent,/replaced/);
  let asked=false;
  other.window.confirm=()=>{asked=true;return false;};
  await other.el('sim-sync-model').click();
  assert(asked);
  assert.equal((await store.read(following.data.id)).file.mtime,before.file.mtime);
  other.window.confirm=()=>true;
  await other.el('sim-sync-model').click();
  await other.until(async()=>(await saved(following)).assembly.updated===replacement.updated);
  assert.equal((await saved(following)).assembly.modelFile.id,(await models.read(id)).file.fileId);
  other.window.emit('pagehide');
  assert.deepEqual((await vfs.ls('/')).filter(f=>f.startsWith('user_simulations/')),[]);
}

localDrafts();
navigation().then(personal).then(()=>console.log('Verified draft recovery, personal copies, pinned, followed, missing and replaced model revisions and circuit return links.'))
  .catch(error=>{console.error(error);process.exitCode=1;});
