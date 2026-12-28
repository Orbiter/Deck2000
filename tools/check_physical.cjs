'use strict';
// Exercise the contributor and browser paths against the same physical data.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const physical=require('../docs/lib/simulation/physical.js');
const catalog=require('../docs/lib/simulation/shapes.js');
const {calibrated}=require('./simulation/moments.cjs');
const {context}=require('./check_components.cjs');
const {T,place,models,pages,mechanism,tree}=vm.runInContext(
  '({T:THREE,place:placeInstance,models:modelCatalog,pages:DeckPages.entries,mechanism:DeckMechanism,tree:DeckKinematics})',context);
function near(a,b,tolerance=1e-12) {
  assert.ok(Math.abs(a-b)<tolerance,a+' ≠ '+b);
}
function vector(actual,expected) {
  assert.equal(actual.length,expected.length);
  expected.forEach((v,i)=>near(actual[i],v));
}

const motor={id:'drive',helper:'motor_sg90',position:[0,0,0],rotation:[0,0,0]};
const record=structuredClone(pages[motor.helper].mass);
const snapshot=physical.snapshot(motor,record);
const resolve=options=>physical.resolve({...motor,...options},catalog);
const measured=resolve({mass:snapshot});
record.grams++;
assert.equal(measured.mass.grams,10);
assert.equal(measured.mass.status,'measured');
assert.equal(physical.distribution(measured,catalog),'uniform bounding box');
const boardId='pcb_perfboard_030_070_01p6';
const pcb=physical.resolve({id:'board',helper:boardId,mass:pages[boardId].mass},catalog);
assert.equal(pcb.mass.grams,6);
assert.equal(physical.distribution(pcb,catalog),'uniform solid');
assert.equal(resolve({}).mass.status,'estimated');
assert.equal(resolve({mass:null,override:true}).mass,null);
const variant={variant:'short'};
assert.equal(physical.snapshot(variant,record),null);
assert.equal(resolve(variant).mass,null);
const point=resolve({...variant,override:true,mass:{grams:12,status:'measured'}});
assert.equal(physical.distribution(point,catalog),'point mass');
assert.deepEqual(physical.properties([point]).approximate,['drive']);
assert.equal(physical.about(physical.properties([resolve(variant)]),[0,0,0]),null);
for (const mass of [{grams:0,status:'estimated'},{grams:1,status:'unknown'},{grams:Infinity,status:'measured'}])
  assert.throws(()=>resolve({mass}),/Invalid mass/);

// Each installed pair uses the two estimated shares exactly once.
const wheels=Array.from({length:4},(_,i)=>
  ['wheel_n20_038_038_014','tire_sport_048_048_014'].map(part=>
    physical.resolve({id:part+'-'+i,part,mass:pages[part].mass},catalog))).flat();
const summary=physical.summary([...wheels,measured,{id:'unknown'}]);
near(summary.grams,70);
near(summary.estimated.grams,60);
assert.equal(summary.estimated.count,8);
assert.deepEqual(summary.measured,{count:1,grams:10});
assert.deepEqual(summary.unknown,['unknown']);

// Build a rigid body from an asymmetric cloud of equal point masses.
// Independently rotate each point with the viewer's real placement code.
const points=[[3,-6,9],[7,4,0],[12,7,9],[-6,0,-12]];
const center=ps=>[0,1,2].map(i=>ps.reduce((s,p)=>s+p[i],0)/ps.length);
function tensor(ps,origin) {
  const sums=Array(6).fill(0);
  for (const p of ps) {
    const [x,y,z]=p.map((v,i)=>v-origin[i]);
    [y*y+z*z,x*x+z*z,x*x+y*y,-x*y,-x*z,-y*z].forEach((v,i)=>sums[i]+=v);
  }
  return sums.map(v=>v*1e-6*.2/ps.length);
}
const local={massKg:.2,centerMm:center(points),inertiaKgM2:tensor(points,center(points))};
const mass={grams:200,status:'measured'};
assert.throws(()=>calibrated(local,snapshot,'test'),/Review mechanics/);
const body={id:'body',mass,position:[10,-30,42],rotation:[33,-46,71],shape:calibrated(local,mass,'test')};
const group=new T.Group();
place(group,body);
const world=points.map(p=>group.localToWorld(new T.Vector3(...p)).toArray());
const result=physical.properties([body]);
near(result.massKg,.2);
vector(result.centerMm,center(world));
vector(result.inertiaKgM2,tensor(world,center(world)));
const pivot=[10,1,7],atPivot=tensor(world,pivot);
vector(physical.about(result,pivot),atPivot);
const adjusted=physical.groupLoad(result,300);
near(adjusted.massKg,.3);
vector(adjusted.inertiaKgM2,result.inertiaKgM2.map(v=>v*1.5));
assert.throws(()=>physical.groupLoad(result,0),/Invalid group/);
// The moving solver must see the same off-axis moments as the editor.
for (const [i,axis] of [...'XYZ'].entries()) {
  const joints=[{child:body.id,driver:body.id,kind:'revolute',axis,travel:90,pivot}];
  const rig=tree({bodies:[body],joints,bindings:[{body:body.id,device:'motor'}]},[{id:'motor'}]);
  const matrix=[[0]];
  rig.load([0],[0],matrix,[0],[0]);
  near(matrix[0][0],atPivot[i]);
}

let count=0;
for (const model of Object.values(models)) {
  const assembly=mechanism.capture(model,model.id,[],pages);
  const original=JSON.stringify(assembly);
  const rig=mechanism.prepare(assembly,[]);
  assert.equal(JSON.stringify(assembly),original);
  const totals=physical.summary(rig.bodies);
  near(rig.properties.massKg,totals.grams/1000);
  assert.equal(totals.measured.count+totals.estimated.count+totals.unknown.length,assembly.bodies.length);
  for (const b of rig.bodies) {
    const item=pages[b.part||b.helper]?.mass;
    if (item && !b.variant) {
      assert.equal(b.mass.status,item.status);
      assert.equal(b.mass.grams,item.grams);
    }
    if (b.variant) assert.ok(!b.mass && !b.shape);
    count++;
  }
}
console.log('Verified physical properties for '+Object.keys(models).length+' assemblies and '+count+' bodies, calibrated tensors, assembly axes and shaft loads.');
