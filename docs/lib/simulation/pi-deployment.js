'use strict';

// The page can select source text. Only local configuration chooses an
// OpenSSH destination. No destination paths or remote commands are accepted.
const DeckPiDeployment=(()=>{
  const profiles=(typeof module!=='undefined'?require('./deployment.js'):DeckDeployment).profiles.filter(p=>p.helper==='sftp');
  function listing(profile,doc,catalog) {
    const ref=doc?.pairing;
    if (!ref || ref.controller!==profile.id || !doc.instances.some(p=>p.definition===ref.device)) return;
    const id=[ref.controller,ref.device,ref.option].filter(Boolean).join('--');
    const item=catalog.entries[id];
    if (item?.guide?.startsWith('wiring/')) return {id,guide:item.guide,label:item.label};
  }
  function example(listing,wiring) {
    if (!listing) return;
    const [board,device,option]=listing.id.split('--');
    const plan=wiring.profile(device)?.connect(wiring.profile(board),option);
    const sample=plan?.example;
    if (!plan?.reason && sample && (sample.language==='Python 3' || sample.title.startsWith('Python 3')))
      return sample.code+'\n';
  }
  function pair(model,host) {
    const profile=profiles.find(p=>p.piModel===model);
    if (!profile || typeof host!=='string' || host.length>128 ||
      !/^(?:[a-z_][a-z0-9_-]*@)?[a-z0-9][a-z0-9_.-]*$/i.test(host))
      throw Error('Choose a Pi model (2b, 3b, 4b, 5 or zero2w) and an SSH alias or user@host.');
    return {board:profile.id,host};
  }
  function checkSource(text) {
    if (typeof text!=='string' || !text.trim()) throw Error('Prepare a Python 3 hardware program first.');
    const bytes=new TextEncoder().encode(text);
    if (bytes.length>65536 || text.includes('\0') || new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes)!==text)
      throw Error('Use one UTF-8 Python file up to 64 KiB.');
    const code=text.replace(/#.*/g,'');
    if (/\b(?:from|import)\s+(?:machine|micropython|rp2|utime|uasyncio|uos|ustruct|uselect|ubinascii|ujson|network)\b|\b(?:sleep_ms|sleep_us|ticks_ms|ticks_us|ticks_diff|ticks_add)\b/.test(code))
      throw Error('Port the MicroPython imports and timing calls to Raspberry Pi OS before transferring.');
    return bytes;
  }
  function requirements(source) {
    const notes=[];
    const uses=name=>new RegExp('\\b(?:from|import)\\s+'+name+'\\b').test(source);
    if (uses('smbus2')) notes.push('Enable I²C and check the bus number and address. Install python3-smbus2.');
    if (uses('gpiozero')) notes.push('Check BCM GPIO numbers and install python3-gpiozero.');
    if (uses('spidev')) notes.push('Enable SPI and install python3-spidev.');
    if (uses('serial')) notes.push('Check the UART device and serial console settings. Install python3-serial.');
    if (uses('neopixel_spi') || uses('board')) notes.push('For the pixel guide, enable SPI and use its Blinka and NeoPixel SPI packages in a virtual environment.');
    return notes;
  }
  const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  const digest=async text=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',checkSource(text))));
  async function request(target,source) {
    const profile=profiles.find(p=>p.id===target?.board);
    if (!profile) throw Error('Select a Raspberry Pi computer.');
    const {board,host}=pair(profile.piModel,target.host);
    const id=hex(crypto.getRandomValues(new Uint8Array(16)));
    return {id,board,host,source,sha256:await digest(source)};
  }
  async function validate(input,target) {
    if (!target || !input || Object.keys(input).sort().join()!=='board,host,id,sha256,source' ||
        typeof input.id!=='string' || !/^[0-9a-f]{32}$/.test(input.id) || input.board!==target.board || input.host!==target.host)
      throw Error('Pi pairing changed. Check the local destination again.');
    const {id,board,host,source,sha256}=input;
    pair(profiles.find(p=>p.id===board)?.piModel,host);
    if (await digest(source)!==sha256) throw Error('The reviewed source changed.');
    return {id,board,host,source,sha256};
  }
  function receipt(result,req) {
    if (result?.id!==req.id || result.board!==req.board || result.host!==req.host || result.sha256!==req.sha256 ||
        typeof result.folder!=='string' || !/^deck2000-[0-9a-f]{24}$/.test(result.folder))
      throw Error('Unverified Pi transfer. Inspect the destination before continuing.');
    return result.folder;
  }
  return Object.freeze({pair,listing,example,checkSource,requirements,digest,request,validate,receipt});
})();
if (typeof module!=='undefined') module.exports=DeckPiDeployment;
