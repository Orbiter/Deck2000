'use strict';

// Independent Arduino image fixtures and a Web Serial ROM/stub double.
// Never open a system port or execute any supplied firmware.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {setupGuide}=require('./simulation/editor_host.cjs');
const deployment=require('../docs/lib/simulation/deployment.js');
const images=require('../docs/lib/simulation/esp-image.js');
const loader=require('../docs/lib/simulation/esp-loader.js');
const boards=deployment.profiles.filter(p=>p.flash);
assert.deepEqual(boards.map(p=>p.chip),['ESP32-S3','ESP32-S3','ESP8266','ESP8285','ESP8266']);
const [dev,heltec,mini,lite]=boards;
const hash=(b,method='sha256')=>createHash(method).update(b).digest();
const file=(b,name='Blink.ino.bin')=>new File([b],name);
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const make=(s3,app,mode,config)=>{
  const n=s3?2:app?5:2;
  const header=Buffer.alloc(s3?24:8);
  header.set([233,n,mode,config]);
  if (s3) {header[12]=9;header[17]=255;header[18]=255;header[23]=1;}
  const parts=[header];
  let xor=239;
  for (let i=0;i<n;i++) {
    const data=Buffer.alloc(!i && app?5000:16,192+i);
    if (!i && app) {
      if (s3) data.writeUInt32LE(0xabcd5432);
      else data.fill(0,0,8);
      data[413]=219;
    }
    for (const v of data) xor^=v;
    parts.push(word(!s3 && app && !i?0x40201010:0x40000000),word(data.length),data);
  }
  const b=Buffer.concat(parts);
  const bytes=Buffer.concat([b,Buffer.alloc(15-b.length%16),Buffer.of(xor)]);
  return s3?Buffer.concat([bytes,hash(bytes)]):bytes;
};
function legacy(lite) {
  const part=app=>make(false,app,lite?3:2,lite?32:64);
  const b=Buffer.concat([Buffer.alloc(4096,170),part(true)]);
  part(false).copy(b);
  let crc=0xffffffff;
  for (const byte of b) for (let mask=128;mask;mask>>=1)
    crc=((crc<<1)^(((crc<0 || crc===0xffffffff)!==!!(byte&mask))?0x04c11db7:0));
  b.writeUInt32LE(b.length,4112);
  b.writeUInt32LE(crc>>>0,4116);
  return b;
}
function merged(capacity=8) {
  const b=Buffer.alloc(0x14000,255);
  const part=app=>make(true,app,2,capacity===8?63:79);
  part(false).copy(b);
  const table=b.subarray(32768,32768+3072);
  [[1,2,0x9000,0x5000],[1,0,0xe000,8192],[0,16,65536,0x140000],[0,17,0x150000,0x140000]].forEach(([type,sub,addr,size],i)=>{
    table.set([170,80,type,sub],i*32);
    table.writeUInt32LE(addr,4+i*32);
    table.writeUInt32LE(size,8+i*32);
    table.writeUInt32LE(0,28+i*32);
  });
  table.set([235,235],128);
  hash(table.subarray(0,128),'md5').copy(table,144);
  b.writeUInt32LE(1,0xe000);
  b.set([154,152,67,71],0xe01c);
  b.writeUInt32LE(0,0xf000);
  part(true).copy(b,65536);
  return b;
}

