'use strict';

// Exercise the same offline catalogs and mutation paths as My Designs.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const Store = require('../docs/lib/design-store.js');
const Board = require('../docs/lib/board.js');
const Circuit = require('../docs/lib/circuit.js');
const generators = require('../docs/lib/component-generators.js');
const docs = path.join(__dirname,'../docs');
const context = vm.createContext({console,structuredClone,URL});
function run(script) {
  const filename = path.join(docs,script+'.js');
  vm.runInContext(fs.readFileSync(filename,'utf8'),context,{filename});
}
for (const name of ['lib/three.min','lib/assembly','lib/mechanics','lib/pages','parts/catalog','components/catalog',
  'models/catalog','lib/catalog','lib/edit-history','lib/model-session','lib/model-drafts','circuits/catalog']) run(name);
const {Catalog,Drafts,catalogs,lib,templates} = vm.runInContext(
  '({Catalog:DeckCatalog,Drafts:DeckModelDrafts,lib:DeckCircuitCatalog,templates:DeckCircuitDocuments,'+
  'catalogs:DeckCatalog.create({files:partCatalog,descriptions:partDescriptions,assemblies:modelCatalog,'+
  'mechanics:mechanicsCatalog,variants:variantCatalog,references:helperCatalog,'+
  'wiring:{profile:id=>DeckPages.entries[id]?.wiring},previews:DeckPages.previews})})',context);
const socketBoard=p=>Board.isBoard(lib,p);
const check = data=>Board.check(data,lib,Circuit);
const validate = Catalog.validatePersonalModel;
function checkModels() {
  const registry=generators.catalog(catalogs);
  for (const {key,param,entries} of Object.values(catalogs)) for (const item of entries) {
    const def=registry.describe(item.id),variant=registry.resolve(item.id);
    assert.equal(def.section,key);
    assert.equal(def.generator.type,'fixed');
    assert.equal(variant.reference,param);
    assert.equal(variant.component,item.id);
    assert.deepEqual(variant.parameters,{});
  }
  const boards=catalogs.electronics.entries.filter(item=>item.group==='pcb');
  assert.equal(boards.length,4);
  for (const {id,files,fitSample} of boards) {
    assert.equal(registry.resolve(id).reference,'helper');
    assert.ok(files.obj.showFinish && fs.existsSync(path.join(docs,fitSample)));
    const saved=Store.copy('models','PCB fixture',Catalog.firstComponent('part',id));
    const instance=saved.model.instances[0];
    instance.id='board';
    instance.position=[1,2,3];
    validate(saved);
    assert.deepEqual(instance,{id:'board',helper:id,position:[1,2,3],rotation:[0,0,0]});
    const layout=Catalog.personalModel(saved.model);
    assert.equal(layout.files.json.layers[0].encoded,files.obj.encoded);
    assert.equal(layout.bill.helpers[0].id,id);
    assert.equal(layout.bill.parts.length,0);
  }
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
      assert.notEqual(Drafts.draftFor(build.assembly),Drafts.draftFor(source.blank.assembly));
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
    const draft=Drafts.draftFor(item.assembly), x=draft.selected.position[0];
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
      const {reference,component}=registry.resolve(item.id);
      const first=Store.copy('models','Single component',Catalog.firstComponent(reference,component));
      validate(first);
      assert.ok(Catalog.personalModel(first.model).files.json.layers.every(l=>l.encoded),item.id);
      first.model.instances[0].position[2]=Infinity;
      assert.throws(()=>validate(first));
      total++;
    }
  }
  console.log('Verified '+catalogs.models.entries.length+' models, undo/redo and '+total+' initial component choices.');
}

function checkModelHistory() {
  const {assembly}=catalogs.models.entries.find(item=>item.id==='robot-duo');
  const saved=[];
  let reject=false;
  const testAssembly={...assembly,draftId:'history-test',persistence:{
    save(model) {
      if (reject) throw Error('Rejected model');
      saved.push(structuredClone(model));
    }
  }};
  const draft=Drafts.draftFor(testAssembly);
  const original=structuredClone(draft.data);
  const ids=['hips','expansion'];
  draft.selectMany(ids);
  assert.equal(draft.canUndo,false);
  draft.duplicate();
  const copies=[...draft.selection],duplicate=structuredClone(draft.data);
  assert.equal(copies.length,2);
  assert.equal(duplicate.instances.length,original.instances.length+2);
  assert.equal(duplicate.mechanics.joints.length,original.mechanics.joints.length+4);
  assert.equal(draft.undoLabel,'duplication');
  assert.equal(saved.length,1);
  assert.ok(!('selection' in saved[0]));
  draft.undo();
  assert.deepEqual(structuredClone(draft.data),original);
  assert.deepEqual([...draft.selection],ids);
  assert.equal(draft.selected.id,ids.at(-1));
  assert.ok(draft.canRedo && !draft.canUndo);
  draft.reset();
  assert.ok(draft.canRedo && !draft.canUndo);
  assert.equal(draft.selected.id,original.instances[0].id);
  draft.select(ids[0]);
  draft.move([...draft.selected.position]);
  assert.equal(saved.length,2);
  assert.ok(draft.redo());
  assert.deepEqual(structuredClone(draft.data),duplicate);
  assert.deepEqual([...draft.selection],copies);
  reject=true;
  assert.throws(()=>draft.undo(),/Rejected model/);
  assert.deepEqual(structuredClone(draft.data),duplicate);
  assert.ok(draft.canUndo && !draft.canRedo);
  reject=false;
  draft.undo();
  assert.deepEqual([...draft.selection],[ids[0]]);
  draft.remove();
  assert.equal(draft.canRedo,false);
  assert.equal(draft.data.instances.length,original.instances.length-1);
  draft.reset();
  assert.deepEqual(structuredClone(draft.data),original);
  assert.equal(draft.undoLabel,'model reset');
  draft.undo();
  assert.equal(draft.data.instances.length,original.instances.length-1);
  assert.equal(Drafts.draftFor(testAssembly),draft);

  // Local drafts remain editable even when browser storage is full.
  let stored;
  context.localStorage={getItem:()=>stored?JSON.stringify(stored):null,setItem(){throw Error('Storage full');}};
  try {
    const local=Drafts.draftFor({...assembly,draftId:'history-local'});
    const x=local.selected.position[0];
    local.reset();
    assert.ok(!local.unsaved && !local.canUndo);
    local.set('position',0,x+1);
    assert.ok(local.unsaved && local.canUndo);
    context.localStorage.setItem=(_,value)=>{stored=JSON.parse(value);};
    for (let n=2;n<=101;n++) local.set('position',0,x+n);
    assert.ok(!local.unsaved);
    for (let n=0;n<100;n++) assert.equal(local.undo(),true);
    assert.equal(local.undo(),false);
    assert.equal(stored.instances[0].position[0],x+1);
    assert.ok(!('selection' in stored));
    assert.deepEqual(structuredClone(assembly.model),original);
    assert.ok(draft.canRedo); // independent history
  } finally {delete context.localStorage;}
  console.log('Verified model selection and pivot, grouped joints, reset, branching, history limits and local draft recovery.');
}

function checkHistoryControls() {
  const controls=vm.runInContext('DeckHistoryControls',context);
  const calls=[];
  const undo={click:()=>calls.push('undo')},redo={click:()=>calls.push('redo')};
  const key=(key,props={})=>{
    let prevented=false;
    controls.handle({key,ctrlKey:true,preventDefault(){prevented=true;},...props},undo,redo);
    return prevented;
  };
  controls.refresh(undefined,undo,redo);
  assert.ok(undo.disabled && redo.disabled);
  const session={canUndo:true,canRedo:true,undoLabel:'move',redoLabel:'rotation'};
  controls.refresh(session,undo,redo);
  assert.ok(!undo.disabled && !redo.disabled);
  assert.match(undo.title,/Undo move/);
  assert.match(redo.title,/Redo rotation/);
  assert.ok(key('z') && key('Z',{metaKey:true,ctrlKey:false,shiftKey:true}) && key('y'));
  for (const props of [{ctrlKey:false},{isComposing:true},{defaultPrevented:true},{altKey:true},
    {target:{isContentEditable:true}},{target:{matches:()=>true}}]) assert.equal(key('z',props),false);
  assert.deepEqual(calls,['undo','redo','redo']);
  controls.refresh(session,undo,redo,true);
  assert.ok(undo.disabled && redo.disabled);
  key('z');
  assert.equal(calls.length,3);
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
      if (name==='data-plug') { this.id=value; plugs.push(this); }
      if (name==='data-plug-end') this.end=value;
      if (name==='data-contact') this.contact=value;
      if (name==='data-socket') this.socket=value;
      if (name==='d') {
        assert.match(value,/^M[-0-9.e+]+ [-0-9.e+]+/);
        assert.doesNotMatch(value,/NaN|undefined|Infinity/);
        segments++;
      }
    }
  };
  context.document={createDocumentFragment:()=>node, createElementNS:()=>Object.create(node)};
  view.draw(node,data,result,{link:result.links[0]?.id},id=>id,{wireEnds:true});
  const boards=new Set(data.circuit.instances.filter(socketBoard).map(p=>p.id));
  const leads=result.links.filter(l=>l.kind==='wire' || l.kind==='jumper');
  // A socket alone is insufficient. Reversing the handle's end or assigning
  // it to the wrong lead would still draw the correct number of plugs.
  const expected=[];
  const contacts=vm.runInContext('DeckBoardContacts',context).forResult(result);
  for (const l of leads) for (const end of ['a','b']) {
    const contact=Board.key(l[end]);
    // Choosing the drawn contact by name must offer this exact plug,
    // even on nets with several leads or repeated power terminals.
    const match=contacts.inspect(contact).connections.find(c=>c.link===l);
    assert.ok(match?.direct && match.end===end,data.source+' · '+result.state+' · '+contact+' · '+l.id);
    expected.push({id:l.id,end,contact,socket:boards.has(l[end][0])?contact:undefined});
  }
  assert.deepEqual(plugs.map(({id,end,contact,socket})=>({id,end,contact,socket})),expected,data.source+' · '+result.state);
  assert.deepEqual(links,new Set(result.links.filter(l=>l.kind!=='seat').map(l=>l.id)));
  assert.deepEqual(seats,new Set(result.links.filter(l=>l.kind==='seat').map(l=>l.id)));
  assert.deepEqual(pins,new Set(result.index.keys()));
  // Each segment has an outline, a colored line and a wider pointer target.
  assert.equal(segments,3*links.size);
  return {movable:plugs.length,external:plugs.filter(p=>!p.socket).length,fixed:result.links.length>leads.length};
}
// Independently enumerate which states use each exposed hole. The editor
// offers one state or all states, while existing links can span any subset.
function checkSocketStates(P,template,pin) {
  const names=['run','test','off'],hole=no=>['breadboard',no];
  const states=mask=>names.filter((_,i)=>mask & (1<<i));
  let count=0;
  for (let i=0;i<8;i++) for (let j=0;j<8;j++) {
    const base=structuredClone(template);
    base.circuit.states=names;
    const occupied={I5:i,J5:j};
    for (const [no,mask] of Object.entries(occupied)) if (mask)
      base.circuit.links.push({id:'lead-'+no,kind:'jumper',a:hole(no),b:hole(no==='I5'?'A30':'A29'),states:states(mask)});
    for (const mask of [1,2,4,7]) for (const [action,no] of [
      ['pin'],['direct','I5'],['direct','J5'],['drag','I5'],['drag','J5']
    ]) {
      const expected=(no?[no]:['I5','J5']).find(n=>!(occupied[n]&mask));
      const d=structuredClone(base),opts=mask===7?{}:{state:states(mask)[0]},dest=hole('J30');
      const id=action==='drag' && P.connect(d,hole('J28'),dest,opts);
      function edit() {
        if (id) d.circuit=P.rewire(d,id,'a',hole(no));
        else P.connect(d,action==='pin'?pin:hole(no),dest,opts);
      }
      if (expected) {
        edit();
        assert.equal(d.circuit.links.at(-1).a[1],expected);
        P.validate(d);
        for (const r of check(d)) assert.equal(r.connected(pin,dest),states(mask).includes(r.state));
      } else {
        const before=JSON.stringify(d);
        assert.throws(edit,/occupied|no exposed/i);
        assert.equal(JSON.stringify(d),before);
      }
      count++;
    }
  }
  console.log('Verified '+count+' state and socket combinations for automatic, direct and dragged leads.');
}

