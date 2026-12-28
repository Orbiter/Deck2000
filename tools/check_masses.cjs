'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {masses,prints,validate,publish}=require('./masses.cjs');
const {estimate,volumeCm3}=require('./print_masses.cjs');
const input=require('../docs/masses.json');
const read=file=>fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
const load=(file,name)=>structuredClone(vm.runInNewContext(read(file)+';'+name));

// A set can coexist with an estimate for one member. The other member
// must never acquire either the set mass or a mass inferred by subtraction.
const ids=new Set(['a','b']);
const pair={name:'Pair',members:['a','b'],grams:15,status:'measured'};
const sample={version:1,items:{a:{grams:4.5,status:'estimated'}},combinations:[pair]};
const mock={a:{},b:{}};
const unresolved={name:'Unknown revision',note:'Empty',grams:3,status:'measured'};
const isolated={a:{},b:{}};
publish(isolated,{...sample,unmatched:[unresolved]});
assert.throws(()=>validate({...sample,unmatched:[{...unresolved,note:undefined}]},ids),/unmatched weighing/);
publish(mock,sample);
assert.deepEqual(isolated,mock);
assert.equal(mock.a.massLabel,'4.5 g · estimated / Pair · 15 g · measured together');
assert.equal(mock.b.massLabel,'Pair · 15 g · measured together');
assert.equal(mock.b.mass,undefined);
assert.throws(()=>validate({...sample,items:{a:{grams:1,status:'measured',note:''}}},ids),/measurement note/);
assert.throws(()=>validate({...sample,items:{a:{grams:6,status:'measured',printed:'false'}}},ids),/printed flag/);
for (const grams of [0,-1,'2',NaN,Infinity])
  assert.throws(()=>validate({...sample,items:{a:{grams,status:'measured'}}},ids),/positive grams/);
assert.throws(()=>validate({...sample,items:{a:{grams:1,status:'unknown'}}},ids),/status/);
assert.throws(()=>validate(sample,new Set(['a'])),/Unknown/);
assert.throws(()=>validate({...sample,combinations:[pair,{...pair,members:['b','a']}]},ids),/Duplicate/);

// Neither non-printed hardware, estimates nor an outlying sample should
// influence the fit. Replacing an estimate with a weighing takes priority.
const weighed=grams=>({grams,status:'measured'});
const data={items:{a:weighed(1),b:weighed(2.2),c:weighed(3.6),d:weighed(10),
  hardware:weighed(500),board:{...weighed(6),printed:false},manual:{grams:20,status:'estimated'}},
  combinations:[{...pair,allocateByVolume:true,members:['center','rim']}]};
const volumes={a:1,b:2,c:3,d:1,board:6,manual:1,center:2,rim:3,other:6};
const trial=estimate(data,volumes);
assert.deepEqual(trial.calibration.excluded,['d']);
assert.deepEqual(trial.calibration.used,['a','b','c']);
assert.deepEqual(trial.items.board,data.items.board);
assert.deepEqual(trial.items.d,weighed(10));
assert.deepEqual(trial.items.manual,data.items.manual);
assert.deepEqual(trial.items.other,{grams:6.8,status:'estimated'});
assert.deepEqual(trial.items.center,{grams:6,status:'estimated'});
assert.deepEqual(trial.items.rim,{grams:9,status:'estimated'});
data.items.center=weighed(5);
const revised=estimate(data,volumes);
assert.deepEqual(revised.items.center,weighed(5));
assert.deepEqual(revised.items.rim,{grams:10,status:'estimated'});
assert.equal(data.items.rim,undefined);