function encode(buf) {
  return Buffer.from('\xc0'+buf.toString('latin1').replaceAll('\xdb','\xdb\xdd').replaceAll('\xc0','\xdb\xdc')+'\xc0','latin1');
}
function device(profile,firmware) {
  const s3=profile.chip==='ESP32-S3';
  const spi=s3?0x60002000:0x60000200;
  const memory=Buffer.alloc(0x20000,255);
  if (s3) firmware.copy(memory,0,0,65536);
  const rom=JSON.parse(globalThis[profile.flash.loader+'LoaderJSON']);
  const chip={memory,writes:0,ops:[],signals:[],capacity:profile.flash.capacity || 8,s3id:9,psram:2,
    embedded:profile===lite,flags:0,crypt:0,port:new EventTarget(),requests:0,closes:0};
  let stub=false,ram,ramAt,read,offset,end,seq,level;
  function send(b) {
    // Split headers and payloads at arbitrary byte boundaries.
    chip.receive(b.slice(0,3));
    chip.receive(b.slice(3));
  }
  function next() {
    if (read.at===read.b.length) {
      send(encode(hash(read.b,'md5')));
      read=null;
    } else {
      const n=read.at;
      read.at=Math.min(n+4096,read.b.length);
      send(encode(read.b.subarray(n,read.at)));
    }
  }
  chip.write=async frame=>{
    const packet=Buffer.from(Buffer.from(frame).toString('latin1').slice(1,-1).replaceAll('\xdb\xdc','\xc0').replaceAll('\xdb\xdd','\xdb'),'latin1');
    if (read) {assert.deepEqual(packet,word(read.at));return next();}
    const op=packet[1],b=packet.subarray(8);
    chip.ops.push(op);
    assert.equal(packet[0],0);
    assert.equal(packet.readUInt16LE(2),b.length);
    assert.equal(packet.readUInt32LE(4),op===3 || op===7?b.subarray(16).reduce((a,v)=>a^v,239):0);
    const value=i=>b.readUInt32LE(i*4);
    let status=Buffer.alloc(s3 && !stub?4:2),result=0,body=Buffer.alloc(0),repeat=1;
    if (chip.unplug===op) {
      chip.port.dispatchEvent(new Event('disconnect'));
      return;
    }
    if (chip.hold===op) return;
    if (chip.fail===op) status.set([1,5]);
    switch (op) {
      case 8:
        assert.deepEqual(b,Buffer.concat([Buffer.of(7,7,18,32),Buffer.alloc(32,85)]));
        repeat=8;result=0x20120707;break;
      case 20:
        body=Buffer.alloc(20);body[0]=chip.flags;body[4]=chip.crypt;body[12]=chip.s3id;break;
      case 10:
        if (value(0)===0x40001000) result=0xfff0c101;
        if (value(0)===0x3ff00050 && chip.embedded) result=16;
        if (value(0)===0x60007054) result=chip.psram<<3;
        if (value(0)===spi+(s3?88:64)) {
          assert.equal(level,0x7000009f);
          result=(20+Math.log2(chip.capacity))*65536+0x40ef;
        }
        break;
      case 9:
        if (!stub) {
          assert(profile===heltec && [0x60008098,0x600080b0,0x600080b4,0x600080b8].includes(value(0)));
          break;
        }
        assert(value(0)>=spi && value(0)<=spi+88);
        if (value(0)===spi+(s3?32:36)) level=value(1);
        break;
      case 5:
        if (ram) assert.equal(ramAt,ram.length);
        ram=Buffer.from(rom[value(3)===rom.text_start?'text':'data'],'base64');
        ramAt=0;assert.equal(value(0),ram.length);break;
      case 7:
        assert.deepEqual(b.subarray(16),ram.subarray(ramAt,ramAt+value(0)));
        ramAt+=value(0);break;
      case 6:
        assert.equal(value(1),rom.entry);assert.equal(ramAt,ram.length);break;
      case 11:
        assert(stub);assert.equal(value(1),chip.capacity*1048576);break;
      case 2:
        assert(stub);chip.writes++;offset=value(3);end=offset+value(0);seq=0;
        assert.equal(offset,s3?65536:0);assert.equal(value(1)*value(2),value(0));break;
      case 3:
        assert.equal(value(1),seq++);assert.equal(value(0),4096);
        b.copy(memory,offset,16);offset+=value(0);break;
      case 4:
        assert.equal(offset,end);assert.equal(value(0),1);
        if (chip.corrupt) memory[end-1]^=1;
        break;
      case 0xd2:
        assert(stub);
        read={b:memory.subarray(value(0),value(0)+value(1)),at:0};break;
      default:assert.fail('Unexpected opcode '+op);
    }
    const header=Buffer.of(1,op,body.length+status.length,0);
    const reply=encode(Buffer.concat([header,word(result),body,status]));
    send(Buffer.concat(Array(repeat).fill(reply)));
    if (op===6) {stub=true;send(encode(Buffer.from('OHAI')));}
    if (read) next();
  };
  const port=chip.port;
  const usb={usbVendorId:0x303a,usbProductId:0x1001};
  chip.serial={async requestPort(options){
    chip.requests++;
    assert.equal(JSON.stringify(options),profile===heltec?JSON.stringify({filters:[usb]}):undefined);
    return port;
  }};
  port.getInfo=()=>profile===heltec && !chip.bridge?usb:{usbVendorId:chip.vendor || 0x10c4,usbProductId:0xea60};
  port.open=async options=>{
    assert.equal(options.baudRate,115200);
    assert(options.bufferSize>=8192);
    port.readable=new ReadableStream({start(c){chip.receive=b=>c.enqueue(b);}});
    port.writable=new WritableStream({write:chip.write});
  };
  port.setSignals=async options=>chip.signals.push([options.dataTerminalReady,options.requestToSend]);
  port.close=async()=>{assert(!port.readable.locked && !port.writable.locked);chip.closes++;};
  return chip;
}

