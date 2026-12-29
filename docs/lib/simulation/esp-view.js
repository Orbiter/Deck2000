'use strict';

function DeckEspView(profile) {
  const {flash}=profile;
  const addr=n=>'0x'+n.toString(16);
  return {
    id:'esp',title:'Flash a compiled Arduino export',settings:profile.board+' · '+flash.settings,
    connect:flash.usb?'Choose USB Serial/JTAG port':'Choose USB-to-UART port',
    portHint:flash.usb?'Heltec V4.2 uses native USB. Hold PRG, tap RST and release PRG before choosing the USB Serial/JTAG port.':'',
    identification:'Identification loads Espressif’s flash tool into RAM.'+(flash.usb?' Reset manually after use.':' Automatic reset stops the current program. Use manual mode if needed.'),
    manual:true,manualOnly:!!flash.usb,
    consent:'I checked the board revision and flash settings, trust this export, backed up the board and isolated the loads. Replace the indicated sectors.',
    review:'Check the physical board and build. Chip ID alone cannot confirm the model or pin mapping.',
    recovery:'Restore the board in download mode with Arduino IDE.',
    verified:'Verified every written byte. Reset manually with BOOT released and check the physical output.',
    options:()=>({owner:'ESP firmware',baudRate:115200,bulk:true,usb:flash.usb,uartBridge:!flash.usb}),
    setup(input,add,node,load) {
      add(input,'p','Use Sketch → Export Compiled Binary for this exact board. Only the imported bytes will be written. Deck2000 cannot verify their source or match them to the editor.');
      const drop=node(input,'div','drop','Drop or paste '+flash.format+' here.','esp-drop');
      drop.tabIndex=0;
      drop.setAttribute('role','group');
      drop.ondragover=event=>{
        event.preventDefault();
        drop.toggleAttribute('data-dragging',drop.getAttribute('aria-disabled')!=='true');
      };
      drop.ondragleave=()=>drop.removeAttribute('data-dragging');
      drop.ondrop=drop.onpaste=event=>{
        event.preventDefault();
        event.stopPropagation();
        drop.removeAttribute('data-dragging');
        return load(async()=>{
          const candidate=await DeckEspImage.inspect(profile,(event.dataTransfer || event.clipboardData).files);
          await DeckResources.script('lib/simulation/vendor/esp-flasher-stub/'+flash.loader+'.js');
          return candidate;
        });
      };
      return {controls(connected,loading) {
        drop.hidden=connected;
        drop.setAttribute('aria-disabled',String(loading));
      }};
    },
    describe:image=>image.names+' · '+image.settings+' · '+image.area+' · '+image.data.length+
      ' bytes · Replace '+addr(image.address)+'–'+addr(image.address+image.size-1)+' including sector padding · SHA-256 '+image.sha,
    async loader(image,port,live,progress,auto) {
      if (auto) {
        const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        await port.signals(false,true);
        await delay(100);
        await port.signals(true,false);
        await delay(100);
        await port.signals(false,false);
        await delay(100);
      }
      return DeckEspLoader.create(image,port.send,live,progress);
    }
  };
}
