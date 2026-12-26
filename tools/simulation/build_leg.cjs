'use strict';
// Compile the leg and whole-robot fixtures from the offline viewer assets.
// Fixture-only fallbacks stay separate from the shared mass catalog.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../docs');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const ctx=vm.createContext({});
for (const file of ['lib/three.min','lib/assembly','parts/catalog','components/catalog'])
  vm.runInContext(read(file+'.js'),ctx);
const {T,prepare,parts,helpers}=vm.runInContext('({T:THREE,prepare:preparePart,parts:partCatalog,helpers:helperCatalog})',ctx);
const model=JSON.parse(read('models/robot-duo/model.json'));
const library=JSON.parse(read('parts/mechanics.json'));
const {bodies}=library;
const {masses}=require('../masses.cjs');
const massRecord=instance=>instance.variant?undefined:masses.items[instance.part||instance.helper];
const {pairs,solid,nominal}=require('./moments.cjs');
const meshes=new Map();

function properties(instance) {
  const name=instance.part || instance.helper;
  if (!meshes.has(name)) meshes.set(name,new T.OBJLoader().parse(read((instance.part?'parts/':'components/')+name+'.obj')));
  const {group,size}=prepare(meshes.get(name).clone(),instance);
  const record=massRecord(instance);
  if (!bodies[name] && instance.part) return solid(T,group,record);
  // A full inertia tensor is calibrated to its own mass. Do not silently
  // substitute a new weight while retaining a conflicting tensor.
  if (bodies[name] && record)
    assert.ok(Math.abs(bodies[name].massKg-record.grams/1000)<1e-10,'Review mechanics and mass for '+name);
  const massKg=bodies[name]?.massKg??(record?.grams??nominal[name])/1000;
  assert.ok(massKg>0,name);
  const lengths=size.toArray();
  const tensor=bodies[name]?.inertiaKgM2??pairs.map(([a,b])=>a!==b?0:
    massKg*(lengths[(a+1)%3]**2+lengths[(a+2)%3]**2)/12e6);
  const centerMm=new T.Vector3().fromArray(bodies[name]?.centerMm||[0,0,0])
    .applyQuaternion(group.quaternion).add(group.position).toArray();
  const R=[0,1,2].map(i=>new T.Vector3().setComponent(i,1).applyQuaternion(group.quaternion).toArray());
  const inertiaKgM2=pairs.map(([i,j])=>pairs.reduce((v,[a,b],k)=>
    v+tensor[k]*(R[a][i]*R[b][j]+(a===b?0:R[b][i]*R[a][j])),0));
  const source=record?name+' · '+record.grams+' g '+record.status+' · uniform bounding box':'Estimated mass · uniform bounding box';
  return {massKg,centerMm,inertiaKgM2,source:bodies[name]?.source||source};
}
function combine(group) {
  const members=group.members.map(p=>properties(p.instance));
  const massKg=members.reduce((m,p)=>m+p.massKg,0);
  const centerMm=[0,1,2].map(i=>members.reduce((x,p)=>x+p.centerMm[i]*p.massKg,0)/massKg);
  const inertiaKgM2=pairs.map(([i,j],k)=>members.reduce((x,p)=>{
    const d=p.centerMm.map((v,n)=>v-centerMm[n]);
    const shift=(i===j?d.reduce((a,b)=>a+b*b,0):0)-d[i]*d[j];
    return x+p.inertiaKgM2[k]+p.massKg*shift*1e-6;
  },0));
  return {...group,massKg,centerMm,inertiaKgM2,sources:[...new Set(members.map(p=>p.source))]};
}
function member(instance) {
  const encoded=instance.part?parts[instance.part+'.obj']:helpers[instance.helper].obj;
  assert.ok(encoded.src && encoded.key);
  return {instance,encoded,mass:massRecord(instance)};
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
const encode=v=>JSON.stringify(v,(k,x)=>typeof x==='number'?Number(x.toPrecision(11)):x,2);
const js='// Generated with node tools/simulation/build_leg.cjs\nconst DeckLegFixtures = '+
  encode(data)+';\nconst DeckTorso = '+encode(torso)+';\n';
const out=path.join(root,'lib/simulation/duo-leg.js');
if (process.argv.includes('--check')) assert.ok(fs.readFileSync(out,'utf8')===js,'Rebuild DUO leg fixtures');
else fs.writeFileSync(out,js);
if (process.argv.includes('--inertia'))
  console.log(JSON.stringify([torso,...Object.values(data).flatMap(d=>d.groups)].map(g=>g.inertiaKgM2)));
