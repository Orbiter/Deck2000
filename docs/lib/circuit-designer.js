'use strict';

const DeckCircuitDesigner = (() => {
  const B = DeckBoard, P = DeckPlacement, V = DeckBoardView, lib = DeckCircuitCatalog;
  const $ = selector=>document.querySelector(selector);
  const title = id=>DeckPages.entries[id]?.short || ({
    power:'DC source',meter:'Meter',usb:'USB supply',led:'LED',level:'Level translator',
    'protected-3s':'Protected 3S pack',junction:'Junction',pack:'Battery pack',dual:'DC motor pair'
  })[id] || id.replaceAll(/[-_]/g,' ').replace(/^\w/,s=>s.toUpperCase());
  const check = data=>{
    const results=B.check(data,lib,DeckCircuit);
    P.validate(data);
    return results;
  };
  const count = (items,label)=>items.length+' '+label+(items.length===1?'':'s');
  const info = ({circuit:c,layout})=>(layout?.simulation?.assembly?.name?layout.simulation.assembly.name+' · ':'')+
    count(c.instances,'component')+' · '+count(c.links.filter(l=>l.kind!=='seat'),'connection');
  const suffix = {chain:'Chained modules',holder:'Battery holder',bench:'Bench supply',pca:'PCA9685',tb:'TB6612FNG'};
  const templates = new Map();
  const example = 'electronics_arduino_nano_v3--electronics_hc_sr501';
  const panTilt={id:'simulation-pan-tilt',name:'Pan and tilt · two SG90s',image:'robot-pan-tilt',
    group:'Simulation examples',info:'Nano V3 · camera head with two adjustable joints'};
  const sag={...panTilt,id:'simulation-servo-sag',name:'Pan and tilt · supply sag',
    info:'Two SG90s share a resistive supply. Compare the voltage and joint motion.'};
  const gripper={id:'simulation-twin-gripper',name:'Twin gripper · two SG90s',image:'robot-twin-gripper',
    group:'Simulation examples',info:'Nano V3 · independent mirrored jaws'};
  const examples = [
    ['Sweep an SG90','motor_sg90'],
    ['Blink an LED','electronics_mb102_breadboard'],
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
  const espBoards=[['ESP32-S3-DevKitC-1','esp32_s3_devkitc_1'],['Heltec V4.2','heltec_wifi_lora_32_v4']];
  espBoards.push(['D1 Mini USB-C','d1_mini_esp8266_usb_c'],['D1 Mini Lite','d1_mini_lite_esp8285'],
    ['NodeMCU LoLin V3','nodemcu_lolin_v3'],['ESP-12E','esp12e_esp8266']);
  const serialBase='electronics_d1_mini_esp8266_usb_c--motor_sg90';
  const serialServo={id:'simulation-serial-servo',name:'D1 Mini · serial servo control',image:'motor_sg90',
    group:'Simulation examples',info:'Send L, C or R and watch the SG90 move.',bundle:lib.entries[serialBase].bundle};
  examples.unshift({id:serialServo.id,label:serialServo.name});
  for (const [name,board] of espBoards) for (const [label,device] of [
    ['Grounded switch','electronics_kcd1'],['Blink','electronics_mb102_breadboard'],['Sweep an SG90','motor_sg90'],['Motion','electronics_hc_sr501'],
    ['Gyroscope','electronics_mpu6050_gy521_compact'],['OLED bar','display_ssd1306_096'],
    ['Matrix','display_max7219_8x8'],['Matrix chain','display_max7219_8x8--chain']
  ]) examples.push({label:name+' · '+label,id:'electronics_'+board+'--'+device});

  const boards=[['Nano V3','arduino_nano_v3'],['Pico 2','raspberry_pi_pico2'],...espBoards];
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
    group:'Simulation examples',info:'Vary brightness and watch the 5 V panel supply.',bundle:lib.entries[budgetBase].bundle};
  examples.unshift({id:budget.id,label:budget.name},{id:sag.id,label:sag.name});
  const meters=boards.map(([name,board])=>{
    const base='electronics_'+board+'--electronics_bh1750_gy302';
    return {id:'simulation-lux-'+board,name:name+' · Light meter with LCD',base,image:'display_grove_lcd_16x2_white_blue',
      group:'Simulation examples',info:'A BH1750 and a Grove text display share the controller bus.',bundle:lib.entries[base].bundle};
  });
  for (const {id,name} of meters) examples.push({id,label:name});
  const scenes=[
    ['sonar-scan','Nano V3 · Sweep an ultrasonic sensor','electronics_arduino_nano_v3--electronics_hc_sr04','electronics_hc_sr04'],
    ['pico-obstacle','Pico 2 · Distance-controlled servo','electronics_raspberry_pi_pico2--electronics_vl53l0x','electronics_vl53l0x'],
    ['duo-obstacle','DUO · Obstacle stop','robot-duo','robot-duo']
  ].map(([key,name,template,image])=>({id:'simulation-'+key,template,image,name,
    group:'Simulation examples',info:'Interactive target · '+name,bundle:lib.entries[template].bundle}));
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
    return {id:'simulation-rover-'+key,name,image,template,bundle:lib.entries[template].bundle,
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
  boards.push(...[['2B','2b'],['3B','3b'],['4B','4b'],['5','5'],['Zero 2 W','zero2w']]
    .map(([name,id])=>['Raspberry Pi '+name,'raspberry_pi_'+id]));
  const guideCandidates=new Set([example,...examples.map(e=>e.id)]);
  const connectionTests=new Set([
    'electronics_header_1x20','electronics_header_1x8','electronics_usb_a_2_wire','electronics_3s_18650_holder',
    'electronics_18650_battery_shield_v3','electronics_18650_battery_shield_v8','electronics_18650_battery_shield_v9',
    'electronics_lm2596','electronics_mt3608','electronics_d24v50f5','electronics_tp4056_usb_c','electronics_usb_c_pd_trigger_dip',
    'electronics_ov5647_wide','display_hdmi_9inch_pcb800168','display_hdmi_9inch_pcb800168_compact',
    'display_raspberry_pi_touch_2_5inch','display_raspberry_pi_touch_2_7inch'
  ]);
  for (const id of Object.keys(lib.entries)) {
    if (!id.includes('--') || guideCandidates.has(id)) continue;
    const [host,device,variant]=id.split('--'),fixture=connectionTests.has(device);
    const name=boards.find(([,key])=>host==='electronics_'+key)?.[0]||title(host);
    examples.push({id,fixture,label:name+' · '+title(device)+(variant?' · '+suffix[variant]:'')});
  }
  // Keep the guided scenes together, followed by one section per board.
  function exampleGroups(items=examples) {
    const groups=new Map();
    for (const item of items) {
      const board=boards.find(([,id])=>item.id.startsWith('electronics_'+id+'--') || item.id==='simulation-lux-'+id);
      const group=board?board[0]+(item.fixture?' · Connection tests':''):'Experiments and robots';
      if (!groups.has(group)) groups.set(group,[]);
      groups.get(group).push(item);
    }
    return groups;
  }

  const dependencies=new Map();
  function load(src) {
    if (!dependencies.has(src)) dependencies.set(src,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.async=false;
      script.onload=resolve;
      script.onerror=()=>reject(Error('Could not load '+src+'. Check the offline library.'));
      script.src=src+'.js';
      document.head.append(script);
    }));
    return dependencies.get(src);
  }
  // Only new catalog examples can use their published sketch directly.
  // Personal rewiring must keep its own pin choices and source assignment.
  async function guideSketch(id) {
    if (!id.includes('--') || !guideCandidates.has(id)) return;
    const [board,device,option]=id.split('--');
    if (board==='electronics_raspberry_pi_pico2') return;
    await load('lib/wiring');
    const sketch=DeckWiring.profile(device).connect(DeckWiring.profile(board),option).example;
    if (sketch?.title.includes('Arduino')) return sketch.code;
  }
  function loadModels() {
    return Promise.all(['lib/three.min','lib/assembly','lib/catalog','lib/mechanics',
      'parts/catalog','components/catalog','models/catalog'].map(load));
  }
  function loadSimulator() {
    return Promise.all(['nano-program','avr','breadboard','network','power','power-view','esp32','esp8266','instruments','fixtures','interface-plan','peripherals','interface-programs','interface-view','behaviors','duo-leg','servos','leg','robot','leg-view','duo-plan','duo-program','duo','mpu6050','controller','environment','sensors','sensor-programs','mobile','mobile-view','dc-plan','dc-programs','drivetrain','dc-view','components','shapes','runtime','mechanism','mechanism-view','servo-view','environment-view','engine','recording','study','study-view','sketch','source','panel'].map(name=>load('lib/simulation/'+name)));
  }

  function sources() {
    return Object.entries(lib.entries).map(([id,item])=>{
      const [host,device,variant] = id.split('--');
      const group = device ? DeckPages.entries[host].wire || title(host) : 'Robot assemblies';
      const name = device ? group+' → '+title(device) : item.label;
      return {id,name:name+(variant?' · '+(suffix[variant] || variant):''),image:device || host,group,
        info:device?item.label:'Assembly connections',bundle:item.bundle};
    }).concat(panTilt,gripper,scenes,rovers,meters,budget,sag,serialServo);
  }
  async function clone(pick) {
    const pair=[panTilt,gripper,sag].find(p=>p.id===pick.id);
    if (pair) {
      await Promise.all([loadSimulator(),loadModels()]);
      const data=B.create(lib);
      data.source=pair.id;
      const host=B.add(data,lib,'electronics_arduino_nano_v3'),usb=B.add(data,lib,'usb');
      const power=B.add(data,lib,'power');
      data.circuit.instances.find(p=>p.id===power).parameters={voltageV:4.8};
      B.connect(data,lib,[usb,'usb'],[host,'usb']);
      B.connect(data,lib,[power,'−'],[host,'4']);
      const channels=pair===gripper?[['servo-a','12'],['servo-b','13']]:[['pan','12'],['tilt','13']];
      for (const [id,no] of channels) {
        data.circuit.instances.push({id,definition:'motor_sg90'});
        data.layout.positions[B.positionKey(id)]=[0,0];
        B.connect(data,lib,[id,'PWM'],[host,no]);
        B.connect(data,lib,[id,'+'],[power,'+']);
        B.connect(data,lib,[id,'GND'],[power,'−']);
      }
      data.layout.simulation={components:true,assembly:DeckMechanism.capture(
        modelCatalog[pair.image],pair.image,data.circuit.instances,DeckPages.entries)};
      if (pair===sag) data.layout.simulation.power={sources:[
        {id:power,feedback:true,resistanceOhm:2,limitMa:500}
      ]};
      return P.prepare(data);
    }
    if (!templates.has(pick.bundle)) templates.set(pick.bundle,new Promise((resolve,reject)=>{
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = ()=>{templates.delete(pick.bundle); reject(Error('Could not load this circuit bundle.'));};
      script.src = 'circuits/'+pick.bundle+'.js';
      document.head.append(script);
    }));
    await templates.get(pick.bundle);
    const scene=scenes.find(s=>s.id===pick.id),rover=rovers.find(s=>s.id===pick.id);
    const meter=meters.find(s=>s.id===pick.id);
    const doc = DeckCircuitDocuments.get(pick.id===serialServo.id?serialBase:pick.id===budget.id?budgetBase:scene?.template||rover?.template||meter?.base||pick.id);
    if (!doc) throw Error('Missing circuit template.');
    const data=B.create(lib,doc);
    if (pick.id===serialServo.id) {
      data.source=serialServo.id;
      data.layout.simulation={components:true,serialServo:true};
    }
    if (pick.id===budget.id) {
      data.source=budget.id;
      const supply=doc.instances.find(p=>p.definition==='power');
      data.layout.simulation={components:true,pixelSweep:true,power:{sources:[
        {id:supply.id,limitMa:200,capacityMah:1000,resistanceOhm:.2}
      ]}};
    }
    if (meter) {
      data.source=meter.id;
      const lcd=B.add(data,lib,meter.image);
      const host=doc.instances.find(p=>p.id==='controller');
      const labels=lib.definitions[host.definition].contacts;
      // The Nano's LCD is upstream of the sensor's 3.3 V level converter.
      const nano=host.definition==='electronics_arduino_nano_v3';
      const pins=nano?['A5','A4','5V','GND']:['3','4','1','2'];
      pins.forEach((pad,i)=>{
        const endpoint=nano?['controller',Object.keys(labels).find(k=>labels[k].label===pad)]:['bh1750_gy302',pad];
        B.connect(data,lib,[lcd,String(i+1)],endpoint);
      });
      data.layout.simulation={components:true};
    }
    if (nativeRovers.includes(pick.id)) {
      await Promise.all([loadSimulator(),loadModels()]);
      return DeckRoverSetup(data,modelCatalog[pick.id],lib);
    }
    if (rover) {
      await Promise.all([loadSimulator(),loadModels()]);
      return DeckRoverExample(data,rover,modelCatalog[rover.image],lib);
    }
    if (scene) {
      data.source=scene.id;
      if (scene.template==='robot-duo') data.layout.simulation={guard:true};
      else {
        const scan=scene.image==='electronics_hc_sr04';
        const sensor=doc.instances.find(p=>p.definition===scene.image);
        const motor=B.add(data,lib,'motor_sg90'),power=B.add(data,lib,'power');
        data.circuit.instances.find(p=>p.id===power).parameters={voltageV:4.8};
        B.connect(data,lib,[power,'−'],['controller',scan?'4':'8']);
        B.connect(data,lib,[motor,'PWM'],['controller',scan?'11':'9']);
        B.connect(data,lib,[motor,'+'],[power,'+']);
        B.connect(data,lib,[motor,'GND'],[power,'−']);
        data.layout.simulation=scan?{components:true,environment:{wall:1250,side:180,width:220},
          followers:[{id:sensor.id,servo:motor}]}:{components:true,obstacle:true};
      }
    }
    if (pick.id==='robot-stride' || pick.id==='chick') {
      await Promise.all([loadSimulator(),loadModels()]);
      const mobile=pick.id==='robot-stride'?DeckMobileDefaults('stride',true):undefined;
      data.layout.simulation={components:pick.id==='chick',...(mobile?{mobile}:{}),assembly:DeckMechanism.capture(
        modelCatalog[pick.id],pick.id,data.circuit.instances,DeckPages.entries)};
    }
    return P.prepare(data);
  }

  // Starting from My Models creates a new circuit. Never mutate the
  // chosen wiring template, personal circuit, or the user's source model.
  async function project(template,record) {
    await Promise.all([loadSimulator(),loadModels()]);
    const data=structuredClone(template),parts=data.circuit.instances;
    const {model,source,updated}=record;
    const next=DeckMechanism.capture(model,source||model.id,parts,DeckPages.entries);
    next.updated=updated;
    const settings=data.layout.simulation;
    const previous=settings?.assembly;
    const assembly=previous?.model===model.id?DeckMechanism.refresh(previous,next,parts):next;
    data.layout.simulation=DeckMechanism.link(settings,assembly,parts);
    return data;
  }
  async function copyProgram(vfs,previous,data) {
    // Open only the previous circuit's assigned file, with matching
    // controller and profile. Unassigned examples regenerate from the nets.
    const plan=DeckSimulation.plan(data.circuit,lib,data.circuit.states[0],false,data.layout.simulation);
    if (!plan.controller || plan.problem) throw Error('Resolve the circuit checks and select a controller program.');
    const from=DeckSources.open(vfs,previous,plan);
    const path=await from.read();
    if (!path) return;
    const target=DeckSources.open(vfs,data.id,plan);
    if (await target.read()) throw Error('This project already has a source assignment.');
    return target.copy(await from.source(path));
  }
  function adapter({add,button,list,edit,save}) {
    // A thumbnail contains hundreds of sockets. Keep only the ones near
    // the viewport in the DOM, including after filtering or reordering.
    const previews = new WeakMap();
    const observer = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        const data = previews.get(target);
        if (!isIntersecting) target.replaceChildren();
        else if (!target.childElementCount) V.draw(target,data,DeckCircuit.resolve(data.circuit,lib),{},title,true);
      }
    },{rootMargin:'350px'});
    function card(original) {
      const data=P.prepare(original);
      const row = add(list,'article');
      const preview = button(row,'',()=>edit(data.id),'preview panel circuit-preview');
      preview.setAttribute('aria-label','Open '+data.name);
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      preview.append(svg);
      const {x,y,w,h} = V.bounds(data);
      svg.setAttribute('viewBox',[x,y,w,h].join(' '));
      previews.set(svg,data);
      observer.observe(svg);
      const details = add(row,'div',null,'details');
      add(add(details,'h2'),'a',data.name,'open').href = '?edit='+data.id;
      add(details,'p',info(data),'specs');
      const parts = [...new Set(data.circuit.instances.filter(p=>!B.socket(p)).map(p=>title(p.definition)))];
      add(details,'p',parts.slice(0,3).join(' · ') || 'MB-102 breadboard','circuit-parts');
      button(details,'Edit circuit',()=>edit(data.id),'btn primary');
      return row;
    }
    function open(initial,persistence) {
      $('#gallery').hidden = true;
      const bench = $('#bench'), svg = $('#circuit-board'), hint = $('#board-hint');
      const state = $('#state'), scope = $('#wire-scope'), type = $('#wire-kind');
      const partChoice = $('#from-part'), pinChoice = $('#from-pin');
      const selected = {}, undo = [], redo = [];
      let data = P.prepare(initial), results = check(data), result = results[0], color=B.colors[0];
      let geometry,drag, camera={x:340,y:230,scale:1};
      const current = ()=>data.circuit;
      const parts = ()=>current().instances;
      const part = id=>parts().find(p=>p.id===id);
      const label = p=>p.id+' · '+(p.label || title(p.definition));
      const position = id=>data.layout.positions[B.positionKey(id)];
      function contact([id,no]) { return id+' / '+V.pinText(no,lib.definitions[part(id).definition].contacts[no]); }
      function tell(text,problem=false) {
        hint.textContent = text;
        hint.toggleAttribute('data-error',problem);
      }
      let simulation, loading;
      async function showSimulation() {
        try {
          loading ??= loadSimulator();
          await loading;
          if ($('#simulate').hidden) return;
          simulation ??= DeckSimulationPanel(svg,persistence,null,settings=>commit(next=>{
            next.layout.simulation=settings;
          }));
          simulation.inspect(current(),result.state,data.layout.simulation);
          tell('Select a contact to probe its net. Use Connections to edit wiring.');
        } catch (error) {
          $('#sim-problem').textContent=error.message;
          $('#sim-problem').hidden=false;
        }
      }
      function tab(name) {
        for (const b of bench.querySelectorAll('[data-tab]')) {
          const chosen = b.dataset.tab===name;
          b.setAttribute('aria-pressed',String(chosen));
          $('#'+b.dataset.tab).hidden = !chosen;
        }
        $('#inspect-body').scrollTop = 0;
        if (name==='simulate') showSimulation();
        else simulation?.hide();
      }
      function clear() { delete selected.part; delete selected.pin; delete selected.link; delete selected.probe; }
      function showCamera() {
        const w=svg.clientWidth/camera.scale, h=svg.clientHeight/camera.scale;
        if (w && h) svg.setAttribute('viewBox',[camera.x-w/2,camera.y-h/2,w,h].join(' '));
      }
      function fit() {
        const {x,y,w,h} = V.bounds(data);
        camera = {x:x+w/2,y:y+h/2,scale:Math.max(.01,Math.min(svg.clientWidth/w,svg.clientHeight/h,1.8))};
        showCamera();
      }
      function zoom(factor,dx=0,dy=0) {
        const scale = Math.max(.01,Math.min(5,camera.scale*factor));
        camera.x += dx*(1/camera.scale-1/scale);
        camera.y += dy*(1/camera.scale-1/scale);
        camera.scale=scale;
        showCamera();
      }
      function reveal(id) {
        const [x,y]=position(id),[w,h]=P.size(data,part(id));
        camera.x=x+w/2; camera.y=y+h/2;
        camera.scale=Math.max(.65,Math.min(1.35,svg.clientWidth/(w+70),svg.clientHeight/(h+60)));
        showCamera();
      }
      function draw() {
        geometry = V.draw(svg,data,result,selected,title);
        simulation?.inspect(current(),result.state,data.layout.simulation);
      }

      // Validate every state before committing a change. The workspace may
      // retain unresolved circuit warnings while the user reroutes a lead.
      function commit(change) {
        const next = structuredClone(data);
        try {
          change(next);
          const checked = check(next);
          undo.push(data);
          if (undo.length>80) undo.shift();
          redo.length=0;
          data=next;
          results=checked;
          save(data);
          clear();
          render();
          return true;
        } catch(e) { tell(e.message,true); return false; }
      }
      function history(from,to) {
        if (!from.length) return;
        to.push(data);
        data=from.pop();
        results=check(data);
        clear(); save(data); render();
      }
      function changePosition(id,x,y) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return draw();
        if (commit(next=>{P.move(next,id,[x,y]);})) {
          selected.part=id; inspectPart(); draw();
        } else draw();
      }
      function addComponent(definition) {
        let id;
        if (commit(next=>{id=P.add(next,definition);})) {
          selected.part=id;
          inspectPart(); draw();
          const [x,y]=position(id),[w,h]=P.size(data,part(id));
          if (Math.abs(x+w/2-camera.x)+w/2>svg.clientWidth/2/camera.scale ||
              Math.abs(y+h/2-camera.y)+h/2>svg.clientHeight/2/camera.scale) fit();
          const at=P.anchor(data,part(id));
          tell(at?'Inserted '+id+' at '+at.join(' / ')+'. Drag to change sockets.':
            P.geometry(data,part(id)).posts.length?'No free footprint. Move the part to an open strip.':
            B.socket(part(id))?'Added '+id+'.':lib.definitions[definition].isolated?DeckPages.entries[definition].wiring.summary:
            'External part · Select its contacts to wire it to the board.');
        }
      }
      function choosePart(id,focus=false) {
        id=P.owner(data,id)||id;
        clear(); selected.part=id; tab('components'); inspectPart(); wirePanel(); draw();
        if (focus) reveal(id);
        $('#component-detail').scrollIntoView({block:'nearest'});
        const p=part(id);
        tell(lib.definitions[p.definition].isolated?DeckPages.entries[p.definition].wiring.summary:
          label(p)+' · Select a terminal to start a connection.');
      }

      const group = $('#part-group'), search = $('#find-parts');
      const options = Object.keys(lib.definitions).map(id=>({
        id,name:title(id),words:[id,title(id),DeckPages.entries[id]?.name,DeckPages.entries[id]?.aliases].join(' ').toLowerCase(),
        group:lib.definitions[id].routes?'Controllers':DeckPages.entries[id]?'Devices':'Supporting parts'
      })).sort((a,b)=>a.name.localeCompare(b.name));
      for (const t of ['All components','Breadboard parts','Controllers','Devices','Supporting parts']) group.add(new Option(t,t));
      function showLibrary() {
        const container=$('#electronics');
        container.replaceChildren();
        const words=search.value.toLowerCase().trim().split(/\s+/);
        for (const o of options) {
          if (!(group.value==='All components' || group.value===o.group ||
            (group.value==='Breadboard parts' && DeckFootprints[o.id]?.posts.length)) || !words.every(w=>o.words.includes(w))) continue;
          const b=button(container,'',()=>addComponent(o.id),'add-part');
          b.dataset.definition=o.id;
          b.title='Add '+(DeckPages.entries[o.id]?.name || o.name);
          const src=DeckPages.previews[o.id]?.image;
          if (src) {
            const img=add(b,'img');
            img.alt=''; img.width=img.height=36; img.loading='lazy'; img.decoding='async'; img.src=src;
          }
          const caption=add(b,'span',o.name);
          const n=DeckFootprints[o.id]?.posts.length;
          add(caption,'small',n?n+' insertion pins':o.id===B.board?'400 sockets':
            lib.definitions[o.id].isolated?'Layout only':'External leads');
          add(b,'strong','+');
        }
        if (!container.childElementCount) add(container,'p','No matches. Try All components.');
      }

      function inspectPart() {
        const detail=$('#component-detail'), p=part(selected.part);
        detail.replaceChildren();
        detail.hidden=!p;
        if (!p) return;
        const id=p.id, page=DeckPages.entries[p.definition];
        add(detail,'h3',label(p));
        if (page?.massLabel) add(detail,'span',page.massLabel,'part-mass');
        if (page) {
          const link=add(detail,'a','Electronics reference ↗');
          link.href=page.path; link.target='_blank'; link.rel='noopener';
        }
        const form=add(detail,'form');
        function field(label,value,numeric=false) {
          const input=add(add(form,'label',label),'input');
          if (numeric) { input.type='number'; input.step='any'; }
          input.value=value??'';
          return input;
        }
        const name=field('Label',p.label);
        const [x,y]=position(id);
        const g=P.geometry(data,p),at=P.anchor(data,p),installed=P.seats(data,id);
        let left,top,boardChoice,hole;
        if (g.posts.length) {
          boardChoice=add(add(form,'label','Breadboard'),'select');
          boardChoice.add(new Option('Off board',''));
          for (const b of parts().filter(B.socket)) boardChoice.add(new Option(b.id,b.id));
          boardChoice.value=at?.[0]||'';
          hole=field('Socket for '+g.posts[0],at?.[1]||'');
          hole.placeholder='e.g. H2';
          hole.oninput=()=>{ if (hole.value && !boardChoice.value) boardChoice.value=parts().find(B.socket).id; };
          add(form,'p',at?'Move the first pin to shift the whole part. Jumpers stay in place.':
            'Enter a socket to insert the whole part. Fit compatible pins or headers first.');
        } else {
          left=field('Canvas X',x,true);top=field('Canvas Y',y,true);
          left.required=top.required=true;
          if (!B.socket(p)) add(form,'p',lib.definitions[p.definition].isolated?page.wiring.summary:'External component · Use leads or a cable.');
        }
        const fields={power:'voltageV',resistor:'resistanceOhm',capacitor:'capacitanceF','polarized-capacitor':'capacitanceF'};
        const units={voltageV:'Voltage (V)',resistanceOhm:'Resistance (Ω)',capacitanceF:'Capacitance (F)',
          ratingV:'Rating (V)',outputV:'Output (V)',lengthMm:'Length (mm)',tolerancePercent:'Tolerance (%)',
          minimumA:'Minimum current (A)',powerW:'Power (W)'};
        const values = new Map();
        const regulator=lib.definitions[p.definition].fixedRegulator;
        if (regulator) {
          const output=add(add(form,'label','Fixed module version'),'select');
          for (const v of regulator.outputsV) output.add(new Option(v+' V',v));
          output.value=p.parameters?.outputV ?? regulator.defaultV;
          output.required=true;
          values.set('outputV',output);
          add(form,'p','Choose the voltage printed on the installed part. Changing the version leaves the input supply and wiring unchanged. The reference test uses 3.3 V only.');
        }
        for (const key of new Set([...Object.keys(p.parameters||{}),fields[p.definition]].filter(Boolean))) {
          if (values.has(key)) continue;
          values.set(key,field(units[key] || key,p.parameters?.[key],true));
        }
        const actions=add(form,'div',null,'bench-buttons');
        add(actions,'button','Apply','btn primary').type='submit';
        button(actions,'Center',()=>reveal(id));
        if (!B.socket(p)) button(actions,at?'Turn 180°':'Rotate 90°',()=>{
          if (commit(next=>P.rotate(next,id))) choosePart(id);
        });
        if (at && !installed.some(l=>l.through)) button(actions,'Lift',()=>{
          if (commit(next=>P.lift(next,id))) { choosePart(id); fit(); }
        });
        if (!B.socket(p) || parts().filter(B.socket).length>1) button(actions,'Remove',()=>{
          const attached=current().links.filter(l=>[l.a,l.b,l.through].some(end=>end?.[0]===id));
          if (confirm('Remove '+id+', its '+count(attached,'connection')+' and associated checks?')) commit(next=>P.remove(next,id));
        },'btn delete-design');
        form.onsubmit=e=>{
          e.preventDefault();
          if (commit(next=>{
            const target=next.circuit.instances.find(p=>p.id===id);
            if (name.value.trim()) target.label=name.value.trim(); else delete target.label;
            for (const [key,input] of values) {
              if (input.value) (target.parameters??={})[key]=Number(input.value);
              else if (target.parameters) delete target.parameters[key];
            }
            if (boardChoice?.value) P.mount(next,id,boardChoice.value,hole.value.trim().toUpperCase());
            else if (at) P.lift(next,id);
            else if (left) P.move(next,id,[left.valueAsNumber,top.valueAsNumber]);
          })) choosePart(id,true);
        };
        if (installed.length) {
          const map=add(detail,'details');
          add(map,'summary',count(installed,'inserted pin'));
          for (const l of installed) button(map,V.pinText(l.a[1],lib.definitions[p.definition].contacts[l.a[1]])+
            ' → '+l.b[1]+(l.through?' via '+l.through.join('/'):''),
            ()=>pick(l.a),'wire-entry');
        }
        if (!lib.definitions[p.definition].isolated) button(detail,'Choose a contact',()=>{
          tab('wires'); partChoice.value=id; populatePins(); pinChoice.focus();
        });
      }
      function populatePins() {
        const p=part(partChoice.value);
        pinChoice.replaceChildren();
        if (!p) return;
        for (const [no,pin] of Object.entries(lib.definitions[p.definition].contacts))
          pinChoice.add(new Option(V.pinText(no,pin),no));
      }
      function pick(ref) {
        if (lib.definitions[part(ref[0]).definition].isolated) return tell('Keep both cell terminals isolated.',true);
        if (!selected.pin) {
          clear(); selected.pin=ref; tab('wires'); draw(); wirePanel();
          tell('From '+contact(ref)+' · Select a second contact or press Escape.');
          return;
        }
        const first=selected.pin;
        if (B.key(first)===B.key(ref)) return cancel();
        let link;
        const options={kind:type.value,color,state:scope.value==='one'?state.value:undefined};
        if (commit(next=>{link=P.connect(next,first,ref,options);})) {
          selectWire(link);
          if (results.some(r=>r.diagnostics.length)) tell('Connection added. Review the warnings in Checks.',true);
        }
      }
      function selectWire(id) {
        clear(); selected.link=id;
        tab('wires'); draw(); wirePanel();
        $('#link-detail').scrollIntoView({block:'nearest'});
        const l=result.links.find(l=>l.id===id);
        tell(contact(l.a)+' ↔ '+contact(l.b));
      }
      function cancel() { clear(); render(); }
      function wireEnd(ref) {
        const pins=P.connectedPosts(data,ref);
        return contact(ref)+(pins.length?' ('+pins.map(contact).join(', ')+')':'');
      }
      function listLinks() {
        const links=$('#links'), term=$('#wire-filter').value.toLowerCase().trim();
        links.replaceChildren();
        for (const l of result.links) {
          if (l.kind==='seat') continue;
          const text = [l.a,l.b].map(wireEnd).join(' ↔ ');
          if (!text.toLowerCase().includes(term)) continue;
          const b=button(links,text,()=>selectWire(l.id),'wire-entry');
          b.setAttribute('aria-pressed',String(selected.link===l.id));
          b.style.borderLeftColor=data.layout.colors[B.positionKey(l.id)] || B.colors[result.links.indexOf(l)%B.colors.length];
          b.title=l.kind+' · '+text;
        }
        if (!links.childElementCount) add(links,'p',term?'No matching links.':'No connections yet.');
      }
      function wirePanel() {
        const start=selected.pin;
        const link=result.links.find(l=>l.id===selected.link);
        const ref=start || link?.a;
        const net=$('#net'), detail=$('#link-detail');
        net.replaceChildren(); detail.replaceChildren();
        $('#pick-pin').textContent=start?'Connect to this contact':'Select contact';
        if (ref) {
          const pin=lib.definitions[part(ref[0]).definition].contacts[ref[1]];
          add(net,'strong',contact(ref));
          if (pin.note || pin.description) add(net,'p',pin.note || pin.description);
          const points=result.nets[result.index.get(B.key(ref))];
          if (points.length>1) add(net,'p','Connected net · '+points.join(', '));
          if (start) button(net,'Cancel connection',cancel);
        }
        const colors=$('#wire-colors');
        colors.replaceChildren();
        const currentColor=link ? data.layout.colors[B.positionKey(link.id)] || B.colors[result.links.indexOf(link)%B.colors.length] : color;
        B.colors.forEach((value,i)=>{
          const swatch=button(colors,'',()=>{
            color=value;
            if (link && commit(next=>{next.layout.colors[B.positionKey(link.id)]=value;})) selectWire(link.id);
            else wirePanel();
          },'swatch');
          swatch.style.background=value;
          swatch.setAttribute('aria-label',['Teal','Red','Blue','Violet','Ochre','Slate','Pink'][i]);
          swatch.setAttribute('aria-pressed',String(value===currentColor));
        });
        if (link) {
          add(detail,'strong',link.kind+' · '+(link.states?.join(', ') || 'all states'));
          add(detail,'p',[link.a,link.b].map(wireEnd).join(' ↔ '));
          if (link.kind==='wire') {
            const clips=P.freeClips(data);
            add(detail,'p','Keep high-current loads off the breadboard. Check the ratings of the board and jumpers.');
            const selector=add(add(detail,'label','Unused five-hole clip'),'select');
            for (const [i,[[board,a],[,b]]] of clips.entries()) selector.add(new Option(board+' · '+a+' – '+b,i));
            if (!clips.length) selector.add(new Option('No free clips',''));
            button(detail,'Route via breadboard',()=>{
              const [first,last]=clips[selector.selectedIndex];
              if (commit(next=>B.route(next,lib,link.id,first))) {
                selectWire(link.id);
                tell('Connected via '+contact(first)+' and '+contact(last)+'. Undo to restore the single wire.');
              }
            }).disabled=!clips.length;
          }
          button(detail,'Remove connection',()=>commit(next=>B.eraseLink(next,link.id)),'btn delete-design');
        }
        listLinks();
      }

      function checks() {
        const panel=$('#checks'), toggle=$('[data-tab="checks"]');
        const issues=results.flatMap(r=>r.diagnostics);
        panel.replaceChildren();
        toggle.textContent=issues.length?'Checks · '+issues.length:'Checks';
        toggle.toggleAttribute('data-error',!!issues.length);
        add(panel,'h3',issues.length?'Review these connections':'No known connection conflicts');
        add(panel,'p','Checks cover documented nets and requirements. They cannot establish electrical safety or predict circuit behavior.');
        if (current().scope==='continuity') add(panel,'p','Continuity test only. Keep the circuit unpowered.','design-problem');
        for (const issue of issues) {
          const message = issue.contacts.map(c=>Array.isArray(c)?contact(c):c).join(' ↔ ');
          const b=button(panel,issue.state+' · '+issue.rule.replaceAll('-',' ')+' · '+message,()=>{
            state.value=issue.state;
            clear();
            const endpoint=issue.contacts.find(Array.isArray);
            if (endpoint) { selected.probe=endpoint; reveal(endpoint[0]); }
            render(); tab('checks');
          },'wire-entry design-problem');
          b.title='Inspect in '+issue.state;
        }
        if (current().limitations.length) {
          add(panel,'h3','Source limitations');
          for (const note of current().limitations) add(panel,'p',note);
        }
        for (const bus of current().buses) {
          add(panel,'h3',bus.kind.toUpperCase()+' · expected lines');
          for (const l of bus.lines) add(panel,'p',l.role+' · '+l.contacts.map(contact).join(' ↔ '));
        }
        const used=new Set(B.inUse(result.links,lib).flatMap(l=>[l.a,l.b,l.through].filter(Boolean).map(B.key)));
        const nets=result.nets.filter(points=>points.length>1 && points.some(p=>used.has(p)));
        add(panel,'h3','Nets in '+result.state+' · '+nets.length);
        for (const points of nets) add(panel,'p',points.join(' · '));
      }
      function render() {
        result=results.find(r=>r.state===state.value) || results[0];
        $('#undo').disabled=!undo.length; $('#redo').disabled=!redo.length;
        $('#counts').textContent=count(parts(),'part')+' · '+count(result.links.filter(l=>l.kind!=='seat'),'lead')+' · '+count(P.seats(data),'inserted pin');
        const placed=$('#placed'), previous=partChoice.value;
        placed.replaceChildren();
        partChoice.replaceChildren();
        for (const p of parts()) {
          if (!lib.definitions[p.definition].isolated) partChoice.add(new Option(label(p),p.id));
          if (P.owner(data,p.id)) continue;
          const at=P.anchor(data,p);
          const b=button(placed,label(p)+(at?' · '+at[1]:''),()=>choosePart(p.id,true),'wire-entry');
          b.title='Locate '+label(p);
        }
        if (part(previous)) partChoice.value=previous;
        populatePins(); inspectPart(); wirePanel(); checks(); draw();
        tell(selected.pin?'From '+contact(selected.pin)+' · Choose another contact.':
          'Select two contacts to connect them. Select a wire to inspect it.');
      }
      function screen(e) {
        const rect=svg.getBoundingClientRect();
        return [e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2];
      }
      svg.onwheel=e=>{
        e.preventDefault();
        zoom(Math.exp(-Math.sign(e.deltaY)*.15),...screen(e));
      };
      svg.onpointerdown=e=>{
        if (!e.isPrimary || e.button!==0) return;
        svg.focus({preventScroll:true});
        const target=e.target;
        const id=target.closest('[data-part]')?.dataset.part || target.closest('[data-grip]')?.dataset.grip;
        drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,id,origin:id?[...position(id)]:[camera.x,camera.y],
          pin:target.closest('[data-end]')?.dataset.end,link:target.closest('[data-link]')?.dataset.link};
        svg.setPointerCapture(e.pointerId);
      };
      svg.onpointermove=e=>{
        if (!drag || e.pointerId!==drag.pointer) return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        if (!drag.moved && Math.hypot(dx,dy)<5) return;
        drag.moved=true;
        const [x,y]=drag.origin;
        if (drag.id) {
          drag.xy=[x+dx/camera.scale,y+dy/camera.scale].map(Math.round);
          const hit=P.preview(data,drag.id,drag.xy);
          geometry(drag.id,hit);
          const anchor=hit.targets?.values().next().value;
          tell(hit.error || (anchor?'Insert at '+anchor.join(' / '):'Move '+drag.id),!!hit.error);
        } else {
          camera.x=x-dx/camera.scale; camera.y=y-dy/camera.scale; showCamera();
        }
      };
      function stop(e,cancelled=false) {
        if (!drag || drag.pointer!==e.pointerId) return;
        const {id,moved,pin,link,xy}=drag;
        drag=null;
        if (id && moved) {
          if (cancelled) draw(); else changePosition(id,...xy);
        } else if (!cancelled && !moved) {
          if (pin && !$('#simulate').hidden && simulation?.probe(pin)) return;
          if (pin) pick([pin.slice(0,pin.indexOf('/')),pin.slice(pin.indexOf('/')+1)]);
          else if (link) selectWire(link);
          else if (id) choosePart(id);
          else cancel();
        }
      }
      svg.onpointerup=e=>stop(e);
      svg.onpointercancel=svg.onlostpointercapture=e=>stop(e,true);
      document.addEventListener('keydown',e=>{
        if (drag) return;
        const key=e.key.toLowerCase(), mod=e.ctrlKey || e.metaKey;
        if (mod && key==='s') { e.preventDefault(); persistence.flush(); return; }
        if (e.target.matches('input, select, textarea')) return;
        if (mod && key==='z') { e.preventDefault(); (e.shiftKey?$('#redo'):$('#undo')).click(); }
        if (key==='escape') cancel();
        if (e.target!==svg) return;
        if (key==='delete' && selected.link) commit(next=>B.eraseLink(next,selected.link));
        const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
        if (dir && selected.part) {
          e.preventDefault();
          changePosition(selected.part,...position(selected.part).map((v,i)=>v+dir[i]*(P.anchor(data,part(selected.part))?20:e.shiftKey?1:10)));
        }
      });

      $('#circuit-done').onclick=persistence.leave;
      $('#copy-circuit').onclick=async()=>{
        const name=prompt('Name the new circuit',data.name+' copy');
        if (!name) return;
        try { edit((await persistence.copy(name)).data.id); } catch(e) { tell(e.message,true); }
      };
      $('#download-circuit').onclick=()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(current(),null,2)+'\n'],{type:'application/json'}));
        a.download=data.name.replace(/[\\/:*?"<>|]/g,'-')+'.json';
        a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      };
      $('#undo').onclick=()=>history(undo,redo);
      $('#redo').onclick=()=>history(redo,undo);
      $('#arrange').onclick=()=>{ if (commit(next=>P.arrange(next))) fit(); };
      $('#show-clips').onclick=e=>{
        const on=svg.toggleAttribute('data-clips');
        e.currentTarget.setAttribute('aria-pressed',String(on));
        e.currentTarget.textContent=on?'Hide clips':'Show clips';
      };
      $('#zoom-in').onclick=()=>zoom(1.25);
      $('#zoom-out').onclick=()=>zoom(.8);
      $('#fit').onclick=fit;
      $('#add-component').onclick=()=>{
        tab('components'); search.focus(); search.select();
      };
      for (const b of bench.querySelectorAll('[data-tab]')) b.onclick=()=>tab(b.dataset.tab);
      $('#wire-filter').oninput=listLinks;
      partChoice.onchange=populatePins;
      $('#pick-pin').onclick=()=>pick([partChoice.value,pinChoice.value]);
      group.onchange=search.oninput=showLibrary;
      state.onchange=cancel;
      for (const s of current().states) state.add(new Option(s,s));
      $('#state-label').hidden=$('#scope-label').hidden=current().states.length===1;
      const source = Object.hasOwn(lib.entries,data.source) && lib.entries[data.source];
      if (source) {
        const link=$('#source-guide');
        link.hidden=false; link.href=source.guide; link.target='_blank'; link.rel='noopener';
      }
      persistence.statusNode=$('#save-circuit');
      $('.bench-name h2').textContent=data.name;
      bench.hidden=false;
      tab(data.layout.simulation?.assembly || data.source===example || examples.some(e=>e.id===data.source)?'simulate':'components');
      showLibrary(); render(); fit();
      new ResizeObserver(showCamera).observe(svg);
    }
    return {validate:check,sources,clone,info,card,open,example,examples,exampleGroups,project,copyProgram,
      search:data=>data.circuit.instances.map(p=>title(p.definition)+' '+(p.label||'')).join(' '),
      blank:create=>create(()=>{
        const data=B.create(lib);
        data.layout.simulation={components:true};
        return P.prepare(data);
      })};
  }
  return {adapter,check,clone,project,copyProgram,sources,examples,example,exampleGroups,guideSketch,loadSimulator,loadModels,load,title};
})();
