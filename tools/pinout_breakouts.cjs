'use strict';

// The catalog supplies the physical contact order. A reference number is
// the one-based index in that list, never a package pin or controller GPIO.
const library=require('../docs/components/library.json');
const {ina219Sockets}=require('./pinout_connectors.cjs');
const modules={};
const pin=(name,group,role,note,anchor=name,alt=[])=>({name,group,role,note,anchor,alt});
const gnd=(anchor='GND')=>pin('GND','ground','Ground','Common 0 V return.',anchor);
const supply=(name='VCC',role='3.3 V in',note='Power input for this module. Use a regulated supply.')=>pin(name,'power',role,note);
const clock=()=>pin('SCL','i2c','Clock','I²C clock from the controller.');
const data=()=>pin('SDA','i2c','Data','Bidirectional I²C data line.');
const bus=()=>[gnd(),clock(),data()];
const info=(title,guide,...rows)=>({name:title,guide,rows:[['Contact','Setting','Result'],...rows]});
const landmark=(key,label,note,...bounds)=>[key,label,note,...bounds];
const datasheet=(label,url)=>[label,url];
const commonBus='Check that the module pull-ups match the controller’s logic voltage. Keep 5 V off 3.3 V signals.';
const headerRow='Header';

function breakout(id,spec,contacts) {
  const part=library[id],physical=part.placement.pins;
  const {banks,header,name,intro,summary,description,extra,ports,safety,warning,docs=[],turn=0}=spec;
  const pins=[];
  const rows=banks.map(([edge,title,count])=>{
    const row=[];
    for (let i=0;i<count;i++) {
      const index=pins.length,contact=contacts[index],pad=physical[index];
      const label=pad?.name.replace(/^(IN|OUT) · /,'').replace(/ terminal$/,'').replaceAll('-','−');
      if (!contact || (pad && label!==contact.name.replaceAll('-','−')))
        throw Error(id+' contact '+(index+1)+' does not match '+pad?.name);
      const p={...contact,number:index+1,detail:title};
      pins.push(p);
      row.push(p);
    }
    return {edge,title:title===headerRow?count+'-pin header':title,row};
  });
  if (pins.length!==contacts.length || pins.length<physical.length) throw Error(id+' incomplete pinout');
  const sources=[...docs];
  if (!part.source.includes('amazon.') && !sources.some(([,url])=>url===part.source))
    sources.push([name+' board reference',part.source]);
  modules[id]={
    layout:'breakout',name,header,pins,rows,turn,ports,extra,sources,face:spec.face,connectors:spec.connectors,
    heading:name+' pinout',title:name+' Pinout – '+header+' | Deck2000',
    description,intro,summary:[header,summary],warning,safety,
    columns:['Contact','Label','Function','Connector','Details'],
    guide:'Numbers identify contacts in this drawing. Match the labels and orientation on your revision before applying power.',
    placeholder:'Find a contact or signal…',
    filters:[...new Set(pins.map(p=>p.group))]
  };
}

breakout('display_max7219_8x8',{
  name:'MAX7219 8×8 LED matrix',header:'DIN, DOUT and CLK',summary:'Input pins and output pads',turn:1,
  banks:[['left','Input',5],['right','Chain output',5]],
  intro:'The input pins extend past the driver end. The five pads at the opposite end sit under the LED matrix and are shown through it in the diagram.',
  description:'Identify both five-contact rows on the MAX7219 8×8 LED matrix. Distinguish DIN from DOUT and find the shared clock, latch, 5 V rail and ground.',
  warning:'5 V module.',safety:'Use a supply rated for the display load. Use a 5 V logic buffer compatible with 3.3 V inputs when driving the matrix from 3.3 V logic.',
  extra:info('Serial timing','The MAX7219 shifts a 16-bit word before the latch updates.',
    [3,'DIN','First data input'],[5,'CLK rising','Sample data'],[4,'CS rising','Latch word'],[8,'DOUT','Next DIN']),
  ports:[landmark('driver','MAX7219','Scans the matrix and stores display data.',70,143,41,154),
    landmark('matrix','LED matrix','The X is an example of a lit pixel pattern.',117,144,135,150)],
  docs:[datasheet('MAX7219 serial interface','https://www.analog.com/media/en/technical-documentation/data-sheets/MAX7219-MAX7221.pdf')]
},['IN','OUT'].flatMap(side=>{
  const input=side==='IN',prefix=input?'':'OUT ',signal=input?'DIN':'DOUT';
  return [pin('VCC','power','5 V rail','Common regulated 5 V supply for the driver and LEDs.',prefix+'VCC'),
    gnd(prefix+'GND'),pin(signal,'serial',input?'Data in':'Data out',input?'First serial data input.':'Shifted serial data for the next matrix.',prefix+signal),
    pin('CS','serial','Latch','LOAD signal. The rising edge updates the selected register.',prefix+'CS',['LOAD']),
    pin('CLK','serial','Clock','Shared serial clock for the chain.',prefix+'CLK')];
}));

