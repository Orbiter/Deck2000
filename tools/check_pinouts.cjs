'use strict';
// Pin positions from the Raspberry Pi 40-pin header reference, independent
// of the renderer and wiring examples. Odd and even rows run from pin 1.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const specs = require('./pinouts.cjs');
const read = file=>fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
const {entries} = vm.runInNewContext(read('lib/pages.js')+';DeckPages');
const piBoards = {
  '2b':['BCM2836','hdmi','leds'],
  '3b':['BCM2837','hdmi','antenna'],
  '4b':['BCM2711','hdmi1','usb3'],
  '5':['RP1','debug','cam0','cam1','pcie','fan','rtc'],
  'zero2w':['RP3A0','microsd','otg','pwr-in']
};
for (const [model,[chip,...ports]] of Object.entries(piBoards)) {
  const id='electronics_raspberry_pi_'+model;
  const {pins,extra,ports:targets}=specs[id];
  const five=model==='5', four=model==='4b';
  assert.equal(pins.length,40);
  assert.equal(extra.name,chip+' alternate functions');
  assert.equal(extra.rows.length,29);
  assert.ok(extra.rows.every(row=>row.length===(five?11:8)));
  for (const port of ports) assert.ok(targets.some(t=>t[0]===port),model+' '+port);
  assert.deepEqual(pins.filter(p=>p.number%2).map(p=>p.name),
    '3V3 GPIO2 GPIO3 GPIO4 GND GPIO17 GPIO27 GPIO22 3V3 GPIO10 GPIO9 GPIO11 GND GPIO0 GPIO5 GPIO6 GPIO13 GPIO19 GPIO26 GND'.split(' '));
  assert.deepEqual(pins.filter(p=>!(p.number%2)).map(p=>p.name),
    '5V 5V GND GPIO14 GPIO15 GPIO18 GND GPIO23 GPIO24 GND GPIO25 GPIO8 GPIO7 GPIO1 GND GPIO12 GND GPIO16 GPIO20 GPIO21'.split(' '));
  assert.deepEqual(pins.filter(p=>p.group==='reserved').map(p=>p.number),[27,28]);
  assert.equal(pins.filter(p=>p.alt.length===(five?9:6)).length,28);
  assert.deepEqual(pins.filter(p=>p.pull==='Fixed pull-up').map(p=>p.number),[3,5]);
  // Probe physical contacts in each peripheral generation independently.
  const signals=five ? [
    [3,3,'I2C1_SDA'],[5,3,'I2C1_SCL'],[8,4,'UART0_TX'],[10,4,'UART0_RX'],
    [8,0,'PWM0[2]'],[12,3,'PWM0[2]'],[35,3,'PWM0[3]'],[19,0,'SPI0_SIO[0]'],
    [21,0,'SPI0_SIO[1]'],[37,7,'PIO[26]'],[13,8,'SPI1_CSn[1]'],
    [38,2,'I2S0_SDI[0]'],[40,4,'I2S1_SDO[0]']
  ] : [
    [3,0,'SDA1'],[5,0,'SCL1'],[8,0,'TXD0'],[10,0,'RXD0'],
    [12,5,four?'PWM0_0':'PWM0'],[19,0,'SPI0_MOSI'],[21,0,'SPI0_MISO'],[23,0,'SPI0_SCLK'],
    [32,0,four?'PWM0_0':'PWM0'],[33,0,four?'PWM0_1':'PWM1'],[35,5,four?'PWM0_1':'PWM1'],
    [38,0,'PCM_DIN'],[40,0,'PCM_DOUT'],[7,5,four?'SDA3':'ARM_TDI']
  ];
  for (const [n,setting,fn] of signals) assert.equal(pins[n-1].alt[setting],fn,model+' pin '+n);
}
const index = read('pinouts.html'), grid = read('electronics.html');
const components=JSON.parse(read('components/library.json'));
// Verify the breakout drawings against the component-side mechanical coordinates.
// The illustrations are schematic, so compare order on both axes, not scale.
function checkBreakout(id,spec,pairs) {
  const pads=components[id].placement.pins;
  const extra={electronics_l9110s:4,electronics_rain_sensor_yl83:2};
  assert.equal(pairs.length,pads.length+(extra[id]||0),id);
  const points=pads.map(({x,y})=>spec.turn===1?[y,x]:spec.turn===-1?[-y,-x]:[x,-y]);
  for (const [i,point] of points.entries()) {
    for (let j=0;j<i;j++) for (const axis of [0,1]) {
      const given=point[axis]-points[j][axis];
      const drawn=+pairs[i][axis+2]-pairs[j][axis+2];
      assert.equal(Math.sign(drawn),Math.sign(given),id+' '+pads[i].name+' vs '+pads[j].name);
    }
  }
  for (const {edge,row} of spec.rows) {
    const horizontal=edge==='top'||edge==='bottom';
    const axis=horizontal?2:3;
    for (let i=1;i<row.length;i++) {
      const a=pairs[row[i-1].number-1],b=pairs[row[i].number-1];
      assert.ok(+a[axis]<+b[axis] && +a[5-axis]===+b[5-axis],id+' '+edge+' reading order');
    }
    if (spec.rows.length===2) {
      const center=horizontal?220:140;
      const direction=edge==='left'||edge==='top'?-1:1;
      assert.equal(Math.sign(+pairs[row[0].number-1][5-axis]-center),direction,id+' '+edge);
    }
  }
  for (const [n] of spec.extra.rows.slice(1)) assert.ok(spec.pins.some(p=>p.number===n),id+' reference '+n);
}
const breakoutIds=`display_max7219_8x8 display_ssd1306_096 display_st7789_130
  electronics_ads1115 electronics_ams1117 electronics_as5600 electronics_bh1750_gy302 electronics_bmp180_gy68
  electronics_d24v50f5 electronics_drv8833 electronics_gy271_qmc5883l electronics_ina219
  electronics_l76k_gnss electronics_l9110s electronics_lm2596 electronics_mpu6050_gy521_compact
  electronics_mt3608 electronics_rain_sensor_yl83 electronics_tb6612fng electronics_tp4056_usb_c
  electronics_vl53l0x`.split(/\s+/);
