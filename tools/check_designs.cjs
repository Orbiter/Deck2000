'use strict';

// Exercise the same offline catalogs and mutation paths as My Designs.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const Store = require('../docs/lib/design-store.js');
const Board = require('../docs/lib/board.js');
const Circuit = require('../docs/lib/circuit.js');
const docs = path.join(__dirname,'../docs');
const context = vm.createContext({console,structuredClone,URL});
function run(script) {
  const filename = path.join(docs,script+'.js');
  vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
}
for (const name of ['lib/three.min','lib/assembly','lib/mechanics','lib/pages','parts/catalog','components/catalog',
  'models/catalog','lib/catalog','lib/editor','circuits/catalog']) run(name);
const {Catalog,Editor,catalogs,lib,templates} = vm.runInContext(
  '({Catalog:DeckCatalog,Editor:DeckEditor,lib:DeckCircuitCatalog,templates:DeckCircuitDocuments,'+
  'catalogs:DeckCatalog.create({files:partCatalog,descriptions:partDescriptions,assemblies:modelCatalog,'+
  'mechanics:mechanicsCatalog,variants:variantCatalog,references:helperCatalog,'+
  'wiring:{profile:id=>DeckPages.entries[id]?.wiring},previews:DeckPages.previews})})',context);
const check = data=>Board.check(data,lib,Circuit);
const validate = Catalog.validatePersonalModel;
function checkModels() {
  let total=0;
  for (const source of catalogs.models.entries) {
    const original = JSON.stringify(source.assembly.model);
    if (source.withL9110S) {
      const build = source.withL9110S(source.blank);
      const alternate = Store.copy('models','Alternate drive',{source:source.id,model:build.assembly.model});
      validate(alternate);
      const saved = Catalog.personalModel(alternate.model,source);
      assert.equal(saved.files.json.cover.rat,true);
      assert.equal(saved.withL9110S,undefined);
      assert.deepEqual(saved.files.json.layers.map(l=>l.encoded),build.files.json.layers.map(l=>l.encoded));
      assert.notEqual(Editor.draftFor(build.assembly),Editor.draftFor(source.blank.assembly));
      assert.equal(saved.bill.helpers.find(h=>h.id==='electronics_l9110s').quantity,source.id==='rat01-mini'?2:1);
    }
    const clone = Store.copy('models','Test model',{source:source.id,model:source.assembly.model});
    validate(clone);
    const item = Catalog.personalModel(clone.model,source);
    assert.equal(item.files.json.layers.length,source.files.json.layers.length);
    assert.equal(item.files.json.cover?.label,source.files.json.cover?.label);
    assert.ok(item.files.json.layers.every((layer,i)=>layer.encoded && layer.encoded===source.files.json.layers[i].encoded));
    const saved=[];
    item.assembly.persistence={save:m=>saved.push(structuredClone(m))};
    const draft=Editor.draftFor(item.assembly), x=draft.selected.position[0];
    draft.set('position',0,x+1);
    draft.undo(); draft.redo();
    assert.deepEqual(saved.map(m=>m.instances[0].position[0]),[x+1,x,x+1]);
    const second=Store.copy('models','New copy',{...clone,model:saved[2]});
    validate(second);
    assert.notEqual(second.model.id,clone.model.id);
    assert.equal(second.model.name,second.name);
    assert.equal(clone.model.instances[0].position[0],x);
    assert.equal(JSON.stringify(source.assembly.model),original);
  }
  for (const group of [catalogs.parts,catalogs.construction,catalogs.electronics]) {
    for (const item of group.entries.filter(item=>item.files.obj)) {
      const first=Store.copy('models','Single component',Catalog.firstComponent(group.param,item.id));
      validate(first);
      assert.ok(Catalog.personalModel(first.model).files.json.layers.every(l=>l.encoded),item.id);
      first.model.instances[0].position[2]=Infinity;
      assert.throws(()=>validate(first));
      total++;
    }
  }
  console.log('Verified '+catalogs.models.entries.length+' models, undo/redo and '+total+' initial component choices.');
}
// Record SVG attributes without requiring a window or graphics driver.
function checkDrawing(view,data,result) {
  const links=new Set(), pins=new Set(), seats=new Set(), plugs=[];
  let segments=0;
  const node={
    append(){}, replaceChildren(){},
    setAttribute(name,value) {
      if (name==='data-link') links.add(value);
      if (name==='data-end') pins.add(value);
      if (name==='data-seat') seats.add(value);
      if (name==='data-socket') plugs.push(value);
      if (name==='d') {
        assert.match(value,/^M[-0-9.e+]+ [-0-9.e+]+/);
        assert.doesNotMatch(value,/NaN|undefined|Infinity/);
        segments++;
      }
    }
  };
  context.document={createDocumentFragment:()=>node, createElementNS:()=>node};
  view.editWires(node,{});
  view.draw(node,data,result,{link:result.links[0]?.id},id=>id);
  const boards=new Set(data.circuit.instances.filter(Board.socket).map(p=>p.id));
  const leads=result.links.filter(l=>l.kind==='wire' || l.kind==='jumper');
  const expected=leads.flatMap(l=>[l.a,l.b]).filter(([id])=>boards.has(id)).map(Board.key);
  assert.deepEqual(plugs,Array.from(expected));
  assert.deepEqual(links,new Set(result.links.filter(l=>l.kind!=='seat').map(l=>l.id)));
  assert.deepEqual(seats,new Set(result.links.filter(l=>l.kind==='seat').map(l=>l.id)));
  assert.deepEqual(pins,new Set(result.index.keys()));
  // Each segment has an outline, a colored line and a wider pointer target.
  assert.equal(segments,3*links.size);
  return plugs.length;
}
function checkWireMoves(P,view) {
  const d=P.prepare(Board.create(lib)), second=P.add(d,Board.board);
  d.circuit.states=['run','off'];
  const hole=no=>['breadboard',no], rail=[second,'L+1'];
  const id=P.connect(d,hole('A1'),hole('F1'),{state:'run',color:Board.colors[2]});
  const wire=P.connect(d,hole('A2'),hole('F2'),{kind:'wire',state:'off'});
  const span=P.connect(d,rail,[second,'L+2'],{kind:'rail'});
  const always=P.connect(d,hole('A3'),hole('F3'),{});
  const original=JSON.stringify(d);
  for (const board of d.circuit.instances.filter(Board.socket)) {
    for (const no of Object.keys(lib.definitions[Board.board].contacts)) {
      const ref=[board.id,no];
      assert.equal(Board.key(P.socketAt(d,P.absolute(d,ref))),Board.key(ref));
    }
  }
  assert.equal(P.socketAt(d,[340,230]),undefined);
  assert.throws(()=>P.rewire(d,span,'b',hole('A4')),/wire end/);
  assert.throws(()=>P.rewire(d,id,'a',hole('G1')),/metal clip/);
  assert.throws(()=>P.rewire(d,id,'a',hole('F1')),/different/);
  assert.throws(()=>P.rewire(d,id,'a',hole('A3')),/occupied/);
  assert.throws(()=>P.rewire(d,always,'a',hole('A2')),/occupied in off/);
  assert.equal(P.rewire(d,id,'b',hole('F1')),d.circuit);
  check({...d,circuit:P.rewire(d,wire,'b',hole('A1'))}); // mutually exclusive
  const demo=P.prepare(Board.create(lib,templates.get('electronics_arduino_nano_v3--motor_sg90')));
  assert.throws(()=>P.rewire(demo,'w1','b',hole('J5')),/wire end/);
  assert.throws(()=>P.rewire(demo,'w1','a',hole('G5')),/under a component/);
  assert.throws(()=>P.rewire(demo,P.seats(demo)[0].id,'b',hole('J5')),/wire end/);

  // Drive the actual SVG gesture including capture, pan/zoom conversion,
  // aborted drags, redraw during a drag and a final release without a move.
  const plugs=[], edits=[], taps=[];
  function node() {
    return {append(){},replaceChildren(){},remove(){},toggleAttribute(){},getBoundingClientRect:()=>({width:9.5}),
      setAttribute(k,v){this[k]=v;if (k==='data-plug') plugs.push(this);},
      removeAttribute(k){delete this[k];}};
  }
  const doc=Object.assign(new EventTarget(),{createElement:node,createDocumentFragment:node,createElementNS:node});
  Object.assign(context,{document:doc,window:new EventTarget(),AbortController,setTimeout:()=>0,clearTimeout(){}});
  const svg=Object.assign(new EventTarget(),node(),{
    parentElement:node(),focus(){},setPointerCapture(i){this.pointer=i;},hasPointerCapture(i){return this.pointer===i;},
    releasePointerCapture(){delete this.pointer;},getScreenCTM:()=>({inverse:()=>({})}),
    getBoundingClientRect:()=>({left:42,top:15,right:450,bottom:650}),
    createSVGPoint:()=>({matrixTransform(){return {x:(this.x-42)*2,y:(this.y-15)*2};}})
  });
  const point=ref=>{const [x,y]=P.absolute(d,ref);return {clientX:42+x/2,clientY:15+y/2,pointerId:7};};
  const fire=(type,ref)=>svg.dispatchEvent(Object.assign(new Event(type),point(ref)));
  const draw=mini=>{plugs.length=0;view.draw(svg,d,check(d)[0],{},String,mini);};
  view.editWires(svg,{apply:c=>edits.push(c),tap:(...args)=>taps.push(args)});
  draw(true);assert.equal(plugs.length,0);
  draw(false);assert.equal(plugs.length,4);
  function down(end) {
    const plug=plugs.find(n=>n['data-plug']===id && n['data-plug-end']===end);
    plug.onpointerdown({...point(d.circuit.links[0][end]),isPrimary:true,button:0,stopPropagation(){}});
  }
  down('a');fire('pointerup',hole('A1'));
  assert.deepEqual(taps,[[id,'breadboard/A1']]);
  for (const abort of ['pointercancel','lostpointercapture','Escape','redraw']) {
    down('b');fire('pointermove',rail);
    if (abort==='Escape') doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
    else if (abort==='redraw') draw(false);
    else fire(abort,rail);
    fire('pointerup',rail);
    assert.equal(svg.pointer,undefined);
  }
  down('a');fire('pointerup',hole('A3'));
  down('a');fire('pointermove',rail);fire('pointerup',hole('A1'));
  assert.equal(edits.length,0);
  down('a');fire('pointermove',hole('B1'));fire('pointerup',rail);
  down('b');fire('pointerup',hole('J7'));
  assert.equal(edits.length,2);
  for (const [i,replacement] of [{a:rail},{b:hole('J7')}].entries()) {
    const circuit=edits[i];
    assert.deepEqual(structuredClone(circuit.links[0]),{...d.circuit.links[0],...replacement});
    check({...d,circuit});
    P.validate({...d,circuit});
  }
  assert.equal(JSON.stringify(d),original);
  console.log('Verified wire-end dragging, clip and rail targets, multiple boards, state masks and cancellation.');
}
function checkBoards() {
  context.DeckBoard=Board;
  context.DeckCircuit=Circuit;
  run('lib/breadboard-parts');
  run('lib/placement');
  const P=vm.runInContext('DeckPlacement',context);
  run('lib/board-view');
  const view=vm.runInContext('DeckBoardView',context);
  for (const bundle of new Set(Object.values(lib.entries).map(item=>item.bundle))) run('circuits/'+bundle);
  assert.equal(templates.size,Object.keys(lib.entries).length);
  checkWireMoves(P,view);
  let states=0,removals=0,mounted=0,viaLeads=0,plugs=0;
  for (const [id,doc] of templates) {
    const original=JSON.stringify(doc);
    const data=Store.copy('circuits','Test circuit',Board.create(lib,doc));
    assert.equal(data.source,id);
    assert.equal(data.circuit.links.length,doc.links.length);
    for (const l of data.circuit.links) {
      for (const [part,pin] of [l.a,l.b]) {
        if (doc.instances.find(p=>p.id===part).definition==='power')
          assert.equal(data.layout.colors[Board.positionKey(l.id)],Board.colors[pin==='+'?1:5],id);
      }
    }
    assert.notEqual(data.circuit.scope,'assembly');
    const physical=P.prepare(data);
    P.validate(physical);
    const boards=new Set(physical.circuit.instances.filter(Board.socket).map(p=>p.id));
    if (P.seats(physical).length) mounted++;
    else if (physical.circuit.links.some(l=>boards.has(l.a[0]) || boards.has(l.b[0]))) viaLeads++;
    assert.equal(P.prepare(physical),physical);
    const originalParts=new Set(data.circuit.instances.filter(p=>!Board.socket(p)).map(p=>p.id));
    const wired=new Set(data.circuit.links.flatMap(l=>[l.a,l.b,l.through].filter(Boolean).map(Board.key)));
    const retain=k=>wired.has(k) || originalParts.has(k.split('/')[0]);
    const nets=r=>r.nets.map(net=>net.filter(retain).join(' ')).filter(Boolean).sort();
    const before=check(data);
    for (const [i,result] of check(physical).entries()) {
      assert.equal(result.diagnostics.length,0,id);
      assert.deepEqual(nets(result),nets(before[i]),id+' changed connections');
      assert.deepEqual(result.cables,before[i].cables);
      plugs+=checkDrawing(view,physical,result);
      states++;
    }
    const wire=doc.links.find(l=>l.kind==='wire');
    const clip=wire && Board.freeClips(data,lib)[0];
    if (clip) {
      const via=structuredClone(data);
      Board.route(via,lib,wire.id,clip[0]);
      assert.throws(()=>Board.route(via,lib,wire.id,clip[0]));
      for (const r of check(via)) {
        const joins=Board.active(wire,r.state);
        for (const pin of [wire.a,wire.b])
          assert.equal(r.index.get(Board.key(pin))===r.index.get(Board.key(clip[0])),joins);
        assert.equal(r.diagnostics.length,0,id);
      }
    }
    for (const p of doc.instances.filter(p=>!Board.socket(p))) {
      const edited=structuredClone(data);
      Board.remove(edited,p.id);
      check(edited);
      removals++;
    }
    assert.equal(JSON.stringify(doc),original);
  }
  console.log('Verified '+templates.size+' circuit templates, '+states+' state drawings, '+plugs+' movable wire ends and '+removals+' component removals.');
  console.log('Board usage · '+mounted+' templates with inserted parts, '+viaLeads+' routed by clip, '+
    (templates.size-mounted-viaLeads)+' external only.');
  for (const key of Object.keys(lib.definitions)) {
    const physical=P.prepare(Board.create(lib));
    const added=P.add(physical,key);
    const g=P.geometry(physical,physical.circuit.instances.find(p=>p.id===added));
    assert.equal(P.seats(physical,added).length,g.posts.length,key+' insertion');
    P.validate(physical);
    checkDrawing(view,physical,check(physical)[0]);
    const data=Board.create(lib);
    const id=Board.add(data,lib,key);
    assert.notEqual(Board.add(data,lib,key),id);
    check(data);
    Board.remove(data,id);
    check(data);
  }
  const regulator=P.prepare(Board.create(lib));
  const moduleId=P.add(regulator,'electronics_ams1117');
  const modulePart=regulator.circuit.instances.find(p=>p.id===moduleId);
  assert.equal(modulePart.parameters.outputV,3.3);
  assert.equal(P.seats(regulator,moduleId).length,3);
  for (const voltage of [1.2,1.5,1.8,2.5,3.3,5]) {
    modulePart.parameters.outputV=voltage;
    const saved=Store.copy('circuits','Fixed regulator',regulator);
    const reopened=P.prepare(JSON.parse(JSON.stringify(saved)));
    P.validate(reopened);
    assert.equal(reopened.circuit.instances.find(p=>p.id===moduleId).parameters.outputV,voltage);
    assert.equal(check(reopened)[0].diagnostics.length,0);
  }
  const blink=P.prepare(Board.create(lib,templates.get('electronics_arduino_nano_v3--electronics_mb102_breadboard')));
  const socket=no=>['breadboard',no];
  const seat=(d,id,no)=>Board.key(P.seats(d,id).find(l=>l.a[1]===no).b);
  assert.equal(seat(blink,'resistor','1'),'breadboard/B1');
  assert.equal(seat(blink,'led','anode'),'breadboard/C5');
  assert.equal(seat(blink,'controller','12'),'breadboard/H12');
  const wire=blink.circuit.links.find(l=>[l.a,l.b].some(r=>Board.key(r)==='breadboard/A1'));
  assert.ok([wire.a,wire.b].some(r=>Board.key(r)==='breadboard/I12'));
  assert.throws(()=>P.mount(blink,'led','breadboard','B1'));
  assert.throws(()=>P.mount(blink,'led','breadboard','C30'));
  assert.throws(()=>P.connect(blink,socket('E12'),socket('E25'),{}),/under/);
  assert.throws(()=>P.connect(blink,socket('A2'),socket('D2'),{}),/share/);
  const old=JSON.stringify(wire);
  P.move(blink,'led',blink.layout.positions['@led'].map((v,i)=>i?v:v-20));
  assert.equal(seat(blink,'led','anode'),'breadboard/C4');
  assert.equal(JSON.stringify(wire),old);
  assert.ok(check(blink)[0].diagnostics.length);
  assert.throws(()=>P.rotate(blink,'led'),/resistor/);
  P.mount(blink,'led','breadboard','C27');
  P.rotate(blink,'led');
  assert.equal(seat(blink,'led','anode'),'breadboard/C28');
  P.lift(blink,'led');
  assert.equal(P.seats(blink,'led').length,0);
  P.mount(blink,'led','breadboard','C5',0);
  assert.equal(check(blink)[0].diagnostics.length,0);
  P.move(blink,'breadboard',[45,50]);
  P.validate(blink);
  const extra=P.add(blink,Board.board);
  P.mount(blink,'led',extra,'A3');
  P.validate(blink);
  assert.equal(seat(blink,'led','anode'),extra+'/A3');
  assert.throws(()=>P.remove(blink,extra));
  const duo=Board.create(lib,templates.get('robot-duo'));
  const assembled=P.prepare(duo);
  assert.equal(P.seats(assembled).length,48);
  assert.equal(seat(assembled,'pico','1'),'breadboard/C1');
  assert.equal(seat(assembled,'pico','40'),'breadboard/H1');
  assert.equal(seat(assembled,'imu','1'),'breadboard/F29');
  const removed=P.seats(duo,'pico')[0];
  Board.eraseLink(duo,removed.id);
  const oldDrawing=JSON.stringify(duo);
  const recovered=P.prepare(duo);
  assert.equal(JSON.stringify(duo),oldDrawing);
  P.validate(recovered);
  const recoveredNets=check(recovered)[0].index;
  for (const l of P.seats(duo,'pico')) {
    assert.equal(recoveredNets.get(Board.key(l.a)),recoveredNets.get(Board.key(l.through)));
    assert.equal(recoveredNets.get(Board.key(l.a)),recoveredNets.get(Board.key(l.b)));
  }
  assert.notEqual(recoveredNets.get(Board.key(removed.a)),recoveredNets.get(Board.key(removed.b)));
  const handmade=P.prepare(Board.create(lib)), a=P.add(handmade,'led'), b=P.add(handmade,'resistor');
  P.mount(handmade,a,'breadboard','C5');
  P.mount(handmade,b,'breadboard','B1');
  const shared=check(handmade)[0];
  assert.equal(shared.index.get(a+'/anode'),shared.index.get(b+'/2'));
  assert.notEqual(shared.index.get(a+'/anode'),shared.index.get('breadboard/F5'));
  assert.ok(shared.links.every(l=>l.kind==='seat'));
  assert.throws(()=>P.connect(handmade,[a,'anode'],[b,'2'],{}),/share/);
  P.mount(handmade,a,'breadboard','C8');
  const jumper=P.connect(handmade,[a,'anode'],[b,'2'],{});
  const l=handmade.circuit.links.find(l=>l.id===jumper);
  assert.ok([l.a,l.b].every(r=>r[0]==='breadboard' && !P.covered(handmade,r)));
  const joined=check(handmade)[0].index;
  assert.equal(joined.get(a+'/anode'),joined.get(b+'/2'));
  assert.notEqual(joined.get(a+'/anode'),joined.get(b+'/1'));
  console.log('Verified complete seating, socket occupancy, movement, rotation, unplugging and clip wiring.');
  const data=Board.create(lib), board=data.circuit.instances[0], ref=no=>[board.id,no];
  const points=Object.keys(lib.definitions[Board.board].contacts).map(pin=>Board.point(board,pin,lib));
  assert.equal(new Set(points.map(pair=>pair.join(','))).size,400);
  assert.ok(points.every(([x,y])=>x>0 && y>0 && x<680 && y<460));
  assert.throws(()=>Board.remove(data,board.id));
  const net=no=>check(data)[0].index.get(Board.key(ref(no)));
  assert.equal(net('A1'),net('E1'));
  assert.notEqual(net('A1'),net('F1'));
  assert.notEqual(net('L+1'),net('L+2'));
  assert.throws(()=>Board.connect(data,lib,ref('L+1'),ref('L-1'),{kind:'rail'}));
  Board.connect(data,lib,ref('L+1'),ref('L+2'),{kind:'rail'});
  assert.equal(net('L+1'),net('L+2'));
  const link=Board.connect(data,lib,ref('E1'),ref('F1'),{color:Board.colors[1]});
  assert.equal(net('A1'),net('J1'));
  assert.throws(()=>Board.connect(data,lib,ref('F1'),ref('E1')));
  const occupied=structuredClone(data);
  Board.connect(occupied,lib,ref('F1'),ref('E2'));
  assert.throws(()=>check(occupied),/Occupied contact/);
  Board.eraseLink(data,link);
  assert.notEqual(net('A1'),net('J1'));
  assert.equal(Object.keys(data.layout.colors).length,0);
  const controller=Object.keys(lib.definitions).find(key=>lib.definitions[key].routes?.v);
  const id=Board.add(data,lib,controller), {v,g}=lib.definitions[controller].routes;
  data.circuit.states.push('second');
  Board.connect(data,lib,[id,v],[id,g],{state:'second'});
  const [first,second]=check(data);
  assert.equal(first.diagnostics.length,0);
  assert.ok(second.diagnostics.some(d=>d.rule==='grounded-rail'));
  console.log('Verified '+Object.keys(lib.definitions).length+' definitions, 400 holes, net separation, occupancy and state-specific warnings.');
}

