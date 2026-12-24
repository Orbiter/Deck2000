'use strict';
const {raspberryPiConnectors}=require('./pinout_connectors.cjs');

// Physical contacts in J8 row order, looking down on the component side.
// Numbers are BCM GPIOs. Duplicate supply and ground contacts stay distinct.
const header = [
  '3V3','5V', 2,'5V', 3,'GND', 4,14, 'GND',15,
  17,18, 27,'GND', 22,23, '3V3',24, 10,'GND',
  9,25, 11,8, 'GND',7, 0,1, 5,'GND',
  6,12, 13,'GND', 19,16, 26,20, 'GND',21
];

// BCM2711 ARM Peripherals §5.3, table 94. Indexed by BCM number.
// Each column is one mux setting, ALT0 through ALT5. A dash is reserved.
const bcm2711 = [
  'SDA0 SA5 PCLK SPI3_CE0_N TXD2 SDA6',
  'SCL0 SA4 DE SPI3_MISO RXD2 SCL6',
  'SDA1 SA3 LCD_VSYNC SPI3_MOSI CTS2 SDA3',
  'SCL1 SA2 LCD_HSYNC SPI3_SCLK RTS2 SCL3',
  'GPCLK0 SA1 DPI_D0 SPI4_CE0_N TXD3 SDA3',
  'GPCLK1 SA0 DPI_D1 SPI4_MISO RXD3 SCL3',
  'GPCLK2 SOE_N/SE DPI_D2 SPI4_MOSI CTS3 SDA4',
  'SPI0_CE1_N SWE_N/SRW_N DPI_D3 SPI4_SCLK RTS3 SCL4',
  'SPI0_CE0_N SD0 DPI_D4 BSCSL/CE_N TXD4 SDA4',
  'SPI0_MISO SD1 DPI_D5 BSCSL/MISO RXD4 SCL4',
  'SPI0_MOSI SD2 DPI_D6 BSCSL_SDA/MOSI CTS4 SDA5',
  'SPI0_SCLK SD3 DPI_D7 BSCSL_SCL/SCLK RTS4 SCL5',
  'PWM0_0 SD4 DPI_D8 SPI5_CE0_N TXD5 SDA5',
  'PWM0_1 SD5 DPI_D9 SPI5_MISO RXD5 SCL5',
  'TXD0 SD6 DPI_D10 SPI5_MOSI CTS5 TXD1',
  'RXD0 SD7 DPI_D11 SPI5_SCLK RTS5 RXD1',
  '- SD8 DPI_D12 CTS0 SPI1_CE2_N CTS1',
  '- SD9 DPI_D13 RTS0 SPI1_CE1_N RTS1',
  'PCM_CLK SD10 DPI_D14 SPI6_CE0_N SPI1_CE0_N PWM0_0',
  'PCM_FS SD11 DPI_D15 SPI6_MISO SPI1_MISO PWM0_1',
  'PCM_DIN SD12 DPI_D16 SPI6_MOSI SPI1_MOSI GPCLK0',
  'PCM_DOUT SD13 DPI_D17 SPI6_SCLK SPI1_SCLK GPCLK1',
  'SD0_CLK SD14 DPI_D18 SD1_CLK ARM_TRST SDA6',
  'SD0_CMD SD15 DPI_D19 SD1_CMD ARM_RTCK SCL6',
  'SD0_DAT0 SD16 DPI_D20 SD1_DAT0 ARM_TDO SPI3_CE1_N',
  'SD0_DAT1 SD17 DPI_D21 SD1_DAT1 ARM_TCK SPI4_CE1_N',
  'SD0_DAT2 - DPI_D22 SD1_DAT2 ARM_TDI SPI5_CE1_N',
  'SD0_DAT3 - DPI_D23 SD1_DAT3 ARM_TMS SPI6_CE1_N'
];