for (const id of breakoutIds) assert.equal(specs[id].layout,'breakout',id);
for (const [key,labels] of [
  ['electronics_ams1117','VIN OUT GND'],
  ['electronics_bmp180_gy68','VCC GND SCL SDA 3.3'],
  ['electronics_tp4056_usb_c','IN− IN+ OUT− B− B+ OUT+'],
  ['electronics_ina219','VCC GND SCL SDA VIN− VIN+ VIN− VIN+'],
  ['electronics_l9110s','A-1B A-1A VCC GND B-1B B-1A A1 A2 B1 B2'],
  ['electronics_rain_sensor_yl83','AO DO GND VCC − +'],
  ['display_max7219_8x8','VCC GND DIN CS CLK VCC GND DOUT CS CLK']
]) assert.deepEqual(specs[key].pins.map(p=>p.name),labels.split(' '));
assert.deepEqual(specs.display_st7789_130.pins.filter(p=>p.group==='spi').map(p=>p.name),['SCL','SDA']);
// Group C. Check connector order and drawing coordinates independently of
// the wire anchors. These boards have no placement.pins to compare against.
const illustrated={
  display_grove_lcd_16x2_white_blue:[
    [4,'GND',32,245],[3,'VCC',32,284],[2,'SDA',32,323],[1,'SCL',32,362]],
  electronics_grove_piezo_vibration:[
    ['J2.1','OUT',149,122],['J2.2','NC',171,122],['J2.3','VCC',193,122],['J2.4','GND',215,122],
    ['J1.L','Film L',173,311],['J1.R','Film R',191,311]],
  electronics_433mhz_receiver:[
    [5,'ANT',21,238],[1,'VCC',111,318],[2,'DATA',154,318],[3,'DATA',197,318],[4,'GND',240,318]],
  electronics_433mhz_transmitter:[
    [4,'ANT',229,81],[1,'DATA',88,332],[2,'VCC',140,332],[3,'GND',192,332]],
  electronics_hw069_tm1637:['CLK','DIO','VCC','GND'].map((s,i)=>[i+1,s,12,88+i*28]),
  electronics_hw104_pam8403:[
    [1,'R−',24,124],[2,'R+',24,156],[3,'L+',24,284],[4,'L−',24,316],
    [5,'5V−',256,124],[6,'5V+',256,156],[7,'R',256,252],[8,'G',256,284],[9,'L',256,316]],
  // MP3-TF-16P page 3, socket towards the reader. Page 4 swaps the SPK names.
  electronics_mp3_tf_16p:'VCC RX TX DAC_R DAC_L SPK1 GND SPK2 BUSY USB− USB+ ADKEY2 ADKEY1 IO2 GND IO1'
    .split(' ').map((s,i)=>[i<8?i+1:24-i,s,i<8?25:255,116+(i%8)*30]),
  motor_n20_encoder:['M1','M2','VCC','A','B','GND'].map((s,i)=>[6-i,s,21,120+i*40])
};
const controllers=Object.keys(components).filter(id=>['controllers','computers'].includes(components[id].facet));
const approved=[...controllers,...breakoutIds,'electronics_hc_sr04','electronics_pca9685',...Object.keys(illustrated)];
assert.deepEqual(Object.keys(specs).sort(),approved.sort(),'Only publish reviewed Group A, B and C pinouts');
// Raspberry Pi CSI and debug connector references, Pi 5 fan table and
// Adafruit's keyed QT cable. Numbering is independent on each socket.
const csi='GND CAM_DN0 CAM_DP0 GND CAM_DN1 CAM_DP1 GND CAM_CN CAM_CP GND ';
const tail='CAM_IO0 CAM_IO1 GND SCL SDA 3V3';
const classic={camera:csi+'CAM_IO0 CAM_IO1 SCL SDA 3V3'};
const cam5=csi+'CAM_DN2 CAM_DP2 GND CAM_DN3 CAM_DP3 GND '+tail;
const sockets={
  electronics_raspberry_pi_2b:classic,electronics_raspberry_pi_3b:classic,electronics_raspberry_pi_4b:classic,
  electronics_raspberry_pi_zero2w:{camera:csi+'Reserved '.repeat(6)+tail},
  electronics_raspberry_pi_5:{debug:'RX GND TX',fan:'+5V PWM GND Tach',cam0:cam5,cam1:cam5},
  electronics_ina219:{qt0:'GND V+ SDA SCL',qt1:'GND V+ SDA SCL'}
};
assert.deepEqual(specs.motor_n20_encoder.pins.map(p=>p.alt[0]),['Red','Black','Blue','Yellow','White','Green']);
assert.deepEqual(specs.electronics_433mhz_receiver.pins.filter(p=>p.group==='output').map(p=>p.number),[2,3]);
assert.equal(specs.electronics_433mhz_transmitter.pins.find(p=>p.name==='DATA').group,'input');
assert.equal(specs.electronics_grove_piezo_vibration.pins[1].group,'nc');
const edgeBoards={
  raspberry_pi_pico2:[50,49,231,42,19],
  arduino_nano_v3:[36,68,212,55,24],
  heltec_wifi_lora_32_v4:[40,48,232,51.8,20.6],
  nodemcu_lolin_v3:[30,38,242,89,18],
  d1_mini_esp8266_usb_c:[16,49,231,135,27],
  d1_mini_lite_esp8285:[16,49,231,135,27],
  esp12e_esp8266:[22,27,253,140,30]
};
for (const [key,[count]] of Object.entries(edgeBoards)) {
  const id='electronics_'+key;
  const {pins,sideCount}=specs[id];
  assert.equal(pins.length,count,id);
  const physical=components[id].placement.pins;
  if (physical) {
    const labels=pins.map(p=>p.detail);
    if (key==='heltec_wifi_lora_32_v4') {
      labels.splice(0,36,...labels.slice(0,18).reverse(),...labels.slice(18,36).reverse());
    }
    assert.deepEqual(labels.slice(0,physical.length),physical.map(p=>p.name),id);
  }
  assert.equal(specs[id].banks.flatMap(bank=>bank.rows.flat()).length,count-2*sideCount);
}
const pico=specs.electronics_raspberry_pi_pico2.pins;
assert.deepEqual(pico.slice(0,40).sort((a,b)=>a.number-b.number).map(p=>p.name),
  ('GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15 '+
   'GP16 GP17 GND GP18 GP19 GP20 GP21 GND GP22 RUN GP26 GP27 AGND GP28 ADC_VREF 3V3 3V3_EN GND VSYS VBUS').split(' '));
