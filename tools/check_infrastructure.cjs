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
  return {transaction(){
    const original=new Map(entries);
    const tx={objectStore:()=>store,abort(){
      clearImmediate(end);
      entries.clear();
      for (const [key,item] of original) entries.set(key,item);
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
    await assert.rejects(store.rename(entry,'Stale'),{code:'ESTALE'});
    await assert.rejects(store.remove(entry),{code:'ESTALE'});
    const next=await store.rename(await store.read(entry.data.id),'Saved');
    assert.equal(next.file.fileId,replacement.fileId);
    const first=store.session(next,()=>{}),stale=store.session(await store.read(next.data.id),()=>{});
    for (let i=1;i<=8;i++) first.save({...first.data,name:'Revision '+i});
    assert.ok(await first.flush());
    stale.save({...stale.data,name:'Unpublished'});
    assert.equal(await stale.flush(),false);
    assert.ok(stale.dirty);
    assert.equal((await store.read(next.data.id)).data.name,'Revision 8');
    const copy=await stale.copy('Recovered');
    assert.notEqual(copy.data.id,next.data.id);
  }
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
  console.log('Verified local resource caching and retry, file identity, stale saves, worker cancellation and cleanup.');
})().catch(error=>{console.error(error);process.exitCode=1;});
