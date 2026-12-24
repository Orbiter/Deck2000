'use strict';

// All base styles are SVG attributes so the downloaded drawing stands alone.
const groups = {
  power:['Power','#b52d40'],ground:['Ground','#374453'],gpio:['GPIO','#087552'],
  i2c:['I²C','#1464be'],spi:['SPI','#aa4b09'],uart:['UART','#7344bb'],
  pwm:['PWM','#896008'],pcm:['PCM','#007086'],i2s:['I²S','#007086'],pio:['PIO','#546328'],clock:['Clock','#296b53'],
  reserved:['Reserved','#6b6471'],control:['Control','#9b3365'],strap:['Strapping','#a13556'],
  adc:['ADC','#007086'],touch:['Touch','#6e42af'],usb:['USB','#1464be'],
  jtag:['JTAG','#895200'],led:['LED','#a13556'],input:['Input','#087552'],output:['Output','#1464be'],
  debug:['Programming','#6b4199'],serial:['Serial','#6741a4'],sense:['Shunt','#a04a09'],
  aux:['Aux I²C','#336978'],probe:['Plate','#85561c'],motor:['Motor','#a94a08'],
  analog:['Analog','#00716d'],battery:['Pack','#784185'],
  rf:['Antenna','#7144a6'],nc:['Unused','#6b6471'],film:['Piezo film','#a94a08'],
  speaker:['Speaker','#a94a08'],encoder:['Encoder','#00716d']
};

// Each connector keeps its own reading order. Horizontal rows fan out
// from the actual pad order, with the shortest trace nearest the labels.
function breakoutMap(spec,caption) {
  const positions=new Map(), headings=[];
  const total=spec.pins.length;
  for (const {edge,title,row} of spec.rows) {
    const horizontal=edge==='top'||edge==='bottom';
    const count=row.length, double=spec.rows.length===2;
    if (horizontal) {
      const direction=edge==='top'?1:-1;
      const depth=double?110+540*count/total:760;
      const origin=direction===1?0:760, y=origin+direction*74;
      const pitch=Math.min(120,(depth-114)/count);
      headings.push(caption(672,origin+direction*27,title,21));
      const span=Math.min(225,52*(count-1));
      headings.push(`<rect x="${534-span/2-20}" y="${y-21}" width="${span+40}" height="42" rx="9" fill="#192c40"/>`);
      row.forEach((p,i)=>{
        const x=count===1?534:534+span*(i/(count-1)-.5);
        const rise=direction*(36+pitch*(count-i-.5));
        positions.set(p,{x,y,dx:803-x,dy:rise,width:272,height:Math.min(76,pitch-5)});
      });
    } else {
      const side=edge==='left'?-1:1;
      const pitch=Math.min(128,676/count), mid=double?672+side*137:672;
      const x=double?mid-side*103:463;
      headings.push(caption(mid,408-pitch*count/2-30,title,21));
      headings.push(`<rect x="${x-23}" y="${408-pitch*count/2}" width="46" height="${pitch*count}" rx="14" fill="#192c40"/>`);
      row.forEach((p,i)=>positions.set(p,{
        x,y:408+pitch*(i-(count-1)/2),dx:double?side*137:247,dy:0,
        width:double?190:410,height:Math.min(88,pitch-8)
      }));
    }
  }
  return {positions,headings:headings.join('')};
}