async function validation() {
  const b=legacy(false),m=merged();
  const bad=(p,data)=>images.inspect(p,[file(data)]);
  await assert.rejects(bad(mini,Buffer.from('void setup(){}')));
  await assert.rejects(bad(mini,legacy(true)),/settings/);
  await assert.rejects(bad(lite,b),/settings/);
  await assert.rejects(bad(lite,Buffer.alloc(0xeb001)),/capacity/);
  await assert.rejects(bad(heltec,m),/settings/);
  await assert.rejects(bad(deployment.get('electronics_esp12e_esp8266'),b),/USB/);
  b[4116]^=1;
  await assert.rejects(bad(mini,b),/CRC/);
  b[4121]^=1;
  await assert.rejects(bad(mini,b),/checksum/);
  const factory=Buffer.from(m);
  factory.fill(255,0xe000,0x10000);
  const table=factory.subarray(0x8000,0x9000);
  table.copy(table,32,64,96);
  table[35]=0;
  table.fill(255,64);
  table.set([235,235],64);
  hash(table.subarray(0,64),'md5').copy(table,80);
  const single=await bad(dev,factory);
  assert.equal(single.area,'factory');
  assert.equal(single.address,0x10000);
  const triple=[file(m.subarray(65536)),file(m.subarray(0,32768),'Blink.ino.bootloader.bin'),
    file(m.subarray(32768,32768+3072),'Blink.ino.partitions.bin')];
  const a=await images.inspect(dev,triple);
  assert.equal(a.sha,(await bad(dev,m)).sha);
  assert.throws(()=>loader.create({...a,address:0}),/Review/);
  await assert.rejects(bad({...mini},legacy(false)),/supported USB/);
  await assert.rejects(images.inspect(dev,triple.slice(0,2)));
  for (const [at,error] of [[12,/ESP32-S3/],[65536+24+4,/size|checksum/],[0x8048,/partition/],[0xe000,/OTA/],[0x9000,/complete/],[0x10000+17,/SHA-256/]]) {
    const invalid=Buffer.from(m);
    invalid[at]^=1;
    await assert.rejects(bad(dev,invalid),error);
  }
  for (const n of ['esp8266','esp32s3']) require('../docs/lib/simulation/vendor/esp-flasher-stub/'+n+'.js');
}

