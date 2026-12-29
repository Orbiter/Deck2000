'use strict';

// Exercise the same Ace buffers, source compiler and VFS revision checks as
// the offline editors. Only DOM controls and IndexedDB requests are stand-ins.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,load,src}=require('./check_components.cjs');
const {database}=require('./check_infrastructure.cjs');
const {setupGuide,start,workerDriver}=require('./simulation/editor_host.cjs');

Object.assign(context,{EventTarget,Uint8Array,Blob,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})}});
for (const name of ['workspace/vfs','workspace/vfs-editor','simulation/sync','simulation/program-session','simulation/program-view'])
  load('lib/'+name);
const {programs,example}=vm.runInContext(
  '({programs:DeckProgramSession,example:DeckFirmware.program("blink").source})',context);
const target={mode:'blink',controller:'controller'};
const path='/Blink.ino',updated=example.replaceAll('1000','200');
const vfs=new context.VirtualFileSystem(database());

async function builds() {
  let draft={mode:target.mode,target,path,source:example,buffer:{}};
  const notes=[];
  let release,checks=0;
  const session=programs.create({read:()=>draft,notify:event=>notes.push(event),
    validate(){if (!checks++) return new Promise(resolve=>{release=resolve;});}});
  const first=session.build('Verify');
  assert.ok(session.checking);
  const old=draft;
  draft={...draft,source:updated};
  assert.ok(session.changed());
  draft=old;
  const image=await session.build();
  assert.equal(image.source,example);
  release();
  await assert.rejects(first,/changed/);
  assert.equal(notes.at(-1).image,image);
  assert.ok(!session.checking);
  assert.ok(!session.changed());
  assert.equal(await session.build('Compile'),image);
  assert.equal(checks,3,'Every build rechecks the circuit, including cached programs');
  for (const change of [{target:{...target}},{path:'/Other.ino'},{buffer:{}},{source:updated}]) {
    draft={...draft,...change};
    assert.ok(session.changed());
    const next=await session.build();
    assert.notEqual(next,image);
    assert.equal(next.path,draft.path);
    assert.equal(next.source,draft.source);
  }
  draft={...draft,source:example.replace('delay','oops')};
  await assert.rejects(session.build(),/oops/);
  assert.ok(notes.at(-1).error);
  const pending=programs.create({read:()=>draft,notify:event=>notes.push(event)});
  draft={...draft,source:example};
  const late=pending.build();
  draft={...draft,source:updated};
  pending.changed();
  const current=pending.build();
  await assert.rejects(late,/changed/);
  assert.equal((await current).source,updated);
  assert.equal(notes.at(-1).image.source,updated);
  assert.equal(programs.diagnostic('no line information'),undefined);
  assert.deepEqual({...programs.diagnostic('Line 2\nLine 10, column 6\nSyntax error')},
    {row:9,column:5,text:'Syntax error',type:'error'});
  console.log('Verified controller, tab, source and path isolation, stale checks, compiled reuse and diagnostics.');
}

async function storage() {
  const id='design-'+'a'.repeat(32);
  const link=()=>src.open(vfs,id,target);
  await vfs.fileSystem.write(path,example.replaceAll('\n','\r\n'));
  const other=link();
  await other.read();
  const original=await vfs.fileSystem.readFile(path);
  await assert.rejects(other.assign(path,{file:original,source:updated}),/differs/);
  await other.assign(path,{file:original,source:example});
  const program={path,source:example};
  const file=await link().checkout(program);
  assert.equal(file.source,example);
  const image=await src.build('blink',path,updated);
  await assert.rejects(file.save({...image,path:'/unassigned.ino'}),/Verify/);
  await assert.rejects(file.save({...image,id:'imu'}),/Verify/);
  await assert.rejects(link().checkout({...program,source:updated}),/changed/);
  // Switch away and back to the same path. Even identical manifest contents
  // can't promote the revision that was checked out for an earlier draft.
  await other.assign('');
  await assert.rejects(link().checkout(program),/assignment changed/);
  await other.assign(path);
  await assert.rejects(file.save(image),{code:'ESTALE'});
  assert.equal(await link().source(path),example);
  const replaced=await link().checkout(program);
  await vfs.fileSystem.rm(path);
  await vfs.fileSystem.write(path,example);
  await assert.rejects(replaced.save(image),{code:'ESTALE'});
  await assert.rejects(other.assign(path,{file:original,source:example}),/differs/);
  // Change the selected source after validation but before the manifest
  // write transaction starts. The old assignment must survive.
  const another='/Other.ino',fs=vfs.fileSystem,write=fs.write;
  await fs.write(another,updated);
  fs.write=async(...args)=>{
    fs.write=write;
    await fs.write(another,example);
    return fs.write(...args);
  };
  await assert.rejects(other.assign(another),{code:'ESTALE'});
  assert.equal(await link().read(),path);
  assert.equal(await link().source(path),example);
  const unused='design-'+'9'.repeat(32);
  const left=src.open(vfs,unused,target),right=src.open(vfs,unused,target);
  const generated=await left.checkout();
  assert.ok(generated.generated);
  await right.read();
  await right.assign(path);
  const paths=await vfs.ls('/');
  await assert.rejects(generated.save(await src.build('blink',generated.path,generated.source)),{code:'EEXIST'});
  assert.deepEqual(await vfs.ls('/'),paths,'A failed assignment cannot leave an orphaned copy');
  assert.equal(await left.read(),path);
  const originalCopy=await left.copy(example);
  const secondCopy=await left.copy(updated);
  assert.notEqual(originalCopy,secondCopy);
  assert.equal(await left.source(originalCopy),example);
  assert.equal(await left.source(secondCopy),updated);
  assert.equal(await left.read(),secondCopy);
  console.log('Verified CRLF, changed assignments, stale files, replacement identities and wrong-target saves.');
  return {link,program};
}

