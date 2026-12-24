'use strict';

// Each row is in component-side reading order. IDs follow the manufacturer's
// numbering where available, including contacts repeated on a second header.
const pin=(number,name,group,role,note,alt=[],detail=name)=>({number,name,group,role,note,alt,detail});
const ground=n=>pin(n,'GND','ground','Ground','Common 0 V return.');
const power=(n,name,role,note)=>pin(n,name,'power',role,note);
const reset=n=>pin(n,'RST','control','Reset','Active low. Pull to ground briefly to reset the controller.');
const words=row=>row.split(' ');

function controller(spec,left,right,banks=[]) {
  const pins=[...left,...right,...banks.flatMap(bank=>bank.rows.flat())];
  const routes=pins.filter(p=>p.alt.length).map(p=>[p.number,p.name,p.alt.join(' · ')]);
  return {
    layout:'edges',columns:['Contact','Signal','Common use','Marking','Details'],
    heading:spec.name+' pinout',placeholder:'Contact, label or signal…',
    ...spec,pins,sideCount:left.length,banks,
    extra:{name:spec.functions,guide:spec.functionGuide,rows:[['Contact','Signal','Functions and aliases'],...routes]}
  };
}

// Pico 2: RP2350A GPIO function table, restricted to the exposed GPIOs.
function picoPin(label,number) {
  const io=Number(label.slice(2));
  switch (label) {
    case 'GND':return ground(number);
    case 'AGND':return pin(number,label,'ground','ADC GND','Analog return for the ADC inputs.');
    case 'VBUS':return power(number,label,'USB 5 V','Direct connection to the Micro-USB supply. Avoid backfeeding a USB host.');
    case 'VSYS':return power(number,label,'Supply in','Main regulator input, 1.8–5.5 V. Use the documented power isolation circuit when combining sources.');
    case '3V3':return power(number,label,'3.3 V out','Regulated output. Raspberry Pi recommends keeping external loads below 300 mA.');
    case 'EN':return pin(number,'3V3_EN','control','Regulator','Pulled up to VSYS. Pull low to switch off the 3.3 V regulator.',[],'EN');
    case 'RUN':return pin(number,label,'control','Reset','Pull low to reset the RP2350. Leave high for normal operation.');
    case 'VREF':return pin(number,'ADC_VREF','adc','Reference','Filtered ADC supply and voltage reference. Follow the datasheet for an external reference.',[],'VREF');
  }
  const spi='SPI'+((io>>3)%2)+'_'+['RX','CSn','SCK','TX'][io%4];
  const uart='UART'+[0,1,1,0][(io>>2)%4]+'_';
  const i2c='I2C'+((io>>1)%2)+'_'+(io%2?'SCL':'SDA');
  const pwm='PWM'+((io>>1)%8)+(io%2?'B':'A');
  const alt=['GPIO'+io,spi,uart+['TX','RX','CTS','RTS'][io%4],i2c,pwm,'PIO0','PIO1','PIO2'];
  if (io%4>=2) alt.push(uart+(io%2?'RX':'TX'));
  if (io>=12 && io<=19) alt.push('HSTX');
  if (io>=26) alt.push('ADC'+(io-26));
  const [group,role]=io>=26?['adc','ADC'+(io-26)]:io<2?['uart',alt[2]]:
    io===4||io===5?['i2c',i2c]:io>=16&&io<=19?['spi',spi]:['gpio','Digital I/O'];
  return pin(number,label,group,role,io>=26?'External ADC input. Keep the signal between ground and ADC_VREF.':
    'Programmable digital I/O. Select one peripheral function at a time.',alt);
}
const pico=controller({
  name:'Raspberry Pi Pico 2',header:'RP2350A · GPIO, debug and test pads',
  title:'Raspberry Pi Pico 2 Pinout – RP2350 GPIO, SWD & Test Pads | Deck2000',
  description:'Identify all 40 Raspberry Pi Pico 2 edge contacts, the SWD header and seven test points. Compare GP numbers, ADC, PWM, SPI, I²C and UART functions.',
  intro:'Micro-USB at the top. Pins 1–20 run down the left and 21–40 run up the right. The three debug pads are on the bottom edge. The test points are on the reverse and listed by ID.',
  guide:'Use GP numbers in software. GP23, GP24, GP25 and GP29 serve the regulator, VBUS sense, LED and VSYS monitor respectively. SWD.1–3 are diagram positions from left to right.',
  functions:'RP2350 peripheral routes',functionGuide:'These are common peripheral choices. Each PWM slice has two outputs and a shared frequency. GP26–GP28 provide the three external ADC channels.',
  warning:'3.3 V logic.',safety:'Keep 5 V off the GPIO and analog inputs. Distinguish VSYS from USB VBUS and the regulated 3V3 output. Disconnect power before soldering headers.',
  filters:['power','ground','gpio','i2c','spi','uart','pwm','adc','pio','debug','usb','control','reserved'],
  legends:['Pins 1–20','Pins 40–21'],summary:['RP2350A · 40 edge contacts','SWD at the end opposite USB'],
  ports:[
    ['micro-usb','Micro-USB','USB data, programming and VBUS power.',108,14,64,49],
    ['bootsel','BOOTSEL','Hold while connecting USB to start the bootloader.',99,104,38,40],
    ['chip','RP2350A','Dual-core microcontroller with programmable I/O.',106,186,68,69],
    ['indicator','User LED','Controlled by GP25 on the non-wireless Pico 2.',89,59,20,22],
    ['flash','Flash memory','4 MB of onboard flash.',100,264,34,35]
  ],
  sources:[
    ['Pico 2 pinout, power and test points','https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf#page=9'],
    ['RP2350 GPIO function table','https://datasheets.raspberrypi.com/rp2350/rp2350-datasheet.pdf#page=19']
  ]
},words('GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15').map((label,i)=>picoPin(label,i+1)),
words('VBUS VSYS GND EN 3V3 VREF GP28 AGND GP27 GP26 RUN GP22 GND GP21 GP20 GP19 GP18 GND GP17 GP16').map((label,i)=>picoPin(label,40-i)),[
  {title:'Serial Wire Debug',rows:[[
    pin('SWD.1','SWCLK','debug','Clock','Clock from the debugger.'),{...ground('SWD.2'),alt:['SWD']},
    pin('SWD.3','SWDIO','debug','Data','Bidirectional Serial Wire Debug data.')
  ]]},
  {title:'Underside test points · listed by ID',indexOnly:true,rows:[[
    pin('TP1','GND','ground','Return','Ground for the USB differential pair.'),
    pin('TP2','USB D−','usb','USB DM','USB negative data line. Use instead of the socket, not in parallel.'),
    pin('TP3','USB D+','usb','USB DP','USB positive data line. Use instead of the socket, not in parallel.'),
    pin('TP4','GP23','reserved','SMPS','Regulator power-save control. Do not use externally.'),
    pin('TP5','GP25','reserved','LED','User LED drive. External use is discouraged.'),
    pin('TP6','BOOTSEL','control','Boot','Hold low at power-up to request the USB bootloader.'),
    pin('TP7','1V1','reserved','Core rail','Internal 1.1 V supply. Do not use externally.')
  ]]}
]);

