'use strict';

// Source assignments are personal, keyed by stable design and controller IDs.
// The manifest contains a VFS path, never runnable code or compiled state.
const DeckSources = (() => {
  const extension=mode=>DeckBehaviors.python(mode)?'.py':'.ino';
  const names={pi:'bench',esp8266:'ESP8266',esp12e:'ESP12E',esp32:'ESP32',nano:'Circuit',pico:'circuit',blink:'Blink',motion:'Motion',matrix:'Matrix',chain:'Chain',stride:'STRIDE',imu:'Gyro',duo:'duo'};
  function valid(path,mode) {
    return typeof path==='string' && path.startsWith('/') && path.toLowerCase().endsWith(extension(mode)) &&
      !/[\\\x00-\x1f\x7f]|\/\/|\/\.{1,2}(?:\/|$)/.test(path);
  }
  function open(vfs,id,{controller,mode,routing}) {
    if (!/^design-[a-f0-9]{32}$/.test(id) || !controller || !Object.hasOwn(names,mode)) throw Error('Select a supported personal circuit.');
    const fs=vfs.fileSystem, dir='/user_simulations/'+id+'/', manifest=dir+'source.json';
    const decode=file=>new TextDecoder('utf-8',{fatal:true}).decode(file.bytes);
    let original, loaded=false;
    async function read() {
      try { original=await fs.readFile(manifest); }
      catch (e) { if (e.code!=='ENOENT') throw e; original=null; }
      loaded=true;
      if (!original) return '';
      const data=JSON.parse(decode(original));
      if (data?.version===1 && data.path==='') return '';
      if (data?.version!==1 || data.controller!==controller || (data.mode!==mode &&
          !(mode==='nano' && ['blink','motion','matrix','chain','imu','stride'].includes(data.mode))) ||
          !valid(data.path,mode)) throw Error('Source assignment does not match this controller. Choose a program again.');
      return data.path;
    }
    async function source(path) {
      if (!valid(path,mode)) throw Error('Choose a '+extension(mode)+' file.');
      try {
        const file=await fs.readFile(path);
        if (file.bytes.length>65536) throw Error('Simulation accepts files up to 64 KiB.');
        return decode(file).replace(/\r\n?/g,'\n');
      } catch (e) { throw Error(e.code==='ENOENT'?'Assigned file is missing · '+path:e.message); }
    }
    async function assign(path) {
      if (!loaded) throw Error('Refresh the source assignment first.');
      if (path!=='') await source(path);
      await vfs.mkdir(dir);
      const data=JSON.stringify({version:1,controller,mode,path},null,2)+'\n';
      try {
        const mtime=await fs.write(manifest,data,{returnMtime:true,...(original?{expectedFile:original}:{exclusive:true})});
        original={mtime,bytes:new TextEncoder().encode(data),fileId:original?.fileId};
      } catch (e) {
        if (['EEXIST','ESTALE'].includes(e.code)) throw Error('Assignment changed elsewhere. Refresh before replacing it.');
        throw e;
      }
      return path;
    }
    async function copy(text=DeckSimulation.program(mode,routing).source) {
      if (!loaded) throw Error('Refresh the source assignment first.');
      await vfs.mkdir(dir);
      for (let n=1;n<=1000;n++) {
        const path=dir+names[mode]+(n===1?'':'-'+n)+extension(mode);
        try { await fs.write(path,text,{exclusive:true}); }
        catch (e) { if (e.code==='EEXIST') continue; throw e; }
        return assign(path);
      }
      throw Error('Too many program copies.');
    }
    const files=async()=>(await vfs.ls('/')).map(f=>'/'+f).filter(f=>valid(f,mode)).sort();
    return {read,source,assign,copy,files};
  }

  // Limit DUO to the offline adapter's imports and public operations. Keep
  // module initialization synchronous. The simulator calls run() itself.
  function checkDuo(source,pico=false) {
    const allowed={math:'acos atan2 cos degrees pi radians sin sqrt tan floor ceil',struct:'unpack',
      machine:'Pin PWM I2C',time:'ticks_ms ticks_diff sleep_ms'};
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
  let loading;
  function runtime() {
    if (typeof DeckLoadMicroPython!=='undefined') return Promise.resolve();
    return loading??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='lib/simulation/vendor/micropython.js';
      script.onload=resolve;
      script.onerror=()=>{loading=null;reject(Error('Could not load the offline MicroPython runtime.'));};
      document.head.append(script);
    });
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
    const url=URL.createObjectURL(new Blob([DeckLoadMicroPython.toString(),'\n(',pythonCheck.toString(),')()'],{type:'text/javascript'}));
    let worker,timer;
    try {
      await new Promise((resolve,reject)=>{
        worker=new Worker(url);
        timer=setTimeout(()=>reject(Error('MicroPython verification timed out.')),8000);
        worker.onmessage=({data})=>data?reject(Error(data)):resolve();
        worker.onerror=e=>reject(Error(e.message||'MicroPython compiler unavailable.'));
        worker.postMessage(source);
      });
    } finally {clearTimeout(timer);worker?.terminate();URL.revokeObjectURL(url);}
  }
  async function build(mode,path,source) {
    if (!valid(path,mode)) throw Error('Open a '+extension(mode)+' file for this controller.');
    source=source.replace(/\r\n?/g,'\n');
    if (source.includes('\0') || new TextEncoder().encode(source).length>65536) throw Error('Use UTF-8 text up to 64 KiB.');
    const original=DeckSimulation.program(mode), python=extension(mode)==='.py';
    if (python) {checkDuo(source,mode!=='duo');await verifyPython(source);}
    const compiled=python?{}:DeckCompile(source,mode);
    const inputs=await revision(mode,path,source);
    return {id:mode,clockHz:original.clockHz,...(python?original:compiled),source,path,inputs,custom:true};
  }
  async function revision(mode,path,source) {
    const compiler=extension(mode)==='.py'?[checkDuo]:[DeckCompile,DeckSketch,DeckSketchCPU,DeckNetwork,DeckController,DeckSimulation.create];
    const bytes=new TextEncoder().encode(JSON.stringify(['studio-1',mode,compiler.map(String),
      DeckSimulation.program(mode).inputs,path,source.replace(/\r\n?/g,'\n')]));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  }
  return {open,valid,extension,build,runtime,checkDuo,revision};
})();
