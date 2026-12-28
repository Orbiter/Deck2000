'use strict';

// Exercise the offline planner and its real worker on the same initial world.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,templates,load,S,D,T,R,E,src,plan,worker,nano,template}=require('./check_components.cjs');
vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
for (const name of ['lib/simulation/environment-view','lib/simulation/dc-view']) load(name);
const {make,valid,mesh,robot,study,view}=vm.runInContext('({make:DeckTerrain,valid:DeckTerrainValid,mesh:DeckTerrainMesh,robot:DeckRobotSettings,study:DeckStudy,view:DeckWorldPanel})',context);
const object=(kind,patch={})=>({id:1,kind,x:0,y:-300,width:400,depth:200,height:kind==='patch'?0:kind==='ramp'?30:180,grip:100,yaw:0,...patch});
const world=(...objects)=>({version:1,gravity:981,grip:100,objects});
const example=id=>templates.clone(id);
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  assert.ok(w.frame.now>=t,'Run ended at '+w.frame.now);
  return w.frame;
}
const near=(v,w,tol=1e-6)=>assert.ok(Number.isFinite(v) && Math.abs(v-w)<tol,v+' ≠ '+w);
const hill=world(object('ramp',{y:-240,depth:400,height:20}));
const step=world(object('block',{x:40,y:0,width:72,depth:160,height:3}));
const ice=world(object('patch',{x:-150,y:0,width:300,depth:1900,grip:0}));
function shapes() {
  const track=vm.runInContext('DeckWalkingTrack()',context);
  assert.ok(valid(track));
  const lane=make(track);
  assert.equal(lane.solids.length,4);
  for (const x of [-42.5,-4.5,4.5,42.5]) for (const y of [-27,27]) near(lane.surface(x,y).height,0);
  for (const y of [-154,-366,-578,-790]) {
    near(lane.surface(0,y).height,1);
    near(lane.contact(0,y,.5).height,1);
    assert.notEqual(lane.surface(-23.5,y+20).height,lane.surface(23.5,y+20).height);
  }
  near(lane.surface(0,-920).height,0);
  const terrain=mesh(track);
  assert.equal(terrain.children.length,4);
  near(terrain.children[0].position.y,-154);
  near(terrain.children[0].quaternion.z,Math.sin(-6*Math.PI/180));
  const box=object('block',{yaw:90}),second=object('block',{id:2,y:-750});
  const data=world(second,box);
  assert.ok(valid(data));
  for (const bad of [world(box,box),world({...box,yaw:NaN}),world({...box,depth:0}),
    world(object('ramp',{height:51})),world({...box,kind:'unknown'}),{...data,gravity:-1},
    world(...Array.from({length:25},(_,i)=>({...box,id:i+1})))]) assert.ok(!valid(bad));
  const field=make(data);
  const beam=field.ray([0,0,110],[0,-1,0],2000);
  near(beam.mm,100);
  assert.equal(beam.label,'Block 1');
  near(field.overlap(0,-40,1,0,30,60).value,0);
  assert.equal(field.ray([0,0,181],[0,-1,0],2000),null);
  near(field.contact(99,-300,100).depth,1);
  near(field.contact(0,-300,175).depth,5);
  const ridge=make(hill);
  near(ridge.ray([0,0,10],[0,-1,0],2000).mm,140);
  near(ridge.surface(0,-140).height,10);
  near(ridge.surface(0,-340).height,10);
  assert.ok(ridge.surface(0,-140).normal[1]>0 && ridge.surface(0,-340).normal[1]<0);
  const stripe=make(ice);
  assert.equal(stripe.ray([0,0,10],[0,-1,0],2000),null);
  near(stripe.surface(-50,0).grip,0);
  near(stripe.surface(50,0).grip,1);
  const models=mesh(world(box,...hill.objects,...ice.objects));
  assert.equal(models.children.length,3);
  near(models.children[0].quaternion.z,Math.SQRT1_2);
}
async function feedback() {
  const {circuit,layout}=await example('simulation-pico-obstacle');
  const run=async terrain=>{
    const p=plan(circuit,{...layout.simulation,terrain});
    return until(await worker(p),450);
  };
  const clear=await run(world()),blocked=await run(world(object('block')));
  assert.equal(clear.environment.sensors[0].value,500);
  assert.equal(blocked.environment.sensors[0].value,200);
  near(clear.servos[0].angle,0);
  assert.ok(blocked.servos[0].angle>20);
}
async function rover() {
  const {circuit,layout}=await example('rat01-sprint');
  const drive=terrain=>S.plan(circuit,D,'drive-on',false,{...layout.simulation,terrain,environment:{width:0}});
  const image=await src.build('esp32','/roll.ino','void setup(){pinMode(4,OUTPUT);pinMode(5,OUTPUT);'+
    'pinMode(6,OUTPUT);pinMode(7,OUTPUT);digitalWrite(4,HIGH);digitalWrite(6,HIGH);} void loop(){delay(20);}');
  const options=world(object('block'));
  assert.match(drive(world(object('block',{y:-45}))).problem,/overlaps/);
  const p=drive(options);
  assert.ok(!p.problem,p.problem);
  const w=await worker(p,image);
  assert.equal(w.frame.environment.sensors[0].beam.hit,'Block 1');
  const collision=await until(w,650);
  assert.equal(collision.mobile.hit,'Block 1');
  near(collision.mobile.distance,71.4,.1);
  assert.ok(collision.mobile.blocked>.1);
  const low=await worker(drive(world(object('block',{height:5}))),image);
  assert.equal(low.frame.environment.sensors[0].beam.hit,'None');
  assert.equal((await until(low,700)).mobile.hit,'Block 1');
  const free=await until(await worker(drive(world()),image),650);
  const incline=await until(await worker(drive(hill),image),650);
  assert.ok(incline.mobile.z>0 && incline.mobile.pitch<0 && incline.mobile.distance<free.mobile.distance);
  assert.ok(incline.environment.sensors[0].beam.dir[2]>0);
  const split=await until(await worker(drive(ice),image),650);
  assert.ok(split.mobile.yaw<-.1 && split.drivetrain.motors.some(m=>m.grip===0));
  const run=await w.send('stop');
  const snapshot=E.capture(p);
  const record={version:1,kind:'simulation',saved:1,snapshot,run};
  R.validate(record,circuit.id);
  assert.ok(!study.matches(snapshot,E.capture(drive(hill))));
  const replay=S.plan(circuit,D,'drive-on',false,snapshot.options);
  const repeated=await until(await worker(replay,image,run),run.now);
  assert.deepEqual(repeated.mobile,run.mobile);
  const bad=structuredClone(record);
  bad.snapshot.options.terrain.objects[0].width=-1;
  assert.throws(()=>R.validate(bad,circuit.id),/physical world/);
  assert.match(drive(bad.snapshot.options.terrain).problem,/physical world/);
}
async function crossing() {
  // The four-wheel Mini straddles the crest. Its front and rear axles
  // occupy opposite slopes before all four wheels regain the flat floor.
  const {circuit,layout}=await example('rat01-mini');
  const terrain=world(object('ramp',{y:-400,width:600,depth:600,height:15}),
    object('block',{id:2,y:-1050,width:720,depth:75,height:240}));
  const p=S.plan(circuit,D,'drive-on',false,{...layout.simulation,terrain,environment:{width:0}});
  const w=await worker(p);
  assert.equal(w.frame.environment.sensors[0].beam.hit,'Block 2');
  const ascent=(await until(w,900)).mobile;
  assert.ok(ascent.z>5 && ascent.pitch<0);
  const descent=(await until(w,1600)).mobile;
  assert.ok(descent.z>0 && descent.pitch>0);
  const flat=(await until(w,2400)).mobile;
  assert.ok(flat.z>=0 && flat.z<1 && flat.distance>700 && !flat.hit);
}
async function walking() {
  for (const id of ['robot-duo','robot-stride','chick']) {
    const {circuit,layout}=await example(id);
    const trial=async terrain=>{
      const p=plan(circuit,{...layout.simulation,terrain,...(id==='robot-duo'?{leg:robot.defaults()}:{})});
      return until(await worker(p),id==='robot-duo'?1580:id==='robot-stride'?300:1500);
    };
    const flat=await trial(world());
    // Hit the moving right foot after release. Drop a ball onto the
    // chassis on the two simplified walkers.
    const ball={kind:'ball',id:1,x:0,y:0,z:300,radius:20,grams:15,grip:0,bounce:20,vx:0,vy:0,vz:0};
    if (id==='robot-duo') Object.assign(ball,{x:22,y:-820,z:18,radius:18,vy:500,bounce:40});
    const p=plan(circuit,{...layout.simulation,terrain:world(ball),environment:{width:0},
      ...(id==='robot-duo'?{leg:robot.defaults()}:{})});
    const frame=await until(await worker(p),id==='robot-duo'?1580:240);
    const last=frame.environment.collisions.last;
    assert.equal(last.b,({'robot-duo':'DUO foot 2','robot-stride':'STRIDE chassis','chick':'PIP'})[id]);
    assert.ok(last.impulse>0);
    if (id==='robot-duo') {
      assert.ok(!frame.leg.held && last.ms>1400);
      assert.notDeepEqual(frame.leg.position,flat.leg.position);
    }
    if (id==='chick') {
      const moon=await trial({...world(),gravity:490});
      assert.ok(moon.mobile.peak>flat.mobile.peak*1.5);
    } else {
      const raised=await trial(step);
      if (id==='robot-duo') {
        assert.ok(raised.leg.surfaces.includes('Block 1'));
        assert.ok(Math.abs(raised.leg.attitude[0]-flat.leg.attitude[0])>.2);
        assert.ok(raised.leg.normal[1]>raised.leg.normal[0]);
      } else {
        const feet=raised.mobile.feet;
        assert.equal(feet.filter(f=>f.surface==='Block 1').length,2);
        assert.ok(feet[1].force>feet[0].force);
      }
    }
  }
}
// Exercise the actual editor against its shipping controls without a browser.
async function editor() {
  const controls=new Map(),fs=require('node:fs');
  class Node {
    constructor() {this.children=[];this.dataset={};this.hidden=false;this.value='';}
    set id(id) {this.key=id;controls.set(id,this);}
    get id() {return this.key;}
    add(option) {this.append(option);}
    append(node) {this.children.push(node);node.parentElement=this;}
    replaceChildren(...nodes) {this.children=[];nodes.forEach(n=>this.append(n));}
    querySelector() {return null;}
    setAttribute(k,v) {this[k]=String(v);}
    checkValidity() {return true;}
    setPointerCapture() {}
  }
  context.Option=class {constructor(label,value){this.label=label;this.value=value;}};
  for (const [,id] of fs.readFileSync(__dirname+'/workspace/simulator.html','utf8').matchAll(/id="(sim-[^"]+)"/g))
    new Node().id=id;
  const el=name=>{const value=controls.get('sim-'+name);assert.ok(value,name);return value;};
  const add=(parent,tag,style,textContent)=>{
    const node=new Node();node.textContent=textContent;parent.append(node);return node;
  };
  const shape=(parent,tag,attrs)=>{
    const node=add(parent,tag);
    for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    return node;
  };
  const {circuit,layout}=await example('rat01-sprint');
  let saved=layout.simulation;
  const apply=next=>{
    saved=next;
    const p=S.plan(circuit,D,'drive-on',false,saved);
    assert.ok(!p.problem,p.problem);
    panel.configure(p,saved);panel.draw(null,false,false);
  };
  const panel=view(el,add,shape,apply,()=>assert.fail('Idle changes must not enter the live timeline.'));
  apply(saved);
  const preset=el('terrain-layout');
  for (const [kind,count] of [['impact',3],['cross',1],['push',1]]) {
    preset.value=kind;preset.onchange();
    assert.equal(saved.terrain.objects.length,count);
    assert.equal(saved.terrain.objects[0].kind,'ball');
    assert.equal(el('terrain-grams').disabled,false);
    assert.equal(el('terrain-height').disabled,true);
    assert.equal(el('world-objects').children[0].children[0]['fill-opacity'], '0.85');
  }
  el('terrain-grams').value=900;
  el('terrain-grams').onchange();
  assert.equal(saved.terrain.objects[0].grams,900);
  el('terrain-z').value=5;
  el('terrain-z').onchange();
  assert.match(el('terrain-error').textContent,/center height/);
  assert.equal(saved.terrain.objects[0].z,24);
  preset.value='course';preset.onchange();
  assert.equal(saved.terrain.objects.length,3);
  assert.equal(saved.environment.width,0);
  assert.equal(el('world-objects').children.length,3);
  const x=el('terrain-x');
  x.value=87;x.onchange();
  assert.equal(saved.terrain.objects[0].x,87);
  const y=el('terrain-y');
  y.value=0;y.onchange();
  assert.match(el('terrain-error').textContent,/overlaps/);
  assert.equal(saved.terrain.objects[0].y,-360);
  const map=el('world-map');
  map.getScreenCTM=()=>({inverse(){}});
  map.createSVGPoint=()=>({matrixTransform(){return this;}});
  const mouse={pointerId:1,button:0,clientX:150,clientY:100,target:{closest:()=>({dataset:{object:'1'}})}};
  map.onpointerdown(mouse);map.onpointermove({...mouse,clientX:164});map.onpointerup(mouse);
  assert.ok(saved.terrain.objects[0].x>87);
  const store=require('../docs/lib/design-store.js');
  const record=store.copy('circuits','Course',{circuit,layout:{...layout,simulation:saved}});
  record.updated=10;
  context.DeckDesignStore=store;
  context.window={vfsReady:{ls:async()=>[record.id+'.json'],fileSystem:{
    async readFile(path) {
      assert.equal(path,'/user_circuits/'+record.id+'.json');
      return {bytes:new TextEncoder().encode(JSON.stringify(record))};
    }
  }}};
  panel.draw(null,true,false);
  assert.equal(el('terrain-fields').disabled,true);
  panel.draw(null,false,false);
  el('world-default').onclick();
  assert.ok(!saved.terrain && !saved.environment);
  const fields=el('terrain-fields');
  const copy=fields.children.flatMap(n=>n.children).find(n=>n.textContent==='Copy from My Circuits…');
  await copy.onclick();
  const list=fields.children.find(n=>n['aria-label']==='Use the scene from another saved circuit');
  assert.equal(list.hidden,false);
  list.value=record.id;list.onchange();
  assert.equal(saved.terrain.objects.length,3);
  assert.equal(saved.environment.width,0);
  const oldX=record.layout.simulation.terrain.objects[0].x;
  x.value=-175;x.onchange();
  assert.equal(record.layout.simulation.terrain.objects[0].x,oldX);
  assert.equal(saved.terrain.objects[0].x,-175);
  for (const id of ['simulation-pan-tilt','robot-duo','robot-stride','chick']) {
    const {circuit,layout}=await example(id);
    const p=plan(circuit,{...layout.simulation,terrain:hill,...(id==='robot-duo'?{leg:robot.defaults()}:{})});
    assert.ok(!p.problem,p.problem);
    panel.configure(p,p.options);panel.draw(null,false,false);
    if (id==='robot-duo') {
      assert.equal(el('track').value,'custom');
      assert.ok(el('track').disabled);
      assert.deepEqual(p.routing.terrain,hill);
    }
    assert.equal(el('map').hidden,false);
    assert.equal(el('world-objects').children.length,1);
  }
}

(async()=>{
  shapes();
  await editor();
  await feedback();
  await rover();
  await crossing();
  await walking();
  console.log('Verified shared world geometry, range occlusion, collisions, traction, slope, gravity, robot foot reactions and replay.');
})().catch(error=>{console.error(error);process.exitCode=1;});
