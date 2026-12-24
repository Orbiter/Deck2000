'use strict';

// One connection plan per pair, shared by the device and controller views.
// Each row is a wire (or a labeled cable). Group headings identify its ends.
const DeckWiring = (() => {
  const block = (left, right, ...rows) => ({left, right, rows});
  const wire = (a,b) => [a,b,'signal'];
  const power = (a,b) => [a,b,'power'];
  const ground = (a,b) => [a,b,'ground'];
  const clock = (a,b) => [a,b,'clock'];
  const unsupported = reason => ({reason});
  const piDocs = 'https://www.raspberrypi.com/documentation/';
  const piPower = ['Pi power supplies',piDocs+'computers/getting-started.html'];
  const hosts = {};
  hosts.electronics_arduino_nano_v3 = {
    name:'Nano V3.0', nano:true, usb:'Mini-B USB', supply:'5 V USB', dcInput:'5V',
    summary:'Classic ATmega328P Nano with 5 V GPIO. Select Arduino Nano and ATmega328P in Arduino AVR Boards. Test Blink on D13 over Mini-B USB. Limit each I/O pin to 20 mA and the USB-powered 3V3 output to 50 mA total. A6 and A7 are analog inputs only.',
    v:'3V3', five:'5V', g:'GND', sda:'A4', scl:'A5', tx:'D7', rx:'D8',
    a:'D9', b:'D10', c:'D3', d:'D5', pixelPin:9,
    bus:'In Arduino select Nano with ATmega328P. Use Wire.begin() on A4 (SDA) and A5 (SCL). Set Wire.setClock(100000) and run an I²C scanner.',
    docs:[['Nano pinout','https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf'],
      ['Classic Nano','https://docs.arduino.cc/hardware/nano/']]
  };
  function pi(id, name, amps, usb, camera, display) {
    const zero = id === 'zero2w';
    hosts['electronics_raspberry_pi_'+id] = {
      name, usb, amps, camera, display, pi:true,
      cameraPins:zero || id==='5' ? 22 : 15,
      hdmi:zero ? 'Mini HDMI' : ['4b','5'].includes(id) ? 'Micro HDMI · HDMI0' : 'HDMI',
      usbOTG:zero,
      supply:'5 V / '+amps+' A'+(id === '5' ? ' USB-PD' : ''),
      summary:'Linux computer with a 40-pin, 3.3 V GPIO interface. '+(zero ? 'Solder a 2 × 20 header before using GPIO. ' : '')+
        'GPIO numbers use BCM numbering. Pin numbers refer to the physical header.',
      five:'5 V · pin 2', v:'3V3 · pin 1', g:'GND · pin 6', sda:'GPIO2 · pin 3', scl:'GPIO3 · pin 5',
      tx:'GPIO14 · pin 8', rx:'GPIO15 · pin 10',
      a:'GPIO18 · pin 12', b:'GPIO23 · pin 16', c:'GPIO24 · pin 18', d:'GPIO25 · pin 22',
      bus:'Enable I²C in raspi-config under Interface Options. Use bus 1. Check a single connected module with i2cdetect -y 1 from i2c-tools.',
      docs:[['GPIO reference',piDocs+'computers/raspberry-pi.html'],piPower]
    };
  }
  pi('4b','Pi 4 B',3,'USB-C','CAMERA','DISPLAY');
  pi('5','Pi 5',5,'USB-C','CAM/DISP1','CAM/DISP1');
  pi('3b','Pi 3 B',2.5,'Micro-USB','CAMERA','DISPLAY');
  pi('2b','Pi 2 B',2.5,'Micro-USB','CAMERA','DISPLAY');
  pi('zero2w','Pi Zero 2 W',2.5,'PWR IN · Micro-USB','CSI');
  const pico = 'electronics_raspberry_pi_pico2';
  hosts[pico] = {
    name:'Pico 2', usb:'Micro-USB', supply:'5 V USB',
    dcInput:'VSYS · pin 39',
    summary:'RP2350 microcontroller with 3.3 V logic. Solder two 20-pin headers or wire to the pads. Use 3V3 OUT for small sensors. Leave 3V3_EN alone.',
    five:'VBUS · pin 40', v:'3V3 OUT · pin 36', g:'GND · pin 8', sda:'GP4 · pin 6', scl:'GP5 · pin 7',
    tx:'GP0 · pin 1', rx:'GP1 · pin 2',
    a:'GP6 · pin 9', b:'GP7 · pin 10', c:'GP8 · pin 11', d:'GP9 · pin 12', pixelPin:6,
    bus:'In MicroPython use machine.I2C(0, sda=machine.Pin(4), scl=machine.Pin(5), freq=100000). Call scan() on this bus.',
    docs:[['Pico 2 pinout','https://pip-assets.raspberrypi.com/categories/1005-raspberry-pi-pico-2/documents/RP-008301-DS-1-Pico-2-Pinout.pdf']]
  };
  hosts.electronics_esp32_s3_devkitc_1 = {
    name:'ESP32-S3', usb:'USB-to-UART', supply:'5 V Micro-USB',
    dcInput:'5V',
    summary:'Wi-Fi and Bluetooth LE microcontroller with 3.3 V GPIO. Use the USB-to-UART port for initial programming. The numbers printed on the headers are GPIO numbers.',
    tx:'GPIO17', rx:'GPIO18',
    v:'3V3', g:'G · GND', sda:'GPIO8', scl:'GPIO9', a:'GPIO4', b:'GPIO5', c:'GPIO6', d:'GPIO7', pixelPin:4,
    bus:'In Arduino include Wire.h and start Wire.begin(8, 9, 100000). Run an I²C scanner with the same pins.',
    docs:[['Espressif pinout','https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html']]
  };
  hosts.electronics_heltec_wifi_lora_32_v4 = {
    name:'Heltec LoRa 32 V4', heltec:true, usb:'USB-C', supply:'5 V · ≥500 mA plus peripherals',
    summary:'Heltec V4.2 with ESP32-S3R2 and SX1262 LoRa transceiver. Connect a matching band antenna to the LoRa socket before transmitting. Use 3.3 V logic. With USB at the bottom, J3 is on the left and J2 on the right. Both start at GND. Test the white LED on GPIO35 before connecting a device.',
    v:'3V3', g:'GND', dcInput:'5V', five:'5V',
    sda:'GPIO47', scl:'GPIO48', tx:'GPIO5', rx:'GPIO4',
    a:'GPIO4', b:'GPIO5', c:'GPIO6', d:'GPIO33', pixelPin:4,
    bus:'In Arduino use Wire.begin(47, 48, 100000) on J2. Run an I²C scanner with the same pins. Leave GPIO17 and GPIO18 for the onboard OLED.',
    docs:[['Heltec V4.2 pinout and ratings','https://s.heltec.cn/download/WiFi_LoRa_32_V4/datasheet/WiFi_LoRa_32_V4.2.0.pdf'],
      ['Getting started','https://hackaday.io/project/206424-getting-started-with-the-heltec-wifi-lora-32-v4']]
  };
  const esp8266 = {
    esp8266:true, sda:'D2 · GPIO4', scl:'D1 · GPIO5',
    tx:'D5 · GPIO14', rx:'D6 · GPIO12',
    a:'D5 · GPIO14', b:'D6 · GPIO12', c:'D7 · GPIO13', d:'D2 · GPIO4', pixelPin:14,
    bus:'In Arduino include Wire.h and start Wire.begin(D2, D1). Set Wire.setClock(100000) and run an I²C scanner.'
  };
  hosts.electronics_d1_mini_esp8266_usb_c = {
    ...esp8266, name:'D1 Mini', usb:'USB-C', supply:'5 V USB',
    dcInput:'5V', v:'3V3', g:'GND',
    summary:'ESP8266 Wi-Fi controller with 3.3 V GPIO. Solder the two header rows. Use the D labels on the board or the corresponding GPIO numbers in firmware.',
    docs:[['D1 pinout','https://docs.wemos.cc/en/latest/d1/d1_mini_3.1.0.html']]
  };
  hosts.electronics_d1_mini_lite_esp8285 = {
    ...esp8266, lite:true, name:'D1 Mini Lite', usb:'Micro-USB', supply:'5 V USB',
    dcInput:'5V', v:'3V3', g:'GND',
    summary:'ESP8285 with 1 MB flash and a CH340 USB bridge. Use a Micro-B data cable. In the ESP8266 Arduino core select LOLIN(WEMOS) D1 mini Lite and upload Blink to check the D4 LED. Solder headers before using jumper wires. Use 3.3 V logic, stay below 12 mA per GPIO and limit A0 to 3.2 V. Keep D3, D4 and D8 free during boot.',
    docs:[['Lite pinout','https://docs.wemos.cc/en/latest/d1/d1_mini_lite.html'],
      ['Lite schematic','https://docs.wemos.cc/en/latest/_static/files/sch_d1_mini_lite_v1.0.0.pdf'],
      ['ESP8285 limits','https://documentation.espressif.com/0a-esp8285_datasheet_en.pdf']]
  };
  hosts.electronics_nodemcu_lolin_v3 = {
    ...esp8266, lolin:true, name:'NodeMCU LoLin V3', usb:'Micro-USB', supply:'5 V USB · 1 A recommended',
    dcInput:'VIN · 5 V in', five:'VU · USB 5 V', v:'3V · 3.3 V', g:'G · GND',
    summary:'ESP8266 ESP-12F with CH340G. In the ESP8266 Arduino core select NodeMCU 1.0 (ESP-12E Module). Upload WiFiScan over Micro-USB and open Serial Monitor at 115200 baud. Keep GPIO at 3.3 V and below 12 mA per pin. Leave flash pins S3 through SK and boot pins D3, D4 and D8 free. Use regulated 5 V at VIN only with USB unplugged. VU is USB power out on this revision.',
    docs:[['LoLin V3 pinout','https://olerast.com/en/tools/pinout/nodemcu-v3-lolin'],
      ['ESP8266 Arduino core','https://arduino-esp8266.readthedocs.io/en/stable/boards.html'],
      ['ESP8266EX limits','https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf']]
  };

  hosts.electronics_esp12e_esp8266 = {
    name:'ESP-12E', esp8266:true, bare:true, supply:'Regulated 3.3 V · ≥500 mA plus peripherals',
    dcInput:'VCC', v:'VCC', g:'GND', sda:'GPIO4', scl:'GPIO5',
    tx:'GPIO14', rx:'GPIO12', a:'GPIO14', b:'GPIO12', c:'GPIO13', d:'GPIO4', pixelPin:14,
    summary:'Bare ESP8266 module. Solder it to a carrier with the antenna clear of metal. It has no USB port or voltage regulator. Use 3.3 V logic, keep GPIO loads below 12 mA per pin and limit ADC to 1 V. Leave all six flash pads on the short edge free.',
    bus:'In Arduino include Wire.h and start Wire.begin(4, 5). Set Wire.setClock(100000) and run an I²C scanner.',
    docs:[['ESP-12E pinout','https://docs.ai-thinker.com/_media/esp8266/docs/esp12e_datasheet.pdf'],
      ['Power and layout','https://www.espressif.com/sites/default/files/documentation/esp8266_hardware_design_guidelines_en.pdf'],
      ['Boot and upload','https://arduino-esp8266.readthedocs.io/en/latest/boards.html'],
      ['ESP8266EX limits','https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf']]
  };

  function esp12Setup(h,plan) {
    const regulator = plan.regulator;
    return {...plan,supply:h.supply,
      caution:'VCC is the shared regulated 3.3 V input. Never apply 5 V to the module. '+(plan.caution || ''),
      blocks:[...plan.blocks,
        block(h.name,'Same supply',power(h.v,'3.3 V'),ground(h.g,'GND'),
          ...['RST','EN','GPIO0','GPIO2'].map(pin=>power(pin,'3.3 V via 10 kΩ')),
          ground('GPIO15','GND via 10 kΩ')),
        block(h.name,'3.3 V UART',wire('TXD','RX'),wire('RXD','TX'),ground(h.g,'GND'))],
      steps:[
        'Prepare the ESP-12E carrier first. Fit one 10 kΩ resistor per pull shown, plus 10 µF and 100 nF in parallel across VCC and GND close to the module. Check the rail under load before connecting VCC.',
        ...(regulator ? plan.steps : []),
        'Use a 3.3 V logic serial adapter with its power pin disconnected. With AT firmware, start normally and send AT with CRLF at the firmware baud rate. Expect OK.',
        'Flashing your own program replaces AT firmware. For Arduino select Generic ESP8266 Module and match the flash size. To upload, hold GPIO0 low while pulsing RST to ground, then release GPIO0. Reset again to run. Use GPIO numbers and leave the six flash pads free.',
        ...(regulator ? [] : plan.steps)]
    };
  }
  // Both ESP32-S3 boards use Arduino GPIO numbers, with different onboard peripherals.
  const gpioNumbers=(...pins)=>pins.map(pin=>pin.replace(/^GPIO/,'')).join(', ');
  const wirePins=h=>h.nano ? '' : h.esp8266 && !h.bare ? 'D2, D1' : gpioNumbers(h.sda,h.scl);
  const powerController=h=>h.bare ? 'Power the ESP-12E from regulated 3.3 V' : 'Power the controller over USB';
  const needsRegulator=()=>unsupported('The ESP-12E has no USB port or onboard regulator. Do not connect 5 V to VCC. Add a regulated 3.3 V supply rated for at least 500 mA plus peripherals.');

  // Only for low-current 5 V breakouts.
  function sensorPower(h) {
    return [power('VCC',h.five || 'External 5 V'),ground('GND',h.five ? h.g : h.g+' and supply −')];
  }

  function bus(h,voltage='VCC') {
    return [power(voltage,h.v),ground('GND',h.g),wire('SDA',h.sda),clock('SCL',h.scl)];
  }
  const i2c = 'Use pull-ups to 3.3 V only. Account for all parallel pull-ups, including the controller’s. Check the breakout for built-in resistors before adding any. Use 7-bit addresses.';
  const devices = {};
  for (const n of [8,20]) {
    devices['electronics_header_1x'+n] = {
      name:'1 × '+n+' header',type:'Passive · 2.54 mm pitch',
      summary:'Each pin passes straight through. Adjacent pins are independent. DUO uses two 20-pin strips for the Pico 2 and one 8-pin strip for the GY-521.',
      connect:h=>h.bare ? unsupported('Test the loose strip with a meter. The bare ESP-12E has castellated pads and needs a breakout for jumper leads.') : ({
        caution:'Unpowered continuity test only. Disconnect USB, batteries and all other supplies. Use an empty strip before soldering.',
        blocks:[block(h.name,'Header',ground(h.g,'Pin 1'))],
        steps:[
          'With the board disconnected, clip a jumper from the indicated ground to the long end of pin 1. Use a breakout lead if needed.',
          'Check continuity between board ground and the short end of pin 1. The meter should beep only on pin 1. Move the jumper to test each remaining pin separately.',
          'Remove the jumper. Match the hole pitch and strip length to the board. Solder short ends to the PCB and place long ends in separate numbered breadboard rows.'
        ],
        docs:[['Breakaway strip','https://www.adafruit.com/product/392']]
      })
    };
  }
  devices.electronics_mb102_breadboard = {
    name:'MB-102 mini breadboard', type:'Passive · 2.54 mm pitch',
    summary:'400 solderless contacts. Each of the 30 rows connects A–E together and F–J separately. The four side rails run lengthwise. Drive a red LED from one digital output through a series resistor.',
    connect:h=>({
      caution:'Leave both positive rails disconnected. Use one GPIO output and GND. Keep the 1 kΩ resistor in series with the LED. Route motor and LED panel power off the breadboard.',
      blocks:[
        block(h.name,'MB-102',wire(h.a,'A1'),ground(h.g,'Left blue −')),
        block('Jumper from','To hole',ground('Left blue −','A6')),
        block('Component','Holes',wire('1 kΩ resistor','B1 to B5'),wire('Red LED · long leg','C5'),wire('Short leg · flat side','C6'))
      ],
      steps:[
        'Start with the board empty and row 1 at the top. In continuity mode, check that A1 connects to E1. F1 and A2 should each be isolated from A1.',
        'Check each left rail for continuity between the two holes you plan to use. Red and blue must be isolated. The right pair stays unused.',
        'Wire '+h.a+' to A1 and A6 to the ground rail. Fit the resistor and LED. B5 connects to C5 through the clip under row 5. C6 returns to ground through A6.',
        powerController(h)+'. Set '+h.a+' as a digital output, initially LOW. Alternate HIGH and LOW once a second. The LED should light only during HIGH. If it stays dark, disconnect power and check the LED polarity, row numbers and rail connections.'
      ],
      docs:[['Breadboard layout','https://learn.adafruit.com/breadboards-for-beginners?view=all']]
    })
  };
  function thresholdTest(h,{event,activeLow,sampleUs}) {
    if (h.pi) return {title:'Python 3 · gpiozero',code:`from gpiozero import DigitalInputDevice
from signal import pause

sensor = DigitalInputDevice(18, pull_up=${activeLow?'True':'False'})
sensor.when_activated = lambda: print("${event}")
print("Ready")
pause()`};
    if (h.name==='Pico 2') return {title:'MicroPython · GP6',code:`from machine import Pin
from time import sleep_us

sensor = Pin(6, Pin.IN)
previous = sensor.value()
print("Ready")
while True:
    current = sensor.value()
    if ${activeLow?'not current and previous':'current and not previous'}:
        print("${event}")
    previous = current
    sleep_us(${sampleUs})`};
    return {title:'Arduino · digital input',code:`const int sensorPin = ${h.pixelPin};
int previous;

void setup() {
  Serial.begin(115200);
  pinMode(sensorPin, INPUT);
  previous = digitalRead(sensorPin);
  Serial.println("Ready");
}

void loop() {
  int current = digitalRead(sensorPin);
  if (current == ${activeLow?'LOW':'HIGH'} && previous == ${activeLow?'HIGH':'LOW'})
    Serial.println("${event}");
  previous = current;
  delayMicroseconds(${sampleUs});
}`};
  }
  devices.electronics_hc_sr501 = {
    name:'HC-SR501', type:'PIR · digital · active HIGH',
    summary:'Passive infrared motion detector. The lens divides the field of view into zones. A warm object moving across them raises OUT. The two trimmers set sensitivity and how long OUT stays HIGH.',
    connect:h=>({
      caution:'Use regulated 5 V on VCC. The listed board accepts 4.5–20 V and specifies less than 50 µA supply current. OUT is a 0/3.3 V logic signal. Connect it only to an input. Never apply the supply voltage to GPIO.',
      blocks:[block('HC-SR501',h.name+(h.five?'':' / supply'),...sensorPower(h),wire('OUT',h.a))],
      steps:[
        'View the rear of the board with the two orange trimmers at the top. Check the bottom header against the markings on your revision. The illustrated order is VCC, OUT, GND from left to right.',
        'Set the jumper to H for repeat triggering. Turn the left trimmer (T) toward minimum delay and set the right one (S) near midrange. Keep the white lens clear of obstructions and direct sunlight.',
        'Configure '+h.a+' as a digital input. '+(h.five?'Power VCC from '+h.five+'.':'Use a separate regulated 5 V supply for the sensor. Join its negative terminal to controller GND. Keep the positive rails separate.'),
        (h.pi?'Install python3-gpiozero and run the example using BCM numbering. ':h.name==='Pico 2'?'Run the example in the MicroPython console. ':'Upload the sketch and open Serial Monitor at 115200 baud. ')+
          'Allow 60 seconds after power-up for stabilization. Ignore any Motion messages during this time.',
        'Walk across the lens. Expect Motion once each time OUT rises. In H mode movement restarts the delay. Stand still until OUT drops, then move again. For a fixed pulse per trigger, power down and move the jumper to L.'
      ],
      example:thresholdTest(h,{event:'Motion',activeLow:false,sampleUs:5000}),
      docs:[['HC-SR501 specifications','https://www.rasppishop.de/PIR-Infrarot-Bewegungssensor-PIR-Sensor-HC-SR501'],
        ['Pinout and adjustments','https://smartxpwiki.ewi.utwente.nl/lib/exe/fetch.php?media=hc-sr501_passive_infrared_pir_motion_sensor.pdf']]
    })
  };
  devices.electronics_sound_lm393 = {
    name:'LM393 sound sensor', type:'Digital · active LOW',
    summary:'The electret microphone detects sounds above an adjustable threshold. The trigger LED lights and OUT goes LOW. This three-pin board reports events only, with no audio or calibrated decibel output.',
    connect:h=>({
      caution:'Use '+(h.nano?'5 V on the classic Nano.':'3.3 V for VCC and GPIO. Keep 5 V off the input.')+
        ' DHM gives no maximum module current. Power it from a supply rail with sufficient capacity. Use OUT only as a logic signal.',
      blocks:[block('LM393 sound sensor',h.name,wire('OUT',h.a),ground('GND',h.g),power('VCC',h.nano?h.five:h.v))],
      steps:[
        'With power off, face the component side toward you and the microphone up. Check the three pins from left to right against the markings. They should read OUT, GND, VCC.',
        'Connect OUT to '+h.a+' as a digital input. '+powerController(h)+' and check that the power LED lights. Leave the microphone opening clear.',
        'In a quiet room, adjust the blue trimmer until the trigger LED stays off. Turn clockwise for greater sensitivity or counterclockwise for less on the DHM board.',
        (h.pi?'Install python3-gpiozero and run the example using BCM numbering. ':h.name==='Pico 2'?'Run the example in the MicroPython console. ':'Upload the sketch and open Serial Monitor at 115200 baud. ')+
          'After Ready, clap near the microphone. The trigger LED should flash and the console should print Sound on a falling edge. One clap can produce several pulses.'
      ],
      example:thresholdTest(h,{event:'Sound',activeLow:true,sampleUs:100}),
      docs:[['DHM sound detector','https://www.dhm-online.com/en/arduino-modules/2060-sound-detection-sensor-module-arduino-pic-pi-lm393.html']]
    })
  };
  devices.electronics_grove_piezo_vibration = {
    name:'Grove Piezo', type:'Digital · active HIGH',
    summary:'Seeed Studio 101020031 detects motion of an LDT0-028 piezo film. The comparator drives OUT high when vibration crosses the threshold set by R6. Each pulse signals a vibration event.',
    connect:h=>({
      caution:'Use '+(h.nano?'5 V with the classic Nano.':'3.3 V for both the board and GPIO. Keep 5 V off the input.')+
        ' Power the board from the supply rail. Seeed does not specify a module current limit in the guide. Connect only the conditioned OUT signal to GPIO. The raw film can generate high voltage when bent.',
      blocks:[block('J2 · Grove cable',h.name,wire('OUT · yellow',h.a),
        power('VCC · red',h.nano?h.five:h.v),ground('GND · black',h.g))],
      steps:[
        'Plug the two-contact LDT0-028 element into J1. Secure the board and leave the flexible end free to vibrate. Keep the R6 screw accessible.',
        'Use a keyed Grove-to-jumper cable on J2. Leave the white NC lead disconnected. Match the other three leads to the board labels.',
        (h.pi?'Install python3-gpiozero and run the example using BCM numbering. ':h.name==='Pico 2'?'Run the example in the MicroPython console. ':'Open the serial monitor at 115200 baud and run the sketch. ')+
          'After Ready, gently tap the support. Expect Vibration on each rising edge. A single tap may cause several pulses.',
        'If it triggers while still, turn R6 clockwise a little to raise the threshold. If taps give no response, check J1 and lower the threshold in small steps.'
      ],
      example:thresholdTest(h,{event:'Vibration',activeLow:false,sampleUs:1000}),
      docs:[['Seeed sensor guide','https://wiki.seeedstudio.com/Grove-Piezo_Vibration_Sensor/'],
        ['Grove cable colors','https://wiki.seeedstudio.com/Grove_System/'],
        ['Piezo film','https://files.seeedstudio.com/wiki/Grove-Piezo_Vibration_Sensor/res/Piezo_Vibration_Sensor.pdf']]
    })
  };
  function as5600Test(h) {
    if (h.pi || h.name==='Pico 2') {
      const setup = h.pi ? `from smbus2 import SMBus
bus = SMBus(1)
read = bus.read_i2c_block_data` : `from machine import I2C, Pin
bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
read = bus.readfrom_mem`;
      return {title:h.pi?'Python 3 · smbus2':'MicroPython · I²C0',code:`from time import sleep
${setup}

while True:
    status = read(0x36, 0x0B, 1)[0]
    if not status & 0x20:
        print("No magnet")
    elif status & 0x18:
        print("Too weak" if status & 0x10 else "Too strong")
    else:
        hi, lo = read(0x36, 0x0C, 2)
        raw = ((hi & 15) << 8) | lo
        print(raw * 360.0 / 4096, "deg  AGC", read(0x36, 0x1A, 1)[0])
    sleep(0.1)`};
    }
    return {title:'Arduino · Serial Monitor at 115200 baud',code:`#include <Wire.h>
const uint8_t addr = 0x36;

void setup() {
  Serial.begin(115200);
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
}

bool request(uint8_t reg, uint8_t count) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  return Wire.endTransmission(false) == 0 &&
         Wire.requestFrom(addr, count) == count;
}

void loop() {
  delay(100);
  if (!request(0x0B, 1)) {
    Serial.println("Check I2C");
    return;
  }
  uint8_t status = Wire.read();
  if (!(status & 0x20)) Serial.println("No magnet");
  else if (status & 0x10) Serial.println("Too weak");
  else if (status & 0x08) Serial.println("Too strong");
  else if (request(0x0C, 2)) {
    uint16_t raw = (Wire.read() & 15) << 8;
    raw |= Wire.read();
    Serial.print(raw * 360.0 / 4096, 2);
    Serial.print(" deg  AGC ");
    if (request(0x1A, 1)) Serial.println(Wire.read());
    else Serial.println("n/a");
  } else Serial.println("Check I2C");
}`};
  }

  devices.electronics_as5600 = {
    name:'AS5600', type:'12-bit angle · I²C · 0x36',
    summary:'The RDS3218 joint requires a DIAMETRICALLY magnetized Ø6 × 2.5 mm neodymium disc. An axial magnet will not work. This contactless encoder reads 4096 positions per turn and also supports analog or PWM output.',
    connect:h=>({
      caution:'Use regulated 3.3 V for this white V371 board with the 0 Ω link R1 fitted. Verify the link on your revision. Keep the sensor and its pull-ups off the servo supply. Allow up to 6.5 mA for the chip in normal mode plus pull-up current.',
      blocks:[block('AS5600',h.name,...bus(h),ground('DIR',h.g))],
      steps:[
        'Solder leads to both pad rows. Ground DIR for clockwise increase. Leave OUT and GPO (the PGO programming pin) open for this read-only test. '+i2c,
        'Center a diametrically magnetized disc over the chip. Start with a 1 mm gap and rotate the magnet by hand before attaching it to the joint.',
        h.bus+' Look for 0x36. Use a separate bus or an I²C multiplexer for a second AS5600.'+(h.pi?' Install python3-smbus2 for the example.':''),
        'Run the example. It checks STATUS at 0x0B before reading RAW ANGLE at 0x0C–0x0D. Reduce the gap for a weak field or increase it for a strong field. A quarter turn should change the reading by about 90° across a 0–360° scale.',
        'For the RDS3218, glue the disc into the moving cap on the support side. Center the fixed chip opposite it. Start at a 1 mm gap. Check clearance, STATUS and AGC (0x1A) throughout the motion. Record the center reading at 1500 µs and subtract it in software, accounting for wraparound at 360°.'
      ],
      example:as5600Test(h),
      docs:[['White module and magnet alignment','https://mechanics.ju.se/Mechatronics/I2CSensors.html'],
        ['V371 pinout','https://pcbkit.io/parts/as5600_magnetic_encoder_module'],
        ['ams AS5600 datasheet','https://cdn.sparkfun.com/assets/f/a/b/b/a/AS5600_Datasheet.pdf']]
    })
  };
  function ads1115Test(h) {
    // Config 0xC383 starts one A0-to-GND conversion at ±4.096 V, 128 SPS.
    if (h.pi || h.name==='Pico 2') {
      const setup = h.pi ? `from smbus2 import SMBus
bus = SMBus(1)` : `from machine import I2C, Pin
bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)`;
      const write = h.pi ? 'write_i2c_block_data' : 'writeto_mem';
      const read = h.pi ? 'read_i2c_block_data' : 'readfrom_mem';
      return {title:h.pi?'Python 3 · smbus2':'MicroPython · I²C0',code:`from time import sleep
${setup}

addr = 0x48
while True:
    # A0 against GND, ±4.096 V, single shot at 128 SPS
    bus.${write}(addr, 0x01, bytes([0xC3, 0x83]))
    sleep(0.012)
    hi, lo = bus.${read}(addr, 0x00, 2)
    raw = (hi << 8) | lo
    if raw >= 32768:
        raw -= 65536
    print("A0", raw * 0.000125, "V")
    sleep(0.5)`};
    }
    return {title:'Arduino · Serial Monitor at 115200 baud',code:`#include <Wire.h>
const uint8_t addr = 0x48;

void setup() {
  Serial.begin(115200);
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
}

bool readA0(int16_t &raw) {
  Wire.beginTransmission(addr);
  Wire.write(0x01);  // Config register
  Wire.write(0xC3);  // A0 against GND, ±4.096 V, single shot
  Wire.write(0x83);  // 128 SPS, comparator off
  if (Wire.endTransmission()) return false;
  delay(12);
  Wire.beginTransmission(addr);
  Wire.write(0x00);  // Conversion register
  if (Wire.endTransmission()) return false;
  if (Wire.requestFrom(addr, uint8_t(2)) != 2) return false;
  uint16_t highByteValue = uint16_t(Wire.read()) << 8;
  raw = int16_t(highByteValue | Wire.read());
  return true;
}

void loop() {
  int16_t raw;
  if (readA0(raw)) {
    Serial.print("A0 ");
    Serial.print(raw * 0.000125, 4);
    Serial.println(" V");
  } else {
    Serial.println("Check wiring and address");
  }
  delay(500);
}`};
  }
  devices.electronics_ads1115 = {
    name:'ADS1115', type:'16-bit ADC · I²C · 0x48–0x4B',
    summary:'Analog-to-digital converter with programmable gain. Read four single-ended inputs or two differential pairs, one conversion at a time at up to 860 samples per second.',
    connect:h=>({
      caution:'The chip accepts a 2–5.5 V supply and typically draws 150 µA while converting, plus board and pull-up current. Use 3.3 V for VDD and the module side of I²C. Keep every analog input between GND and VDD even with the ±4.096 V range selected.',
      blocks:[block('ADS1115',h.name,...bus(h,'VDD')),
        block('ADS1115','Test divider',power('VDD','3.3 V'),ground('GND','GND'),
          ground('ADDR','GND'),wire('A0','Midpoint'))],
      steps:[
        'Solder wires or a 2.54 mm header to the pads. Connect ADDR to GND for address 0x48. Leave ALRT and A1–A3 open. '+i2c,
        'Connect two 10 kΩ resistors in series between VDD and GND. Connect their midpoint to A0. Use the same supply and ground as the module.',
        h.bus+' Look for 0x48.'+(h.pi?' Install python3-smbus2 for the example.':''),
        'Run the example. At 128 samples per second, each single conversion takes about 8 ms. The example waits 12 ms and scales the signed result by 125 µV per count. Expect about 1.65 V on A0.',
        'To check zero, switch off, move A0 from the midpoint to GND and restart. Expect close to 0 V. Disconnect the divider before attaching a sensor.'
      ],
      example:ads1115Test(h),
      docs:[['ADS1115-M board drawing','https://www.hestore.eu/en/prod_getfile.php?id=16090#page=2'],
        ['TI ADS1115 datasheet','https://www.ti.com/lit/ds/symlink/ads1115.pdf']]
    })
  };
  function lightTest(h) {
    if (h.pi) return {title:'Python 3 · smbus2',code:`from smbus2 import SMBus, i2c_msg
from time import sleep

addr = 0x23
with SMBus(1) as bus:
    bus.write_byte(addr, 0x01)
    bus.write_byte(addr, 0x10)
    while True:
        sleep(0.5)
        data = i2c_msg.read(addr, 2)
        bus.i2c_rdwr(data)
        hi, lo = list(data)
        print((hi * 256 + lo) / 1.2, "lx")`};
    if (h.name==='Pico 2') return {title:'MicroPython · I²C0',code:`from machine import I2C, Pin
from time import sleep_ms

bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
addr = 0x23
bus.writeto(addr, bytes([0x01]))
bus.writeto(addr, bytes([0x10]))
while True:
    sleep_ms(500)
    hi, lo = bus.readfrom(addr, 2)
    print((hi * 256 + lo) / 1.2, "lx")`};
    return {title:'Arduino · Serial Monitor at 115200 baud',code:`#include <Wire.h>
const uint8_t addr = 0x23;

void command(uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(value);
  Wire.endTransmission();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
  command(0x01);
  command(0x10);
}

void loop() {
  delay(500);
  if (Wire.requestFrom(addr, uint8_t(2)) == 2) {
    uint16_t raw = uint16_t(Wire.read()) << 8;
    raw |= Wire.read();
    Serial.print(raw / 1.2);
    Serial.println(" lx");
  } else {
    Serial.println("Check wiring and address");
  }
}`};
  }
  devices.electronics_bh1750_gy302 = {
    name:'BH1750 · GY-302', type:'I²C · 0x23 / 0x5C',
    summary:'Digital ambient light sensor. The BH1750FVI measures illuminance in lux through the window on top of the GY-302 board.',
    connect:h=>({
      caution:'Use 3.3 V for VCC and I²C. Keep 5 V off SDA, SCL and ADDR. At 100 lx the chip draws 120 µA typical and 190 µA maximum under datasheet conditions. The regulator and pull-ups draw additional current.',
      blocks:[block('GY-302',h.name,...bus(h))],
      steps:[
        'Solder the five-pin header or wire directly to the pads. Keep the optical window clear. '+i2c,
        'Leave ADDR open on this module for 0x23. To use a second GY-302, connect its ADDR to 3.3 V with power off and use 0x5C for that board.',
        h.bus+' Check for 0x23.'+(h.pi ? ' Install python3-smbus2 for the example.' : ''),
        'Run the example in room light. It sends 0x01 to power on and 0x10 for continuous high resolution. Allow at least 180 ms before the first read. At default sensitivity, divide the two-byte value (high byte first) by 1.2 for lux.',
        'Shade the sensor with your hand, then uncover it. The readings should fall and rise again.'
      ],
      example:lightTest(h),
      docs:[['GY-302 pinout and setup','https://www.nznelectronics.co.nz/apps/nzn/doc/bh1750-gy-302-light-sensor-module-digital-lux-i2c-3v-to-5v/46239850070112'],
        ['ROHM BH1750FVI datasheet','https://s3.amazonaws.com/snapeda/datasheet/BH1750FVI_ROHM_Semiconductor.pdf']]
    })
  };
  function compassTest(h) {
    if (!h.pi && h.name!=='Pico 2') return {title:'Arduino · Serial Monitor at 115200 baud',code:`#include <Wire.h>
#include <math.h>

const uint8_t addr = 0x0D;

bool configure(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readBytes(uint8_t reg, uint8_t count) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  return Wire.endTransmission(false) == 0 &&
         Wire.requestFrom(addr, count) == count;
}

int16_t axis() {
  uint16_t lo = Wire.read();
  return int16_t(lo | (uint16_t(Wire.read()) << 8));
}

void setup() {
  Serial.begin(115200);
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
  if (!configure(0x0B, 0x01) || !configure(0x09, 0x01)) {
    Serial.println("Check QMC5883L at 0x0D");
    while (true) delay(1000);
  }
}

void loop() {
  delay(100);
  if (!readBytes(0x06, 1)) return;
  uint8_t status = Wire.read();
  if (!(status & 1) || !readBytes(0x00, 6)) return;
  int16_t x = axis(), y = axis(), z = axis();
  if (status & 2) {
    Serial.println("Overflow");
    return;
  }
  Serial.print("XYZ uT  ");
  Serial.print(x / 120.0); Serial.print("  ");
  Serial.print(y / 120.0); Serial.print("  ");
  Serial.print(z / 120.0);
  if (x || y) {
    float angle = atan2(y, x) * 180.0 / PI;
    Serial.print("  XY deg  ");
    Serial.print(angle < 0 ? angle + 360 : angle);
  }
  Serial.println();
}`};
    const setup = h.pi ? `from smbus2 import SMBus
bus = SMBus(1)
def read(reg, n):
    return bytes(bus.read_i2c_block_data(0x0D, reg, n))
def write(reg, value):
    bus.write_byte_data(0x0D, reg, value)` :
      `from machine import I2C, Pin
bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
def read(reg, n):
    return bus.readfrom_mem(0x0D, reg, n)
def write(reg, value):
    bus.writeto_mem(0x0D, reg, bytes([value]))`;
    return {title:h.pi?'Python 3 · smbus2':'MicroPython · I²C0',code:`from math import atan2, pi
from struct import unpack
from time import sleep
${setup}

write(0x0B, 0x01)  # set/reset period
write(0x09, 0x01)  # continuous, 10 Hz, +/-2 G
while True:
    sleep(0.1)
    status = read(0x06, 1)[0]
    if not (status & 1):
        continue
    x, y, z = unpack("<hhh", read(0x00, 6))
    if status & 2:
        print("Overflow")
        continue
    angle = (atan2(y, x) * 180 / pi) % 360 if x or y else None
    print("XYZ uT", x / 120, y / 120, z / 120, "XY deg", angle)`};
  }
  devices.electronics_gy271_qmc5883l = {
    name:'GY-271 · QMC5883L', type:'I²C · 0x0D',
    summary:'The QMC5883L measures the magnetic field along three axes. The example displays X, Y and Z in microtesla and the uncalibrated field angle from +X toward +Y.',
    connect:h=>({
      caution:'The module accepts 3.3–5 V at VCC. Use 3.3 V here to keep its I²C pull-ups at a safe level. Keep 5 V off the sensor data lines. QST lists 2.6 mA peak chip current. Allow additional current for the regulator and pull-ups.',
      blocks:[block('GY-271',h.name,...bus(h))],
      steps:[
        'With the components facing you and the pads on the left, wire the top four pads. Leave DRDY open. The example polls register 0x06. '+i2c,
        h.bus+' Expect 0x0D. If the scanner shows 0x1E instead, check the chip version before running this QMC5883L example.'+(h.pi?' Install python3-smbus2.':''),
        'Run the example away from magnets, motors and steel. It selects continuous sampling at 10 Hz and ±2 gauss. Each axis returns a signed 16-bit value, low byte first, at 120 counts per µT.',
        'Hold the board level and turn it slowly. X and Y should change while Z stays roughly steady. Tilt it to check Z. If you see Overflow, move away from strong magnetic fields.',
        'For a heading, calibrate offsets and scale with the board installed, account for the mounting direction and compensate for tilt. Apply local magnetic declination for true north.'
      ],
      example:compassTest(h),
      docs:[['vipitec GY-271','https://www.vipitec.de/produkt/gy-271-digitaler-3-achsen-kompass-3-3-5-v-i2c-qmc5883l_06-0002-00004A'],
        ['QST QMC5883L datasheet','https://www.qstcorp.com/upload/pdf/202512/13-52-04%20QMC5883L%20Datasheet%20Rev.%20B.pdf']]
    })
  };
  function pressureTest(h) {
    if (!h.pi && h.name!=='Pico 2') return {title:'Arduino · Serial Monitor at 115200 baud',code:`#include <Wire.h>
#include <Adafruit_BMP085.h>

Adafruit_BMP085 sensor;

void setup() {
  Serial.begin(115200);
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
  if (!sensor.begin()) {
    Serial.println("Check BMP180 at 0x77");
    while (true) delay(1000);
  }
}

void loop() {
  Serial.print(sensor.readTemperature());
  Serial.print(" C   ");
  Serial.print(sensor.readPressure() / 100.0);
  Serial.println(" hPa");
  delay(1000);
}`};

    const setup = h.pi ? `from smbus2 import SMBus
bus = SMBus(1)
def read(reg, n):
    return bytes(bus.read_i2c_block_data(0x77, reg, n))
def write(reg, value):
    bus.write_byte_data(0x77, reg, value)` :
      `from machine import I2C, Pin
bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
def read(reg, n):
    return bus.readfrom_mem(0x77, reg, n)
def write(reg, value):
    bus.writeto_mem(0x77, reg, bytes([value]))`;
    return {title:h.pi ? 'Python 3 · smbus2' : 'MicroPython · I²C0',code:`from struct import unpack
from time import sleep
${setup}

if read(0xD0, 1)[0] != 0x55:
    raise ValueError("Check BMP180 at 0x77")

# Bosch calibration words, high byte first
cal = unpack(">hhhHHHhhhhh", read(0xAA, 22))
ac1, ac2, ac3, ac4, ac5, ac6, b1, b2, _, mc, md = cal

def sample(command):
    write(0xF4, command)
    sleep(0.01)
    return unpack(">H", read(0xF6, 2))[0]

while True:
    # Temperature compensation, then pressure at OSS 0
    ut = sample(0x2E)
    x = ((ut - ac6) * ac5) >> 15
    b5 = x + (mc << 11) // (x + md)
    temp = ((b5 + 8) >> 4) / 10
    up = sample(0x34)
    b6 = b5 - 4000
    sq = (b6 * b6) >> 12
    x = ((b2 * sq) >> 11) + ((ac2 * b6) >> 11)
    b3 = (4 * ac1 + x + 2) >> 2
    x = ((ac3 * b6) >> 13) + ((b1 * sq) >> 16)
    b4 = (ac4 * (32768 + ((x + 2) >> 2))) >> 15
    p = (up - b3) * 100000 // b4
    x = (3038 * (p >> 8) ** 2) >> 16
    p += (x + ((-7357 * p) >> 16) + 3791) >> 4
    print(temp, "C", p / 100, "hPa")
    sleep(1)`};
  }
  devices.electronics_bmp180_gy68 = {
    name:'BMP180 · GY-68', type:'I²C · 0x77',
    summary:'Barometric pressure from 300 to 1100 hPa and temperature in °C. The pressure port is the small hole in the metal cap.',
    connect:h=>({
      caution:'Use this wiring only if your module supports direct power at the 3.3 pad. Leave VCC disconnected. Never feed both pads or apply 5 V to 3.3, SDA or SCL. The BMP180 draws up to 1 mA during conversion, plus board and bus current.',
      blocks:[block('GY-68',h.name,...bus(h,'3.3'))],
      steps:[
        'With the metal cap facing you and the pads at the top, the rightmost pad is 3.3. Connect it to regulated 3.3 V. This revision has pull-ups to the same rail. Keep the pressure port clear and shield it from direct airflow.',
        h.bus+' Expect 0x77. Register 0xD0 should read 0x55. The address is fixed, so use a separate bus or multiplexer for another device at 0x77.',
        h.pi ? 'Install python3-smbus2 and run the Python example.' : h.name==='Pico 2' ?
          'Run the example in MicroPython. It reads the factory calibration directly from the sensor.' :
          'Install the Adafruit BMP085 Library and its dependencies in Arduino Library Manager. This driver also supports BMP180. Upload the sketch and open the Serial Monitor.',
        'Check for a temperature and pressure reading each second. Move upstairs and let the sensor settle. Pressure should decrease. Compare with local station pressure at your elevation, since weather reports often correct to sea level.'
      ],
      example:pressureTest(h),
      docs:[['GY-68 power and pins','https://www.addicore.com/products/bmp180-digital-barometric-pressure-temperature-altitude-sensor'],
        ['Bosch BMP180 datasheet','https://cdn-shop.adafruit.com/datasheets/BST-BMP180-DS000-09.pdf'],
        ...(!h.pi && h.name!=='Pico 2' ? [['Arduino driver','https://github.com/adafruit/Adafruit-BMP085-Library']] : [])]
    })
  };
  devices.electronics_ina219 = {
    name:'INA219', type:'I²C · 0x40',
    summary:'Measures DC current, bus voltage and power in the positive supply lead. The Adafruit #904 has a 0.1 Ω shunt, a 0–26 V bus range and a maximum measurement range of ±3.2 A. Use 3.3 V for logic.',
    connect:h=>({
      caution:'VIN+ and VIN− are the two ends of the shunt. Both go in the positive lead. Connecting VIN− to supply ground would short the supply. Keep the load voltage off VCC and GPIO.',
      blocks:[
        block('INA219 logic',h.name,...bus(h)),
        block('Load circuit','Connect to',power('Supply +','VIN+ on INA219'),power('VIN− on INA219','Load +'),
          ground('Supply −','Load −'),ground('Supply −','INA219 GND'))
      ],
      steps:[
        'Use the four logic pads or one STEMMA QT cable. For the load, use the screw terminals. With the header row at the bottom, VIN+ is on the right and VIN− on the left.',
        'For a first test, use a current-limited 5 V DC supply and a 100 Ω resistor rated at least 0.5 W as the load. Leave the load supply off while setting up I²C.',
        h.bus+' Expect 0x40 with both address jumpers open. If a PCA9685 already uses 0x40, switch off and bridge only A0 on the back of the INA219 for 0x41.',
        'Initialize the INA219 driver at the chosen address for a 0.1 Ω shunt. Switch on the test supply. Expect about 5 V, 50 mA and 0.25 W. If current is negative, switch off and check the sense lead direction.'
      ],
      docs:[['Board wiring and calibration','https://learn.adafruit.com/adafruit-ina219-current-sensor-breakout?view=all'],
        ['INA219 specifications','https://www.ti.com/product/INA219']]
    })
  };
  function gyroTest(h) {
    if (h.pi || h.name==='Pico 2') {
      const setup=h.pi?`from smbus2 import SMBus
bus = SMBus(1)
def write(reg, value):
    bus.write_byte_data(0x68, reg, value)
def sample():
    return bytes(bus.read_i2c_block_data(0x68, 0x43, 6))`:
`from machine import I2C, Pin
bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
def write(reg, value):
    bus.writeto_mem(0x68, reg, bytes([value]))
def sample():
    return bus.readfrom_mem(0x68, 0x43, 6)`;
      return {title:h.pi?'Python 3 · smbus2':'MicroPython · I²C0',code:`from struct import unpack
from time import sleep
${setup}

write(0x6B, 1)  # wake, X gyro clock
sleep(0.1)
write(0x1B, 0)  # ±250 degrees per second
while True:
    x, y, z = unpack(">hhh", sample())
    print("X Y Z (deg/s)", x/131, y/131, z/131)
    sleep(0.1)`};
    }
    return {title:'Arduino · Serial Monitor at 115200 baud',code:`#include <Wire.h>
const uint8_t addr = 0x68;

void setReg(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  if (Wire.endTransmission()) {
    Serial.println("Check GY-521 at 0x68");
    while (true) delay(1000);
  }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
  setReg(0x6B, 1);  // wake, X gyro clock
  delay(100);
  setReg(0x1B, 0);  // ±250 degrees per second
  Serial.println("X Y Z (deg/s)");
}

void loop() {
  delay(100);
  Wire.beginTransmission(addr);
  Wire.write(0x43);
  if (Wire.endTransmission(false)) return;
  if (Wire.requestFrom(addr, uint8_t(6)) != 6) return;
  for (int i = 0; i < 3; ++i) {
    uint16_t hi = uint16_t(Wire.read()) << 8;
    int16_t rate = int16_t(hi | Wire.read());
    Serial.print(rate / 131.0);
    Serial.print(' ');
  }
  Serial.println();
}`};
  }

  devices.electronics_mpu6050_gy521_compact = {
    name:'GY-521', type:'I²C · 0x68',
    summary:'MPU-6050 six-axis IMU with a three-axis accelerometer (±2 to ±16 g) and gyroscope (±250 to ±2000 °/s). This hookup assumes a GY-521 with an onboard 3.3 V regulator.',
    connect:h=>({
      caution:'Confirm that your module accepts 5 V at VCC. Never apply 5 V to the chip or data pins. With only power and ground connected, verify that SDA and SCL idle at 3.3 V. Switch off before wiring data. The chip typically draws 3.8 mA with both sensors on and the DMP off. Allow extra current for the regulator and LED.',
      blocks:[block('GY-521',h.name,...sensorPower(h),
        wire('SDA',h.sda),clock('SCL',h.scl),ground('AD0','GND'))],
      steps:['Face the components toward you with VCC at the top left. Tie AD0 to ground for 0x68. A 3.3 V logic high selects 0x69. Leave XDA, XCL and INT open for polling.',
        h.bus+' Look for 0x68.'+(h.pi?' Install python3-smbus2.':''),
        'Run the example to wake the chip and select ±250 °/s. Hold the board still. All three angular rates should settle near zero, with some offset.',
        'Rotate around each marked axis, then spin the board flat to test Z. Reverse the motion and check that the sign changes. Readings are rates in degrees per second.'],
      example:gyroTest(h),
      docs:[['GY-521 module','https://smartxpwiki.ewi.utwente.nl/lib/exe/fetch.php?media=arduino_playground_-_mpu-6050.pdf'],
        ['MPU-6050 specifications','https://cdn.sparkfun.com/assets/a/4/6/8/e/MPU_6050.pdf'],
        ['Address selection','https://learn.adafruit.com/mpu6050-6-dof-accelerometer-and-gyro/pinouts']]
    })
  };
  devices.electronics_vl53l0x = {
    name:'VL53L0X', type:'I²C · 0x29',
    summary:'Measures distance by timing reflected infrared light. The six-pin V2 carrier includes a regulator and I²C level shifting. Use 3.3 V at VIN.',
    connect:h=>({
      caution:'Use a carrier rated for 3.3 V at VIN and on I²C. Leave GPIO1 and XSHUT open for one sensor. For multiple sensors verify onboard XSHUT pull-ups and use open-drain control. Pull low or release to high impedance with internal pull-ups off. Never drive XSHUT high.',
      blocks:[block('VL53L0X',h.name,...bus(h,'VIN'))],
      steps:['Leave GPIO1 and XSHUT open for one sensor. Keep the optical windows clear and remove the shipping film. '+i2c,
        h.bus,'Expect 0x29. Initialize a VL53L0X driver and read millimeters while moving a flat target. Multiple sensors start at the same address. Enable them one at a time with XSHUT and assign separate addresses after each reset.'],
      docs:[['Sensor datasheet','https://www.st.com/resource/en/datasheet/vl53l0x.pdf'],['Example carrier and XSHUT limits','https://www.pololu.com/product/2490']]
    })
  };
  // The monochrome Grove controller accepts a control byte and one data byte.
  // Address the LCD alone, without probing or initializing an RGB driver.
  function groveLcdTest(h) {
    if (h.pi || h.name==='Pico 2') {
      const setup = h.pi ? `from smbus2 import SMBus
bus = SMBus(1)
def send(control, value):
    bus.write_byte_data(0x3E, control, value)` :
        `from machine import I2C, Pin
bus = I2C(0, sda=Pin(4), scl=Pin(5), freq=100000)
def send(control, value):
    bus.writeto(0x3E, bytes([control, value]))`;
      return {title:h.pi?'Python 3 · smbus2':'MicroPython · I²C0',code:`from time import sleep
${setup}

sleep(0.06)
for cmd in (0x28, 0x28, 0x28, 0x28, 0x0C, 0x01, 0x06):
    send(0x80, cmd)
    sleep(0.005)

for pos, line in ((0x84, "DECK2000"), (0xC1, "GROVE LCD 16x2")):
    send(0x80, pos)
    for char in line:
        send(0x40, ord(char))`};
    }
    return {title:'Arduino · Wire',code:`#include <Wire.h>

void sendLCD(uint8_t control, uint8_t value) {
  Wire.beginTransmission(0x3E);
  Wire.write(control);
  Wire.write(value);
  Wire.endTransmission();
}

void lineAt(uint8_t pos, const char *text) {
  sendLCD(0x80, pos);
  while (*text) sendLCD(0x40, *text++);
}

void setup() {
  Wire.begin(${wirePins(h)});
  Wire.setClock(100000);
  delay(60);
  const uint8_t initLCD[] = {0x28, 0x28, 0x28, 0x28, 0x0C, 0x01, 0x06};
  for (uint8_t cmd : initLCD) {
    sendLCD(0x80, cmd);
    delay(5);
  }
  lineAt(0x84, "DECK2000");
  lineAt(0xC1, "GROVE LCD 16x2");
}

void loop() {}`};
  }
  devices.display_grove_lcd_16x2_white_blue = {
    name:'Grove 16×2 LCD', type:'I²C · 0x3E',
    summary:'Seeed Studio 104020111 displays two rows of 16 white characters on a blue backlight. It has a four-wire Grove I²C socket and a fixed backlight color.',
    connect:h=>{
      const i2cVoltage = h.nano ? 5 : 3.3;
      const vcc = h.nano ? h.five : h.v;
      return {
        i2cVoltage, vcc,
        caution:'Use '+i2cVoltage+' V for VCC and the I²C pull-ups with this controller. Seeed rates the module at 200 mA at 5 V. Check the available rail current with the backlight on. Never power the LCD from a GPIO pin.'+
          (h.nano ? ' Use the 5V pin. The Nano’s 3V3 output is limited to 50 mA.' :
            ' Keep 5 V off SDA and SCL. If the available rail current is unknown or insufficient, use a separate regulated 3.3 V supply with common ground and disconnect the controller’s VCC lead.'),
        blocks:[block('Grove cable',h.name,ground('GND · black',h.g),power('VCC · red',vcc),
          wire('SDA · white',h.sda),clock('SCL · yellow',h.scl))],
        steps:[
          'Use a keyed Grove-to-jumper cable on J1. Connect the leads by signal name. Leave room below the display for the cable.',
          'Newer boards include pull-ups. If neither the display nor the host bus has them, fit one 10 kΩ resistor from SDA to VCC and another from SCL to VCC.',
          h.bus+' Expect the 7-bit address 0x3E.'+(h.pi?' Install python3-smbus2 for the example.':''),
          'Run the example. You should see DECK2000 above GROVE LCD 16x2. The commands set the cursor to column 4 on the first row and column 1 on the second, counting from zero.',
          'If the backlight comes on without text, check the address and the white and yellow leads. Use the Grove character LCD protocol. RGB backlight commands are unsupported.'
        ],
        example:groveLcdTest(h),
        docs:[['Seeed pinout and setup','https://wiki.seeedstudio.com/Grove-16x2_LCD_Series/'],
          ['Module rating','https://files.seeedstudio.com/Seeed_Certificate/documents_certificate/104020111-CE.pdf'],
          ['Seeed LCD driver','https://github.com/Seeed-Studio/Grove_LCD_RGB_Backlight']]
      };
    }
  };
  function max7219Test(h,chain) {
    if (h.pi || h.name==='Pico 2') {
      const setup = h.pi ? `from gpiozero import DigitalOutputDevice
din, cs, clk = [DigitalOutputDevice(n) for n in (18, 23, 24)]

def set_pin(pin, state):
    pin.value = state` : `from machine import Pin
din, cs, clk = [Pin(n, Pin.OUT, value=0) for n in (6, 7, 8)]

def set_pin(pin, state):
    pin.value(state)`;
      return {title:h.pi?'Python 3 · gpiozero':'MicroPython · GPIO',code:`${setup}

def write_reg(reg, data):
    set_pin(cs, 0)
    word = (reg << 8) | data
    ${chain?'word |= word << 16  # one word per driver, farthest first\n    ':''}for bit in range(${chain?31:15}, -1, -1):
        set_pin(din, (word >> bit) & 1)
        set_pin(clk, 1)
        set_pin(clk, 0)
    set_pin(cs, 1)

write_reg(0x0C, 0)  # shutdown during setup
write_reg(0x0F, 0)  # display test off
write_reg(0x09, 0)  # raw LED bits
write_reg(0x0B, 7)  # scan all eight digits
write_reg(0x0A, 0)  # minimum brightness
for i in range(8):
    write_reg(i + 1, (1 << i) | (128 >> i))
write_reg(0x0C, 1)`};
    }
    const pins = h.nano ? [9,10,3] : h.esp8266 ? [14,12,13] : [4,5,6];
    return {title:'Arduino · shiftOut',code:`const int dataPin = ${pins[0]}, csPin = ${pins[1]}, clockPin = ${pins[2]};

void writeReg(byte reg, byte data) {
  digitalWrite(csPin, LOW);
${'  shiftOut(dataPin, clockPin, MSBFIRST, reg);\n  shiftOut(dataPin, clockPin, MSBFIRST, data);\n'.repeat(chain?2:1).trimEnd()}
  digitalWrite(csPin, HIGH);
}

void setup() {
  pinMode(dataPin, OUTPUT);
  pinMode(csPin, OUTPUT);
  pinMode(clockPin, OUTPUT);
  digitalWrite(clockPin, LOW);
  writeReg(0x0C, 0);  // shutdown during setup
  writeReg(0x0F, 0);  // display test off
  writeReg(0x09, 0);  // raw LED bits
  writeReg(0x0B, 7);  // scan all eight digits
  writeReg(0x0A, 0);  // minimum brightness
  for (int i = 0; i < 8; ++i)
    writeReg(i + 1, (1 << i) | (128 >> i));
  writeReg(0x0C, 1);
}

void loop() {}`};
  }
  devices.display_max7219_8x8 = {
    name:'MAX7219 · 8×8', type:'5 V · DIN / CS / CLK',
    summary:'The MAX7219 scans 64 single-color LEDs. It shifts data in on rising clock edges and latches each 16-bit word when CS (LOAD) rises. Use the DIN end for a single module.',
    variants:{chain:'Two chained modules'},
    connect(h,variant) {
      const chain=variant==='chain';
      return {
        chain,
        caution:'Use a separate regulated 5 V supply rated for at least '+(chain?'1 A for two modules':'500 mA for one module')+'. The driver typically draws 330 mA with all segments on at 40 mA per segment. Actual current depends on the fitted resistor and brightness. '+powerController(h)+' and join grounds. Never feed 5 V back into the controller. Leave the last DOUT disconnected.',
        blocks:[
          block('External 5 V','Matrix input',power('Supply +','VCC'),ground('Supply −','GND')),
          ...(h.nano ? [
            block(h.name,'Matrix input',wire(h.a,'DIN'),wire(h.b,'CS'),clock(h.c,'CLK'),ground(h.g,'GND'))
          ] : [
            block('Same 5 V supply','74AHCT125 · DIP-14',power('Supply +','14 · VCC'),ground('Supply −','7 · GND'),
              ground('Supply −','1, 4, 10 · OE'),power('Supply +','13 · 4OE'),ground('Supply −','12 · 4A')),
            block(h.name,'74AHCT125 inputs',wire(h.a,'2 · 1A'),wire(h.b,'5 · 2A'),clock(h.c,'9 · 3A'),ground(h.g,'7 · GND')),
            block('74AHCT125 outputs','Matrix input',wire('3 · 1Y','DIN'),wire('6 · 2Y','CS'),clock('8 · 3Y','CLK'))
          ]),
          ...(chain ? [
            block('Matrix 1 · output','Matrix 2 · input',wire('DOUT','DIN'),wire('CS','CS'),clock('CLK','CLK')),
            block('Same external 5 V','Matrix 2 · input',power('Supply +','VCC'),ground('Supply −','GND'))
          ]:[])
        ],
        steps:[
          ...(chain?['Wire the controller interface to the first DIN row. Connect only DOUT, CS and CLK from its output row to DIN, CS and CLK on the second module. Feed both modules in parallel from the same fused 5 V supply with separate returns. Leave the first output power pads open. Verify pad order by label.']:[]),
          'Use the header marked DIN. The opposite row is for chaining another display. Check for 10 µF and 100 nF across VCC and GND near each driver. Add them if missing, with the electrolytic negative lead at GND.',
          h.nano ? 'The classic Nano has 5 V outputs. Connect its three signal pins directly. Keep the external supply positive off the Nano.' :
            'The MAX7219 requires at least 3.5 V for HIGH. Use a 5 V 74AHCT125 to translate all three signals. Fit 100 nF between 14 and 7. Tie 1, 4 and 10 low to enable the first three gates. Connect 13 to 5 V and 12 to ground. Leave pin 11 open.',
          'Fit a separate 10 kΩ pull-down from each '+(h.nano?'signal to ground.':'buffer input (2, 5, 9) to ground.')+' Keep outputs low while starting. Power the display'+(h.nano?'':' and buffer')+' before sending data. Stop data and drive the lines low before removing display power.',
          (h.pi?'Install python3-gpiozero. Use BCM numbering. ':'')+'Run the example with '+(chain?'two modules. Shift two 16-bit words before raising CS, farthest module first.':'one module.')+' Send the register byte first, most significant bit first.',
          'Expect a dim X across both diagonals on each module. If the screen stays dark, check the DIN end, common ground and CS and CLK labels before increasing brightness.'
        ],
        example:max7219Test(h,chain),
        docs:[['SigmaNortec module','https://sigmanortec.ro/de/8x8-led-matrixmodul-max7219-5v'],
          ['MAX7219 registers','https://www.analog.com/media/en/technical-documentation/data-sheets/MAX7219-MAX7221.pdf'],
          ...(!h.nano ? [['74AHCT125 pinout','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']] : [])]
      };
    }
  };
  function st7789Test(h) {
    if (!h.pi && h.name!=='Pico 2') {
      const pins=h.nano?'5, 10, 9, 3':h.esp8266?'4, 12, 14, 13':gpioNumbers(h.d,h.b,h.a,h.c);
      return {title:'Arduino · Adafruit ST7789',code:`#include <Adafruit_GFX.h>
#include <Adafruit_ST7789.h>

// Software SPI: CS unused, DC, data, clock, reset
Adafruit_ST7789 lcd(-1, ${pins});

void setup() {
  lcd.init(240, 240, SPI_MODE3);
  lcd.fillRect(0, 0, 80, 240, ST77XX_RED);
  lcd.fillRect(80, 0, 80, 240, ST77XX_GREEN);
  lcd.fillRect(160, 0, 80, 240, ST77XX_BLUE);
}

void loop() {}`};
    }
    const setup=h.pi?`import spidev
from gpiozero import DigitalOutputDevice
spi = spidev.SpiDev()
spi.open(0, 0)
spi.max_speed_hz = 4000000
spi.mode = 3
write = spi.writebytes2
reset, dc = [DigitalOutputDevice(n) for n in (24, 25)]`:
`from machine import Pin, SPI
spi = SPI(0, baudrate=4000000, polarity=1, phase=1,
          sck=Pin(6), mosi=Pin(7), miso=Pin(4))
write = spi.write
reset, dc = [Pin(n, Pin.OUT) for n in (8, 9)]`;
    return {title:h.pi?'Python 3 · spidev + gpiozero':'MicroPython · SPI0',code:`from time import sleep
${setup}

def command(op, *data):
    dc.off()
    write(bytes([op]))
    dc.on()
    if data:
        write(bytes(data))

reset.off()
sleep(0.02)
reset.on()
sleep(0.15)
command(0x11)  # sleep out
sleep(0.15)
command(0x3A, 0x55)  # RGB565
command(0x36, 0)
command(0x21)  # IPS inversion
command(0x13)
command(0x2A, 0, 0, 0, 239)
command(0x2B, 0, 0, 1, 63)  # fill all 320 RAM rows
command(0x2C)
row = bytes([248, 0])*80 + bytes([7, 224])*80 + bytes([0, 31])*80
for _ in range(320):
    write(row)
command(0x29)  # display on${h.pi?'\ninput("Press Enter to release GPIO")':''}`};
  }

  devices.display_st7789_130 = {
    name:'ST7789 · 1.3″ IPS', type:'SPI · 3.3 V', preferred:pico,
    summary:'240 × 240 color LCD. The seven-pin board keeps chip select active. Reserve the SPI lines for this display. SCL is clock and SDA is MOSI.',
    connect(h) {
      const pins=h.pi?['GPIO11 · pin 23','GPIO10 · pin 19',h.c,h.d]:[h.a,h.b,h.c,h.d];
      const signals=([clk,data,res,dc])=>[clock(clk,'SCL'),wire(data,'SDA'),wire(res,'RES'),wire(dc,'DC')];
      const blocks=[block('Regulated 3.3 V','ST7789',power('+','VCC'),ground('−','GND'))];
      if (h.nano) {
        blocks.push(
          block('Same 3.3 V supply','74LVC125A',power('+','14 · VCC'),ground('−','7 · GND'),
            ground('−','1, 4, 10, 13 · OE')),
          block(h.name,'74LVC125A',clock(h.a,'2 · 1A'),wire(h.b,'5 · 2A'),wire(h.c,'9 · 3A'),
            wire(h.d,'12 · 4A'),ground(h.g,'7 · GND')),
          block('74LVC125A','ST7789',...signals(['3 · 1Y','6 · 2Y','8 · 3Y','11 · 4Y'])));
      } else {
        blocks.push(block(h.name,'ST7789',...signals(pins),ground(h.g,'GND')));
      }
      return {
        pins,blocks,
        caution:'Use 3.3 V for power and signals. Never feed 5 V to the panel. Allow at least 100 mA of supply capacity for this test and check actual current with the backlight on. The exact module maximum is unspecified.'+
          (h.nano?' The Nano’s 3V3 output is limited to 50 mA. Use the external supply and shift all four outputs.':''),
        steps:[
          'Face the screen toward you with the header at the top. GND is on the left. Leave BLK open for the default backlight. Pull it low to turn the light off.',
          (h.bare?'Use the ESP-12E regulated rail with additional capacity for the panel.':'Power the controller over USB and the panel from a separate regulated 3.3 V supply.')+' Join the grounds before applying power.',
          ...(h.nano?['Fit a 5 V tolerant SN74LVC125A on a 14-pin adapter. Power pin 14 at 3.3 V. Ground pins 7, 1, 4, 10 and 13. Fit 100 nF between 14 and 7 and a 10 kΩ pull-down on each A input.']:[]),
          h.pi?'Enable SPI in raspi-config and install python3-spidev and python3-gpiozero. Use SPI0 on /dev/spidev0.0. Leave CE0 and MISO disconnected.':
            h.name==='Pico 2'?'Use MicroPython with SPI0 on GP6 and GP7. Leave GP4 (MISO) disconnected.':
            'Install Adafruit ST7735 and ST7789 Library, Adafruit GFX and Adafruit BusIO in Arduino Library Manager. The example uses software SPI with CS set to −1.',
          'Run the test. Expect three vertical red, green and blue bars. If only the backlight comes on, check the RES and DC leads, then check SCL and SDA. Reset the screen after changing the wiring.'
        ],
        example:st7789Test(h),
        docs:[['Seven-pin module','https://geeksvalley.com/wp-content/uploads/2021/07/1.3inch-IPS-Module.pdf'],
          ['Board schematic','https://www.icbanq.com/icdownload/data/ICBShop/Board/ZJY111_1.3_7P%20IPS%20TFT%20LCD%20Module.pdf'],
          ['ST7789 driver','https://github.com/adafruit/Adafruit-ST7735-Library/blob/master/Adafruit_ST7789.cpp'],
          ...(h.nano?[['SN74LVC125A','https://www.ti.com/lit/ds/symlink/sn74lvc125a.pdf']]:[])]
      };
    }
  };

  devices.display_ssd1306_096 = {
    name:'SSD1306', type:'I²C · 3.3 V',
    summary:'Monochrome 128 × 64 OLED for status text and graphics. The SBC-OLED01 accepts 3.3–5 V power and uses 3.3 V logic.',
    connect:h=>({
      blocks:[block('OLED',h.name,...bus(h))],
      steps:['Match the labels. Some four-pin OLEDs swap VCC and GND. '+i2c,h.bus,
        'Use the detected address, usually 0x3C or 0x3D. Select SSD1306 and 128 × 64 in the driver. Clear the buffer, draw text and send the buffer to the display.'],
      docs:[['SSD1306 setup','https://learn.adafruit.com/monochrome-oled-breakouts/circuitpython-usage']]
    })
  };
  devices.electronics_hc_sr04 = {
    name:'HC-SR04', type:'Pulse · 5 V',
    summary:'Sends a 40 kHz burst and returns the round-trip time as a pulse. TRIG is an input. ECHO is a 5 V output.',
    connect:h=>({
      caution:h.nano ? 'The classic Nano accepts the 5 V ECHO pulse directly. Configure D10 as an input. Do not use this wiring on a 3.3 V board.' :
        'Use only a 5 V module accepting 3.3 V TRIG. Build the voltage divider before connecting ECHO. Direct 5 V can damage the controller. The two resistors meet at the input pin.',
      blocks:[block('HC-SR04',h.name+(h.five?'':' / supply'),...sensorPower(h),
        wire('TRIG',h.a),wire(h.nano?'ECHO':'ECHO → 330 Ω → junction',h.b)),
        ...h.nano?[]:[block('Divider junction','Return',ground(h.b,'470 Ω → '+h.g))]],
      steps:[h.nano ? 'Set D9 to OUTPUT and hold it LOW. Set D10 to INPUT and use pulseIn(10, HIGH, 30000UL) after each trigger.' :
        'Use 1% resistors. With the GPIO input disconnected, check the divider with a 5 V test level at its top and no sensor attached. Expect about 2.94 V at the junction. Power down before connecting ECHO and the input. Configure TRIG as an output initially low and the junction as an input.',
        'Drive TRIG high for 10 µs, then low. Time the high pulse on ECHO with a 30 ms timeout. Wait at least 60 ms between measurements.',
        'Divide microseconds by 58 for centimeters. A flat target 20 cm away should give about 1160 µs. Treat a timeout as a missing reading.'],
      docs:[['Echo divider','https://gpiozero.readthedocs.io/en/stable/api_input.html#distancesensor-hc-sr04'],['Timing','https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf']]
    })
  };
  const displayDocs = ['Display installation',piDocs+'accessories/touch-display-2.html'];
  for (const [size,count] of [['8x8',64],['16x16',256],['8x32',256]]) {
    const name = 'WS2812B '+size.replace('x','×');
    const amps = (count*.06).toFixed(2);
    devices['display_ws2812b_'+size] = {
      name, type:'5 V · 800 kHz',
      summary:count+' individually addressable RGB LEDs. At 60 mA per pixel, full white could draw '+amps+' A. This is a planning estimate. Check your panel and limit brightness.',
      connect:h=>({
        caution:'Use a separate current-limited 5 V DC supply. Never feed the matrix through the controller or a breadboard. Fuse each supply branch for its wire and connector rating. Use multiple rated feeds from the same supply for high currents. Do not assume one pigtail can carry '+amps+' A.',
        blocks:[
          block('External 5 V',name,power('Fused +5 V','+5 V · power pair'),ground('Supply −','GND · power pair')),
          block('Common supply','74AHCT125',power('+5 V','14 · VCC'),ground('Supply −','7 · GND'),
            ground('Supply −','1 · 1OE'),power('+5 V','4, 10, 13 · OE'),ground('Supply −','5, 9, 12 · inputs')),
          block(h.name,'Buffer / ground',ground(h.g,'Supply −'),wire(h.pi?'GPIO10 · pin 19':h.a,'2 · 1A')),
          block('Buffer output','Matrix input',wire('3 · 1Y → 330 Ω','DIN · data in'),ground('Common GND','GND · input'))
        ],
        steps:[
          'With power off, find DIN by the arrow pointing into the panel. Check +5 V and GND by label. Use only verified, fused power injection points rated for the load. Insulate unused power leads and leave DOUT open.',
          'Use a 14-pin 74AHCT125 '+(h.nano?'as a 5 V data buffer.':'to raise the 3.3 V data signal to 5 V.')+' Leave outputs 6, 8 and 11 open. Place 100 nF between pins 14 and 7, a 10 kΩ pull-down from pin 2 to ground and the 330 Ω resistor close to DIN.',
          'Fit 1000 µF rated 10 V across the panel input, negative stripe to GND. Connect ground first. Verify 5 V and polarity and switch off before attaching the panel. Power the matrix and buffer before sending data.',
          h.pi ? 'Enable SPI0 and install Blinka and adafruit-circuitpython-neopixel-spi. Reserve SPI0 for this panel. Only MOSI is wired.'+
            (count===256?' For 256 pixels allow an SPI transfer buffer of at least 8192 bytes. Check /sys/module/spidev/parameters/bufsiz if the data breaks up.':'') :
            h.nano ? 'Install Adafruit NeoPixel in Arduino Library Manager. Upload the example to the classic Nano. The RGB buffer uses '+(3*count)+' bytes of its 2048 bytes of SRAM.' :
            'Run the test in MicroPython with the neopixel module. The example uses GPIO numbers and 800 kHz timing.',
          'Expect one dim red LED at the input end. Move the index from 0 to 1 to check direction. Map row turns on your actual panel before sending graphics. Swap red and green in software if the color order differs.'
        ],
        example:h.nano ? {
          title:'First pixel · Arduino',
          code:`#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel pixels(${count}, ${h.pixelPin}, NEO_GRB + NEO_KHZ800);
void setup() {
  pixels.begin();
  pixels.clear();
  pixels.setPixelColor(0, 16, 0, 0);
  pixels.show();
}
void loop() {}`
        } : {
          title:h.pi?'First pixel · Python':'First pixel · MicroPython',
          code:(h.pi ? ['import board','import neopixel_spi','pixels = neopixel_spi.NeoPixel_SPI(',
            '    board.SPI(), '+count+',','    auto_write=False',')'] :
            ['from machine import Pin','import neopixel','pixels = neopixel.NeoPixel(','    Pin('+h.pixelPin+', Pin.OUT), '+count,')'])
            .concat(['pixels.fill((0, 0, 0))','pixels[0] = (16, 0, 0)',h.pi?'pixels.show()':'pixels.write()']).join('\n')
        },
        docs:[['Power sizing','https://learn.adafruit.com/adafruit-neopixel-uberguide/powering-neopixels'],
          ['Wiring precautions','https://learn.adafruit.com/adafruit-neopixel-uberguide/best-practices'],
          ['Buffer pins','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf'],
          h.pi?['NeoPixel SPI','https://docs.circuitpython.org/projects/neopixel_spi/en/latest/examples.html']:
            h.nano?['Arduino NeoPixel','https://github.com/adafruit/Adafruit_NeoPixel']:
            ['MicroPython NeoPixel','https://docs.micropython.org/en/latest/library/neopixel.html']]
      })
    };
  }
  devices.display_hdmi_9inch_pcb800168 = {
    name:'9″ HDMI touch kit', type:'HDMI · USB touch',
    summary:'The full kit uses HDMI for video and USB for touch. The LCD driver needs its own 5 V, 2 A supply. The touch-only option contains no LCD or HDMI board.',
    connect(h) {
      if (!h.pi) return unsupported(h.name+' has no native HDMI output for this kit. Use a Raspberry Pi computer or PC with HDMI and a USB host port. The 50-pin ribbon requires the matched LCD driver.');
      return {
        caution:'Check that the driver is marked PCB800168 and matched to the panel. Use its Micro-USB input for power. Leave the 4-pin power extension unused. Keep the LCD and touch ribbons off GPIO and DSI.',
        blocks:[
          block('PCB800168','LCD kit',wire('6 · 50-pin TTL','Wide LCD ribbon'),
            power('5 · Backlight','Matching LED plug'),wire('1 · Buttons','Keypad harness')),
          block('PCB800168','Source',power('3 · Micro-USB','Separate 5 V / 2 A'),wire('2 · HDMI IN',h.name+' · '+h.hdmi)),
          block('Touch controller','Connect to',wire('4-wire input','Narrow touch tail'),
            wire('USB lead',h.usbOTG?'USB via OTG adapter':h.name+' · USB-A'))
        ],
        steps:[
          'Check the options in your order. For an LCD-only kit, omit the touch connections. Match the wide ribbon contacts to the open latch and close it squarely. Use the supplied backlight and button plugs only where they match.',
          'Connect the thin touch tail through the supplied extension to the separate USB touch board. Check connector markings before insertion. The LCD board’s Micro-USB socket carries power.',
          h.usbOTG ? 'Plug a Micro-USB OTG adapter into USB on the Zero. Reserve PWR IN for the Pi supply. Use a powered hub for additional devices.' : 'Plug the touch board’s USB cable into a host port on the Pi.',
          'Connect HDMI before booting. Power the LCD board, select HDMI with the keypad, then start the Pi. Check the desktop using a mode the display offers. Tap each corner. If the image works but touch does not, check for the controller with lsusb and confirm its Linux driver and calibration.'
        ],
        docs:[['Kit wiring','https://ae-pic-a1.aliexpress-media.com/kf/S57d4f40585fd4421b1e7e6b7069b7e81U.jpg'],
          ['PCB800168 ports','https://ae-pic-a1.aliexpress-media.com/kf/S080eef3f58ba40f6bd774c0bd46ed139O.jpg']]
      };
    }
  };
  devices.display_hdmi_9inch_pcb800168_compact = devices.display_hdmi_9inch_pcb800168;
  for (const size of [5,7]) {
    devices['display_raspberry_pi_touch_2_'+size+'inch'] = {
      name:size+'″ Touch Display 2', type:'DSI · 5 V',
      summary:'The '+size+'″ portrait panel sends touch data and receives video through one DSI cable. The supplied power lead takes 5 V from the Pi header.',
      connect:h=>{
        if (!h.display) return unsupported(h.name+' has no DSI display socket. Use a Pi 2 B, 3 B, 4 B or 5. The Zero camera connector cannot drive this panel.');
        const mini = h.display === 'CAM/DISP1';
        return {
          caution:'Disconnect the Pi supply and any other sources. Use a display ribbon, never a camera ribbon. Verify red on physical pin 2 and black on pin 6 before power-up.',
          blocks:[block('Display',h.name,wire('DSI · 15 pins',h.display+(mini?' · 22 pins':' · 15 pins')),
            power('J1 · red','5 V · pin 2'),ground('J1 · black','GND · pin 6'))],
          steps:['Use the supplied '+(mini?'15-to-22':'15-to-15')+' pin display ribbon. Lift each latch gently. At the panel, face the contacts away from the back of the display. At the Pi, face them toward the Ethernet and USB-A ports. Seat squarely and close both latches.',
            'Attach the small power plug to J1. The other plug spans pins 2, 4 and 6 with its empty middle over pin 4.',
            'Boot current Raspberry Pi OS. Check that the desktop appears and tapping moves the pointer. Set rotation in the screen configuration if needed.'],
          docs:[displayDocs]
        };
      }
    };
  }
  devices.electronics_ov5647_wide = {
    name:'OV5647', type:'CSI-2 · ribbon',
    summary:'5 MP camera for a Raspberry Pi CSI port. The ribbon supplies power and carries control signals and image data.',
    connect:h=>{
      if (!h.camera) return unsupported(h.name+' lacks a CSI camera port. Use a Raspberry Pi computer with a CSI socket, including the Zero 2 W.');
      const mini = h.cameraPins === 22;
      return {
        caution:'Unplug power before opening either latch. Use a camera ribbon, never a display ribbon. Verify connector orientation against the camera and Pi documentation.',
        blocks:[block('Camera',h.name,wire('CSI · 15 pins',h.camera+' · '+h.cameraPins+' pins'))],
        steps:['Use a '+(mini?'15-to-22':'15-to-15')+' pin camera ribbon. Open both latches. Align the exposed contacts with the connector contacts. On the Pi the contacts face away from the latch.',
          'Seat both ends straight, close the latches and leave a loose bend for camera movement. No separate power wire is needed.',
          'Boot Raspberry Pi OS and run rpicam-hello --list-cameras. Look for ov5647. Test with rpicam-still -o test.jpg. If undetected, check the cable with power off and check the vendor’s overlay instructions.'],
        docs:[['Camera installation','https://www.raspberrypi.com/quickstart/raspberry-pi-camera-module-3/']]
      };
    }
  };
  devices.electronics_esp32_2432s028r = {
    name:'ESP32 TFT', type:'USB · 3.3 V I²C',
    summary:'The onboard ESP32 drives the 240 × 320 TFT and resistive touch panel. To use it as a second screen, run firmware on it that draws incoming data.',
    connect:h=>({
      caution:'Check the CN1 labels. If GPIO22 is marked NC, this hookup requires a different revision. '+(h.bare?'Power the TFT over USB and the ESP-12E from regulated 3.3 V.':'Keep both boards on their own USB power.')+' Leave the CN1 power pin open.',
      blocks:[block('ESP32 TFT',h.name,ground('CN1 · GND',h.g),wire('CN1 · GPIO27',h.sda),clock('CN1 · GPIO22',h.scl)),
        block('Power','Supply',power('TFT USB','5 V USB'))],
      steps:['First upload a working display demo for your board over USB. GPIO21 drives the backlight on the reference board.',
        'For this example, configure the display ESP32 as an I²C target at 0x42 using SDA 27 and SCL 22. Buffer incoming bytes in onReceive and draw them as text in the main loop. '+i2c,
        h.bus,'Check for 0x42, then send the bytes for “Hello” in one write. This custom protocol requires firmware on both ends.'],
      docs:[['CYD pinout','https://randomnerdtutorials.com/esp32-cheap-yellow-display-cyd-pinout-esp32-2432s028r/'],['ESP32 I²C target','https://docs.espressif.com/projects/arduino-esp32/en/latest/api/i2c.html']]
    })
  };

  const sg90Docs = ['SG90 rating','https://towerpro.com.tw/product/sg90-7/'];
  const servoDocs = ['Servo power','https://learn.adafruit.com/16-channel-pwm-servo-driver/hooking-it-up'];
  const servoCaution = 'Size a separate regulated supply and fused wiring for simultaneous stall current. Return servo current directly to that supply. Join grounds, keep positive rails separate and never run servos through the controller or breadboard. Immobilize the assembly and remove horns before testing.';
  const jointDocs=[['Kit specifications','https://aifitlab.com/products/dsservo-rds3218-servo-motor'],
    ['Lead colors and timing','https://kitsguru.com/products/rds3218-180-degree-servo-motor']];
  function servoDriver(h,servo,pair=false) {
    const joint=servo==='RDS3218';
    const channel=i=>block('Channel '+i,pair?servo+' '+(i+1):servo,
      wire('PWM','Orange · signal'),power('V+','Red · power'),ground('GND','Brown · GND'));
    return {
      driver:'electronics_pca9685',pair,
      caution:servoCaution+' Use only a servo documented to accept 3.3 V pulses. '+(joint?
        'Use a separate 5 V, 3 A supply. Verify stall current and all connector ratings.':
        'Use a separate regulated 4.8 V servo supply.'),
      blocks:[block('PCA9685',h.name,...bus(h)),
        block('Terminal block','Servo supply',power('V+',joint?'5 V for RDS3218':'4.8 V for SG90'),ground('GND','Supply −')),
        channel(0),...(pair?[channel(1)]:[])],
      steps:[
        joint?'Use the 180° version with the orange signal wire. Remove the U-bracket. Match the red wire to the middle V+ row and brown to the ground edge.':
          'Remove the horn and check the plug order. Brown goes to the ground edge, red to the middle V+ row and orange to PWM.',
        'Leave the servo disconnected for the signal check. Keep the address jumpers open and leave OE open on the Adafruit #815. '+i2c,
        h.bus,
        'Check for 0x40. With the servo disconnected, set 50 Hz and channel 0 to about 307 of 4096 counts. Verify a 1.5 ms HIGH pulse with a scope. Disable the output and switch off all power before attaching one unloaded servo.',
        'Start with channel 0 off. Apply servo power, keep clear of the shaft and repeat the center pulse. Stop on binding. Disable the output before switching off V+.',
        ...(pair?['Verify the supply, fuse and terminal ratings against both stall currents together. Repeat the unloaded test on channel 1 alone. Power down before fitting both plugs. Set both channels off, apply servo power, then center one shaft at a time. Change only channel 1 to 1.45 ms and check that only the second shaft moves.']:[])],
      docs:[servoDocs,...(joint?jointDocs:[sg90Docs]),['Driver pins','https://learn.adafruit.com/16-channel-pwm-servo-driver/pinouts'],
        ['PCA9685 timing','https://www.nxp.com/docs/en/data-sheet/PCA9685.pdf']]
    };
  }
  devices.electronics_pca9685 = {
    name:'PCA9685', type:'I²C · 0x40',
    summary:'16 channels of 12-bit PWM at one shared frequency. VCC powers the logic. V+ on the terminal block supplies the servos.',
    connect:h=>({...servoDriver(h,'SG90'),driver:null})
  };
  devices.motor_sg90 = {
    name:'SG90', type:'50 Hz · 4.8 V',
    summary:'Position servo with three leads. Pulse duration sets the angle. A 1.5 ms pulse every 20 ms commands the approximate center.',
    variants:{pca:'Pair via PCA9685'},
    connect:(h,variant)=>variant==='pca'?servoDriver(h,'SG90',true):({
      caution:servoCaution,
      blocks:[block('SG90',h.name+' / supply',power('Red · power','4.8 V supply'),ground('Brown · GND',h.g+' and supply −'),wire('Orange · signal',h.a))],
      steps:[h.nano ? 'Verify the lead colors and 5 V signal rating. Use the Arduino Servo library on D9.' :
        'Check wire colors and confirm the servo accepts a 3.3 V signal. Use a 3.3-to-5 V logic buffer if required.',
        'Remove the horn for the first test. Keep the signal low until the servo is powered. Apply a 50 Hz pulse train at 1.5 ms high. Try 1.4 and 1.6 ms. Stop if it binds or buzzes.',
        'Center the shaft before fitting the horn with power off. Use the PCA9685 guide for multiple servos or if software timing causes jitter.'],
      docs:[servoDocs,sg90Docs]
    })
  };

  devices.motor_feetech_st3215_c018 = {
    name:'Feetech ST-3215-C018', type:'Bus servo · 12 V TTL',
    summary:'Two aluminium discs support a U-profile on the driven spline and rear countershaft. The magnetic encoder reports 0–4095 per turn over a half-duplex TTL bus. At 12 V the rated torque is 10 kg·cm at 0.9 A. Stall figures are 30 kg·cm and 2.7 A.',
    connect:h=>{
      const soft = h.nano || h.esp8266;
      const logic = h.nano ? '5 V' : '3.3 V';
      const mode = h.pi ? 'USB' : 'UART';
      return {
        caution:'12 V C018 only. Check the exact model suffix. Use a matched, keyed Feetech ST cable and TTL adapter with automatic direction control. Never infer plug orientation from a schematic or substitute jumpers. A PWM servo port, PCA9685 or direct UART cannot drive this bus. Use a separate current-limited, fused 12 V supply and a power path rated for at least 3 A for one servo. Keep 12 V off the controller and breadboard.',
        mode, logic:h.pi ? null : logic, baud:soft ? 38400 : 1000000,
        blocks:[
          h.pi ? block(h.name,'Bus adapter',wire(h.usbOTG?'USB data via OTG':'USB host','USB data')) :
            block(h.name,'Adapter · '+logic+' UART',wire(h.tx,'RX'),wire(h.rx,'TX'),ground(h.g,'GND')),
          block('12 V DC · ≥3 A','Adapter input',power('+','DC +'),ground('−','DC −')),
          block('Adapter ST port','Servo · 5264-3P',wire('Keyed ST cable','Matching ST port'))
        ],
        steps:[
          'Start with one unloaded C018 and both discs removed. Verify adapter DC polarity, logic voltage, isolation from USB power and the full cable pinout against both manuals with power off. Confirm GND to GND, V+ to Vcc and DATA to TTL by continuity. If any pin is uncertain, stop. Use the factory harness and leave the other socket empty.',
          ...(soft ? ['First use the adapter in USB mode on a computer. Power the servo at 12 V, find it at the factory 1 Mbps and save 38400 baud in its settings. Reconnect at 38400 to verify, then power down and unplug USB.'] : []),
          h.pi ? 'Select USB mode. Connect the adapter to '+(h.usbOTG?'the USB data port with an OTG cable, leaving PWR IN for power':'a USB host port')+'. Find its serial device under /dev/serial/by-id/.' :
            'Select UART mode and use an adapter with '+logic+' host I/O or add a fast UART level translator. Cross TX and RX, join grounds and leave adapter USB disconnected. Configure '+(soft?'SoftwareSerial':'a hardware UART')+' with RX on '+h.rx+' and TX on '+h.tx+'.',
          'Apply 12 V and open the port at '+(soft?'38400 baud':'1 Mbps (factory setting)')+', 8N1. Use the Feetech STS protocol to ping ID 1 or scan for the configured ID. Read present position and voltage before commanding motion. Expect a count from 0 to 4095 and about 12 V.',
          'Assign unique IDs one servo at a time before daisy-chaining. Check the combined current against the supply, adapter and cable limits.'
        ],
        docs:[['Feetech C018 specifications','https://www.feetechrc.com/Data/feetechrc/upload/file/20240507/6385067068652648096680943.pdf'],
          ['C018 cable and ratings','https://akizukidenshi.com/goodsaffix/STS3215-C018.pdf#page=4'],
          ['Bus adapter example','https://docs.waveshare.com/Bus_Servo_Adapter_A']]
      };
    }
  };

  devices.motor_rds3218 = {
    name:'RDS3218', type:'Robot servo · 4.8–6.8 V',
    summary:'The moving U-bracket connects the 25T output disc to the opposite support. An optional AS5600 can measure the joint angle. At stall, the reference servo draws 1.6 A at 5 V (21.5 kg·cm) or 2.5 A at 6.8 V (25 kg·cm).',
    variants:{pca:'via PCA9685'},
    connect:(h,variant)=>variant==='pca'?servoDriver(h,'RDS3218'):({
      caution:servoCaution+' Use a dedicated 5 V, 3 A supply for one reference servo. Keep motor current out of the breadboard.',
      blocks:[block('RDS3218',h.name+' / supply',
        wire('Orange · PWM',h.a),power('Red · power','External 5 V +'),ground('Brown · GND',h.g+' and supply −'))],
      steps:[
        'Check the 3-pin JR plug (2.54 mm). The diagram shows the 180° version with brown ground, red power and orange PWM. The 270° reference version uses black ground, red power and white PWM. Verify your lead before connecting it.',
        h.nano ? 'Verify the input accepts a 5 V signal. Use the Arduino Servo library on D9.' :
          'Check that the input accepts 3.3 V logic before connecting GPIO. Use a 3.3-to-5 V logic buffer if required.',
        'Leave the long U off. Hold '+h.a+' low, apply servo power and then start 50 Hz with 1500 µs high. Check centering, then try 1450 and 1550 µs. Return to center and switch off.',
        'Fit both discs and the moving U using the kit hardware. Test small steps without load. Stop if the linkage binds or buzzes. The specified 500–2500 µs range at 50–330 Hz maps to either 180° or 270° depending on the version. Limit travel to the available mechanical clearance.',
        'For optional angle feedback, center a diametrically magnetized magnet on the pivot at the support end. Fix it to the moving U and mount the AS5600 opposite it on a stationary support. Read the angle over I²C and record the zero offset at 1500 µs. Verify the reading changes smoothly in both directions.'
      ],
      docs:[...jointDocs,['AS5600 angle sensor','https://cdn.sparkfun.com/assets/f/a/b/b/a/AS5600_Datasheet.pdf'],servoDocs]
    })
  };

  const driverDocs = ['DRV8833 limits','https://www.ti.com/lit/ds/symlink/drv8833.pdf'];
  const n20Docs = ['Pololu pinout','https://www.pololu.com/file/0J1487/pololu-micro-metal-gearmotors-rev-6-1.pdf#page=2'];
  const encoderCheck='With everything unplugged, identify pin 1 on the Pololu side-connector drawing (page 2). The back-connector version faces a different way. Verify the cable end to end. Green is encoder ground (1), blue is encoder power (4), and only black (5) and red (6) go to the motor bridge. Set A and B as inputs without pull-ups. Turn the shaft by hand if it turns freely and check the counts before applying motor power.';
  const encoderDocs=[n20Docs,['Pololu #5133','https://www.pololu.com/product/5133']];
  const sharedMotorPin=h=>h.d+' is also SDA. This example reserves it for the motor circuit. Disconnect other I²C devices first.';
  function encoderPins(h) {
    return block('Encoder',h.name,power('4 · blue VCC',h.v),ground('1 · green GND',h.g),
      wire('3 · yellow A',h.c),wire('2 · white B',h.d));
  }
  function drive(h, motor, voltage, encoder=false, dual=false) {
    const blocks = [
      block('DRV8833',h.name+' / supply',power('VCC · VM',voltage),ground('GND',h.g+' and supply −'),
        wire('IN1',h.a),wire('IN2',h.b),...(dual?[wire('IN3',h.c),wire('IN4',h.d)]:[])),
      block('DRV8833',motor,wire('OUT1',encoder?'6 · red M1':'Motor A +'),wire('OUT2',encoder?'5 · black M2':'Motor A −'),
        ...(dual?[wire('OUT3','Motor B +'),wire('OUT4','Motor B −')]:[]))
    ];
    if (encoder) blocks.push(encoderPins(h));
    const steps = [
      'Use the DRV8833 breakout shown in Electronics. Check EEP (nSLEEP). Leave it open only with a documented pull-up. If the board requires an external logic high, follow its schematic. Never tie an unknown pull-up to the controller supply. Leave ULT (fault) open.',
      'Lift the wheels. Start with all inputs low. Apply motor power. Pulse IN1 with IN2 low for forward. Set both low to coast. Stop before swapping the inputs for reverse.'+
        (dual?' IN3 and IN4 do the same for motor B.':' Leave OUT3 and OUT4 disconnected.'),
    ];
    if (encoder) steps.unshift(encoderCheck);
    if ((dual || encoder) && h.d===h.sda) steps.push(sharedMotorPin(h));
    return {blocks,steps,docs:encoder?[driverDocs,...encoderDocs]:[driverDocs],
      caution:(encoder?'Pololu #5133 only. Pin 1 is encoder GND, pin 4 is 3.3 V here and pins 5 and 6 are motor leads. Verify the keyed connector before powering either circuit. ':'')+
        'Use a separate current-limited motor supply within 2.7–10.8 V at VM. Check winding voltage and stall current against the supply and the breakout’s thermal and current limits. Never connect motor leads to GPIO.'};
  }
  devices.electronics_drv8833 = {
    name:'DRV8833', type:'Dual H-bridge',
    summary:'Drives two brushed DC motors. The chip accepts 2.7–10.8 V at VM and 3.3 V or 5 V control signals. Continuous current depends on the package, board and cooling.',
    connect:h=>drive(h,'DC motors','Motor supply +',false,true)
  };
  devices.electronics_l9110s = {
    name:'L9110S', type:'Dual H-bridge',
    summary:'Controls speed and direction on two brushed DC motors. Each motor has its own L9110S chip and two control inputs. Both channels share one supply.',
    connect:h=>({
      caution:'Check the exact chips and each motor’s stall current. SunFounder lists 2.5–12 V and 800 mA per channel. UMW specifies 2.2–6.5 V and a maximum of 200 mA at 5 V. Use a separate current-limited 5 V supply. Stop if the part marking or stall current is unknown. Use only small 5 V motors within the verified limits.',
      blocks:[
        block('External 5 V','Connect to',power('Supply +','L9110S VCC'),power('Supply +','74AHCT125 · 14'),
          ground('Supply −','L9110S GND'),ground('Supply −',h.g),ground('Supply −','74AHCT125 · 7'),
          ground('Supply −','OE · 1, 4, 10, 13')),
        block(h.name,'74AHCT125 inputs',wire(h.a,'1A · pin 2'),wire(h.b,'2A · pin 5'),
          wire(h.c,'3A · pin 9'),wire(h.d,'4A · pin 12')),
        block('74AHCT125 outputs','L9110S header',wire('1Y · pin 3','A-1A'),wire('2Y · pin 6','A-1B'),
          wire('3Y · pin 8','B-1A'),wire('4Y · pin 11','B-1B')),
        block('Screw terminals','Motor leads',wire('A · left pair','Both wires of A'),wire('B · right pair','Both wires of B'))
      ],
      steps:[
        'Face the wire openings toward you. Read the rear header from left to right as A-1B, A-1A, VCC, GND, B-1B, B-1A. Check the printed labels on your board.',
        'Use a 14-pin 74AHCT125 '+(h.nano?'as a 5 V signal buffer.':'to raise 3.3 V GPIO signals to 5 V.')+' The UMW chip needs at least 3.5 V for HIGH at 5 V. Fit 100 nF between pins 14 and 7 and a separate 10 kΩ pull-down from each buffer input to ground.',
        ...(h.d===h.sda ? ['This setup uses '+h.d+' for B-1B. Disconnect other devices using '+h.d+' as I²C SDA first.'] : []),
        'Lift the wheels. Set all four GPIO outputs LOW before switching on the 5 V motor supply. Pulse '+h.a+' HIGH briefly and return it LOW. Only motor A should turn. Once stopped, pulse '+h.b+' to reverse.',
        'Repeat with '+h.c+' and '+h.d+' for B. For speed control, apply PWM to one input and hold its partner LOW. Bring both LOW to stop.'
      ],
      docs:[['Board pinout','https://docs.sunfounder.com/projects/3in1-kit-r4/en/latest/components/component_l9110s.html'],
        ['UMW limits','https://www.umw-ic.com/static/pdf/687c9503079cc3e6e3b6dccacc2c7d0e.pdf'],
        ['Buffer pinout','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']]
    })
  };
  devices.motor_n20 = {
    name:'N20', type:'Brushed DC',
    summary:'Two-terminal gearmotor without feedback. N20 specifies the form factor. Check the winding label. Use a 6 V winding within the selected driver’s limits.',
    variants:{tb:'via TB6612FNG'},
    connect:(h,variant)=>variant==='tb'?tbDrive(h,false,'N20'):drive(h,'N20','6 V supply +')
  };
  devices.motor_n20_encoder = {
    name:'N20 + encoder', type:'6 V · quadrature',
    summary:'Pololu #5133 draws 70 mA unloaded at 6 V, with 0.67 A estimated stall current. The encoder has a separate supply and two digital outputs pulled up to that supply.',
    variants:{tb:'via TB6612FNG'},
    connect:(h,variant)=>variant==='tb'?tbDrive(h,false,'Pololu #5133',true):drive(h,'Pololu #5133','6 V supply +',true)
  };
  // The 3 V TT winding stalls at 0.45 A, above the TB6612FNG limit of 0.4 A at that VM.
  devices.motor_tt_dual_shaft = {
    name:'TT motor', type:'Brushed DC',
    summary:'Both shafts turn together from one DC motor. The TGP01D-A130 12215-48 winding is rated 3 V, 0.45 A at stall. Other TT windings differ.',
    connect:h=>drive(h,'TT · 12215-48','3 V supply +')
  };
  devices.motor_n20_m4_55 = {
    name:'N20 M4×55', type:'6 V · M4 leadscrew',
    summary:'N20 gearmotor with a 55 mm M4 × 0.7 leadscrew for linear actuators and leveling jacks.',
    variants:{tb:'via TB6612FNG'},
    connect:(h,variant)=>{
      if(variant==='tb') return tbDrive(h,false,'N20 M4×55',false,true);
      const plan=drive(h,'N20 M4×55','6 V supply +');
      plan.steps[1]='Secure the motor and test unloaded with the nut removed. Start with both inputs low. Apply 6 V to the driver and briefly pulse IN1. Stop before reversing with IN2. Fit travel limits before driving a load.';
      return plan;
    }
  };
  const tbDocs = [['TB6612FNG breakout','https://www.sparkfun.com/sparkfun-motor-driver-dual-tb6612fng-1a.html'],
    ['SparkFun v11 PCB','https://github.com/sparkfun/Motor_Driver-Dual_TB6612FNG/blob/master/Hardware/SparkFun_Motor_Driver-TB6612FNG_v11.brd'],
    ['Toshiba TB6612FNG datasheet','https://toshiba.semicon-storage.com/info/TB6612FNG_datasheet_en_20141001.pdf?did=10660&prodName=TB6612FNG']];
  function tbDrive(h, dual, motor, encoder=false, screw=false) {
    const voltage=motor?'6 V':'12 V';
    const logic=h.nano?h.five:h.v;
    return {
      driver:motor?'electronics_tb6612fng':null,
      caution:(encoder?'Pololu #5133 only. Estimated stall current is 0.67 A. Use 3.3 V for the encoder and disable internal pull-ups on A and B. ':'')+
        'Use a separate current-limited '+voltage+' motor supply with a suitable fuse and local bypass capacitors. Do not connect any motor with unknown stall current. Check the combined thermal limit and keep VM below 13.5 V including braking transients. With PWM held high, limit each channel to 1 A or the lower board limit, including stall. Match the winding to '+voltage+'. The 3.2 A rating is for a single 10 ms pulse. Keep VM off VCC and GPIO.',
      blocks:[
        block(h.name,'TB6612FNG',power(logic,'VCC'),power(logic,'STBY'),ground(h.g,'GND'),
          wire(h.a,'AIN1'),wire(h.b,'AIN2'),power(logic,'PWMA'),
          ...(dual?[wire(h.c,'BIN1'),wire(h.d,'BIN2'),power(logic,'PWMB')]:[])),
        block(voltage+' DC supply','TB6612FNG',power('Supply +','VM'),ground('Supply −','GND')),
        block('TB6612FNG',dual?'DC motors':motor || 'JGY-370',wire('AO1',encoder?'6 · red M1':'Motor A +'),wire('AO2',encoder?'5 · black M2':'Motor A −'),
          ...(dual?[wire('BO1','Motor B +'),wire('BO2','Motor B −')]:[])),
        ...(encoder?[encoderPins(h)]:[])
      ],
      steps:[
        ...(encoder?[encoderCheck]:[]),
        ...((dual || encoder) && h.d===h.sda?[sharedMotorPin(h)]:[]),
        'Connect VCC, STBY and the active PWM inputs to '+logic+' for full speed. Join controller and supply grounds.',
        'On the SparkFun v11 board, AI1/AI2 and BI1/BI2 are the AIN and BIN inputs. A01/A02 and B01/B02 are the AO and BO motor outputs.',
        dual?'Use two 12 V brushed motors. Disconnect other devices sharing these control pins.':
          screw?'Leave channel B unused. Secure the motor, remove the nut and fit travel limits before driving a load.':
          motor?'Leave channel B unused. Lift the wheels and secure the unloaded gearbox.':
          'Leave channel B unused. Secure the gearbox. Never rely on the worm gear alone to hold a load.',
        'Keep motor power disconnected during reset and programming. Secure the load. Set all direction pins LOW before applying motor power. Briefly pulse AIN1 HIGH with AIN2 LOW. Check that the shaft turns, then return both LOW. Wait for a complete stop before pulsing AIN2 for reverse.'+
          (dual?' Repeat on BIN1 and BIN2 for motor B.':'')
      ],
      docs:encoder?[...tbDocs,...encoderDocs]:tbDocs
    };
  }
  devices.electronics_tb6612fng = {
    name:'TB6612FNG', type:'Dual H-bridge · 12 V',
    summary:'Two brushed DC motor channels with independent direction and PWM inputs. Logic VCC is 2.7–5.5 V. Use at most 13.5 V on VM.',
    connect:h=>tbDrive(h,true)
  };
  devices.motor_jgy370 = {
    name:'JGY-370', type:'12 V · worm gear',
    summary:'Right-angle DC worm gearmotor with a 6 mm D-shaft. This example requires a 12 V version within the TB6612FNG current limits.',
    connect:h=>tbDrive(h,false)
  };
  function gnssTest(h) {
    if (h.pi || h.name==='Pico 2') {
      const port = h.name==='Pi 5' ? '/dev/ttyAMA0' : '/dev/serial0';
      return {title:h.pi?'Python 3 · pySerial':'MicroPython · UART0',
        code:h.pi
          ? `import serial\nwith serial.Serial('${port}', 9600, timeout=2) as gps:\n    for _ in range(10):\n        print(gps.readline().decode('ascii', 'ignore').strip())`
          : `from machine import UART, Pin\ngps = UART(0, 9600, tx=Pin(0), rx=Pin(1))\nfor _ in range(10):\n    line = gps.readline()\n    if line: print(line.decode('ascii', 'ignore').strip())`};
    }
    const soft = h.nano || h.esp8266;
    return {title:soft?'Arduino · SoftwareSerial':'Arduino · UART1',
      code:soft
        ? `#include <SoftwareSerial.h>\nSoftwareSerial gps(${h.nano?'8, 7':h.bare?'12, 14':'D6, D5'});  // RX, TX\nvoid setup() { Serial.begin(115200); gps.begin(9600); }\nvoid loop() { while (gps.available()) Serial.write(gps.read()); }`
        : `void setup() {\n  Serial.begin(115200);\n  Serial1.begin(9600, SERIAL_8N1, ${gpioNumbers(h.rx,h.tx)});\n}\nvoid loop() { while (Serial1.available()) Serial.write(Serial1.read()); }`};
  }
  devices.electronics_l76k_gnss = {
    name:'L76K GNSS', type:'UART · 9600 baud · 3.3 V',
    summary:'Multi-constellation GNSS receiver with a ceramic patch antenna and 9600 baud NMEA output.',
    connect:h=>({
      externalVcc:h.nano,
      caution:'Use a regulated 3.3 V supply and 3.3 V UART. Never apply 5 V to VCC or RX. Quectel specifies at least 100 mA of supply capacity for the receiver. Allow extra for the breakout.'+
        (h.nano?' Use a separate 3.3 V supply for the GNSS board. Join grounds and keep its positive rail separate from Nano 3V3.':' Check the available rail current before connecting.'),
      blocks:[
        ...(h.nano?[block('3.3 V DC','L76K GNSS',power('+','VCC'),ground('−','GND'))]:[]),
        block(h.name,'L76K GNSS',...(h.nano?[]:[power(h.v,'VCC')]),ground(h.g,'GND'),wire(h.tx,'RX'),wire(h.rx,'TX'))
      ],
      steps:[
        'With the patch facing you and the pads at the bottom, check for VCC, GND, TX and RX from left to right. Follow your board’s markings if they differ. Cross TX and RX. Leave the eight-pin socket unused.',
        uartSetup(h),
        'Face the ceramic patch toward open sky. Run the reader at 9600 baud, 8N1. Look for NMEA lines such as $GNGGA. A position fix can take longer. Repeat the test to check for coordinates.'
      ],
      example:gnssTest(h),
      docs:[['18 mm patch drawing','https://www.taoglas.com/datasheets/CGGBP.18.4.A.02.pdf'],
        ['Quectel L76K','https://resource.heltec.cn/download/Heltec%20Capsule%20Sensor%20V3/Quectel_L76K_V1.1-1.pdf']]
    })
  };
  devices.electronics_rain_sensor_yl83 = {
    name:'YL-83 / MH-RD', type:'LM393 · digital threshold + analog wetness',
    summary:'Water conducts between the nickel tracks. AO falls as more tracks are bridged. It indicates relative wetness and cannot measure rainfall in millimetres. The trimmer sets the switching point for DO only.',
    connect:h=>({
      caution:(h.nano?'Use the classic Nano’s 5 V rail.':'Use a 3.3 V rated module on the 3.3 V rail. A 5 V supply can pull DO above the GPIO limit.')+
        ' Only the plate should get wet. Keep the comparator and both connectors sheltered.',
      blocks:[block('MH-RD plate','YL-38 probe input',wire('A','+'),wire('B','−')),
        block(h.name,'YL-38 · LM393',power(h.nano?h.five:h.v,'VCC'),ground(h.g,'GND'),wire(h.a,'DO'))],
      steps:[
        'Connect the two plate contacts to + and − on the two-pin header. A and B are diagram labels. Either lead can go to either input. Use the four-pin header for power and signals.',
        'Check the printed pin order on your board. Connect VCC to '+(h.nano?h.five:h.v)+', GND to '+h.g+' and DO to '+h.a+'. Leave AO open for this test.',
        powerController(h)+'. Check the power LED. With the plate dry, turn the blue trimmer slowly until the DO indicator goes out and DO reads HIGH.',
        (h.pi?'Run the gpiozero example with BCM pin numbering. ':h.name==='Pico 2'?'Run the MicroPython example in the console. ':'Upload the sketch and open Serial Monitor at 115200 baud. ')+
          'After “Ready”, bridge adjacent tracks with a drop of tap water. DO should go LOW, the DO indicator should light and “Rain” should print once.',
        'If the drop goes undetected, adjust the trimmer with the drop in place. Wipe the plate dry and check that the indicator goes out. Repeat the test to confirm the threshold.',
        'For installation, tilt the plate so it drains. Leave the tracks exposed and clean off residue if the trigger stays on after drying.'
      ],
      example:thresholdTest(h,{event:'Rain',activeLow:true,sampleUs:10000}),
      docs:[['MH-RD dimensions','https://www.handsontec.com/dataspecs/sensor/Raindrop%20sensor.pdf'],
        ['Product photos','https://scccltd.com/products/raindrops-detection-sensor-module-for-arduino'],
        ['Pinout and circuit','https://components101.com/sensors/rain-drop-sensor-module'],
        ['LM393 datasheet','https://www.ti.com/lit/ds/symlink/lm393.pdf']]
    })
  };
  const batteryDocs = ['Cell safety','https://www.cpsc.gov/Newsroom/News-Releases/2021/CPSC-Issues-Consumer-Safety-Warning-Serious-Injury-or-Death-Can-Occur-if-Lithium-Ion-Battery-Cells-Are-Separated-from-Battery-Packs-and-Used-to-Power-Devices'];
  const batterySafety = 'Use only a manufacturer-approved protected assembly. No loose, salvaged or damaged cells. Stop if the exact pack, protection, polarity, charge or discharge limits are unknown. Never charge unattended.';
  devices.electronics_kcd1 = {
    name:'KCD1-101', type:'SPST · ON/OFF',
    summary:'Two-terminal, non-illuminated rocker that stays in position. Press I to close the contact or O to open it. Your controller can read the switch to enable a feature or request shutdown.',
    connect:h=>({
      caution:'This example reads a '+(h.nano?'5':'3.3')+' V input. It leaves controller power on. Keep both tabs isolated from other circuits. Daier lists 6 A at 250 V AC and 10 A at 125 V AC. Check for an explicit DC rating before switching a DC load.',
      blocks:[block('KCD1-101',h.name,wire('Either tab',h.a),ground('Other tab',h.g))],
      steps:[
        'Use the two plain 4.8 mm tabs. Before wiring, test continuity across them with a meter. Expect continuity at I and an open circuit at O. The tabs are interchangeable.',
        'Start at O. Configure '+h.a+' as an input with its internal pull-up enabled. Never set it as an output. The pull-up supplies the signal, so no power wire is needed.',
        'Read the input while flipping the rocker. Expect HIGH at O and LOW at I. Wait for a stable reading before acting on a change.'
      ]
    })
  };
  function playerTest(h) {
    // UART frames without feedback. Sum version through parameter, then negate.
    function frame(command,high,low) {
      const body = [0xff,6,command,0,high,low];
      const check = -body.reduce((sum,n)=>sum+n,0);
      return [0x7e,...body,(check>>8)&255,check&255,0xef].join(', ');
    }
    const quiet = frame(6,0,5), play = frame(15,1,1);
    if (h.pi || h.name==='Pico 2') {
      const port = h.name==='Pi 5' ? '/dev/ttyAMA0' : '/dev/serial0';
      const setup = h.pi ? "import serial\nuart = serial.Serial('"+port+"', 9600)" :
        'from machine import UART, Pin\nuart = UART(0, 9600, tx=Pin(0), rx=Pin(1))';
      return {title:h.pi ? 'Python 3 · pySerial' : 'MicroPython · UART0',
        code:['from time import sleep',setup,'sleep(3)',
          'uart.write(bytes(['+quiet+']))  # Volume 5/30','sleep(0.3)',
          'uart.write(bytes(['+play+']))  # 01/001.mp3'].join('\n')};
    }
    const soft = h.nano || h.esp8266, uart = soft ? 'player' : 'Serial1';
    return {title:soft ? 'Arduino · SoftwareSerial' : 'Arduino · UART1',
      code:[...(soft ? ['#include <SoftwareSerial.h>', 'SoftwareSerial player('+(h.nano?'8, 7':h.bare?'12, 14':'D6, D5')+');  // RX, TX'] : []),
        'const uint8_t quiet[] = {'+quiet+'};','const uint8_t play[] = {'+play+'};',
        'void setup() {',soft ? '  player.begin(9600);' : '  Serial1.begin(9600, SERIAL_8N1, '+gpioNumbers(h.rx,h.tx)+');',
        '  delay(3000);','  '+uart+'.write(quiet, sizeof quiet);','  delay(300);',
        '  '+uart+'.write(play, sizeof play);','}', 'void loop() {}'].join('\n')};
  }

  function clockDisplayTest(h) {
    if (!h.pi && h.name!=='Pico 2') {
      const pins=h.nano?'9, 10':h.esp8266?'14, 12':'4, 5';
      return {title:'Arduino · TM1637Display',code:`#include <TM1637Display.h>

TM1637Display display(${pins});  // CLK, DIO

void setup() {
  display.setBrightness(0);
  display.showNumberDecEx(120, 0x40, true);  // 01:20
}

void loop() {}`};
    }
    const setup=h.pi?`from gpiozero import DigitalOutputDevice
from gpiozero.devices import GPIODevice

clk = DigitalOutputDevice(18, initial_value=True)
dio = GPIODevice(23)

def clock(level):
    clk.value = level
    sleep(0.0001)

def data(bit):
    if bit:
        dio.pin.input_with_pull("up")
    else:
        dio.pin.output_with_state(False)
    sleep(0.0001)`:`from machine import Pin

clk = Pin(6, Pin.OUT, value=1)
dio = Pin(7, Pin.IN, Pin.PULL_UP)

def clock(level):
    clk.value(level)
    sleep(0.0001)

def data(bit):
    if bit:
        dio.init(Pin.IN, Pin.PULL_UP)
    else:
        dio.init(Pin.OUT, value=0)
    sleep(0.0001)`;
    return {title:h.pi?'Python 3 · gpiozero':'MicroPython · GP6 / GP7',code:`from time import sleep
${setup}

def send(*values):
    data(0)  # start while CLK is high
    clock(0)
    for value in values:
        for i in range(8):
            data((value >> i) & 1)
            clock(1)
            clock(0)
        data(1)  # release DIO for the display to acknowledge
        clock(1)
        clock(0)
    data(0)
    clock(1)
    data(1)  # stop

data(1)
send(0x40)  # auto-increment
send(0xC0, 0x3F, 0x86, 0x5B, 0x3F)  # 01:20
send(0x88)  # display on, minimum brightness`};
  }
  devices.electronics_hw069_tm1637 = {
    name:'HW-069', type:'TM1637 · CLK / DIO',
    summary:'Four red 0.36-inch digits with a center colon. The TM1637 uses its own two-wire protocol with a clock and bidirectional data. It has no I²C address.',
    connect:h=>({
      blocks:h.nano ? [block('HW-069',h.name,clock('CLK',h.a),wire('DIO',h.b),
        power('VCC',h.five),ground('GND',h.g))] : [
        block('Regulated 5 V','HW-069',power('+','VCC'),ground('−','GND')),
        block('Same 5 V supply','BSS138 converter',power('+','HV'),ground('−','GND')),
        block(h.name,'BSS138 converter',power(h.v,'LV'),ground(h.g,'GND'),clock(h.a,'LV1'),wire(h.b,'LV2')),
        block('BSS138 converter','HW-069',clock('HV1','CLK'),wire('HV2','DIO'))],
      caution:(h.nano?'Use the classic Nano’s 5 V rail.':'Use a separate regulated 5 V supply and a bidirectional BSS138 converter with pull-ups on both sides. Never connect 5 V CLK or DIO directly to 3.3 V GPIO.')+
        ' A comparable module draws about 30 mA at 5 V. Current varies with brightness and lit segments. Check the rail budget before increasing brightness. Never power the display from GPIO.',
      steps:[
        'Disconnect power. Look at the back with the four pins pointing left. Check the labels from top to bottom. They should read CLK, DIO, VCC, GND.',
        ...(h.nano?['Connect CLK to D9 and DIO to D10. Connect VCC to 5V and GND to GND. Power the classic Nano over USB.']:[
          'Use one 5 V supply for the display and HV. Join its negative, display ground, converter ground and controller ground. Use the controller’s 3.3 V rail for LV. Leave channels 3 and 4 open.',
          'With GPIO signal wires disconnected, verify both idle low-side lines at 3.3 V and both high-side lines at 5 V. Switch off all power. Connect '+h.a+' to LV1 and '+h.b+' to LV2. Connect HV1 to CLK and HV2 to DIO. Power both sides before running the test.']),
        h.pi?'Install python3-gpiozero and run the Python example. Pin numbers in the code use BCM numbering.':
          h.name==='Pico 2'?'Run the example in MicroPython on the Pico 2. It drives CLK and releases DIO for each acknowledge pulse.':
          'Install the TM1637 library by Avishay Orpaz in Arduino Library Manager, select your board and upload the sketch.',
        'Expect a steady 01:20 with the colon lit at minimum brightness. This is a fixed test pattern. If blank, disconnect power and check the header order and the two signal wires.'
      ],
      example:clockDisplayTest(h),
      docs:[...(h.nano?[]:[['Bidirectional converter','https://www.sparkfun.com/products/12009']]),['HW-069','https://electronicspanga.com/shop/hw-069-4-digit-digital-display-module-with-four-serial-driver-board-pack-and-7-segment-4-bits-0-36-inch-clock-red-anode-digital-tube/'],
        ['Reference module and current','https://make.net.za/product/4-digit-7-seg-display-module-tm1637/'],
        ['TM1637 datasheet','https://files.seeedstudio.com/wiki/Grove-4-Digit_Display/res/TM1637_datasheet.pdf'],
        ...(!h.pi && h.name!=='Pico 2'?[['Arduino TM1637','https://github.com/avishorp/TM1637']]:[])]
    })
  };
  devices.electronics_mp3_tf_16p = {
    name:'MP3-TF-16P', type:'Audio · UART 9600', preferred:pico,
    summary:'MP3 player with a microSD slot, a mono speaker amplifier and stereo DAC outputs. Two rows of eight pins on a 20.5 mm square board.',
    connect:h=>playerPlan(h,false)
  };
  devices.electronics_hw104_pam8403 = {
    name:'HW-104 · PAM8403', type:'Stereo · Analog', preferred:pico,
    summary:'5 V Class D stereo amplifier. Use a line-level audio source. Here the controller selects tracks on an MP3-TF-16P and the player supplies both analog channels.',
    connect:h=>playerPlan(h,true)
  };

  function uartSetup(h) {
    return h.pi ? (h.name==='Pi 5' ?
      'Enable the header UART with dtoverlay=uart0-pi5 in /boot/firmware/config.txt and reboot. Check that /dev/ttyAMA0 serves pins 8 and 10. The Pi 5 debug port is separate.' :
      'In raspi-config enable serial port hardware and disable the serial login console. Reboot and check /dev/serial0.')+
      ' Install python3-serial and keep the UART free of console traffic.' :
      h.nano ? 'Use SoftwareSerial on D8 (RX) and D7 (TX) through the level converter. Keep D0 and D1 free for uploading.' :
      h.bare ? 'Use SoftwareSerial on GPIO12 (RX) and GPIO14 (TX). Keep TXD and RXD for programming.' :
      h.esp8266 ? 'Use the ESP8266 Arduino core’s SoftwareSerial on D6 and D5. Leave the USB serial port free for uploading.' :
      h.name==='Pico 2' ? 'Use UART0 on GP0 and GP1 in MicroPython. Keep the USB console available for testing.' :
      'Use UART1 with RX on '+h.rx+' and TX on '+h.tx+'. Keep the USB programming port free.';
  }

  function playerPlan(h,stereo) {
    const setup = uartSetup(h);
    const caution='Give the player its own regulated 3.2–5.0 V supply. Its 20 mA standby rating excludes playback peaks. Use only a module with documented 3.3 V UART levels. Check the idle TX voltage before connecting the controller. Never connect a 5 V output to a 3.3 V input. ';
    const blocks=[
      block('Player supply','MP3-TF-16P',power('Regulated 4.2 V +','VCC · 1'),ground('Supply −','GND · 7')),
      block(h.name,'MP3-TF-16P',wire(h.tx,'RX · 2'),wire(h.rx,'TX · 3'),ground(h.g,'GND · 7'))
    ];
    const steps=['Copy a quiet '+(stereo?'left/right stereo test track':'MP3')+' to /01/001.mp3 on a FAT32 microSD card up to 32 GB. Insert it with power off.',
      'Face the metal socket up with the card opening towards you. VCC is at the top left. Join the grounds and cross TX to RX.',setup];
    const docs=[['MP3-TF-16P datasheet','https://make.net.za/wp-content/datasheets/MP3-TF-16P.pdf'],
      ...(h.pi ? [['UART setup',piDocs+'computers/configuration.html#configure-uarts']] : [])];
    if (stereo) {
      blocks.push(
        block('HW-104','Amplifier supply',power('5V+','Regulated 5 V +'),ground('5V−','Supply −')),
        block('HW-104','MP3-TF-16P',wire('R','DAC_R · 4'),ground('G','GND · 7'),wire('L','DAC_L · 5')),
        block('Left speaker · 4 Ω · 3 W','HW-104',wire('+','L+'),wire('−','L−')),
        block('Right speaker · 4 Ω · 3 W','HW-104',wire('+','R+'),wire('−','R−')));
      steps.push(
        'With the HW-104 chip facing up and OUT on the left, check the top right pads. The upper pad is supply − and the next is +5 V. Use a dedicated regulated 5 V supply rated for 2 A. Keep the positive rails separate.',
        'Run short leads from DAC_R, GND and DAC_L to R, G and L. Leave SPK1 and SPK2 open. Connect each 4 Ω or 8 Ω speaker (at least 3 W) to its own + and − pair.',
        'Power the controller and player first, then the amplifier. Run the 9600 baud example once. It sets volume to 5/30 before playback. Check each channel separately. If reversed, switch off and swap the two DAC leads.');
      docs.push(['HW-104','https://electronicsforyou.com/product/hw-104-2x3w-mini-audio-amplifier-pam8403/'],
        ['PAM8403 ratings','https://www.diodes.com/part/view/PAM8403'],
        ['Speaker wiring','https://www.ktechnics.com/products/pam8403-power-audio-amplifier-board']);
    } else {
      blocks.push(block('4 Ω speaker · 3 W','MP3-TF-16P',wire('Terminal A','SPK1'),wire('Terminal B','SPK2')));
      steps.push(
        'Use the two speaker pads on either side of GND on the left. Pages 3 and 4 reverse their names. Leave DAC_L and DAC_R open.',
        'Power both boards. The module may start at full volume. Wait for card detection, then run the example once at 9600 baud, 8N1. It sets volume to 5 of 30 and plays the file once.',
        'If silent, check the card path, supply voltage during playback and TX/RX direction. Retry after startup. For an external stereo amplifier use the DAC outputs and GND instead of the speaker pair.');
      docs.push(['Speaker load','https://make.net.za/product/mp3-player-module-mp3-tf-16p/']);
    }
    return {blocks,steps,docs,example:playerTest(h),caution:caution+(stereo ?
      'Never join the speaker negatives or ground any speaker terminal. Both outputs are bridged. Keep GPIO and speaker-level signals off the analog inputs. The 3 W rating assumes 5 V, 4 Ω and 10% THD.' :
      'Keep both speaker terminals isolated from ground.')};
  }

  devices.electronics_usb_a_2_wire = {
    name:'USB-A power socket', type:'5 V · Power only', preferred:pico,
    summary:'Two-wire USB 2.0 Type-A outlet for a regulated 5 V supply. Red carries VBUS and black is ground. No USB data, programming or power negotiation.',
    connect(h) {
      if (h.bare) return needsRegulator();
      if (h.pi) return unsupported(h.name+' calls for '+h.supply+'. The socket has no verified current rating for this load. Use a Pi-rated power supply directly. Select Pico 2 for a low-power wiring example.');
      const plug = h.nano ? 'Mini-B' : h.usb === 'USB-C' ? 'USB-C' : 'Micro-B';
      return {
        supply:'5 V through the panel socket',
        caution:'This is a passive outlet. Use a protected, current-limited 5 V source. Check the socket, leads and cable ratings against peak load current. No current limit is specified for the pictured socket. Never connect raw battery voltage or a second USB supply.',
        blocks:[
          block('Regulated supply','Socket leads',power('+5 V','Red · VBUS'),ground('Ground','Black · GND')),
          block('Panel socket',h.name,power('USB-A plug',h.usb==='USB-to-UART' ? 'Micro-B · USB-to-UART' : h.usb))
        ],
        steps:[
          'With power off, use a USB-A breakout and a continuity meter to confirm red goes to VBUS and black to GND. Check for shorts. Leave D+ and D− disconnected.',
          'Insulate the wire joints and secure the cable. Power the empty socket. Measure VBUS against GND on the breakout and confirm about +5 V before connecting the controller.',
          'Switch off and replace the breakout with a USB-A to '+plug+' cable. Connect it to the '+h.usb+' port. Turn on and check that a previously loaded blink program runs. Use a computer and data cable for programming.'
        ],
        docs:[['Two-wire socket','https://www.adafruit.com/product/6072']]
      };
    }
  };
  devices.electronics_usb_c_pd_trigger = {
    name:'HUSB238', type:'USB PD · I²C 0x08',
    summary:'Requests 5, 9, 12, 15, 18 or 20 V from a USB-C Power Delivery charger. The screw terminals supply the negotiated voltage. Use the switches alone or monitor the supply over I²C.',
    connect:h=>({
      caution:'With all switches OFF, Adafruit #5991 requests the highest available voltage, up to 20 V. Power the controller separately. Never connect the output terminals to GPIO or the controller’s power rails.',
      blocks:[
        block('PD charger','HUSB238',power('USB-C cable','USB-C input')),
        block('Screw terminals','DC voltmeter',power('+ · left','Red · V'),ground('− · right','Black · COM')),
        block('STEMMA QT',h.name,ground('GND · black',h.g),power('VIN · red',h.v),
          wire('SDA · blue',h.sda),clock('SCL · yellow',h.scl))
      ],
      steps:[
        'Unplug the charger and disconnect the load before any voltage change. With USB-C at the top, move only the 5 V switch toward ON. Leave D+, D− and the OFF pads open.',
        'Set the meter to DC volts. Use V and COM with the polarity in the pin table. Plug in the PD charger. Check for about +5 V. Repeat this check after any switch, charger or cable change.',
        'Keep the output unloaded for this test. Check the charger profile and cable rating. The closed ISET jumper requests 1.25 A. This is not a fuse or current limiter. Check your load’s current draw before connecting it.',
        'For I²C monitoring, leave the meter attached and the load disconnected. With both supplies off, wire the four-pin cable as shown. Power the controller and reconnect the PD charger.',
        h.bus+' Look for 0x08. Read the negotiated voltage with the HUSB238 library and compare it with the meter. The switches set the startup request before software takes control.'
      ],
      docs:[['Switch settings','https://learn.adafruit.com/adafruit-usb-type-c-power-delivery-switchable-breakout/pinouts'],
        ['Wiring and code','https://learn.adafruit.com/adafruit-usb-type-c-power-delivery-switchable-breakout?view=all']]
    })
  };
  const buckDocs = ['Pololu #2851','https://www.pololu.com/product/2851'];
  devices.electronics_usb_c_pd_trigger_dip = {
    name:'USB-C PD Trigger · DIP', type:'USB PD · DC output', preferred:pico,
    summary:'Three DIP switches request 5, 9, 12, 15 or 20 V from a compatible USB-C PD source. The terminal carries the negotiated voltage. No data or GPIO connection. The advertised 100 W requires a 20 V / 5 A source, a 5 A e-marked cable and a fully rated output path.',
    connect:fiveVoltPath('dip')
  };
  function fiveVoltPath(input) {
    const three = input==='3s', dip = input==='dip';
    return h => {
      if (h.bare) return needsRegulator();
      if (h.pi && h.amps === 5) return unsupported('The 5 V regulator output cannot negotiate USB PD with the Pi or guarantee a 5 A margin. Use the recommended Pi 5 supply.');
      const buck = 'D24V50F5';
      const source = three ? 'Fused 3S BMS output' : dip ? 'PD terminal · 9 V' : '12 V bench supply';
      const blocks = [
        block(source,buck,power(three?'P+':'OUT+','VIN'),ground(three?'P−':'OUT−','GND · input')),
        block(buck,'DC meter',power('VOUT','V · red'),ground('GND · output','COM'))
      ];
      if (dip) blocks.unshift(
        block('PD charger','Trigger',power('USB-C cable','USB-C input')),
        block('Trigger terminal','DC meter',power('OUT+','V · red'),ground('OUT−','COM')));
      if (h.pi) {
        blocks.push(block(buck,'Rated 5 V USB source adapter',power('VOUT','IN+'),ground('GND · output','IN−')),
          block('USB adapter',h.name,power('5 V cable',h.usb)));
      } else {
        blocks.push(block(buck,h.name,power('VOUT',h.dcInput),ground('GND · output',h.g)));
      }
      return {
        supply:'Regulated 5 V via '+(h.pi?h.usb:h.dcInput),
        caution:(three?'Use only a professionally assembled protected 3S Li-ion pack with per-cell protection, a fuse close to P+ and a disconnect. Never connect the pack directly to a controller. ':dip?'Never feed the raw PD output to the controller. Use current limiting and a correctly rated inline fuse on OUT+. Switch codes and terminal positions vary. Follow the markings on your board. Unplug USB-C before changing settings or wiring. ':'')+
          'Leave EN disconnected. It is pulled toward VIN. Keep raw voltage off the GPIO. Disconnect USB, batteries and other power sources before wiring. Limit current and fuse each branch to protect the weakest wire, connector or component.',
        blocks,
        steps:[
          ...(dip?[
            'Start with the charger unplugged and the terminal unloaded. Select 9 V using the chart for your exact board. Check that the charger offers 9 V at enough current for the load and conversion losses.',
            'Set a meter to DC volts. Connect red to the marked positive terminal and black to negative. Plug in the charger. Expect about +9 V. Stop if the sign or voltage differs. Repeat after any setting, charger or cable change.',
            'Unplug the charger. Connect OUT+ to VIN and OUT− to input GND on the D24V50F5. Keep the controller disconnected and reapply power. Check the lowest current rating among the charger profile, cable, trigger, terminals, wiring and converter.'
          ]:[]),
          ...(three?['Verify the pack label, polarity, BMS cutoff and continuous ratings of the complete harness. Charge separately using only the pack manufacturer’s matched charger and instructions. Never use a damaged pack.']:[]),
          ...(dip?[]:['Test the regulator first on a current-limited 12 V bench supply with no battery attached. Facing the components, the bottom pads read EN, VIN, GND, GND, VOUT from left to right. Both grounds are common.']),
          'Measure VOUT against GND before attaching anything. Expect +5 V. Test with a dummy load matching the peak demand. Check temperature and the voltage at the far end of the cable.',
          ...(dip?[]:['At high load allow up to 1.5 V above the output. The regulator lockout cannot protect individual cells.']),
          h.pi?'Use a compliant regulated 5 V USB source and cable rated for at least '+h.amps+' A.'+(h.name==='Pi 4 B'?' Use a USB-C source with correct CC current advertisement and a 3 A cable. A passive socket is insufficient.':'')+' If voltage drops or you see a power warning, stop and use the recommended Pi supply.':
            'Power off. Unplug USB before wiring '+h.dcInput+' and '+h.g+'. Power up and check that the board boots reliably. Disconnect the regulator before attaching USB.'
        ],
        docs:[...(dip?[['Module listing','https://www.amazon.de/dp/B0GZ2WSLRZ'],
          ['Similar PD trigger · output wiring','https://shillehtek.com/blogs/shillehtek-product-manuals/pdsink-pd-decoy-pd-fast-charging-test-board-5-20v-manual']]:[]),
          buckDocs,...(three?[batteryDocs]:[]),...(h.pi?[piPower]:[])]
      };
    };
  }
  devices.electronics_3s_18650_holder = {
    name:'3S 18650 holder', type:'3S · Two bare leads', preferred:pico,
    summary:'Empty 3 × 18650 series holder. This is a mechanical reference only. Leave it empty and insulate the leads separately. With 3.7 V Li-ion cells the output is 11.1 V nominal and up to 12.6 V. No BMS, charger or regulated 12 V output.',
    connect(h) {
      const plan = fiveVoltPath('3s')(h);
      if (plan.reason) return plan;
      plan.caution = 'Stop if you have the bare holder. Do not install cells. Never connect the two leads directly to a controller or charger. A 3S BMS needs access to each cell. The two leads alone cannot provide this. The holder has no published current rating. '+plan.caution;
      plan.blocks.unshift(block('Protected pack · fused output','DC meter',
        power('P+ via fuse','V · red'),ground('P−','COM')));
      plan.steps.unshift(
        'Leave the bare holder empty and disconnected throughout. Do not use loose or salvaged cells. Use only the protected pack’s rated output connector.',
        'Only on an approved, protected assembly, check the unloaded output in DC volts. Use V and COM, never the current range. Expect a positive reading up to 12.6 V for three 4.2 V maximum cells.',
        'Open the disconnect and verify zero volts before changing leads. Check the harness, fuse and disconnect ratings. Test the regulator with the bench source alone before substituting the pack.'
      );
      plan.holder = true;
      plan.docs.unshift(['BerryBase BH-3K18650','https://www.berrybase.de/en/product-datasheet/019234a3fcd470aa9f57d10992d577b4/create'],
        ['3S cell protection','https://www.ti.com/product/BQ77915']);
      return plan;
    }
  };
  // Both ends of the bench test use the same short pulse-width pattern.
  function radioTest(h,tx) {
    const word='0xD2A5';
    if (h.pi || h.name==='Pico 2') {
      const title=h.pi?'Python 3 · gpiozero':'MicroPython · GP6';
      if (tx) return {title,code:(h.pi?`from gpiozero import DigitalOutputDevice
from time import sleep
data = DigitalOutputDevice(18, initial_value=False)`:`from machine import Pin
from time import sleep
data = Pin(6, Pin.OUT, value=0)`)+`

def pulse(bit):
    data.on()
    sleep(0.002 if bit else 0.001)
    data.off()
    sleep(0.001 if bit else 0.002)

try:
    for burst in range(3):
        sleep(1)
        for i in range(12):
            pulse(i & 1)
        for i in range(15, -1, -1):
            pulse((${word} >> i) & 1)
finally:
    data.off()`};
      const input=h.pi?`from gpiozero import DigitalInputDevice
from time import monotonic_ns
data = DigitalInputDevice(18, pull_up=False)

def widths():
    stop = monotonic_ns() + 30000000000
    start = None
    while monotonic_ns() < stop:
        if data.value:
            if start is None:
                start = monotonic_ns()
        elif start is not None:
            yield (monotonic_ns() - start) // 1000
            start = None`:`from machine import Pin, time_pulse_us
data = Pin(6, Pin.IN)

def widths():
    while True:
        yield time_pulse_us(data, 1, 10000)`;
      return {title,code:input+`

print("Listening")
bits = 0
for width in widths():
    if 500 <= width <= 2600:
        bits = ((bits << 1) | int(width >= 1500)) & 0xFFFF
        if bits == ${word}:
            print("Received ${word}")
    else:
        bits = 0`};
    }
    const pin='const int dataPin = '+h.pixelPin+';\n';
    if (tx) return {title:'Arduino · three bursts',code:pin+`
void pulse(int bitValue) {
  digitalWrite(dataPin, HIGH);
  delayMicroseconds(bitValue ? 2000 : 1000);
  digitalWrite(dataPin, LOW);
  delayMicroseconds(bitValue ? 1000 : 2000);
}

void setup() {
  pinMode(dataPin, OUTPUT);
  digitalWrite(dataPin, LOW);
  for (int burst = 0; burst < 3; ++burst) {
    delay(1000);
    for (int i = 0; i < 12; ++i) pulse(i & 1);
    for (int i = 15; i >= 0; --i) pulse((${word}u >> i) & 1);
  }
}

void loop() {}`};
    return {title:'Arduino · Serial Monitor at 115200 baud',code:pin+`uint16_t bits = 0;

void setup() {
  Serial.begin(115200);
  pinMode(dataPin, INPUT);
  Serial.println("Listening");
}

void loop() {
  unsigned long width = pulseIn(dataPin, HIGH, 10000);
  if (width < 500 || width > 2600) {
    bits = 0;
    return;
  }
  bits = (bits << 1) | (width >= 1500);
  if (bits == ${word}) Serial.println("Received ${word}");
}`};
  }
  for (const tx of [true,false]) {
    const name=tx?'433 MHz TX':'433 MHz RX';
    devices['electronics_433mhz_'+(tx?'transmitter':'receiver')] = {
      name, type:'433.92 MHz · ASK / OOK',
      summary:tx?'FS1000A transmitter from the 433 MHz pair. A HIGH on DATA turns on the carrier. Use the paired receiver on a second controller.':
        'Receiver from the 433 MHz pair. The layout matches the XY-MK-5V type. Both middle pins carry the same raw data. Start this side before the FS1000A transmitter.',
      connect:h=>{
        const blocks=[block('External 5 V DC',name,power('Supply +','VCC'),ground('Supply −','GND'))];
        let logic;
        if (h.nano) {
          blocks.push(block(h.name,name,wire(h.a,'DATA'),ground(h.g,'GND')));
          logic='Use the classic 5 V Nano. Configure '+h.a+' as '+(tx?'an output with a 10 kΩ pull-down to ground.':'an input. Leave the second DATA pin open.');
        } else if (tx) {
          blocks.push(block(h.name,'74AHCT125 · DIP-14',wire(h.a,'2 · 1A'),ground(h.g,'7 · GND')),
            block('Same 5 V supply','74AHCT125 · DIP-14',power('Supply +','14 · VCC'),ground('Supply −','1 and 7'),
              power('Supply +','4, 10 and 13'),ground('Supply −','5, 9 and 12')),
            block('74AHCT125',name,wire('3 · 1Y','DATA')));
          logic='Use a 5 V 74AHCT125 to raise the 3.3 V output. Add a 10 kΩ pull-down from pin 2 to ground and 100 nF between 14 and 7. Leave 6, 8 and 11 open.';
        } else {
          blocks.push(block(h.name,'SN74LVC1G17 · DBV',power(h.v,'5 · VCC'),ground(h.g,'3 · GND'),wire(h.a,'4 · Y')),
            block(name,'SN74LVC1G17 · DBV',wire('DATA','2 · A'),ground('GND','3 · GND')));
          logic='Keep 5 V off GPIO. Use the 5 V tolerant input of a 3.3 V SN74LVC1G17 on a DBV adapter. Fit 100 nF between 5 and 3. Leave pin 1 and the duplicate DATA open.';
        }
        return {
          blocks,
          caution:(tx?'The transmitter accepts 3.5–12 V. Use only 5 V in this test. Allow at least 40 mA for the transmitter. Transmit only where local rules permit this frequency, power and duty cycle.':
            'The receiver needs 5 V and draws about 4 mA at idle on the reference design. Verify the actual pin labels before applying power.')+
            ' '+powerController(h)+'. At each end, join the local grounds and keep the two positive supplies separate.',
          steps:[
            'Use two controllers with one radio each. With components up and pins pointing down, check the header from left to right against the markings. '+(tx?'DATA, VCC, GND.':'VCC, DATA, DATA, GND.'),
            logic,
            'Place 100 nF across each radio supply at the board. Fit a straight wire about 17 cm long to each ANT pad. Keep the two radios about a metre apart for the first test.',
            (h.pi?'Install python3-gpiozero. The Pi receiver listens for 30 seconds. Linux scheduling can distort pulse timing. ':'')+
              'Run the receiver first, then start the transmitter on the other controller. The test sends 0xD2A5 three times, with a one-second pause before each burst.',
            'Look for Received 0xD2A5 on the receiver console. The receiver can show noise with no signal. This test checks a pattern only. It provides no sender authentication.'
          ],
          example:radioTest(h,tx),
          docs:[['SigmaNortec set','https://sigmanortec.ro/en/433mhz-transmitter-receiver-module'],
            ['Radio specifications','https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2016/05/FS1000A-datasheet.pdf'],
            ...(!h.nano?[tx?['TX buffer','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']:
              ['RX buffer','https://www.ti.com/lit/ds/symlink/sn74lvc1g17.pdf']]:[])]
        };
      }
    };
  }
  function relayTest(h) {
    if (h.pi) return {title:'Python 3 · gpiozero',code:`from gpiozero import OutputDevice
from time import sleep

# Test without a load. HIGH may release the relay.
with OutputDevice(18, initial_value=False) as signal:
    sleep(2)
    signal.on()
    sleep(2)
    signal.off()
    sleep(2)`};
    if (h.name==='Pico 2') return {title:'MicroPython · GP6',code:`from machine import Pin
from time import sleep

# Test without a load. HIGH may release the relay.
signal = Pin(6, Pin.OUT, value=0)
sleep(2)
signal.value(1)
sleep(2)
signal.value(0)`};
    return {title:'Arduino · GPIO',code:`const int signalPin = ${h.pixelPin};

// Test without a load. HIGH may release the relay.
void setup() {
  pinMode(signalPin, OUTPUT);
  digitalWrite(signalPin, LOW);
  delay(2000);
  digitalWrite(signalPin, HIGH);
  delay(2000);
  digitalWrite(signalPin, LOW);
}

void loop() {}`};
  }
  devices.electronics_relay_5v_1ch = {
    name:'1-channel relay', type:'5 V · digital input',
    summary:'The VCC, GND and IN pins control a single changeover relay. One LED indicates power and the other follows the relay. The three screw terminals are separate switch contacts.',
    connect:h=>({
      caution:'Unloaded test only. Leave all three screw terminals empty. Never connect mains. The module may switch at startup or remain energized at LOW. The supplier lists 15–18 mA control current. Use the driver shown to keep that current off the GPIO.',
      blocks:[
        block(h.name,'TC4420 · DIP-8',wire(h.a,'2 · INPUT'),ground(h.g,'4 · GND')),
        block('External 5 V DC','TC4420 · DIP-8',power('Supply +','1 and 8 · VDD'),ground('Supply −','4 and 5 · GND')),
        block('Same 5 V supply','Relay header',power('Supply +','VCC'),ground('Supply −','GND')),
        block('TC4420 · DIP-8','Relay header',wire('6 and 7 · OUTPUT','IN'))
      ],
      steps:[
        'Use the non-inverting TC4420 with the notch up. Pin 1 is at the top left. Join pins 1 and 8, 4 and 5, and 6 and 7 in pairs. Leave pin 3 open.',
        'Fit 10 kΩ from pin 2 to pin 4 and a 1 µF ceramic capacitor from pin 1 to pin 4 close to the driver. The resistor holds IN low when the controller pin floats.',
        'Use a separate regulated 5 V supply with at least 250 mA available for the driver and module. '+powerController(h)+'. Share ground only between supplies. Check the header labels with the screw terminals at the top.',
        (h.pi?'Install python3-gpiozero and use BCM numbering. ':'')+'Power the driver and module before running the example. It drives IN low for two seconds, high for two seconds, then low. Listen for two clicks and watch for one LED changing while the other stays on.',
        'Switch off both supplies after testing. With the coil unpowered, COM connects to NC. When energized it connects to NO. Verify the terminal markings and trigger polarity on your revision before use. The relay case ratings do not establish safe board limits.'
      ],
      example:relayTest(h),
      docs:[['Paradisetronic module','https://paradisetronic.com/products/1-kanal-relais-modul-2-leds-5v'],
        ['TC4420 pinout','https://www.microchip.com/content/dam/mchp/documents/APID/ProductDocuments/DataSheets/21419D.pdf#page=8']]
    })
  };
  devices.electronics_d24v50f5 = {
    name:'D24V50F5', type:'Buck · 5 V fixed', preferred:pico,
    summary:'Fixed 5 V output from a 6–38 V input, subject to dropout. Up to 5 A typical with adequate cooling. The battery example requires a complete protected and fused 3S assembly. Never use a bare holder.',
    inputs:{holder:'Protected 3S battery pack',bench:'12 V bench supply'},
    connect(h,input) {
      return input==='bench' ? fiveVoltPath('bench')(h) : devices.electronics_3s_18650_holder.connect(h);
    }
  };
  function converter(name, input, source, adjustment) {
    return h=>{
      if (h.bare && name==='MT3608') return unsupported('This boost board cannot lower the cell voltage to 3.3 V. Use a regulated 3.3 V buck-boost converter for a single Li-ion cell.');
      const target = h.bare ? '3.3' : '5';
      if (h.pi) return unsupported('This module’s continuous output rating falls short of the recommended '+h.supply+' for '+h.name+'. Use a Pi-rated power supply. Select Pico 2 for a lower-power example.');
      return {
        regulator:true, supply:target+' V via '+h.dcInput,
        caution:(h.bare?'':'Leave USB unplugged. ')+'Measure the output before connecting the controller. Never feed 5 V into a 3.3 V rail or GPIO pin.',
        blocks:[block('DC source',name,power(source+' +',input+'+'),ground('Supply −',input+'−')),
          block(name,h.name,power('OUT+ · '+target+' V',h.dcInput),ground('OUT−',h.g))],
        steps:[
          'Check the pad labels on your board. Wire only the input pair to a current-limited '+source+' DC supply. The input and output share ground.',
          'Set a multimeter to DC volts. Connect black to OUT− and red to OUT+. Turn on the source. '+adjustment+' Adjust slowly to +'+Number(target).toFixed(2)+' V. Some trimmers need several full turns.',
          'Test with a dummy load matching the peak draw of your controller and peripherals. Check for voltage drop, excessive ripple and overheating. Use another supply if the output is unstable.',
          'Switch off and let the output discharge. Connect OUT+ to '+h.dcInput+' and OUT− to '+h.g+'. Power up and check that the board boots reliably.'+(h.bare?'':' Disconnect the converter before plugging in USB.')
        ]
      };
    };
  }
  devices.electronics_mt3608 = {
    name:'MT3608', type:'DC-DC · Boost', preferred:pico,
    summary:'Raises a lower DC voltage. The board accepts 2.5–24 V in and supplies 5–28 V out. Keep the input below the chosen output. Input current exceeds output current. Test under load, especially above 0.5 A.',
    connect:converter('MT3608','VIN','3.7 V','On the reference board, counterclockwise raises the output. Watch the meter to confirm direction.')
  };
  devices.electronics_lm2596 = {
    name:'LM2596S', type:'DC-DC · Buck', preferred:pico,
    summary:'Lowers a higher DC voltage. Allow about 1.5 V between input and output. The adjustment range is 1.25–35 V. The reference board is rated for up to 1.5 A continuous, subject to cooling and its 24 W limit.',
    connect:converter('LM2596S','IN','12 V','The initial output can be near 12 V. On the reference board, counterclockwise lowers it. Watch the meter to confirm direction.')
  };
  for (const [version,count,amps] of [['V3',1,1],['V8',2,3],['V9',4,3]]) {
    devices['electronics_18650_battery_shield_'+version.toLowerCase()] = {
      name:'18650 '+version, type:'5 V USB output', preferred:pico,
      summary:count+'-slot battery shield with a boosted 5 V USB-A output. The '+version+' reference lists up to '+amps+' A. Check the actual board’s continuous USB rating under load.',
      connect:h=>{
        if (h.bare) return needsRegulator();
        if (h.name==='Pi 4 B') return unsupported('A shield marked 3 A does not establish a compliant 3 A USB-C power path. Use the recommended Pi 4 supply.');
        if (h.amps>amps) return unsupported('The '+version+' rating falls short of the recommended '+h.supply+' supply for '+h.name+'. Use a suitable dedicated adapter or select a smaller controller.');
        return {
          caution:batterySafety,
          blocks:[block(version,h.name,power('USB-A · 5 V',h.usb))],
          steps:['Do not install cells in a loose shield. This output test requires a complete protected unit with documented output limits. Disconnect the charger and any other controller power. The charging socket is an input.',
            'Check continuous output and cable ratings, connector current limits and the required USB current advertisement. Measure 5 V under a dummy load matching peak demand including peripherals. '+(h.pi?'Allow at least '+h.amps+' A. ':'')+'If uncertain use the controller’s normal USB adapter.',
            'Use a single USB cable from the output to the controller power port. Enable the output and check for a stable boot. Test for automatic shutoff at light loads. Shut down before disconnecting.'],
          docs:[batteryDocs]
        };
      }
    };
  }
  devices.electronics_tp4056_usb_c = {
    name:'TP4056', type:'1S · 4.2 V cutoff', preferred:pico,
    summary:'Linear USB charger for one 3.7 V nominal Li-ion pack. OUT follows battery voltage up to 4.2 V. A separate regulated boost converter is required for 5 V USB power.',
    connect:h=>{
      if (h.bare) return unsupported('OUT can reach 4.2 V. Use a protected cell and a separate 3.3 V buck-boost regulator rated for at least 500 mA plus peripherals. Disconnect the load during charging.');
      if (h.pi) return unsupported('This charger has no regulated 5 V output. Use a Pi-rated power supply or a managed UPS rated for '+h.supply+'.');
      return {
        supply:'Verified regulated 5 V USB boost only, with charger disconnected',
        caution:'Reference only. Do not energize an unidentified charger or connect loose cells. '+batterySafety+' The TP4056 has no load sharing. Disconnect the entire load, including the boost converter, during charging.',
        blocks:[block('TP4056','Charge only',power('USB-C IN','5 V USB'),power('B+','1S pack +'),ground('B−','1S pack −')),
          block('Charger unplugged','5 V USB boost',power('OUT+','VIN +'),ground('OUT−','VIN −')),
          block('Boost output',h.name,power('5 V USB',h.usb))],
        steps:['Require the schematic for the exact protected board, a matched 4.2 V termination, single-cell Li-ion pack and documented temperature protection. Verify the programmed charge current, wiring, fuse and thermal limits against the pack specification. If any are unknown, use a certified power bank instead.',
          'Charging and discharging are mutually exclusive. Keep B− and OUT− separate. Joining them through a shared USB ground or test equipment can bypass protection. Follow the validated system’s charge procedure only. Unplug USB-C before connecting the boost.',
          'Use a boost with undervoltage cutoff and a USB output rated for the controller’s peak load. Check the pack discharge current at minimum voltage including conversion loss. Measure 5 V under a test load before plugging in the board. Disconnect before recharging.'],
        docs:[['Charger terminals','https://mantech.co.za/datasheets/products/tp4056-200901a.pdf'],batteryDocs]
      };
    }
  };

  const fan = {
    name:'Axial fan', type:'4-wire PWM',
    summary:'Frame size alone does not specify voltage, current or connector. Use the rating on the fan label. Two wires carry power, a third can report speed and a fourth can control speed.',
    connect:h=>({
      caution:'Use a current-limited supply matched to the fan’s rated voltage and startup current. Secure the fan and guard the blades. Keep fan power and the tachometer off GPIO. Confirm connector numbering first.',
      blocks:[block('Fan','Fan supply',power('Positive','Rated DC +'),ground('Negative','Supply −')),
        block('4-wire PWM','74AHCT125 · DIP-14',power('Regulated 5 V','14 · VCC'),
          ground(h.g+' and supply −','7 · GND and 1 · OE'),
          wire(h.a,'2 · 1A'),wire('Fan pin 4 · PWM','3 · 1Y'))],
      steps:['Use only a four-wire fan with documented 5 V push-pull PWM compatibility. On the specified connector, pin 1 is ground and pin 2 is rated fan power. Leave pin 3 (tach) open. Pin 4 takes the buffered PWM signal. Leave two- and three-wire fans disconnected.',
        'For a Noctua-compatible 4-wire fan only, add the non-inverting buffer shown. Join the 5 V supply negative to common ground. Fit 100 nF between 14 and 7. Fit a 10 kΩ pull-down from pin 2 to ground. Tie unused enables (4, 10, 13) high and unused data inputs (5, 9, 12) low. Leave outputs 6, 8 and 11 open.',
        'Generate 25 kHz PWM on the indicated GPIO. Start at 100% duty, confirm airflow, then reduce to 60%. Verify timing and polarity before attachment. If PWM is unstable, stop.'],
      docs:[['Fan PWM specification','https://cdn.noctua.at/media/Noctua_PWM_specifications_white_paper.pdf'],['Buffer pinout','https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf']]
    })
  };

  // Keep the 3.3 V device wiring and insert a bidirectional translator only
  // in the two signal paths. The diagram uses the same channel assignments.
  function nanoBus(h,plan,uart) {
    const channels = uart ? [h.tx,h.rx] : [h.sda,h.scl];
    const converter = 'BSS138 converter';
    const blocks = plan.blocks.flatMap(group=>{
      const atLeft = group.left===h.name;
      const hostPin = row=>row[atLeft?0:1];
      if (!group.rows.some(row=>hostPin(row)===channels[0])) return [group];
      const direct = group.rows.filter(row=>!channels.includes(hostPin(row)));
      const signals = channels.map(pin=>group.rows.find(row=>hostPin(row)===pin));
      return [
        block(group.left,group.right,...direct),
        block(h.name,converter,power(h.five,'HV'),power(h.v,'LV'),ground(h.g,'GND')),
        block(h.name,converter,...signals.map((row,i)=>[hostPin(row),'HV'+(i+1),row[2]])),
        block(converter,atLeft?group.right:group.left,...signals.map((row,i)=>['LV'+(i+1),row[atLeft?1:0],row[2]]))
      ];
    });
    const warning = 'The classic Nano uses 5 V logic. Route both signals through the bidirectional converter. Power the Nano by USB. '+
      (plan.externalVcc?'Use Nano 3V3 only for the converter LV reference.':'Keep the total Nano 3V3 load below 50 mA including peaks and pull-ups. If uncertain, stop. For a load wired to 3V3 use a separate regulated 3.3 V source for that load and LV instead, with common ground and the Nano 3V3 pin disconnected.');
    const setup = 'Use a four-channel BSS138 board. With USB power only at the Nano, use 5V for HV, 3V3 for LV and common GND. Verify the low-side pull-ups are powered at 3.3 V before attaching signals. Leave channels 3 and 4 open. '+
      (uart?'Send D7 through channel 1 to RX. Return TX through channel 2 to D8.':
        'Use channel 1 for SDA and 2 for SCL. Check the pull-ups on each side, including those on the converter. The low side must idle at 3.3 V.');
    return {...plan,channels,blocks,caution:[warning,plan.caution].filter(Boolean).join(' '),
      steps:[setup,...plan.steps],docs:[['Level converter','https://www.sparkfun.com/products/12009'],...(plan.docs || [])]};
  }

  function profile(id) {
    if (hosts[id]) return {...hosts[id],host:true,type:hosts[id].nano?'5 V GPIO':'3.3 V GPIO'};
    const device = id.startsWith('fan_') ? fan : devices[id];
    if (!device) return;
    const options=device.inputs?Object.keys(device.inputs):[undefined,...Object.keys(device.variants || {})];
    return {...device,options,connect:(h,input)=>{
      const plan = device.connect(h,input);
      if (h.bare && !plan.reason) return esp12Setup(h,plan);
      if (h.lolin && !plan.reason && plan.blocks.some(b=>b.rows.some(row=>row.includes(h.five)))) {
        plan.steps.unshift('Check the third pad down on the left with the antenna at the top. With USB power and no sensor attached, verify about 5 V between VU and G. Unplug USB before wiring. If the pad is reserved or unpowered, use a separate regulated 5 V supply for the sensor with a common ground. Never feed power into VU.');
      }
      if (!h.nano || plan.reason || plan.i2cVoltage===5) return plan;
      if (id==='electronics_mp3_tf_16p' || id==='electronics_hw104_pam8403' || id==='electronics_l76k_gnss') return nanoBus(h,plan,true);
      if (plan.blocks.some(b=>b.rows.some(([a,b])=>a===h.sda || b===h.sda))) return nanoBus(h,plan,false);
      return plan;
    }};
  }

  return {profile};
})();