// Common roles shown on the printed drawing. Alternate routes are opt-in.
const roles = [
  ['reserved','ID_SD','HAT identification data. Reserved for the board EEPROM.'],
  ['reserved','ID_SC','HAT identification clock. Reserved for the board EEPROM.'],
  ['i2c','SDA1','I²C bus 1 data. The board has a fixed 1.8 kΩ pull-up to 3.3 V.'],
  ['i2c','SCL1','I²C bus 1 clock. The board has a fixed 1.8 kΩ pull-up to 3.3 V.'],
  ['clock','GPCLK0','General-purpose clock output 0.'],
  ['clock','GPCLK1','General-purpose clock output 1.'],
  ['clock','GPCLK2','General-purpose clock output 2.'],
  ['spi','SPI0 CE1','Active-low chip select 1 for SPI0.'],
  ['spi','SPI0 CE0','Active-low chip select 0 for SPI0.'],
  ['spi','SPI0 MISO','SPI0 data from the peripheral to the Pi.'],
  ['spi','SPI0 MOSI','SPI0 data from the Pi to the peripheral.'],
  ['spi','SPI0 SCLK','Serial clock for SPI0.'],
  ['pwm','PWM0.0','Hardware PWM channel 0, shared with GPIO18.'],
  ['pwm','PWM0.1','Hardware PWM channel 1, shared with GPIO19.'],
  ['uart','TXD','Serial transmit. The active UART depends on the system configuration.'],
  ['uart','RXD','Serial receive. Check whether the serial console is enabled.'],
  ['spi','SPI1 CE2','Active-low chip select 2 for SPI1. Also supports UART flow control.'],
  ['spi','SPI1 CE1','Active-low chip select 1 for SPI1. Also supports UART flow control.'],
  ['pwm','PWM0.0','Hardware PWM channel 0, shared with GPIO12. Also the PCM bit clock.'],
  ['pwm','PWM0.1','Hardware PWM channel 1, shared with GPIO13. Also the PCM frame sync.'],
  ['pcm','PCM DIN','Digital audio data input. Also the SPI1 controller data output.'],
  ['pcm','PCM DOUT','Digital audio data output. Also the SPI1 clock.']
];

// Earlier boards share the BCM2835-style GPIO block. Include the extra
// signal names reported by Raspberry Pi pinctrl beyond the original manual.
const legacy = [
  'SDA0 SA5 PCLK AVEOUT_VCLK AVEIN_VCLK -',
  'SCL0 SA4 DE AVEOUT_DSYNC AVEIN_DSYNC -',
  'SDA1 SA3 LCD_VSYNC AVEOUT_VSYNC AVEIN_VSYNC -',
  'SCL1 SA2 LCD_HSYNC AVEOUT_HSYNC AVEIN_HSYNC -',
  'GPCLK0 SA1 DPI_D0 AVEOUT_VID0 AVEIN_VID0 ARM_TDI',
  'GPCLK1 SA0 DPI_D1 AVEOUT_VID1 AVEIN_VID1 ARM_TDO',
  'GPCLK2 SOE_N/SE DPI_D2 AVEOUT_VID2 AVEIN_VID2 ARM_RTCK',
  'SPI0_CE1_N SWE_N/SRW_N DPI_D3 AVEOUT_VID3 AVEIN_VID3 -',
  'SPI0_CE0_N SD0 DPI_D4 AVEOUT_VID4 AVEIN_VID4 -',
  'SPI0_MISO SD1 DPI_D5 AVEOUT_VID5 AVEIN_VID5 -',
  'SPI0_MOSI SD2 DPI_D6 AVEOUT_VID6 AVEIN_VID6 -',
  'SPI0_SCLK SD3 DPI_D7 AVEOUT_VID7 AVEIN_VID7 -',
  'PWM0 SD4 DPI_D8 AVEOUT_VID8 AVEIN_VID8 ARM_TMS',
  'PWM1 SD5 DPI_D9 AVEOUT_VID9 AVEIN_VID9 ARM_TCK',
  'TXD0 SD6 DPI_D10 AVEOUT_VID10 AVEIN_VID10 TXD1',
  'RXD0 SD7 DPI_D11 AVEOUT_VID11 AVEIN_VID11 RXD1',
  'FL0 SD8 DPI_D12 CTS0 SPI1_CE2_N CTS1',
  'FL1 SD9 DPI_D13 RTS0 SPI1_CE1_N RTS1',
  'PCM_CLK SD10 DPI_D14 I2CSL_SDA_MOSI SPI1_CE0_N PWM0',
  'PCM_FS SD11 DPI_D15 I2CSL_SCL_SCLK SPI1_MISO PWM1',
  'PCM_DIN SD12 DPI_D16 I2CSL_MISO SPI1_MOSI GPCLK0',
  'PCM_DOUT SD13 DPI_D17 I2CSL_CE_N SPI1_SCLK GPCLK1',
  'SD0_CLK SD14 DPI_D18 SD1_CLK ARM_TRST -',
  'SD0_CMD SD15 DPI_D19 SD1_CMD ARM_RTCK -',
  'SD0_DAT0 SD16 DPI_D20 SD1_DAT0 ARM_TDO -',
  'SD0_DAT1 SD17 DPI_D21 SD1_DAT1 ARM_TCK -',
  'SD0_DAT2 TE0 DPI_D22 SD1_DAT2 ARM_TDI -',
  'SD0_DAT3 TE1 DPI_D23 SD1_DAT3 ARM_TMS -'
];

