'use strict';

// A Web Serial double models the wire protocol. The offline MicroPython
// interpreter actually executes the probes, test drafts and filesystem code.
// All files exist only in the interpreter's in-memory WASM filesystem.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {setImmediate:tick}=require('node:timers/promises');
const {setupGuide,database,start,workerDriver}=require('./simulation/editor_host.cjs');
const encode=s=>new TextEncoder().encode(s);
const decode=b=>new TextDecoder().decode(b);
const usb={usbVendorId:0x2e8a,usbProductId:5};
const identity='Deck2000|micropython|rp2|1.26.0|RPI_PICO2|Raspberry Pi Pico2 with RP2350';
const guide='electronics_raspberry_pi_pico2--electronics_bh1750_gy302';

async function interpreter() {
  const context=vm.createContext({performance,URL,TextEncoder,TextDecoder,atob,setTimeout,clearTimeout,
    WorkerGlobalScope:class {},crypto:require('node:crypto').webcrypto});
  context.self=context;
  const src=fs.readFileSync(require.resolve('../docs/lib/simulation/vendor/micropython.js'),'utf8');
  const mp=await vm.runInContext(src+'\nDeckLoadMicroPython({now:0,sleep:async()=>{}})',context);
  // Translate WASI's missing-file number to RP2's ENOENT.
  await mp.runPython([
    'import os','_stat=os.stat','def stat(path):',' try: return _stat(path)',
    ' except OSError as e:','  if e.args[0]==44: raise OSError(2)','  raise','os.stat=stat',
    'def print(*args,sep=" "):',' global _out',' _out+=sep.join(str(a) for a in args)+"\\r\\n"'
  ].join('\n'));
  return mp;
}
async function fixture() {
  const mp=await interpreter();
  const port=new EventTarget();
  const f={port,mp,usb,identity,commands:[],opens:0,requests:0,closes:0,writes:0,interrupts:0};
  let input,output,code=[],credit=0,mode;
  const quantum=37;
  function reply(bytes) {
    // Split headers and multi-byte characters, combine EOTs and prompts.
    if (!bytes.length) return;
    if (bytes.length>1) input.enqueue(bytes.slice(0,1));
    input.enqueue(bytes.slice(bytes.length>1?1:0));
  }
  async function finish() {
    const source=decode(Uint8Array.from(code));
    f.commands.push(source);
    mode='raw';
    if (source.includes('# wait for interrupt')) {
      mode='running';
      reply(Uint8Array.of(4));
      reply(encode('Running °C\n'));
      return;
    }
    let text='',error='';
    try {
      await mp.runPython('_out=""');
      await mp.runPython(source);
      text=mp.globals.get('_out');
      if (source.includes('implementation.name')) {
        assert.match(text,/^Deck2000\|micropython\|webassembly\|/);
        text=f.identity+'\r\n';
      }
      if (text==='staged\r\n' && f.corrupt) mp.FS.writeFile('/_deck2000/transfer.tmp','incorrect');
      if (text==='staged\r\n' && f.conflict) mp.FS.writeFile('/sensor.py','new');
      if (text==='saved\r\n' && f.damage) mp.FS.writeFile('/sensor.py','truncated');
    } catch (e) {error=e.message;}
    reply(Uint8Array.of(4));
    if (text) reply(encode(text));
    reply(encode('\x04'+error+'\x04>'));
  }
  async function write(bytes) {
    f.writes++;
    const data=decode(bytes);
    if (data==='\x03\x03') {mode='interrupt';return;}
    if (mode==='interrupt' && data==='\x01') {
      mode='raw';
      if (!f.silent) reply(encode('KeyboardInterrupt\r\nraw REPL; CTRL-B to exit\r\n>'));
    } else if (mode==='raw' && data==='\x05A\x01') {
      if (f.unsupported) {reply(Uint8Array.of(82,0));return;}
      mode='paste';
      credit=quantum*2;
      code=[];
      reply(Uint8Array.of(82,1,quantum,0,1));
    } else if (mode==='paste' && data==='\x04') {
      await finish();
    } else if (mode==='paste') {
      assert.ok(bytes.length<=credit,'Host exceeded raw-paste credit');
      credit-=bytes.length;
      code.push(...bytes);
      if (credit<quantum) {
        credit+=quantum;
        reply(Uint8Array.of(1));
      }
    } else if (mode==='running' && data==='\x03') {
      f.interrupts++;
      mode='raw';
      reply(encode('\x04KeyboardInterrupt\r\n\x04>'));
    } else if (mode==='raw' && data==='\x02') mode='friendly';
    else throw Error('Unexpected REPL input in '+mode);
  }
  port.getInfo=()=>f.usb;
  port.open=async({baudRate})=>{
    f.opens++;
    assert.equal(baudRate,115200);
    port.readable=new ReadableStream({start(c){input=c;}});
    port.writable=output=new WritableStream({write});
  };
  port.close=async()=>{
    assert.ok(!port.readable.locked && !output.locked);
    f.closes++;
  };
  f.serial={async requestPort(options){
    f.requests++;
    assert.equal(options.filters.length,1);
    assert.deepEqual({...options.filters[0]},usb);
    return port;
  }};
  return f;
}

