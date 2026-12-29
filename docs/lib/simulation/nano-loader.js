'use strict';

// STK500v1 subset implemented by the two Arduino AVR Boards 1.8.8 Nano
// bootloaders. No pass-through commands, chip erase, EEPROM or fuse access.
// https://github.com/arduino/ArduinoCore-avr/tree/1.8.8/bootloaders
const DeckNanoLoader=(()=>{
  const B=typeof module==='undefined'?DeckFirmwareBuild:require('./firmware-build.js');
  const pageSize=128,signature=[0x1e,0x95,0x0f];
  const modes=new Map([
    ['nano-atmega328',Object.freeze({name:'Optiboot',baudRate:115200,major:4,minor:4,startup:480})],
    ['nano-atmega328old',Object.freeze({name:'ATmegaBOOT',baudRate:57600,major:1,minor:16,startup:300})]
  ]);
  const images=new WeakMap();
  const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
  function check(condition,message) {if (!condition) throw Error(message);}
  function mode(id) {
    check(modes.has(id),'Unsupported Nano bootloader.');
    return modes.get(id);
  }
  async function prepare(store,snapshot,processor,expected) {
    const boot=mode(processor);
    const req=await B.draft(snapshot,processor);
    const result=await store.latest(req.inputs,expected);
    const {target,artifact,flash,digest,time}=result;
    const bytes=B.decodeHex(artifact.hex,target);
    // The Arduino AVR startup code jumps past the ATmega328P vector table.
    const first=bytes[0]|bytes[1]<<8;
    const entry=first===0x940c?bytes[2]|bytes[3]<<8:
      (first&0xf000)===0xc000?1+((first<<20)>>20):-1;
    check(!(flash%2) && entry>=52 && entry*2<flash,'Invalid Nano reset vector. Rebuild the Arduino sketch.');
    const size=Math.ceil(flash/pageSize)*pageSize;
    check(size<=30720 && size<=target.flash,'Image crosses the Nano application boundary.');
    const image=Object.freeze({name:req.name,processor,digest,time,flash,size,boot,sha:artifact.sha256});
    const padded=new Uint8Array(size).fill(255);
    padded.set(bytes);
    images.set(image,padded);
    return image;
  }

  // At most one outstanding request. Page contents can contain any protocol
  // byte, so a response is delimited by its exact length, never by scanning.
  function create(image,port,valid,progress) {
    const data=images.get(image);
    check(data,'Review a verified Nano build first.');
    const {boot}=image;
    let pending,closed,phase='new',started=false,firstPage,lastReply=0;
    function close(error=Error('Nano connection closed.')) {
      closed??=error;
      pending?.reject(closed);
    }
    function live() {
      if (closed) throw closed;
      check(valid(),'The draft, circuit or connection changed. Review the build again.');
    }
    function receive(chunk) {
      if (closed || !pending) return;
      const p=pending;
      const count=Math.min(chunk.length,p.bytes.length-p.used);
      if (chunk.length!==count && !p.leaving) return close(Error('Unexpected Nano serial data. Close other serial tools and reconnect.'));
      p.bytes.set(chunk.subarray(0,count),p.used);
      p.used+=count;
      if (p.bytes[0]!==0x14) return close(Error('Nano is out of sync. Check the processor and USB port.'));
      if (p.used!==p.bytes.length) return;
      if (p.bytes[p.used-1]!==0x10) return close(Error('Nano bootloader rejected a command.'));
      pending=null;
      lastReply=performance.now();
      p.resolve(p.bytes.slice(1,-1));
    }
    async function command(op,body=[],length=0) {
      live();
      check(!pending,'A bootloader request is already in progress.');
      const sync=op===0x30;
      if (!sync) check(performance.now()-lastReply<750,'Bootloader session expired. Reconnect and identify the Nano.');
      const packet=Uint8Array.of(op,...body,0x20);
      let timer,sent=false;
      const reply=new Promise((resolve,reject)=>{
        pending={resolve,reject,bytes:new Uint8Array(length+2),used:0,leaving:op===0x51};
      });
      // Bound the write as well as the response. A slow or interrupted
      // write must never lead to a duplicate command.
      const timeout=new Promise((resolve,reject)=>{
        timer=setTimeout(()=>{
          if (sync && sent && pending && !pending.used) resolve(null);
          else reject(Error('Nano bootloader timeout. Check the port and processor setting.'));
        },sync?140:1200);
      });
      try {
        const sending=port.send(packet).then(()=>{sent=true;});
        const result=await Promise.race([Promise.all([sending,reply]),timeout]);
        live();
        return result && result[1];
      } finally {clearTimeout(timer);pending=null;}
    }
    async function load(at) {
      check(at%pageSize===0 && at>=0 && at+pageSize<=data.length,'Invalid Nano page.');
      // LOAD_ADDRESS takes a little-endian word address, page lengths are
      // big-endian byte counts. Only flash ('F') is allowed.
      await command(0x55,[at>>1&255,at>>9]);
    }
    async function read(at) {
      await load(at);
      return command(0x74,[0,pageSize,0x46],pageSize);
    }
    async function identify() {
      const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      live();
      await port.signals(false,false);
      await pause(250);
      live();
      await port.signals(true,true);
      await port.signals(false,false);
      // Allow for oscillator startup and the bootloader LED flashes
      // (375 ms on Optiboot, 200 ms on ATmegaBOOT). Sending several
      // SYNC packets during those flashes can overrun the UART buffer.
      const reset=performance.now();
      await pause(boot.startup);
      let sync;
      for (let attempt=0;attempt<3 && !sync && performance.now()-reset<850;attempt++)
        sync=await command(0x30);
      check(sync,'No Nano bootloader reply. Check port, USB reset and processor selection.');
      const [major]=await command(0x41,[0x81],1);
      const [minor]=await command(0x41,[0x82],1);
      check(major===boot.major && minor===boot.minor,'Unexpected bootloader '+major+'.'+minor+'. Check the processor setting or use Arduino IDE.');
      await command(0x50);
      const chip=await command(0x75,[],3);
      check(same(chip,signature),'Expected the ATmega328P signature 1E 95 0F. Check the physical board.');
      return read(0);
    }
    async function probe() {
      check(phase==='new','Reconnect to identify the Nano.');
      phase='probing';
      firstPage=await identify();
      // The sketch may restart during review. Never depend on keeping a
      // bootloader alive while the user is deciding whether to write.
      await command(0x51);
      phase='ready';
      return 'Reported ATmega328P · 1E 95 0F · '+boot.name+' '+boot.major+'.'+boot.minor;
    }
    async function transfer(write) {
      check(phase==='ready','Identify the Nano first.');
      phase=write?'writing':'checking';
      check(same(firstPage,await identify()),'Nano application changed after identification. Reconnect and review.');
      if (write) for (let at=0;at<data.length;at+=pageSize) {
        await load(at);
        if (!started) progress('Writing',0,data.length);
        started=true;
        await command(0x64,[0,pageSize,0x46,...data.subarray(at,at+pageSize)]);
        progress('Writing',at+pageSize,data.length);
      }
      for (let at=0;at<data.length;at+=pageSize) {
        if (!same(await read(at),data.subarray(at,at+pageSize)))
          throw Object.assign(Error('Nano verification failed at page 0x'+at.toString(16)+'.'),{code:'FLASH_MISMATCH'});
        progress('Verifying',at+pageSize,data.length);
      }
      await command(0x51);
      phase='verified';
    }
    return Object.freeze({probe,flash:()=>transfer(true),verify:()=>transfer(false),receive,close,get started(){return started;}});
  }
  return Object.freeze({prepare,create,mode});
})();
if (typeof module!=='undefined') module.exports=DeckNanoLoader;