// The pairing artwork uses channels 0 and 1. Render the complete rev C
// footprint here with the terminal on the right and bank 0 at the top.
function servoBoard(d,pins) {
  const {board,box,chip,text,dot,pin,holeAt,cap,line}=d;
  board(54,9,172,422,'#343c93');
  for (const x of [75,205]) for (const y of [30,410]) holeAt(x,y);
  chip(116,192,54,56,10,'PCA9685');
  for (let i=0;i<6;i++) {
    const y=372-i*17;
    for (const x of [215,204]) box(x-4,y-5,8,10,'#edc16e');
    text(192,y,'A'+i,8);
  }
  dot(196,89,26,'#38418a','#c3ced4',2);
  dot(196,77,4,'#edc16e');dot(196,101,4,'#edc16e');text(196,89,'C2',9);
  for (const y of [83,133,296,347]) chip(124,y,21,30,4);
  for (const y of [121,136,157,262]) cap(199,y);
  text(146,180,'16 × PWM',11);
  text(135,269,'12-bit',11);
  box(176,195,49,50,'#228e87',4,'#194855');
  for (const p of pins) {
    const {number:n,name,channel}=p;
    if (channel!==undefined) {
      const row=['PWM','V+','GND'].indexOf(name);
      const x=98-row*17,y=58.5+17*channel+17*Math.floor(channel/4)+17*(channel>=8);
      box(x-8,y-8,16,16,'#19233c',2);
      if (!row) text(112,y,channel,10);
      pin(n,x,y);
    } else if (n.startsWith('T')) {
      const y=n==='T1'?208:231.5;
      dot(200,y,11,'#c3ced4');line(192,y-6,208,y+6,'#415468',2);
      text(218,y,n==='T1'?'+':'−',13);
      pin(n,200,y);
    } else {
      const x=183-(+n[1]-1)*17,top=n[0]==='L';
      text(x,top?37:403,name,7);
      pin(n,x,top?24.5:415.5);
    }
  }
  for (const [i,label] of ['PWM','V+','GND'].entries()) text(98-i*17,220,label,6);
}

