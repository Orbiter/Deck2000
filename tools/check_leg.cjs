'use strict';
// Numerical and assembly checks with no server, clock, browser or real motors.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const docs=path.resolve(__dirname,'../docs');
function load(name) {
  vm.runInThisContext(fs.readFileSync(path.join(docs,name),'utf8'),{filename:name});
}
for (const name of ['resources','three.min','assembly','catalog','model-scene','simulation/physical','simulation/rigid','simulation/duo-leg','simulation/servos','simulation/leg','simulation/robot','simulation/robot-view','simulation/leg-view'])
  load('lib/'+name+'.js');
for (const name of ['lib/mechanics','parts/catalog','components/catalog','models/catalog']) load(name+'.js');
global.document={
  createElement:()=>({remove(){}}),
  createElementNS:()=>({setAttribute(key,value){this[key]=String(value);}}),
  head:{append(script) {
    document.currentScript=script;
    load(script.src);
    script.onload();
  }}
};
// Exercise the WebGL-free renderer with the same solver frames as the
// meshes. Locate landmarks by their projected coordinates, independent of
// the order of the SVG paths, their colors and their stroke widths.
function projection(draw,fixture,settings) {
  const paths=[];
  const svg={replaceChildren(){paths.length=0;},append(node){paths.push(node);},
    setAttribute(key,value){this[key]=value;}};
  const update=draw(svg,fixture,settings);
  assert.match(svg['aria-label'],/DUO/);
  return (pose,x,y)=>{
    update(pose);
    const lines=paths.filter(p=>p.d);
    assert.ok(lines.length>=10);
    for (const {d} of lines) assert.doesNotMatch(d,/NaN|Infinity|undefined/);
    assert.ok(lines.some(({d})=>{
      const [a,b]=d.slice(1).split('L')[0].split(',').map(Number);
      return Math.hypot(a-x,b-y)<1e-6;
    }),'Missing projected landmark '+[x,y]);
  };
}
function close(actual,expected,tol=1e-8) {
  assert.ok(Math.abs(actual-expected)<tol,actual+' differs from '+expected+' by more than '+tol);
}
const left=DeckLegFixtures.left;
const defaults=DeckLegSettings.defaults();
assert.ok(DeckLegSettings.valid(defaults));
for (const bad of [{side:'other'},{gravity:NaN},{payloadG:-1},{floor:1},{speedDps:0},
  {gains:[10,0,10]},{centers:[1500,1500]},{grams:Array(7).fill(.1)}])
  assert.ok(!DeckLegSettings.valid({...defaults,...bad}));
function bench(options={},step=200,method,fixture=left) {
  const rig=DeckLeg(fixture,{...DeckLegSettings.defaults(fixture.side),...options},step,method);
  rig.start(0);
  return rig;
}
function drive(rig,us,ms=0) {
  us.forEach((v,i)=>rig.receive(left.motors[i],v,ms));
}
function at(rig,ms) {rig.advanceTo(ms);return rig.snapshot();}

// Isolate a hinge at its mass center. Initial speed follows torque / inertia
// exactly on the first semi-implicit Euler step. Then check settling and play.
const hinge=structuredClone(left), foot=hinge.groups.at(-1);
foot.centerMm=foot.pivot.slice();
const free={floor:false,gravity:0,backlashDeg:0,delayMs:0};
const single=bench(free,25,'euler',hinge);
drive(single,[1500,1500,1300]);
const first=at(single,.025);
const inertia=foot.inertiaKgM2[1]*defaults.grams.at(-1)/1000/foot.massKg;
close(first.torque[2],110);
close(first.speed[2],.110/inertia*.000025*180/Math.PI);
close(first.angle[2],first.speed[2]*.000025);
assert.ok(first.saturated);
close(at(single,600).angle[2],20,.01);
const wornHinge=bench({...free,lossPct:30,playDeg:2},25,'euler',hinge);
drive(wornHinge,[1500,1500,1300]);
close(at(wornHinge,.025).torque[2],77);
close(at(wornHinge,600).angle[2],19,.01);
const delayed=bench({...free,delayMs:30,backlashDeg:2});
drive(delayed,[1500,1500,1600]);
assert.deepEqual(at(delayed,30).command,[null,null,null]);
close(at(delayed,500).angle[2],-9,.01);
drive(delayed,[1500,1500,1603],500);
close(at(delayed,600).command[2],-10);
drive(delayed,[1500,1500,1500],600);
close(at(delayed,1100).angle[2],-1,.01);
delayed.release(1100);
drive(delayed,[1400,1400,1400],1100);
assert.deepEqual(at(delayed,1200).command,[null,null,null]);