async function editor() {
  const f=await fixture(),h=setupGuide(guide);
  h.window.navigator={serial:f.serial};
  h.window.isSecureContext=true;
  h.load('lib/workbench.js');
  await h.until(()=>h.session);
  const draft='def run():\r\n    print("Light °C")\r\n';
  h.session.setValue(draft);
  const source=h.session.getValue();
  const manager=h.run('DeckHardware.browser()');
  h.el('program-deploy').click();
  const dialog=h.context.document.body.querySelectorAll('dialog').at(-1);
  const ui=id=>{
    const item=dialog.querySelectorAll('[id]').find(n=>n.id==='pico-'+id);
    assert.ok(item,id+' missing · '+dialog.querySelectorAll('p').map(n=>n.textContent).join(' '));
    return item;
  };
  assert.equal(f.requests,0);
  assert.ok(ui('tools').hidden);
  const live=ui('connect').click();
  await tick();
  assert.equal(manager.state.phase,'connected',ui('status').textContent);
  assert.equal(f.writes,0,'A chooser is not permission to interrupt');
  assert.throws(()=>manager.connect({owner:'Monitor',baudRate:115200,receive(){}}),/using/);
  await ui('identify').click();
  assert.match(ui('board').textContent,/RP2350.*MicroPython 1\.26/,ui('status').textContent);
  assert.equal(f.commands.length,1);
  assert.equal(ui('tools').hidden,false);
  ui('call').checked=true;
  ui('run').click();
  assert.equal(ui('source').textContent,source+'\nrun()\n');
  ui('cancel').click();
  ui('confirm').click();
  assert.equal(f.commands.length,1);
  const check=id=>dialog.querySelectorAll('[id]').find(n=>n.id==='deploy-checks-'+id);
  check('expected').value='Light °C';
  check('arm').click();
  ui('run').click();
  await ui('confirm').click();
  assert.match(ui('status').textContent,/returned/,ui('status').textContent);
  assert.match(ui('log').textContent,/Light °C/);
  assert.match(check('watch').textContent,/Exact line/);
  assert.equal(f.commands.at(-1),source+'\nrun()\n');
  assert.equal(f.mp.FS.analyzePath('/example.py').exists,false);
  const count=f.commands.length;
  for (const bad of ['main.py','BOOT.py','_boot.py','../test.py','x.py"','os.py','/f.py','main.mpy']) {
    ui('name').value=bad;
    await ui('inspect').click();
    assert.equal(f.commands.length,count);
    assert.ok(ui('review').hidden);
  }
  ui('name').value='example.py';
  await ui('inspect').click();
  assert.match(ui('scope').textContent,/Create \/example\.py/,ui('status').textContent);
  assert.equal(ui('source').textContent,source,'Save must never append a call');
  assert.ok(ui('backup').hidden);
  await ui('confirm').click();
  assert.match(ui('status').textContent,/Verified \/example\.py/,ui('status').textContent);
  assert.equal(decode(f.mp.FS.readFile('/example.py')),source);
  assert.equal(f.mp.FS.analyzePath('/_deck2000').exists,false);
  await ui('inspect').click();
  assert.match(ui('status').textContent,/Matched.*No file written/);
  assert(ui('review').hidden);
  assert.match(check('title').textContent,/Matched/);
  f.mp.FS.writeFile('/example.py','old');
  await ui('inspect').click();
  assert.equal(ui('backup').hidden,false);
  assert.match(ui('confirm').textContent,/Replace/);
  ui('cancel').click();
  assert.equal(decode(f.mp.FS.readFile('/example.py')),'old');
  await ui('inspect').click();
  await ui('confirm').click();
  assert.equal(decode(f.mp.FS.readFile('/example.py')),source,ui('status').textContent);
  ui('run').click();
  const sent=f.commands.length;
  h.session.setValue('print("different draft")');
  await ui('confirm').click();
  await live;
  assert.equal(f.commands.length,sent,'Never run a stale review');
  assert.equal(manager.state.phase,'idle');
  assert.deepEqual(await h.vfs.ls('/'),[]);
  assert.equal(f.opens,f.closes);
  h.window.emit('pagehide');
}

