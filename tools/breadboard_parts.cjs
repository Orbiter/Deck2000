'use strict';

// Turn the existing component-side drawings into offline, pin-addressable
// artwork. Only explicitly listed through-hole rows get insertion points.
// Drawing scale never decides whether a contact fits the breadboard.
const specs=require('./pinouts.cjs');
const {definitions}=require('./circuit_components.cjs');
const basics=new Set(['usb','power','meter','fuse','led','resistor','capacitor','polarized-capacitor','junction','pack','protected-3s','rain_plate','antenna','tc4420']);
const range=(n,first=1)=>Array.from({length:n},(_,i)=>String(i+first));
const {unitsPerMm}=require('../docs/lib/board-geometry.js');
const pitch=2.54*unitsPerMm;
const round=n=>Math.round(n*1e4)/1e4;
const modules={
  display_hdmi_9inch_pcb800168:'lcd',display_hdmi_9inch_pcb800168_compact:'lcd',
  display_raspberry_pi_touch_2_5inch:'touch',display_raspberry_pi_touch_2_7inch:'touch'
};
const accessories={
  motor_sg90:'servo',motor_rds3218:'jointServo',motor_feetech_st3215_c018:'stsServo',
  motor_n20:'motor',motor_n20_m4_55:'screw',motor_tt_dual_shaft:'tt',motor_jgy370:'worm'
};
// The two main pin rows are separate from ICSP, SWD, test pads and USB.
// Each entry provides a start and end on one row, a corresponding pin
// on the opposite row and the number of contacts per side.
const dual={
  arduino_nano_v3:['16','30','15',15],raspberry_pi_pico2:['1','20','40',20],
  esp32_s3_devkitc_1:['J1.1','J1.22','J3.1',22],
  heltec_wifi_lora_32_v4:['J3.18','J3.1','J2.18',18],
  nodemcu_lolin_v3:['L1','L15','R1',15],
  d1_mini_esp8266_usb_c:['L1','L8','R1',8],d1_mini_lite_esp8285:['L1','L8','R1',8],
  tb6612fng:['1','8','9',8],drv8833:['1','6','7',6],
  buffer:['1','7','14',7]
};
const single={mpu6050_gy521_compact:8,bh1750_gy302:5,bmp180_gy68:5,gy271_qmc5883l:5,
  vl53l0x:6,ads1115:10,ssd1306_096:4,st7789_130:7,l76k_gnss:4,
  ina219:6,rain_sensor_yl83:4,l9110s:6,d24v50f5:5};