breakout('display_ssd1306_096',{
  name:'Joy-IT SBC-OLED01 SSD1306',header:'128 × 64 I²C OLED',summary:'Four-pin display',banks:[['top',headerRow,4]],
  intro:'With the screen facing you and the header above it, GND is first and VCC is second. Other small OLED boards can reverse these two pins.',
  description:'Check the Joy-IT SBC-OLED01 SSD1306 pin order, locate GND and VCC and identify the SCL and SDA lines on the four-pin I²C OLED display.',
  warning:'Check polarity.',safety:'Deck2000 uses 3.3 V on this breakout. '+commonBus,
  extra:info('I²C reference','Check the responding address on the actual board before configuring the display.',
    [3,'SCL','Bus clock'],[4,'SDA','Bus data'],[4,'Typical address','0x3C']),
  ports:[landmark('screen','OLED panel','128 columns and 64 rows of monochrome pixels.',17,131,246,175)]
},[gnd(),supply(),clock(),data()]);

breakout('display_st7789_130',{
  name:'ST7789 1.3″ IPS display',header:'240 × 240 SPI',summary:'ZJY-IPS130-V2.0',banks:[['top',headerRow,7]],
  intro:'ZJY-IPS130-V2.0 with seven pins above the screen. SCL and SDA carry SPI clock and data. Chip select is permanently active on this board.',
  description:'Map the ST7789 seven-pin SPI header to clock, MOSI, reset, data selection and backlight. Check the 3.3 V supply on the ZJY-IPS130-V2.0 display.',
  warning:'3.3 V only.',safety:'Keep 5 V off the panel and level-shift 5 V logic. Reserve the SPI lines for this display because it has no exposed CS pin.',
  extra:info('Display control','The controller sends commands and pixel data over the same serial line.',
    [3,'SCL','SPI SCK'],[4,'SDA','SPI MOSI'],[6,'DC low','Command'],[6,'DC high','Data']),
  ports:[landmark('screen','IPS panel','The three color bars illustrate the 240 × 240 display area.',14,92,252,263)],
  docs:[datasheet('Seven-pin IPS module','https://geeksvalley.com/wp-content/uploads/2021/07/1.3inch-IPS-Module.pdf'),
    datasheet('ZJY seven-pin display','https://www.icbanq.com/icdownload/data/ICBShop/Board/ZJY111_1.3_7P%20IPS%20TFT%20LCD%20Module.pdf')]
},[gnd(),supply(),pin('SCL','spi','Clock','SPI serial clock input.','SCL',['SCK']),
  pin('SDA','spi','Data in','Write-only SPI data input.','SDA',['MOSI']),
  pin('RES','control','Reset','Active-low display reset.','RES',['RST']),
  pin('DC','control','Data select','Low for commands and high for data.'),
  pin('BLK','control','Backlight','Backlight control. Check the driver circuit on your revision before driving this pin.')]);

breakout('electronics_ads1115',{
  name:'ADS1115 16-bit ADC',header:'Four inputs and I²C',summary:'0x48–0x4B',turn:1,banks:[['left',headerRow,10]],
  intro:'Look for VDD at the end nearest the first mounting hole. The four analog inputs follow the ALRT pin. A0 and A1 can also form a differential pair, as can A2 and A3.',
  description:'Find the ten ADS1115 breakout pins, four analog inputs and alert output. Compare the four ADDR settings and their 7-bit I²C addresses.',
  warning:'Respect the supply rails.',safety:'Keep each analog input between GND and VDD, even when the programmed measurement range is wider. Use 3.3 V for a 3.3 V bus.',
  extra:info('Address selection','ADDR selects one of four 7-bit I²C addresses. Keep the strap stable.',
    [5,'GND','0x48'],[5,'VDD','0x49'],[5,'SDA','0x4A'],[5,'SCL','0x4B']),
  ports:[landmark('converter','ADS1115','A multiplexer selects a single channel or differential pair for conversion.',110,289,68,53)],
  docs:[datasheet('TI ADS1115 datasheet','https://www.ti.com/lit/ds/symlink/ads1115.pdf')]
},[supply('VDD'),...bus(),pin('ADDR','control','Address','Select the address using the table below.'),
  pin('ALRT','output','Alert','Open-drain comparator or conversion-ready output. Leave open when unused.','ALRT',['RDY']),
  ...[0,1,2,3].map(i=>pin('A'+i,'adc','Analog '+i,'Analog input '+i+' for single-ended or differential measurement.','A'+i,['AIN'+i]))]);

