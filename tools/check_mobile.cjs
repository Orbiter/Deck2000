'use strict';

// Exercise the shipping clone path and worker, including sensor feedback,
// controller code, loads, mechanics and saved input timing.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,S,D,T,R,src,plan,worker}=require('./check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
load('lib/simulation/duo');
const designer=vm.runInContext('DeckCircuitDesigner',context);
const near=(v,w,tol=1e-7)=>assert.ok(Number.isFinite(v) && Math.abs(v-w)<tol,v+' ≠ '+w);
async function until(w,t) {
  while (!w.frame.done && w.frame.now<t) await w.send('step');
  assert.ok(w.frame.now>=t);
  return w.frame;
}
async function replay(w,doc,state,p,image) {
  const run=await w.send('stop'),snapshot=R.inputs(doc,state,p,false);
  const rec={version:1,kind:'simulation',saved:1,snapshot,run};
  R.validate(rec,doc.id);
  const f=await until(await worker(p,image,run),run.now);
  for (const key of ['mobile','mechanism','environment','power']) assert.deepEqual(f[key],run[key],key);
  const invalid=structuredClone(rec);
  invalid.snapshot.options.mobile.enabled=1;
  assert.throws(()=>R.validate(invalid,doc.id));
}
async function pip(doc,opt,p) {
  assert.equal(p.mode,'pico');
  assert.match(p.routing.source,/drive = Pin\(6, Pin.OUT\)/);
  assert.match(p.routing.source,/brake = Pin\(7, Pin.OUT\)/);
  assert.equal(p.routing.dc.channels[0].v,5);
  assert.ok(!p.routing.io?.cyd);
  const change=fn=>{
    const d=structuredClone(doc);
    fn(d);
    return plan(d,opt);
  };
  const broken=fn=>assert.ok(change(fn).problem);
  broken(d=>d.links=d.links.filter(l=>l.a[0]!=='controller-fuse'));
  broken(d=>d.links=d.links.filter(l=>l.b.join('/')!=='bridge/7'));
  broken(d=>d.links=d.links.filter(l=>l.b.join('/')!=='range/1'));
  broken(d=>d.instances.find(b=>b.id==='servo-supply').parameters.voltageV=5);
  broken(d=>d.links.find(l=>l.b.join('/')==='bridge/8').b[1]='4');
  const moved=change(d=>{d.links.find(l=>l.b.join('/')==='pan/PWM').a[1]='B11';});
  assert.match(moved.routing.source,/pan = PWM\(Pin\(8\)/);
  const modified=settings=>plan(doc,{...opt,mobile:{...p.options.mobile,...settings}});
  assert.ok(modified({rate:-1}).problem);
  assert.ok(modified({kind:'rover'}).problem);
  const w=await worker(p),feed=(p,f,id)=>f.power.feeds[p.routing.power.sources.findIndex(s=>s.id===id)];
  const initial=w.frame;
  assert.equal(feed(p,initial,'bench').unknown,1);
  near(feed(p,initial,'servo-supply').ma,12);
  const power={loads:[{id:'head-screen',baseMa:200,measured:true}]};
  const rev=structuredClone(doc);
  rev.instances.reverse();
  const measured=plan(rev,{...opt,power}),base=(await worker(measured)).frame;
  assert.equal(feed(measured,base,'bench').unknown,0);
  near(feed(measured,base,'bench').ma-feed(p,initial,'bench').ma,200*5/9);
  near(feed(measured,base,'servo-supply').ma,12);
  let flight=false,jaw=false,imu=false,load=false;
  while (w.frame.now<2200) {
    const f=await w.send('step'),m=f.mobile;
    assert.ok(m.lift>=0 && m.lift<=11 && m.flight>=0 && m.work>=0);
    if (m.flight>1 && m.accel===0) flight=true;
    if (m.jaw>.03) jaw=true;
    if (m.load>10 && m.work>20) load=true;
    if (f.transactions.some(t=>t.read && t.address===104 && t.register===59 && t.data.every(x=>!x))) imu=true;
  }
  assert.ok(flight && jaw && imu && load);
  const m=w.frame.mobile;
  assert.equal(m.hops,3);
  assert.equal(m.cycles,3);
  assert.ok(m.peak>10 && m.distance>25 && m.lift>1);
  near(m.flight,0);
  near(m.phase,(w.frame.mechanism.find(b=>b.id==='cam').value+3.5)%360);
  assert.equal(m.status,'At rest');
  await replay(w,doc,'run',p);
  const stopped=await worker(p);
  await stopped.send('trigger',{world:{distance:100}});
  assert.equal((await until(stopped,950)).mobile.cycles,0);
  assert.match(stopped.frame.serial.map(e=>e.text).join(' '),/Range stop/);
  const locked=await worker(p);
  await locked.send('trigger',{dc:{lock:'drive'}});
  near((await until(locked,1050)).mobile.lift,0);
  assert.ok(locked.frame.drivetrain.motors[0].stallMs>300);
  const heavy=await until(await worker(modified({extra:1000})),1050);
  assert.ok(heavy.mobile.hops && heavy.mobile.peak<m.peak/3);
  const source=p.routing.source.replace('NOD = 12','NOD = -12');
  src.checkDuo(source,true);
  const edit=await worker(p,{custom:true,source,adapter:S.program('pico').adapter});
  assert.ok((await until(edit,1100)).mobile.distance< -5);
  const stand=await until(await worker(modified({enabled:false})),600);
  assert.ok(!stand.mobile && stand.drivetrain.motors[0].rpm>0);
}
async function stride(doc,opt,p) {
  const w=await worker(p),rest=await until(w,350);
  assert.equal(rest.mobile.contacts,4);
  const weight=p.routing.mobile.grams*.00981;
  for (const foot of rest.mobile.feet) near(foot.force,weight/4,.01);
  await w.send('trigger','4');
  let raised=false;
  while (w.frame.now<7100) {
    const {mobile:m}=await w.send('step');
    assert.ok(!m.failed && m.feet.every(l=>l.force>=0));
    if (m.contacts<4) raised=true;
  }
  assert.ok(raised && w.frame.mobile.distance>50 && w.frame.mobile.feet.some(l=>l.slip>0));
  await replay(w,doc,doc.states[0],p);
  const slippery=await worker(plan(doc,{...opt,mobile:{...opt.mobile,grip:0}}));
  await until(slippery,350);
  await slippery.send('trigger','4');
  const f=await until(slippery,2000);
  near(f.mobile.travel,0);
  assert.ok(f.mobile.feet.some(l=>l.slip>0));
  const loaded=await worker(plan(doc,{...opt,mobile:{...opt.mobile,extra:1000,grip:1.5,stiffness:4}}));
  await until(loaded,350);
  await loaded.send('trigger','4');
  const limit=await until(loaded,1800);
  assert.ok(limit.mobile.failed && !limit.mobile.contacts);
  assert.deepEqual((await until(loaded,2000)).mobile,limit.mobile);
  const fault=await worker(S.plan(doc,D,doc.states[0],true,opt));
  const open=await until(fault,400);
  assert.equal(open.servos.filter(s=>s.count===0).length,1);
  assert.ok(open.mobile.feet.length===4);
  const supported=plan(doc,{...opt,mobile:undefined});
  assert.equal(supported.options.mobileVersion,undefined);
  const stand=await worker(supported);
  assert.equal((await until(stand,150)).mobile,undefined);
  assert.equal(stand.frame.servos.length,8);
  const invalid=structuredClone(opt);
  invalid.assembly.joints.find(j=>j.child==='rear-left-link').pivot[1]=0;
  const stale=plan(doc,invalid);
  assert.ok(stale.problem);
  assert.ok(!plan(doc,{...invalid,mobile:stale.mobileReset}).problem);
}
async function rover(id,doc,opt) {
  // A deliberately unguarded virtual sketch isolates physical contact
  // from the normal firmware's earlier sensor-based braking.
  const image=await src.build('esp32','/roll.ino','void setup(){pinMode(4,OUTPUT);pinMode(5,OUTPUT);'+
    'pinMode(6,OUTPUT);pinMode(7,OUTPUT);digitalWrite(4,HIGH);digitalWrite(6,HIGH);} void loop(){delay(20);}');
  const powered=options=>S.plan(doc,D,'drive-on',false,options);
  const p=powered(opt),w=await worker(p,image);
  const stop=id==='rat01-mini'?95:56.4;
  await w.send('trigger',{world:{distance:185}});
  const f=await until(w,1000);
  assert.equal(f.mobile.hit,'Target');
  near(f.mobile.distance,stop,.1);
  assert.ok(f.mobile.blocked>.2 && f.drivetrain.motors.every(m=>m.rpm>0 && m.slip>0));
  await w.send('trigger',{world:{width:0}});
  const clear=await until(w,1200);
  assert.ok(!clear.mobile.hit && clear.mobile.distance>stop+10);
  await replay(w,doc,'drive-on',p,image);
  const wall=await worker(p,image);
  await wall.send('trigger',{world:{width:0,wall:185}});
  assert.equal((await until(wall,900)).mobile.hit,'Wall');
  // Exercise an actual missed obstacle with the normal starter program.
  // The target extends 10 mm above the floor, below the sonar beam.
  const low=await worker(powered({...opt,environment:{distance:185,height:10,wall:1350}}));
  const blind=await until(low,1600);
  assert.equal(blind.environment.sensors.find(s=>s.id==='sonar').beam.hit,'Wall');
  assert.equal(blind.mobile.hit,'Target');
  near(blind.mobile.distance,stop,.1);
  const sensing=await worker(powered({...opt,mobile:{kind:'rover',enabled:false}}),image);
  await sensing.send('trigger',{world:{distance:185}});
  const free=await until(sensing,900);
  assert.ok(!free.mobile && free.drivetrain.body.distance>stop);
  const off=await worker(S.plan(doc,D,'drive-off',false,opt),image);
  near((await until(off,400)).mobile.distance,0);
}
(async()=>{
  const models=['chick','robot-duo','robot-stride','rat01','rat01-mini','rat01-sprint'];
  assert.deepEqual([...T.keys()].filter(k=>!k.includes('--')).sort(),models.slice().sort());
  for (const id of models) {
    const d=await designer.clone(designer.sources().find(e=>e.id===id));
    designer.check(d);
    const doc=d.circuit,opt=d.layout.simulation,p=plan(doc,opt);
    assert.ok(!p.problem,p.problem);
    if (id==='chick') await pip(doc,opt,p);
    else if (id==='robot-stride') await stride(doc,opt,p);
    else if (id==='robot-duo') assert.equal(p.mode,'duo'); // check_duo_bench covers the floating robot.
    else await rover(id,doc,opt);
  }
  console.log('Six robot circuits, PIP flight, STRIDE contact, three RAT obstacle tests and deterministic replay passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
