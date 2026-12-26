'use strict';

// Resolve the physical terminals once. Only net IDs and validated parameters
// cross into the worker. Supply-only and unpowered tests live in fixtures.js.
function DeckInstrumentPlan({r,find,host,check,net,names,signal,claim,trace,occupied,rails,rail,external,
    power,buffers,caps,busDevices,addresses,cables,settings,options}) {
  const one=kind=>{
    const list=find(kind);
    check(list.length<=1,'Use one '+kind+' per simulated bench.');
    return list[0];
  };
  function add(p,kind,address,pads=['4','3']) {
    check(!addresses.has(address),'Duplicate I²C address 0x'+address.toString(16)+'. Separate the devices.');
    addresses.add(address);
    busDevices.push({p,pads});
    const item={kind,id:p.id,address};
    (r.instruments??=[]).push(item);
    return item;
  }
  const between=(p,a,b)=>a!==b && [net(p,'1'),net(p,'2')].includes(a) && [net(p,'1'),net(p,'2')].includes(b);
  const passive=(n,label)=>{
    check(!names.has(n),'Isolate '+label+' from controller pins.');
    claim(n,label);
  };
  function cable(a,ap,b,bp) {
    return cables.some(l=>[l.a,l.b].some(x=>x[0]===a.id && x[1]===ap) &&
      [l.a,l.b].some(x=>x[0]===b.id && x[1]===bp));
  }
  const adc=one('adc'),divider=one('dividerADC');
  check(!!adc===!!divider,'Connect the ADC divider and ADS1115 together.');
  if (adc) {
    power(adc,'1','2',3.3);
    const v=net(adc,'1'),g=net(adc,'2'),mid=net(divider,'mid'),a0=net(adc,'7');
    check(net(divider,'high')===v && net(divider,'low')===g && net(adc,'5')===g &&
      (a0===mid || a0===g) && ['6','8','9','10'].every(k=>!occupied.has(net(adc,k))),
      'Check ADDR, A0, divider and unused ADS1115 pins.');
    passive(mid,'ADC tap');
    for (const n of [v,g]) check(find('resistor').some(q=>between(q,n,mid) &&
      q.parameters?.resistanceOhm>=1000),'Use two divider resistors of at least 1 kΩ.');
    add(adc,'adc',72).input=a0;
    trace(adc,'7','ADS1115 · A0');
  }
  const ina=one('shunt'),load=one('load'),ldo=one('ldo');
  check(!!ina===!!load && (!ldo || ina),'Connect the INA219 in series with the test load.');
  if (ina) {
    power(ina,'1','2',3.3);
    const pos=net(ina,'8'),neg=net(ina,'7'),g=net(ina,'2');
    const ohm=load.parameters?.resistanceOhm;
    check(net(load,'+')===neg && net(load,'−')===g && ohm>=100 && Number.isFinite(ohm) &&
      load.parameters.powerW>=.5,'Check the INA219 return and resistive test load.');
    passive(neg,'Shunt output');
    if (ldo) {
      power(ldo,'1','3',5,true);
      check(net(ldo,'2')===pos && ldo.parameters?.outputV===3.3,'Check the simulated 3.3 V regulator output.');
      passive(pos,'Regulator output');
      rail(pos,3.3);
      r.ldo={id:ldo.id,input:net(ldo,'1'),output:pos,dropout:1.2};
    } else check(external.has(pos) && rails[pos]===5,'Connect the separate 5 V test supply to VIN+.');
    r.resistors.push({id:ina.id+' shunt',a:pos,b:neg,ohm:.1},{id:load.id,a:neg,b:g,ohm});
    Object.assign(add(ina,'shunt',64),{pos,neg});
    trace(ina,'8','VIN+');trace(ina,'7','VIN−');
  }
  const pd=one('pd');
  if (pd) {
    power(pd,'VIN','GND',3.3);
    check(pd.parameters?.outputV===5 && ['+','−'].every(k=>!occupied.has(net(pd,k))) &&
      find('usb').some(u=>cable(pd,'usb',u,'usb')),'Use the unloaded 5 V HUSB238 test with a separate USB source.');
    add(pd,'pd',8,['SDA','SCL']);
  }

  const pca=one('pca'),channels=new Map();
  if (pca) {
    power(pca,'L5','L1',3.3);
    const supply=net(pca,'T1'),v=rails[supply],bus=net(pca,'L6');
    check(external.has(supply) && [4.8,5].includes(v) && !occupied.has(net(pca,'L2')) &&
      !occupied.has(net(pca,'R2')),'Check PCA9685 V+, common ground and unused OE pins.');
    passive(bus,'PCA9685 servo rail');
    rail(bus,v);
    r.pca={supply,bus,outputs:[]};
    add(pca,'pca',64,['L4','L3']);
    for (let i=0;i<16;i++) {
      const n=net(pca,'CH'+i+'.P');
      if (!occupied.has(n)) continue;
      passive(n,'PCA9685 CH'+i);
      channels.set(n,i);
    }
  }
  for (const p of [...find('servo'),...find('rds')]) {
    const input=net(p,'PWM'),rds=p.definition==='motor_rds3218',v=rds?5:4.8;
    const channel=channels.get(input);
    power(p,'+','GND',v,channel==null);
    if (channel!=null) {
      check(net(p,'+')===r.pca.bus,'Connect the servo to its PCA9685 supply.');
      r.pca.outputs.push({channel,input,index:r.servos.length});
    }
    const pin=channel==null?signal(input,'Servo PWM',true):null;
    r.servos.push({id:p.id,input,pin,channel,rds});
    trace(p,'PWM',p.id+' · '+(channel==null?names.get(input):'PCA9685 CH'+channel));
  }
  check(!pca || channels.size && [...channels.keys()].every(n=>r.servos.some(s=>s.input===n)),
    'Connect each active PCA9685 channel to a servo.');
  const fan=one('fan');
  if (fan) {
    const supply=net(fan,'+'),out=net(fan,'PWM'),buf=buffers.get(out);
    check(buf && rails[buf.rail]===5 && rails[net(fan,'−')]===0 && external.has(supply) &&
      supply!==buf.rail && !occupied.has(net(fan,'tach')),'Check fan supply, common return, buffer and open tach lead.');
    const pin=signal(buf.n,'Fan PWM');
    buffers.delete(out);
    r.fan={id:fan.id,pin,out,volts:rails[supply]};
    trace(fan,'PWM','Buffered fan PWM');
  }
  const relay=one('relay'),driver=one('tc4420');
  check(!!relay===!!driver,'Use the unloaded relay with its driver.');
  if (relay) {
    power(relay,'VCC','GND',5,true);
    const g=net(relay,'GND'),v=net(relay,'VCC'),out=net(relay,'IN'),input=net(driver,'2');
    const cap=[...caps].find(p=>Math.abs(p.parameters?.capacitanceF-1e-6)<1e-13 && between(p,v,g));
    check(cap && !occupied.has(net(driver,'3')) &&
      [[1,v],[8,v],[4,g],[5,g],[6,out],[7,out]].every(([k,n])=>net(driver,k)===n) &&
      find('resistor').some(q=>between(q,input,g) && q.parameters?.resistanceOhm===10000),
      'Check the TC4420 pin pairs, bypass capacitor and input pull-down.');
    caps.delete(cap);
    passive(out,'Relay input');
    const pin=signal(input,'Relay driver');
    settings.activeLow=options.activeLow===true;
    r.relay={id:relay.id,pin,out,activeLow:settings.activeLow};
    trace(relay,'IN','Relay IN');
  }
  const sts=one('sts'),bridge=one('stsBridge');
  check(!!sts===!!bridge,'Use the ST bus adapter with the C018.');
  if (sts) {
    const supply=net(bridge,'DC +'),ground=net(bridge,'DC −');
    check(!r.io?.uart && cable(sts,'ST',bridge,'ST') && external.has(supply) &&
      rails[supply]===12 && rails[ground]===0,'Check the ST cable, independent 12 V feed and serial port.');
    const usb=r.mode==='pi',baud=r.mode==='nano'||r.softwarePWM?38400:1000000;
    if (usb) check(cable(host,'host',bridge,'USB') && ['RX','TX','GND'].every(k=>!occupied.has(net(bridge,k))),
      'Use only the USB data cable to the ST adapter on this Pi.');
    else check(rails[net(bridge,'GND')]===0 && !occupied.has(net(bridge,'USB')),'Check adapter UART ground and disconnect USB.');
    const tx=usb?null:signal(net(bridge,'RX'),'Adapter RX'),rx=usb?null:signal(net(bridge,'TX'),'Adapter TX');
    r.sts={id:sts.id,tx,rx,baud,supply,usb};
    trace(bridge,'DC +','ST adapter supply');
  }
}