breakout('electronics_as5600',{
  name:'AS5600 angle sensor',header:'12-bit I²C and OUT',summary:'V371 · address 0x36',turn:-1,
  banks:[['bottom','Power and output',3],['top','Control and I²C',4]],
  intro:'The V371 board has four pads beside DIR and three beside VCC. Center a diametrically magnetized disc over the sensor for angle measurements.',
  description:'Explore all seven AS5600 V371 pads. Check clockwise direction, the programming input, analog or PWM output and the fixed 0x36 I²C address.',
  warning:'Check link R1.',safety:'Use the 3.3 V configuration only with the appropriate 0 Ω link fitted. Verify the board revision and pull-ups before applying power.',
  extra:info('Rotation and readout','DIR sets the direction in which the angle increases.',
    [4,'GND','Clockwise'],[4,'Supply high','Counterclockwise'],[2,'OUT','Analog or PWM'],[6,'I²C','0x36']),
  ports:[landmark('sensor','AS5600','Align the magnet axis with the center of the package.',108,193,64,54),
    landmark('link','R1','Check the fitted zero-ohm link for 3.3 V operation.',45,246,44,21)],
  docs:[datasheet('AS5600 datasheet','https://cdn.sparkfun.com/assets/f/a/b/b/a/AS5600_Datasheet.pdf')]
},[supply(),pin('OUT','output','Angle','Configurable analog voltage or PWM output.','OUT',['PWM']),gnd(),
  pin('DIR','control','Direction','Selects the positive direction of rotation.'),clock(),data(),
  pin('GPO','control','Program','Board label for the PGO programming pin. Leave open for read-only use.','GPO',['PGO'])]);

breakout('electronics_bh1750_gy302',{
  name:'GY-302 BH1750',header:'I²C light sensor',summary:'0x23 or 0x5C',banks:[['left',headerRow,5]],
  intro:'The square VCC pad starts the five-pin row. ADDR is at the other end. Keep the central optical window clear of shadows.',
  description:'Identify all five GY-302 BH1750 light sensor contacts, the square VCC pad and the ADDR setting for I²C addresses 0x23 and 0x5C.',
  warning:'Use 3.3 V here.',safety:commonBus+' Keep ADDR within the sensor logic supply.',
  extra:info('Address selection','Two sensors can share one bus with opposite address levels.',
    [5,'Low','0x23'],[5,'High','0x5C']),
  ports:[landmark('window','Light sensor','Light reaches the BH1750 through this window.',138,201,47,38)],
  docs:[datasheet('ROHM BH1750FVI datasheet','https://s3.amazonaws.com/snapeda/datasheet/BH1750FVI_ROHM_Semiconductor.pdf')]
},[supply(),...bus(),pin('ADDR','control','Address','Logic level selects the address. Check the default pull-down on your board.')]);

breakout('electronics_bmp180_gy68',{
  name:'GY-68 BMP180',header:'I²C pressure sensor',summary:'Address 0x77',banks:[['top',headerRow,5]],
  intro:'The metal pressure sensor sits opposite the five-pin header. VCC and 3.3 are separate supply points at the two ends of the row.',
  description:'Distinguish VCC from the direct 3.3 V pad on the GY-68 BMP180 breakout. Locate the I²C contacts, ground and pressure vent.',
  warning:'Use one supply input.',safety:'Only use the 3.3 pad for power if your board supports direct 3.3 V input. Leave VCC open in that configuration. Never apply 5 V to the sensor rail or data pins.',
  extra:info('Supply options','Check the regulator circuit against your revision.',
    [1,'VCC input','Through regulator'],[5,'Direct input','3.3 V only'],[4,'I²C','0x77']),
  ports:[landmark('vent','Pressure vent','Leave the opening clear of glue, dust and enclosure walls.',104,287,70,72)],
  docs:[datasheet('Bosch BMP180 datasheet','https://cdn-shop.adafruit.com/datasheets/BST-BMP180-DS000-09.pdf')]
},[supply('VCC','Regulator','Input to the onboard regulator on this version.'),...bus(),
  supply('3.3','Direct rail','Sensor-side rail. Verify support for direct power on the fitted board.')]);

