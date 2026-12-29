'use strict';

// Check all generated entry points against the real catalogue, including the
// ESP examples whose source language differs from the simulator's runtime.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {D,context}=require('./check_components.cjs');
const {setupGuide}=require('./simulation/editor_host.cjs');
const {database}=require('./check_infrastructure.cjs');
const deployment=require('../docs/lib/simulation/deployment.js');
const {controllers}=require('../docs/lib/capabilities.js');
const entries=vm.runInContext('DeckPages.entries',context);
const read=name=>fs.readFileSync(path.join(__dirname,'../docs',name),'utf8');
const manual=read(deployment.manual);
assert.match(manual,/Serial → Hardware serial/);
assert.match(manual,/The monitor starts in receive mode/);
assert.match(manual,/id="nano-flashing"/);
assert.equal((manual.match(/href="#nano-flashing"/g)||[]).length,3);
assert.match(manual,/id="esp-flashing"/);
assert.equal((manual.match(/href="#esp-flashing"/g)||[]).length,6);
assert.match(manual,/id="firmware-builds"/);
assert.match(manual,/id="pi-deployment"/);
assert.match(manual,/id="hardware-checks"/);
assert.equal((manual.match(/href="#hardware-checks"/g)||[]).length,13);
for (const instruction of ['Verify only','Watch next lines','Download report','Acknowledge inspection'])
  assert.ok(manual.includes(instruction),instruction);
assert.equal((manual.match(/href="#pi-deployment"/g)||[]).length,5);
for (const instruction of ['build.cjs --check','install.cjs EXTENSION_ID','Compile locally','Build without the extension','Import result'])
  assert.ok(manual.includes(instruction),instruction);
