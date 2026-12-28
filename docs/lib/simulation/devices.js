'use strict';

// Console input is an explicit event. Keep the payload small and text
// only, with an optional line ending. No hardware ports are opened.
function DeckSerialInput(value) {
  return typeof value==='string' && value.length>0 && value.length<=64 &&
    /^[\x20-\x7e]*(?:\r\n?|\n)?$/.test(value);
}

// Shared by live device inputs and saved runs. Exactly one destination per
// event. Each receiving model checks its own protocol and available channels.
function DeckDeviceInput(value) {
  if (!value || typeof value!=='object' || Array.isArray(value)) return;
  const keys=Object.keys(value);
  if (keys.length===1) {
    const [key]=keys;
    if (key==='serial' && DeckSerialInput(value.serial)) return key;
    if (key==='touch' && Array.isArray(value.touch) && value.touch.length===2 &&
        value.touch.every(n=>Number.isInteger(n) && n>=0 && n<=100)) return key;
    if (['world','dc','io'].includes(key) && value[key] && typeof value[key]==='object') return key;
  }
  if (keys.length!==2 || !Object.hasOwn(value,'id') || typeof value.id!=='string') return;
  const operating=DeckOperatingInput(value);
  if (operating) return operating;
  if (value.motion===true) return 'motion';
  if (Array.isArray(value.gyro) && value.gyro.length===3 &&
      value.gyro.every(n=>Number.isFinite(n) && Math.abs(n)<=250)) return 'gyro';
}

// The offline worker receives these built-in models as code, separately
// from the plain routing data. The controller adapters are selected by firmware.js.
function DeckDeviceLibrary() {
  return [
    DeckClock,DeckDeviceSet,DeckDeviceInput,DeckSerialInput,DeckComponentDevices,
    DeckPower,DeckTransient,DeckNetwork,DeckOperatingInput,DeckTrackSplit,DeckSetTrack,
    DeckPulse,DeckDCInput,DeckDrivetrain,DeckHopper,DeckRoverContact,
    DeckI2CBus,DeckDeviceBus,DeckBoardIO,DeckMPU6050,DeckPwmBank,DeckInstruments,DeckInstrumentLabels,DeckMotionSensors,DeckSignalSensors,
    DeckTextDisplay,DeckOLED,DeckVisualDevices,DeckCommunication,DeckPeripheralInput
  ];
}

function DeckDynamicsLibrary() {
  return [DeckRigid,DeckMassSystem,DeckContactAxis,DeckSphereSolid,DeckCollisions,DeckMobileSolids,DeckBodyAxes,DeckBodyFrame,DeckStrideFloor,DeckActuator,DeckServoSystem,DeckKinematics,DeckTerrain,DeckWorldVector];
}
function DeckEnvironmentLibrary() {
  return [...DeckDynamicsLibrary(),DeckWorldFields,DeckWorldValid,DeckEnvironment,DeckPressureCurve,DeckConversion,DeckI2CInstrument];
}

// One set of subscriptions per run. A pin can feed several independent
// devices. An input or a reported field must have exactly one owner.
// Only built-in functions are registered. Wiring and VFS files supply data.
function DeckDeviceSet(clock) {
  const pins=new Map(),inputs=new Map(),readings=new Map(),actions=[];
  let complete=true;
  const reserved=new Map();
  function reserve(pin,reason='GPIO '+pin+' is reserved for its peripheral.',inputOnly=false) {
    if (!Number.isInteger(pin)) throw Error('Missing reserved pin.');
    if (reserved.has(pin)) throw Error('Conflicting devices on GPIO '+pin+'.');
    reserved.set(pin,{reason,inputOnly});
  }
  function checkPin(pin,mode) {
    const owner=reserved.get(pin);
    if (owner && (mode || !owner.inputOnly)) throw Error(owner.reason);
  }
  function onPin(pin,edge,release) {
    if (!Number.isInteger(pin)) throw Error('Missing device pin.');
    if (!pins.has(pin)) pins.set(pin,[]);
    pins.get(pin).push({edge,release});
  }
  function edge(pin,high) {
    const listeners=pins.get(pin);
    if (listeners) for (const listener of listeners) listener.edge(pin,high);
  }
  function release(pin) {
    const listeners=pins.get(pin);
    if (listeners) for (const listener of listeners) listener.release?.();
  }
  function onInput(kind,apply,id) {
    if (!inputs.has(kind)) inputs.set(kind,new Map());
    const targets=inputs.get(kind);
    if (targets.has(id)) throw Error('Duplicate '+kind+' input for '+id+'.');
    targets.set(id,apply);
  }
  function trigger(value) {
    const kind=DeckDeviceInput(value);
    const apply=inputs.get(kind)?.get(value?.id);
    if (!apply) {
      if (value?.serial!==undefined) throw Error('Invalid serial input.');
      if (value?.touch!==undefined) throw Error('Invalid display touch point.');
      throw Error('Invalid device input.');
    }
    apply(value[kind]);
    if (actions.length<4096) actions.push({ms:clock.now,value});
    else complete=false;
  }
  function observe(field,read) {
    if (readings.has(field)) throw Error('Duplicate simulation reading '+field+'.');
    readings.set(field,read);
  }
  function snapshot() {
    const frame=Object.create(null);
    for (const [field,read] of readings) frame[field]=read();
    return frame;
  }
  return {reserve,checkPin,onPin,edge,release,onInput,trigger,actions,observe,snapshot,get complete(){return complete;}};
}