breakout('electronics_gy271_qmc5883l',{
  name:'GY-271 QMC5883L',header:'I²C compass',summary:'HW-246 · 0x0D',banks:[['left',headerRow,5]],
  intro:'This five-pad GY-271 uses the QMC5883L. Check the chip identity before choosing a driver. The printed arrows show the measurement axes.',
  description:'Locate VCC, GND, SCL, SDA and DRDY on the GY-271 QMC5883L compass. Check its 0x0D address and the orientation of the sensor axes.',
  warning:'Check the chip.',safety:'Use 3.3 V for this reference. '+commonBus,
  extra:info('Compass signals','Keep magnets, steel and motor currents away from the sensor.',
    [4,'7-bit address','0x0D'],[5,'DRDY','New data available']),
  ports:[landmark('sensor','QMC5883L','Three-axis magnetic field sensor.',149,217,64,62),
    landmark('axes','Axis marks','Use the PCB marks to relate the readings to the installed orientation.',209,165,49,46)],
  docs:[datasheet('QST QMC5883L datasheet','https://www.qstcorp.com/upload/pdf/202512/13-52-04%20QMC5883L%20Datasheet%20Rev.%20B.pdf')]
},[supply(),...bus(),pin('DRDY','output','Data ready','Optional data-ready signal. Leave open when polling the status register.')]);

function shunt(positive,terminal) {
  const name=positive?'VIN+':'VIN−';
  return pin(name,'sense',positive?'Source':'Load',
    (positive?'Supply side':'Load side')+' of the current-sense resistor. The matching pad and screw terminal share this connection.',
    (terminal?'':'pad ')+name);
}
breakout('electronics_ina219',{
  name:'Adafruit 904 INA219',header:'I²C current sensor',summary:'0.1 Ω shunt · 0x40',
  banks:[['bottom','Solder row',6],['top','Screw terminal',2]],
  intro:'This Adafruit #904 revision has two STEMMA QT sockets on the same I²C bus. VIN− and VIN+ appear at the screw terminals and on the six-pad solder row.',
  description:'Identify the shunt terminals, solder pads and both STEMMA QT sockets on Adafruit #904. Match INA219 I²C signals to cable colors and check VIN polarity.',
  connectors:ina219Sockets,
  warning:'VIN− is the load side.',safety:'Both shunt terminals belong in the positive lead. Grounding VIN− can short the supply. Keep the monitored voltage off VCC and GPIO and verify shunt current limits.',
  extra:info('Shared connections','Each terminal and its corresponding pad are electrically common.',
    [7,'VIN−','Pad 5 · load'],[8,'VIN+','Pad 6 · source'],[4,'Default I²C','0x40']),
  ports:[landmark('shunt','R100 shunt','The voltage drop across this 0.1 Ω resistor gives the current.',95,162,90,39),
    ...ina219Sockets.map(({port,name},i)=>landmark(port,name,'Alternate connector for VCC, GND, SDA and SCL.',i?236:8,188,36,64))],
  docs:[datasheet('Adafruit INA219 pinouts','https://learn.adafruit.com/adafruit-ina219-current-sensor-breakout/pinouts'),
    datasheet('Adafruit STEMMA QT cable colors and pin order','https://learn.adafruit.com/introducing-adafruit-stemma-qt/technical-specs')]
},[supply('VCC','Logic in','Supply for the INA219 and I²C pull-ups. Match the controller logic.'),...bus(),
  shunt(false,false),shunt(true,false),shunt(false,true),shunt(true,true)]);

breakout('electronics_l76k_gnss',{
  name:'L76K GNSS receiver',header:'3.3 V UART',summary:'NMEA · 9600 baud',face:'ANTENNA SIDE',banks:[['bottom','UART pads',4]],
  intro:'The ceramic antenna faces you. Locate the four solder pads below it, starting at the square VCC pad. This reference covers the UART pads only. The rear accessory socket is a separate connector.',
  description:'Find VCC, ground, TX and RX on the four-pad L76K GNSS breakout. Check the antenna-side orientation and 3.3 V UART signal directions.',
  warning:'3.3 V only.',safety:'Provide a regulated 3.3 V supply with at least 100 mA capacity for the receiver plus headroom for the board. Keep 5 V off RX.',
  extra:info('Serial direction','Directions are relative to the receiver. The reference firmware sends NMEA sentences at 9600 baud.',
    [3,'TX','NMEA output'],[4,'RX','Command input']),
  ports:[landmark('patch','GNSS patch antenna','Face the ceramic patch toward open sky.',55,119,166,156),
    landmark('fix','FIX indicator','Receiver status indicator beside the antenna.',20,233,26,18)]
},[supply(),gnd(),pin('TX','uart','Transmit','Serial output from the GNSS receiver.','TX',['NMEA']),
  pin('RX','uart','Receive','3.3 V serial input to the receiver.')]);

