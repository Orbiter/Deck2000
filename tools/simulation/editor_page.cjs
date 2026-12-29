'use strict';

// Small DOM double for the editor and panel checks. Use the generated IDs,
// selectors and default values. Browser layout, native events and painting
// belong to the separate Playwright checks.
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=pathToFileURL(path.resolve(__dirname,'../../docs')+'/');

// Independent expectations for all full-size boards.
const entries={
  'user_circuits.html':{host:'lib/workbench',mode:'workbench'},
  'simulation.html':{host:'lib/workbench',mode:'workbench'},
  'ide.html':{host:'lib/workspace/studio-simulation',mode:'studio'}
};
const boardControls={zoomIn:'zoom-in',zoomOut:'zoom-out',fit:'fit',clips:'show-clips',undo:'undo',redo:'redo'};

function page(file,search='') {
  const location=new URL(file+search,root);
  const html=fs.readFileSync(location,'utf8');
  const nodes=new Map(),buttons=[],panels=new Map(
    ['simulate','sim-transport','wb-model','wb-mechanics','wb-world'].map(id=>[id,[]]));
  class Element {
    constructor(tagName='div') {
      this.tagName=tagName;
      this.children=[];
      this.dataset={};
      this.listeners=new Map();
      this.classList={toggle(){},add(){},remove(){}};
      this.style={setProperty(){},removeProperty(){}};
      this.textContent=this.value='';
      this.clientWidth=1000;
      this.clientHeight=700;
    }
    set href(v) {this.url=new URL(v,location);}
    get href() {return this.url?.href;}
    get pathname() {return this.url?.pathname;}
    getAttribute(key) {return this[key]??null;}
    setAttribute(key,value) {
      this[key]=value;
      if (key.startsWith('data-')) this.dataset[key.slice(5)]=String(value);
    }
    removeAttribute(key) {delete this[key];if (key.startsWith('data-')) delete this.dataset[key.slice(5)];}
    toggleAttribute(key,on=!(key in this)) {
      if (on) this.setAttribute(key,''); else this.removeAttribute(key);
      return on;
    }
    addEventListener(type,listener,options) {
      if (options?.signal?.aborted) return;
      if (!this.listeners.has(type)) this.listeners.set(type,new Set());
      this.listeners.get(type).add(listener);
      options?.signal?.addEventListener('abort',()=>this.removeEventListener(type,listener),{once:true});
    }
    removeEventListener(type,listener) {this.listeners.get(type)?.delete(listener);}
    dispatchEvent(event) {this.emit(event.type);return !event.defaultPrevented;}
    emit(type,props={}) {
      const event={type,target:this,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...props};
      for (const listener of this.listeners.get(type)||[]) listener(event);
      return this['on'+type]?.(event);
    }
    click() {if (!this.disabled) return this.emit('click');}
    get valueAsNumber() {return Number(this.value);}
    get childElementCount() {return this.children.length;}
    get firstChild() {return this.children[0];}
    get lastChild() {return this.children.at(-1);}
    get options() {return this.children;}
    add(option) {if (!this.children.length) this.value=option.value;this.append(option);}
    append(...items) {
      for (const item of items) {
        this.children.push(item);
        if (item && typeof item==='object') item.parentElement=this;
      }
    }
    replaceChildren(...items) {this.children=[];this.append(...items);}
    removeChild(child) {this.children.splice(this.children.indexOf(child),1);}
    remove() {this.parentElement?.removeChild(this);}
    before() {}
    after() {}
    prepend() {}
    insertBefore() {}
    focus() {document.activeElement=this;}
    select() {}
    showModal() {this.open=true;}
    close() {this.open=false;this.emit('close');}
    scrollIntoView() {}
    querySelector() {return new Element();}
    querySelectorAll(selector) {
      if (selector==='[id]' && panels.has(this.id)) return panels.get(this.id);
      if (this.id==='bench') return buttons.filter(b=>b.matches(selector));
      return this.children.flatMap(n=>n instanceof Element?
        [...(n.matches(selector)?[n]:[]),...n.querySelectorAll(selector)]:[]);
    }
    matches(selector) {
      return selector.split(',').some(key=>key[0]==='['?key.slice(1,-1) in this:key===this.tagName);
    }
    closest(selector) {
      if (this.matches(selector)) return this;
      return this.parentElement?.closest(selector);
    }
    getBoundingClientRect() {return {left:0,top:0,width:1000,height:700,right:1000,bottom:700};}
    createSVGPoint() {return {matrixTransform(){return this;}};}
    getScreenCTM() {return {inverse(){}};}
    setPointerCapture(id) {this.pointer=id;}
    hasPointerCapture(id) {return this.pointer===id;}
    releasePointerCapture() {delete this.pointer;}
  }
  // The actual header inserts these anchors before the deferred editors run.
  const menu=new URL('lib/menu.html',root);
  for (const [,href,id] of fs.readFileSync(menu,'utf8').matchAll(/<a href="([^"]+)" id="(nav-[^"]+)"/g))
    nodes.set(id,Object.assign(new Element('a'),{href:new URL(href,menu)}));
  const main=new Element('main');
  // Scope the simulator's ID lookups to the generated containers.
  // Looking up every ID on the page would mask a missing transport binding.
  const containers=[];
  for (const [,tag,attrs] of html.matchAll(/<(\/div|\w+)\b([^<>]*)>/g)) {
    if (tag==='/div') {containers.pop();continue;}
    const node=new Element(tag);
    for (const [,key,value] of attrs.matchAll(/\s(id|value|aria-controls|data-[\w-]+)="([^"]*)"/g)) node.setAttribute(key,value);
    if (node.id) containers.at(-1)?.push(node);
    if (tag==='div') containers.push(panels.get(node.id)??containers.at(-1));
    if (!node.id && tag!=='button') continue;
    if (node.id) nodes.set(node.id,node);
    if (tag==='button') buttons.push(node);
    for (const key of ['hidden','disabled','checked','open']) node[key]=new RegExp('\\s'+key+'(?:\\s|$)').test(attrs);
    node.parentElement=new Element();
  }
  const document=Object.assign(new Element(),{
    body:main,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag),
    createElementNS:(_,tag)=>new Element(tag),createDocumentFragment:()=>new Element(),
    querySelector:selector=>selector==='main'?main:selector.startsWith('#')?nodes.get(selector.slice(1)):new Element()
  });
  const window=Object.assign(new Element(),{devicePixelRatio:1});
  class Option extends Element {
    constructor(text,value) {super('option');this.text=text;this.value=value;}
  }
  return {nodes,Element,document,window,Option,location,html};
}
module.exports={page,root,entries,boardControls};
