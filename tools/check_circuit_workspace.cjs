'use strict';

// Step 50. Keep the observations independent of which page owns a tool.
// This is one project, starting at a real guide and ending with the same
// circuit, program and simulated load in all three offline entry points.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {root,entries,database,offline,setupGuide,start,gestures,workerDriver}=require('./simulation/editor_host.cjs');
const guide='wiring/arduino-nano-v3-to-rotary-potentiometer.html';
const sketch=`void setup() {
  Serial.begin(115200);
  pinMode(A0, INPUT);
  pinMode(9, OUTPUT);
}
void loop() {
  int value = analogRead(A0);
  digitalWrite(9, value > 500 ? HIGH : LOW);
  Serial.println(value);
  delay(100);
}`;

async function run(host,lit) {
  const {workers,el,until}=host;
  const index=workers.length;
  await el('sim-run').click();
  await until(()=>workers[index]?.onmessage);
  const worker=workers[index];
  worker.deliver=await workerDriver(worker);
  const frame=await worker.deliver('start');
  assert.equal(el('sim-state').textContent,'Running');
  assert.equal(workers.length,index+1,'One Run action must start one worker');
  assert.equal(frame.serial[0].text,'512','Read the half-travel wiper with the saved sketch');
  if (lit!==undefined) {
    const led=frame.readings.find(r=>r.id==='led');
    const resistor=frame.readings.find(r=>r.id==='resistor');
    assert.equal(led.lit,lit);
    assert.ok(lit?led.ma>0:led.ma===0);
    assert.ok(Math.abs(led.ma-resistor.ma)<1e-6,'Both components carry the series current');
  }
  return worker;
}

function press(svg,target,props={}) {
  assert.ok(target);
  const event={pointerId:1,isPrimary:true,button:0,clientX:440,clientY:290,target,...props};
  svg.emit('pointerdown',event);
  svg.emit('pointerup',event);
  assert.equal(svg.pointer,undefined);
}

function tap({svg},key,props) {
  const target=svg.querySelectorAll('[data-end]').find(n=>n.dataset.end===key);
  assert.ok(target,key);
  press(svg,target,props);
}

async function sidePanel({el},name) {
  const tabs=el('bench').querySelectorAll('[data-side]');
  await tabs.find(b=>b.dataset.side===name).click();
  for (const b of tabs) assert.equal(b['aria-pressed'],String(b.dataset.side===name));
  const panels=['wb-inspector','components','wires','wb-controls'];
  assert.equal(panels.filter(id=>!el(id).hidden).length,1);
}

function mode(host,value) {
  assert.equal(host.svg['data-tool'],value);
  for (const id of ['select','wire','probe','pan'])
    assert.equal(host.el('tool-'+id)['aria-pressed'],String(id===value));
}

// Each action is delivered to the same control in all three hosts. Use
// the saved revision to check that the board really accepted the changes.
async function interaction(file,db,id,path) {
  const host=await start(file,db,id,path);
  const {svg,el,undo,redo,store,until,context,window}=host;
  const read=async()=>(await store.read(id)).data;
  const before=await read(),{drag,plug,point}=gestures(host,before);
  const key=(key,props)=>svg.emit('keydown',{key,...props});
  const touch={pointerType:'touch'};
  const selected=()=>svg.querySelectorAll('[data-current]');
  mode(host,'select');
  const pot=svg.querySelectorAll('[data-part]').find(p=>p.dataset.part==='potentiometer');
  press(svg,pot,{...touch,timeStamp:300});
  assert.ok(selected().includes(pot));
  const dialog=()=>context.document.body.querySelectorAll('dialog').at(-1);
  assert.ok(!dialog());
  press(svg,pot,{...touch,timeStamp:490});
  assert.ok(dialog().open);
  dialog().emit('cancel');
  key('Escape');
  assert.equal(selected().length,0);
  // Starting from Inspect must not reuse a previous manual rail assertion.
  el('wire-kind').value='rail';
  tap(host,'breadboard/A29',touch);
  await el('inspect-wire').click();
  mode(host,'wire');
  assert.equal(el('wire-kind').value,'auto');
  await el('wire-contact').firstChild.click();
  assert.equal(el('inspect-wire').textContent,'Continue wiring');
  await el('inspect-wire').click();
  assert.equal(el('pick-pin').textContent,'Connect to this contact');
  key('Escape');
  key('v');
  assert.ok(undo.disabled && !plug('A29'));
  // A change of tool mid-drag releases capture and discards the preview.
  svg.emit('pointerdown',{...point('I5'),...touch,target:plug('I5')});
  svg.emit('pointermove',{...point('A19'),...touch});
  await el('tool-pan').click();
  svg.emit('pointerup',{...point('A19'),...touch});
  mode(host,'pan');
  assert.ok(!svg.pointer && plug('I5'));
  const initial=svg.viewBox;
  drag('I5','A19');
  assert.notEqual(svg.viewBox,initial);
  key('Home');
  key('v');
  svg.emit('pointerdown',{...point('I5'),target:plug('I5')});
  svg.emit('pointermove',point('A19'));
  key('p');
  svg.emit('pointerup',point('A19'));
  assert.ok(!svg.pointer && plug('I5'));
  mode(host,'probe');
  tap(host,'potentiometer/2',touch);
  await until(()=>el('sim-probe').value==='potentiometer/2');
  for (const scale of ['+','-']) {
    key(scale);
    drag('I5','A19');
    assert.ok(plug('I5') && undo.disabled && redo.disabled);
  }
  key('w');
  mode(host,'wire');
  tap(host,'breadboard/A29',touch);
  assert.equal(el('pick-pin').textContent,'Connect to this contact');
  if (file==='ide.html') {
    await el('studio-view').click();
    await el('studio-view').click();
  }
  for (const side of ['inspect','wires']) await sidePanel(host,side);
  mode(host,'wire');
  assert.equal(el('pick-pin').textContent,'Connect to this contact');
  key('Escape');
  assert.equal(el('pick-pin').textContent,'Start wire');
  assert.deepEqual(await read(),before);
  // Mix a named contact and a touch, rejecting two holes on one clip.
  el('from-part').value='breadboard';
  el('from-part').emit('change');
  el('from-pin').value='A29';
  await el('pick-pin').click();
  tap(host,'breadboard/B29',touch);
  await until(()=>!el('studio-circuit')?.disabled);
  assert.ok(undo.disabled && !plug('A29'));
  tap(host,'breadboard/A30',touch);
  await until(async()=>plug('A29') && plug('A30') && !undo.disabled &&
    (await read()).circuit.links.length===before.circuit.links.length+1);
  const added=(await read()).circuit.links.find(l=>l.a.join('/')==='breadboard/A29');
  assert.equal(added.kind,'jumper');
  assert.equal(added.b.join('/'),'breadboard/A30');
  async function deleteAndRestore(name) {
    // Send the key to the actual focus target, not always to the drawing.
    assert.ok(context.document.activeElement===svg,'A selected wire needs keyboard focus on the board');
    let handled=false;
    context.document.activeElement.emit('keydown',{key:name,preventDefault(){handled=true;this.defaultPrevented=true;}});
    assert.ok(handled,name+' must remove the selected connection');
    await until(async()=>!plug('A30') && !undo.disabled && (await read()).circuit.links.length===before.circuit.links.length);
    assert.equal(el('wire-edit').hidden,true);
    key('z',{ctrlKey:true});
    await until(async()=>plug('A29') && !redo.disabled && (await read()).circuit.links.some(l=>l.id===added.id));
  }
  // The new connection is selected while the Wire tool is still active.
  await deleteAndRestore('Backspace');
  key('v');
  press(svg,plug('A30'));
  assert.ok(selected().includes(plug('A29')) && selected().includes(plug('A30')));
  const end=el('wire-end');
  end.focus();
  end.value='a';
  end.emit('change');
  assert.ok(context.document.activeElement===end);
  for (const target of [el('wire-filter'),end,context.document.createElement('textarea')])
    for (const k of ['Delete','Backspace','p',' ','z']) el('bench').emit('keydown',{
      key:k,target,ctrlKey:k==='z',preventDefault(){assert.fail('Shortcut intercepted in '+target.tagName);}
    });
  svg.focus();
  for (const props of [{repeat:true},{isComposing:true},{metaKey:true},{ctrlKey:true},{altKey:true}])
    key('Backspace',props);
  mode(host,'select');
  assert.ok(plug('A30') && !host.workers.length);
  await deleteAndRestore('Delete');
  const wireBody=svg.querySelectorAll('[data-link]').find(n=>n.dataset.link===added.id);
  press(svg,wireBody);
  await deleteAndRestore('Backspace');
  for (const name of ['Delete','Backspace']) {
    const row=el('links').children.find(n=>n.dataset.wire===added.id);
    row.focus();
    await row.click();
    await deleteAndRestore(name);
  }
  await undo.click();
  await until(async()=>!plug('A29') && undo.disabled && (await read()).circuit.links.length===before.circuit.links.length);
  assert.deepEqual((await read()).circuit,before.circuit);
  window.emit('pagehide');
  console.log(file+' · shared tools, double tap, pan, probe, cancellation, panel changes, named wiring and deletion.');
}

// Exercise a change at each end of the same jumper before saving. Keep
// both ends on their original clips so this also tests electrical continuity.
async function openGuide(db) {
  const url=new URL(guide,root);
  const href=fs.readFileSync(url,'utf8').match(/data-simulate href="([^"]+)"/)[1];
  const link=new URL(href,url),template=link.searchParams.get('template');
  assert.equal(link.pathname,new URL('simulation.html',root).pathname);
  assert.equal(template,'electronics_arduino_nano_v3--electronics_potentiometer');
  const host=setupGuide(template,db);
  const {el,until}=host;
  host.load('lib/workbench.js');
  await until(()=>host.session && el('sim-state').textContent==='Idle');
  const original=await host.run('DeckCircuitTemplates').clone(template);
  return {host,template,original};
}

