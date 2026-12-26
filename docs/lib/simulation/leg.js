'use strict';

// Shared received-pulse model for the supported leg and the floating robot.
function DeckDrive(fixture,settings,meter) {
  const rad=Math.PI/180, limit=25*rad;
  // The constrained solvers retain their joint damping, hard stops and
  // explicit shutdown sequence. Use the same receiver as free shafts.
  const motors=fixture.motors.map((id,i)=>DeckActuator({...settings,
    centerUs:settings.centers[i],gain:settings.gains[i],minDeg:-25,maxDeg:25,explicitRelease:true}));
  const empty=()=>fixture.motors.map(()=>null);
  const command=empty(),pulse=empty(),torque=empty().fill(0);
  let released=false;
  function receive(id,width,ms) {
    const i=fixture.motors.indexOf(id);
    if (i>=0 && !released) motors[i].receive(width,Math.round(ms*1000));
  }
  function latch(time,q) {
    for (let i=0;i<motors.length;i++) {
      motors[i].latch(time,q[i],meter?.ratio(fixture.motors[i]));
      command[i]=motors[i].command;
      pulse[i]=motors[i].pulse;
    }
  }
  function effort(i,angle,rate) {
    torque[i]=motors[i].effort(angle,rate,i%3===2 ? .0025 : .011);
    if (motors[i].saturated) drive.saturated=true;
    return torque[i];
  }
  function consumption(us,rate) {
    if (meter) motors.forEach((motor,i)=>meter.servo(fixture.motors[i],us/1000,motor,torque[i],rate[i]));
  }
  function release(ms) {
    released=true;
    for (const motor of motors) motor.release();
    command.fill(null); torque.fill(0);
    consumption(ms*1000,torque);
    drive.saturated=false;
  }
  const drive={latch,receive,effort,release,consumption,command,pulse,torque,limit,saturated:false,
    slope:motors[0].stall/motors[0].speed,get released(){return released;}};
  return drive;
}

