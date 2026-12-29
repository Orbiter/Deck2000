'use strict';

// Accept the fixed Arduino export layouts only. Neither a filename nor a
// user-specified address can choose a flash range. The .bin is an external
// build, independent of the simulator's draft and bytecode.
const DeckEspImage=(()=>{
  const build=typeof module==='undefined'?DeckFirmwareBuild:require('./firmware-build.js');
  const deployment=typeof module==='undefined'?DeckDeployment:require('./deployment.js');
  const sector=4096,mb=1024*1024;
  const reviewed=new WeakSet();
  const word=(b,i)=>new DataView(b.buffer,b.byteOffset,b.length).getUint32(i,true);
  const half=(b,i)=>b[i]+256*b[i+1];
  const same=(a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
  const blank=b=>b.every(v=>v===255);
  function check(ok,why) {if (!ok) throw Error(why);}
  const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');

  // Walk the complete image including the aligned XOR trailer. In the 8266
  // application the linker reserves two zero words later patched by elf2bin.
  function segments(b,start,s3) {
    check(b.length>=start+32 && b[start]===0xe9 && b[start+1]>=1 && b[start+1]<=16,'Invalid ESP image header.');
    let pos=start+(s3?24:8),xor=0xef;
    for (let i=0;i<b[start+1];i++) {
      check(pos+8<=b.length,'Truncated segment header.');
      const size=word(b,pos+4);
      pos+=8;
      check(size<=b.length-pos && size%4===0,'Invalid ESP segment size.');
      for (let j=0;j<size;j++,pos++)
        if (s3 || !start || pos<0x1010 || pos>=0x1018) xor^=b[pos];
    }
    const last=pos|15;
    check(b[last]===xor && b.subarray(pos,last).every(v=>!v),'Invalid image checksum or padding.');
    return last+1;
  }
  function legacy(b,p) {
    const {mode,capacity,limit}=p.flash;
    check(b.length>0x1018 && b.length<=limit,'Sketch exceeds the supported application area or is incomplete.');
    const config=(capacity===1?2:4)<<4;
    for (const i of [0,sector]) {
      check(b[i+2]===mode && b[i+3]===config,'Flash settings differ. Use '+p.flash.settings+'.');
      const end=segments(b,i,false);
      check(i?end===b.length:end<=sector && b.subarray(end,sector).every(v=>v===0xaa),
        'Expected an Arduino eboot and sketch pair with no trailing data.');
    }
    check(b[1]===2 && b[sector+1]===5 && word(b,0x1008)===0x40201010 &&
      word(b,0x1010)===b.length,'Unexpected Arduino ESP8266 layout.');
    let crc=0xffffffff;
    for (let i=0;i<b.length;i++) {
      if (i<0x1010 || i>=0x1018) crc^=b[i]<<24;
      for (let bit=0;bit<8;bit++) crc=crc<<1^(crc>>>31?0x04c11db7:0);
    }
    check((crc>>>0)===word(b,0x1014),'Arduino image CRC mismatch.');
    return {capacity,address:0,data:b,area:'eboot and sketch',settings:p.flash.settings};
  }
  async function s3Image(b,limit,app) {
    const end=segments(b,0,true);
    check(half(b,12)===9 && b[23]===1 && end+32<=limit,'Expected a hashed ESP32-S3 image.');
    check(b[2]<=3 && [0,15].includes(b[3]&15) && [2,3,4].includes(b[3]>>4),'Unsupported S3 flash settings.');
    check(await build.digest(b.subarray(0,end))===hex(b.subarray(end,end+32)),'S3 image SHA-256 mismatch.');
    check((word(b,32)===0xabcd5432)===app,'Check the bootloader and application files.');
    check(blank(b.subarray(end+32)),'Unexpected extra data after the S3 image.');
    return b.slice(0,end+32);
  }
  // Accept a single factory partition or the stock Arduino ota_0 layout.
  // Never write a table, select a new OTA slot or replace a bootloader.
  function partitions(table,capacity) {
    let end=0x9000,first,ota=false,apps=0,marker=false;
    for (let i=0;i<0xc00;i+=32) {
      if (half(table,i)===0xebeb) {
        marker=true;
        check(blank(table.subarray(i+32)),'Unexpected partition trailer.');
        break;
      }
      const type=table[i+2],kind=table[i+3],start=word(table,i+4),size=word(table,i+8);
      check(half(table,i)===0x50aa && type<=1 && start>=end && size>0 && !(start%sector) &&
        !(size%sector) && start+size<=capacity*mb && !word(table,i+28),'Invalid, protected or overlapping S3 partitions.');
      if (type===0) {
        check(!(start%65536) && (apps?kind===16+apps:((kind===0 || kind===16) && start===65536)),
          'Unsupported S3 application layout.');
        first??={kind,size};
        apps++;
      } else if (kind===0) {
        check(!ota && start===0xe000 && size===8192,'Unexpected OTA data location.');
        ota=true;
      }
      end=start+size;
    }
    check(marker && first && (first.kind===0?!ota && apps===1:ota),'Unsupported partition table or OTA layout.');
    return {...first,ota};
  }
  async function s3(files,p) {
    let boot,table,app,merged;
    if (files.length===1) {
      merged=files[0].bytes;
      check(merged.length>65536 && blank(merged.subarray(0x9000,0xe000)),'Use a complete Arduino merged.bin.');
      boot=merged.subarray(0,0x8000);
      table=merged.subarray(0x8000,0x9000);
      app=merged.subarray(65536);
    } else {
      const match=suffix=>files.find(f=>f.name.endsWith(suffix));
      const sketch=match('.ino.bin');
      const mate=role=>files.find(f=>f.name===sketch?.name.slice(0,-3)+role+'.bin')?.bytes;
      boot=mate('bootloader');
      table=mate('partitions');
      app=sketch?.bytes;
      check(boot && table && app && boot.length<=0x8000 && [0xc00,sector].includes(table.length),
        'Select the matching .ino.bin, .ino.bootloader.bin and .ino.partitions.bin together.');
    }
    boot=await s3Image(boot,0x8000,false);
    const capacity=1<<(boot[3]>>4);
    check((!p.flash.capacity || capacity===p.flash.capacity) && app[3]===boot[3] && app[2]===boot[2] &&
      (!merged || merged.length<=capacity*mb),'Board and S3 firmware flash settings differ.');
    const layout=partitions(table,capacity);
    if (merged) {
      const meta=merged.subarray(0xe000,0x10000);
      check(blank(meta) || layout.ota && await defaultSlot(meta),'Unexpected OTA selection in merged image.');
    }
    const data=await s3Image(app,layout.size,true);
    const settings=capacity+' MB · '+['QIO','QOUT','DIO','DOUT'][boot[2]]+' · '+((boot[3]&15)?80:40)+' MHz';
    return {capacity,address:65536,data,boot,table:table.slice(),ota:layout.ota,area:layout.ota?'ota_0':'factory',settings};
  }
  // Arduino-ESP32 tools/partitions/boot_app0.bin selects ota_0.
  const defaultSlot=async b=>await build.digest(b)==='f94c5d786a7a8fab06ac5d10e33bf37711a6697636dc037559ea19cc410a17f0';
  async function inspect(profile,fileList) {
    check(profile?.direct==='esp-flash' && deployment.get(profile.id)===profile,'Select a supported USB ESP board.');
    const sThree=profile.flash.loader==='esp32s3',list=Array.from(fileList);
    check((list.length===1 || sThree && list.length===3) && list.every(f=>/\.bin$/i.test(f.name) && f.size>0) &&
      list.reduce((sum,f)=>sum+f.size,0)<=(sThree?16*mb:profile.flash.limit),'Supply '+profile.flash.format+' within the board’s capacity.');
    const files=await Promise.all(list.map(async f=>({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())})));
    const image=sThree?await s3(files,profile):legacy(files[0].bytes,profile);
    const size=Math.ceil(image.data.length/sector)*sector;
    const result=Object.freeze({...image,profile,size,sha:await build.digest(image.data),names:files.map(f=>f.name).join(', ')});
    reviewed.add(result);
    return result;
  }
  async function installed(image,read) {
    if (!image.boot) {
      const header=await read(0,sector);
      check(blank(header) || header[0]===0xe9 && header[2]===image.data[2] && header[3]===image.data[3],
        'Existing firmware has different flash settings. Check the board in Arduino IDE.');
      return;
    }
    check(same(image.boot,await read(0,image.boot.length)) && same(image.table,await read(0x8000,image.table.length)),
      'Installed bootloader or partition table differs. Use Arduino IDE for installation or layout changes.');
    if (image.ota) {
      const selection=await read(0xe000,8192);
      check(blank(selection) || await defaultSlot(selection),'The installed OTA selection is not the Arduino default.');
    }
  }
  return Object.freeze({inspect,installed,same,validated:image=>reviewed.has(image)});
})();
if (typeof module!=='undefined') module.exports=DeckEspImage;
