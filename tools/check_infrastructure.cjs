'use strict';
// Exercise the shipped application services with isolated, in-memory browser APIs.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Files=require('../docs/lib/workspace/files.js');
const Designs=require('../docs/lib/design-store.js');
const modules=require('../docs/lib/simulation/modules.js');
const docs=path.resolve(__dirname,'../docs');
function load(context,file) {
  const filename=path.join(docs,file+'.js');
  vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
}

async function resources() {
  const requests=[],clicks=[],released=[];
  const base='file:///an%20offline%20copy/docs/';
  const document={currentScript:{src:base+'lib/resources.js'},head:{append:t=>requests.push(t)},
    body:{append(){}},createElement:()=>({remove(){this.removed=true;},click(){clicks.push(this);}})};
  class Links extends URL {
    static createObjectURL(){return 'blob:test';}
    static revokeObjectURL(url){released.push(url);}
  }
  const context=vm.createContext({document,URL:Links,Blob,setTimeout:fn=>fn()});
  load(context,'lib/resources');
  const res=vm.runInContext('DeckResources',context);
  const files=[...modules.engine,...modules.editor,modules.python,...modules.models];
  assert.equal(new Set(files).size,files.length);
  for (const name of files) assert.ok(fs.existsSync(path.join(docs,name+'.js')),name);
  for (const bad of ['../external.js','https://invalid/script.js','lib/../test.js','lib/test.ino'])
    assert.throws(()=>res.script(bad),/resource/);
  const key='lib/simulation/engine.js';
  const first=res.script(key);
  assert.equal(first,res.script(key));
  assert.equal(requests.length,1);
  assert.equal(requests[0].src,base+key);
  assert.equal(requests[0].async,false);
  requests[0].onerror();
  await assert.rejects(first,/offline library/);
  assert.ok(requests[0].removed);
  const retry=res.script(key);
  requests[1].onload();
  await retry;
  assert.equal(retry,res.script(key));
  const mesh=res.script('parts/mesh-obj.js?v=abc',true);
  requests[2].meshes={abc:'data'};
  requests[2].onload();
  assert.equal((await mesh).abc,'data');
  assert.ok(requests[2].removed);
  res.json('circuit.json',{name:'My circuit'});
  assert.equal(clicks[0].download,'circuit.json');
  assert.ok(clicks[0].removed);
  assert.deepEqual(released,['blob:test']);
}