async function protocol() {
  const f=await fixture(),h=setupGuide(guide);
  h.load('lib/workbench.js');
  await h.until(()=>h.session);
  const manager=h.run('DeckHardware').create(f.serial),pico=h.run('DeckPico');
  assert.throws(()=>pico.program('print(1)\x04'),/control/);
  assert.throws(()=>pico.program('é'.repeat(32769)),/64 KiB/);
  let valid=true;
  const connect=async()=>{
    const c=pico.connect(manager,null,()=>valid,300);
    await tick();
    return c;
  };
  f.usb={...usb,usbProductId:9};
  await assert.rejects(pico.connect(manager,null,()=>true).done,/USB/);
  assert.equal(f.opens,0);
  f.usb=usb;
  for (const wrong of [identity.replace('Pico2','Pico 2 W'),identity.replace('RP2350','RP2040'),
    identity.replace('RPI_PICO2','RPI_PICO2_W'),identity.replace('rp2','esp32'),'unrecognised']) {
    f.identity=wrong;
    const c=await connect();
    await assert.rejects(c.identify(),/did not report/);
    await c.done;
  }
  assert.ok(f.commands.every(s=>s.includes('implementation.name')));
  f.identity=identity;
  for (const [failure,reason] of [['silent',/No response/],['unsupported',/Raw paste/]]) {
    f[failure]=true;
    const c=await connect();
    await assert.rejects(c.identify(),reason);
    await c.done;
    f[failure]=false;
  }
  const live={started(){},output(){}};
  for (const test of ['changed','conflict','corrupt','occupied','large','damage','script error','interrupt','unplug']) {
    const c=await connect();
    await c.identify();
    if (test==='script error') {
      await assert.rejects(c.run('raise ValueError("sensor missing")',live),/sensor missing/);
    } else if (test==='interrupt' || test==='unplug') {
      let started=false,out='';
      const pending=c.run('# wait for interrupt\nwhile True: pass',{started(){started=true;},output(s){out+=s;}});
      await tick();
      assert.ok(started && out.includes('Running °C'));
      if (test==='interrupt') {
        valid=false;
        await c.interrupt();
        assert.ok((await pending).interrupted);
        valid=true;
        await c.disconnect();
        assert.equal(f.interrupts,1);
      } else {
        const lost=assert.rejects(c.done,/disconnect/);
        const ended=assert.rejects(pending,/closed/);
        f.port.dispatchEvent(new Event('disconnect'));
        await Promise.all([lost,ended]);
        continue;
      }
    } else {
      f.mp.FS.writeFile('/sensor.py','old');
      const ticket=await c.inspect('sensor.py');
      assert.equal(decode(ticket.previous),'old');
      assert.throws(()=>c.save(ticket,'print(0)',false,()=>{}),/confirm/);
      if (test==='changed') f.mp.FS.writeFile('/sensor.py','new');
      if (test==='occupied') f.mp.FS.mkdir('/_deck2000');
      f.corrupt=test==='corrupt';
      f.conflict=test==='conflict';
      f.damage=test==='damage';
      const source='print("Never execute this file during copy")\r\n'+'# µ\n'.repeat(900);
      const saving=c.save(ticket,source,true,()=>{});
      if (test==='large') {
        assert.equal(await saving,encode(source).length);
        assert.equal(decode(f.mp.FS.readFile('/sensor.py')),source);
        await c.disconnect();
      } else if (test==='damage') {
        await assert.rejects(saving,/Destination readback failed/);
        assert.equal(decode(f.mp.FS.readFile('/sensor.py')),'truncated');
      } else {
        const conflict=test==='changed' || test==='conflict';
        await assert.rejects(saving,conflict?/changed/:test==='corrupt'?/readback/:/OSError/);
        assert.equal(decode(f.mp.FS.readFile('/sensor.py')),conflict?'new':'old');
        if (test==='corrupt' || test==='conflict') f.mp.FS.unlink('/_deck2000/transfer.tmp');
        if (test!=='changed') f.mp.FS.rmdir('/_deck2000');
      }
    }
    await c.done;
  }
  assert.equal(f.opens,f.closes);
  h.window.emit('pagehide');
}
async function savedEditors() {
  const db=database(),trial=setupGuide(guide,db);
  trial.load('lib/workbench.js');
  await trial.until(()=>trial.session && trial.el('sim-state').textContent==='Idle');
  trial.commands.saveProgram.exec();
  await trial.until(()=>trial.workers.length || trial.redirect);
  if (!trial.redirect) {
    const drive=await workerDriver(trial.workers.at(-1));
    await drive('verifyPython');
    await trial.until(()=>trial.redirect);
  }
  const id=trial.redirect.searchParams.get('circuit');
  const read=async(vfs,p)=>decode((await vfs.fileSystem.readFile(p)).bytes);
  const {path}=JSON.parse(await read(trial.vfs,'/user_simulations/'+id+'/source.json'));
  const original=await read(trial.vfs,path);
  trial.window.emit('pagehide');
  const f=await fixture();
  for (const page of ['simulation.html','user_circuits.html','ide.html']) {
    const h=await start(page,db,id,path,true,undefined,env=>{env.window.navigator={serial:f.serial};});
    if (page!=='ide.html') await h.el('sim-open-program').click();
    const draft='print("'+page+'")';
    h.session.setValue(draft);
    h.el('program-deploy').click();
    const panel=h.context.document.body.querySelectorAll('dialog').at(-1);
    const ui=id=>panel.querySelectorAll('[id]').find(n=>n.id==='pico-'+id);
    assert.ok(ui('connect'),page+' · '+ui('status')?.textContent);
    const live=ui('connect').click();
    await tick();
    await ui('identify').click();
    ui('run').click();
    assert.equal(ui('source').textContent,draft);
    await ui('confirm').click();
    assert.equal(f.commands.at(-1),draft);
    await ui('disconnect').click();
    await live;
    assert.equal(await read(h.vfs,path),original);
    h.window.emit('pagehide');
  }
  assert.equal(f.closes,3);
}
(async()=>{
  const timeout=setTimeout(()=>{throw Error('Pico session stalled');},30000);
  try {
    await editor();
    await protocol();
    await savedEditors();
    console.log('Verified Pico 2 identification, credit windows, draft review, physical output, Ctrl+C, protected files, WASM filesystem writes, overwrite checks, byte comparisons, failures and disconnects.');
  } finally {clearTimeout(timeout);}
})().catch(error=>{console.error(error);process.exitCode=1;});