// I²C devices consume actual bus transfers. Inputs come from the solved DC
// network. All conversion and output times use the same clock as the sketch.
function DeckInstruments(r,clock,network,bus,pulses,meter) {
  const values={},volts=n=>network.voltage[n];
  const word=n=>[n>>8&255,n&255];
  for (const {id,address,kind,input,pos,neg} of r.instruments||[]) {
    let reg=0,config=0x8583,conversion=0,cal=0,version=0;
    const pwm=new Uint8Array(256);
    pwm[0]=1;pwm[254]=30;
    function frame() {
      if (!(pwm[0]&16)) for (const {index,channel,input} of r.pca.outputs) {
        const i=6+4*channel;
        const on=pwm[i]+256*pwm[i+1],off=pwm[i+2]+256*pwm[i+3];
        const high=!(off&4096) && (on&4096 || on!==off);
        const step=(pwm[254]+1)/25;
        function set(v) {
          network.driveNet(input,v?3.3:0,clock.now);
          pulses[index].edge(v,clock.us);
        }
        if (!high || on&4096) set(!!high);
        else {
          clock.after(step*on,()=>set(true));
          clock.after(step*off,()=>set(false));
        }
      }
      clock.after(4096*(pwm[254]+1)/25,frame);
    }
    if (kind==='pca') clock.after(0,frame);
    function write(bytes) {
      reg=bytes[0];
      if (bytes.length===1) return;
      const n=bytes[1]*256+bytes[2];
      if (kind==='adc' && reg===1 && bytes.length===3 && n===0xc383) {
        config=n&32767;
        const ticket=++version;
        clock.after(1e6/128,()=>{
          if (ticket!==version) return;
          const v=volts(input);
          if (!Number.isFinite(v) || v<0 || v>3.30001) throw Error('ADS1115 A0 is outside the simulated input range.');
          conversion=Math.round(v/.000125);
          config|=32768;
          values[id]=conversion+' counts · '+(conversion*.000125).toFixed(4)+' V';
        });
        return;
      }
      if (kind==='shunt' && reg===5 && bytes.length===3 && n>1) {cal=n&65534;return;}
      if (kind==='pca') {
        for (const b of bytes.slice(1)) {
          if (reg===254 && (!(pwm[0]&16) || b<3)) throw Error('Set PCA9685 prescale while asleep.');
          if (reg!==0 && reg!==254 && (reg<6 || reg>69)) throw Error('Unsupported PCA9685 register.');
          pwm[reg]=b;
          if (pwm[0]&32) reg++;
        }
        values[id]='PWM · '+(25e6/(4096*(pwm[254]+1))).toFixed(2)+' Hz';
        return;
      }
      throw Error('Unsupported '+id+' register write. Start with the generated program.');
    }
    function read(count) {
      if (kind==='adc' && count===2 && reg<=1) return word(reg?config:conversion);
      if (kind==='shunt' && count===2 && reg<=5) {
        const v=volts(neg),drop=Math.round((volts(pos)-v)*1e5);
        const ma=drop/10,current=Math.trunc(drop*cal/4096);
        values[id]=v.toFixed(3)+' V · '+ma.toFixed(1)+' mA · '+(v*ma).toFixed(1)+' mW';
        return word([0x399f,drop,(Math.round(v/.004)<<3)|2,Math.trunc(current*v/20),current,cal][reg]);
      }
      if (kind==='pd' && !reg && count===1) {
        values[id]='5 V contract · fixed simulation';
        return [16];
      }
      if (kind==='pca' && count===1 && (reg===0 || reg===254 || reg>=6 && reg<=69)) return [pwm[reg]];
      throw Error('Unsupported '+id+' register or read length.');
    }
    bus.sensors.set(address,{id,chip:{write,read,get register(){return reg;}}});
  }

  const {relay,fan,sts}=r;
  let duty=0,speed=0,previous=0;
  function spin() {
    speed=duty+(speed-duty)*Math.exp(-(clock.us-previous)/250000);
    previous=clock.us;
  }
  function fanCommand(pin,hz,fraction) {
    if (pin!==fan?.pin || hz!==25000 || !(fraction>=0 && fraction<=1))
      throw Error('Use 25 kHz on the buffered fan input and a valid duty.');
    spin();duty=fraction;
    network.driveNet(r.gpio[pin],fraction*r.logic,clock.now);
    network.driveNet(fan.out,fraction*5,clock.now);
    meter?.activity(fan.id,clock.now,fraction);
  }
  function edge(pin,high) {
    if (fan && fan.pin===pin) fanCommand(pin,25000,Number(high));
    if (relay && relay.pin===pin) {
      const energized=high!==relay.activeLow;
      network.driveNet(relay.out,high?5:0,clock.now);
      meter?.activity(relay.id,clock.now,Number(energized));
      values[relay.id]=(high?'HIGH':'LOW')+' · '+(energized?'COM–NO':'COM–NC')+
        (relay.activeLow?' · assumed active low':' · assumed active high');
    }
  }
  if (relay) edge(relay.pin,false);

  // One virtual STS device. Accept ID 1 ping, present-position and supply
  // reads and a two-byte goal. No configuration or EEPROM writes.
  let pins,opened=false,position=2048,goal=2048,last=0,next=0,errors=0;
  const packet=[],queue=[];
  function move() {
    const delta=clock.us-last;
    position+=Math.sign(goal-position)*Math.min(Math.abs(goal-position),delta*.002);
    last=clock.us;
  }
  function byte(b) {
    if (packet.length<2 && b!==255) {errors++;packet.length=0;return;}
    packet.push(b);
    if (packet.length<4) return;
    if (packet[3]<2 || packet[3]>5) {errors++;packet.length=0;return;}
    if (packet.length<packet[3]+4) return;
    const data=packet.splice(0).slice(2);
    const [id,n,op,reg,a,c]=data;
    if (id!==1 || (data.reduce((s,v)=>s+v,0)&255)!==255) {errors++;return;}
    move();
    let reply=[];
    if (op===2 && n===4 && reg===56 && a===2) reply=word(Math.round(position)).reverse();
    else if (op===2 && n===4 && reg===62 && a===1) reply=[Math.round(volts(sts.supply)*10)];
    else if (op===3 && n===5 && reg===42 && c<16) goal=a+256*c;
    else if (op!==1 || n!==2) {errors++;return;}
    const body=[1,reply.length+2,0,...reply];
    const bytes=[255,255,...body,~body.reduce((s,v)=>s+v,0)&255];
    bytes.forEach((v,i)=>clock.after((i+1)*1e7/sts.baud,()=>{
      if (queue.length<128) queue.push(v);else errors++;
    }));
  }
  function uart(method,args) {
    if (method==='new') {pins=args;return;}
    if (method==='begin') {
      const [baud,config,rx,tx]=args;
      const [a,b]=pins||[rx,tx];
      if (baud!==sts.baud || config!==undefined && config!==8 ||
        (!sts.usb && (a!==sts.rx || b!==sts.tx)) || sts.usb && (a!==-1 || b!==-1))
        throw Error('Check ST adapter pins and '+sts.baud+' baud.');
      opened=true;return;
    }
    if (!opened) throw Error('Start the ST adapter first.');
    if (method==='read') return queue.shift()??-1;
    if (method==='available') return queue.length;
    if (method!=='write') throw Error('Unsupported ST adapter command.');
    next=Math.max(next,clock.us)+1e7/sts.baud;
    if (next-clock.us>128*1e7/sts.baud) throw Error('ST transmit queue full.');
    clock.after(next-clock.us,()=>byte(args[0]&255));
    return 1;
  }
  function snapshot() {
    if (fan) {
      spin();
      values[fan.id]='25 kHz · '+(100*duty).toFixed(0)+'% duty · '+(100*speed).toFixed(1)+'% relative speed';
    }
    if (sts) {
      move();
      values[sts.id]='ID 1 · '+Math.round(position)+' / 4095 · goal '+goal+' · '+errors+' packet error'+(errors===1?'':'s');
    }
    if (r.ldo) {
      const {id,input,output,dropout}=r.ldo;
      values[id]=volts(input).toFixed(3)+' V → '+volts(output).toFixed(3)+' V · '+dropout+' V dropout trial';
    }
    return {...values};
  }
  return {edge,uart,fanCommand,snapshot};
}

