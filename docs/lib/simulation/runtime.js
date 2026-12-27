'use strict';

// Stable ordering for coincident events. A snapshot never advances a device.
// Time in this module is virtual microseconds, including fractional bit times.
function DeckClock(debug) {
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
      if (debug?.paused) {
        // A suspended instruction still owns this event's position ahead
        // of any GPIO or device changes scheduled for the same instant.
        if (task===false) queue.unshift(event);
        return;
      }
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

// Transport owns addressing, collision detection and the transaction trace.
// A switched target gets a fresh chip on each restart.
function DeckI2CBus(clock) {
  const fixed=new Map(),shutdown=new Map(),history=[];
  const valid=a=>Number.isInteger(a) && a>=8 && a<=119;
  function start(target) {
    // Scheduled callbacks from a previous power cycle cannot affect a new chip.
    const later=(at,fn)=>clock.after(at-clock.us,()=>{
      if (target.chip===chip) fn(at);
    });
    const chip=target.create(later);
    target.chip=chip;
  }
  function reset(pin,low) {
    const target=shutdown.get(pin);
    if (!target) return;
    if (low) target.chip=null;
    else if (!target.chip) {
      target.address=target.control.initial;
      start(target);
    }
    target.control.change(low);
  }
  function attach({id,address},create,control) {
    if (!valid(address) || control && !valid(control.initial)) throw Error('Invalid I²C address for '+id+'.');
    const target={id,address,control,create};
    if (control) {
      if (shutdown.has(control.pin)) throw Error('Shared XSHUT pin '+control.pin+'.');
      shutdown.set(control.pin,target);
      reset(control.pin,false);
    } else {
      if (fixed.has(address)) throw Error('Duplicate I²C address 0x'+address.toString(16)+'.');
      fixed.set(address,target);
      start(target);
    }
  }
  function lookup(address) {
    let found=fixed.get(address);
    for (const d of shutdown.values()) if (d.chip && d.address===address) {
      if (found) throw Error('I²C address collision at 0x'+address.toString(16)+'. Sequence XSHUT before addressing each sensor.');
      found=d;
    }
    return found;
  }
  function transfer(address,bytes,count) {
    const target=lookup(address),chip=target?.chip;
    if (chip && bytes.length) {
      const next=chip.newAddress?.(bytes);
      if (next!=null) {
        if (!target.control || !valid(next) || lookup(next) && next!==address) throw Error('Invalid or occupied range address.');
        target.address=next;
      } else chip.write(bytes,clock.us);
    }
    const register=chip?.register;
    const data=count && chip?chip.read(count,clock.us):[];
    history.push({ms:clock.now,address,register,read:!!count,ack:!!chip,id:target?.id,data,bytes:bytes.slice()});
    if (history.length>32) history.shift();
    return {data,ack:!!chip};
  }
  return {attach,transfer,history,reset,hasReset:pin=>shutdown.has(pin)};
}

function DeckDeviceBus({spec,clock,network,pose,world,dc,meter,devices}) {
  if (spec.i2c) for (const pin of [spec.i2c.sda,spec.i2c.scl])
    devices.reserve(pin,'GPIO '+pin+' is on the I²C bus.');
  const bus=DeckI2CBus(clock);
  const screens=[],gyros=new Map(),inertial=new Map();
  for (const kind of ['lcd','cyd']) if (spec.io?.[kind]) {
    const display=spec.io[kind],chip=DeckTextDisplay(kind);
    bus.attach(display,()=>chip);
    screens.push({id:display.id,chip});
  }
  for (const imu of spec.imus) {
    const {id,address}=imu,rates=[0,0,0];
    gyros.set(address,rates);
    devices.onInput('gyro',values=>rates.splice(0,3,...values),id);
    const device=DeckMPU6050(us=>{
      const sample=dc?.hopper?.imu(rates,us) || pose?.sample(id,us,rates) || {accel:[0,0,spec.terrain?spec.terrain.gravity/981:1],gyro:rates.slice()};
      if (spec.dc?.rover) dc.inertial(sample,us,pose?.mount(id,us));
      return sample;
    },imu.imuBias);
    inertial.set(id,device);
    bus.attach(imu,()=>device);
  }
  const oled=spec.oled?DeckOLED():null;
  if (oled) bus.attach(spec.oled,()=>({
    read:oled.read,
    write(bytes) {
      oled.write(bytes);
      if (!meter) return;
      const {on,ram}=oled.snapshot();
      let lit=0;
      if (on) for (let b of ram) while (b) {lit++;b&=b-1;}
      meter.activity(spec.oled.id,clock.now,lit/8192);
    }
  }));
  for (const sensor of spec.sensors) if (sensor.address!=null) {
    // The address in the plan is the final address after programming.
    const control=sensor.xshut==null?null:{
      pin:sensor.xshut,initial:0x29,
      change(low) {
        if (low) {
          meter?.activity(sensor.id,clock.now,0);
          world.report(sensor.id,clock.us,null,'Shutdown');
        }
        network.driveNet(spec.gpio[sensor.xshut],low?0:2.8,clock.now);
      }
    };
    bus.attach(sensor,later=>DeckI2CInstrument(sensor,world,later,meter),control);
  }
  for (const line of spec.bus) {
    network.driveNet(line.upstream,spec.logic,0);
    if (line.downstream!==line.upstream) network.driveNet(line.downstream,3.3,0);
  }
  return {...bus,
    inertial:()=>Object.fromEntries(Array.from(inertial,([id,device])=>[id,device.snapshot()])),
    rates:()=>Object.fromEntries(Array.from(gyros,([a,rates])=>[a,rates.slice()])),
    displays:()=>screens.map(({id,chip})=>({id,...chip.snapshot()})),
    oled:()=>oled?.snapshot()};
}

// One GPIO and PWM implementation for all language adapters. The board
// adapter translates its own pin modes and owns any extra PWM channels.
function DeckBoardIO(spec,clock,network,hardware,log) {
  const {devices,bus,dc,drive,command,readPulse,fanCommand}=hardware;
  const modes=new Map(),motors=new Map();
  function configure(pin,mode) {
    const bias=mode===5 || mode===9;
    const biasVoltage=mode===5?spec.logic:0;
    if (bias) mode=0;
    if (!Number.isInteger(pin) || !(pin in spec.gpio) || ![0,1,2].includes(mode))
      throw Error('Unsupported GPIO or mode at '+pin+'.');
    if (spec.wiperInputs?.includes(pin) && (mode || bias))
      throw Error('Keep the potentiometer wiper on a high-impedance ADC input.');
    devices.checkPin(pin,mode);
    if (motors.has(pin)) throw Error('GPIO '+pin+' already has PWM attached.');
    if (mode===2) io.checkPWM?.();
    if (!mode && modes.get(pin)===1) {
      dc?.cancel(pin);dc?.edge(pin,false);
      network.driveNet(spec.gpio[pin],null,clock.now);
    }
    io.cancel?.(pin);
    network.pull(spec.gpio[pin],bias?biasVoltage:null,clock.now);
    if (bus.hasReset(pin)) {
      if (bias) throw Error('Release XSHUT with a floating INPUT.');
      if (mode===2) throw Error('Do not attach PWM to XSHUT.');
      bus.reset(pin,mode===1);
    }
    modes.set(pin,mode);
    if (mode) drive(pin,false);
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
    devices.release(pin);
    network.driveNet(spec.gpio[pin],null,clock.now);
  }

  const io={
    modes,motors,dc,fanCommand,configure,drive,log,device:command,
    servoAttach:attach,servoWrite:pulse,servoDetach:release,release,
    checkFrequency(rate) {
      if (!spec.i2c || !Number.isInteger(rate) || rate<10000 || rate>400000) throw Error('Check I²C wiring and frequency.');
    },
    pulseIn(pin,level,timeout=1000000) {
      if (modes.get(pin)!==0) throw Error('Configure ECHO or the receiver as an input.');
      return readPulse(pin,level,timeout);
    },
    read(pin) {
      if (!modes.has(pin)) throw Error('Configure GPIO '+pin+' before reading.');
      network.advanceTo?.(clock.now);
      const v=network.voltage[spec.gpio[pin]];
      if (v==null) throw Error('GPIO '+pin+' is floating.');
      return v>=spec.logic*.6;
    },
    write(pin,value) {
      if (modes.get(pin)!==1) throw Error('Configure GPIO '+pin+' as OUTPUT before writing.');
      io.cancel?.(pin);
      drive(pin,value);
    }
  };
  return io;
}