const crops={
  '18650_cell':[96,65,184,375],bh1750_gy302:[10,124,270,319],bmp180_gy68:[12,79,268,374],gy271_qmc5883l:[9,96,271,347],
  ssd1306_096:[8,71,272,372],st7789_130:[5,40,275,423],ina219:[7,102,273,341],
  vl53l0x:[9,154,271,289],l76k_gnss:[10,92,270,350],d24v50f5:[24,84,256,359],
  arduino_nano_v3:[52,2,228,432],raspberry_pi_pico2:[34,12,246,423],
  nodemcu_lolin_v3:[18,4,262,434],esp32_s3_devkitc_1:[33,2,247,438],
  d1_mini_esp8266_usb_c:[34,72,246,382],d1_mini_lite_esp8285:[34,72,246,382],
  heltec_wifi_lora_32_v4:[35,7,245,434],mpu6050_gy521_compact:[24,68,256,375],
  ads1115:[18,36,262,405],drv8833:[10,83,270,360],tb6612fng:[8,88,272,355],
  buffer:[42,60,238,375],max7219_8x8:[0,136,278,308],
  servo:[14,94,255,324],level:[18,77,262,369],hc_sr501:[5,74,275,377],
  fan:[0,90,280,383],l9110s:[15,84,265,366]
};
function basic(art,id) {
  const d=art.drawing(id);
  const {box,dot,line,pin,text}=d;
  const keys=Object.keys(definitions[id].contacts);
  if (id.startsWith('electronics_header_')) {
    for (let i=0;i<keys.length;i++) {
      const x=10+i*20;
      box(x-10,0,20,20,'#202831',4);box(x-4,6,8,8,'#dca741',1);
      pin(keys[i],x,10);
    }
    return {d,crop:[0,0,keys.length*20,20],posts:keys};
  }
  if (id==='led') {
    for (const x of [10,30]) {line(x,20,x,30,'#89949e',4);line(x,20,x,30,'#e1ebef',2);}
    dot(20,18,17,'#951d32','#601a21',1.8);
    dot(20,18,13,'#c94148','#f07165',1);
    dot(14,11,4,'#ffb7a5');
    text(5,15,'+',12);text(34,15,'−',12);
    pin('anode',10,30);pin('cathode',30,30);
    return {d,crop:[0,0,40,38],posts:keys};
  }
  if (id==='resistor') {
    const resistor=require('../docs/lib/axial-resistor.js');
    d.add(resistor.generate({}).visual.svg);
    for (const no of keys) pin(no,...resistor.pins[no]);
    return {d,crop:[0,0,100,18],posts:keys};
  }
  if (id==='fuse') {
    line(10,9,90,9,'#667178',5);line(10,8,90,8,'#dbe1e6',2);
    box(25,2,50,14,'#add3df',6,'#685844');
    for (const x of [25,64]) box(x,0,11,18,'#8e9ba8',2,'#44515c');
    line(37,9,64,9,'#bb8037',2);
    pin('1',10,9);pin('2',90,9);
    return {d,crop:[0,0,100,18],posts:[]};
  }
  if (id==='capacitor' || id==='polarized-capacitor') {
    dot(20,20,19,id==='capacitor'?'#d5812e':'#222f42','#1f272c');
    if (id!=='capacitor') {
      dot(20,20,14,'#9dacb4');line(14,14,26,26,'#546774');line(14,26,26,14,'#546774');
      text(32,19,'−',11,'#181e2a');
    }
    keys.forEach((k,i)=>pin(k,10+i*20,30));
    return {d,crop:[0,0,40,40],posts:keys};
  }
  if (id==='usb') {
    line(4,20,48,20,'#1e2b38',12);line(4,18,48,18,'#506275',3);
    box(54,10,28,20,'#b3c2ca',2,'#788591');box(31,4,36,32,'#2d3742',5);
    text(49,20,'USB',10);pin('usb',80,20);
    return {d,crop:[0,0,82,40]};
  }
  if (id==='tc4420') {
    // The wiring guide adds recommended bridges over this IC. The editor
    // must only show bridges that are present in the user's circuit.
    box(12,2,88,124,'#222e38',7);
    dot(56,2,8,'#eef2ed');
    ['VDD','IN','NC','GND','GND','OUT','OUT','VDD'].forEach((label,i)=>{
      const x=i<4?8:104,y=19+(i<4?i:7-i)*30;
      box(x-7,y-5,14,10,'#b7c3ca');
      text(i<4?34:78,y,(i+1)+' '+label,9);
      pin(i+1,x,y);
    });
    return {d,crop:[0,0,112,128]};
  }
  const names={power:'DC',meter:'V',pack:'PACK','protected-3s':'3S',junction:'±',antenna:'RF',rain_plate:'RAIN'};
  if (id==='antenna') {
    line(12,10,12,87,'#374650',10);box(2,79,20,16,'#dea83f');pin('feed',12,92);
    return {d,crop:[0,0,24,100]};
  }
  if (id==='rain_plate') {
    box(0,0,130,96,'#16283a',5);
    for(let i=0;i<10;i++)line(10,10+i*8,106,10+i*8,'#bac8cf',4);
  } else {
    box(1,1,128,94,'#4e5e6a',10,'#1c2933');box(7,7,116,82,'#e0e5e8',5);
    box(14,15,66,33,'#193243',4);
    text(47,32,names[id]||id,13,'#abe9cd');
    for (let x=25;x<74;x+=34) {dot(x,68,12,'#384a58');line(x,68,x+4,59,'#eee');}
  }
  keys.forEach((k,i)=>{const y=26+43*i;dot(105,y,13,i?'#252d33':'#bf363b');pin(k,105,y);});
  return {d,crop:[0,0,130,96]};
}
function build(art,boardFor,entries) {
  const parts={};
  for (const [id,def] of Object.entries(definitions)) {
    if (def.breadboard) continue;
    const key=id.replace(/^(electronics|display)_/,'');
    const spec=specs[id], name=entries[id]?.short||key;
    const accessory=accessories[id] || (id.startsWith('fan_')?'fan':key.startsWith('18650_battery_shield_')?'battery':null);
    const kind=accessory||key;
    let d,crop=crops[kind],posts=[];
    if (spec && spec.layout!=='channels') d=boardFor(id,spec);
    else if (basics.has(id)||def.header)
      ({d,crop,posts=[]}=basic(art,id));
    else if (accessory) d=art.accessory(accessory,name);
    else if (id==='usb_source_5v'||id.startsWith('electronics_')||id.startsWith('display_'))
      d=art.module(modules[id]||(key.startsWith('ws2812b_')?'matrix':key),name,true);
    else d=art.accessory(key,name);
    const raw={};
    for (const no of Object.keys(def.contacts)) {
      const p=spec?.pins.find(p=>String(p.number)===no);
      const anchor=p && ['single','breakout'].includes(spec.layout)?p.anchor??p.name:no;
      const point=d.pins[anchor] || (key==='heltec_wifi_lora_32_v4'?d.pins[p?.name]:undefined);
      if (point) raw[no]=[point.x,point.y];
    }
    // The shared Pi 5 port drawing has one landmark for both flex
    // connectors. Keep the two distinct in the contact picker.
    if (key==='raspberry_pi_5') { delete raw.display; delete raw.camera; }
    if (key==='pca9685') {
      for (let i=0;i<6;i++) {
        raw['L'+(i+1)]=[19,141+i*21];raw['R'+(i+1)]=[261,141+i*21];
        d.dot(261,141+i*21,6,'#efbc58');
      }
      raw.T1=[122,140];raw.T2=[158,140];
      for (let n=0;n<16;n++) for (const [i,k] of ['P','V','G'].entries()) raw['CH'+n+'.'+k]=[27+n*15,271+i*16];
    }
    if (key==='potentiometer') {
      const pot=require('../docs/lib/potentiometer.js');
      d=art.drawing(name);
      d.add(pot.generate({resistanceOhm:def.parameters.resistanceOhm.default,
        wiperPercent:def.parameters.wiperPercent.default}).visual.svg);
      Object.assign(raw,pot.pins);
      crop=[0,0,80,96];posts=range(3);
    }
    if (key==='ams1117') {
      // Right-angle header. From above the upright module presents its
      // narrow edge with the legend facing the lower half of the board.
      d=art.drawing(name);
      d.box(0,0,68,10,'#086283',2);
      d.box(9,-14,50,14,'#25282e',2);
      for (const [i,n] of range(3).entries()) {
        const x=14+i*20;
        d.box(x-10,10,20,20,'#202831',3);
        d.box(x-3,17,6,6,'#c4c9c6',1);
        raw[n]=[x,20];
        d.text(x,36,def.contacts[n].label,8,'#243342');
      }
      crop=[0,-14,68,42];posts=range(3);
    }
    if (key==='hc_sr04') {
      // The four right-angle pins enter a single strip with the PCB upright.
      d=art.drawing(name);
      d.box(0,0,358,16,'#155898',3,'#173143');
      for (const x of [25,208]) {
        d.box(x,12,125,94,'#9babb0',5,'#46585d');
        d.box(x+3,17,119,57,'#c8d2d3',4);
        d.box(x-3,93,131,13,'#6d7f86',3);
        d.box(x-3,95,131,4,'#e1e9ed',1);
      }
      d.box(139,0,80,18,'#212b35');
      for (const [i,n] of range(4).entries()) {
        raw[n]=[149+20*i,9];
        d.text(raw[n][0],28,def.contacts[n].label,8,'#243342');
      }
      crop=[0,0,358,106];posts=range(4);
    }
    let sx=1,sy=1,turn=0;
    if (dual[key]) {
      const [a,b,c,n]=dual[key], [x,y]=raw[a];
      const coords=def.contacts;
      const span=key==='raspberry_pi_pico2'?7:key==='buffer'?3:
        Math.round(Math.hypot(...coords[a].xyMm.map((v,i)=>v-coords[c].xyMm[i]))/2.54);
      posts=Object.keys(raw).filter(no=>key==='raspberry_pi_pico2'?+no<=40:key==='buffer'||coords[no].xyMm && !/^A\d/.test(no));
      if (posts.length!==2*n) throw Error('Wrong main row count '+id);
      sy=pitch*(n-1)/Math.abs(raw[b][1]-y);
      sx=pitch*span/Math.abs(raw[c][0]-x);
      turn=raw.usb?.[1]>220?1:3;
    } else if (single[key]) {
      posts=range(single[key]);
      const [x,y]=raw[1], dx=raw[2][0]-x,dy=raw[2][1]-y;
      sx=sy=pitch/Math.hypot(dx,dy);
      turn=dy?1:0;
    } else if (!basics.has(id) && !def.header && !posts.length) {
      sx=sy=kind==='servo'?.51:kind==='max7219_8x8'?.83:spec?.layout==='paired'?1:.69;
    }
    crop??=[0,0,280,440];
    const [x,y,x2,y2]=crop,w=round((x2-x)*sx),h=round((y2-y)*sy);
    const pins=Object.fromEntries(Object.entries(raw).map(([id,[u,v]])=>[id,[round((u-x)*sx),round((v-y)*sy)]]));
    for (const no of posts) {
      const pair=pins[no];
      if (!pair || pair.some((value,j)=>Math.abs((value-pins[posts[0]][j])/pitch-Math.round((value-pins[posts[0]][j])/pitch))>.001))
        throw Error('Off-pitch footprint '+id+' / '+no);
    }
    // Check distances independently from the pitch used by the artwork.
    // A row that only looks straight is insufficient for insertion.
    for (const a of posts) for (const b of posts) {
      const first=def.contacts[a].xyMm,last=def.contacts[b].xyMm;
      if (!first || !last) continue;
      const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);
      if (Math.abs(distance(first,last)/2.54-distance(pins[a],pins[b])/pitch)>.001)
        throw Error('Contact spacing disagrees with catalog '+id+' / '+a+' / '+b);
    }
    parts[id]={w,h,turn,pins,posts,svg:'<g transform="scale('+sx+' '+sy+') translate('+(-x)+' '+(-y)+')">'+d.svg+'</g>'};
  }
  return '// Generated by tools/breadboard_parts.cjs from the shared wiring drawings.\nconst DeckFootprints = '+JSON.stringify(parts,null,0)+';\n';
}
module.exports=build;
