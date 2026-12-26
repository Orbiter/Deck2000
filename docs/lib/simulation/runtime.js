'use strict';

// Stable ordering for coincident events. A snapshot never advances a device.
// Time in this module is virtual microseconds, including fractional bit times.
function DeckClock() {
  let us=0;
  const queue=[];
  function after(delay,run) {
    if (!Number.isFinite(delay) || delay<0) throw Error('Invalid event delay.');
    const at=us+delay;
    let i=queue.length;
    while (i && queue[i-1].at>at) i--;
    queue.splice(i,0,{at,run});
  }
  async function advance(ms) {
    if (!Number.isFinite(ms) || ms<0 || ms>100) throw Error('Invalid simulation time step.');
    const end=Math.round((us+ms*1000)*1000)/1000;
    let budget=100000;
    while (queue.length && queue[0].at<=end) {
      if (!budget--) throw Error('Controller exceeded its event budget.');
      const event=queue.shift();
      us=event.at;
      const task=event.run();
      if (task?.then) await task;
    }
    us=end;
  }
  return {after,advance,get us(){return us;},get now(){return us/1000;}};
}

// A PWM servo observes completed pulses, including pulses produced with
// digitalWrite. Motion is determined independently by the received pulses.
function DeckPulse(input,receive) {
  let rise=null,previous=null;
  const state={...input,count:0,width:null};
  function edge(high,us) {
    if (high) {
      if (rise===null) rise=us;
    } else if (rise!==null) {
      const width=us-rise;
      if (width>=500 && width<=2500) {
        state.period=previous===null?null:rise-previous;
        previous=rise;
        state.width=width;
        state.min=Math.min(state.min??width,width);
        state.max=Math.max(state.max??width,width);
        state.count++;
        receive(width,us);
      }
      rise=null;
    }
  }
  return {edge,state,cancel(){rise=null;previous=null;state.width=state.period=null;}};
}

function DeckDeviceBus(spec,clock,network,pose,world,dc,meter) {
  const sensors=new Map(),history=[];
  const displays=[];
  for (const kind of ['lcd','cyd']) if (spec.io?.[kind]) {
    const {id,address}=spec.io[kind],chip=DeckTextDisplay(kind);
    sensors.set(address,{id,chip});
    displays.push({id,chip});
  }
  for (const {id,address} of spec.imus) {
    const rates=[0,0,0];
    const chip=DeckMPU6050(us=>{
      const sample=dc?.hopper?.imu(rates,us) || pose?.sample(id,us,rates) || {accel:[0,0,spec.terrain?spec.terrain.gravity/981:1],gyro:rates.slice()};
      if (spec.dc?.rover) dc.inertial(sample,us,pose?.mount(id,us));
      return sample;
    });
    sensors.set(address,{id,chip,rates});
  }
  const oled=spec.oled?DeckOLED():null;
  if (oled) sensors.set(spec.oled.address,{...spec.oled,chip:oled});
  const shutdown=new Map();
  function start(device) {
    const chip=DeckI2CInstrument(device,world,(at,fn)=>clock.after(at-clock.us,()=>{
      if (device.chip===chip) fn(at);
    }),meter);
    device.chip=chip;
  }
  // Carrier pull-ups enable all VL53L0X boards at the same reset address.
  // A low on XSHUT loses the assigned address and cancels pending samples.
  function reset(pin,low) {
    const d=shutdown.get(pin);
    if (!d) return;
    if (low) {
      d.chip=null;
      meter?.activity(d.id,clock.now,0);
      world.report(d.id,clock.us,null,'Shutdown');
    } else if (!d.chip) {
      d.address=0x29;
      start(d);
    }
    network.driveNet(spec.gpio[pin],low?0:2.8,clock.now);
  }
  for (const s of spec.sensors) if (s.address!=null) {
    const d={...s};
    if (s.xshut!=null) {
      shutdown.set(s.xshut,d);
      reset(s.xshut,false);
    } else {
      start(d);
      sensors.set(d.address,d);
    }
  }
  function lookup(address) {
    const fixed=sensors.get(address);
    const matches=[...shutdown.values()].filter(d=>d.chip && d.address===address);
    if (matches.length+(fixed?1:0)>1) throw Error('I²C address collision at 0x'+address.toString(16)+'. Sequence XSHUT before addressing each sensor.');
    return fixed||matches[0];
  }
  for (const line of spec.bus) {
    network.driveNet(line.upstream,spec.logic,0);
    if (line.downstream!==line.upstream) network.driveNet(line.downstream,3.3,0);
  }
  // Transactions have address/ACK and byte timing. The electrical waveform,
  // arbitration and clock stretching are outside this model.
  function transfer(address,bytes,count) {
    const target=lookup(address),chip=target?.chip;
    if (target?.xshut!=null && bytes[0]===0x8a && bytes.length===2) {
      const next=bytes[1];
      if (next<8 || next>119 || lookup(next) && next!==address) throw Error('Invalid or occupied range address.');
      target.address=next;
    } else if (chip && bytes.length) chip.write(bytes,clock.us);
    if (chip && chip===oled && bytes.length && meter) {
      const {on,ram}=chip.snapshot();
      let lit=0;
      if (on) for (let b of ram) while (b) {lit++;b&=b-1;}
      meter.activity(spec.oled.id,clock.now,lit/8192);
    }
    const register=chip?.register;
    const data=count && chip?chip.read(count,clock.us):[];
    history.push({ms:clock.now,address,register,read:!!count,ack:!!chip,id:target?.id,data,bytes:bytes.slice()});
    if (history.length>32) history.shift();
    return {data,ack:!!chip};
  }
  return {transfer,history,sensors,oled,shutdown,reset,displays};
}

