'use strict';
// Check the shipped classic scripts against the catalog and independent
// circuit expectations. No server, geometry, executable firmware or browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'../docs');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
const sorted=list=>list.map(x=>JSON.stringify(x)).sort();
const api=require('../docs/lib/circuit.js');
const profiles=vm.runInNewContext(read('lib/wiring.js')+'\nDeckWiring');
const art=vm.runInNewContext(read('lib/wiring-art.js')+'\nWiringArt');
const parts=require('../docs/components/library.json');
const pinouts=require('./pinouts.cjs');
const files=fs.readdirSync(path.join(root,'circuits')).filter(f=>f.endsWith('.js')&&f!=='catalog.js');
const context=vm.createContext({});
const run=file=>vm.runInContext(read(file),context,{filename:file});
run('lib/circuit.js');
run('circuits/catalog.js');
const catalog=copy(vm.runInContext('DeckCircuitCatalog',context));
const {definitions,entries,excluded}=catalog;
const docs=new Map();
for(const file of files){
  run('circuits/'+file);
  for(const [id,doc] of vm.runInContext('DeckCircuitDocuments',context)){
    assert.equal(id,doc.id);
    assert.ok(!docs.has(id),'Duplicate '+id);
    assert.equal(entries[id].bundle+'.js',file);
    docs.set(id,copy(doc));
  }
  vm.runInContext('DeckCircuitDocuments.clear()',context);
}
assert.deepEqual(catalog.schema,require('./circuit.schema.json'));
assert.deepEqual([...docs.keys()].sort(),Object.keys(entries).sort());
for(const [id,def] of Object.entries(definitions)){
  assert.ok(def.evidence && Object.keys(def.contacts).length,id);
  for(const [n,p] of Object.entries(def.contacts)){
    assert.ok(p.label && p.role && !n.includes('/'),id+' / '+n);
    assert.equal(p.id,n);
  }
  const pads=parts[id]?.placement?.pins;
  if(pads){
    const records=[...Object.values(def.contacts),...(def.unassignedPads||[])].filter(c=>c.xyMm);
    const mapped=records.map(c=>c.xyMm);
    assert.deepEqual(sorted(mapped),sorted(pads.map(p=>[p.x,p.y])),id);
  }
  const check=n=>assert.ok(def.contacts[n],id+' missing contact '+n);
  for(const group of def.conductors){
    assert.ok(group.length>1 && new Set(group).size===group.length,id);
    group.forEach(check);
  }
  for(const ch of def.channels||[]) {
    check(ch.input); check(ch.output);
    if(ch.enableLow) check(ch.enableLow);
  }
  for(const pad of pinouts[id]?.pins||[]) assert.equal(def.contacts[pad.number].label,pad.name);
}
const ids=Object.keys(parts).filter(k=>profiles.profile(k));
for(const id of ids) assert.ok(definitions[id],id);
const expected=new Set(),skipped=[];
for(const controller of ids.filter(k=>profiles.profile(k).host)){
  const h=profiles.profile(controller);
  const drawn=art.controller(h).pins,all=art.controller({...h,pinout:true}).pins;
  for(const [field,n] of Object.entries(definitions[controller].routes)){
    const label=h[field]||{sck:'GPIO11 · pin 23',mosi:'GPIO10 · pin 19'}[field];
    const pad=all[n]||all[pinouts[controller].pins.find(p=>p.number==n).anchor];
    assert.ok(pad && drawn[label],controller+' / '+n);
    assert.deepEqual([drawn[label].x,drawn[label].y],[pad.x,pad.y],controller+' / '+n);
  }
  for(const device of ids.filter(k=>!profiles.profile(k).host)){
    const d=profiles.profile(device);
    for(const option of d.options){
      const plan=d.connect(h,option);
      if(plan.reason) {
        skipped.push({controller,device,option:option??null,reason:plan.reason});
        continue;
      }
      const id=[controller,device,option].filter(Boolean).join('--');
      assert.ok(!expected.has(id),id);
      expected.add(id);
      assert.deepEqual(docs.get(id)?.pairing,copy({controller,device,option}),id);
    }
  }
}
assert.deepEqual(sorted(excluded),sorted(skipped));
const guides=new Map(),models=[];
let states=0;
for(const [id,doc] of docs){
  const {guide}=entries[id];
  if(!guides.has(guide)) guides.set(guide,[]);
  guides.get(guide).push(id);
  if(doc.model){
    models.push(id);
    assert.equal(doc.model,id);
    assert.deepEqual(JSON.parse(read('models/'+id+'/circuit.json')),doc);
    const assembly=JSON.parse(read('models/'+id+'/model.json'));
    for(const part of doc.instances.filter(p=>p.modelInstance)){
      assert.equal(assembly.instances.find(i=>i.id===part.modelInstance)?.helper,part.definition);
    }
    for(const i of assembly.instances.filter(i=>definitions[i.helper]))
      assert.ok(doc.instances.some(p=>p.modelInstance===i.id),id+' / '+i.id);
    if(doc.program) assert.ok(read('models/'+id+'/'+doc.program.file).length);
  } else assert.ok(expected.delete(id),id);
  const reordered=copy(doc);
  reordered.links.reverse();
  reordered.instances.reverse().forEach(p=>p.label='Updated label');
  for(const state of doc.states){
    states++;
    const result=api.resolve(doc,catalog,state);
    assert.deepEqual(result.diagnostics,[],id+' / '+state);
    assert.ok(result.links.length,id);
    const again=api.resolve(reordered,catalog,state);
    assert.deepEqual(again.nets,result.nets,id+' changed after reordering');
    assert.deepEqual(again.connectedNets,result.connectedNets,id+' changed connected nets after reordering');
    for(const cable of result.cables) {
      assert.equal(result.peer(cable.a),cable.b);
      assert.equal(result.peer(cable.b),cable.a);
      assert.equal(result.cable(cable.a),cable);
      assert.notEqual(result.net(cable.a),result.net(cable.b));
    }
    if(doc.scope==='continuity') assert.equal(state,'unpowered');
    if(state.startsWith('verify-')) assert.ok(!result.links.some(l=>[l.a,l.b].some(c=>c[0]==='controller')),id);
  }
}
assert.equal(expected.size,0);
assert.deepEqual(models.sort(),['chick','rat01','rat01-mini','rat01-sprint','robot-duo','robot-stride']);
for(const [guide,ids] of guides) {
  const html=read(guide);
  assert.equal(html.split('class="circuit-panel" hidden').length,2,guide);
  assert.ok(html.includes('src="../lib/circuit-viewer.js"') && html.includes('href="../lib/circuit.css"'),guide);
  const variants=html.match(/<select data-variant>(.*?)<\/select>/s)[1];
  const options=[...variants.matchAll(/value="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual([...options].sort(),ids.sort(),guide);
  const launches=[...html.matchAll(/data-simulate href="([^"]+)">Simulate &amp; Program<\/a>/g)].map(m=>m[1]);
  const playable=options.filter(id=>!entries[id].fixture && guide.startsWith('wiring/'));
  assert.ok(!playable.length || playable.length===options.length,'Mixed simulation support on '+guide);
  assert.deepEqual(launches,playable.length?['../simulation.html?template='+encodeURIComponent(options[0])]:[],guide);
}
for(const f of fs.readdirSync(path.join(root,'wiring')).filter(f=>f.includes('-to-') && f.endsWith('.html')))
  assert.ok(guides.has('wiring/'+f),f);
for(const page of ['deck2000_models','deck2000_parts','construction','electronics','wiring','pinouts'])
  assert.doesNotMatch(read(page+'.html'),/src="[^"]*(?:lib\/circuit|circuits\/)/);

const cell='electronics_18650_cell';
assert.equal(definitions[cell].isolated,true);
assert.deepEqual(Object.keys(definitions[cell].contacts),['+','−']);
const cellArt=art.module('18650_cell','18650');
assert.equal(cellArt.pins['+'].y,70);
assert.equal(cellArt.pins['−'].y,370);
const duo=docs.get('robot-duo'), pico='electronics_raspberry_pi_pico2--';
const bb='breadboard';
const base=api.resolve(duo,catalog);
const connected=(result,a,b)=>{
  assert.ok(result.index.has(a)&&result.index.has(b),a+' / '+b);
  return result.index.get(a)===result.index.get(b);
};
const faults=(doc,edit,state)=>{
  const altered=copy(doc);
  edit(altered);
  return api.resolve(altered,catalog,state);
};
const wire=(a,b)=>d=>d.links.push({id:'extra',kind:'wire',a,b});
const has=(result,rule)=>assert.ok(result.diagnostics.some(d=>d.rule===rule),rule+' '+JSON.stringify(result.diagnostics));
const regulators=[...docs.values()].filter(d=>d.pairing?.device==='electronics_ams1117');
assert.equal(regulators.length,13);
assert.deepEqual(definitions.electronics_ams1117.fixedRegulator.outputsV,[1.2,1.5,1.8,2.5,3.3,5]);
for (const doc of regulators) {
  const graph=api.resolve(doc,catalog);
  assert.equal(graph.powerSource('ams1117/1'),'power');
  assert.equal(graph.powerSource('ams1117/2'),undefined);
  const part=(d,id)=>d.instances.find(p=>p.id===id);
  assert.equal(part(doc,'ams1117').parameters.outputV,3.3);
  assert.equal(part(doc,'power').parameters.voltageV,5);
  assert.deepEqual(part(doc,'load').parameters,{resistanceOhm:100,powerW:.5});
  assert.equal(part(doc,'ina219').definition,'electronics_ina219');
  assert.deepEqual(doc.buses.flatMap(b=>b.targets||[]),[{instance:'ina219',address7:0x40}]);
  for (const [a,b] of [['ams1117/1','power/+'],['ams1117/3','power/−'],['ams1117/2','ina219/8'],
                       ['ina219/7','load/+'],['load/−','ams1117/3'],['ina219/2','ams1117/3']])
    assert.ok(connected(graph,a,b),doc.id+' '+a+' → '+b);
  assert.equal(new Set(['ams1117/1','ams1117/2','ams1117/3','ina219/7','ina219/1'].map(key=>graph.index.get(key))).size,5);
  has(faults(doc,wire(['ina219','7'],['ams1117','3'])),'short');
  has(faults(doc,wire(['ams1117','2'],['ina219','3'])),'short');
  has(faults(doc,wire(['ams1117','2'],['power','+'])),'parallel-sources');
  has(faults(doc,d=>{d.links=d.links.filter(l=>![l.a,l.b].some(p=>p.join('/')==='ina219/1'));}),'open');
  has(faults(doc,wire(['ams1117','2'],['ina219','1'])),'check-backfeed');
  has(faults(doc,d=>part(d,'ams1117').parameters.outputV=5),'insufficient-input-voltage');
  assert.throws(()=>faults(doc,d=>part(d,'ams1117').parameters.outputV=4.2),/fixed output/);
}
const remove=(pin,kind)=>d=>{d.links=d.links.filter(l=>!(l.kind===kind && l.a[1]===pin));};
for (const terminal of ['+','−']) assert.throws(()=>faults(duo,d=>{
  d.instances.push({id:'loose-cell',definition:cell});
  wire(['loose-cell',terminal],[bb,'E30'])(d);
}),/disconnected.*layout only/);
const count=(doc,def)=>doc.instances.filter(p=>p.definition===def).length;
assert.equal(Object.keys(definitions.electronics_mb102_breadboard.contacts).length,400);
const holes=definitions.electronics_mb102_breadboard.contacts;
assert.equal(new Set(Object.values(holes).map(h=>h.xyMm.join('/'))).size,400);
assert.deepEqual(holes.A1.xyMm,[-13.97,36.83]);
assert.deepEqual(holes.J30.xyMm,[13.97,-36.83]);
assert.deepEqual(holes['L-6'].xyMm,[-20.98,20.32]);
assert.equal(base.links.filter(l=>l.kind==='seat').length,48);
assert.ok(connected(base,'pico/6','imu/4')&&connected(base,'pico/6','range/4'));
assert.ok(!connected(base,'breadboard/A6','breadboard/J6'));
assert.ok(!connected(base,'pico/36','pico/40'));
const missing=faults(duo,remove('A6','jumper'));
has(missing,'missing-SDA');
assert.ok(connected(missing,'imu/4','range/4')&&!connected(missing,'imu/4','pico/6'));
assert.ok(connected(missing,'pico/7','imu/3'));
has(faults(duo,wire([bb,'B6'],[bb,'B7'])),'bridged-lines');
const crossed=faults(duo,d=>{
  const [a,b]=['A6','A7'].map(n=>d.links.find(l=>l.a[1]===n));
  [a.b,b.b]=[b.b,a.b];
});
has(crossed,'missing-SDA'); has(crossed,'missing-SCL');
has(faults(duo,remove('L-1','rail')),'open');
has(faults(duo,remove('J23','jumper')),'open');
has(faults(duo,wire([bb,'J22'],[bb,'B7'])),'used-open-contact');
has(faults(duo,d=>d.buses[0].targets[1].address7=0x68),'address-conflict');
has(faults(duo,wire(['servo-supply','+'],['servo-supply','−'])),'shorted-source');
has(faults(duo,wire(['servo-supply','+'],['pico','6'])),'above-nominal-voltage');
has(faults(duo,d=>{
  d.instances.push({id:'other',definition:'power'});
  wire(['servo-supply','+'],['other','+'])(d);
}),'parallel-sources');
for(const [edit,expected] of [
  [wire([bb,'C6'],[bb,'B7']),/Occupied contact/],
  [wire([bb,'Z8'],[bb,'B7']),/Unknown endpoint/],
  [wire(['pico','usb'],['imu','1']),/Use a cable/],
  [d=>d.version=2,/unsupported version/],
  [d=>d.nets=[],/unknown field/],
  [d=>d.instances.push(d.instances[0]),/Duplicate instance/],
  [d=>d.instances[0].definition='absent',/Unknown definition/],
  [d=>d.links[0].states=['missing'],/Unknown state/],
  [d=>d.links.push(d.links[0]),/Duplicate link/],
  [d=>d.program.file='../duo.py',/invalid string/]
]) assert.throws(()=>faults(duo,edit),expected);
const pins=doc=>doc.buses.find(b=>b.kind==='pwm').lines.map(l=>{
  const [id,n]=l.contacts[0];
  return definitions[doc.instances.find(i=>i.id===id).definition].contacts[n].label;
});
assert.deepEqual(pins(duo),['GP6','GP7','GP8','GP9','GP10','GP11']);
assert.match(read('models/robot-duo/duo.py'),/PINS = \(6, 7, 8, 9, 10, 11\)/);
assert.match(read('models/robot-duo/duo.py'),/I2C\(0, sda=Pin\(4\), scl=Pin\(5\), freq=100000/);
assert.deepEqual(pins(docs.get('robot-stride')),['D2','D3','D4','D5','D6','D7','D8','D9']);
assert.match(read('models/robot-stride/Stride/Stride.ino'),/drive\[i\].attach\(i\+2\)/);
// Change one contact on a saved copy. The published table and drawing
// must select the changed pin while the original intent still fails.
const device='electronics_mpu6050_gy521_compact';
const h=profiles.profile('electronics_raspberry_pi_pico2'), sensor=profiles.profile(device);
const pilot=require('./circuits.cjs').compile(device,h,sensor,sensor.connect(h));
const edit=copy(pilot.doc);
edit.links.find(l=>api.key(l.a)==='controller/6').a[1]='9';
has(api.resolve(edit,catalog),'missing-SDA');
const view=pilot.project(edit);
assert.ok(view.blocks[0].rows.some(([a,b])=>a===h.a && b==='SDA'));
assert.ok(view.sheets[0].wires.some(w=>w.a===h.a && w.b==='SDA'));
assert.ok(pilot.blocks[0].rows.some(([a,b])=>a===h.sda && b==='SDA'));
const led=docs.get(pico+'electronics_mb102_breadboard');
has(faults(led,d=>{
  for(const l of d.links.filter(l=>l.a[0]==='led')) l.a[1]=l.a[1]==='anode'?'cathode':'anode';
}),'open');
const panel=docs.get(pico+'display_ws2812b_8x8');
has(faults(panel,d=>{
  const part=d.instances.find(p=>p.definition==='polarized-capacitor');
  for(const l of d.links) for(const end of [l.a,l.b]) if(end[0]===part.id) end[1]=end[1]==='+'?'−':'+';
}),'open');
const chain=docs.get('electronics_raspberry_pi_2b--display_max7219_8x8--chain');
assert.equal(count(chain,'display_max7219_8x8'),2);
assert.equal(count(chain,'resistor'),3);
assert.equal(count(chain,'capacitor'),1);
const result=api.resolve(chain,catalog);
assert.ok(connected(result,'controller/12','buffer/2'));
assert.ok(connected(result,'max7219_8x8/8','max7219_8x8-2/3'));
assert.ok(!connected(result,'buffer/2','buffer/3'));
has(faults(chain,wire(['buffer','2'],['buffer','3'])),'short');
const pair=docs.get(pico+'motor_sg90--pca');
assert.equal(count(pair,'motor_sg90'),2);
assert.ok(pair.limitations.some(x=>x.includes('Peak load')));
assert.ok(connected(api.resolve(pair,catalog),'servo-2/PWM','pca9685/CH1.P'));
has(faults(pair,wire(['pca9685','L5'],['pca9685','T1'])),'short');
const charger=docs.get(pico+'electronics_tp4056_usb_c');
for(const state of ['charge','discharge']){
  const charge=api.resolve(charger,catalog,state);
  assert.equal(charge.cables.length,1);
  assert.equal(charge.links.some(l=>l.a[0]==='boost'||l.b[0]==='boost'),state==='discharge');
  assert.equal(charge.links.some(l=>l.a[0]==='controller'),state==='discharge');
}
has(faults(charger,d=>d.links.forEach(l=>{delete l.states;}),'charge'),'unexpected-connection');
has(faults(charger,wire(['tp4056_usb_c','3'],['tp4056_usb_c','4'])),'short');
assert.throws(()=>faults(docs.get(pico+'electronics_header_1x8'),
  d=>d.instances.push({id:'source',definition:'power'})),/Supply in continuity/);
for(const id of ['rat01','rat01-mini','rat01-sprint']){
  const doc=docs.get(id);
  const sw=id==='rat01-mini'?'drive-switch':'power';
  for(const state of doc.states) assert.equal(connected(api.resolve(doc,catalog,state),sw+'/tab0',sw+'/tab1'),state==='drive-on');
}
console.log('Verified '+Object.keys(definitions).length+' definitions, '+docs.size+' circuits, '+states+
  ' states and '+guides.size+' guide bindings. Circuit fault tests passed.');