async function launch(db,buildInGuide=false) {
  const {host,template,original}=await openGuide(db);
  const {el,until,vfs,store}=host;
  const {drag,plug}=gestures(host,original);
  host.session.setValue(sketch);
  if (buildInGuide) await tryCatalog(host);
  const worker=await run(host);
  if (buildInGuide) {
    const dial=el('sim-wiper');
    dial.value='20';
    dial.emit('input');
    assert.deepEqual((await worker.deliver('trigger')).operating,[20]);
    assert.equal(el('sim-operating-default').textContent,'Design · 50%');
    const dock=id=>el('bench').querySelectorAll('[data-dock]').find(b=>b.dataset.dock===id).click();
    await dock('lab');
    el('lab-tool').value='scope';
    el('lab-tool').emit('change');
    await el('lab-probes').firstChild.click();
    tap(host,'controller/19');
    await el('tool-select').click();
    await worker.deliver('tick');
    assert.equal(el('lab-right').textContent,'40 ms');
    await dock('program');
    assert.equal(host.session.getValue(),sketch);
    assert.ok(!worker.stopped && host.undo.disabled);
  }
  drag('C5','B5','pointercancel');
  drag('C5','D20'); // opposite end of the same lead
  drag('D20','E20'); // covered by the potentiometer
  assert.ok(plug('C5') && plug('D20') && host.undo.disabled && !worker.stopped);
  drag('C5','B5');
  assert.ok(plug('B5') && !plug('C5') && worker.stopped);
  assert.ok(el('sim-wiper').disabled && +el('sim-wiper').value===50);
  assert.ok(el('wb-time').disabled && !+el('wb-time').max);
  drag('D20','B20');
  assert.ok(plug('B5') && plug('B20') && !plug('D20'));
  await host.undo.click();
  assert.ok(plug('B5') && plug('D20'));
  await host.redo.click();
  assert.ok(plug('B5') && plug('B20'));
  assert.equal(host.session.getValue(),sketch);
  if (buildInGuide) {
    await build(host);
    await run(host,true);
    assert.equal(host.session.getValue(),sketch);
    console.log('Temporary guide · built and ran the LED branch in memory before saving.');
  }
  assert.deepEqual(await vfs.ls('/'),[]);
  await el('wb-keep').click();
  await until(()=>host.redirect);
  const id=host.redirect.searchParams.get('circuit');
  const {data}=await store.read(id);
  const result=host.run('DeckCircuitSession').check(data)[0];
  const plan=host.run('DeckSimulationSync').plan(result,data.layout.simulation);
  const sources=host.run('DeckSources').open(vfs,id,plan);
  const path=await sources.read();
  assert.equal(await sources.source(path),sketch);
  assert.ok(result.connected(['breadboard','B5'],['potentiometer','2']));
  assert.ok(result.connected(['breadboard','B20'],['controller','19']));
  if (buildInGuide) await assembled(host,id);
  assert.deepEqual(await host.run('DeckCircuitTemplates').clone(template),original);
  host.window.emit('pagehide');
  console.log('Guide · moved both ends, kept the source draft and saved an independent project.');
  return {id,path};
}

// Exercise the real picker, including generators with unfinished nominal
// values. A blocked draft must be undoable without losing the open sketch.
async function tryCatalog({el,context,undo,session}) {
  await el('add-component').click();
  const library=el('electronics');
  for (const item of library.children) {
    const key=item.dataset.definition;
    await item.click();
    const dialog=context.document.body.querySelectorAll('dialog').at(-1);
    if (dialog) await dialog.querySelectorAll('form')[0].emit('submit');
    assert.ok(!dialog?.open && !undo.disabled && !el('component-detail').hidden,key);
    await undo.click();
    assert.ok(undo.disabled && el('sim-state').textContent==='Idle',key);
    assert.equal(session.getValue(),sketch,key);
  }
  console.log('Temporary guide · inserted and undid all '+library.childElementCount+' library choices.');
}

// The same controls must also work in a temporary guide before it has a
// file. In Studio wait for the confirmed write after each pointer action.
async function build(host) {
  const {el,context,until}=host;
  const ready=()=>until(()=>!el('studio-circuit')?.disabled);
  const add=key=>el('electronics').children.find(b=>b.dataset.definition===key).click();
  await el('add-component').click();
  assert.ok(!el('components').hidden);
  await add('resistor');
  const form=context.document.body.querySelectorAll('dialog').at(-1).querySelectorAll('form')[0];
  form.querySelectorAll('button').find(b=>b.textContent==='1 kΩ').click();
  await form.emit('submit');
  await add('led');
  await ready();
  await el('tool-wire').click();
  el('wire-kind').value='auto';
  for (const [a,b] of connections) {
    tap(host,a);
    tap(host,b);
    await ready();
  }
  mode(host,'wire');
  await el('tool-select').click();
  await until(()=>el('sim-state').textContent==='Idle');
}

const connections=[
  ['controller/12','resistor/1'],['resistor/2','led/anode'],['led/cathode','controller/4']
];
async function assembled(host,id) {
  await host.until(async()=>{
    const {data}=await host.store.read(id);
    const result=host.run('DeckCircuitSession').check(data)[0];
    return connections.every(([a,b])=>result.index.has(a) && result.index.has(b) &&
      result.connected(a.split('/'),b.split('/')));
  });
  const {data}=await host.store.read(id);
  assert.equal(data.circuit.instances.find(p=>p.id==='resistor').parameters.resistanceOhm,1000);
  return data;
}

async function editParts(host,id,path) {
  const {el,run,undo,redo,store,window,until,context,svg}=host;
  const read=async()=>(await store.read(id)).data;
  const before=await read();
  async function restoredTo(saved) {
    const current=await read();
    assert.deepEqual(current.circuit,saved.circuit);
    assert.deepEqual(current.layout,saved.layout);
  }
  const items=()=>el('electronics').children.map(n=>n.dataset.definition).filter(Boolean);
  function filter(group,words='') {
    el('part-group').value=group;
    el('part-group').emit('change');
    el('find-parts').value=words;
    el('find-parts').emit('input');
    return items();
  }
  await el('add-component').click();
  const definitions=Object.keys(run('DeckCircuitCatalog.definitions')).sort();
  assert.deepEqual(items().sort(),definitions);
  for (const [key,page] of Object.entries(run('DeckPages.entries')))
    if (page.path.startsWith('electronics/'))
      assert.equal(items().includes(key),!key.startsWith('pcb_perfboard_'),page.name);
  assert.equal(filter('Controllers').length,13);
  assert.deepEqual(filter('Controllers','nano .ino'),['electronics_arduino_nano_v3']);
  assert.ok(filter('Breadboard parts').includes('led'));
  assert.deepEqual(filter('Breadboard parts','830'),['electronics_breadboard_830']);
  assert.ok(!items().includes('motor_sg90'));
  assert.ok(filter('Supporting parts').includes('capacitor'));
  for (const group of ['Devices','Configurable','Breadboard parts'])
    assert.deepEqual(filter(group,'axial resistor'),['resistor']);
  assert.deepEqual(filter('Configurable','potentiometer'),['electronics_potentiometer']);
  assert.equal(filter('All components','no-such-part').length,0);
  assert.equal(filter('All components').length,definitions.length);

  const add=key=>el('electronics').children.find(b=>b.dataset.definition===key).click();
  const placed=key=>el('placed').children.find(b=>b.dataset.instance===key);
  const form=()=>el('component-detail').querySelectorAll('form')[0];
  const field=name=>form().querySelectorAll('input,select').find(node=>node.name===name);
  const action=name=>form().querySelectorAll('button').find(b=>b.textContent===name).click();
  const pins=data=>[...data.circuit.links].filter(l=>l.kind==='seat' && l.a[0]==='resistor')
    .sort((a,b)=>a.a[1].localeCompare(b.a[1])).map(l=>l.b.join('/'));
  const status=el('wb-save')||el('studio-circuit-save');
  const ready=()=>until(()=>!el('studio-circuit')?.disabled && status.textContent==='Saved in this browser');
  const back=async()=>{
    assert.ok(!undo.disabled);
    await undo.click();
    await ready();
  };
  await sidePanel(host,'inspect');
  const boardSurface=()=>svg.querySelectorAll('[data-part]').find(p=>p.dataset.part==='breadboard');
  for (const timeStamp of [500,690]) press(svg,boardSurface(),{timeStamp,pointerType:'touch'});
  assert.equal(el('components').hidden,false);
  assert.equal(field('board-size').value,'electronics_mb102_breadboard');
  await placed('breadboard').click();
  assert.equal(field('board-size').value,'electronics_mb102_breadboard');
  field('board-size').value='electronics_breadboard_830';
  await form().emit('submit');
  await ready();
  const expanded=await read();
  assert.equal(expanded.circuit.instances.find(p=>p.id==='breadboard').definition,'electronics_breadboard_830');
  assert.deepEqual(expanded.circuit.links,before.circuit.links);
  assert(svg.querySelectorAll('[data-end]').some(node=>node.dataset.end==='breadboard/J63'));
  await back();
  await restoredTo(before);
  // There is no room beside the Nano for 22 more columns of paired pins.
  // Expansion and insertion must share a single saved undo step.
  await add('electronics_esp32_s3_devkitc_1');
  await ready();
  const grown=await read();
  const boardSize=d=>d.circuit.instances.find(p=>p.id==='breadboard').definition;
  assert.equal(boardSize(grown),'electronics_breadboard_830');
  assert.equal(grown.circuit.links.filter(l=>l.kind==='seat' && l.a[0]==='esp32_s3_devkitc_1').length,44);
  await back();
  await restoredTo(before);
  await redo.click();
  await ready();
  await restoredTo(grown);
  await placed('esp32_s3_devkitc_1').click();
  await action('Lift');
  await ready();
  await placed('breadboard').click();
  field('board-size').value='electronics_mb102_breadboard';
  await form().emit('submit');
  await ready();
  const loose=await read();
  assert.equal(boardSize(loose),'electronics_mb102_breadboard');
  await action('Fit loose parts');
  await ready();
  assert.equal(boardSize(await read()),'electronics_breadboard_830');
  await back();
  await restoredTo(loose);
  for (let i=0;i<3;i++) await back();
  await restoredTo(before);
  await add('resistor');
  const dialog=context.document.body.querySelectorAll('dialog').at(-1);
  dialog.querySelectorAll('button').find(b=>b.textContent==='1 kΩ').click();
  await dialog.querySelectorAll('form')[0].emit('submit');
  await until(async()=>placed('resistor') && pins(await read()).length===2);
  assert.equal(placed('resistor')['aria-pressed'],'true');
  const initial=await read();
  // Reject the whole edit when a requested socket is already covered.
  field('label').value='LED limiter';
  field('socket').value='H2';
  await action('4.7 kΩ');
  await form().emit('submit');
  await ready();
  assert.deepEqual(await read(),initial);
  field('socket').value='a26';
  await form().emit('submit');
  await ready();
  const moved=await read();
  const part=moved.circuit.instances.find(p=>p.id==='resistor');
  assert.equal(part.label,'LED limiter');
  assert.equal(part.parameters.resistanceOhm,4700);
  assert.deepEqual(pins(moved),['breadboard/A26','breadboard/A30']);
  await back();
  await restoredTo(initial);
  await redo.click();
  await ready();
  await action('Turn 180°');
  await ready();
  assert.deepEqual(pins(await read()),['breadboard/A30','breadboard/A26']);
  await action('Lift');
  await ready();
  assert.deepEqual(pins(await read()),[]);
  await action('Rotate 90°');
  await ready();
  assert.notEqual((await read()).layout.turns['@resistor'],moved.layout.turns['@resistor']);
  await back();
  await add('electronics_breadboard_830');
  await ready();
  await placed('resistor').click();
  const second=field('board').options.at(-1).value;
  assert.ok(second && second!=='breadboard');
  field('board').value=second;
  field('socket').value='A59';
  await form().emit('submit');
  await ready();
  assert.deepEqual(pins(await read()),[second+'/A63',second+'/A59']);
  await back();
  await back();
  await back();
  await back();
  await restoredTo(moved);
  window.confirm=()=>false;
  await action('Remove');
  assert.ok(placed('resistor'));
  window.confirm=()=>true;
  await action('Remove');
  await ready();
  assert.ok(!placed('resistor') && !svg.querySelectorAll('[data-part]').some(n=>n.dataset.part==='resistor'));
  await back();
  await restoredTo(moved);
  await back();
  await back();
  assert.ok(undo.disabled);
  const restored=await read();
  assert.deepEqual(restored.circuit,before.circuit);
  assert.deepEqual(restored.layout,before.layout);
  assert.equal(new TextDecoder().decode((await host.vfs.fileSystem.readFile(path)).bytes),sketch);
}

