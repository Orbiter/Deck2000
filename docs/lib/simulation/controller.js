'use strict';

// Virtual Arduino calls for STRIDE and GY-521 sketches. All device events and
// blocking calls share one microsecond clock. No wall time or hardware I/O.
function DeckController(spec,image,makeSensor,meter) {
  const stride=spec.mode==='stride';
  const voltage={...spec.rails}, edges=[], actions=[], serial=[], rx=[];
  let us=0, nextCall=0, setup=true, complete=true, buffer='', halted=false;
  function edge(net,t,value) {
    if (net==null || voltage[net]===value) return;
    voltage[net]=value;
    edges.push({net,ms:t/1000,value});
  }
  function log(text) {
    serial.push({ms:us/1000,text});
    if (serial.length>100) serial.shift();
  }

  // Servo.attach order controls successive slots. Measure the pulse reaching
  // each input, even if the user's jumper order differs from the original.
  const channels=[], commands=new Map();
  const servos=(spec.servos||[]).map(({id,input})=>({
    id,input,pin:Number(Object.keys(spec.gpio).find(p=>spec.gpio[p]===input))||null,
    rise:null,period:null,width:null,min:null,max:null,count:0
  }));
  const shafts=stride?DeckServoSystem(spec,servos,500,null,meter):null;
  const scene=stride && spec.terrain && DeckCollisions(spec,DeckTerrain(spec.terrain),spec.environment);
  if (scene) shafts.collisions(scene);
  let nextPulse=stride?0:Infinity, slot=0, falling=false, frame=0;
  function pulse() {
    const pin=channels[slot], net=spec.gpio[pin];
    if (net==null) throw Error('Unmapped servo output D'+pin);
    edge(net,us,falling?0:5);
    for (const servo of servos) if (servo.input===net) {
      if (falling) {
        const width=servo.width=us-servo.rise;
        servo.min=Math.min(servo.min??width,width);
        servo.max=Math.max(servo.max??width,width);
        servo.count++;
        shafts.receive(servos.indexOf(servo),width,us);
      } else {
        if (servo.rise!==null) servo.period=us-servo.rise;
        servo.rise=us;
      }
    }
    if (!falling) nextPulse=us+commands.get(pin);
    else if (++slot===channels.length) {
      slot=0;
      frame+=20000;
      nextPulse=Math.max(frame,us);
    } else nextPulse=us;
    falling=!falling;
  }

  let gyro=[0,0,0], changedAt=0, previous=gyro;
  const device=stride?null:makeSensor(t=>({gyro:t<changedAt?previous:gyro,accel:[0,0,1]}),spec.imuBias);
  let hz=0, address, tx=[], incoming=[], repeated=false, transactions=[], reads=0;
  const ack=()=>spec.bus.every(line=>line.connected) && address===spec.address;
  if (spec.bus) for (const l of spec.bus) {
    voltage[l.upstream]=5;
    if (l.translated!=null) voltage[l.translated]=3.3;
  }
  // Serialize each byte MSB first. Each ninth clock belongs to the receiver.
  // Show both converter segments only where the physical jumpers reach them.
  function transfer(read,payload,stop,finish) {
    if (!hz) throw Error('Call Wire.begin() before using the bus.');
    if (!Number.isInteger(address) || address<0 || address>127) throw Error('Expected a 7-bit I²C address.');
    const found=ack(), start=us, period=1e6/hz;
    const register=read?device.register:payload[0];
    const bytes=found?(read?device.read(payload,us):payload):[];
    const data=[address*2+Number(read),...bytes];
    const restart=repeated;
    const duration=(data.length*9+2)*period;
    return wait(duration,()=>{
      let t=start;
      const line=(i,high)=>{
        const {upstream,translated}=spec.bus[i];
        edge(upstream,t,high?5:0);
        edge(translated,t,high?3.3:0);
      };
      line(0,true); line(1,true);
      t+=period/2; line(0,false);
      t+=period/2;
      for (let j=0;j<data.length;j++) {
        for (let i=7;i>=-1;i--) {
          line(1,false);
          line(0,i>=0?!!(data[j]&(1<<i)):!found || (read && j===data.length-1));
          t+=period/2; line(1,true); t+=period/2;
        }
      }
      line(1,false); line(0,!stop);
      if (stop) { t+=period/2; line(1,true); t+=period/2; line(0,true); }
      repeated=!stop && found;
      transactions.push({start,end:us,address,register,read,restart,stop,ack:found,bytes:bytes.slice()});
      if (transactions.length>6) transactions.shift();
      return finish(found,bytes);
    });
  }

  // Wire's sketch has no mutable guest state across its blocking API calls.
  // Re-enter its current function after a wait, returning the memoized results
  // of completed calls. Each actual bus transaction and print happens once.
  const yieldCall={};
  let history=[], cursor=0, pending=null;
  function wait(duration,finish) {
    nextCall=us+duration;
    pending=finish;
    throw yieldCall;
  }
  const api={
    cos:Math.cos,sin:Math.sin,atan2:Math.atan2,acos:Math.acos,
    millis:()=>Math.floor(us/1000),
    delay(ms) {
      // STRIDE delays only at the end of loop(). Its static variables must
      // survive across calls. The gyro sketch also waits partway through setup.
      if (stride) { nextCall=us+ms*1000; return; }
      if (!ack() && ms===1000) { halted=true; nextCall=Infinity; throw yieldCall; }
      return wait(ms*1000,()=>undefined);
    },
    serialBegin(baud) { if (!custom && baud!==115200) throw Error('Unsupported virtual baud rate'); },
    serialRead:()=>rx.shift()??-1, serialAvailable:()=>rx.length,
    serialByte(value) {
      if (value===10) { log(buffer.trimEnd()); buffer=''; }
      else if (buffer.length<2048) buffer+=String.fromCharCode(value);
    },
    serialNumber(value) { buffer+=value.toFixed(2); },
    servoAttach(pin) {
      if (!Number.isInteger(pin) || !Object.hasOwn(spec.gpio,pin) || commands.has(pin)) throw Error('Unknown or duplicate servo output');
      if (!channels.length) nextPulse=frame=us;
      channels.push(pin);
      commands.set(pin,1500);
      edge(spec.gpio[pin],us,0);
    },
    servoDetach(pin) {
      if (!commands.delete(pin)) throw Error('No PWM attached to this pin.');
      const index=channels.indexOf(pin),net=spec.gpio[pin];
      channels.splice(index,1);
      edge(net,us,null);
      servos.forEach((s,i)=>{
        if (s.input!==net) return;
        s.rise=s.width=s.period=null;
        shafts.release(i,us);
      });
      // Keep the remaining channels in attach order. Dropping the active
      // channel cancels its pending edge, including a partial pulse.
      if (index<slot) slot--;
      else if (index===slot) {
        falling=false;
        if (!channels.length) nextPulse=Infinity;
        else if (slot===channels.length) {
          slot=0;
          nextPulse=Math.max(us,frame+=20000);
        } else nextPulse=Math.max(us,frame);
      }
    },
    servoWrite(pin,width) {
      if (!commands.has(pin) || !Number.isInteger(width) || width<500 || width>2500) throw Error('Invalid virtual servo command');
      commands.set(pin,width);
    },
    wireBegin() { hz=100000; },
    wireClock(rate) {
      if (rate!==100000) throw Error('Only the 100 kHz guide bus is supported.');
      hz=rate;
    },
    wireAddress(value) { address=value; tx=[]; },
    wireWrite(value) { if (tx.length>=32) throw Error('Wire buffer full'); tx.push(value); },
    wireEnd(stop) {
      return transfer(false,tx,!!stop,found=>{
        if (found) device.write(tx,us);
        return found?0:2;
      });
    },
    wireRequest(target,count) {
      address=target;
      return transfer(true,count,true,(found,bytes)=>{
        incoming=bytes;
        if (found) reads++;
        return incoming.length;
      });
    },
    wireRead:()=>incoming.shift()??-1,wireAvailable:()=>incoming.length
  };
  const env=stride?api:Object.fromEntries(Object.entries(api).map(([name,fn])=>[name,(...args)=>{
    if (cursor<history.length) return history[cursor++];
    const value=fn(...args);
    history.push(value);
    cursor++;
    return value;
  }]));
  const custom=image.runtime==='deck-ino';
  const guest=custom?null:new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(image.wasm)),{env}).exports;
  // The bytecode VM resumes at the blocking call, with all locals intact.
  const sketch=custom && DeckSketch(image,Object.fromEntries(Object.entries(api).map(([name,fn])=>[name,(...args)=>{
    try { return fn(...args); }
    catch (error) {
      if (error!==yieldCall) throw error;
      return {duration:nextCall-us};
    }
  }])),image.debugSession);
  if (custom) nextPulse=Infinity;
  function invoke() {
    if (custom) {
      const response=pending?.();
      pending=null;
      nextCall=us+sketch(us,response);
      return;
    }
    if (pending) { history.push(pending()); pending=null; }
    cursor=0;
    nextCall=Infinity;
    try {
      if (setup) guest.startSketch();
      else guest.loopOnce();
    } catch (error) {
      if (error!==yieldCall) throw error;
      return;
    }
    history=[];
    if (setup || !stride || (rx.length && nextCall===Infinity)) nextCall=us;
    setup=false;
  }
  function advance(ms) {
    if (!Number.isFinite(ms) || ms<0 || ms>100) throw Error('Invalid simulation time step');
    const end=us+Math.round(ms*1000);
    let count=0;
    while (Math.min(nextCall,nextPulse)<=end) {
      if (++count>5000) throw Error('Controller exceeded its event budget.');
      us=Math.min(nextCall,nextPulse);
      if (us===nextCall) invoke();
      else pulse();
      if (image.debugSession?.paused) break;
    }
    if (!image.debugSession?.paused) us=end;
    shafts?.advanceTo(us);
    // Keep the scope history independent of the worker's step size.
    // The last I²C read remains visible while the sketch is idle.
    const limit=stride?256:1024;
    if (edges.length>limit) edges.splice(0,edges.length-limit);
  }
  function trigger(value) {
    if (stride) {
      if (!['1','4','x'].includes(value)) throw Error('Unknown STRIDE command');
      rx.push(value.charCodeAt(0));
      if (nextCall===Infinity) nextCall=us;
    } else {
      if (!Array.isArray(value) || value.length!==3 || !value.every(n=>Number.isFinite(n) && Math.abs(n)<=250))
        throw Error('Invalid angular rate');
      if (us!==changedAt) previous=gyro;
      gyro=value.slice(); changedAt=us;
    }
    if (actions.length<4096) actions.push({ms:us/1000,value});
    else complete=false;
  }
  function snapshot() {
    const common={now:us/1000,complete,voltage:{...voltage},serial:buffer && image?.custom?serial.concat({ms:us/1000,text:buffer}):serial.slice(),readings:[],edges:edges.slice()};
    return stride?{...common,...shafts.snapshot(),...scene?{environment:{values:spec.environment,center:0,sensors:[],collisions:scene.snapshot()}}:{},frame:frame/20000}:
      {...common,gyro:gyro.slice(),transactions:transactions.slice(),reads,halted,sampled:device.sampled};
  }
  function refreshSupply() {
    for (const [n,v] of Object.entries(spec.rails)) edge(+n,us,meter.voltage(n,v));
  }
  return {advance,trigger,snapshot,actions,refreshSupply,get now(){return us/1000;}};
}
