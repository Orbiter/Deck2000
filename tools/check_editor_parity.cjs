'use strict';

// Exercise the same physical edit through the shipped page bindings. Each
// page gets a separate classic-script realm and opens the same saved design.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {root,database,offline,start,gestures,setupGuide,workerDriver}=require('./simulation/editor_host.cjs');
const nano='electronics_arduino_nano_v3--motor_sg90';
const oled='electronics_esp32_s3_devkitc_1--display_ssd1306_096';
const servoPlug=svg=>svg.querySelectorAll('[data-plug]').find(n=>n.dataset.plug==='w1' && n['data-plug-end']==='a');

// Exercise the workspace as a user would, starting with a saved, manually created
// design. Use the actual worker built by the page with a controlled timer.
async function personalWorkspace() {
  const db=database(),seed=offline('user_circuits.html','',db);
  const {data}=await seed.store.create('Test circuit',seed.run('DeckCircuitTemplates.blank()'));
  const {el,run,until,workers,window,context:host,store}=offline('user_circuits.html','?edit='+data.id,db);
  await run('DeckDesigns.circuits()');
  const tab=name=>el('bench').querySelectorAll('[data-side]').find(b=>b.dataset.side===name).click();
  const sim=id=>el('sim-'+id);
  assert.ok(!el('components').hidden);
  await tab('controls');
  await until(()=>sim('state').textContent==='Idle');
  assert.ok(!el('simulate').hidden && !sim('transport').hidden && !sim('run').disabled);
  assert.equal(sim('run').textContent,'Run');
  assert.equal(workers.length,0);
  await sim('run').click();
  const [worker]=workers;
  const dispatch=await workerDriver(worker);
  async function deliver(action,status,clock) {
    await dispatch(action);
    assert.equal(sim('state').textContent,status);
    assert.equal(sim('clock').textContent,clock);
  }
  await deliver('start','Running','0.020 s');
  await sim('run').click();
  await deliver('pause','Paused','0.020 s');
  await sim('step').click();
  await deliver('step','Paused','0.030 s');
  await sim('stop').click();
  await deliver('stop','Stopped','0.030 s');

  await tab('components');
  const add=()=>el('electronics').children.find(b=>b.dataset.definition==='resistor').click();
  const dialog=()=>host.document.body.querySelectorAll('dialog').at(-1);
  const placed=async()=>(await store.read(data.id)).data.circuit.instances.filter(p=>p.definition==='resistor');
  await add();
  assert.ok(dialog().open);
  dialog().emit('cancel');
  assert.ok(!dialog() && el('undo').disabled);
  await add();
  const configure=dialog().querySelectorAll('form')[0];
  const field=(root,key)=>root.querySelectorAll('[data-parameter]').find(n=>n.dataset.parameter===key);
  const number=field=>field.querySelectorAll('input')[0];
  const resistance=field(configure,'resistanceOhm');
  const units=resistance.querySelectorAll('select')[0];
  number(resistance).value='-1';
  number(resistance).emit('input');
  await configure.emit('submit');
  assert.ok(dialog().open && el('undo').disabled);
  assert.equal((await placed()).length,0);
  units.value='3';
  units.emit('change');
  number(resistance).value='4.7';
  number(resistance).emit('input');
  const preset=(key,text)=>field(configure,key).querySelectorAll('button').find(n=>n.textContent===text);
  const preview=()=>configure.querySelectorAll('svg')[0].innerHTML;
  const bands=svg=>Array.from(svg.matchAll(/data-band="(\w+)"/g),m=>m[1]);
  const drawing=()=>el('circuit-board').querySelectorAll('[data-part]')
    .find(n=>n.dataset.part==='resistor').querySelectorAll('svg')[0].innerHTML;
  assert.equal(preset('resistanceOhm','4.7 kΩ')['aria-pressed'],'true');
  assert.match(preview(),/stroke-dasharray/);
  preset('tolerancePercent','±5%').click();
  const gold=preview();
  assert.deepEqual(bands(gold),['Yellow','Violet','Red','Gold']);
  preset('powerW','250 mW').click();
  assert.equal(preview(),gold);
  configure.querySelectorAll('button').find(b=>b.textContent==='Reset').click();
  assert.deepEqual(bands(preview()),[]);
  assert.equal(preset('resistanceOhm','4.7 kΩ')['aria-pressed'],'false');
  preset('resistanceOhm','4.7 kΩ').click();
  preset('tolerancePercent','±5%').click();
  preset('powerW','250 mW').click();
  await configure.emit('submit');
  await until(async()=>!dialog() && (await placed())[0]?.parameters.resistanceOhm===4700);
  assert.deepEqual({...(await placed())[0].parameters},{resistanceOhm:4700,tolerancePercent:5,powerW:.25});
  assert.equal(drawing(),gold);
  await el('undo').click();
  await until(async()=>!(await placed()).length);
  await add();
  await dialog().querySelectorAll('form')[0].emit('submit');
  const resistorForm=()=>el('component-detail').querySelectorAll('form')[0];
  const input=key=>number(field(resistorForm(),key));
  assert.equal(input('resistanceOhm').value,'');
  input('resistanceOhm').value='4700';
  input('tolerancePercent').value='1';
  input('powerW').value='0.25';
  resistorForm().onsubmit({preventDefault(){}});
  assert.equal(Number(input('resistanceOhm').value),4.7);
  assert.equal(Number(input('powerW').value),250);
  await until(async()=> (await placed())[0]?.parameters.powerW===.25);
  assert.deepEqual(bands(drawing()),['Yellow','Violet','Black','Brown','Brown']);
  await el('undo').click();
  assert.deepEqual(bands(drawing()),[]);
  await tab('controls');
  await until(()=>sim('state').textContent==='Blocked');
  assert.equal(sim('clock').textContent,'');
  assert.ok(!sim('transport').hidden && sim('test').hidden && !sim('problem').hidden);
  assert.match(sim('problem').textContent,/resistance in ohms/);
  for (const id of ['run','step','stop','reset']) assert.ok(sim(id).disabled,id);
  await sim('run').click();
  assert.equal(workers.length,1);
  await el('undo').click();
  await until(()=>sim('state').textContent==='Idle');
  assert.ok(!sim('run').disabled && sim('problem').hidden);
  await sim('run').click();
  assert.equal(workers.length,2);
  window.emit('pagehide');
  console.log('My Circuits · open Controls, run, pause, step, stop, diagnose a blocked circuit and run after undo.');
}