// Inspect the working branch, then find the displaced plug via the
// electrical diagnostic without already knowing its link ID or end.
async function inspectCircuit(file,db,id,path) {
  const host=await start(file,db,id,path);
  const {el,store,until,svg,workers,undo,window}=host;
  const read=async()=>(await store.read(id)).data;
  const before=await read(),{drag,plug}=gestures(host,before);
  const member=key=>el('inspect-members').children.find(b=>b.dataset.inspect===key);
  const choose=(field,value)=>{
    assert.ok(el(field).options.some(o=>o.value===value),field+' · '+value);
    el(field).value=value;
    el(field).emit('change');
  };
  const reading=()=>el('inspect-reading').textContent;
  const worker=await run(host,true);
  tap(host,'controller/12');
  assert.ok(!el('checks').hidden && !el('inspect-contact').hidden);
  assert.match(el('inspect-name').textContent,/controller\/12 · D9/);
  assert.match(el('inspect-detail').textContent,/Inserted in breadboard\/H5/);
  assert.equal(el('inspect-pin').value,'12');
  assert.ok(member('breadboard/I5') && member('breadboard/J5'));
  const signal=reading();
  assert.match(signal,/^\d+\.\d{3} V$/);
  member('breadboard/J5').click();
  assert.match(el('inspect-detail').textContent,/Clip .*No plug/);
  assert.equal(reading(),signal);
  assert.ok(!el('inspect-wire').disabled);
  choose('inspect-pin','I5');
  assert.match(el('inspect-detail').textContent,/Occupied.*Wired/);
  assert.ok(el('inspect-wire').disabled);
  assert.equal(el('inspect-part').value,'breadboard');
  assert.ok(el('net').children.some(b=>b.dataset.wire && b.textContent.includes('all states')));
  const selected=()=>svg.querySelectorAll('[data-current]').filter(n=>n.dataset.end).map(n=>n.dataset.end);
  assert.deepEqual(selected(),['breadboard/I5']);
  const named=el('inspect-name').textContent;
  // The actual plug covers its socket. Inspect the end using the wire
  // controls, without dispatching a click to a hidden terminal behind it.
  press(svg,plug('I5'));
  assert.equal(el('end-pin').value,'I5');
  await el('wire-contact').firstChild.click();
  assert.equal(el('inspect-name').textContent,named);
  await el('inspect-probe').click();
  await until(()=>el('sim-probe').value==='breadboard/I5');
  assert.equal(reading(),signal);
  assert.ok(!worker.stopped && undo.disabled);
  assert.deepEqual(await read(),before);
  await host.fit.click();
  drag('D19','B13');
  await until(()=>el('sim-state').textContent==='Blocked' && !el('studio-circuit')?.disabled);
  assert.ok(worker.stopped && !el('inspect-problem').hidden);
  assert.equal(reading(),'—');
  assert.match(el('inspect-block').textContent,/grounded rail/);
  await el('inspect-problem').click();
  assert.ok(!el('checks').hidden && el('inspect-probe').disabled);
  const issue=el('inspect-issues').children.find(b=>b.dataset.rule==='grounded-rail');
  assert.equal(issue.dataset.severity,'error');
  assert.equal(issue.dataset.state,'run');
  assert.equal(issue.querySelectorAll('button').length,2);
  let link;
  for (const contact of issue.querySelectorAll('button')) {
    contact.click();
    assert.ok(member('breadboard/B13'));
    link=el('net').children.find(b=>b.dataset.wire && b.textContent.includes('breadboard/B13'));
    assert.ok(link);
  }
  member('breadboard/B13').click();
  el('net').children.find(b=>b.dataset.wire===link.dataset.wire).click();
  assert.equal(el('end-pin').value,'B13');
  choose('end-pin','D19');
  await el('move-end').click();
  await until(async()=>plug('D19') && !el('studio-circuit')?.disabled && el('sim-state').textContent==='Idle' &&
    JSON.stringify((await read()).circuit)===JSON.stringify(before.circuit));
  assert.ok(el('inspect-problem').hidden && el('inspect-block').hidden);
  assert.equal(el('inspect-issues').childElementCount,0);
  assert.equal(workers.length,1);
  await run(host,true);
  assert.equal(new TextDecoder().decode((await host.vfs.fileSystem.readFile(path)).bytes),sketch);
  window.emit('pagehide');
  console.log(file+' · inspected the live net and its occupancy, traced the blocking fault, repaired its lead and restarted.');
}

async function checkFaultOverlay() {
  const db=database(),seed=offline('user_circuits.html','',db);
  const templates=seed.run('DeckCircuitTemplates');
  const {data}=await seed.store.create('Fault test',await templates.clone(templates.blink));
  const host=offline('user_circuits.html','?edit='+data.id,db);
  const {el,store,undo,window}=host;
  const saved=await store.read(data.id);
  await host.run('DeckDesigns.circuits()');
  await sidePanel(host,'controls');
  await host.until(()=>el('sim-state').textContent==='Idle');
  tap(host,'controller/12');
  const members=()=>el('inspect-members').children.map(n=>n.dataset.inspect);
  const physical=members();
  assert.ok(physical.includes('breadboard/I12'));
  const fault=el('sim-break');
  fault.checked=true;
  fault.emit('change');
  assert.match(el('inspect-simulated').textContent,/Open in simulation.*D9/);
  assert.equal(el('inspect-issues').firstChild.dataset.severity,'warning');
  assert.ok(!el('sim-run').disabled && undo.disabled);
  assert.deepEqual(members(),physical);
  fault.checked=false;
  fault.emit('change');
  assert.ok(el('inspect-simulated').hidden && undo.disabled);
  assert.equal(el('inspect-issues').childElementCount,0);
  assert.deepEqual((await store.read(data.id)).data,saved.data);
  window.emit('pagehide');
  console.log('Temporary D9 fault · separated simulated and physical paths, warning cleared without a write.');
}