assert.deepEqual(pico.slice(40).map(p=>p.name),
  ['SWCLK','GND','SWDIO','GND','USB D−','USB D+','GP23','GP25','BOOTSEL','1V1']);
for (const [gp,fn] of [[0,'UART0_TX'],[4,'I2C0_SDA'],[19,'SPI0_TX'],[26,'ADC0'],[28,'PWM6A']])
  assert.ok(pico.find(p=>p.name==='GP'+gp).alt.includes(fn));
const nano=specs.electronics_arduino_nano_v3.pins;
assert.deepEqual(nano.slice(30).sort((a,b)=>a.number.localeCompare(b.number)).map(p=>p.name),
  ['MISO','5V','SCK','MOSI','RST','GND']);
assert.deepEqual(nano.filter(p=>p.alt.includes('PWM')).map(p=>p.name),['D11','D10','D9','D6','D5','D3']);
for (const p of nano.filter(p=>/^A[67]$/.test(p.name))) assert.deepEqual(p.alt,['ADC'+p.name[1]]);
const heltec=specs.electronics_heltec_wifi_lora_32_v4.pins;
for (const [n,name] of [['J3.1','GND'],['J3.18','GPIO7'],['J2.1','GND'],['J2.13','GPIO47'],['J2.14','GPIO48'],['A1','GPIO18']])
  assert.equal(heltec.find(p=>p.number===n).name,name);