const sketch=`void setup() {
  Serial.begin(115200);
  pinMode(9, OUTPUT);
}
void loop() {
  digitalWrite(9, HIGH);
  Serial.println(412);
  delay(10);
}`;
async function inspect(host,source) {
  const {el,session,workers}=host;
  const count=workers.length;
  assert.equal(session.getValue(),source);
  await el('program-verify').click();
  assert.match(el('program-result').textContent,/Verified for simulation/);
  await el('program-compile').click();
  assert.match(el('program-result').textContent,/Compiled for simulation/);
  assert.equal(workers.length,count);
  assert.ok(!el('program-debug').disabled,'Expected debug to be available');
  await el('program-debug').click();
  assert.equal(workers.length,count+1,el('sim-problem').textContent);
  const worker=workers.at(-1),drive=await workerDriver(worker);
  const first=await drive('start');
  assert.equal(first.debug.reason,'Entry');
  assert.equal(host.position.line,2);
  assert.equal(el('sim-state').textContent,'Paused');
  assert.equal(el('program-debug').textContent,'Show debugger');
  await el('program-debug').click();
  assert.equal(workers.length,count+1);
  await el('sim-debug-into').click();
  const next=await drive('debugStep');
  assert.equal(next.debug.point.line,3);
  assert.equal(host.position.line,3);
  const row=el('sim-debug-code').children[6];
  assert.ok(row.children[1].textContent.includes('Serial.println'));
  host.editor.guttermousedown({domEvent:{target:{classList:{contains:c=>c==='ace_gutter-cell'}}},
    getDocumentPosition:()=>({row:6}),stop(){}});
  await drive('breakpoints');
  assert.equal(session.getBreakpoints()[6],'ace_breakpoint');
  assert.equal(row.firstChild['aria-pressed'],'true');
  await el('sim-debug-resume').click();
  await drive('resume');
  const stop=await drive('tick');
  assert.equal(stop.debug.reason,'Breakpoint');
  assert.equal(host.position.line,7);
  assert.match(el('sim-debug-location').textContent,/loop · Line 7/);
  session.setValue(source+'\n');
  assert.ok(worker.stopped);
  assert.equal(el('sim-state').textContent,'Idle');
  assert.ok(el('sim-debug-inspector').hidden);
  assert.ok(!host.editor.guttermousedown && !session.getBreakpoints().length);
  assert.equal(workers.length,count+1);
  session.setValue(source);
}

