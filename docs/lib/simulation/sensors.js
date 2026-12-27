'use strict';

// Conversion times are absolute virtual microseconds. A new command or
// power-down invalidates any queued completion, including repeating samples.
function DeckConversion(later,activity=()=>{}) {
  let epoch=0;
  function sleep(us) {
    epoch++;
    activity(us,0);
  }
  function schedule(us,delay,repeat,convert,fraction=1) {
    if (!Number.isFinite(delay) || delay<=0) throw Error('Invalid conversion time.');
    activity(us,fraction);
    const ticket=++epoch;
    function tick(time) {
      if (ticket!==epoch) return;
      convert(time);
      if (repeat && ticket===epoch) later(time+delay,tick);
      else if (ticket===epoch) activity(time,0);
    }
    later(us+delay,tick);
  }
  return {sleep,schedule};
}

// Register subsets used by the virtual instruments. Sampling is scheduled
// on the device clock, so polling or drawing a frame never creates a sample.
function DeckI2CInstrument({id,kind,xshut},world,later,meter) {
  const values=world.state,regs=new Uint8Array(256);
  const put=(reg,n)=>{regs[reg]=n>>8;regs[reg+1]=n;};
  let pointer=0;
  const activity=(us,fraction)=>meter?.activity(id,us/1000,fraction);
  const {sleep,schedule}=DeckConversion(later,activity);
  // Invert the Bosch example sensor's integer compensation curve. A program
  // can read the calibration words and compensate its own raw samples.
  const calibration=[408,-72,-14383,32741,32757,23153,6190,4,-32768,-8711,2868];
  function barometer(c,pa,oss) {
    const curve=DeckPressureCurve(calibration);
    function closest(low,high,fn,goal) {
      while (low<high) {
        const mid=(low+high)>>1;
        if (fn(mid)<goal) low=mid+1; else high=mid;
      }
      return Math.abs(fn(low-1)-goal)<Math.abs(fn(low)-goal)?low-1:low;
    }
    const ut=closest(22000,40000,curve.b5,c*160);
    const {b3,pressure}=curve.at(ut,oss);
    return {ut,up:closest(b3,65535<<oss,pressure,pa)};
  }
  // Each model owns its register windows, reset state and command effects.
  // The byte protocol and the conversion clock above are shared by all of them.
  const models={
    range:{
      readable:[[0,0],[19,19],[30,31],[192,192]],
      init(){regs[192]=238;put(30,65535);},
      newAddress(bytes) {
        if (xshut!=null && bytes[0]===0x8a && bytes.length===2) return bytes[1];
      },
      command(reg,v,us,error) {
        if (reg===11 && v===1) {regs[19]=0;return;}
        if (reg!==0 || ![0,1,2].includes(v)) error();
        regs[19]=0;
        regs[0]=v;
        if (!v) {sleep(us);return;}
        schedule(us,33000,v===2,t=>{
          const mm=world.measure(id,t);
          if (v===1) regs[0]=0;
          put(30,mm??65535);
          regs[19]=4;
          world.report(id,t,mm,mm==null?'No return':mm+' mm');
        });
      }
    },
    light:{
      readable:[[0,1]],commandOnly:true,
      command(reg,v,us,error) {
        if ([0,1,7].includes(reg)) {
          if (!reg) sleep(us);
          if (reg===7) put(0,0);
          return;
        }
        if (![16,17,18,32,33,34].includes(reg)) error();
        const scale=(reg&3)===1?2.4:1.2;
        schedule(us,(reg&3)===2?16000:120000,reg<32,t=>{
          const n=Math.min(65535,Math.round(values.lux*scale));
          put(0,n);
          world.report(id,t,n/scale,(n/scale).toFixed(1)+' lx'+(n===65535?' · saturated':''));
        });
      }
    },
    compass:{
      readable:[[0,6],[9,11],[13,13]],
      init(){regs[13]=255;},
      afterByte(reg){if (reg<6) regs[6]&=2;},
      command(reg,v,us,error) {
        if (reg===11 && v===1) {regs[11]=v;return;}
        if (reg===10 && v===128) {sleep(us);regs.fill(0);regs[13]=255;return;}
        if (reg!==9 || (v&3)>1 || (v&48)>16) error();
        regs[9]=v;
        if (!(v&1)) {sleep(us);return;}
        // QMC5883L average continuous-mode current in µA. Interpolate
        // between the two documented oversampling ratios, 64 and 512.
        const rate=(v>>2)&3,osr=512>>(v>>6);
        const low=[75,150,250,450][rate],high=[100,250,450,850][rate];
        const draw=low+(high-low)*(osr-64)/448;
        schedule(us,[100000,20000,10000,5000][rate],true,t=>{
          const {basis}=world.pose(id,t),a=values.north*Math.PI/180;
          const field=[values.field*Math.cos(a),values.field*Math.sin(a),-20];
          const scale=v&16?30:120;
          regs[6]=regs[6]&1?5:1;
          const xyz=basis.map((axis,i)=>{
            const u=axis.reduce((s,n,j)=>s+field[j]*n,0);
            const raw=Math.round(u*scale);
            if (Math.abs(u)>(v&16?800:200)) regs[6]|=2;
            const n=Math.max(-32768,Math.min(32767,raw));
            regs[i*2]=n;regs[i*2+1]=n>>8;
            return n/scale;
          });
          world.report(id,t,regs[6]&2?null:xyz,regs[6]&2?'Overflow':xyz.map(n=>n.toFixed(1)).join(' / ')+' µT');
        },(draw-3)/(850-3));
      }
    },
    pressure:{
      // Pressure compensation uses the last completed temperature sample.
      // Neither quantity is available just because the scene defines it.
      temperature:null,pressure:null,ut:null,
      readable:[[170,191],[208,208],[244,244],[246,248]],
      init() {
        regs[208]=85;
        calibration.forEach((v,i)=>put(170+i*2,v));
      },
      command(reg,v,us,error) {
        if (reg!==244 || v!==46 && (v&63)!==52) error();
        const oss=v>>6,temp=v===46;
        regs[244]=v;
        schedule(us,temp?4500:[4500,7500,13500,25500][oss],false,t=>{
          const {ut,up}=barometer(values.temperature,values.pressure*100,oss);
          const raw=temp?ut*256:up*(1<<(8-oss));
          put(246,raw>>8);regs[248]=raw;regs[244]&=~32;
          const curve=DeckPressureCurve(calibration);
          if (temp) {
            this.ut=ut;
            this.temperature=((curve.b5(ut)+8)>>4)/10;
          } else this.pressure=this.ut==null?null:curve.at(this.ut,oss).pressure(up)/100;
          const pair=[this.temperature,this.pressure];
          world.report(id,t,pair,(pair[0]??'—')+' °C · '+(pair[1]??'—')+' hPa');
        });
      }
    },
    angle:{
      readable:[[11,15],[26,26]],
      beforeRead(us) {
        const deg=values.angle+world.pose(id,us).angle;
        const raw=Math.round(deg*4096/360)&4095;
        regs[11]=values.magnet?32:0;
        // AGC is a virtual stimulus. No air-gap or magnetic gain model.
        regs[26]=values.magnet?(values.agc??64):128;
        put(12,values.magnet?raw:0);put(14,values.magnet?raw:0);
        world.report(id,us,values.magnet?raw:null,values.magnet?(raw*360/4096).toFixed(1)+'°':'Magnet missing');
      }
    }
  };
  if (!Object.hasOwn(models,kind)) throw Error('Unsupported I²C sensor '+kind+'.');
  const model=models[kind];
  model.init?.();
  function command(reg,v,us) {
    const error=()=>{throw Error('Unsupported '+id+' command at 0x'+reg.toString(16)+'.');};
    if (!model.command) error();
    model.command(reg,v,us,error);
  }
  function write(bytes,us) {
    if (!bytes.length) return;
    if (model.commandOnly) {
      for (const code of bytes) command(code,0,us);
      return;
    }
    pointer=bytes[0];
    if (!Number.isInteger(pointer) || pointer<0 || pointer>255) throw Error('Expected an 8-bit register address.');
    for (let i=1;i<bytes.length;i++) command(pointer++,bytes[i],us);
  }
  function read(count,us) {
    if (model.commandOnly) pointer=0;
    if (!model.readable.some(([lo,hi])=>lo<=pointer && pointer+count-1<=hi))
      throw Error('Unsupported '+id+' read at 0x'+pointer.toString(16)+' ('+count+' bytes).');
    model.beforeRead?.(us);
    const data=[];
    for (let i=0;i<count;i++) {
      data.push(regs[pointer]);
      model.afterByte?.(pointer);
      pointer=(pointer+1)&255;
    }
    return data;
  }
  return {write,read,newAddress:model.newAddress,get register(){return model.commandOnly?undefined:pointer;}};
}