// Independently integrate x over the oriented YZ projection of the OBJ
// triangles. The production calculation uses tetrahedra from the STL.
function objVolume(id) {
  const vertices=[null];
  let total=0;
  for (const line of read('parts/'+id+'.obj').split('\n')) {
    if (line.startsWith('v ')) vertices.push(line.trim().split(/\s+/).slice(1,4).map(Number));
    if (!line.startsWith('f ')) continue;
    const face=line.trim().split(/\s+/).slice(1).map(s=>vertices[parseInt(s,10)]);
    assert.equal(face.length,3,id);
    const [a,b,c]=face;
    total+=(a[0]+b[0]+c[0])*((b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]));
  }
  return total/6000;
}
const broken=fs.readFileSync(path.join(__dirname,'../docs/parts/handle_120_25_10.stl')).subarray(0,-50);
broken.writeUInt32LE(broken.readUInt32LE(80)-1,80);
assert.throws(()=>volumeCm3(broken,'test'),/open or inconsistently wound/);
const {used,excluded,densityGPerCm3}=prints.calibration;
const idsPrinted=Object.keys(prints.volumes);
const volumeUsed=used.reduce((sum,id)=>sum+objVolume(id),0);
const massUsed=used.reduce((sum,id)=>sum+input.items[id].grams,0);
assert.ok(Math.abs(massUsed/volumeUsed-densityGPerCm3)<.0001);
for (const [id,m] of Object.entries(input.items)) assert.deepEqual(masses.items[id],m,id);
for (const group of input.combinations.filter(g=>g.allocateByVolume)) {
  if (group.members.some(id=>prints.allocated.has(id)))
    assert.ok(Math.abs(group.members.reduce((g,id)=>g+masses.items[id].grams,0)-group.grams)<.005);
}
const {entries,massGroups,sections}=load('lib/pages.js','DeckPages');
assert.deepEqual(massGroups,masses.combinations);
assert.deepEqual(Object.keys(entries).filter(id=>entries[id].path.startsWith('parts/')).sort(),idsPrinted.sort());
assert.equal(read('parts/masses.csv').trimEnd().split('\n').length,1+idsPrinted.length);
for (const id of idsPrinted) {
  const volume=prints.volumes[id],record=entries[id].mass;
  assert.ok(Math.abs(objVolume(id)/volume-1)<.0001,id+' OBJ / STL volume mismatch');
  if (!input.items[id]) assert.equal(record.status,'estimated',id);
  if (prints.modeled.has(id)) assert.ok(Math.abs(record.grams-volume*densityGPerCm3)<=.005,id);
}
for (const [id,entry] of Object.entries(entries)) {
  assert.deepEqual(entry.mass,masses.items[id],id);
  const groups=massGroups.filter(g=>g.members.includes(id));
  if (!entry.mass && !groups.length) continue;
  for (const m of [entry.mass,...groups].filter(Boolean))
    assert.ok(entry.massLabel.includes(m.grams+' g · '+m.status),id);
  if (entry.mass?.note) assert.ok(entry.massLabel.includes(entry.mass.note),id+' missing weighing conditions');
  const section=entry.path.split('/')[0];
  const label=entry.massLabel.replaceAll('&','&amp;').replaceAll('<','&lt;')
    .replaceAll('>','&gt;').replaceAll('"','&quot;');
  for (const file of [entry.path,entry.viewer,sections[section].path])
    assert.ok(read(file).includes('<span class="part-mass">'+label+'</span>'),file+' missing mass for '+id);
}
const {torso,fixtures,cell}=load('lib/simulation/duo-leg.js','({torso:DeckTorso,fixtures:DeckLegFixtures,cell:DeckDuoCell})');
for (const group of [torso,...Object.values(fixtures).flatMap(f=>f.groups)])
  for (const {instance,mass} of group.members)
    if (instance.part && !instance.variant) assert.deepEqual(mass,entries[instance.part].mass,instance.id);
for (const [id,count] of Object.entries({electronics_mb102_breadboard:1,electronics_mpu6050_gy521_compact:1,
  electronics_18650_battery_shield_v3:1,screw_m2p5_06_small:6,insert_m3_5p7:4})) {
  const members=torso.members.filter(m=>m.instance.helper===id);
  assert.equal(members.length,count,id);
  assert.equal(masses.items[id].status,'measured');
  for (const member of members) assert.deepEqual(member.mass,masses.items[id],id);
}
// The whole assembly contains the fixed support hardware once in the torso.
const installed=[torso,...Object.values(fixtures).flatMap(f=>f.groups.slice(1))].flatMap(g=>g.members);
for (const [id,count] of Object.entries({motor_sg90:6,'moving-parts_sg90_double_horn':6,electronics_raspberry_pi_pico2:1})) {
  const members=installed.filter(m=>m.instance.helper===id);
  assert.equal(members.length,count,id);
  assert.equal(entries[id].mass.status,'measured');
  for (const member of members) assert.deepEqual(member.mass,entries[id].mass,id);
}
assert.equal(cell.helper,'electronics_18650_cell');
assert.deepEqual(cell.mass,masses.items[cell.helper]);
assert.equal(cell.mass.grams,44.7);
assert.ok(!torso.members.some(m=>m.instance.helper===cell.helper),'Count the detachable DUO cell separately');
console.log('Verified mass labels, combined measurements and DUO breadboard, IMU, shield and fastener masses.');
console.log(idsPrinted.length+' printed parts · '+densityGPerCm3.toFixed(5)+' g/cm³ from '+used.length+
  ' samples · omitted from calibration: '+excluded.join(', '));