function checkConnectionRules(P) {
  const d=P.prepare(Board.create(lib)), hole=no=>['breadboard',no];
  d.circuit.states=['run','off'];
  const host=P.add(d,'electronics_arduino_nano_v3'), d9=[host,'12'];
  checkSocketStates(P,d,d9);
  const pin=P.seats(d,host).find(s=>s.a[1]==='12');
  assert.equal(Board.key(pin.b),'breadboard/H5');
  assert.equal(P.connectedPosts(d,d9).length,0);
  assert.equal(Board.key(P.connectedPosts(d,hole('I5'))[0]),Board.key(d9));
  for (const [source,dest] of [['I5','A30'],['J5','A29']])
    P.connect(d,hole(source),hole(dest),{state:'run'});
  const before=JSON.stringify(d), dest=hole('J30');
  const results=ref=>{
    const draft=structuredClone(d);
    P.connect(draft,ref,dest,{state:'off'});
    P.validate(draft);
    return check(draft);
  };
  const mounted=results(d9),direct=results(hole('I5'));
  const drag=structuredClone(d);
  const id=P.connect(drag,hole('J29'),dest,{state:'off'});
  drag.circuit=P.rewire(drag,id,'a',hole('I5'));
  const moved=check(drag);
  for (const [i,r] of mounted.entries()) {
    assert.equal(r.connected(d9,dest),r.state==='off');
    assert.deepEqual(r.nets,direct[i].nets);
    assert.deepEqual(r.nets,moved[i].nets);
  }
  for (const opts of [{},{state:'run'}]) {
    assert.throws(()=>P.connect(d,d9,dest,opts),/No exposed/);
    assert.throws(()=>P.connect(d,hole('I5'),dest,opts),/occupied/i);
  }
  assert.throws(()=>P.connect(d,d9,dest,{state:'missing'}),/Unknown state/);
  assert.throws(()=>P.connect(d,hole('A31'),dest,{}),/Unknown endpoint/);
  assert.equal(JSON.stringify(d),before);
  // Inserting an already wired component must make the same socket choice.
  const raw=Board.create(lib);
  raw.circuit.states=['run','off'];
  assert.equal(Board.add(raw,lib,'electronics_arduino_nano_v3'),host);
  for (const [state,no] of [['run','A30'],['off','A29']]) Board.connect(raw,lib,d9,hole(no),{state});
  const inserted=P.prepare(raw);
  P.validate(inserted);
  for (const r of check(inserted)) {
    assert.equal(r.connections(hole('I5')).length,1);
    assert.ok(r.connected(d9,hole(r.state==='run'?'A30':'A29')));
    assert.ok(!r.connected(hole('A29'),hole('A30')));
  }
  // Several simultaneous leads require a spare strip. A second state
  // must neither steal the breakout plug nor join the inactive branches.
  for (const no of ['A28','A27','A26']) Board.connect(raw,lib,d9,hole(no),{state:'run'});
  const breakout=P.prepare(raw);
  assert.equal(P.seats(breakout,host).length,30);
  P.validate(breakout);
  for (const r of check(breakout)) {
    assert.equal(r.connected(d9,hole('A29')),r.state==='off');
    for (const no of ['A30','A28','A27','A26']) assert.equal(r.connected(d9,hole(no)),r.state==='run');
  }
  const blocked=structuredClone(d);
  P.lift(blocked,host);
  P.connect(blocked,d9,hole('J30'),{state:'run'});
  const snapshot=JSON.stringify(blocked);
  assert.throws(()=>P.mount(blocked,host,'breadboard','H2'),/No exposed socket/);
  assert.equal(JSON.stringify(blocked),snapshot);
  // An installed part occupies its footprint in every state. Lifting it
  // removes its seats but leaves the plugs on the board.
  P.lift(inserted,host);
  assert.throws(()=>P.mount(inserted,host,'breadboard','I2'),/Blocked/);
  assert.equal(P.seats(inserted).length,0);
  P.mount(inserted,host,'breadboard','H2');
  P.remove(inserted,host);
  for (const r of check(inserted)) assert.equal(r.connections(hole('I5')).length,1);

  const other=P.add(d,Board.board), remote=no=>[other,no];
  d.circuit.instances.find(p=>p.id===other).disconnectedIn=['off'];
  const wire=P.connect(d,hole('F24'),hole('A24'),{});
  assert.throws(()=>P.rewire(d,wire,'b',remote('A24')),/disconnected in off/);
  assert.throws(()=>P.connect(d,hole('A25'),remote('A25'),{}),/disconnected in off/);
  assert.throws(()=>P.mount(d,host,other,'H2'),/disconnected in off/);
  P.connect(d,hole('A25'),remote('A25'),{state:'run'});
  assert.ok(P.freeClips(d).every(([a])=>a[0]!==other));
  assert.equal(check(d)[1].diagnostics.length,0);

  const servo=P.add(d,'motor_sg90'),color=Board.colors[2];
  const lead=P.connect(d,[servo,'PWM'],hole('A26'),{kind:'wire',state:'off',color});
  d.circuit.open.push(hole('B27'));
  // Recheck the selection at commit time, including body coverage and
  // reservations that are only visible in a different state.
  for (const no of ['A1','A27','A30']) assert.throws(()=>P.route(d,lead,hole(no)),/unused/);
  P.route(d,lead,hole('A28'));
  const [on,off]=check(d);
  assert.ok(!on.connected([servo,'PWM'],hole('A26')));
  assert.ok(off.connected([servo,'PWM'],hole('A26')));
  for (const ref of [hole('A28'),hole('E28')]) {
    const [link]=off.connections(ref);
    assert.equal(d.layout.colors[Board.positionKey(link.id)],color);
    assert.deepEqual(link.states,['off']);
  }
  P.validate(d);

  const rails=P.prepare(Board.create(lib));
  P.connect(rails,hole('L+1'),hole('L+2'),{kind:'rail'});
  P.connect(rails,hole('A1'),hole('L+1'),{});
  P.connect(rails,hole('L+2'),hole('F1'),{});
  assert.ok(check(rails)[0].connected(hole('A1'),hole('F1')));
  assert.throws(()=>P.connect(rails,hole('A2'),hole('L+1'),{}),/occupied/);
  assert.throws(()=>P.connect(rails,hole('L+2'),hole('R+2'),{kind:'rail'}),/rail span/);
  const usb=P.add(d,'usb'),extra=P.add(d,'usb');
  P.connect(d,[host,'usb'],[usb,'usb'],{state:'run'});
  assert.throws(()=>P.connect(d,[extra,'usb'],[host,'usb'],{}),/occupied/);
  P.connect(d,[extra,'usb'],[host,'usb'],{state:'off'});
  assert.throws(()=>P.connect(d,[host,'usb'],hole('A28'),{}),/connectors/);
  assert.ok(check(d).every(r=>r.cables.length===1));
  console.log('Verified state-aware sockets, seated D9, insertion, disconnected boards, routing, rails and cable occupancy.');
}