for (const key of ['nodemcu_lolin_v3','d1_mini_esp8266_usb_c','d1_mini_lite_esp8285']) {
  const {pins}=specs['electronics_'+key];
  [16,5,4,0,2,14,12,13,15].forEach((io,n)=>assert.equal(pins.find(p=>p.detail==='D'+n).name,'GPIO'+io));
}
const flash=specs.electronics_esp12e_esp8266.pins.slice(16);
assert.deepEqual(flash.map(p=>[p.number,p.name,p.group]),[11,7,9,10,8,6].map((io,i)=>[9+i,'GPIO'+io,'reserved']));
const esp=specs.electronics_esp32_s3_devkitc_1.pins;
for (const [j,labels] of [
  ['J1','3V3 3V3 RST 4 5 6 7 15 16 17 18 8 3 46 9 10 11 12 13 14 5V G'],
  ['J3','G TX RX 1 2 42 41 40 39 38 37 36 35 0 45 48 47 21 20 19 G G']
]) {
  const row=esp.filter(p=>p.number.startsWith(j+'.'));
  assert.deepEqual(row.map(p=>p.detail),labels.split(' '));
  assert.deepEqual(row.map(p=>p.number),Array.from({length:22},(_,i)=>j+'.'+(i+1)));
}
assert.deepEqual(esp.map(p=>p.detail),components.electronics_esp32_s3_devkitc_1.placement.pins.map(p=>p.name));
assert.deepEqual(esp.filter(p=>p.group==='reserved').map(p=>p.name),['GPIO37','GPIO36','GPIO35']);
assert.deepEqual(esp.filter(p=>p.group==='strap').map(p=>p.name).sort(),['GPIO0','GPIO3','GPIO45','GPIO46']);
assert.equal(esp.find(p=>p.group==='led').name,'GPIO38');
assert.equal(esp.filter(p=>p.alt.some(fn=>fn.startsWith('ADC'))).length,20);
const driver=specs.electronics_pca9685.pins;
assert.equal(driver.length,62);
const bus=['GND','OE','SCL','SDA','VCC','V+'];
assert.deepEqual(driver.slice(0,14).map(p=>p.name),[...bus,...bus,'V+','GND']);
for (let i=0;i<16;i++) {
  assert.deepEqual(driver.filter(p=>p.channel===i).map(p=>p.name),['PWM','V+','GND']);
}
assert.deepEqual([...driver.slice(14).map(p=>p.channel+' '+p.name),...bus,...bus],
  components.electronics_pca9685.placement.pins.map(p=>p.name));