async function failures() {
  const b=legacy(false),target=device(mini,b);
  const tool=loader.create(await images.inspect(mini,[file(b)]),target.write,()=>true,()=>{});
  target.receive=tool.receive;
  const original=globalThis.esp8266LoaderJSON;
  try {
    globalThis.esp8266LoaderJSON=original+' ';
    await assert.rejects(tool.probe(),/loader files/);
    assert(!target.ops.includes(5));
  } finally {globalThis.esp8266LoaderJSON=original;}
  for (const [profile,settings,error] of [[dev,{s3id:0},/ESP32-S3/],[dev,{flags:1},/Protected/],
    [dev,{flags:4},/Protected/],[dev,{crypt:1},/Protected/],[dev,{capacity:4},/capacity/],
    [dev,{different:0},/bootloader/],[dev,{different:32768},/partition/],[dev,{different:61440},/OTA/],
    [heltec,{psram:1},/Heltec/],[mini,{embedded:true},/ESP8285/],[lite,{embedded:false},/ESP8266/],
    [lite,{fail:7},/failed/],[mini,{hold:8},/timeout/]]) {
    const b=profile.chip==='ESP32-S3'?merged(profile===dev?8:16):legacy(profile===lite);
    const image=await images.inspect(profile,[file(b)]);
    const board=Object.assign(device(profile,b),settings);
    if ('different' in settings) board.memory[settings.different]^=1;
    const client=loader.create(image,board.write,()=>true,()=>{},100);
    board.receive=client.receive;
    await assert.rejects(client.probe(),error);
    await assert.rejects(client.flash(),/Identify/);
    assert.equal(board.writes,0);
    if (settings.crypt || settings.flags || settings.embedded || settings.s3id===0) assert(!board.ops.includes(5));
  }
  for (const test of ['before','cancel','stale','verify','nak','tamper','swap']) {
    const image=await images.inspect(mini,[file(legacy(false))]);
    const board=device(mini);
    board.corrupt=test==='verify';
    if (test==='nak') board.fail=3;
    let valid=true;
    const client=loader.create(image,board.write,()=>valid,(_,done)=>{
      if (test==='before' && !done || test==='cancel' && done) client.close();
    });
    board.receive=client.receive;
    await client.probe();
    if (test==='stale') valid=false;
    if (test==='tamper') image.data[3]^=1;
    if (test==='swap') board.memory[0]^=1;
    await assert.rejects(client.flash(),/closed|changed|verification failed|command/);
    await assert.rejects(client.flash(),/Identify/);
    assert.equal(board.writes,+!['before','stale','tamper','swap'].includes(test));
    if (test==='cancel' || test==='nak') assert.equal(board.ops.filter(n=>n===3).length,1);
  }
}

