'use strict';

// Independent STK500v1 device double with real Web Stream locks. --real
// compiles both targets locally. No operating-system serial port is opened.
const assert=require('node:assert/strict');
const {setupGuide,database,start}=require('./simulation/editor_host.cjs');
const B=require('../docs/lib/simulation/firmware-build.js');
const N=require('../docs/lib/simulation/nano-loader.js');
const {compile}=require('./firmware/build.cjs');
const sketch='void setup() { Serial.begin(9600); Serial.println("Nano test"); }\nvoid loop() {}\n';
const modern='nano-atmega328',old='nano-atmega328old';
const real=process.argv.includes('--real');

function fixture(size=268) {
  const b=Buffer.alloc(size);
  for (let i=0;i<size;i++) b[i]=i%256;
  b.set([12,148,52,0]);
  const records=[];
  for (let at=0;at<size;at+=16) {
    const data=b.subarray(at,at+16);
    const line=Buffer.from([data.length,at>>8,at&255,0,...data,0]);
    line[line.length-1]=-line.reduce((a,v)=>a+v,0);
    records.push(':'+line.toString('hex').toUpperCase());
  }
  return {time:1700000000000,cli:'fixture',compiler:'test',core:'arduino:avr@1.8.8',
    ram:8,flash:size,libraries:[],log:'test only',diagnostics:[],success:true,
    hex:records.join('\r\n')+'\r\n:00000001FF\r\n'};
}
function device(processor=modern) {
  const port=new EventTarget();
  const d={port,requests:0,version:processor===old?[1,16]:[4,4],sig:[30,149,15],
    memory:Buffer.alloc(32768,0x5a),ops:[],signals:[],resets:0,leaves:0,pages:[],reads:[],closes:0};
  let input,address,programming=false;
  d.serial={async requestPort(){d.requests++;return port;}};
  port.getInfo=()=>({usbVendorId:0x0403,usbProductId:0x6001});
  port.setSignals=async({dataTerminalReady,requestToSend})=>{
    d.signals.push([dataTerminalReady,requestToSend]);
    if (dataTerminalReady) {
      d.resets++;
      programming=false;
      address=undefined;
      if (d.reset) d.reset();
    }
  };
  port.open=async({baudRate})=>{
    assert.equal(baudRate,processor===old?57600:115200);
    port.readable=new ReadableStream({start(c){input=c;}});
    port.writable=new WritableStream({write:d.send});
    d.receive=b=>input.enqueue(b);
  };
  port.close=async()=>{
    assert(!port.readable.locked && !port.writable.locked);
    d.closes++;
  };
  d.send=async bytes=>{
    const packet=Array.from(bytes),op=packet.shift();
    assert.equal(packet.pop(),32);
    d.ops.push(op);
    let response=[];
    switch(op) {
      case 48:
        assert.deepEqual(packet,[]);
        if (d.silent || d.skipSync && d.ops.length===1) return;
        break;
      case 65:
        assert([129,130].includes(packet[0]));
        response=[d.version[packet[0]-129]];break;
      case 80: programming=true;break;
      case 117: assert(programming);response=d.sig;break;
      case 85:
        assert(programming);
        assert.equal(packet.length,2);
        address=(packet[0]+256*packet[1])*2;
        assert(address%128===0 && address<30720);
        break;
      case 100: case 116:
        assert(programming && address!==undefined);
        assert.deepEqual(packet.splice(0,3),[0,128,70]);
        if (op===100) {
          assert.equal(d.resets,2);
          assert.equal(packet.length,128);
          d.pages.push(address);
          d.memory.set(packet,address);
          if (d.unplug) {port.dispatchEvent(new Event('disconnect'));return;}
        } else {
          assert.equal(packet.length,0);
          d.reads.push(address);
          response=Array.from(d.memory.subarray(address,address+128));
          if (d.corrupt && d.pages.length) response[127]^=1;
        }
        address=undefined;
        break;
      case 81:
        assert(programming);
        programming=false;d.leaves++;break;
      default:assert.fail('Forbidden STK500 command '+op);
    }
    const b=Uint8Array.of(20,...response,op===d.reject?17:16);
    // Split headers, binary data and terminators across arbitrary reads.
    d.receive(b.slice(0,1));
    if (b.length>4) d.receive(b.slice(1,4));
    d.receive(b.slice(b.length>4?4:1));
  };
  return d;
}