// One supported DUO leg. q is the change from the assembly rest pose.
// Both parallelograms have one absolute angle each. Carriers translate but
// do not pitch. The last coordinate rolls the foot about its local Y axis.
function DeckLeg(fixture,settings,stepUs=200,method='midpoint',meter) {
  if (!Number.isInteger(stepUs) || stepUs<=0 || 10000%stepUs) throw Error('Invalid DUO step.');
  const rad=Math.PI/180;
  const {gravity,friction}=settings;
  const meters=v=>v.map(x=>x*.001);
  const links=fixture.links.map(meters);
  const groups=fixture.groups.filter(g=>g.id!=='support');
  const bodies=groups.map((g,i)=>{
    const mass=settings.grams[i]*.001;
    const arm=g.axis===null?null:meters(g.centerMm.map((x,j)=>x-g.pivot[j]));
    return {mass,arm,axis:g.axis,stages:g.stages,
      inertia:arm?g.inertiaKgM2[g.axis===2?1:0]*mass/g.massKg:0};
  });
  // An external point load at the ankle axis. It adds translation inertia
  // without artificially adding a moment about the ankle roll shaft.
  bodies.push({mass:settings.payloadG*.001,arm:null,stages:2});
  const massG=bodies.reduce((m,b)=>m+b.mass,0)*1000;
  const q=[0,0,0], v=[0,0,0], history=[];
  const drive=DeckDrive(fixture,settings,meter);
  const {command,pulse,torque,limit}=drive;
  const floor=-settings.gapMm*.001, axle=meters(fixture.ankle);
  let time=null, force=0, peakForce=0, peakError=0;
  let minZ=Infinity, maxZ=-Infinity, stopped=false;
  const degrees=x=>x==null?null:x/rad;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  function rotate(r,i,c,s) {
    const [x,y,z]=r;
    return i===2?[c*x+s*z,y,c*z-s*x]:[x,c*y-s*z,s*y+c*z];
  }
  function position(angles) {
    const shifts=links.map((r,i)=>{
      const p=rotate(r,i,Math.cos(angles[i]),Math.sin(angles[i]));
      return p.map((a,j)=>1000*(a-r[j]));
    });
    const up=shifts[0], both=up.map((d,i)=>d+shifts[1][i]);
    return {shifts:[[0,0,0],up,both],travel:both[1],lift:both[2]};
  }
  // Jacobians of the two translations and one roll. J^T m J gives the
  // coupled mass matrix. Subtract centripetal acceleration before solving
  // for angular accelerations. Each rotating body has just one spin axis.
  let stableStep;
  function acceleration(a,w) {
    const c=a.map(Math.cos), s=a.map(Math.sin);
    const arms=links.map((r,i)=>rotate(r,i,c[i],s[i]));
    const M=[0,0,0,0,0,0], rhs=[0,0,0]; // 00, 01, 02, 11, 12, 22
    const J=[[0,0,0],[0,0,0],[0,0,0]];
    const bias=[0,0,0];
    function jacobian(axis,r) {
      const row=J[axis], k=w[axis]**2;
      if (axis===2) {
        row[0]=r[2]; row[1]=0; row[2]=-r[0];
        bias[0]-=k*r[0];
      } else {
        row[0]=0; row[1]=-r[2]; row[2]=r[1];
        bias[1]-=k*r[1];
      }
      bias[2]-=k*r[2];
    }
    for (const body of bodies) {
      const {mass,stages,axis,arm,inertia}=body;
      bias.fill(0);
      for (let i=0;i<stages;i++) jacobian(i,arms[i]);
      if (arm) {
        jacobian(axis,rotate(arm,axis,c[axis],s[axis]));
        M[[0,3,5][axis]]+=inertia;
      }
      const n=stages+Number(!!arm);
      for (let i=0;i<n;i++) {
        rhs[i]-=mass*(gravity*J[i][2]+dot(J[i],bias));
        for (let j=i;j<n;j++) M[[0,2,3][i]+j]+=mass*dot(J[i],J[j]);
      }
    }
    force=0;
    // Two recessed longitudinal sole strips. With no pitch the front and
    // rear of each strip have identical height and velocity. No self-contact.
    if (settings.floor) {
      const h=axle[2]+arms[0][2]+arms[1][2]-links[0][2]-links[1][2];
      for (const x of [-.019,.019]) {
        const r=rotate([x,0,-axle[2]],2,c[2],s[2]);
        const depth=floor-h-r[2];
        if (depth<=0) continue;
        jacobian(0,arms[0]); jacobian(1,arms[1]); jacobian(2,r);
        const velocity=[0,1,2].map(j=>J[0][j]*w[0]+J[1][j]*w[1]+J[2][j]*w[2]);
        const normal=Math.max(0,1600*depth-4*velocity[2]);
        const drag=-friction*normal/Math.hypot(.06,velocity[0],velocity[1]);
        const contact=[drag*velocity[0],drag*velocity[1],normal];
        force+=normal;
        for (let i=0;i<3;i++) rhs[i]+=dot(J[i],contact);
      }
    }
    drive.saturated=false;
    for (let i=0;i<3;i++) rhs[i]+=drive.effort(i,a[i],w[i])-.00055*w[i];
    // Symmetric 3x3 elimination. A singular fixture is a model error.
    const [aa,ab,ac,bb,bc,cc]=M;
    const b=bb-ab*ab/aa, d=bc-ab*ac/aa, e=cc-ac*ac/aa-d*d/b;
    if (!(aa>0 && b>0 && e>0)) throw Error('Invalid DUO mass matrix.');
    // Resolve the fastest mode (the light foot) even at high contact
    // force or low commanded speed. e is the effective roll inertia.
    const damping=.005 + (drive.saturated?drive.slope:0) + friction*force*.0008/.06;
    stableStep=.8*e/damping;
    const y=rhs[1]-ab*rhs[0]/aa;
    const z=(rhs[2]-ac*rhs[0]/aa-d*y/b)/e;
    const second=(y-d*z)/b;
    return [(rhs[0]-ab*second-ac*z)/aa,second,z];
  }
  function step() {
    drive.latch(time,q);
    let remainder=stepUs/1e6;
    while (remainder>0) {
      let acc=acceleration(q,v);
      const dt=Math.min(remainder,stableStep);
      remainder-=dt;
      let mid;
      if (method==='midpoint') {
        mid=v.map((w,i)=>w+.5*dt*acc[i]);
        acc=acceleration(q.map((x,i)=>x+.5*dt*v[i]),mid);
      }
      for (let i=0;i<3;i++) {
        v[i]+=acc[i]*dt;
        q[i]+=(mid?mid[i]:v[i])*dt;
        if (!Number.isFinite(q[i])) throw Error('Unstable DUO integration.');
        if (Math.abs(q[i])>limit) {
          q[i]=Math.sign(q[i])*limit;
          v[i]=0; stopped=true;
        }
        if (command[i]!==null) peakError=Math.max(peakError,Math.abs(command[i]-q[i])/rad);
      }
      peakForce=Math.max(peakForce,force);
    }
    time+=stepUs;
    drive.consumption(time,v);
    if (time%10000===0) {
      const {lift}=position(q);
      minZ=Math.min(minZ,lift); maxZ=Math.max(maxZ,lift);
      history.push([time/1000,...command.map(degrees),...q.map(degrees),lift,force]);
      if (history.length>200) history.shift();
    }
  }
  function advanceTo(ms) {
    if (time===null) return;
    const end=Math.round(ms*1000);
    while (time+stepUs<=end) step();
  }
  function snapshot() {
    return {...position(q),angle:q.map(degrees),command:command.map(degrees),
      torque:torque.map(t=>t*1000),speed:v.map(degrees),pulse:pulse.slice(),
      held:time===null,released:drive.released,massG,force,peakForce,peakError,stopped,saturated:drive.saturated,
      stroke:minZ===Infinity?0:maxZ-minZ,history:history.slice()};
  }
  return {advanceTo,receive:drive.receive,snapshot,
    start(ms){time=Math.round(ms*1000);},
    release(ms) {
      advanceTo(ms); drive.release(ms);
    }};
}

