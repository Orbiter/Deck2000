'use strict';

// Shared by the static workspace and the optional desktop compiler. A build
// is a snapshot of a physical target, never a simulation instruction stream.
const DeckFirmwareBuild=(()=>{
  const board='electronics_arduino_nano_v3';
  const profiles=Object.freeze(['atmega328','atmega328old'].map(cpu=>Object.freeze({
    id:'nano-'+cpu,board,label:cpu==='atmega328'?'ATmega328P':'ATmega328P (Old Bootloader)',
    fqbn:'arduino:avr:nano:cpu='+cpu,core:'arduino:avr',version:'1.8.8',
    chip:'atmega328p',clock:16000000,flash:30720,ram:2048,format:'hex'
  })));
  const folder='/firmware_builds/';
  const encode=text=>new TextEncoder().encode(text);
  const bytesHex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
  const digest=async bytes=>bytesHex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
  const hash=text=>digest(encode(text));
  // Native messaging and exported JSON may reorder object keys.
  const canonical=data=>JSON.stringify(data,(_,value)=>value && typeof value==='object' && !Array.isArray(value)?
    Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
  function check(condition,message) {if (!condition) throw Error(message);}
  function profile(id) {
    const target=profiles.find(p=>p.id===id);
    check(target,'Unknown firmware build profile.');
    return target;
  }
  function source(text) {
    check(typeof text==='string' && text.trim() && !text.includes('\0') && encode(text).length<=65536 &&
      new TextDecoder('utf-8',{ignoreBOM:true}).decode(encode(text))===text,'Use a non-empty UTF-8 sketch up to 64 KiB.');
  }
  const short=(s,max=128)=>typeof s==='string' && s.length>0 && s.length<=max && !/[\x00-\x1f]/.test(s);
  // Only these optional library directories are exposed to the compiler.
  // Header hints cover the examples, including their companion libraries.
  const libraries=Object.freeze({
    Servo:['Servo.h'],TM1637:['TM1637Display.h'],Adafruit_NeoPixel:['Adafruit_NeoPixel.h'],
    Adafruit_BMP085_Library:['Adafruit_BMP085.h'],
    Adafruit_Unified_Sensor:['Adafruit_Sensor.h','Adafruit_BMP085.h'],
    Adafruit_ST7735_and_ST7789_Library:['Adafruit_ST7735.h','Adafruit_ST7789.h'],
    Adafruit_GFX_Library:['Adafruit_GFX.h','Adafruit_ST7735.h','Adafruit_ST7789.h'],
    Adafruit_BusIO:['Adafruit_BMP085.h','Adafruit_GFX.h','Adafruit_ST7735.h','Adafruit_ST7789.h','Adafruit_I2CDevice.h']
  });
  function builderStatus(info,text='') {
    check(info?.type==='deck2000.builder' && info.version===1 && Array.isArray(info.profiles) &&
      Array.isArray(info.libraries) && info.libraries.length<=Object.keys(libraries).length &&
      info.libraries.every(l=>short(l) && Object.hasOwn(libraries,l.split('@')[0]) && /^[\w]+@[\w.+-]+$/.test(l)) &&
      (info.problem?short(info.problem,512):info.problem==='' && short(info.cli) && short(info.compiler) &&
        info.profiles.length===profiles.length && profiles.every(p=>info.profiles.includes(p.fqbn) &&
          info.core===p.core+'@'+p.version)),'Unexpected local builder response. Update the helper and reload the extension.');
    const headers=new Set(Array.from(String(text).matchAll(/^\s*#\s*include\s*[<"]([\w.-]+)[>"]/gm),m=>m[1]));
    const installed=new Set(info.libraries.map(l=>l.split('@')[0]));
    const missing=Object.entries(libraries).filter(([id,names])=>!installed.has(id) && names.some(h=>headers.has(h)));
    return {ready:!info.problem,missing:missing.map(([id])=>id.replaceAll('_',' '))};
  }
  function inputs(target,text,name,context) {
    source(text);
    check(short(name,255) && !/[\\/]/.test(name) && /\.ino$/i.test(name),'Open a single .ino file.');
    check(/^[0-9a-f]{64}$/.test(context),'Missing circuit revision.');
    return hash(JSON.stringify(['deck-build-1',target,name,context,text]));
  }
  const identifier=id=>typeof id==='string' && /^[a-f0-9]{32}$/.test(id);
  async function request(profileId,text,name,context) {
    const target=profile(profileId);
    return {type:'deck2000.build.request',version:1,id:bytesHex(crypto.getRandomValues(new Uint8Array(16))),
      profile:profileId,name,context,source:text,inputs:await inputs(target,text,name,context)};
  }
  // A reopened wiring template gets a fresh copy ID. Everything else,
  // including personal design identity and unsaved edits, belongs to the build.
  async function draft(snapshot,profileId) {
    const {plan,path,buffer,text,locked,changed,temporary}=snapshot;
    check(plan?.mode==='nano' && buffer && !locked && !changed && /\.ino$/i.test(path),
      'Stop simulation and open the assigned Nano .ino draft first.');
    const {id,...circuit}=plan.base.document;
    const context=await hash(JSON.stringify([temporary?null:id,circuit,plan.base.state,
      plan.controller,plan.mode,path]));
    return request(profileId,text,path.split('/').pop(),context);
  }
  async function validate(req) {
    check(req?.type==='deck2000.build.request' && req.version===1 && identifier(req.id) &&
      Object.keys(req).sort().join(',')==='context,id,inputs,name,profile,source,type,version','Invalid firmware build request.');
    const target=profile(req.profile);
    check(await inputs(target,req.source,req.name,req.context)===req.inputs,'The build request changed.');
    return target;
  }
  // The classic Nano has one contiguous application range starting at zero.
  // Reject bootloader records, address extensions, holes and trailing data.
  function decodeHex(text,target) {
    check(typeof text==='string' && text.length<=120000,'Invalid HEX image size.');
    const lines=text.replace(/\r?\n$/,'').split(/\r?\n/);
    check(lines.pop()===':00000001FF' && lines.length,'Missing HEX end record.');
    const image=[];
    for (const line of lines) {
      check(/^:(?:[0-9A-Fa-f]{2}){6,260}$/.test(line),'Invalid Intel HEX record.');
      const bytes=line.slice(1).match(/../g).map(s=>parseInt(s,16));
      check(bytes.length===bytes[0]+5 && bytes[3]===0 && (bytes.reduce((a,b)=>a+b,0)&255)===0,
        'Invalid HEX record type, length or checksum.');
      check(bytes[1]*256+bytes[2]===image.length,'Overlapping or discontiguous HEX image.');
      check(image.length+bytes[0]<=target.flash,'Firmware exceeds the Nano application region.');
      image.push(...bytes.slice(4,-1));
    }
    return Uint8Array.from(image);
  }
  function inspectHex(text,target) {
    return decodeHex(text,target).length;
  }
  async function finish(req,result) {
    const target=await validate(req);
    const {cli,compiler,core,libraries,diagnostics,success,log,ram,flash,hex}=result;
    check(typeof success==='boolean' && short(cli) && short(compiler) && short(core) &&
      Array.isArray(libraries) && libraries.length<=100 && libraries.every(l=>short(l,256)) &&
      Array.isArray(diagnostics) && diagnostics.length<=100 && diagnostics.every(d=>
        ['error','warning','note'].includes(d.severity) && short(d.file,255) && short(d.message,2048) &&
        Number.isSafeInteger(d.line) && d.line>=0 && Number.isSafeInteger(d.column) && d.column>=0) &&
      typeof log==='string' && log.length<=16384 && Number.isSafeInteger(result.time) && result.time>0,
      'Malformed compiler report.');
    let artifact=null;
    if (success) {
      check(core===target.core+'@'+target.version && compiler!=='unknown' && cli!=='unknown' &&
        !diagnostics.some(d=>d.severity==='error'),'Compiler report does not match the target.');
      check(Number.isSafeInteger(ram) && ram>=0 && ram<=target.ram && inspectHex(hex,target)===flash,
        'Firmware size differs from the compiler report or exceeds capacity.');
      artifact={name:'DeckSketch.ino.hex',format:target.format,bytes:hex.length,sha256:await hash(hex),
        start:0,endExclusive:flash,hex};
    } else check(!hex && !flash && !ram,'Failed builds cannot include firmware.');
    const data={type:'deck2000.build.result',version:1,request:req,sourceSha256:await hash(req.source),time:result.time,
      target,cli,compiler,core,libraries,diagnostics,log,success,ram:ram||0,flash:flash||0,artifact};
    return {...data,digest:await hash(canonical(data))};
  }
  async function verify(record,expected) {
    check(record?.type==='deck2000.build.result' && record.version===1,'Select a Deck2000 compiler result.');
    const req=record.request;
    if (expected) check(expected.id===req?.id && expected.inputs===req.inputs,'This result belongs to another request.');
    const checked=await finish(req,{...record,hex:record.artifact?.hex});
    check(canonical(checked)===canonical(record),'Build integrity check failed. Rebuild the sketch.');
    return checked;
  }
  function parse(json) {
    check(typeof json==='string' && json.length<=650000,'Build record too large.');
    try {return JSON.parse(json);} catch {throw Error('Invalid build JSON.');}
  }
  function history(vfs) {
    function path(id) {
      check(identifier(id),'Invalid build ID.');
      return folder+id+'.json';
    }
    async function read(id) {
      const result=await verify(parse(await vfs.get(path(id))));
      check(result.request.id===id,'Unexpected build ID.');
      return result;
    }
    async function save(record,expected) {
      const result=await verify(record,expected);
      await vfs.put(path(result.request.id),JSON.stringify(result),{exclusive:true});
      return result;
    }
    async function list() {
      const records=[];
      for (const file of await vfs.ls('/')) {
        const match=/^firmware_builds\/([a-f0-9]{32})\.json$/.exec(file);
        if (!match) continue;
        const id=match[1];
        try {
          const {request,time,success,digest}=await read(id);
          records.push({id,time,name:request.name,success,profile:request.profile,inputs:request.inputs,digest});
        } catch {records.push({id,time:0,invalid:true});}
      }
      return records.sort((a,b)=>b.time-a.time);
    }
    async function latest(inputs,expected) {
      const matches=(await list()).filter(row=>row.inputs===inputs);
      const first=matches[0];
      check(first,'No matching build. Use Firmware builds with this processor and draft.');
      check(first.success,'The latest matching build failed. Correct the sketch and rebuild.');
      check(first.time!==matches[1]?.time,'Ambiguous build time. Prepare a new build.');
      check(!expected || first.digest===expected,'The selected build changed or was superseded. Review the latest build.');
      const result=await read(first.id);
      check(result.digest===first.digest,'The stored build changed. Review it again.');
      return result;
    }
    return {read,save,list,latest,remove:id=>vfs.rm(path(id))};
  }
  return Object.freeze({board,profiles,profile,libraries,builderStatus,hash,digest,request,draft,validate,finish,verify,parse,history,inspectHex,decodeHex});
})();
if (typeof module!=='undefined') module.exports=DeckFirmwareBuild;