// Console input is an explicit event. Keep the payload small and text
// only, with an optional line ending. No hardware ports are opened.
function DeckSerialInput(value) {
  return typeof value==='string' && value.length>0 && value.length<=64 &&
    /^[\x20-\x7e]*(?:\r\n?|\n)?$/.test(value);
}

async function DeckComponentRun(spec,image,processor,meter) {
  const clock=DeckClock(),network=DeckNetwork(spec,null,null,meter);
  const pulses=spec.servos.map((s,i)=>DeckPulse(s,(width,us)=>pose.receive(i,width,us)));
  const dc=spec.dc?DeckDrivetrain(spec,clock,network,meter):null;
  const pose=spec.servos.length || spec.mechanism?DeckServoSystem(spec,pulses.map(p=>p.state),500,dc,meter):null;
  if (dc?.hopper) {
    // Keep servo samples interleaved with cam integration, independently
    // of the size of the next UI step.
    function sample() {pose.advanceTo(clock.us);clock.after(500,sample);}
    clock.after(500,sample);
  }
  const mount=dc?.hopper?(id,us,source)=>dc.hopper.mount(pose.mount(id,us)||
    {origin:[0,-43.7,60],dir:[0,-1,0],basis:[[1,0,0],[0,0,1],[0,-1,0]]}):pose?.mount;
  const world=spec.environment?DeckEnvironment(spec,mount,dc):null;
  dc?.scene(world);
  const signals=world?DeckSignalSensors(spec,world,clock,network):null;
  const bus=DeckDeviceBus(spec,clock,network,pose,world,dc,meter);
  const instruments=DeckInstruments(spec,clock,network,bus,pulses,meter);
  const io=spec.io||{};
  const visual=DeckVisualDevices(spec,clock,network,meter);
  const comm=DeckCommunication(spec,clock,network,dc,meter);
  const consoleRx=dc?.rx||[];
  let dropped=0;
  const actions=[],serial=[],modes=new Map(),motors=new Map();
  let complete=true,buffer='',finished=false;
  const motion=spec.pirs.map(p=>{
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
    return {id:p.id,trigger};
  });
  const log=text=>{
    serial.push({ms:clock.now,text:String(text).slice(0,2048)});
    if (serial.length>100) serial.shift();
  };
  function trigger(value) {
    const pir=motion.find(p=>p.id===value?.id);
    const imu=[...bus.sensors.values()].find(p=>p.id===value?.id);
    if (value?.serial!==undefined) {
      if (spec.python || Object.keys(value).length!==1 || !DeckSerialInput(value.serial))
        throw Error('Invalid serial input.');
      for (const ch of value.serial) {
        if (consoleRx.length<64) consoleRx.push(ch.charCodeAt(0));
        else dropped++;
      }
    } else if (value?.io) comm.change(value.io);
    else if (dc && value?.dc) dc.change(value.dc);
    else if (world && value?.world) {world.change(value.world);signals.update();}
    else if (pir && value.motion===true) pir.trigger();
    else if (imu?.rates && Array.isArray(value.gyro) && value.gyro.length===3 &&
        value.gyro.every(n=>Number.isFinite(n) && Math.abs(n)<=250)) imu.rates.splice(0,3,...value.gyro);
    else throw Error('Invalid device input.');
    if (actions.length<4096) actions.push({ms:clock.now,value});
    else complete=false;
  }
  const esp=spec.mode==='esp32';
  const software=spec.softwarePWM?DeckSoftPWM(clock,configure,drive,modes,motors):null;
  const ledc=esp?DeckLEDC(clock,configure,drive,release,motors):null;
  function configure(pin,mode) {
    const bias=(esp || software || spec.python || spec.mode==='nano') && (mode===5 || mode===9);
    const biasVoltage=mode===5?spec.logic:0;
    if (bias) mode=0;
    if (!Number.isInteger(pin) || !(pin in spec.gpio) || ![0,1,2].includes(mode))
      throw Error('Unsupported GPIO or mode at '+pin+'.');
    if (spec.i2c && [spec.i2c.sda,spec.i2c.scl].includes(pin)) throw Error('GPIO '+pin+' is on the I²C bus.');
    if (spec.sts && [spec.sts.rx,spec.sts.tx].includes(pin)) throw Error('Reserved ST adapter pin.');
    if (comm.reserved(pin) || visual.reserved(pin,mode)) throw Error('GPIO '+pin+' is reserved for its peripheral.');
    if (motors.has(pin)) throw Error('GPIO '+pin+' already has PWM attached.');
    if (esp && mode===2 && motors.size>=8) throw Error('All eight simulated ESP32-S3 PWM channels are in use.');
    if (mode && io.rx?.data.pin===pin) throw Error('Receiver DATA is an input.');
    if (mode && spec.button?.pin===pin) throw Error('GPIO '+pin+' conflicts with the grounded switch.');
    if (mode && (spec.sensors.some(p=>p.pin===pin) || spec.dc?.encoders.includes(pin)))
      throw Error('GPIO '+pin+' conflicts with a sensor output.');
    if (!mode && modes.get(pin)===1) {
      dc?.cancel(pin);dc?.edge(pin,false);
      network.driveNet(spec.gpio[pin],null,clock.now);
    }
    software?.cancel(pin);
    if (esp || software || spec.python || spec.mode==='nano') network.pull(spec.gpio[pin],bias?biasVoltage:null,clock.now);
    if (bus.shutdown.has(pin)) {
      if (bias) throw Error('Release XSHUT with a floating INPUT.');
      if (mode===2) throw Error('Do not attach PWM to XSHUT.');
      bus.reset(pin,mode===1);
    }
    modes.set(pin,mode);
    if (mode) drive(pin,false);
  }
  function drive(pin,high) {
    if (high && bus.shutdown.has(pin)) throw Error('Release XSHUT with pinMode(pin, INPUT).');
    dc?.cancel(pin);dc?.edge(pin,high);
    network.driveNet(spec.gpio[pin],high?spec.logic:0,clock.now);
    signals?.edge(pin,high);
    instruments.edge(pin,!!high);
    comm.edge(pin,high);
    visual.edge(pin,high);
    for (const pulse of pulses) if (pulse.state.pin===pin) pulse.edge(high,clock.us);
  }
  function attach(pin) {
    if (spec.dc?.inputs.includes(pin)) throw Error('Use motor PWM on this pin.');
    configure(pin,2);
    const motor={width:1500};
    motors.set(pin,motor);
    function frame() {
      if (motors.get(pin)!==motor) return;
      drive(pin,true);
      clock.after(motor.width,()=>{if (motors.get(pin)===motor) drive(pin,false);});
      clock.after(20000,frame);
    }
    clock.after(0,frame);
  }
  function pulse(pin,width) {
    if (!motors.has(pin) || !Number.isFinite(width) || width<500 || width>2500)
      throw Error('Attach PWM and use 500–2500 µs in the simulation.');
    motors.get(pin).width=width;
  }
  function release(pin) {
    if (motors.get(pin)?.dc || motors.get(pin)?.bits) {dc?.cancel(pin);dc?.edge(pin,false);}
    if (!motors.delete(pin)) throw Error('No PWM attached to this pin.');
    modes.delete(pin);
    pulses.forEach((p,i)=>{
      if (p.state.pin!==pin) return;
      p.cancel();
      pose.release(i,clock.us);
    });
    network.driveNet(spec.gpio[pin],null,clock.now);
  }
  let hz=0,address,tx=[],rx=[],finish;
  function begin(rate=100000) {
    if (!spec.i2c || !Number.isInteger(rate) || rate<10000 || rate>400000) throw Error('Check I²C wiring and frequency.');
    hz=rate;
  }
  function transfer(addr,bytes,count) {
    if (!hz) throw Error('Start the I²C bus first.');
    finish=()=>{
      const reply=bus.transfer(addr,bytes,count);
      rx=reply.data.slice();
      return count?rx.length:reply.ack?0:2;
    };
    return {duration:Math.ceil(((bytes.length+count+1)*9+2)*1e6/hz)};
  }
  const barometer=DeckBMP085(clock,bus,()=>hz);
  const api={
    log,ledc,software,
    barometer(method,mode) {
      if (!hz) throw Error('Start the I²C bus first.');
      const task=barometer(method,mode);
      finish=task.result;
      return {duration:task.duration};
    },
    device(key,...args) {
      if (key.startsWith('UART.')) return (spec.sts?instruments:comm).uart(key.slice(5),args);
      return visual.command(key,args);
    },
    pinMode(pin,mode) {
      if (software) {
        if (mode===2 && pin===16 || mode===4 && pin!==16)
          throw Error('Use INPUT_PULLDOWN_16 only on GPIO16 and INPUT_PULLUP on other supported pins.');
        if (![0,1,2,4].includes(mode)) throw Error('Unsupported ESP8266 pin mode.');
        mode=mode===2?5:mode===4?9:mode;
      }
      if (spec.mode==='nano' && mode===2) mode=5;
      if (esp && mode===2) throw Error('Use INPUT, INPUT_PULLUP, INPUT_PULLDOWN or OUTPUT.');
      configure(pin,mode);
    },
    servoAttach:attach,servoWrite:pulse,servoDetach:release,release,
    pulseIn(pin,level,timeout=1000000) {
      const rf=io.rx?.data.pin===pin;
      if ((!rf && !signals) || modes.get(pin)!==0) throw Error('Configure ECHO or the receiver as an input.');
      const {duration,value}=rf?comm.pulse(level,timeout):signals.pulse(pin,level,timeout,spec.python);
      if (spec.python) return {duration,value};
      finish=()=>value;
      return {duration};
    },
    analogWrite(pin,duty) {
      if (pin===spec.fan?.pin) {
        if (!Number.isInteger(duty)) throw Error('Use integer PWM duty.');
        if (modes.get(pin)!==1) configure(pin,1);
        return instruments.fanCommand(pin,25000,duty/255);
      }
      if (software) return software.write(pin,duty);
      if (esp) return ledc.analogWrite(pin,duty);
      if (!spec.dc?.inputs.includes(pin) || ![3,5,6,9,10,11].includes(pin) ||
          !Number.isInteger(duty) || duty<0 || duty>255)
        throw Error('Use analogWrite on a motor input D3, D5, D6, D9, D10 or D11 with duty 0–255.');
      if (modes.get(pin)!==1) configure(pin,1);
      dc.pwm(pin,pin===5 || pin===6?980:490,duty/255);
    },
    motorPWM(pin,hz,value,init) {
      if (pin===spec.fan?.pin) {
        if (init) configure(pin,1);
        if (!Number.isInteger(value) || modes.get(pin)!==1) throw Error('Check fan PWM output.');
        return instruments.fanCommand(pin,hz,value/65535);
      }
      if (!spec.dc?.inputs.includes(pin) || !Number.isInteger(value) || value<0 || value>65535)
        throw Error('Use duty_u16 from 0 to 65535 on a motor input.');
      if (init) {
        configure(pin,2);
        motors.set(pin,{dc:true});
      } else if (!motors.get(pin)?.dc) throw Error('Motor PWM is detached.');
      dc.pwm(pin,hz,value/65535);
    },
    adc(pin,raw) {
      if (!Number.isInteger(pin) || !(pin in spec.gpio) || pin<1 || pin>10)
        throw Error('Select an available ESP32-S3 ADC1 pin (GPIO1–10).');
      if (!modes.has(pin)) configure(pin,0);
      if (modes.get(pin)!==0) throw Error('Configure ADC1 as an input.');
      const v=network.voltage[spec.gpio[pin]];
      if (v==null) throw Error('ADC1 input is floating.');
      if (v<0 || v>spec.logic+.00001) throw Error('ADC1 input exceeds the logic rails.');
      return Math.round(Math.min(v/3.1,1)*(raw?4095:3100));
    },
    read(pin) {
      if (!modes.has(pin)) throw Error('Configure GPIO '+pin+' before reading.');
      const v=network.voltage[spec.gpio[pin]];
      if (v==null) throw Error('GPIO '+pin+' is floating.');
      return v>=spec.logic*.6;
    },
    write(pin,value) {
      if (modes.get(pin)!==1) throw Error('Configure GPIO '+pin+' as OUTPUT before writing.');
      software?.cancel(pin);
      drive(pin,value);
    },
    serialBegin(){},serialAvailable:()=>consoleRx.length,serialRead:()=>consoleRx.shift()??-1,serialPeek:()=>consoleRx[0]??-1,
    serialByte(byte) {
      if (byte===10) {log(buffer);buffer='';}
      else if (byte!==13 && buffer.length<2048) buffer+=String.fromCharCode(byte);
    },
    wireBegin:esp || software?(sda=spec.wireDefaults?.[0],scl=spec.wireDefaults?.[1],rate)=>{
      const pair=spec.i2c;
      if (!pair || sda!==pair.sda || scl!==pair.scl)
        throw Error(pair?'Use Wire.begin('+pair.sda+', '+pair.scl+') for this circuit.':'No simulated I²C devices connected.');
      begin(rate);
      return 1;
    }:begin,
    wireClock(rate) {
      if ((esp || software) && !hz) throw Error('Start the I²C bus first.');
      begin(rate);
      return 1;
    },
    wireAddress(a){address=a;tx=[];},
    wireWrite(v){if (tx.length>=32) throw Error('Wire buffer full.');tx.push(v);},
    wireEnd:()=>transfer(address,tx,0),wireRequest:(a,n)=>transfer(a,[],n),wireRead:()=>rx.shift()??-1,wireAvailable:()=>rx.length
  };
  if (esp || software || spec.mode==='nano') {
    const resume=DeckSketch(image.custom?image:DeckCompile(spec.source,spec.mode),api);
    function step() {
      const response=finish?.();
      finish=null;
      clock.after(resume(clock.us,response),step);
    }
    clock.after(0,step);
  } else {
    await DeckPicoProgram(spec,image,clock,api,bus,()=>{finished=true;});
  }
  function snapshot() {
    return {...network.snapshot(),now:clock.now,complete,queued:consoleRx.length,dropped,servos:[],...pose?.snapshot(),
      serial:buffer?serial.concat({ms:clock.now,text:buffer}):serial.slice(),
      mobile:dc?.mobile(),environment:world?.snapshot(clock.us),drivetrain:dc?.snapshot(),
      rates:Object.fromEntries([...bus.sensors].filter(([,s])=>s.rates).map(([a,s])=>[a,s.rates.slice()])),
      displays:bus.displays.map(({id,chip})=>({id,...chip.snapshot()})),
      instruments:instruments.snapshot(),visual:visual.snapshot(),comm:comm.snapshot(),
      oled:bus.oled?.snapshot(),transactions:bus.history.slice()};
  }
  async function advance(ms) { await clock.advance(ms); pose?.advanceTo(clock.us); }
  return {snapshot,advance,actions,trigger,refreshSupply:network.refreshSupply,get now(){return clock.now;},get finished(){return finished;}};
}