// Each PIR has its own hold timer and last detected target.
function DeckMotionSensors({spec,world,clock,network,meter,devices}) {
  for (const p of spec.pirs) {
    network.driveNet(p.out,0,0);
    let release=0;
    let last=null;
    function trigger() {
      meter?.activity(p.id,clock.now,1);
      network.driveNet(p.out,3.3,clock.now);
      world.report(p.id,clock.us,true,'Motion · HIGH');
      release=clock.us+1e6;
      clock.after(1e6,()=>{
        if (clock.us!==release) return;
        meter?.activity(p.id,clock.now,0);
        network.driveNet(p.out,0,clock.now);
        world.report(p.id,clock.us,false,'Idle · LOW');
      });
    }
    function sense() {
      const t=clock.us,beam=world.ray(p.id,t);
      const position=world.state.warm && beam.hit==='Target'?[world.center(t),beam.mm]:null;
      if (position && (!last || position.some((v,i)=>Math.abs(v-last[i])>1))) trigger();
      last=position;
      clock.after(50000,sense);
    }
    world.report(p.id,0,false,'Idle · LOW');
    clock.after(0,sense);
    devices.onInput('motion',trigger,p.id);
  }
}

// Physical GPIO sources. The Pico ECHO input receives the voltage computed
// by the resistor network. The sensor drives only its own output net.
function DeckSignalSensors({spec,world,clock,network,devices}) {
  for (const {pin} of spec.sensors) if (pin!=null)
    devices.reserve(pin,'GPIO '+pin+' conflicts with a sensor output.',true);
  const digital=spec.sensors.filter(s=>['rain','sound','vibration'].includes(s.kind));
  const sonars=spec.sensors.filter(s=>s.kind==='sonar').map(s=>({...s,last:-Infinity,rise:null}));
  const levels=new Map();
  function update() {
    for (const s of digital) {
      const level=world.state[{rain:'wet',sound:'noise',vibration:'shake'}[s.kind]];
      const active=level>=50,high=s.kind==='vibration'?active:!active;
      if (levels.get(s.id)===high) continue;
      levels.set(s.id,high);
      network.driveNet(s.out,high?spec.logic:0,clock.now);
      world.report(s.id,clock.us,active,(active?'Active':'Idle')+' · '+(high?'HIGH':'LOW'));
    }
  }
  update();
  for (const s of sonars) network.driveNet(s.out,0,clock.now);
  for (const s of sonars) {
    devices.onPin(s.trig,(_,high)=>{
      const us=clock.us;
      if (high) {s.rise??=us;return;}
      const width=s.rise===null?0:us-s.rise;
      s.rise=null;
      if (width<10 || us-s.last<60000) return;
      s.last=us;
      const mm=world.measure(s.id,us);
      s.width=mm==null?0:Math.round(2000*mm/(331.3+.606*world.state.temperature));
      s.start=us+200;
      if (!s.width) {world.report(s.id,us,null,'No echo');return;}
      clock.after(200,()=>network.driveNet(s.out,5,clock.now));
      clock.after(200+s.width,()=>{
        network.driveNet(s.out,0,clock.now);
        world.report(s.id,clock.us,mm,mm+' mm · '+s.width+' µs');
      });
    });
  }
  function pulse(pin,level,timeout,pico=false) {
    const s=sonars.find(s=>s.pin===pin);
    if (!s || level!==1 || !Number.isInteger(timeout) || timeout<1 || timeout>1000000)
      throw Error('Use a HIGH echo input and a timeout of 1–1000000 µs.');
    const wait=s.start-clock.us,end=wait+s.width;
    if (!s.width || end<=0 || !pico && wait<0 || wait>=timeout)
      return {duration:timeout,value:pico?-2:0};
    const start=Math.max(0,wait);
    if (end>(pico?start+timeout:timeout)) return {duration:pico?start+timeout:timeout,value:pico?-1:0};
    return {duration:end,value:Math.round(end-start)};
  }
  return {pulse,update};
}

