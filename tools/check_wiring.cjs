// Check offline catalog coverage and diagram structure. Run with node tools/check_wiring.cjs.
const assert = require('node:assert/strict');
const {compile}=require('./circuits.cjs');
const checkElectrical = require('./check_electrical.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const docs = path.join(__dirname, '../docs');
const read = name => fs.readFileSync(path.join(docs,name),'utf8');
const diagrams = vm.runInNewContext([read('lib/axial-resistor.js'),read('lib/wiring-art.js'),read('lib/wiring-diagrams.js'),'WiringDiagrams'].join('\n'));
const references = JSON.parse(read('components/library.json'));
const catalog = vm.runInNewContext([
  read('lib/assembly.js'), read('parts/catalog.js'), read('lib/wiring.js'), read('lib/catalog.js'),
  'DeckCatalog.create({files:partCatalog, descriptions:partDescriptions, references, wiring:DeckWiring})'
].join('\n'), {references});

// The two v11 header rows must line up with the motor driver's drawing, including all three grounds.
const driver = references.electronics_tb6612fng.placement;
assert.equal(driver.rowSpacing,15.24);
assert.equal(driver.pitch,2.54);
assert.equal(driver.pins.length,16);

const equipment = [...catalog.construction.entries,...catalog.electronics.entries];
for (const {id,description} of [...catalog.parts.entries,...equipment]) {
  assert.ok(description?.trim(),id+' needs a description');
}
const hosts = [], devices = [];
for (const item of equipment) {
  const {id,group,wiring} = item;
  if (group==='pcb') {
    assert.match(id,/^pcb_perfboard_/);
    assert.equal(item.section,'electronics',id);
    assert.ok(!wiring,id+' has no predefined circuit');
    continue;
  }
  const electrical = ['electronics','connector','power','controllers','displays','motor','fan','emitter','passive'].includes(group);
  assert.equal(item.section,electrical ? 'electronics' : 'construction',id+' catalog');
  assert.equal(!!wiring,electrical,id+' electrical guide');
  if (!electrical) continue;
  assert.ok(wiring.type && wiring.summary,id);
  assert.equal(!!wiring.host,group==='controllers',id);
  (wiring.host ? hosts : devices).push(item);
}
assert.ok(hosts.length && devices.length);
const axial=devices.find(d=>d.id==='resistor');
assert.equal(axial.group,'passive');
assert.equal(axial.facetName,'Passive components');
assert.ok(axial.wiring.configurable && axial.wiring.preferred==='electronics_arduino_nano_v3');
assert.deepEqual(devices.filter(d=>d.group==='electronics' && d.facetName!=='Sensors'),[]);
assert.equal(devices.find(d=>d.id==='electronics_hw069_tm1637').facetName,'Emitter');
const ampId='electronics_hw104_pam8403';
const angleId='electronics_as5600';
const angleSensor=devices.find(d=>d.id===angleId);
const jointServo=devices.find(d=>d.id==='motor_rds3218');
const busServoId='motor_feetech_st3215_c018';
assert.equal(devices.find(d=>d.id===busServoId).facetName,jointServo.facetName);
assert.equal(angleSensor.facetName,'Sensors');
assert.deepEqual(references[angleId].placement.holes,[[-8.5,-8.5],[-8.5,8.5],[8.5,-8.5],[8.5,8.5]]);
for (const [item,mate] of [[angleSensor,jointServo],[jointServo,angleSensor]]) {
  assert.ok(item.links.some(([label,url])=>label.includes(mate.name) && url===mate.href),item.id);
}
const gy521Id='electronics_mpu6050_gy521_compact';
assert.equal(devices.find(d=>d.id===gy521Id).facetName,'Sensors');
assert.equal(devices.filter(d=>d.name.includes('GY-521')).length,1);
const lcdId='display_st7789_130';
assert.equal(devices.find(d=>d.id===lcdId).facetName,'Displays');
assert.equal(devices.find(d=>d.id===ampId).facetName,'Emitter');
const transmitter=devices.find(d=>d.id==='electronics_433mhz_transmitter');
const receiver=devices.find(d=>d.id==='electronics_433mhz_receiver');
assert.equal(transmitter.facetName,'Emitter');
assert.equal(receiver.facetName,'Sensors');
for (const [radio,mate] of [[transmitter,receiver],[receiver,transmitter]]) {
  assert.ok(radio.links.some(([label,url])=>label.includes(mate.name) && url===mate.href),radio.id);
  for (const term of ['433mhz','433 mhz','fs1000a','xy-mk-5v']) assert.ok(radio.search.includes(term),radio.id+' '+term);
}
const nano = hosts.find(host=>host.id==='electronics_arduino_nano_v3');
const heltec = hosts.find(host=>host.id==='electronics_heltec_wifi_lora_32_v4');
assert.equal(heltec.facetName,'Controllers & Computers');
assert.equal(heltec.wiring.usb,'USB-C');
assert.equal(nano.wiring.type,'5 V GPIO');
assert.equal(nano.facetName,'Controllers & Computers');
const lolin = hosts.find(host=>host.id==='electronics_nodemcu_lolin_v3');
const bare = hosts.find(host=>host.id==='electronics_esp12e_esp8266');
assert.equal(bare.facetName,'Controllers & Computers');
assert.equal(bare.wiring.dcInput,'VCC');
assert.ok(!bare.wiring.usb && !bare.wiring.five);
const lite = hosts.find(host=>host.id==='electronics_d1_mini_lite_esp8285');
assert.equal(lite.facetName,'Controllers & Computers');
assert.equal(lite.wiring.type,'3.3 V GPIO');
assert.equal(lite.wiring.usb,'Micro-USB');
assert.equal(hosts.find(host=>host.id==='electronics_d1_mini_esp8266_usb_c').wiring.usb,'USB-C');
assert.equal(lolin.facetName,'Controllers & Computers');
assert.equal(lolin.wiring.type,'3.3 V GPIO');
assert.equal(lolin.wiring.usb,'Micro-USB');
assert.equal(lolin.wiring.sda,'D2 · GPIO4');
assert.equal(lolin.wiring.scl,'D1 · GPIO5');
const report = process.argv.includes('--report') ? [] : null;
let supported = 0, sheets = 0, unsupported = 0;
for (const {id,wiring} of devices) {
  const usesPlayer=id==='electronics_mp3_tf_16p' || id===ampId;
  let plans = 0;
  const inputs = wiring.options;
  const variant = {display_max7219_8x8:'chain',motor_sg90:'pca',motor_rds3218:'pca',
    motor_n20:'tb',motor_n20_encoder:'tb',motor_n20_m4_55:'tb'}[id];
  if(variant) assert.deepEqual(Array.from(inputs),[undefined,variant],id);
  for (const host of hosts) for (const input of inputs) {
    const key = id+' and '+host.id+(input?' / '+input:'');
    const plan = wiring.connect(host.wiring,input);
    if(variant) {
      assert.ok(!plan.reason,key);
      const driver=input==='pca'?'electronics_pca9685':input==='tb'?'electronics_tb6612fng':undefined;
      assert.equal(plan.driver,driver,key);
      assert.equal(!!plan.chain,input==='chain',key);
    }
    const compiled = plan.reason ? null : compile(id,host.wiring,wiring,plan,input);
    const drawings = compiled ? diagrams.project(host.wiring,compiled.sheets) : [];
    if(compiled) plan.blocks=compiled.blocks;
    const published = diagrams.views(host.wiring,plan,drawings);
    const pages = host===bare ? drawings.slice(0,-3) : drawings;
    assert.equal(pages.length > 0,!plan.reason,key);
    checkElectrical(id,host,plan,pages,key);
    if(!plan.reason) {
      const first=published[0],h=host.wiring;
      assert.equal(first.left.name,h.name,key);
      const powerAccessory=/^electronics_(18650_|3s_|lm2596|mt3608|d24v50f5|tp4056|usb_a_2_wire|usb_c_pd_trigger_dip)/.test(id);
      if(!powerAccessory && !id.startsWith('electronics_header_')) {
        const pins=[h.a,h.b,h.c,h.d,h.analog,h.sda,h.scl,h.tx,h.rx,'GPIO10 · pin 19','GPIO11 · pin 23','host','camera','display','hdmi'].filter(Boolean);
        assert.ok(first.paths.some(w=>pins.some(pin=>first.left.pins[pin]===w.from)),key+' needs a controller signal on the preview');
      }
      if(powerAccessory) assert.ok(published.every(p=>p.left===first.left),key+' controller missing from accessory');
      if(first.adapter) {
        assert.equal(first.paths[0].from,first.left.pins.usb,key);
        assert.equal(first.paths[0].to,first.adapter.left.pins.usb,key);
        assert.equal(first.adapter.right,first.right,key);
        if(id==='electronics_tp4056_usb_c') {
          assert.match(first.note,/Unplug the charger/,key);
          assert.doesNotMatch(first.keys.join(' '),/5 V USB/,key);
        }
      }
      for(const p of published) {
        assert.ok(p.left.svg && p.right.svg,key);
        assert.doesNotMatch(p.label,/^(?:Power|.* power|DC input|PD input|Unused gate|Charge only|Battery|Discharge|Measure|Supply|Polarity check)/,key);
        assert.ok(p.keys.length<=4,key);
        assert.ok(!p.left.source && !p.right.source && !p.left.setup && !p.right.setup,key+' '+p.label);
        assert.ok(p.paths.length,key);
      }
    }
    if (!plan.reason) assert.ok(pages.some(p=>[p.left,p.right].some(d=>d.name===host.wiring.name)),key);
    if (id.startsWith('display_raspberry_pi_touch_') && !plan.reason) {
      const expected=host.id==='electronics_raspberry_pi_5'?22:15;
      assert.ok(pages[0].note.includes('15-to-'+expected+' pin'),key);
      assert.ok(plan.steps[0].includes('15-to-'+expected),key);
    }
    if(id==='electronics_ov5647_wide' && host.wiring.pi){
      const pins=['electronics_raspberry_pi_zero2w','electronics_raspberry_pi_5'].includes(host.id)?22:15;
      const ribbon='15-to-'+pins+' pin';
      assert.ok(plan.steps[0].includes(ribbon) && pages[0].note.includes(ribbon),key+' ribbon');
      assert.ok(JSON.stringify(plan.blocks).includes(host.wiring.camera+' · '+pins+' pins'),key+' socket');
    }
    // Catch drift between the illustrated GPIO contacts and the text guide.
    const table = JSON.stringify(plan.blocks || []);
    if (id==='electronics_ams1117') {
      const regulator=published.find(sheet=>sheet.right.name==='AMS1117');
      assert.equal(regulator.left.name,'INA219',key);
      assert.match(regulator.keys.join(' '),/5 V · 60 mA limit.*\+ to VIN.*− to GND/,key);
      assert.match(table,/VIN\+.*OUT/,key);
      assert.match(table,/100 Ω · 0.5 W.*VIN−/,key);
    }
    if (id===busServoId) {
      const h=host.wiring;
      assert.equal(pages.length,3,key);
      assert.equal(plan.baud,h.nano || h.esp8266 ? 38400 : 1000000,key);
      assert.ok(table.includes('12 V DC') && table.includes('5264-3P'),key);
      const expected=[
        h.pi ? [['host','USB']] : [[h.tx,'RX'],[h.rx,'TX'],[h.g,'GND']],
        [['+','DC +'],['−','DC −']],
        [['ST','ST']]
      ];
      pages.forEach(({left,right,paths},i)=>{
        assert.equal(paths.length,expected[i].length,key);
        for(const [a,b] of expected[i]) {
          assert.ok(paths.some(p=>p.from===left.pins[a] && p.to===right.pins[b]),key+' '+a+' → '+b);
        }
      });
    }
    for (const field of ['a','b','c','d','sda','scl','g','v','five','dcInput','tx','rx']) {
      const pin = host.wiring[field];
      if (!pin || !table.includes('"'+pin+'"')) continue;
      assert.ok(drawings.some(p=>p.left.name===host.wiring.name &&
        p.paths.some(w=>w.from===p.left.pins[pin])),key+' missing '+pin);
    }
    published.forEach((page,i)=>{
      const svg = diagrams.render(page,i,published.length);
      assert.equal(svg.match(/<tspan x="480"/g)?.length,2,key+' warning lines');
      assert.match(svg,/Verify pin assignments, polarity and electrical ratings against each manufacturer’s original documentation\./,key);
      assert.match(svg,/Deck2000 provides this diagram without warranty and accepts no responsibility for any resulting injury or damage\./,key);
      assert.doesNotMatch(svg,/NaN|undefined|Infinity|\[object Object\]/,key);
      assert.ok(page.paths.length && page.note,key);
      for (const {from,to} of page.paths) for (const pin of [from,to]) {
        assert.ok(pin.label && pin.x>=0 && pin.x<=280 && pin.y>=0 && pin.y<=440,key);
      }
      sheets++;
    });
    assert.doesNotMatch(JSON.stringify(plan),/undefined|\[object Object\]/,key);
    if (id==='electronics_rain_sensor_yl83') {
      const h=host.wiring;
      assert.equal(pages.length,2,key);
      const connections=[[['A','+'],['B','−']],[[h.nano?h.five:h.v,'VCC'],[h.g,'GND'],[h.a,'DO']]];
      for (const [i,{paths,left,right}] of pages.entries()) {
        assert.equal(paths.length,connections[i].length,key);
        for (const [a,b] of connections[i]) {
          assert.ok(paths.some(w=>w.from===left.pins[a] && w.to===right.pins[b]),key+' '+b);
          assert.ok(plan.blocks[i].rows.some(row=>row[0]===a && row[1]===b),key+' table '+b);
        }
      }
      assert.ok(pages[1].right.pins.AO && plan.example.code.includes('Rain'),key);
    }
    if (host===heltec && !plan.reason) {
      const board=pages.find(page=>page.left.name===host.wiring.name).left;
      for (const [key,ref] of [['GND','J2.1'],['5V','J2.2'],['3V3','J3.2'],['GPIO45','J3.6'],
          ['GPIO4','J3.15'],['GPIO5','J3.16'],['GPIO6','J3.17'],['GPIO33','J2.12'],
          ['GPIO47','J2.13'],['GPIO48','J2.14']]) assert.equal(board.pins[key],board.pins[ref],key);
      assert.equal(board.pins.usb.label,'USB-C');
      assert.doesNotMatch(table,/\bGPIO(?:7|8|9|1\d|20|21)\b/,key);
      const code=plan.example?.code || '';
      if (code.includes('Wire.begin(')) assert.ok(code.includes('Wire.begin(47, 48)'),key);
      if (usesPlayer) assert.ok(code.includes('Serial1.begin(9600, SERIAL_8N1, 4, 5)'),key);
    }
    if (host===bare) {
      if (/^electronics_(18650_|usb_a_|usb_c_pd_trigger_dip|tp4056|mt3608|d24v50f5|3s_18650_holder)/.test(id)) assert.ok(plan.reason,key);
      if (!plan.reason) {
        assert.match(plan.supply,/3\.3 V.*500 mA/,key);
        assert.doesNotMatch(JSON.stringify(plan),/\bD[0-8]\b/,key);
        const [rail,boot,uart]=drawings.slice(-3);
        assert.equal(Object.keys(rail.left.pins).length,22,key);
        for(const [page,pin,label] of [[rail,'RST','3.3 V'],[rail,'EN','3.3 V'],[boot,'GPIO0','3.3 V'],
          [boot,'GPIO2','3.3 V'],[boot,'GPIO15','GND'],[uart,'TXD','RX'],[uart,'RXD','TX'],[uart,'GND','GND']]) {
          assert.ok(page.paths.some(w=>w.from===page.left.pins[pin] && w.to.label===label &&
            (page===uart || w.component==='10 kΩ')),key+' '+pin);
        }
        if (id==='electronics_lm2596') assert.equal(pages[1].left.name,'3.30 V DC');
        if (usesPlayer) assert.ok(plan.example.code.includes('player(12, 14)'),key);
        if (id==='electronics_bh1750_gy302') assert.ok(plan.example.code.includes('Wire.begin(4, 5)'),key);
      }
    }
    if (host===lite && !plan.reason) {
      const board=pages.flatMap(page=>[page.left,page.right]).find(d=>d.name===host.wiring.name);
      assert.equal(board.pins.usb.label,'Micro-USB',key);
      assert.ok(board.svg.includes('8285') && board.svg.includes('Micro-B'),key);
      if (id==='electronics_usb_a_2_wire') assert.ok(plan.steps.some(s=>s.includes('USB-A to Micro-B')),key);
      if (usesPlayer) assert.ok(plan.example.code.includes('player(D6, D5)'),key);
      if (id==='electronics_bmp180_gy68') {
        assert.ok(plan.example.code.includes('Wire.begin(D2, D1)'),key);
        assert.ok(table.includes('D2 · GPIO4') && table.includes('D1 · GPIO5'),key);
      }
    }
    if (host===lolin && !plan.reason) {
      if (id==='electronics_hc_sr04' || id===gy521Id) {
        assert.ok(table.includes('VU · USB 5 V') && plan.steps.some(s=>s.includes('verify about 5 V')),key);
      }
      if (['electronics_mt3608','electronics_lm2596','electronics_d24v50f5','electronics_3s_18650_holder','electronics_usb_c_pd_trigger_dip'].includes(id)) {
        assert.ok(table.includes('VIN · 5 V in') && !table.includes('VU · USB 5 V'),key);
      }
      if (usesPlayer) assert.ok(plan.example.code.includes('player(D6, D5)'),key);
      if (id==='electronics_bh1750_gy302' || id==='electronics_bmp180_gy68') {
        assert.ok(plan.example.code.includes('Wire.begin(D2, D1)'),key);
      }
    }
    if (id==='electronics_d24v50f5' && input==='holder') {
      const holder=devices.find(d=>d.id==='electronics_3s_18650_holder');
      const shared=holder.wiring.connect(host.wiring);
      if(!shared.reason) shared.blocks=compile(holder.id,host.wiring,holder.wiring,shared).blocks;
      assert.deepEqual(plan,shared,key+' shared 3S plan');
      const bench=wiring.connect(host.wiring,'bench');
      assert.equal(bench.reason,plan.reason,key);
      if (!bench.reason) {
        const benchPages=diagrams.project(host.wiring,compile(id,host.wiring,wiring,bench,'bench').sheets);
        assert.equal(benchPages[0].left.name,'12 V DC',key);
        assert.equal(benchPages[0].right.name,wiring.name,key);
        assert.equal(benchPages.length,pages.length-1,key);
        assert.equal(pages[0].right.name,'Protected pack',key);
        assert.equal(pages[1].right.name,wiring.name,key);
      }
    }
    if (id==='electronics_3s_18650_holder') {
      const h=host.wiring;
      assert.equal(!!plan.reason,!!(h.bare || (h.pi && h.amps===5)),key);
      if (!plan.reason) {
        const [check,protection,meter,load]=pages;
        assert.equal(check.left.name,'V DC',key);
        assert.equal(check.right.name,'Protected pack',key);
        assert.match(wiring.summary,/12\.6 V.*No BMS/,key);
        for (const [pin,label] of [['+','P+'],['−','P−']]) {
          assert.ok(check.paths.some(w=>w.from===check.left.pins[pin] && w.to.label===label),key);
          assert.ok(plan.blocks[0].rows.some(row=>row[0]===(pin==='+'?'P+ via fuse':label)),key);
        }
        assert.ok(pages.slice(1).every(p=>p.left.name!==wiring.name && p.right.name!==wiring.name),key);
        assert.equal(protection.left.name,'3S BMS output',key);
        assert.equal(protection.right.name,'D24V50F5',key);
        assert.equal(meter.right,protection.right,key);
        assert.equal(load.right,protection.right,key);
        assert.ok(protection.paths.some(w=>w.from===protection.left.pins['P+'] && w.component==='Fuse' && w.to===protection.right.pins.VIN),key);
        assert.ok(protection.paths.some(w=>w.from===protection.left.pins['P−'] && w.to===protection.right.pins['GND in']),key);
      }
    }
    if (id==='electronics_l76k_gnss') {
      const signals=pages.at(-1), h=host.wiring;
      const supply=pages[0], rail=h.nano?'+':h.v;
      assert.ok(supply.paths.some(w=>w.from===supply.left.pins[rail] && w.to===supply.right.pins.VCC),key);
      if (h.nano) {
        assert.equal(supply.left.name,'3.3 V DC');
        assert.equal(plan.blocks[0].left,supply.left.name);
        assert.ok(!plan.blocks.some(b=>b.rows.some(([from,to])=>from===h.v && to==='VCC')),key);
        assert.ok(pages[1].paths.some(w=>w.from===pages[1].left.pins.GND && w.to===supply.right.pins.GND),key);
      }
      for (const [a,b] of [[h.nano?'LV1':h.tx,'RX'],[h.nano?'LV2':h.rx,'TX']]) {
        assert.ok(signals.paths.some(w=>w.from===signals.left.pins[a] && w.to===signals.right.pins[b]),key);
      }
      assert.ok(plan.example.code.includes('9600'),key);
      if (h.heltec) assert.ok(plan.example.code.includes('SERIAL_8N1, 4, 5)'),key);
    }
    if (id==='electronics_tb6612fng' || id==='motor_jgy370') {
      const [rails,control,supply,outputs]=pages;
      const dual=id==='electronics_tb6612fng';
      assert.equal(rails.right,control.right,key);
      assert.equal(supply.right,outputs.left,key);
      assert.equal(supply.right,rails.right,key);
      assert.equal(outputs.paths.length,dual?4:2,key);
      const pads=rails.right.pins;
      const scale=(pads.PWMA.x-pads.VM.x)/driver.rowSpacing;
      assert.ok(scale>0 && pads.VM.y<pads.GND.y,key);
      for(const {name,x,y} of driver.pins){
        const matches=Object.values(pads).filter(p=>p.label===name &&
          Math.abs(p.x-pads.VM.x-(x+driver.rowSpacing/2)*scale)<.01 &&
          Math.abs(p.y-pads.VM.y-(3.5*driver.pitch-y)*scale)<.01);
        assert.equal(matches.length,1,key+' misplaced '+name);
      }
      for(const [i,pin] of ['AIN1','AIN2','BIN1','BIN2'].slice(0,dual?4:2).entries()){
        const gpio=host.wiring['abcd'[i]];
        assert.ok(control.paths.some(w=>w.from===control.left.pins[gpio] && w.to===control.right.pins[pin]),key);
      }
    }
    if (id==='electronics_usb_c_pd_trigger_dip') {
      const h=host.wiring;
      assert.equal(!!plan.reason,!!(h.bare || (h.pi && h.amps===5)),key);
      if (!plan.reason) {
        const [input,measure,regulator,output,load] = pages;
        assert.equal(pages.length,h.pi?6:5,key);
        assert.equal(input.right,measure.right,key);
        assert.equal(input.right,regulator.left,key);
        assert.equal(regulator.right,output.right,key);
        assert.equal(output.right,load.right,key);
        assert.equal(regulator.right.name,'D24V50F5',key);
        for (const [page,a,b] of [[input,'usb','usb'],[measure,'+','+'],[measure,'−','−'],
          [regulator,'+','VIN'],[regulator,'−','GND in'],[output,'+','VOUT'],[output,'−','GND out'],
          [load,h.pi?'IN+':h.dcInput,'VOUT'],[load,h.pi?'IN−':h.g,'GND out']])
          assert.ok(page.paths.some(p=>p.from===page.left.pins[a] && p.to===page.right.pins[b]),key);
        assert.ok(plan.steps.some(s=>s.includes('+9 V')),key);
      }
    }
    if (id===transmitter.id || id===receiver.id) {
      const tx=id===transmitter.id;
      const radio=pages[0].right;
      assert.equal(pages.length,host===nano?2:tx?5:3,key);
      const signals=host===nano ? [[1,host.wiring.a,'DATA'],[1,host.wiring.g,'GND']] :
        tx ? [[1,host.wiring.a,2],[1,host.wiring.g,7],[4,3,'DATA']] :
          [[1,host.wiring.v,5],[1,host.wiring.g,3],[1,host.wiring.a,4],[2,2,'DATA'],[2,3,'GND']];
      for (const [index,a,b] of [[0,'+','VCC'],[0,'−','GND'],...signals]) {
        const page=pages[index];
        assert.ok(page.paths.some(w=>w.from===page.left.pins[a] && w.to===page.right.pins[b]),key+' '+a+' → '+b);
      }
      assert.equal(pages.at(-1).right,radio,key);
      assert.ok(pages.every(p=>p.paths.every(w=>w.to!==radio.pins.ANT && w.to!==radio.pins.DATA2)),key);
      assert.ok(plan.example.code.includes('0xD2A5'),key);
    }
    if (id==='electronics_relay_5v_1ch') {
      assert.equal(pages.length,4,key);
      const [control,driver,power,input]=pages;
      assert.equal(control.right,driver.right,key);
      assert.equal(driver.right,input.left,key);
      assert.equal(driver.left,power.left,key);
      assert.equal(power.right,input.right,key);
      for (const [page,a,b] of [[control,host.wiring.a,2],[control,host.wiring.g,4],
          [driver,'+',1],[driver,'−',4],[power,'+','VCC'],[power,'−','GND'],[input,7,'IN']]) {
        assert.ok(page.paths.some(w=>w.from===page.left.pins[a] && w.to===page.right.pins[b]),key+' '+a+' → '+b);
      }
      const code=plan.example.code;
      const pin=host.wiring.pi?'OutputDevice(18,':host===nano?'signalPin = 9;':
        host.wiring.esp8266?'signalPin = 14;':host.wiring.name==='Pico 2'?'Pin(6,':'signalPin = 4;';
      assert.ok(code.includes(pin) && plan.caution.includes('Unloaded test'),key);
    }
    if (id==='electronics_hc_sr501') {
      const h=host.wiring, {left,right,paths}=pages[0];
      assert.equal(wiring.type,'PIR · digital · active HIGH');
      assert.equal(pages.length,h.five?1:2,key);
      assert.ok(right.pins.VCC.x<right.pins.OUT.x && right.pins.OUT.x<right.pins.GND.x,key+' rear view');
      for (const [src,dst] of [[h.a,'OUT'],[h.g,'GND']]) {
        assert.ok(paths.some(w=>w.from===left.pins[src] && w.to===right.pins[dst]),key+' '+dst);
      }
      const supply=pages.at(-1);
      assert.ok(supply.right===right && supply.paths.some(w=>
        w.from===supply.left.pins[h.five || '+'] && w.to===right.pins.VCC),key+' 5 V');
      if (!h.five) {
        assert.ok(paths.every(w=>w.to!==right.pins.VCC),key+' no controller VCC');
        assert.ok(supply.paths.some(w=>w.from===supply.left.pins['−'] && w.to===right.pins.GND),key+' common ground');
      }
      assert.ok(plan.blocks.some(block=>block.rows.some(([a,b])=>a==='VCC' && b===(h.five || 'External 5 V'))),key+' supply table');
      const input=h.pi?'DigitalInputDevice(18, pull_up=False)':h.name==='Pico 2'?'Pin(6, Pin.IN)':'sensorPin = '+h.pixelPin+';';
      assert.ok(plan.example.code.includes(input) && plan.example.code.includes('Motion'),key+' example');
      assert.ok(plan.steps.some(s=>s.includes('60 seconds')),key+' stabilization');
    }
    if (id==='electronics_grove_piezo_vibration' || id==='electronics_sound_lm393') {
      const sound=id==='electronics_sound_lm393';
      assert.equal(pages.length,1,key);
      const {left,right,paths}=pages[0];
      assert.equal(paths.length,3,key);
      if (sound) {
        assert.ok(right.pins.OUT.x < right.pins.GND.x && right.pins.GND.x < right.pins.VCC.x,key+' pin order');
      } else assert.ok(right.pins.NC && paths.every(w=>w.to!==right.pins.NC),key+' NC open');
      for (const [field,pad,color] of [[host===nano?'five':'v','VCC','v'],['g','GND','g'],['a','OUT',sound?'s':'yellow']]) {
        const pin=host.wiring[field];
        assert.ok(paths.some(w=>w.from===left.pins[pin] && w.to===right.pins[pad] && w.color===color),key+' '+pad);
        assert.ok(plan.blocks[0].rows.some(([a,b])=>(sound?a===pad:a.startsWith(pad+' · ')) && b===pin),key+' table '+pad);
      }
      const input=host.wiring.pi?'DigitalInputDevice(18,':host.wiring.name==='Pico 2'?'Pin(6, Pin.IN)':
        'sensorPin = '+(host===nano?9:host.wiring.esp8266?14:4)+';';
      const edge=host.wiring.pi?(sound?'pull_up=True':'pull_up=False'):host.wiring.name==='Pico 2'?
        (sound?'not current and previous':'current and not previous'):(sound?'current == LOW':'current == HIGH');
      const {code}=plan.example;
      assert.ok(code.includes(input) && code.includes(edge) && code.includes(sound?'Sound':'Vibration'),key+' example');
    }
    if (id==='display_max7219_8x8') {
      const first=published[0];
      assert.match(first.keys.join(' '),/5 V.*\+ to VCC.*− to GND/,key);
      if(host!==nano) {
        assert.match(first.keys.join(' '),/\+ to 14 · VCC.*− to 7 · GND, 1 · 1OE, 4 · 2OE, 10 · 3OE/,key);
        assert.match(first.keys.join(' '),/\+ to 13 · 4OE.*− to 12 · 4A/,key);
      }
      assert.match(first.right.name,/MAX7219/,key);
      assert.equal(first.via?.name,host===nano?undefined:'74AHCT125',key);
      for(const [field,pad,mid] of [['a','DIN','2 · 1A → 3 · 1Y'],['b','CS','5 · 2A → 6 · 2Y'],['c','CLK','9 · 3A → 8 · 3Y']]) {
        assert.ok(first.paths.some(w=>w.from===first.left.pins[host.wiring[field]] &&
          w.to===first.right.pins[pad] && w.mid===(host===nano?undefined:mid)),key+' '+pad);
      }
      if(input==='chain') {
        const [chain,power]=pages.slice(-2);
        assert.equal(chain.left,first.right,key);
        assert.equal(chain.right,power.right,key);
        assert.equal(chain.paths.length,3,key);
        for(const [a,b] of [['DOUT','DIN'],['CS','CS'],['CLK','CLK']])
          assert.ok(chain.paths.some(w=>w.from===chain.left.pins['OUT '+a] && w.to===chain.right.pins[b]),key+' '+a);
        assert.match(plan.caution,/1 A for two modules/,key);
        assert.ok(plan.example.code.includes('range(31, -1, -1)') || plan.example.code.match(/shiftOut\(/g)?.length===4,key);
      }
      const direct=host===nano;
      assert.equal(pages.length,(direct?2:5)+(plan.chain?2:0),key);
      const matrix=pages[0].right, signals=pages[direct?1:4], control=direct?signals:pages[3];
      const checkWire=(page,a,b)=>assert.ok(page.paths.some(w=>
        w.from===page.left.pins[a] && w.to===page.right.pins[b]),key+' '+a+' → '+b);
      assert.equal(signals.right,matrix,key);
      checkWire(pages[0],'+','VCC');
      checkWire(pages[0],'−','GND');
      checkWire(control,host.wiring.g,direct?'GND':7);
      if (!direct) {
        assert.equal(control.right,signals.left,key);
        for (const pin of [1,4,7,10]) checkWire(pages[1],'−',pin);
        checkWire(pages[1],'+',14);
        checkWire(pages[2],'+',13);
        checkWire(pages[2],'−',12);
      }
      for (const [field,input,output,pad] of [['a',2,3,'DIN'],['b',5,6,'CS'],['c',9,8,'CLK']]) {
        if (!direct) checkWire(control,host.wiring[field],input);
        checkWire(signals,direct?host.wiring[field]:output,pad);
      }
      assert.ok(plan.example.code.includes('0x0B, 7') && plan.steps.some(s=>s.includes('dim X')),key);
    }
    if (id===lcdId) {
      const h=host.wiring, screen=pages.at(-1), panel=screen.right;
      assert.equal(pages.length,h.nano?4:2,key);
      assert.equal(Object.keys(panel.pins).join(' '),'GND VCC SCL SDA RES DC BLK',key);
      assert.equal(pages[0].paths.length,2,key);
      assert.equal(screen.paths.length,h.nano?4:5,key);
      const check=(page,a,b,color)=>assert.ok(page.paths.some(w=>
        w.from===page.left.pins[a] && w.to===page.right.pins[b] && w.color===color),key+' '+a+' → '+b);
      check(pages[0],'+','VCC','v');
      check(pages[0],'−','GND','g');
      if (h.nano) {
        assert.equal(screen.left.name,'SN74LVC125A',key);
        check(pages[1],'+',14,'v');
        for (const n of [1,4,7,10,13]) check(pages[1],'−',n,'g');
        check(pages[2],h.g,7,'g');
      } else check(screen,h.g,'GND','g');
      const pins=h.pi?['GPIO11 · pin 23','GPIO10 · pin 19',h.c,h.d]:[h.a,h.b,h.c,h.d];
      for (const [i,pad] of ['SCL','SDA','RES','DC'].entries()) {
        const color=['c','s','a','b'][i];
        if (h.nano) check(pages[2],pins[i],[2,5,9,12][i],color);
        const src=h.nano?[3,6,8,11][i]:pins[i];
        check(screen,src,pad,color);
        const label=h.nano?screen.left.pins[src].label:src;
        assert.ok(plan.blocks[pages.length-1].rows.some(([a,b])=>a===label && b===pad),key+' table '+pad);
      }
      const code=plan.example.code;
      assert.ok(code.includes(h.pi?'spi.mode = 3':h.name==='Pico 2'?'sck=Pin(6), mosi=Pin(7)':
        h.nano?'lcd(-1, 5, 10, 9, 3)':h.esp8266?'lcd(-1, 4, 12, 14, 13)':
          h.heltec?'lcd(-1, 33, 5, 4, 6)':'lcd(-1, 7, 5, 4, 6)'),key);
    }
    if (id==='display_grove_lcd_16x2_white_blue') {
      assert.equal(pages.length,1,key);
      assert.equal(plan.i2cVoltage,host===nano?5:3.3,key);
      const {left,right,paths}=pages[0];
      assert.equal(paths.length,4,key);
      for (const [field,pad,color] of [[host===nano?'five':'v','VCC','v'],['g','GND','g'],
          ['sda','SDA','white'],['scl','SCL','yellow']]) {
        const pin=host.wiring[field];
        assert.ok(paths.some(w=>w.from===left.pins[pin] && w.to===right.pins[pad] && w.color===color),key+' '+pad);
        assert.ok(plan.blocks[0].rows.some(([a,b])=>a.startsWith(pad+' · ') && b===pin),key+' table '+pad);
      }
      for (const value of ['0x3E','DECK2000','GROVE LCD 16x2']) assert.ok(plan.example.code.includes(value),key+' '+value);
    }
    if (host===nano && !plan.reason) {
      const uart=usesPlayer || id==='electronics_l76k_gnss';
      const i2c=table.includes('"A4"') && plan.i2cVoltage!==5;
      if (uart || i2c) {
        const [rails,high,low]=pages.filter(p=>[p.left,p.right].some(d=>d.name==='BSS138 converter'));
        for (const [page,a,b] of [[rails,'5V','HV'],[rails,'3V3','LV'],[rails,'GND','GND'],
            [high,uart?'D7':'A4','HV1'],[high,uart?'D8':'A5','HV2']]) {
          assert.ok(page.paths.some(w=>w.from===page.left.pins[a] && w.to===page.right.pins[b]),key+' '+a);
        }
        assert.ok(low.paths.length===2 && low.paths.every(w=>[low.left.pins.LV1,low.left.pins.LV2].includes(w.from)),key);
        if (i2c && plan.example) assert.ok(plan.example.code.includes('Wire.begin();'),key);
        if (uart) assert.ok(plan.example.code.includes(usesPlayer?'player(8, 7)':'gps(8, 7)'),key);
      }
      if (id==='electronics_hc_sr04') {
        assert.equal(pages.length,1,key);
        const {paths,left,right}=pages[0];
        assert.ok(paths.some(w=>w.from===left.pins.D10 && w.to===right.pins.ECHO),key);
      }
      if (id==='electronics_usb_a_2_wire') assert.ok(plan.steps.join(' ').includes('Mini-B'),key);
    }
    if (id===gy521Id) {
      const h=host.wiring, first=pages[0], signals=h.nano?pages.at(-1):first;
      const supply=h.five?first:pages.at(-1);
      assert.equal(Object.keys(signals.right.pins).join(' '),'VCC GND SCL SDA XDA XCL AD0 INT',key);
      for (const [page,src,pad] of [[supply,h.five||'+','VCC'],[first,h.g,'GND'],
          [signals,h.nano?'LV1':h.sda,'SDA'],[signals,h.nano?'LV2':h.scl,'SCL']]) {
        assert.ok(page.paths.some(w=>w.from===page.left.pins[src] && w.to===page.right.pins[pad]),key+' '+pad);
      }
      assert.ok(diagrams.render(first,0,pages.length).includes('GND → AD0'),key);
      assert.ok(plan.blocks.at(-1).rows.some(([a,b])=>a.endsWith('AD0 · 7') && b.endsWith('GND · 2')),key);
      for (const token of ['0x68','0x6B','0x1B','0x43','131']) assert.ok(plan.example.code.includes(token),key);
    }
    if (id===angleId) {
      const h=host.wiring, signals=pages.at(-1);
      assert.equal(pages.length,h.nano?4:1,key);
      assert.deepEqual(Object.keys(signals.right.pins),references[id].placement.pins.map(p=>p.name),key);
      for (const [page,src,pad] of [[pages[0],h.v,'VCC'],[pages[0],h.g,'GND'],[pages[0],h.g,'DIR'],
          [signals,h.nano?'LV1':h.sda,'SDA'],[signals,h.nano?'LV2':h.scl,'SCL']]) {
        assert.ok(page.paths.some(w=>w.from===page.left.pins[src] && w.to===page.right.pins[pad]),key+' '+pad);
        assert.ok(plan.blocks.some(b=>b.rows.some(r=>r.includes(src) && r.includes(pad))),key+' table '+pad);
      }
      for (const token of ['0x36','0x0B','0x0C','0x1A','4096']) assert.ok(plan.example.code.includes(token),key);
    }
    if (id==='electronics_ads1115') {
      assert.equal(pages.length,host===nano?5:2,key);
      const {right}=pages[0], test=pages.at(-1), signals=pages.at(-2);
      assert.equal(Object.keys(right.pins).join(' '),'VDD GND SCL SDA ADDR ALRT A0 A1 A2 A3',key);
      assert.ok(signals.label.includes('0x48'),key);
      for (const [page,src,dst] of [[pages[0],host.wiring.v,'VDD'],[pages[0],host.wiring.g,'GND'],
        [signals,host===nano?'LV1':host.wiring.sda,'SDA'],[signals,host===nano?'LV2':host.wiring.scl,'SCL'],
        [test,'high','VDD'],[test,'low','GND'],[test,'addr','ADDR'],[test,'mid','A0']]) {
        assert.ok(page.right===right && page.paths.some(w=>w.from===page.left.pins[src] && w.to===right.pins[dst]),key+' '+dst);
        const label=page===test?page.left.pins[src].label:src;
        assert.ok(plan.blocks.some(b=>b.rows.some(row=>row.includes(label) && row.includes(dst))),key+' table '+dst);
      }
      for (const part of ['0x48','0xC3','0x83','0.000125']) assert.ok(plan.example.code.includes(part),key+' '+part);
      assert.ok(plan.steps.some(s=>s.includes('1.65 V')),key);
    }
    if (['electronics_bh1750_gy302','electronics_bmp180_gy68','electronics_gy271_qmc5883l'].includes(id)) {
      const barometer = id==='electronics_bmp180_gy68';
      const compass = id==='electronics_gy271_qmc5883l';
      assert.equal(pages.length,host===nano?4:1,key);
      const {right} = pages[0];
      const paths = pages.filter(p=>p.right===right).flatMap(p=>p.paths);
      assert.equal(paths.length,4,key);
      const unused = right.pins[barometer?'VCC':compass?'DRDY':'ADDR'];
      assert.ok(unused && !paths.some(w=>w.to===unused),key+' unused pad');
      for (const [field,pad] of [['v',barometer?'3.3':'VCC'],['g','GND'],['scl','SCL'],['sda','SDA']]) {
        const shifted = host===nano && ['scl','sda'].includes(field);
        const pin = shifted ? (field==='sda'?'LV1':'LV2') : host.wiring[field];
        const left = shifted ? pages.at(-1).left : pages[0].left;
        assert.ok(paths.some(w=>w.from===left.pins[pin] && w.to===right.pins[pad]),key+' '+pad);
        assert.ok(plan.blocks.some(b=>b.rows.some(row=>row.includes(pin) && row.includes(pad))),key+' table '+pad);
      }
      if (compass) {
        assert.ok(pages.some(p=>p.label.includes('0x0D')),key+' address');
        for (const part of ['0x0D','0x0B, 0x01','0x09, 0x01','0x00, 6','XYZ uT','Overflow'])
          assert.ok(plan.example.code.includes(part),key+' '+part);
      } else if (barometer) {
        assert.ok(plan.example.code.includes('hPa') && pages.some(p=>p.label.includes('0x77')),key+' pressure test');
      } else {
        assert.ok(plan.example.code.includes('0x23') && plan.example.code.includes('0x10'),key+' lux test');
      }
    }
    if (id==='electronics_hw069_tm1637') {
      const h=host.wiring;
      assert.equal(pages.length,h.nano?1:4,key);
      const connections=h.nano ? [[[h.a,'CLK'],[h.b,'DIO'],[h.five,'VCC'],[h.g,'GND']]] : [
        [['+','VCC'],['−','GND']],[['+','HV'],['−','GND']],
        [[h.v,'LV'],[h.g,'GND'],[h.a,'LV1'],[h.b,'LV2']],[['HV1','CLK'],['HV2','DIO']]];
      pages.forEach(({left,right,paths},i)=>{
        assert.equal(paths.length,connections[i].length,key);
        for (const [a,b] of connections[i]) {
          assert.ok(paths.some(w=>w.from===left.pins[a] && w.to===right.pins[b]),key+' '+a+' → '+b);
          assert.ok(plan.blocks[i].rows.some(([x,y])=>h.nano ? x===b && y===a : x===a && y===b),key+' table '+b);
        }
      });
      const {pins:header}=pages[0].right;
      assert.ok(header.CLK.y<header.DIO.y && header.DIO.y<header.VCC.y && header.VCC.y<header.GND.y,key);
      const {code}=plan.example;
      const pins=host.wiring.pi?['DigitalOutputDevice(18,','GPIODevice(23)']:
        host.wiring.name==='Pico 2'?['Pin(6, Pin.OUT','Pin(7, Pin.IN']:
        [host===nano?'display(9, 10)':host.wiring.esp8266?'display(14, 12)':'display(4, 5)'];
      const pattern=pins.length===2?'0x3F, 0x86, 0x5B, 0x3F':'showNumberDecEx(120, 0x40, true)';
      assert.ok(pins.every(p=>code.includes(p)) && code.includes(pattern),key+' 01:20');
    }
    if (usesPlayer) {
      const stereo=id===ampId;
      assert.equal(pages.length,(host===nano?6:3)+(stereo?3:0),key);
      const [power,common]=pages, uart=pages.at(stereo?-5:-2);
      assert.equal(Object.keys(uart.right.pins).length,16,key);
      const check=(page,from,to,color)=>assert.ok(page.paths.some(w=>
        w.from===page.left.pins[from] && w.to===page.right.pins[to] && (!color || w.color===color)),key+' '+from+' → '+to);
      check(power,'+',1,'v');
      check(power,'−',7,'g');
      check(common,host.wiring.g,7,'g');
      check(uart,host===nano?'LV1':host.wiring.tx,2);
      check(uart,host===nano?'LV2':host.wiring.rx,3);
      if (stereo) {
        const [supply,input,left,right]=pages.slice(-4);
        assert.equal(Object.keys(input.left.pins).length,9,key);
        assert.equal(input.paths.length,3,key);
        check(supply,'5V+','+','v');
        check(supply,'5V−','−','g');
        check(input,'R',4,'a');
        check(input,'G',7,'g');
        check(input,'L',5,'c');
        for (const [page,channel] of [[left,'L'],[right,'R']]) {
          assert.equal(page.paths.length,2,key);
          check(page,'+',channel+'+','a');
          check(page,'−',channel+'−','b');
        }
        assert.doesNotMatch(table,/SPK[12]/,key);
        for (const page of [supply,input,left,right]) {
          const block=plan.blocks[pages.indexOf(page)];
          for (const {from,to} of page.paths) {
            assert.ok(block.rows.some(([a,b])=>a===from.label && b.endsWith(to.label)),key+' '+from.label);
          }
        }
      } else {
        check(pages.at(-1),'A',6);
        check(pages.at(-1),'B',8);
      }
      assert.ok(plan.example.code.includes('9600') && plan.steps.some(s=>s.includes('01/001.mp3')),key);
      assert.ok(plan.example.code.includes('126, 255, 6, 6, 0, 0, 5, 254, 240, 239'),key+' volume 5');
      assert.ok(plan.example.code.includes('126, 255, 6, 15, 0, 1, 1, 254, 234, 239'),key+' folder 01 track 001');
    }
    if (id.startsWith('display_ws2812b_')) {
      const pixels = id.split('_').pop().split('x').reduce((n,size)=>n*Number(size),1);
      assert.ok(plan.example?.title && plan.example.code.includes(host===nano?'pixels('+pixels+', 9,':', '+pixels),key+' pixel count');
      assert.ok(plan.example.code.includes(host===nano?'pixels.show();':host.wiring.pi ? 'board.SPI()' : 'Pin('+host.wiring.pixelPin+','),key+' data output');
      assert.ok(plan.blocks.some(block=>block.rows.some(([,to])=>to.startsWith('DIN'))),key+' data input');
      assert.ok(plan.caution.includes((pixels*.06).toFixed(2)+' A'),key+' current estimate');
    }
    if (report) report.push({
      controller:host.id, device:id, input:input ?? null, drawings:published.length,
      status:plan.reason?'unsupported':'reference', reason:plan.reason,
      caution:plan.caution, supply:plan.reason?undefined:id.startsWith('electronics_header_')?
        'Unpowered continuity test only':plan.supply || host.wiring.supply,
      references:[...host.wiring.docs,...(plan.docs || [])].map(([,url])=>url)
    });
    if (plan.reason) {
      unsupported++;
      assert.ok(!plan.blocks && !plan.steps,key);
      continue;
    }
    assert.ok(plan.blocks.length && plan.steps.length,key);
    for (const block of plan.blocks) {
      assert.ok(block.left && block.right && block.rows.length,key);
      for (const [from,to,kind] of block.rows) {
        assert.ok(from && to && ['signal','clock','ground','power'].includes(kind),key);
      }
    }
    plans++;
  }
  if (id==='electronics_18650_cell') {
    assert.equal(plans,0);
    assert.ok(wiring.isolation);
    const svg=diagrams.cellIsolation();
    assert.match(svg,/Positive .* open/);
    assert.match(svg,/Negative .* open/);
    assert.doesNotMatch(svg,/<path|<line/);
  } else assert.ok(plans,id+' has no supported controller');
  supported += plans;
}
if (report) console.log(JSON.stringify({supported,unsupported,sheets,combinations:report},null,2));
else console.log(hosts.length+' controllers, '+devices.length+' devices, '+supported+' wiring plans, '+sheets+' drawings, '+
  unsupported+' unsupported combinations');
