'use strict';

// Exercise the shipping templates, editor examples and actual offline
// workers. No board, compiler or controller binary is fetched by this test.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,P,B,src,template,plan,worker,nano,pico}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
const designer=vm.runInContext('DeckCircuitDesigner',context);
const examples=designer.sources().filter(x=>x.id.startsWith('simulation-rover-'));
const motor=(frame,i=0)=>frame.drivetrain.motors[i];
const chassis=frame=>frame.drivetrain.body;
async function until(run,to) {
  while (!run.frame.done && run.frame.now<to) await run.send('step');
  return run.frame;
}
const command=(w,dc)=>w.send('trigger',{dc});
const ref=(d,id,no)=>d.links.flatMap(l=>[l.a,l.b]).find(e=>e[0]===id && e[1]===no);
async function bench(board) {
  for (const id of ['motor_n20','motor_n20_encoder','motor_n20_m4_55','motor_tt_dual_shaft','motor_jgy370',
    'motor_n20--tb','motor_n20_encoder--tb','motor_n20_m4_55--tb',
    'electronics_drv8833','electronics_tb6612fng','electronics_l9110s']) {
    const doc=template(board,id),p=plan(doc);
    assert.ok(!p.problem,p.problem);
    const dc=p.routing.dc;
    const pair=id.startsWith('electronics_');
    assert.equal(dc.channels.length,pair?2:1);
    assert.equal(dc.implicit,id==='electronics_drv8833');
    if (board===pico) src.checkDuo(p.routing.source,true);
    const w=await worker(p),f=await until(w,100),m=motor(f);
    assert.ok(m.rpm>5 && m.current>0 && m.peak>=m.current && m.effort>.45 && m.effort<.6,id);
    assert.equal(m.status,'Forward');
    const {encoder,out,v}=dc.channels[0];
    const edges=net=>f.edges.filter(e=>e.net===net);
    assert.ok(edges(out[0]).some(e=>e.value===v));
    assert.ok(edges(out[1]).some(e=>e.value===0));
    if (pair) {
      assert.ok(m.rpm>motor(f,1).rpm && motor(f,1).rpm>0);
      assert.ok(chassis(f).yaw>0 && chassis(f).x>0 && chassis(f).y<0);
    }
    if (id.includes('encoder')) {
      assert.deepEqual([...encoder],board===nano?[3,5]:[8,9]);
      const [a,b]=encoder.map(pin=>p.routing.gpio[pin]);
      const changes=f.edges.filter(e=>[a,b].includes(e.net) && e.ms>0);
      assert.deepEqual(changes.slice(0,4).map(e=>[e.net,e.value]),[[a,3.3],[b,3.3],[a,0],[b,0]]);
      assert.equal(changes.length,m.count);
      assert.equal(Math.trunc(m.turns*12*29.86),m.count);
      assert.equal(Number(f.serial.at(-1).text.split(' ').at(-1)),m.count);
    }
    if (id.includes('m4_55')) assert.equal(m.mm,m.turns*.7);
  }
  console.log('Verified 11 DC templates for '+board+', PWM, independent outputs, screw travel and quadrature read by the program.');
}
async function faults() {
  const change=(id,fn,board=nano)=>{
    const d=template(board,id);
    fn(d);
    assert.ok(plan(d).problem,id+' must reject this wiring');
  };
  change('motor_tt_dual_shaft',d=>{d.instances.find(p=>p.id==='power').parameters.voltageV=6;});
  change('motor_n20',d=>{delete d.instances.find(p=>p.id==='power').parameters;});
  change('motor_jgy370',d=>{d.instances.find(p=>p.id==='power').parameters.voltageV=6;});
  change('motor_n20',d=>{ref(d,'drv8833','2')[1]='4';});
  change('motor_n20',d=>{d.links=d.links.filter(l=>l.b[0]!=='motor');});
  change('motor_n20_encoder',d=>{d.links=d.links.filter(l=>l.b[0]!=='encoder'||l.b[1]!=='4');});
  change('motor_n20_encoder',d=>{ref(d,'encoder','3')[1]='2';},pico);
  change('electronics_l9110s',d=>{d.instances.find(p=>p.definition==='resistor').parameters.resistanceOhm=100;},pico);
  change('electronics_l9110s',d=>{d.instances.find(p=>p.definition==='capacitor').parameters.capacitanceF=1e-4;});
  change('motor_n20--tb',d=>{d.links=d.links.filter(l=>l.b[0]!=='tb6612fng'||l.b[1]!=='12');});
  const swap=template(nano,'motor_n20');
  const a=ref(swap,'motor','A+'),b=ref(swap,'motor','A−');
  [a[1],b[1]]=[b[1],a[1]];
  assert.ok(motor(await until(await worker(plan(swap)),100)).rpm<0);
  const encode=plan(template(nano,'motor_n20_encoder'));
  const output=await src.build('nano','/fault.ino','void setup(){pinMode(3,OUTPUT);} void loop(){delay(10);}');
  await assert.rejects(worker(encode,output),/sensor output/);
  const duty=await src.build('nano','/fault.ino','void setup(){analogWrite(9,256);} void loop(){delay(10);}');
  await assert.rejects(worker(encode,duty),/analogWrite/);
  console.log('Verified rejected supplies, missing leads, crossing bridges, reversed polarity, buffer protection and pin conflicts.');
}

