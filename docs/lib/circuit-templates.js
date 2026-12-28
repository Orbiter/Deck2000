'use strict';

// Template inventory and construction have no page or workspace dependency.
// A caller selects an ID. Only the shipped catalog supplies a bundle path.
const DeckCircuitTemplates=(()=>{
  const B=DeckBoard,P=DeckPlacement,lib=DeckCircuitCatalog;
  const title = id=>DeckPages.entries[id]?.short || ({
    power:'DC source',meter:'Meter',usb:'USB supply',led:'LED',level:'Level translator',
    'protected-3s':'Protected 3S pack',junction:'Junction',pack:'Battery pack',dual:'DC motor pair'
  })[id] || id.replaceAll(/[-_]/g,' ').replace(/^\w/,s=>s.toUpperCase());
  const suffix = {chain:'Chained modules',holder:'Battery holder',bench:'Bench supply',pca:'PCA9685',tb:'TB6612FNG'};
  const motion = 'electronics_arduino_nano_v3--electronics_hc_sr501';
  const panTilt={id:'simulation-pan-tilt',name:'Pan and tilt · two SG90s',image:'robot-pan-tilt',
    group:'Simulation examples',info:'Nano V3 · camera head with two adjustable joints'};
  const sag={...panTilt,id:'simulation-servo-sag',name:'Pan and tilt · supply sag',
    info:'Two SG90s share a resistive supply. Compare the voltage and joint motion.'};
  const gripper={id:'simulation-twin-gripper',name:'Twin gripper · two SG90s',image:'robot-twin-gripper',
    group:'Simulation examples',info:'Nano V3 · independent mirrored jaws'};
  const examples = [
    ['Sweep an SG90','motor_sg90'],
    ['Blink an LED','electronics_mb102_breadboard'],
    ['Read a resistor divider','resistor'],
    ['Read a potentiometer','electronics_potentiometer'],
    ['Light an 8×8 matrix','display_max7219_8x8'],
    ['Chain two matrices','display_max7219_8x8--chain'],
    ['GY-521 gyroscope','electronics_mpu6050_gy521_compact']
  ].map(([label,device])=>({label,id:'electronics_arduino_nano_v3--'+device}));

  for (const {id,name} of [panTilt,gripper]) examples.push({id,label:name});
  examples.unshift({label:'DUO virtual bench',id:'robot-duo'});
  examples.push({label:'Pico 2 · Sweep an SG90',id:'electronics_raspberry_pi_pico2--motor_sg90'});
  examples.push({label:'Pico 2 · Warm target motion',id:'electronics_raspberry_pi_pico2--electronics_hc_sr501'});
  examples.unshift({label:'PIP · Hopping chick',id:'chick'});
  examples.push({label:'STRIDE · 8 servos',id:'robot-stride'});

  const nativeRovers=['rat01','rat01-mini','rat01-sprint'];
  for (const [i,id] of nativeRovers.entries())
    examples.push({id,label:'ESP32-S3 · '+['RAT-01 with twin LiDAR','RAT-01 Mini · four wheels','RAT-01 Sprint · two wheels'][i]});
  const controllers=DeckCapabilities.controllers;
  const boardRow=({board})=>[board.short,board.key];
  const espBoards=controllers.filter(d=>d.board.program.esp).map(boardRow);
  const serialBase='electronics_d1_mini_esp8266_usb_c--motor_sg90';
  const serialServo={id:'simulation-serial-servo',name:'D1 Mini · serial servo control',image:'motor_sg90',
    group:'Simulation examples',info:'Send L, C or R and watch the SG90 move.'};
  examples.unshift({id:serialServo.id,label:serialServo.name});
  for (const [name,board] of espBoards) for (const [label,device] of [
    ['Read a resistor divider','resistor'],
    ['Grounded switch','electronics_kcd1'],['Blink','electronics_mb102_breadboard'],['Sweep an SG90','motor_sg90'],['Motion','electronics_hc_sr501'],
    ['Gyroscope','electronics_mpu6050_gy521_compact'],['OLED bar','display_ssd1306_096'],
    ['Matrix','display_max7219_8x8'],['Matrix chain','display_max7219_8x8--chain']
  ]) examples.push({label:name+' · '+label,id:'electronics_'+board+'--'+device});

  const boards=controllers.filter(d=>d.kind!=='pi').map(boardRow);
  for (const [label,device] of [
    ['Grove 16×2 LCD','display_grove_lcd_16x2_white_blue'],['OLED bar','display_ssd1306_096'],
    ['ST7789 color bars','display_st7789_130'],['Four-digit clock','electronics_hw069_tm1637'],
    ['Matrix','display_max7219_8x8'],['Matrix chain','display_max7219_8x8--chain'],
    ['RGB panel 8×8','display_ws2812b_8x8'],['RGB panel 16×16','display_ws2812b_16x16'],
    ['RGB panel 8×32','display_ws2812b_8x32'],['ESP32 text display','electronics_esp32_2432s028r'],
    ['L76K satellite fix','electronics_l76k_gnss'],['433 MHz receiver','electronics_433mhz_receiver'],
    ['433 MHz transmitter','electronics_433mhz_transmitter'],['Player commands','electronics_mp3_tf_16p'],
    ['Stereo player commands','electronics_hw104_pam8403']
  ]) for (const [name,board] of boards) {
    const id='electronics_'+board+'--'+device;
    if (!examples.some(e=>e.id===id)) examples.push({id,label:name+' · '+label});
  }
  const budgetBase='electronics_raspberry_pi_pico2--display_ws2812b_8x8';
  const budget={id:'simulation-power-pixels',name:'Pico 2 · RGB power budget',image:'display_ws2812b_8x8',
    group:'Simulation examples',info:'Vary brightness and watch the 5 V panel supply.'};
  examples.unshift({id:budget.id,label:budget.name},{id:sag.id,label:sag.name});
  const meters=boards.map(([name,board])=>{
    const base='electronics_'+board+'--electronics_bh1750_gy302';
    return {id:'simulation-lux-'+board,name:name+' · Light meter with LCD',base,image:'display_grove_lcd_16x2_white_blue',
      group:'Simulation examples',info:'A BH1750 and a Grove text display share the controller bus.'};
  });
  for (const {id,name} of meters) examples.push({id,label:name});
  const scenes=[
    ['sonar-scan','Nano V3 · Sweep an ultrasonic sensor','electronics_arduino_nano_v3--electronics_hc_sr04','electronics_hc_sr04'],
    ['pico-obstacle','Pico 2 · Distance-controlled servo','electronics_raspberry_pi_pico2--electronics_vl53l0x','electronics_vl53l0x'],
    ['duo-obstacle','DUO · Obstacle stop','robot-duo','robot-duo']
  ].map(([key,name,template,image])=>({id:'simulation-'+key,template,image,name,
    group:'Simulation examples',info:'Interactive target · '+name}));
  for (const {id,name} of scenes) examples.push({id,label:name});
  for (const [label,device] of [
    ['VL53L0X distance','vl53l0x'],['HC-SR04 ultrasound','hc_sr04'],['BH1750 light','bh1750_gy302'],
    ['BMP180 weather','bmp180_gy68'],['QMC5883L compass','gy271_qmc5883l'],['AS5600 angle','as5600'],
    ['Rain plate','rain_sensor_yl83'],['Sound threshold','sound_lm393'],['Vibration','grove_piezo_vibration']
  ]) for (const [name,board] of boards)
    examples.push({label:name+' · '+label,id:'electronics_'+board+'--electronics_'+device});

  const rovers=[
    ['sprint','Nano V3 · Sprint two-wheel stop','rat01-sprint','arduino_nano_v3'],
    ['mini','Pico 2 · Mini four-wheel stop','rat01-mini','raspberry_pi_pico2'],
    ['rat','Pico 2 · RAT-01 two-wheel stop','rat01','raspberry_pi_pico2']
  ].map(([key,name,image,host])=>{
    const template='electronics_'+host+'--electronics_hc_sr04';
    return {id:'simulation-rover-'+key,name,image,template,
      group:'Simulation examples',info:'RAT-01 running gear · substitute controller and ultrasonic stop'};
  });
  for (const {id,name} of rovers) examples.push({id,label:name});
  for (const [label,device] of [
    ['TT motor','motor_tt_dual_shaft'],['N20 encoder','motor_n20_encoder'],['N20 lead screw','motor_n20_m4_55'],
    ['N20 gearbox','motor_n20'],['JGY-370 worm drive','motor_jgy370'],
    ['DRV8833 motor pair','electronics_drv8833'],['TB6612FNG motor pair','electronics_tb6612fng'],
    ['L9110S motor pair','electronics_l9110s'],['N20 · TB6612FNG','motor_n20--tb'],
    ['N20 encoder · TB6612FNG','motor_n20_encoder--tb'],['N20 screw · TB6612FNG','motor_n20_m4_55--tb']
  ]) for (const [name,board] of boards)
    examples.push({label:name+' · '+label,id:'electronics_'+board+'--'+device});

  // The catalog is the inventory. Keep the curated labels above, and
  // include every other pairing, including supply variants and bench tests.
  boards.push(...controllers.filter(d=>d.kind==='pi').map(boardRow));
  // The curated pairings are the ones checked against the sketch compiler.
  const guideCandidates=new Set([motion,...examples.map(e=>e.id)]);
  for (const id of Object.keys(lib.entries)) {
    if (!id.includes('--') || guideCandidates.has(id)) continue;
    const [host,device,variant]=id.split('--');
    const name=boards.find(([,key])=>host==='electronics_'+key)?.[0]||title(host);
    examples.push({id,label:name+' · '+title(device)+(variant?' · '+suffix[variant]:'')});
  }
  // Motion has a dedicated button in the gallery and a normal entry in
  // Code Studio. Connection tests have no program for the IDE to edit.
  const motionExample={id:motion,label:'Motion sensor'};
  const blink='electronics_arduino_nano_v3--electronics_mb102_breadboard';
  function exampleGroups({programmable=false}={}) {
    const items=programmable?programs:gallery;
    const groups=new Map();
    for (const item of items) {
      const board=boards.find(([,id])=>item.id.startsWith('electronics_'+id+'--') || item.id==='simulation-lux-'+id);
      const group=board?board[0]+(item.fixture?' · Connection tests':''):'Experiments and robots';
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push(item);
    }
    return groups;
  }

  // Only new catalog examples can use their published sketch directly.
  // Personal rewiring must keep its own pin choices and source assignment.
  async function guideSketch(id) {
    if (!guideCandidates.has(id) || !id.includes('--') || !get(id)?.programmable) return;
    const [board,device,option]=id.split('--');
    if (DeckCapabilities.device(lib.version,board)?.board?.program.extension!=='.ino') return;
    await DeckResources.script('lib/wiring.js');
    const sketch=DeckWiring.profile(device).connect(DeckWiring.profile(board),option).example;
    if (sketch?.title.includes('Arduino')) return sketch.code;
  }
  // Opening the gallery or editing only wires needs no simulator scripts.
  async function modules() {
    await DeckResources.script('lib/simulation/modules.js');
    return DeckModules;
  }
  async function loadSimulator() { return (await modules()).simulator(); }
  async function loadModels() {
    const library=await modules();
    await Promise.all([library.loadModels(),library.load(['lib/simulation/physical','lib/simulation/mechanism'])]);
  }

  const inventory=new Map();
  const labels=new Map([...examples,motionExample].map(item=>[item.id,item.label]));
  function register(item,kind,base=item.id) {
    const {id}=item;
    if (inventory.has(id)) throw Error('Duplicate circuit template · '+id);
    const entry=lib.entries[id],fixture=!!entry?.fixture;
    inventory.set(id,Object.freeze({...item,kind,base,label:labels.get(id),
      bundle:lib.entries[base]?.bundle,guide:entry?.guide,fixture,programmable:labels.has(id) && !fixture}));
  }
  for (const [id,item] of Object.entries(lib.entries)) {
    const [host,device,variant] = id.split('--');
    const group = device ? DeckPages.entries[host].wire || title(host) : 'Robot assemblies';
    const name = device ? group+' → '+title(device) : item.label;
    register({id,name:name+(variant?' · '+(suffix[variant] || variant):''),image:device || host,group,
      info:device?item.label:'Assembly connections'},'catalog');
  }
  for (const item of [panTilt,gripper]) register(item,'servos');
  for (const item of scenes) register(item,'scene',item.template);
  for (const item of rovers) register(item,'rover',item.template);
  for (const item of meters) register(item,'meter',item.base);
  register(budget,'pixels',budgetBase);
  register(sag,'servos');
  register(serialServo,'serial',serialBase);
  const list=Object.freeze([...inventory.values()]);
  const get=id=>inventory.get(id);
  const sources=()=>list;
  const gallery=Object.freeze(examples.map(({id})=>get(id)));
  const programs=gallery.concat(get(motion)).filter(item=>item.programmable);
  function circuitFor(configuration) {
    if (configuration.kind==='mechanics') return;
    const template=get(configuration.template);
    if (!template?.programmable) throw Error('Missing programmable circuit for '+configuration.label+'.');
    return template;
  }
  function forModel(record,id) {
    return circuitFor(DeckModelSimulations.select(record,id));
  }
  function configure(data,configuration) {
    const settings=data.layout.simulation??={};
    if (configuration.duo) settings.duo=DeckRobotProject.duo(configuration.duo);
    if (configuration.floor==='flat') settings.terrain=DeckFlatFloor();
    if (configuration.scene) Object.assign(settings,DeckMovingScene(configuration.scene,settings.drivetrain));
    return data;
  }
  async function modelSimulation(resolved,revision,id) {
    const record={...revision,source:resolved.sourceId,model:resolved.model};
    const configuration=DeckModelSimulations.select(record,id);
    const template=circuitFor(configuration);
    if (!template) throw Error(DeckModelSimulations.describe(record).reason ||
      'There is no suggested wiring for this build. Choose compatible wiring and check the assignments.');
    const data=await project(await clone(template.id),record,resolved);
    return {configuration,data:configure(data,configuration)};
  }
  function blank() {
    const data=B.create(lib);
    data.layout.simulation={components:true};
    return P.prepare(data);
  }
  async function servos(pair) {
    await Promise.all([loadSimulator(),loadModels()]);
    const data=B.create(lib);
    data.source=pair.id;
    const host=B.add(data,lib,'electronics_arduino_nano_v3'),usb=B.add(data,lib,'usb');
    const power=B.add(data,lib,'power',{voltageV:4.8});
    B.connect(data,lib,[usb,'usb'],[host,'usb']);
    B.connect(data,lib,[power,'−'],[host,'4']);
    const source=DeckModelSimulations.sourceForTemplate(pair.id);
    const {channels}=DeckRobotConfigs.get(source);
    for (const [index,id] of channels.entries()) {
      const no=DeckCapabilities.current('electronics_arduino_nano_v3').board.pins[9+index];
      data.circuit.instances.push({id,definition:'motor_sg90'});
      data.layout.positions[B.positionKey(id)]=[0,0];
      B.connect(data,lib,[id,'PWM'],[host,no]);
      B.connect(data,lib,[id,'+'],[power,'+']);
      B.connect(data,lib,[id,'GND'],[power,'−']);
    }
    data.layout.simulation={components:true,assembly:DeckMechanism.capture(
      modelCatalog[source],source,data.circuit.instances,DeckPages.entries)};
    if (pair.id===sag.id) data.layout.simulation.power={sources:[
      {id:power,feedback:true,resistanceOhm:2,limitMa:500}
    ]};
    return P.prepare(data);
  }
  async function clone(id) {
    const pick=get(id);
    if (!pick) throw Error('Unknown circuit template.');
    if (pick.kind==='servos') return servos(pick);
    await DeckResources.script('circuits/'+pick.bundle+'.js');
    const doc=DeckCircuitDocuments.get(pick.base);
    if (!doc) throw Error('Missing circuit template.');
    const data=B.create(lib,doc);
    data.source=id;
    if (pick.kind==='rover' || pick.kind==='catalog' && pick.bundle==='robots')
      return robot(data,pick);
    if (pick.kind==='serial') data.layout.simulation={components:true,serialServo:true};
    if (pick.kind==='meter') lightMeter(data,pick,doc);
    if (pick.kind==='scene') scene(data,pick,doc);
    if (pick.kind==='pixels') {
      const supply=doc.instances.find(p=>p.definition==='power');
      data.layout.simulation={components:true,pixelSweep:true,power:{sources:[
        {id:supply.id,limitMa:200,capacityMah:1000,resistanceOhm:.2}
      ]}};
    }
    return P.prepare(data);
  }

  function lightMeter(data,pick,doc) {
    const lcd=B.add(data,lib,pick.image);
    const host=doc.instances.find(p=>p.id==='controller');
    const {scl,sda,five,g}=lib.definitions[host.definition].routes;
    // The Nano's LCD is upstream of the sensor's 3.3 V level converter.
    const nano=DeckCapabilities.device(lib.version,host.definition).kind==='nano';
    const pins=nano?[scl,sda,five,g]:['3','4','1','2'];
    pins.forEach((pad,i)=>{
      const endpoint=nano?['controller',pad]:['bh1750_gy302',pad];
      B.connect(data,lib,[lcd,String(i+1)],endpoint);
    });
    data.layout.simulation={components:true};
  }

  async function robot(data,pick) {
    await loadSimulator();
    const id=DeckModelSimulations.sourceForTemplate(pick.id),preset=DeckRobotConfigs.get(id);
    if (preset?.mobile) {
      await loadModels();
      const model=modelCatalog[id];
      if (pick.kind==='rover') return DeckRobotProject.example(data,pick,model,lib);
      if (preset.rover) return DeckRobotProject.setup(data,model,lib);
      const mobile=preset.mode?DeckMobileDefaults(preset.mobile,true):undefined;
      data.layout.simulation={components:!preset.mode,...(mobile?{mobile}:{}),
        assembly:DeckMechanism.capture(model,id,data.circuit.instances,DeckPages.entries)};
    }
    return P.prepare(data);
  }

  function scene(data,pick,doc) {
    if (pick.base==='robot-duo') {
      data.layout.simulation={guard:true};
      return;
    }
    const scan=pick.image==='electronics_hc_sr04';
    const sensor=doc.instances.find(p=>p.definition===pick.image);
    const motor=B.add(data,lib,'motor_sg90'),power=B.add(data,lib,'power',{voltageV:4.8});
    B.connect(data,lib,[power,'−'],['controller',scan?'4':'8']);
    B.connect(data,lib,[motor,'PWM'],['controller',scan?'11':'9']);
    B.connect(data,lib,[motor,'+'],[power,'+']);
    B.connect(data,lib,[motor,'GND'],[power,'−']);
    data.layout.simulation=scan?{components:true,environment:{wall:1250,side:180,width:220},
      followers:[{id:sensor.id,servo:motor}]}:{components:true,obstacle:true};
  }

  // Starting from My Models creates a new circuit. Never mutate the
  // chosen wiring template, personal circuit, or the user's source model.
  async function project(template,record,resolved) {
    await Promise.all([loadSimulator(),loadModels()]);
    const data=structuredClone(template),parts=data.circuit.instances;
    const {model,source}=record;
    const next=resolved?DeckMechanism.captureResolved(resolved,parts,DeckPages.entries):
      DeckMechanism.capture(model,source||model.id,parts,DeckPages.entries);
    DeckRobotProject.identify(next,record);
    const settings=data.layout.simulation;
    const previous=settings?.assembly;
    // A suggested wiring supplies the electronics only. A draft can have
    // new joints even when it still carries the catalog model ID.
    if (resolved && parts.some(part=>!B.isBoard(lib,part))) {
      const expected=previous||DeckMechanism.capture(modelCatalog[source],source,parts,DeckPages.entries);
      const lost=DeckRobotProject.lostBindings(expected,next);
      if (lost.length) throw Object.assign(
        Error('Suggested wiring needs '+lost.join(', ')+'. Restore these parts or create a personal circuit and review its assignments.'),
        {code:'MISSING_BINDINGS',lost});
    }
    const assembly=!resolved && previous?.model===model.id?DeckMechanism.refresh(previous,next,parts):next;
    data.layout.simulation=DeckRobotProject.link(settings,assembly,parts);
    return data;
  }
  // The virtual source defaults to A1 and A6. Seat both 1 kΩ resistors
  // on the board, sharing the strip at column 5. E9 returns to E6.
  function divider() {
    const data=P.prepare(B.create(lib));
    for (const socket of ['B1','D5']) {
      const id=P.add(data,'resistor',{resistanceOhm:1000});
      P.mount(data,id,'breadboard',socket);
    }
    P.connect(data,['breadboard','E9'],['breadboard','E6'],{color:B.colors[5]});
    return data;
  }

  // A1 → R → A5 → C → A6. The Nano variant replaces the virtual
  // clips with D9 and ground, and reads the center strip on A0.
  function transient(kind) {
    const data=P.prepare(B.create(lib));
    const coil=kind==='rlc';
    function insert(definition,socket,parameters) {
      const id=P.add(data,definition,parameters);
      P.mount(data,id,'breadboard',socket);
      return id;
    }
    const id=insert('resistor','B1',{resistanceOhm:coil?30:1000});
    insert('capacitor','D5',{capacitanceF:.0001});
    if (kind==='nano-rc') {
      const nano=P.add(data,'electronics_arduino_nano_v3'),usb=P.add(data,'usb');
      for (const [pin,socket,color] of [['12','A1',0],['19','A5',2],['4','A6',5],['usb',null,4]]) {
        P.connect(data,[nano,pin],socket?['breadboard',socket]:[usb,'usb'],{color:B.colors[color]});
      }
    }
    const electrical={...DeckElectrical.defaults};
    if (coil) Object.assign(electrical,{stepUs:50,windings:[{id,mH:1000}]});
    data.layout.simulation={electrical};
    return data;
  }

  function laboratory(kind) {
    if (kind==='divider') return divider();
    if (['rc','rlc','nano-rc'].includes(kind)) return transient(kind);
    throw Error('Unknown laboratory circuit.');
  }

  // Featured projects may add a physical world or a complete DUO setup.
  // Never apply those settings to the underlying general-purpose template.
  let featured;
  function starters() {
    function model(source,id) {
      const configuration=DeckModelSimulations.select({source},id);
      return {id:configuration.template,scene:configuration.scene,configuration};
    }
    return featured??=Object.freeze([
      [model('robot-pan-tilt'),'Pan and tilt','Drive two SG90 servos and inspect the moving camera mount.'],
      [{id:motion},'Motion detector','Trigger the sensor, probe the Nano and read serial output.'],
      [model('robot-duo'),'DUO biped','Choose a virtual controller and run six servos with IMU feedback. Compare two gaits in Validate DUO.'],
      [model('rat01-sprint','push'),'Rover push','Follow a rover pushing a ball and compare different loads.'],
      [{id:'simulation-pico-obstacle',scene:'cross'},'Rolling obstacle','Roll a ball through a range beam and see the Pico drive a servo.'],
      [{id:'rc'},'RC charging','Step through a 100 µF capacitor charging through 1 kΩ. Switch the lead to ground to discharge.'],
      [{id:'rlc'},'RLC ringing','Watch energy move between a winding and a capacitor. Change the resistance to damp the oscillation.'],
      [{id:'nano-rc'},'Nano RC filter','Read a charging capacitor on A0. Edit the Arduino sketch to try a PWM input on D9.'],
      [{id:'divider'},'Voltage divider','Measure 2.5 V at A5, then try a square wave with the signal generator.']
    ].map(([item,label,description])=>Object.freeze({...item,label,description})));
  }
  async function starter(id) {
    const item=starters().find(s=>s.id===id);
    if (!item) throw Error('Unknown workbench example.');
    if (!get(id)) {
      if (id!=='divider') await loadSimulator();
      return laboratory(id);
    }
    const data=await clone(id);
    if (!item.configuration && !item.scene) return data;
    await loadSimulator();
    return configure(data,item.configuration||item);
  }

  // Expose immutable descriptions. Every builder returns fresh circuit data.
  return Object.freeze({get,sources,examples:gallery,exampleGroups,motion,blink,guideSketch,
    blank,clone,forModel,project,modelSimulation,get starters(){return starters();},starter,laboratory,loadSimulator,loadModels,title});
})();
