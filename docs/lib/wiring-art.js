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
    const {board,box,chip,cap,holeAt,socket,pin,pad,text,dot,line}=d;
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
      for(const key of [h.g,h.v,h.five,h.a,h.b,h.c,h.d,h.sda,h.scl,'GPIO10 · pin 19']){
        const n=key.split('pin ')[1];
        d.pins[key]={...d.pins[n],label:key.replace(' · pin ',' · #'),inner:n%2===1};
      }
      return d;
    }
    const pico=h.name==='Pico 2', esp=h.name==='ESP32-S3';
    const rows = pico ? [
      'GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15',
      'VBUS VSYS GND EN 3V3 VREF GP28 AGND GP27 GP26 RUN GP22 GND GP21 GP20 GP19 GP18 GND GP17 GP16'
    ] : esp ? [
      '3V3 3V3 RST 4 5 6 7 15 16 17 18 8 3 46 9 10 11 12 13 14 5V G',
      'G TX RX 1 2 42 41 40 39 38 37 36 35 0 45 48 47 21 20 19 G G'
    ] : ['RST A0 D0 D5 D6 D7 D8 3V3','TX RX D1 D2 D3 D4 GND 5V'];
    const y0=pico?42:esp?40:135, dy=pico?19:esp?16:27;
    board(36,pico?28:esp?4:74,208,pico?390:esp?422:287,pico?green:esp?black:blue);
    if(pico) {
      socket(114,12,52,48);pin('usb',140,23,h.usb);
      chip(109,186,62,64,7,'RP2350');chip(120,284,40,44);
      box(117,86,46,38,silver);dot(140,105,14,black);
      text(140,154,'PICO 2');for(let i=0;i<4;i++)cap(133,349+i*12);
    } else {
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
      const x=side?231:49, y=y0+i*dy;
      const n=side?40-i:i+1;
      pad('',x,y);text(x+(side?-11:11),y,label,11,white,side?'end':'start');
      for(const key of [h.v,h.g,h.five,h.dcInput,h.sda,h.scl,h.a,h.b,h.c,h.d].filter(Boolean)){
        const match=pico ? key.endsWith('pin '+n) : key.split(' ')[0].replace('GPIO','')===label;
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
    case 'd24v50f5':
      board(26,86,228,268,green);
      holeAt(224,115);holeAt(55,319);
      box(46,102,92,85,black,8);text(92,144,'1R8',19);
      for(const [x,y] of [[85,239],[197,256]]){
        dot(x,y,44,silver,black,2);dot(x,y,26,'#90a6b8');text(x,y,'47',18,black);
      }
      for(const y of [125,159,193])box(159,y,40,19,'#cbab84');
      ['EN','VIN','GND in','GND out','VOUT'].forEach((label,i)=>{
        const x=89+36*i;
        pad(label,x,337,label);text(x,314,['EN','VIN','GND','GND','OUT'][i],10);
      });break;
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
    case 'buffer':
      box(76,74,128,292,black,10);dot(140,75,13,'#f8fafc');
      dot(98,93,4,silver);
      ['1OE','1A','1Y','2OE','2A','2Y','GND','3Y','3A','3OE','4Y','4A','4OE','VCC'].forEach((label,i)=>{
        const right=i>6, y=105+(right?13-i:i)*38, x=right?220:60;
        box(x-17,y-8,34,16,silver,2,'#616e75');pin(i+1,x,y,(i+1)+' · '+label);
        d.pins[i+1].bank=19;
        text(right?176:104,y,label,13);
      });
      text(140,399,'DIP-14 · top',16,pcb);break;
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