// Check both catalog boards and vary bank size, pitch, labels, rails and
// trench with additional fixtures.
function checkBoardGeometry(P,view,sessions) {
  const {define}=require('./breadboards.cjs');
  const mb=Board.geometry(lib,{definition:Board.board});
  assert.deepEqual([mb.w,mb.h,mb.pitch,mb.count,mb.strips.length],[680,460,20,400,60]);
  // Saved layouts store the part positions. Keep the original local frame,
  // orientation and two separate banks at every numbered station.
  for (let i=1;i<=30;i++) for (const [bank,y] of [['ABCDE',340],['FGHIJ',200]]) {
    const clip=[...bank].map(c=>c+i);
    for (const [j,pin] of clip.entries()) {
      assert.deepEqual(mb.pins[pin],[30+20*i,y-20*j]);
      assert.deepEqual(Array.from(mb.clip(pin)),clip);
    }
  }
  for (const [rail,y] of [['L+',415.1969],['L-',395.1969],['R+',64.8031],['R-',44.8031]]) {
    for (let i=1;i<=25;i++) {
      const no=rail+i;
      assert.deepEqual(mb.pins[no],[40+20*(i+Math.floor((i-1)/5)),y]);
      assert.equal(mb.clip(no),undefined);
      assert.equal(mb.terminalAt(mb.pins[no]),undefined);
    }
  }
  assert.equal(mb.nearest([160,44.8031]),undefined,'paint gap is not a socket');
  const short='test-short-board',fine='test-fine-board',long='electronics_breadboard_830';
  const full=Board.geometry(lib,{definition:long});
  assert.deepEqual([full.numbers.length,full.count,full.strips.length,full.tracks.length],[63,830,126,8]);
  assert.equal(new Set(Object.values(full.pins).map(p=>p.join('/'))).size,830);
  for (const rail of ['L+','L-','R+','R-']) {
    assert.equal(full.distance(rail+25,rail+26),4*full.pitch);
    assert.equal(full.distance(rail+49,rail+50),full.pitch);
  }
  const example=Board.create(lib,templates.get('electronics_arduino_nano_v3--electronics_mb102_breadboard'));
  const resize=sessions.open(example),original=resize.data;
  assert(resize.updateComponent('breadboard',{board:long}));
  assert.equal(resize.data.circuit.pairing.device,long);
  assert.equal(resize.data.circuit.instances.find(p=>p.id==='breadboard').label,undefined);
  assert.deepEqual(structuredClone(resize.data.circuit.links),structuredClone(original.circuit.links));
  assert(resize.result.connected(['breadboard','A63'],['breadboard','E63']));
  assert(!resize.result.connected(['breadboard','E63'],['breadboard','F63']));
  assert(!resize.result.connected(['breadboard','J63'],['breadboard','J62']));
  assert(!resize.result.connected(['breadboard','R+26'],['breadboard','R+50']));
  assert(resize.undo());
  assert.deepEqual(structuredClone(resize.data),structuredClone(original));
  assert(resize.redo());
  assert(resize.updateComponent('breadboard',{board:Board.board,label:'LED test rig'}));
  assert.equal(resize.data.circuit.pairing.device,Board.board);
  assert.equal(resize.data.circuit.instances.find(p=>p.id==='breadboard').label,'LED test rig');
  assert(resize.undo());
  assert.throws(()=>resize.connect(['breadboard','R+25'],['breadboard','R+26'],{kind:'rail'}),/rail span/);
  assert(resize.connect(['breadboard','R+26'],['breadboard','R+50'],{kind:'rail'}));
  assert(resize.connect(['breadboard','R+25'],['breadboard','R+26'],{kind:'jumper'}));
  const kept=resize.data;
  assert.throws(()=>resize.updateComponent('breadboard',{board:Board.board}),/smaller board/);
  assert.equal(resize.data,kept);
  const reopened=sessions.open(JSON.parse(JSON.stringify(kept)));
  assert(reopened.result.connected(['breadboard','R+25'],['breadboard','R+50']));
  const crowded=sessions.open(Board.create(lib,templates.get('electronics_esp12e_esp8266--display_ws2812b_16x16')));
  const previous=crowded.data;
  assert(crowded.addComponent(long));
  assert.deepEqual(structuredClone(crowded.data.circuit.links),structuredClone(previous.circuit.links));
  for (const [id,xy] of Object.entries(previous.layout.positions))
    assert.deepEqual([...crowded.data.layout.positions[id]],[...xy]);
  // Reopening older personal files must not reseat a deliberately loose
  // part. Fitting it on request preserves the wired GPIO, bus and supply.
  const oled='electronics_esp32_s3_devkitc_1--display_ssd1306_096';
  const small=P.prepare(Board.create(lib,templates.get(oled),Board.board));
  const saved=sessions.open(JSON.parse(JSON.stringify(small)));
  const old=saved.data;
  assert.equal(P.seats(old,'ssd1306_096').length,0);
  assert.equal(saved.fitLoose('breadboard'),1);
  assert.equal(P.seats(saved.data,'ssd1306_096').length,4);
  assert.equal(saved.data.circuit.instances.find(socketBoard).definition,long);
  assert(saved.undo());
  assert.equal(saved.data,old);
  // A full board does not expose sockets under the wide NodeMCU.
  const wideHost=templates.get('electronics_nodemcu_lolin_v3--motor_sg90');
  const limited=sessions.open(Board.create(lib,wideHost)),unchanged=limited.data;
  assert.equal(unchanged.circuit.instances.find(socketBoard).definition,Board.board);
  assert.throws(()=>limited.fitLoose('breadboard'),/either board/);
  assert.equal(limited.data,unchanged);
  assert.equal(limited.canUndo,false);
  const filled=sessions.open(Board.create(lib));
  for (let i=1;i<=30;i++) filled.connect(['breadboard','A'+i],['breadboard','J'+i]);
  const fullClips=filled.data;
  const light=filled.addComponent('led');
  assert.equal(P.seats(filled.data,light).length,2);
  assert(P.seats(filled.data,light).every(l=>Number(l.b[1].slice(1))>30));
  assert.equal(filled.data.circuit.instances.find(socketBoard).definition,long);
  assert(filled.undo());
  assert.equal(filled.data,fullClips);
  const firstLead=fullClips.circuit.links[0];
  assert(filled.routeWire(firstLead.id));
  assert.equal(filled.data.circuit.instances.find(socketBoard).definition,long);
  assert.equal(filled.data.circuit.links.length,31);
  assert(filled.result.connected(firstLead.a,firstLead.b));
  assert(filled.undo());
  assert.equal(filled.data,fullClips);
  const compact={columns:12,banks:['KLM','NOP'],gap:1,leads:['K1','K6']};
  const rails=[{side:'X',sign:'+',xMm:15.24,slots:[4,3,2,-2,-3,-4],breaks:[4]}];
  assert.throws(()=>define({...compact,leads:['L2','K2']}),/test leads/);
  assert.throws(()=>define({...compact,rails:[{...rails[0],slots:[0,0],breaks:[]}]}),/Coincident/);
  assert.throws(()=>define({...compact,banks:['KLM','MN']}),/Duplicate/);
  lib.definitions[short]=define({...compact,rails});
  lib.definitions[fine]=define({columns:9,banks:['AB','CD'],pitchMm:1.27,leads:['A1','A5']});
  try {
    const d=P.prepare(Board.create(lib,null,short)),first=d.circuit.instances[0];
    const g=P.geometry(d,first),hole=no=>[first.id,no];
    assert.equal(first.definition,short);
    assert.equal(g.count,78);
    assert.equal(g.strips.length,24);
    assert.equal(g.lines.map(l=>l.label).join(''),'PONMLK');
    assert.equal(g.numbers.length,12);
    assert.equal(g.tracks.length,2);
    assert.equal(g.pins.M3[1]-g.pins.N3[1],40);
    assert.equal(g.pins.P2[0]-g.pins.P1[0],20);
    assert.equal(g.strips[0].bottom-g.strips[0].y,40);
    assert.equal(P.freeClips(d).length,24);
    assert.ok(!P.socketAt(d,[g.pins.M4[0],g.h/2]));
    assert.throws(()=>P.connect(d,hole('K1'),hole('M1')),/metal clip/);
    assert.ok(!check(d)[0].connected(hole('X+1'),hole('X+2')));
    P.connect(d,hole('X+1'),hole('X+3'),{kind:'rail'});
    assert.throws(()=>P.connect(d,hole('X+3'),hole('X+4'),{kind:'rail'}),/rail span/);
    const forged=structuredClone(d);
    forged.circuit.links[0].b=hole('X+4');
    assert.throws(()=>check(forged),/rail span/);
    const led=P.add(d,'led');
    assert.equal(P.seats(d,led).length,2);
    P.mount(d,led,first.id,'L2');
    assert.equal(Board.key(P.anchor(d,d.circuit.instances.find(p=>p.id===led))),first.id+'/L2');
    assert.throws(()=>P.mount(d,led,first.id,'X+1'),/terminal socket/);
    const next=P.add(d,fine),regular=P.add(d,Board.board);
    const boards=d.circuit.instances.filter(socketBoard);
    const small=P.geometry(d,boards[1]);
    assert.equal(small.tracks.length,0);
    assert.equal(small.pitch,10);
    assert.equal(small.pins.A2[0]-small.pins.A1[0],10);
    assert.notEqual(small.h,g.h);
    assert.equal(small.clip('A1').length,2);
    assert.equal(P.geometry(d,boards[2]).clip('A1').length,5);
    assert.equal(P.geometry(d,boards[2]).pitch,20);
    for (const b of boards) for (const pin of Object.keys(lib.definitions[b.definition].contacts)) {
      const ref=[b.id,pin];
      assert.equal(Board.key(P.socketAt(d,P.absolute(d,ref))),Board.key(ref));
    }
    const wire=P.connect(d,hole('K8'),[regular,'J30']);
    assert.throws(()=>P.rewire(d,wire,'b',[next,'J30']),/breadboard hole/);
    d.circuit=P.rewire(d,wire,'b',[next,'B9']);
    P.arrange(d);P.validate(d);
    const resolved=check(d)[0];
    assert.ok(resolved.connected(hole('M8'),[next,'A9']));
    assert.ok(!resolved.connected(hole('N8'),[next,'A9']));
    assert.ok(!resolved.connected([regular,'A9'],[next,'A9']));
    assert.ok(resolved.connected(hole('X+1'),hole('X+3')));
    assert.ok(!resolved.connected(hole('X+1'),hole('X+2')));
    checkDrawing(view,d,resolved);
    const session=sessions.open(JSON.parse(JSON.stringify(d)));
    assert.ok(session.moveWireEnd(wire,'a',[next,'D3']));
    assert.ok(session.result.connected([next,'C3'],[next,'A9']));
    assert.ok(session.undo());
    assert.ok(session.result.connected(hole('M8'),[next,'A9']));
    const tiny=P.prepare(Board.create(lib,null,fine)),light=P.add(tiny,'led');
    assert.equal(P.seats(tiny,light).length,2);
    assert.equal(P.nudge(tiny,tiny.circuit.instances.find(p=>p.id===light)),10);
    const [a,b]=P.seats(tiny,light).map(l=>P.absolute(tiny,l.b));
    assert.equal(Math.hypot(a[0]-b[0],a[1]-b[1]),20);
    P.validate(tiny);

    // Reserve all strips within the old 30-column search range.
    const wide=P.prepare(Board.create(lib,null,long));
    for (let i=1;i<=30;i++) wide.circuit.open.push(hole('A'+i),hole('F'+i));
    const nano=P.add(wide,'electronics_arduino_nano_v3');
    assert.equal(P.seats(wide,nano).length,30);
    assert.ok(P.seats(wide,nano).every(l=>Number(l.b[1].slice(1))>30));
    const last=hole('J63');
    assert.equal(Board.key(P.socketAt(wide,P.absolute(wide,last))),Board.key(last));
    P.validate(wide);
    checkDrawing(view,wide,check(wide)[0]);
  } finally {
    delete lib.definitions[short];
    delete lib.definitions[fine];
  }
  console.log('Verified mixed board layouts, independent clips, split rails, pitch, snapping and restoration.');
}