async function stateChecks(file,db,id,path) {
  const seed=offline(file,'',db),entry=await seed.store.read(id);
  const draft=structuredClone(entry.data);
  draft.circuit.states.push('fault');
  seed.run('DeckPlacement').connect(draft,['breadboard','B13'],['breadboard','A19'],{state:'fault'});
  const persistence=seed.store.session(entry);
  persistence.save(draft);
  assert.ok(await persistence.flush());
  const host=await start(file,db,id,path);
  const {el,until,store,undo,window}=host;
  const before=await store.read(id);
  tap(host,'breadboard/B13');
  assert.match(el('inspect-detail').textContent,/No plug/);
  assert.ok(el('net').children.some(b=>b.textContent.includes('In fault only')));
  const group=el('inspect-issues').children.find(n=>n.tagName==='details');
  const issue=group.children.find(n=>n.dataset.rule==='grounded-rail');
  assert.equal(issue.dataset.state,'fault');
  assert.ok(!el('sim-run').disabled);
  await issue.querySelectorAll('button')[0].click();
  await until(()=>el('inspect-state').textContent==='fault' && !el('studio-circuit')?.disabled);
  const state=el('wb-state')||el('studio-circuit');
  assert.equal(state.value,file==='ide.html'?id+'/fault':'fault');
  assert.equal(el('sim-state').textContent,'Blocked');
  assert.ok(undo.disabled && el('sim-run').disabled);
  assert.ok(el('inspect-members').children.some(b=>b.dataset.inspect==='breadboard/B13'));
  state.value=file==='ide.html'?id+'/run':'run';
  await state.emit('change');
  await until(()=>el('sim-state').textContent==='Idle' && !el('studio-circuit')?.disabled);
  assert.equal(el('inspect-state').textContent,'run');
  assert.ok(!el('bench').hidden && !el('sim-run').disabled && undo.disabled);
  assert.equal(host.workers.length,0);
  assert.deepEqual((await store.read(id)).data,before.data);
  window.emit('pagehide');
  console.log(file+' · followed an inactive diagnostic into the correct state without changing the saved design.');
}

// Tick the real worker between changes of panel. An accidental pause message
// would replace the display acknowledgement and fail the next tick.
// A real Nano program drives the pan and tilt mechanism. Check the visible
// board, scope, telemetry and logger against the same captured worker frames.
async function perspectives() {
  const db=database(),seed=offline('user_circuits.html','',db);
  const {id}=await seed.run('DeckCircuitCreation').studio(seed.vfs,'simulation-pan-tilt',new Set());
  const {data}=await seed.store.read(id);
  const result=seed.run('DeckCircuitSession').check(data)[0];
  const plan=seed.run('DeckSimulationSync').plan(result,data.layout.simulation);
  const path=await seed.run('DeckSources').open(seed.vfs,id,plan).read();
  for (const file of Object.keys(entries)) {
    // The preceding host finished in Board view. Both routes honor the
    // same saved layout, so start each independent run from Split.
    await seed.vfs.put('simulation.layout',{view:'split'});
    const host=await start(file,db,id,path);
    const {el,svg,workers,until,undo,window}=host;
    const button=(key,value)=>el('bench').querySelectorAll('[data-'+key+']').find(b=>b.dataset[key]===value);
    const view=name=>button('view',name).click();
    const pin=()=>svg.querySelectorAll('[data-end]').find(n=>n.dataset.end==='tilt/PWM');
    const joint=()=>el('sim-joint-values').lastChild.lastChild.textContent;
    const slide=el('wb-time');
    const instrument=tool=>{el('lab-tool').value=tool;el('lab-tool').emit('change');};
    const samples=()=>Number(el('lab-results').firstChild.lastChild.firstChild.lastChild.textContent);
    function verify(frame,signal) {
      assert.equal(el('wb-frame').textContent,el('sim-clock').textContent);
      assert.equal(el('sim-clock').textContent,(frame.now/1000).toFixed(3)+' s');
      assert.equal(el('lab-right').textContent,frame.now+' ms');
      assert.equal(el('lab-error').textContent,'');
      assert.ok(el('lab-plot').children.length && !el('lab-export').disabled);
      assert.equal(joint(),frame.mechanism.find(b=>b.id==='cradle').value.toFixed(1)+'°');
      assert.equal(pin().dataset.signal,signal);
      assert.ok(pin()['data-lab-pin'].includes('A'));
    }
    assert.equal(el('wb-views').dataset.layout,'split');
    assert.ok(!el('wb-scenes').hidden && !el('wb-model').hidden && !el('wb-board').hidden);
    const scene=el('sim-model-scene'),projection=scene.firstChild;
    const body=id=>projection.children.find(n=>n.dataset.body===id);
    const part=id=>svg.querySelectorAll('[data-part]').find(n=>n.dataset.part===id);
    const pointer={target:body('pan'),button:0,pointerId:2,clientX:80,clientY:60};
    scene.emit('pointerdown',pointer);
    assert.equal(body('pan').pointer,2,'Capture must keep the original pick target');
    press(projection,body('pan'));
    scene.emit('pointerup',pointer);
    assert.ok('data-current' in part('pan'));
    assert.equal(el('wb-body').value,'pan');
    assert.equal(el('sim-probe').value,'pan/PWM');
    el('wb-body').value='tilt';
    el('wb-body').emit('change');
    assert.equal(el('sim-probe').value,'tilt/PWM');
    assert.ok('data-current' in part('tilt'));
    press(svg,part('tilt'));
    assert.ok('data-current' in body('tilt') && !('data-current' in body('pan')));
    if (file==='ide.html') await el('wb-instrument-toggle').click();
    else await el('wb-laboratory').click();
    await button('dock','lab').click();
    instrument('scope');
    el('lab-trigger').value='free';
    await view('model');
    assert.ok(el('wb-board').hidden);
    await el('lab-probes').firstChild.click();
    assert.equal(el('wb-views').dataset.layout,'split','Arming a probe reveals the board');
    mode(host,'probe');
    tap(host,'tilt/PWM');
    assert.equal(el('sim-probe').value,'tilt/PWM');
    assert.ok(el('lab-picker').hidden);
    await el('sim-step').click();
    await until(()=>workers[0]?.onmessage);
    const worker=workers[0],deliver=await workerDriver(worker);
    const first=await deliver('start');
    verify(first,'Low');
    await view('board');
    assert.ok(el('wb-model').hidden && !el('wb-board').hidden);
    await el('sim-step').click();
    const second=await deliver('step');
    verify(second,'High');
    await view('model');
    await button('dock','mechanics').click();
    assert.ok(!el('wb-mechanics').hidden && !el('sim-rigid').hidden);
    await el('sim-step').click();
    const third=await deliver('step');
    assert.notEqual(joint(),'0.0°');
    await view('split');
    await button('dock','lab').click();
    verify(third,'Low');
    const message=worker.message;
    assert.equal(+slide.max,2);
    await el('wb-prev').click();
    verify(second,'High');
    assert.equal(el('sim-state').textContent,'Review');
    assert.ok(el('sim-run').disabled && el('sim-step').disabled && el('sim-rigid-controls').inert);
    await view('model');
    slide.value='0';
    slide.emit('input');
    await view('split');
    verify(first,'Low');
    instrument('logger');
    assert.equal(samples(),1,'The logger must exclude future samples');
    await el('wb-next').click();
    assert.equal(samples(),2);
    await el('wb-latest').click();
    assert.equal(samples(),3);
    assert.equal(worker.message,message,'Review must not send a worker command');
    assert.ok(!el('sim-step').disabled && !el('sim-rigid-controls').inert);
    assert.equal(+slide.max,2);
    instrument('scope');
    verify(third,'Low');
    await el('sim-run').click();
    await deliver('resume');
    assert.ok(slide.disabled && el('wb-prev').disabled);
    await view('board');
    await deliver('tick');
    assert.ok(workers.length===1 && !worker.stopped);
    await el('sim-reset').click();
    assert.ok(slide.disabled && !+slide.max && worker.stopped && undo.disabled);
    assert.ok(el('lab-export').disabled && !pin().dataset.signal);
    assert.deepEqual(structuredClone((await host.store.read(id)).data),structuredClone(data));
    window.emit('pagehide');
    console.log(file+' · one Nano clock for split view, servo motion, PWM, scope, frame review and logger.');
  }
}

