'use strict';

// Espressif DevKitC-1 v1.1, WROOM-1, front view. Each connector starts
// at position 1 at the antenna end. GPIO numbers are never pin positions.
const headers = {
  J1:['3V3','3V3','RST',4,5,6,7,15,16,17,18,8,3,46,9,10,11,12,13,14,'5V','GND'],
  J3:['GND',43,44,1,2,42,41,40,39,38,37,36,35,0,45,48,47,21,20,19,'GND','GND']
};
const special = {
  0:['strap','BOOT','The BOOT button pulls this line low. Its reset level helps select the boot mode.'],
  3:['strap','Strap','The reset level can select the JTAG signal source depending on eFuse settings.'],
  8:['i2c','SDA','Deck2000 uses this pin for I²C data. The route is configurable.'],
  9:['i2c','SCL','Deck2000 uses this pin for I²C clock. The route is configurable.'],
  17:['uart','U1TXD','UART1 transmit.'],
  18:['uart','U1RXD','UART1 receive.'],
  19:['usb','USB D−','Native USB data minus. Leave available when using the native USB port.'],
  20:['usb','USB D+','Native USB data plus. Leave available when using the native USB port.'],
  38:['led','RGB LED','Connected to the addressable RGB LED on v1.1. The original board used GPIO48.'],
  43:['uart','TX · U0TXD','UART0 transmit, marked TX. Shared with the USB-to-UART bridge.'],
  44:['uart','RX · U0RXD','UART0 receive, marked RX. Shared with the USB-to-UART bridge.'],
  45:['strap','Strap','This strap can affect flash supply voltage. Leave its reset level unchanged.'],
  46:['strap','Strap','Sampled at reset for boot mode and ROM logging. Avoid driving it during reset.']
};
const peripherals = {
  8:'SUBSPICS1',9:'FSPIHD SUBSPIHD',10:'FSPICS0 FSPIIO4 SUBSPICS0',
  11:'FSPID FSPIIO5 SUBSPID',12:'FSPICLK FSPIIO6 SUBSPICLK',
  13:'FSPIQ FSPIIO7 SUBSPIQ',14:'FSPIWP FSPIDQS SUBSPIWP',
  15:'U0RTS XTAL_32K_P',16:'U0CTS XTAL_32K_N',17:'U1TXD',18:'U1RXD CLK_OUT3',
  19:'U1RTS CLK_OUT2 USB_D-',20:'U1CTS CLK_OUT1 USB_D+',
  35:'SPIIO6 FSPID SUBSPID',36:'SPIIO7 FSPICLK SUBSPICLK',37:'SPIDQS FSPIQ SUBSPIQ',
  38:'FSPIWP SUBSPIWP',39:'MTCK CLK_OUT3 SUBSPICS1',40:'MTDO CLK_OUT2',
  41:'MTDI CLK_OUT1',42:'MTMS',43:'U0TXD CLK_OUT1',44:'U0RXD CLK_OUT2',
  47:'SPICLK_P SUBSPICLK_P_DIFF',48:'SPICLK_N SUBSPICLK_N_DIFF'
};
function devkitPin(io) {
  if (io==='GND') return ['ground','Ground','Common 0 V reference, marked G.'];
  if (io==='RST') return ['control','EN','Active-low chip enable. Pulling EN low resets the module.'];
  if (typeof io==='string') return ['power',io==='5V'?'5 V rail':'3.3 V rail','Supply rail. Use only one of the documented power methods.'];
  if (special[io]) return special[io];
  if (io>=35 && io<=37) return ['reserved','Memory','Unavailable on octal flash or PSRAM variants. Check the module code before use.'];
  if (io>=39 && io<=42) return ['jtag',peripherals[io].split(' ')[0],'External JTAG signal. Check the debug configuration before reusing this pin.'];
  if (io>=10 && io<=14) return ['spi',peripherals[io].split(' ')[0],'FSPI peripheral signal. Check the pin routing in your firmware.'];
  if (io>=1 && io<=16) return ['adc',adc(io),'Analog input or digital I/O. Select ADC attenuation for the signal range.'];
  return ['gpio','Digital I/O','Configurable 3.3 V general-purpose I/O.'];
}
const adc = io=>io<=10?'ADC1_CH'+(io-1):'ADC2_CH'+(io-11);
const espPins = Object.entries(headers).flatMap(([header,row])=>row.map((io,i)=>{
  const [group,role,note] = devkitPin(io);
  const gpio = typeof io==='number';
  const alt = [];
  if (gpio && io<=21) alt.push('RTC_GPIO'+io);
  if (gpio && io>=1 && io<=14) alt.push('TOUCH'+io);
  if (gpio && io>=1 && io<=20) alt.push(adc(io));
  if (peripherals[io]) alt.push(...peripherals[io].split(' '));
  return {number:header+'.'+(i+1),name:gpio?'GPIO'+io:io,group,role,note,alt,
    detail:gpio ? String(io===43?'TX':io===44?'RX':io) : io==='GND'?'G':io};
}));

