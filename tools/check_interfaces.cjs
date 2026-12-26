'use strict';

// Exercise the same board clones, source programs and worker used offline.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,R,src,nano,pico,template,plan,worker}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const designer=vm.runInContext('DeckCircuitDesigner',context);
const esp='electronics_esp32_s3_devkitc_1',hel='electronics_heltec_wifi_lora_32_v4';
const esp8266=['electronics_d1_mini_esp8266_usb_c','electronics_d1_mini_lite_esp8285',
  'electronics_nodemcu_lolin_v3','electronics_esp12e_esp8266'];
const lcd='display_grove_lcd_16x2_white_blue',tft='display_st7789_130',oled='display_ssd1306_096';
const cyd='electronics_esp32_2432s028r',digits='electronics_hw069_tm1637',matrix='display_max7219_8x8';
const tx='electronics_433mhz_transmitter',rx='electronics_433mhz_receiver',gnss='electronics_l76k_gnss';
const player='electronics_mp3_tf_16p',stereo='electronics_hw104_pam8403';
const panels=new Map([['display_ws2812b_8x8',64],['display_ws2812b_8x32',256],['display_ws2812b_16x16',256]]);
const devices=[lcd,oled,cyd,tft,digits,matrix,matrix+'--chain',...panels.keys(),tx,rx,gnss,player,stereo];
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  return w.frame;
}
async function edit(p,from,to) {
  const source=p.routing.source.replace(from,to);
  assert.notEqual(source,p.routing.source);
  if (p.mode!=='pico') return worker(p,await src.build(p.mode,'/test.ino',source));
  src.checkDuo(source,true);
  return worker(p,{custom:true,source,adapter:S.program('pico').adapter});
}
async function replay(w,doc,p) {
  const run=await w.send('stop');
  const snapshot=R.inputs(doc,doc.states[0],p,false);
  const project={version:1,kind:'simulation',saved:1,snapshot,run};
  R.validate(project,doc.id);
  const again=await until(await worker(p,null,run),run.now);
  for (const k of ['serial','actions','comm','displays','transactions']) assert.deepEqual(again[k],run[k]);
  run.actions[0].value={io:{word:65536}};
  assert.throws(()=>R.validate(project,doc.id),/Invalid simulation input/);
}
async function example(id) {
  const pick=designer.sources().find(e=>e.id===id);
  assert.ok(pick && designer.examples.some(e=>e.id===id),id);
  const data=await designer.clone(pick);
  designer.check(data);
  const doc=data.circuit,p=plan(doc,data.layout.simulation);
  assert.ok(!p.problem,id+' · '+p.problem);
  if (p.mode==='pico') src.checkDuo(p.routing.source,true);
  return {doc,p,w:await worker(p)};
}
async function check(board) {
  for (const id of devices) {
    const {doc,p,w}=await example(board+'--'+id);
    const f=await until(w,200);
    if (f.transactions?.length) assert.ok(f.transactions.every(t=>t.ack));
    if (id===lcd) {
      assert.deepEqual(f.displays[0].lines,['    DECK2000    ',' GROVE LCD 16x2 ']);
      assert.equal(f.displays[0].on,true);
      assert.deepEqual(f.transactions.at(-1).bytes.slice(0,4),[64,71,82,79]);
      assert.equal((await until(await edit(p,'DECK2000','CHANGED!'),200)).displays[0].lines[0].trim(),'CHANGED!');
    } else if (id===oled) {
      assert.equal(f.oled.ram.filter(Boolean).length,96);
      assert.equal((await until(w,600)).oled.ram.filter(Boolean).length,32);
    } else if (id===cyd) {
      assert.equal(f.transactions[0].address,0x42);
      assert.equal(f.displays[0].lines[0],'Hello');
      assert.equal((await until(w,600)).displays[0].lines[0],'Deck2000');
    } else if (id===tft) {
      const {ram,on}= (await until(w,620)).visual.tft;
      assert.ok(on);
      assert.deepEqual([0,79,80,159,160,57599].map(i=>ram[i]),[63488,63488,2016,2016,31,31]);
    } else if (id===digits) {
      assert.equal(f.visual.digits.value,'0120');
      assert.ok(f.visual.digits.colon);
      assert.equal((await until(w,600)).visual.digits.colon,false);
    } else if (panels.has(id)) {
      const out=f.visual.pixels;
      assert.equal(out.rgb.length,3*panels.get(id));
      assert.equal(out.frames,1);
      assert.deepEqual(Array.from(out.rgb.slice(0,6)),[16,0,0,0,0,0]);
      assert.deepEqual(Array.from((await until(w,600)).visual.pixels.rgb.slice(0,6)),[0,0,0,16,0,0]);
      if (panels.get(id)===64) {
        const custom=await edit(p,'16, 0, 0','0, 60, 2');
        assert.deepEqual(Array.from((await until(custom,20)).visual.pixels.rgb.slice(0,3)),[0,60,2]);
      }
    } else if (id.startsWith(matrix)) {
      assert.equal(f.screens.length,id===matrix?1:2);
      for (const s of f.screens) assert.deepEqual(s.rows,board===nano?[129,66,36,24,24,36,66,129]:Array(8).fill(170));
    } else if (id===tx) {
      assert.equal(f.comm.tx.word,null);
      assert.equal((await until(w,1100)).comm.tx.word,0xd2a5);
      assert.equal((await until(w,6100)).comm.tx.count,3);
      const changed=await edit(p,'0xD2A5','0xBEEF');
      assert.equal((await until(changed,1100)).comm.tx.word,0xbeef);
    } else if (id===rx) {
      assert.match(f.serial[0].text,/Received 0xd2a5/i);
      await w.send('trigger',{io:{word:0x1234}});
      const burst=await until(w,350);
      assert.equal(burst.comm.rx.count,2);
      assert.match(burst.serial[1].text,/Received 0x1234/);
      await replay(w,doc,p);
    } else if (id===gnss) {
      const u=f.comm.uart;
      assert.match(u.message,/^\$GNGGA,000000\.00,5231\.20000,N,01324\.30000,E,1,08,.*\*4B$/);
      assert.equal(u.received,u.message.length+2);
      assert.ok((await until(w,520)).serial[0].text.includes(u.message));
      await w.send('trigger',{io:{lat:-34,lon:-11,fix:false}});
      assert.match((await until(w,1550)).serial.at(-1).text,/GNGGA,000001\.00,,,,,0,00/);
      await w.send('trigger',{io:{lat:-34,lon:-11,fix:true}});
      assert.match((await until(w,2550)).serial.at(-1).text,/3400\.00000,S,01100\.00000,W/);
      await replay(w,doc,p);
    } else {
      assert.equal(f.comm.uart.sent,0);
      assert.equal(p.routing.io.uart.stereo,id===stereo);
      const u=(await until(w,3350)).comm.uart;
      assert.ok(u.playing && !u.errors);
      assert.deepEqual([u.sent,u.volume,u.track],[20,5,'01/001.mp3']);
    }
  }
  const {w}=await example('simulation-lux-'+board.slice('electronics_'.length));
  const light=await until(w,360);
  assert.match(light.displays[0].lines[1],/Light lx\s+0*500 /);
  await w.send('trigger',{world:{lux:4500}});
  const changed=await until(w,1080);
  assert.match(changed.displays[0].lines[1],/Light lx\s+0*4500 /);
  for (const address of [0x23,0x3e]) assert.ok(changed.transactions.some(t=>t.address===address && t.ack));
  console.log(board+' · ran 15 interface examples and the two-device light meter.');
}
// The public wiring articles are an independent source of controller code.
// Run their Arduino examples verbatim, including fixed byte arrays and LCD text.
async function guidePrograms() {
  load('lib/wiring');
  const W=vm.runInContext('DeckWiring',context);
  let count=0;
  for (const board of [nano,esp,hel,...esp8266]) for (const id of devices) {
    const [device,option]=id.split('--');
    const ex=W.profile(device).connect(W.profile(board),option).example;
    if (!ex?.title.includes('Arduino')) continue;
    assert.equal(await designer.guideSketch(board+'--'+id),ex.code);
    const p=plan(template(board,id),{components:true});
    const program=await src.build(p.mode,'/guide.ino',ex.code);
    const w=await worker(p,program);
    const f=await until(w,[player,stereo,tx].includes(id)?3350:600);
    if (id===lcd) assert.equal(f.displays[0].lines[1].trim(),'GROVE LCD 16x2');
    if (id===digits) assert.equal(f.visual.digits.value,'0120');
    if (id===tft) assert.equal(f.visual.tft.ram[239],31);
    if (panels.has(id)) assert.equal(f.visual.pixels.rgb[0],16);
    if (id.startsWith(matrix)) assert.ok(f.screens.length && f.screens.every(s=>s.rows[0]===129));
    if (id===rx) assert.equal(f.serial.at(-1).text,'Received 0xD2A5');
    if (id===tx) assert.deepEqual([f.comm.tx.count,f.comm.tx.word],[3,0xd2a5]);
    if (id===gnss) assert.match(f.serial[0].text,/GNGGA/);
    if ([player,stereo].includes(id)) assert.equal(f.comm.uart.track,'01/001.mp3');
    count++;
  }
  assert.equal(count,73);
  console.log('Ran '+count+' unchanged Arduino examples from the wiring guides.');
}
async function faults() {
  const bad=(id,change)=>{
    const doc=template(esp,id);
    change(doc,ref=>doc.instances.find(i=>i.id===ref));
    assert.ok(plan(doc).problem,'Expected rejected wiring for '+id+' · '+change);
  };
  const strip=panels.keys().next().value;
  bad(strip,(d,part)=>{part('resistor').parameters.resistanceOhm=1;});
  bad(strip,(d,part)=>{part('power').parameters.voltageV=3.3;});
  bad(strip,d=>{
    for (const {a,b} of d.links) for (const pin of [a,b])
      if (pin[0]==='polarized-capacitor') pin[1]=pin[1]==='+'?'−':'+';
  });
  bad(rx,d=>{d.links.find(l=>l.a[0]==='lvc1g17' && l.a[1]==='2').a[1]='4';});
  bad(stereo,d=>{
    for (const {a,b} of d.links) if (a[0].startsWith('stereo-speaker') && a[1]==='−') b[1]=b[1]==='1'?'4':'1';
  });
  bad(cyd,d=>{d.links=d.links.filter(l=>l.b[1]!=='usb');});
  const p=id=>plan(template(esp,id));
  const port=p(player);
  await assert.rejects(edit(port,'delay(3000);','const byte data[]={1,2}; Serial1.write(data,3);'),/array bounds/);
  await assert.rejects(edit(port,'delay(3000);','const byte data[]={1,2}; Serial1.write(1,2);'),/byte array/);
  await assert.rejects(edit(p(gnss),'9600','4800'),/9600 baud/);
  await assert.rejects(edit(p(rx),'INPUT','OUTPUT'),/Receiver DATA/);
  await assert.rejects(edit(p(tft),'SPI_MODE3','0'),/SPI_MODE3/);
  const nack=await until(await edit(p(lcd),/0x3E/g,'0x33'),200);
  assert.ok(nack.transactions.length && nack.transactions.every(t=>!t.ack) && !nack.displays[0].on);
  const packet=await until(await edit(p(player),'255 + 6','255 + 5'),3350);
  assert.equal(packet.comm.uart.errors,2);
  assert.equal(packet.comm.uart.playing,false);
  const malformed=await until(await edit(p(tx),'2000 : 1000','2400 : 1000'),1100);
  assert.equal(malformed.comm.tx.count,0);
  console.log('Verified edited programs, replay, rejected wiring, UART, SPI, radio timing, player checksums and I²C NACKs.');
}
(async()=>{
  for (const board of [nano,pico,esp,hel,...esp8266]) await check(board);
  await guidePrograms();
  await faults();
})().catch(e=>{console.error(e);process.exitCode=1;});
