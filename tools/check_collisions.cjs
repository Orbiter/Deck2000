'use strict';

// Independent contact cases, then actual sensor, shaft, rover and replay runs.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,plan,worker,E}=require('./check_components.cjs');
vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
for (const name of ['board-view','circuit-designer','simulation/environment-view']) load('lib/'+name);
const {designer,valid,terrain,contact,build,mesh,system,demo}=vm.runInContext(
  '({designer:DeckCircuitDesigner,valid:DeckTerrainValid,terrain:DeckTerrain,contact:DeckSphereSolid,build:DeckCollisions,mesh:DeckTerrainMesh,system:DeckMassSystem,demo:DeckMovingScene})',context);
const ball=(extra={})=>({kind:'ball',id:1,radius:20,x:0,y:-250,z:20,grams:50,vx:0,vy:0,vz:0,grip:0,bounce:100,...extra});
const proxy=(extra={})=>({kind:'contact',id:3,radius:14,x:0,y:0,z:0,body:'base',grip:0,bounce:0,...extra});
const block={kind:'block',id:2,x:0,y:0,yaw:0,width:120,depth:200,height:60,grip:100};
const world=(...objects)=>({version:1,gravity:981,grip:100,objects});
const make=scene=>build({terrain:scene,sensors:[]},terrain(scene),{});
const near=(x,y,tol=1e-7)=>assert.ok(Number.isFinite(x) && Math.abs(x-y)<=tol,x+' vs '+y+' ± '+tol);
function step(scene,steps,dt=.0005) {
  for (let i=0;i<steps;i++) scene.step(dt,i*dt*1e6);
  return scene.snapshot();
}

function reference() {
  for (const bad of [ball({grams:0}),ball({z:19}),ball({bounce:101}),ball({radius:NaN}),ball({vy:-3100}),
    ball({vx:1.5}),ball({body:'extra'}),proxy({body:null}),proxy({grams:10})]) assert.ok(!valid(world(bad)));
  const factor=system(2);
  factor.matrix.set([2,0,1,3]);factor.rhs.set([4,0]);factor.solve();
  const response=factor.response([1,0]);
  near(response[0],.6);near(response[1],-.2);near(factor.rhs[0],2.4);
  // Arresting the first coordinate also changes the second one.
  factor.rhs.set([2,0]);
  factor.constrain((i,d)=>i===0?0:undefined);
  near(factor.rhs[0],0);near(factor.rhs[1],2/3);
  const solid=terrain(world(block)).solids[0];
  assert.ok(!contact([68,108,30],10,solid)); // corner is outside the sphere
  const corner=contact([63,104,30],10,solid);
  near(corner.depth,5);near(corner.normal[0],.6);near(corner.normal[1],.8);
  const ramp=terrain(world({...block,kind:'ramp',height:25,yaw:90})).solids[0];
  const ridge=contact([0,0,34],10,ramp);
  near(ridge.depth,1);near(ridge.normal[2],1);
  const incline=contact([50,10,20],10,ramp);
  near(incline.normal[0],1/Math.sqrt(17));near(incline.normal[2],4/Math.sqrt(17));
  for (const dt of [.0005,.00025]) {
    const duel=world(ball({grams:100,x:-100,vx:600}),ball({id:2,x:0}));
    const scene=make(duel);
    const replay=step(make(world(...duel.objects.slice().reverse())),Math.round(.2/dt),dt);
    const result=step(scene,Math.round(.2/dt),dt);
    assert.deepEqual(result,replay);
    const [a,b]=result.objects;
    // Elastic impact with mass ratio 2:1, zero rolling friction.
    near(a.velocity[0],200);near(b.velocity[0],800);
    near(a.kinetic+b.kinetic,18);
    near(a.center[0],-20,.2);near(b.center[0],80,.2);
    assert.equal(result.count,3); // two floor supports, one mutual impact
    assert.equal(duel.objects[0].x,-100);
    const dropped=make(world(ball({z:220,bounce:50})));
    const fall=step(dropped,Math.round(.1/dt),dt);
    near(fall.objects[0].center[2],170.95,.25);
    const bounce=step(make(world(ball({z:220,bounce:50}))),Math.round(.21/dt),dt);
    near(bounce.objects[0].velocity[2],Math.sqrt(2*9.81*.2)*1500-9.81*210,10);
    const rolling=step(make(world(ball({vx:700,grip:100}))),Math.round(.5/dt),dt);
    near(rolling.objects[0].velocity[0],500);
    near(rolling.objects[0].spin[1],25);
    assert.equal(rolling.count,1);
    // 10% grip on both surfaces gives mu=0.1. Slide for 10 ms.
    const slide=step(make(world(ball({y:0,z:80,vx:700,grip:10}),{...block,grip:10})),Math.round(.01/dt),dt);
    near(slide.objects[0].velocity[0],700-9.81);
  }
  const moving=make(world(ball({vx:800,z:100,x:-80})));
  assert.equal(moving.ray([0,0,100],[0,-1,0],500),undefined);
  const frame=step(moving,200);
  near(moving.ray([0,0,frame.objects[0].center[2]],[0,-1,0],500).mm,230);
  const group=mesh(world(ball()));
  group.userData.update(frame,false);
  near(group.children[0].position.z,frame.objects[0].center[2]);
  group.userData.update(null,true);assert.equal(group.visible,false);
  group.userData.update(null,false);near(group.children[0].position.z,20);
}