function nanoPin(label,n) {
  if (label==='GND') return ground(n);
  if (label==='RST') return reset(n);
  if (label==='3V3') return power(n,label,'3.3 V out','USB serial converter output. Limit total load to 50 mA.');
  if (label==='5V') return power(n,label,'5 V rail','Connected to the 5 V logic supply. Avoid driving the rail from competing supplies.');
  if (label==='VIN') return power(n,label,'Supply in','Unregulated input to the onboard regulator. Recommended 7–12 V.');
  if (label==='REF') return pin(n,'AREF','adc','Reference','ADC reference. Configure the reference before applying an external voltage.',[],'REF');
  const analog=label.startsWith('A');
  const i=+label.replace(/\D/g,'');
  if (analog) {
    const alt=['ADC'+i];
    if (i<6) alt.push('D'+(14+i),'PC'+i,'Digital_IO');
    if (i===4||i===5) alt.push(i===4?'SDA':'SCL');
    return pin(n,label,i===4||i===5?'i2c':'adc',i===4?'SDA':i===5?'SCL':'ADC'+i,
      i>=6?'Analog input only. No digital output driver.':'Analog input or digital pin D'+(14+i)+'.',alt);
  }
  const pwm=[3,5,6,9,10,11].includes(i), alt=[i<8?'PD'+i:'PB'+(i-8),'Digital_IO'];
  if (pwm) alt.push('PWM');
  if (i===2||i===3) alt.push('INT'+(i-2));
  const spi=['SS','MOSI','MISO','SCK'][i-10];
  if (spi) alt.push('SPI_'+spi);
  if (i===11||i===12) alt.push(i===11?'COPI':'CIPO');
  if (i<2) alt.push(i?'TX':'RX');
  if (i===13) alt.push('LED');
  return pin(n,'D'+i,i<2?'uart':spi?'spi':pwm?'pwm':'gpio',i<2?(i?'TX':'RX'):spi||(pwm?'PWM':'Digital I/O'),
    i<2?'Shared with the USB serial converter. Disconnect competing drivers during upload.':
    i===13?'SPI clock and onboard LED.':spi?'SPI bus signal on the ATmega328P.':'5 V digital I/O.',alt,label);
}
const nano=controller({
  name:'Arduino Nano V3',header:'A000005 · ATmega328P',
  title:'Arduino Nano V3 Pinout – A000005, ATmega328P & ICSP | Deck2000',
  description:'Find all 30 Arduino Nano V3 header pins and six ICSP contacts. Check analog-only inputs, 5 V logic, PWM, serial, I²C and SPI on the classic A000005.',
  intro:'Classic A000005 with Mini-B USB at the top. D13 is at the upper left and D12 at the upper right. Use the dot beside ICSP pin 1 to orient the programming header.',
  guide:'Physical positions 1–30 run from TX1 up the digital side and down the analog side to VIN. ICSP repeats the SPI signals, reset and supply rails.',
  functions:'ATmega328P pin aliases',functionGuide:'A0–A5 also work as D14–D19. A6 and A7 are analog only. CIPO is MISO and COPI is MOSI.',
  warning:'5 V logic.',safety:'Keep I/O loads within 20 mA per pin and the USB-derived 3V3 output within 50 mA total. Protect 3.3 V inputs from the Nano’s 5 V signals.',
  filters:['power','ground','gpio','i2c','spi','uart','pwm','adc','control','debug'],
  legends:['Analog side','Digital side'],summary:['ATmega328P · 5 V logic','ICSP pin 1 beside the dot'],
  ports:[
    ['mini-usb','Mini-B USB','Power and USB serial programming.',102,3,76,80],
    ['chip','ATmega328P','Classic 5 V Nano controller.',108,195,64,64],
    ['button','Reset button','Pulls both RST pins low.',112,298,54,42]
  ],
  sources:[['Arduino Nano full pinout','https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf'],
    ['Arduino Nano A000005','https://docs.arduino.cc/hardware/nano/']]
},words('D13 3V3 REF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN').map((label,i)=>nanoPin(label,16+i)),
words('D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND RST RX0 TX1').map((label,i)=>nanoPin(label,15-i)),[
  {title:'ICSP · programming header',rows:[[2,4,6],[1,3,5]].map(row=>row.map(n=>{
    const label=['D12','5V','D13','D11','RST','GND'][n-1];
    const p=nanoPin(label,'ICSP.'+n);
    p.alt.push('ICSP');
    if (p.group==='spi') {
      p.alt=p.alt.filter(fn=>fn!=='Digital_IO' && fn!=='PWM');
      p.alt.push(p.name);
      p.name=p.role;
      p.role=label;
    }
    return p;
  }))}
]);

