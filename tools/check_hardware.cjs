'use strict';

// Simulate the browser API, including actual Web Stream locking. Never
// enumerate, open or send commands to a computer's real serial ports.
const assert=require('node:assert/strict');
const {setImmediate:tick,setTimeout:wait}=require('node:timers/promises');
const hardware=require('../docs/lib/simulation/hardware.js');
const checks=require('../docs/lib/simulation/hardware-checks.js');
const {setupGuide}=require('./simulation/editor_host.cjs');
const encode=s=>new TextEncoder().encode(s);
function deferred() {
  let resolve,reject;
  const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
  return {resolve,reject,promise};
}
function fake({choose,opening,write,closing}={}) {
  const port=new EventTarget();
  const calls={requests:0,opens:[],writes:[],writers:0,closed:0,cancelled:0};
  const serial={async requestPort(){calls.requests++;await choose;return port;}};
  let output;
  port.getInfo=()=>({usbVendorId:0x2341,usbProductId:0x0a});
  port.open=async({baudRate})=>{
    calls.opens.push(baudRate);
    await opening;
    port.readable=new ReadableStream({
      start(controller){port.input=controller;},
      cancel(){calls.cancelled++;}
    });
    output=new WritableStream({async write(bytes){calls.writes.push(bytes);await write;}});
  };
  Object.defineProperty(port,'writable',{get(){calls.writers++;return output;}});
  port.close=async()=>{
    assert.ok(!port.readable.locked && !output.locked,'Release both locks before close');
    calls.closed++;
    await closing;
  };
  return {serial,port,calls};
}
const options={owner:'Test',baudRate:9600,receive(){}};
async function evidence() {
  const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const nano={id:'nano'},now={plan:{},text:'private code',buffer:{}};
  const book=checks.create(storage),record=book.forBoard(nano);
  assert.equal(data.size,0);
  const first=record.begin(now,'Flash','Build digest','Selected Nano');
  assert.equal(data.size,0);
  first.start();
  first.sent();
  assert.equal(data.size,1);
  assert.deepEqual([...data.values()],['1']);
  const reload=checks.create(storage);
  assert(reload.forBoard(nano).warning);
  assert(!reload.forBoard({id:'pico'}).warning);
  first.fail();
  first.verified(512);
  assert(record.warning && record.snapshot(now).operation.readback==='Unverified');
  const next=record.begin(now,'Read only','Build digest','Selected Nano');
  next.verified(256);
  assert(record.warning,'A different session cannot prove recovery of a previously selected device');
  record.acknowledge();
  assert(!record.warning && !data.size);
  assert(record.snapshot({...now,text:'other'}).previous);
  assert(!record.snapshot(now).previous);
  assert.equal(record.snapshot(now).operation.transfer,'No write requested');
  assert(!JSON.stringify(record.snapshot(now)).includes('private code'));
  for (let i=0;i<200;i++) record.connection('seen');
  assert.equal(record.snapshot(now).events.length,32);
  const unavailable=checks.create(new Proxy({}, {get(){throw Error('Storage unavailable');}})).forBoard(nano);
  const save=unavailable.begin(now,'Save','Example','Pico');
  save.start();
  save.fail();
  assert(unavailable.warning);
  const pending=deferred();
  const sending=record.transmit(6,()=>pending.promise);
  assert(checks.create(storage).forBoard(nano).warning);
  pending.resolve();
  await sending;
  assert.equal(data.size,0);
  await assert.rejects(record.transmit(8,async()=>{throw Error('Unplugged');}),/Unplugged/);
  assert(record.warning && checks.create(storage).forBoard(nano).warning);
  assert.equal(record.snapshot(now).operation.readback,'Matched 256 bytes');
}
function outputChecks() {
  let t=0;
  const results=[],watch=checks.watch(message=>results.push(message),()=>t);
  const line={mode:'text',expected:'READY',seconds:2};
  const range={mode:'range',expected:'x=',min:-2,max:1.5,seconds:1};
  for (const bad of [{...line,expected:''},{...line,seconds:0},{...range,min:NaN},{...range,min:2}])
    assert.throws(()=>watch.arm(bad));
  watch.arm(line);
  watch.feed('READY\n');
  assert.equal(results.length,0);
  watch.connect();
  watch.feed('NOT READY\n'+('a'.repeat(1500))+'READY\nREA');
  assert.equal(results.length,0);
  watch.feed('DY\r\nnot done');
  assert.match(results.pop(),/Exact/);
  watch.arm(range);
  watch.feed('x=1.5\nx=\nx=Infinity\nx=42 C\nx=1.');
  assert.equal(results.length,0);
  watch.feed('5\r\n');
  assert.match(results.pop(),/Within/);
  watch.arm(range);
  watch.feed('x=-3e0\nx=1\n');
  assert.match(results.pop(),/Outside/);
  watch.arm(line);
  t=2001;
  watch.feed('READY\n');
  assert.match(results.pop(),/Timed out/);
  watch.arm(line);
  watch.disconnect();
  assert.match(results.pop(),/ended/);
  assert(!watch.active);
}
async function lifecycle() {
  const {serial,port,calls}=fake();
  const manager=hardware.create(serial);
  assert.throws(()=>hardware.create(serial,false).connect(options),/secure/);
  assert.throws(()=>hardware.create().connect(options),/unavailable/);
  assert.throws(()=>manager.connect({...options,baudRate:0}),/baud/);
  assert.throws(()=>manager.connect({...options,signal:AbortSignal.abort()}),/closed/);
  assert.equal(calls.requests,0);
  const phases=[],data=[];
  const unsubscribe=manager.observe(s=>phases.push(s.phase));
  const read=manager.connect({...options,receive:bytes=>data.push(...bytes)});
  assert.equal(calls.requests,1);
  assert.equal(read.send,undefined);
  assert.throws(()=>manager.connect(options),/using/);
  await tick();
  assert.equal(manager.state.device,'USB 2341:000A');
  assert.equal(manager.state.baudRate,9600);
  port.input.enqueue(Uint8Array.of(0,255));
  await tick();
  read.stop();
  read.stop();
  assert.throws(()=>manager.connect(options),/using/);
  await read.done;
  unsubscribe();
  assert.deepEqual(phases,['idle','choosing','opening','connected','closing','idle']);
  assert.deepEqual(data,[0,255]);
  assert.deepEqual(calls,{requests:1,opens:[9600],writes:[],writers:0,closed:1,cancelled:1});
  const next=manager.connect(options);
  await tick();
  port.input.error(Error('read failed'));
  await assert.rejects(next.done,/read failed/);
  const broken=manager.connect({...options,receive(){throw Error('capture limit');}});
  await tick();
  port.input.enqueue(encode('bad'));
  await assert.rejects(broken.done,/capture limit/);
  assert.equal(calls.closed,3);
  assert.equal(manager.state.phase,'idle');
}
async function races() {
  for (const phase of ['choose','opening','closing']) {
    const gate=deferred(),life=new AbortController();
    const {serial,calls}=fake({[phase]:gate.promise});
    const manager=hardware.create(serial);
    const handle=manager.connect({...options,signal:life.signal});
    await tick();
    life.abort();
    await tick();
    assert.throws(()=>manager.connect(options),/using/);
    gate.resolve();
    await handle.done;
    assert.equal(calls.closed,phase==='choose'?0:1);
    assert.equal(calls.opens.length,calls.closed);
    assert.equal(manager.state.phase,'idle');
  }
  for (const [phase,name,reason] of [['choose','NotFoundError',/selected/],['choose','SecurityError',/denied/],
    ['opening','NetworkError',/unavailable/],['closing','NetworkError',/close/]]) {
    const gate=deferred(),{serial,calls}=fake({[phase]:gate.promise});
    const manager=hardware.create(serial);
    const handle=manager.connect(options);
    if (phase==='closing') {await tick(); handle.stop();}
    gate.reject(new DOMException('test',name));
    await assert.rejects(handle.done,error=>reason.test(hardware.message(error)));
    assert.equal(manager.state.phase,'idle');
    assert.equal(calls.closed,phase==='closing'?1:0);
  }
  for (const act of ['finish','remove','fail']) {
    const gate=deferred(),{serial,calls,port}=fake({write:gate.promise});
    const manager=hardware.create(serial);
    const handle=manager.connect({...options,output:true});
    await assert.rejects(handle.send(encode('x')),/disabled/);
    await tick();
    const bytes=encode('Test\n'),pending=handle.send(bytes);
    bytes.fill(0);
    await assert.rejects(handle.send(bytes),/progress/);
    await tick();
    assert.deepEqual(calls.writes,[encode('Test\n')]);
    if (act==='finish') {
      gate.resolve();
      await pending;
      handle.stop();
      await handle.done;
    } else {
      const checks=[pending,handle.done].map(p=>assert.rejects(p,/state unknown/));
      if (act==='remove') {port.dispatchEvent(new Event('disconnect'));gate.resolve();}
      else gate.reject(Error('write failed'));
      await Promise.all(checks);
    }
    await assert.rejects(handle.send(bytes),/disabled/);
    assert.equal(calls.closed,1);
    assert.equal(calls.writes.length,1);
  }
}

