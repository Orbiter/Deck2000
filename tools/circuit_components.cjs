'use strict';
// Pinouts own physical IDs. An anchor is a drawing key, never a global net.
const specs = require('./pinouts.cjs');
const library = require('../docs/components/library.json');
const definitions = Object.create(null);
const anchors = new Map();

function register(id, evidence, contacts, conductors=[]) {
  if (definitions[id]) throw Error('Duplicate definition '+id);
  const byId = Object.create(null);
  for (const contact of contacts) {
    if (byId[contact.id]) throw Error(id+' duplicate contact '+contact.id);
    byId[contact.id]=contact;
  }
  definitions[id]={evidence,contacts:byId,conductors};
  anchors.set(id,new Map());
}
function bind(id,key,number) {
  if (!definitions[id]?.contacts[number]) throw Error(id+' missing contact '+number);
  const map=anchors.get(id);
  if(map.has(String(key)) && map.get(String(key))!==String(number)) throw Error(id+' ambiguous '+key);
  map.set(String(key),String(number));
}
function contact(id,key) {
  const ref=anchors.get(id)?.get(String(key));
  if(!ref) throw Error('Unmapped circuit contact '+id+' / '+key);
  return ref;
}
// Map the physical contact back to an artwork position. Only aliases
// (e.g. TX and GPIO on the same pad) require the original display choice.
function drawingKey(id,number,preferred) {
  const keys=[...anchors.get(id)].filter(([,n])=>n===number).map(([k])=>k);
  if(keys.length===1) return keys[0];
  if(keys.includes(String(preferred))) return String(preferred);
  throw Error('Missing or ambiguous drawing anchor '+id+' / '+number);
}
function add(id,key,role='terminal',label=key) {
  if(definitions[id].contacts[key]) throw Error(id+' duplicate '+key);
  definitions[id].contacts[key]={id:key,label,role};
  bind(id,key,key);
}
function terminals(id,keys,conductors=[],evidence='wiring') {
  register(id,evidence,[],conductors);
  for(const key of typeof keys==='string'?keys.split(' '):keys) add(id,key);
}
const range=n=>Array.from({length:n},(_,i)=>String(i+1));
for(const [id,spec] of Object.entries(specs)){
  const contacts=spec.pins.map(({number,name,group,role,alt,detail,note})=>({
    id:String(number),label:name,role:group,description:role,marking:detail,functions:alt, note
  }));
  for (const socket of spec.connectors||[]) socket.pins.forEach(([label,role,note],i)=>
    contacts.push({id:socket.code+'.'+(i+1),connector:socket.port,label,role,note}));
  register(id,'pinout',contacts);
  const def=definitions[id];
  def.sources=spec.sources?.map(([,url])=>url);
  // The footprint is in the component model's local frame. Published
  // pinouts preserve physical order except for these explicit bank changes.
  const pads=library[id].placement.pins;
  if(pads){
    let ordered=spec.pins;
    if(id==='electronics_heltec_wifi_lora_32_v4') ordered=[
      ...ordered.slice(0,18).reverse(),...ordered.slice(18,36).reverse(),...ordered.slice(36)];
    if(id==='electronics_pca9685') ordered=[...ordered.slice(14),...ordered.slice(0,12)];
    pads.forEach(({x,y,name},i)=>{
      const c=def.contacts[ordered[i].number];
      c.xyMm=[x,y];
      c.placementLabel=name;
    });
  }
  if(library[id].facet==='controllers' || id==='electronics_pca9685') continue;
  for(const p of spec.pins) bind(id,p.anchor??p.name,p.number);
}
const pca='electronics_pca9685';
for(const [anchor,number] of Object.entries({VCC:'L5',GND:'L1',SDA:'L4',SCL:'L3','s+':'T1','s−':'T2'}))
  bind(pca,anchor,number);
for(let ch=0;ch<16;ch++) for(const [key,row] of [['PWM','P'],['V+','V'],['GND','G']])
  bind(pca,key+ch,'CH'+ch+'.'+row);
