'use strict';

// Original component drawings. Each uses a 280 × 440 workspace, viewed from
// the component side unless marked. A named contact is also a wire anchor.
const WiringArt = (() => {
  const green='#137555', blue='#135da4', pcb='#20364e', black='#202731', gold='#efbc58',
    silver='#c3ced4', white='#fff', hole='#142335', red='#dc3c42';
  const esc = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  function drawing(name) {
    let svg='';
    const pins = Object.create(null);
    const add = s=>{svg+=s};
    const box = (x,y,w,h,fill,r=2,stroke='none')=>add(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`);
    const dot = (x,y,r,fill,stroke='none',sw=1)=>add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`);
    const line = (x,y,u,v,c,w=2)=>add(`<path d="M${x} ${y}L${u} ${v}" stroke="${c}" stroke-width="${w}"/>`);
    const text = (x,y,label,size=13,c=white,align='middle')=>add(`<text x="${x}" y="${y+size*.34}" font-size="${size}" text-anchor="${align}" fill="${c}">${esc(label)}</text>`);
    const pin = (key,x,y,label=key)=>{ pins[key]={x,y,label}; };
    function pad(key,x,y,label=key,r=6) {
      dot(x,y,r,gold); dot(x,y,r*.58,hole);
      if (key) pin(key,x,y,label);
    }
    function header(labels,x,y,step=25,side=1) {
      labels.forEach((s,i)=>{
        const v=y+i*step;
        pad(s,x,v);
        text(x+side*12,v,s,Math.min(12,step*.68),white,side>0?'start':'end');
      });
    }
    function board(x,y,w,h,c=blue) {
      box(x,y+3,w,h,'#14283b',10);
      box(x,y,w,h,c,10,'#173143');
      box(x+4,y+4,w-8,h-8,'none',7,'#ffffff3b');
    }
    function chip(x,y,w,h,n=5,label='') {
      for(let i=0;i<n;i++) box(x-6,y+(i+.5)*h/n-2,w+12,4,silver,1);
      box(x,y,w,h,black,3,'#101722');
      dot(x+6,y+6,2.4,'#59616a');
      if(label) text(x+w/2,y+h/2,label,11,'#c7cdd5');
    }
    function cap(x,y,body='#c3a17c') {
      box(x-10,y-4,20,8,silver,1); box(x-6,y-4,12,8,body,1);
    }
    function socket(x,y,w,h) {
      box(x,y,w,h,silver,3,'#596976');
      box(x+3,y+1,w-6,h-2,'#e1e7eb',1);
      for(const f of [.28,.72]) box(x+w*f-3,y+h*.32,6,h*.32,'#75838d',1);
    }
    function terminal(x,y,key,label=key) {
      box(x-17,y-18,34,36,'#2daa74',3,'#0a603e');
      dot(x,y,11,silver,'#0f553e',2);line(x-6,y+6,x+6,y-6,'#52636d',3);
      pin(key,x,y,label);
    }
    function holeAt(x,y) {dot(x,y,10,'#f8fafc',gold,3)}
    return {name,pins,add,box,dot,line,text,pin,pad,header,board,chip,cap,socket,terminal,holeAt,get svg(){return svg}};
  }

  function controller(h) {
    const d=drawing(h.name);
    const {board,box,chip,cap,holeAt,socket,pin,pad,text,dot,line,add}=d;
    if(h.heltec) {
      // OLED side, USB at the bottom. J3 and J2 are numbered bottom to top.
      add('<path d="M37 39H66L98 8H182L214 39H243V416L228 431H52L37 416Z" fill="#22232a" stroke="#11141a" stroke-width="2"/>');
      box(125,10,30,26,'#eee8d7');
      dot(140,23,9,'#e7b246','#ad8035',2);dot(140,23,4,'#fffada');
      [15,16,17,18].forEach((n,i)=>{
        const x=[92,111,169,188][i];
        pad('GPIO'+n,x,29,String(n),5);text(x,45,n,10);
      });
      box(82,53,116,272,'#36373e',12,'#666977');
      for (const x of [95,185]) for(const y of [66,312]) {
        dot(x,y,9,black,'#878794');line(x-4,y,x+4,y,'#777');line(x,y-4,x,y+4,'#777');
      }
      box(93,92,92,190,'#08101c',2);
      add('<g transform="translate(139 187) rotate(-90)">');
      text(0,-12,'HELTEC',30,'#47efff');text(0,15,'WiFi LoRa 32 V4',16,'#47efff');
      add('</g>');
      chip(92,337,21,32,3);chip(166,335,20,19,3);
      cap(175,365,'#ffb432');cap(175,375,white);
      box(125,343,29,21,white);text(140,353,'V4',13,black);
      socket(111,383,58,53);pin('usb',140,423,'USB-C');
      for(const x of [93,187]) {
        box(x-12,392,24,27,'#f3edc6',4);
        dot(x,405,9,'#ffdf95','#a79c6f');
        text(x,384,x===93?'PRG':'RST',10);
      }
      const rows=['GND 3V3 3V3 37 46 45 42 41 40 39 38 1 2 3 4 5 6 7',
        'GND 5V Ve Ve 44 43 RST 0 36 35 34 33 47 48 26 21 20 19'];
      rows.forEach((row,side)=>{
        const x=side?232:48;
        text(x,28,side?'J2':'J3',12,pcb);
        row.split(' ').forEach((label,i)=>{
          const y=402-i*20.6, key=/^\d+$/.test(label)?'GPIO'+label:label;
          if(!i) box(x-7,y-7,14,14,gold,1);
          pad('',x,y);
          text(x+(side?-10:10),y,label,10,white,side?'end':'start');
          const ref=(side?'J2':'J3')+'.'+(i+1);
          pin(ref,x,y,key);
          if (!d.pins[key]) d.pins[key]=d.pins[ref];
          if (!side) d.pins[ref].across=10.3;
        });
      });
      // Use J2 ground for the shorter path to an external module.
      d.pins.GND=d.pins['J2.1'];
      return d;
    }
    if(h.bare) {
      board(16,18,248,386,black);
      add(`<path d="M56 123 V40 H76 V93 H96 V40 H116 V93 H136 V40 H156 V93 H176 V40 H235 M56 108 H180" fill="none" stroke="${gold}" stroke-width="9"/>`);
      cap(223,108,'#b5e3fc');
      box(78,123,124,236,silver,6);
      box(82,126,116,227,'#ece8d9',5);
      text(140,173,'WiFi',22,'#716857');
      text(140,236,'ESP-12E',20,'#716857');
      text(140,268,'ESP8266MOD',13,'#716857');
      const rows=[['RST','ADC','EN','GPIO16',h.a,h.b,h.c,h.v],
        ['TXD','RXD',h.scl,h.sda,'GPIO0','GPIO2','GPIO15',h.g]];
      rows.forEach((row,side)=>row.forEach((k,i)=>{
        const x=side?253:27,y=140+i*30;
        pad(k,x,y,k,9);
        text(side?223:57,y,k.replace('GPIO',''),13);
        // Route left leads between pads. Keep the opposite ground lead clear of VCC.
        if(!side) d.pins[k].across=15;
        if(k===h.g) d.pins[k].across=1;
      }));
      ['CS0','MISO','9','10','MOSI','CLK'].forEach((k,i)=>{
        const x=50+i*36;
        pad(k,x,395,k,8);
        text(x,375,k,11);
      });
      text(140,428,'Flash pads · leave free',14,pcb);
      return d;
    }
    if(h.pi) {
      // Pi turned clockwise. Pin 1 is on the inner row, at the top.
      const zero=h.usbOTG, five=h.name==='Pi 5', old=h.hdmi==='HDMI';
      const x=zero?68:9, w=zero?144:260, right=x+w;
      board(x,10,w,420,green);
      for (const u of [x+17,right-17]) for (const y of [28,zero?411:321]) holeAt(u,y);
      const pitch=zero?17.6:13.6;
      box(right-31,39,29,20*pitch+2,black);
      for(let n=1;n<=40;n++){
        const u=right-(n%2?23:9), y=47+Math.floor((n-1)/2)*pitch;
        pad(n,u,y,n,5.1);
        if(!zero) box(u-2.8,y-2.8,5.6,5.6,gold,0);
      }
      text(right-42,47,'1',12);
      text(right-42,47+19*pitch,'39',11);
      chip(x+39,131,zero?51:76,65,8,zero?'RP3':'BCM');
      if(!zero){
        chip(146,139,58,50,6);chip(138,262,42,45);
        socket(176,58,47,51);
        for(let i=0;i<3;i++) socket(18+i*86,350,73,84);
        pin('host',five||old?226:55,428,'USB-A');
        box(92,14,92,16,black); box(98,18,80,7,silver);
        if(five) {
          for(const y of [208,258]) {box(16,y,93,13,black);box(20,y+4,85,6,silver)}
          pin('camera',60,264,h.camera);pin('display',60,214,h.display);
        } else {
          pin('display',139,22,'DSI');
          box(16,217,101,15,black);box(20,221,93,6,silver);pin('camera',61,224,'CSI');
        }
        for(let i=0;i<5;i++){cap(67,69+i*12);cap(192,202+i*11,black)}
        if(!old)socket(5,150,29,32);
        text(100,311,h.name,18);
      } else {
        socket(101,12,69,53);socket(68,265,30,40);pin('host',78,285,'USB · OTG');
        box(94,408,90,22,black);pin('camera',140,419,'CSI');
        for(let i=0;i<6;i++)cap(153,246+i*17);
        text(139,214,'ZERO 2 W',12);
      }
      const usbY=zero?350:60, hdmiY=zero?90:old?168:121;
      socket(x-4,usbY-17,30,34);pin('usb',x+5,usbY,zero?'PWR IN':h.usb);
      socket(x-4,hdmiY-17,old?50:30,old?59:34);pin('hdmi',x+6,hdmiY,h.hdmi.split(' ·')[0]);
      for(const key of [h.g,h.v,h.five,h.a,h.b,h.c,h.d,h.sda,h.scl,h.tx,h.rx,'GPIO10 · pin 19','GPIO11 · pin 23']){
        const n=key.split('pin ')[1];
        d.pins[key]={...d.pins[n],label:key.replace(' · pin ',' · #'),inner:n%2===1};
      }
      return d;
    }
    const pico=h.name==='Pico 2', esp=h.name==='ESP32-S3';
    const rows = h.lolin ? [
      'A0 G VU S3 S2 S1 SC S0 SK G 3V EN RST G VIN',
      'D0 D1 D2 D3 D4 3V G D5 D6 D7 D8 RX TX G 3V'
    ] : h.nano ? [
      'D13 3V3 REF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN',
      'D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND RST RX0 TX1'
    ] : pico ? [
      'GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15',
      'VBUS VSYS GND EN 3V3 VREF GP28 AGND GP27 GP26 RUN GP22 GND GP21 GP20 GP19 GP18 GND GP17 GP16'
    ] : esp ? [
      '3V3 3V3 RST 4 5 6 7 15 16 17 18 8 3 46 9 10 11 12 13 14 5V G',
      'G TX RX 1 2 42 41 40 39 38 37 36 35 0 45 48 47 21 20 19 G G'
    ] : ['RST A0 D0 D5 D6 D7 D8 3V3','TX RX D1 D2 D3 D4 GND 5V'];
    const y0=h.lolin?89:h.nano?55:pico?42:esp?40:135, dy=h.lolin?18:h.nano?24:pico?19:esp?16:27;
    if(h.lolin) {
      board(26,7,228,416,black);
      for(const x of [46,234]) for(const y of [33,397]) holeAt(x,y);
      box(81,11,118,169,'#142837');
      for(let i=0;i<5;i++) {
        const x=90+20*i;
        line(x,52,x,18,gold,3);line(x,18,x+10,18,gold,3);
        line(x+10,18,x+10,40,gold,3);line(x+10,40,x+20,40,gold,3);
      }
      for(let i=0;i<8;i++) for(const x of [78,194]) box(x,68+i*14,8,7,silver);
      box(88,56,104,116,silver,5);
      text(140,106,'ESP-12F',16,pcb);text(140,127,'ESP8266',13,pcb);
      text(140,198,'LoLin V3',14);
      chip(89,224,53,75,8,'CH340G');
      chip(162,233,29,53,3);
      box(82,315,68,26,silver,13);
      for(const y of [312,327,342])cap(177,y);
      for(const x of [84,196]) {
        box(x-17,378,34,32,silver);dot(x,394,11,black);
        text(x,365,x===84?'RST':'FLASH',11);
      }
      socket(113,387,54,44);pin('usb',140,423,h.usb);
    } else if(h.nano) {
      board(53,19,174,408,'#007d84');
      for (const x of [68,212]) for (const y of [31,415]) dot(x,y,8,white,pcb);
      socket(103,3,74,80);pin('usb',140,12,h.usb);
      for (let i=0;i<4;i++) {
        cap(106+i*23,108,black);
        box(100+i*23,121,12,17,i===3?'#a7d863':'#ffb946');
      }
      text(140,159,'NANO',14);
      chip(113,200,54,54,8,'328P');
      box(114,299,52,40,silver);dot(140,319,14,black);
      box(105,367,70,44,black);
      for(const x of [118,140,162]) for(const y of [378,400]) box(x-4,y-4,8,8,gold,0);
    } else {
      board(36,pico?28:esp?4:74,208,pico?390:esp?422:287,pico?green:esp?black:blue);
    }
    if(pico) {
      socket(114,12,52,48);pin('usb',140,23,h.usb);
      chip(109,186,62,64,7,'RP2350');chip(120,284,40,44);
      box(117,86,46,38,silver);dot(140,105,14,black);
      text(140,154,'PICO 2');for(let i=0;i<4;i++)cap(133,349+i*12);
    } else if(h.lite) {
      add(`<path d="M81 120V85H116V105H136V85H156V105H176V85H196V116 M97 85V120"
        fill="none" stroke="${gold}" stroke-width="5"/>`);
      add('<g transform="rotate(45 130 188)">');
      chip(102,160,56,56,8);
      add('</g>');
      text(130,182,'ESP',11);text(130,195,'8285',11);
      box(172,142,24,16,silver,4);
      for (const y of [145,157,169]) cap(92,y);
      chip(126,242,76,34,4,'CH340');
      chip(83,243,21,31,3);
      text(102,298,'Lite',14);text(102,316,'1 MB',12);
      box(39,333,23,24,white);box(32,338,9,13,black);
      box(124,306,67,52,silver,3);
      for (const x of [133,175]) box(x,323,6,12,pcb,1);
      add(`<path d="M124 348h67l-7 11h-53Z" fill="${black}" stroke="${silver}" stroke-width="3"/>`);
      pin('usb',157,353,h.usb);
      text(157,387,'Micro-B',14,pcb);
    } else if(!h.nano && !h.lolin) {
      const t=esp?19:81;
      for(let j=0;j<4;j++) {
        const u=101+j*20;
        line(u,t+26,u,t,gold,3);line(u,t,u+10,t,gold,3);line(u+10,t,u+10,t+26,gold,3);line(u+10,t+26,u+20,t+26,gold,3);
      }
      box(96,t+33,88,96,silver,4);text(140,t+80,esp?'ESP32-S3':'ESP8266',13,pcb);
      for(let j=0;j<4;j++)cap(137,t+146+j*13);
      if(esp){chip(121,271,38,44);socket(158,397,46,37);text(112,381,'UART',12)}
      socket(esp?86:112,esp?397:341,esp?46:56,esp?37:30);
      pin('usb',esp?109:140,esp?423:362,esp?'UART USB':h.usb);
    }
    rows.forEach((row,side)=>row.split(' ').forEach((label,i)=>{
      const x=h.lolin?(side?242:38):h.nano?(side?212:68):(side?231:49), y=y0+i*dy;
      const n=side?40-i:i+1;
      pad('',x,y);text(x+(side?-11:11),y,label,11,white,side?'end':'start');
      for(const key of [h.v,h.g,h.five,h.dcInput,h.sda,h.scl,h.a,h.b,h.c,h.d,h.tx,h.rx].filter(Boolean)){
        const match=pico ? key.endsWith('pin '+n) : key.split(' ')[0].replace('GPIO','')===label;
        if(!side && (h.lolin && (key===h.g || key===h.v) || h.nano && key===h.g)) continue;
        if(match && !d.pins[key]) {
          pin(key,x,y,key===h.g && esp?'GND':pico?key.replace(' · pin ',' · #'):key.replace(' · ','/'));
          if(!side) d.pins[key].across=dy/2;
        }
      }
    }));
    return d;
  }


  function module(id,name) {
    const d=drawing(name);
    const {board,box,chip,cap,holeAt,socket,pin,pad,text,dot,line,header,terminal,add}=d;
    function fourHoles(x,y) {
      for(const u of [x,280-x]) for(const v of [y,440-y]) holeAt(u,v);
    }
    function horizontal(names,y,x,step,dy=-18) {
      names.forEach((s,i)=>{pad(s,x+i*step,y);text(x+i*step,y+dy,s,11)});
    }
    function screen(label) {
      box(28,78,224,284,black,10);
      if(id==='touch')return;
      box(38,88,204,264,'#102038',4,'#405369');
      text(140,195,label,20,'#83ecff');
      for(let i=0;i<5;i++) box(80,224+i*12,[120,80,105,66,93][i],4,'#4e8daf');
    }
    function powerSocket(y) {socket(113,y,54,34);pin('usb',140,y+12,'USB')}
    switch(id) {
    case 'hw069_tm1637':{
      text(151,30,'Back · header on the left',15,pcb);
      board(39,51,230,158,'#085587');
      for (const x of [54,254]) for (const y of [66,194]) holeAt(x,y);
      text(103,69,'HW-069',13);
      ['CLK','DIO','VCC','GND'].forEach((label,i)=>{
        const y=88+i*28;
        line(12,y,56,y,silver,5);
        dot(56,y,6,silver,pcb);
        text(81,y,label,13);
        pin(label,12,y);
      });
      for(let i=0;i<6;i++) for(const y of [97,165]) dot(111+i*13,y,4,silver);
      for(const x of [134,160]) for(const y of [123,138]) cap(x,y,y===123?black:undefined);
      chip(199,83,44,96,10);
      add('<g transform="rotate(90 221 131)">');
      text(221,131,'TM1637',14,silver);
      add('</g>');
      text(140,250,'Front · test pattern',15,pcb);
      board(14,270,230,132,'#085587');
      for(const x of [27,231]) for(const y of [283,389]) holeAt(x,y);
      for(let i=0;i<4;i++) line(233,312+i*16,271,312+i*16,silver,4);
      box(224,303,14,66,black);
      box(47,291,171,89,'#1c1c23',4);
      const segments=[[0,0,24,0],[27,3,27,24],[27,30,27,51],[0,54,24,54],
                      [-3,30,-3,51],[-3,3,-3,24],[0,27,24,27]];
      [0x3f,0x06,0x5b,0x3f].forEach((mask,i)=>{
        const x=60+i*38+(i>1?8:0);
        segments.forEach(([a,b,c,d],bit)=>line(x+a,308+b,x+c,308+d,mask&(1<<bit)?'#ff2834':'#54545a',5));
      });
      for (const y of [322,348]) dot(133,y,3.8,'#ff2834');
      break;
    }
    case 'hw104_pam8403':{
      board(8,107,264,226,green);
      for (const [x,pads] of [[24,['R−','R+',null,null,null,'L+','L−']],
          [256,['5V−','5V+',null,null,'R','G','L']]]) {
        pads.forEach((key,i)=>{
          if (!key) return;
          const y=124+i*32;
          box(x-10,y-10,20,20,silver,1);
          dot(x,y,6,hole); pin(key,x,y);
          text(x===24?40:240,y,key,14,white,x===24?'start':'end');
        });
      }
      text(34,220,'OUT',13);
      for (const sign of [-1,1]) {
        for (const x of [84,140]) {
          cap(x,220+sign*94);
          cap(x,220+sign*65,x===140?black:undefined);
        }
        cap(195,220+sign*76);
      }
      for (let i=0;i<8;i++) box(74+i*16,182,6,76,silver,1);
      box(68,195,130,50,black,4);
      dot(78,236,3,'#59616a');
      text(133,220,'PAM8403',16,silver);
      add('<g transform="translate(212 220) rotate(-90)">');
      text(0,0,'HW-104',13); add('</g>');
      dot(242,220,6,silver);
      break;
    }
    case 'mp3_tf_16p':{
      board(8,88,264,264,green);
      text(140,106,'MP3-TF-16P',14);
      const rows = [
        ['VCC','RX','TX','DAC_R','DAC_L','SPK1','GND','SPK2'],
        ['BUSY','USB−','USB+','ADKEY2','ADKEY1','IO2','GND','IO1']
      ];
      rows.forEach((row,side)=>row.forEach((label,i)=>{
        const x=side?255:25, y=116+i*30, n=side?16-i:i+1;
        if(n===1) box(x-8,y-8,16,16,gold,1);
        pad(n,x,y,label+' · '+n);
        text(x+(side?-12:12),y,label,11,white,side?'end':'start');
      }));
      // Socket side, with the card slot at the bottom. Follow the page 3 drawing.
      for(let i=0;i<8;i++) box(97+i*11,126,6,16,gold);
      box(82,137,113,193,black,4);
      box(82,135,113,181,silver,4,pcb);
      box(87,140,103,170,'#d8e1e6',2);
      for(const x of [98,179]){
        box(x-4,151,8,13,pcb);
        box(x-5,190,10,57,black,3);
        box(x-3,187,6,55,silver);
        box(x-4,285,8,13,pcb);
      }
      text(138,215,'microSD',14,pcb);
      box(91,317,95,10,hole,2);
      text(138,340,'CARD SLOT',11);
      text(140,384,'Socket side · pin 1 at top left',14,pcb);
      break;
    }
    case 'hc_sr501':{
      // Rear view. The two trimmers face up and the lens faces away.
      board(8,109,264,198,'#14784b');
      for (const x of [26,254]) {
        holeAt(x,208);
        for(const y of [134,282]) {
          dot(x,y,16,black);
          dot(x,y,12,silver);
          line(x-7,y-7,x+7,y+7,pcb);
          line(x+7,y-7,x-7,y+7,pcb);
        }
      }
      for(const [x,caption] of [[87,'Delay'],[157,'Sensitivity']]) {
        text(x,88,caption,13,pcb);
        box(x-26,114,52,48,'#edeae1',5);
        dot(x,138,21,'#fa9023','#874515',2);
        line(x-12,138,x+12,138,'#914215',5);
        line(x,126,x,150,'#914215',5);
      }
      text(216,88,'Mode',13,pcb);
      box(206,114,20,59,black);
      box(205,114,22,39,'#ffcb42',3);
      for(const y of [124,143,162]) dot(216,y,4,gold,pcb);
      text(195,124,'H');text(195,162,'L');
      chip(173,178,34,78,8);
      for (let i=0;i<5;i++) for(const x of [60,89,118,146]) cap(x,178+15*i,i%3?black:undefined);
      text(100,256,'HC-SR501',14);
      box(80,281,120,23,black);
      horizontal(['VCC','OUT','GND'],293,99,41,-21);
      text(140,365,'Rear view · lens facing away',14,pcb);
      break;
    }
    case 'sound_lm393':{
      board(58,70,164,260,'#174982');
      box(97,10,86,52,silver,8,pcb);
      box(105,12,17,46,'#e1e6e9',5);
      box(97,55,86,12,'#82939c',5,pcb);
      box(102,58,76,7,'#184838',4);
      text(140,34,'MIC',14,pcb);
      for (const x of [128,152]) {
        line(x,61,x,85,silver,5);
        dot(x,85,5,silver,pcb);
      }
      for (const [x,y] of [[85,86],[194,86],[85,109],[140,109],[194,109],
                            [85,132],[140,132],[85,155],[85,236],[194,236]]) {
        box(x-17,y-8,34,16,'none',2,white);
        cap(x,y,y===155||y===109&&x!==85?undefined:black);
      }
      chip(72,175,54,38,4,'LM393');
      box(145,156,64,65,'#287cea',5,pcb);
      dot(177,188,23,'#1461b8',pcb);
      dot(177,188,15,silver,pcb,2);
      line(167,188,187,188,pcb,4);line(177,178,177,198,pcb,4);
      holeAt(140,261);
      for (const [x,c,label] of [[74,'#36d581','TRIG'],[206,red,'PWR']]){
        box(x-7,254,14,24,white);
        box(x-6,261,12,10,c);
        text(x,287,label,10);
      }
      ['OUT','GND','VCC'].forEach((label,i)=>{
        const x=103+i*37;
        text(x,299,label,13);
        box(x-17,310,34,22,black);
        box(x-3,318,6,47,silver);
        pin(label,x,365);
      });
      break;
    }
    case 'grove_piezo_vibration':{
      // J2 faces up. The white lead ends at the cable and is never wired.
      const mask='#105477';
      board(113,81,138,264,mask);
      for (const x of [113,251]) {
        dot(x,146,14,mask);holeAt(x,146);
        dot(x,278,17,'#f8fafc');
      }
      dot(182,345,14,mask);holeAt(182,345);
      chip(162,161,40,35,4,'U2');
      chip(162,238,40,35,4,'U1');
      for (const x of [144,170,196,222]) cap(x,215,x===144?undefined:black);
      box(213,164,29,29,white);
      dot(227,178,11,silver,pcb);line(220,178,234,178,pcb,3);line(227,171,227,185,pcb,3);
      text(227,201,'R6',11);
      box(137,90,90,37,white,3);text(239,109,'J2',11);
      const leads=[['OUT','#e5af00'],['NC',white],['VCC',red],['GND',black]];
      for (const [i,[key,color]] of leads.entries()) {
        const x=149+i*22, y=111-i*29;
        const path='M'+x+' 122V'+(y+8)+'q0 -8 -8 -8H30';
        for(const [c,w] of [[pcb,7],[color,4]]) add(`<path d="${path}" fill="none" stroke="${c}" stroke-width="${w}"/>`);
        dot(30,y,6,color,pcb,2);pin(key,30,y);
        text(69,y-12,key==='NC'?'NC · open':key,12,pcb);
      }
      box(158,296,48,34,white,3);text(141,312,'J1');
      for (const x of [173,191]) {
        dot(x,311,5,silver,pcb);
        line(x,311,x,372,pcb,4);
      }
      box(153,369,58,65,'#d0e7f2',3,pcb);
      box(160,375,44,52,silver,2);
      text(95,393,'Piezo film',14,pcb);
      text(95,412,'LDT0-028',12,pcb);
      break;
    }
    case 'ads1115':
      // Component side rotated clockwise so the pad row faces the wires.
      board(26,35,228,370,'#074568');
      for(const y of [66,374]) dot(222,y,19,'#f8fafc',white,3);
      for(let i=0;i<10;i++) {
        const y=67+34*i;
        line(47,y,i<6?163:134,y,'#166a87',3);
        if(i<6) {
          box(136,y-12,44,24,'none',2,white);
          box(141,y-8,34,16,silver);
          box(148,y-8,20,16,i<2?'#485360':black);
          if(i>=2) text(158,y,'103',9);
        }
      }
      header(['VDD','GND','SCL','SDA','ADDR','ALRT','A0','A1','A2','A3'],47,67,34);
      for(const [x,y] of [[115,84],[189,315]]) {
        box(x-11,y-22,22,44,'none',2,white);
        box(x-8,y-17,16,34,silver);
        box(x-8,y-10,16,20,'#baa07d');
      }
      add('<g transform="translate(219 220) rotate(90)">');
      text(0,-5,'16BIT I2C ADC+PGA',14);
      text(-27,16,'ADS1115',17);
      add('</g><g transform="translate(144 315) rotate(90)">');
      chip(-21,-21,42,42,5,'1115');
      add('</g>');
      text(140,426,'Component side · ALRT open',14,pcb);
      break;
    case 'gy271_qmc5883l':
      board(10,98,260,244,'#092f88');
      header(['VCC','GND','SCL','SDA','DRDY'],33,126,47);
      chip(120,111,30,51,3);
      chip(96,225,32,31,3);
      cap(92,136);cap(127,187,black);cap(182,187);
      for (const y of [216,262]) cap(86,y,black);
      for (const x of [115,173,228]) cap(x,315,x===115?black:undefined);
      box(178,111,78,33,silver);
      box(187,110,60,35,'#ffa012');
      chip(153,219,57,56,3);
      text(182,239,'QMC',12);text(182,255,'5883L',12);
      box(234,221,17,51,silver);box(234,230,17,33,'#c39c73');
      dot(222,171,4,white);
      line(222,171,254,171,white);line(248,166,254,171,white);line(248,176,254,171,white);
      line(222,171,222,204,white);line(217,198,222,204,white);line(227,198,222,204,white);
      text(211,162,'Z');text(254,157,'Y');text(239,201,'X');
      text(140,365,'Component side · DRDY open',14,pcb);
      break;
    case 'bmp180_gy68':
      board(14,80,252,280,'#064572');
      box(20,86,240,49,'none',2,white);
      horizontal(['VCC','GND','SCL','SDA','3.3'],110,46,47,44);
      for (const x of [56,224]) dot(x,314,32,'#f8fafc',silver,3);
      for (const x of [39,147,178,209,240]) {
        box(x-14,171,28,58,'none',1,white);
        box(x-9,177,18,46,silver);
        box(x-9,187,18,26,x>190?black:'#c39c73');
      }
      chip(74,173,32,55,3);
      for (const [i,ref] of ['C2','C3','R2','R1'].entries()) text(147+31*i,242,ref,12);
      box(99,274,82,80,'none',2,white);
      box(106,279,68,70,'#e3ddd1',9);
      box(111,284,58,60,'#817771',7);
      text(140,305,'BMP',13);
      text(135,322,'180',13);
      dot(158,327,5,hole);
      text(140,386,'Component side · VCC open',14,pcb);
      break;
    case 'bh1750_gy302':
      board(11,126,258,188);
      box(23,142,16,16,gold,1);
      header(['VCC','GND','SCL','SDA','ADDR'],31,150,35);
      for (const y of [157,283]) dot(238,y,20,'#f8fafc',gold,4);
      text(155,146,'GY-302',16);
      text(155,294,'BH1750',16);
      for (const y of [178,262]) {cap(116,y);cap(161,y,black)}
      cap(234,220,black);
      box(101,205,12,6,silver);box(101,229,12,6,silver);box(121,217,12,6,silver);
      box(107,200,19,40,black);
      for (const x of [147,161,175]) box(x-3,204,6,32,silver,1);
      box(139,208,44,24,black);
      box(141,210,40,20,'#96c9d2');
      box(148,212,26,16,pcb);
      for (let i=0;i<4;i++) box(150+i*6,215,4,10,'#96c9d2',0);
      dot(144,214,1.8,gold);
      text(140,342,'Component side · ADDR open',14,pcb);
      break;
    case 'mpu6050_gy521_compact':{
      // Rotate the component face a quarter turn so the header faces the host.
      board(26,70,228,300,'#103c74');
      header(['VCC','GND','SCL','SDA','XDA','XCL','AD0','INT'],41,87,38);
      for (const y of [107,333]) holeAt(216,y);
      for (let i=0;i<6;i++) box(119+i*10,184,5,72,silver,1);
      chip(114,190,60,60,6,'MPU');
      text(144,234,'6050',11,silver);
      for (const y of [144,165,277,298]) {
        cap(112,y,y===277?'#b8a376':black);
        cap(172,y,y===298?black:undefined);
      }
      cap(112,322,'#cdff93');
      chip(111,78,26,38,3);cap(166,99);
      box(203,187,23,66,silver);box(202,194,25,52,black);
      add('<g transform="translate(239 220) rotate(-90)">');
      text(0,0,'GY-521',16);add('</g>');
      add('<path d="M118 343h36m-7 -7l7 7 -7 7 M175 348v-32m-7 7l7 -7 7 7" fill="none" stroke="white" stroke-width="3"/>');
      text(162,354,'X',12);text(188,312,'Y',12);
      break;
    }
    case 'mpu6050_gy521':
      board(24,88,232,264);header(['VCC','GND','SCL','SDA','XDA','XCL','AD0','INT'],40,115,30);
      for(const y of [114,326]) holeAt(230,y);
      text(147,114,'GY-521',17);chip(112,176,77,80,6,'MPU6050');
      for(let i=0;i<5;i++)cap(216,169+15*i,i===3?black:undefined);
      for(let i=0;i<3;i++)cap(105+26*i,275,black);
      chip(102,136,35,25,3);cap(175,147,'#9ceb57');
      line(155,319,155,289,white);line(155,319,184,319,white);
      text(198,319,'X');text(142,293,'Y');dot(155,319,4,white);
      break;
    case 'vl53l0x':
      board(10,156,260,128,'#603c95');holeAt(29,214);holeAt(251,214);
      horizontal(['VIN','GND','SCL','SDA','GPIO1','XSHUT'],267,50,36);
      box(102,178,76,37,black);dot(117,196,9,'#522049');dot(160,196,11,'#3f4054');
      for(const x of [70,207]) {cap(x,189);cap(x,206,black)}
      text(140,233,'VL53L0X');break;
    case 'grove_lcd_16x2_white_blue':{
      board(10,79,260,130,'#095a9e');
      for (const x of [18,262]) for (const y of [87,201]) dot(x,y,4.2,white,gold,2);
      box(27,94,226,76,'#141b24',4);
      box(35,104,210,56,'#153fc0',2);
      for (const [i,s] of ['DECK2000','GROVE LCD 16x2'].entries()) {
        for(let j=0;j<16;j++) box(44+j*12,111+i*23,10,19,'#244cc3',0);
        text(140,120+i*23,s,15);
      }
      text(180,188,'Grove · 16×2 LCD',13);
      text(56,188,'J1',11);
      box(68,177,49,32,white,3);
      box(73,186,39,19,silver);
      const leads=[['GND','black',black],['VCC','red',red],['SDA','white',white],['SCL','yellow','#e5af00']];
      leads.forEach(([key,color,fill],i)=>{
        const x=77+10*i,y=245+39*i;
        const path='M'+x+' 198V'+(y-10)+'q0 10 -10 10H32';
        for (const [c,w] of [[pcb,7],[fill,4]]) add(`<path d="${path}" fill="none" stroke="${c}" stroke-width="${w}"/>`);
        dot(32,y,7,fill,pcb,2);pin(key,32,y);
        text(130,y,key+' · '+color,14,pcb,'start');
      });
      text(140,406,'J1 · Grove I²C cable',14,pcb);
      break;
    }
    case 'max7219_8x8':
      board(26,139,248,162,green);
      for (const y of [151,289]) dot(49,y,7,'#f8fafc',gold,2);
      ['VCC','GND','DIN','CS','CLK'].forEach((key,i)=>{
        const y=170+25*i;
        line(6,y,36,y,silver,4);pin(key,7,y);
        box(21,y-9,13,18,black);
        text(38,y,key,11,white,'start');
      });
      chip(74,146,32,148,12);
      add('<text transform="translate(95 220) rotate(-90)" fill="#ddd" font-size="13">MAX7219</text>');
      box(117,142,154,156,'#edead9',4);
      box(117,142,154,152,black,4);
      for(let y=0;y<8;y++) for(let x=0;x<8;x++)
        dot(131+18*x,155+18*y,6.6,x===y || x+y===7 ? red : '#eee9d9');
      text(140,327,'Input side · DIN',15,pcb);
      text(140,351,'Test pattern · X',13,pcb);
      break;
    case 'st7789_130':
      board(6,42,268,376,'#086089');
      fourHoles(29,66);
      box(48,50,16,16,gold,1);
      horizontal(['GND','VCC','SCL','SDA','RES','DC','BLK'],58,56,28,21);
      box(11,89,258,269,silver,4);
      box(14,92,252,263,black,3);
      ['#f32f4a','#19cc7a','#1973ef'].forEach((c,i)=>box(26+i*76,102,76,228,c,0));
      text(140,342,'ST7789',15);
      text(140,394,'IPS 240 × 240',16);
      break;
    case 'ssd1306_096':
      board(9,73,262,294,'#17386a');fourHoles(25,91);
      horizontal(['GND','VCC','SCL','SDA'],89,71,46,19);
      box(17,130,246,177,black,4);box(23,146,234,137,'#09162a');
      text(140,207,'128 × 64',26,'#85efff');text(140,242,'SSD1306',15,'#85efff');
      box(83,307,114,42,'#ab5e16');for(let i=0;i<15;i++)box(88+i*7,308,3,33,gold);
      break;
    case 'ina219':
      board(8,104,264,232,pcb);fourHoles(26,122);
      terminal(122,126,'VIN−');terminal(158,126,'VIN+');
      text(80,130,'−',22);text(200,130,'+',22);
      box(96,164,88,35,silver);box(105,164,70,35,black);text(140,181,'R100');
      chip(112,217,56,47,4,'219');cap(83,227);cap(83,245);
      for(const x of [8,236]) socket(x,188,36,64);
      horizontal(['VCC','GND','SCL','SDA'],317,50,36);
      for (const [x,s] of [[194,'VIN−'],[230,'VIN+']]){pad('',x,317);text(x,299,s,11)}
      break;
    case 'hc_sr04':
      board(4,137,272,166);fourHoles(17,150);
      for(const x of [76,204]){
        dot(x,204,54,silver,'#69839c',3);dot(x,204,46,black);
        for(let i=-5;i<=5;i++){
          const a=Math.sqrt(44**2-(i*8)**2);
          line(x+i*8,204-a,x+i*8,204+a,'#54606f',1);
          line(x-a,204+i*8,x+a,204+i*8,'#54606f',1);
        }
      }
      horizontal(['VCC','TRIG','ECHO','GND'],292,74,44);
      break;
    case 'drv8833':
      board(13,85,254,270,red);
      header(['EEP','OUT1','OUT2','OUT3','OUT4','ULT'],31,119,40);
      header(['IN4','IN3','GND','VCC','IN2','IN1'],249,119,40,-1);
      for (const p of Object.values(d.pins)) p.bank=20;
      chip(109,158,62,107,8,'8833');text(140,110,'DRV8833',16);
      for(let i=0;i<3;i++) cap(143,288+i*16);
      break;
    case 'l9110s':
      board(9,92,262,256);fourHoles(32,163);
      horizontal(['A-1B','A-1A','VCC','GND','B-1B','B-1A'],111,40,40,20);
      for(const x of [65,215])chip(x-28,198,56,53,4,'9110');
      for(let i=0;i<4;i++){cap(139,165+i*19);terminal([47,83,197,233][i],324,'AB'[i>>1]+(i%2+1))}
      text(65,285,'A');text(215,285,'B');break;
    case 'pca9685':
      board(6,119,268,202,'#523c89');
      terminal(122,140,'s+','V+');terminal(158,140,'s−','GND');
      text(92,141,'+');text(187,141,'−');
      header(['GND','OE','SCL','SDA','VCC','V+'],19,141,21);
      chip(112,179,56,58,8,'9685');dot(219,180,25,silver,black,4);
      for(let i=0;i<16;i++)for(let j=0;j<3;j++){
        const x=27+i*15,y=271+j*16;
        box(x-7,y-7,14,14,[gold,red,black][j],1);dot(x,y,3,'#fff0ac');
        if(!i)pin(['PWM','V+0','GND0'][j],x,y,['0 · PWM','0 · V+','0 · GND'][j]);
      }
      text(26,254,'0');text(250,254,'15');break;
    case 'kcd1':
      box(58,91,164,258,black,18);box(78,124,124,192,'#393e46',10);
      for(const [i,y] of [162,244].entries()){
        box(125,y,30,51,silver,4);dot(140,y+34,6,black);pin('tab'+i,140,y+34,'Tab '+(i+1));
      }
      text(140,108,'REAR');break;
    case 'tattu_450_2s':
      box(28,114,155,212,black,13);box(38,133,135,174,'#e6edf3',6);
      box(40,140,130,21,'#fd8422');box(40,167,130,8,'#fd8422');
      text(104,206,'2S LiPo',18,black);text(104,232,'450 mAh',14,black);
      text(104,260,'7.4 V',16,black);
      for(const [i,s] of ['+','−'].entries()){
        const y=179+i*69;
        line(182,y,236,y,i?black:red,6);box(222,y-13,42,26,'#ba2729');
        pad(s,249,y,'Pack '+s);text(205,y-18,s,16,black);
      }
      for(let i=0;i<3;i++)line(89+i*14,326,89+i*14,352,i?black:red,4);
      box(74,346,60,24,silver);text(104,388,'Balance · unused',12,black);break;
    case '433mhz_transmitter':case '433mhz_receiver':{
      const tx=id==='433mhz_transmitter';
      function coil(x,y,n,r){
        for(let i=0;i<n;i++) {
          const cx=x+6*i;
          add(`<ellipse cx="${cx}" cy="${y}" rx="5" ry="${r}" fill="none" stroke="#74361c" stroke-width="6"/>`);
          line(cx+1,y-r+2,cx+4,y+r-2,'#e78d43',4);
        }
      }
      if(tx){
        board(29,60,222,223,green);
        text(94,83,'FS1000A',17);
        pad('ANT',229,81);text(197,81,'ANT');
        dot(94,174,48,silver,pcb,3);dot(94,174,40,'#a4aeb9');
        text(94,174,'R433',18,black);
        coil(187,127,6,20);coil(169,185,9,25);
        for(const x of [65,98,131]) cap(x,112,black);
      }else{
        board(5,125,270,131,green);
        pad('ANT',21,238);text(29,218,'ANT',10);
        coil(44,231,5,11);
        for(const x of [35,74,113,152,191]) for(const y of [145,166])cap(x,y,y===145?black:undefined);
        chip(225,136,35,60,4,'358');
        chip(63,182,32,18,2);chip(107,201,23,24,2);
        dot(162,203,26,'#139d82',pcb,3);dot(162,203,16,'#a54720');
        line(158,191,166,215,black,4);
        for (const x of [208,244]) cap(x,214,black);
        text(140,90,'XY-MK-5V type',16,pcb);
      }
      const labels=tx?['DATA','VCC','GND']:['VCC','DATA','DATA','GND'];
      labels.forEach((s,i)=>{
        const x=tx?88+52*i:111+43*i, y=tx?260:246;
        text(x,y-20,s,12);
        box(x-14,y-7,28,30,black);box(x-3,y+10,6,63,silver);
        pin(!tx && i===2?'DATA2':s,x,y+72,s);
      });
      text(140,389,tx?'TX · DATA input':'RX · use one DATA pin',15,pcb);
      break;
    }
    case 'relay_5v_1ch':
      // Rotate the component side clockwise so the header faces the controller.
      board(7,150,266,140,'#06616b');
      box(14,183,26,74,black);
      header(['VCC','GND','IN'],27,195,25);
      for (const [y,c] of [[169,'#25cd71'],[271,red]]) {
        dot(27,y,11,c,white,1.5);dot(24,y-3,3,'#ffffffaa');
      }
      for (const y of [170,191,212]) cap(81,y,black);
      chip(72,226,18,22,2);cap(81,267,red);
      box(98,159,118,122,'#1c496d',5);
      box(99,159,115,117,'#307bae',5);
      text(157,188,'JQC3F-05VDC-C',12);
      text(157,221,'5 V DC',19);
      text(157,251,'Relay',14);
      for (const y of [178,220,262]) {
        box(222,y-21,45,42,'#155898',3,pcb);
        dot(244,y,14,silver,hole,3);line(237,y+7,251,y-7,pcb,4);
      }
      text(140,321,'Leave terminals empty',15,pcb);
      break;
    case 'd24v50f5':{
      board(26,86,228,268,green);
      for (const [x,y] of [[226,115],[54,324]]) dot(x,y,14,'#f8fafc',gold,9);
      for (let y=100;y<=176;y+=15) dot(39,y,2,hole);
      dot(186,103,6,gold);dot(44,285,6,gold);
      text(177,126,'Pololu',15);
      for (const x of [44,103]) box(x,98,20,76,silver);
      box(47,104,75,68,black,6);
      box(63,99,43,78,black,4);
      box(50,107,69,62,'#444a53',5);
      text(84,138,'1R8',21);
      for (const [x,y,w,h] of [[134,153,19,44],[161,155,15,28],[167,176,43,19],
                                [131,220,19,45],[104,289,45,17]]){
        box(x,y,w,h,silver);
        const dx=w>h?9:0,dy=w>h?0:8;
        box(x+dx,y+dy,w-2*dx,h-2*dy,'#d9aa7a');
      }
      for(const [x,y,band,value] of [[82,237,black,'47'],[201,257,blue,'330']]){
        box(x-11,y-51,22,102,silver);
        box(x-42,y-42,84,84,black,10);
        dot(x,y,41,silver,black,2);dot(x,y,37,'#edf0ef');
        const dy=band===blue?19:-19;
        add(`<path d="M${x-31} ${y+dy}a36 36 0 0 ${dy>0?0:1} 62 0Z" fill="${band}"/>`);
        text(x,y-dy*.28,value,20,band);
      }
      ['EN','VIN','GND in','GND out','VOUT'].forEach((label,i)=>{
        const x=99+33*i;
        if (label.startsWith('GND')) box(x-11,326,22,22,gold);
        pad(label,x,337,label,11);
        text(x,316,['EN','VIN','GND','GND','OUT'][i],11);
      });break;
    }
    case 'cutoff_2s':
      board(39,93,202,254,pcb);text(140,126,'2S cutoff',16);
      text(140,145,'+ fuse / switch',12);
      for(const [i,s] of ['+','−'].entries()){
        const y=195+i*84;
        pad('BAT'+s,64,y);pad('OUT'+s,216,y);
        text(86,y-20,'BAT'+s);text(193,y-20,'OUT'+s);
        line(76,y,203,y,i?silver:red,4);
        if(!i){box(106,y-10,63,20,gold);text(137,y,'FUSE',11,black);}
      }break;
    case 'usb_source_5v':
      board(28,142,225,156,pcb);
      pad('IN+',54,189);text(90,189,'IN+');
      pad('IN−',54,251);text(90,251,'IN−');
      socket(151,184,96,72);pin('usb',201,220,'USB-A');break;
    case 'lm2596':case 'mt3608':{
      const boost=id==='mt3608';
      board(5,137,270,166);
      for(const k of ['IN','OUT']){
        const x=(k==='IN')===boost?255:25;
        for(const [i,s] of ['+','−'].entries()){
          pad(k+s,x,157+i*126,(boost&&k==='IN'?'V':'')+k+s);text(x,178+i*85,k+s,11);
          if(x>140)d.pins[k+s].across=i?34:-34;
        }
      }
      box(90,149,102,36,'#3c9bdf');dot(110,166,10,gold);line(104,166,116,166,black);
      box(115,201,72,73,black,7);text(151,236,boost?'220':'330',18,silver);
      chip(66,206,26,32,3);for(const x of [50,230])dot(x,219,17,silver,black,3);
      break;
    }
    case 'tp4056_usb_c':
      board(38,62,204,316);powerSocket(49);chip(105,146,70,61,4,'4056');
      cap(81,112,'#fe5359');cap(203,112,'#74df99');chip(117,244,46,41,4);
      horizontal(['OUT−','B−','B+','OUT+'],356,65,50,-23);break;
    case 'usb_c_pd_trigger_dip':
      board(72,34,136,365,'#228265');
      socket(82,39,116,88);
      box(86,37,108,11,black,5);box(96,41,88,3,silver);
      text(140,106,'USB-C',14,black);pin('usb',140,44,'USB-C');
      box(78,141,124,128,'#ac1836',5);
      box(81,144,118,121,'#e9405b',5);
      text(98,204,'DIP',11);
      for (let i=0;i<3;i++) {
        const y=166+38*i;
        box(116,y-12,44,24,'#982039',4);
        box(135,y-10,20,20,'#fff6eb',5);
        text(179,y,i+1,15);
      }
      box(77,279,126,113,'#43bc8e',6,'#125840');
      for (const x of [109,171]) {
        box(x-5,287,10,19,'#155441',3);
        box(x-23,316,46,46,'#10664c',7);
        terminal(x,339,x===109?'+':'−',x===109?'OUT+':'OUT−');
        text(x,378,x===109?'OUT+':'OUT−',13,black);
      }
      text(140,420,'Example only · check polarity',13,black);
      break;
    case 'usb_c_pd_trigger':
      board(31,60,218,320,'#202a3a');powerSocket(48);
      chip(128,144,63,59,5,'238');terminal(122,352,'+');terminal(158,352,'−');
      text(108,317,'+');text(170,317,'−');
      [5,9,12,15,18,20].forEach((value,i)=>{
        box(179,219+i*15,36,13,blue);box(i===0?181:201,220+i*15,11,11,white);
        text(158,225+i*15,value+'V',11);
      });
      text(186,209,'ON',10);box(28,175,46,126,black);
      header(['GND','VIN','SDA','SCL'],41,191,30);
      text(155,108,'STEMMA QT',12);break;
    case 'usb_a_2_wire':
      box(55,145,192,132,black,18);box(80,170,142,82,silver,4);
      box(87,177,128,68,hole);box(92,211,118,27,'#525967');
      for(let i=0;i<4;i++)box(104+i*28,204,10,12,gold);
      pin('usb',150,207,'USB-A');
      for(let i=0;i<2;i++){line(55,188+i*40,15,188+i*40,i?black:red,8);pin(i?'−':'+',15,188+i*40,i?'Black':'Red')}
      break;
    case 'ov5647_wide':
      board(21,101,238,238,green);fourHoles(40,120);box(81,135,118,119,black,10);
      [61,48,36,22].forEach((r,i)=>dot(140,195,r,['#161a22','#353f50','#111d28','#1c324f'][i],'#6b7380'));
      dot(154,178,7,'#597594');box(54,292,172,40,black);box(62,304,156,22,silver);
      pin('CSI',140,322,'CSI · 15');break;
    case 'esp32_2432s028r':
      board(20,60,240,320,'#b0780f');fourHoles(36,78);
      box(104,115,101,105,silver);text(154,166,'ESP32',16,black);
      chip(121,274,53,55,6);powerSocket(355);
      box(25,125,49,135,black);header(['GND','GPIO22','GPIO27','3V3'],39,148,30);
      text(62,108,'CN1');text(140,243,'REAR');break;
    case 'touch':case 'lcd':
      screen(name);
      if(id==='touch'){
        box(50,179,174,128,green);box(64,196,41,97,silver);
        pin('DSI',80,240,'DSI · 15');text(155,227,'DSI');
        header(['5V','GND'],124,263,22);text(174,151,'BACK');text(194,275,'J1');
      }else{
        pin('LCD',38,198,'LCD ribbon');pin('LED',38,300,'Backlight');pin('tail',38,332,'Touch tail');
      }
      break;
    case 'matrix':{
      const cols=name.includes('8×32')?32:name.includes('16×16')?16:8, rows=cols===16?16:8;
      const p=248/cols, top=187-p*rows/2;
      box(11,top-5,258,p*rows+10,black);
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const x=16+(i+.5)*p,y=top+(j+.5)*p;
        box(x-p*.34,y-p*.34,p*.68,p*.68,silver,1);dot(x,y,p*.24,i+j?'#efe2c7':red);
      }
      for(const [i,s] of ['DIN','GND','+5V','−','DOUT'].entries()){
        const x=[40,75,129,160,232][i];
        line(x,top+p*rows+5,x,357,[green,black,red,black,green][i],5);
        dot(x,357,6,black);pin(s,x,357,s);text(x,411,s,12,black);
      }
      break;
    }
    default:throw Error('Missing drawing for '+id);
    }
    return d;
  }


  function accessory(type,name) {
    const d=drawing(name);
    const {board,box,chip,cap,socket,pin,pad,text,dot,line,add,header}=d;
    function contact(key,x,y,label=key,c=gold) {
      dot(x,y,9,c,'#102136',2);pin(key,x,y,label);
    }
    function pair(x,y) {
      contact('+',x,y,'+',red);contact('−',x,y+55,'−',black);
      text(x+21,y,'+',18);text(x+21,y+55,'−',18);
    }
    switch(type){
    case 'adc-divider':{
      box(14,48,252,344,'#e7edf4',14);
      text(140,75,'Use the module supply',15,pcb);
      line(38,109,38,356,red,4);
      line(38,356,101,356,red,4);
      line(101,162,101,202,black,4);
      line(101,202,101,356,pcb,4);
      for(const y of [240,318]){
        box(72,y-21,58,42,'#ffdc97',7,'#985300');
        text(101,y,'10 kΩ',15,pcb);
      }
      for(const [key,x,y,label,c] of [['high',38,109,'3.3 V',red],['low',101,162,'GND',black],
        ['addr',101,202,'GND',black],['mid',101,279,'Midpoint','#008764']]) {
        line(x,y,239,y,c,4);
        dot(x,y,5,c);
        contact(key,239,y,label,c);
        text(177,y-15,label,14,pcb);
      }
      break;
    }
    case 'esp-power':case 'esp-straps':{
      const power=type==='esp-power';
      const keys=power?['RST','EN','VCC','GND']:['GPIO0','GPIO2','GPIO15'];
      box(52,80,176,302,pcb,14);
      text(140,111,'Regulated DC',17);
      line(182,150,182,242,red,6);
      keys.forEach((k,i)=>{
        const low=i===keys.length-1, y=low?331:150+i*(power?46:92);
        const label=low?'GND':'3.3 V', c=low?hole:red;
        line(70,y,182,y,c,6);
        contact(k,70,y,label,c);
        dot(182,y,7,c,white);
        text(126,y-14,label,16);
      });
      break;
    }
    case 'esp-uart':
      board(33,130,206,214,blue);
      header(['RX','TX','GND'],52,195,46);
      chip(121,205,49,66,6);
      socket(194,204,53,68);
      text(136,158,'3.3 V logic',18);
      text(136,318,'Leave VCC open',14);
      break;
    case 'level':
      board(22,79,236,282,'#8e2844');
      // Component side, high-voltage row on the left, channel 1 at the bottom.
      header(['LV4','LV3','GND','LV','LV2','LV1'],238,115,42,-1);
      header(['HV4','HV3','GND','HV','HV2','HV1'],42,115,42);
      for(const y of [115,157,283,325]){
        cap(102,y,black);chip(126,y-12,28,24,2);cap(178,y,black);
      }
      text(140,199,'BSS138',15);
      text(140,228,'5 V ↔ 3.3 V',13);
      text(140,388,'Match the HV and LV labels',14,pcb);
      break;
    case 'speaker':case 'stereo-speaker':{
      box(39,112,202,202,pcb,25);
      for(const x of [54,226]) for(const y of [127,299]) dot(x,y,6,hole,silver,3);
      dot(140,213,94,black,silver,4);
      dot(140,213,77,'#39495d','#53677e',6);
      for(const r of [62,54,46]) dot(140,213,r,'none',pcb,2);
      dot(140,213,35,black,'#53677e',3);
      text(140,213,'4 Ω',18);
      box(207,187,49,89,pcb,7);
      const terminals=type==='speaker'?['A','B']:['+','−'];
      terminals.forEach((label,i)=>{
        contact(label,242,205+i*55);
        text(221,205+i*55,label);
      });
      break;
    }
    case 'power':case 'meter':case 'pack':case 'load':case 'usb':
      box(36,101,208,238,type==='meter'?'#ffbf2f':pcb,16);
      box(51,119,178,73,'#c4d7cb',7,black);text(140,155,name,Math.min(21,258/name.length),black);
      if(type==='usb'){socket(89,247,102,49);pin('usb',140,271,'USB')}
      else {
        pair(66,232);
        if(type==='pack')for(const x of [126,160])box(x,210,29,100,'#409e9f',8);
        else if(type==='load'){
          box(156,211,32,93,'#c4a676',8);
          for(let i=0;i<4;i++) box(156,222+i*19,32,7,['#854118',black,'#854118',gold][i]);
        } else {
          dot(169,258,41,black,silver,3);line(169,258,152,229,white,5);
          text(169,316,'DC',14,type==='meter'?black:white);
        }
      }
      break;
    case 'battery':{
      const n=name.endsWith('3')?1:name.endsWith('8')?2:4;
      board(26,42,228,356,pcb);
      for(let i=0;i<n;i++){
        const w=Math.min(70,190/n),x=140+(i-n/2)*w;
        box(x+2,74,w-4,245,black,4);box(x+6,91,w-12,204,'#387e84',9);
        box(x+11,80,w-22,10,silver);
      }
      socket(94,333,92,69);pin('usb',140,380,'USB-A');break;
    }
    case 'boost':
      board(27,128,226,184,green);header(['VIN+','VIN−'],42,187,68);
      box(98,178,66,74,black);text(131,215,'5 V');socket(188,183,70,69);
      pin('usb',230,218,'USB-A');break;
    case 'lvc1g17':
      box(78,123,124,193,black,7);dot(94,137,5,silver);
      for (const [n,name,y] of [[1,'NC',160],[2,'A',220],[3,'GND',280],[4,'Y',280],[5,'VCC',160]]) {
        const x=n<4?59:221;
        box(x-19,y-9,38,18,silver,2,'#616e75');
        text(n<4?110:170,y,n+' '+name,12);
        pin(n,x,y,n+' · '+name);
        d.pins[n].bank=22;
      }
      text(140,98,'DBV · top view',15,pcb);
      text(140,345,'100 nF across 5 and 3',14,pcb);
      break;
    case 'tc4420':
      box(76,99,128,242,black,8);dot(140,100,12,'#f8fafc');
      dot(90,112,4,silver);
      ['VDD','IN','NC','GND','GND','OUT','OUT','VDD'].forEach((label,i)=>{
        const right=i>3, x=right?220:60, y=130+(right?7-i:i)*60;
        box(x-17,y-8,34,16,silver,2,'#616e75');
        pin(i+1,x,y,(i+1)+' · '+label);
        text(right?169:111,y,(i+1)+' '+label,12);
      });
      for (const [y,dy,c] of [[130,-58,red],[310,58,pcb]]) {
        add(`<path d="M60 ${y}v${dy}h160v${-dy}" fill="none" stroke="${c}" stroke-width="4"/>`);
      }
      line(220,190,220,250,green,4);
      for(const i of [1,4,5,6,7,8]){
        const {x,y}=d.pins[i];dot(x,y,5,[1,8].includes(i)?red:i===4||i===5?pcb:green);
      }
      text(140,31,'1 µF across 1 and 4',14,pcb);
      text(140,406,'10 kΩ across 2 and 4',14,pcb);
      break;
    case 'buffer':case 'lvc125':
      box(76,74,128,292,black,10);dot(140,75,13,'#f8fafc');
      dot(98,93,4,silver);
      ['1OE','1A','1Y','2OE','2A','2Y','GND','3Y','3A','3OE','4Y','4A','4OE','VCC'].forEach((label,i)=>{
        const right=i>6, y=105+(right?13-i:i)*38, x=right?220:60;
        box(x-17,y-8,34,16,silver,2,'#616e75');pin(i+1,x,y,(i+1)+' · '+label);
        d.pins[i+1].bank=19;
        text(right?176:104,y,label,13);
      });
      text(140,399,type==='lvc125'?'SOIC-14 · top':'DIP-14 · top',16,pcb);break;
    case 'divider':
      // Resistors share a node. Their free ends go to ECHO and ground.
      line(140,73,140,365,pcb,4);
      for(const [j,label] of ['330 Ω','470 Ω'].entries()){
        const y=108+j*154;box(121,y,38,78,'#74b9de',9,pcb);
        text(192,y+39,label,16,pcb);
        for(let i=0;i<4;i++)box(121,y+11+i*16,38,6,[j?gold:'#ed762a',j?'#8255bd':'#ed762a','#844a23','#86512f'][i],0);
      }
      contact('ECHO',140,73,'330 Ω');contact('GND',140,365,'470 Ω');contact('tap',140,220,'Junction');break;
    case 'motor':case 'dual':case 'encoder':case 'tt':{
      const dual=type==='dual', enc=type==='encoder';
      for(const [j,y] of (dual?[125,315]:[220]).entries()){
        box(31,y-55,121,110,silver,17,pcb);
        box(139,y-59,87,118,type==='tt'?'#ffc82b':'#bb883e',6,pcb);
        for(let i=0;i<4;i++)box(146+20*i,y-48,9,96,'#74562c');
        box(226,y-13,41,26,silver,3,pcb);
        if(enc) {
          board(6,89,85,262,green);
          header(['M1','M2','VCC','A','B','GND'],21,120,40);
          ['red','black','blue','yellow','white','green'].forEach((s,i)=>{
            const key=['M1','M2','VCC','A','B','GND'][i];
            d.pins[key].label=(i+1)+' · '+s;
          });
        } else {
          const k=j?'B':'A';
          contact(k+'+',33,y-32);contact(k+'−',33,y+32);
          text(89,y,dual?k:'DC',19,pcb);
        }
      }
      break;
    }
    case 'jointServo':
      // Broad side of the kit, short U below, moving U above the case.
      box(65,49,194,12,silver);
      for (const x of [65,247]) box(x,59,12,116,silver);
      box(84,101,156,214,black,8);
      box(128,101,68,214,'#b52e32',3);
      for (const x of [77,240]) box(x,130,7,48,gold);
      box(107,195,110,43,pcb,4);text(162,216,'RDS3218',19);
      for (const x of [74,240]) {
        box(x,250,10,104,silver);
        for (const y of [267,300]) dot(x+5,y,3,hole);
      }
      box(74,350,176,10,silver);
      for (const [i,label] of ['Orange','Red','Brown'].entries()) {
        const y=122+i*26, color=['#eb7d18',red,'#8a4928'][i];
        add(`<path d="M${114-i*9} 101 V${73+i*9} H${31+i*9} V${y} H13" stroke="${color}" stroke-width="6" fill="none"/>`);
        pin(['PWM','+','GND'][i],13,y,label);
      }
      text(162,392,'Fixed U-bracket',16,pcb);
      break;
    case 'servo':
      box(97,116,137,202,blue,8);box(79,142,173,21,blue);
      for(const x of [90,240])dot(x,152,6,white);
      dot(166,143,45,'#218ada');dot(166,143,21,white);
      box(110,206,113,74,pcb);text(166,242,'SG90',20);
      for(const [i,s] of ['Orange','Red','Brown'].entries()){
        line(98,206+i*17,25,206+i*17,['#eb7d18',red,'#8a4928'][i],9);
        pin(['PWM','+','GND'][i],25,206+i*17,s);
      }
      break;
    case 'fan':
      box(21,97,238,238,black,14);dot(140,216,110,'#dbe2ea');
      for(let i=0;i<7;i++) add(`<path fill="#283442" transform="rotate(${360*i/7} 140 216)" d="M140 216Q43 188 77 136Q114 104 145 116Q109 142 154 202Z"/>`);
      dot(140,216,43,hole);text(140,216,'DC FAN');
      for(const y of [114,318])for(const x of [38,242])dot(x,y,6,white);
      box(87,352,107,39,silver);
      ['−','+','tach','PWM'].forEach((s,i)=>{
        const x=101+26*i;
        line(x,335,x,352,black,5);pad(s,x,371,(i+1)+' · '+s);
      });
      break;
    case 'breadboard':{
      box(11,14,258,412,'#fffefa',9,'#78838e');
      box(135,17,10,406,'#e1e3e3');
      for(let j=0;j<10;j++){
        const x=68+(j+(j>=5?2:0))*13;
        const col='ABCDEFGHIJ'[j];
        text(x,30,col,10,pcb);
        for(let i=0;i<30;i++){
          const y=44+i*12.3;
          box(x-3,y-3,6,6,pcb,1);pin(col+(i+1),x,y);
          if(!j && (i<6 || i%5===4))text(56,y,i+1,9,pcb);
        }
      }
      for(const [i,x] of [24,40,240,256].entries()){
        const c=i%2?blue:red;
        line(x,40,x,400,c,1);text(x,30,i%2?'−':'+',13,c);
        for(let k=0;k<29;k++)if(k%6!==5)box(x-3,45+k*12.3,6,6,pcb,1);
        if(i<2)pin(i?'−':'+',x,48+12.3*(i?16:12),i?'Blue −':'Red +');
      }
      // A1 and A6 attach to separate holes on the two left rails.
      line(24,48,68,44,red,4);line(40,109.5,68,105.5,black,4);
      line(81,44,81,93.2,silver,3);box(76,53,10,31,'#d3af79',3,pcb);
      for(let i=0;i<3;i++)box(76,59+8*i,10,3,['#865329',black,red][i]);
      line(94,93.2,110,93.2,pcb);line(94,105.5,110,105.5,pcb);
      dot(115,99,10,red,'#a12c32');text(129,89,'+',12,red);
      break;
    }
    case 'driver':
      board(10,125,260,190,green);
      chip(78,205,89,61,8);chip(193,189,33,45,4);
      socket(19,153,23,61);pin('Keys',25,185,'1 · Keys');
      socket(98,117,57,38);pin('HDMI',126,123,'2 · HDMI');
      socket(200,121,32,21);pin('USB',216,129,'3 · USB');
      socket(235,152,25,42);text(248,206,'4',11);
      socket(213,273,39,28);pin('LED',234,287,'5 · LED');
      socket(45,286,112,20);pin('TTL',103,296,'6 · TTL');
      break;
    case 'touchboard':case 'keys':
      board(17,114,246,212,green);
      chip(107,177,76,80,7);
      (type==='keys'?['Keys']:['USB','Tail']).forEach((s,i)=>{
        const y=141+i*39;socket(16,y-13,49,26);pin(s,35,y);text(85,y,s,11);
      });
      if(type==='keys')for(let i=0;i<4;i++)dot(221,159+38*i,12,black,silver,4);
      break;
    default:throw Error('Missing accessory '+type);
    }
    return d;
  }
  return {controller,module,accessory,esc};
})();