// Only emulate IndexedDB requests used here. Directory checks, exclusive
// creation, revisions and stale-write checks run inside the actual VFS.
function database() {
  const entries=new Map();
  return {transaction(stores,mode){
    // Aborting a missing-file read cannot roll back a concurrent autosave.
    const original=mode==='readonly'?null:new Map(entries);
    const tx={objectStore:()=>store,abort(){
      clearImmediate(end);
      if (original) {
        entries.clear();
        for (const [key,item] of original) entries.set(key,item);
      }
      tx.onabort();
    }};
    const end=setImmediate(()=>tx.oncomplete());
    function request(result) {
      const r={result:structuredClone(result)};
      queueMicrotask(()=>r.onsuccess());
      return r;
    }
    function put(item) {entries.set(item.id,structuredClone(item));return request(item.id);}
    const store={get:key=>request(entries.get(key)),put,add:put,delete:key=>request(entries.delete(key)),
      getAllKeys:range=>request([...entries.keys()].filter(k=>range.lower<=k && k<range.upper)),
      getKey:key=>request(typeof key==='string'?(entries.has(key)?key:undefined):
        [...entries.keys()].find(k=>key.lower<=k && k<key.upper))};
    return tx;
  }};
}
// Inject failures at the transaction boundary, keeping the real VFS checks
// and the same open-file revision across edits, retry and recovery.
async function recovery(vfs) {
  const fs=vfs.fileSystem;
  let quota=false,unreadable=false,writes=0;
  const store=Designs.open({mkdir:vfs.mkdir.bind(vfs),fileSystem:{
    async readFile(path) {
      if (unreadable) throw Error('Storage unavailable');
      return fs.readFile(path);
    },
    async write(...args) {
      writes++;
      if (quota) throw Error('Storage full');
      return fs.write(...args);
    }
  }},'circuits',doc=>assert.ok(doc.layout));
  const entry=await store.create('Bench',{circuit:{},layout:{x:1}});
  const path='/user_circuits/'+entry.data.id+'.json';
  const edit=(s,x)=>({...s.data,layout:{x}});
  const queued=store.session(entry);
  const states=[];
  const unsubscribe=queued.subscribe(()=>states.push(queued.state));
  const candidate=edit(queued,2);
  queued.save(candidate);
  candidate.layout.x=7;
  await Promise.resolve(); // First write started, the next edit needs another write.
  queued.save(edit(queued,3));
  assert.ok(await queued.flush());
  assert.equal(writes,3); // Create and two serialized writes.
  assert.deepEqual(states,['saved','saving','saved']);
  unsubscribe();
  assert.equal((await store.read(entry.data.id)).data.layout.x,3);
  assert.ok(await queued.verify());
  unreadable=true;
  assert.equal(await queued.verify(),false);
  assert.equal(queued.state,'error');
  assert.equal(queued.guarded,false);
  unreadable=false;
  assert.ok(await queued.retry());
  assert.equal(writes,3);
  quota=true;
  queued.save(edit(queued,4));
  assert.equal(await queued.flush(),false);
  assert.ok(queued.guarded);
  queued.save(edit(queued,5));
  assert.equal(writes,4);
  assert.equal(queued.state,'error');
  assert.equal(await queued.flush(),false);
  assert.equal(writes,4);
  await assert.rejects(queued.copy('Unsaved'),/Storage full/);
  assert.ok(queued.guarded);
  quota=false;
  assert.ok(await queued.retry());
  assert.equal(queued.guarded,false);
  assert.equal((await queued.readSaved()).data.layout.x,5);

  const window=Object.assign(new EventTarget(),{prompt:()=> 'Recovered',confirm:()=>false});
  const node=()=>({children:[],append(child){this.children.push(child);},setAttribute(){},toggleAttribute(){},
    remove(){this.removed=true;},scrollIntoView(){this.visible=true;}});
  let box,download,copy,reloaded;
  const ui=vm.createContext({window,structuredClone,document:{createElement:node},DeckResources:{json:(_,data)=>{download=data;}}});
  load(ui,'lib/design-recovery');
  load(ui,'lib/edit-history');
  const bind=vm.runInContext('DeckDesignRecovery.bind',ui);
  const button=label=>box.children.find(b=>b.textContent===label);
  const blocked=()=>!window.dispatchEvent(new Event('beforeunload',{cancelable:true}));
  const options={status:node(),before:{before:element=>{box=element;}},
    onCopy:entry=>{copy=entry;},onReload:entry=>{reloaded=entry;}};
  const recovery=bind(queued,options);
  assert.ok(box.hidden && !blocked());
  const current=await store.rename(await queued.readSaved(),'In another tab');
  window.dispatchEvent(new Event('focus'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(box.visible && !box.hidden);
  assert.equal(queued.state,'conflict');
  assert.ok(button('Check again').hidden);
  assert.equal(blocked(),false);
  queued.save(edit(queued,6));
  assert.ok(blocked());
  const count=writes;
  assert.equal(await queued.retry(),false);
  assert.equal(writes,count);
  await button('Reload saved').onclick();
  assert.equal(reloaded,undefined); // Cancel keeps the draft.
  window.confirm=()=>true;
  await button('Reload saved').onclick();
  assert.equal(reloaded.data.name,'In another tab');
  const reading=queued.readSaved();
  queued.save(edit(queued,7));
  await assert.rejects(reading,/pending/);
  const copying=button('Save a copy').onclick();
  queued.save(edit(queued,8));
  await copying;
  assert.match(box.children.at(-1).textContent,/Newer edits/);
  assert.ok(blocked() && !copy);
  window.confirm=()=>false;
  assert.equal(await recovery.leave(),false);
  await button('Download JSON').onclick();
  assert.equal(download.layout.x,8);
  assert.ok(blocked());
  await button('Save a copy').onclick();
  assert.notEqual(copy.data.id,current.data.id);
  assert.equal(copy.data.layout.x,8);
  assert.ok(queued.dirty && !blocked());
  assert.equal(await recovery.leave(),true);
  window.confirm=()=>true;
  queued.save(edit(queued,9));
  assert.ok(blocked());
  assert.equal((await store.read(current.data.id)).data.layout.x,5);
  reloaded=undefined;
  await fs.write(path,'{');
  await button('Reload saved').onclick();
  assert.ok(blocked() && !reloaded);
  assert.match(box.children.at(-1).textContent,/unreadable/);
  await fs.rm(path);
  await button('Reload saved').onclick();
  assert.match(box.children.at(-1).textContent,/missing/);
  assert.ok(blocked() && !reloaded);
  assert.equal(queued.data.layout.x,9);
  recovery.dispose();
  assert.ok(box.removed && !blocked());

  // A rejected undo must leave the published board and both stacks alone.
  const confirmed=store.session(copy,{confirmed:true});
  let published=copy.data;
  const history=vm.runInContext('DeckEditHistory.create',ui)({
    read:()=>published,limit:10,save:confirmed.save,publish:data=>{published=data;}
  });
  const binding=bind(confirmed,{...options,onRetry:history.undo});
  await history.change('move',data=>{data.layout.x=10;});
  quota=true;
  await assert.rejects(history.undo(),/Storage full/);
  quota=false;
  assert.ok(history.canUndo && !history.canRedo && blocked());
  assert.equal(confirmed.data.layout.x,8);
  assert.equal(published.layout.x,10);
  assert.equal(await confirmed.flush(),false);
  assert.equal((await confirmed.readSaved()).data.layout.x,10);
  await button('Retry save').onclick();
  assert.ok(!history.canUndo && history.canRedo && !blocked());
  assert.equal(published.layout.x,8);
  const other=await store.rename(await confirmed.readSaved(),'Other tab');
  await assert.rejects(history.redo(),{code:'ESTALE'});
  assert.ok(blocked() && history.canRedo);
  assert.equal(confirmed.data.layout.x,10);
  assert.equal(published.layout.x,8);
  assert.equal((await store.read(other.data.id)).data.name,'Other tab');
  await button('Save a copy').onclick();
  assert.equal(copy.data.layout.x,10);
  assert.ok(!blocked());
  binding.dispose();
}

async function revisions() {
  const context=vm.createContext({TextEncoder,TextDecoder,EventTarget,Blob,TypeError,crypto,Uint8Array,
    Date:{now:()=>123},IDBKeyRange:{bound:(lower,upper)=>({lower,upper})},DeckFiles:Files});
  load(context,'lib/workspace/vfs');
  load(context,'lib/workspace/vfs-editor');
  const vfs=new context.VirtualFileSystem(database()),fs=vfs.fileSystem;
  for (const kind of ['models','circuits']) {
    const store=Designs.open(vfs,kind,()=>{});
    const entry=await store.create('First',{});
    const file='/user_'+kind+'/'+entry.data.id+'.json';
    assert.ok(entry.file.fileId);
    assert.deepEqual(entry.file,structuredClone(await fs.readFile(file)));
    await store.remove(entry);
    await fs.write(file,entry.file.bytes,{exclusive:true});
    const replacement=await fs.readFile(file);
    assert.equal(entry.file.mtime,replacement.mtime);
    assert.notEqual(entry.file.fileId,replacement.fileId);
    assert.ok(!Files.sameRevision(entry.file,replacement));
    const replaced=store.session(entry);
    assert.equal(await replaced.verify(),false);
    assert.equal(replaced.state,'conflict');
    await assert.rejects(store.rename(entry,'Stale'),{code:'ESTALE'});
    await assert.rejects(store.remove(entry),{code:'ESTALE'});
    const next=await store.rename(await store.read(entry.data.id),'Saved');
    assert.equal(next.file.fileId,replacement.fileId);
    const first=store.session(next),stale=store.session(await store.read(next.data.id));
    for (let i=1;i<=8;i++) first.save({...first.data,name:'Revision '+i});
    assert.ok(await first.flush());
    const key=kind==='models'?'model':'circuit';
    stale.save({...stale.data,[key]:{...stale.data[key],local:true}});
    assert.equal(await stale.flush(),false);
    assert.ok(stale.dirty);
    assert.equal((await store.read(next.data.id)).data.name,'Revision 8');
    const copy=await stale.copy('Recovered');
    assert.notEqual(copy.data.id,next.data.id);
    assert.equal(copy.data[key].id,copy.data.id);
    assert.ok(copy.data[key].local);
    assert.ok(!(await store.read(next.data.id)).data[key].local);
  }
  await recovery(vfs);
  const file={path:'/binary',binary:true};
  file.snapshot=await Files.commit(vfs,file.path,Uint8Array.of(0,255));
  await context.writeVfsSource(vfs,file,'ab cd');
  assert.deepEqual([...file.snapshot.bytes],[171,205]);
  await assert.rejects(Files.commit(vfs,file.path,'replace'),{code:'EEXIST'});
  const id='design-'+'a'.repeat(32);
  const settings={empty:()=>null,validate:value=>assert.equal(value.version,1),unavailable:'Read first'};
  assert.throws(()=>Files.simulation(vfs,id,'../outside',settings),/name/);
  await assert.rejects(Files.commit(vfs,'/a/../outside','x'),/absolute/);
  const a=Files.simulation(vfs,id,'project',settings),b=Files.simulation(vfs,id,'project',settings);
  const doc={version:1};
  await assert.rejects(a.save(doc),/Read first/);
  assert.equal(await a.read(),null);
  await b.read();
  const pending=a.save(doc);
  await assert.rejects(a.save(doc),/in progress/);
  await pending;
  await assert.rejects(b.save(doc),{code:'EEXIST'});
  assert.deepEqual(await b.read(),doc);
  await a.save(doc);
  await assert.rejects(b.save(doc),{code:'ESTALE'});
  await fs.write(a.dir+'project.json',Uint8Array.of(255));
  await assert.rejects(a.read(),TypeError);
  await assert.rejects(a.save(doc),/Read first/);
}

async function workers() {
  const live=new Set(),urls=[];
  class Worker {
    constructor(url){live.add(this);}
    postMessage(data){
      if (data==='bad') throw Error('Cannot send');
      if (data==='error') this.onmessageerror();
      if (data==='ok') this.onmessage({data:5});
    }
    terminate(){assert.ok(live.delete(this));}
  }
  const context=vm.createContext({Worker,Blob,setTimeout,clearTimeout,URL:{
    createObjectURL:()=>1,revokeObjectURL:url=>urls.push(url)}});
  load(context,'lib/simulation/workers');
  const pool=context.DeckWorkers(''),options={timeout:20,expired:'Timed out',failed:'Failed'};
  assert.throws(()=>pool.start('bad'),/Cannot send/);
  await assert.rejects(pool.request('bad',options),/Cannot send/);
  await assert.rejects(pool.request('error',options),/Failed/);
  assert.equal(await pool.request('ok',options),5);
  await assert.rejects(pool.request('wait',options),/Timed out/);
  const stream=pool.start('wait');
  const pending=[1,2].map(()=>assert.rejects(pool.request('wait',options),{name:'AbortError'}));
  pool.close();pool.close();
  await Promise.all(pending);
  assert.deepEqual([...live],[stream]);
  stream.terminate();
  assert.deepEqual(urls,[1]);
  assert.throws(()=>pool.start('wait'),{name:'AbortError'});
}
module.exports={database};
if (require.main===module) (async()=>{
  await resources();
  await revisions();
  await workers();
  console.log('Verified local resource caching and retry, file identity, queued and confirmed recovery, stale saves, worker cancellation and cleanup.');
})().catch(error=>{console.error(error);process.exitCode=1;});