async function dynamics() {
  const d=template(nano,'motor_n20'),p=plan(d);
  const run=async(end,duty=255)=>{
    const program=await src.build('nano','/control.ino','void setup(){pinMode(10, OUTPUT);analogWrite(9,'+duty+
      ');delay(250);'+end+'}void loop(){delay(100);}');
    return worker(p,program);
  };
  const coast=await run('digitalWrite(9,LOW);'),brake=await run('digitalWrite(10,HIGH);');
  const free=motor(await until(coast,240));
  assert.ok(Math.abs(free.rpm-180)<.01 && Math.abs(free.current-65)<.1);
  const rolling=motor(await until(coast,280)),shorted=motor(await until(brake,280));
  assert.equal(rolling.status,'Coast');
  assert.equal(rolling.current,0);
  assert.equal(shorted.status,'Brake');
  assert.ok(shorted.rpm<rolling.rpm/2 && shorted.current>0);
  const slow=await run('',32);
  assert.ok(motor(await until(slow,240)).rpm<free.rpm*.75);
  const reversed=await run('digitalWrite(9,LOW);digitalWrite(10,HIGH);');
  assert.ok(motor(await until(reversed,360)).rpm< -175);
  const jam=await run('');
  await command(jam,{lock:'motor'});
  const stuck=motor(await until(jam,180));
  assert.equal(stuck.status,'Stalled');
  assert.ok(Math.abs(stuck.current-650)<.01 && stuck.rpm===0);
  await command(jam,{lock:null});
  assert.ok(motor(await until(jam,250)).rpm>150);
  const cfg=structuredClone(p.options.drivetrain);
  cfg.motors[0].load=45;
  assert.equal(motor(await until(await worker(plan(d,{drivetrain:cfg})),200)).rpm,0);
  cfg.motors[0].free=cfg.motors[0].stall;
  assert.match(plan(d,{drivetrain:cfg}).problem,/Stall current/);
  const pairDoc=template(pico,'electronics_drv8833');
  const drivetrain=structuredClone(plan(pairDoc).options.drivetrain);
  drivetrain.grip=0;
  const spinning=await worker(plan(pairDoc,{drivetrain}));
  const f=await until(spinning,220);
  assert.equal(chassis(f).distance,0);
  assert.ok(motor(f).slip>10 && motor(f).rpm>50);
  await command(spinning,{grip:.7});await command(spinning,{lift:true});
  assert.equal(chassis(await until(spinning,300)).distance,0);
  await command(spinning,{lift:false});
  assert.ok(chassis(await until(spinning,480)).distance>4);
  console.log('Verified voltage, speed, current, braking, reverse, load stall, blocked rotor, tire slip and wheel lift.');
}

async function feedback() {
  // A personal bus on GP4/GP5. The AS5600 follows wheel A and an IMU
  // senses body yaw and acceleration as the second wheel runs slower.
  const data=B.create(D,T.get(pico+'--electronics_drv8833'));
  for (const name of ['electronics_as5600','electronics_mpu6050_gy521_compact']) {
    const sensor=T.get(pico+'--'+name);
    data.circuit.instances.push(structuredClone(sensor.instances[1]));
    data.layout.positions[B.positionKey(sensor.instances[1].id)]=[0,0];
    for (const link of sensor.links.filter(l=>l.kind!=='cable')) B.connect(data,D,link.a,link.b);
  }
  const p=plan(P.prepare(data).circuit,{followers:[{id:'as5600',motor:'dual/A'}]});
  const source=p.routing.source.replace('104, 67, 2','104, 59, 14');
  const w=await worker(p,{custom:true,source,adapter:S.program("pico").adapter});
  const frame=await until(w,500);
  const imu=frame.transactions.at(-2),angle=frame.transactions.at(-1);
  assert.equal(imu.address,104);
  assert.equal(angle.address,54);
  const bytes=Buffer.from(imu.data);
  const rate=chassis(frame).rate*180/Math.PI;
  assert.ok(rate>10 && Math.abs(bytes.readInt16BE(12)/131-rate)<.5);
  assert.ok(bytes.readInt16BE(0)>0 && Math.abs(bytes.readInt16BE(2))<4096);
  assert.equal(bytes.readInt16BE(4),16384);
  const measured=angle.data[1]*256+angle.data[2];
  assert.ok(Math.abs(measured/4096-motor(frame).turns)<.001);
  console.log('Verified angular feedback and body IMU values through a shared Pico I²C bus.');
}