// Follow DUO through release from its stand under the real Pico program.
// The pose and joint history must jump back to the held state together.
async function robotReview() {
  const db=database(),seed=offline('user_circuits.html','',db);
  const design=await seed.run('DeckCircuitTemplates').starter('robot-duo');
  const {data}=await seed.store.create('Robot review',design);
  const host=await start('user_circuits.html',db,data.id,'');
  const {el,workers,until,window}=host;
  const view=name=>el('bench').querySelectorAll('[data-view]').find(b=>b.dataset.view===name).click();
  assert.ok(!el('leg-stage').hidden && el('sim-robot').checked);
  assert.equal(design.layout.simulation.duo.cycles,1);
  assert.equal(el('sim-cycles').value,'continuous','Open existing one-cycle circuits in live mode');
  const gait=el('sim-gait');
  assert.equal(gait.value,'high');
  assert.match(el('sim-fast-walk').textContent,/High step/);
  gait.value='fast';
  await gait.emit('change');
  assert.match(el('sim-fast-walk').textContent,/Fast walk/);
  gait.value='high';
  await gait.emit('change');
  assert.equal(gait.value,'high');
  const track=el('sim-track');
  assert.equal(track.value,'ridges');
  assert.equal(el('sim-world-objects').children.length,4);
  assert.ok(!track.disabled);
  track.value='flat';
  await track.emit('change');
  assert.equal(el('sim-world-objects').children.length,0);
  assert.equal(track.value,'flat');
  track.value='ridges';
  await track.emit('change');
  assert.equal(el('sim-world-objects').children.length,4);
  assert.ok(el('sim-cell').checked && !el('sim-cell-label').hidden);
  assert.match(el('sim-leg-mass').textContent,/269\.65 g moving · 44\.7 g cell/);
  assert.match(el('sim-code').textContent,/def walk\(stance, u, v, scale\):/);
  assert.equal(el('wb-views').dataset.layout,'split');
  await el('wb-robot').click();
  assert.equal(el('wb-robot')['aria-pressed'],'true');
  await el('wb-laboratory').click();
  el('lab-tool').value='scope';
  el('lab-tool').emit('change');
  el('lab-trigger').value='free';
  await el('sim-run').click();
  await until(()=>workers[0]?.onmessage);
  const deliver=await workerDriver(workers[0]);
  const first=await deliver('start');
  assert.ok(first.leg.held);
  await view('board');
  for (let i=0;i<80;i++) await deliver('tick');
  await view('model');
  await el('sim-run').click();
  const last=await deliver('pause');
  assert.ok(!last.leg.held);
  assert.ok(gait.disabled);
  const clearance=state=>'Clearance L / R '+state.leg.clearanceMm.map(n=>n.toFixed(1)).join(' / ')+' mm';
  assert.equal(el('robot-clearance').textContent,clearance(last));
  assert.ok(track.disabled);
  assert.match(el('robot-trim').textContent,/Roll correction [+-]?\d+\.\d+°/);
  assert.ok(el('robot-correction').d.length>30);
  const height=()=>el('robot-height').textContent,trace=()=>el('leg-angle').d;
  const distance=()=>el('leg-range').textContent.split(' · ')[0];
  const moving=trace();
  assert.ok(moving.length>100);
  assert.equal(height(),last.leg.position[2].toFixed(1)+' mm');
  assert.notEqual(height(),first.leg.position[2].toFixed(1)+' mm');
  el('wb-time').value='0';
  el('wb-time').emit('input');
  await view('split');
  assert.equal(el('sim-state').textContent,'Review');
  assert.equal(el('robot-support').textContent,'Held');
  assert.equal(el('robot-clearance').textContent,clearance(first));
  assert.equal(el('robot-trim').textContent,'Roll correction —');
  assert.equal(el('robot-correction').d,'');
  assert.equal(height(),first.leg.position[2].toFixed(1)+' mm');
  assert.equal(distance(),'Forward 0.0 mm');
  assert.notEqual(trace(),moving);
  assert.equal(el('lab-right').textContent,first.now+' ms');
  await el('bench').querySelectorAll('[data-dock]').find(b=>b.dataset.dock==='world').click();
  assert.ok(!el('wb-world').hidden && !el('sim-environment').hidden);
  assert.equal(el('sim-world-state').textContent,'Review');
  assert.ok(el('sim-world-save').disabled);
  assert.ok(!el('wb-board').inert && !el('wb-board').hidden && !el('wb-model').hidden);
  await el('wb-latest').click();
  assert.equal(trace(),moving);
  assert.equal(el('sim-world-state').textContent,'Paused');
  assert.equal(height(),last.leg.position[2].toFixed(1)+' mm');
  assert.equal(workers.length,1);
  await el('sim-run').click();
  let resumed=await deliver('resume');
  assert.equal(resumed.now,last.now);
  while (resumed.now<6600) resumed=await deliver('tick');
  assert.equal(el('sim-state').textContent,'Running');
  assert.equal(resumed.active,6);
  assert.equal(resumed.calibration,100);
  assert.ok(-resumed.leg.position[1]>40);
  assert.match(el('leg-range').textContent,/Mean [\d.]+ mm\/s/);
  assert.equal(distance(),'Forward '+(-resumed.leg.position[1]).toFixed(1)+' mm');
  await el('sim-stop').click();
  const stopped=await deliver('stop');
  assert.ok(stopped.done && stopped.continuous && workers[0].stopped);
  assert.equal(stopped.now,resumed.now);
  assert.equal(el('sim-state').textContent,'Stopped');
  await until(()=>!el('sim-save').disabled);
  await el('sim-save').click();
  const record=await host.run('DeckRecording').open(host.vfs,data.id).read();
  assert.equal(record.run.continuous,true);
  assert.equal(record.run.now,stopped.now);
  el('sim-cycles').value='1';
  el('sim-cycles').emit('change');
  await el('sim-run').click();
  await until(()=>workers[1]?.onmessage);
  const finite=await workerDriver(workers[1]);
  assert.equal((await finite('start')).continuous,false);
  await el('sim-stop').click();
  await finite('stop');
  assert.equal(el('sim-restore').hidden,false);
  await el('sim-restore').click();
  await until(()=>workers[2]?.onmessage);
  const replay=await workerDriver(workers[2]);
  let frame=await replay('start');
  assert.equal(el('sim-cycles').value,'continuous');
  while (!frame.done && frame.now<=stopped.now) frame=await replay('tick');
  assert.ok(frame.done && frame.replaying);
  assert.equal(frame.now,stopped.now);
  assert.deepEqual(frame.leg,stopped.leg);
  assert.equal(distance(),'Forward '+(-stopped.leg.position[1]).toFixed(1)+' mm');
  assert.equal(el('sim-cycles').value,'1','Restore the next live choice after replay');
  await el('sim-fast-walk').click();
  assert.equal(el('sim-cycles').value,'continuous');
  assert.equal(el('sim-scale').value,'1');
  const select=el('sim-duo-target');
  assert.equal(select.options.length,13);
  assert.equal(select.value,'electronics_raspberry_pi_pico2');
  const switchTo=async (id,source)=>{
    select.value='electronics_'+id;
    await select.emit('change');
    await until(()=>el('sim-code').textContent.includes(source) && !el('sim-run').disabled && !el('sim-copy-source').disabled);
    assert.equal(el('sim-scale').value,'1');
    assert.equal(el('sim-cycles').value,'continuous');
    assert.ok(el('sim-cell').checked);
  };
  await switchTo('arduino_nano_v3','void setup()');
  await el('sim-copy-source').click();
  await until(()=>el('sim-source').value.endsWith('.ino'));
  const saved=el('sim-source').value;
  await switchTo('esp32_s3_devkitc_1','Wire.begin(8, 9)');
  assert.equal(el('sim-source').value,'');
  await switchTo('d1_mini_lite_esp8285','EXPANDER = true');
  assert.ok(el('sim-duo-adapter').textContent.includes('PCA9685'));
  await switchTo('raspberry_pi_4b','I2C(1, sda=Pin(2)');
  await switchTo('arduino_nano_v3','void setup()');
  assert.equal(el('sim-source').value,saved);
  await el('sim-run').click();
  await until(()=>workers[3]?.onmessage);
  const nano=await workerDriver(workers[3]);
  let live=await nano('start');
  assert.ok(select.disabled);
  assert.ok(track.disabled && track.value==='ridges');
  while (live.now<3450) live=await nano('tick');
  assert.equal(live.active,6);
  assert.ok(live.leg.clearanceMm[0]>10 && live.leg.clearanceMm[1]<.5);
  assert.equal(el('robot-clearance').textContent,clearance(live));
  assert.match(el('robot-ground').textContent,/Ramp 1/);
  assert.ok(el('robot-raised').d.length>0);
  while (live.now<5500) live=await nano('tick');
  assert.ok(live.leg.meanForwardMmS>50 && live.feedback>90);
  await el('sim-stop').click();
  await nano('stop');
  assert.ok(!track.disabled && !gait.disabled);
  await switchTo('raspberry_pi_pico2','def walk(');
  assert.equal(el('sim-source').value,'');
  el('sim-cell').checked=false;
  el('sim-cell').emit('change');
  assert.match(el('sim-leg-mass').textContent,/224\.95 g moving/);
  window.emit('pagehide');
  console.log('DUO · review, pause, continuous walking, manual stop, saved timeline and bounded cycle selection.');
}

// A pair of floating dials produces no voltage edges. The board and bar
// still have to follow each part independently, including while paused.
async function independentDials() {
  const file='user_circuits.html',db=database(),seed=offline(file,'',db);
  const B=seed.run('DeckBoard'),D=seed.run('DeckCircuitCatalog'),P=seed.run('DeckPlacement');
  const draft=B.create(D),part='electronics_potentiometer';
  const first=B.add(draft,D,part),second=B.add(draft,D,part,{resistanceOhm:2000,wiperPercent:80});
  const {data}=await seed.store.create('Dials',P.prepare(draft));
  const host=offline(file,'?edit='+data.id,db);
  const {el,until,workers,svg,window,undo}=host;
  await host.run('DeckDesigns.circuits()');
  await until(()=>el('sim-state').textContent==='Idle');
  await el('sim-step').click();
  await until(()=>workers[0]?.onmessage);
  const deliver=await workerDriver(workers[0]);
  const initial=await deliver('start');
  const picker=el('sim-operating-part'),range=el('sim-wiper');
  assert.ok(!picker.hidden && picker.value===first);
  picker.value=second;
  picker.emit('change');
  assert.equal(+range.value,80);
  range.value='20.5';
  range.emit('input');
  const frame=await deliver('trigger');
  assert.deepEqual(frame.edges,initial.edges);
  assert.deepEqual(frame.operating,[50,20.5]);
  const nodes=svg.querySelectorAll('[data-operate]');
  assert.deepEqual(nodes.map(n=>+n.querySelectorAll('[data-position]')[0].dataset.position),[50,20.5]);
  const target=nodes.find(n=>n.dataset.operate===first);
  // Inverse screen transform for a translated, scaled quarter turn.
  target.getScreenCTM=()=>({inverse:()=>({apply:(x,y)=>({x:(y-200)/2,y:(100-x)/2})})});
  svg.createSVGPoint=()=>({matrixTransform(m){return m?m.apply(this.x,this.y):this;}});
  press(svg,target,{clientX:-2,clientY:308});
  assert.deepEqual((await deliver('trigger')).operating,[100,20.5]);
  assert.equal(picker.value,first);
  assert.ok(undo.disabled && !workers[0].stopped);
  window.emit('pagehide');
}