function checkContacts(P,sessions) {
  const {forResult,signals,level,voltage,ref}=vm.runInContext('DeckBoardContacts',context);
  const data=Board.create(lib,templates.get('electronics_arduino_nano_v3--motor_sg90'));
  const edits=sessions.open(data),result=edits.result,contacts=forResult(result);
  assert.equal(contacts,forResult(result));
  assert.deepEqual([...ref('sensor/OUT/A')],['sensor','OUT/A']);
  assert.equal(contacts.get(['controller','12']),contacts.get('controller/12'));
  assert.equal(contacts.label('controller/12'),'controller/12 · D9');
  assert.match(contacts.describe('controller/12'),/Nano V3\.0 · PWM · 5 V digital I\/O\. · Inserted in breadboard\/H5/);
  assert.match(contacts.describe('breadboard/H5'),/Occupied by controller\/12 · D9/);
  assert.match(contacts.describe('breadboard/J5'),/D9.*Clip F5–J5 · No plug/);
  assert.equal(contacts.wire(contacts.link('w1')),'breadboard/I5 (controller/12 · D9) ↔ servo/PWM');
  assert.equal(contacts.path('breadboard/J5',3),'breadboard/J5, controller/12 · D9, servo/PWM +4');
  assert.match(contacts.path('breadboard/E5'),/controller\/19 · A0/);
  assert.doesNotMatch(contacts.path('breadboard/E5'),/D9|servo/);
  assert.match(contacts.describe('controller/usb'),/Cable to controller-usb\/usb/);
  assert.doesNotMatch(contacts.path('controller/usb'),/controller-usb/);
  const usb=contacts.inspect('controller/usb');
  assert.equal(usb.source,'controller-usb');
  assert.equal(usb.connections[0].link.kind,'cable');
  assert.ok(usb.contact.occupied && !usb.pins.includes('controller-usb/usb'));
  const end=key=>contacts.inspect(key).connections.find(c=>c.link.id==='w1').end;
  assert.equal(end('controller/12'),'a');
  assert.equal(end('breadboard/J5'),'a');
  assert.equal(end('servo/PWM'),'b');
  assert.ok(edits.moveWireEnd('w1','a',['breadboard','I6']));
  assert.doesNotMatch(forResult(edits.result).path('controller/12'),/servo/);
  assert.match(forResult(edits.result).wire(edits.result.links[0]),/controller\/11 · D8/);
  assert.ok(edits.undo());
  assert.match(forResult(edits.result).path('controller/12'),/servo\/PWM/);
  const duo=sessions.open(Board.create(lib,templates.get('robot-duo')));
  assert.match(forResult(duo.result).describe('pico/1'),/breadboard\/C1 via pico-front\/1/);

  const d=P.prepare(Board.create(lib)),other=P.add(d,Board.board);
  d.circuit.states=['run','off'];
  const hole=no=>['breadboard',no];
  P.connect(d,hole('L+1'),hole('L+2'),{kind:'rail'});
  const link=P.connect(d,hole('L+2'),[other,'J5'],{state:'run'});
  const [on,off]=check(d);
  assert.match(forResult(on).describe(hole('L+1')),/Rail span · No plug/);
  assert.match(forResult(on).describe(hole('L+2')),/Wired/);
  assert.match(forResult(off).describe(hole('L+2')),/No plug/);
  assert.equal(forResult(on).inspect(hole('L+1')).contact.occupied,false);
  assert.equal(forResult(off).inspect(hole('L+2')).inactive[0].id,link);
  assert.ok(forResult(on).path(hole('L+1')).includes(other+'/J5'));
  assert.ok(!forResult(off).path(hole('L+1')).includes(other));
  const active=signals({mode:'motion',resolved:on,traces:[],routing:{rails:{}}},other+'/J5');
  assert.ok(active.wires.has(link));
  assert.deepEqual([...active.pins.keys()].sort(),['breadboard/L+2',other+'/J5'].sort());
  assert.deepEqual([undefined,null,0,1.8,5].map(level),['Unknown','Floating','Low','Analog','High']);
  assert.deepEqual([undefined,null,0,1.8,5].map(v=>voltage(v)),['Unknown','Floating','0.00 V','1.80 V','5.00 V']);
  console.log('Verified contact names, clips, inserted headers, cable isolation, rail occupancy, state changes and voltage labels.');
}