async function workspace(processor,scenario) {
  const d=device(processor);
  const h=setupGuide('electronics_arduino_nano_v3--motor_sg90');
  h.window.navigator={serial:d.serial};
  h.window.isSecureContext=true;
  h.load('lib/workbench.js');
  await h.until(()=>h.session && h.el('sim-state').textContent==='Idle');
  h.session.setValue(sketch);
  const panel=()=>h.context.document.body.querySelectorAll('dialog').at(-1);
  const element=id=>panel()?.querySelectorAll('[id]').find(n=>n.id===id);
  const ui=id=>element('nano-'+id),build=id=>element('firmware-'+id);
  const status=()=>ui('status').textContent;
  await h.el('program-deploy').click();
  await h.until(()=>!ui('processor').disabled);
  assert(ui('connect').disabled && ui('write').disabled);
  assert.match(status(),/No matching build/);
  const button=text=>panel().querySelectorAll('button').find(n=>n.textContent===text);
  if (processor===old) {
    ui('processor').value=old;
    await ui('processor').emit('change');
  }
  await button('Firmware builds…').click();
  assert.equal(build('processor').value,processor);
  await build('prepare').click();
  const req=B.parse(build('request').value);
  assert.equal(req.source,sketch);
  const result=real && scenario==='ok'?await compile(req):await B.finish(req,fixture());
  assert(result.success,result.log);
  build('response').value=JSON.stringify(result);
  await build('response').emit('change');
  assert(build('upload'),build('status').textContent);
  if (scenario==='ok' && processor===modern) {
    build('close').click();
    await h.el('program-deploy').click();
    await h.until(()=>!ui('processor').disabled);
    ui('processor').value=old;
    await ui('processor').emit('change');
    assert(ui('connect').disabled);
    ui('processor').value=modern;
    await ui('processor').emit('change');
  } else await build('upload').click();
  await h.until(()=>!ui('processor').disabled);
  assert.equal(ui('processor').value,processor);
  assert.equal(d.requests,0);
  assert(!ui('connect').disabled,status());
  assert(ui('summary').textContent.includes(result.artifact.sha256));
  if (scenario==='compare' || scenario==='different') {
    const size=Math.ceil(result.flash/128)*128;
    d.memory.fill(255,0,size);
    d.memory.set(B.decodeHex(result.artifact.hex,result.target));
    if (scenario==='different') d.memory[size-1]^=1;
  }
  ui('connect').click();
  await h.until(()=>!ui('identify').disabled);
  assert.equal(d.ops.length,0);
  assert(ui('processor').disabled && button('Firmware builds…').disabled && button('Hardware serial…').disabled);
  d.skipSync=processor===old;
  await ui('identify').click();
  assert(!ui('review').hidden,status());
  assert.equal(d.resets,1);
  assert.equal(d.pages.length,0);
  assert(ui('write').disabled);
  assert.match(ui('board').textContent,/1E 95 0F/);
  if (scenario==='compare' || scenario==='different') {
    const original=d.memory.slice();
    await ui('verify').click();
    await h.until(()=>ui('disconnect').hidden);
    assert.match(status(),scenario==='compare'?/Matched .*No flash written/:/verification failed.*No flash written/);
    assert.deepEqual(d.memory,original);
    assert(!d.ops.includes(0x64));
    assert.equal(d.pages.length,0);
    assert.equal(element('deploy-checks-warning').hidden,true);
    assert.match(element('deploy-checks-title').textContent,scenario==='compare'?/Matched/:/Flash contents differ/);
    h.window.emit('pagehide');
    return;
  }
  ui('confirm').checked=true;
  ui('confirm').emit('change');
  assert(!ui('write').disabled);
  if (scenario==='cancel') {
    panel().emit('cancel');
    await h.until(()=>d.closes===1);
    assert.equal(d.pages.length,0);
    h.window.emit('pagehide');
    return;
  }
  if (scenario==='stale') h.session.setValue(sketch+'// changed');
  if (scenario==='deleted') await B.history(h.vfs).remove(req.id);
  if (scenario==='unplug') d.unplug=true;
  if (scenario==='changed') d.memory[0]^=1;
  if (scenario==='corrupt') d.corrupt=true;
  if (scenario==='wrong-chip') d.sig=[30,148,6];
  if (scenario==='failed') {
    const next=await B.request(req.profile,req.source,req.name,req.context);
    await B.history(h.vfs).save(await B.finish(next,{...fixture(),time:result.time+1,success:false,flash:0,ram:0,hex:null}));
  }
  await ui('write').click();
  await h.until(()=>d.closes===1 && ui('disconnect').hidden);
  assert.equal(d.requests,1);
  assert(ui('write').disabled);
  if (scenario==='ok') {
    assert.match(status(),/Verified every written byte/);
    assert.match(element('deploy-checks-title').textContent,/Matched/);
    assert(element('deploy-checks-warning').hidden);
    const size=Math.ceil(result.flash/128)*128;
    const addresses=Array.from({length:size/128},(_,i)=>i*128);
    assert.deepEqual(d.pages,addresses);
    assert.deepEqual(d.reads,[0,0,...addresses]);
    assert.deepEqual(d.signals,Array.from({length:6},(_,i)=>[i%3===1,i%3===1]));
    assert.equal(d.leaves,2);
    assert.deepEqual(d.memory.subarray(0,result.flash),Buffer.from(B.decodeHex(result.artifact.hex,result.target)));
    assert(d.memory.subarray(result.flash,size).every(v=>v===255));
    assert(d.memory.subarray(size).every(v=>v===90));
    if (real) console.log(processor+' · Arduino CLI · '+result.flash+' bytes verified with a simulated Nano.');
  } else {
    assert.doesNotMatch(status(),/Verified/);
    if (scenario==='unplug' || scenario==='corrupt') {
      assert.match(status(),/incomplete/);
      assert(!element('deploy-checks-warning').hidden);
      assert.match(h.el('program-deploy').textContent,/Inspect hardware/);
      await button('Close').click();
      await h.el('program-deploy').click();
      assert(element('deploy-checks').open && !element('deploy-checks-ack').hidden);
      assert.equal(d.requests,1);
      h.window.confirm=()=>true;
      element('deploy-checks-ack').click();
      assert(element('deploy-checks-warning').hidden);
      assert.equal(d.requests,1);
      if (scenario==='unplug') assert.equal(d.pages.length,1);
      assert.equal(d.leaves,1);
    } else assert.equal(d.pages.length,0,status());
  }
  h.window.emit('pagehide');
}