const devkit = {
  layout:'dual',name:'ESP32-S3-DevKitC-1',pins:espPins,header:'J1 + J3',
  heading:'ESP32-S3-DevKitC-1 v1.1 pinout',title:'ESP32-S3-DevKitC-1 v1.1 Pinout – 44 Pins | Deck2000',
  description:'Find all 44 J1 and J3 contacts on the Espressif ESP32-S3-DevKitC-1 v1.1. Check GPIO numbers, ADC, touch, USB, boot straps and memory restrictions.',
  intro:'ESP32-S3-WROOM-1, component side. With the antenna up, J1 is on the left and J3 on the right. Both start at 1. The printed numbers are GPIO identifiers. Check the RGB LED routing before using this map. V1.1 uses GPIO38 (J3.10). The initial revision uses GPIO48 (J3.16).',
  guide:'The Marking column matches the board labels. GPIO8 and GPIO9 show the I²C routes used by Deck2000. Other routes are possible through the GPIO matrix.',
  warning:'3.3 V logic.',safety:'Keep 5 V off GPIOs. Choose one power method (USB, 5V and G, or regulated 3V3 and G). Avoid changing strap levels during reset. GPIO35–37 are reserved on modules with octal flash or PSRAM.',
  columns:['Contact','Signal','Common use','Marking','Details'],
  extra:{name:'Peripheral functions',guide:'These are named functions from Espressif’s header tables. They are alternatives, not simultaneous connections. Some peripherals can also be routed in software. Check the memory variant before using GPIO35–37.',
    rows:[['Contact','GPIO','Peripheral signals'],...espPins.filter(p=>p.alt.length).map(p=>[p.number,p.name,p.alt.join(' · ')])]},
  filters:['power','ground','gpio','i2c','adc','touch','spi','uart','usb','jtag','strap','reserved','control','led'],
  placeholder:'J3.10, GPIO38, ADC1…',
  ports:[
    ['module','ESP32-S3-WROOM-1','Check the module suffix for the fitted flash and PSRAM.',94,51,92,98],
    ['antenna','PCB antenna','Leave the antenna end clear of metal.',94,12,94,36],
    ['bridge','USB-to-UART bridge','Uses UART0 on GPIO43 and GPIO44.',114,267,52,52],
    ['boot','BOOT button','Holds GPIO0 low. Hold BOOT and press RESET to enter the firmware downloader.',87,326,42,38],
    ['reset','RESET button','Pulls EN low to restart the module.',157,326,42,38],
    ['uart-port','USB-to-UART','Micro-USB for serial communication, flashing and power.',84,394,50,42],
    ['native-usb','Native USB','Micro-USB connected to GPIO19 and GPIO20.',156,394,50,42]
  ],
  sources:[
    ['Espressif v1.1 header tables and power options','https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html'],
    ['ESP32-S3 GPIO and memory restrictions','https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-reference/peripherals/gpio.html'],
    ['ESP32-S3 datasheet · Boot configurations','https://www.espressif.com/sites/default/files/documentation/esp32-s3_datasheet_en.pdf']
  ]
};