function checkWireMoves(P,view,sessions,canvases) {
  const d=P.prepare(Board.create(lib)), second=P.add(d,Board.board);
  d.circuit.states=['run','off'];
  const hole=no=>['breadboard',no], rail=[second,'L+1'];
  const id=P.connect(d,hole('A1'),hole('F1'),{state:'run',color:Board.colors[2]});
  const wire=P.connect(d,hole('A2'),hole('F2'),{kind:'wire',state:'off'});
  const span=P.connect(d,rail,[second,'L+2'],{kind:'rail'});
  const always=P.connect(d,hole('A3'),hole('F3'),{});
  const original=JSON.stringify(d);
  for (const board of d.circuit.instances.filter(socketBoard)) {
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
  assert.throws(()=>P.rewire(demo,'w1','b',hole('J5')),/metal clip/);
  const originalLead=demo.circuit.links.find(l=>l.id==='w1');
  const reconnected=P.rewire(demo,'w1','b',hole('J6'));
  assert.equal(Board.key(originalLead.b),'servo/PWM');
  assert.equal(Board.key(reconnected.links.find(l=>l.id==='w1').b),'breadboard/J6');
  assert.equal(P.rewire(demo,'w1','b',originalLead.b),demo.circuit);
  assert.throws(()=>P.rewire(demo,'w1','b',['controller','12']),/inserted/);
  assert.throws(()=>P.rewire(demo,'w1','b',['controller','usb']),/cable/);
  assert.throws(()=>P.rewire(demo,'w1','b',['servo','missing']),/terminal/);
  assert.throws(()=>P.rewire(demo,'w1','b',['controller',12]),/terminal/);
  assert.throws(()=>P.rewire(demo,'w5','a',hole('J6')),/wire end/);
  assert.throws(()=>P.rewire(demo,'w1','a',hole('G5')),/under a component/);
  assert.throws(()=>P.rewire(demo,P.seats(demo)[0].id,'b',hole('J5')),/wire end/);

  const guarded=P.prepare(Board.create(lib));
  guarded.circuit.states=['run','off'];
  const esp=P.add(guarded,'electronics_esp32_s3_devkitc_1');
  const piezo=P.add(guarded,'electronics_grove_piezo_vibration');
  const signal=P.add(guarded,'motor_sg90');
  const lead=P.connect(guarded,hole('A29'),hole('A30'),{color:Board.colors[3]});
  const disabled=[esp,'J3.13'];
  assert.equal(Board.key(P.seats(guarded,esp).find(l=>l.a[1]===disabled[1]).b),'breadboard/B12');
  assert.throws(()=>P.connect(guarded,hole('A28'),disabled,{}),/disconnected/);
  assert.throws(()=>P.rewire(guarded,lead,'a',hole('A12')),/disconnected/);
  assert.throws(()=>P.rewire(guarded,lead,'b',[piezo,'J2.2']),/disconnected/);
  guarded.circuit.instances.find(p=>p.id===signal).disconnectedIn=['off'];
  assert.throws(()=>P.rewire(guarded,lead,'b',[signal,'PWM']),/disconnected in off/);
  const scoped=P.connect(guarded,hole('F29'),hole('F30'),{state:'run',color:Board.colors[3]});
  guarded.circuit=P.rewire(guarded,scoped,'a',[signal,'PWM']);
  P.route(guarded,scoped,hole('A28'));
  const [run,off]=check(guarded);
  assert.ok(run.connected([signal,'PWM'],hole('F30')));
  assert.ok(!off.connected([signal,'PWM'],hole('F30')));
  for (const no of ['A28','E28']) {
    const [leg]=run.connections(hole(no));
    assert.deepEqual([...leg.states],['run']);
    assert.equal(guarded.layout.colors[Board.positionKey(leg.id)],Board.colors[3]);
  }

  // Exercise the real renderer and pointer controller in a scaled, offset
  // SVG. Read the changing viewBox for both screen and board coordinates.
  const plugs=[],edits=[],taps=[],captured=new Set(),elements=[];
  function node() {
    const n={dataset:{},style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}},
      append(){},replaceChildren(){},remove(){},getBoundingClientRect:()=>({width:9.5}),
      setAttribute(k,v) {
        this[k]=String(v);
        if (k.startsWith('data-')) this.dataset[k.slice(5)]=String(v);
        if (k==='data-plug') plugs.push(this);
      },
      removeAttribute(k){delete this[k];},
      toggleAttribute(k,force=!(k in this)){if (force) this[k]='';else delete this[k];return force;},
      closest(selector){return selector.split(',').some(s=>s.slice(1,-1) in this)?this:null;}};
    elements.push(n);
    return n;
  }
  const doc=Object.assign(new EventTarget(),{createElement:node,createDocumentFragment:node,createElementNS:node});
  let resize,disconnected=0;
  Object.assign(context,{document:doc,window:new EventTarget(),AbortController,setTimeout:()=>0,clearTimeout(){},
    ResizeObserver:class {constructor(fn){resize=fn;} observe(){} disconnect(){disconnected++;}}});
  const svg=Object.assign(new EventTarget(),node(),{
    clientWidth:408,clientHeight:635,parentElement:node(),focus(){},
    setPointerCapture:i=>captured.add(i),hasPointerCapture:i=>captured.has(i),releasePointerCapture:i=>captured.delete(i),
    getScreenCTM:()=>({inverse:()=>({})}),
    getBoundingClientRect:()=>({left:42,top:15,right:42+svg.clientWidth,bottom:15+svg.clientHeight,
      width:svg.clientWidth,height:svg.clientHeight}),
    createSVGPoint:()=>({matrixTransform(){return world(this.x,this.y);}})
  });
  const box=()=>svg.viewBox.split(' ').map(Number);
  function world(cx,cy) {
    const [x,y,w,h]=box();
    return {x:x+(cx-42)*w/svg.clientWidth,y:y+(cy-15)*h/svg.clientHeight};
  }
  function screen([a,b]) {
    const [x,y,w,h]=box();
    return {clientX:42+(a-x)*svg.clientWidth/w,clientY:15+(b-y)*svg.clientHeight/h};
  }
  function send(type,props={},target=svg) {
    const event=Object.assign(new Event(type,{cancelable:true}),{pointerId:7,isPrimary:true,button:0},props);
    Object.defineProperty(event,'target',{value:target});
    svg.dispatchEvent(event);
    return event;
  }
  const point=ref=>screen(P.absolute(d,ref));
  const fire=(type,ref)=>send(type,point(ref));
  const controls=Object.fromEntries(['zoomIn','zoomOut','fit','clips'].map(id=>[id,Object.assign(new EventTarget(),node())]));
  const source=sessions.open(d);
  let locked=false;
  const canvas=canvases.mount(svg,{controls,disabled:()=>locked && 'Locked',
    moveWire(link,end,target) {
      // Each gesture starts from the same drawing.
      const session=sessions.open(d);
      assert.ok(session.moveWireEnd(link,end,target));
      edits.push(session.data.circuit);
    },pick:({link,pin})=>taps.push([link,pin])});
  view.thumbnail(svg,d,source.result,String);
  assert.equal(plugs.length,0);
  const draw=()=>{plugs.length=elements.length=0;canvas.draw(source);};
  draw();assert.equal(plugs.length,4);
  const initial=svg.viewBox;
  const click=name=>controls[name].dispatchEvent(new Event('click'));
  click('clips');assert.equal(controls.clips['aria-pressed'],'true');
  assert.ok('data-clips' in svg);
  click('clips');assert.equal(controls.clips['aria-pressed'],'false');
  assert.ok(!('data-clips' in svg));
  click('zoomIn');assert.notEqual(svg.viewBox,initial);
  const closeUp=box()[2];
  click('zoomOut');assert.ok(box()[2]>closeUp);
  click('fit');assert.equal(svg.viewBox,initial);
  send('keydown',{key:'+'});assert.equal(box()[2],closeUp);
  send('keydown',{key:'Home'});assert.equal(svg.viewBox,initial);
  function down(end,props={}) {
    const plug=plugs.find(n=>n['data-plug']===id && n['data-plug-end']===end);
    send('pointerdown',{...point(d.circuit.links[0][end]),...props},plug);
  }
  down('a');fire('pointerup',hole('A1'));
  down('b');fire('pointerup',hole('F1'));
  const bare=elements.find(n=>n['data-end']==='breadboard/A4');
  send('pointerdown',point(hole('A4')),bare);fire('pointerup',hole('A4'));
  assert.deepEqual(taps,[[id,'breadboard/A1'],[id,'breadboard/F1'],[undefined,'breadboard/A4']]);
  const plug=plugs.find(n=>n['data-socket']==='breadboard/A1');
  send('pointerover',point(hole('A1')),plug);
  const hint=elements.find(n=>n.className==='wire-hint');
  assert.equal(hint.textContent,plug['aria-label']);
  assert.match(hint.textContent,/Drag to move breadboard\/A1 · Other end breadboard\/F1/);
  down('a');fire('pointermove',hole('A3'));
  assert.match(hint.textContent,/occupied/);
  assert.ok('data-error' in hint);
  fire('pointermove',hole('A4'));
  assert.equal(hint.textContent,'Move to breadboard/A4');
  assert.ok(!('data-error' in hint));
  fire('pointercancel',hole('A4'));
  assert.ok(hint.hidden);
  for (const abort of ['pointercancel','lostpointercapture','Escape','redraw','blur','locked']) {
    down('b');fire('pointermove',rail);
    if (abort==='Escape') doc.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
    else if (abort==='redraw') draw();
    else if (abort==='blur') context.window.dispatchEvent(new Event('blur'));
    else if (abort==='locked') locked=true;
    else fire(abort,rail);
    fire('pointerup',rail);
    locked=false;
    assert.equal(captured.size,0);
  }
  down('a');fire('pointerup',hole('A3'));
  down('a');fire('pointermove',rail);fire('pointerup',hole('A1'));
  assert.equal(edits.length,0);
  down('a');fire('pointermove',hole('B1'));fire('pointerup',rail);
  const wheel={...point(hole('F1')),deltaY:-110};
  assert.ok(send('wheel',wheel).defaultPrevented);
  const at=world(wheel.clientX,wheel.clientY),[x,y]=P.absolute(d,hole('F1'));
  assert.ok(Math.hypot(x-at.x,y-at.y)<1e-8);
  const zoom=svg.viewBox;
  draw();assert.equal(svg.viewBox,zoom);
  down('b');fire('pointerup',hole('J7'));
  assert.equal(edits.length,2);
  for (const [i,replacement] of [{a:rail},{b:hole('J7')}].entries()) {
    const circuit=edits[i];
    assert.deepEqual(structuredClone(circuit.links[0]),{...d.circuit.links[0],...replacement});
    check({...d,circuit});
    P.validate({...d,circuit});
  }
  // Body drags navigate in a fixed-placement host. A pinch must never drop
  // the wire which the first finger started to move.
  const body=elements.find(n=>n['data-part']==='breadboard');
  send('pointerdown',point(hole('A1')),body);
  fire('pointerup',hole('J7'));
  assert.notEqual(svg.viewBox,zoom);
  send('keydown',{key:'Home'});assert.equal(svg.viewBox,initial);
  down('a',{pointerType:'touch'});
  fire('pointermove',hole('A5'));
  const secondTouch={pointerId:8,pointerType:'touch',isPrimary:false};
  send('pointerdown',{...point(hole('A12')),...secondTouch});
  send('pointermove',{...point(hole('A20')),...secondTouch});
  assert.ok(box()[2]<Number(initial.split(' ')[2]));
  send('pointerup',{...point(hole('A20')),...secondTouch});
  fire('pointerup',hole('A5'));
  assert.equal(captured.size,0);
  assert.equal(edits.length,2);
  assert.equal(taps.length,3);
  assert.equal(JSON.stringify(d),original);

  const placed=sessions.open(demo);
  const moves=[];
  const placement=canvases.mount(svg,{
    moveComponent(id,xy){moves.push(id);placed.moveComponent(id,xy);},
    moveWire(id,end,target){placed.moveWireEnd(id,end,target);}
  });
  assert.equal(disconnected,1);
  elements.length=0;
  placement.draw(placed,{part:'controller'});
  const controller=elements.find(n=>n['data-part']==='controller');
  const pin=elements.find(n=>n['data-end']==='controller/12');
  const wireNode=elements.find(n=>n['data-link']==='w1');
  const servo=elements.find(n=>n['data-end']==='servo/PWM');
  const spare=elements.find(n=>n['data-end']==='breadboard/J5');
  send('pointerover',{},pin);
  const info=elements.find(n=>n.className==='wire-hint');
  assert.equal(info.textContent,pin['aria-label']);
  for (const n of [pin,wireNode,servo,spare]) assert.equal(n['data-hover'],'true');
  send('pointerover',{},wireNode);
  assert.equal(info.textContent,wireNode['aria-label']);
  assert.match(info.textContent,/D9.*servo\/PWM/);
  send('pointerleave');
  assert.ok(info.hidden && !('data-hover' in pin));
  const {signals}=vm.runInContext('DeckBoardContacts',context);
  const mark=resolved=>placement.mark(resolved,signals({resolved,mode:'motion',traces:[],routing:{rails:{}}},'servo/PWM'));
  mark(placed.result);
  send('pointerover',{},pin);
  placement.refresh(()=>0);
  assert.equal(pin.dataset.signal,'Low');
  assert.equal(wireNode.dataset.probed,'true');
  assert.match(info.textContent,/Simulated 0\.00 V/);
  placement.probes([{id:'controller/12',label:'A',color:'red'},{id:'controller/12',label:'B',color:'blue'}]);
  assert.equal(pin['data-lab-pin'],'A B');
  assert.match(info.textContent,/Probe A \+ B · Simulated 0\.00 V/);
  assert.equal(pin.dataset.signal,'Low');
  placement.refresh(()=>null);
  assert.match(info.textContent,/Floating/);
  placement.refresh(()=>undefined);
  assert.match(info.textContent,/Unknown/);
  assert.equal(spare.dataset.signal,undefined);
  mark(placed.result.openContact('servo/PWM'));
  send('pointerover',{},wireNode);
  assert.match(info.textContent,/Open in simulation/);
  send('pointerover',{},pin);
  assert.ok(!('data-hover' in servo) && !('data-hover' in wireNode));
  assert.equal(pin.dataset.signal,undefined);
  placement.mark();
  assert.ok(info.hidden && !('data-hover' in pin));
  assert.equal(servo.dataset.probed,undefined);
  send('pointerover',{pointerType:'touch'},pin);
  assert.ok(info.hidden);
  // Use the scaled viewport and a dense three-pin header. Dropping on
  // the middle pad must never snap to either of its neighbours.
  send('keydown',{key:'-'});
  const pwm=elements.find(n=>n['data-contact']==='servo/PWM');
  const demoPoint=ref=>screen(P.absolute(demo,ref));
  send('pointerdown',demoPoint(['servo','PWM']),pwm);
  send('pointermove',demoPoint(hole('A29')));
  send('pointermove',demoPoint(['servo','+']));
  assert.match(info.textContent,/Move to servo\/\+/);
  send('pointerup',demoPoint(hole('A29')));
  assert.equal(Board.key(placed.result.links.find(l=>l.id==='w1').b),'breadboard/A29');
  assert.ok(placed.undo());
  send('keydown',{key:'Home'});
  const start=screen([100,210]),end=screen([120,210]);
  send('pointerdown',start,controller);
  send('pointermove',end);
  assert.ok(!placed.canUndo);
  send('pointercancel',end);
  assert.equal(moves.length,0);
  assert.ok(!elements.some(n=>'data-drop' in n));
  send('pointerdown',start,controller);send('pointerup',end);
  assert.deepEqual(moves,['controller']);
  assert.ok(placed.canUndo);
  assert.equal(placed.data.layout.positions['@controller'][0],demo.layout.positions['@controller'][0]+20);
  elements.length=0;
  placement.draw(placed,{part:'controller'});
  const repainted=elements.find(n=>n['data-end']==='controller/12');
  assert.equal(repainted['data-lab-pin'],'A B');
  placement.probes([]);
  assert.ok(!('data-lab-pin' in repainted) && !('--probe' in repainted.style));
  send('keydown',{key:'ArrowLeft'});
  assert.equal(placed.data.layout.positions['@controller'][0],demo.layout.positions['@controller'][0]);
  // Moving the breadboard changes the bounds but must not drag the camera
  // along with it. An explicit fit or opening another circuit reframes it.
  const beforeMove=svg.viewBox;
  assert.ok(placed.moveComponent('breadboard',[0,700]));
  placement.draw(placed);
  assert.equal(svg.viewBox,beforeMove);
  placement.fit();
  assert.notEqual(svg.viewBox,beforeMove);
  placement.draw(source);
  assert.equal(svg.viewBox,initial);
  svg.clientWidth=0;resize();
  svg.clientWidth=780;resize();
  assert.ok(box().every(Number.isFinite));
  // A reused toolbar addresses only the current canvas and the session
  // it most recently drew. Detached listeners must not replay old edits.
  const history={undo:new EventTarget(),redo:new EventTarget()};
  const originalCanvas=canvases.mount(svg,{controls:history});
  originalCanvas.draw(placed);
  const recent=sessions.open(demo);
  assert.ok(recent.moveWireEnd('w1','a',['breadboard','I6']));
  const active=canvases.mount(svg,{controls:history});
  active.draw(recent);
  assert.ok(!history.undo.disabled && history.redo.disabled);
  history.undo.dispatchEvent(new Event('click'));
  assert.ok(recent.canRedo && !placed.canRedo);
  active.draw(recent);
  assert.ok(history.undo.disabled && !history.redo.disabled);
  active.dispose();
  history.redo.dispatchEvent(new Event('click'));
  assert.ok(recent.canRedo);
  placement.dispose();
  assert.equal(disconnected,4);
  const old=svg.viewBox;
  send('keydown',{key:'+'});
  assert.equal(svg.viewBox,old);
  console.log('Verified shared canvas navigation, scaled drops, placement previews, touch, locks, cancellation and cleanup.');
}