// Limits describe this exploratory model's input domain, not hardware ratings.
const DeckLegSettings=(()=>{
  const fields={
    payloadG:['Ankle load (g)',0,250,25],gapMm:['Floor gap (mm)',0,30,0],
    gravity:['Gravity (m/s²)',0,20,9.81],friction:['Friction',0,1,.45],
    ...Object.fromEntries(['torqueMNm','speedDps','delayMs','deadbandUs','backlashDeg','lossPct','playDeg']
      .map(k=>[k,DeckServoSettings.fields[k]]))
  };
  function defaults(side='left') {
    const fixture=DeckLegFixtures[side];
    return {side,floor:true,centers:[1500,1500,1500],gains:fixture.gains.slice(),
      grams:fixture.groups.slice(1).map(g=>Math.round(g.massKg*1e5)/100),
      ...Object.fromEntries(Object.entries(fields).map(([id,f])=>[id,f[3]]))};
  }
  function massBounds(side,i) {
    const grams=DeckLegFixtures[side].groups[i+1].massKg*1000;
    return [Math.floor(grams*50)/100,Math.ceil(grams*300)/100];
  }
  function valid(o) {
    const inRange=(x,min,max)=>Number.isFinite(x) && x>=min && x<=max;
    const array=(a,count,check)=>Array.isArray(a) && a.length===count && a.every(check);
    return !!o && ['left','right'].includes(o.side) && typeof o.floor==='boolean' &&
      Object.entries(fields).every(([key,[,min,max]])=>inRange(o[key],min,max)) &&
      array(o.centers,3,n=>inRange(n,1300,1700)) && array(o.gains,3,n=>inRange(Math.abs(n),5,20) && Number.isFinite(n)) &&
      array(o.grams,7,(n,i)=>inRange(n,...massBounds(o.side,i)));
  }
  return {fields,defaults,massBounds,valid};
})();