async function exerciseStore() {
  // Runs in a fresh test database in the browser or a Node IndexedDB test double.
  const vfs=await VirtualFileSystem.open({databaseName:'design-tests-'+crypto.randomUUID()});
  const expect=(value,message)=>{ if (!value) throw Error(message); };
  try {
    const store=DeckDesignStore.open(vfs,'circuits',data=>DeckBoard.check(data,DeckCircuitCatalog,DeckCircuit));
    expect((await store.list()).entries.length===0,'Gallery should be empty');
    const original=await store.create('New',DeckBoard.create(DeckCircuitCatalog));
    const id=original.data.id;
    const stale=await store.read(id), notices=[];
    const one=store.session(original,status=>notices.push(status));
    const two=store.session(stale,status=>notices.push(status));
    for (let i=1;i<=8;i++) {
      const current=structuredClone(one.data);
      current.layout.positions['@breadboard'][0]=i;
      one.save(current);
    }
    expect(await one.flush() && !one.dirty,'Save queue');
    const updated=await store.read(id);
    expect(updated.data.layout.positions['@breadboard'][0]===8,'Latest edit should win');
    two.save({...two.data,name:'Other edit'});
    expect(!await two.flush() && two.dirty && notices.at(-1).includes('changed elsewhere'),'Stale write');
    let rejected=false;
    try { await store.remove(stale); } catch (e) { rejected=e.code==='ESTALE'; }
    expect(rejected,'Stale delete');
    rejected=false;
    try { await store.update(stale,stale.data); } catch (e) { rejected=e.code==='ESTALE'; }
    expect(rejected,'Stale wiring edit');
    const copy=await two.copy('Recovered');
    expect(copy.data.id!==id && copy.data.layout.positions['@breadboard'][0]===0,'Independent copy');
    const renamed=await store.rename(updated,'Test µ');
    expect((await store.read(id)).data.name==='Test µ','Rename');
    await vfs.fileSystem.write('/user_circuits/broken.json','{');
    const list=await store.list();
    expect(list.entries.length===2 && list.errors.length===1,'Ignore corrupt document');
    await store.remove(renamed);
    expect((await store.list()).entries[0].data.id===copy.data.id,'Delete only the selected entry');
    expect(!(await vfs.ls('/user_models/')).length,'Gallery isolation');
  } finally { vfs.close(); }
}