async function personalEditors() {
  const db=database();
  const trial=setupGuide('electronics_arduino_nano_v3--motor_sg90',db);
  trial.load('lib/workbench.js');
  await trial.until(()=>trial.session && trial.el('sim-state').textContent==='Idle');
  await trial.commands.saveProgram.exec();
  await trial.until(()=>trial.redirect);
  const id=trial.redirect.searchParams.get('circuit');
  const read=async p=>new TextDecoder().decode((await trial.vfs.fileSystem.readFile(p)).bytes);
  const {path}=JSON.parse(await read('/user_simulations/'+id+'/source.json'));
  const original=await read(path);
  trial.window.emit('pagehide');
  let result;
  for (const page of ['user_circuits.html','simulation.html','ide.html']) {
    const d=device();
    const h=await start(page,db,id,path,true,undefined,env=>{
      env.window.navigator={serial:d.serial};
      env.window.isSecureContext=true;
    });
    if (page!=='ide.html') await h.el('sim-open-program').click();
    h.session.setValue(sketch);
    const dialog=()=>h.context.document.body.querySelectorAll('dialog').at(-1);
    const ui=id=>dialog()?.querySelectorAll('[id]').find(n=>n.id===id);
    if (!result) {
      await h.el('program-builds').click();
      await ui('firmware-prepare').click();
      result=await B.finish(B.parse(ui('firmware-request').value),fixture());
      await B.history(h.vfs).save(result);
      ui('firmware-close').click();
    }
    await h.el('program-deploy').click();
    await h.until(()=>!ui('nano-processor').disabled);
    assert(!ui('nano-connect').disabled,page+' · '+ui('nano-status').textContent);
    assert(ui('nano-summary').textContent.includes(result.artifact.sha256));
    assert.equal(d.requests,0);
    assert.equal(await read(path),original);
    h.window.emit('pagehide');
  }
}