async function workspace(profile,scenario='success') {
  const h=setupGuide(profile.id+'--electronics_bh1750_gy302');
  const bytes=profile.chip==='ESP32-S3'?merged(profile===heltec?16:8):legacy(profile===lite);
  const board=device(profile,bytes);
  if (scenario==='compare' || scenario==='different') {
    const image=await images.inspect(profile,[file(bytes)]);
    board.memory.set(image.data,image.address);
    if (scenario==='different') board.memory[image.address+image.size-1]^=1;
  }
  if (scenario==='native') board.vendor=0x303a;
  board.bridge=scenario==='bridge';
  h.window.navigator={serial:board.serial};
  h.context.atob=atob;
  h.window.isSecureContext=true;
  h.load('lib/workbench.js');
  await h.until(()=>h.session);
  await h.el('program-deploy').click();
  const panel=h.context.document.body.querySelectorAll('dialog').at(-1);
  const ui=id=>panel.querySelectorAll('[id]').find(n=>n.id==='esp-'+id);
  assert(ui('drop'),profile.id);
  assert(ui('connect').disabled && ui('write').disabled);
  await ui('drop').emit('drop',{dataTransfer:{files:[file(bytes)]}});
  const message=()=>ui('status').textContent;
  assert.equal(ui('connect').disabled,false,message());
  assert.equal(board.requests,0);
  if (scenario==='unplug') {
    // Replacing a reviewed file with invalid input must revoke the old choice.
    await ui('drop').emit('paste',{clipboardData:{files:[file(Buffer.of(0))]}});
    assert(ui('connect').disabled && !ui('summary').textContent);
    await ui('drop').emit('paste',{clipboardData:{files:[file(bytes)]}});
    assert(!ui('connect').disabled);
  }
  ui('connect').click();
  if (scenario==='native' || board.bridge) {
    await h.until(()=>message().includes(board.bridge?'Unexpected USB':'Native'));
    assert.equal(board.ops.length,0);
  } else {
    await h.until(()=>!ui('reset').hidden);
    assert.equal(board.ops.length,0);
    if (profile===heltec) assert(ui('identify').hidden && ui('identify').disabled);
    await ui(profile===mini?'identify':'manual').click();
    if (profile===mini) assert.deepEqual(board.signals,[[false,true],[true,false],[false,false]]);
    assert.equal(ui('review').hidden,false,message());
    assert(ui('write').disabled);
    assert.equal(board.writes,0);
    if (scenario==='compare' || scenario==='different') {
      const original=board.memory.slice();
      await ui('verify').click();
      await h.until(()=>ui('disconnect').hidden);
      assert.match(message(),scenario==='compare'?/Matched .*No flash written/:/verification failed.*No flash written/);
      const report=panel.querySelectorAll('[id]').find(n=>n.id==='deploy-checks-title');
      assert.match(report.textContent,scenario==='compare'?/Matched/:/Flash contents differ/);
      assert.deepEqual(board.memory,original);
      assert(!board.ops.some(n=>[2,3,4].includes(n)));
      assert.equal(board.writes,0);
      h.window.emit('pagehide');
      return;
    }
    ui('confirm').checked=true;
    ui('confirm').emit('change');
    if (scenario==='close') panel.emit('cancel');
    else if (scenario==='stale') {
      h.session.setValue('void setup() {}\nvoid loop() {}');
      await ui('write').click();
      await h.until(()=>ui('disconnect').hidden);
      assert.match(message(),/changed/);
      assert.equal(board.writes,0);
    } else if (scenario==='unplug') {
      board.unplug=3;
      await ui('write').click();
      await h.until(()=>ui('disconnect').hidden);
      assert.match(message(),/incomplete/);
      assert(ui('write').disabled);
      assert(!board.ops.includes(4));
      assert.equal(board.ops.filter(n=>n===3).length,1);
    } else {
      await ui('write').click();
      assert.equal(board.writes,1,message());
      await h.until(()=>ui('disconnect').hidden);
      assert.match(message(),/Verified every/);
      const image=await images.inspect(profile,[file(bytes)]);
      assert.deepEqual(board.memory.subarray(image.address,image.address+image.data.length),Buffer.from(image.data));
      if (profile.chip==='ESP32-S3') assert.deepEqual(board.memory.subarray(0,65536),bytes.subarray(0,65536));
    }
    await h.until(()=>board.closes===1);
    if (scenario==='close') assert.equal(board.writes,0);
  }
  assert.equal(board.requests,1);
  h.window.emit('pagehide');
}
(async()=>{
  await validation();
  await failures();
  for (const profile of boards) {
    await workspace(profile);
    await workspace(profile,'compare');
  }
  await workspace(dev,'different');
  await workspace(dev,'close');
  await workspace(dev,'stale');
  await workspace(lite,'unplug');
  await workspace(dev,'native');
  await workspace(heltec,'bridge');
  console.log('Verified five ESP upload profiles, offline loaders, serial framing, reset, chip, capacity, partition and image checks, consent, cancellation and full readback with simulated hardware.');
})().catch(error=>{console.error(error);process.exitCode=1;});