async function directLaunch() {
  const registry='lib/model-simulations.js',templates='lib/circuit-templates.js',creation='lib/circuit-creation.js';
  for (const omit of [[],[registry],[templates],[registry,templates,creation,'lib/axial-resistor.js','lib/potentiometer.js','lib/component-generators.js','lib/component-configurator.js']]) {
    const env=setupGuide(oled,database(),omit);
    const {load,el,until,vfs}=env;
    load('lib/workbench.js');
    await until(()=>env.session && el('sim-state').textContent==='Idle');
    assert.equal(el('wb-error').textContent,'');
    assert.match(el('source-guide').href,/esp32-s3-devkitc-1-to-ssd1306-oled-display-i2c\.html$/);
    assert.match(env.session.getValue(),/SSD1306/);
    await el('program-verify').click();
    assert.match(el('program-result').textContent,/Verified for simulation.*Arduino-ESP32/);
    assert.equal((await vfs.ls('/')).length,0);
  }
  const {load,el,until,context}=setupGuide(oled,database(),[templates]);
  context.document.head.append=script=>{
    assert.ok(script.src.endsWith(templates));
    script.onerror();
  };
  load('lib/workbench.js');
  await until(()=>!el('wb-error').hidden);
  assert.match(el('wb-error').textContent,/Could not load lib\/circuit-templates\.js/);
  assert.ok(el('bench').hidden);
  console.log('ESP32-S3 OLED · direct launch, missing script recovery and unavailable library diagnostic.');
}