// Adafruit #815 rev C. L/R and T are diagram references. Servo positions
// use the board's channel number and row, never a global pin index.
const bus = [
  ['GND','ground','Ground','Common logic and servo supply return.'],
  ['OE','control','Enable','Active low. The board pulls OE low by default. A high level disables all PWM outputs.'],
  ['SCL','i2c','Clock','I²C bus clock with a 10 kΩ pull-up to VCC.'],
  ['SDA','i2c','Data','Bidirectional I²C data with a 10 kΩ pull-up to VCC.'],
  ['VCC','power','Logic','3–5 V logic supply. Sets the I²C pull-up and output signal voltage.'],
  ['V+','power','Servo rail','Connected to the servo power rail. Prefer the protected screw terminal for supply input.']
];
const driverPins = ['L','R'].flatMap(side=>bus.map(([name,group,role,note],i)=>({
  name,number:side+(i+1),group,role,note,detail:side==='L'?'Left header':'Right header'
})));
driverPins.push(
  {number:'T1',name:'V+',group:'power',role:'Supply +',detail:'Terminal +',note:'Positive servo supply input. Check servo voltage and total stall current.'},
  {number:'T2',name:'GND',group:'ground',role:'Return −',detail:'Terminal −',note:'Negative supply terminal. Common with both bus grounds and all servo grounds.'}
);
for (let channel=0;channel<16;channel++) {
  for (const [row,name,group,role,note] of [
    ['P','PWM','pwm','Signal','Independent 12-bit pulse output at VCC logic level. All channels use one frequency.'],
    ['V','V+','power','Servo rail','Servo power from V+. This rail is separate from the VCC logic supply.'],
    ['G','GND','ground','Ground','Ground return shared with all other channels.']
  ]) driverPins.push({number:'CH'+channel+'.'+row,name,group,role,note,channel,detail:'Channel '+channel});
}
const driver = {
  layout:'channels',name:'Adafruit PCA9685',header:'16 channels',pins:driverPins,
  heading:'Adafruit 815 PCA9685 servo driver pinout',title:'Adafruit 815 PCA9685 Pinout – 16 PWM Channels | Deck2000',
  description:'Explore all 16 servo channels on the Adafruit 815 PCA9685 rev C. Identify PWM, V+, ground, both I²C headers and the separate servo supply terminals.',
  intro:'Adafruit #815 rev C. In the initial view the power terminal is on the right and channels 0–15 run down the left edge. Each channel has PWM, V+ and GND from the chip toward the edge.',
  guide:'L and R identify the left and right headers with the terminal at the top. The two headers carry the same signals. T marks the screw terminals. Channel suffixes P, V and G identify PWM, V+ and ground.',
  warning:'Separate supplies.',safety:'Match VCC (3–5 V) to the controller logic. Supply V+ separately at the servo rating, typically 5–6 V. Use a common ground and size the supply for the combined stall current. Disconnect power before changing plugs.',
  columns:['Contact','Signal','Function','Location','Details'],
  extra:{name:'Servo channels',guide:'Each group of three contacts forms one servo port. The signal is nearest the chip and ground is nearest the board edge. Choose a channel to highlight all three contacts.',
    rows:[['Channel','Signal','Servo supply','Return'],...Array.from({length:16},(_,i)=>
      [i,...driverPins.filter(p=>p.channel===i).map(p=>p.number)])]},
  filters:['power','ground','i2c','control','pwm'],placeholder:'Channel 7, V+, VCC, OE…',
  ports:[
    ['chip','PCA9685','Sixteen outputs with independent duty cycles and one shared PWM frequency.',99,193,82,54],
    ['address','Address jumpers','Default address 0x40. A0–A5 add binary weights 1, 2, 4, 8, 16 and 32. Use a unique address for each board.',182,269,41,115]
  ],
  sources:[
    ['Adafruit #815 pinout','https://learn.adafruit.com/16-channel-pwm-servo-driver/pinouts'],
    ['Power and servo plug orientation','https://learn.adafruit.com/16-channel-pwm-servo-driver/hooking-it-up'],
    ['I²C address selection','https://learn.adafruit.com/16-channel-pwm-servo-driver/chaining-drivers'],
    ['PCB and schematic','https://learn.adafruit.com/16-channel-pwm-servo-driver/downloads']
  ]
};

const sonar = {
  layout:'single',name:'HC-SR04',header:'Four-pin sensor',heading:'Joy-IT SEN-US01 HC-SR04 pinout',
  title:'Joy-IT SEN-US01 HC-SR04 Pinout – TRIG & ECHO | Deck2000',
  description:'Identify VCC, TRIG, ECHO and GND on the Joy-IT SEN-US01 ultrasonic sensor. Check signal direction, pulse timing, logic levels and alternate modes.',
  intro:'With the transducers facing you and the header below, read VCC, TRIG, ECHO and GND from left to right. The default view shows GPIO pulse mode.',
  guide:'Directions are relative to the sensor. TRIG starts a measurement. The length of the ECHO pulse represents the round-trip travel time.',
  warning:'Check the sensor revision.',safety:'The Deck2000 wiring example uses 5 V. Treat ECHO as a 5 V signal in that setup and reduce it to a safe level before a 3.3 V input. Joy-IT also documents 3.3 V operation for SEN-US01. Check the supply, logic level and mode on your board.',
  columns:['Pin','Signal','Function','Direction','Details'],
  pins:[
    {number:1,name:'VCC',group:'power',role:'Supply',detail:'Power in',note:'Positive supply. Check the voltage range for your specific revision.'},
    {number:2,name:'TRIG',group:'input',role:'Trigger',detail:'Input',note:'In pulse mode, a high pulse of at least 10 µs starts the ultrasonic burst.',alt:['RX','SCL']},
    {number:3,name:'ECHO',group:'output',role:'Echo pulse',detail:'Output',note:'Measure the high pulse duration. Check its voltage before connecting a 3.3 V input.',alt:['TX','SDA']},
    {number:4,name:'GND',group:'ground',role:'Ground',detail:'Return',note:'Common 0 V reference for power and signals.'}
  ],
  extra:{name:'SEN-US01 interface modes',guide:'The same two contacts change function with the selected hardware mode. Check the Joy-IT manual for your board revision. These extra modes are specific to supported SEN-US01 boards.',
    rows:[['Pin','GPIO pulse','UART','I²C'],[2,'TRIG','RX','SCL'],[3,'ECHO','TX','SDA']]},
  filters:['power','ground','input','output','uart','i2c'],placeholder:'TRIG, ECHO, pin 4…',
  ports:[],
  sources:[
    ['Joy-IT SEN-US01 specifications','https://joy-it.net/en/products/SEN-US01'],
    ['Joy-IT pin assignments and modes','https://joy-it.net/files/files/Produkte/SEN-US01/SEN-US01_Manual_2024-04-15.pdf'],
    ['HC-SR04 pulse timing','https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf'],
    ['HC-SR04 echo voltage','https://learn.adafruit.com/ultrasonic-sonar-distance-sensors/pinouts']
  ]
};
module.exports = {electronics_esp32_s3_devkitc_1:devkit,electronics_pca9685:driver,electronics_hc_sr04:sonar};