// RP1 Peripherals, table 4. The last field is ALT8. ALT5–7 follow the
// GPIO index on every pad in bank 0 and are inserted below.
const rp1 = [
  'SPI0_SIO[3] DPI_PCLK UART1_TX I2C0_SDA - SPI2_CSn[0]',
  'SPI0_SIO[2] DPI_DE UART1_RX I2C0_SCL - SPI2_SIO[1]',
  'SPI0_CSn[3] DPI_VSYNC UART1_CTS I2C1_SDA UART0_IR_RX SPI2_SIO[0]',
  'SPI0_CSn[2] DPI_HSYNC UART1_RTS I2C1_SCL UART0_IR_TX SPI2_SCLK',
  'GPCLK[0] DPI_D[0] UART2_TX I2C2_SDA UART0_RI SPI3_CSn[0]',
  'GPCLK[1] DPI_D[1] UART2_RX I2C2_SCL UART0_DTR SPI3_SIO[1]',
  'GPCLK[2] DPI_D[2] UART2_CTS I2C3_SDA UART0_DCD SPI3_SIO[0]',
  'SPI0_CSn[1] DPI_D[3] UART2_RTS I2C3_SCL UART0_DSR SPI3_SCLK',
  'SPI0_CSn[0] DPI_D[4] UART3_TX I2C0_SDA - SPI4_CSn[0]',
  'SPI0_SIO[1] DPI_D[5] UART3_RX I2C0_SCL - SPI4_SIO[0]',
  'SPI0_SIO[0] DPI_D[6] UART3_CTS I2C1_SDA - SPI4_SIO[1]',
  'SPI0_SCLK DPI_D[7] UART3_RTS I2C1_SCL - SPI4_SCLK',
  'PWM0[0] DPI_D[8] UART4_TX I2C2_SDA AUDIO_OUT_L SPI5_CSn[0]',
  'PWM0[1] DPI_D[9] UART4_RX I2C2_SCL AUDIO_OUT_R SPI5_SIO[1]',
  'PWM0[2] DPI_D[10] UART4_CTS I2C3_SDA UART0_TX SPI5_SIO[0]',
  'PWM0[3] DPI_D[11] UART4_RTS I2C3_SCL UART0_RX SPI5_SCLK',
  'SPI1_CSn[2] DPI_D[12] MIPI0_DSI_TE - UART0_CTS -',
  'SPI1_CSn[1] DPI_D[13] MIPI1_DSI_TE - UART0_RTS -',
  'SPI1_CSn[0] DPI_D[14] I2S0_SCLK PWM0[2] I2S1_SCLK GPCLK[1]',
  'SPI1_SIO[1] DPI_D[15] I2S0_WS PWM0[3] I2S1_WS -',
  'SPI1_SIO[0] DPI_D[16] I2S0_SDI[0] GPCLK[0] I2S1_SDI[0] -',
  'SPI1_SCLK DPI_D[17] I2S0_SDO[0] GPCLK[1] I2S1_SDO[0] -',
  'SDIO0_CLK DPI_D[18] I2S0_SDI[1] I2C3_SDA I2S1_SDI[1] -',
  'SDIO0_CMD DPI_D[19] I2S0_SDO[1] I2C3_SCL I2S1_SDO[1] -',
  'SDIO0_DAT[0] DPI_D[20] I2S0_SDI[2] - I2S1_SDI[2] SPI2_CSn[1]',
  'SDIO0_DAT[1] DPI_D[21] I2S0_SDO[2] AUDIO_IN_CLK I2S1_SDO[2] SPI3_CSn[1]',
  'SDIO0_DAT[2] DPI_D[22] I2S0_SDI[3] AUDIO_IN_DAT0 I2S1_SDI[3] SPI5_CSn[1]',
  'SDIO0_DAT[3] DPI_D[23] I2S0_SDO[3] AUDIO_IN_DAT1 I2S1_SDO[3] SPI1_CSn[1]'
].map((row,io)=>{
  const fields=row.split(' ');
  fields.splice(5,0,'SYS_RIO['+io+']','PROC_RIO['+io+']','PIO['+io+']');
  return fields.join(' ');
});