const ties=(id,...groups)=>definitions[id].conductors.push(...groups.map(group=>group.split(' ')));
ties(pca,'L1 R1 T2 '+range(16).map(n=>'CH'+(n-1)+'.G').join(' '),'L3 R3','L4 R4','L5 R5',
  'L6 R6 '+range(16).map(n=>'CH'+(n-1)+'.V').join(' '));
ties('display_max7219_8x8','1 6','2 7','4 9','5 10');
ties('electronics_d24v50f5','3 4');
ties('electronics_tb6612fng','3 8 16');
ties('electronics_433mhz_receiver','2 3');
ties('electronics_ina219','5 7','6 8');
// The physical part determines the voltage. No trimmer or control bus.
definitions.electronics_ams1117.fixedRegulator={
  input:'1',output:'2',ground:'3',outputsV:[1.2,1.5,1.8,2.5,3.3,5],defaultV:3.3
};
add('electronics_tp4056_usb_c','usb','connector');

// Physical header choices are explicit, even on boards with repeated rails.
// Keys correspond to the wiring profiles, not to names printed on the board.
function controller(id,numbers,extras={}) {
  const def=definitions[id];
  def.logicV=id==='electronics_arduino_nano_v3'?5:3.3;
  const fields='sda scl a b c d tx rx v g five dcInput'.split(' ');
  def.routes={...Object.fromEntries(fields.flatMap((f,i)=>numbers[i]?[[f,String(numbers[i])]]:[])),...extras};
  if(id!=='electronics_esp12e_esp8266') add(id,'usb','connector');
  if(extras.mosi) for (const k of ['camera','display','hdmi','host']) add(id,k,'connector');
}
for (const suffix of ['2b','3b','4b','5','zero2w'])
  controller('electronics_raspberry_pi_'+suffix,[3,5,12,16,18,22,8,10,1,6,2],{mosi:'19',sck:'23'});
controller('electronics_raspberry_pi_pico2',[6,7,9,10,11,12,1,2,36,8,40,39]);
controller('electronics_arduino_nano_v3',[23,24,12,13,6,8,10,11,17,4,27,27],{analog:'19'});
controller('electronics_esp32_s3_devkitc_1','J1.12 J1.15 J1.4 J1.5 J1.6 J1.7 J1.10 J1.11 J1.1 J1.22  J1.21'.split(' '));
controller('electronics_heltec_wifi_lora_32_v4','J2.13 J2.14 J3.15 J3.16 J3.17 J2.12 J3.16 J3.15 J3.2 J2.1 J2.2 J2.2'.split(' '));
controller('electronics_nodemcu_lolin_v3','R3 R2 R8 R9 R10 R3 R8 R9 R6 R7 L3 L15'.split(' '));
for(const suffix of ['d1_mini_esp8266_usb_c','d1_mini_lite_esp8285'])
  controller('electronics_'+suffix,'R4 R3 L4 L5 L6 R4 L4 L5 L8 R7  R8'.split(' '));
controller('electronics_esp12e_esp8266',[19,20,5,6,7,19,5,6,8,15,null,8]);
function hostAnchors(id,h) {
  for(const [field,n] of Object.entries(definitions[id].routes)){
    const key={mosi:'GPIO10 · pin 19',sck:'GPIO11 · pin 23'}[field]||h[field];
    if(!key) throw Error(id+' missing '+field);
    bind(id,key,n);
  }
  if(h.bare) for(const [key,n] of Object.entries({RST:1,EN:3,GPIO0:18,GPIO2:17,GPIO15:16,TXD:22,RXD:21}))
    bind(id,key,n);
}

const {mb102,full}=require('./breadboards.cjs');
for (const [id,evidence,grid] of [
  ['electronics_mb102_breadboard','mb102',mb102],
  ['electronics_breadboard_830','split830',full]
]) {
  register(id,evidence,Object.values(grid.contacts),grid.conductors);
  definitions[id].breadboard=grid.breadboard;
  for (const no of Object.keys(grid.contacts)) bind(id,no,no);
  bind(id,'−','L-1');
}
const mm=(x,y)=>[+x.toFixed(4),+y.toFixed(4)];
const pitch=2.54;
for (const n of [8,20]) {
  const id='electronics_header_1x'+n;
  terminals(id,range(n));
  definitions[id].header=true;
  for(const i of range(n)) definitions[id].contacts[i].xyMm=mm((i-(n+1)/2)*pitch,0);
}
terminals('junction','+ −');

