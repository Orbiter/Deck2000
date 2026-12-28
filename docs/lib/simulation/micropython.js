'use strict';

// Host verification and lazy loading are shared by all MicroPython targets.
// Only the selected board adapter is serialized into the simulation worker.
const DeckMicroPython=(()=>{
  // Limit each target to the offline adapter's imports and public operations. Keep
  // module initialization synchronous. The simulator calls run() itself.
  function checkDuo(source,pico=false) {
    const allowed={math:'acos atan2 cos degrees pi radians sin sqrt tan floor ceil',struct:'unpack',
      machine:pico?'Pin PWM I2C':'Pin PWM I2C duo_trim',time:'ticks_ms ticks_diff sleep_ms'};
    if (pico) {
      allowed.machine+=' time_pulse_us UART SPI';
      allowed.time+=' sleep_us';
      allowed.neopixel='NeoPixel';
      allowed.tm1637='TM1637';
    }
    const forbidden=new Set('globals locals vars dir eval exec open compile type object super help input breakpoint getattr setattr delattr memoryview js sys builtins micropython class async await yield global nonlocal'.split(' '));
    let entry=false;
    for (const [i,line] of source.split('\n').entries()) {
      const fail=msg=>{throw Error('Line '+(i+1)+' · '+msg);};
      // Triple quotes are accepted only as single-line documentation.
      if (/^\s*"""[^"]*"""\s*$/.test(line)) continue;
      if (line.includes('"""') || line.includes("'".repeat(3))) fail('Use a single-line string.');
      const code=line.replace(/#.*$|b?'(?:[^'\\]|\\.)*'|b?"(?:[^"\\]|\\.)*"/g,s=>s.startsWith('#')?'':'@');
      if (!code.trim() || /^\s*@$/.test(code)) {
        if (line.trim().startsWith('@')) fail('Decorators are unavailable.');
        continue;
      }
      const imports=code.match(/^\s*from (\w+) import ([\w, ]+)\s*$/);
      if (imports && Object.hasOwn(allowed,imports[1]) &&
          imports[2].split(',').every(n=>allowed[imports[1]].split(' ').includes(n.trim()))) continue;
      if (/\b(import|from)\b|\b_\w|\w@|["'\\;]|[^\x20-\x7e\t]/.test(code)) fail('Unsupported syntax or import in the '+(pico?'component':'DUO')+' profile.');
      for (const word of code.match(/[a-zA-Z_]\w*/g)||[]) if (forbidden.has(word)) fail(word+' is unavailable on the bench.');
      for (const [,method] of code.matchAll(/\.\s*([a-zA-Z_]\w*)/g))
        if (!(pico && ['IN','OUT','PULL_UP','PULL_DOWN','value','writeto','readfrom','duty_u16','write','read','any','numbers','number','brightness','fill','encode'].includes(method)) && !['append','extend','deinit','duty_ns','readfrom_mem','writeto_mem'].includes(method)) fail('Unsupported attribute '+method);
      if (!/^\s/.test(code) && !/^def \w+\([^()]*\):\s*$|^[A-Z][A-Z_0-9]*\s*=\s*(?:acos\()?[-+.,0-9xabcdefABCDEF() *\/]+$/.test(code))
        fail('Place controller logic inside a function.');
      if (pico?/^def run\(\):/.test(code):/^def run\(cycles(?:\s*=\s*\d+)?,\s*scale(?:\s*=\s*[.\d]+)?\):/.test(code)) entry=true;
    }
    if (!entry) throw Error(pico?'Expected def run() in the component program.':'Expected def run(cycles, scale) in the DUO program.');
  }
  async function runtime() {
    if (typeof DeckLoadMicroPython==='undefined') await DeckModules.load([DeckModules.python]);
    if (typeof DeckLoadMicroPython==='undefined') throw Error('Could not load the offline MicroPython runtime.');
  }
  async function pythonCheck() {
    onmessage=async({data})=>{
      try {
        const mp=await DeckLoadMicroPython({now:0});
        await mp.runPython('compile('+JSON.stringify(data)+', "duo.py", "exec")');
        postMessage('');
      } catch (e) { postMessage(e.message||String(e)); }
    };
  }
  async function verifyPython(source) {
    await runtime();
    const pool=DeckWorkers([DeckLoadMicroPython.toString(),'\n(',pythonCheck.toString(),')()'].join(''));
    try {
      const error=await pool.request(source,{timeout:8000,expired:'MicroPython verification timed out.',
        failed:'MicroPython compiler unavailable.'});
      if (error) throw Error(error);
    } finally {pool.close();}
  }
  async function compile(profile,source) {
    checkDuo(source,profile.component);
    await verifyPython(source);
    return {};
  }
  return Object.freeze({compile,checkDuo,load:runtime,ready:()=>typeof DeckLoadMicroPython!=='undefined'});
})();

// Share the offline MicroPython port and PWM/I²C shims with the DUO bench.
// Each sleep suspends the VM until the common clock reaches its wake event.
async function DeckPicoProgram({spec,image,clock,io,bus,done}) {
  const {configure,modes,motors,dc,fanCommand}=io;
  let waitUs;
  const board={
    log:io.log,
    peripheral(key,...args) {
      const result=io.device(key,...args);
      return result?.duration??result??0;
    },
    spi(hex) {
      if (hex.length>8192) throw Error('Limit SPI writes to 4096 bytes.');
      return io.device('SPI.write',...Array.from(hex.match(/../g)||[],s=>parseInt(s,16))).duration;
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
      const {duration,value}=io.pulseIn(pin,level,timeout);
      waitUs=duration;
      return value;
    },
    configure,writePin:(pin,n)=>io.write(pin,!!n),readPin:pin=>Number(io.read(pin)),
    attach(pin,freq,ns) {
      if (freq!==50) throw Error('Choose 50 Hz servo PWM.');
      io.servoAttach(pin);
      io.servoWrite(pin,ns/1000);
    },
    motorPWM(pin,hz,value,init) {
      if (pin===spec.fan?.pin) {
        if (init) configure(pin,1);
        if (!Number.isInteger(value) || modes.get(pin)!==1) throw Error('Check fan PWM output.');
        return fanCommand(pin,hz,value/65535);
      }
      if (!spec.dc?.inputs.includes(pin) || !Number.isInteger(value) || value<0 || value>65535)
        throw Error('Use duty_u16 from 0 to 65535 on a motor input.');
      if (init) {
        configure(pin,2);
        motors.set(pin,{dc:true});
      } else if (!motors.get(pin)?.dc) throw Error('Motor PWM is detached.');
      dc.pwm(pin,hz,value/65535);
    },
    pulse:(pin,ns)=>io.servoWrite(pin,ns/1000),release:io.release,
    begin(port,sda,scl,hz) {
      const pair=spec.i2c;
      if (!pair || pair.port!==port || pair.sda!==sda || pair.scl!==scl) throw Error('Check the I²C port and pin assignments.');
      io.checkFrequency(hz);
    },
    write:(address,reg,value)=>bus.transfer(address,reg<0?[value]:[reg,value],0).ack,
    read(address,reg,size) {
      if (!Number.isInteger(size) || size<1 || size>32) throw Error('Read 1–32 bytes.');
      const reply=bus.transfer(address,reg<0?[]:[reg],size);
      return reply.ack?reply.data.map(v=>v.toString(16).padStart(2,'0')).join(''):null;
    }
  };
  const session=await DeckPythonSession(board,image.adapter,()=>clock.now,(ms,resume)=>{
    const duration=waitUs??ms*1000;
    waitUs=undefined;
    image.debugSession?.sleeping(clock.us,duration);
    clock.after(duration,resume);
  });
  await session.execute([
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
  await session.start(()=>session.execute('guest["run"]()'),done);
}
