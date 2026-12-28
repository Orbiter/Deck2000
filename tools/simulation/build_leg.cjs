'use strict';
// Compile the leg and whole-robot fixtures from the offline viewer assets.
// Use exactly the same local tensors, mass precedence and placement as a personal copy.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../docs');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const ctx=vm.createContext({});
for (const file of ['parts/catalog','components/catalog'])
  vm.runInContext(read(file+'.js'),ctx);
const {parts,helpers}=vm.runInContext('({parts:partCatalog,helpers:helperCatalog})',ctx);
const model=JSON.parse(read('models/robot-duo/model.json'));
const library=JSON.parse(read('parts/mechanics.json'));
const {masses}=require('../masses.cjs');
const physical=require('../../docs/lib/simulation/physical.js');
const catalog=require('../../docs/lib/simulation/shapes.js');

function combine(group) {
  const bodies=group.members.map(({instance,mass})=>
    physical.resolve({...instance,mass:physical.snapshot(instance,mass)},catalog));
  const {massKg,centerMm,inertiaKgM2,unknown,approximate}=physical.properties(bodies);
  assert.deepEqual([...unknown,...approximate],[],'Incomplete physical data for '+group.id);
  const sources=bodies.map((b,i)=>{
    const name=b.part||b.helper;
    if (catalog.sources[name]) return catalog.sources[name];
    const label=b.part?b.mass.status+' mass':
      group.members[i].mass?name+' · '+b.mass.grams+' g '+b.mass.status:'Estimated mass';
    return label+' · '+physical.distribution(b,catalog);
  });
  return {...group,massKg,centerMm,inertiaKgM2,sources:[...new Set(sources)]};
}
function member(instance) {
  const encoded=instance.part?parts[instance.part+'.obj']:helpers[instance.helper].obj;
  assert.ok(encoded.src && encoded.key);
  return {instance,encoded,mass:instance.variant?undefined:masses.items[instance.part||instance.helper]};
}
function fixture(side) {
  const sign=side==='left'?-1:1, x=sign*23.5;
  const offset=-Math.sqrt(52**2-46**2);
  const links=[[0,offset,-46],[0,-offset,-46]];
  const groups=[];
  function group(id,stages,axis,pivot,match) {
    const members=model.instances.filter(p=>match(p.id)).map(member);
    assert.ok(members.length,id);
    groups.push(combine({id,stages,axis,pivot,members}));
  }
  const pick=re=>id=>id.startsWith(side+'-') && re.test(id.slice(side.length+1));
  group('support',0,null,null,id=>id==='hips'||pick(/^(upper-motor|hip-)/)(id));
  for (const [i,name] of ['upper','lower'].entries()) {
    const y=i?offset:0, z=i?94:164;
    group(name+'Drive',i,i,[sign*35,y-sign*12,z],pick(new RegExp('^'+name+'-(crank|horn)$')));
    group(name+'Rod',i,i,[sign*35,y+sign*12,z],pick(new RegExp('^'+name+'-rod$')));
  }
  group('carrier',1,null,null,pick(/^(knee|top-|base-|lower-motor)/));
  group('fork',2,null,null,pick(/^(fork|roll$|toe-)/));
  group('foot',2,2,[x,0,21],pick(/^(foot|roll-horn)$/));
  const selected=groups.flatMap(g=>g.members.map(m=>m.instance.id));
  assert.deepEqual(selected.sort(),model.instances.filter(p=>p.id==='hips'||p.id.startsWith(side+'-')).map(p=>p.id).sort());
  return {side,links,ankle:[x,0,21],groups,
    motors:['upper-motor','lower-motor','roll'].map(s=>side+'-'+s),
    gains:side==='left'?[10,10,-10]:[-10,-10,-10]};
}
const data={left:fixture('left'),right:fixture('right')};
const hardware=require('../check_mechanics.cjs').mechanics.resolve(model,library);
assert.equal(hardware.issues.length,0);
const moving=Object.values(data).flatMap(f=>f.groups.slice(1).flatMap(g=>g.members.map(m=>m.instance.id)));
assert.equal(new Set(moving).size,moving.length);
const torso=combine({id:'torso',stages:0,axis:null,pivot:null,
  members:[...model.instances,...hardware.pieces].filter(m=>!moving.includes(m.id)).map(member)});
const imu=torso.members.find(m=>m.instance.id==='imu').instance;
assert.deepEqual(imu.rotation,[0,0,0],'Recheck the sensor axes in duo.py');
// The USB bench assembly stays empty. The simulation can add a separate
// measured cell to the V3 cradle without changing the wiring or the BOM.
const helper='electronics_18650_cell';
const cell={helper,mass:masses.items[helper]};
assert.equal(cell.mass.status,'measured');
const encode=v=>JSON.stringify(v,(k,x)=>typeof x==='number'?Number(x.toPrecision(11)):x,2);
const js='// Generated with node tools/simulation/build_leg.cjs\nconst DeckLegFixtures = '+
  encode(data)+';\nconst DeckTorso = '+encode(torso)+';\nconst DeckDuoCell = '+encode(cell)+';\n';
const out=path.join(root,'lib/simulation/duo-leg.js');
if (process.argv.includes('--check')) assert.ok(fs.readFileSync(out,'utf8')===js,'Rebuild DUO leg fixtures');
else fs.writeFileSync(out,js);
if (process.argv.includes('--inertia'))
  console.log(JSON.stringify([torso,...Object.values(data).flatMap(d=>d.groups)].map(g=>g.inertiaKgM2)));