// Generated examples exercise the same register and packet paths as edits.
function DeckInstrumentPrograms(r,header,init,loop) {
  const py=r.python;
  const start=(...lines)=>init.push(...lines.map(s=>(py?'    ':'')+s));
  const run=(...lines)=>loop.push(...lines.map(s=>(py?'        ':'')+s));
  for (const {kind,address:a} of r.instruments||[]) {
    function write(reg,values,setup=false) {
      const row=[reg,...values];
      const emit=setup?start:run;
      if (py) emit('bus.writeto('+a+', bytes(['+row.join(', ')+']))');
      else emit('Wire.beginTransmission('+a+');',...row.map(v=>'Wire.write('+v+');'),'Wire.endTransmission();');
    }
    function read(reg,label,scale,count=2) {
      if (py) run('data = bus.readfrom_mem('+a+', '+reg+', '+count+')',
        'print("'+label+'", round(('+(count===2?'data[0] * 256 + data[1]':'data[0]')+') * '+scale+', 4))');
      else {
        write(reg,[]);
        run('Wire.requestFrom('+a+', '+count+');','Serial.print("'+label+' ");');
        const msb='msb'+a+'_'+reg;
        if (count===2) run('long '+msb+' = Wire.read();');
        run('Serial.println('+(count===2?'('+msb+' * 256L + Wire.read())':'Wire.read()')+' * '+scale+', 4);');
      }
    }
    if (kind==='adc') {
      write(1,[195,131]);run(py?'sleep_ms(12)':'delay(12);');read(0,'A0 V','0.000125');
    }
    if (kind==='shunt') {
      write(5,[16,0],true);
      read(1,'Shunt mV','0.01');read(4,'Current mA','0.1');read(3,'Power mW','2.0');
    }
    if (kind==='pd') read(0,'PD voltage code','0.0625',1);
    if (kind==='pca') {
      write(0,[48],true);write(254,[121],true);write(0,[32],true);
      for (const {channel,index} of r.pca.outputs) {
        const joint=r.servos[index].rds;
        const expression=joint?'297 + 21 * high':channel%2?'358 - 102 * high':'256 + 102 * high';
        write(6+channel*4,[0,0,'('+expression+') & 255','('+expression+') >> 8']);
      }
    }
  }
  if (r.relay) {
    const pin=r.relay.pin;
    if (py) {
      start('relay = Pin('+pin+', Pin.OUT)','relay.value(0)','sleep_ms(2000)');
      run('relay.value(high)','sleep_ms(1500)');
    } else {
      start('pinMode('+pin+', OUTPUT);','digitalWrite('+pin+', LOW);','delay(2000);');
      run('digitalWrite('+pin+', high);','delay(1500);');
    }
  }
  if (r.fan) {
    const pin=r.fan.pin;
    if (py) {
      start('fan = PWM(Pin('+pin+'), freq=25000, duty_u16=65535)','sleep_ms(500)');
      run('fan.duty_u16(39321 if high else 65535)');
    } else {
      start('// Virtual 25 kHz timer. Real boards require timer-specific setup.',
        'analogWrite('+pin+', 255);','delay(500);');
      run('analogWrite('+pin+', high ? 153 : 255);');
    }
  }
  if (r.sts) {
    const {usb,baud,tx,rx}=r.sts,soft=r.mode==='nano'||r.softwarePWM;
    const port=soft?'adapter':'Serial1';
    if (py) {
      header.push('from machine import UART');
      start('adapter = UART('+(usb?'0, 1000000':((tx>>2)&1)+', '+baud+', tx=Pin('+tx+'), rx=Pin('+rx+')')+')');
    } else if (soft) {
      header.push('#include <SoftwareSerial.h>','SoftwareSerial adapter('+rx+', '+tx+');');
      start('adapter.begin('+baud+');');
    } else start('Serial1.begin('+baud+', SERIAL_8N1, '+rx+', '+tx+');');
    for (const [label,body] of [['Ping',[1]],['Position',[2,56,2]],['Voltage',[2,62,1]],['Goal',[3,42,0,'drive']]]) {
      const goal=label==='Goal';
      if (goal) run(py?'drive = 9 if high else 7':'int drive = high ? 9 : 7;');
      const data=[1,body.length+1,...body];
      const checksum=255-data.reduce((s,n)=>s+(Number(n)||0),0);
      const bytes=[255,255,...data,goal?checksum+' - drive':checksum];
      if (py) run('adapter.write(bytes(['+bytes.join(', ')+']))','sleep_ms(10)','print("'+label+'", adapter.read())');
      else run(...bytes.map(v=>port+'.write('+v+');'),'delay(10);','Serial.print("'+label+' ");',
        'while ('+port+'.available()) { Serial.print('+port+'.read(), HEX); Serial.print(" "); }','Serial.println();');
    }
  }
}