// The virtual BMP180 inverts this curve to generate register values.
// A sketch using the BMP085 API independently reads its calibration from
// the bus and applies the same integer conversion to those register bytes.
function DeckPressureCurve(calibration) {
  const [ac1,ac2,ac3,ac4,ac5,ac6,b1,b2,,mc,md]=calibration;
  function b5(ut) {
    const x=(ut-ac6)*ac5>>15;
    return x+Math.trunc((mc<<11)/(x+md));
  }
  function at(ut,oss) {
    const b6=b5(ut)-4000,sq=b6*b6>>12;
    const b3=(((ac1*4+(b2*sq>>11)+(ac2*b6>>11))<<oss)+2)>>2;
    const b4=ac4*(32768+(((ac3*b6>>13)+(b1*sq>>16)+2)>>2))>>>15;
    function pressure(raw) {
      const b7=(raw-b3)*(50000>>oss);
      const p=b7<2147483648?Math.floor(b7*2/b4):Math.floor(b7/b4)*2;
      return p+(((3038*(p>>8)**2>>16)+(-7357*p>>16)+3791)>>4);
    }
    return {b3,pressure};
  }
  return {b5,at};
}

// Bounded Adafruit_BMP085 API adapter. The caller yields while Wire
// transfers and chip conversions run on the common virtual clock.
function DeckBMP085(clock,bus,rate) {
  let curve,oss;
  return function(method,mode=3) {
    const init=method==='begin';
    if (!init && !curve) throw Error('Call the BMP085 begin method and check the response first.');
    let duration=0,ut,up,ok=true;
    function io(bytes,n,receive) {
      duration+=Math.ceil(((bytes.length+n+1)*9+2)*1e6/rate());
      clock.after(duration,()=>{
        if (!ok) return;
        const reply=bus.transfer(0x77,bytes,n);
        ok=reply.ack && reply.data.length===n;
        if (ok) receive?.(reply.data);
      });
    }
    function read(reg,n,receive) {
      io([reg],0);
      io([],n,receive);
    }
    if (init) {
      if (!Number.isInteger(mode) || mode<0 || mode>3) throw Error('Use BMP085 oversampling mode 0–3.');
      curve=null;
      oss=mode;
      read(208,1,bytes=>{ok=bytes[0]===85;});
      read(170,22,bytes=>{
        const words=Array.from({length:11},(_,i)=>{
          const n=bytes[i*2]*256+bytes[i*2+1];
          return i>=3 && i<=5?n:n<<16>>16;
        });
        curve=DeckPressureCurve(words);
      });
    } else {
      if (method!=='readRawPressure') {
        io([244,46],0);
        duration+=5000;
        read(246,2,([a,b])=>{ut=a*256+b;});
      }
      if (method==='readPressure' || method==='readRawPressure') {
        io([244,52+(oss<<6)],0);
        duration+=[5000,8000,14000,26000][oss];
        read(246,3,([a,b,c])=>{up=(a*65536+b*256+c)>>(8-oss);});
      }
    }
    return {duration,result(){
      if (init) return Number(ok && !!curve);
      if (!ok) throw Error('No BMP180 reply during conversion.');
      if (method==='readRawTemperature') return ut;
      if (method==='readRawPressure') return up;
      if (method==='readTemperature') return ((curve.b5(ut)+8)>>4)/10;
      return curve.at(ut,oss).pressure(up);
    }};
  };
}