assert.deepEqual(specs.electronics_hc_sr04.pins.map(p=>p.name),['VCC','TRIG','ECHO','GND']);
assert.deepEqual(specs.electronics_hc_sr04.pins.map(p=>p.detail),['Power in','Input','Output','Return']);
assert.deepEqual(Object.keys(entries).filter(id=>entries[id].pinout).sort(),Object.keys(specs).sort());
for (const [id,spec] of Object.entries(specs)) {
  const {pinout,viewer,path:overview} = entries[id];
  const html = read(pinout.path), drawing = read(pinout.diagram);
  assert.equal(pinout.path,overview.replace('electronics/','pinouts/'));
  assert.ok(index.includes('href="'+pinout.path+'"') && grid.includes('href="'+pinout.path+'"'));
  for (const file of [viewer,overview]) assert.ok(read(file).includes('href="../'+pinout.path+'"'));
  assert.ok(html.includes('href="../'+pinout.diagram+'"'));
  assert.doesNotMatch(html,/<script[^>]*src="[^"]*(?:wiring|catalog|three|pages)\.js"/);
  assert.doesNotMatch(drawing,/<script|<image|href=|\bundefined\b|\bNaN\b/);
  for (const [port] of spec.ports) assert.ok(html.includes('data-port="'+port+'"'));
  const connectors=spec.connectors||[];
  assert.deepEqual(connectors.map(c=>c.port),Object.keys(sockets[id]||{}),id);
  assert.equal(new Set(connectors.map(c=>c.code)).size,connectors.length,id);
  assert.equal(html.match(/<table id="pin-table-/g).length,2+connectors.length,id);
  for (const {port,code,pins} of connectors) {
    assert.ok(spec.ports.some(p=>p[0]===port),id+' missing diagram landmark '+port);
    assert.deepEqual(pins.map(p=>p[0]),sockets[id][port].split(' '),id+' '+port);
    assert.ok(html.includes('href="#socket-'+port+'"'));
    for (const [i,[signal]] of pins.entries()) {
      const target='socket-'+port+'-'+(i+1);
      assert.equal(html.split('id="'+target+'"').length,2,target);
      assert.ok(html.includes('href="#'+target+'" aria-label="'+code+'.'+(i+1)+' · '+signal+' · '),target);
    }
  }
  const banks=[...html.matchAll(/data-contacts="([^"]+)"/g)].map(m=>m[1].split(' '));
  if (banks.length || spec.rows?.length>1 || spec.banks?.length || ['dual','channels'].includes(spec.layout)) {
    assert.ok(banks.length>1,id);
    assert.deepEqual(banks.flat().sort(),spec.pins.map(p=>String(p.number)).sort(),id+' connector coverage');
  }
  const pairs=[...html.matchAll(/<circle data-pin="([^"]+)" cx="([^"]+)" cy="([^"]+)"/g)];
  assert.equal(pairs.length,spec.pins.length);
  assert.equal(new Set(pairs.map(([,n,x,y])=>x+','+y)).size,spec.pins.length);
  if (illustrated[id]) {
    assert.deepEqual(spec.pins.map(({number,name},i)=>[number,name,+pairs[i][2],+pairs[i][3]]),illustrated[id],id);
    for (const [n] of spec.extra.rows.slice(1)) assert.ok(spec.pins.some(p=>p.number===n),id+' reference '+n);
  } else if (spec.layout==='breakout') checkBreakout(id,spec,pairs);
  for (const [i,p] of spec.pins.entries()) {
    assert.equal(pairs[i][1],String(p.number));
    assert.equal(html.split('data-pin="'+p.number+'"').length,3);
    assert.ok(html.includes('id="pin-'+String(p.number).toLowerCase().replace('.','-')+'"'));
    const x=+pairs[i][2],y=+pairs[i][3];
    if (spec.layout==='edges') {
      const [,left,right,top,pitch]=edgeBoards[id.slice('electronics_'.length)];
      const row=i%spec.sideCount;
      if (i<2*spec.sideCount) {
        assert.equal(x,i<spec.sideCount?left:right);
        assert.ok(Math.abs(y-(top+pitch*row))<.001);
      } else if (id==='electronics_esp12e_esp8266') {
        assert.deepEqual([x,y],[50+36*(p.number-9),395]);
      } else if (id==='electronics_arduino_nano_v3') {
        const n=Number(p.number.split('.')[1]);
        assert.deepEqual([x,y],[118+22*Math.floor((n-1)/2),n%2?400:378]);
      }
    } else if (spec.layout==='dual') {
      assert.equal(x,i<22?49:231);
      assert.equal(y,40+16*(i%22));
    } else if (spec.layout==='single') {
      assert.equal(x,74+44*i);
      assert.equal(y,292);
    } else if (spec.layout==='channels') {
      // Clockwise quarter turn of the component-side model. Check both axes
      // against the PCB coordinates so mirrored layouts fail even with correct labels.
      const model=components.electronics_pca9685.placement.pins;
      const pad=i<12 ? model[48+i] : i>=14 ? model[i-14] :
        {x:p.name==='V+'?-1.8:1.7,y:8.89};
      const scale=17/2.54;
      assert.ok(Math.abs(x-(140+pad.y*scale))<0.6,p.number+' across board');
      assert.ok(Math.abs(y-(220+pad.x*scale))<0.6,p.number+' along board');
    }
    assert.ok(drawing.includes('<title>Pin '+p.number+' · '+p.name+' · '+p.role+'</title>'));
    if (spec.layout==='paired') {
      const zero=id==='electronics_raspberry_pi_zero2w';
      assert.equal(x,(zero?189:246)+14*(i%2));
      assert.equal(y,47+Math.floor(i/2)*(zero?17.6:13.6));
    }
  }
  console.log(spec.name+' verified '+spec.pins.length+' physical pins, drawing, tables and navigation.');
}
