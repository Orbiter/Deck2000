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
  const links=new Set(), pins=new Set();
  let segments=0;
  const node={
    append(){}, replaceChildren(){},
    setAttribute(name,value) {
      if (name==='data-link') links.add(value);
      if (name==='data-end') pins.add(value);
      if (name==='d') {
        assert.match(value,/^M[-0-9.e+]+ [-0-9.e+]+/);
        assert.doesNotMatch(value,/NaN|undefined|Infinity/);
        segments++;
      }
    }
  };
  context.document={createDocumentFragment:()=>node, createElementNS:()=>node};
  view.draw(node,data,result,{link:result.links[0]?.id},id=>id);
  assert.deepEqual(links,new Set(result.links.map(l=>l.id)));
  assert.deepEqual(pins,new Set(result.index.keys()));
  // Each segment has an outline, a colored line and a wider pointer target.
  assert.equal(segments,3*result.links.reduce((count,l)=>count+(l.through?2:1),0));
}
function checkBoards() {
  context.DeckBoard=Board;
  run('lib/board-view');
  const view=vm.runInContext('DeckBoardView',context);
  for (const bundle of new Set(Object.values(lib.entries).map(item=>item.bundle))) run('circuits/'+bundle);
  assert.equal(templates.size,Object.keys(lib.entries).length);
  let states=0,removals=0;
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
    for (const result of check(data)) {
      assert.equal(result.diagnostics.length,0,id);
      checkDrawing(view,data,result);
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
  console.log('Verified '+templates.size+' circuit templates, '+states+' state drawings and '+removals+' component removals.');
  for (const key of Object.keys(lib.definitions)) {
    const data=Board.create(lib);
    const id=Board.add(data,lib,key);
    assert.notEqual(Board.add(data,lib,key),id);
    check(data);
    Board.remove(data,id);
    check(data);
  }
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
    const create=async()=>{
      await click('#new-design [type=submit]');
      await page.waitForURL(/\.html\?edit=design-/);
    };
    await page.goto(url('user_circuits'));
    await find('#add-design').waitFor();
    await page.evaluate(exerciseStore);
    await click('#add-design');
    await create();
    await find('#circuit-board').waitFor();
    assert.equal(await find('[data-end]').count(),400);
    await click('#electronics [data-definition=electronics_raspberry_pi_pico2]');
    await click('[data-tab=wires]');
    for (const pin of ['E1','F1']) {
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
    await click('.design-actions button:first-of-type');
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
    await click('#add-design');
    await click('#new-design .design-tabs button:nth-child(2)');
    await click('.sources [data-source=cube]');
    await create();
    const instances=find('.edit-tools .instance option');
    await instances.first().waitFor({state:'attached'});
    const count=await instances.count();
    await click('.edit-tools [data-action=duplicate]');
    assert.equal(await instances.count(),count+1);
    await click('.edit-tools [data-action=done]');
    await click('#list article .edit-model');
    await instances.first().waitFor({state:'attached'});
    assert.equal(await instances.count(),count+1);
    await click('.edit-tools [data-action=done]');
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
