'use strict';
const deployment=require('../docs/lib/simulation/deployment.js');
const {controllers}=require('../docs/lib/capabilities.js');

module.exports=function controllerManual({entries,hosts,article,image,link,escape}) {
  const {manual,profiles,fragment,get}=deployment;
  for (const list of [controllers,hosts]) {
    const ids=new Set(list.map(item=>item.id));
    if (ids.size!==profiles.length || profiles.some(p=>!ids.has(p.id)))
      throw Error('Every physical controller needs a deployment profile');
  }
  function button(dir,id,label='Programming manual') {
    return get(id)?link(dir,deployment.link(entries[id]),label,' class="btn controller-manual"'):'';
  }
  function example(dir,id,sample) {
    const profile=get(id);
    if (!sample) return '<p>No program listing is included in this guide.</p>'+button(dir,id,'Controller setup · '+entries[id].short);
    const route=!sample.language || sample.language===profile.language?profile:profile.alternate;
    if (!route || sample.language && sample.language!==route.language) throw Error('Missing program route for '+dir);
    const filename=dir.split('/').pop().replace(/\.html$/,'').replaceAll('-','_').slice(0,58)+route.extension;
    return '<div class="downloads">'+button(dir,id,'Program '+entries[id].short)+
      '<button class="btn" type="button" hidden data-example-file="'+filename+'">Download '+route.language+' '+route.extension+'</button></div>';
  }
  function buildLinks(dir,instances) {
    const ids=new Set(instances.map(p=>p.definition).filter(get));
    if (!ids.size) throw Error('Missing build guide controller for '+dir);
    return [...ids].map(id=>link(dir,deployment.link(entries[id]),'Program '+entries[id].short)).join(' ');
  }
  function publish() {
    const headline='Program a controller';
    const boards=profiles.map(profile=>{
      const entry=entries[profile.id];
      if (!entry.pinout) throw Error('Missing controller pinout for '+profile.id);
      return {...profile,entry,name:entry.short,anchor:fragment(entry)};
    });
    const flash={direct:'esp-flash',tools:['Web Serial','Arduino IDE'],name:'How do I flash an ESP from the browser?',anchor:'esp-flashing',steps:[
      'Follow the board’s Arduino IDE setup below. For your edited sketch, choose Download draft and review the physical pins and libraries. Choose Sketch → Export Compiled Binary. Close serial monitors.',
      'In the matching circuit, stop simulation and choose Program → Put on controller. Drop the files together, or copy them and paste into the drop area. Only use your trusted export. A checksum cannot identify the original source or carrier.',
      'For ESP32-S3, use the Arduino .merged.bin or the matching .ino.bin, .ino.bootloader.bin and .ino.partitions.bin. This updates the factory or default ota_0 application at 0x10000. Use Arduino IDE for first installation, a different bootloader, partition changes or a different active slot. Protected boards need their own provisioning tools.',
      'For ESP8266 and ESP8285, use the Arduino sketch .bin including eboot at zero. Verify the flash mode, size and filesystem settings below. The bare ESP-12E requires a carrier and manual installation.',
      'Check filenames, range and application SHA-256. For the Heltec V4.2, hold PRG, tap RST and release PRG before choosing the USB Serial/JTAG port. Choose Already in download mode. On a USB-to-UART board, choose the bridge, then Reset and identify. For manual mode on a bridge, enter download mode after opening the port. Identification loads Espressif’s flash tool into RAM.',
      'Check the chip and reported flash capacity. Confirm replacement, then Flash and verify. Keep the tab visible and USB connected during writing and readback. After verification, release BOOT, reset manually and check output with Hardware serial.'
    ]};
    const nano={direct:'nano-stk500',tools:['Web Serial','Arduino CLI'],name:'How do I flash a classic Arduino Nano?',anchor:'nano-flashing',steps:[
      'Check for a classic 16 MHz Nano V3 with an ATmega328P and a standard Arduino USB serial bootloader. Back up the program. With power off, isolate loads and remove devices from RX and TX. USB connection and identification can restart a sketch.',
      'Stop simulation and review the open .ino draft, including unsaved edits. In Program → Firmware builds select ATmega328P for Optiboot at 115200 baud or ATmega328P (Old Bootloader) for ATmegaBOOT at 57600 baud. Prepare and complete a trusted local build.',
      'Choose Review upload on the latest matching successful build, or open Program → Put on controller and choose the same processor. Check the build time, HEX hash and application range. Changes to source, path, processor or circuit require a matching build.',
      'Close other serial tools. Choose Nano port, select the USB serial bridge and choose Reset and identify. Check the reported ATmega328P signature 1E 95 0F and bootloader version against the physical board. The installed sketch can run during review.',
      'Confirm replacement and choose Flash and verify. Keep USB connected and this tab visible. Deck2000 resets and rechecks the Nano, writes application pages only and reads each page back. The sketch may start immediately. Check its output in Hardware serial at the baud rate in Serial.begin().'
    ]};
    const steps=topic=>topic.steps.map((text,i)=>'<li id="'+topic.anchor+'-step-'+(i+1)+'">'+escape(text)+'</li>').join('\n');
    const page={path:manual,title:'Programming Arduino, ESP and Raspberry Pi Boards | Deck2000',
      description:'Move code from a Deck2000 circuit to a physical controller. Find board settings, source downloads, upload steps and first tests for Arduino, ESP, Pico 2 and Raspberry Pi OS.',
      crumbs:[['Electronics','electronics.html'],['Wiring','wiring.html']],picture:image(boards[0].id),
      programming:{boards,headline,topics:[flash,nano]}};
    const groups=['Arduino IDE','Thonny','Raspberry Pi OS'].map(tool=>
      '<div class="board-group"><strong>'+(tool==='Thonny'?'Web Serial or Thonny':tool)+'</strong>'+boards.filter(b=>b.tool===tool).map(b=>
        link(manual,'#'+b.anchor,b.name,' class="btn"')).join('')+'</div>').join('\n');
    const card=b=>{
      const robot=b.id==='electronics_arduino_nano_v3'?'robot-stride':b.id==='electronics_raspberry_pi_pico2'?'robot-duo':null;
      const test=robot==='robot-duo'?'Save duo.py on the Pico and enter import duo in the Shell. Keep manual startup for calibration.':
        'Install Servo and use Stride.ino. Remove the horns and unplug the servos before upload. The program commands a pose on startup.';
      return `<section class="board-manual" id="${b.anchor}" tabindex="-1">
<div class="board-title"><div><div class="eyebrow">${b.flash || b.build?'Browser flashing or Arduino IDE':b.directUpload?'Direct source transfer or Thonny':b.piModel?'Download or paired SFTP':'Manual transfer'} · ${b.alternate?'.ino or .py':b.extension}</div>
<h2>${escape(b.name)}</h2><strong>${b.directUpload?'Web Serial or ':''}${escape(b.tool)} · ${escape(b.port)}</strong>
<div>${link(manual,b.entry.path,'Board overview')} · ${link(manual,b.entry.pinout.path,'Pinout')}</div></div>
<img src="${image(b.id)}" alt="${escape(b.entry.name)}"></div>
<p class="notice">${escape(deployment.safety)}${b.transport==='carrier'?' '+escape(deployment.warning(b)):''}</p>
${b.alternate?'<p><strong>Using a .py file?</strong> '+escape(b.alternate.instructions)+'</p>':''}
${b.flash?'<p>'+link(manual,'#esp-flashing','Flash a compiled export in the browser')+' · '+escape(b.flash.settings)+'</p>':''}
${b.build?'<p>'+link(manual,'#firmware-builds','Compile firmware with the local builder')+' and '+link(manual,'#nano-flashing','flash your Nano in the browser')+' or use Arduino IDE below.</p>':''}
<h3>${b.language} · ${b.extension}</h3>
<ol>${b.steps.map((text,i)=>'<li id="'+b.anchor+'-step-'+(i+1)+'">'+escape(text)+'</li>').join('\n')}</ol>
${b.piModel?'<p>'+link(manual,'#pi-deployment','Prepare and transfer a Python 3 file')+' · Pair this model with <code>--pi '+b.piModel+' lab-pi</code> using your own SSH alias.</p>':''}
${robot?'<p><strong>'+link(manual,entries[robot].guide,robot==='robot-duo'?'DUO build guide':'STRIDE build guide')+'</strong> · '+escape(test)+'</p>':''}
<details><summary>Troubleshooting and recovery</summary><p>${escape(b.help)}</p><p>${escape(deployment.recovery(b))}</p></details>
<p>${link(manual,'#hardware-checks','Check hardware output and recover after an interruption')}</p>
<p class="board-docs">${b.references.map(([label,url])=>link(manual,url,label)).join(' · ')}</p>
<a href="#choose-board">Choose another board ↑</a>
</section>`;
    };
    article(page,'wiring',`<h1>${headline}</h1>
<p>Deck2000 can run and save MicroPython source directly on a ${link(manual,'#'+boards.find(b=>b.direct==='pico-raw-repl').anchor,'Raspberry Pi Pico 2')} with compatible firmware and Web Serial. Experimental browser flashing supports the ${link(manual,'#nano-flashing','classic Arduino Nano')} and ${link(manual,'#esp-flashing','five ESP boards')}. Each board also has a manual route below.</p>
<details id="esp-flashing" class="program-source"><summary>${escape(flash.name)}</summary>
<p>Use desktop Web Serial. The Heltec V4.2 uses native USB Serial/JTAG. Use the USB-to-UART bridge for the other boards. Check the exact revision in the board list. Back up the board, disconnect loads with power off and secure the hardware. USB or a reset can start code immediately. Physical testing is still pending.</p>
<ol>${steps(flash)}</ol>
<p>See ${link(manual,'https://docs.heltec.org/en/node/esp32/wifi_lora_32/index.html','Heltec V4.2')}, ${link(manual,'https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/boot-mode-selection.html','ESP32-S3 boot mode')} and ${link(manual,'https://docs.espressif.com/projects/esptool/en/latest/esp8266/advanced-topics/boot-mode-selection.html','ESP8266 boot mode')}.</p>
<p>If interrupted, leave loads isolated. Return to download mode and restore known good firmware in Arduino IDE. Recheck the board and port before retrying.</p></details>
<details id="nano-flashing" class="program-source"><summary>${escape(nano.name)}</summary>
<p>Use desktop Web Serial in a secure context. Physical testing is pending. This workflow requires a ${link(manual,'#firmware-builds','local build result')}. Standalone HEX files, Nano Every, ATmega168 boards and custom bootloaders are unsupported.</p>
<ol>${steps(nano)}</ol>
<p>Only the 30,720-byte application area is eligible. The last 128-byte page is padded with erased bytes. No bootloader, fuse or EEPROM commands are sent. If interrupted, keep loads isolated and restore a known sketch with Arduino IDE. Check the ${link(manual,'https://support.arduino.cc/hc/en-us/articles/4401874304274-Select-the-right-processor-for-Arduino-Nano','processor setting')} before reconnecting.</p></details>
<details id="firmware-builds" class="program-source"><summary>How do I compile real Nano firmware?</summary>
<p>Choose Program → Firmware builds in a classic Nano circuit. Compile simulation prepares the virtual controller. Firmware builds uses Arduino CLI on your computer. It never writes to hardware.</p>
<p>Install Node.js 22 or later, Arduino CLI, Arduino AVR Boards 1.8.8 and your sketch libraries. For the servo example, install Servo 1.3.0. From a local copy of the ${link(manual,'https://github.com/Orbiter/Deck2000/tree/main/tools/firmware','Deck2000 source repository')}, run <code>node tools/firmware/build.cjs --check</code>. Only build trusted sketches with trusted packages. Compilation runs under your account.</p>
<p><strong>Optional Chrome integration on macOS and Linux.</strong> In <code>chrome://extensions</code>, enable Developer mode and load <code>tools/firmware/extension</code> unpacked. Allow file URL access for pages opened from disk. Run <code>node tools/firmware/install.cjs EXTENSION_ID</code> with the extension’s actual ID. This pairs the local checkout. Append <code>--hosted</code> only if you also trust and use https://deck2000.org.</p>
<p>Open Firmware builds and click Deck2000 Builder in the Chrome toolbar. Check the detected versions. Use Check again after installing any missing packages. Select the processor, choose Prepare build and review the complete .ino draft, including unsaved edits. Choose Compile locally and confirm. Keep the panel open. Cancel request stops the build. Disconnect ends the extension connection for this page.</p>
<p><strong>Without the extension.</strong> Choose Prepare build → Build without the extension → Download request. Run <code>node tools/firmware/build.cjs request.json</code> from the repository with the downloaded file’s actual path. Drop the .result.json into the import area and choose Import result. Keep both files private. They include your source.</p>
<p>The local history includes errors, dependencies, memory use and verified application HEX files. Changes to the draft, wiring or processor require a matching build. Choose ${link(manual,'#nano-flashing','Review upload')} for a classic Nano or use Arduino IDE.</p></details>
<details id="pi-deployment" class="program-source"><summary>How do I deploy Python to Raspberry Pi OS?</summary>
<p>For Raspberry Pi 2, 3, 4, 5 and Zero 2 W, stop simulation and choose Program → Put on controller. Start with the guide’s Python 3 example when available, paste your own code or copy the open draft and port it. The simulator uses MicroPython. Check BCM numbering, libraries, wiring changes and bus settings. Edits here leave the simulation draft untouched.</p>
<p><strong>On the Pi</strong> choose Download main.py and save it in a fresh folder. From another computer you can copy the file with a USB drive or an SFTP client. For remote access, enable SSH on the Pi, use your own account and verify the host fingerprint independently before trusting the connection. See ${link(manual,'https://www.raspberrypi.com/documentation/computers/remote-access.html','Raspberry Pi remote access')}.</p>
<p><strong>Optional transfer from Chrome on macOS and Linux.</strong> Set up key authentication in your own OpenSSH client. Test <code>sftp lab-pi</code> using your SSH alias or user@host, then quit. Keep credentials in OpenSSH. Follow ${link(manual,'#firmware-builds','the extension setup')} with Node.js 22 or later. Pi transfer needs no Arduino tools. Run the installer with your extension ID, board code and destination. For a Pi 5 the command is <code>node tools/firmware/install.cjs EXTENSION_ID --pi 5 lab-pi</code>. Add <code>--hosted</code> before <code>--pi</code> only to trust the published site too.</p>
<p>Open Put on controller, click Deck2000 Builder on the toolbar and verify the configured destination and physical model. Review the entire source. Choose Transfer to Pi and confirm the copy. A fresh private directory contains <code>main.py</code>. The helper downloads it for comparison. An interruption can leave an incomplete file. Check the Pi before retrying. Reinstall without <code>--pi</code> to disable transfers.</p>
<p><strong>Run separately.</strong> On the Pi or after <code>ssh lab-pi</code>, enter the verified folder. Check the file and dependencies, isolate loads and run <code>python3 -u main.py</code> in the foreground. Stop with Ctrl+C and confirm the outputs are idle. Closing Deck2000 cannot stop a real program. The helper never starts it.</p></details>
<details class="program-source"><summary>Where do I get the program?</summary>
<p>${escape(deployment.source)} Download draft includes unsaved changes in one file. Collect any additional modules separately.</p>
<p>Some guides only describe connections. A simulation may use virtual peripherals. For robots, start with the source linked in the build guide. Stopping a simulation cannot stop real hardware.</p></details>
<details id="hardware-checks" class="program-source"><summary>How do I verify a transfer and check real hardware?</summary>
<p>Open Hardware checks &amp; recovery in Program → Put on controller or Serial → Hardware serial. The report separates the last operation, readback, execution, output check and your own observations. Confirm the physical device each time. A USB adapter ID cannot prove which board is attached.</p>
<p><strong>Compare existing firmware.</strong> For a classic Nano or supported ESP, select the same build or export, connect and identify, then choose Verify only. This reads the selected flash range including page or sector padding. It can reset the board. Keep loads isolated. A match covers those bytes only. For Pico 2, Check destination compares the named file with the open draft. Raspberry Pi OS transfers include a separate SFTP readback.</p>
<p><strong>Check output.</strong> For hardware serial, match the program baud rate. Arm Watch next lines before connecting or during reception. For a Pico run, arm it in Put on controller. Expect an exact line or a numeric range with an optional prefix. For example, use the prefix <code>lux=</code> for a line like <code>lux=42</code>. The first valid value determines the result. A timeout does not stop the program. These checks send no commands. Pause display keeps receiving data.</p>
<p><strong>Record what happened.</strong> Use Record observation for physical checks such as a sensor response or an SSH terminal test. Download report saves the recent checks for this workspace. Download log saves the retained serial text separately. Review both for private information before sharing. Neither readback nor an expected message proves safe operation.</p>
<p><strong>After interruption</strong> treat the device state as unknown. Follow the recovery instructions for the physical board below. Check the power, wiring and actual outputs before reconnecting. Identify the board and review the file again. No write retries automatically. Acknowledge inspection clears the warning only. If tab storage is available a warning can survive reload for the same board type. A report stays in the current workspace.</p></details>
<details class="program-source"><summary>How can I read a real serial port?</summary>
<p>In the workspace, open Serial → Hardware serial. The simulated log stays separate. For a USB serial device, match the baud rate in its program, then choose the port yourself. A USB adapter ID cannot identify the board. Opening the port may restart it. Isolate actuators first.</p>
<p>The monitor starts in receive mode. To send a command you understand, enable sending, select the line ending and review the exact text before confirming. Disconnect before opening another tool or uploading. Closing the monitor or hiding the page releases the port. It does not stop the device.</p>
<p>Use a desktop browser with ${link(manual,'https://developer.chrome.com/docs/capabilities/serial','Web Serial')} in a secure context. If unavailable, use your board’s serial monitor. For a Raspberry Pi computer, use its local terminal or SSH.</p></details>
<div class="board-browser">
<nav id="choose-board" aria-label="Choose your controller">${groups}</nav>
<div class="board-instructions">${boards.map(card).join('\n')}</div>
</div>`);
  }
  return {button,example,buildLinks,publish,path:manual};
};
