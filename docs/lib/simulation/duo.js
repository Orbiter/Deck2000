'use strict';

// One controller per bench. Both firmware runtimes share virtual time,
// the electrical nets, peripheral state, PWM edges and body mechanics.
async function DeckDuo(spec,image,makeSensor,meter) {
  let now=0,wake,finished=false,failure='',complete=true;
  const {cycles,scale,fault}=spec;
  const robot=spec.leg?.side==='robot', playback=robot && spec.leg.playback;
  const continuous=spec.continuous===true && !playback;
  const leg=robot?DeckRobot(spec.fixture,spec.leg,200,meter,spec.terrain,continuous):spec.leg?DeckLeg(spec.fixture,spec.leg,200,'midpoint',meter):null;
  const [tof]=spec.sensors;
  const world=DeckEnvironment(spec,()=>robot?leg.rangePose(spec.rangeMount,spec.rangeDir):
    {origin:spec.rangeMount,dir:spec.rangeDir||[0,-1,0]});
  const scene=world.collisions;
  if (robot) leg.collisions(scene);
  let worldTime=0;
  function advanceScene(ms) {
    if (!scene || robot && enabled) return;
    const us=Math.round(ms*1000),fixed=robot?DeckMobileSolids(spec):[];
    while (worldTime+200<=us) {
      scene.step(.0002,worldTime,fixed);
      worldTime+=200;
    }
  }
  const events=[];
  const distance=DeckI2CInstrument(tof,world,(us,fn)=>{
    const at=us/1000;
    const i=events.findIndex(e=>e.at>at);
    events.splice(i===-1?events.length:i,0,{at,fn:()=>fn(us)});
  },meter);
  // A stopped live run exports the latest events in chronological order.
  const trace=[],traceCapacity=10000;
  let traceCount=0;
  let latest=[], nextCoast=Infinity;
  let coastEnd=null;
  const actions=[], serial=[], edges=[], voltage={...spec.rails};
  const log=text=>{
    serial.push({ms:now,text:String(text).slice(0,2048)});
    if (serial.length>150) serial.shift();
  };
  let input=[0,0,0], calibration=0, feedback=0, enabled=0, released=0;
  let identity=null, phase='Startup', lastControl=null, interval=null, missed=false, startPose;
  let observed=[0,0,0], invalid=false;
  const {outputs:pins,port,wire}=spec.duo;
  const commands=new Map();
  const servos=spec.servos.map(({id,input})=>({
    id,input,pin:pins.find(pin=>spec.gpio[pin]===input)??null,
    width:null,count:0,period:null,rise:null,min:null,max:null
  }));
  const shafts=leg?null:DeckServoSystem(spec,servos,500,null,meter);
  const motors=robot?spec.fixture.motors.map(id=>servos.find(s=>s.id===id)):[];
  function record(event,ms=now) {
    if (!robot) return;
    const s=leg.snapshot(false);
    trace[traceCount++%traceCapacity]={ms,event,rangeMm:world.snapshot(ms*1000).sensors[0].value??null,sampledUs:sensor.sampled,imuBytes:latest,
      outputUs:pins.map(pin=>commands.has(pin)?commands.get(pin)/1000:null),
      receivedUs:motors.map(m=>commands.has(m.pin)?m.width:null),targetDeg:s.command,angleDeg:s.angle,torqueMNm:s.torque,
      hipMm:s.position,orientation:s.quaternion,rollPitchDeg:s.attitude,feetN:s.normal,slipMm:s.slip,
      groundMm:s.groundMm,clearanceMm:s.clearanceMm,trimDeg:s.trimDeg,
      chassisN:s.chassis,supportN:s.supportN,supportNm:s.supportMoment,pushN:s.push,fallen:s.fallen};
  }
  function drive(pin,value,ms) {
    const net=spec.gpio[pin];
    if (voltage[net]===value) return;
    voltage[net]=value;
    edges.push({net,ms,value});
  }
  // Synchronous 50 Hz frame starts. Latch duty at the rising edge, measure
  // completed pulses at the routed input. A release can abort a partial pulse.
  let frame=Infinity,periodMs=20;
  const falls=new Map();
  function signals(end) {
    while (true) {
      const t=Math.min(frame,...falls.values(),events[0]?.at??Infinity,nextCoast);
      if (t>end) break;
      if (t===nextCoast) {
        leg.advanceTo(t);
        record('Passive',t);
        nextCoast+=20;
      }
      while (events[0]?.at===t) {
        advanceScene(t);
        if (robot) leg.advanceTo(t);
        events.shift().fn();
      }
      for (const [pin,at] of falls) if (at===t) {
        falls.delete(pin);
        drive(pin,0,t);
        for (const s of servos) if (s.pin===pin) {
          const width=s.width=Math.round((t-s.rise)*1000);
          leg?.receive(s.id,width,t);
          shafts?.receive(servos.indexOf(s),width,Math.round(t*1000));
          s.count++;
          s.min=Math.min(s.min??width,width);
          s.max=Math.max(s.max??width,width);
        }
      }
      if (t===frame) {
        if (robot) {leg.advanceTo(t); record('PWM',t);}
        for (const [pin,ns] of commands) if (ns) {
          drive(pin,3.3,t);
          falls.set(pin,t+ns/1e6);
          for (const s of servos) if (s.pin===pin) {
            if (s.rise!==null) s.period=(t-s.rise)*1000;
            s.rise=t;
          }
        }
        frame+=periodMs;
      }
    }
    if (edges.length>192) edges.splice(0,edges.length-192);
    advanceScene(end);
    leg?.advanceTo(end);
    shafts?.advanceTo(end*1000);
    now=end;
  }
  // Invert the mounting convention in duo.sample(). One g at rest.
  // The actual program performs scaling, calibration and feedback.
  const sensor=makeSensor(us=>{
    if (robot && !(enabled?['tilt','rate','invalid']:['moving']).includes(fault))
      return leg.sensor(us);
    const [roll,pitch,rate]=observed;
    const x=-Math.tan(pitch*Math.PI/180), y=-Math.tan(roll*Math.PI/180);
    const length=Math.hypot(x,y,1);
    return {accel:invalid?[0,0,0]:[x/length,y/length,1/length],gyro:[-rate,0,0]};
  },spec.imuBias);
  const reply=addr=>addr===spec.address && spec.bus.every(l=>l.connected) && !(enabled && fault==='loss') &&
    !(robot && fault==='break-sda' && now>=spec.leg.pushMs);
  const rangeConnected=()=>spec.bus.every(l=>l.range===l.upstream) &&
    !(robot && fault==='break-sda' && now>=spec.leg.pushMs);
  // Observe completed adapter calls without creating bus clock edges or
  // changing sensor reads, register pointers or the firmware clock.
  const transactions=[];
  function transfer(address,register,read,data) {
    const ack=data!==null;
    transactions.push({ms:now,address,register,read,ack,id:address===tof.address?tof.id:spec.imuId,
      bytes:read?[register]:ack?[register,data]:[],data:read && ack?data:[]});
    if (transactions.length>32) transactions.shift();
    return read?(ack?data.map(b=>b.toString(16).padStart(2,'0')).join(''):null):ack;
  }
  let pendingTrim=null;
  const board={
    log,
    trim(value) {
      if (Number.isFinite(value)) pendingTrim=value;
    },
    begin(port,sda,scl,hz,timeout) {
      if (port!==spec.duo.port || sda!==wire[0] || scl!==wire[1] || hz!==100000 || timeout!==10000)
        throw Error('Unsupported I²C configuration.');
      log('I²C'+port+' · '+(spec.duo.kind==='pico'?'GP4 / GP5':wire.join(' / '))+' · 100 kHz');
    },
    read(addr,reg,n) {
      if (addr===tof.address) {
        if (!rangeConnected()) {log('0x29 · NACK');return transfer(addr,reg,true,null);}
        if (!Number.isInteger(n) || n<1 || n>32) throw Error('Read 1–32 bytes.');
        distance.write([reg],now*1000);
        return transfer(addr,reg,true,distance.read(n,now*1000));
      }
      if (!reply(addr)) { log('0x68 · NACK'); record('NACK'); return transfer(addr,reg,true,null); }
      if (reg===0x3b && n===14) {
        observed=input.slice();
        if (!enabled) {
          if (fault==='moving') observed[2]=8;
          calibration++;
        } else {
          feedback++;
          interval=now-lastControl;
          lastControl=now;
          if (fault==='tilt') observed[0]=24;
          if (fault==='rate') observed[2]=120;
          invalid=fault==='invalid';
        }
      } else if (reg!==0x75 || n!==1) throw Error('Unsupported DUO register read.');
      sensor.write([reg],now*1000);
      const bytes=sensor.read(n,now*1000);
      if (robot && reg===0x3b) {
        latest=bytes;
        const word=i=>(bytes[i]<<24 | bytes[i+1]<<16)>>16;
        const deg=180/Math.PI;
        observed=[Math.atan2(-word(2),word(4))*deg,Math.atan2(-word(0),word(4))*deg,-word(8)/131]
          .map(n=>Math.round(n*100)/100);
        record('IMU');
      }
      if (reg===0x75) {
        if (fault==='identity') bytes[0]=0;
        identity=bytes[0];
        log('0x68 · ACK · WHO_AM_I 0x'+identity.toString(16).padStart(2,'0'));
        phase='Calibration';
      }
      return transfer(addr,reg,true,bytes);
    },
    write(addr,reg,value) {
      if (addr===tof.address) {
        if (!rangeConnected()) {log('0x29 · NACK');return transfer(addr,reg,false,null);}
        distance.write([reg,value],now*1000);
        return transfer(addr,reg,false,value);
      }
      if (!reply(addr)) return transfer(addr,reg,false,null);
      sensor.write([reg,value],now*1000);
      return transfer(addr,reg,false,value);
    },
    delay(ms) {
      if (!Number.isInteger(ms) || ms<0 || ms>15000) throw Error('Use a sleep of 0 to 15000 ms.');
      if (!continuous && now+ms>15000) throw Error('DUO tests allow 15 seconds of virtual time.');
      if (ms===17 && !feedback && !missed) {
        phase='Feedback';
        lastControl=now;
        if (robot && continuous) startPose={ms:now,y:leg.snapshot(false).position[1]};
        if (fault==='deadline') { missed=true; interval=61; return 61; }
      }
      if (ms===400 && feedback) phase='Centering';
      return ms;
    },
    attach(pin,hz,duty) {
      if (released || !pins.includes(pin) || hz!==50 || duty!==0 || commands.has(pin))
        throw Error('Unexpected PWM setup.');
      if (!enabled) {
        phase='Neutral';
        log(calibration+' calibration samples · PWM enabled');
        frame=now;
        leg?.start(now);
      }
      commands.set(pin,0);
      enabled++;
    },
    pulse(pin,ns) {
      if (!commands.has(pin) || !Number.isInteger(ns) || ns<=0 || ns>=20000000)
        throw Error('Invalid PWM command.');
      commands.set(pin,ns);
      if (robot && pin===pins.at(-1)) {
        leg.reportTrim(pendingTrim);
        pendingTrim=null;
        record(playback?'Reference':'Controller');
      }
    },
    release(pin) {
      if (!commands.delete(pin)) throw Error('Unexpected PWM release.');
      falls.delete(pin);
      servos.forEach((s,i)=>{if (s.pin===pin) shafts?.release(i,now*1000);});
      drive(pin,null,now);
      released++;
      if (!commands.size) {
        frame=Infinity;
        if (leg) {
          leg.release(now);
          coastEnd=now+(robot?1200:600);
          if (robot) {nextCoast=now+20; record('Release');}
        }
        log(released+' PWM channels released');
      }
    },
    releaseAll() {
      for (const pin of commands.keys()) board.release(pin);
    },
    // The external adapter uses six edge-aligned PCA9685 channels. The
    // register model sets both the attainable widths and the actual period.
    expander(bank,bytes) {
      const ack=spec.duo.bridge && rangeConnected();
      transactions.push({ms:now,address:0x40,register:bytes[0],read:false,ack,id:'duo-pwm',bytes,data:[]});
      if (transactions.length>32) transactions.shift();
      if (!ack) return false;
      bank.write(bytes[0],bytes);
      const pwm=bank.pwm;
      if (pwm[0]&16) {
        for (const pin of commands.keys()) commands.set(pin,0);
      } else if (bytes[0]>=6) {
        const pin=(bytes[0]-6)/4;
        if (!pins.includes(pin) || bytes.length!==5 || pwm[254]!==121 || bytes[1] || bytes[2])
          throw Error('Use DUO channels 0–5 with an edge-aligned 50 Hz pulse.');
        if (!commands.has(pin)) board.attach(pin,50,0);
        const stepNs=(pwm[254]+1)*40;
        periodMs=4096*stepNs/1e6;
        const width=pwm[bytes[0]+2]+256*pwm[bytes[0]+3];
        if (!width || width&4096) commands.set(pin,0);
        else board.pulse(pin,width*stepNs);
      }
      return true;
    },
    failed(message) { failure=message; log(message); record('Fault'); }
  };
  function schedule(ms,resume) {
    if (image.runtime!=='deck-ino') image.debugSession?.sleeping(now*1000,ms*1000);
    wake={at:now+ms,resume};
  }
  function finish() {
    if (commands.size) {
      const warning='Program ended with '+commands.size+' PWM channels still attached.';
      log(warning);
      failure=[failure,warning].filter(Boolean).join(' ');
      phase='Outputs attached';
    } else phase=failure?(enabled?'Shutdown':'Startup failed'):'Complete';
    finished=true;
  }
  // The recorded reference bypasses feedback commands on every target
  // after its own controller has calibrated on the live bus.
  function calibrated() {
    if (!playback || failure) return finish();
    log('Recorded level run · 1 cycle · 25%');
    for (const pin of pins) board.attach(pin,50,0);
    let index=0;
    function next() {
      const [ms,...widths]=image.reference[index];
      if (ms>now) return schedule(ms-now,next);
      if (widths[0]) {
        if (ms===4763) phase='Centering';
        else if (ms>1150) {
          phase='Reference';
          if (!feedback) lastControl=1550;
          if (!board.read(0x68,0x3b,14)) board.failed('No reply from IMU at 0x68');
        }
        if (!failure) {
          pins.forEach((pin,i)=>board.pulse(pin,widths[i]*1000));
          index++;
          return next();
        }
      }
      board.releaseAll();
      finish();
    }
    next();
  }
  if (!Number.isInteger(cycles) || cycles<1 || cycles>4 || !(typeof scale==='number' && scale>=0 && scale<=1))
    throw Error('Invalid DUO run settings.');
  if (image.runtime==='deck-ino') {
    DeckDuoArduino(spec,image,board,()=>now,schedule,calibrated);
  } else {
    const session=await DeckPythonSession(board,image.adapter,()=>now,schedule);
    const {source,live}=DeckDuoSource(image,spec,continuous);
    if (continuous) log(live?'Continuous gait · Pause or Stop to interrupt.':'Live run · custom program controls when it ends.');
    if (image.custom && !playback) {
      await session.execute('def bench_print(*items):\n    _deck.log(" ".join(str(item) for item in items))\n'+
        'guest = {"print":bench_print}\nexec(compile('+JSON.stringify(source)+', "duo.py", "exec"), guest)\nrun = guest["run"]');
    } else if (spec.guard) {
      await session.execute('def bench_print(*items):\n    _deck.log(" ".join(str(item) for item in items))\nprint = bench_print');
      await session.execute(source);
    } else await session.execute(source);
    const init=playback?'from machine import I2C, Pin\nfrom time import sleep_ms\n':'';
    const call=playback?'calibrate(I2C('+port+', sda=Pin('+wire[0]+'), scl=Pin('+wire[1]+'), freq=100000, timeout=10000), sleep_ms)':
      'run('+cycles+', '+scale+')';
    await session.start(()=>session.execute(init+'try:\n    '+call+'\nexcept (ValueError, OSError) as exc:\n    _deck.failed(str(exc))\n'),calibrated);
  }

  async function advance(ms) {
    if (!Number.isInteger(ms) || ms<0 || ms>100) throw Error('Invalid DUO time step.');
    const end=now+ms;
    let budget=200;
    while (!finished && wake.at<=end) {
      if (!budget--) throw Error('DUO program exceeded its event budget.');
      signals(wake.at);
      const resume=wake.resume;
      wake=null;
      await resume();
      if (image.debugSession?.paused) return;
    }
    if (!finished) signals(end);
    else if (coastEnd!==null) signals(Math.min(end,coastEnd));
  }
  function trigger(value) {
    if (value?.world) {
      world.change(value.world);
      if (actions.length<4096) actions.push({ms:now,value});
      else complete=false;
      return;
    }
    if (robot) {
      if (![-1,1].includes(value)) throw Error('Invalid DUO push.');
      if (now<1250 || !enabled) return;
      leg.shove(value*.4);
      if (actions.length<4096) actions.push({ms:now,value});
      else complete=false;
      return;
    }
    if (!Array.isArray(value) || value.length!==3 ||
        !value.every((n,i)=>Number.isFinite(n) && Math.abs(n)<=(i===2?150:30)))
      throw Error('Invalid DUO sensor input.');
    input=value.slice();
    if (actions.length<4096) actions.push({ms:now,value:input});
    else complete=false;
  }
  function snapshot(done=false) {
    const environment=world.snapshot(now*1000),mechanics=leg?.snapshot();
    if (startPose && now>startPose.ms)
      mechanics.meanForwardMmS=(startPose.y-mechanics.position[1])*1000/(now-startPose.ms);
    if (mechanics && environment.collisions) mechanics.collisions=environment.collisions;
    const offset=traceCount%traceCapacity;
    const rows=robot && done?(traceCount>traceCapacity?trace.slice(offset).concat(trace.slice(0,offset)):trace):undefined;
    return {now,complete,continuous,environment,rangeConnected:rangeConnected(),phase:finished && now<coastEnd?'Released':phase,failure,calibration,feedback,interval,identity,invalid,enabled,released,
      inertial:{[spec.imuId]:sensor.snapshot()},leg:mechanics,imuBytes:latest,trace:rows,traceOmitted:traceCount-trace.length,
      active:commands.size,observed:observed.slice(),input:input.slice(),serial:serial.slice(),
      readings:[],transactions:transactions.slice(),edges:edges.slice(),voltage:{...voltage},
      servos:(shafts?.snapshot().servos||servos).map(s=>({...s,command:commands.has(s.pin)?commands.get(s.pin)/1000:null}))};
  }
  function refreshSupply() {
    for (const [n,v] of Object.entries(spec.rails)) {
      const value=meter.voltage(n,v);
      if (value===voltage[n]) continue;
      voltage[n]=value;
      edges.push({net:+n,ms:now,value});
    }
  }
  return {advance,trigger,snapshot,actions,refreshSupply,get now(){return now;},
    get finished(){return finished && (coastEnd===null || now>=coastEnd);}};
}