async function checkEditingSessions(P,{open}) {
  const hole=no=>['breadboard',no],initial=Board.create(lib);
  initial.circuit.states=['run','off'];
  const events=[],errors=[],writes=[];
  let locked=false,flushed=false;
  const editor=open(initial,{limit:2,state:'missing',canEdit:()=>!locked,
    persistence:{save(data){writes.push(data);},flush(){flushed=true;return true;}},
    onChange(session,kind){
      assert.equal(session.busy,false);
      assert.deepEqual(session.result.document,structuredClone(session.data.circuit));
      if (kind!=='state') assert.equal(writes.at(-1),session.data);
      events.push(kind);
    },
    onError:e=>errors.push(e.message)
  });
  const declined=open(initial,{persistence:{save:()=>false}});
  assert.throws(()=>declined.addComponent('power'),/could not be saved/);
  assert.ok(!declined.canUndo && !declined.busy);
  assert.equal(declined.data.circuit.instances.length,1);
  const start=editor.data;
  assert.equal(editor.result.state,'run');
  assert.equal(editor.canUndo,false);
  assert.equal(editor.setOperatingState('off'),true);
  assert.equal(editor.setOperatingState('missing'),false);
  assert.equal(writes.length,0);
  const a=hole('A1'),id=editor.connect(a,hole('F1'),{state:'off'});
  assert.ok(id && !Object.isFrozen(a));
  a[1]='A7';
  assert.ok(editor.result.connected(hole('A1'),hole('F1')));
  assert.equal(editor.setOperatingState('run'),true);
  assert.equal(editor.result.connected(hole('A1'),hole('F1')),false);
  assert.equal(editor.undoLabel,'connection');
  const connected=editor.data;
  assert.ok(Object.isFrozen(connected.circuit.links[0].a));
  assert.equal(editor.moveWireEnd(id,'a',hole('A2')),true);
  assert.equal(editor.undo(),true);
  assert.equal(editor.data,connected);
  assert.equal(editor.redoLabel,'wire move');
  assert.equal(editor.result.state,'run');
  assert.equal(editor.moveWireEnd(id,'a',hole('A1')),false);
  assert.equal(editor.connect(hole('A1'),hole('A4')),false);
  assert.match(errors.pop(),/occupied in off/);
  assert.equal(editor.setWireColor(id,'invalid'),false);
  assert.match(errors.pop(),/color/);
  assert.equal(editor.data,connected);
  assert.equal(editor.canRedo,true);
  locked=true;
  assert.equal(editor.canRedo,false);
  assert.equal(editor.redo(),false);
  assert.equal(editor.removeWire(id),false);
  locked=false;
  assert.equal(writes.length,3);
  assert.deepEqual(events,['state','connect','state','rewire','undo']);
  assert.ok(editor.redo());
  assert.equal(editor.data.circuit.links[0].a[1],'A2');
  assert.ok(editor.undo());
  assert.ok(editor.setWireColor(id,Board.colors[2]));
  assert.equal(editor.canRedo,false);
  assert.ok(editor.removeWire(id));
  assert.ok(editor.undo() && editor.undo());
  assert.equal(editor.data,connected);
  assert.equal(editor.undo(),false); // limit of two
  assert.ok(await editor.save() && flushed);
  assert.equal(start.circuit.links.length,0);
  assert.equal(initial.layout.breadboard,undefined);

  // The simulator can apply new settings and a passive component value together.
  const blink=open(Board.create(lib,templates.get('electronics_arduino_nano_v3--electronics_mb102_breadboard')));
  const before=blink.data,patch=structuredClone(before.circuit),settings={components:true};
  assert.ok(blink.setSimulationSettings(before.layout.simulation));
  assert.equal(blink.canUndo,false);
  const resistor=patch.instances.find(p=>p.id==='resistor');
  resistor.parameters={resistanceOhm:470};
  assert.ok(blink.setSimulationSettings(settings,patch));
  settings.components=false;
  resistor.parameters.resistanceOhm=100;
  assert.equal(blink.data.layout.simulation.components,true);
  assert.equal(blink.result.find('resistor')[0].parameters.resistanceOhm,470);
  assert.ok(blink.undo());
  assert.equal(blink.data,before);
  assert.throws(()=>blink.updateComponent('led',{label:'Changed',mount:hole('B1')}));
  assert.equal(blink.data,before);
  assert.ok(blink.canRedo);
  assert.throws(()=>blink.removeWire(P.seats(before)[0].id),/connection/);
  assert.ok(blink.updateComponent('led',{label:' Test ',mount:hole('C27')}));
  assert.equal(blink.result.find('led')[0].label,'Test');
  assert.ok(blink.diagnostics.length);
  assert.ok(blink.rotateComponent('led') && blink.liftComponent('led'));
  assert.ok(blink.moveComponent('breadboard',[0,700]));
  assert.ok(blink.arrange() && blink.removeComponent('led'));
  assert.equal(blink.result.find('led')[0],undefined);
  assert.equal(await blink.save(),false); // No storage in a trial.

  const trial=open(initial,{states:['run'],state:'off'});
  assert.equal(trial.setOperatingState('off'),false);
  assert.equal(trial.results.length,1);
  const servo=trial.addComponent('motor_sg90');
  const lead=trial.connect([servo,'PWM'],hole('A26'),{kind:'wire'});
  assert.ok(trial.routeWire(lead,hole('A28')));
  assert.ok(trial.result.connected([servo,'PWM'],hole('A26')));
  const invalid=structuredClone(trial.data.circuit);
  invalid.links.push({id:'extra',kind:'jumper',a:hole('A26'),b:hole('A30'),states:['off']});
  assert.throws(()=>trial.setSimulationSettings({},invalid),/Occupied contact/);
  assert.ok(trial.undo());
  assert.equal(trial.data.circuit.links.length,1);

  // Code Studio must keep the previous board, plans and history while
  // awaiting a write, including a rejected undo and a successful retry.
  let accept,reject;
  const saved=[],studio=open(initial,{
    persistence:{save:()=>new Promise((resolve,fail)=>{accept=resolve;reject=fail;})},
    onChange:(_,kind)=>saved.push(kind)
  });
  const first=studio.connect(hole('A1'),hole('F1'));
  assert.ok(studio.busy);
  assert.equal(studio.data.circuit.links.length,0);
  assert.equal(studio.addComponent('led'),false);
  assert.equal(studio.setOperatingState('off'),false);
  const saving=studio.save();
  accept();
  const link=await first;
  assert.ok(link && await saving);
  const prior=studio.data,view=studio.result,undo=studio.undo();
  assert.equal(studio.canUndo,false);
  assert.equal(studio.undoLabel,'connection');
  reject(Error('Stale file'));
  await assert.rejects(undo,/Stale file/);
  assert.equal(studio.data,prior);
  assert.equal(studio.result,view);
  assert.equal(studio.undoLabel,'connection');
  assert.ok(studio.canUndo && !studio.canRedo);
  const retry=studio.undo();
  accept();
  assert.ok(await retry);
  const failed=studio.addComponent('power');
  reject(Error('Write failed'));
  await assert.rejects(failed,/Write failed/);
  assert.ok(studio.canRedo && !studio.canUndo);
  const redo=studio.redo();
  accept();
  assert.ok(await redo);
  assert.equal(studio.data,prior);
  assert.deepEqual(saved,['connect','undo','redo']);
  console.log('Verified shared circuit sessions, state selection, atomic settings, queued and revision-checked saves, rejection and retry.');
}