async function switchInput() {
  const host=setupGuide('electronics_arduino_nano_v3--electronics_kcd1',database());
  const {el,until,workers,svg,window,undo}=host;
  host.load('lib/workbench.js');
  await until(()=>el('sim-state').textContent==='Idle');
  const control=el('sim-contact'),selector=el('wb-state');
  for (const [i,state] of ['open','closed'].entries()) {
    if (i) {
      selector.value=state;
      selector.emit('change');
      await until(()=>workers[0].stopped && el('sim-state').textContent==='Idle');
    }
    tap(host,'kcd1/tab0');
    assert.ok(el('inspect-simulated').hidden && el('sim-wiper').hidden);
    await el('sim-step').click();
    await until(()=>workers[i]?.onmessage);
    const deliver=await workerDriver(workers[i]);
    const initial=await deliver('start');
    assert.deepEqual(initial.operating,[!!i]);
    assert.equal(control.textContent,i?'Open switch':'Close switch');
    press(svg,svg.querySelectorAll('[data-operate]').find(n=>n.dataset.operate==='kcd1'));
    const changed=await deliver('trigger');
    assert.deepEqual(changed.operating,[!i]);
    assert.equal(changed.now,initial.now);
    assert.equal(el('sim-operating-reading').textContent,i?'5.000 V':'0.000 V');
    assert.equal(el('inspect-simulated').textContent,i?'kcd1 · Open · Design Closed':'kcd1 · Closed · Design Open');
    await control.click();
    const back=await deliver('trigger');
    assert.deepEqual(back.voltage,initial.voltage);
    assert.equal(selector.value,state);
    assert.ok(undo.disabled);
  }
  window.emit('pagehide');
  console.log('GPIO switch · live input from both initial states, shared inspector and unchanged wiring.');
}

async function operating(file,db,id,path) {
  const host=await start(file,db,id,path);
  const {el,svg,workers,until,undo,store,window}=host;
  const initial=(await store.read(id)).data;
  const range=el('sim-wiper'),reading=el('sim-operating-reading');
  const dial=()=>svg.querySelectorAll('[data-operate]').find(n=>n.dataset.operate==='potentiometer');
  const position=()=>Number(svg.querySelectorAll('[data-position]')[0].dataset.position);
  assert.ok(range.disabled && !el('sim-operating').hidden && !dial());
  const worker=await run(host,true);
  mode(host,'select');
  tap(host,'potentiometer/2');
  assert.ok(dial() && !range.disabled && position()===50);
  assert.equal(reading.textContent,'2.500 V · Last A0 512');
  const pointer={target:dial(),pointerId:5,isPrimary:true,button:0,pointerType:'touch',clientX:40,clientY:20};
  svg.emit('pointerdown',pointer);
  svg.emit('pointercancel',pointer);
  assert.equal(worker.message.type,'displayed');
  svg.emit('pointerdown',pointer);
  const low={...pointer,clientX:26,clientY:51};
  svg.emit('pointermove',low);
  const moved=await worker.deliver('trigger');
  svg.emit('pointerup',low);
  assert.ok(!svg.pointer && worker.message.type==='displayed' && undo.disabled);
  assert.equal(moved.now,20);
  assert.equal(position(),0);
  assert.equal(+range.value,0);
  assert.equal(el('inspect-simulated').textContent,'potentiometer · 0% · Design 50%');
  assert.equal(reading.textContent,'0.000 V · Last A0 512','Voltage changes before the next analogRead');
  const lit=f=>f.readings.find(r=>r.id==='led').lit;
  assert.ok(lit(moved));
  async function advance(deliver) {
    let frame;
    for (let i=0;i<5;i++) frame=await deliver('tick');
    return frame;
  }
  const off=await advance(worker.deliver);
  assert.ok(!lit(off) && off.serial.at(-1).text==='0');
  assert.equal(reading.textContent,'0.000 V · Last A0 0');
  range.value='75';
  range.emit('input');
  const raised=await worker.deliver('trigger');
  assert.equal(raised.now,120);
  assert.equal(position(),75);
  assert.equal(reading.textContent,'3.750 V · Last A0 0');
  const on=await advance(worker.deliver);
  assert.ok(lit(on) && on.serial.at(-1).text==='767');
  assert.equal(workers.length,1);
  await el('sim-run').click();
  await worker.deliver('pause');
  await el('sim-operating-default').click();
  assert.equal((await worker.deliver('trigger')).now,220);
  assert.equal(position(),50);
  assert.equal(reading.textContent,'2.500 V · Last A0 767');
  el('wb-time').value='0';
  el('wb-time').emit('input');
  assert.ok(!dial() && range.disabled && position()===0);
  const last=worker.message;
  range.emit('input');
  assert.equal(worker.message,last);
  await el('wb-latest').click();
  assert.ok(dial() && !range.disabled && position()===50);
  await el('sim-stop').click();
  const end=await worker.deliver('stop');
  assert.deepEqual(end.actions.map(a=>[a.ms,a.value.id,a.value.wiperPercent]),
    [[20,'potentiometer',0],[120,'potentiometer',75],[220,'potentiometer',50]]);
  assert.ok(worker.stopped && !dial() && range.disabled && !el('sim-replay').disabled);
  await el('sim-replay').click();
  await until(()=>workers[1]?.onmessage);
  const deliver=await workerDriver(workers[1]);
  const first=await deliver('start');
  assert.ok(first.replaying && range.disabled && !dial() && position()===0 && lit(first));
  const mid=await advance(deliver);
  assert.ok(!lit(mid) && position()===75);
  const final=await advance(deliver);
  assert.ok(final.done && lit(final));
  for (const key of ['now','actions','serial','adc','readings','edges','operating'])
    assert.deepEqual(final[key],end[key],file+' replay '+key);
  await el('sim-reset').click();
  assert.ok(range.disabled && +range.value===50 && !dial() && undo.disabled);
  assert.deepEqual((await store.read(id)).data,initial);
  window.emit('pagehide');
  console.log(file+' · live dial, sampled A0, LED, pause, review and exact replay without a design edit.');
}

async function synchronization(file,db,id,path) {
  const host=await start(file,db,id,path);
  const {el,svg,workers,until,undo,redo,store,window}=host;
  const saved=async()=>(await store.read(id)).data;
  const initial=await saved(),{plug,drag}=gestures(host,initial);
  const timer=el('sim-clock'),state=el('sim-state'),launch=el('sim-run');
  const terminal=()=>svg.querySelectorAll('[data-end]').find(n=>n.dataset.end==='breadboard/I5');
  const tab=async(key,value)=>el('bench').querySelectorAll('[data-'+key+']').find(b=>b.dataset[key]===value).click();
  const ready=()=>until(()=>!el('studio-circuit')?.disabled && !undo.disabled);
  assert.ok(!terminal().dataset.signal && !el('sim-transport').hidden);
  await sidePanel(host,'components');
  const worker=await run(host,true);
  let time=20;
  async function tick() {
    const frame=await worker.deliver('tick');
    time+=20;
    assert.equal(frame.now,time);
    assert.equal(timer.textContent,(time/1000).toFixed(3)+' s');
    assert.equal(state.textContent,'Running');
    assert.equal(launch.textContent,'Pause');
    assert.equal(workers.length,1);
    assert.ok(!worker.stopped && !el('sim-transport').hidden);
    assert.equal(terminal().dataset.signal,'High');
  }
  for (const name of ['components','wires','controls','inspect']) {
    await sidePanel(host,name);
    await tick();
  }
  if (file!=='ide.html') {
    await el('wb-laboratory').click();
    for (const name of ['serial','program','signals']) {
      await tab('dock',name);
      await tick();
    }
  } else {
    for (const hidden of [true,false]) {
      await el('studio-view').click();
      assert.equal(el('bench').hidden,hidden);
      await tick();
    }
  }
  press(svg,plug('I5'));
  const color=el('wire-colors').children.find(b=>b['aria-pressed']==='false');
  await color.click();
  await ready();
  await tick();
  await undo.click();
  await until(()=>!redo.disabled && !el('studio-circuit')?.disabled);
  await tick();
  await el('add-component').click();
  await el('placed').children.find(b=>b.dataset.instance==='led').click();
  const form=el('component-detail').querySelectorAll('form')[0];
  form.querySelectorAll('input').find(input=>input.name==='label').value='Indicator';
  await form.emit('submit');
  await ready();
  await until(async()=>(await saved()).circuit.instances.some(p=>p.id==='led' && p.label==='Indicator'));
  await tick();
  tap(host,'controller/12');
  assert.match(el('inspect-reading').textContent,/ V$/);
  await undo.click();
  await until(()=>!redo.disabled && !el('studio-circuit')?.disabled);
  await tick();
  assert.match(el('inspect-reading').textContent,/ V$/);
  svg.emit('keydown',{key:' '});
  await worker.deliver('pause');
  assert.equal(launch.textContent,'Resume');
  await el('sim-step').click();
  const frame=await worker.deliver('step');
  assert.equal(frame.now,time+10);
  assert.equal(state.textContent,'Paused');
  await launch.click();
  assert.equal((await worker.deliver('resume')).now,frame.now);
  time=frame.now;
  await tick();
  // Only hiding the document itself should suspend the clock. Returning
  // to the document must leave it paused until the user resumes the run.
  const {document}=host.context;
  document.hidden=true;
  document.emit('visibilitychange');
  assert.equal((await worker.deliver('pause')).now,time);
  document.hidden=false;
  document.emit('visibilitychange');
  assert.equal(state.textContent,'Paused');
  assert.equal(worker.message.type,'displayed');
  await host.fit.click();
  drag('D19','B13');
  await until(()=>state.textContent==='Blocked' && !el('studio-circuit')?.disabled);
  assert.ok(worker.stopped && launch.disabled && el('sim-step').disabled && el('sim-replay').disabled);
  assert.equal(timer.textContent,'');
  assert.equal(el('inspect-reading').textContent,'—');
  worker.onmessage({data:frame});
  assert.equal(state.textContent,'Blocked');
  assert.ok(!terminal().dataset.signal);
  await undo.click();
  await until(()=>state.textContent==='Idle' && !launch.disabled && !el('studio-circuit')?.disabled);
  assert.equal(workers.length,1);
  assert.deepEqual((await saved()).circuit,initial.circuit);
  await run(host,true);
  await el('sim-reset').click();
  assert.ok(workers[1].stopped && !terminal().dataset.signal);
  assert.equal(timer.textContent,'0.000 s');
  window.emit('pagehide');
  console.log(file+' · one live clock through panel changes, color, label, undo, step, stale frame, repair and reset.');
}