breakout('electronics_mpu6050_gy521_compact',{
  name:'GY-521 MPU6050',header:'I²C IMU',summary:'0x68 or 0x69',turn:-1,banks:[['left',headerRow,8]],
  intro:'The compact GY-521 has eight pads on one edge. SDA and SCL serve the controller. XDA and XCL lead to the auxiliary sensor bus.',
  description:'Explore the compact GY-521 MPU6050 pinout with eight pads. Compare the main and auxiliary I²C signals, AD0 address selection and interrupt output.',
  warning:'Check the carrier regulator.',safety:'Verify the VCC input rating and the pull-up voltage on the actual board. Keep data lines at 3.3 V and never apply 5 V directly to the MPU6050.',
  extra:info('Bus and address selection','AD0 selects the last bit of the 7-bit device address.',
    [7,'Low','0x68'],[7,'High','0x69'],[4,'SDA','Main bus'],[5,'XDA','Auxiliary bus']),
  ports:[landmark('imu','MPU6050','Three-axis accelerometer and three-axis gyroscope.',110,185,69,69),
    landmark('axes','Axis marks','Use the arrows to match readings to the sensor orientation.',105,310,95,54)],
  docs:[datasheet('MPU6050 product specification','https://cdn.sparkfun.com/assets/a/4/6/8/e/MPU_6050.pdf'),
    datasheet('MPU6050 signal functions','https://learn.adafruit.com/mpu6050-6-dof-accelerometer-and-gyro/pinouts')]
},[supply('VCC','Supply in','Input to the carrier regulator on this version.'),...bus(),
  pin('XDA','aux','Aux data','Auxiliary I²C data for a secondary sensor.'),
  pin('XCL','aux','Aux clock','Auxiliary I²C clock for a secondary sensor.'),
  pin('AD0','control','Address','Selects the I²C address. The last character is zero.'),
  pin('INT','output','Interrupt','Configurable event output. Leave open if unused.')]);

breakout('electronics_rain_sensor_yl83',{
  name:'YL-83 rain sensor',header:'MH-RD and LM393',summary:'Analog and threshold outputs',
  banks:[['top','Controller',4],['bottom','Plate connector',2]],
  intro:'The four-pin header belongs to the controller side of the comparator board. The two contacts at the other end serve the separate MH-RD sensing plate.',
  description:'Compare AO and DO on the YL-83 rain sensor module. Locate the four controller pins, the two MH-RD plate contacts and the threshold trimmer.',
  warning:'Keep the electronics dry.',safety:'Only expose the plate to water. Use a 3.3 V rated board on a 3.3 V supply for 3.3 V inputs. The outputs can follow the supply voltage.',
  extra:info('Sensor outputs','The trimmer adjusts the digital threshold. AO measures the changing plate signal.',
    [1,'Wetter plate','Lower voltage'],[2,'Wet threshold reached','Low']),
  ports:[landmark('threshold','Threshold trimmer','Sets the comparison level for DO.',102,242,76,74),
    landmark('comparator','LM393','Compares the plate signal with the trimmer setting.',110,175,60,55)],
  docs:[datasheet('LM393 comparator','https://www.ti.com/lit/ds/symlink/lm393.pdf')]
},[pin('AO','analog','Analog out','Plate voltage for an ADC input.'),
  pin('DO','output','Digital out','Active-low threshold indication.'),gnd(),supply(),
  pin('−','probe','Plate −','Negative side of the sensing plate connector.','−',['Plate−']),
  pin('+','probe','Plate +','Positive side of the sensing plate connector.','+',['Plate+'])]);

breakout('electronics_vl53l0x',{
  name:'VL53L0X V2',header:'I²C distance sensor',summary:'Default address 0x29',banks:[['bottom',headerRow,6]],
  intro:'The two optical windows face you and VIN starts the six-pad row beneath them. GPIO1 is an interrupt output. XSHUT controls shutdown.',
  description:'Check the six VL53L0X V2 carrier pads, default I²C address, open-drain GPIO1 interrupt and active-low XSHUT input on the distance sensor.',
  warning:'Check the I/O levels.',safety:'Use a carrier rated for 3.3 V power and I²C. Verify XSHUT pull-ups. Pull low or release to high impedance and avoid driving the line high.',
  extra:info('Shutdown and restart','A reset restores the default address. Keep the optical windows unobstructed.',
    [6,'Low','Shutdown'],[6,'Released with pull-up','Boot'],[4,'After reset','0x29']),
  ports:[landmark('optics','Optical windows','Emitter and receiver for time-of-flight distance measurement.',101,177,78,40)]
},[supply('VIN'),...bus(),pin('GPIO1','output','Interrupt','Open-drain interrupt output. Leave open when unused.'),
  pin('XSHUT','control','Shutdown','Active-low hardware shutdown input.')]);

