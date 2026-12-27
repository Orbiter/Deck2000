'use strict';

// Reference problems with closed-form answers, then real worker and replay
// tests on a coupled two-axis head and an opposed pair of gripper links.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,plan,worker,E}=require('./check_components.cjs');
const {math,system,servo,tree,mechanism}=vm.runInContext(
  '({math:DeckRigid(),system:DeckMassSystem,servo:DeckServoSystem,tree:DeckKinematics,mechanism:DeckMechanism})',context);
function near(actual,expected,tol=1e-8) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<=tol,actual+' vs '+expected+' ± '+tol);
}
function vector(actual,expected,tol) {
  assert.equal(actual.length,expected.length);
  expected.forEach((v,i)=>near(actual[i],v,tol));
}
const zero=[0,0,0],rad=Math.PI/180;
function primitives() {
  const {rotate,unit,tensor,integrate,rows,map}=math;
  const q=[0,0,0,1];
  // q is normalized after every update. Non-commuting world and local
  // increments must give different second rotations.
  integrate(q,[0,0,2],1);
  const a=q.slice(),b=q.slice();
  integrate(a,[2,0,0],1,true);integrate(b,[2,0,0],1,false);
  vector(map(rows(a),unit[0]),unit[2]);
  vector(map(rows(b),unit[0]),unit[1]);
  near(Math.hypot(...a),1);
  const basis=unit.map(v=>map(rows(q),v));
  vector(rotate(basis,[1,2,3]),[-2,1,3]);
  const I=tensor(basis,[2,3,4,.1,.2,.3]);
  vector(I([1,0,0]),[3,-.1,-.3]);
  const m=system(2);
  m.matrix.set([2,0,1,3]);m.rhs.set([4,0]);
  assert.ok(m.solve(i=>i===0?1:undefined));
  vector(m.rhs,[1,-1/3]);
  assert.throws(()=>system(3).solve(),/inertia/);
}
function block(options={},dt=500) {
  // 1 kg, isotropic 0.01 kg m² about the center. A sensor is mounted
  // 100 mm from the spin axis, on the same rigid link.
  const bodies=['mass','imu'].map((id,i)=>({id,position:[i*100,0,0],rotation:zero,
    helper:i?'electronics_mpu6050_gy521_compact':'block'}));
  const body={id:'@base',members:['mass','imu'],massKg:1,centerMm:zero,inertiaKgM2:[.01,.01,.01,0,0,0]};
  const rig={bodies,links:[body],properties:body,spatial:true,bindings:[{body:'imu',device:'imu'}],
    joints:bodies.map(b=>({kind:'fixed',child:b.id})),
    test:{version:1,support:'free',gravity:0,target:'mass',durationMs:100,forceN:zero,pointMm:zero,torqueMNm:zero,...options}};
  return servo({mechanism:rig},[],dt);
}
function flight() {
  const held=block({support:'fixed',forceN:[1,0,0]});
  held.advanceTo(50000);
  vector(held.snapshot().rigid.force,[1,0,0]);
  held.advanceTo(100000);
  vector(held.snapshot().rigid.force,zero);
  vector(held.snapshot().rigid.speed,zero);
  const fall=block({gravity:9.81});
  fall.advanceTo(200000);
  const a=fall.snapshot().rigid;
  vector(a.center,[0,0,-196.2]);vector(a.speed,[0,0,-1962]);
  near(a.kinetic+a.potential,0);
  vector(fall.sample('imu',100000,zero).accel,zero);
  const push=block({forceN:[1,0,0]});
  push.advanceTo(99500);
  vector(push.snapshot().rigid.force,[1,0,0]);
  push.advanceTo(100000);
  vector(push.snapshot().rigid.force,zero);
  push.advanceTo(300000);
  const b=push.snapshot().rigid;
  vector(b.speed,[100,0,0]);vector(b.center,[25,0,0]);vector(b.angular,zero);near(b.kinetic,5);
  for (const step of [250,500]) {
    const spin=block({torqueMNm:[0,0,100]},step);
    spin.advanceTo(150000);
    const {rigid,mechanism:poses}=spin.snapshot();
    vector(rigid.center,zero);vector(rigid.rate,[0,0,1/rad]);vector(rigid.angular,[0,0,10]);
    near(rigid.kinetic,5);
    vector(poses[1].position,[100*Math.cos(.1),100*Math.sin(.1),0],2e-6);
    vector(spin.sample('imu',110000,zero).accel,[-.1/9.81,0,0],1e-7);
    vector(spin.sample('imu',50000,zero).gyro,[0,0,.5/rad]);
  }
  const eccentric=block({target:'imu',forceN:[0,1,0]});
  eccentric.advanceTo(500);
  vector(eccentric.snapshot().rigid.angular,[0,0,.05]);
}
function lever() {
  const bodies=['motor','arm','tip'].map((id,i)=>({id,position:[0,i*50,0],rotation:zero}));
  const rig={bodies,bindings:[{body:'motor',device:'servo'}],joints:[
    {kind:'fixed',child:'motor'},
    {kind:'revolute',driver:'motor',child:'arm',parent:'motor',axis:'X',pivot:zero,travel:90},
    {kind:'fixed',child:'tip',parent:'arm'}],
    test:{target:'tip',pointMm:[0,10,0],forceN:[0,0,-2],torqueMNm:[10,0,0],durationMs:10}};
  const run=tree(rig,[{id:'servo'}]);
  const rhs=[0];
  run.load([0],[0],[[0]],rhs,[0],0);
  near(rhs[0],-.21);
  rhs[0]=0;
  run.load([0],[0],[[0]],rhs,[0],10000);
  near(rhs[0],0);
  Object.assign(rig.joints[1],{kind:'prismatic',axis:'Z',travel:-45});
  tree(rig,[{id:'servo'}]).load([0],[0],[[0]],rhs,[0],0);
  near(rhs[0],2*.045/(Math.PI/2));
}
async function projects() {
  vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
  load('lib/board-view');load('lib/circuit-designer');
  const designer=vm.runInContext('DeckCircuitDesigner',context);
  for (const [id,count] of [['simulation-pan-tilt',31],['simulation-twin-gripper',17]]) {
    const d=await designer.clone(designer.sources().find(e=>e.id===id));
    const settings=d.layout.simulation,a=settings.assembly,before=JSON.stringify(d);
    const fixed=plan(d.circuit,settings),r=fixed.routing.mechanism;
    assert.equal(r.links.length,3);
    const ids=r.links.flatMap(l=>l.members);
    assert.equal(ids.length,count);assert.equal(new Set(ids).size,count);
    near(r.links.reduce((s,l)=>s+l.massKg,0),r.properties.massKg);
    const inputs=fixed.routing.servos;
    function evaluate(rig) {
      const matrix=[[0,0],[0,0]],rhs=[0,0],gravity=[0,0];
      tree(rig,inputs).load([.4,-.23],[.5,-1],matrix,rhs,gravity);
      return [...matrix.flat(),...rhs,...gravity];
    }
    vector(evaluate(r),evaluate({...r,links:null}),1e-12);
    const test={version:1,support:'free',forceN:zero,pointMm:zero,torqueMNm:zero,gravity:0,
      target:a.bodies[0].id,durationMs:100};
    const make=change=>plan(d.circuit,{...settings,assembly:{...a,rigid:{...test,...change}}});
    for (const bad of [{version:0},{support:'other'},{forceN:[0,NaN,0]},{torqueMNm:[0]},{durationMs:1.2},
      {gravity:-1},{pointMm:[0,0,1001]},{target:'missing'}]) assert.ok(make(bad).problem);
    const p=make();
    assert.ok(!p.problem,p.problem);
    const run=await worker(p),first=run.frame;
    for (let i=0;i<20;i++) {
      const frame=await run.send('step');
      vector(frame.rigid.center,r.properties.centerMm,1e-9);
      vector(frame.rigid.speed,zero,1e-9);
      vector(frame.rigid.angular,zero,1e-10);
    }
    const last=run.frame;
    assert.ok(last.servos.some(s=>Math.abs(s.angle)>1));
    if (id==='simulation-pan-tilt') {
      assert.ok(Math.abs(last.mechanism.find(b=>b.id==='base').basis[0][1])>.001);
      const push=await worker(make({target:'cradle',forceN:[.01,0,0]}));
      for (let i=0;i<11;i++) await push.send('step');
      vector(push.frame.rigid.speed,[1/r.properties.massKg,0,0]);
      assert.ok(Math.hypot(...push.frame.rigid.angular)>.001);
      vector(push.frame.rigid.force,zero);
    }
    const record=E.finish(E.capture(p),{now:last.now,actions:[]});
    const invalid=structuredClone(record);
    invalid.snapshot.options.assembly.rigid.target='absent';
    assert.throws(()=>E.validate(invalid,d.circuit.id),/load point/);
    const copy=E.rebuild(JSON.parse(JSON.stringify(record.snapshot)));
    assert.ok(!E.compatible(record.snapshot,E.capture(fixed)));
    const channels=['rigid/centerZ','rigid/kinetic','link/@base/rateX'];
    const replay=await worker(copy,null,record.run,{times:[first.now,last.now],ids:channels});
    replay.frame.series.forEach((s,i)=>vector(s.values,[first,last].map(f=>p.channels.read(channels[i],f))));
    assert.equal(JSON.stringify(d),before);
    const singular=structuredClone(r);
    singular.properties.inertiaKgM2=[1,0,1,0,0,0];singular.test=test;
    assert.throws(()=>mechanism.support({mechanism:singular}),/inertia/);
    assert.throws(()=>mechanism.support({mechanism:singular,dc:{}}),/drivetrain/);
  }
}
primitives();flight();lever();
projects().then(()=>console.log('Verified link fusion, coupled stops, free fall, off-axis force, quaternion spin, mounted IMU, momentum and replay.'))
  .catch(e=>{console.error(e);process.exitCode=1;});
