'use strict';

// Static capabilities describe a route. The workspace still has to verify
// the current buffer, connection, board and firmware before transfer.
const DeckDeployment=(()=>{
  const manual='controller-programming.html';
  const profiles=new Map();
  const safety='Check the board revision and pinout against the manufacturer’s documentation. Back up the existing program. With power off, isolate motors, servos and other loads. Connecting USB or resetting the board can start a program immediately.';
  const source='Download or copy the example under Setup and first test in the wiring guide, or use Program → Download draft for your current file. Check pins, libraries and any simulator-specific calls before using a draft on hardware.';
  const arduino=['Upload with Arduino IDE','https://support.arduino.cc/hc/en-us/articles/4733418441116-Upload-a-sketch-in-Arduino-IDE'];
  const esp32=['Install Arduino-ESP32','https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html'];
  const esp8266=['Install the ESP8266 core','https://arduino-esp8266.readthedocs.io/en/latest/installing.html'];
  const esp8266Core='esp8266 by ESP8266 Community';
  const espPython=Object.freeze({language:'MicroPython',extension:'.py',artifact:'micropython-source',
    instructions:'For a MicroPython .py example, skip the Arduino steps. Use a board already running compatible MicroPython. Check the chip, flash size, PSRAM and required modules before changing firmware. Back up the current installation first. Select the matching MicroPython interpreter and port in Thonny, open the file and press F5. Check the Shell for errors.'});
  function register(id,data) {
    id='electronics_'+id;
    if (profiles.has(id)) throw Error('Duplicate deployment profile '+id);
    profiles.set(id,Object.freeze({id,...data,directUpload:!!data.direct,
      steps:Object.freeze(data.steps),references:Object.freeze(data.references.map(pair=>Object.freeze(pair)))}));
  }
  function sketch(id,chip,core,board,port,check,docs,options={}) {
    const nano=chip==='ATmega328P',carrier=!!options.carrier;
    const espFamily=chip==='ESP32-S3'?'ESP32_GENERIC_S3':'ESP8266_GENERIC';
    const transport=carrier?'carrier':'usb';
    const connect=carrier?'Use the carrier’s documented download mode.':'Connect the '+port+' data cable and select the board’s port.';
    const heltec=id==='heltec_wifi_lora_32_v4';
    const flash=nano || carrier?undefined:Object.freeze(chip==='ESP32-S3'?{
      loader:'esp32s3',capacity:heltec?16:null,psram:heltec?2:null,
      usb:heltec?Object.freeze({usbVendorId:0x303a,usbProductId:0x1001}):undefined,
      format:'Arduino merged.bin or the matching sketch, bootloader and partitions .bin files',
      settings:'Use the installed Arduino bootloader and partition scheme. Only the application at 0x10000 can be updated.'
    }:chip==='ESP8285'?{
      loader:'esp8266',capacity:1,mode:3,limit:0xeb000,format:'Arduino sketch .bin',
      settings:'1 MB · DOUT · 40 MHz · 64 KB filesystem'
    }:{
      loader:'esp8266',capacity:4,mode:2,limit:0x100000,format:'Arduino sketch .bin',
      settings:'4 MB · DIO · 40 MHz · 2 MB filesystem'
    });
    register(id,{direct:nano?'nano-stk500':flash?'esp-flash':undefined,flash,tool:'Arduino IDE',language:'Arduino C++',extension:'.ino',chip,core,board,port,transport,
      artifact:nano?'avr-hex':'esp-images',build:nano?'nano-avr':null,candidate:carrier?'carrier-required':'compiled-firmware',
      alternate:nano?undefined:espPython,
      steps:[
        'Open the .ino file in Arduino IDE. Accept the matching sketch folder if prompted. For copied code, replace the entire contents of a new sketch.',
        (nano?'':'Follow the board package setup link in the manual to add the package URL. ')+'Install '+core+' in Boards Manager and select '+board+'. '+check,
        'Install the libraries listed in the wiring or build guide through Library Manager. Choose Verify in Arduino IDE to build for this board.',
        connect+' Close other serial tools and choose Upload.'+(carrier?' Return the carrier to normal boot and reset.':''),
        'Check the upload result. For serial examples, open Serial Monitor at the speed in Serial.begin(). Follow the guide’s first test with the correct wiring.'
      ],help:'If the port is missing or busy, check the data cable, driver, port selection and open serial monitors. Resolve missing headers before retrying. Leave Burn Bootloader and full erase disabled.',
      references:[...docs,arduino,...(nano?[]:[['MicroPython options','https://micropython.org/download/'+espFamily+'/']])]});
  }
  sketch('arduino_nano_v3','ATmega328P','Arduino AVR Boards','Arduino Nano','Mini-B USB',
    'Choose ATmega328P. Use ATmega328P (Old Bootloader) only for a matching older Nano.',
    [['Nano processor selection','https://support.arduino.cc/hc/en-us/articles/4401874304274-Select-the-right-processor-for-Arduino-Nano']]);
  register('raspberry_pi_pico2',{tool:'Thonny',language:'MicroPython',extension:'.py',chip:'RP2350',port:'Micro-USB',
    transport:'usb',artifact:'micropython-source',direct:'pico-raw-repl',
    steps:[
      'If MicroPython already runs, skip firmware installation. Otherwise download the stable Pico 2 UF2 for the non-wireless board. Hold BOOTSEL while connecting USB, release it and copy the UF2 to the RP2350 drive. Wait for the board to restart.',
      'For direct transfer, close Thonny and other serial tools. In a Web Serial browser, open a Pico 2 circuit, edit its .py file and choose Program → Put on controller. Use only a trusted non-wireless Pico 2 running standard MicroPython.',
      'Choose the USB port. After securing the hardware, confirm Interrupt and identify. This interrupts running code and prints the board and firmware details. Check the reported RP2350 before continuing.',
      'For a first test, use print("Ready"). Review the exact draft and choose Run once. Check the physical output. For examples that only define run(), select Call run() to start the loop. Interrupt requests Ctrl+C. Disconnecting cannot stop motion.',
      'For storage, choose a module name such as light_test.py and check the destination. Back up any existing file before confirming replacement. Saving checks the contents before and after renaming. Startup files are protected. The transfer does not start the module.',
      'Alternatively, use Thonny. In Thonny, select the MicroPython interpreter for Raspberry Pi Pico and its port. Enter print("Ready") in the Shell to check the connection.',
      'Open the reviewed local .py file. Press F5 to run it once and check the Shell for output or errors. For robot modules, follow the build guide’s start sequence.',
      'To keep a file, choose File → Save as and select the Pico filesystem. Use a new module name. Only save as main.py when you intend to run on every startup.'
    ],help:'If a transfer is interrupted, check the destination and /_deck2000/transfer.tmp in Thonny. Recover your files and remove only the temporary directory you have inspected before retrying. The BOOTSEL drive installs firmware. Save Python files through Thonny after restarting. If the Shell is busy, close other serial tools and check the interpreter and port.',
    references:[['Pico 2 firmware','https://micropython.org/download/RPI_PICO2/'],['Install MicroPython','https://www.raspberrypi.com/documentation/microcontrollers/micropython.html'],
      ['Thonny','https://thonny.org/'],['Raw REPL','https://docs.micropython.org/en/latest/reference/repl.html'],['Startup files','https://docs.micropython.org/en/latest/reference/reset_boot.html']]});
  sketch('esp32_s3_devkitc_1','ESP32-S3','esp32 by Espressif Systems','ESP32S3 Dev Module','Micro-USB',
    'Match the flash size and PSRAM to the module marking. Start with the port labelled USB-to-UART.',
    [esp32,['DevKitC-1 ports','https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html'],
      ['Board settings','https://docs.espressif.com/projects/arduino-esp32/en/latest/guides/tools_menu.html']]);
  sketch('heltec_wifi_lora_32_v4','ESP32-S3','Heltec ESP32','Heltec WiFi LoRa 32(V4)','USB-C',
    'Confirm the V4.2 board with ESP32-S3R2, 16 MB flash and 2 MB PSRAM. Avoid the V3 and V4 R8 profiles. Leave the radio off for the first test.',
    [['Heltec setup','https://docs.heltec.org/en/node/esp32/esp32_general_docs/quick_start.html'],
      ['V4.2 specifications','https://s.heltec.cn/download/WiFi_LoRa_32_V4/datasheet/WiFi_LoRa_32_V4.2.0.pdf']]);
  sketch('d1_mini_esp8266_usb_c','ESP8266',esp8266Core,'LOLIN(WEMOS) D1 R2 & mini','USB-C',
    'Check the actual flash size and the D pin labels on the USB-C board.',[esp8266]);
  sketch('d1_mini_lite_esp8285','ESP8285',esp8266Core,'LOLIN(WEMOS) D1 mini Lite','Micro-USB',
    'Check that the Lite settings match the ESP8285 with 1 MB internal flash and DOUT mode.',
    [esp8266,['ESP8285 configuration','https://arduino-esp8266.readthedocs.io/en/latest/boards.html']]);
  sketch('nodemcu_lolin_v3','ESP8266',esp8266Core,'NodeMCU 1.0 (ESP-12E Module)','Micro-USB',
    'This is the Arduino board menu entry for the LoLin V3. Check that the CH340G serial port appears.',[esp8266]);
  sketch('esp12e_esp8266','ESP8266',esp8266Core,'Generic ESP8266 Module','3.3 V serial carrier',
    'Check the module’s flash size and retain a way to restore factory AT firmware.',
    [esp8266,['Boot straps','https://docs.espressif.com/projects/esptool/en/latest/esp8266/advanced-topics/boot-mode-selection.html'],
      ['Power requirements','https://docs.espressif.com/projects/esptool/en/latest/esp8266/troubleshooting.html']],{carrier:true});
  for (const model of ['2b','3b','4b','5','zero2w']) {
    register('raspberry_pi_'+model,{tool:'Raspberry Pi OS',language:'Python 3',extension:'.py',port:'Local terminal or SSH',
      transport:'linux',artifact:'python-source',candidate:'os-transfer',piModel:model,helper:'sftp',
      steps:[
        'In Program → Put on controller, review the Python 3 wiring example or prepare your own hardware copy. Replace virtual MicroPython calls with Linux GPIO or bus APIs.',
        'Check BCM pin numbers. Enable the required interfaces in raspi-config and install the guide’s packages, such as python3-gpiozero or python3-smbus2.'+(model==='5'?' Check that the GPIO library supports the Raspberry Pi 5.':''),
        'Download main.py to a new folder on the Pi or transfer it with SFTP. Check the file, then run python3 -u main.py in that folder from a local terminal or SSH session.',
        'Check the expected output in the guide. Stop the foreground program with Ctrl+C and confirm that the outputs are idle.'
      ],help:'If an import fails, check that the package is installed for the Python 3 interpreter you are running. Confirm the bus is enabled and its address matches the hardware.',
      references:[['Raspberry Pi OS and GPIO','https://www.raspberrypi.com/documentation/computers/os.html'],
        ['SSH and file transfer','https://www.raspberrypi.com/documentation/computers/remote-access.html']]});
  }
  const get=id=>profiles.get(id);
  const fragment=entry=>entry.path.split('/').pop().replace(/\.html$/,'');
  const link=entry=>entry?manual+'#'+fragment(entry):manual;
  function recovery(profile) {
    if (profile?.transport==='linux') return 'Inspect the new directory in your Pi terminal. Leave partial files unused. Check the SSH fingerprint, permissions and dependencies before copying again. Stop a foreground process with Ctrl+C and confirm the outputs are idle.';
    if (profile?.transport==='carrier') return 'Check the carrier supply, boot straps and USB adapter against its documentation. Follow the carrier’s recovery procedure with a known build in Arduino IDE.';
    if (profile?.direct==='pico-raw-repl') return 'Use Thonny to interrupt the program and inspect the destination and /_deck2000. Back up files before restoring a known copy. For missing MicroPython firmware follow the Pico 2 BOOTSEL installation instructions.';
    if (profile?.direct==='nano-stk500') return 'Keep loads isolated. With power off, free RX and TX. Check the USB port and ATmega328P bootloader setting. Identify again and compare with a known build. Restore a known sketch in Arduino IDE if necessary.';
    if (profile?.flash) return (profile.flash.usb?'Use PRG and RST to re-enter USB download mode. ':
      'Re-enter download mode using the board’s documented boot and reset controls. ')+
      'Check the chip, flash settings and export. Restore known firmware for this exact board in Arduino IDE if needed. Release the boot control before normal reset.';
    return 'Check the cable, power and device documentation. Confirm the physical state before reconnecting.';
  }
  function warning(profile) {
    if (profile.transport==='carrier') return 'The bare ESP-12E has no USB port or regulator. Use a documented carrier with regulated 3.3 V power, 3.3 V serial logic, boot straps and reset control. Never apply 5 V or rely on the adapter’s power pin.';
    if (profile.transport==='linux') return 'The simulator uses virtual MicroPython GPIO. Start with the wiring guide’s Python 3 example or port your draft to Raspberry Pi OS before running it.';
    return source;
  }
  function resolve(plan) {
    const parts=plan?.base?.parts || [];
    const controllers=parts.filter(p=>profiles.has(p.definition));
    if (controllers.length!==1) return {reason:controllers.length?'Choose the physical controller in the manual. This circuit has several controllers.':'Choose your physical board in the manual.'};
    const [board]=controllers;
    const profile=get(board.definition);
    const virtual=plan.routing?.duo?.id;
    const robot=virtual?'robot-duo':plan.mode==='stride'?'robot-stride':undefined;
    return {profile,instance:board.id,robot,virtual:virtual!==profile.id?virtual:undefined,
      reason:plan.problem || board.id!==plan.controller?'Check the controller assignment and circuit diagnostics before using this draft.':''};
  }
  return Object.freeze({manual,safety,source,profiles:Object.freeze([...profiles.values()]),get,fragment,link,warning,recovery,resolve});
})();
if (typeof module!=='undefined') module.exports=DeckDeployment;