const driveInput=(name,channel,alias)=>pin(name,'input','Control '+channel,
  'Direction input for bridge '+channel+'. The two inputs together set its motor state.',name,alias?[alias]:[]);
const driveOutput=(name,channel,alias)=>pin(name,'motor','Motor '+channel,
  'Switched motor lead for bridge '+channel+'. Polarity changes with the direction inputs.',name,alias?[alias]:[]);
const motorSafety='Check each motor’s stall current and the board’s thermal limits. Keep motor outputs off GPIO.';
breakout('electronics_drv8833',{
  name:'DRV8833 dual motor driver',header:'Two H-bridges',summary:'EEP and ULT breakout',
  banks:[['left','Outputs and status',6],['right','Inputs and power',6]],
  intro:'The two six-pad rows face each other. EEP and ULT are abbreviated labels for the sleep input and fault output. VCC supplies the motor bridges on this breakout.',
  description:'Map both DRV8833 six-pin rows. Identify EEP, ULT, the input pairs, motor outputs and motor supply on this dual H-bridge breakout.',
  warning:'Motor supply.',safety:'Use a separate current-limited supply within 2.7–10.8 V. '+motorSafety,
  extra:info('Bridge assignments','Both motors share the supply and sleep control.',
    [1,'EEP low','Sleep'],[12,'IN1 / IN2','OUT1 / OUT2'],[8,'IN3 / IN4','OUT3 / OUT4'],[6,'ULT low','Fault']),
  ports:[landmark('driver','DRV8833','Dual H-bridge IC with thermal and overcurrent protection.',102,156,76,111)],
  docs:[datasheet('TI DRV8833 datasheet','https://www.ti.com/lit/ds/symlink/drv8833.pdf')]
},[pin('EEP','control','Sleep','Active-low nSLEEP input. Check the onboard pull-up.','EEP',['nSLEEP']),
  ...[1,2,3,4].map(i=>driveOutput('OUT'+i,i<3?'A':'B')),
  pin('ULT','output','Fault','Active-low open-drain nFAULT output.','ULT',['nFAULT']),
  driveInput('IN4','B'),driveInput('IN3','B'),gnd(),supply('VCC','Motor rail','Motor supply, also called VM on the chip.'),
  driveInput('IN2','A'),driveInput('IN1','A')]);

breakout('electronics_l9110s',{
  name:'L9110S dual motor driver',header:'Inputs and terminals',summary:'Two motor channels',
  banks:[['top','Control header',6],['bottom','Motor terminals',4]],
  intro:'The six header pins sit opposite two screw blocks. With the wire openings facing you, block A is on the left and B is on the right. A1–B2 identify the four terminals in this diagram.',
  description:'Explore the six L9110S control and supply pins plus four motor terminals. Match the A and B input pairs to their respective screw blocks.',
  warning:'Verify the chip markings.',safety:'L9110S variants have different voltage and current limits. Use a current-limited supply only after verifying the exact IC and motor load. '+motorSafety,
  extra:info('Channel mapping','The screw terminals switch polarity when motor direction changes.',
    [1,'A-1B and A-1A','Left block A'],[5,'B-1B and B-1A','Right block B']),
  ports:['A','B'].map((ch,i)=>landmark('driver-'+ch.toLowerCase(),'Driver '+ch,'H-bridge for motor '+ch+'.',31+i*150,195,68,60)),
  docs:[datasheet('UMW L9110S ratings','https://www.umw-ic.com/static/pdf/687c9503079cc3e6e3b6dccacc2c7d0e.pdf')]
},[driveInput('A-1B','A'),driveInput('A-1A','A'),supply('VCC','Supply in','Common supply for the two drivers.'),gnd(),
  driveInput('B-1B','B'),driveInput('B-1A','B'),...['A1','A2','B1','B2'].map(n=>driveOutput(n,n[0]))]);