// Both firmware families drive the same resolved devices. Preserve electrical
// ordering: update the output net before notifying its listeners, and finish
// the mechanical step before taking readings.
function DeckComponentDevices(spec,clock,network,meter) {
  const devices=DeckDeviceSet(clock);
  for (const {id,kind} of spec.controls||[])
    devices.onInput(kind,v=>network.operate(id,kind,v,clock.now),id);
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
  // One owner advances collisions on the corresponding mechanical clock.
  // Sensor sampling and display refreshes only read the resulting scene.
  const scene=world?.collisions;
  if (scene && !spec.dc?.rover && !dc?.hopper) {
    if (pose) pose.collisions(scene);
    function tick() {
      if (pose) pose.advanceTo(clock.us);
      else scene.step(.0005,clock.us-500);
      clock.after(500,tick);
    }
    clock.after(500,tick);
  }
  const context=Object.freeze({spec,clock,network,meter,devices,world,dc,pose,pulses});
  const signals=world?DeckSignalSensors(context):null;
  const bus=DeckDeviceBus(context);
  const instruments=DeckInstruments(context,bus);
  const visual=DeckVisualDevices(context);
  const comm=DeckCommunication(context);
  DeckMotionSensors(context);
  pulses.forEach((p,i)=>{
    // PCA9685 outputs drive their pulses directly via the channel index.
    if (p.state.pin==null) return;
    devices.onPin(p.state.pin,(_,high)=>p.edge(high,clock.us),()=>{
      p.cancel();
      pose.release(i,clock.us);
    });
  });
  if (dc) devices.onInput('dc',dc.change);
  if (world) devices.onInput('world',patch=>{world.change(patch);signals.update();});
  devices.observe('mobile',()=>dc?.mobile());
  devices.observe('environment',()=>world?.snapshot(clock.us));
  devices.observe('drivetrain',()=>dc?.snapshot());
  devices.observe('rates',bus.rates);
  if (spec.imus.length) devices.observe('inertial',bus.inertial);
  devices.observe('displays',bus.displays);
  if (spec.instruments || spec.fan || spec.relay || spec.sts || spec.ldo)
    devices.observe('instrumentData',instruments.snapshot);
  devices.observe('visual',visual.snapshot);
  devices.observe('comm',comm.snapshot);
  devices.observe('oled',bus.oled);
  devices.observe('transactions',()=>bus.history.slice());

  if (spec.button) devices.reserve(spec.button.pin,'GPIO '+spec.button.pin+' conflicts with the grounded switch.',true);
  for (const pin of spec.dc?.encoders||[]) devices.reserve(pin,'GPIO '+pin+' conflicts with a sensor output.',true);
  function drive(pin,high) {
    if (high && bus.hasReset(pin)) throw Error('Release XSHUT with pinMode(pin, INPUT).');
    dc?.cancel(pin);dc?.edge(pin,high);
    network.driveNet(spec.gpio[pin],high?spec.logic:0,clock.now);
    devices.edge(pin,!!high);
  }
  function command(key,...args) {
    if (key.startsWith('UART.')) return (spec.sts?instruments:comm).uart(key.slice(5),args);
    return visual.command(key,args);
  }
  function readPulse(pin,level,timeout) {
    if (spec.io?.rx?.data.pin===pin) return comm.pulse(level,timeout);
    if (!signals) throw Error('Configure ECHO or the receiver as an input.');
    return signals.pulse(pin,level,timeout,spec.python);
  }
  return {devices,bus,dc,pose,drive,command,readPulse,fanCommand:instruments.fanCommand};
}

// The processor owns execution and suspension. No firmware or VM state is
// kept in a plan, a worker bundle, or a later run of the same circuit.
async function DeckComponentRun(spec,image,processor,meter,target) {
  const clock=DeckClock(image.debugSession),network=DeckNetwork(spec,null,null,meter);
  const hardware=DeckComponentDevices(spec,clock,network,meter);
  const {devices,bus,pose}=hardware;
  const serial=[];
  let finished=false;
  const log=text=>{
    serial.push({ms:clock.now,text:String(text).slice(0,2048)});
    if (serial.length>100) serial.shift();
  };
  const io=DeckBoardIO(spec,clock,network,hardware,log);
  const output=await processor({target,spec,image,clock,network,devices,bus,io,done:()=>{finished=true;}});
  function snapshot() {
    const {queued=0,dropped=0,buffer}=output?.()||{};
    const motion=pose?.snapshot(),state=devices.snapshot();
    return {...network.snapshot(),now:clock.now,complete:devices.complete,queued,dropped,servos:[],...motion,
      serial:buffer?serial.concat({ms:clock.now,text:buffer}):serial.slice(),
      ...state,instruments:state.instrumentData?DeckInstrumentLabels(spec,state.instrumentData):{}};
  }
  async function advance(ms) {
    await clock.advance(ms);
    network.advanceTo?.(clock.now,!!image.debugSession);
    pose?.advanceTo(clock.us);
  }
  return {snapshot,advance,actions:devices.actions,trigger:devices.trigger,refreshSupply:network.refreshSupply,get now(){return clock.now;},get finished(){return finished;}};
}