// A bad connection can temporarily remove the firmware target. Keep the
// actual editor session until the user explicitly closes the draft.
async function repairDraft(file,db,id,path) {
  const host=await start(file,db,id,path,true);
  const {el,until,undo,store,window}=host;
  const before=(await store.read(id)).data;
  const {drag}=gestures(host,before);
  await el('sim-open-program').click();
  const session=host.session;
  const edited=sketch.replace('Serial.println(value)','Serial.println(257)');
  session.setValue(edited);
  await el('program-compile').click();
  drag('D19','B13');
  await until(()=>el('sim-state').textContent==='Blocked');
  assert.ok(el('program-debug').disabled && el('program-save').disabled && el('sim-run').disabled);
  assert.equal(session.getValue(),edited);
  await undo.click();
  await until(()=>el('sim-state').textContent==='Idle' && !el('program-debug').disabled);
  await el('sim-open-program').click();
  assert.equal(host.session,session);
  assert.equal(host.workers.length,0);
  await el('sim-step').click();
  const drive=await workerDriver(host.workers[0]);
  assert.equal((await drive('start')).serial[0].text,'257');
  await el('sim-stop').click();
  await drive('stop');
  assert.ok(el('sim-save').disabled,'A draft recording needs a reproducible saved source');
  assert.equal(new TextDecoder().decode((await host.vfs.fileSystem.readFile(path)).bytes),sketch);
  window.emit('pagehide');
  assert.equal(host.context.document.listeners.get('deck2000-theme')?.size||0,0);
  console.log(file+' · preserved the unsaved program and editor through a fault, repair and restart.');
}

async function exercise(host,before,path) {
  const {el,store,until,svg,workers,undo,redo}=host;
  const read=async()=>(await store.read(before.id)).data;
  const {drag,plug}=gestures(host,before);
  const sockets=()=>svg.querySelectorAll('[data-plug]').map(p=>p.dataset.contact).sort();
  const initial=sockets();
  assert.ok(plug('B5') && plug('B20') && plug('I5'));
  const worker=await run(host,true);
  svg.emit('keydown',{key:' '});
  await worker.deliver('pause');
  assert.equal(el('sim-state').textContent,'Paused');
  svg.emit('keydown',{key:' '});
  await worker.deliver('resume');
  assert.equal(el('sim-state').textContent,'Running');
  await el('tool-probe').click();
  tap(host,'potentiometer/2');
  assert.equal(el('sim-probe').value,'potentiometer/2');
  await el('tool-wire').click();
  tap(host,'breadboard/A29');
  svg.emit('keydown',{key:'Escape'});
  assert.equal(el('pick-pin').textContent,'Start wire');
  assert.equal(el('sim-state').textContent,'Running');
  await el('tool-select').click();
  const history=[undo.disabled,redo.disabled];
  await host.clips.click();
  assert.ok('data-clips' in svg && host.clips['aria-pressed']==='true');
  await host.clips.click();
  assert.ok(!('data-clips' in svg) && host.clips['aria-pressed']==='false');
  await host.fit.click();
  const fit=svg.viewBox;
  await host.zoomOut.click();
  assert.notEqual(svg.viewBox,fit);
  await host.fit.click();
  assert.equal(svg.viewBox,fit);
  await host.zoomIn.click();
  assert.notEqual(svg.viewBox,fit);
  await host.fit.click();
  svg.emit('keydown',{key:'+'});
  const zoom=svg.viewBox;
  assert.notEqual(zoom,fit);
  // A probe, zoom, rejected drop and cancellation all leave the run intact.
  drag('I5','I13');
  drag('I5','A19','pointercancel');
  assert.ok(!worker.stopped);
  assert.deepEqual([undo.disabled,redo.disabled],history);
  assert.deepEqual(sockets(),initial);
  assert.deepEqual(await read(),before);
  drag('I5','A19'); // Disconnect the LED branch from D9 and return it to ground.
  await until(async()=>plug('A19') && !undo.disabled && (await read()).circuit.links
    .some(l=>l.a.join('/')==='breadboard/A19' || l.b.join('/')==='breadboard/A19'));
  assert.ok(!plug('I5') && worker.stopped);
  await until(()=>svg.querySelectorAll('[data-current]').includes(plug('A19')));
  assert.equal(svg.viewBox,zoom);
  assert.equal(el('sim-state').textContent,'Idle');
  const off=await run(host,false);
  worker.onmessage({data:{error:'Obsolete experiment'}});
  assert.equal(el('sim-state').textContent,'Running');
  await undo.click();
  await until(()=>plug('I5') && !redo.disabled);
  assert.ok(off.stopped);
  // A physically available socket can still cause an electrical fault.
  // This invalid circuit exists only in the isolated simulator test.
  drag('D19','B13');
  await until(()=>el('sim-state').textContent==='Blocked' && !undo.disabled);
  assert.match(el('sim-problem').textContent,/grounded rail/);
  assert.ok(!el('sim-problem').hidden && el('sim-run').disabled && el('sim-step').disabled);
  await el('sim-run').click();
  assert.equal(workers.length,2);
  await undo.click();
  await until(async()=>plug('D19') && !redo.disabled && el('sim-state').textContent==='Idle' &&
    JSON.stringify((await read()).circuit)===JSON.stringify(before.circuit));
  assert.deepEqual(sockets(),initial);
  assert.equal(svg.viewBox,zoom);
  const restored=await read();
  assert.deepEqual(restored.layout,before.layout);
  assert.equal(new TextDecoder().decode((await host.vfs.fileSystem.readFile(path)).bytes),sketch);
  let restarted=await run(host,true);
  assert.equal(el('sim-save').hidden,!!el('studio-circuit'));
  if (!el('sim-save').hidden) {
    // Saving a recording flushes the active circuit. Studio runs from
    // a source tab and deliberately leaves personal recordings alone.
    await el('sim-stop').click();
    const stopped=await restarted.deliver('stop');
    await until(()=>!el('sim-save').disabled);
    await el('sim-save').click();
    assert.match(el('sim-saved').textContent,/^Saved /);
    const recording=await host.run('DeckRecording').open(host.vfs,before.id).read();
    assert.equal(recording.run.now,stopped.now);
    assert.equal(el('sim-restore').hidden,false);
    restarted=await run(host,true);
  }
  // Back/forward cache keeps the mounted document but releases the worker.
  host.window.emit('pagehide',{persisted:true});
  assert.ok(restarted.stopped);
  host.window.emit('pageshow',{persisted:true});
  assert.deepEqual(sockets(),initial);
  assert.equal(svg.viewBox,zoom);
  host.window.emit('pagehide');
  assert.equal(svg.listeners.get('pointerdown').size,0);
  assert.equal(host.zoomIn.listeners.get('click').size,0);
  assert.equal(svg.children.length,0);
  for (const type of ['focus','beforeunload','pagehide'])
    assert.equal(host.window.listeners.get(type)?.size||0,0,'Retained window listener for '+type);
  for (const type of ['visibilitychange','click'])
    assert.equal(host.context.document.listeners.get(type)?.size||0,0,'Retained document listener for '+type);
  assert.equal(el('sim-study-body').listeners.get('input')?.size||0,0);
}

// Studio switches projects without navigating. Exercise a live switch,
// a pending drag and a template with no project attached, then return to
// the saved board. Never let a retired worker or gesture edit its successor.
async function switchProjects(db,id,path) {
  const seed=await start('ide.html',db,id,path);
  const servo='electronics_arduino_nano_v3--motor_sg90';
  const other=await seed.store.create('Second workspace',await seed.run('DeckCircuitTemplates').clone(servo));
  const blank=await seed.store.create('Bare board',seed.run('DeckBoard.create(DeckCircuitCatalog)'));
  seed.window.emit('pagehide');
  const host=await start('ide.html',db,id,path);
  const {el,window,svg,store,undo,redo}=host;
  const select=el('studio-circuit');
  const choose=async value=>{
    select.value=value;
    await select.emit('change');
    assert.ok(el('bench').hidden);
  };
  const before=await store.read(id);
  const {point,plug}=gestures(host,before.data);
  const subscriptions=()=>['beforeunload','focus','pageshow','pagehide'].map(type=>window.listeners.get(type)?.size||0);
  const counts=subscriptions();
  await el('wb-instrument-toggle').click();
  el('lab-tool').value='scope';
  el('lab-tool').emit('change');
  await el('lab-probes').firstChild.click();
  tap(host,'controller/12');
  await el('tool-select').click();
  const worker=await run(host,true);
  await worker.deliver('tick');
  assert.ok(+el('wb-time').max && svg.querySelectorAll('[data-lab-pin]').length);
  svg.emit('pointerdown',{...point('I5'),target:plug('I5')});
  svg.emit('pointermove',point('A19'));
  assert.equal(svg.pointer,1);
  await choose(other.data.id+'/run');
  assert.ok(worker.stopped && !svg.pointer);
  assert.ok(el('wb-dock').hidden && !+el('wb-time').max && el('wb-time').disabled);
  assert.ok(!svg.querySelectorAll('[data-lab-pin]').length && !el('lab-results').childElementCount);
  assert.equal(el('lab-probes').childElementCount,8);
  assert.ok(!plug('B5') && plug('I5'));
  assert.deepEqual(subscriptions(),counts);
  await el('studio-view').click();
  worker.onmessage({data:{error:'Retired project'}});
  svg.emit('pointerup',point('A19'));
  assert.ok(undo.disabled && redo.disabled && el('sim-problem').hidden);
  assert.deepEqual(structuredClone((await store.read(other.data.id)).data),structuredClone(other.data));
  await choose(servo);
  assert.equal(svg.children.length,0);
  assert.equal(el('placed').children.length,0);
  assert.equal(el('electronics').children.length,0);
  assert.ok(el('component-detail').hidden);
  assert.ok(undo.disabled && redo.disabled && el('studio-view').disabled);
  assert.equal(window.listeners.get('beforeunload').size,0);
  await choose(blank.data.id+'/run');
  assert.ok(!el('sim-step').disabled);
  await el('sim-step').click();
  const deliver=await workerDriver(host.workers.at(-1));
  await deliver('start');
  assert.equal(el('sim-state').textContent,'Paused');
  await el('sim-reset').click();
  assert.ok(!el('bench').hidden && el('studio-program').disabled);
  await el('add-component').click();
  await el('electronics').children.find(b=>b.dataset.definition==='electronics_arduino_nano_v3').click();
  await host.until(()=>!undo.disabled && !select.disabled);
  assert.equal((await store.read(blank.data.id)).data.circuit.instances.length,2);
  await undo.click();
  await host.until(()=>!redo.disabled && !select.disabled);
  assert.equal((await store.read(blank.data.id)).data.circuit.instances.length,1);
  await choose(id+'/run');
  await el('studio-view').click();
  mode(host,'select');
  assert.deepEqual(subscriptions(),counts);
  assert.equal(svg.listeners.get('pointerdown').size,1);
  assert.ok(plug('B5') && plug('B20'));
  assert.deepEqual((await store.read(id)).data,before.data);
  const next=await run(host,true);
  window.emit('pagehide');
  assert.ok(next.stopped);
  assert.deepEqual(subscriptions(),[0,0,0,0]);
  console.log('Project switching · stale frames and gestures discarded, one listener set, recovery and worker released.');
}