// ESP8266 and ESP8285 share D labels, but the rails, ADC dividers and
// connector positions belong to the carrier. The ESP-12E has no carrier.
const dLabels={D0:16,D1:5,D2:4,D3:0,D4:2,D5:14,D6:12,D7:13,D8:15,TX:1,RX:3};
const flashPads={S3:10,S2:9,S1:8,SC:11,S0:7,SK:6,CS0:11,MISO:7,IO9:9,IO10:10,MOSI:8,CLK:6};
function wifiPin(label,n,variant) {
  const bare=variant==='bare',lolin=variant==='lolin';
  switch(label) {
    case 'G':case 'GND':return {...ground(n),detail:label};
    case '3V':case '3V3':return {...power(n,'3V3','3.3 V rail','Regulated 3.3 V rail. Never apply 5 V.'),detail:label};
    case '5V':return power(n,label,'5 V rail','USB supply rail. Avoid backfeeding the USB host.');
    case 'VU':return power(n,label,'USB 5 V','USB-derived output on this revision. Verify with a meter before use. Never feed power into VU.');
    case 'VIN':return power(n,label,'5 V input','Use regulated 5 V with USB unplugged.');
    case 'VCC':return power(n,label,'3.3 V in','Regulated 3.3 V supply. Provide at least 500 mA plus peripheral demand.');
    case 'EN':return pin(n,label,'control','Enable','Active high. Keep high during normal operation.');
    case 'RST':return reset(n);
    case 'ADC':case 'A0':return pin(n,label,'adc','ADC0',bare?'Bare chip analog input, 0–1 V only.':
      lolin?'Keep within 0–1 V until the divider on your board is verified.':
      variant==='lite'?'Analog input, maximum 3.2 V on the Lite.':'Check the A0 divider fitted to this USB-C board. Keep within 0–1 V until verified.',['TOUT']);
  }
  if (label in flashPads) return pin(n,'GPIO'+flashPads[label],'reserved',label,
    'Connected to flash memory. Leave this pad unused.',['Flash',label],label);
  const io=bare?Number(label):dLabels[label];
  const [group,role,note,other=[]]={
    0:['strap','Boot','High for normal boot. Hold low at reset for the serial loader.'],
    1:['uart','TX','UART0 transmit. Boot messages appear here.',['TXD','UART0_TX']],
    2:['strap','Boot','Keep high at reset. Also supports UART1 transmit.',['UART1_TX']],
    3:['uart','RX','UART0 receive. Avoid competing drivers during upload.',['RXD','UART0_RX']],
    4:['i2c','SDA','Default software I²C data in Deck2000.'],
    5:['i2c','SCL','Default software I²C clock in Deck2000.'],
    12:['spi','MISO','HSPI peripheral to controller.',['HSPI_MISO']],
    13:['spi','MOSI','HSPI controller to peripheral.',['HSPI_MOSI','UART0_CTS']],
    14:['spi','SCLK','HSPI clock.',['HSPI_CLK']],
    15:['strap','Boot / CS','Keep low at reset. Can serve as HSPI chip select after boot.',['HSPI_CS','UART0_RTS']],
    16:['gpio','Wake','Deep-sleep wake output. A connection to RST is required for timed wake.']
  }[io];
  const marking=bare?({1:'TXD',3:'RXD'}[io]||'IO'+io):label;
  const led=io===2 && variant==='lite';
  return pin(n,'GPIO'+io,group,role,note+(led?' The onboard LED on D4 is active low.':''),
    [marking,...other,...(led?['LED']:[])],marking);
}
const espDocs=[
  ['ESP8266 Arduino core board and boot settings','https://arduino-esp8266.readthedocs.io/en/stable/boards.html'],
  ['ESP8266EX electrical ratings','https://www.espressif.com/sites/default/files/documentation/0a-esp8266ex_datasheet_en.pdf']
];
const antenna=['antenna','PCB antenna','Keep metal and copper clear of the antenna.',79,78,121,42];
const wifiFilters=['power','ground','gpio','i2c','spi','uart','adc','strap','control'];
const wifiSafety='Keep GPIO loads below 12 mA. Leave GPIO0 and GPIO2 high and GPIO15 low at reset for normal boot. ';
const sides=['L · RST to 3V3','R · TX to 5V'];
const wifiRows={
  mini:['RST A0 D0 D5 D6 D7 D8 3V3','TX RX D1 D2 D3 D4 GND 5V'],
  lolin:['A0 G VU S3 S2 S1 SC S0 SK G 3V EN RST G VIN','D0 D1 D2 D3 D4 3V G D5 D6 D7 D8 RX TX G 3V']
};
function carrier(variant,spec) {
  const lolin=variant==='lolin';
  return controller({
    header:lolin?'ESP8266 · 2 × 15':'2 × 8 pads',warning:'3.3 V logic.',
    legends:lolin?['L · A0 to VIN','R · D0 to 3V']:sides,
    columns:['Contact','GPIO / rail','Common use','Marking','Details'],
    guide:'L and R are diagram references counted from the antenna end. Match the printed D label to the GPIO number before choosing firmware pins.',
    functions:'Board labels and GPIOs',functionGuide:'D numbers are board aliases. TX and RX carry serial uploads. D1 and D2 identify the software I²C bus used in Deck2000.',
    filters:lolin?[...wifiFilters,'reserved']:wifiFilters,placeholder:'D1, GPIO5, A0…',...spec
  },...(lolin?wifiRows.lolin:wifiRows.mini).map((row,side)=>words(row).map((label,i)=>
    wifiPin(label,(side?'R':'L')+(i+1),variant))));
}
const mini=carrier('mini',{
  name:'D1 Mini ESP8266 USB-C',title:'D1 Mini ESP8266 USB-C Pinout – D1-MINI-C GPIO | Deck2000',
  description:'Map D0–D8 on the D1-MINI-C USB-C board to ESP8266 GPIOs. Locate both rows of eight pads, serial pins, A0, I²C and SPI.',
  intro:'D1-MINI-C viewed from the antenna and shield side. The USB-C socket is underneath at the lower end. RST and TX start the two rows.',
  summary:['D1-MINI-C · ESP8266','USB-C on the underside'],safety:wifiSafety+'Check the A0 divider on this variant.',
  ports:[antenna,['module','ESP8266','Wi-Fi module with a metal shield.',95,121,90,90],
    ['usb-c','USB-C','Underside connector for 5 V supply and serial programming.',111,340,58,32]],
  sources:[['D1-MINI-C USB-C board','https://www.berrybase.de/d1-mini-esp8266-entwicklungsboard-usb-c'],
    ['D1 Mini header assignments','https://docs.wemos.cc/en/latest/d1/d1_mini_3.1.0.html'],...espDocs]
});
const lite=carrier('lite',{
  name:'D1 Mini Lite ESP8285',title:'D1 Mini Lite ESP8285 Pinout – GPIO & A0 | Deck2000',
  description:'Explore the 16 D1 Mini Lite ESP8285 pads, map D labels to GPIOs and locate the D4 LED, boot pins, analog input and Micro-B connector.',
  intro:'D1MINI-LITE with the PCB antenna above and Micro-B socket below. The ESP8285 integrates flash memory. D4 also drives the onboard LED.',
  summary:['ESP8285 · 1 MB flash','Micro-B USB · CH340'],safety:wifiSafety+'Limit A0 to 3.2 V.',
  ports:[antenna,['chip','ESP8285','Wi-Fi controller with integrated flash.',99,156,62,64],
    ['bridge','CH340','USB serial converter connected to TX and RX.',121,239,83,40],
    ['micro-usb','Micro-B USB','Power and serial programming.',123,304,69,57],
    ['button','Reset button','Pulls RST low.',31,332,33,26]],
  sources:[['D1 Mini Lite pinout','https://docs.wemos.cc/en/latest/d1/d1_mini_lite.html'],
    ['Lite schematic','https://docs.wemos.cc/en/latest/_static/files/sch_d1_mini_lite_v1.0.0.pdf'],
    ['ESP8285 electrical ratings','https://documentation.espressif.com/0a-esp8285_datasheet_en.pdf'],espDocs[0]]
});
const lolin=carrier('lolin',{
  name:'NodeMCU LoLin V3',title:'NodeMCU LoLin V3 Pinout – ESP8266 GPIO, VIN & VU | Deck2000',
  description:'Identify all 30 NodeMCU LoLin V3 pins, compare board labels with ESP8266 GPIOs and distinguish VIN, USB VU, boot straps and reserved flash lines.',
  intro:'Wide LoLin V3 with an ESP-12F and CH340G, antenna above and Micro-B below. This revision has VU at L3. Some similar boards have a reserved pad there.',
  summary:['ESP-12F · ESP8266','Micro-B USB · CH340G'],safety:wifiSafety+'Check VU before use. Leave S3 through SK free for flash.',
  ports:[['module','ESP-12F','ESP8266 module and PCB antenna.',83,12,114,164],
    ['bridge','CH340G','USB serial bridge for programming.',85,223,60,78],
    ['micro-usb','Micro-B USB','Power and USB serial programming.',112,386,56,46],
    ['button','Reset button','Pulls RST low.',65,376,38,36],['flash','Flash button','Holds GPIO0 low for serial boot.',177,376,38,36]],
  sources:[['LoLin V3 layout and variant notes','https://olerast.com/en/tools/pinout/nodemcu-v3-lolin'],...espDocs]
});
const bare=controller({
  name:'Ai-Thinker ESP-12E',header:'ESP8266 · castellated module',
  title:'Ai-Thinker ESP-12E Pinout – All 22 ESP8266 Pads | Deck2000',
  description:'Locate all 22 ESP-12E pads from the antenna side. Check regulated 3.3 V power, 1 V ADC limit, boot straps, serial pins and the six flash contacts.',
  intro:'Shield facing you, antenna up. Count down the left edge from RST, across the bottom from CS0 and up the right edge to TXD. The short edge belongs to flash.',
  guide:'Use GPIO numbers directly. This module has no USB converter or regulator. Keep the antenna clear of metal on the carrier.',
  functions:'Module signals',functionGuide:'The flash connections are separate from the HSPI signals on GPIO12–15. Use a 3.3 V serial adapter.',
  warning:'Regulated 3.3 V only.',safety:wifiSafety+'Limit ADC to 1 V. Pull EN and RST high. Never apply USB supply voltage to VCC.',
  filters:[...wifiFilters,'reserved'],legends:['Pins 1–8','Pins 22–15'],summary:['ESP8266 · 22 pads','Keep the flash pads free'],
  ports:[['antenna','PCB antenna','Preserve the antenna keep-out on the carrier.',51,36,185,84],
    ['module','ESP8266','Shield covers the controller and flash.',79,125,122,230]],
  sources:[['Ai-Thinker ESP-12E pin table','https://docs.ai-thinker.com/_media/esp8266/docs/esp12e_datasheet.pdf#page=7'],
    ['ESP8266 hardware design guidelines','https://www.espressif.com/sites/default/files/documentation/esp8266_hardware_design_guidelines_en.pdf'],...espDocs]
},words('RST ADC EN 16 14 12 13 VCC').map((label,i)=>wifiPin(label,1+i,'bare')),
words('1 3 5 4 0 2 15 GND').map((label,i)=>wifiPin(label,22-i,'bare')),[
  {title:'Flash pads · leave free',rows:[words('CS0 MISO IO9 IO10 MOSI CLK').map((label,i)=>wifiPin(label,9+i,'bare'))]}
]);

