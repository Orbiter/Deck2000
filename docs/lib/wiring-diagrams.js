'use strict';

// A sheet shows one pair of components. Named endpoints refer to physical
// contacts in wiring-art.js, using the same controller profile as the tables.
const WiringDiagrams = (() => {
  const {module:part,accessory:aux,controller,esc}=WiringArt;
  const colors={v:'#db323e',g:'#273245',s:'#008764',c:'#2261da',a:'#df6900',b:'#8043bd',
    yellow:'#e5af00',white:'#ffffff',brown:'#81422b',cable:'#576579'};
  function build(id,h,device,plan) {
    if(plan.reason) return [];
    const key=id.replace(/^(electronics|display)_/,'');
    const pages=[], host=controller(h);
    const link=(a,b,color='s',component)=>({a,b,color,component});
    const v=(a,b)=>link(a,b,'v'), g=(a,b)=>link(a,b,'g'), cable=(a,b)=>link(a,b,'cable');
    const pair=(pos,neg)=>[v('+',pos),g('−',neg)];
    const supply=name=>aux('power',name);
    const board=(k=key,n=device.name)=>part(k,n);
    const usb=(name='5 V USB')=>aux('usb',name);
    function sheet(label,left,right,wires,note) {
      const paths=wires.map(({a,b,color,component})=>{
        if(!left.pins[a] || !right.pins[b] || !colors[color])
          throw Error(`${id} / ${h.name} / ${label}: ${left.name} ${a} → ${right.name} ${b}`);
        return {from:left.pins[a],to:right.pins[b],color,component};
      });
      pages.push({label,left,right,paths,note});
    }
    const i2c=(p='VCC')=>[v(h.v,p),g(h.g,'GND'),link(h.scl,'SCL','c'),link(h.sda,'SDA')];
    const servo=()=>aux('servo','SG90');
    const buffer=()=>aux('buffer','74AHCT125');
    const powerUSB=source=>sheet('USB power',host,source,[cable('usb','usb')],'One power source only. Verify the cable and 5 V output under load.');
    function bufferPower(all=false){
      sheet('Buffer power',supply('5 V DC'),buffer(),[v('+',14),g('−',7),g('−',1),
        ...(all?[4,10,13].map(pin=>g('−',pin)):[])],
        'Join all grounds. Fit 100 nF between pins 14 and 7. Pin 1 is beside the dot.');
      if(!all)sheet('Unused gates',supply('5 V DC'),buffer(),
        [v('+',4),g('−',5),g('−',9),v('+',10),g('−',12),v('+',13)],
        'Disable the three unused gates. Leave outputs 6, 8 and 11 open.');
    }
    if(key.startsWith('fan_')){
      const fan=aux('fan','Fan · '+key.split('_').slice(1).map(Number).join('×'));
      sheet('Fan power',supply('Rated DC'),fan,pair('+','−'),'For fixed speed stop here. Pin numbers refer to a standard 4-wire PC fan.');
      sheet('Optional PWM',host,buffer(),[link(h.a,2),g(h.g,7)],'Only for compatible 4-wire fans. Connect the fan supply negative to common ground.');
      bufferPower();
      sheet('Fan signal',buffer(),fan,[link(3,'PWM')],'25 kHz PWM. Leave the tachometer disconnected.');
    } else if(key.startsWith('ws2812b_')){
      const matrix=board('matrix');
      sheet('Panel power',supply('Fused 5 V'),matrix,pair('+5V','−'),'Verify polarity and feed ratings. Fit 1000 µF across the input, stripe to ground.');
      sheet('Data input',host,buffer(),[link(h.pi?'GPIO10 · pin 19':h.a,2),g(h.g,7)],
        'Add a 10 kΩ pull-down from pin 2 to ground. Use the same 5 V supply as the panel.');
      bufferPower();
      sheet('Panel data',buffer(),matrix,[link(3,'DIN','s','330 Ω'),g(7,'GND')],
        'Fit the resistor near DIN. Follow the input arrow on the panel. Leave DOUT open.');
    } else if(key.startsWith('18650_')){
      powerUSB(aux('battery',device.name));
    } else if(key.startsWith('raspberry_pi_touch_')){
      sheet('Display',host,board('touch'),[v(h.five,'5V'),g(h.g,'GND'),cable('display','DSI')],
        'Fit the J1 plug across pins 2, 4 and 6. Pin 4 stays empty. '+(h.display==='DSI'?'15-to-15':'22-to-15')+' pin ribbon.');
    } else switch(key) {
    case 'mpu6050_gy521':case 'hc_sr04':{
      const imu=key==='mpu6050_gy521', sensor=board(), divider=aux('divider','ECHO divider');
      sheet(imu?'I²C':'Trigger',host,sensor,[
        ...(h.five?[v(h.five,'VCC')]:[]),g(h.g,'GND'),
        ...(imu?[link(h.scl,'SCL','c'),link(h.sda,'SDA')]:[link(h.a,'TRIG')])],
        imu?'Regulated GY-521 only. Check for 3.3 V on SDA and SCL. AD0 to ground selects 0x68.':
          'Keep ECHO off the GPIO until the voltage divider is fitted.');
      if(!h.five)sheet('Sensor power',supply('5 V DC'),sensor,pair('VCC','GND'),'The sensor and controller must share ground. Keep 5 V off the data pins.');
      if(!imu){
        sheet('Divider',divider,sensor,[link('ECHO','ECHO','a'),g('GND','GND')],'Use 1% resistors. The junction between them is the only signal point for the input.');
        sheet('Echo input',host,divider,[link(h.b,'tap','b')],'Connect the input to the junction. The two resistor ends stay wired as shown before.');
      }
      break;
    }
    case 'vl53l0x':case 'ssd1306_096':case 'ina219':case 'pca9685':
      sheet('I²C',host,board(),i2c(key==='vl53l0x'?'VIN':'VCC'),'Use 3.3 V logic. Match the printed pin labels on your revision before applying power.');
      if(key==='ina219'){
        const source=supply('5 V test'),load=aux('load','100 Ω · 0.5 W');
        sheet('Supply',source,board(),[v('+','VIN+'),g('−','GND')],'Wire the positive lead through the shunt. Keep VIN− off ground.');
        sheet('Load',load,board(),[v('+','VIN−'),g('−','GND')],'Return the load to the common supply negative. Use a current-limited test supply.');
      }
      if(key==='pca9685'){
        sheet('Servo power',supply('5 V DC'),board(),pair('s+','s−'),'Feed V+ through the screw terminal. Keep the servo supply off VCC.');
        sheet('Channel 0',servo(),board(),[link('PWM','PWM','a'),v('+','V+0'),link('GND','GND0','brown')],'Signal on the inner row, ground on the edge. Verify the channel 0 markings.');
      }
      break;
    case 'mb102_breadboard':
      sheet('LED test',host,aux('breadboard','MB-102'),[v(h.v,'+'),g(h.g,'−')],
        'Red rail → A1 · 1 kΩ B1–B5 · LED long leg C5, short leg C6 · A6 → blue rail');
      break;
    case 'kcd1':
      sheet('Switch',host,board(),[link(h.a,'tab0'),g(h.g,'tab1')],'Use an input with its internal pull-up enabled. The two tabs are interchangeable.');break;
    case 'ov5647_wide':
      sheet('CSI ribbon',host,board(),[cable('camera','CSI')],(h.camera==='CSI'?'15-to-15':'22-to-15')+' pin ribbon. Release both latches before inserting the cable.');break;
    case 'esp32_2432s028r':
      sheet('CN1',host,board(),[g(h.g,'GND'),link(h.scl,'GPIO22','c'),link(h.sda,'GPIO27')],
        'Verify the CN1 labels. Leave 3V3 open. This requires the revision with GPIO22 on CN1.');
      sheet('TFT power',usb(),board(),[cable('usb','usb')],'Power the display separately over USB. Use I²C target firmware on the display.');break;
    case 'hdmi_9inch_pcb800168':{
      const driver=aux('driver','PCB800168'),lcd=board('lcd'),touch=aux('touchboard','Touch controller');
      sheet('HDMI',host,driver,[cable('hdmi','HDMI')],'Use HDMI input 2. A 9″ digitizer alone does not include this driver or an LCD.');
      sheet('LCD',driver,lcd,[cable('TTL','LCD'),cable('LED','LED')],'Use the matched 50-pin ribbon on socket 6 and the backlight plug on 5.');
      sheet('Buttons',driver,aux('keys','Keypad'),[cable('Keys','Keys')],'Fit the matching keypad harness to connector 1.');
      sheet('Digitizer',touch,lcd,[cable('Tail','tail')],'Fit the narrow four-wire tail to the touch board.');
      sheet('Touch USB',host,touch,[cable('host','USB')],h.usbOTG?'Use the USB data port with an OTG adapter.':'Use a USB data cable for touch input.');
      sheet('Power',usb('5 V · 2 A'),driver,[cable('usb','USB')],'Use the separate Micro-USB input 3. Leave the four-pin extension open.');break;
    }
    case 'motor_rds3218':{
      const joint=aux('jointServo',device.name);
      sheet('Servo signal',host,joint,[link(h.a,'PWM','a'),link(h.g,'GND','brown')],
        'Check 3.3 V signal compatibility. Start unloaded at 50 Hz and 1500 µs.');
      sheet('Servo power',supply('5 V · 3 A'),joint,[v('+','+'),link('−','GND','brown')],
        'Use a separate supply. Connect its negative to controller ground.');
      break;
    }
    case 'motor_sg90':
      sheet('Servo signal',host,servo(),[link(h.a,'PWM','a'),link(h.g,'GND','brown')],'Use a common ground with the servo supply.');
      sheet('Servo power',supply('4.8–5 V'),servo(),[v('+','+'),link('−','GND','brown')],'Size the external supply for stall current.');break;
    case 'drv8833':case 'motor_n20':case 'motor_n20_encoder':case 'motor_tt_dual_shaft':{
      const driver=board('drv8833','DRV8833'), dual=key==='drv8833', enc=key==='motor_n20_encoder', tt=key==='motor_tt_dual_shaft';
      const motor=aux(dual?'dual':enc?'encoder':tt?'tt':'motor',dual?'DC motors':device.name);
      sheet('Control',host,driver,[g(h.g,'GND'),link(h.a,'IN1'),link(h.b,'IN2','c'),
        ...dual?[link(h.c,'IN3','a'),link(h.d,'IN4','b')]:[]],'Check the EEP pull-up on your board. Leave ULT open. Start with all inputs low.');
      sheet('Motor power',supply(dual?'Motor DC':tt?'3 V DC':'6 V DC'),driver,pair('VCC','GND'),'Match the motor voltage and stall current. Join the two supply grounds.');
      sheet('Outputs',driver,motor,[link('OUT1',enc?'M1':'A+',enc?'v':'s'),link('OUT2',enc?'M2':'A−',enc?'g':'c'),
        ...dual?[link('OUT3','B+','a'),link('OUT4','B−','b')]:[]],'Motor leads go only to bridge outputs. Stop before reversing.');
      if(enc)sheet('Encoder',host,motor,[link(h.v,'VCC','c'),link(h.g,'GND','s'),link(h.c,'A','yellow'),link(h.d,'B','white')],
        'Pololu cable colors are in the labels. Green is ground. Black is a motor lead.');
      break;
    }
    case 'l9110s':
      sheet('Control',host,buffer(),[link(h.a,2),link(h.b,5,'c'),link(h.c,9,'a'),link(h.d,12,'b'),g(h.g,7)],
        'Add a separate 10 kΩ pull-down to ground on each buffer input.');
      bufferPower(true);
      sheet('Inputs',buffer(),board(),[link(3,'A-1A'),link(6,'A-1B','c'),link(8,'B-1A','a'),link(11,'B-1B','b')],
        'Read the rear header with the motor terminals facing you.');
      sheet('Motor power',supply('5 V DC'),board(),pair('VCC','GND'),'Share ground with the buffer and controller. Check motor stall current first.');
      sheet('Outputs',board(),aux('dual','DC motors'),[link('A1','A+'),link('A2','A−','c'),link('B1','B+','a'),link('B2','B−','b')],
        'One pair of terminals per motor. Swap a pair with power off to reverse its direction.');break;
    case 'usb_a_2_wire':
      sheet('Power leads',supply('5 V DC'),board(),pair('+','−'),'Check the polarity with a meter. This socket carries power only.');powerUSB(board());break;
    case 'usb_c_pd_trigger':
      sheet('PD input',usb('PD charger'),board(),[cable('usb','usb')],'Select only 5 V for this test. Connect no load.');
      sheet('Check output',aux('meter','V DC'),board(),pair('+','−'),'Red probe in V, black in COM. Keep the output off the controller.');
      sheet('Optional I²C',host,board(),[v(h.v,'VIN'),g(h.g,'GND'),link(h.sda,'SDA','c'),link(h.scl,'SCL','yellow')],
        'Use the labeled STEMMA QT leads. Black GND, red VIN, blue SDA and yellow SCL.');break;
    case 'tattu_450_2s':case 'd24v50f5':{
      const pack=key==='tattu_450_2s', buck=board('d24v50f5','D24V50F5');
      const cutoff=board('cutoff_2s','2S protection');
      if(pack)sheet('Discharge',board(),cutoff,pair('BAT+','BAT−'),'Use the protected discharge path. The balance lead is for the external charger.');
      sheet('DC input',pack?cutoff:supply('12 V DC'),buck,pack?[v('OUT+','VIN'),g('OUT−','GND in')]:pair('VIN','GND in'),
        'Leave EN open. Check polarity before connecting. Keep the controller unplugged.');
      sheet('Check 5 V',aux('meter','V DC'),buck,pair('VOUT','GND out'),'Verify 5 V at the expected load, then switch off.');
      if(h.pi){
        const adapter=board('usb_source_5v','USB source');
        sheet('5 V adapter',adapter,buck,[v('IN+','VOUT'),g('IN−','GND out')],'Use a rated USB source adapter for '+h.supply+'.');
        powerUSB(adapter);
      }else sheet('5 V output',host,buck,[v(h.dcInput,'VOUT'),g(h.g,'GND out')],'Keep USB unplugged. Use only the verified 5 V output.');
      break;
    }
    case 'mt3608':case 'lm2596':
      sheet('DC input',supply(key==='mt3608'?'3.7 V DC':'12 V DC'),board(),pair('IN+','IN−'),'Leave the controller disconnected while adjusting the output.');
      sheet('Measure',aux('meter','5.00 V DC'),board(),pair('OUT+','OUT−'),'Check the output with a meter and a dummy load. Turn off and discharge before wiring.');
      sheet('5 V output',host,board(),[v(h.dcInput,'OUT+'),g(h.g,'OUT−')],'Unplug USB. Feed only the verified 5 V output to the labeled power input.');break;
    case 'tp4056_usb_c':{
      const boost=aux('boost','5 V USB boost');
      sheet('Battery',aux('pack','Protected 1S'),board(),pair('B+','B−'),'Verify pack protection, polarity and charge current. Keep the load disconnected.');
      sheet('Charge only',usb(),board(),[cable('usb','usb')],'No load while charging. Disconnect the charger before the next step.');
      sheet('Discharge',boost,board(),[v('VIN+','OUT+'),g('VIN−','OUT−')],'Charger unplugged. Verify 5 V at the boost output before connecting USB.');
      powerUSB(boost);break;
    }
    default:throw Error('No circuit for '+id);
    }
    return pages;
  }


  // Leave the inner row of a Pi header between the outer pins. Fan horizontal
  // headers out vertically first so no wire runs along a row of contacts.
  function lead(p,side,y,peers,lane,cable){
    const x=(side===1?26:654)+p.x, start=80+p.y;
    const across=peers.filter(q=>q.y===p.y && q.x!==p.x && !q.inner && !p.inner);
    const vertical=across.length>0 && !p.across && !p.bank;
    const u=x+(vertical?0:side*(p.bank?28:12));
    const offset=vertical ? (p.y>220?1:-1)*(17+across.filter(q=>(q.x-p.x)*side>0).length*12) : 0;
    const opposite=p.bank && (140-p.x)*side>0;
    // Take broad ribbon and USB cables around the Pi's GPIO header.
    const wrap=cable && side===1 && p.x<155;
    const v=wrap?(p.y<130?78:521):start+(opposite?-p.bank:p.inner?7:p.across || offset);
    // Terminate on separate tracks, even when two leads share a supply.
    const track=side===1?lane:960-lane;
    const end=side===1?372:588;
    const r=Math.min(9,Math.abs(y-v)/2), dy=Math.sign(y-v)*r;
    const first=wrap?`H14 V${v}`:opposite?`H${u} V${v}`:`L${u} ${v}`;
    const path=`M${x} ${start} ${first} H${track-side*r} Q${track} ${v} ${track} ${v+dy} V${y-dy} Q${track} ${y} ${track+side*r} ${y} H${end}`;
    return {path,x,y:start};
  }

  function render(page,index,count) {
    const {left,right,paths,note,label}=page;
    const text=(x,y,s,size=18,c='#152e46',attrs='')=>
      `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" ${attrs}>${esc(s)}</text>`;
    const named=(x,y,s)=>text(x,y,s,Math.min(18,158/String(s).length),'#162e43');
    const order=[...paths].sort((a,b)=>a.from.y-b.from.y || b.from.x-a.from.x || a.to.y-b.to.y || a.to.x-b.to.x);
    const levels=order.map((_,i)=>317+(i-(order.length-1)/2)*Math.min(72,386/order.length));
    function lanes(key) {
      const sorted=order.map((w,i)=>({i,delta:levels[i]-80-w[key].y}));
      // Outermost tracks serve the shorter downward bends first.
      sorted.sort((a,b)=>(a.delta<0)-(b.delta<0) || (a.delta<0?b.i-a.i:a.i-b.i));
      return order.map((_,i)=>359-11*sorted.findIndex(t=>t.i===i));
    }
    const lhs=lanes('from'),rhs=lanes('to');
    function trace(path,ends,color,title,labels='') {
      const c=colors[color],w=color==='cable'?12:5;
      const stroke=(width,shade)=>`<path d="${path}" fill="none" stroke="${shade}" stroke-width="${width}"/>`;
      const contacts=ends.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="5.6" fill="${c}" stroke="white" stroke-width="1.8"/>`).join('');
      return `<g class="trace" role="button" aria-label="${esc(title)}" tabindex="0"><title>${esc(title)}</title>
        ${stroke(18,'transparent')}${stroke(w+4,color==='white'?'#506480':'#fff')}${stroke(w,c)}${contacts}${labels}</g>`;
    }
    const wires=order.map(({from,to,color,component},i)=>{
      const y=levels[i];
      const a=lead(from,1,y,order.map(w=>w.from),lhs[i],color==='cable'), b=lead(to,-1,y,order.map(w=>w.to),rhs[i]);
      const path=`${a.path} H588 ${b.path}`;
      const part=component?`<rect x="440" y="${y-13}" width="80" height="26" rx="8" fill="#ffdc97" stroke="#985300"/>${text(480,y+5,component,15)}`:'';
      return trace(path,[a,b],color,from.label+' → '+to.label,
        part+named(416,y-15,from.label)+named(544,y-15,to.label));
    }).join('');
    // Give the short GY-521 address strap a visible junction on the return wire.
    let jumper='', junction='';
    if(right.pins.AD0) {
      const [a,b]=[right.pins.GND,right.pins.AD0].map(p=>({x:654+p.x,y:80+p.y}));
      jumper=trace(`M${a.x} ${a.y} h-29 V${b.y} H${b.x}`,[a,b],'g','GND → AD0');
      junction=`<circle cx="${a.x-29}" cy="${a.y}" r="5" fill="${colors.g}" pointer-events="none"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600" role="group"
      aria-label="${esc(label+' · '+left.name+' to '+right.name)}" stroke="none" stroke-linejoin="round" stroke-linecap="round"
      text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold">
      <rect width="960" height="600" fill="#f8fafc"/>
      ${text(166,49,left.name,Math.min(24,422/left.name.length))}${text(794,49,right.name,Math.min(24,422/right.name.length))}
      ${text(480,48,(count>1?(index+1)+' / '+count+'    ·    ':'')+label,18,'#506480')}
      <g transform="translate(26 80)">${left.svg}</g><g transform="translate(654 80)">${right.svg}</g>
      ${jumper}${wires}${junction}
      <path d="M32 538H928" stroke="#d7dee5"/>
      ${text(480,560,note,Math.min(18,1660/note.length),'#36485a')}
      ${text(480,586,'Without warranty. Be careful and read the original documentation.',18,'#92400e')}</svg>`;
  }
  return {build,render};
})();