function drawPinout(spec,board,escape,interactive) {
  const {name,pins,ports,layout} = spec;
  const dual=layout==='dual', channels=layout==='channels', single=layout==='single';
  if (channels) servoBoard(board,pins);
  if (dual) {
    for (const [x,label] of [[108,'BOOT'],[178,'RESET']]) {
      board.box(x-13,332,26,26,'#c3ced4',4);
      board.dot(x,345,9,'#171c24');
      board.text(x,322,label,10);
    }
    board.text(180,381,'USB',12);
    board.text(140,126,'WROOM-1',11,'#20364e');
  }
  const title = spec.heading;
  const text = (x,y,label,size=17,align='middle',fill='#233347')=>
    `<text x="${x}" y="${y}" text-anchor="${align}" font-size="${size}" font-weight="600" fill="${fill}">${escape(label)}</text>`;
  const white = (x,y,label,size)=>text(x,y,label,size,'middle','#fff');
  const pads=[], labels=[], indexPads=[];
  // Side contacts read top-to-bottom. Reserve space above or below for
  // short-edge pads and extra connectors, preserving their physical rows.
  const edges=layout==='edges', auxiliary=new Map();
  let start=0, end=760;
  const caption=(x,y,s,size=18)=>`<g transform="translate(${x} ${y})"><g class="upright">${text(0,6,s,size)}</g></g>`;
  const breakout=layout==='breakout' && breakoutMap(spec,caption);
  if (edges) {
    for (const bank of [...spec.banks].reverse()) {
      const height=36+bank.rows.length*52;
      const base=bank.top?start:end-height;
      if (bank.top) start+=height;
      else end-=height;
      labels.push(caption(672,base+15,bank.title,16));
      bank.rows.forEach((row,r)=>row.forEach((p,c)=>{
        const step=546/row.length;
        auxiliary.set(p,{cx:399+(c+.5)*step,cy:base+56+r*52,w:step-5});
        if (bank.indexOnly) {
          const x=20+c*40;
          board.pin(p.number,x,470);
          indexPads.push(text(x,493,p.number,12));
        }
      }));
    }
    if (indexPads.length) indexPads.push(text(140,452,'Underside · by ID',14));
  }
  // The centre of each label also supplies spatial keyboard navigation.
  for (const [i,p] of pins.entries()) {
    const {number:n,name,role,group,channel}=p;
    const {x,y}=board.pins[single?name:p.anchor||n];
    const color=groups[group][1], desc=escape('Pin '+n+' · '+name+' · '+role);
    const attrs=interactive ? ` data-pin="${n}"` : '';
    if (spec.pads && n===1) pads.push(`<rect x="${x-7}" y="${y-7}" width="14" height="14" fill="#ffce24"/>`);
    const surface=edges && y>440 ? indexPads : pads;
    surface.push(`<circle${attrs} cx="${x}" cy="${y}" r="5.6" fill="${color}" stroke="#fff" stroke-width="1.25"><title>${desc}</title></circle>`);
    function label(cx,cy,body) {
      labels.push(`<g transform="translate(${cx} ${cy})"${attrs} class="contact"${interactive?' aria-label="'+desc+'"':''}><title>${desc}</title>${body}</g>`);
    }
    if (breakout) {
      const {x:cx,y:cy,dx,dy,width:w,height:h}=breakout.positions.get(p);
      const size=h<46?16:20;
      label(cx,cy,`<path d="M0 0 V${dy} H${dx}" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
<g transform="translate(${dx} ${dy})"><g class="upright">
<rect class="signal" x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="8" fill="${color}"/>
${w<220 ? white(0,-4,name,22)+white(0,21,role,17) :
  white(-w*.27,6,name,size)+white(w*.20,6,role,size-1)+
  `<path d="M${-w*.1} ${-h*.29}v${h*.58}" stroke="#fff" opacity=".5"/>`}
</g></g>
<circle class="position" r="16" fill="${color}" stroke="#fff" stroke-width="1.5"/>
<g class="upright">${white(0,6,String(n).split('.').pop(),17)}</g>`);
    } else if (auxiliary.has(p)) {
      const {cx,cy,w}=auxiliary.get(p);
      label(cx,cy,`<rect class="signal" x="${-w/2}" y="-23" width="${w}" height="46" rx="6" fill="${color}"/>
<g class="upright">${white(0,-3,name,16)}${white(0,16,n,14)}</g>`);
    } else if (edges) {
      const step=(end-start-56)/spec.sideCount;
      const h=Math.min(58,step-3), size=Math.min(19,Math.round(h*.6));
      const cx=i<spec.sideCount?532:812, cy=start+47+step*(.5+i%spec.sideCount);
      const pos=String(n).split('.').pop();
      const description=/^D\d$/.test(p.detail) && p.detail!==name ? p.detail+' · '+role : role;
      label(cx,cy,`<rect class="signal" x="-135" y="${-h/2}" width="270" height="${h}" rx="6" fill="${color}"/>
<g class="upright">
${white(-41,6,name,Math.min(size,Math.floor(134/name.length)))}
${white(75,6,description,description.length>10?12:Math.min(size,16))}
<path d="M-91 ${-h*.32}v${h*.64} M14 ${-h*.32}v${h*.64}" stroke="#fff" opacity=".45"/>
${white(-113,6,pos,15)}</g>`);
    } else if (channels) {
      const bus=i<12, terminal=i===12 || i===13;
      const cx=bus?902-92*(i%6):terminal?576+192*(i-12):852-180*((i-14)%3);
      const cy=bus?(i<6?78:714):terminal?135:192+28*channel+8*Math.floor(channel/4)+6*(channel>=8);
      const w=bus?84:166,h=bus||terminal?40:25;
      const caption=channel===undefined?n+' · '+name:channel+'   '+name;
      label(cx,cy,`<rect class="signal" x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="5" fill="${color}"/>
<g class="upright">${white(0,6,caption,bus?14:17)}</g>`);
    } else if (single) {
      const cx=195+i*190, dx=144+x*2.4-cx;
      label(cx,604,`<path d="M${dx} -98 V-80 L0 -59 V-42" stroke="${color}" stroke-width="4"/>
<rect class="signal" x="-86" y="-44" width="172" height="88" rx="9" fill="${color}"/>
<g class="upright">${white(0,-10,name,28)}${white(0,22,p.detail,22)}</g>
<g transform="translate(0 70)"><g class="upright">${text(0,6,'Pin '+n,19)}</g></g>`);
    } else {
      const side=dual ? (i<22?-1:1) : n%2?-1:1;
      const center=672+side*19, row=dual?70+31*(i%22):73+34*Math.floor((n-1)/2);
      const offset=side*147;
      label(center,row,`<rect x="${side<0?-255:-16}" y="-15" width="271" height="30" fill="transparent"/>
<path d="M0 0 H${side*44}" stroke="${color}" stroke-width="2"/>
<rect x="${offset-106}" y="-14" width="212" height="28" rx="6" fill="${color}" class="signal"/>
<g transform="translate(${offset} 0)"><g class="upright">
${white(-58,6,name,17)}
<path d="M-15 -8 V8" stroke="white" opacity=".42"/>
${white(44,6,role,16)}
</g></g>
<circle class="position" r="13.7" fill="${color}" stroke="#fff" stroke-width="1.5"/>
<g class="upright">${white(0,6,dual?i%22+1:n,16)}</g>`);
    }
  }
  const targets=interactive ? ports.map(([key,label,note,x,y,w,h])=>
    `<rect data-port="${key}" aria-label="${escape(label)}" data-note="${escape(note)}" x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="transparent"><title>${escape(label)}</title></rect>`).join('') : '';
  const boardView=`<g class="board-face">${board.svg}
${pads.join('')}
${targets}</g>`;
  const labelKey=breakout ? breakout.headings : edges ? caption(532,start+24,spec.legends[0],20)+caption(812,start+24,spec.legends[1],20) :
    dual ? caption(525,30,'J1 · positions 1–22',20)+caption(819,30,'J3 · positions 1–22',20) :
    channels ? caption(672,35,'L   /   Bus header',19)+caption(672,674,'R   /   Bus header',19) :
    caption(672,30,'J8   /   Physical pins & BCM functions',20);
  const summary=edges||breakout?spec.summary:dual?['J1 + J3   /   2 × 22 contacts','v1.1 · Pin 1 at the antenna end']:
    channels?['Adafruit #815   /   Rev C','Ground is nearest the edge']:
    spec.pads?['J8   /   2 × 20 pads','Pin 1 has a square pad']:['J8   /   2 × 20 contacts','Pin 1 is on the inner row'];
  const body=single ? `
${text(480,53,'Joy-IT SEN-US01  /  HC-SR04',30)}
${text(480,89,'FRONT VIEW   ·   FOUR-PIN HEADER',18,'middle','#506379')}
<g class="contact-bank"><g transform="translate(144 -207) scale(2.4)">${boardView}</g>
${labels.join('\n')}</g>
${text(480,731,'GPIO mode    /    TRIG starts the burst    ·    ECHO reports travel time',19)}` : `
<rect width="384" height="760" fill="#edf2f6"/>
${text(192,45,name,23)}
${text(192,74,spec.face||'COMPONENT SIDE',14,'middle','#506379')}
<g transform="translate(24 101) scale(1.2)">${boardView}${indexPads.join('')}</g>
${indexPads.length?'':`
${text(192,675,summary[0],19)}
${text(192,705,summary[1],16,'middle','#516479')}`}
${text(192,738,'Deck2000',15)}
<g class="contact-bank">
${channels||edges||breakout?'':'<rect x="635" y="52" width="74" height="688" rx="9" fill="#182634"/>'}
${labelKey}${labels.join('\n')}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="pin-map" viewBox="0 0 960 760" width="960" height="760" role="${interactive?'group':'img'}" aria-label="${escape(title)}" fill="none" stroke="none" font-family="Arial, sans-serif">
<title>${escape(title)}</title>
<desc>${escape(spec.intro)}</desc>
<rect width="960" height="760" fill="#fafbfd"/>
${body}
</svg>`;
}
module.exports = {drawPinout,groups};