// Test each physical end once, independent of how many states show it.
// Use a second board on crowded designs so no template needs an exemption.
function checkReconnections(P,data) {
  let spare=P.freeClips(data)[0]?.[0];
  if (!spare) {
    data=structuredClone(data);
    const board=P.add(data,Board.board);
    spare=P.freeClips(data).find(([a])=>a[0]===board)[0];
    P.validate(data);
  }
  const original=JSON.stringify(data.circuit);
  let count=0;
  for (const [i,link] of data.circuit.links.entries()) for (const end of ['a','b']) {
    const label=data.source+' · '+link.id+' · '+end;
    if (link.kind!=='wire' && link.kind!=='jumper') {
      assert.equal(P.previewWire(data,link.id,end,spare).changed,false,label);
      continue;
    }
    const circuit=P.rewire(data,link.id,end,spare);
    assert.equal(JSON.stringify(circuit.links[i]),JSON.stringify({...link,[end]:spare}),label);
    const back=P.rewire({...data,circuit},link.id,end,link[end]);
    assert.equal(JSON.stringify(back),original,label);
    count++;
  }
  assert.equal(JSON.stringify(data.circuit),original);
  return count;
}

async function checkBoards() {
  context.DeckBoard=Board;
  context.DeckCircuit=Circuit;
  run('lib/breadboard-parts');
  run('lib/placement');
  run('lib/circuit-session');
  const P=vm.runInContext('DeckPlacement',context),sessions=vm.runInContext('DeckCircuitSession',context);
  run('lib/board-contacts');
  run('lib/board-view');
  run('lib/board-canvas');
  const view=vm.runInContext('DeckBoardView',context);
  for (const bundle of new Set(Object.values(lib.entries).map(item=>item.bundle))) run('circuits/'+bundle);
  assert.equal(templates.size,Object.keys(lib.entries).length);
  await checkEditingSessions(P,sessions);
  checkConnectionRules(P);
  checkBoardGeometry(P,view,sessions);
  checkContacts(P,sessions);
  checkWireMoves(P,view,sessions,vm.runInContext('DeckBoardCanvas',context));
  let states=0,removals=0,mounted=0,viaLeads=0,plugs=0,expanded=0,additional=0;
  let mixed=0,withoutPlugs=0,terminals=0,reconnected=0;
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
    const session=sessions.open(data), physical=session.data;
    const specified=doc.instances.find(socketBoard),chosen=physical.circuit.instances.find(socketBoard);
    if (specified) assert.equal(chosen.definition,specified.definition,id+' specifies its own breadboard');
    else {
      // Check the decision against the other actual layout. Include
      // obstructed and harness-only parts, which may need to stay loose.
      const enlarged=chosen.definition==='electronics_breadboard_830';
      const loose=physical.circuit.instances.some(p=>P.geometry(physical,p).posts.length && !P.seats(physical,p.id).length);
      if (enlarged || loose || process.argv.includes('--full')) {
        const other=P.prepare(Board.create(lib,doc,enlarged?Board.board:'electronics_breadboard_830'));
        const seated=d=>new Set(P.seats(d).map(l=>l.a[0]));
        const actual=seated(physical),alternative=seated(other);
        for (const part of alternative) assert(actual.has(part),id+' left '+part+' off the board');
        if (enlarged) {
          assert(actual.size>alternative.size,id+' did not need a longer board');
          expanded++;
          additional+=actual.size-alternative.size;
        }
      }
    }
    if (process.argv.includes('--full')) reconnected+=checkReconnections(P,physical);
    const boards=new Set(physical.circuit.instances.filter(socketBoard).map(p=>p.id));
    if (P.seats(physical).length) mounted++;
    else if (physical.circuit.links.some(l=>boards.has(l.a[0]) || boards.has(l.b[0]))) viaLeads++;
    assert.equal(P.prepare(physical),physical);
    const originalParts=new Set(data.circuit.instances.filter(p=>!socketBoard(p)).map(p=>p.id));
    const wired=new Set(data.circuit.links.flatMap(l=>[l.a,l.b,l.through].filter(Boolean).map(Board.key)));
    const retain=k=>wired.has(k) || originalParts.has(k.split('/')[0]);
    const nets=r=>r.nets.map(net=>net.filter(retain).join(' ')).filter(Boolean).sort();
    const before=check(data);
    let hasPlug=false,hasFixed=false;
    for (const [i,result] of session.results.entries()) {
      assert.equal(result.diagnostics.length,0,id);
      assert.deepEqual(nets(result),nets(before[i]),id+' changed connections');
      assert.deepEqual(result.cables,before[i].cables);
      const {movable,fixed,external}=checkDrawing(view,physical,result);
      plugs+=movable;
      terminals+=external;
      hasPlug ||= movable>0;
      hasFixed ||= fixed;
      states++;
    }
    if (!hasPlug) withoutPlugs++;
    else if (hasFixed) mixed++;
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
    for (const p of doc.instances.filter(p=>!socketBoard(p))) {
      const edited=structuredClone(data);
      Board.remove(edited,lib,p.id);
      check(edited);
      removals++;
    }
    assert.equal(JSON.stringify(doc),original);
  }
  console.log('Verified '+templates.size+' circuit templates, '+states+' state drawings, '+plugs+' movable wire ends and '+removals+' component removals.');
  console.log(expanded+' templates expanded to 63 columns, seating '+additional+' additional components.');
  if (reconnected) console.log('Moved and restored '+reconnected+' distinct wire and jumper ends.');
  console.log((plugs-terminals)+' board plugs and '+terminals+' component ends · '+withoutPlugs+' templates without draggable plugs, '+mixed+' with both fixed and movable connections.');
  console.log('Board usage · '+mounted+' templates with inserted parts, '+viaLeads+' routed by clip, '+
    (templates.size-mounted-viaLeads)+' external only.');
  for (const key of Object.keys(lib.definitions)) {
    const session=sessions.open(Board.create(lib));
    const added=session.addComponent(key), physical=session.data;
    const g=P.geometry(physical,physical.circuit.instances.find(p=>p.id===added));
    assert.equal(P.seats(physical,added).length,g.posts.length,key+' insertion');
    checkDrawing(view,physical,session.result);
    assert.ok(session.undo() && session.redo());
    assert.equal(session.data,physical);
    const data=Board.create(lib);
    const id=Board.add(data,lib,key);
    assert.notEqual(Board.add(data,lib,key),id);
    check(data);
    Board.remove(data,lib,id);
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
  const header=P.seats(assembled,'pico').find(l=>l.a[1]==='1');
  for (const ref of [header.a,header.through,header.b]) {
    const copy=structuredClone(assembled);
    const id=P.connect(copy,ref,socket('A25'),{});
    assert.equal(Board.key(copy.circuit.links.find(l=>l.id===id).a),'breadboard/B1');
    assert.ok(check(copy)[0].connected(header.a,socket('A25')));
    P.validate(copy);
  }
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
  const points=Object.keys(lib.definitions[Board.board].contacts).map(pin=>Board.geometry(lib,board).pins[pin]);
  assert.equal(new Set(points.map(pair=>pair.join(','))).size,400);
  assert.ok(points.every(([x,y])=>x>0 && y>0 && x<680 && y<460));
  assert.throws(()=>Board.remove(data,lib,board.id));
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
  assert.throws(()=>Board.connect(occupied,lib,ref('F1'),ref('E2')),/occupied/i);
  // A malformed imported document still has to fail independently of the editor.
  occupied.circuit.links.push({id:'invalid',kind:'jumper',a:ref('F1'),b:ref('E2')});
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

async function exerciseStore(instance) {
  // Runs in a fresh test database in the browser or a Node IndexedDB test double.
  const vfs=instance || await VirtualFileSystem.open({databaseName:'design-tests-'+crypto.randomUUID()});
  const expect=(value,message)=>{ if (!value) throw Error(message); };
  try {
    const store=DeckDesignStore.open(vfs,'circuits',data=>DeckBoard.check(data,DeckCircuitCatalog,DeckCircuit));
    expect((await store.list()).entries.length===0,'Gallery should be empty');
    const original=await store.create('New',DeckBoard.create(DeckCircuitCatalog));
    const id=original.data.id;
    const stale=await store.read(id), notices=[];
    const one=store.session(original),two=store.session(stale);
    two.subscribe(()=>notices.push(two.status));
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
    try { await store.session(stale,{confirmed:true}).save(stale.data); } catch (e) { rejected=e.code==='ESTALE'; }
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
    const controls=()=>click('[data-side=controls]');
    const instrument=async name=>{
      await find('#sim-run').waitFor();
      if (await find('#wb-dock').isHidden()) await click('#wb-laboratory');
      await click('[data-dock='+name+']');
    };
    async function saveAndReplay() {
      await instrument('runs');
      await click('#sim-save');
      await find('#sim-restore').waitFor();
      await find('#sim-save:enabled').waitFor();
      await page.reload();
      await instrument('runs');
      await click('#sim-restore');
      await controls();
    }
    const create=async()=>{
      await click('#new-design [type=submit]');
      await page.waitForURL(/\.html\?edit=design-/);
      if (new URL(page.url()).pathname.endsWith('/user_circuits.html')) await controls();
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
    await waitForText('#sim-state','Idle');
    assert.equal(await find('#sim-run').innerText(),'Run');
    await controls();
    await click('#sim-support summary');
    for (const width of [375,1024,1440]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await page.evaluate(()=>{
        const panel=document.querySelector('#simulate'),scroller=document.querySelector('#wb-panels');
        const box=node=>node.getBoundingClientRect();
        const visible=()=>{
          const frame=box(document.querySelector('#sim-transport'));
          return ['sim-state','sim-run','sim-step','sim-stop','sim-reset'].every(id=>{
            const rect=box(document.getElementById(id));
            return rect.width && rect.height && rect.top>=frame.top && rect.bottom<=frame.bottom && rect.left>=0 && rect.right<=innerWidth;
          });
        };
        scroller.scrollTop=0;
        const fits=document.documentElement.scrollWidth<=innerWidth && panel.scrollWidth<=panel.clientWidth+1 &&
          visible() && box(document.querySelector('#sim-reset')).bottom<=box(document.querySelector('#sim-support')).top;
        scroller.scrollTop=scroller.scrollHeight;
        const pinned=visible();
        scroller.scrollTop=0;
        return fits && pinned;
      }),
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
      await saveAndReplay();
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
        await click('[data-side=inspect]');
        await find('#sim-probe').selectOption('breadboard/C5');
        await controls();
        await waitForText('#sim-d9','2.03 V');
        await find('#circuit-board .sim-bulb[data-lit=true]').waitFor();
        await click('#sim-stop');
      } else {
        await click('#sim-run');
      }
      await waitForText('#sim-state','Stopped');
      const count=type.endsWith('--chain')?32:16;
      if (!led) assert.equal(await find('#sim-displays circle[data-lit=true]').count(),count);
      await saveAndReplay();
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
    await instrument('power');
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
    await instrument('power');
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
    await saveAndReplay();
    await waitForText('#sim-state','Stopped');
    await waitForText('#sim-serial','Received 0x1234');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-serial-servo');
    await create();
    await waitForText('#sim-title','D1 Mini');
    await click('#sim-run');
    await waitForText('#sim-serial','Send L, C or R');
    await instrument('serial');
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
    await saveAndReplay();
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
    await saveAndReplay();
    await waitForText('#sim-state','Stopped');
    await waitForText('#sim-world-readings strong','160 mm');
    await click('#sim-reset');
    await instrument('world');
    await click('#sim-terrain > summary');
    await find('#sim-terrain-layout').selectOption('course');
    await find('#sim-world-objects [data-object="1"]').waitFor();
    assert.equal(await find('#sim-world-objects g').count(),3);
    await find('#sim-terrain-x').fill('45');
    await find('#sim-terrain-x').press('Tab');
    await click('#circuit-done');
    await find('#list .circuit-preview').first().click();
    await instrument('world');
    await click('#sim-terrain > summary');
    assert.equal(await find('#sim-terrain-x').inputValue(),'45');
    await click('#circuit-done');
    await find('#try-breadboard').selectOption('simulation-pan-tilt');
    await create();
    await click('#sim-run');
    await page.waitForFunction(()=>parseFloat(document.querySelector('#sim-clock').textContent)>.42);
    await click('#sim-stop');
    await waitForText('#sim-state','Stopped');
    await instrument('signals');
    await find('#sim-channel').selectOption('pan/angle');
    assert.match(await find('#sim-channel-value').textContent(),/°$/);
    assert.match(await find('#sim-channel-line').getAttribute('d'),/^M.*L/);
    assert.match(await find('#sim-channel-range').textContent(),/Min .*Max /);
    const csv=page.waitForEvent('download');
    await click('#sim-channel-export');
    const download=await csv;
    assert.equal(download.suggestedFilename(),'simulation-pan-angle.csv');
    assert.match(fs.readFileSync(await download.path(),'utf8'),/^ms,value\n\d+,-?\d/);
    await instrument('study');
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
    await saveAndReplay();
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
    await saveAndReplay();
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
    await click('#wb-scenes [data-view=board]');
    await find('#leg-stage').waitFor({state:'hidden'});
    await click('#wb-scenes [data-view=split]');
    await find('#leg-stage').waitFor();
    await find('#circuit-board').waitFor();
    await waitForText('#sim-phase','Complete');
    await waitForText('#sim-clock','5.763 s');
    assert.ok(parseFloat(await find('#leg-peak').textContent())>0);
    const legTrace=await find('#leg-angle').getAttribute('d');
    assert.ok(legTrace.length>300);
    await saveAndReplay();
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
    await saveAndReplay();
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
      await saveAndReplay();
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
    await click('[data-side=controls]');
    await click('#sim-step');
    await waitForText('#sim-out','5.00 V');
    await click('#sim-release');
    await waitForText('#sim-out','Floating');
    await click('[data-side=components]');
    const config='.component-configurator[open]';
    const addResistor='#electronics [data-definition=resistor]';
    const resistance=config+' [data-parameter=resistanceOhm]';
    await click(addResistor);
    await find(resistance+' input').fill('-1');
    assert.ok(await find(config+' button.primary').isDisabled());
    await page.keyboard.press('Escape');
    await find(config).waitFor({state:'detached'});
    assert.ok(await find('#undo').isDisabled());
    await click(addResistor);
    await find(resistance+' select').selectOption({label:'kΩ'});
    await find(resistance+' input').fill('4.7');
    await find(config+' [data-parameter=tolerancePercent] button').filter({hasText:'±5%'}).click();
    await find(config+' [data-parameter=powerW] button').filter({hasText:'250 mW'}).click();
    const stripes=selector=>find(selector+' [data-band]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-band')));
    const expectedBands=['Yellow','Violet','Red','Gold'];
    assert.deepEqual(await stripes(config+' .parameter-visual'),expectedBands);
    await click(config+' button.primary');
    await waitForText('#placed','4.7 kΩ');
    assert.deepEqual(await stripes('#circuit-board [data-part=resistor]'),expectedBands);
    await click('#undo');
    assert.equal(await find('#placed button').count(),1);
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
    await click('#tool-wire');
    await click(pico);
    await click('[data-end="breadboard/A30"]');
    assert.match(await find('[data-link]').getAttribute('aria-label'),/breadboard\/B1.* ↔ breadboard\/A30/);
    await click('#tool-select');
    await find('[data-socket="breadboard/A30"]').dragTo(find('[data-end="breadboard/A28"]'));
    await find('[data-socket="breadboard/A28"]').waitFor();
    await click('#undo');
    await find('[data-socket="breadboard/A30"]').waitFor();
    await find('#circuit-board').press('Control+Shift+z');
    await find('[data-socket="breadboard/A28"]').waitFor();
    await find('#circuit-board').press('Control+z');
    await find('[data-socket="breadboard/A30"]').waitFor();
    await click('#undo');
    await click('[data-side=wires]');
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
    await find('#list article').first().waitFor();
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
    await click('[data-side=wires]');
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
    await click('.model-toolbar [data-action=browse]');
    await find('#picker[open]').waitFor();
    await click('#picker [data-library=electronics]');
    await find('#picker .choose-variant').first().click();
    await find(config+' [data-parameter=frame] select').selectOption('140 × 150');
    await find(config+' [data-parameter=depth] select').selectOption('25');
    await waitForText(config+' .parameter-summary','140');
    await page.setViewportSize({width:375,height:740});
    assert.ok(await find(config).evaluate(node=>node.scrollWidth<=node.clientWidth));
    await page.setViewportSize({width:1280,height:940});
    await page.keyboard.press('Escape');
    await find(config).waitFor({state:'detached'});
    assert.ok(await find('#picker[open]').isVisible());
    assert.equal(await instances.count(),count);
    await page.keyboard.press('Escape');
    await find('#picker').waitFor({state:'hidden'});
    assert.ok(await find('header').isHidden());
    await page.keyboard.press('Escape');
    assert.ok(await find('header').isVisible());
    await click('.edit-tools [data-action=duplicate]');
    assert.equal(await instances.count(),count+1);
    await click('.model-toolbar [data-action=done]');
    await click('#list article .edit-model');
    await instances.first().waitFor({state:'attached'});
    assert.equal(await instances.count(),count+1);
    await click('.model-toolbar [data-action=done]');
    await click('#add-design');
    await click('#new-design .design-tabs button:nth-child(2)');
    await click('.sources [data-source=robot-pan-tilt]');
    await create();
    await instances.first().waitFor({state:'attached'});
    await find('.edit-tools .instance').selectOption('deck');
    await click('.model-mechanism > summary');
    await waitForText('.mechanism-stats','Center of mass');
    assert.equal(await find('#model-driver').inputValue(),'pan');
    await find('#model-min').fill('-8');
    await find('#model-max').fill('9');
    await find('#model-body-mass').fill('13.8');
    await find('#model-mass-source').selectOption('measured');
    await click('#model-apply-joint');
    await waitForText('.model-mass','13.8 g · measured');
    await click('.model-toolbar [data-action=done]');
    await page.getByRole('link',{name:'Simulate',exact:true}).first().click();
    await find('.model-workspace[data-model-stage] .model-bench #bench').waitFor();
    assert(await find('#wb-board').isHidden());
    assert.match(page.url(),/user_models\.html\?view=design-/);
    assert.equal(await find('.model-connect').count(),0);
    await click('.model-perspectives [data-action=perspective-wiring]');
    await click('#wb-right [data-side=controls]');
    await click('#sim-assembly > summary');
    await waitForText('#sim-model-balance','Center of mass');
    await find('#sim-child').selectOption('deck');
    assert.equal(await find('#sim-min').inputValue(),'-8');
    assert.equal(await find('#sim-max').inputValue(),'9');
    assert.equal(await find('#sim-body-mass').inputValue(),'13.8');
    assert.equal(await find('#sim-mass-source').inputValue(),'measured');
    await find('#sim-min').fill('-5');
    await find('#sim-max').fill('6');
    await click('#sim-apply-joint');
    await click('.model-perspectives [data-action=perspective-model]');
    await click('.model-toolbar [data-action=done]');
    await find('#add-design').waitFor();
    assert.equal(await page.getByRole('link',{name:'New circuit',exact:true}).count(),0);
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
  checkModelHistory();
  checkHistoryControls();
  await checkBoards();
  const {database}=require('./check_infrastructure.cjs');
  const storage=vm.createContext({structuredClone,EventTarget,TextEncoder,TextDecoder,Uint8Array,Blob,crypto:require('node:crypto').webcrypto,
    IDBKeyRange:{bound:(lower,upper)=>({lower,upper})},DeckCircuitCatalog:lib,DeckBoard:Board,DeckCircuit:Circuit,DeckDesignStore:Store});
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../docs/lib/workspace/vfs.js'),'utf8'),storage);
  const exercise=vm.runInContext('('+exerciseStore.toString()+')',storage);
  await exercise(new storage.VirtualFileSystem({...database(),close(){}}));
  console.log('Verified VFS save ordering, stale writes and deletes, recovery, rename and isolation.');
  if (process.argv.includes('--browser')) await browserChecks();
}
main().catch(error=>{console.error(error);process.exitCode=1;});
