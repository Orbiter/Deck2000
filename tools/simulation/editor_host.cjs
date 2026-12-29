'use strict';

// Open an isolated copy of a shipped page. Keep page-specific selectors and
// launch conventions here so interaction tests can follow the same circuit
// through each entry point to the same workspace.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {resolveObjectURL}=require('node:buffer');
const {page,root,entries,boardControls}=require('./editor_page.cjs');
const {database}=require('../check_infrastructure.cjs');

function offline(file,search='',db=database(),omit=[],bootstrap) {
  const {document,window,nodes,location,html,Option}=page(file,search);
  const el=id=>nodes.get(id),svg=el('circuit-board'),workers=[];
  const data={TextDecoder,TextEncoder,structuredClone,console,crypto:require('node:crypto').webcrypto,
    EventTarget,Event,Uint8Array,AbortController,performance,URL,URLSearchParams,Blob,setTimeout,clearTimeout};
  // Keep the worker port under test control so we can advance a real
  // worker one message at a time or inject a frame after termination.
  class Worker {
    constructor(url) {
      this.script=resolveObjectURL(url);
      assert.ok(this.script);
      workers.push(this);
    }
    postMessage(message) {this.message=message;}
    terminate() {this.stopped=true;}
  }
  class Observer {observe() {} disconnect() {}}
  const context=vm.createContext({...data,document,window,location,Option,Worker,history:{replaceState(){}},
    IDBKeyRange:{bound:(lower,upper)=>({lower,upper})},devicePixelRatio:1,
    ResizeObserver:Observer,IntersectionObserver:Observer,requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
  function load(src,script) {
    const url=new URL(src,root);
    assert.ok(url.href.startsWith(root.href),url.href);
    document.currentScript=script||{src:url.href,hasAttribute:()=>false};
    try {vm.runInContext(fs.readFileSync(url,'utf8'),context,{filename:url.pathname});}
    finally {document.currentScript=null;}
  }
  document.head={append(script){load(script.src,script);script.onload();}};
  const run=expression=>vm.runInContext(expression,context);
  // Start the hosts explicitly after setting up the shared test workspace.
  if (bootstrap) bootstrap({load,run,context});
  else for (const [,src] of html.matchAll(/<script defer src="([^"]+)"/g))
    if ((file!=='simulation.html' || src!=='lib/workbench.js') && src!=='lib/workspace/code-studio.js' && !omit.includes(src)) load(src);
  const vfs=window.vfs=new context.VirtualFileSystem(db);
  window.vfsReady=Promise.resolve(vfs);
  let store;
  async function until(ready) {
    for (let i=0;i<200;i++) {
      if (await ready()) return;
      await new Promise(resolve=>setImmediate(resolve));
    }
    const status=['design-error','wb-error','program-result','sim-problem','sim-state','sim-assignment']
      .map(id=>el(id)?.textContent).filter(Boolean);
    assert.fail(file+' waiting for '+ready+' · '+status.join(' · '));
  }
  const controls=Object.fromEntries(Object.entries(boardControls).map(([name,id])=>[name,el(id)]));
  return {el,svg,workers,run,load,vfs,get store(){
    return store??=run('DeckDesignStore.open(window.vfs,"circuits",DeckCircuitSession.check)');
  },until,window,context,...controls};
}

// Execute the blob assembled by this page. Advance only when the test
// delivers a command, keeping the real worker and program deterministic.
async function workerDriver(worker) {
  let frame,timer;
  const context=vm.createContext({performance,URL,TextEncoder,TextDecoder,atob,setTimeout,clearTimeout,
    WorkerGlobalScope:class {},crypto:require('node:crypto').webcrypto,
    setInterval(fn){return timer=fn;},clearInterval(fn){if (timer===fn) timer=null;},
    postMessage(data){frame=structuredClone(data);worker.onmessage({data:frame});}});
  context.self=context;
  vm.runInContext(await worker.script.text(),context);
  return async action=>{
    // The offline MicroPython compiler receives source text and returns an
    // empty diagnostic before the panel starts its simulation worker.
    if (action==='verifyPython') {
      assert.equal(typeof worker.message,'string');
      await context.onmessage({data:worker.message});
      assert.equal(frame,'');
      return;
    }
    assert.equal(worker.message.type,action==='tick'?'displayed':action);
    frame=undefined;
    await context.onmessage({data:structuredClone(worker.message)});
    if (action==='tick') {
      assert.equal(typeof timer,'function','Expected the original worker clock to be running');
      await timer();
    }
    assert.ok(frame && !frame.error,frame?.error||'No frame for '+action);
    return frame;
  };
}

async function start(file,db,id,path,withEditor=false,search,setup) {
  const studio=file==='ide.html',bench=file==='simulation.html';
  const env=offline(file,search??(studio?'':(bench?'?circuit=':'?edit=')+id),db);
  setup?.(env);
  const {vfs,run,load,el,until,svg}=env;
  if (withEditor) setupAce(env);
  if (studio) {
    await vfs.put('studio.circuit',id+'/run');
    // Supply the active source tab to the IDE's production bench adapter.
    const source=new TextDecoder().decode((await vfs.fileSystem.readFile(path)).bytes);
    const tab={path,name:path.split('/').at(-1),session:{getValue:()=>source,clearAnnotations(){}}};
    if (withEditor) {
      tab.session=env.session=env.window.ace.createEditSession(source);
      tab.snapshot=await vfs.fileSystem.readFile(path);
    }
    const adapter=run('DeckStudioSimulation')({vfs,active:()=>tab,editor:()=>env.editor||{resize(){}},showExplorer(){},
      async saveFile(file) {
        file.snapshot=await run('DeckFiles').commit(vfs,path,file.session.getValue(),file.snapshot);
        file.dirty=false;
      },async refreshTree(){}});
    if (withEditor) tab.session.on('change',()=>{tab.dirty=true;adapter.changed();});
    await until(()=>!el('studio-view').disabled);
    await el('studio-view').click();
  } else if (bench) load('lib/workbench.js');
  else await run('DeckDesigns.circuits()');
  await until(()=>svg.querySelectorAll('[data-part]').length && el('sim-state').textContent==='Idle' &&
    (studio || el('sim-source').value===path && !el('sim-refresh').disabled));
  return env;
}

function gestures({svg,run},before) {
  const plug=socket=>svg.querySelectorAll('[data-plug]').find(n=>n.dataset.socket==='breadboard/'+socket);
  const point=socket=>{
    const [clientX,clientY]=run('DeckPlacement').absolute(before,['breadboard',socket]);
    return {pointerId:1,isPrimary:true,button:0,clientX,clientY};
  };
  function drag(from,to,action='pointerup') {
    const target=plug(from);
    assert.ok(target,'Missing draggable wire end at '+from);
    svg.emit('pointerdown',{...point(from),target});
    svg.emit('pointermove',point(to));
    svg.emit(action,point(to));
    assert.equal(svg.pointer,undefined);
  }
  return {point,drag,plug};
}

function setupGuide(id,db,omit) {
  const env=offline('simulation.html','?template='+id,db,omit);
  setupAce(env);
  env.window.prompt=()=>'Editor test';
  env.context.DeckHeader={select(){}};
  env.context.location.replace=url=>{env.redirect=new URL(url,root);};
  return env;
}

function setupAce(env) {
  const {context,window}=env;
  const ace=require('../../docs/lib/workspace/vendor/ace-1.45.2/ace.js');
  require('../../docs/lib/workspace/vendor/ace-1.45.2/ext-modelist.js');
  require('../../docs/lib/workspace/vendor/ace-1.45.2/mode-c_cpp.js');
  require('../../docs/lib/workspace/vendor/ace-1.45.2/mode-python.js');
  env.commands={};
  env.editor={commands:{addCommand(c){env.commands[c.name]=c;}},
    on(name,callback){assert.ok(!this[name]);this[name]=callback;},
    off(name,callback){assert.equal(this[name],callback);delete this[name];},
    setSession(s){env.session=s;},gotoLine(line,col){env.position={line,col};},
    setOptions(){},setReadOnly(){},resize(){},focus(){},destroy(){}};
  window.ace={...ace,edit:()=>env.editor};
  window.confirm=()=>false;
  context.document.documentElement={dataset:{}};
  context.getComputedStyle=()=>({getPropertyValue:()=>''});
  const append=context.document.head.append;
  context.document.head.append=script=>script.src?.includes('/ace-')?script.onload():append(script);
  return env;
}

module.exports={root,entries,database,offline,start,gestures,setupGuide,setupAce,workerDriver};
