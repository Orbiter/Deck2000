'use strict';
const recipe=require('./circuit_recipes.cjs');
const {definitions,hostAnchors,contact,drawingKey}=require('./circuit_components.cjs');
const schema=require('./circuit.schema.json');
const {resolveAll,key}=require('../docs/lib/circuit.js');
const library={version:1,schema,definitions};
const tables=require('./circuit_tables.cjs');

const catalogKeys={
  ads1115:'electronics_ads1115',encoder:'motor_n20_encoder',servo:'motor_sg90',jointServo:'motor_rds3218',
  drv8833:'electronics_drv8833',tb6612fng:'electronics_tb6612fng',pca9685:'electronics_pca9685',
  d24v50f5:'electronics_d24v50f5',mp3_tf_16p:'electronics_mp3_tf_16p',ina219:'electronics_ina219'
};
const subjectKeys=['matrix','touch','battery','breadboard','fan','motor','tt','screw','worm','stsServo','lcd'];
function definition(item,id,h) {
  if(item.art==='controller') return h.id;
  const k=item.key;
  if(catalogKeys[k]) return catalogKeys[k];
  if(subjectKeys.includes(k) || k===id.replace(/^(electronics|display)_/,'')) return id;
  if(k==='esp-straps'||k==='esp-power') return 'power';
  if(!Object.hasOwn(definitions,k)) throw Error('Missing component '+k);
  return k;
}
const targets={
  mpu6050_gy521_compact:0x68,vl53l0x:0x29,as5600:0x36,bh1750_gy302:0x23,bmp180_gy68:0x77,
  ads1115:0x48,gy271_qmc5883l:0x0d,ina219:0x40,pca9685:0x40,grove_lcd_16x2_white_blue:0x3e,
  usb_c_pd_trigger:0x08,esp32_2432s028r:0x42,ssd1306_096:null
};