async function workflow() {
  const db=database();
  const guide=setupGuide('electronics_arduino_nano_v3--motor_sg90',db);
  guide.load('lib/workbench.js');
  await guide.until(()=>guide.session && guide.el('sim-state').textContent==='Idle');
  guide.session.setValue(sketch);
  await inspect(guide,sketch);
  assert.deepEqual(await guide.vfs.ls('/'),[]);
  await guide.commands.saveProgram.exec();
  await guide.until(()=>guide.redirect);
  const id=guide.redirect.searchParams.get('circuit');
  const root='/user_simulations/'+id+'/';
  const read=async path=>new TextDecoder().decode((await guide.vfs.fileSystem.readFile(path)).bytes);
  const {path}=JSON.parse(await read(root+'source.json'));
  let expected=sketch;
  guide.window.emit('pagehide');
  for (const page of ['user_circuits.html','simulation.html','ide.html']) {
    const host=await start(page,db,id,path,true);
    const {window,el,until}=host;
    const ide=page==='ide.html';
    if (!ide) await el('sim-open-program').click();
    const session=host.session;
    assert.equal(session?.getValue(),expected,el('sim-assignment').textContent);
    const next=expected+'\n// '+page;
    session.setValue(next);
    await el('program-deploy').click();
    const deploy=host.context.document.body.querySelectorAll('dialog').at(-1);
    assert.match(deploy.querySelectorAll('a').at(-1).href,/controller-programming\.html#arduino-a000005-nano-v3-atmega328p$/);
    await deploy.querySelectorAll('button').find(b=>b.textContent==='Hardware serial…').click();
    const hardware=host.context.document.body.querySelectorAll('dialog').at(-1);
    assert.equal(hardware.querySelectorAll('h2')[0].textContent,'Hardware serial');
    assert.ok(hardware.querySelectorAll('button').find(b=>b.id==='hardware-connect').disabled);
    hardware.emit('cancel');
    assert.equal(session.getValue(),next);
    assert.equal(session.getValue(),next);
    await inspect(host,next);
    assert.equal(await read(path),expected);
    session.setValue(next.replace('delay','oops'));
    await el(ide?'program-verify':'program-save').click();
    assert.match(el('program-result').textContent,/oops/);
    if (ide) await el('studio-assign').click();
    const point=session.getAnnotations()[0];
    assert.equal(point.row,host.position.line-1);
    assert.equal(point.column,host.position.col);
    assert.equal(await read(path),expected);
    session.setValue(next);
    assert.equal(session.getAnnotations().length,0);
    if (!ide) {
      await host.commands.programAction.exec();
      const worker=host.workers.at(-1);
      const drive=await workerDriver(worker);
      assert.equal((await drive('start')).serial[0].text,'412');
      await el('sim-reset').click();
      assert.equal(await read(path),expected);
      await host.commands.saveProgram.exec();
      await until(()=>el('program-editor').hidden && !el('sim-refresh').disabled);
    } else await el('studio-assign').click();
    expected=next;
    assert.equal(await read(path),next);
    window.emit('pagehide');
    console.log(page+' · reopened the same file, verified, compiled, stepped to a breakpoint, rejected a bad edit and saved.');
  }
  const host=await start('user_circuits.html',db,id,path,true);
  const {el,window,until}=host;
  await el('sim-edit-source').click();
  const previous=host.session;
  assert.equal(previous.getValue(),expected);
  previous.setValue(sketch);
  const other=expected+'\n// Another window';
  await guide.vfs.fileSystem.write(path,other);
  await host.commands.saveProgram.exec();
  assert.match(el('program-result').textContent,/Download your draft/);
  assert.equal(previous.getValue(),sketch);
  assert.equal(await read(path),other);
  const incomplete='void setup() {';
  previous.setValue(incomplete);
  await el('program-copy').click();
  const backup=(await host.vfs.ls('/')).find(name=>name.endsWith('-draft.ino'));
  assert.equal(await read('/'+backup),incomplete);
  assert.equal(JSON.parse(await read(root+'source.json')).path,path);
  assert.equal(await read(path),other);
  el('program-cancel').click();
  assert.ok(!el('program-editor').hidden);
  window.confirm=()=>true;
  el('program-cancel').click();
  await until(()=>el('program-editor').hidden && !el('sim-refresh').disabled);
  await el('sim-open-program').click();
  assert.notEqual(host.session,previous);
  assert.equal(host.session.getValue(),other);
  await el('program-cancel').click();
  await until(()=>!el('sim-refresh').disabled);
  el('sim-source').value='';
  await el('sim-source').emit('change');
  const before=await host.vfs.ls('/');
  await el('sim-open-program').click();
  assert.equal(el('program-save').textContent,'Save and assign');
  host.session.setValue(sketch);
  await el('program-verify').click();
  assert.deepEqual(await host.vfs.ls('/'),before);
  await el('program-save').click();
  await until(()=>el('program-editor').hidden && !el('sim-refresh').disabled);
  const assigned=JSON.parse(await read(root+'source.json')).path;
  assert.notEqual(assigned,path);
  assert.equal(await read(assigned),sketch);
  assert.equal(await read(path),other);
  window.emit('pagehide');
  console.log('Verified in-memory guide, shared Ace diagnostics and shortcuts, revision conflict, cancel and reopen.');
}

(async()=>{
  await builds();
  await storage();
  await workflow();
})().catch(error=>{console.error(error);process.exitCode=1;});