assert.match(manual,/href="#firmware-builds"/);
const ids=controllers.map(c=>c.id);
assert.deepEqual(deployment.profiles.map(p=>p.id).sort(),ids.slice().sort());
const parts=ids.map((definition,i)=>({definition,id:'u'+i}));
assert.equal(deployment.resolve({base:{parts}}).profile,undefined);
assert.equal(deployment.resolve({}).profile,undefined);
assert.equal(deployment.get('electronics_esp32_2432s028r'),undefined);
const pico=parts.find(p=>p.definition.endsWith('_pico2'));
const virtual=deployment.resolve({base:{parts:[pico]},controller:pico.id,routing:{duo:{id:ids[0]}}});
assert.equal(virtual.profile.id,pico.definition);
assert.equal(virtual.virtual,ids[0]);
assert.equal(virtual.robot,'robot-duo');
assert.equal(deployment.get('electronics_esp12e_esp8266').transport,'carrier');
assert.match(deployment.get('electronics_d1_mini_lite_esp8285').board,/mini Lite/);
assert.match(deployment.get('electronics_heltec_wifi_lora_32_v4').board,/V4\)/);
const routes=new Set();
for (const part of parts) {
  const id=part.definition,entry=entries[id],profile=deployment.get(id);
  const target=deployment.link(entry);
  assert(!routes.has(target));
  routes.add(target);
  const esp=profile.artifact==='esp-images' && profile.transport==='usb';
  const nano=id==='electronics_arduino_nano_v3';
  assert.equal(profile.directUpload,id===pico.definition || esp || nano);
  assert.equal(!!profile.flash,esp);
  assert.equal(!!profile.build,id==='electronics_arduino_nano_v3');
  if (profile.directUpload) assert.equal(profile.direct,nano?'nano-stk500':esp?'esp-flash':'pico-raw-repl');
  assert.ok(Object.isFrozen(profile) && Object.isFrozen(profile.steps));
  assert.ok(manual.includes('id="'+target.split('#')[1]+'"'));
  for (const file of [entry.pinout.path,entry.path]) assert.ok(read(file).includes('../'+target+'"'),file);
  const matched=deployment.resolve({base:{parts:[part]},controller:part.id});
  assert.equal(matched.profile,profile);
  assert.equal(matched.instance,part.id);
  assert.equal(matched.reason,'');
}
const checked=new Set(),downloads=new Map();
let alternate=0,models=0;
for (const [id,{guide}] of Object.entries(D.entries)) {
  if (checked.has(guide)) continue;
  checked.add(guide);
  const html=read(guide);
  if (!id.includes('--')) {
    const doc=JSON.parse(read('models/'+id+'/circuit.json'));
    const boards=doc.instances.filter(part=>ids.includes(part.definition));
    assert.ok(boards.length);
    for(const board of boards) assert.ok(html.includes('../'+deployment.link(entries[board.definition])+'"'),guide);
    models++;
    continue;
  }
  const board=id.split('--')[0];
  assert.ok(html.includes('../'+deployment.link(entries[board])+'"'),guide);
  const code=html.match(/<h3 id="example-code">([^<]+)<\/h3><pre><code>([\s\S]+?)<\/code>/);
  const filename=html.match(/data-example-file="([^"]+)"/)?.[1];
  if (!code) {assert.equal(filename,undefined);continue;}
  assert.ok(!downloads.has(filename),guide+' reuses '+filename);
  downloads.set(filename,code[2]);
  const arduino=code[1].includes('Arduino');
  assert.match(filename,arduino?/^[a-z][a-z0-9_]{0,62}\.ino$/:/^[a-z][a-z0-9_]{0,62}\.py$/,guide);
  if (code[1].includes('MicroPython') && deployment.get(board).language!=='MicroPython') {
    assert.equal(deployment.get(board).alternate.language,'MicroPython');
    alternate++;
  }
}
// Exercise the real listing handler offline. Only the script loader and
// browser's final save operation are stand-ins. Keep the source as text.
async function checkDownloads() {
  const script=new vm.Script(read('lib/reference.js'));
  const details={open:false};
  const topic={closest:selector=>selector==='details.program-source'?details:null};
  const chooser={querySelectorAll:()=>[]};
  const guide={
    currentScript:{src:'file:///docs/lib/reference.js'},addEventListener(){},
    getElementById:id=>id==='choose-board'?chooser:null,
    querySelector:selector=>selector===':target'?topic:null
  };
  script.runInNewContext({document:guide,URL,window:{addEventListener(){}}});
  assert(details.open,'A direct manual link must disclose the requested procedure.');
  for (const [filename,html] of downloads) {
    const textContent=html.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&');
    const button={dataset:{exampleFile:filename},hidden:true};
    let saved;
    const document={
      currentScript:{src:'file:///docs/lib/reference.js'},getElementById(){},addEventListener(){},
      querySelector:selector=>selector==='[data-example-file]'?button:selector==='#example-code + pre code'?{textContent}:null,
      createElement:()=>({}),head:{append(tag){assert.equal(String(tag.src),'file:///docs/lib/resources.js');tag.onload();}}
    };
    script.runInNewContext({document,URL,Blob,DeckResources:{download:(name,blob)=>{saved={name,blob};}}});
    assert.equal(button.hidden,false);
    await button.onclick();
    assert.equal(saved.name,filename);
    assert.equal(await saved.blob.text(),textContent+'\n');
  }
}
async function inspect(id) {
  const host=setupGuide(id+'--electronics_bh1750_gy302',database());
  host.load('lib/workbench.js');
  await host.until(()=>host.session);
  const previous=host.session.getValue();
  const body=host.context.document.body;
  await host.el('program-deploy').click();
  const panel=body.querySelectorAll('dialog').at(-1);
  assert.equal(panel.querySelectorAll('h2')[0].textContent,entries[id].short);
  const manualLink=panel.querySelectorAll('a').at(-1);
  assert.ok(manualLink.href.endsWith('/'+deployment.link(entries[id])),id);
  assert.equal(manualLink.target,'_blank');
  const buttons=panel.querySelectorAll('button');
  assert.ok(buttons.find(b=>b.id==='deploy-checks-report'));
  assert.deepEqual(buttons.filter(b=>!b.id).map(b=>b.textContent),deployment.get(id).transport==='linux'?
    ['Close']:['Close','Download draft',...(deployment.get(id).build?['Firmware builds…']:[]),'Hardware serial…']);
  const {transport}=deployment.get(id);
  if (transport==='linux') {
    const ui=name=>panel.querySelectorAll('[id]').find(n=>n.id==='pi-'+name);
    await host.until(()=>ui('source').value.includes('from smbus2 import'));
    assert(!ui('download').disabled && ui('transfer').hidden);
    await buttons.find(b=>b.textContent==='Close').click();
    await host.el('sim-hardware').click();
  } else await buttons.at(-1).click();
  assert.ok(!body.querySelectorAll('dialog').includes(panel));
  const monitor=body.querySelectorAll('dialog').at(-1);
  assert.equal(monitor.querySelectorAll('small')[0].textContent,'Circuit reference · '+entries[id].short);
  assert.ok(monitor.querySelectorAll('a')[0].href.endsWith('/'+deployment.link(entries[id])));
  const notes=monitor.querySelectorAll('p').map(p=>p.textContent).join(' ');
  assert.equal(notes.includes('regulated 3.3 V'),transport==='carrier');
  assert.equal(notes.includes('SSH'),transport==='linux');
  monitor.emit('cancel');
  assert.equal(previous,host.session.getValue());
  assert.deepEqual(await host.vfs.ls('/'),[]);
  host.window.emit('pagehide');
}
(async()=>{
  await checkDownloads();
  for (const id of ids) await inspect(id);
  console.log('Programming manual · '+ids.length+' controllers, '+(checked.size-models)+' wiring guides, '+models+
    ' robot guides, '+downloads.size+' source downloads including '+alternate+' alternate MicroPython examples.');
})().catch(error=>{console.error(error);process.exitCode=1;});