function document(id,scope) {
  return {version:1,id,scope,instances:[],links:[],states:['run'],buses:[],open:[],requirements:[],
    limitations:['Reference only. Verify revision, ratings, protection and operating conditions before use.']};
}
function verify(doc) {
  for (const {diagnostics} of resolveAll(doc,library)) {
    if(diagnostics.length) throw Error(doc.id+' '+JSON.stringify(diagnostics));
  }
}
function compile(id,h,device,plan,option) {
  if (plan.reason) throw Error(plan.reason);
  hostAnchors(h.id,h);
  const family=(plan.driver||id).replace(/^(electronics|display)_/,'');
  const passive=id.startsWith('electronics_header_');
  const doc=document([h.id,id,option].filter(Boolean).join('--'),passive?'continuity':'reference');
  doc.pairing={controller:h.id,device:id,...(option?{option}:{})};
  const groups=recipe(id,h,device,plan);
  const parts=new Map(), byItem=new Map(), projections=[], extras=[];
  const primary=groups.find(g=>g.left.art==='controller').left;
  const usbCharge=family==='tp4056_usb_c';
  const converter=['lm2596','mt3608','d24v50f5','3s_18650_holder','usb_c_pd_trigger_dip'].includes(family);
  if(passive) doc.states=['unpowered'];
  if(usbCharge) doc.states=['discharge','charge'];
  if(converter) doc.states=['run','verify-output',...(plan.holder||family==='usb_c_pd_trigger_dip'?['verify-input']:[])];
  if(family==='usb_c_pd_trigger') doc.states=['run','measure'];
  function instance(base,def,label,parameters) {
    let name=base, i=1;
    while(parts.has(name)) name=base+'-'+(++i);
    const part={id:name,definition:def,label};
    if(parameters) part.parameters=parameters;
    doc.instances.push(part);
    parts.set(name,part);
    return name;
  }
  function mount(item) {
    if(byItem.has(item)) return byItem.get(item);
    const def=definition(item,id,h);
    const fixed=item===primary?'controller':item.type==='protected-3s'?'pack':
      item.feed?(item.feed==='main'?'power':item.feed+'-supply'):
      ['esp-power','esp-straps'].includes(item.key)?'esp-rail':null;
    const k=fixed||item.key;
    const part=fixed&&parts.has(k)?k:instance(k,def,item.name,item.parameters);
    if(item.feed && parts.get(part).parameters?.voltageV!==item.parameters?.voltageV)
      throw Error('Conflicting source voltage on '+k);
    byItem.set(item,part);
    return part;
  }
  mount(primary);
  function pin(item,k) {
    // A group in a drawing can expose the leads of several real instances.
    if(item.terminals) return pin(...item.terminals[k]);
    const ref=mount(item),def=parts.get(ref).definition;
    if(ref==='esp-rail') k=['GPIO15','GND'].includes(k)?'−':'+';
    return [ref,contact(def,k)];
  }
  function end(ref,k) {return [ref,contact(parts.get(ref).definition,k)];}
  function wire(a,b,kind='wire',states,show=true) {
    const link={id:'w'+(doc.links.length+1),kind,a,b};
    if(states) link.states=states;
    doc.links.push(link);
    if(show) extras.push(link);
    return link;
  }
  const separate=(a,b)=>doc.requirements.push({kind:'separate',a,b});
  const join=(a,b)=>doc.requirements.push({kind:'join',a,b});
  function component(def,label,params,a,b,states,show=true) {
    const ref=instance(def,def,label,params);
    const [x,y]=def==='polarized-capacitor'?['+','−']:['1','2'];
    if(def==='polarized-capacitor'){
      join(a,[ref,x]); join(b,[ref,y]);
      separate(a,b);
    }
    return [wire(a,[ref,x],'wire',states,show),wire([ref,y],b,'wire',states,show)];
  }
  function active(g) {
    if(usbCharge) {
      if(g.left.type==='pack') return;
      return [g.left.type==='usb'?'charge':'discharge'];
    }
    if(family==='usb_c_pd_trigger'){
      if(g.left.type==='meter') return ['measure'];
      if(g.left.type!=='usb') return ['run'];
    }
    if(!converter) return;
    if(g.left.type==='meter') return [g.right.key==='protected-3s'||g.right.key==='usb_c_pd_trigger_dip'?'verify-input':'verify-output'];
    if(g.left.type==='usb') return;
    if(g.left===primary || g.right===primary || g.left.type==='usb-adapter' || g.left.setup || g.right.setup) return ['run'];
    return ['run','verify-output'];
  }

  // Bind each projected path to physical links. A series component has two
  // separate nets even if the drawing represents it with one line.
  for(const g of groups){
    const states=active(g);
    const paths=g.wires.map(({a,b,color,component:part,kind})=>{
      const from=pin(g.left,a), to=pin(g.right,b);
      if(part && !['Fuse','330 Ω','10 kΩ'].includes(part)) throw Error('Unknown series part '+part);
      const links=part==='Fuse'?component('fuse','Fuse',null,from,to,states,false):
        part?component('resistor',part,{resistanceOhm:part==='330 Ω'?330:10000},from,to,states,false):
        [wire(from,to,kind,states,false)];
      return {links,color,component:part,anchors:[String(a),String(b)]};
    });
    projections.push({...g,paths});
  }
  if(doc.links.some(l=>l.kind==='cable')) doc.limitations.push('Cables identify connectors only. Individual conductors are unresolved.');
  if(!passive && !converter && !usbCharge && !h.bare && !groups.some(g=>g.left===primary && g.wires.some(w=>w.a==='usb'))){
    const source=instance('controller-usb','usb',h.supply);
    wire([source,'usb'],['controller','usb'],'cable',family==='usb_c_pd_trigger'?['run']:undefined,false);
    if(!doc.limitations.some(x=>x.startsWith('Cables'))) doc.limitations.push('Controller USB supply is modeled at the connector only.');
  }
  const host=k=>end('controller',h[k]);
  const connect=(a,b)=>wire(a,b);
  const resistor=(ohm,a,b,p={})=>component('resistor',ohm>=1000?ohm/1000+' kΩ':ohm+' Ω',
    {resistanceOhm:ohm,...p},a,b);
  const cap=(uF,a,b,p={})=>component('capacitor',uF<1?uF*1000+' nF':uF+' µF',{capacitanceF:uF/1e6,...p},a,b);
  const open=(ref,...keys)=>doc.open.push(...keys.map(k=>end(ref,k)));
  if(family==='3s_18650_holder'){
    const holder=instance('empty-holder',id,'Bare holder · leave empty and disconnected');
    open(holder,'+','−');
    parts.get(holder).disconnectedIn=doc.states;
    doc.limitations.push('Only the protected pack is connected. The empty holder stays isolated.');
  }
  if(family==='as5600') open(family,'OUT','GPO');
  if(family==='kcd1'){
    doc.states=['open','closed'];
    wire(end(family,'tab0'),end(family,'tab1'),'switch',['closed'],false);
    join(host('a'),end(family,'tab0'));
    join(host('g'),end(family,'tab1'));
  }
  if(passive) {
    join(host('g'),end(family,'1'));
    for(const n of Object.keys(definitions[id].contacts).slice(1)) separate(end(family,'1'),end(family,n));
  }
  // A line is an expected conductor. Translators split a bus into segments.
  const line=(role,...contacts)=>({role,contacts});
  const busTarget=plan.monitor ? plan.monitor.replace(/^electronics_/,'') : family;
  if(Object.hasOwn(targets,busTarget)){
    const address7=targets[busTarget], display=busTarget==='esp32_2432s028r';
    const target=[end(busTarget,display?'GPIO27':'SDA'),end(busTarget,display?'GPIO22':'SCL')];
    const pins=[host('sda'),host('scl')];
    const bus=(a,b)=>({kind:'i2c',lines:[line('SDA',a[0],b[0]),line('SCL',a[1],b[1])]});
    if(plan.channels) doc.buses.push(bus(pins,[end('level','HV1'),end('level','HV2')]));
    const downstream=bus(plan.channels?[end('level','LV1'),end('level','LV2')]:pins,target);
    if(h.id==='electronics_raspberry_pi_pico2'){
      downstream.peripheral='I2C0';
      downstream.frequencyHz=100000;
    }
    if(address7!==null) downstream.targets=[{instance:busTarget,address7}];
    else doc.limitations.push('Detect the actual display address before use.');
    doc.buses.push(downstream);
    if(family==='usb_c_pd_trigger') for(const b of doc.buses) b.states=['run'];
    doc.limitations.push('Verify I²C pull-up voltage and total pull-up resistance on the installed boards.');
  }
  function signals(kind,roles,from,to,attrs={}) {
    doc.buses.push({kind,...attrs,lines:roles.map((role,i)=>line(role,from[i],to[i]))});
  }
  function buffered(kind,roles,from,to,chip,attrs){
    if(!chip) return signals(kind,roles,from,to,attrs);
    const channels=definitions[chip].channels.slice(0,roles.length);
    signals(kind,roles,from,channels.map(c=>end(chip,c.input)),attrs);
    signals(kind,roles,channels.map(c=>end(chip,c.output)),to,attrs);
  }
  if(parts.has('level')){
    for(const n of [1,2]) separate(end('level','HV'+n),end('level','LV'+n));
    open('level','LV3','LV4','HV3','HV4');
  }
  if(parts.has('mp3_tf_16p')||family==='l76k_gnss'||(parts.has('stsBridge')&&!h.pi)){
    const target=parts.has('mp3_tf_16p')?'mp3_tf_16p':parts.has('stsBridge')?'stsBridge':family;
    const dest=(target==='mp3_tf_16p'?[2,3]:['RX','TX']).map(n=>end(target,n));
    const attrs={baud:target==='stsBridge'?plan.baud:9600};
    const pins=[host('tx'),host('rx')], roles=['TX','RX'];
    if(plan.channels) signals('uart',roles,pins,[end('level','HV1'),end('level','HV2')],attrs);
    signals('uart',roles,plan.channels?[end('level','LV1'),end('level','LV2')]:pins,dest,attrs);
  }
  if(family==='st7789_130'){
    buffered('spi',['SCK','MOSI','RESET','DC'],plan.pins.map(k=>end('controller',k)),
      ['SCL','SDA','RES','DC'].map(k=>end(family,k)),h.nano?'lvc125':null);
    open(family,'BLK');
  }
  if(family==='hw069_tm1637'){
    const pins=[host('a'),host('b')],roles=['CLK','DIO'];
    if(!h.nano) signals('tm1637',roles,pins,[end('level','LV1'),end('level','LV2')]);
    signals('tm1637',roles,h.nano?pins:[end('level','HV1'),end('level','HV2')],[end(family,'CLK'),end(family,'DIO')]);
  }
  if(family==='hc_sr04'){
    signals('pulse',['TRIG','ECHO'],[host('a'),host('b')],
      [end(family,'TRIG'),h.nano?end(family,'ECHO'):end('divider','tap')]);
  }
  if(parts.has('drv8833')||parts.has('tb6612fng')||family==='l9110s'){
    const driver=parts.has('drv8833')?'drv8833':parts.has('tb6612fng')?'tb6612fng':family;
    const names={drv8833:['IN1','IN2','IN3','IN4'],tb6612fng:['AIN1','AIN2','BIN1','BIN2'],
      l9110s:['A-1A','A-1B','B-1A','B-1B']}[driver].slice(0,parts.has('dual')?4:2);
    buffered('gpio',names,['a','b','c','d'].slice(0,names.length).map(host),
      names.map(n=>end(driver,n)),driver==='l9110s'?'buffer':null);
    if(parts.has('encoder')) signals('quadrature',['A','B'],[host('c'),host('d')],[end('encoder','A'),end('encoder','B')]);
  }
  const breadboard=definitions[id].breadboard;
  const output=breadboard?'A1':{hc_sr501:'OUT',sound_lm393:'OUT',grove_piezo_vibration:'OUT',rain_sensor_yl83:'DO',
    kcd1:'tab0'}[family];
  if(output) signals('gpio',[output],[host('a')],[end(breadboard?'breadboard':family,output)]);
  if(family==='relay_5v_1ch') buffered('gpio',['IN'],[host('a')],[end(family,'IN')],'tc4420');
  if(family==='433mhz_transmitter') buffered('gpio',['DATA'],[host('a')],[end(family,'DATA')],h.nano?null:'buffer');
  if(family==='433mhz_receiver') buffered('gpio',['DATA'],[end(family,'DATA')],[host('a')],h.nano?null:'lvc1g17');
  if(family==='mpu6050_gy521_compact'){
    connect(end(family,'AD0'),end(family,'GND'));
    join(end(family,'AD0'),host('g'));
    open(family,'XDA','XCL','INT');
    doc.limitations.push('Requires the regulated GY-521 carrier. Verify input and data line voltages separately.');
  }
  const unused={vl53l0x:['GPIO1','XSHUT'],ads1115:['ALRT','A1','A2','A3'],gy271_qmc5883l:['DRDY'],
    bh1750_gy302:['ADDR'],bmp180_gy68:['VCC'],rain_sensor_yl83:['AO']};
  if(unused[family]) open(family,...unused[family]);
  if(family==='potentiometer'||family==='resistor'){
    const tap=end(family,'2');
    const high=host(h.nano?'five':'v'),ground=host('g');
    if(family==='resistor'){
      // Both leads are already shown in the midpoint row and the drawing.
      wire(tap,end('resistor-2','1'),'wire',undefined,false);
      join(tap,end('resistor-2','1'));
      join(end(family,'1'),high);
      join(end('resistor-2','2'),ground);
    }else{
      join(end(family,'1'),ground);
      join(end(family,'3'),high);
    }
    join(tap,h.nano?host('analog'):end('ads1115','A0'));
    separate(tap,ground);
    separate(tap,high);
    if(!h.nano) {
      join(end('ads1115','ADDR'),ground);
      open('ads1115',...unused.ads1115);
    }
  }
  if(parts.has('d24v50f5')) open('d24v50f5','EN');
  if(parts.has('lvc1g17')) open('lvc1g17','1');
  if(parts.has('drv8833')) open('drv8833','ULT');
  if(breadboard){
    const hole=k=>end('breadboard',k);
    wire(hole('L-1'),hole('L-2'),'rail',null,false);
    wire(hole('L-2'),hole('A6'),'jumper');
    resistor(1000,hole('B1'),hole('B5'));
    const led=instance('led','led','Red LED');
    connect([led,'anode'],hole('C5'));
    connect([led,'cathode'],hole('C6'));
    join(host('g'),[led,'cathode']);
    separate(host('a'),[led,'anode']);
    doc.limitations.push('L-1 and L-2 are example holes on the left blue rail. Verify this span for continuity.');
  }
  if(parts.has('divider')){
    resistor(330,end('divider','ECHO'),end('divider','tap'),{tolerancePercent:1});
    resistor(470,end('divider','tap'),end('divider','GND'),{tolerancePercent:1});
    separate(host('b'),end('hc_sr04','ECHO'));
  }
  if(parts.has('adc-divider')){
    resistor(10000,end('adc-divider','high'),end('adc-divider','mid'));
    resistor(10000,end('adc-divider','mid'),end('adc-divider','low'));
    join(end('ads1115','ADDR'),host('g'));
  }
  if(parts.has('esp-rail')){
    if(plan.regulator) doc.limitations.push('ESP rail is the regulator output. Do not add a second supply.');
    parts.get('esp-rail').parameters={voltageV:3.3};
    const states=plan.regulator||family==='usb_c_pd_trigger'?['run']:undefined;
    component('capacitor','10 µF',{capacitanceF:10e-6},host('v'),host('g'),states);
    component('capacitor','100 nF',{capacitanceF:1e-7},host('v'),host('g'),states);
    signals('uart',['TX','RX'],['TXD','RXD'].map(k=>end('controller',k)),['RX','TX'].map(k=>end('esp-uart',k)),
      states?{states}:{});
  }
  for(const ref of ['buffer','lvc125']) if(parts.has(ref)){
    const used=family==='max7219_8x8'?3:ref==='lvc125'||family==='l9110s'?4:1;
    cap(.1,end(ref,14),end(ref,7));
    definitions[ref].channels.forEach(({input,output,enableLow},i)=>{
      if(i<used){
        resistor(10000,end(ref,input),end(ref,7));
        join(end(ref,enableLow),end(ref,7));
        separate(end(ref,input),end(ref,output));
      }else open(ref,output);
    });
  }
  if(family==='max7219_8x8'){
    buffered('serial',['DIN','CS','CLK'],['a','b','c'].map(host),
      ['DIN','CS','CLK'].map(k=>end(family,k)),h.nano?null:'buffer');
    if(h.nano) for(const field of ['a','b','c']) resistor(10000,host(field),host('g'));
    const last=plan.chain?family+'-2':family;
    open(last,'OUT DOUT');
    if(plan.chain){
      join(end(family,'OUT DOUT'),end(last,'DIN'));
      separate(end(family,'DIN'),end(last,'DIN'));
      for(const pin of ['CLK','CS']) join(end(family,pin),end(last,pin));
      open(family,'OUT VCC','OUT GND');
    }
    doc.limitations.push('Check 10 µF and 100 nF at each driver and actual current settings. Fitted capacitors are unknown.');
  }
  if(parts.has('matrix')) {
    const data=doc.instances.find(i=>i.parameters?.resistanceOhm===330);
    buffered('ws2812b',['DATA'],[h.pi?end('controller','GPIO10 · pin 19'):host('a')],[[data.id,'1']],'buffer');
    join([data.id,'2'],end('matrix','DIN'));
    separate([data.id,'1'],[data.id,'2']);
    component('polarized-capacitor','1000 µF',{capacitanceF:.001,ratingV:10},end('matrix','+5V'),end('matrix','−'));
    open('matrix','DOUT');
  }
  if(parts.has('pca9685')){
    doc.limitations.push('The servo terminal protection path to the channel supply is unresolved.');
    separate(end('pca9685','VCC'),end('pca9685','s+'));
    join(end('pca9685','s−'),host('g'));
  }
  if(parts.has('fan')){
    buffered('pwm',['PWM'],[host('a')],[end('fan','PWM')],'buffer',{frequencyHz:25000});
    connect(end('fan','−'),host('g'));
    open('fan','tach');
    separate(end('fan','+'),host('g'));
  }
  if(parts.has('tc4420')){
    for(const [x,y] of [[1,8],[4,5],[6,7]]) connect(end('tc4420',x),end('tc4420',y));
    resistor(10000,end('tc4420',2),end('tc4420',4));
    cap(1,end('tc4420',1),end('tc4420',4));
    open('tc4420',3);
  }
  if(family.startsWith('433mhz_')){
    cap(.1,end(family,'VCC'),end(family,'GND'));
    if(parts.has('lvc1g17')) cap(.1,end('lvc1g17',5),end('lvc1g17',3));
    if(family==='433mhz_transmitter' && h.nano) resistor(10000,host('a'),host('g'));
    connect([instance('antenna','antenna','Antenna',{lengthMm:170}),'feed'],end(family,'ANT'));
  }
  if(usbCharge){
    separate(end(family,'B−'),end(family,'OUT−'));
    parts.get('controller').disconnectedIn=['charge'];
    parts.get('boost').disconnectedIn=['charge'];
    parts.get('usb').disconnectedIn=['discharge'];
  }
  if(converter || family==='usb_c_pd_trigger') parts.get('controller').disconnectedIn=doc.states.slice(1);
  if(h.bare && plan.regulator) parts.get('esp-rail').definition='junction';
  if(passive) doc.limitations.push('Unpowered continuity test only.');
  if(family==='ams1117'){
    const vin=end(family,'VIN'),out=end(family,'OUT'),ground=end(family,'GND');
    const high=end('ina219','VIN+'),low=end('ina219','VIN−');
    join(vin,end('power','+')); join(ground,end('power','−')); join(ground,host('g'));
    join(out,high); join(low,end('load','+')); join(ground,end('load','−'));
    join(host('v'),end('ina219','VCC')); join(ground,end('ina219','GND'));
    // Keep both sides of any I²C translator away from the test supply,
    // the regulator output and the load side of the shunt.
    const signals=doc.buses.flatMap(bus=>bus.lines.map(line=>line.contacts[0]));
    for (const point of [vin,out,low]) {
      separate(point,ground);
      separate(point,host('v'));
      if(h.five) separate(point,host('five'));
      if(h.dcInput && h.dcInput!==h.five && h.dcInput!==h.v) separate(point,host('dcInput'));
      for (const signal of signals) separate(point,signal);
    }
    separate(vin,out); separate(vin,low); separate(high,low);
    doc.limitations.push('3.3 V module under test only. Use a separate 5 V input limited to 60 mA. Verify dropout, stability and heating on the actual board.');
  }
  if(parts.has('load')) parts.get('load').parameters={resistanceOhm:100,powerW:.5};
  for(const part of doc.instances){
    if(part.definition==='power' && !part.parameters)
      doc.limitations.push('Check rated voltage and peak current for '+part.label+'.');
    if(['d24v50f5','mt3608','lm2596','boost','usb_c_pd_trigger','usb_c_pd_trigger_dip'].includes(part.id)){
      const outputV=part.id==='usb_c_pd_trigger_dip'?9:h.bare && plan.regulator?3.3:5;
      part.parameters={outputV};
    }
    if(['motor_sg90','motor_rds3218'].includes(part.definition)){
      const pwm=end(part.id,'PWM'), source=parts.has('pca9685')?end('pca9685',part.id==='servo-2'?'PWM1':'PWM0'):host('a');
      doc.buses.push({kind:'pwm',frequencyHz:50,lines:[line('PWM',source,pwm)]});
      join(end(part.id,'GND'),host('g'));
      separate(end(part.id,'+'),host('v'));
    }
  }
  if(doc.instances.some(p=>p.definition.startsWith('motor_') || p.definition.startsWith('fan_') || p.definition==='dual'))
    doc.limitations.push('Peak load and supply margin are unknown. Verify actual startup or stall current.');
  verify(doc);
  // A link references a canonical contact. The view selects a compatible
  // drawing anchor for that contact, including aliases for the ESP straps.
  function anchor(item,ref,preferred){
    if(item.terminals){
      const match=Object.keys(item.terminals).find(k=>key(pin(item,k))===key(ref));
      if(!match) throw Error('Stale group projection '+doc.id);
      return match;
    }
    const instance=byItem.get(item);
    if(instance!==ref[0]) throw Error('Stale projection '+doc.id);
    if(instance==='esp-rail') {
      if(key(pin(item,preferred))!==key(ref)) throw Error('Wrong ESP strap rail');
      return preferred;
    }
    return drawingKey(parts.get(instance).definition,ref[1],preferred);
  }
  // A saved edit can use these same sheets while its instances and link IDs
  // are unchanged. Re-resolve the physical contact, never a cached pin label.
  function project(current) {
    const currentParts=new Map(current.instances.map(p=>[p.id,p]));
    const wires=new Map(current.links.map(l=>[l.id,l]));
    if(current.id!==doc.id || currentParts.size!==parts.size || wires.size!==doc.links.length ||
        [...parts].some(([id,p])=>currentParts.get(id)?.definition!==p.definition))
      throw Error('Circuit requires a new presentation');
    function latest(link) {
      const match=wires.get(link.id);
      if(!match || match.kind!==link.kind) throw Error('Missing projection link '+link.id);
      return match;
    }
    const sheets=projections.map(({paths,...g})=>({...g,wires:paths.map(path=>{
      const {color,component,anchors}=path, links=path.links.map(latest);
      const a=links[0].a,b=links.at(-1).b;
      return {a:anchor(g.left,a,anchors[0]),b:anchor(g.right,b,anchors[1]),color,component,links};
    })}));
    const blocks=tables({h,sheets,parts:currentParts,extras:extras.map(latest),definitions});
    return {sheets,blocks};
  }
  return {doc,project,...project(doc)};
}
module.exports={compile,document,verify,library};
