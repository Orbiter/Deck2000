'use strict';

// Regular site checks use a synthetic HEX record. Pass --real to compile
// reviewed fixtures through the installed AVR toolchain and native host.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const {spawnSync,spawn}=require('node:child_process');
const {once}=require('node:events');
const B=require('../docs/lib/simulation/firmware-build.js');
const {setupGuide,database,start}=require('./simulation/editor_host.cjs');
const {compile}=require('./firmware/build.cjs');
const {allowed,respond}=require('./firmware/native.cjs');
const nano='electronics_arduino_nano_v3--motor_sg90';
const good='#include <Servo.h>\nServo servo;\nvoid setup(){ servo.attach(9); }\nvoid loop(){ servo.write(60); delay(100); }\n';
const bad='void setup(){\n  unknown_command();\n}\nvoid loop(){}\n';
const fixture={time:1700000000000,cli:'fixture',compiler:'test',core:'arduino:avr@1.8.8',
  ram:1,flash:4,libraries:[],log:'Test fixture',diagnostics:[],success:true,
  hex:':040000000C9400005C\r\n:00000001FF\r\n'};
const url=pathToFileURL(path.resolve(__dirname,'../docs/simulation.html')).href+'?template='+nano;
const request=async(source=good,profile='nano-atmega328')=>B.request(profile,source,'example.ino',await B.hash('fixture'));
async function validation() {
  const req=await request();
  const result=await B.finish(req,fixture);
  assert.ok(allowed(url,false));
  for (const page of ['user_models.html?edit=a','deck2000_models.html','models/example-3d.html','models/example-editor.html'])
    assert.ok(allowed(new URL(page,url).href,false));
  assert.ok(!allowed(new URL('electronics.html',url).href,false));
  assert.ok(!allowed('file:///tmp/docs/simulation.html',true));
  assert.ok(!allowed('https://deck2000.org/ide.html',false));
  assert.ok(allowed('https://deck2000.org/ide.html',true));
  assert.ok(!allowed('https://deck2000.org.example/ide.html',true));
  assert.ok(!allowed('https://deck2000.org/other.html',true));
  await assert.rejects(respond({url,check:true,request:req}),/Unknown/);
  await assert.rejects(respond({url,operation:'upload',port:'usb'}),/Unknown/);
  await assert.rejects(respond({url:'https://deck2000.org/ide.html',check:true},false),/not paired/);
  const missing={type:'deck2000.builder',version:1,problem:'Arduino CLI missing',libraries:[],profiles:[]};
  assert.equal(B.builderStatus(missing).ready,false);
  assert.deepEqual(B.builderStatus(missing,'#include <Wire.h>\n#include "Servo.h"').missing,['Servo']);
  assert.throws(()=>B.builderStatus({...missing,problem:''}),/Unexpected/);
  assert.throws(()=>B.builderStatus({...missing,libraries:['Private@1.2.3']}),/Unexpected/);
  assert.equal((await B.verify(result)).artifact.endExclusive,4);
  const reordered=JSON.parse(JSON.stringify(result,(_,v)=>v && typeof v==='object' && !Array.isArray(v)?
    Object.fromEntries(Object.entries(v).reverse()):v));
  await B.verify(reordered,req);
  await assert.rejects(B.verify(result,await request()),/another request/);
  await assert.rejects(B.validate({...req,source:bad}),/changed/);
  await assert.rejects(B.validate({...req,profile:'nano-atmega328old'}),/changed/);
  await assert.rejects(B.validate({...req,profile:'esp32'}),/Unknown/);
  await assert.rejects(B.validate({...req,args:['--upload']}),/Invalid/);
  await assert.rejects(compile(await request('#include "../local.h"\n'+good)),/library header/);
  await assert.rejects(B.finish(req,{...fixture,success:false}),/Failed builds/);
  await assert.rejects(B.finish(req,{...fixture,ram:4096}),/capacity/);
  await assert.rejects(B.finish(req,{...fixture,core:'another'}),/match/);
  await assert.rejects(B.verify({...result,time:1}),/integrity/);
  await assert.rejects(B.verify({...result,artifact:{...result.artifact,start:32}}),/integrity/);
  await assert.rejects(B.verify({...result,artifact:{...result.artifact,hex:fixture.hex.replace('5C','5D')}}),/checksum/);
  for (const hex of ['',fixture.hex+fixture.hex,':00000001FF',fixture.hex.slice(0,20),
    fixture.hex.replace('04000000','04000100').replace('5C','5B'),
    ':020000040001F9\n'+fixture.hex,fixture.hex.split('\r\n')[0]+'\n'+fixture.hex])
    assert.throws(()=>B.inspectHex(hex,result.target));
  assert.throws(()=>B.inspectHex(fixture.hex,{flash:3}),/exceeds/);
  assert.notEqual(req.inputs,(await request(good,'nano-atmega328old')).inputs);
}
async function workspace() {
  const db=database(),h=setupGuide(nano,db);
  h.load('lib/workbench.js');
  await h.until(()=>h.session && h.el('sim-state').textContent==='Idle');
  const dialog=()=>h.context.document.body.querySelectorAll('dialog').at(-1);
  const ui=id=>dialog()?.querySelectorAll('[id]').find(n=>n.id==='firmware-'+id);
  const store=B.history(h.vfs);
  h.session.setValue(good);
  assert.ok(!h.el('program-builds').hidden);
  await h.el('program-builds').click();
  await ui('prepare').click();
  const req=B.parse(ui('request').value);
  assert.equal(req.source,h.session.getValue());
  const result=process.argv.includes('--real')?await native(req):await B.finish(req,fixture);
  const send=async record=>{ui('response').value=JSON.stringify(record);await ui('response').emit('change');};
  await send({...result,digest:'wrong'});
  assert.equal((await store.list()).length,0);
  assert.match(ui('status').textContent,/integrity/);
  await send(result);
  assert.match(ui('status').textContent,/Stored/,ui('status').textContent);
  assert.equal(ui('hex').disabled,false);
  assert.equal((await store.read(req.id)).digest,result.digest);
  await assert.rejects(store.save(result));
  // The transient copy ID changes every time a template is opened.
  const again=setupGuide(nano,db);
  again.load('lib/workbench.js');
  await again.until(()=>again.session);
  again.session.setValue(good);
  await again.el('program-builds').click();
  const reopened=again.context.document.body.querySelectorAll('dialog').at(-1);
  assert.equal(reopened.querySelectorAll('button').find(n=>n.id==='firmware-hex').disabled,false);
  again.window.emit('pagehide');
  ui('processor').value='nano-atmega328old';
  await ui('processor').emit('change');
  assert.equal(ui('hex').disabled,true);
  ui('close').click();
  h.session.setValue(bad);
  await h.el('program-builds').click();
  assert.ok(ui('hex').disabled);
  await ui('prepare').click();
  const changed=B.parse(ui('request').value);
  await send(result);
  assert.match(ui('status').textContent,/another request/);
  const failure=await B.finish(changed,{...fixture,success:false,flash:0,ram:0,hex:null,
    diagnostics:[{file:'DeckSketch.ino',line:2,column:3,message:'bad call',severity:'error'}]});
  ui('cancel').click();
  await send(failure);
  assert.equal((await store.list()).length,1);
  ui('paste').value=JSON.stringify(failure);
  await ui('accept').click();
  assert.equal((await store.list()).length,2);
  assert.ok(!ui('hex'));
  await dialog().querySelectorAll('button').find(b=>b.textContent.includes('2:3')).click();
  assert.equal(h.position.line,2);
  await h.el('program-builds').click();
  await ui('prepare').click();
  const stale=await B.finish(B.parse(ui('request').value),fixture);
  h.session.setValue(good);
  await send(stale);
  assert.equal((await store.list()).length,2);
  ui('close').click();
  await h.vfs.put('/firmware_builds/'+req.id+'.json','{}');
  assert.ok((await store.list()).some(item=>item.invalid));
  await store.remove(req.id);
  assert.equal((await store.list()).length,1);
  assert.equal(h.session.getValue(),good);
  h.window.emit('pagehide');
}
async function editors() {
  const db=database(),trial=setupGuide(nano,db);
  trial.load('lib/workbench.js');
  await trial.until(()=>trial.session && trial.el('sim-state').textContent==='Idle');
  await trial.commands.saveProgram.exec();
  await trial.until(()=>trial.redirect);
  const id=trial.redirect.searchParams.get('circuit');
  const read=async p=>new TextDecoder().decode((await trial.vfs.fileSystem.readFile(p)).bytes);
  const {path:source}=JSON.parse(await read('/user_simulations/'+id+'/source.json'));
  const original=await read(source);
  trial.window.emit('pagehide');
  let first;
  for (const page of ['user_circuits.html','simulation.html','ide.html']) {
    const h=await start(page,db,id,source,true);
    if (page!=='ide.html') await h.el('sim-open-program').click();
    h.session.setValue(good);
    await h.el('program-builds').click();
    const panel=h.context.document.body.querySelectorAll('dialog').at(-1);
    const ui=id=>panel.querySelectorAll('[id]').find(n=>n.id==='firmware-'+id);
    await ui('prepare').click();
    assert.ok(ui('request').value,ui('status').textContent);
    const req=B.parse(ui('request').value);
    assert.equal(req.source,good);
    if (first) assert.equal(req.inputs,first.inputs);
    else first=req;
    assert.equal(await read(source),original);
    h.window.emit('pagehide');
  }
}
async function extension(pi=false) {
  // Exercise the real panel, isolated bridge and worker together. The test
  // controls both ends of each port, including late delivery after detach.
  const vm=require('node:vm');
  const h=setupGuide(pi?'electronics_raspberry_pi_5--electronics_bh1750_gy302':nano);
  h.load('lib/workbench.js');
  await h.until(()=>h.session && h.el('sim-state').textContent==='Idle');
  if (!pi) h.session.setValue(good);
  const doc=h.context.document;
  const panel=()=>doc.body.querySelectorAll('dialog').at(-1);
  const prefix=pi?'pi-':'firmware-';
  const ui=id=>panel()?.querySelectorAll('[id]').find(n=>n.id===prefix+id);
  const byId=doc.getElementById,query=doc.querySelector;
  doc.getElementById=id=>id.startsWith(prefix)?ui(id.slice(prefix.length)):byId(id);
  doc.querySelector=s=>s.startsWith('dialog[open] #')?doc.getElementById(s.split('#')[1]):query(s);
  function event() {
    const listeners=[];
    return {addListener:f=>listeners.push(f),emit:v=>Promise.all(listeners.map(f=>f(v)))};
  }
  const port=()=>({onMessage:event(),onDisconnect:event()});
  const tab={id:1,url},id='a'.repeat(32),calls=[];
  let isolated,authorised=false,confirmations=0,disconnected=0;
  const script=name=>fs.readFileSync(path.join(__dirname,'firmware/extension',name),'utf8');
  const chrome={action:{onClicked:event(),async setBadgeText(){}},
    scripting:{async executeScript({target,files,world}){
      assert.equal(target.tabId,tab.id);
      assert.equal(world,'ISOLATED');
      vm.runInContext(script(files[0]),isolated);
    }},
    runtime:{id,onConnect:event(),connect({name}){
      const worker=port(),page=port();
      worker.sender={id,frameId:0,tab,url,documentId:'document-1'};
      worker.name=name;
      worker.postMessage=page.onMessage.emit;
      page.postMessage=worker.onMessage.emit;
      worker.disconnect=page.onDisconnect.emit;
      page.disconnect=worker.onDisconnect.emit;
      chrome.runtime.onConnect.emit(worker);
      return page;
    },connectNative(host){
      assert.equal(host,'org.deck2000.builder');
      const native=port();
      native.disconnect=()=>disconnected++;
      native.postMessage=message=>calls.push({message,reply:native.onMessage.emit,drop:native.onDisconnect.emit});
      return native;
    }}};
  isolated=vm.createContext({chrome,document:doc,window:h.window,AbortController,Event,setTimeout,clearTimeout,
    confirm:()=>{confirmations++;return authorised;},alert:assert.fail});
  vm.runInNewContext(script('worker.js'),{chrome,URL,console:{error:assert.fail}});
  const press=(id,isTrusted=true)=>doc.emit('click',{target:ui(id),isTrusted});
  if (pi) {
    const target={board:'electronics_raspberry_pi_5',host:'lab-pi'};
    await h.el('program-deploy').click();
    await h.until(()=>ui('source').value.includes('from smbus2 import'));
    assert.equal(calls.length,0);
    await chrome.action.onClicked.emit(tab);
    assert.deepEqual(Object.keys(calls[0].message).sort(),['piCheck','session','url']);
    calls[0].reply(target);
    await ui('review').click();
    assert(!ui('transfer').hidden);
    press('transfer',false);
    assert.equal(confirmations,0);
    press('transfer');
    assert.equal(confirmations,1);
    assert.equal(calls.length,1);
    authorised=true;
    press('transfer');
    assert.equal(calls.length,2);
    assert.equal(calls[1].message.piTransfer.source,ui('source').value);
    assert(ui('source').readOnly);
    await ui('cancel').click();
    assert.equal(disconnected,2);
    const response={...target,id:calls[1].message.piTransfer.id,sha256:calls[1].message.piTransfer.sha256,folder:'deck2000-'+'a'.repeat(24)};
    calls[1].reply(response);
    assert(ui('commands').hidden);
    await ui('review').click();
    press('transfer');
    calls.at(-1).reply({...response,id:calls.at(-1).message.piTransfer.id});
    assert.match(ui('status').textContent,/Verified/);
    assert(ui('commands').querySelectorAll('pre')[0].textContent.endsWith(' lab-pi'));
    press('disconnect');
    assert(ui('review').hidden);
    h.window.emit('pagehide');
    return;
  }
  const setup={type:'deck2000.builder',version:1,cli:'1.6.0',core:fixture.core,compiler:'avr-gcc fixture',
    profiles:B.profiles.map(p=>p.fqbn),libraries:[],problem:''};
  const check=()=>{
    assert.deepEqual(Object.keys(calls.at(-1).message).sort(),['check','session','url']);
    assert.equal(calls.at(-1).message.url,url.split('?')[0]);
    assert(calls.at(-1).message.check);
    calls.at(-1).reply(setup);
  };
  await h.el('program-builds').click();
  assert.equal(calls.length,0);
  assert(ui('compile').hidden && ui('check').hidden);
  await chrome.action.onClicked.emit(tab);
  check();
  assert.match(ui('libraries').textContent,/Servo/);
  assert.equal(ui('check').disabled,false);
  press('check');
  calls.at(-1).drop();
  assert.match(ui('setup').textContent,/installation/);
  press('check');
  calls.at(-1).reply({...setup,profiles:[]});
  assert.match(ui('setup').textContent,/Unexpected/);
  press('check');
  setup.libraries=['Servo@1.3.0'];
  check();
  assert(ui('libraries').hidden);
  assert.match(ui('setup').textContent,/Servo@1.3.0/);
  await ui('prepare').click();
  const count=calls.length;
  press('compile',false);
  assert.equal(confirmations,0);
  press('compile');
  assert.equal(confirmations,1);
  assert.equal(calls.length,count);
  authorised=true;
  const preview=ui('source').textContent;
  ui('source').textContent='Different source';
  press('compile');
  await h.until(()=>!ui('compile').disabled);
  assert.match(ui('status').textContent,/preview changed/);
  assert.equal(calls.length,count);
  ui('source').textContent=preview;
  press('compile');
  assert.equal(calls.length,count+1);
  assert(ui('compile').disabled && ui('accept').disabled && !ui('cancel').disabled);
  const late=calls.at(-1);
  const result=await B.finish(late.message.request,fixture);
  assert.equal(result.request.source,good);
  ui('cancel').click();
  assert.equal(disconnected,calls.length);
  await ui('prepare').click();
  late.reply(result);
  assert.equal((await B.history(h.vfs).list()).length,0);
  assert(!ui('compile').disabled);
  press('compile');
  const op=calls.at(-1);
  const compiled=process.argv.includes('--real')?await connected(op.message):await B.finish(op.message.request,fixture);
  assert(compiled.success,compiled.log);
  op.reply(compiled);
  await h.until(()=>ui('upload') && !ui('prepare').disabled);
  assert.equal((await B.history(h.vfs).list()).length,1);
  assert.equal((await B.history(h.vfs).read(op.message.request.id)).artifact.sha256,compiled.artifact.sha256);
  assert.match(ui('status').textContent,/Stored/);
  await ui('prepare').click();
  press('compile');
  ui('close').click();
  assert.equal(disconnected,calls.length);
  const before=calls.length;
  await h.el('program-builds').click();
  assert.equal(calls.length,before);
  assert.match(ui('connection').textContent,/Ready/);
  await ui('prepare').click();
  press('disconnect');
  assert(ui('compile').hidden && !ui('download').disabled);
  press('compile');
  assert.equal(calls.length,before);
  // A toolbar click with a prepared request keeps the original shortcut.
  await chrome.action.onClicked.emit(tab);
  check();
  assert.equal(calls.length,before+2);
  assert.equal(calls.at(-1).message.request.source,good);
  calls.at(-1).drop();
  await h.until(()=>!ui('compile').disabled);
  assert.match(ui('status').textContent,/installation/);
  ui('close').click();
  h.window.emit('pagehide');
}
function frame(message) {
  const input=Buffer.from(JSON.stringify(message));
  const size=Buffer.alloc(4);
  size.writeUInt32LE(input.length);
  return Buffer.concat([size,input]);
}
function native(req) {
  const child=spawnSync(process.execPath,[path.join(__dirname,'firmware/native.cjs'),'offline'],
    {input:frame({url,request:req}),timeout:130000});
  assert.equal(child.status,0,String(child.stderr));
  assert.equal(child.stdout.readUInt32LE(),child.stdout.length-4);
  return B.verify(JSON.parse(child.stdout.subarray(4).toString()),req);
}
async function connected(message,env=process.env,launcher) {
  const child=launcher?spawn(launcher,[],{env,timeout:130000}):
    spawn(process.execPath,[path.join(__dirname,'firmware/native.cjs'),'offline'],{env,timeout:130000});
  const closed=once(child,'close'),chunks=[];
  child.stdout.on('data',chunk=>chunks.push(chunk));
  const bytes=frame({url,session:true,...message});
  child.stdin.write(bytes.subarray(0,2));
  child.stdin.write(bytes.subarray(2));
  // Keep the request pipe open, just as a Chrome native port does.
  const [code]=await closed;
  assert.equal(code,0);
  const reply=Buffer.concat(chunks);
  assert.equal(reply.readUInt32LE(),reply.length-4);
  return JSON.parse(reply.subarray(4));
}
async function setupChecks() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deck-builder-test-'));
  try {
    const env={...process.env,HOME:dir,TMPDIR:dir,DECK_ARDUINO_CLI:path.join(dir,'missing')};
    const missing=await connected({check:true},env);
    assert.match(missing.problem,/Install Arduino CLI/);
    assert.equal(B.builderStatus(missing).ready,false);
    assert.ok(!JSON.stringify(missing).includes(dir));
    if (!['darwin','linux'].includes(process.platform)) return;
    const run=(...args)=>spawnSync(process.execPath,args,{env,encoding:'utf8'});
    assert.equal(run('-p','require("node:os").homedir()').stdout.trim(),dir);
    const installer=path.join(__dirname,'firmware/install.cjs'),id='b'.repeat(32);
    assert.notEqual(run(installer,'invalid-id').status,0);
    const installed=run(installer,id);
    assert.equal(installed.status,0,installed.stderr);
    const manifest=JSON.parse(fs.readFileSync(installed.stdout.trim().split('\n').at(-1)));
    assert.deepEqual(manifest.allowed_origins,['chrome-extension://'+id+'/']);
    assert.ok(manifest.path.startsWith(dir+path.sep));
    const hosted={url:'https://deck2000.org/user_circuits.html',check:true};
    assert.match((await connected(hosted,env,manifest.path)).error,/not paired/);
    assert.match((await connected({piCheck:true},env,manifest.path)).error,/No Pi paired/);
    assert.notEqual(run(installer,id,'--pi','pico2','lab-pi').status,0);
    assert.notEqual(run(installer,id,'--pi','5','lab-pi;other').status,0);
    assert.equal(run(installer,id,'--pi','5','lab-pi').status,0);
    const pi={board:'electronics_raspberry_pi_5',host:'lab-pi'};
    assert.deepEqual(await connected({piCheck:true},env,manifest.path),pi);
    assert.match((await connected({piCheck:true,url:hosted.url},env,manifest.path)).error,/not paired/);
    assert.match((await connected({piTransfer:{...pi,host:'other'}},env,manifest.path)).error,/pairing changed/);
    assert.equal(run(installer,id,'--hosted').status,0);
    assert.match((await connected({piCheck:true},env,manifest.path)).error,/No Pi paired/);
    assert.match((await connected(hosted,env,manifest.path)).problem,/Install Arduino CLI/);
    // Simulate a slow CLI. Closing a live port must stop the child process,
    // clean the temporary build and produce no success or failure record.
    const marker=path.join(dir,'started');
    const tool=path.join(dir,"builder's slow cli");
    env.DECK_TEST_NODE=process.execPath;
    fs.writeFileSync(tool,'#!/bin/sh\nexec "$DECK_TEST_NODE" "$HOME/slow.cjs"\n',{mode:0o700});
    fs.writeFileSync(path.join(dir,'slow.cjs'),[
      'const mark=name=>require("fs").writeFileSync(process.env.HOME+"/"+name,"");',
      'process.once("SIGTERM",()=>{mark("stopped");process.exit(0);});',
      'mark("started");setTimeout(()=>process.exit(1),8000);'
    ].join('\n'));
    env.DECK_ARDUINO_CLI=tool;
    assert.equal(run(installer,id).status,0);
    delete env.DECK_ARDUINO_CLI;
    const child=spawn(manifest.path,[],{env,timeout:5000});
    const closed=once(child,'close'),chunks=[];
    child.stdout.on('data',c=>chunks.push(c));
    child.stdin.write(frame({url,session:true,request:await request()}));
    for (let i=0;i<200 && !fs.existsSync(marker);i++) await new Promise(resolve=>setTimeout(resolve,10));
    child.stdin.end();
    assert.equal((await closed)[0],0);
    assert(fs.existsSync(marker));
    assert(fs.existsSync(path.join(dir,'stopped')));
    assert.equal(chunks.length,0);
    assert(!fs.readdirSync(dir).some(f=>f.startsWith('deck-build-')));
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
async function real() {
  const info=await connected({check:true});
  assert(B.builderStatus(info,good).ready,info.problem);
  assert.deepEqual(B.builderStatus(info,good).missing,[]);
  assert.deepEqual(info.profiles,B.profiles.map(p=>p.fqbn));
  const req=await request();
  const built=await B.verify(await connected({request:req}),req);
  assert.equal(built.compiler,info.compiler);
  assert.equal(built.cli,info.cli);
  assert.ok(built.success,built.log);
  assert.ok(built.libraries.some(s=>s.startsWith('Servo@')));
  assert.ok(built.flash>0 && built.ram>0);
  assert.equal(built.artifact.name,'DeckSketch.ino.hex');
  const failed=await native(await request(bad));
  assert.ok(!failed.success && !failed.artifact);
  assert.ok(failed.diagnostics.some(d=>d.line===2 && d.file==='DeckSketch.ino'));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deck-tool-check-'));
  try {
    const file=path.join(dir,'build.json');
    const old=await request(good,'nano-atmega328old');
    fs.writeFileSync(file,JSON.stringify(old));
    const child=spawnSync(process.execPath,[path.join(__dirname,'firmware/build.cjs'),file],{timeout:130000});
    assert.equal(child.status,0,String(child.stderr));
    const second=await B.verify(JSON.parse(fs.readFileSync(path.join(dir,'build.result.json'))),old);
    assert.ok(second.success && second.target.fqbn.endsWith('atmega328old'));
    assert.notEqual(second.request.inputs,built.request.inputs);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
  console.log('Arduino CLI '+built.cli+' · '+built.core+' · '+built.compiler+' · '+built.libraries.join(', ')+
    ' · '+built.flash+' bytes flash, '+built.ram+' bytes RAM. Verified both Nano processors, native messaging, file export and a real error on line 2.');
}
(async()=>{
  await validation();
  await workspace();
  await editors();
  await extension();
  await extension(true);
  await setupChecks();
  if (process.argv.includes('--real')) await real();
  console.log('Verified local setup, extension consent and cancellation, build identity, HEX checks, storage, invalidation, diagnostics and late results.');
})().catch(error=>{console.error(error);process.exitCode=1;});
