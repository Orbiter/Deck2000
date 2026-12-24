'use strict';

// A sheet shows one pair of components. Named endpoints refer to physical
// contacts in wiring-art.js, using the same controller profile as the tables.
const WiringDiagrams = (() => {
  const {module:part,accessory:aux,controller,esc}=WiringArt;
  const colors={v:'#db323e',g:'#273245',s:'#008764',c:'#2261da',a:'#df6900',b:'#8043bd',
    yellow:'#e5af00',white:'#ffffff',brown:'#81422b',cable:'#576579'};
  function build(id,h,device,plan) {
    if(plan.reason) return [];
    const key=id.replace(/^(electronics|display)_/,'');
    const pages=[], host=controller(h);
    const link=(a,b,color='s',component)=>({a,b,color,component});
    const v=(a,b)=>link(a,b,'v'), g=(a,b)=>link(a,b,'g'), cable=(a,b)=>link(a,b,'cable');
    const pair=(pos,neg)=>[v('+',pos),g('−',neg)];
    const supply=name=>aux('power',name);
    const board=(k=key,n=device.name)=>part(k,n);
    const usb=(name='5 V USB')=>aux('usb',name);
    function sheet(label,left,right,wires,note) {
      if (left===host && plan.channels && wires.some(w=>w.a===plan.channels[0])) {
        const converter=aux('level','BSS138 converter');
        const signals=plan.channels.map(pin=>wires.find(w=>w.a===pin));
        directSheet('Power / ground',host,right,wires.filter(w=>!signals.includes(w)),note);
        directSheet('Converter power',host,converter,[v(h.five,'HV'),v(h.v,'LV'),g(h.g,'GND')],
          'Use USB power. Limit the total 3V3 load to 50 mA. Join all grounds.');
        directSheet('5 V signals',host,converter,signals.map((w,i)=>link(w.a,'HV'+(i+1),w.color)),
          'Connect the Nano signals to the HV side only. Leave channels 3 and 4 open.');
        directSheet(label+' · 3.3 V',converter,right,signals.map((w,i)=>link('LV'+(i+1),w.b,w.color)),
          'Connect the device signals to the LV side. Keep the power and ground wires in place.');
        return;
      }
      directSheet(label,left,right,wires,note);
    }
    function directSheet(label,left,right,wires,note) {
      const paths=wires.map(({a,b,color,component})=>{
        if(!left.pins[a] || !right.pins[b] || !colors[color])
          throw Error(`${id} / ${h.name} / ${label}: ${left.name} ${a} → ${right.name} ${b}`);
        return {from:left.pins[a],to:right.pins[b],color,component};
      });
      pages.push({label,left,right,paths,note});
    }
    const i2c=(p='VCC')=>[v(h.v,p),g(h.g,'GND'),link(h.scl,'SCL','c'),link(h.sda,'SDA')];
    const servo=()=>aux('servo','SG90');
    const buffer=()=>aux('buffer','74AHCT125');
    const powerUSB=source=>sheet('USB power',host,source,[cable('usb','usb')],'One power source only. Verify the cable and 5 V output under load.');
    function bufferPower(all=false){
      sheet('Buffer power',supply('5 V DC'),buffer(),[v('+',14),g('−',7),g('−',1),
        ...(all?[4,10,13].map(pin=>g('−',pin)):[])],
        'Join all grounds. Fit 100 nF between pins 14 and 7. Pin 1 is beside the dot.');
      if(!all)sheet('Unused gates',supply('5 V DC'),buffer(),
        [v('+',4),g('−',5),g('−',9),v('+',10),g('−',12),v('+',13)],
        'Disable the three unused gates. Leave outputs 6, 8 and 11 open.');
    }
    if(key.startsWith('fan_')){
      const fan=aux('fan','Fan · '+key.split('_').slice(1).map(Number).join('×'));
      sheet('Fan power',supply('Rated DC'),fan,pair('+','−'),'For fixed speed stop here. Pin numbers refer to a standard 4-wire PC fan.');
      sheet('Optional PWM',host,buffer(),[link(h.a,2),g(h.g,7)],'Compatible fans only. Fit 10 kΩ from pin 2 to GND. Join fan and buffer grounds.');
      bufferPower();
      sheet('Fan signal',buffer(),fan,[link(3,'PWM')],'25 kHz PWM. Leave the tachometer disconnected.');
    } else if(key.startsWith('ws2812b_')){
      const matrix=board('matrix');
      sheet('Panel power',supply('Fused 5 V'),matrix,pair('+5V','−'),'Fuse each feed. Check connector current limits. Fit 1000 µF across the input, stripe to ground.');
      sheet('Data input',host,buffer(),[link(h.pi?'GPIO10 · pin 19':h.a,2),g(h.g,7)],
        'Add a 10 kΩ pull-down from pin 2 to ground. Use the same 5 V supply as the panel.');
      bufferPower();
      sheet('Panel data',buffer(),matrix,[link(3,'DIN','s','330 Ω'),g(7,'GND')],
        'Fit the resistor near DIN. Follow the input arrow on the panel. Leave DOUT open.');
    } else if(key.startsWith('18650_')){
      powerUSB(aux('battery',device.name));
    } else if(key.startsWith('raspberry_pi_touch_')){
      sheet('Display',host,board('touch'),[v(h.five,'5V'),g(h.g,'GND'),cable('display','DSI')],
        'Fit the J1 plug across pins 2, 4 and 6. Pin 4 stays empty. '+(h.display==='CAM/DISP1'?'15-to-22':'15-to-15')+' pin ribbon.');
    } else switch(key) {
    case 'hw069_tm1637':{
      const display=board();
      if(h.nano){
        sheet('TM1637',host,display,[link(h.a,'CLK','c'),link(h.b,'DIO'),v(h.five,'VCC'),g(h.g,'GND')],
          'Classic 5 V Nano only. Back view. CLK is the clock and DIO carries data in both directions.');
      }else{
        const converter=aux('level','BSS138 converter'),dc=supply('5 V DC');
        sheet('Display power',dc,display,pair('VCC','GND'),'Keep 5 V signals off GPIO. A bidirectional converter is required.');
        sheet('Converter power',dc,converter,pair('HV','GND'),'Use the same 5 V supply. Join all grounds. Use a converter with pull-ups on both sides.');
        sheet('3.3 V signals',host,converter,[v(h.v,'LV'),g(h.g,'GND'),link(h.a,'LV1','c'),link(h.b,'LV2')],
          'Verify 3.3 V at LV1 and LV2 before attaching GPIO. Leave channels 3 and 4 unused.');
        sheet('5 V signals',converter,display,[link('HV1','CLK','c'),link('HV2','DIO')],
          'Back view. Clock uses channel 1. Bidirectional data uses channel 2.');
      }
      break;
    }
    case 'mp3_tf_16p':case 'hw104_pam8403':{
      const player=board('mp3_tf_16p','MP3-TF-16P');
      sheet('Player power',supply('4.2 V DC'),player,pair(1,7),
        'Use a separate regulated supply. Allow for playback peaks above the 20 mA standby draw.');
      sheet('UART',host,player,[link(h.tx,2),link(h.rx,3,'c'),g(h.g,7)],
        'Cross TX and RX at 3.3 V. Join the controller ground to the player supply negative.');
      if (key==='mp3_tf_16p') {
        sheet('Speaker',aux('speaker','Mono · 4 Ω · 3 W'),player,[link('A',6,'a'),link('B',8,'b')],
          'Use the two speaker pads flanking GND. Keep both speaker wires off ground.');
        break;
      }
      const amp=board();
      sheet('Amplifier power',amp,supply('5 V · 2 A'),[v('5V+','+'),g('5V−','−')],
        'Use a separate regulated 5 V supply. Check polarity before connecting power.');
      sheet('Stereo input',amp,player,[link('R',4,'a'),g('G',7),link('L',5,'c')],
        'Use the stereo DAC outputs and common ground. Leave SPK1 and SPK2 open.');
      for (const side of ['Left','Right']) {
        sheet(side+' speaker',aux('stereo-speaker',side+' · 4 Ω · 3 W'),amp,
          [link('+',side[0]+'+','a'),link('−',side[0]+'−','b')],
          'Each speaker needs its own pair. Never join the negatives or ground a speaker wire.');
      }
      break;
    }
    case 'mpu6050_gy521_compact':case 'hc_sr04':{
      const imu=key!=='hc_sr04', sensor=board(), divider=aux('divider','ECHO divider');
      if (h.nano && !imu) {
        sheet('Pulse · 5 V',host,sensor,[v(h.five,'VCC'),g(h.g,'GND'),link(h.a,'TRIG'),link(h.b,'ECHO','c')],
          'Classic 5 V Nano only. Configure D9 as the trigger output and D10 as the echo input.');
        break;
      }
      sheet(imu?'I²C':'Trigger',host,sensor,[
        ...(h.five?[v(h.five,'VCC')]:[]),g(h.g,'GND'),
        ...(imu?[link(h.scl,'SCL','c'),link(h.sda,'SDA')]:[link(h.a,'TRIG')])],
        imu?'Regulated GY-521 only. Check for 3.3 V on SDA and SCL. AD0 to ground selects 0x68.':
          'Keep ECHO off the GPIO until the voltage divider is fitted.');
      if(!h.five)sheet('Sensor power',supply('5 V DC'),sensor,pair('VCC','GND'),'The sensor and controller must share ground. Keep 5 V off the data pins.');
      if(!imu){
        sheet('Divider',divider,sensor,[link('ECHO','ECHO','a'),g('GND','GND')],'Use 1% resistors. The junction between them is the only signal point for the input.');
        sheet('Echo input',host,divider,[link(h.b,'tap','b')],'Connect the input to the junction. The two resistor ends stay wired as shown before.');
      }
      break;
    }
    case 'hc_sr501':{
      const pir=board();
      sheet('Motion input',host,pir,[...(h.five?[v(h.five,'VCC')]:[]),link(h.a,'OUT'),g(h.g,'GND')],
        h.five?'Supply VCC with 5 V. OUT rises to 3.3 V on motion. Allow 60 seconds to stabilize.':
          'OUT rises to 3.3 V on motion. Use the external 5 V supply shown next for VCC.');
      if(!h.five) sheet('Sensor power',supply('5 V DC'),pir,pair('VCC','GND'),
        'Share ground with the controller. Connect +5 V only to PIR VCC. Allow 60 seconds to stabilize.');
      break;
    }
    case 'sound_lm393':
      sheet('Sound threshold',host,board(),[link(h.a,'OUT'),g(h.g,'GND'),v(h.nano?h.five:h.v,'VCC')],
        'Use '+(h.nano?'5':'3.3')+' V on VCC. OUT falls LOW when the trigger LED lights. Adjust the blue trimmer.');
      break;
    case 'grove_piezo_vibration':
      sheet('Digital input',host,board(),[link(h.a,'OUT','yellow'),v(h.nano?h.five:h.v,'VCC'),g(h.g,'GND')],
        'Use '+(h.nano?'5':'3.3')+' V at J2. Leave white NC open. Plug the film into J1 and keep the tip free.');
      break;
    case 'as5600':
      sheet('I²C · 0x36',host,board(),[...i2c(),g(h.g,'DIR')],
        'Use 3.3 V with R1 fitted. Ground DIR for clockwise increase. Center a diametric magnet over the chip.');
      break;
    case 'ads1115':{
      const adc=board();
      sheet('I²C · 0x48',host,adc,i2c('VDD'),
        'Use 3.3 V. Connect ADDR to GND before power-up. Leave ALRT and A1–A3 open.');
      sheet('Test A0',aux('adc-divider','Test divider'),adc,
        [v('high','VDD'),g('low','GND'),g('addr','ADDR'),link('mid','A0')],
        'Keep the I²C wiring in place. Two equal resistors give about 1.65 V on A0.');
      break;
    }
    case 'gy271_qmc5883l':
      sheet('I²C · 0x0D',host,board(),i2c(),'Use 3.3 V. Leave DRDY open. Keep the module away from magnets and steel.');
      break;
    case 'bmp180_gy68':
      sheet('I²C · 0x77',host,board(),i2c('3.3'),'Regulated 3.3 V to the 3.3 pad only. Leave VCC open on this GY-68 revision.');
      break;
    case 'bh1750_gy302':
      sheet('I²C · 0x23',host,board(),i2c(),'Use 3.3 V. Leave ADDR open for 0x23. Keep the light sensor facing outward.');
      break;
    case 'max7219_8x8':{
      const matrix=board(), dc=supply('External 5 V');
      sheet('Matrix power',dc,matrix,pair('VCC','GND'),
        'Use the DIN end. Allow 500 mA for one module. Leave the output row open.');
      if (h.nano) {
        sheet('5 V signals',host,matrix,[link(h.a,'DIN'),link(h.b,'CS','a'),link(h.c,'CLK','c'),g(h.g,'GND')],
          'Classic Nano only. Add a 10 kΩ pull-down on each signal. Share ground with the supply.');
      } else {
        const level=buffer();
        sheet('Buffer power',dc,level,[v('+',14),g('−',7),g('−',1),g('−',4),g('−',10)],
          'Fit 100 nF across 14 and 7. Ground pins 1, 4 and 10 to enable three channels.');
        sheet('Unused gate',dc,level,[v('+',13),g('−',12)],
          'Disable the fourth gate. Leave output 11 disconnected.');
        sheet('3.3 V signals',host,level,[link(h.a,2),link(h.b,5,'a'),link(h.c,9,'c'),g(h.g,7)],
          'Fit a separate 10 kΩ pull-down from each input (2, 5, 9) to ground.');
        sheet('5 V signals',level,matrix,[link(3,'DIN'),link(6,'CS','a'),link(8,'CLK','c')],
          'Keep the power and ground wires connected. CS is the MAX7219 LOAD input.');
      }
      break;
    }
    case 'st7789_130':{
      const lcd=board(), rail=supply('3.3 V DC');
      const signals=([clk,data,res,dc])=>[link(clk,'SCL','c'),link(data,'SDA'),link(res,'RES','a'),link(dc,'DC','b')];
      sheet('Display power',rail,lcd,pair('VCC','GND'),
        'Use regulated 3.3 V. Leave BLK open for the default backlight.');
      if (h.nano) {
        const level=aux('lvc125','SN74LVC125A');
        sheet('Buffer power',rail,level,[v('+',14),...[7,1,4,10,13].map(pin=>g('−',pin))],
          'Use the display supply. Fit 100 nF across 14 and 7. Ground all four OE pins.');
        sheet('Nano outputs',host,level,[link(h.a,2,'c'),link(h.b,5),link(h.c,9,'a'),link(h.d,12,'b'),g(h.g,7)],
          'Add a 10 kΩ pull-down at each A input. Keep 5 V away from the screen.');
        sheet('SPI · 3.3 V',level,lcd,signals([3,6,8,11]),
          'Wire the four Y outputs to the display. Keep the 3.3 V supply connected.');
      } else {
        sheet('SPI · 3.3 V',host,lcd,[...signals(plan.pins),g(h.g,'GND')],
          'SCL is clock and SDA is MOSI. Join grounds. This display needs dedicated SPI lines.');
      }
      break;
    }
    case 'grove_lcd_16x2_white_blue':
      sheet('I²C · 0x3E',host,board(),[g(h.g,'GND'),v(plan.vcc,'VCC'),link(h.sda,'SDA','white'),link(h.scl,'SCL','yellow')],
        'Use '+plan.i2cVoltage+' V for the display and pull-ups. Match the four Grove leads by color and label.');
      break;
    case 'vl53l0x':case 'ssd1306_096':case 'ina219':case 'pca9685':
      sheet('I²C',host,board(),i2c(key==='vl53l0x'?'VIN':'VCC'),'Use 3.3 V logic. Match the printed pin labels on your revision before applying power.');
      if(key==='ina219'){
        const source=supply('5 V test'),load=aux('load','100 Ω · 0.5 W');
        sheet('Supply',source,board(),[v('+','VIN+'),g('−','GND')],'Wire the positive lead through the shunt. Keep VIN− off ground.');
        sheet('Load',load,board(),[v('+','VIN−'),g('−','GND')],'Return the load to the common supply negative. Use a current-limited test supply.');
      }
      if(key==='pca9685'){
        sheet('Servo power',supply('5 V DC'),board(),pair('s+','s−'),'Feed V+ through the screw terminal. Keep the servo supply off VCC.');
        sheet('Channel 0',servo(),board(),[link('PWM','PWM','a'),v('+','V+0'),link('GND','GND0','brown')],'Signal on the inner row, ground on the edge. Verify the channel 0 markings.');
      }
      break;
    case 'header_1x8':case 'header_1x20':
      sheet('Continuity',host,board(),[g(h.g,'1')],
        'Disconnect all power. Probe GND and the short end of pin 1. Adjacent pins must stay isolated.');
      break;
    case 'mb102_breadboard':
      sheet('LED test',host,aux('breadboard','MB-102'),[v(h.v,'+'),g(h.g,'−')],
        'Red rail → A1 · 1 kΩ B1–B5 · LED long leg C5, short leg C6 · A6 → blue rail');
      break;
    case 'kcd1':
      sheet('Switch',host,board(),[link(h.a,'tab0'),g(h.g,'tab1')],'Use an input with its internal pull-up enabled. The two tabs are interchangeable.');break;
    case 'ov5647_wide':
      sheet('CSI ribbon',host,board(),[cable('camera','CSI')],'15-to-'+h.cameraPins+' pin ribbon. Release both latches before inserting the cable.');break;
    case 'esp32_2432s028r':
      sheet('CN1',host,board(),[g(h.g,'GND'),link(h.scl,'GPIO22','c'),link(h.sda,'GPIO27')],
        'Verify the CN1 labels. Leave 3V3 open. This requires the revision with GPIO22 on CN1.');
      sheet('TFT power',usb(),board(),[cable('usb','usb')],'Power the display separately over USB. Use I²C target firmware on the display.');break;
    case 'hdmi_9inch_pcb800168_compact':
    case 'hdmi_9inch_pcb800168':{
      const driver=aux('driver','PCB800168'),lcd=board('lcd'),touch=aux('touchboard','Touch controller');
      sheet('HDMI',host,driver,[cable('hdmi','HDMI')],'Use HDMI input 2. A 9″ digitizer alone does not include this driver or an LCD.');
      sheet('LCD',driver,lcd,[cable('TTL','LCD'),cable('LED','LED')],'Use the matched 50-pin ribbon on socket 6 and the backlight plug on 5.');
      sheet('Buttons',driver,aux('keys','Keypad'),[cable('Keys','Keys')],'Fit the matching keypad harness to connector 1.');
      sheet('Digitizer',touch,lcd,[cable('Tail','tail')],'Fit the narrow four-wire tail to the touch board.');
      sheet('Touch USB',host,touch,[cable('host','USB')],h.usbOTG?'Use the USB data port with an OTG adapter.':'Use a USB data cable for touch input.');
      sheet('Power',usb('5 V · 2 A'),driver,[cable('usb','USB')],'Matched PCB800168 only. Verify the rated supply at Micro-USB input 3. Leave the extension open.');break;
    }
    case 'motor_feetech_st3215_c018':{
      const adapter=aux('stsBridge',plan.mode+' bus adapter');
      if(h.pi) sheet('USB',host,adapter,[cable('host','USB')],
        h.usbOTG?'Use the USB data port with an OTG cable. Select USB mode.':'Use a USB data cable and select USB mode.');
      else sheet('UART',host,adapter,[link(h.tx,'RX'),link(h.rx,'TX','c'),g(h.g,'GND')],
        'Use '+plan.logic+' host logic. '+(plan.baud===38400?'Set the servo to 38400 baud over USB first.':'Use 1 Mbps, 8N1.')+' Disconnect USB for UART mode.');
      sheet('Power',supply('12 V DC · ≥3 A'),adapter,pair('DC +','DC −'),
        'Check polarity with power off. Use a separate regulated supply for one C018.');
      sheet('TTL bus',adapter,aux('stsServo',device.name),[cable('ST','ST')],
        '12 V C018 only. Verify the matched ST harness against both manuals. Never use individual jumpers.');
      break;
    }
    case 'motor_rds3218':{
      const joint=aux('jointServo',device.name);
      sheet('Servo signal',host,joint,[link(h.a,'PWM','a'),link(h.g,'GND','brown')],
        'Check '+(h.nano?'5':'3.3')+' V signal compatibility. Start unloaded at 50 Hz and 1500 µs.');
      sheet('Servo power',supply('5 V · 3 A'),joint,[v('+','+'),link('−','GND','brown')],
        'Use a separate supply. Connect its negative to controller ground.');
      break;
    }
    case 'motor_sg90':
      sheet('Servo signal',host,servo(),[link(h.a,'PWM','a'),link(h.g,'GND','brown')],'Use a common ground with the servo supply.');
      sheet('Servo power',supply('4.8–5 V'),servo(),[v('+','+'),link('−','GND','brown')],'Size the external supply for stall current.');break;
    case 'drv8833':case 'motor_n20_m4_55':case 'motor_n20':case 'motor_n20_encoder':case 'motor_tt_dual_shaft':{
      const driver=board('drv8833','DRV8833'), dual=key==='drv8833', enc=key==='motor_n20_encoder', tt=key==='motor_tt_dual_shaft';
      const motor=aux(dual?'dual':enc?'encoder':tt?'tt':key==='motor_n20_m4_55'?'screw':'motor',dual?'DC motors':device.name);
      sheet('Control',host,driver,[g(h.g,'GND'),link(h.a,'IN1'),link(h.b,'IN2','c'),
        ...dual?[link(h.c,'IN3','a'),link(h.d,'IN4','b')]:[]],'Verify the EEP pull-up before use. Leave ULT open. Start with all inputs low.');
      sheet('Motor power',supply(dual?'Motor DC':tt?'3 V DC':'6 V DC'),driver,pair('VCC','GND'),'Match the motor voltage and stall current. Join the two supply grounds.');
      sheet('Outputs',driver,motor,[link('OUT1',enc?'M1':'A+',enc?'v':'s'),link('OUT2',enc?'M2':'A−',enc?'g':'c'),
        ...dual?[link('OUT3','B+','a'),link('OUT4','B−','b')]:[]],'Motor leads go only to bridge outputs. Stop before reversing.');
      if(enc)sheet('Encoder',host,motor,[link(h.v,'VCC','c'),link(h.g,'GND','s'),link(h.c,'A','yellow'),link(h.d,'B','white')],
        'Pololu #5133 only. Pin 1 green is GND. Pin 4 blue is 3.3 V. Check the keyed connector on page 2.');
      break;
    }
    case 'tb6612fng':case 'motor_jgy370':{
      const driver=board('tb6612fng','TB6612FNG'), dual=key==='tb6612fng';
      const motor=aux(dual?'dual':'worm',dual?'DC motors':device.name);
      const logic=h.nano?h.five:h.v;
      sheet('Logic power',host,driver,[v(logic,'VCC'),v(logic,'STBY'),g(h.g,'GND'),
        v(logic,'PWMA'),...dual?[v(logic,'PWMB')]:[]],
        'STBY high enables the bridge. PWM high selects full speed.');
      sheet('Direction',host,driver,[link(h.a,'AIN1'),link(h.b,'AIN2','c'),
        ...dual?[link(h.c,'BIN1','a'),link(h.d,'BIN2','b')]:[]],
        'Start with all direction pins low. Test one motor at a time.');
      sheet('12 V motor power',supply('12 V DC'),driver,pair('VM','PGND'),
        '13.5 V max recommended on VM. Join the 12 V supply negative to controller ground.');
      sheet('Motor outputs',driver,motor,[link('AO1','A+'),link('AO2','A−','c'),
        ...dual?[link('BO1','B+','a'),link('BO2','B−','b')]:[]],
        'Stop the motor before reversing direction. Keep motor leads away from logic pins.');
      break;
    }
    case 'l76k_gnss': {
      const receiver=board();
      if(plan.externalVcc) sheet('GNSS power',supply('3.3 V DC'),receiver,pair('VCC','GND'),
        'Use a separate regulated 3.3 V supply rated for at least 100 mA plus breakout loads. Join grounds.');
      sheet('GNSS UART',host,receiver,[...(plan.externalVcc?[]:[v(h.v,'VCC')]),g(h.g,'GND'),link(h.tx,'RX'),link(h.rx,'TX','c')],
        plan.externalVcc?'Keep the receiver on its separate supply. Connect Nano GND to receiver GND.':
          '3.3 V power and 9600 baud UART. Cross TX and RX. Keep the ceramic patch facing clear sky.');
      break;
    }
    case 'rain_sensor_yl83': {
      const control=board(key,'YL-38 · LM393');
      sheet('Probe leads',board('rain_plate','MH-RD plate'),control,[link('A','+','a'),link('B','−','yellow')],
        'A and B mark the two plate contacts here. Either lead can go to either probe pin. Keep the blue board dry.');
      sheet('Rain trigger',host,control,[v(h.nano?h.five:h.v,'VCC'),g(h.g,'GND'),link(h.a,'DO')],
        'Use '+(h.nano?'5':'3.3')+' V on VCC. Leave AO open. DO goes LOW when wetness crosses the trimmer setting.');
      break;
    }
    case 'l9110s':
      sheet('Control',host,buffer(),[link(h.a,2),link(h.b,5,'c'),link(h.c,9,'a'),link(h.d,12,'b'),g(h.g,7)],
        'Add a separate 10 kΩ pull-down to ground on each buffer input.');
      bufferPower(true);
      sheet('Inputs',buffer(),board(),[link(3,'A-1A'),link(6,'A-1B','c'),link(8,'B-1A','a'),link(11,'B-1B','b')],
        'Read the rear header with the motor terminals facing you.');
      sheet('Motor power',supply('5 V DC'),board(),pair('VCC','GND'),'Share ground with the buffer and controller. Check motor stall current first.');
      sheet('Outputs',board(),aux('dual','DC motors'),[link('A1','A+'),link('A2','A−','c'),link('B1','B+','a'),link('B2','B−','b')],
        'One pair of terminals per motor. Swap a pair with power off to reverse its direction.');break;
    case 'usb_a_2_wire':
      sheet('Power leads',supply('5 V DC'),board(),pair('+','−'),'Check the polarity with a meter. This socket carries power only.');powerUSB(board());break;
    case 'usb_c_pd_trigger':
      sheet('PD input',usb('PD charger'),board(),[cable('usb','usb')],'Select only 5 V for this test. Connect no load.');
      sheet('Check output',aux('meter','V DC'),board(),pair('+','−'),'Red probe in V, black in COM. Keep the output off the controller.');
      sheet('Optional I²C',host,board(),[v(h.v,'VIN'),g(h.g,'GND'),link(h.sda,'SDA','c'),link(h.scl,'SCL','yellow')],
        'Use the labeled STEMMA QT leads. Black GND, red VIN, blue SDA and yellow SCL.');break;
    case '433mhz_transmitter':case '433mhz_receiver':{
      const tx=key==='433mhz_transmitter', radio=board();
      sheet('Radio power',supply('5 V DC'),radio,pair('VCC','GND'),
        'Use regulated 5 V and a local 100 nF capacitor. Verify the header labels before powering up.');
      if (h.nano) {
        sheet(tx?'TX data':'RX data',host,radio,[link(h.a,'DATA'),g(h.g,'GND')],
          tx?'Add 10 kΩ from DATA to GND. Keep the output LOW between bursts.':
            'Classic 5 V Nano only. Configure the pin as an input. Leave the second DATA pin open.');
      } else if (tx) {
        sheet('TX control',host,buffer(),[link(h.a,2),g(h.g,7)],'Place 10 kΩ from pin 2 to ground. Use the same 5 V supply as the transmitter.');
        bufferPower();
        sheet('TX data',buffer(),radio,[link(3,'DATA')],'Use output 3 only. Keep the transmitter and buffer grounds connected.');
      } else {
        const level=aux('lvc1g17','SN74LVC1G17');
        sheet('3.3 V input',host,level,[v(h.v,5),g(h.g,3),link(h.a,4)],
          'Use a DBV adapter with 3.3 V supply. Output 4 drives the controller input. Leave pin 1 open.');
        sheet('RX data',level,radio,[link(2,'DATA'),g(3,'GND')],
          'Wire one DATA output to the 5 V tolerant input at pin 2. Leave the other DATA pin open.');
      }
      break;
    }
    case 'relay_5v_1ch':{
      const driver=aux('tc4420','TC4420 · DIP-8'), dc=supply('External 5 V'), relay=board();
      sheet('Control',host,driver,[link(h.a,2),g(h.g,4)],
        'Use the non-inverting driver. Add 10 kΩ from pin 2 to ground. Leave pin 3 open.');
      sheet('Driver power',dc,driver,[v('+',1),g('−',4)],
        'Bridge 1–8, 4–5 and 6–7 as shown. Fit 1 µF between pins 1 and 4 at the chip.');
      sheet('Relay power',dc,relay,pair('VCC','GND'),
        'Use the same external 5 V as the driver. Keep the controller supply positive separate.');
      sheet('Relay input',driver,relay,[link(7,'IN')],
        'Join outputs 6 and 7 to IN. Test without a load. LOW may energize the relay.');
      break;
    }
    case '3s_18650_holder':case 'usb_c_pd_trigger_dip':case 'd24v50f5':{
      const buck=board('d24v50f5','D24V50F5');
      if(plan.holder)sheet('Polarity check',aux('meter','V DC'),aux('protected-3s','Protected pack'),
        [link('+','P+','v','Fuse'),g('−','P−')],
        'Protected pack only. No loose cells or bare holder. Meter in DC volts, leads in V and COM.');
      const dip=key==='usb_c_pd_trigger_dip', trigger=dip && board();
      if(dip){
        sheet('PD input',usb('PD charger'),trigger,[cable('usb','usb')],
          'Unplug before setting 9 V. Follow your board’s DIP chart. The sliders here are illustrative.');
        sheet('Check 9 V',aux('meter','V DC'),trigger,pair('+','−'),
          'Verify the marked terminals and measure +9 V with no load. Unplug before connecting the regulator.');
      }
      if(plan.holder)sheet('Protected output',aux('protected-3s','3S BMS output'),buck,
        [link('P+','VIN','v','Fuse'),g('P−','GND in')],
        'Use only the protected pack output. Fit a fuse close to P+. Leave the controller disconnected.');
      else sheet('DC input',dip?trigger:supply('12 V DC'),buck,pair('VIN','GND in'),
        'Leave EN open. Check polarity before connecting. Keep the controller unplugged.');
      sheet('Check 5 V',aux('meter','V DC'),buck,pair('VOUT','GND out'),'Verify 5 V at the expected load, then switch off.');
      if(h.pi){
        const adapter=board('usb_source_5v','USB source');
        sheet('5 V adapter',adapter,buck,[v('IN+','VOUT'),g('IN−','GND out')],'Use a rated USB source adapter for '+h.supply+'.');
        powerUSB(adapter);
      }else sheet('5 V output',host,buck,[v(h.dcInput,'VOUT'),g(h.g,'GND out')],'Keep USB unplugged. Use only the verified 5 V output.');
      break;
    }
    case 'mt3608':case 'lm2596':
      sheet('DC input',supply(key==='mt3608'?'3.7 V DC':'12 V DC'),board(),pair('IN+','IN−'),'Leave the controller disconnected while adjusting the output.');
      sheet('Measure',aux('meter',h.bare?'3.30 V DC':'5.00 V DC'),board(),pair('OUT+','OUT−'),'Check the output with a meter and a dummy load. Turn off and discharge before wiring.');
      sheet(h.bare?'3.3 V output':'5 V output',host,board(),[v(h.dcInput,'OUT+'),g(h.g,'OUT−')],
        h.bare?'Use this verified 3.3 V output as the only supply rail in the following steps.':'Unplug USB. Feed only the verified 5 V output to the labeled power input.');break;
    case 'tp4056_usb_c':{
      const boost=aux('boost','5 V USB boost');
      sheet('Battery',aux('pack','Protected 1S'),board(),pair('B+','B−'),'Reference only. Verify protection and charge current. Do not connect a bare cell.');
      sheet('Charge only',usb(),board(),[cable('usb','usb')],'Validated charging systems only. Physically disconnect boost and load. Never join B− and OUT−.');
      sheet('Discharge',boost,board(),[v('VIN+','OUT+'),g('VIN−','OUT−')],'Charger unplugged. Verify 5 V at the boost output before connecting USB.');
      powerUSB(boost);break;
    }
    default:throw Error('No circuit for '+id);
    }
    if(h.bare) {
      const pull=(pin,color='v')=>link(pin,pin,color,'10 kΩ');
      sheet('ESP power',host,aux('esp-power','3.3 V rail'),
        [pull('RST'),pull('EN'),v(h.v,'VCC'),g(h.g,'GND')],
        'Allow ≥500 mA plus peripherals. Fit 10 µF and 100 nF across VCC and GND at the module.');
      sheet('Boot resistors',host,aux('esp-straps','Same 3.3 V rail'),
        [pull('GPIO0'),pull('GPIO2'),pull('GPIO15','g')],
        'For upload, ground GPIO0 while pulsing RST low. Release GPIO0 and reset after upload.');
      sheet('3.3 V UART',host,aux('esp-uart','Serial adapter'),
        [link('TXD','RX'),link('RXD','TX','c'),g(h.g,'GND')],
        'Cross TX and RX. Share ground. Leave adapter power disconnected. Never use 5 V logic.');
    }
    return pages;
  }


  // Leave the inner row of a Pi header between the outer pins. Fan horizontal
  // headers out vertically first so no wire runs along a row of contacts.
  function lead(p,side,y,peers,lane,board,cable){
    const x=(side===1?26:654)+p.x, start=80+p.y;
    const across=peers.filter(q=>q.y===p.y && q.x!==p.x && !q.inner && !p.inner);
    // A single wire can still cross unused contacts in the same row.
    const blocked=Object.values(board.pins).some(q=>q.y===p.y && (q.x-p.x)*side>0 && !q.inner && !p.inner);
    const vertical=(across.length>0 || blocked) && !p.across && !p.bank;
    const u=x+(vertical?0:side*(p.bank?28:12));
    const offset=vertical ? (p.y>220?1:-1)*(17+across.filter(q=>(q.x-p.x)*side>0).length*12) : 0;
    const opposite=p.bank && (140-p.x)*side>0;
    // Take broad ribbon and USB cables around the Pi's GPIO header.
    const wrap=cable && side===1 && p.x<155;
    const v=wrap?(p.y<130?78:521):start+(opposite?-p.bank:p.inner?7:p.across || offset);
    // Terminate on separate tracks, even when two leads share a supply.
    const track=side===1?lane:960-lane;
    const end=side===1?372:588;
    const r=Math.min(9,Math.abs(y-v)/2), dy=Math.sign(y-v)*r;
    const first=wrap?`H14 V${v}`:opposite?`H${u} V${v}`:`L${u} ${v}`;
    const path=`M${x} ${start} ${first} H${track-side*r} Q${track} ${v} ${track} ${v+dy} V${y-dy} Q${track} ${y} ${track+side*r} ${y} H${end}`;
    return {path,x,y:start};
  }

  function render(page,index,count) {
    const {left,right,paths,note,label}=page;
    const text=(x,y,s,size=18,c='#152e46',attrs='')=>
      `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" ${attrs}>${esc(s)}</text>`;
    const named=(x,y,s)=>text(x,y,s,Math.min(18,158/String(s).length),'#162e43');
    const order=[...paths].sort((a,b)=>a.from.y-b.from.y || b.from.x-a.from.x || a.to.y-b.to.y || a.to.x-b.to.x);
    const levels=order.map((_,i)=>317+(i-(order.length-1)/2)*Math.min(72,386/order.length));
    function lanes(key) {
      const sorted=order.map((w,i)=>({i,delta:levels[i]-80-w[key].y}));
      // Outermost tracks serve the shorter downward bends first.
      sorted.sort((a,b)=>(a.delta<0)-(b.delta<0) || (a.delta<0?b.i-a.i:a.i-b.i));
      return order.map((_,i)=>359-11*sorted.findIndex(t=>t.i===i));
    }
    const lhs=lanes('from'),rhs=lanes('to');
    function trace(path,ends,color,title,labels='') {
      const c=colors[color],w=color==='cable'?12:5;
      const stroke=(width,shade)=>`<path d="${path}" fill="none" stroke="${shade}" stroke-width="${width}"/>`;
      const contacts=ends.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="5.6" fill="${c}" stroke="white" stroke-width="1.8"/>`).join('');
      return `<g class="trace" role="button" aria-label="${esc(title)}" tabindex="0"><title>${esc(title)}</title>
        ${stroke(18,'transparent')}${stroke(w+4,color==='white'?'#506480':'#fff')}${stroke(w,c)}${contacts}${labels}</g>`;
    }
    const wires=order.map(({from,to,color,component},i)=>{
      const y=levels[i];
      const a=lead(from,1,y,order.map(w=>w.from),lhs[i],left,color==='cable'), b=lead(to,-1,y,order.map(w=>w.to),rhs[i],right);
      const path=`${a.path} H588 ${b.path}`;
      const part=component?`<rect x="440" y="${y-13}" width="80" height="26" rx="8" fill="#ffdc97" stroke="#985300"/>${text(480,y+5,component,15)}`:'';
      return trace(path,[a,b],color,from.label+' → '+to.label,
        part+named(416,y-15,from.label)+named(544,y-15,to.label));
    }).join('');
    // Give the short GY-521 address strap a visible junction on the return wire.
    let jumper='', junction='';
    if(right.pins.AD0) {
      const [a,b]=[right.pins.GND,right.pins.AD0].map(p=>({x:654+p.x,y:80+p.y}));
      jumper=trace(`M${a.x} ${a.y} h-29 V${b.y} H${b.x}`,[a,b],'g','GND → AD0');
      junction=`<circle cx="${a.x-29}" cy="${a.y}" r="5" fill="${colors.g}" pointer-events="none"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600" role="group"
      aria-label="${esc(label+' · '+left.name+' to '+right.name)}" stroke="none" stroke-linejoin="round" stroke-linecap="round"
      text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold">
      <rect width="960" height="600" fill="#f8fafc"/>
      ${text(166,49,left.name,Math.min(24,422/left.name.length))}${text(794,49,right.name,Math.min(24,422/right.name.length))}
      ${text(480,48,(count>1?(index+1)+' / '+count+'    ·    ':'')+label,18,'#506480')}
      <g transform="translate(26 80)">${left.svg}</g><g transform="translate(654 80)">${right.svg}</g>
      ${jumper}${wires}${junction}
      <path d="M32 538H928" stroke="#d7dee5"/>
      ${text(480,560,note,Math.min(18,1660/note.length),'#36485a')}
      ${text(480,586,'Power off before wiring. Verify pin labels, polarity and ratings. Read the full guide before power-up.',15,'#92400e')}</svg>`;
  }
  return {build,render};
})();