// Share the offline MicroPython port and PWM/I²C shims with the DUO bench.
// Each sleep suspends the VM until the common clock reaches its wake event.
async function DeckPicoProgram(spec,image,clock,api,bus,done) {
  let notify,error,waitUs;
  const waiting=()=>new Promise(resolve=>{notify=resolve;});
  const mp=await DeckLoadMicroPython({
    get now(){return clock.now;},
    sleep(ms) {
      return new Promise(resolve=>{
        const duration=waitUs??ms*1000;
        waitUs=undefined;
        clock.after(duration,async()=>{
          const next=waiting();
          resolve();
          await next;
          if (error) throw error;
        });
        notify();
      });
    }
  });
  const board={
    log:api.log,
    peripheral(key,...args) {
      const result=api.device(key,...args);
      return result?.duration??result??0;
    },
    spi(hex) {
      if (hex.length>8192) throw Error('Limit SPI writes to 4096 bytes.');
      return api.device('SPI.write',...Array.from(hex.match(/../g)||[],s=>parseInt(s,16))).duration;
    },
    sendBytes(address,hex) {
      if (hex.length>64) throw Error('I²C writes accept up to 32 bytes.');
      return bus.transfer(address,Array.from(hex.match(/../g)||[],s=>parseInt(s,16)),0).ack;
    },
    delay(ms) {
      if (!Number.isInteger(ms) || ms<1 || ms>3600000) throw Error('Use sleep_ms with a positive integer.');
      return ms;
    },
    microseconds(us) {
      if (!Number.isInteger(us) || us<1 || us>1000000) throw Error('Use sleep_us between 1 and 1000000.');
      waitUs=us;
    },
    timePulse(pin,level,timeout) {
      const {duration,value}=api.pulseIn(pin,level,timeout);
      waitUs=duration;
      return value;
    },
    configure:api.pinMode,writePin:(pin,n)=>api.write(pin,!!n),readPin:pin=>Number(api.read(pin)),
    attach(pin,freq,ns) {
      if (freq!==50) throw Error('Choose 50 Hz servo PWM.');
      api.servoAttach(pin);
      api.servoWrite(pin,ns/1000);
    },
    motorPWM:api.motorPWM,
    pulse:(pin,ns)=>api.servoWrite(pin,ns/1000),release:api.release,
    begin(port,sda,scl,hz) {
      const pair=spec.i2c;
      if (!pair || pair.port!==port || pair.sda!==sda || pair.scl!==scl) throw Error('Check the I²C port and pin assignments.');
      api.wireBegin(hz);
    },
    write:(address,reg,value)=>bus.transfer(address,reg<0?[value]:[reg,value],0).ack,
    read(address,reg,size) {
      if (!Number.isInteger(size) || size<1 || size>32) throw Error('Read 1–32 bytes.');
      const reply=bus.transfer(address,reg<0?[]:[reg],size);
      return reply.ack?reply.data.map(v=>v.toString(16).padStart(2,'0')).join(''):null;
    }
  };
  mp.registerJsModule('_deck',board);
  await mp.runPython(image.adapter);
  await mp.runPython([
    'class GPIO:', '    IN = 0','    OUT = 1',
    '    PULL_UP = 5','    PULL_DOWN = 9',
    '    def __init__(self, number, mode=None, pull=None):','        self.number = number',
    '        if pull is not None:',
    '            if mode != GPIO.IN or pull not in (GPIO.PULL_UP, GPIO.PULL_DOWN):',
    '                raise ValueError("Use a supported pull on a GPIO input")',
    '            mode = pull',
    '        if mode is not None:','            _deck.configure(number, mode)',
    '    def value(self, level=None):','        if level is None:','            return _deck.readPin(self.number)',
    '        _deck.writePin(self.number, level)','VirtualMachine.Pin = GPIO',
    // A one-ms native sleep yields through Asyncify. The worker above
    // schedules the actual resume in virtual microseconds.
    'def sleep_us(us):','    _deck.microseconds(us)','    native_time.sleep_ms(1)',
    'VirtualTime.sleep_us = sleep_us',
    'def time_pulse_us(pin, level, timeout_us=1000000):',
    '    width = _deck.timePulse(pin.number, level, timeout_us)',
    '    native_time.sleep_ms(1)','    return width',
    'VirtualMachine.time_pulse_us = time_pulse_us',
    DeckPicoInterfaces(spec.mode==='pi'),
    'class ComponentPWM(VirtualMachine.PWM):',
    '    def __init__(self, pin, freq, duty_ns=None, duty_u16=None):',
    '        if duty_ns is not None and duty_u16 is not None:',
    '            raise ValueError("Choose one PWM duty format")',
    '        self.pin, self.hz, self.ratio = pin.number, freq, duty_u16',
    '        if duty_u16 is None:',
    '            _deck.attach(self.pin, freq, duty_ns)',
    '        else:',
    '            _deck.motorPWM(self.pin, freq, duty_u16, True)',
    '    def duty_u16(self, value=None):',
    '        if value is None: return self.ratio',
    '        _deck.motorPWM(self.pin, self.hz, value, False)',
    '        self.ratio = value',
    '    def duty_ns(self, ns):',
    '        if self.ratio is not None: raise ValueError("Use duty_u16 with motor PWM")',
    '        _deck.pulse(self.pin, ns)',
    'VirtualMachine.PWM = ComponentPWM',
    'def bench_print(*items):','    _deck.log(" ".join(str(item) for item in items))',
    'guest = {"print":bench_print}',
    'exec(compile('+JSON.stringify(image.custom?image.source:spec.source)+', "circuit.py", "exec"), guest)'
  ].join('\n'));
  const first=waiting();
  mp.runPython('guest["run"]()').then(()=>{done();notify();},e=>{error=e;notify();});
  await first;
  if (error) throw error;
}