async function rovers() {
  assert.equal(examples.length,3);
  for (const pick of examples) {
    const data=await designer.clone(pick);
    designer.check(data);
    const doc=data.circuit,opts=data.layout.simulation,p=plan(doc,opts);
    const mini=pick.image==='rat01-mini';
    assert.equal(p.routing.dc.cfg.track,mini?143:pick.image==='rat01'?251:110);
    assert.equal(p.routing.dc.channels.length,mini?4:2);
    assert.ok(p.routing.dc.knownMass>300);
    const w=await worker(p);
    const key=mini?'front-left-rim':'left-wheel';
    const wheel=f=>f.mechanism.find(p=>p.id===key);
    const first=await until(w,40),moving=await until(w,500);
    assert.ok(chassis(moving).distance>20);
    assert.ok(first.environment.sensors[0].value>moving.environment.sensors[0].value);
    assert.ok(Math.abs(wheel(moving).value-motor(moving).turns*360)<1e-6);
    assert.deepEqual(wheel(first).position.map(Math.round),wheel(moving).position.map(Math.round));
    assert.notDeepEqual(wheel(first).basis,wheel(moving).basis);
    if (mini) assert.deepEqual(wheel(moving).basis,moving.mechanism.find(q=>q.id==='front-left-tire').basis);
    const stopped=await until(w,4000);
    assert.ok(chassis(stopped).distance>550 && Math.abs(chassis(stopped).speed)<.005);
    assert.equal(motor(stopped).status,'Brake');
    assert.ok(stopped.environment.sensors[0].value<250);
    const clear=await worker(plan(doc,{...opts,environment:{width:0}}));
    const miss=await until(clear,250);
    assert.equal(chassis(miss).distance,0);
    assert.equal(motor(miss).status,'Brake');
    const heavy=structuredClone(opts);
    heavy.drivetrain.mass+=1500;
    assert.ok(chassis(await until(await worker(plan(doc,heavy)),500)).distance<chassis(moving).distance);
    if (p.mode==='nano') {
      const turn=await worker(p);
      await until(turn,200);
      await command(turn,{steer:'L'});
      assert.ok(chassis(await until(turn,420)).rate<-.4);
      await command(turn,{steer:'S'});
      assert.equal(motor(await until(turn,550)).status,'Brake');
      const straight=await worker(p);
      await command(straight,{steer:'R'});
      assert.ok(chassis(await until(straight,240)).rate>.4);
      await straight.send('trigger',{world:{distance:280}});
      assert.equal(motor(await until(straight,380)).status,'Brake');
      assert.equal(motor(straight.frame,1).status,'Brake');
    }
    if (!mini) continue;
    const replay=await worker(p);
    await until(replay,160);
    await command(replay,{lock:'front-left-motor'});
    await command(replay,{grip:.12});
    await until(replay,320);
    await replay.send('trigger',{world:{distance:360}});
    await until(replay,550);
    const record=await replay.send('stop');
    const snapshot=R.inputs(doc,'run',p,false);
    const project={version:1,kind:'simulation',saved:1,snapshot,run:record};
    R.validate(project,doc.id);
    const invalid=structuredClone(project);
    invalid.run.actions[0].value.dc.lock='missing';
    assert.throws(()=>R.validate(invalid,doc.id),/input/);
    const repeat=await until(await worker(p,null,record),record.now);
    for (const key of ['drivetrain','serial','environment','mechanism','actions','edges'])
      assert.deepEqual(repeat[key],record[key],key);
  }
  console.log('Verified three RAT-01 chassis, wheel transforms, moving sonar feedback, obstacle and no-echo braking, mass and replay.');
}
(async()=>{
  await bench(nano);await bench(pico);await faults();await dynamics();await feedback();await rovers();
})().catch(err=>{console.error(err);process.exitCode=1;});