breakout('electronics_tb6612fng',{
  name:'SparkFun TB6612FNG',header:'ROB-14451 v11',summary:'Separate VM and VCC rails',
  banks:[['left','Power and motors',8],['right','Logic inputs',8]],
  intro:'On the SparkFun v11 board, VM starts the power row and PWMA starts the control row. BO2 precedes BO1. Each of the three GND contacts is shown separately.',
  description:'Find all 16 SparkFun ROB-14451 TB6612FNG contacts. Distinguish VM from VCC, locate STBY and compare PWM and direction inputs with both motor outputs.',
  warning:'Separate rails.',safety:'Match VCC to the controller logic. Keep VM within the motor and driver ratings, including braking transients. '+motorSafety,
  extra:info('Motor control','STBY affects both H-bridges. AI and BI are also written as AIN and BIN.',
    [12,'STBY low','Both in standby'],[9,'PWMA + AIN1/2','AO1 / AO2'],[15,'PWMB + BIN1/2','BO1 / BO2']),
  ports:[landmark('driver','TB6612FNG','The package dot marks IC pin 1. Diagram numbers refer to the breakout.',102,185,76,103)],
  docs:[datasheet('Toshiba TB6612FNG datasheet','https://toshiba.semicon-storage.com/info/TB6612FNG_datasheet_en_20141001.pdf?did=10660&prodName=TB6612FNG')]
},[supply('VM','Motor rail','Motor power supply input.'),supply('VCC','Logic rail','Logic supply input.'),gnd('PGND'),
  ...['AO1','AO2','BO2','BO1'].map(n=>driveOutput(n,n[0],n.replace('O','0'))),gnd('GND2'),
  pin('PWMA','pwm','Speed A','Pulse-width input for bridge A.'),driveInput('AIN2','A','AI2'),driveInput('AIN1','A','AI1'),
  pin('STBY','control','Standby','Hold high to enable the bridges. Low places both in standby.'),
  driveInput('BIN1','B','BI1'),driveInput('BIN2','B','BI2'),pin('PWMB','pwm','Speed B','Pulse-width input for bridge B.'),gnd()]);

breakout('electronics_ams1117',{
  name:'AMS1117 linear regulator',header:'VIN, OUT and GND',face:'LED SIDE',
  summary:'Fixed output · 3.3 V shown',banks:[['bottom',headerRow,3]],
  intro:'Hold the module with the LED at the upper right and pins down. VIN is on the left. The chip is on the reverse, where the order reads GND, OUT, VIN.',
  description:'Identify VIN, OUT and GND on the three-pin AMS1117 regulator. Check which face is shown and match the fixed output to the load.',
  warning:'Confirm the fixed voltage.',safety:'Check the marking and measure OUT relative to GND under a test load. Verify input headroom, output capacitor stability and temperature for the exact part. Keep OUT separate from other supplies.',
  extra:info('Fixed versions','Each module has one output voltage. The markings on a bare IC use a different numbering scheme.',
    [1,'Input','Above OUT by at least the required dropout voltage'],
    [2,'Fixed output','1.2, 1.5, 1.8, 2.5, 3.3 or 5 V, depending on the fitted part'],
    [3,'Reference','Common return for input and load']),
  ports:[landmark('indicator','D1 indicator','The LED helps identify the labeled face. It cannot confirm voltage.',135,55,74,46)],
  docs:[datasheet('UMW AMS1117 fixed versions','https://www.umw-ic.com/static/pdf/e17b734198d06409a6f962304ffa85b8.pdf'),
    datasheet('TI LM1117 comparison','https://www.ti.com/lit/ds/symlink/lm1117.pdf')]
},[supply('VIN','DC input','Positive supply. Verify its range against the installed chip and capacitors.'),
  pin('OUT','output','Regulated output','One fixed voltage per board. The SOT-223 metal tab is also connected to the output.'),gnd()]);

breakout('electronics_d24v50f5',{
  name:'Pololu 2851 D24V50F5',header:'Fixed 5 V buck',summary:'Two common ground pads',banks:[['bottom',headerRow,5]],
  intro:'The five pads run from EN beside the mounting hole to VOUT at the opposite end. The adjacent ground pads are internally connected.',
  description:'Check EN, VIN, both GND contacts and VOUT on the Pololu 2851 D24V50F5 fixed 5 V regulator. Compare enable and shutdown states.',
  warning:'Check VIN first.',safety:'The specified input is 6–38 V subject to dropout. Allow headroom for transients. Current capability depends on cooling and input voltage. Verify 5 V before connecting a load.',
  extra:info('Enable states','EN is pulled up on the board. Leave it open for normal operation.',
    [1,'Open','Enabled'],[1,'Low','Shutdown'],[5,'Enabled','5 V output']),
  ports:[landmark('inductor','Inductor','Energy storage for the step-down stage.',47,103,75,68)]
},[pin('EN','control','Enable','Pulled up to the protected input rail. Check voltage compatibility before using external control.'),
  supply('VIN','DC input','Positive input for the step-down stage.'),gnd('GND in'),gnd('GND out'),
  pin('VOUT','output','5 V out','Regulated 5 V relative to either ground pad.')]);