async function checks() {
  assert.throws(()=>N.mode('nano-atmega168'),/Unsupported/);
  assert.throws(()=>N.create({data:new Uint8Array(128)}),/verified/);
  const snapshot={path:'/test.ino',text:sketch,buffer:{},plan:{base:{document:{id:'test'},state:'on'},controller:'a',mode:'nano'}};
  const req=await B.draft(snapshot,modern);
  const files=new Map();
  const store=B.history({put:(k,v)=>files.set(k,v),get:k=>files.get(k),ls:()=>[...files.keys()].map(k=>k.slice(1))});
  const result=await store.save(await B.finish(req,fixture(30720)));
  const image=await N.prepare(store,snapshot,modern);
  assert.equal(image.size,30720);
  assert.throws(()=>B.decodeHex(fixture(30722).hex,result.target),/exceeds/);
  await assert.rejects(N.prepare(store,snapshot,old),/matching/);
  await assert.rejects(N.prepare(store,{...snapshot,path:'/else.ino'},modern),/matching/);
  snapshot.plan.base.state='off';
  await assert.rejects(N.prepare(store,snapshot,modern),/matching/);
  snapshot.plan.base.state='on';
  const clientFor=d=>{
    const port={signals:(dataTerminalReady,requestToSend)=>d.port.setSignals({dataTerminalReady,requestToSend}),send:d.send};
    const c=N.create(image,port,()=>true,()=>{});
    d.receive=c.receive;
    return c;
  };
  for (const [options,error] of [[{sig:[30,149,20]},/signature/],[{version:[1,16]},/bootloader/],
    [{silent:true},/No Nano/],[{reject:80},/rejected/]]) {
    const d=Object.assign(device(),options),c=clientFor(d);
    await assert.rejects(c.flash(),/Identify/);
    await assert.rejects(c.probe(),error);
    assert.equal(d.pages.length,0);
  }
  const stalled=device();
  stalled.send=()=>new Promise(()=>{});
  await assert.rejects(clientFor(stalled).probe(),/timeout/);
  const d=device(),client=clientFor(d);
  await client.probe();
  await client.flash();
  assert.equal(d.pages.length,240);
  assert.equal(d.pages.at(-1),0x7780);
  assert(d.memory.subarray(30720).every(v=>v===90));
  await assert.rejects(client.flash(),/Identify/);
  const bad={...req,id:'0'.repeat(32)};
  await store.save(await B.finish(bad,{...fixture(32),time:result.time+1}));
  await assert.rejects(N.prepare(store,snapshot,modern,result.digest),/superseded/);
  await assert.rejects(N.prepare(store,snapshot,modern),/reset vector/);
}
(async()=>{
  for (const processor of [modern,old]) {
    await workspace(processor,'ok');
    await workspace(processor,'compare');
  }
  await workspace(modern,'different');
  for (const scenario of ['cancel','stale','deleted','failed','wrong-chip','changed','unplug','corrupt'])
    await workspace(modern,scenario);
  await personalEditors();
  await checks();
  console.log('Verified Nano processor profiles, reset, signature, build binding, 128-byte pages, bootloader boundary, interrupted writes and full readback with simulated serial hardware.');
})().catch(error=>{console.error(error);process.exitCode=1;});
