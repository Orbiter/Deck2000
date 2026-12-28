'use strict';

// The catalog defines physical contacts. These profiles describe the subset
// modeled by the offline bench. No wiring pairing implies executable support.
const DeckCapabilities=(()=>{
  const version=1;
  function freeze(o) {
    if (o && typeof o==='object' && !Object.isFrozen(o)) {
      for (const value of Object.values(o)) freeze(value);
      Object.freeze(o);
    }
    return o;
  }

  // Sketch and runtime choices are shared by the IDE, planner and replay.
  // Dedicated examples have source files but do not use the generic planner.
  const programs=new Map();
  function program(mode,name,description,runtime,backend,options={}) {
    if (programs.has(mode)) throw Error('Duplicate firmware profile '+mode);
    const python=backend==='micropython';
    const component=!!options.component;
    const extension=python?'.py':'.ino';
    programs.set(mode,freeze({mode,name,description,runtime,extension,backend,component,python,...options}));
  }
  program('nano','Circuit','Arduino subset','Arduino subset · simulation bytecode','arduino',{component:true,clockHz:16000000});
  program('pico','circuit','MicroPython · Pico 2','MicroPython · WebAssembly','micropython',{component:true});
  program('pi','bench','MicroPython · simulated Pi GPIO','BCM GPIO · virtual MicroPython board','micropython',{component:true});
  program('esp32','ESP32','Arduino-ESP32 subset','Arduino-ESP32 subset · simulation bytecode',
    'arduino',{component:true,esp:true,ledc:true,api:'GPIO, ADC1, LEDC, Serial, Serial1, Wire and ESP32Servo subsets'});
  for (const mode of ['esp8266','esp12e'])
    program(mode,mode.toUpperCase(),'Arduino-ESP8266 subset','Arduino-ESP8266 subset · simulation bytecode',
      'arduino',{component:true,esp:true,softwarePWM:true,api:'GPIO, software PWM, Serial, SoftwareSerial, Wire and Servo subsets'});
  for (const [mode,name] of Object.entries({blink:'Blink',motion:'Motion',matrix:'Matrix',chain:'Chain'}))
    program(mode,name,'Arduino subset','AVR subset','avr',{matrix:mode==='matrix' || mode==='chain'});
  for (const [mode,name] of Object.entries({stride:'STRIDE',imu:'Gyro'}))
    program(mode,name,'Arduino subset','Arduino API · WebAssembly','arduino-api');
  const firmware=mode=>programs.get(mode);
  const component=mode=>!!firmware(mode)?.component;
  const python=mode=>!!firmware(mode)?.python;

  // Physical contact ID -> software GPIO number or simulated supply voltage.
  // Keep the allowlists explicit. Labels, aliases and unreviewed contacts
  // (including test pads, console and flash pins) cannot grant access.
  const piHeader={
    gpio:{3:2,5:3,7:4,8:14,10:15,11:17,12:18,13:27,15:22,16:23,18:24,19:10,21:9,22:25,23:11,
      24:8,26:7,29:5,31:6,32:12,33:13,35:19,36:16,37:26,38:20,40:21},
    rails:{1:3.3,2:5,4:5,6:0,9:0,14:0,17:3.3,20:0,25:0,30:0,34:0,39:0}
  };
  const miniHeader={gpio:{L3:16,L4:14,L5:12,L6:13,R3:5,R4:4},rails:{L8:3.3,R7:0,R8:5},wire:[4,5]};
  const boards=[
    ['arduino_nano_v3','nano','Nano V3','Classic Nano V3',{
      gpio:{5:2,6:3,7:4,8:5,9:6,10:7,11:8,12:9,13:10,14:11,15:12,16:13,19:14,20:15,21:16,22:17,23:18,24:19},
      rails:{4:0,17:3.3,27:5,29:0,'ICSP.2':5,'ICSP.6':0}
    },'motion','blink','matrix','chain','stride','imu'],
    ['raspberry_pi_pico2','pico','Pico 2','Raspberry Pi Pico 2',{
      gpio:{1:0,2:1,4:2,5:3,6:4,7:5,9:6,10:7,11:8,12:9,14:10,15:11,16:12,17:13,
        19:14,20:15,21:16,22:17,24:18,25:19,26:20,27:21,29:22,31:26,32:27,34:28},
      rails:{3:0,8:0,13:0,18:0,23:0,28:0,36:3.3,38:0,40:5,'SWD.2':0,TP1:0}
    },'duo'],
    ['esp32_s3_devkitc_1','esp32','ESP32-S3-DevKitC-1','ESP32-S3-DevKitC-1 v1.1',{
      gpio:{'J1.4':4,'J1.5':5,'J1.6':6,'J1.7':7,'J1.8':15,'J1.9':16,'J1.10':17,'J1.11':18,
        'J1.12':8,'J1.15':9,'J1.16':10,'J1.17':11,'J1.18':12,'J1.19':13,'J1.20':14,
        'J3.4':1,'J3.5':2,'J3.6':42,'J3.7':41,'J3.8':40,'J3.9':39,'J3.16':48,'J3.17':47,'J3.18':21},
      rails:{'J1.1':3.3,'J1.2':3.3,'J1.21':5,'J1.22':0,'J3.1':0,'J3.21':0,'J3.22':0},wire:[8,9],switchedDrive:true
    }],
    ['heltec_wifi_lora_32_v4','esp32','Heltec V4.2','Heltec WiFi LoRa 32 V4.2',{
      gpio:{'J3.17':6,'J3.16':5,'J3.15':4,'J3.13':2,'J2.14':48,'J2.13':47,'J2.12':33,A4:15,A3:16},
      rails:{'J3.3':3.3,'J3.2':3.3,'J3.1':0,'J2.2':5,'J2.1':0}
    }],
    ['d1_mini_esp8266_usb_c','esp8266','D1 Mini USB-C','D1 Mini ESP8266 USB-C',miniHeader],
    ['d1_mini_lite_esp8285','esp8266','D1 Mini Lite','D1 Mini Lite ESP8285',miniHeader],
    ['nodemcu_lolin_v3','esp8266','NodeMCU LoLin V3','NodeMCU LoLin V3',{
      gpio:{R1:16,R2:5,R3:4,R8:14,R9:12,R10:13},rails:{L2:0,L3:5,L10:0,L11:3.3,L14:0,R6:3.3,R7:0,R14:0,R15:3.3},wire:[4,5]
    }],
    ['esp12e_esp8266','esp12e','ESP-12E','Ai-Thinker ESP-12E',{
      gpio:{4:16,5:14,6:12,7:13,19:4,20:5},rails:{15:0},wire:[4,5],bare:true
    }],
    ...[['2b','2B','2 Model B'],['3b','3B','3 Model B'],['4b','4B','4 Model B'],['5','5','5'],['zero2w','Zero 2 W','Zero 2 W']]
      .map(([id,short,name])=>['raspberry_pi_'+id,'pi','Raspberry Pi '+short,'Raspberry Pi '+name,piHeader])
  ];
  function gpioLabel(mode,n) {
    if (mode==='nano') return n<14?'D'+n:'A'+(n-14);
    return (mode==='pico'?'GP':'GPIO')+n;
  }

  // Nominal simulator inputs in mA, never component limits. A null current
  // remains unknown unless the user supplies a value. See CIRCUITS.md.
  // [supply terminal, current at rest, current at full activity, activity].
  const profiles={
    adc:['1',null],shunt:['1',null],ldo:['1',null],pd:['VIN',null],pca:['L5',null],
    relay:['VCC',null,null,'energized'],fan:['+',null,null,'full speed'],stsBridge:['DC +',null],
    pi:[null,null],nano:[null,19],pico:[null,12.427],esp32:[null,60],esp8266:[null,null],esp12e:[null,null],cyd:[null,null],
    imu:['1',3.9],range:['1',.006,19,'ranging'],light:['1',.00001,.12,'converting'],sonar:['1',15],pir:['VCC',.05,.2,'triggered'],
    angle:['1',6.5],pressure:['5',.0001,.65,'converting'],compass:['1',.003,.85,'200 Hz at OSR 512'],
    sound:['VCC',null],rain:['4',null],vibration:['J2.3',null],
    oled:['2',1,39,'all pixels'],lcd:['3',null],tft:['2',null],
    matrix:['1',.15,155,'max intensity'],digits:['3',1,40,'all segments'],
    pixels:['+5V',1,60,'white per pixel'],
    radioTX:['2',0,20,'DATA high'],radioRX:['1',null],gnss:['1',29],
    player:['1',null,null,'playing'],amp:['6',null,null,'playing'],
    encoder:['4',null],drv:['10',1.7],tb:['1',null],tbLogic:['2',1.1],l9110:['3',null]
  };

  // Simulation defaults. A wired address strap or XSHUT sequence can
  // select a different address. Pads are always in SDA, SCL order.
  function i2c(address,sda='4',scl='3',direct=false) {
    return {address,pads:[sda,scl],direct};
  }
  const buses={
    imu:i2c(0x68),range:i2c(0x29),angle:i2c(0x36,'6','5'),light:i2c(0x23),
    pressure:i2c(0x77),compass:i2c(0x0d),oled:i2c(0x3c),lcd:i2c(0x3e,'2','1',true),
    cyd:i2c(0x42,'GPIO27','GPIO22'),adc:i2c(0x48),shunt:i2c(0x40),
    pd:i2c(0x08,'SDA','SCL'),pca:i2c(0x40,'L4','L3')
  };
  const servoProfiles={
    servo:{v:4.8,current:{idleMa:4,freeMa:50,stallMa:550}},
    rds:{v:5,current:null}
  };
  const bridgeKinds=Object.freeze(['drv','tb','l9110']);
  const fixtureKinds=new Set(['cell','holder','pack','pack3','boost','video','keys','touchboard','shield','stepdown','stepup',
    'charger','dip','lead','camera','hdmi','dsi','junction']);
  const unused={imu:['5','6','8'],range:['5','6'],angle:['2','7'],pressure:['1'],compass:['5'],rain:['1'],vibration:['J2.2','J1.L','J1.R']};
  const entries=[
    ['electronics_ads1115','adc','ADS1115 · A0'],
    ['electronics_potentiometer','potentiometer','Linear potentiometer','bench'],
    ['adc-divider','dividerADC','A0 divider'],
    ['electronics_ina219','shunt','INA219 · 0.1 Ω'],
    ['electronics_ams1117','ldo','AMS1117 · 3.3 V'],
    ['load','load','Test resistance'],
    ['electronics_pca9685','pca','PCA9685 · 16 PWM channels'],
    ['motor_rds3218','rds','RDS3218 · 180° trial'],
    ['motor_feetech_st3215_c018','sts','STS3215 C018 · serial'],
    ['stsBridge','stsBridge','ST adapter'],
    ['electronics_usb_c_pd_trigger','pd','HUSB238 · fixed contract'],
    ['electronics_relay_5v_1ch','relay','Unloaded relay'],
    ['tc4420','tc4420','TC4420'],
    ...['040_040_10','040_040_20','060_060_10','060_060_15','060_060_25','080_080_25',
      '092_092_14','092_092_25','120_120_15','120_120_25','140_140_25','140_150_25','200_200_30']
      .map(size=>['fan_'+size,'fan','4-wire PWM fan']),
    ['meter','meter','Voltmeter'],['junction','junction','Supply junction'],['pack','pack','Protected single cell'],
    ['protected-3s','pack3','Protected 3S pack'],['boost','boost','Boost to USB'],
    ['driver','video','LCD driver'],['keys','keys','Display keys'],['touchboard','touchboard','USB touch'],
    ['electronics_18650_cell','cell','Isolated 18650 cell'],['electronics_3s_18650_holder','holder','Empty three-cell holder'],
    ...['v3','v8','v9'].map(v=>['electronics_18650_battery_shield_'+v,'shield','Battery shield '+v.toUpperCase()]),
    ['electronics_lm2596','stepdown','LM2596'],['electronics_mt3608','stepup','MT3608'],
    ['electronics_tp4056_usb_c','charger','TP4056'],['electronics_usb_c_pd_trigger_dip','dip','PD trigger · switches'],
    ['electronics_usb_a_2_wire','lead','USB power lead'],['electronics_ov5647_wide','camera','CSI camera'],
    ...['','_compact'].map(v=>['display_hdmi_9inch_pcb800168'+v,'hdmi','9″ HDMI display']),
    ...[5,7].map(n=>['display_raspberry_pi_touch_2_'+n+'inch','dsi',n+'″ DSI display']),
    ['esp-uart','console','ESP-12E serial console'],
    ['electronics_vl53l0x','range','VL53L0X ranging','duo'],
    ['electronics_hc_sr04','sonar','HC-SR04 echo'],
    ['divider','divider','Echo divider'],
    ['electronics_as5600','angle','AS5600 magnet angle'],
    ['electronics_bh1750_gy302','light','BH1750 illuminance'],
    ['electronics_bmp180_gy68','pressure','BMP180 temperature & pressure'],
    ['electronics_gy271_qmc5883l','compass','QMC5883L magnetic field'],
    ['electronics_grove_piezo_vibration','vibration','Grove vibration threshold'],
    ['electronics_rain_sensor_yl83','rain','YL-83 wetness threshold'],
    ['rain_plate','plate','Rain plate'],
    ['electronics_sound_lm393','sound','LM393 sound threshold'],
    ['electronics_header_1x20','clips','Pico headers','duo'],
    ['electronics_header_1x8','clips','IMU header','duo'],
    ['fuse','fuse','Intact fuse','duo'],
    ['electronics_mb102_breadboard','clips','MB-102 clips','bench','motion','blink','matrix','chain','stride','imu','duo'],
    ['electronics_breadboard_830','clips','830-point clips','bench','motion','blink','matrix','chain','stride','imu','duo'],
    ['electronics_d24v50f5','buck','D24V50F5 · ideal conversion'],
    ['usb_source_5v','adapter','USB source adapter'],
    ['usb','usb','USB power','motion','blink','matrix','chain','stride','imu','duo'],
    ['power','dc','DC supply','bench','matrix','chain','stride','duo'],
    ['resistor','resistor','Resistor','bench','blink','matrix','chain'],
    ['led','led','LED','bench','blink'],
    ['electronics_hc_sr501','pir','PIR','motion'],
    ['display_max7219_8x8','matrix','MAX7219','matrix','chain'],
    ['display_grove_lcd_16x2_white_blue','lcd','Grove 16×2 LCD'],
    ['electronics_esp32_2432s028r','cyd','ESP32 display'],
    ['display_st7789_130','tft','ST7789 · RGB565'],
    ['electronics_hw069_tm1637','digits','TM1637 clock display'],
    ['electronics_l76k_gnss','gnss','L76K · virtual position'],
    ['electronics_mp3_tf_16p','player','MP3-TF-16P · commands only'],
    ['electronics_hw104_pam8403','amp','PAM8403 · connections'],
    ['speaker','speaker','Mono speaker · silent'],
    ['stereo-speaker','stereo','Stereo load · silent'],
    ['electronics_433mhz_receiver','radioRX','433 MHz receiver'],
    ['electronics_433mhz_transmitter','radioTX','433 MHz transmitter'],
    ['antenna','antenna','Antenna · connection'],
    ['lvc125','lvc','74LVC125'],
    ['lvc1g17','schmitt','74LVC1G17'],
    ['display_ssd1306_096','oled','SSD1306 · page mode'],
    ['electronics_kcd1','switch','Drive switch'],
    ['polarized-capacitor','bulk','Polarized capacitor','bench'],
    ['electronics_drv8833','drv','DRV8833'],
    ['electronics_tb6612fng','tb','TB6612FNG'],
    ['electronics_l9110s','l9110','L9110S'],
    ['buffer','buffer','74AHCT125'],
    ['capacitor','bypass','Capacitor','bench'],
    ['dual','pair','DC motor pair'],
    ['motor_tt_dual_shaft','motor','TT dual shaft'],
    ['motor_n20','motor','N20'],
    ['motor_n20_encoder','motor','N20 · quadrature'],
    ['motor_n20_m4_55','motor','N20 · M4×55'],
    ['motor_jgy370','motor','JGY-370'],
    ['motor_sg90','servo','SG90 shaft dynamics','stride','duo'],
    ['level','translator','I²C level converter','imu'],
    ['electronics_mpu6050_gy521_compact','imu','MPU6050 registers','imu','duo']
  ];
  // Match behavior to the catalog ID, never a title, prefix or diagram.
  const devices=new Map();
  const controllers=[];
  function register(id,kind,label,examples,{board,pixels}={}) {
    if (devices.has(id)) throw Error('Duplicate component profile '+id);
    const encoder=id==='motor_n20_encoder';
    const servo=servoProfiles[kind];
    const joint=servo?'servo':kind==='motor'?'dc':null;
    const bridge=bridgeKinds.includes(kind);
    // A TB6612FNG has separate VM and logic references. The Hall encoder
    // has a load in addition to the motor winding handled by the DC solver.
    const loads=[];
    for (const key of kind==='tb'?['tb','tbLogic']:[encoder?'encoder':kind]) {
      if (!profiles[key]) continue;
      const [pin,baseMa,fullMa,activity]=profiles[key];
      loads.push({kind:key,pin,baseMa,fullMa,activity,suffix:key==='tbLogic'?'/logic':''});
    }
    const input={pir:'motion',imu:'gyro',radioRX:'word',gnss:'position',hdmi:'touch',dsi:'touch'}[kind];
    const entry=freeze({id,kind,label,examples,board,loads,encoder,joint,servo,bridge,pixels,input,i2c:buses[kind],
      supply:kind==='dc'||kind==='usb',fixture:fixtureKinds.has(kind),unused:unused[kind]||[]});
    devices.set(id,entry);
    if (board) controllers.push(entry);
  }
  // Logical targets for the virtual DUO socket. Only the Pico occupies
  // the reference assembly. A missing output list means a simulated
  // external PWM bank, never extra GPIOs on the controller.
  const duoPorts={
    raspberry_pi_pico2:[[4,5],[6,7,8,9,10,11]],
    arduino_nano_v3:[[18,19],[2,3,4,5,6,7]],
    esp32_s3_devkitc_1:[[8,9],[4,5,6,7,15,16]],
    heltec_wifi_lora_32_v4:[[47,48],[4,5,6,2,33,15]],
    pi:[[2,3],[17,27,22,23,24,25]],
    esp8266:[[4,5]],esp12e:[[4,5]]
  };
  const isDuo=mode=>!!firmware(mode)?.duo;
  for (const [key,mode,short,label,header,...examples] of boards) {
    // Dedicated sketches select only their own signals from the same map.
    const pins=Object.fromEntries(Object.entries(header.gpio).map(([id,n])=>[n,id]));
    const railPins={};
    for (const [id,v] of Object.entries(header.rails)) (railPins[v]??=[]).push(id);
    const id='electronics_'+key,base=firmware(mode);
    const ports=duoPorts[key]||duoPorts[mode];
    let duo;
    if (ports) {
      const [wire,outputs]=ports;
      const target=mode==='pico'?'duo':'duo-'+key;
      duo={id,mode:target,kind:mode,short,wire,port:mode==='pi'?1:0,
        outputs:outputs||[0,1,2,3,4,5],bridge:!outputs};
      program(target,target,mode==='pico'?'MicroPython · DUO profile':base.description+' · DUO',
        base.runtime,base.backend,{duo,clockHz:base.clockHz});
    }
    register(id,mode,label,examples,{board:{key,short,...header,pins,railPins,program:base,duo}});
  }
  for (const [id,kind,label,...examples] of entries) register(id,kind,label,examples);
  for (const [rows,cols] of [[8,8],[8,32],[16,16]]) {
    const size=rows+'x'+cols;
    register('display_ws2812b_'+size,'pixels','WS2812B · '+size,[],{pixels:{rows,cols}});
  }
  Object.freeze(controllers);

  const device=(revision,id)=>revision===version?devices.get(id):undefined;
  const current=id=>device(version,id);
  // One inventory per resolved state. Consumers such as motor planners can
  // consume their own list without modifying this state or another planner.
  function inventory(revision,parts) {
    const groups=new Map(),byId=new Map(),hosts=[],missing=[];
    for (const part of parts) {
      const profile=device(revision,part.definition);
      if (!profile) {missing.push(part.id);continue;}
      byId.set(part.id,profile);
      if (profile.board) hosts.push(part);
      if (!groups.has(profile.kind)) groups.set(profile.kind,[]);
      groups.get(profile.kind).push(part);
    }
    const get=p=>byId.get(typeof p==='string'?p:p?.id);
    const kind=p=>get(p)?.kind;
    const find=k=>groups.get(k)?.slice()||[];
    const has=k=>groups.has(k);
    // A meter can also accompany programmable PD tests. Headers, the buck
    // converter and other passive parts can occur in full robot harnesses.
    const test=parts.some(p=>get(p)?.fixture) || has('meter') && !(has('pd') && hosts.length);
    const connectionTest=scope=>scope==='continuity' || test;
    return Object.freeze({get,kind,find,has,hosts:Object.freeze(hosts),missing:Object.freeze(missing),connectionTest});
  }
  function validate(library) {
    if (library.version!==version) throw Error('Unsupported capability catalog '+library.version);
    for (const [id,spec] of Object.entries(library.definitions)) {
      const d=current(id);
      if (!d || !!spec.routes!==!!d.board) throw Error('Missing or inconsistent capabilities for '+id);
      const check=pin=>{
        if (!Object.hasOwn(spec.contacts,pin)) throw Error('Missing capability contact '+id+'/'+pin);
      };
      if (d.examples.some(mode=>mode!=='bench' && !firmware(mode))) throw Error('Unknown example for '+id);
      if (d.servo) for (const pin of ['PWM','+','GND']) check(pin);
      if (d.bridge && !d.loads[0]?.pin) throw Error('Missing motor supply pin for '+id);
      if (d.i2c) {
        const {address,pads}=d.i2c;
        if (!Number.isInteger(address) || address<8 || address>119 || pads[0]===pads[1])
          throw Error('Invalid simulation bus for '+id);
        pads.forEach(check);
      }
      for (const pin of d.unused) check(pin);
      for (const load of d.loads) if (load.pin!=null) check(load.pin);
      if (!d.board) continue;
      const {gpio,rails,program,wire}=d.board;
      if (![3.3,5].includes(spec.logicV) || rails[spec.routes.g]!==0 ||
          (!d.board.bare && rails[spec.routes.v]!==3.3) || (spec.routes.five && rails[spec.routes.five]!==5) ||
          !Object.hasOwn(gpio,spec.routes.sda) || !Object.hasOwn(gpio,spec.routes.scl))
        throw Error('Inconsistent controller routes for '+id);
      const numbers=Object.values(gpio);
      if (d.board.duo) {
        const {wire:[sda,scl],outputs,bridge}=d.board.duo;
        const used=[sda,scl,...(bridge?[]:outputs)];
        if (sda!==gpio[spec.routes.sda] || scl!==gpio[spec.routes.scl] ||
            outputs.length!==6 || new Set(used).size!==used.length || used.some(n=>!numbers.includes(n)))
          throw Error('Invalid virtual DUO routing for '+id);
      }
      if (!program?.component || new Set(numbers).size!==numbers.length || !numbers.length ||
          numbers.some(n=>!Number.isInteger(n) || n<0) || wire?.some(n=>!numbers.includes(n)))
        throw Error('Invalid controller profile '+id);
      for (const pin of Object.keys(rails)) {
        check(pin);
        if (![0,3.3,5].includes(rails[pin])) throw Error('Unknown simulated voltage '+id+'/'+pin);
        if (Object.hasOwn(gpio,pin)) throw Error('GPIO on supply contact '+id+'/'+pin);
      }
      for (const pin of Object.keys(gpio)) check(pin);
    }
    for (const id of devices.keys()) if (!Object.hasOwn(library.definitions,id))
      throw Error('Orphan component profile '+id);
  }
  return Object.freeze({version,device,current,controllers,firmware,component,python,isDuo,gpioLabel,bridgeKinds,inventory,validate});
})();
if (typeof module!=='undefined') module.exports=DeckCapabilities;