function converter(boost) {
  const name=boost?'MT3608':'LM2596S',input=boost?'VIN':'IN',side=boost?'right':'left';
  breakout(boost?'electronics_mt3608':'electronics_lm2596',{
    name,header:boost?'Adjustable boost':'Adjustable buck',summary:boost?'Step-up converter':'Step-down converter',
    banks:[[side,'Input',2],[boost?'left':'right','Output',2]],
    intro:'With the trimmer above the inductor, the input is on the '+side+'. Positive pads are above the negative returns. Check the printed polarity on your board.',
    description:'Locate the four '+name+' '+(boost?'boost':'buck')+' converter pads. Check '+input+' and OUT polarity, identify the trimmer and verify the adjusted output.',
    warning:'Adjust before use.',safety:'Keep the load disconnected while checking the output with a meter. Confirm input range, polarity and current limits for the exact module. '+(boost?
      'Use an input below the target voltage. Input current can exceed output current.':'Allow input headroom above the target voltage. The initial output can be close to VIN.'),
    extra:info('Voltage checks','Check each pair at the board. Both negative pads share a common return on this design.',
      [1,input+'+ to '+input+'−','Source voltage'],[3,'OUT+ to OUT−',boost?'Raised voltage':'Reduced voltage']),
    ports:[landmark('adjust','Voltage trimmer','Adjustable output setting. Confirm the result with a meter.',89,147,104,39),
      landmark('coil','Inductor','Magnetic energy storage for the switching converter.',114,200,74,75)],
    docs:[boost?datasheet('MT3608 converter datasheet','https://www.olimex.com/Products/Breadboarding/BB-PWR-3608/resources/MT3608.pdf'):
      datasheet('TI LM2596 regulator','https://www.ti.com/product/LM2596')]
  },[pin(input+'+','power','Input +','Positive DC input. Verify the source polarity.','IN+'),
    pin(input+'−','ground','Input −','Negative input return.','IN−'),
    pin('OUT+','output','Output +','Adjusted positive supply for the load.'),
    pin('OUT−','ground','Output −','Negative output return.')]);
}
converter(false);
converter(true);

breakout('electronics_tp4056_usb_c',{
  name:'TP4056 USB-C charger',header:'1S · six pads',summary:'Check protection circuitry',
  banks:[['top','Charge input',2],['bottom','Pack and load',4]],
  intro:'USB-C sits between the two input pads. At the opposite end, B− and B+ are the inner pair. The two outer pads are the load outputs on this protected variant.',
  description:'Identify the six pads on the protected TP4056 USB-C charger. Distinguish IN, B and OUT polarity and the separate battery and load returns.',
  warning:'Reference only.',safety:'Never bridge B− and OUT−. Verify the protection circuit and charging limits for the exact board and manufacturer-approved protected pack. Do not use loose cells. Disconnect the entire load during charging. This module has no load sharing.',
  extra:info('Terminal pairs','Check all three pairs separately. OUT is at pack voltage and does not provide regulated USB power.',
    [1,'IN− and IN+','Input'],[4,'B− and B+','Pack'],[3,'OUT− and OUT+','Load']),
  ports:[landmark('usb-c','USB-C','5 V charger input. Avoid a second simultaneous input.',112,48,56,36),
    landmark('charger','TP4056','Charge controller. Separate components are required for battery protection.',99,145,82,63)],
  docs:[datasheet('TP4056 protected module terminals','https://mantech.co.za/datasheets/products/tp4056-200901a.pdf'),
    datasheet('CPSC guidance on loose lithium-ion cells','https://www.cpsc.gov/Newsroom/News-Releases/2021/CPSC-Issues-Consumer-Safety-Warning-Serious-Injury-or-Death-Can-Occur-if-Lithium-Ion-Battery-Cells-Are-Separated-from-Battery-Packs-and-Used-to-Power-Devices')]
},[pin('IN−','power','Input −','Charger input return beside the USB-C socket.'),
  pin('IN+','power','Input +','5 V charging input on the reference module.'),
  pin('OUT−','output','Load −','Protected load return. Joining this to B− can bypass protection.'),
  pin('B−','battery','Pack −','Negative terminal of the approved pack. Keep separate from OUT−.'),
  pin('B+','battery','Pack +','Positive terminal of the approved pack.'),
  pin('OUT+','output','Load +','Load supply at pack voltage on this version.')]);

module.exports=modules;