// These definitions describe the guide terminals only. No package pin
// numbering or hidden internal nets are inferred from the mesh.
for(const [id,keys] of Object.entries({
  electronics_hc_sr501:'VCC OUT GND',electronics_sound_lm393:'VCC OUT GND',
  electronics_kcd1:'tab0 tab1',electronics_relay_5v_1ch:'VCC GND IN',
  electronics_esp32_2432s028r:'GND GPIO27 GPIO22 usb',electronics_ov5647_wide:'CSI',
  electronics_usb_c_pd_trigger:'usb + − VIN GND SDA SCL',electronics_usb_c_pd_trigger_dip:'usb + −',
  electronics_usb_a_2_wire:'+ − usb',electronics_3s_18650_holder:'+ −',
  motor_sg90:'PWM + GND',motor_rds3218:'PWM + GND',motor_feetech_st3215_c018:'ST',
  motor_n20:'A+ A−',motor_n20_m4_55:'A+ A−',motor_tt_dual_shaft:'A+ A−',motor_jgy370:'A+ A−',
  power:'+ −',usb:'usb',pack:'+ −','protected-3s':'P+ P−',meter:'+ −',
  'esp-uart':'RX TX GND',driver:'HDMI TTL LED Keys USB',keys:'Keys',touchboard:'Tail USB',
  level:'HV LV GND HV1 LV1 HV2 LV2 HV3 LV3 HV4 LV4',boost:'VIN+ VIN− usb',
  usb_source_5v:'IN+ IN− usb',divider:'ECHO GND tap','adc-divider':'high low addr mid',
  'stereo-speaker':'+ −',speaker:'A B',dual:'A+ A− B+ B−',load:'+ −',rain_plate:'A B',
  stsBridge:['RX','TX','GND','DC +','DC −','ST','USB'],resistor:'1 2',capacitor:'1 2','polarized-capacitor':'+ −',
  led:'anode cathode',fuse:'1 2',antenna:'feed'
})) terminals(id,keys);
terminals('electronics_18650_cell','+ −');
terminals('electronics_potentiometer','1 2 3');
for (const [i,label] of ['1 · CCW','2 · Wiper','3 · CW'].entries())
  definitions.electronics_potentiometer.contacts[i+1].label=label;
definitions.electronics_18650_cell.isolated=true;
for(const id of Object.keys(library)){
  if(id.startsWith('fan_')) terminals(id,'+ − PWM tach');
  if(id.startsWith('display_ws2812b_')) terminals(id,'+5V − DIN GND DOUT',[['−','GND']]);
  if(id.startsWith('display_raspberry_pi_touch_')) terminals(id,'5V GND DSI');
  if(id.startsWith('display_hdmi_9inch_')) terminals(id,'LCD LED tail');
  if(id.startsWith('electronics_18650_battery_shield_')) terminals(id,'usb');
}
for(const key of ['buffer','lvc125']){
  terminals(key,range(14));
  definitions[key].channels=[[2,3,1],[5,6,4],[9,8,10],[12,11,13]].map(([a,b,en])=>
    ({input:String(a),output:String(b),enableLow:String(en)}));
}
terminals('tc4420',range(8));
terminals('lvc1g17',range(5));
ties('adc-divider','low addr');
definitions.level.channels=range(4).map(n=>({input:'LV'+n,output:'HV'+n,bidirectional:true}));
definitions.lvc1g17.channels=[{input:'2',output:'4'}];
definitions.tc4420.channels=[{input:'2',output:'7'}];