async function setup(id) {
  const d=await designer.clone(designer.sources().find(e=>e.id===id));
  const options=d.layout.simulation;
  return {d,options,run:(terrain,extra={})=>plan(d.circuit,{...options,environment:{width:0},terrain,...extra})};
}
async function advance(w,ms) {
  while (!w.frame.done && w.frame.now<ms) await w.send('step');
  assert.equal(w.frame.now,ms);
  return w.frame;
}
async function sensors() {
  const {d,run}=await setup('simulation-pico-obstacle');
  const scene=demo('cross').terrain;
  assert.match(run(world(ball(),ball({id:2}))).problem,/starts inside/);
  const p=run(scene),w=await worker(p),first=w.frame;
  const midway=await advance(w,810);
  assert.equal(midway.environment.sensors[0].beam.hit,'Ball 1');
  assert.ok(midway.environment.sensors[0].value<300 && midway.servos[0].angle>20);
  const last=await advance(w,1210);
  assert.equal(last.environment.sensors[0].value,null);
  assert.ok(Math.abs(last.servos[0].angle)<1);
  const record=E.finish(E.capture(p),{now:last.now,actions:[]});
  const restored=E.rebuild(JSON.parse(JSON.stringify(record.snapshot)));
  const ids=['object/1/centerX','object/1/spinY','object/1/kinetic','collision/count','collision/peak'];
  const replay=await worker(restored,null,record.run,{times:[first.now,midway.now,last.now],ids});
  replay.frame.series.forEach((s,i)=>[first,midway,last].forEach((frame,k)=>near(s.values[k],p.channels.read(ids[i],frame))));
  const invalid=structuredClone(record);
  invalid.snapshot.options.terrain.objects[0].grams=-5;
  assert.throws(()=>E.validate(invalid,d.circuit.id),/physical world/);
  assert.equal(scene.objects[0].x,-300);
}
async function mechanism() {
  const {run,options}=await setup('simulation-pan-tilt');
  const rigid={version:1,support:'free',forceN:[0,0,0],torqueMNm:[0,0,0],pointMm:[0,0,0],
    durationMs:100,gravity:9.81,target:'base'};
  const free={assembly:{...options.assembly,rigid}};
  assert.match(run(world(proxy({body:'absent'}))).problem,/matching part/);
  assert.match(run(world(proxy({radius:16}))).problem,/starts inside/);
  const p=run(world(proxy()),free);
  const result=await advance(await worker(p),100);
  const hit=result.environment.collisions;
  assert.equal(hit.last.b,'Floor');near(hit.objects[0].center[2],14,.1);
  // Free assembly momentum equals gravity plus the whole floor impulse.
  near(result.rigid.speed[2],-981+hit.objects[0].impulse/p.routing.mechanism.properties.massKg,1e-6);
  const scene=world(proxy({body:'cradle',radius:16,grip:40,bounce:30}),ball({y:0,z:150,radius:30,grams:80,grip:40,bounce:40}));
  const arm=await advance(await worker(run(scene)),300);
  const empty=await advance(await worker(run(world())),300);
  assert.ok(Math.abs(arm.environment.collisions.objects[0].velocity[0])>10);
  assert.ok(arm.servos.some((s,i)=>Math.abs(s.angle-empty.servos[i].angle)>.001));
  assert.ok(arm.environment.collisions.objects[1].impulse>0);
  // A 10 mm radius pad on a 60 mm lever reaches a block whose near
  // face is 20 mm from the pivot. The servo still commands 22.5 degrees.
  const pad=proxy({body:'deck',x:60,radius:10});
  const stop={...block,x:60,y:30,width:40,depth:20,height:90};
  const locked=await advance(await worker(run(world(pad,stop))),300);
  const pan=locked.servos.find(s=>s.id==='pan');
  near(pan.angle,Math.asin(10/60)*180/Math.PI,.05);
  near(pan.target,22.5);
  assert.equal(pan.status,'Stalled');
  assert.equal(locked.environment.collisions.last.b,'Block 2');
  assert.equal(locked.environment.collisions.count,1);
}
async function drive() {
  const {run,options}=await setup('simulation-rover-sprint');
  assert.match(run(world(ball({y:-90}))).problem,/Chassis/);
  const travel=async mass=>{
    const {terrain,environment}=demo('push',options.drivetrain);
    terrain.objects[0].grams=mass;
    const p=run(terrain,{environment});
    return advance(await worker(p),2200);
  };
  const light=await travel(50),heavy=await travel(1000);
  const result=light.environment.collisions;
  assert.ok(result.objects[0].center[1]<-350);
  assert.equal(result.count,2); // one floor support and one sustained chassis push
  assert.equal(result.last.b,'Chassis');
  assert.ok(light.mobile.distance>heavy.mobile.distance);
}
(async()=>{
  reference();
  await sensors();
  await mechanism();
  await drive();
  console.log('Verified sphere contacts, ramp edges, bounce, rolling, momentum transfer, rover pushing, sensor feedback and sampled replay.');
})().catch(e=>{console.error(e);process.exitCode=1;});
