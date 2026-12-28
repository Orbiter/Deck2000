'use strict';

// A file:// script host and deterministic frame clock for the model checks.
// No circuit catalog, application server, browser dependency or user storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {fileURLToPath,pathToFileURL} = require('node:url');
const {database} = require('./check_infrastructure.cjs');
const {page} = require('./simulation/editor_page.cjs');
const docs = path.resolve(__dirname,'../docs');
const read = file => fs.readFileSync(path.join(docs,file),'utf8');

function control() {
  const values = new Map();
  return {
    value:0, get valueAsNumber() { return Number(this.value); },
    nextElementSibling:{}, addEventListener() {},
    getAttribute:key=>values.get(key), setAttribute:(key,value)=>values.set(key,String(value))
  };
}

// Only the inputs used by pipControls need a DOM. Its actual Three.js
// screen, cutaway, shaft, spring and hop transforms run on the real meshes.
function pipPanel() {
  const inputs = Array.from({length:5},control);
  const moods = ['sweet','happy','fierce'].map(mood=>({...control(),dataset:{mood}}));
  const buttons = {'[data-hop]':control(),'[data-chirp]':control(),'.pip-balance':{}};
  return {inputs,moods,querySelector:key=>buttons[key],
    querySelectorAll:key=>({input:inputs,'[data-mood]':moods}[key] || [])};
}