// A replacement mount must own the existing DOM exclusively, even if the
// previous owner calls dispose again after its replacement has drawn.
function remount(file,data) {
  const {run,svg,window,zoomIn}=offline(file);
  const workspace=run('DeckCircuitWorkspace'),title=run('DeckCircuitTemplates.title');
  const previous=workspace.mount({title});
  previous.open(data);
  previous.draw();
  assert.ok(svg.children.length);
  const next=workspace.mount({title});
  assert.ok(previous.signal.aborted && !previous.session && !svg.children.length);
  assert.throws(()=>previous.open(data),/closed/);
  next.open(data);
  next.draw();
  previous.dispose();
  assert.equal(svg.listeners.get('pointerdown').size,1);
  assert.equal(zoomIn.listeners.get('click').size,1);
  window.emit('pagehide');
  assert.ok(next.signal.aborted);
  assert.equal(zoomIn.listeners.get('click').size,0);
}

// Standalone navigation selects a specific circuit. Model-scoped discovery
// is exercised through the model workspace in check_model_electronics.
async function circuitNavigation() {
  const db=database(),seed=offline('user_circuits.html','',db);
  const model='design-'+'a'.repeat(32);
  const templates=seed.run('DeckCircuitTemplates');
  await seed.store.create('Unrelated',templates.blank());
  const design=await templates.starter('simulation-pan-tilt');
  design.layout.simulation.assembly.model=model;
  const create=async name=>(await seed.store.create(name,design)).data.id;
  const first=await create('First rig');
  await create('Second rig');
  const host=offline('simulation.html','?circuit='+first,db);
  host.load('lib/workbench.js');
  const {el,window}=host;
  await host.until(()=>!el('bench').hidden && el('sim-state').textContent==='Idle');
  assert.equal(el('wb-error').textContent,'');
  assert.equal(host.workers.length,0);
  assert.equal(el('wb-project').value,first);
  assert.equal(el('wb-assembly').href,new URL('user_models.html?edit='+model+'#from='+first,root).href);
  assert.equal(el('wb-views').dataset.layout,'split');
  await el('wb-design').click();
  assert.ok(el('wb-model').hidden && !el('wb-board').hidden);
  await el('wb-robot').click();
  assert.equal(el('wb-views').dataset.layout,'split');
  assert.equal(el('wb-robot')['aria-current'],'location');
  el('wb-instruments').checked=false;
  await el('wb-instruments').emit('change');
  assert.ok(el('wb-dock').hidden && !el('wb-model').hidden);
  assert.equal(el('wb-robot')['aria-current'],'location');
  await el('wb-design').click();
  assert.equal(el('wb-design')['aria-current'],'location');
  window.emit('pagehide');
  console.log('Standalone navigation opened the requested circuit and linked model without starting a worker.');
}

// The first navigation after the guide must be the deliberate save. Run
// the supplied program before modifying either the board or the source.
async function completeWorkflow() {
  const db=database(),{host,template,original}=await openGuide(db);
  const {el,session,workers,until,vfs,store}=host;
  const {drag,plug}=gestures(host,original);
  const guideCode=session.getValue();
  const view=async id=>{
    const button=el(id);
    assert.ok(!button.hidden && !button.disabled,id);
    await button.click();
    assert.equal(button['aria-current'],'location',id);
    assert.equal(host.session,session);
    assert.ok(!host.redirect);
  };
  const initial=await run(host);
  el('sim-wiper').value='20';
  el('sim-wiper').emit('input');
  let sample=await initial.deliver('trigger');
  while (sample.now<120) sample=await initial.deliver('tick');
  assert.equal(sample.adc[14],205);
  await view('wb-design');
  assert.ok(el('wb-dock').hidden && !el('components').hidden);
  await initial.deliver('tick');
  await build(host);
  assert.ok(initial.stopped);
  await view('sim-open-program');
  assert.ok(!el('wb-program').hidden);
  assert.equal(session.getValue(),guideCode);
  session.setValue(sketch);
  await view('wb-analysis');
  const electrical=el('bench').querySelectorAll('[data-dock]').find(b=>b.dataset.dock==='electrical');
  assert.ok(!electrical.hidden);
  await electrical.click();
  el('sim-electrical-fields').firstChild.lastChild.value='200';
  await el('sim-electrical-apply').click();
  assert.equal(el('sim-electrical-error').textContent,'');
  const lit=await run(host,true);
  await view('wb-design');
  await lit.deliver('tick');
  drag('I5','A19');
  assert.ok(lit.stopped && !plug('I5') && plug('A19'));
  const dark=await run(host,false);
  await view('wb-laboratory');
  el('lab-tool').value='scope';
  el('lab-tool').emit('change');
  await el('lab-probes').firstChild.click();
  tap(host,'controller/12');
  const frame=await dark.deliver('tick');
  assert.equal(el('lab-right').textContent,frame.now+' ms');
  assert.equal(el('lab-error').textContent,'');
  assert.ok(el('lab-plot').children.length && !el('lab-export').disabled);
  assert.equal(workers.length,3);
  assert.deepEqual(await vfs.ls('/'),[]);
  await el('wb-keep').click();
  await until(()=>host.redirect);
  const id=host.redirect.searchParams.get('circuit');
  const {data}=await store.read(id);
  assert.equal(data.layout.simulation.electrical.stepUs,200);
  assert.equal(data.circuit.instances.find(p=>p.id==='resistor').parameters.resistanceOhm,1000);
  const result=host.run('DeckCircuitSession').check(data)[0];
  assert.ok(!result.connected(['controller','12'],['resistor','1']));
  assert.ok(result.connected(['breadboard','A19'],['resistor','1']));
  const plan=host.run('DeckSimulationSync').plan(result,data.layout.simulation);
  const sources=host.run('DeckSources').open(vfs,id,plan),path=await sources.read();
  assert.equal(await sources.source(path),sketch);
  assert.deepEqual(await host.run('DeckCircuitTemplates').clone(template),original);
  host.window.emit('pagehide');
  assert.equal(host.redirect.pathname,new URL('simulation.html',root).pathname);
  const saved=await start('simulation.html',db,id,path,true,host.redirect.search);
  assert.equal(saved.el('wb-project').value,id);
  assert.equal(saved.el('wb-state').value,host.redirect.searchParams.get('state'));
  assert.ok(!saved.el('wb-program').hidden);
  assert.equal(saved.el('source-guide').href,new URL(guide,root).href);
  await saved.el('sim-open-program').click();
  await saved.until(()=>saved.session);
  assert.equal(saved.session.getValue(),sketch);
  assert.equal(+saved.el('sim-electrical-fields').firstChild.lastChild.value,200);
  assert.ok(gestures(saved,data).plug('A19'));
  const resumed=await run(saved,false);
  await saved.el('wb-design').click();
  await saved.el('wb-laboratory').click();
  await saved.el('sim-open-program').click();
  await resumed.deliver('tick');
  assert.equal(saved.workers.length,1);
  assert.equal(saved.session.getValue(),sketch);
  saved.window.emit('pagehide');
  console.log('One project · guide, live dial, LED circuit, sketch, moved lead, scope, save and reopen with assigned source and electrical settings.');
}

async function check() {
  await completeWorkflow();
  await circuitNavigation();
  await independentDials();
  await switchInput();
  await perspectives();
  await robotReview();
  await checkFaultOverlay();
  const guideDb=database();
  const guideProject=await launch(guideDb,true);
  await switchProjects(guideDb,guideProject.id,guideProject.path);
  for (const file of Object.keys(entries)) {
    const db=database();
    const {id,path}=await launch(db);
    const host=await start(file,db,id,path);
    await editParts(host,id,path);
    await build(host);
    const data=await assembled(host,id);
    console.log(file+' · complete catalog, mounting, rotation, lift, second board, edits, removal and undo.');
    await exercise(host,data,path);
    await operating(file,db,id,path);
    await synchronization(file,db,id,path);
    if (file!=='ide.html') await repairDraft(file,db,id,path);
    await inspectCircuit(file,db,id,path);
    remount(file,data);
    await interaction(file,db,id,path);
    await stateChecks(file,db,id,path);
    console.log(file+' · probe, zoom, rewire, LED on/off, blocked run, undo and restart with the same sketch.');
  }
}
check().catch(error=>{console.error(error);process.exitCode=1;});