// Whole plugs have no implied pin-to-pin conductivity.
for(const [id,def] of Object.entries(definitions)){
  if(def.evidence!=='wiring') continue;
  for(const pin of Object.values(def.contacts)){
    if(['usb','USB','ST','CSI','DSI'].includes(pin.id) ||
        ['driver','keys','touchboard'].includes(id) || id.startsWith('display_hdmi_'))
      pin.role='connector';
  }
}
for(const [id,def] of Object.entries(definitions)){
  const pads=library[id]?.placement?.pins;
  if(!pads || def.evidence==='pinout') continue;
  // Footprint labels alone cannot assign alternate pads to a guide lead.
  def.unassignedPads=[];
  for(const {name,x,y} of pads){
    if(['electronics_hc_sr501','electronics_potentiometer','resistor'].includes(id)) def.contacts[name].xyMm=[x,y];
    else def.unassignedPads.push({label:name,xyMm:[x,y]});
  }
}
definitions.electronics_kcd1.switchContacts=['tab0','tab1'];

// The v1 schema owns field names and base units. An empty field in a
// personal draft stays unknown until filled in, including power ratings.
const positive=require('./circuit.schema.json').$defs.positive;
const parameter=(label,unit,limits={})=>({...positive,label,unit,optional:true,showWhenEmpty:false,...limits});
const voltageV=parameter('Voltage','V'),outputV=parameter('Output','V');
const resistanceOhm=parameter('Resistance','Ω'),powerW=parameter('Power','W');
const tolerancePercent=parameter('Tolerance','%',{maximum:100});
const capacitanceF=parameter('Capacitance','F'),ratingV=parameter('Rating','V');
// Bare components expose empty inputs. Template-specific annotations
// (e.g. a converter output) appear only where the template records them.
const editable=(main,ratings={})=>Object.fromEntries(Object.entries({...main,...ratings})
  .map(([key,field])=>[key,{...field,showWhenEmpty:true,nominal:Object.hasOwn(main,key)}]));
// Presets are shortcuts in base units. Keep custom values and missing
// ratings intact, including older circuits with only a nominal resistance.
definitions.resistor.generator={type:'parametric',version:2,implementation:'axialResistor'};
definitions.resistor.parameters=editable({
  resistanceOhm:{...resistanceOhm,presets:[220,330,1000,4700,10000,100000]}
},{
  tolerancePercent:{...tolerancePercent,prefix:'±',presets:[.1,.5,1,2,5,10]},
  powerW:{...powerW,label:'Power rating',presets:[.125,.25,.5,1,2],
    hint:'Power is rated separately. Check the part’s datasheet for its rating and dimensions.'}
});
definitions.load.parameters={resistanceOhm,powerW};
definitions.electronics_potentiometer.generator={type:'parametric',version:1,implementation:'potentiometer'};
definitions.electronics_potentiometer.parameters={
  resistanceOhm:{...resistanceOhm,label:'End-to-end resistance',showWhenEmpty:true,optional:false,
    default:10000,presets:[1000,4700,10000,50000,100000,1000000]},
  wiperPercent:{type:'number',label:'Wiper position',unit:'%',minimum:0,maximum:100,default:50,
    slider:true,sliderDigits:1,hint:'Turn clockwise from pin 1 (0%) toward pin 3 (100%). Pin 2 is the wiper.'},
  tolerancePercent:{...tolerancePercent,prefix:'±',showWhenEmpty:true},
  powerW:{...powerW,label:'Track power rating',showWhenEmpty:true,
    hint:'Check the actual track and wiper limits. Use the wiper as a signal input to a high-impedance device.'}
};
for (const id of ['capacitor','polarized-capacitor'])
  definitions[id].parameters=editable({capacitanceF},{ratingV,tolerancePercent});
definitions.power.parameters={...editable({voltageV}),minimumA:parameter('Minimum current','A')};
definitions.junction.parameters={voltageV};
definitions.antenna.parameters={lengthMm:parameter('Length','mm')};
for (const id of ['boost','electronics_d24v50f5','electronics_lm2596','electronics_mt3608',
    'electronics_usb_c_pd_trigger','electronics_usb_c_pd_trigger_dip'])
  definitions[id].parameters={outputV};
module.exports={definitions,contact,hostAnchors,drawingKey};
