'use strict';
// Independent numerical checks for the same functions serialized to workers.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({});
for (const name of ['physical','rigid','mechanism','servos','shapes'])
  vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../docs/lib/simulation',name+'.js'),'utf8'),context);
const {system,tree,actuator,settings,shapes}=vm.runInContext('({system:DeckServoSystem,tree:DeckKinematics,'+
  'actuator:DeckActuator,settings:DeckServoSettings,shapes:DeckPhysicalCatalog.shapes})',context);
const close=(v,w,tol=1e-8)=>assert.ok(Math.abs(v-w)<tol,v+' ≠ '+w+' ± '+tol);
const base=settings.defaults('arm');
for (const bad of [{gain:0},{rotor:0},{centerUs:Infinity},{delayMs:-1},{loadMNm:NaN},{payloadG:5,armMm:0},
  {minDeg:0,maxDeg:0},{freeMa:80,stallMa:70},{playDeg:-1},{lossPct:100},{explicitRelease:true}])
  assert.throws(()=>settings.validate({...base,...bad}));

const rad=Math.PI/180;
const motor=actuator({...base,gain:-10,centerUs:1520,minDeg:-15,maxDeg:15,backlashDeg:2,playDeg:2});
motor.receive(1620,1000);
motor.latch(20999,0);
assert.equal(motor.command,null);
motor.latch(21000,0);
close(motor.command/rad,-10);
close(motor.goal/rad,-8);
motor.receive(1623,21000);
motor.latch(41000,0);
assert.equal(motor.pulse,1620);
motor.receive(1610,41000);
motor.latch(61000,0);
close(motor.command/rad,-9);
close(motor.goal/rad,-8);
motor.receive(1100,61000);
motor.latch(81000,0);
assert.ok(motor.clipped);
close(motor.command/rad,15);
close(motor.goal/rad,13);
close(motor.effort(0,motor.speed/2,0),.055);
close(motor.effort(0,motor.speed,0),0);
motor.latch(121000,0);
assert.equal(motor.command,null);
assert.equal(motor.effort(0,0,0),0);

function sweep(options={},step=500,extraSnapshots=false) {
  const cfg={...base,...options};
  settings.validate(cfg);
  const run=system({drives:[cfg]},[{id:'arm'}],step);
  for (let t=0;t<500000;t+=20000) {
    run.receive(0,1750,t);
    if (extraSnapshots) {
      run.advanceTo(t+6321);
      run.snapshot();
    }
  }
  run.advanceTo(500000);
  return run.snapshot().servos[0];
}
const free=sweep(),loaded=sweep({payloadG:50}),fine=sweep({payloadG:50},250);
assert.deepEqual(loaded,sweep({payloadG:50},500,true));
assert.equal(free.current,null);
assert.equal(free.trace[1][0],null);
close(free.angle,22.2);
assert.ok(loaded.trace[5][1]<free.trace[5][1]);
assert.ok(loaded.angle<free.angle && loaded.reversals>0 && loaded.work>0);
close(loaded.gravity,-9.81*.05*30*Math.cos(loaded.angle*rad),.001);
close(loaded.torque,-loaded.gravity,.001);
for (const [i,row] of fine.trace.entries()) close(row[1],loaded.trace[i][1],.08);
const worn=sweep({loadMNm:-75,lossPct:50,minDeg:-10,idleMa:15,freeMa:100,stallMa:500});
assert.ok(sweep({loadMNm:-75,minDeg:-10}).angle>0);
close(worn.angle,-10);
close(worn.peakTorque,55);
close(worn.current,500);
assert.equal(worn.status,'Stalled');
assert.ok(worn.stallMs>300);

// A 0.1 kg mass at y=100 mm, rotating about two parallel X axes
// at y=0 and y=60 mm. At rest Jz = [0.1, 0.04] metres per radian.
// Both the weight and the off-diagonal inertia must reach the parent.
const inputs=['a','b'].map(id=>({id}));
const bodies=['a','b','load'].map(id=>({id,position:[0,id==='load'?100:0,0],rotation:[0,0,0]}));
bodies[2].mass={grams:100};
const joints=[{child:'a',kind:'fixed'},...['b','load'].map((child,i)=>({
  kind:'revolute',axis:'X',child,parent:inputs[i].id,driver:inputs[i].id,pivot:[0,i*60,0],travel:90
}))];
const spec={bodies,joints,bindings:inputs.map(({id})=>({body:id,device:id}))};
function load(q=[0,0]) {
  const M=[[0,0],[0,0]],g=[0,0],rhs=[0,0];
  tree(spec,inputs).load(q,[0,0],M,rhs,g);
  assert.deepEqual(g,rhs);
  return {M,g};
}
const {M,g}=load();
close(M[0][0],.001);
close(M[1][1],.00016);
close(M[0][1],.0004);
close(M[1][0],.0004);
close(g[0],-.0981);
close(g[1],-.03924);
close(load([Math.PI/2,0]).g[0],0);
Object.assign(joints[2],{kind:'prismatic',axis:'Z',travel:-45});
const slider=load();
close(slider.g[1],.1*9.81*.045/(Math.PI/2));
close(slider.M[1][1],.1*(.045/(Math.PI/2))**2);

// Validate the mass-normalized tensors as realizable distributions.
for (const [id,shape] of Object.entries(shapes)) {
  const [xx,yy,zz,xy,xz,yz]=shape.slice(3);
  const trace=(xx+yy+zz)/2;
  const [a,b,c]=[trace-xx,trace-yy,trace-zz];
  assert.ok(a>0 && a*b>xy*xy && a*b*c-a*yz*yz-b*xz*xz-c*xy*xy-2*xy*xz*yz>0,id);
}
console.log('Verified SG90 response, wear, overload, replay timing, half steps, coupled loads and '+Object.keys(shapes).length+' inertia tensors.');