function fixture() {
  const frames = new Map(), storage = new Map();
  let time = 0, serial = 0, observe, reduced = true;
  const {Element} = page('deck2000_models.html');
  function tick(ms) {
    time += ms;
    for (const [id,run] of [...frames]) if (frames.delete(id)) run(time);
  }
  const document = {
    documentElement:{dataset:{}},
    createElement:type=>type==='div' ? pipPanel() : {...control(),remove() {}},
    createElementNS:()=>({...control(),dataset:{},children:[],append(el) { this.children.push(el); },remove() {}}),
    head:{append(tag) {
      const file = path.relative(docs,fileURLToPath(tag.src));
      assert(!file.startsWith('..') && file.endsWith('.js'),file);
      script(file,tag);
      tag.onload();
    }}
  };
  const host = vm.createContext({
    console,setTimeout,clearTimeout,structuredClone,URL,Blob,Response,DecompressionStream,atob,document,window:{},
    TextEncoder,TextDecoder,EventTarget,crypto,Uint8Array,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})},
    performance:{now:()=>time},matchMedia:query=>({matches:!query.includes('reduced-motion') || reduced}),devicePixelRatio:1,AbortController,
    localStorage:{getItem:key=>storage.get(key) ?? null,setItem:(key,value)=>storage.set(key,value)},
    requestAnimationFrame(fn) { frames.set(++serial,fn); return serial; },
    cancelAnimationFrame:id=>frames.delete(id),
    ResizeObserver:class { observe() {} disconnect() {} },
    IntersectionObserver:class { constructor(fn) { observe=fn; } observe() {} }
  });
  function script(file,tag={src:pathToFileURL(path.join(docs,file)).href,hasAttribute:()=>false}) {
    document.currentScript = tag;
    vm.runInContext(read(file),host,{filename:file});
    document.currentScript = null;
  }
  script('lib/resources.js');
  script('lib/simulation/modules.js');
  // append() runs local scripts synchronously. Use the same resource cache
  // when the simulation preview requests the model libraries a second time.
  const resources = vm.runInContext('DeckResources',host);
  for (const name of ['lib/pages',...vm.runInContext('DeckModules.models',host),
    'lib/navigation','lib/editor-controls','lib/layout','lib/load-test','lib/edit-history','lib/model-session','lib/model-simulations','lib/model-setup','lib/model-perspectives','lib/model-drafts','lib/editor','lib/model-workspace','lib/model-scene','lib/model-playback','lib/model-motion','lib/model-dynamics','lib/model-tests','lib/viewer','lib/capabilities',
    'lib/simulation/physical','lib/simulation/shapes','lib/simulation/rigid',
    'lib/simulation/robot-configs','lib/simulation/mechanism','lib/simulation/joint-fields','lib/simulation/robot-view','lib/simulation/mechanism-view','lib/model-mechanics'])
    resources.script(name+'.js');
  const app = vm.runInContext(`({
    T:THREE, catalog:DeckCatalog, drafts:DeckModelDrafts, sessions:DeckModelSession, viewer:DeckViewer, pages:DeckPages.entries,
    mechanics:DeckMechanics, load:DeckLoadTest, mechanism:DeckMechanism,
    kinematics:DeckKinematics, preview:DeckMechanismPreview,
    entries:DeckCatalog.create({files:partCatalog,descriptions:partDescriptions,assemblies:modelCatalog,
      mechanics:mechanicsCatalog,variants:variantCatalog,references:helperCatalog,
      wiring:{profile:id=>DeckPages.entries[id]?.wiring},previews:DeckPages.previews}).models.entries
  })`,host);

  for (const [,file] of read('deck2000_models.html').matchAll(/<script defer src="(models\/[^"]+\/motion\.js)"/g))
    resources.script(file);
  const playback=vm.runInContext('DeckModelPlayback',host);
  const pointers = vm.runInContext('DeckControls',host);
  const attach = pointers.attach;
  async function open(build,visible=true) {
    const animation=playback.preset(build.assembly.sourceId);
    assert.equal(frames.size,0,'A previous view left a frame running');
    const file = {...build.files.json,preview:null};
    const controls = {};
    for (const name of ['.download','.axes','.navigation-info','.reset','.wire','.warning','.actions',
      '.assembly-views','.explode-toggle','label','input']) controls[name]=control();
    if (animation) controls['.motion-toggle']=control();
    if (file.cover) controls['.lid-toggle']={...control(),textContent:'Open '+file.cover.label};
    if (file.cover?.rat) {
      controls['.drive-toggle']=control();
      controls['.wall-toggle']=control();
      const range=control();
      controls['.drive-spacing']={querySelector:()=>range};
    }
    const get = key=>controls[key] || null;
    controls['.assembly-views'].querySelector = controls.label.querySelector = get;
    const canvas = controls.canvas = new Element('canvas');
    canvas.clientWidth = canvas.clientHeight = 0;
    controls['.expand'] = new Element('button');
    const ctx = {canvas,clearRect() {},
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      putImageData:image=>{ canvas.pixels=image.data; }};
    canvas.getContext = type=>type==='2d' ? ctx : null;
    const article = Object.assign(new Element('article'),{classList:{contains:key=>key==='expanded'},querySelector:get});
    controls['.details']={after:el=>{ article.pip=el; }};
    const panel = Object.assign(new Element(),{querySelector:get,closest:key=>key==='article' ? article : null});
    let downloaded;
    const view = app.viewer.create(panel,null,value=>{ downloaded=value; },animation);
    view.select(file,'json');
    if (visible) observe([{target:panel,isIntersecting:true}]);
    const model = await view.loading;
    assert.equal(get('.warning').textContent,'');
    assert.equal(get('.download').disabled,!visible);
    return {get,model,view,canvas,panel,article,get pip(){return article.pip;},
      visible(value) {observe([{target:panel,isIntersecting:value}]);},
      checkInputs(owner) {
        const gallery=owner==='gallery',workspace=owner==='workspace';
        const check=(node,type,enabled)=>assert.equal(node.listeners.get(type)?.size||0,Number(enabled),owner+' '+type);
        for (const type of ['pointerdown','wheel','keydown']) check(canvas,type,gallery);
        for (const type of ['pointermove','lostpointercapture','dblclick']) check(canvas,type,gallery||workspace);
        for (const type of ['pointerup','pointercancel']) check(canvas,type,workspace);
        for (const type of ['pointerdown','wheel','contextmenu']) check(panel,type,workspace);
        check(article,'keydown',workspace);
      },
      async download() {
        downloaded=null;
        await get('.download').onclick();
        assert.equal(downloaded.name,file.name);
        return JSON.parse(await downloaded.blob.text());
      },
      close() {
        view.restoreAssembly();
        observe([{target:panel,isIntersecting:false}]);
        tick(0);
        assert.equal(frames.size,0,'Playback survived reset');
      }};
  }
  // The actual pointer handlers, camera tools and editor share the card.
  // Capture the active surface so tests can also check internal placement.
  function editorHost() {
    const {Option,window,document:dom} = page('deck2000_models.html');
    let active,commands;
    pointers.attach = (view,editor,actions)=>{
      active=view;
      commands=editor;
      const controls=attach(view,editor,actions);
      return {...controls,dispose(){controls.dispose();active=commands=null;}};
    };
    Object.assign(host,{Option,window,moveHandles:()=>({remove() {},guide() {},render() {}})});
    document.createElementNS=(namespace,tag)=>{
      // The fixture only provides the visible 2D surface. Use Deck2000's
      // software fallback for frames that would need a WebGL canvas.
      if (tag==='canvas') throw Error('WebGL unavailable');
      return dom.createElementNS(namespace,tag);
    };
    const controls = new Map();
    function find(key) {
      if (!controls.has(key)) {
        const el=new Element();
        el.hidden=true;
        el.selectedIndex=0;
        el.replaceWith=()=>{};
        controls.set(key,el);
      }
      return controls.get(key);
    }
    const el = new Element('article');
    el.querySelector=find;
    document.createElement=tag=>{
      const element=dom.createElement(tag);
      if (tag==='div') Object.assign(element,pipPanel());
      return element;
    };
    document.querySelector=selector=>{
      const template=dom.querySelector(selector);
      assert(template,selector);
      template.content={firstElementChild:{cloneNode() {
        const node=new Element();
        node.querySelector=find;
        return node;
      }}};
      return template;
    };
    for (const name of ['mounts','mount-tools','joint-tools','layout-tools','lift-tools'])
      resources.script('lib/'+name+'.js');
    return {el,find,get active(){return active;},get commands(){return commands;},
      button:name=>find('[data-action="'+name+'"]'),
      open(item,scene,move=false) {
        const row={el,item,view:scene.view};
        let exported,highlighted,bill;
        const shell=vm.runInContext('DeckModelWorkspace',host).open(row,{
          move,bar:el,notify:()=>{},download:file=>{exported=file;},
          partsList:(node,value)=>{bill=value;return id=>{highlighted=id;};}
        });
        return {...shell,session:row.modelSession,get exported(){return exported;},
          get highlighted(){return highlighted;},get bill(){return bill;}};
      }};
  }
  // Start another editor with the same storage, without the in-memory draft cache.
  function freshDrafts() {
    const page = vm.createContext({structuredClone,localStorage:host.localStorage});
    for (const name of ['edit-history','mechanics','capabilities','simulation/physical','simulation/mechanism','catalog','model-session','model-drafts'])
      vm.runInContext(read('lib/'+name+'.js'),page,{filename:name+'.js'});
    return vm.runInContext('DeckModelDrafts',page);
  }
  script('lib/workspace/vfs.js');
  const vfs = new host.VirtualFileSystem(database());
  return {...app,open,script,tick,reduce:value=>{reduced=value;},storage,freshDrafts,editorHost,vfs,lookup:name=>vm.runInContext(name,host)};
}

module.exports = {fixture,read,control};