// Heltec V4.2 has two independently numbered headers. The four contacts
// beside the LoRa connector are a separate set, documented as pins 1–4.
const heltecRoles={
  0:['strap','PRG','The PRG button holds GPIO0 low. Its reset level selects the boot mode.'],
  1:['adc','Battery','Onboard battery measurement input. GPIO37 controls the divider.'],
  3:['strap','Strap','Reset strap for JTAG configuration. Avoid driving it during reset.'],
  7:['control','RF power','Shared with VFEM control. Leave available to the radio.'],
  15:['gpio','Digital I/O','Additional pad beside the LoRa socket.',['XTAL_32K_P']],
  16:['gpio','Digital I/O','Additional pad beside the LoRa socket.',['XTAL_32K_N']],
  17:['i2c','OLED SDA','Data for the onboard OLED.',['SDA','U1TXD']],
  18:['i2c','OLED SCL','Clock for the onboard OLED.',['SCL','U1RXD']],
  19:['usb','USB D−','USB negative data line.',['U1RTS']],
  20:['usb','USB D+','USB positive data line.',['U1CTS']],
  21:['control','OLED RST','Reset for the onboard display.'],
  26:['gpio','Digital I/O','Check the fitted memory configuration before using this line.',['SPICS1']],
  33:['gpio','Digital I/O','Deck2000 uses this as a configurable signal.',['SPIIO4','FSPIHD','SUBSPIHD']],
  34:['control','GNSS rail','Check the GNSS power circuit on your board revision before reuse.',['SPIIO5','FSPICS0','SUBSPICS0']],
  35:['led','LED','White user LED on V4.2.',['SPIIO6','FSPID','SUBSPID']],
  36:['control','Vext','Pull low to enable the two switched Ve outputs.',['SPIIO7','FSPICLK','SUBSPICLK']],
  37:['control','ADC ctrl','Enables the battery voltage measurement circuit.',['SPIDQS','FSPIQ','SUBSPIQ']],
  38:['uart','GNSS RX','Shared with GNSS serial communication.',['FSPIWP','SUBSPIWP']],
  39:['uart','GNSS TX','Shared with GNSS serial communication.',['MTCK']],
  40:['control','GNSS wake','Wake signal for the GNSS accessory.',['MTDO']],
  41:['control','GNSS PPS','Pulse-per-second input from GNSS.',['MTDI']],
  42:['control','GNSS RST','GNSS reset line.',['MTMS']],
  43:['uart','UART0 TX','Serial console transmit.',['U0TXD']],
  44:['uart','UART0 RX','Serial console receive.',['U0RXD']],
  45:['strap','Strap','Reset strap can select flash supply voltage. Leave its boot level unchanged.'],
  46:['strap','Strap','Reset strap for boot behaviour. Check radio connections before use.'],
  47:['i2c','SDA','Deck2000 external I²C data.',['SPICLK_P','SUBSPICLK_P_DIFF']],
  48:['i2c','SCL','Deck2000 external I²C clock.',['SPICLK_N','SUBSPICLK_N_DIFF']]
};
function heltecPin(label,n) {
  if (label==='GND') return ground(n);
  if (label==='RST') return reset(n);
  if (label==='3V3') return power(n,label,'3.3 V rail','Board 3.3 V supply.');
  if (label==='5V') return power(n,label,'5 V rail','5 V supply rail. Avoid backfeeding USB.');
  if (label==='VE') return power(n,label,'Vext','Switched 3.3 V output. GPIO36 low enables both Ve pins.');
  const io=+label;
  const [group,role,note,signals=[]]=heltecRoles[io] || ['gpio','Digital I/O','Configurable 3.3 V I/O. Check any shared radio functions on your revision.'];
  const alt=signals.slice();
  if (io>=1 && io<=7) alt.push('ADC1_CH'+(io-1),'TOUCH'+io);
  if (io>=15 && io<=20) alt.push('ADC2_CH'+(io-11));
  return pin(n,'GPIO'+io,group,role,note,alt,String(io));
}
function heltecRow(id,labels) {
  return words(labels).map((label,i)=>heltecPin(label,id+'.'+(i+1))).reverse();
}
const heltec=controller({
  name:'Heltec WiFi LoRa 32 V4',header:'V4.2 · J3, J2 and antenna end',
  title:'Heltec WiFi LoRa 32 V4.2 Pinout – ESP32-S3 & OLED | Deck2000',
  description:'Inspect both 18-pin headers and four extra pads on Heltec WiFi LoRa 32 V4.2. Locate the OLED bus, external I²C, switched Ve outputs and GNSS lines.',
  intro:'OLED facing you, USB-C below. J3 is on the left and J2 on the right. Both count upward from GND at the USB end. Four more pads flank the LoRa antenna socket.',
  guide:'The A prefix identifies the four additional pads. A1 is GPIO18 and A4 is GPIO15. Use GPIO47 and GPIO48 for the Deck2000 external I²C bus. On V4.2, J3.7–J3.11 carry GNSS reset, PPS, wake, TX and RX in that order. These numbers refer to J3 only. Verify the rear socket and cable separately.',
  functions:'ESP32-S3 and shared signals',functionGuide:'Check onboard use before assigning an alternate route. The OLED uses GPIO17 and GPIO18 with reset on GPIO21. GNSS and radio circuitry may also use header pins.',
  warning:'V4.2 · 3.3 V logic.',safety:'Connect an antenna matched to the LoRa band before transmitting. Keep 5 V off GPIOs. The Ve pins are switched outputs, not supply inputs.',
  filters:['power','ground','gpio','i2c','uart','spi','usb','adc','touch','strap','control','led'],
  placeholder:'J3.12, GPIO35, Vext…',legends:['J3 · 18–1','J2 · 18–1'],summary:['V4.2 · ESP32-S3R2','Pin 1 at the USB end'],
  ports:[
    ['antenna','LoRa antenna','Connect a matching LoRa antenna before transmitting.',124,9,32,28],
    ['oled','OLED display','GPIO17 data, GPIO18 clock and GPIO21 reset.',91,90,96,194],
    ['usb-c','USB-C','Power, programming and serial data.',110,382,60,55],
    ['prg','PRG button','Holds GPIO0 low for programming.',79,390,28,30],
    ['button','Reset button','Resets the ESP32-S3.',173,390,28,30]
  ],
  sources:[['Heltec V4.2 header and additional pin tables','https://resource.heltec.cn/download/WiFi_LoRa_32_V4/datasheet/WiFi_LoRa_32_V4.2.0.pdf#page=7'],
    ['ESP32-S3 signal functions','https://www.espressif.com/sites/default/files/documentation/esp32-s3_datasheet_en.pdf']]
},heltecRow('J3','GND 3V3 3V3 37 46 45 42 41 40 39 38 1 2 3 4 5 6 7'),
heltecRow('J2','GND 5V VE VE 44 43 RST 0 36 35 34 33 47 48 26 21 20 19'),[
  {title:'Antenna end · additional pads',top:true,rows:[[15,16,17,18].map(io=>({
    ...heltecPin(io,'A'+(19-io)),anchor:'GPIO'+io
  }))]}
]);

module.exports={
  electronics_raspberry_pi_pico2:pico,electronics_arduino_nano_v3:nano,electronics_heltec_wifi_lora_32_v4:heltec,
  electronics_nodemcu_lolin_v3:lolin,electronics_d1_mini_esp8266_usb_c:mini,
  electronics_d1_mini_lite_esp8285:lite,electronics_esp12e_esp8266:bare
};