async function monitor() {
  const {serial,calls,port}=fake();
  const host=setupGuide('electronics_arduino_nano_v3--motor_sg90');
  host.window.navigator={serial};
  host.window.isSecureContext=true;
  host.load('lib/workbench.js');
  await host.until(()=>host.session);
  const {el,window,context:{document}}=host;
  const manager=host.run('DeckHardware.browser()');
  const listenerCounts=()=>[window.listeners.get('pagehide')?.size||0,document.listeners.get('visibilitychange')?.size||0];
  const dialog=()=>document.body.querySelectorAll('dialog').at(-1);
  const ui=id=>{
    const item=dialog().querySelectorAll('[id]').find(node=>node.id==='hardware-'+id);
    assert.ok(item,id);
    return item;
  };
  const editor=host.session,draft=editor.getValue(),virtual=el('sim-serial').textContent;
  const check=id=>dialog().querySelectorAll('[id]').find(n=>n.id==='monitor-checks-'+id);
  await el('program-deploy').click();
  await dialog().querySelectorAll('button').find(b=>b.textContent==='Hardware serial…').click();
  assert.equal(calls.requests,0);
  assert.ok(ui('output').hidden);
  assert.match(dialog().querySelectorAll('small')[0].textContent,/Nano/);
  // Guides omit the measurements dock. Mount its real view against the
  // same document and transport to exercise both directions of the lock.
  const life=new AbortController();
  const measurement=host.run('DeckMeasurementView')(()=>{},life.signal);
  measurement.sync({});
  const baseline=listenerCounts();
  const read=el('me-connect').click();
  await tick();
  assert.ok(ui('connect').disabled);
  assert.match(ui('status').textContent,/Measurement/);
  await ui('connect').click();
  assert.equal(calls.requests,1);
  el('me-disconnect').click();
  await read;
  assert.ok(!ui('connect').disabled);
  assert.deepEqual(listenerCounts(),baseline);
  ui('baud').value='57600';
  check('expected').value='<b>23 °C</b>';
  check('arm').click();
  assert.match(check('watch').textContent,/Armed/);
  const active=ui('connect').click();
  await tick();
  assert.deepEqual(calls.opens,[115200,57600]);
  assert.equal(manager.state.phase,'connected');
  assert.ok(el('me-connect').disabled);
  assert.match(el('me-support').textContent,/Hardware monitor/);
  assert.ok(!ui('output').hidden && !ui('enable').checked && ui('send').disabled);
  assert.equal(calls.writers,0);
  const msg='<b>23 °C</b>\n',bytes=encode(msg);
  port.input.enqueue(bytes.slice(0,7));
  port.input.enqueue(bytes.slice(7));
  await wait(75);
  assert.equal(ui('log').textContent,msg);
  assert.equal(ui('log').children.length,0);
  assert.match(check('watch').textContent,/Exact line/);
  check('mode').value='range';
  check('mode').emit('change');
  check('expected').value='lux=';
  check('min').value='20';
  check('max').value='42';
  check('arm').click();
  ui('pause').click();
  port.input.enqueue(encode('lux=4'));
  port.input.enqueue(encode('3\r\n'));
  await wait(75);
  assert.match(check('watch').textContent,/Outside.*43/);
  assert.equal(ui('log').textContent,msg);
  assert.equal(calls.writers,0);
  ui('pause').click();
  assert.match(ui('log').textContent,/lux=43/);
  assert(!ui('download').disabled);
  const create=document.createElement,timeout=host.context.setTimeout,downloads=new Map();
  document.createElement=tag=>{
    const item=create(tag);
    if (tag==='a') item.click=()=>downloads.set(item.download,require('node:buffer').resolveObjectURL(item.href));
    return item;
  };
  host.context.setTimeout=(fn,ms)=>ms===30000?fn():timeout(fn,ms);
  check('outcome').value='Unexpected behavior observed';
  check('note').click();
  ui('download').click();
  check('report').click();
  document.createElement=create;
  host.context.setTimeout=timeout;
  assert.equal(await downloads.get('hardware-serial.txt').text(),msg+'lux=43\r\n');
  const json=await downloads.get('hardware-report.json').text();
  const result=JSON.parse(json);
  assert.equal(result.type,'deck2000.hardware.report');
  assert.equal(result.operator,'Unexpected behavior observed');
  assert.match(result.output,/Outside.*43/);
  assert(!json.includes('23 °C') && !json.includes('lux=43') && !json.includes(draft));
  ui('enable').checked=true;
  ui('enable').emit('change');
  ui('text').value='a'.repeat(255)+'é';
  await ui('review').click();
  assert.ok(ui('send').disabled);
  for (const [key,ending] of Object.entries({none:'',LF:'\n',CR:'\r',CRLF:'\r\n'})) {
    const text='read °C';
    ui('ending').value=key;
    ui('text').value=text;
    ui('text').emit('keydown',{key:'Enter'});
    const before=calls.writes.length;
    await ui('review').click();
    assert.ok(ui('preview').textContent.includes(JSON.stringify(text+ending)));
    assert.equal(dialog().querySelectorAll('code')[0].textContent,Buffer.from(text+ending).toString('hex').match(/../g).join(' '));
    await ui('cancel').click();
    await ui('send').click();
    assert.equal(calls.writes.length,before);
    await ui('review').click();
    ui('text').value='changed';
    await ui('send').click();
    assert.equal(calls.writes.length,before);
    ui('text').value=text;
    await ui('review').click();
    const pending=ui('send').click();
    await ui('send').click();
    await pending;
    assert.equal(calls.writes.length,before+1);
    assert.deepEqual(calls.writes.at(-1),encode(text+ending));
  }
  port.input.enqueue(encode('x'.repeat(50000)));
  await wait(75);
  assert.equal(ui('log').textContent.length,32768);
  assert.match(ui('bytes').textContent,/Older text discarded/);
  ui('clear').click();
  assert.equal(ui('log').textContent,'');
  assert.doesNotMatch(ui('bytes').textContent,/discarded/);
  ui('text').value='stop';
  ui('review').click();
  port.dispatchEvent(new Event('disconnect'));
  await active;
  assert.deepEqual(listenerCounts(),baseline);
  assert.match(ui('status').textContent,/disconnected/);
  assert.ok(!ui('enable').checked && ui('send').disabled);
  assert.equal(ui('text').value,'');
  const requests=calls.requests;
  ui('deploy').click();
  const report=dialog().querySelectorAll('[id]').find(n=>n.id==='deploy-checks-title');
  assert.match(report.textContent,/Outside/);
  await dialog().querySelectorAll('button').find(b=>b.textContent==='Hardware serial…').click();
  assert.equal(calls.requests,requests);
  for (const event of ['disconnect','visibilitychange','close','pagehide']) {
    const running=ui('connect').click();
    await tick();
    assert.equal(manager.state.phase,'connected');
    assert.ok(!ui('enable').checked);
    if (event==='visibilitychange') {
      document.hidden=true;
      document.emit(event);
      document.hidden=false;
    } else if (event==='pagehide') window.emit(event);
    else ui(event).click();
    await running;
    assert.equal(manager.state.phase,'idle');
    if (event!=='pagehide') assert.deepEqual(listenerCounts(),baseline);
    if (event==='close') await el('sim-hardware').click();
  }
  life.abort();
  assert.equal(calls.closed,6);
  assert.equal(calls.requests,6);
  assert.equal(calls.writes.length,4);
  assert.equal(el('sim-serial').textContent,virtual);
  assert.equal(editor.getValue(),draft);
  assert.deepEqual(await host.vfs.ls('/'),[]);

  const offline=setupGuide('electronics_arduino_nano_v3--motor_sg90');
  offline.load('lib/workbench.js');
  await offline.until(()=>offline.session);
  offline.el('sim-hardware').click();
  const panel=offline.context.document.body.querySelectorAll('dialog').at(-1);
  assert.ok(panel.querySelectorAll('button').find(b=>b.id==='hardware-connect').disabled);
  assert.ok(panel.querySelectorAll('p').some(p=>/unavailable/.test(p.textContent)));
  assert.match(panel.querySelectorAll('a')[0].href,/controller-programming\.html#arduino-a000005-nano-v3-atmega328p$/);
  panel.emit('cancel');
  assert.ok(!panel.open);
  offline.window.emit('pagehide');
}

(async()=>{
  await evidence();
  outputChecks();
  const timeout=setTimeout(()=>{throw Error('Serial operation stalled');},15000);
  try {
    await lifecycle();
    await races();
    await monitor();
    console.log('Verified shared serial ownership, cancellation, stream locks, unplug, bounded hardware log, read-only capture, reviewed sends and offline fallback.');
  } finally {clearTimeout(timeout);}
})().catch(error=>{console.error(error);process.exitCode=1;});
