'use strict';

// Arduino subset on the shared virtual board. Only this adapter knows about
// the Wire return codes, serial buffer, analogWrite and sketch continuations.
function DeckArduinoProgram({target,spec,image,clock,network,devices,bus,io}) {
  const {dc,log,modes,motors,drive,release,configure,fanCommand}=io;
  let buffer='';
  const consoleRx=dc?.rx||[];
  let dropped=0;
  devices.onInput('serial',text=>{
    for (const ch of text) {
      if (consoleRx.length<64) consoleRx.push(ch.charCodeAt(0));
      else dropped++;
    }
  });
  const esp=target.ledc;
  const software=target.softwarePWM?DeckSoftPWM(clock,configure,drive,modes,motors):null;
  const ledc=esp?DeckLEDC(clock,configure,drive,release,motors):null;
  const nano=spec.mode==='nano'?DeckSoftPWM(clock,configure,drive,modes,motors):null;
  if (software || nano) io.cancel=(software||nano).cancel;
  if (ledc) io.checkPWM=()=>{
    if (motors.size>=8) throw Error('All eight simulated ESP32-S3 PWM channels are in use.');
  };
  let hz=0,address,tx=[],rx=[],finish;
  function begin(rate=100000) {
    io.checkFrequency(rate);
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
    device:io.device,read:io.read,write:io.write,
    servoAttach:io.servoAttach,servoWrite:io.servoWrite,servoDetach:release,release,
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
    pulseIn(pin,level,timeout=1000000) {
      const {duration,value}=io.pulseIn(pin,level,timeout);
      finish=()=>value;
      return {duration};
    },
    analogWrite(pin,duty) {
      if (pin===spec.fan?.pin) {
        if (!Number.isInteger(duty)) throw Error('Use integer PWM duty.');
        if (modes.get(pin)!==1) configure(pin,1);
        return fanCommand(pin,25000,duty/255);
      }
      if (software) return software.write(pin,duty);
      if (esp) return ledc.analogWrite(pin,duty);
      if (![3,5,6,9,10,11].includes(pin) ||
          !Number.isInteger(duty) || duty<0 || duty>255)
        throw Error('Use analogWrite on D3, D5, D6, D9, D10 or D11 with duty 0–255.');
      const hz=pin===5 || pin===6?980:490;
      if (!spec.dc?.inputs.includes(pin)) return nano.write(pin,duty,hz);
      if (modes.get(pin)!==1) configure(pin,1);
      dc.pwm(pin,hz,duty/255);
    },
    adc(pin,raw) {
      if (nano && Number.isInteger(pin) && pin>=0 && pin<6) pin+=14;
      if (!Number.isInteger(pin) || !(pin in spec.gpio) || (nano?pin<14 || pin>19:pin<1 || pin>10))
        throw Error(nano?'Select a Nano ADC pin A0–A5.':'Select an available ESP32-S3 ADC1 pin (GPIO1–10).');
      if (!modes.has(pin)) configure(pin,0);
      if (modes.get(pin)!==0) throw Error('Configure ADC1 as an input.');
      network.advanceTo?.(clock.now);
      const v=network.voltage[spec.gpio[pin]];
      if (v==null) throw Error('ADC1 input is floating.');
      if (v<0 || v>spec.logic+.00001) throw Error('ADC1 input exceeds the logic rails.');
      if (nano) {
        const rail=Object.keys(spec.rails).find(n=>spec.rails[n]===spec.logic);
        const reference=network.voltage[rail]??spec.logic;
        if (!(reference>0)) throw Error('Missing Nano ADC reference.');
        const counts=Math.round(Math.min(v/reference,1)*1023);
        network.adc[pin]=counts;
        return counts;
      }
      return Math.round(Math.min(v/3.1,1)*(raw?4095:3100));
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
  const resume=DeckSketch(image.custom?image:DeckCompile(spec.source,spec.mode),api,image.debugSession);
  function step() {
    const response=finish?.();
    finish=null;
    const duration=resume(clock.us,response);
    if (image.debugSession?.paused) return false;
    clock.after(duration,step);
  }
  clock.after(0,step);
  return ()=>({queued:consoleRx.length,dropped,buffer});
}

// One timed waveform per pin. The Nano adapter passes its modeled timer
// frequency. ESP8266 sketches can also set frequency and resolution.
// Reconfiguration invalidates pending edges. Pin checks and transitions
// are shared with the rest of the virtual board, including motor inputs.
function DeckSoftPWM(clock,configure,drive,modes,motors) {
  let range=255,hz=1000;
  const outputs=new Map();
  function write(pin,value,rate=hz) {
    if (!Number.isInteger(value) || value<0 || value>range)
      throw Error('Use an integer analogWrite duty of 0–'+range+'.');
    if (modes.get(pin)!==1 || motors.has(pin)) configure(pin,1);
    const previous=outputs.get(pin);
    const duty=value/range;
    if (previous?.duty===duty && previous.hz===rate) return;
    if (!value || value===range) {
      outputs.delete(pin);
      drive(pin,!!value);
      return;
    }
    const job={duty,hz:rate};
    outputs.set(pin,job);
    const period=1e6/rate;
    function rise() {
      if (outputs.get(pin)!==job) return;
      drive(pin,true);
      clock.after(period*duty,()=>{if (outputs.get(pin)===job) drive(pin,false);});
      clock.after(period,rise);
    }
    rise();
  }
  function frequency(value) {
    if (!Number.isInteger(value) || value<100 || value>40000)
      throw Error('Use a software PWM frequency of 100–40000 Hz.');
    if (value===hz) return;
    hz=value;
    for (const [pin,job] of outputs) write(pin,Math.round(job.duty*range));
  }
  function setRange(n) {
    if (!Number.isInteger(n) || n<15 || n>65535) throw Error('Use a PWM range of 15–65535.');
    range=n;
  }
  function resolution(bits) {
    if (!Number.isInteger(bits) || bits<4 || bits>16) throw Error('Use 4–16 bits for software PWM.');
    setRange(2**bits-1);
  }
  return {write,cancel:pin=>outputs.delete(pin),analogWriteFreq:frequency,
    analogWriteRange:setRange,analogWriteResolution:resolution};
}