const rp1Roles = {
  12:['pwm','PWM0.0','Hardware PWM controller 0, channel 0.'],
  13:['pwm','PWM0.1','Hardware PWM controller 0, channel 1.'],
  14:['uart','UART0 TX','RP1 UART0 transmit on ALT4. ALT0 shares PWM channel 2 with GPIO18.'],
  15:['uart','UART0 RX','RP1 UART0 receive on ALT4. ALT0 shares PWM channel 3 with GPIO19.'],
  18:['pwm','PWM0.2','Hardware PWM channel 2, shared with GPIO14. Also the I²S bit clock.'],
  19:['pwm','PWM0.3','Hardware PWM channel 3, shared with GPIO15. Also the I²S word select.'],
  20:['i2s','I²S DIN','Digital audio data input 0 or SPI1 controller data output.'],
  21:['i2s','I²S DOUT','Digital audio data output 0 or SPI1 clock.']
};

function computer({name,product,chip,mux,intro,description,ports,uart,pads=false}) {
  const five=mux===rp1;
  const auxiliary=raspberryPiConnectors(five?'five':product==='zero-2-w'?'zero':'classic');
  const pins=header.map((bcm,i)=>{
    const number=i+1;
    if (typeof bcm==='string') {
      const ground=bcm==='GND', voltage=bcm==='3V3'?'3.3 V':'5 V';
      return {number,name:bcm,group:ground?'ground':'power',role:ground?'Ground':voltage+' rail',
        note:ground?'Common 0 V reference shared by all ground pins.':
          voltage+' supply rail. Never connect 5 V to a GPIO input or the 3.3 V rail.',alt:[]};
    }
    const [group,role,note]=(five && rp1Roles[bcm]) || roles[bcm] || ['gpio','Digital I/O','Configurable digital input or output.'];
    const signal=mux===legacy && group==='pwm' ? 'PWM'+(bcm%2) : role;
    const pull=bcm<2?'Reserved':bcm<4?'Fixed pull-up':five?'Configurable':bcm<=8?'Pull-up':'Pull-down';
    return {number,bcm,name:'GPIO'+bcm,group,role:signal,pull,alt:mux[bcm].split(' '),
      note:group==='uart'?note+' '+uart:note};
  });
  const settings=Array.from({length:five?9:6},(_,i)=>'ALT'+i);
  const documents=five ? [
    ['RP1 alternate functions · Table 4','https://datasheets.raspberrypi.com/rp1/rp1-peripherals.pdf#page=16']
  ] : mux===legacy ? [
    ['GPIO functions and reset pulls · BCM2835 family','https://datasheets.raspberrypi.com/bcm2835/bcm2835-peripherals.pdf#page=102'],
    ['Raspberry Pi pinctrl signal names','https://github.com/raspberrypi/utils/blob/master/pinctrl/gpiochip_bcm2835.c']
  ] : [
    ['BCM2711 alternate functions · Table 94','https://datasheets.raspberrypi.com/bcm2711/bcm2711-peripherals.pdf#page=78']
  ];
  return {
    pins,header:'J8',name,layout:'paired',heading:name+' GPIO pinout',title:name+' GPIO Pinout – All 40 Pins | Deck2000',
    intro,description,ports,pads,connectors:auxiliary.connectors,
    guide:'Use the physical number to locate a pin and the BCM number to identify its GPIO line in software. '+
      (five?'RP1 controls the header. Check the configured pulls before relying on an input level.':
        'Pulls show reset defaults or fixed board resistors. Firmware and operating system settings can change the internal pulls.'),
    columns:['Pin','BCM / rail','Common function',five?'Pull':'Reset pull','Details'],
    extra:{name:chip+' alternate functions',
      guide:'Each GPIO can use one function at a time. ALT0–'+settings.at(-1)+' are hardware settings. '+
        (five?'On RP1, ALT5–ALT7 select system I/O, processor I/O or programmable I/O. ':'')+
        'Software support depends on the enabled interfaces. A dash indicates an unassigned setting. Leave pins 27 and 28 for HAT identification.',
      rows:[['Pin','BCM',...settings],...pins.filter(p=>p.alt.length).map(p=>[p.number,p.name,...p.alt])]},
    warning:'3.3 V logic.',placeholder:'Pin 3, GPIO18, SDA1…',
    filters:['power','ground','gpio','i2c','spi','uart','pwm',...(five?['i2s','pio']:['pcm']),'clock','reserved'],
    safety:'Never apply 5 V to a GPIO. Keep loads within 16 mA per GPIO and 50 mA combined. These are upper limits. Use a suitable driver for larger loads and level shifting for 5 V signals. Disconnect power before changing connections.',
    sources:[
      ['Raspberry Pi GPIO header and electrical limits','https://www.raspberrypi.com/documentation/computers/raspberry-pi.html'],
      ...documents,
      ...auxiliary.sources,
      ['Raspberry Pi UART configuration','https://www.raspberrypi.com/documentation/computers/configuration.html#configure-uarts'],
      [name+' specifications','https://www.raspberrypi.com/products/raspberry-pi-'+product+'/']
    ]
  };
}