async function configureResistor() {
  const html=fs.readFileSync(new URL('electronics/axial-resistor.html',root),'utf8');
  const path=html.match(/simulation\.html\?template=([^"]+)"[^>]*>Configure &amp; simulate/)[1];
  assert.equal(path,'electronics_arduino_nano_v3--resistor&amp;configure=1');
  const env=setupGuide(path.replaceAll('&amp;','&'),database());
  const {load,el,svg,context,until,vfs,store}=env;
  const dialog=()=>context.document.body.querySelectorAll('dialog')[0];
  const drawing=id=>svg.querySelectorAll('[data-part]').find(p=>p.dataset.part===id)
    .querySelectorAll('svg')[0].innerHTML;
  load('lib/workbench.js');
  await until(()=>dialog()?.open);
  assert.match(env.session.getValue(),/analogRead\(A0\)/);
  const original=drawing('resistor');
  assert.match(original,/data-band="Brown".*data-band="Black".*data-band="Orange".*data-band="Gold"/);
  const form=dialog().querySelectorAll('form')[0];
  form.querySelectorAll('button').find(b=>b.textContent==='4.7 kΩ').click();
  const preview=form.querySelectorAll('svg')[0].innerHTML;
  assert.match(preview,/data-band="Yellow".*data-band="Violet".*data-band="Red".*data-band="Gold"/);
  assert.equal(drawing('resistor'),original);
  await form.emit('submit');
  assert.equal(drawing('resistor'),preview);
  assert.equal(drawing('resistor-2'),original);
  assert.equal((await vfs.ls('/')).length,0);
  await el('wb-keep').click();
  await until(()=>env.redirect);
  const {data}=await store.read(env.redirect.searchParams.get('circuit'));
  const [upper,lower]=data.circuit.instances.filter(p=>p.definition==='resistor');
  assert.deepEqual({...upper.parameters},{resistanceOhm:4700,tolerancePercent:5,powerW:.25});
  assert.equal(lower.parameters.resistanceOhm,10000);
  console.log('Electronics · axial resistor shortcut, band preview and independent saved divider values.');
}

async function configurePotentiometer() {
  const html=fs.readFileSync(new URL('electronics/linear-rotary-potentiometer.html',root),'utf8');
  const path=html.match(/simulation\.html\?template=([^"]+)"[^>]*>Configure &amp; simulate/)[1];
  const env=setupGuide(path.replaceAll('&amp;','&'),database());
  const {load,el,svg,context,until,vfs,store}=env;
  const dialog=()=>context.document.body.querySelectorAll('dialog')[0];
  const drawing=()=>svg.querySelectorAll('[data-part]').find(p=>p.dataset.part==='potentiometer')
    .querySelectorAll('svg')[0].innerHTML;
  load('lib/workbench.js');
  await until(()=>dialog()?.open);
  assert.match(env.session.getValue(),/analogRead\(A0\)/);
  const inputs=dialog().querySelectorAll('input');
  const slider=inputs.find(n=>n.type==='range');
  assert.equal(slider.value,'50');
  slider.value='25';
  slider.emit('input');
  const preview=()=>dialog().querySelectorAll('svg')[0].innerHTML;
  assert.match(preview(),/data-wiper="25"/);
  assert.match(drawing(),/data-wiper="50"/);
  const position=inputs.find(n=>n.type==='number' && n.value==='25');
  position.value='75';
  position.emit('input');
  assert.equal(slider.value,'75');
  dialog().querySelectorAll('button').find(b=>b.textContent==='50 kΩ').click();
  const expected=preview();
  await dialog().querySelectorAll('form')[0].emit('submit');
  assert.equal(drawing(),expected);
  await el('undo').click();
  assert.match(drawing(),/data-wiper="50"/);
  await el('redo').click();
  assert.equal(drawing(),expected);
  assert.equal((await vfs.ls('/')).length,0);
  await el('wb-keep').click();
  await until(()=>env.redirect);
  const {data}=await store.read(env.redirect.searchParams.get('circuit'));
  const part=data.circuit.instances.find(p=>p.id==='potentiometer');
  assert.deepEqual({...part.parameters},{resistanceOhm:50000,wiperPercent:75});
  assert.ok(!JSON.stringify(data).includes('data-wiper'));
  console.log('Electronics · potentiometer shortcut, live dial, reversible changes and saved parameters.');
}

// Test a real guide with three identical pull resistors. Only the chosen
// part changes, and Studio must regenerate the drawing from saved values.
async function matrixResistors() {
  const db=database();
  const env=setupGuide('electronics_arduino_nano_v3--display_max7219_8x8',db);
  const {load,el,until,store,context}=env;
  load('lib/workbench.js');
  await until(()=>env.session && el('sim-state').textContent==='Idle');
  const drawing=(host,id)=>host.svg.querySelectorAll('[data-part]').find(p=>p.dataset.part===id)
    .querySelectorAll('svg')[0].innerHTML;
  const original=drawing(env,'resistor');
  assert.match(original,/stroke-dasharray/);
  el('wb-tree').children.find(b=>b.children[1].textContent==='resistor').click();
  el('wb-parameters').click();
  const form=context.document.body.querySelectorAll('dialog')[0].querySelectorAll('form')[0];
  form.querySelectorAll('button').find(b=>b.textContent==='±1%').click();
  const preview=form.querySelectorAll('svg')[0].innerHTML;
  assert.equal(preview.match(/data-band=/g).length,5);
  await form.emit('submit');
  assert.equal(drawing(env,'resistor'),preview);
  assert.equal(drawing(env,'resistor-2'),original);
  await el('wb-keep').click();
  await until(()=>env.redirect);
  const id=env.redirect.searchParams.get('circuit');
  const {data}=await store.read(id);
  const plan=env.run('DeckSimulationSync').plan(env.run('DeckCircuitSession').check(data)[0],data.layout.simulation);
  const path=await env.run('DeckSources').open(env.vfs,id,plan).read();
  const studio=await start('ide.html',db,id,path);
  assert.equal(drawing(studio,'resistor'),preview);
  assert.equal(drawing(studio,'resistor-2'),original);
  studio.window.emit('pagehide');
  console.log('Nano matrix guide · edited one pull resistor and reopened its exact bands in Code Studio.');
}

// Begin with an unsaved example, undo a move, then hand the saved circuit
// to the three editors. Ace owns the actual text buffer and its history.
async function guide(db) {
  const env=setupGuide(nano,db);
  const {load,store,el,until,run,vfs}=env;
  const plug=()=>servoPlug(env.svg);
  load('lib/workbench.js');
  await until(()=>plug() && env.session && el('sim-state').textContent==='Idle');
  const {session}=env;
  const data=await run('DeckCircuitTemplates').clone(nano);
  const {drag}=gestures(env,data);
  const draft=session.getValue()+'\n// editor handoff\n';
  session.setValue(draft);
  drag('I5','I6');
  assert.equal(plug().dataset.socket,'breadboard/I6');
  await el('undo').click();
  assert.equal(plug().dataset.socket,'breadboard/I5');
  assert.equal(session.getValue(),draft);
  assert.equal((await vfs.ls('/')).length,0);
  await el('wb-keep').click();
  await until(()=>env.redirect);
  const id=env.redirect.searchParams.get('circuit');
  const record=await store.read(id);
  assert.equal(record.data.source,nano);
  const plan=run('DeckSimulationSync').plan(run('DeckCircuitSession').check(record.data)[0],record.data.layout.simulation);
  const assigned=run('DeckSources').open(vfs,id,plan);
  const file=await assigned.read();
  assert.equal(await assigned.source(file),draft);
  console.log('Temporary guide · edited program survived move and undo, then saved with its circuit.');
  return {id,path:file};
}

async function values(file,db,id,path) {
  const {el,store,undo,vfs,workers,until,context,window}=await start(file,db,id,path);
  const read=async()=>(await store.read(id)).data.circuit;
  const original=await read(),source=await vfs.fileSystem.readFile(path);
  const dialog=()=>context.document.body.querySelectorAll('dialog')[0];
  function open() {
    const board=el('circuit-board'),target=board.querySelectorAll('[data-part]').find(p=>p.dataset.part==='power');
    for (const timeStamp of [100,220]) {
      const e={target,timeStamp,pointerId:3,isPrimary:true,button:0,clientX:54,clientY:73};
      board.emit('pointerdown',e);
      board.emit('pointerup',e);
    }
    return dialog().querySelectorAll('input')[0];
  }
  await el('sim-run').click();
  await until(()=>workers[0]?.onmessage);
  assert.equal(open().value,'4.8');
  dialog().emit('cancel');
  assert.ok(!workers[0].stopped && undo.disabled);
  const input=open();
  input.value='5';
  input.emit('input');
  await dialog().querySelectorAll('form')[0].emit('submit');
  await until(async()=>!dialog() && !undo.disabled && workers[0].stopped &&
    (await read()).instances.find(p=>p.id==='power').parameters.voltageV===5);
  assert.equal((await read()).instances.find(p=>p.id==='power').label,'5 V');
  assert.equal(open().value,'5');
  dialog().emit('cancel');
  await undo.click();
  await until(async()=>JSON.stringify(await read())===JSON.stringify(original));
  assert.deepEqual(await vfs.fileSystem.readFile(path),source);
  window.emit('pagehide');
  console.log(file+' · parameter edit, cancellation, worker reset, save, reopen, undo and unchanged source.');
}

// An SG90 has one signal lead and two leads at the same ground terminal.
// Test both ways to choose a destination against the saved project.
async function endpoints(file,db,id,path) {
  const {el,svg,undo,redo,vfs,store,until,window,run}=await start(file,db,id,path);
  const read=async()=>(await store.read(id)).data;
  const before=await read(),source=await vfs.fileSystem.readFile(path);
  const plug=(id,end='b')=>svg.querySelectorAll('[data-plug]').find(n=>n.dataset.plug===id && n['data-plug-end']===end);
  const contact=(id,end)=>plug(id,end)?.dataset.contact;
  const entries=where=>el(where).children.filter(b=>b.dataset.wire);
  const select=id=>entries('links').find(b=>b.dataset.wire===id).click();
  const choose=(field,value)=>{
    assert.ok(el(field).options.some(o=>o.value===value),field+' · '+value);
    el(field).value=value;
    el(field).emit('change');
  };
  const destination=(part,pin)=>{
    choose('end-part',part);
    choose('end-pin',pin);
  };
  const point=key=>{
    const [clientX,clientY]=run('DeckPlacement').absolute(before,key.split('/'));
    return {pointerId:6,isPrimary:true,button:0,pointerType:'touch',clientX,clientY};
  };
  function drag(id,to) {
    const target=plug(id),from=point(contact(id));
    svg.emit('pointerdown',{...from,target});
    if (to) svg.emit('pointermove',point(to));
    svg.emit('pointerup',to?point(to):from);
    assert.equal(svg.pointer,undefined);
  }
  async function saved(wire,key,end='b') {
    await until(async()=>contact(wire,end)===key && !el('studio-circuit')?.disabled &&
      (await read()).circuit.links.find(l=>l.id===wire)[end].join('/')===key);
  }
  async function restored() {
    await until(async()=>undo.disabled && !el('studio-circuit')?.disabled &&
      JSON.stringify((await read()).circuit)===JSON.stringify(before.circuit));
    assert.deepEqual((await read()).layout.colors,before.layout.colors);
  }
  assert.ok(!plug('w5'));
  select('w5');
  assert.ok(el('wire-move').hidden);
  assert.match(el('link-detail').firstChild.textContent,/cable/);
  await el('wire-done').click();
  drag('w4','breadboard/A19');
  drag('w4');
  assert.deepEqual(entries('net').map(n=>n.dataset.wire).sort(),['w2','w4']);
  assert.ok(undo.disabled && redo.disabled);
  entries('net').find(b=>b.dataset.wire==='w2').click();
  assert.equal(el('wire-end').value,'b');
  // The topmost SVG target is w4 even when the user selected w2.
  drag('w4','breadboard/A19');
  await saved('w2','breadboard/A19');
  assert.equal(contact('w4'),'servo/GND');
  await undo.click();
  await restored();
  drag('w1','breadboard/I13');
  drag('w1','controller/12');
  assert.equal(contact('w1'),'servo/PWM');
  assert.ok(undo.disabled);
  drag('w1','breadboard/J6');
  await saved('w1','breadboard/J6');
  assert.equal(contact('w1','a'),'breadboard/I5');
  drag('w1','servo/PWM');
  await saved('w1','servo/PWM');
  await undo.click();
  await saved('w1','breadboard/J6');
  select('w1');
  choose('wire-end','b');
  assert.equal(plug('w1')['data-current'],'end');
  for (const [part,pin,why] of [['breadboard','I13',/occupied/],['controller','12',/inserted/],
    ['controller','usb',/cable/],['breadboard','J5',/metal clip/]]) {
    destination(part,pin);
    assert.ok(el('move-end').disabled);
    assert.match(el('wire-destination').textContent,why);
  }
  destination('servo','PWM');
  assert.ok(!el('move-end').disabled);
  await el('move-end').click();
  await saved('w1','servo/PWM');
  choose('wire-end','a');
  destination('breadboard','I6');
  await el('move-end').click();
  await saved('w1','breadboard/I6','a');
  assert.equal(contact('w1'),'servo/PWM');
  await undo.click();
  await saved('w1','breadboard/I5','a');
  await undo.click();
  await saved('w1','breadboard/J6');
  await undo.click();
  await restored();
  select('w1');
  await el('link-detail').querySelectorAll('button').find(b=>b.textContent==='Route via breadboard').click();
  await until(async()=>!el('studio-circuit')?.disabled && (await read()).circuit.links.length===before.circuit.links.length+1);
  const routed=await read(),links=routed.circuit.links,i=links.findIndex(l=>l.id==='w1');
  const first=links[i],second=links[i+1];
  assert.equal(first.kind,'jumper');
  assert.equal(second.kind,'jumper');
  assert.equal(first.a.join('/'),'breadboard/I5');
  assert.equal(second.b.join('/'),'servo/PWM');
  assert.notDeepEqual(first.b,second.a);
  assert.equal(routed.layout.colors['@'+second.id],before.layout.colors['@w1']);
  const result=run('DeckCircuitSession').check(routed)[0];
  assert.equal(result.net(['controller','12']),result.net(['servo','PWM']));
  assert.equal(result.diagnostics.length,0);
  await undo.click();
  await restored();
  assert.deepEqual((await vfs.fileSystem.readFile(path)).bytes,source.bytes);
  window.emit('pagehide');
  console.log(file+' · shared ground selection, both named ends, external drops, fixed cable, clip routing and undo.');
}

async function check(file,db,id,path) {
  const {el,svg,undo,redo,vfs,store,workers,until,window,run}=await start(file,db,id,path);
  const plug=()=>servoPlug(svg);
  const saved=async()=>(await store.read(id)).data;
  const before=await saved();
  const {drag,point}=gestures({svg,run},before);
  const original=JSON.stringify(before.circuit);
  const source=await vfs.fileSystem.readFile(path);
  const wire=data=>data.circuit.links.find(w=>w.id==='w1');
  assert.equal(plug().dataset.socket,'breadboard/I5');
  assert.match(plug()['aria-label'],/controller\/12 · D9/);
  assert.ok(undo.disabled && redo.disabled);
  async function expectSocket(socket,pin) {
    await until(async()=>plug()?.dataset.socket==='breadboard/'+socket && wire(await saved()).a[1]===socket);
    const data=await saved(),resolved=run('DeckCircuitSession').check(data)[0];
    assert.equal(resolved.net(['servo','PWM']),resolved.net(['controller',pin]));
    assert.notEqual(resolved.net(['servo','PWM']),resolved.net(['controller',pin==='12'?'11':'12']));
    assert.match(plug()['aria-label'],pin==='12'?/controller\/12 · D9/:/controller\/11 · D8/);
    // Hover must follow the actual breadboard clip, without activating
    // unrelated pins just because the Nano sits on the board.
    svg.emit('pointerover',{...point(socket),target:plug()});
    const group=svg.querySelectorAll('[data-hover]').map(n=>n.dataset.end).filter(Boolean);
    assert.ok(group.includes('servo/PWM') && group.includes('controller/'+pin));
    assert.ok(!group.includes('controller/10'));
    svg.emit('pointerleave');
    assert.equal(svg.querySelectorAll('[data-hover]').length,0);
    const points=new Map(svg.querySelectorAll('[data-end]').map(n=>[n.dataset.end,n]));
    for (const key of ['breadboard/J5','breadboard/J6','controller/10',
      socket==='I6'?'breadboard/I5':'breadboard/I6']) {
      const pin=points.get(key);
      assert.ok(pin && !pin.dataset.signal && !pin.dataset.probed,key+' should stay neutral');
    }
    const pins=el('sim-probe').options;
    const label=pins.find(o=>o.value==='breadboard/'+socket).text;
    assert.ok(label.includes('controller/'+pin),label);
    await until(()=>!undo.disabled || !redo.disabled);
    return JSON.stringify([data.circuit,data.layout,group,label]);
  }

  await el('sim-run').click();
  await until(()=>workers.length && workers[0].onmessage);
  const worker=workers[0];
  drag('I5','I6','pointercancel');
  drag('I5','I13'); // occupied by ground
  drag('I5','H6');  // seated controller pin
  assert.ok(undo.disabled && redo.disabled);
  assert.equal(plug().dataset.socket,'breadboard/I5');
  assert.equal((await saved()).updated,before.updated);
  assert.ok(!worker.stopped);
  drag('I5','I6');
  const moved=await expectSocket('I6','11');
  assert.ok(worker.stopped);
  worker.onmessage({data:{error:'Obsolete worker'}});
  assert.equal(el('sim-state').textContent,'Idle');
  assert.ok(el('sim-problem').hidden);
  assert.ok(!undo.disabled && redo.disabled);
  assert.match(undo.title,/wire move/);
  svg.emit('keydown',{key:'z',ctrlKey:true});
  await expectSocket('I5','12');
  assert.equal(JSON.stringify((await saved()).circuit),original);
  assert.ok(undo.disabled && !redo.disabled);
  await redo.click();
  assert.equal(await expectSocket('I6','11'),moved);
  await undo.click();
  await expectSocket('I5','12');
  assert.equal(JSON.stringify((await saved()).circuit),original);
  assert.deepEqual((await vfs.fileSystem.readFile(path)).bytes,source.bytes);
  // A concurrent rename must survive a stale rewire. Autosaving pages
  // retain the new drawing for recovery. Studio publishes only after save.
  await store.rename(await store.read(id),'Other tab · '+file);
  drag('I5','I6');
  const studio=file==='ide.html';
  const status=el(studio?'studio-circuit-save':'wb-save');
  await until(()=>status.textContent.includes('changed elsewhere'));
  assert.equal(plug().dataset.socket,studio?'breadboard/I5':'breadboard/I6');
  assert.equal((await saved()).name,'Other tab · '+file);
  assert.equal(JSON.stringify((await saved()).circuit),original);
  window.emit('pagehide');
  console.log(file+' · shared wire move, hover, probe, cancellation, rejection, simulation reset, history and conflicts.');
  return moved;
}

(async()=>{
  await personalWorkspace();
  await directLaunch();
  await configureResistor();
  await configurePotentiometer();
  await matrixResistors();
  const db=database();
  const {id,path}=await guide(db);
  for (const file of ['user_circuits.html','simulation.html','ide.html']) await endpoints(file,db,id,path);
  for (const file of ['user_circuits.html','simulation.html','ide.html']) await values(file,db,id,path);
  const expected=await check('user_circuits.html',db,id,path);
  for (const file of ['simulation.html','ide.html']) assert.equal(await check(file,db,id,path),expected,file);
})().catch(error=>{console.error(error);process.exitCode=1;});
