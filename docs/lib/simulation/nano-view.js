'use strict';

// Physical uploads consume the exact build record. Simulation programs
// and standalone HEX files have no path into this adapter.
function DeckNanoView(snapshot,selection) {
  const B=DeckFirmwareBuild;
  let store;
  async function prepare(now,processor,digest) {
    store??=B.history(await window.vfsReady);
    return DeckNanoLoader.prepare(store,now,processor,digest);
  }
  return {
    id:'nano',title:'Flash Arduino Nano V3',
    settings:'Classic 16 MHz ATmega328P only. Use Firmware builds to compile the open .ino draft. The latest matching build is checked again before writing.',
    connect:'Choose Nano port',
    identification:'Identification resets the Nano. Its existing sketch may restart during review. Keep loads isolated.',
    consent:'I checked the physical Nano and processor setting, trust this build, backed up the board and disconnected loads. Replace these application pages and run the sketch.',
    review:'The bootloader reports the signature. It cannot confirm the board model. Flashing will reset and identify the Nano again.',
    recovery:'Keep loads disconnected and restore a known sketch with Arduino IDE using the correct processor.',
    verified:'Verified every written byte. The Nano may start immediately. Check its output in Hardware serial.',
    options:image=>({owner:'Nano firmware',baudRate:image.boot.baudRate,uartBridge:true}),
    setup(input,add,node,load) {
      const cpu=node(add(input,'label','Processor '),'select','processor');
      for (const p of B.profiles) cpu.add(new Option(p.label,p.id));
      cpu.value=selection?.profile || B.profiles[0].id;
      const review=digest=>load(()=>prepare(snapshot,cpu.value,digest));
      cpu.onchange=()=>review();
      return {
        start:()=>review(selection?.digest),
        processor:()=>cpu.value,
        controls(connected,loading){cpu.disabled=connected || loading;}
      };
    },
    describe:image=>image.name+' · '+new Date(image.time).toLocaleString()+' · '+image.boot.name+' · '+image.boot.baudRate+
      ' baud · '+image.flash+' bytes · Replace 0x0000–0x'+(image.size-1).toString(16).padStart(4,'0')+
      ' including page padding · HEX SHA-256 '+image.sha,
    recheck:(image,now)=>prepare(now,image.processor,image.digest),
    loader:(image,port,live,progress)=>DeckNanoLoader.create(image,port,live,progress)
  };
}