// Hotspots use the component-side drawing coordinates in wiring-art.js.
const display=['display','DSI display','Ribbon connector for a compatible display.',82,18,112,25];
const camera=['camera','CSI camera','Ribbon connector for a compatible camera.',10,224,108,24];
const av=['av','Audio and video','3.5 mm jack for stereo audio and composite video.',2,258,62,34];
const microHDMI=[
  ['hdmi0','Micro HDMI 0','Display output closest to the USB-C power input.',2,121,42,34],
  ['hdmi1','Micro HDMI 1','Second micro HDMI display output.',2,182,42,34]
];
const radio=['radio','Wi-Fi and Bluetooth','Onboard wireless module under the metal shield.',172,50,60,48];
const usb3=['usb3','USB 3.0','Pair of USB 3.0 Type-A ports with blue inserts.',103,349,64,86];
const wirelessUART='UART1 normally serves the header while UART0 serves Bluetooth.';

function modelB(version,revision,chip) {
  const wireless=version===3;
  const name='Raspberry Pi '+version+' Model B';
  return computer({
    name,product:version+'-model-b',chip,mux:legacy,
    intro:'Revision '+revision+' with '+chip+'. With the component side facing you and USB-A ports below, pin 1 is at the top of the inner row. '+
      (wireless?'The antenna is beside this end of the header.':'Look for the two status LEDs beside this end of the header.'),
    description:'Explore all 40 '+name+' header pins. Match physical positions to BCM numbers, check '+chip+' alternate functions and download the GPIO diagram.',
    uart:wireless?wirelessUART:'UART0 normally serves the header.',
    ports:[
      display,camera,av,
      ['micro-usb','Micro-USB power','5 V power input beside the HDMI port.',3,43,33,36],
      ['hdmi','HDMI','Full-size HDMI display output.',2,131,56,70],
      ['soc',chip,'Processor and GPIO controller. The RAM is on the underside.',120,108,68,70],
      ['hub','LAN9514','The Ethernet controller and four USB ports share an upstream USB connection.',144,278,51,51],
      ['lan','Ethernet','10/100 Ethernet jack for wired networking.',20,331,75,104],
      ['usb2','USB 2.0','Four USB Type-A ports in two stacks.',110,349,148,86],
      ...(wireless ? [['antenna','Antenna','Keep this end clear of metal for Wi-Fi and Bluetooth reception.',204,12,27,22]] :
        [['leds','Status LEDs','Power and activity indicators near pin 1.',207,13,28,18]])
    ]
  });
}