// Known static gravity moment. At rest the two stages carry the entire
// ankle payload. With no floor and no drive the downward motion hits limits.
function hanging(payloadG) {
  const rig=bench({...free,gravity:9.81,payloadG});
  drive(rig,[1500,1500,1500]);
  const s=at(rig,1600);
  assert.ok(s.angle[0]>0 && s.angle[1]<0 && s.lift<0);
  assert.equal(s.force,0);
  for (let i=0;i<2;i++) {
    const a=s.angle[i]*Math.PI/180;
    const moment=(y,z)=>y*Math.cos(a)-z*Math.sin(a);
    const arm=moment(...left.links[i].slice(1));
    let expected=payloadG*.001*arm;
    left.groups.slice(1).forEach((g,j)=>{
      const mass=defaults.grams[j]*.001;
      if (g.stages>i) expected+=mass*arm;
      if (g.axis===i) expected+=mass*moment(g.centerMm[1]-g.pivot[1],g.centerMm[2]-g.pivot[2]);
    });
    close(s.torque[i],expected*9.81,.02);
  }
  rig.release(1600);
  assert.ok(at(rig,2200).stopped);
  return s.lift;
}
assert.ok(hanging(100)<hanging(25));

function trial(options,step,method) {
  const rig=bench(options,step,method);
  drive(rig,[1600,1550,1600]);
  drive(rig,[1460,1580,1450],400);
  drive(rig,[1500,1500,1500],800);
  rig.release(1200);
  return at(rig,1800);
}
function differences(a,b) {
  return [4,5,6,7,8].map(j=>Math.max(...a.history.map((v,i)=>Math.abs(v[j]-b.history[i][j]))));
}
for (const payloadG of [25,100]) {
  const o={payloadG};
  const normal=trial(o,200), half=trial(o,100), euler=trial(o,200,'euler');
  assert.deepEqual(normal,trial(o,200));
  assert.ok(normal.peakForce>1 && normal.stroke>2 && normal.force>0);
  assert.equal(normal.history.length,180);
  const error=differences(normal,half), alternate=differences(euler,half);
  console.log(payloadG+' g, max error [upper°, lower°, roll°, mm, N] vs 100 µs midpoint',
    'midpoint',error.map(n=>n.toFixed(5)).join(' '),'Euler',alternate.map(n=>n.toFixed(5)).join(' '));
  assert.ok(error.every(n=>n<.1));
  assert.ok(Math.max(...error)<Math.max(...alternate));
  const absent=trial({...o,floor:false},200);
  assert.equal(absent.peakForce,0);
  assert.notEqual(absent.lift,normal.lift);
  assert.notEqual(trial({...o,friction:0},200).travel,normal.travel);
}
const heavy={...defaults,payloadG:250,gravity:20,speedDps:90,torqueMNm:200,friction:1,
  grams:defaults.grams.map((_,i)=>DeckLegSettings.massBounds('left',i)[0])};
assert.ok(DeckLegSettings.valid(heavy));
const stress=trial(heavy,200);
assert.ok(stress.history.flat().every(v=>v===null||Number.isFinite(v)));
assert.ok(Math.abs(stress.speed[2])<1);