async function browserChecks() {
  const {pathToFileURL}=require('node:url');
  const {chromium}=require('playwright-core');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:940}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const url=name=>pathToFileURL(path.join(docs,name+'.html')).href;
    const find=selector=>page.locator(selector);
    const click=selector=>find(selector).click();
    async function checkGallery(kind) {
      await find('#add-design').waitFor();
      await page.keyboard.press('/');
      assert.ok(await find('#query').evaluate(node=>node===document.activeElement));
      for (const width of [320,375,680,800,801,1024,1060,1280,1440]) {
        await page.setViewportSize({width,height:940});
        const layout=await page.evaluate(()=>{
          const box=selector=>document.querySelector(selector).getBoundingClientRect();
          const heading=box('#page-title'),count=box('#count'),search=box('#gallery .search');
          const intro=box('#gallery .library-intro'),sort=box('#sort-designs');
          return {
            fits:document.documentElement.scrollWidth<=innerWidth && box('#query').width>=120,
            aligned:innerWidth<=800 ? search.top>=intro.bottom+10 :
              search.left>=count.right+18 && Math.abs(heading.y+heading.height/2-search.y-search.height/2)<1,
            examples:document.querySelector('#try-board') ?
              ['#try-board','#try-breadboard','#try-motion'].every(selector=>
                box(selector).top>=Math.max(search.bottom,sort.bottom,intro.bottom)+10) : null
          };
        });
        assert.deepEqual(layout,{fits:true,aligned:true,examples:kind==='circuits'?true:null},kind+' header at '+width);
      }
      await page.setViewportSize({width:1280,height:940});
    }
    const create=async()=>{
      await click('#new-design [type=submit]');
      await page.waitForURL(/\.html\?edit=design-/);
    };
    await page.goto(url('user_circuits'));
    await checkGallery('circuits');
    await page.evaluate(exerciseStore);
    await click('#try-motion');
    await create();
    await find('#sim-run').waitFor();
    const waitForText=(selector,expected)=>page.waitForFunction(([selector,text])=>
      document.querySelector(selector)?.textContent.includes(text),[selector,expected]);
    await click('#sim-step');
    await waitForText('#sim-serial','Ready');
    await click('#sim-trigger');
    await waitForText('#sim-d9','High');
    await click('#sim-step');
    await waitForText('#sim-serial','Motion');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    const trace=await find('#sim-serial').textContent();
    await click('#sim-replay');
    await waitForText('#sim-serial','Motion');
    assert.equal(await find('#sim-serial').textContent(),trace);
    await find('#sim-break').check();
    await click('#sim-run');
    await click('#sim-trigger');
    await waitForText('#sim-out','High');
    assert.equal(await find('#sim-d9').textContent(),'Floating');
    assert.ok(!(await find('#sim-serial').textContent()).includes('Motion'));
    await click('#sim-stop');
    await page.reload();
    await find('#sim-run').waitFor();
    assert.equal(await find('#sim-break').isChecked(),false);
    assert.equal(await find('#sim-state').textContent(),'Idle');
    for (const width of [375,1024,1440]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
        document.querySelector('#simulate').scrollWidth<=document.querySelector('#simulate').clientWidth+1),
        'Simulator layout at '+width);
    }
    await click('#circuit-done');
    await find('#add-design').waitFor();
    for (const [group,device] of [['Raspberry Pi 4B','electronics_ads1115'],
        ['Raspberry Pi 4B · Connection tests','display_raspberry_pi_touch_2_5inch']]) {
      await find('#try-board').selectOption(group);
      await find('#try-breadboard').selectOption('electronics_raspberry_pi_4b--'+device);
      await create();
      await click('#sim-step');
      if (device==='electronics_ads1115') {
        await waitForText('#sim-instrument-values','13200 counts');
        await waitForText('#sim-serial','A0 V');
      } else {
        await waitForText('#sim-instrument-values','DSI');
        assert.ok(await find('#sim-files').isHidden());
        await find('#sim-pattern').press('ArrowRight');
        await waitForText('#sim-instrument-values','55%, 50%');
      }
      await click('#sim-stop');
      await waitForText('#sim-state','Stopped');
      // Exercise VFS and the editor's restore gate with and without a power model.
      await click('#sim-save');
      await find('#sim-restore').waitFor();
      await page.reload();
      await click('#sim-restore');
      await waitForText('#sim-state','Stopped');
      await waitForText('#sim-instrument-values',device==='electronics_ads1115'?'13200 counts':'55%, 50%');
      await click('#circuit-done');
      await find('#add-design').waitFor();
    }
    await find('#try-board').selectOption('');
    for (const type of ['electronics_mb102_breadboard','display_max7219_8x8','display_max7219_8x8--chain']) {
      await find('#try-breadboard').selectOption('electronics_arduino_nano_v3--'+type);
      await create();
      await find('#sim-run').waitFor();
      const led=type.startsWith('electronics_');
      if (led) {
        await click('#sim-step');
        await waitForText('#sim-readings','2.97 mA');
        await find('#sim-probe').selectOption('breadboard/C5');
        await waitForText('#sim-d9','2.03 V');
        await find('#circuit-board .sim-bulb[data-lit=true]').waitFor();
        await click('#sim-stop');
      } else {
        await click('#sim-run');
      }
      await waitForText('#sim-state','Stopped');
      const count=type.endsWith('--chain')?32:16;
      if (!led) assert.equal(await find('#sim-displays circle[data-lit=true]').count(),count);
      await click('#sim-save');
      await find('#sim-restore').waitFor();
      await page.reload();
      await click('#sim-restore');
      await waitForText('#sim-state','Stopped');
      if (led) await waitForText('#sim-readings','2.97 mA');
      else assert.equal(await find('#sim-displays circle[data-lit=true]').count(),count);
      await find('#sim-break').check();
      await click('#sim-step');
      await waitForText('#sim-state','Paused');
      if (led) await waitForText('#sim-readings','Off');
      else assert.equal(await find('#sim-displays circle[data-lit=true]').count(),0);
      await click('#circuit-done');
    }
    await find('#try-breadboard').selectOption('chick');
    await create();
    await click('#sim-run');
    await waitForText('#sim-mobile-hops','3');
    await waitForText('#sim-mobile .mobile-warning','compression');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#sim-mobile summary');
    await find('#sim-mobile-enabled').uncheck();
    await click('#sim-mobile-apply');
    await waitForText('#sim-mobile-status','On stand');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-power-pixels');
    await create();
    await click('#sim-run');
    await waitForText('#sim-power-warning','exceeded 200 mA');
    await waitForText('#sim-power-max','300.93 mA');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await find('#sim-power-feed').selectOption('controller-usb');
    await waitForText('#sim-power-max','12.43 mA');
    await find('#sim-power-feed').selectOption('power');
    await click('#sim-power-body details summary');
    await find('#sim-power-limitMa').fill('150');
    await find('#sim-power-full').fill('45');
    await find('#sim-power-measured').check();
    await click('#sim-power-apply');
    await click('#sim-run');
    await waitForText('#sim-power-warning','exceeded 150 mA');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-servo-sag');
    await create();
    await find('#sim-power-feed').selectOption('power');
    await click('#sim-power-body details summary');
    assert.equal(await find('#sim-power-feedback').isChecked(),true);
    await find('#sim-power-cutoffV').fill('4');
    await click('#sim-power-apply');
    await click('#sim-run');
    await waitForText('#sim-state','Power stop');
    await waitForText('#sim-power-warning','Undervoltage');
    await waitForText('#sim-power-minimum','3.897 V');
    await click('#sim-replay');
    await waitForText('#sim-power-warning','Undervoltage');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-lux-raspberry_pi_pico2');
    await create();
    await click('#sim-run');
    await waitForText('#sim-displays .sim-face','500');
    await find('#sim-world-lux').evaluate(el=>{
      el.value='4500';
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await waitForText('#sim-displays .sim-face','4500');
    await waitForText('#circuit-board .sim-face','4500');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#sim-displays summary');
    await waitForText('#sim-displays pre','0x3E W ACK');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('electronics_heltec_wifi_lora_32_v4--electronics_433mhz_receiver');
    await create();
    await click('#sim-run');
    await waitForText('#sim-serial','Received 0xD2A5');
    await find('#sim-displays input').fill('1234');
    await click('#sim-displays button');
    await waitForText('#sim-serial','Received 0x1234');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#sim-save');
    await find('#sim-restore').waitFor();
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-state','Stopped');
    await waitForText('#sim-serial','Received 0x1234');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-serial-servo');
    await create();
    await waitForText('#sim-title','D1 Mini');
    await click('#sim-run');
    await waitForText('#sim-serial','Send L, C or R');
    await find('#sim-serial-input').fill('R');
    await click('#sim-serial-send');
    await waitForText('#sim-serial','Command (us) 1750');
    await find('#sim-serial-input').fill('L');
    await find('#sim-serial-input').press('Enter');
    await waitForText('#sim-serial','Command (us) 1250');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-rover-mini');
    await create();
    await find('#sim-dc').waitFor();
    assert.equal(await find('#sim-dc-channels button').count(),4);
    await click('#sim-run');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#sim-dc-travel').textContent)>25);
    await find('#sim-dc-lock').selectOption('front-left-motor');
    await waitForText('#sim-dc-channels','Stalled');
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    const heading=await find('#sim-dc-speed').textContent();
    await click('#sim-save');
    await find('#sim-restore').waitFor();
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-state','Stopped');
    assert.equal(await find('#sim-dc-speed').textContent(),heading);
    assert.equal(await find('#sim-dc-lock').inputValue(),'front-left-motor');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-pico-obstacle');
    await create();
    await click('#sim-run');
    await waitForText('#sim-world-readings strong','500 mm');
    await find('#sim-world-distance').evaluate(el=>{
      el.value='160';
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await waitForText('#sim-world-readings strong','160 mm');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#sim-shaft-angle').textContent)>15);
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#sim-save');
    await find('#sim-restore').waitFor();
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-state','Stopped');
    await waitForText('#sim-world-readings strong','160 mm');
    await click('#sim-reset');
    await click('#sim-terrain > summary');
    await find('#sim-terrain-layout').selectOption('course');
    await find('#sim-world-objects [data-object="1"]').waitFor();
    assert.equal(await find('#sim-world-objects g').count(),3);
    await find('#sim-terrain-x').fill('45');
    await find('#sim-terrain-x').press('Tab');
    await click('#circuit-done');
    await find('#list .circuit-preview').first().click();
    await click('#sim-terrain > summary');
    assert.equal(await find('#sim-terrain-x').inputValue(),'45');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-pan-tilt');
    await create();
    await click('#sim-run');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#sim-clock').textContent)>.42);
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await click('#sim-observations > summary');
    await find('#sim-channel').selectOption('pan/angle');
    assert.match(await find('#sim-channel-value').textContent(),/°$/);
    assert.match(await find('#sim-channel-line').getAttribute('d'),/^M.*L/);
    assert.match(await find('#sim-channel-range').textContent(),/Min .*Max /);
    const csv=page.waitForEvent('download');
    await click('#sim-channel-export');
    const download=await csv;
    assert.equal(download.suggestedFilename(),'simulation-pan-angle.csv');
    assert.match(fs.readFileSync(await download.path(),'utf8'),/^ms,value\n\d+,-?\d/);
    await click('#sim-observations > summary');
    await click('#sim-study > summary');
    await click('#study-trials + details summary');
    await find('#study-name').fill('Synthetic fixture');
    await find('#study-notes').fill('Automated UI test');
    await find('#study-feed').selectOption('power');
    await find('#study-volts').fill('4.8');
    await find('#study-tolerance').fill('0.2');
    await find('#study-samples').fill('200,17.71\n400,17.7');
    await click('#study-save');
    await waitForText('#study-status','Saved Synthetic fixture');
    await find('#study-a-min').fill('1400');
    await find('#study-a-max').fill('1600');
    await click('#study-run');
    await waitForText('#study-result','1500 → 1550');
    assert.equal(await find('#sim-drive-centerUs').inputValue(),'1500');
    await click('#study-apply');
    await waitForText('#study-status','Applied');
    await waitForText('#sim-state','Stopped');
    assert.equal(await find('#sim-drive-centerUs').inputValue(),'1550');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-twin-gripper');
    await create();
    await click('#sim-calibration summary');
    await find('#sim-drive-gain').fill('0');
    await click('#sim-apply-drive');
    await waitForText('#sim-drive-error','µs');
    await find('#sim-drive-gain').fill('10');
    await find('#sim-drive-lossPct').fill('25');
    await click('#sim-apply-drive');
    await find('#sim-servos button').nth(1).click();
    assert.equal(await find('#sim-drive-lossPct').inputValue(),'0');
    await find('#sim-servos button').first().click();
    await click('#sim-run');
    await waitForText('#sim-target-angle','12.5°');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#sim-shaft-angle').textContent)>5);
    assert.ok(await find('#sim-drive-gain').isDisabled());
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    const plot=await find('#sim-shaft-trace').getAttribute('d');
    assert.ok(plot.includes('L'));
    await click('#sim-save');
    await find('#sim-restore').waitFor();
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-state','Stopped');
    assert.equal(await find('#sim-shaft-trace').getAttribute('d'),plot);
    await click('#sim-calibration summary');
    assert.equal(await find('#sim-drive-lossPct').inputValue(),'25');
    await click('#sim-reset-drive');
    await find('#sim-restore').waitFor({state:'hidden'});
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('robot-duo');
    await create();
    await find('#sim-run').waitFor();
    await waitForText('#sim-phase','Ready');
    await waitForText('#sim-coverage','MicroPython');
    assert.equal(await find('#sim-servos button').count(),6);
    await click('#sim-step');
    await waitForText('#sim-state','Paused');
    await waitForText('#sim-phase','Calibration');
    await click('#sim-run');
    await waitForText('#sim-phase','Feedback');
    await waitForText('#sim-pwm','6 PWM on');
    await find('#sim-roll').press('Home');
    await waitForText('#sim-reason','Tilt or rate limit');
    await waitForText('#sim-pwm','6 released');
    const shutdown=await find('#sim-serial').textContent();
    await click('#sim-save');
    await find('#sim-restore').waitFor();
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-phase','Shutdown');
    assert.equal(await find('#sim-serial').textContent(),shutdown);
    await find('#sim-failure').selectOption('sda');
    await click('#sim-run');
    await waitForText('#sim-phase','Startup failed');
    await waitForText('#sim-pwm','PWM off');
    await waitForText('#sim-reason','No reply');
    await find('#sim-break').uncheck();
    await find('#sim-mechanics').check();
    await find('#leg-stage').waitFor();
    await find('#sim-leg-side').selectOption('right');
    await waitForText('#leg-title','Right leg');
    await find('#leg-payloadG').fill('-1');
    await find('#leg-payloadG').press('Tab');
    await waitForText('#sim-leg-error','Kept 25');
    await find('#leg-payloadG').fill('65');
    await find('#leg-payloadG').press('Tab');
    await waitForText('#sim-leg-mass','65 g of ankle load');
    if (await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))) {
      await find('#leg-scene canvas').waitFor();
      await click('#leg-explode');
      await waitForText('#leg-explode','Assemble');
      await click('#leg-explode');
    } else {
      await find('#leg-projection').waitFor();
      assert.ok(await find('#leg-projection path').count()>=10);
    }
    await click('#sim-run');
    await waitForText('#sim-phase','Feedback');
    await click('#leg-wire');
    await find('#leg-stage').waitFor({state:'hidden'});
    await click('#sim-leg-show');
    await waitForText('#sim-phase','Complete');
    await waitForText('#sim-clock','5.763 s');
    assert.ok(parseFloat(await find('#leg-peak').textContent())>0);
    const legTrace=await find('#leg-angle').getAttribute('d');
    assert.ok(legTrace.length>300);
    await click('#sim-save');
    await page.waitForFunction(()=>!document.querySelector('#sim-save').disabled);
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-phase','Complete');
    assert.equal(await find('#leg-angle').getAttribute('d'),legTrace);
    assert.equal(await find('#leg-payloadG').inputValue(),'65');
    await find('#sim-robot').check();
    assert.ok(!await find('#sim-mechanics').isChecked());
    await waitForText('#leg-title','Spring support');
    assert.equal(await find('#leg-joints tr:visible').count(),6);
    assert.ok(!await find('#sim-roll').isVisible());
    await click('#sim-run');
    await waitForText('#sim-phase','Feedback');
    await click('#sim-push-left');
    await waitForText('#sim-phase','Complete');
    await waitForText('#sim-clock','6.363 s');
    assert.equal((await find('#sim-raw').innerText()).trim().split(/\s+/).length,14);
    assert.ok(await find('#sim-export-trace').isEnabled());
    const robotTrace=await find('#leg-angle').getAttribute('d');
    await click('#sim-save');
    await page.waitForFunction(()=>!document.querySelector('#sim-save').disabled);
    await page.reload();
    await click('#sim-restore');
    await waitForText('#sim-phase','Complete');
    assert.equal(await find('#leg-angle').getAttribute('d'),robotTrace);
    await find('#sim-control').selectOption('recorded');
    assert.ok(await find('#sim-scale').isDisabled());
    await find('#sim-control').selectOption('live');
    await find('#sim-suspension').selectOption('free');
    await find('#leg-pushN').fill('2');
    await find('#leg-pushN').press('Tab');
    await click('#sim-run');
    await waitForText('#sim-phase','Shutdown');
    await waitForText('#leg-state','Fallen');
    await click('#circuit-done');
    for (const stride of [true,false]) {
      await find('#try-breadboard').selectOption(stride?'robot-stride':'electronics_arduino_nano_v3--electronics_mpu6050_gy521_compact');
      await create();
      await find('#sim-run').waitFor();
      await waitForText('#sim-coverage','WebAssembly');
      await click('#sim-step');
      await waitForText('#sim-state','Paused');
      if (stride) {
        assert.equal(await find('#sim-servos button').count(),8);
        assert.equal(await find('#sim-joint-values strong').count(),8);
        assert.equal(await find('#circuit-board .sim-gauge').count(),8);
        await click('#sim-four');
        await click('#sim-run');
        await waitForText('#sim-mobile-status','Grounded');
        await waitForText('#sim-period','range');
        await waitForText('#sim-servos','D9 · 1');
      } else {
        await find('#sim-x').press('Home');
        await click('#sim-run');
        await waitForText('#sim-serial','-250.00 0.00 0.00');
        await waitForText('#sim-bus','repeated START');
      }
      await click('#sim-stop');
      await waitForText('#sim-state','Stopped');
      const output=stride?'#sim-period':'#sim-serial';
      const expected=await find(output).textContent();
      await click('#sim-save');
      await find('#sim-restore').waitFor();
      await page.reload();
      await click('#sim-restore');
      await waitForText('#sim-state','Stopped');
      assert.equal(await find(output).textContent(),expected);
      await find('#sim-failure').selectOption(stride?'front-left-hip':'address');
      await click('#sim-step');
      await waitForText(stride?'#sim-period':'#sim-bus',stride?'No Nano output':'NACK');
      await click('#circuit-done');
    }
    await click('#add-design');
    await create();
    await find('#circuit-board').waitFor();
    assert.equal(await find('[data-end]').count(),400);
    await click('[data-tab=simulate]');
    await click('#sim-step');
    await waitForText('#sim-out','5.00 V');
    await click('#sim-release');
    await waitForText('#sim-out','Floating');
    await click('[data-tab=components]');
    await find('#part-group').selectOption('Controllers');
    const components=find('#electronics [data-definition]');
    assert.equal(await components.count(),13);
    await find('#find-parts').fill('.py');
    assert.equal(await components.count(),6);
    await find('#find-parts').fill('.ino');
    assert.equal(await components.count(),7);
    await find('#find-parts').fill('');
    await find('#part-group').selectOption('Breadboard parts');
    await click('#electronics [data-definition=electronics_raspberry_pi_pico2]');
    await waitForText('#component-detail','MicroPython · Pico 2 · .py');
    const pico='[data-end="raspberry_pi_pico2/1"]';
    await find(pico).hover();
    assert.equal(await find('[data-hover]').count(),6);
    await click(pico);
    await click('[data-end="breadboard/A30"]');
    assert.match(await find('[data-link] title').textContent(),/breadboard\/B1 ↔ breadboard\/A30/);
    await find('[data-socket="breadboard/A30"]').dragTo(find('[data-end="breadboard/A28"]'));
    await find('[data-socket="breadboard/A28"]').waitFor();
    await click('#undo');
    await find('[data-socket="breadboard/A30"]').waitFor();
    await click('#undo');
    await click('[data-tab=wires]');
    assert.equal(await find('[data-seat]').count(),40);
    await click('#show-clips');
    assert.ok(await find('#circuit-board[data-clips]').count());
    for (const pin of ['E30','F30']) {
      await find('#from-part').selectOption('breadboard');
      await find('#from-pin').selectOption(pin);
      await click('#pick-pin');
    }
    assert.equal(await find('[data-link]').count(),1);
    await click('#undo');
    assert.equal(await find('[data-link]').count(),0);
    await click('#redo');
    await click('#circuit-done');
    await find('#list article').waitFor();
    await find('.design-actions button:first-of-type').first().click();
    await create();
    await find('[data-link]').waitFor();
    await click('#circuit-done');
    await click('#add-design');
    await click('#new-design .design-tabs button:nth-child(2)');
    await find('.source-filters input').fill('max7219');
    await find('.sources [data-source]').first().click();
    await create();
    await find('#source-guide').waitFor();
    await find('#links button').first().waitFor({state:'attached'});
    await click('[data-tab=wires]');
    await find('#links button').first().click();
    const before=await find('[data-link]').count();
    await page.getByRole('button',{name:'Route via breadboard'}).click();
    assert.equal(await find('[data-link]').count(),before+1);
    await click('#undo');
    assert.ok(await find('[data-link]').count()>1);
    for (const width of [375,1024,1440]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Circuit layout at '+width);
    }
    await page.goto(url('user_models'));
    await checkGallery('models');
    await click('#add-design');
    await click('#new-design .design-tabs button:nth-child(2)');
    await click('.sources [data-source=cube]');
    await create();
    const instances=find('.edit-tools .instance option');
    await instances.first().waitFor({state:'attached'});
    const count=await instances.count();
    assert.equal(await find('#detail .object-back').innerText(),'← My Models');
    assert.ok(await find('#detail .object-status').isVisible());
    await click('#detail .object-fullscreen');
    await click('.edit-tools [data-action=browse]');
    await find('#picker[open]').waitFor();
    await page.keyboard.press('Escape');
    await find('#picker').waitFor({state:'hidden'});
    assert.ok(await find('header').isHidden());
    await page.keyboard.press('Escape');
    assert.ok(await find('header').isVisible());
    await click('.edit-tools [data-action=duplicate]');
    assert.equal(await instances.count(),count+1);
    await click('.edit-tools [data-action=done]');
    await click('#list article .edit-model');
    await instances.first().waitFor({state:'attached'});
    assert.equal(await instances.count(),count+1);
    await click('.edit-tools [data-action=done]');
    await click('#add-design');
    await click('#new-design .design-tabs button:nth-child(2)');
    await click('.sources [data-source=robot-pan-tilt]');
    await create();
    await instances.first().waitFor({state:'attached'});
    await click('.edit-tools [data-action=done]');
    await page.getByRole('button',{name:'Simulate',exact:true}).first().click();
    await find('#new-design[open]').waitFor();
    await create();
    await click('#sim-assembly > summary');
    await waitForText('#sim-model-balance','Center of mass');
    await find('#sim-child').selectOption('deck');
    await find('#sim-min').fill('-5');
    await find('#sim-max').fill('6');
    await click('#sim-apply-joint');
    await click('#circuit-done');
    await find('#add-design').waitFor();
    await page.goto(url('user_models'));
    await click('#add-design');
    await click('#new-design [type=submit]');
    await find('#picker .insert-item').first().click();
    await find('.edit-tools').waitFor();
    assert.equal(await instances.count(),1);
    assert.deepEqual(errors,[]);
    console.log('Verified offline editing and persistence in Chrome.');
  } finally { await browser.close(); }
}

async function main() {
  checkModels();
  checkBoards();
  if (typeof indexedDB!=='undefined') {
    require('../docs/lib/workspace/vfs.js');
    Object.assign(globalThis,{DeckCircuitCatalog:lib,DeckBoard:Board,DeckCircuit:Circuit,DeckDesignStore:Store});
    await exerciseStore();
    console.log('Verified VFS save ordering, stale writes and deletes, recovery, rename and isolation.');
  }
  if (process.argv.includes('--browser')) await browserChecks();
}
main().catch(error=>{console.error(error);process.exitCode=1;});
