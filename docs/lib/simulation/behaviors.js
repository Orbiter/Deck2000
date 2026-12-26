'use strict';

// Applicability is tied to the definition in a specific catalog revision.
// A published wiring pairing alone does not establish executable support.
const DeckBehaviors = (() => {
  const nano='electronics_arduino_nano_v3', imu='electronics_mpu6050_gy521_compact';
  const pico='electronics_raspberry_pi_pico2';
  const component=mode=>['nano','pico','esp32','esp8266','esp12e','pi'].includes(mode);
  const python=mode=>['pi','pico','duo'].includes(mode);
  const revisions = new Map([
    [1,new Map([
      ...Object.entries({'2b':'2 Model B','3b':'3 Model B','4b':'4 Model B','5':'5','zero2w':'Zero 2 W'})
        .map(([id,label])=>['electronics_raspberry_pi_'+id,'pi','Raspberry Pi '+label]),
      ...Object.entries(DeckESP32).map(([id,b])=>[id,'esp32',b.label]),
      ...Object.entries(DeckESP8266).map(([id,b])=>[id,b.bare?'esp12e':'esp8266',b.label]),
      ['electronics_ads1115','adc','ADS1115 · A0'],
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
      ...DeckFixtures.entries,
      ['esp-uart','console','ESP-12E serial console'],
      [pico,'pico','Raspberry Pi Pico 2','duo'],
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
      [nano,'nano','Classic Nano V3','motion','blink','matrix','chain','stride','imu'],
      ['electronics_mb102_breadboard','clips','MB-102 clips','bench','motion','blink','matrix','chain','stride','imu','duo'],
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
      ...['8x8','8x32','16x16'].map(s=>['display_ws2812b_'+s,'pixels','WS2812B · '+s]),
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
      ['polarized-capacitor','bulk','Bulk capacitor · connection only'],
      ['electronics_drv8833','drv','DRV8833'],
      ['electronics_tb6612fng','tb','TB6612FNG'],
      ['electronics_l9110s','l9110','L9110S'],
      ['buffer','buffer','74AHCT125'],
      ['capacitor','bypass','Bypass capacitor · connection only'],
      ['dual','pair','DC motor pair'],
      ['motor_tt_dual_shaft','motor','TT dual shaft'],
      ['motor_n20','motor','N20'],
      ['motor_n20_encoder','motor','N20 · quadrature'],
      ['motor_n20_m4_55','motor','N20 · M4×55'],
      ['motor_jgy370','motor','JGY-370'],
      ['motor_sg90','servo','SG90 shaft dynamics','stride','duo'],
      ['level','translator','I²C level converter','imu'],
      [imu,'imu','MPU6050 registers','imu','duo']
    ].map(([id,kind,label,...examples])=>[id,{kind,label,examples}]))]
  ]);
  const names={bench:'DC test',motion:'Motion',blink:'Blink',matrix:'8×8 matrix',chain:'Matrix chain',
    duo:'duo.py',stride:'STRIDE',imu:'GY-521 gyro'};
  // The original demonstration programs remain available for exact matches.
  // Any other supported wiring is compiled as a collection of devices.
  function plan(doc,library,state,fault,options,existing) {
    const registry=revisions.get(library.version);
    if (!registry) return {problem:'No simulation models for catalog version '+library.version+'.'};
    const parts=doc.instances.filter(p=>!p.disconnectedIn?.includes(state));
    const find=definition=>parts.filter(p=>p.definition===definition);
    if (DeckFixtures.matches(doc,parts,registry)) return DeckFixtures.plan(doc,library,state,options,registry);
    const servos=find('motor_sg90'), sensor=find(imu)[0];
    const screens=find('display_max7219_8x8').length;
    const hosts=find(nano).length+find(pico).length;
    const compose=()=>DeckComponents.plan(doc,library,state,options,registry);
    if (parts.some(p=>['esp32','esp8266','esp12e','pi'].includes(registry.get(p.definition)?.kind))) return compose();
    const duoAssembly=options.assembly?.source==='robot-duo' && find(pico).length===1;
    const strideAssembly=options.assembly?.source==='robot-stride' && servos.length===8 && find(nano).length===1;
    if (hosts && (options.components || options.assembly && !strideAssembly && !duoAssembly)) return compose();
    const mode=find(pico).length && servos.length?'duo':sensor?'imu':servos.length?'stride':find('electronics_hc_sr501').length?'motion':
      screens?(screens===1?'matrix':'chain'):find(nano).length?'blink':'bench';
    const dedicated=options.leg || fault || mode==='duo' && find('electronics_vl53l0x').length && servos.length===6;
    if (hosts===1 && !dedicated && (
        find(pico).length || servos.length && servos.length!==8 || find(imu).length>1 ||
        find('electronics_hc_sr501').length>1 || screens>2 ||
        parts.some(p=>!registry.get(p.definition)?.examples.includes(mode)))) return compose();
    const unsupported=parts.filter(p=>!registry.get(p.definition)?.examples.includes(mode));
    const devices=[...new Set(parts.filter(p=>p.definition!==nano && p.definition!==pico && !unsupported.includes(p))
      .map(p=>registry.get(p.definition).label))];
    const support={state,devices,missing:unsupported.map(p=>p.id),catalog:library.version,accuracy:'Unmeasured'};
    if (unsupported.length) {
      const {diagnostics}=DeckCircuit.resolve(doc,library,state);
      support.connectivity=diagnostics.length?'Check wiring':'Resolved';
      return {support,problem:'No simulation model for '+support.missing.join(', ')+' in this combination.'};
    }
    const result=mode==='duo'?DeckDuoPlan(doc,library,state,fault,options,find):
      mode==='stride' || mode==='imu' ? controllerPlan(mode,doc,library,state,fault,options,find,servos,sensor)
      : existing(doc,library,state,fault,options,mode);
    if (result.problem && hosts===1 && !dedicated) {
      // A remap may be outside the bundled program but fully executable.
      const candidate=compose();
      if (!candidate.problem) return candidate;
    }
    const program=DeckSimulation.program(mode);
    support.program=result.routing?.guard?'DUO · obstacle stop':names[mode];
    if (result.routing?.leg) {
      support.devices.push(result.routing.leg.side==='robot'?'DUO · full body and mounted IMU':'DUO · '+result.routing.leg.side+' leg with fixed hip');
      if (result.routing.leg.playback) support.program='DUO · recorded pulse sequence';
      support.accuracy='Estimated mechanics · no hardware calibration';
    }
    support.runtime=mode==='duo'?'MicroPython · WebAssembly':program?.wasm?'Arduino API · WebAssembly':program?'AVR subset':'DC solver';
    support.controller=mode==='duo'?registry.get(pico).label:find(nano).length===1?registry.get(nano).label:null;
    support.connectivity=result.problem?'Blocked':result.issues?.length?'Check wiring':'Resolved';
    if (mode==='motion' && result.routing && result.routing.inputNet!==result.routing.outputNet)
      support.connectivity='D9 floating · sketch suspended';
    if (result.routing?.servos?.some(s=>!Object.values(result.routing.gpio).includes(s.input)))
      support.connectivity='Open servo input';
    if (result.routing?.bus?.some(l=>!l.connected || l.range!=null && l.upstream!==l.range))
      support.connectivity='Bus open or crossed';
    if ((program?.wasm || mode==='duo') && typeof WebAssembly==='undefined')
      return {support,problem:'This sketch requires WebAssembly support.'};
    return {...result,support};
  }

  function controllerPlan(mode,doc,lib,state,fault,options,find,servos,sensor) {
    const fail=problem=>({mode,problem});
    const host=find(nano)[0], adapter=find('level')[0], supply=find('power')[0];
    const stride=mode==='stride';
    if (doc.scope==='continuity') return fail('Keep a continuity test unpowered.');
    if (find(nano).length!==1 || find('usb').length!==1) return fail('Use one classic Nano V3 with a USB supply.');
    if (stride && (servos.length!==8 || find('power').length!==1 || supply.parameters?.voltageV!==4.8))
      return fail('The STRIDE sketch uses eight SG90s and its separate 4.8 V supply. Choose STRIDE in the example menu.');
    if (!stride && (find(imu).length!==1 || find('level').length!==1))
      return fail('Use one GY-521 and one level converter in the Nano test.');

    const faults=stride ? servos.map(p=>[p.id,p.id+' PWM']) :
      [['sda','Open SDA'],['scl','Open SCL'],['address','AD0 high · 0x69']];
    const choice=faults.some(([key])=>key===options?.failure)?options.failure:
      stride?servos.at(-1).id:'sda';
    const target=stride ? choice+'/PWM' : sensor.id+'/'+({sda:'4',scl:'3',address:'7'}[choice]);
    const key=DeckCircuit.key;
    const snapshot=fault ? {...doc,links:doc.links.filter(l=>
      ![l.a,l.b,l.through].some(end=>end && key(end)===target))} : doc;
    const {index,nets,links,cables,diagnostics}=DeckCircuit.resolve(snapshot,lib,state);
    const net=(p,no)=>index.get(p.id+'/'+no);
    const pin=no=>net(host,no);
    const group=n=>({pins:nets[n],wires:links.filter(l=>index.get(key(l.a))===n).map(l=>l.id)});
    const traces=[];
    const trace=(p,no,name)=>traces.push({name,id:p.id+'/'+no,net:net(p,no)});
    const issues=diagnostics.map(d=>d.rule);
    const bad=issues.find(rule=>!rule.startsWith('missing-') && rule!=='open');
    if (bad) return fail('Resolve “'+bad+'” in Checks before running.');
    if (!cables.some(l=>[l.a[0],l.b[0]].includes(host.id) && [l.a[0],l.b[0]].includes(find('usb')[0].id)))
      return fail('Connect the Nano USB cable.');
    const ground=['4','29','ICSP.6'].map(pin), high=['27','ICSP.2'].map(pin);
    const rails={};
    for (const n of ground) rails[n]=0;
    for (const n of high) {
      if (n in rails) return fail('Nano supply shorted to ground.');
      rails[n]=5;
    }
    if (pin('17') in rails) return fail('Separate the Nano supply rails.');
    rails[pin('17')]=3.3;
    const gpio={};
    const supported=stride?['5','6','7','8','9','10','11','12','17']:['23','24','17'];
    const valid=new Set([...supported,'4','29','ICSP.6','27','ICSP.2','usb']);
    for (const l of DeckBoard.inUse(links,lib)) for (const [id,no] of [l.a,l.b,...(l.through?[l.through]:[])]) {
      if (id===host.id && !valid.has(no)) return fail('Nano contact '+no+' is outside this test.');
      if (id===sensor?.id && ['5','6','8'].includes(no)) return fail('GY-521 contact '+no+' is outside this test.');
    }
    const routing={mode,rails,gpio,leds:[],resistors:[],panels:[]};
    if (stride) {
      const positive=net(supply,'+'), negative=net(supply,'−');
      if (positive in rails || !ground.includes(negative))
        return fail('Keep the STRIDE supply positive separate and connect its return to Nano ground.');
      rails[positive]=4.8;
      for (let d=2;d<=9;d++) gpio[d]=pin(d+3);
      if (new Set(Object.values(gpio)).size!==8 || Object.values(gpio).some(n=>n in rails))
        return fail('Servo control outputs overlap a power rail or another output.');
      if (fault) {
        const before=DeckCircuit.resolve(doc,lib,state).index;
        const source=Object.keys(gpio).find(d=>before.get(host.id+'/'+(+d+3))===before.get(target));
        if (source) routing.openedPin=Number(source);
      }
      routing.servos=[];
      for (const p of servos) {
        const input=net(p,'PWM');
        if (input in rails) return fail('Separate '+p.id+' PWM from the supply rails.');
        if (net(p,'+')!==positive || net(p,'GND')!==negative) return fail('Check the supply and return at '+p.id+'.');
        routing.servos.push({id:p.id,input});
        trace(p,'PWM',p.id);
      }
    } else {
      if (!high.includes(net(sensor,'1')) || !ground.includes(net(sensor,'2')) ||
          !high.includes(net(adapter,'HV')) || net(adapter,'LV')!==pin('17') || !ground.includes(net(adapter,'GND')))
        return fail('Check GY-521 power and the HV, LV and ground references of the level converter.');
      const ad=net(sensor,'7');
      const address=fault && choice==='address' ? 0x69 : ground.includes(ad)?0x68:ad===pin('17')?0x69:null;
      if (address===null) return fail('AD0 needs a defined ground or LV reference.');
      const buses=[['SDA','23','4'],['SCL','24','3']];
      if (fault && choice==='address') rails[ad]=3.3;
      const channels=lib.definitions[adapter.definition].channels.filter(c=>c.bidirectional)
        .map(c=>[net(adapter,c.output),net(adapter,c.input)]);
      const hv=[pin('23'),pin('24'),...channels.map(pair=>pair[0])];
      const lv=[net(sensor,'4'),net(sensor,'3'),...channels.map(pair=>pair[1])];
      if (hv.some(n=>lv.includes(n)) || [...hv,...lv].some(n=>n in rails) ||
          hv[0]===hv[1] || lv[0]===lv[1] || new Set(hv.slice(2)).size!==channels.length || new Set(lv.slice(2)).size!==channels.length)
        return fail('The I²C lines are bridged or bypass the converter. Check both voltage segments.');
      routing.address=address;
      routing.bus=buses.map(([name,contact,pad])=>{
        const upstream=pin(contact), downstream=net(sensor,pad);
        const translated=channels.find(([n])=>n===upstream)?.[1];
        trace(sensor,pad,name+' · GY-521');
        return {name,upstream,downstream,translated,connected:translated===downstream};
      });
    }
    return {mode,controller:host.id,supported,index,group,routing,traces,issues,faults,options:{failure:choice}};
  }
  return {plan,component,python,device:(version,id)=>revisions.get(version)?.get(id)};
})();