// Compare transformed link ends with the independent bolt locations in the
// assembly. Both rods must close, including after an exploded inspection.
async function geometry(f) {
  const rig=bench(free,200,'midpoint',f);
  f.motors.forEach((id,i)=>rig.receive(id,[1600,1450,1560][i],0));
  const model=await DeckLegAssembly(f);
  const project=projection(DeckLegProjection,f,{...DeckLegSettings.defaults(f.side),...free});
  const group=model.group;
  const node=id=>group.getObjectByName(f.side+'-'+id);
  const homes=new Map(group.children.map(n=>[n.name,n.position.clone()]));
  for (const t of [10,70,200,600]) {
    const s=at(rig,t);
    model.frame(s,'explode');
    assert.ok(node('foot').position.distanceTo(homes.get(node('foot').name))>35);
    model.frame(s);
    for (const [prefix,level] of [['upper','top'],['lower','toe']]) {
      for (const [part,end] of [['crank','drive'],['rod','idler']]) {
        const bar=node(prefix+'-'+part), bolt=node(level+'-'+end+'-bolt');
        const delta=bar.quaternion.clone();
        const original=f.groups.flatMap(g=>g.members).find(m=>m.instance.id===bar.name).instance;
        const rest=new THREE.Group();
        placeInstance(rest,original);
        delta.multiply(rest.quaternion.invert());
        const tip=homes.get(bolt.name).clone().sub(rest.position).applyQuaternion(delta).add(bar.position);
        close(tip.distanceTo(bolt.position),0,.00001);
      }
    }
    const ankle=node('roll-horn').position;
    close(ankle.z,21+s.lift);
    close(ankle.y,homes.get(node('roll-horn').name).y+s.travel);
    close(ankle.x,f.ankle[0]);
    // The leg side view is centered at -35 mm. The sole extends 29.5 mm
    // forward of the ankle and its centerline is 18.5 mm below it.
    project(s,-35-29.5+ankle.y-homes.get(node('roll-horn').name).y,18.5-ankle.z);
    assert.ok(s.angle[2]<0 && (f.side==='left'?s.angle[0]>0:s.angle[0]<0));
  }
  model.frame(DeckLeg(f,DeckLegSettings.defaults(f.side)).snapshot());
  for (const n of group.children) close(n.position.distanceTo(homes.get(n.name)),0);
}
async function robot() {
  load('lib/simulation/shapes.js');
  const f=DeckRobotSettings.fixture(), o=DeckRobotSettings.defaults();
  const ids=f.groups.flatMap(g=>g.members.map(m=>m.instance.id));
  assert.equal(new Set(ids).size,74);
  assert.equal(ids.length,74);
  assert.deepEqual(f.imu,[25.4,-23.91,203.124]);
  const charged=DeckRobotSettings.withCell(f);
  const initial=DeckRobot(charged,o).snapshot();
  close(initial.massG,269.65);
  close(DeckRobot(charged,{...o,cell:false}).snapshot().massG,224.95);
  projection(DeckRobotProjection,charged,o)(initial,.92*(4+23.5)+.39*23,-207.2);
  const bare=structuredClone(f);
  const holder=bare.groups[0].members.find(m=>m.instance.id==='battery');
  holder.instance.rotation=[0,0,90];
  const moved=DeckRobotSettings.withCell(bare).cell.instance;
  moved.position.forEach((v,i)=>close(v,[-4,31,207.2][i]));
  bare.groups[0].members=bare.groups[0].members.filter(m=>m!==holder);
  assert.ok(!DeckRobotSettings.withCell(bare).cell);
  // Independent checks for offset accelerations, handedness and units.
  const offset=[.0254,-.02391,.039124], zero=[0,0,0], g=[0,0,9.81];
  const rest=DeckRobotIMU(offset,zero,zero,g);
  close(rest.accel[2],1);
  const tilt=DeckRobotIMU(offset,zero,zero,[-4.905,0,9.81*Math.sqrt(.75)]);
  close(Math.atan2(-tilt.accel[1],tilt.accel[2])*180/Math.PI,30);
  const spin=DeckRobotIMU(offset,[0,2,0],[0,3,0],g);
  close(spin.gyro[0],-360/Math.PI);
  close(spin.accel[1],(3*.039124-4*.0254)/9.81);
  close(spin.accel[2],1-(3*.0254+4*.039124)/9.81);
  const pitch=DeckRobotIMU(offset,[1,0,0],[1,0,0],g);
  close(pitch.gyro[1],180/Math.PI);
  close(pitch.accel[0],(.039124-.02391)/9.81);
  function trial(payloadG,step,support='spring') {
    const r=DeckRobot(f,{...o,support,payloadG,pushMs:1800},step);
    r.start(1150);
    f.motors.forEach(m=>r.receive(m,1500,1152));
    const held=at(r,1250);
    assert.deepEqual(held.position,f.hips);
    const level=at(r,1750);
    close(level.force+(support==='spring'?110*(164-level.position[2])/1000:0),level.massG*.00981,.01);
    const response=at(r,1920);
    assert.ok(response.attitude[0]>0 && response.normal[0]<response.normal[1]);
    assert.throws(()=>r.sensor(1919000),/precedes/);
    return response;
  }
  for (const load of [0,50]) {
    const a=trial(load,200), b=trial(load,100);
    for (let i=0;i<3;i++) close(a.position[i],b.position[i],.01);
    for (let i=0;i<6;i++) close(a.angle[i],b.angle[i],.01);
    close(a.force,b.force,.01);
  }
  const pose=trial(0,200,'free');
  const visual=await DeckLegAssembly(f,o);
  const {group}=visual;
  const point=name=>group.getObjectByName(name).getWorldPosition(new THREE.Vector3());
  visual.frame(pose);
  const installed=point('imu');
  const expected=new THREE.Vector3(...offset).multiplyScalar(1000).applyQuaternion(group.quaternion)
    .add(new THREE.Vector3(...pose.position));
  close(installed.distanceTo(expected),0);
  const [x,y]=pose.position;
  const project=projection(DeckRobotProjection,f,o);
  project(pose,.92*(installed.x-x)+.39*(installed.y-y)+Math.max(-30,Math.min(30,x)),-installed.z);
  visual.frame(pose,'explode');
  assert.ok(point('imu').distanceTo(installed)>10);
  visual.frame(pose);
  close(point('imu').distanceTo(installed),0);
  const hip=point('hips');
  const insert=point('deck-front-left/insert'),screw=point('deck-front-left/screw');
  visual.frame(pose,'lid');
  close(point('deck-front-left/insert').distanceTo(insert),0);
  close(point('deck-front-left/screw').distanceTo(screw),16);
  close(point('imu').distanceTo(installed),54);
  close(point('hips').distanceTo(hip),0);
  visual.frame(pose);
  close(point('imu').distanceTo(installed),0);
  for (const [i,side] of ['left','right'].entries()) {
    const horn=point(side+'-roll-horn');
    const home=f.groups.find(g=>g.id===side+'-foot').members.find(m=>m.instance.id===side+'-roll-horn');
    const local=new THREE.Vector3(...home.instance.position).add(new THREE.Vector3(...pose.shifts[2+2*i]));
    close(horn.distanceTo(group.localToWorld(local)),0);
  }
  console.log('Verified all 74 DUO placements, sensor axes, offset acceleration, support reactions and robot half steps.');
}
(async()=>{
  for (const f of Object.values(DeckLegFixtures)) await geometry(f);
  await robot();
  console.log('Verified DUO joint dynamics, load, contact, convergence, offline meshes, SVG projections, loop closure and reversible explosion.');
})().catch(error=>{console.error(error);process.exitCode=1;});
