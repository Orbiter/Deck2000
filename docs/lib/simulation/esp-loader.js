'use strict';

// Espressif serial protocol, USB Serial/JTAG or UART at 115200. Only the two
// pinned RAM loaders can be executed. Keep register operations private.
// https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/serial-protocol.html
const DeckEspLoader=(()=>{
  const B=typeof module==='undefined'?DeckFirmwareBuild:require('./firmware-build.js');
  const I=typeof module==='undefined'?DeckEspImage:require('./esp-image.js');
  const checksums={
    esp8266:'2042c1270f1f1480a17c73e7a06a89bbe04ef6f24a37d776e80885c6bbc12a32',
    esp32s3:'02363c2674ee9d8df3d2087ae3e68a3090b6cba14fa85c7c75c78c5d11e97ede'
  };
  function check(ok,why) {if (!ok) throw Error(why);}
  const u32=(bytes,i=0)=>new DataView(bytes.buffer,bytes.byteOffset).getUint32(i,true);
  function words(...values) {
    const bytes=new Uint8Array(values.length*4),view=new DataView(bytes.buffer);
    values.forEach((v,i)=>view.setUint32(i*4,v,true));
    return bytes;
  }
  function frame(bytes) {
    const packet=[192];
    for (const v of bytes) {
      if (v===192) packet.push(219,220);
      else if (v===219) packet.push(219,221);
      else packet.push(v);
    }
    packet.push(192);
    return Uint8Array.from(packet);
  }
  // One bounded queue for fragmented frames, the eight SYNC replies and
  // raw flash packets. A failure invalidates the whole connection.
  function channel(write,timeout) {
    const queue=[];
    let active=false,escaped=false,part=[],error,waiting;
    function close(reason=Error('ESP connection closed.')) {
      error??=reason;
      waiting?.reject(error);
    }
    function receive(bytes) {
      if (error) return;
      for (let v of bytes) {
        if (v===192 && !escaped) {
          if (part.length) {
            if (queue.length>=12) return close(Error('Too many ESP responses.'));
            queue.push(Uint8Array.from(part));
            part=[];
            waiting?.resolve();
          }
          active=true;
        } else if (active) {
          if (escaped) {
            if (v!==220 && v!==221) return close(Error('Invalid ESP escape sequence.'));
            v=v===220?192:219;
            escaped=false;
          } else if (v===219) {escaped=true;continue;}
          if (part.length>=4096) return close(Error('ESP packet overflow.'));
          part.push(v);
        }
      }
    }
    async function deadline(job) {
      if (error) throw error;
      let timer;
      try {
        await Promise.race([job(),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('ESP timeout. Check download mode and reconnect.')),timeout);
        })]);
        if (error) throw error;
      } finally {clearTimeout(timer);waiting=undefined;}
    }
    async function next() {
      if (error) throw error;
      if (!queue.length) await deadline(()=>new Promise((resolve,reject)=>{waiting={resolve,reject};}));
      return queue.shift();
    }
    const send=bytes=>deadline(()=>write(frame(bytes)));
    return {send,next,receive,close};
  }

  function create(image,write,valid,progress,timeout=6000) {
    check(I.validated(image),'Review the Arduino export first.');
    const {profile,capacity,address,size,data,sha}=image;
    const loader=profile.flash.loader,s3=loader==='esp32s3';
    const wire=channel(write,timeout);
    let phase='new',stub=false,started=false,firstSector;
    const assertCurrent=()=>check(valid(),'The draft, circuit or session changed. Reopen Put on controller.');
    async function response(op,count=0) {
      const packet=await wire.next();
      const n=packet[2]+packet[3]*256,status=8+count;
      check(packet[0]===1 && packet[1]===op && packet.length===8+n && n===count+(stub || !s3?2:4),
        'Unexpected ESP response. Check the chip and reset into download mode.');
      check(!packet[status] && !packet[status+1],'ESP command 0x'+op.toString(16)+' failed. Check the board and reconnect.');
      return count?packet.slice(8,status):u32(packet,4);
    }
    async function command(op,body=new Uint8Array(),count=0) {
      assertCurrent();
      const xor=op===3 || op===7?body.subarray(16).reduce((a,v)=>a^v,239):0;
      const packet=new Uint8Array(body.length+8);
      packet.set(words((op<<8)|(body.length<<16),xor));
      packet.set(body,8);
      await wire.send(packet);
      return response(op,count);
    }
    const readReg=addr=>command(10,words(addr));
    const setReg=(addr,v)=>command(9,words(addr,v,0xffffffff,0));
    async function identify() {
      const sync=new Uint8Array(36).fill(85);
      sync.set([7,7,18,32]);
      let rom=await command(8,sync);
      for (let i=1;i<8;i++) rom|=await response(8);
      check(rom,'Reset into ROM download mode before connecting.');
      if (!s3) {
        check(await readReg(0x40001000)===0xfff0c101,'Expected an ESP8266 or ESP8285.');
        const low=await readReg(0x3ff00050),high=await readReg(0x3ff00058);
        const chip=low&16 || high&65536?'ESP8285':'ESP8266';
        check(chip===profile.chip,'Detected '+chip+'. Choose the correct board.');
        return;
      }
      const info=await command(20,undefined,20);
      check(u32(info,12)===9,'Expected an ESP32-S3.');
      check(!(u32(info)&63) && !info[4] && info.slice(5,12).every(v=>v===0),
        'Protected or provisioned ESP32-S3. Use the manufacturer’s tools.');
      check(!(await readReg(0x6000703c)&512),'Octal flash requires the manufacturer’s tools.');
      const w3=await readReg(0x60007050),w4=await readReg(0x60007054),w5=await readReg(0x60007058);
      const psram=((w4>>>3)&3)|((w5>>>17)&4);
      check(!profile.flash.psram || psram===2,'Expected a Heltec V4.2 with ESP32-S3R2.');
      const minor=((w3>>>18)&7)|((w5>>>20)&8);
      const eco0=!(minor&7) && (w3>>>24&7)===1 && (await readReg(0x6000706c)&3)===1;
      const revision=eco0?0:(w5>>>24&3)*100+minor;
      for (const b of [image.boot,data]) {
        const min=b[15]+256*b[16],max=b[17]+256*b[18];
        check(revision>=min && (!max || revision<=max),'Firmware and chip revisions differ.');
      }
    }
    async function block(op,seq,bytes) {
      const packet=new Uint8Array(bytes.length+16);
      packet.set(words(bytes.length,seq));
      packet.set(bytes,16);
      await command(op,packet);
    }
    // Like esptool's S3 post-connect sequence. In native USB download mode
    // these timers can expire during a transfer. The settings are volatile
    // and only used on a verified S3 before loading the stub. Reset after use.
    async function usbDownload() {
      await setReg(0x600080b0,0x50d83aa1);
      await setReg(0x60008098,0);
      await setReg(0x600080b0,0);
      const swd=await readReg(0x600080b4);
      await setReg(0x600080b8,0x8f1d312a);
      await setReg(0x600080b4,swd|0x80000000);
      await setReg(0x600080b8,0);
    }
    async function startStub() {
      const json=globalThis[loader+'LoaderJSON'];
      check(json && await B.hash(json)===checksums[loader],'Check the installed Espressif loader files.');
      const program=JSON.parse(json);
      const chunk=1024;
      for (const name of ['text','data']) {
        const bytes=Uint8Array.from(atob(program[name]),c=>c.charCodeAt(0));
        await command(5,words(bytes.length,Math.ceil(bytes.length/chunk),chunk,program[name+'_start']));
        for (let at=0;at<bytes.length;at+=chunk)
          await block(7,at/chunk,bytes.subarray(at,at+chunk));
      }
      await command(6,words(0,program.entry));
      check(I.same(await wire.next(),Uint8Array.of(79,72,65,73)),'ESP loader did not start.');
      stub=true;
    }
    // JEDEC RDID (0x9f). Only touch the SPI peripheral on an identified
    // target. The stub has already initialized the flash connection.
    async function flashId() {
      const base=s3?0x60002000:0x60000200;
      const user=base+(s3?24:28),len=s3?base+40:user+4,w0=base+(s3?88:64);
      const saved=[await readReg(user),await readReg(user+8),await readReg(len)];
      await setReg(len,s3?23:23<<8);
      await setReg(user,0x90000000);
      await setReg(user+8,0x7000009f);
      await setReg(w0,0);
      await setReg(base,1<<18);
      let busy=true;
      for (let i=0;i<10 && busy;i++) busy=!!(await readReg(base)&(1<<18));
      check(!busy,'Flash identification timed out.');
      const id=(await readReg(w0))&0xffffff;
      await setReg(user,saved[0]);
      await setReg(user+8,saved[1]);
      await setReg(len,saved[2]);
      check((id&255)!==0 && (id&255)!==255 && id>>>16===20+Math.log2(capacity),
        'Unexpected flash ID or capacity. Expected '+capacity+' MB. Check the board and export settings.');
      return id;
    }
    async function read(offset,length,verify=false) {
      const bytes=new Uint8Array(length);
      await command(0xd2,words(offset,length,4096,1));
      for (let at=0;at<length;) {
        const packet=await wire.next();
        check(packet.length===Math.min(length-at,4096),'Incomplete flash readback.');
        bytes.set(packet,at);
        at+=packet.length;
        await wire.send(words(at));
        if (verify) progress('Verifying',at,length);
      }
      // Compare all received bytes to the source rather than relying on
      // the stub's MD5 trailer alone.
      check((await wire.next()).length===16,'Missing flash readback trailer.');
      return bytes;
    }
    async function probe() {
      check(phase==='new','Reconnect to identify the chip.');
      phase='probing';
      await identify();
      if (s3 && profile.flash.usb) await usbDownload();
      await startStub();
      const id=await flashId();
      await command(11,words(0,capacity*1048576,65536,4096,256,65535));
      await I.installed(image,read);
      firstSector=await read(address,4096);
      assertCurrent();
      phase='ready';
      return profile.chip+' · '+capacity+' MB · JEDEC 0x'+id.toString(16).padStart(6,'0');
    }
    async function transfer(write) {
      check(phase==='ready','Identify the board first.');
      phase=write?'writing':'checking';
      assertCurrent();
      const padded=new Uint8Array(size).fill(255);
      padded.set(data);
      check(await B.digest(padded.subarray(0,data.length))===sha,'Firmware changed after review.');
      // A reset during confirmation could put us back in the ROM, which
      // interprets FLASH_BEGIN differently. Require the stub read protocol.
      check(I.same(firstSector,await read(address,4096)),'Target changed after review. Reconnect and identify the board.');
      assertCurrent();
      if (write) {
        progress('Writing',0,size);
        started=true;
        await command(2,words(size,size/4096,4096,address));
        for (let at=0;at<size;at+=4096) {
          await block(3,at/4096,padded.subarray(at,at+4096));
          progress('Writing',at+4096,size);
        }
        await command(4,words(1));
      }
      if (!I.same(await read(address,size,true),padded))
        throw Object.assign(Error('Flash verification failed. Keep the board in download mode.'),{code:'FLASH_MISMATCH'});
      assertCurrent();
      phase='verified';
    }
    return Object.freeze({receive:wire.receive,close:wire.close,probe,flash:()=>transfer(true),verify:()=>transfer(false),get started(){return started;}});
  }
  return Object.freeze({create});
})();
if (typeof module!=='undefined') module.exports=DeckEspLoader;