module.exports = {
  electronics_raspberry_pi_4b:computer({
    name:'Raspberry Pi 4 Model B',product:'4-model-b/specifications',chip:'BCM2711',mux:bcm2711,
    intro:'Find a pin by its physical position or BCM number. The board and enlarged header show the same contacts from the component side.',
    description:'Explore all 40 Raspberry Pi 4 Model B header pins. Find BCM numbers, power, I²C, SPI, UART and PWM functions or download the labeled SVG pinout.',
    uart:wirelessUART,
    ports:[
      display,camera,av,radio,...microHDMI,usb3,
      ['usb-c','USB-C power','Power input. Raspberry Pi recommends a 5 V, 3 A supply.',2,42,44,46],
      ['soc','BCM2711','The processor controls GPIO functions through its pin multiplexer.',121,117,70,74],
      ['ram','LPDDR4','System memory. Capacity varies by board version.',121,203,70,56],
      ['poe','PoE header','Power over Ethernet requires a compatible PoE HAT.',214,314,26,26],
      ['usb2','USB 2.0','Pair of USB 2.0 Type-A ports.',20,349,64,86],
      ['lan','Gigabit Ethernet','RJ45 socket for wired networking.',183,339,75,97]
    ]
  }),
  electronics_raspberry_pi_5:computer({
    name:'Raspberry Pi 5',product:'5',chip:'RP1',mux:rp1,
    intro:'With the USB-A ports below, pin 1 is at the top of the inner row. RP1 handles GPIO on the 40-pin header. The three-pin debug UART sits between the micro HDMI ports.',
    description:'Explore the Raspberry Pi 5 GPIO pinout with all 40 contacts, RP1 alternate functions, PWM channels, I²S and the separate debug UART. Download the SVG.',
    uart:'UART10 on the separate debug connector is the default console port.',
    ports:[
      radio,...microHDMI,usb3,
      ['button','Power button','Onboard power and shutdown control.',81,5,26,21],
      ['pcie','PCIe','Ribbon connector for a compatible PCIe adapter.',117,14,54,20],
      ['usb-c','USB-C power','Raspberry Pi recommends a 5 V, 5 A USB-C supply for full peripheral power.',2,42,44,46],
      ['rtc','RTC battery','Backup battery connector for the real-time clock.',13,92,21,18],
      ['debug','Debug UART','Dedicated UART10 connector. GPIO14 and GPIO15 on pins 8 and 10 can carry RP1 UART0 separately.',13,160,27,20],
      ['cam1','CAM/DISP 1','22-pin camera or display connector nearest HDMI 1.',10,239,80,22],
      ['cam0','CAM/DISP 0','22-pin camera or display connector nearest the PoE header.',10,274,80,22],
      ['soc','BCM2712','Main processor. RP1 handles the 40-pin header.',84,131,75,82],
      ['ram','LPDDR4X','System memory beside the main processor.',168,136,45,71],
      ['rp1','RP1 I/O controller','Provides GPIO and peripheral functions for the 40-pin header.',143,267,57,57],
      ['poe','PoE header','Requires a Raspberry Pi 5 compatible PoE accessory.',42,301,26,26],
      ['fan','Fan connector','Four-pin connector for the active cooler or case fan.',227,329,33,18],
      ['lan','Gigabit Ethernet','RJ45 socket for wired networking.',17,339,75,97],
      ['usb2','USB 2.0','Pair of USB 2.0 Type-A ports beside the GPIO header.',194,349,64,86]
    ]
  }),
  electronics_raspberry_pi_3b:modelB(3,'1.2','BCM2837'),
  electronics_raspberry_pi_2b:modelB(2,'1.1','BCM2836'),
  electronics_raspberry_pi_zero2w:computer({
    name:'Raspberry Pi Zero 2 W',product:'zero-2-w',chip:'RP3A0',mux:legacy,uart:wirelessUART,pads:true,
    intro:'The Zero 2 W has 40 unpopulated GPIO pads. With the microSD slot at the top, pin 1 is the square pad on the inner row. Fit a 2 × 20 header before using jumper leads.',
    description:'Locate all 40 Raspberry Pi Zero 2 W GPIO pads, identify pin 1 and distinguish USB OTG from power. Check BCM functions or download the labeled SVG.',
    ports:[
      ['microsd','microSD','Card slot for the operating system and storage.',114,15,60,77],
      ['hdmi','Mini HDMI','Mini HDMI display output beside the microSD slot.',63,54,38,72],
      ['soc','RP3A0','System in package with the processor and 512 MB of memory.',96,135,76,99],
      ['radio','Wi-Fi and Bluetooth','Wireless module under the metal shield.',103,253,64,80],
      ['otg','USB OTG','Micro-USB data port. Use an OTG adapter for USB peripherals.',61,253,35,48],
      ['pwr-in','PWR IN','5 V Micro-USB power input nearest the camera connector. Use the other socket for USB data.',61,335,35,48],
      ['camera','CSI camera','22-pin ribbon connector for a camera with a Zero-compatible cable.',100,397,80,32]
    ]
  }),
  ...require('./pinout_controllers.cjs'),
  ...require('./pinout_modules.cjs'),
  ...require('./pinout_breakouts.cjs'),
  ...require('./pinout_illustrated.cjs')
};
