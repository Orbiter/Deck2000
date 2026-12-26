'use strict';

// Preserve each leg's assembly pivots. A single torso replaces the two
// test stands. The disconnected holder is still part of the moving body.
const DeckRobotSettings=(()=>{
  let assembly;
  function fixture() {
    if (assembly) return assembly;
    const legs=Object.values(DeckLegFixtures);
    const groups=[DeckTorso];
    legs.forEach((f,i)=>{
      for (const g of f.groups.slice(1)) groups.push({...g,id:f.side+'-'+g.id,
        axis:g.axis===null?null:3*i+g.axis,stages:g.stages?2*i+g.stages:0});
    });
    const imu=DeckTorso.members.find(m=>m.instance.id==='imu').instance;
    return assembly={side:'robot',groups,links:legs[0].links,motors:legs.flatMap(f=>f.motors),
      hips:[0,0,164],imu:imu.position,ankles:legs.map(f=>f.ankle)};
  }
  const fields={
    payloadG:['Deck load (g)',0,200,0],offsetMm:['Load X (mm)',-40,40,0],
    pushN:['Side push (N)',-3,3,.18],pushMs:['Push at (ms)',1600,14000,2300],
    ...Object.fromEntries(Object.entries(DeckLegSettings.fields).filter(([id])=>!['payloadG','gapMm'].includes(id)))
  };
  function defaults() {
    const both=['left','right'].map(s=>DeckLegSettings.defaults(s));
    return {side:'robot',support:'spring',playback:false,centers:both.flatMap(s=>s.centers),
      gains:both.flatMap(s=>s.gains),grams:[Math.round(DeckTorso.massKg*1e5)/100,...both.flatMap(s=>s.grams)],
      ...Object.fromEntries(Object.entries(fields).map(([id,f])=>[id,f[3]]))};
  }
  function massBounds(i) {
    if (i) return DeckLegSettings.massBounds(i<=7?'left':'right',(i-1)%7);
    return [Math.floor(DeckTorso.massKg*500),Math.ceil(DeckTorso.massKg*3000)];
  }
  function valid(o) {
    const range=(n,min,max)=>Number.isFinite(n) && n>=min && n<=max;
    return o?.side==='robot' && ['spring','free'].includes(o.support) && typeof o.playback==='boolean' &&
      Object.entries(fields).every(([id,[,min,max]])=>range(o[id],min,max)) && Number.isInteger(o.pushMs) &&
      Array.isArray(o.grams) && o.grams.length===15 && o.grams.every((n,i)=>range(n,...massBounds(i))) &&
      Array.isArray(o.centers) && o.centers.length===6 && o.centers.every(n=>range(n,1300,1700)) &&
      Array.isArray(o.gains) && o.gains.length===6 && o.gains.every(n=>Number.isFinite(n) && range(Math.abs(n),5,20));
  }
  return {fixture,fields,defaults,valid,massBounds};
})();

// Sensor position relative to the hip reference, in body axes. The mounted
// GY-521 X points forward (-Y), Y to the right (+X), as in duo.py.
function DeckRobotIMU(r,omega,alpha,specific) {
  const [x,y,z]=omega, [u,v,w]=alpha;
  const dot=x*r[0]+y*r[1]+z*r[2], k=x*x+y*y+z*z;
  const ax=specific[0]+v*r[2]-w*r[1]+x*dot-k*r[0];
  const ay=specific[1]+w*r[0]-u*r[2]+y*dot-k*r[1];
  const az=specific[2]+u*r[1]-v*r[0]+z*dot-k*r[2];
  return {accel:[-ay/9.81,ax/9.81,az/9.81],gyro:[-y,x,z].map(n=>n*180/Math.PI)};
}

// Floating base with six independent linkage coordinates. All force and
// inertia calculations are in the rotating hip frame, in SI units. The
// unknown base acceleration is inertial acceleration expressed in that frame.
function DeckRobot(fixture,settings,stepUs=200,meter,terrainData) {
  const terrain=terrainData?DeckTerrain(terrainData):null;
  const surfaces=new Set();
  if (![100,200,250].includes(stepUs)) throw Error('Invalid robot step.');
  const dt=stepUs/1e6, rad=Math.PI/180, drive=DeckDrive(fixture,settings,meter);
  const {gravity,friction}=settings;
  const zero=[0,0,0], unit=[[1,0,0],[0,1,0],[0,0,1]];
  const plus=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const scale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const meters=p=>scale(p,.001), local=p=>meters(sub(p,fixture.hips));
  const links=fixture.links.map(meters), imu=local(fixture.imu), anchor=meters(fixture.hips);
  const bodies=fixture.groups.map((g,i)=>{
    const mass=settings.grams[i]*.001;
    const arm=g.pivot?meters(sub(g.centerMm,g.pivot)):null;
    const [x,y,z,xy,xz,yz]=g.inertiaKgM2.map(a=>a*mass/g.massKg);
    return {mass,arm,axis:g.axis,stage:g.stages,center:local(g.centerMm),
      inertia:[[x,xy,xz],[xy,y,yz],[xz,yz,z]]};
  });
  const load=[settings.offsetMm*.001,0,.056];
  if (settings.payloadG) bodies.push({mass:settings.payloadG*.001,center:load,stage:0,axis:null});
  const massG=bodies.reduce((m,b)=>m+b.mass*1000,0);
  const q=Array(6).fill(0), rate=q.slice(), axes=q.map((_,i)=>unit[i%3===2?1:0]);
  const pos=anchor.slice(), velocity=zero.slice(), omega=zero.slice(), quat=[0,0,0,1];
  const angles=q.slice(), sines=q.slice();
  let R=unit, shifts=[zero,zero,zero,zero,zero];
  const map=(mat,v)=>[dot(mat[0],v),dot(mat[1],v),dot(mat[2],v)];
  const world=v=>map(R,v);
  const body=v=>[0,1,2].map(j=>R[0][j]*v[0]+R[1][j]*v[1]+R[2][j]*v[2]);
  const turn=(r,i)=>{
    const [x,y,z]=r, c=angles[i], s=sines[i];
    return i%3===2?[c*x+s*z,y,c*z-s*x]:[x,c*y-s*z,s*y+c*z];
  };
  const timeSeries=[], slip=[0,0], normal=[0,0], slipRate=[0,0];
  let time=null, unlock=Infinity, stopped=false, force=0, peakForce=0, peakError=0;
  let fallen=false, supportN=0, supportMoment=0, push=0, pushUntil=0, manual=0, chassis=0;
  let reading={accel:[0,0,gravity/9.81],gyro:zero.slice()};
  let peakRoll=0, peakPitch=0;
  const footPoints=[];
  for (const [i,p] of fixture.ankles.entries()) for (const x of [-.019,.019]) for (const y of [-.027,.027])
    footPoints.push({center:local(p),arm:[x,y,-.021],axis:2+3*i,stage:2+i*2,foot:i});
  // Collision proxies for landings on the deck, hips and knee carriers.
  const shell=[];
  for (const x of [-1,1]) for (const y of [-1,1]) {
    for (const z of [.012,.049]) shell.push({center:[x*.05,y*.049-.006,z],stage:0});
    shell.push({center:[x*.034,y*.022,-.016],stage:0});
    shell.push({center:[x*.037,y*.018-.02425,-.058],stage:x<0?1:3});
    shell.push({center:[x*.036,y*.013,-.118],stage:x<0?2:4});
  }
  const derivatives=[], second=[];
  function kinematics() {
    const [x,y,z,w]=quat;
    R=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
      [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
      [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];
    for (let i=0;i<6;i++) {
      angles[i]=Math.cos(q[i]); sines[i]=Math.sin(q[i]);
      if (i%3===2) continue;
      const link=links[i%3], r=turn(link,i);
      const stage=(i<3?1:3)+i%3;
      shifts[stage]=plus(i%3?shifts[stage-1]:zero,sub(r,link));
      derivatives[i]=cross(axes[i],r);
      second[i]=scale(r,-rate[i]*rate[i]);
    }
  }

  // Sparse linear Jacobian for each group center or contact. Rotating
  // crank and idler groups use the same angle but distinct pivot positions.
  const J=[...unit,zero,zero,zero,zero,zero,zero,zero,zero,zero];
  const active=[0,1,2,3,4,5];
  let count, relative, bias, point;
  function column(i,j,a) {
    J[i+6]=j;
    active[count++]=i+6;
    relative=plus(relative,scale(j,rate[i]));
    bias=plus(bias,a);
  }
  function locate(b) {
    count=6; relative=bias=zero;
    const {stage,axis,arm}=b;
    point=plus(b.center,shifts[stage]);
    if (stage) {
      const first=stage>2?3:0;
      column(first,derivatives[first],second[first]);
      if (stage%2===0) column(first+1,derivatives[first+1],second[first+1]);
    }
    if (arm) {
      const r=turn(arm,axis), j=cross(axes[axis],r);
      point=plus(point,b.foot===undefined?sub(r,arm):r);
      column(axis,j,scale(cross(axes[axis],j),rate[axis]**2));
    }
    for (let i=0;i<3;i++) J[i+3]=cross(unit[i],point);
  }
  const M=new Float64Array(144), rhs=new Float64Array(12);
  function addForce(f) {
    for (let a=0;a<count;a++) rhs[active[a]]+=dot(f,J[active[a]]);
  }
  function dynamics(b,down) {
    locate(b);
    const {mass,axis,inertia}=b;
    const rotation=cross(omega,plus(cross(omega,point),scale(relative,2)));
    addForce(scale(sub(down,plus(bias,rotation)),mass));
    for (let a=0;a<count;a++) {
      const i=active[a];
      for (let k=0;k<=a;k++) {
        const j=active[k];
        M[12*i+j]+=mass*dot(J[i],J[j]);
      }
    }
    if (!inertia) return;
    // Rotate the central inertia tensor from assembly rest to this step.
    const I=axis===null?inertia:inertia.map(row=>turn(row,axis));
    if (axis!==null) for (let i=0;i<3;i++) {
      const col=turn([I[0][i],I[1][i],I[2][i]],axis);
      for (let j=0;j<3;j++) I[j][i]=col[j];
    }
    const spin=axis===null?zero:scale(axes[axis],rate[axis]);
    const w=plus(omega,spin);
    const torque=plus(cross(w,map(I,w)),map(I,cross(omega,spin)));
    for (let i=0;i<3;i++) {
      rhs[i+3]-=torque[i];
      for (let j=0;j<=i;j++) M[12*(3+i)+3+j]+=I[i][j];
    }
    if (axis!==null) {
      const j=6+axis, k=axis%3===2?1:0;
      rhs[j]-=torque[k];
      M[j*13]+=I[k][k];
      for (let i=0;i<3;i++) M[12*j+3+i]+=I[k][i];
    }
  }
  function contact(b,v) {
    locate(b);
    let up=R[2],depth=-pos[2]-dot(up,point),grip=1;
    if (terrain) {
      const p=scale(plus(pos,world(point)),1000);
      const surface=terrain.contact(...p);
      if (!surface) return;
      up=body(surface.normal);
      depth=surface.depth*.001;
      grip=surface.grip;
      surfaces.add(surface.label);
    }
    if (depth<=0) return;
    const vel=plus(v,plus(cross(omega,point),relative));
    const vz=dot(up,vel), speed=sub(vel,scale(up,vz));
    const load=Math.max(0,1400*depth-3.5*vz);
    if (!load) return;
    const vt=Math.sqrt(dot(speed,speed));
    const drag=grip*friction*load/Math.hypot(.025,vt);
    addForce(sub(scale(up,load),scale(speed,drag)));
    // Implicit tangential damping keeps light feet stable on impact.
    for (let a=0;a<count;a++) {
      const i=active[a], tangent=sub(J[i],scale(up,dot(J[i],up)));
      for (let k=0;k<=a;k++) M[12*i+active[k]]+=dt*drag*dot(tangent,J[active[k]]);
    }
    if (b.foot===undefined) chassis+=load;
    else {
      normal[b.foot]+=load;
      slipRate[b.foot]+=vt*load;
    }
  }
  function solve() {
    // In-place symmetric LDLᵀ factorization and triangular solves.
    for (let i=0;i<12;i++) {
      for (let j=0;j<=i;j++) {
        let v=M[12*i+j];
        for (let k=0;k<j;k++) v-=M[12*i+k]*M[12*j+k]*M[13*k];
        if (j===i) {
          if (!(v>0)) throw Error('Invalid robot mass matrix.');
          M[13*i]=v;
        } else {
          M[12*i+j]=v/M[13*j];
          rhs[i]-=M[12*i+j]*rhs[j];
        }
      }
    }
    for (let i=11;i>=0;i--) {
      rhs[i]/=M[13*i];
      for (let j=i+1;j<12;j++) rhs[i]-=M[12*j+i]*rhs[j];
    }
  }
  const freeMatrix=new Float64Array(144), freeForces=new Float64Array(12);
  function constrainedSolve() {
    // Impose an inelastic stop on the whole system. Merely clamping a
    // linkage after solving can inject energy into the free base.
    freeMatrix.set(M);
    freeForces.set(rhs);
    let locked=0;
    for (;;) {
      solve();
      let changed=false;
      for (let i=0;i<6;i++) {
        if (locked & (1<<i)) continue;
        const k=i+6, predicted=q[i]+dt*(rate[i]+dt*rhs[k]);
        if (Math.abs(predicted)<=drive.limit) continue;
        const acc=((Math.sign(predicted)*drive.limit-q[i])/dt-rate[i])/dt;
        for (let j=0;j<12;j++) {
          const index=12*Math.max(j,k)+Math.min(j,k);
          freeForces[j]-=freeMatrix[index]*acc;
          freeMatrix[index]=0;
        }
        freeForces[k]=acc;
        freeMatrix[13*k]=1;
        locked|=1<<i;
        stopped=changed=true;
      }
      if (!changed) return;
      M.set(freeMatrix); rhs.set(freeForces);
    }
  }
  function step() {
    drive.latch(time,q);
    if (time<unlock) { time+=stepUs; return; }
    const down=scale(R[2],-gravity), v=body(velocity);
    M.fill(0); rhs.fill(0);
    for (const b of bodies) dynamics(b,down);
    surfaces.clear();
    normal.fill(0); slipRate.fill(0); chassis=0;
    for (const b of footPoints) contact(b,v);
    for (const b of shell) contact(b,v);
    for (let i=0;i<2;i++) if (normal[i]>0) slip[i]+=1000*dt*slipRate[i]/normal[i];
    force=normal[0]+normal[1]+chassis;
    peakForce=Math.max(peakForce,force);
    if (settings.support==='spring') {
      // A centered elastic hip support can apply both force and torque.
      const f=body(sub(scale(sub(anchor,pos),110),scale(velocity,6)));
      const t=sub(scale(quat,quat[3]<0?1.2:-1.2),scale(omega,.035));
      supportN=Math.sqrt(dot(f,f)); supportMoment=Math.sqrt(dot(t,t));
      for (let i=0;i<3;i++) { rhs[i]+=f[i]; rhs[i+3]+=t[i]; }
    }
    const since=time-settings.pushMs*1000;
    push=(since>=0 && since<120000?settings.pushN:0)+(time<pushUntil?manual:0);
    if (push) {
      const f=scale(R[0],push), t=cross([0,0,.036],f);
      for (let i=0;i<3;i++) { rhs[i]+=f[i]; rhs[i+3]+=t[i]; }
    }
    let limited=false;
    for (let i=0;i<6;i++) {
      drive.saturated=false;
      rhs[i+6]+=drive.effort(i,q[i],rate[i])-.00055*rate[i];
      if (drive.saturated) {
        limited=true;
        M[13*(i+6)]+=dt*drive.slope;
      }
    }
    drive.saturated=limited;
    constrainedSolve();
    const accel=[rhs[0],rhs[1],rhs[2]], alpha=[rhs[3],rhs[4],rhs[5]];
    const sample=DeckRobotIMU(imu,omega,alpha,sub(accel,down));
    // Causal first-order smoothing. The trial time constant is unmeasured.
    for (const key of ['accel','gyro']) for (let i=0;i<3;i++)
      reading[key][i]+=dt/(.008+dt)*(sample[key][i]-reading[key][i]);
    const a=world(accel);
    for (let i=0;i<3;i++) {
      velocity[i]+=dt*a[i]; pos[i]+=dt*velocity[i];
      omega[i]+=dt*alpha[i];
    }
    const [x,y,z,w]=quat,[u,vv,r]=omega;
    quat[0]+=.5*dt*(w*u+y*r-z*vv);
    quat[1]+=.5*dt*(w*vv+z*u-x*r);
    quat[2]+=.5*dt*(w*r+x*vv-y*u);
    quat[3]-=.5*dt*(x*u+y*vv+z*r);
    const length=Math.hypot(...quat);
    if (!Number.isFinite(length+pos[2])) throw Error('Unstable DUO motion.');
    for (let i=0;i<4;i++) quat[i]/=length;
    for (let i=0;i<6;i++) {
      rate[i]+=dt*rhs[i+6]; q[i]+=dt*rate[i];
      if (Math.abs(q[i])>drive.limit) q[i]=Math.sign(q[i])*drive.limit;
      if (drive.command[i]!==null) peakError=Math.max(peakError,Math.abs(drive.command[i]-q[i])/rad);
    }
    time+=stepUs;
    drive.consumption(time,rate);
    kinematics();
    if (R[2][2]<.5 || chassis>0) fallen=true;
    if (time%1000===0) {
      const [roll,pitch]=attitude();
      peakRoll=Math.max(peakRoll,Math.abs(roll));
      peakPitch=Math.max(peakPitch,Math.abs(pitch));
      if (time%10000===0) {
        timeSeries.push([time/1000,...drive.command.map(degrees),...q.map(degrees),roll,pitch,...normal]);
        if (timeSeries.length>200) timeSeries.shift();
      }
    }
  }
  const degrees=x=>x===null?null:x/rad;
  const attitude=()=>[Math.atan2(-R[2][0],R[2][2])/rad,Math.atan2(R[2][1],R[2][2])/rad];
  function advanceTo(ms) {
    if (time===null) return;
    const end=Math.round(ms*1000);
    while (time+stepUs<=end) step();
  }
  function snapshot(withHistory=true) {
    return {robot:true,held:time===null || time<unlock,released:drive.released,
      angle:q.map(degrees),command:drive.command.map(degrees),pulse:drive.pulse.slice(),
      torque:drive.torque.map(n=>n*1000),speed:rate.map(degrees),saturated:drive.saturated,
      position:scale(pos,1000),quaternion:quat.slice(),shifts:shifts.map(v=>scale(v,1000)),
      attitude:attitude(),peakRoll,peakPitch,slip:slip.slice(),normal:normal.slice(),chassis,
      supportN,supportMoment,push,fallen,force,massG,peakForce,peakError,stopped,
      ...(terrain?{surfaces:[...surfaces]}:{}),
      history:withHistory?timeSeries.slice():undefined};
  }
  kinematics();
  function rangePose(position,dir=[0,-1,0]) {
    return {origin:scale(plus(pos,world(local(position))),1000),dir:world(dir)};
  }
  return {receive:drive.receive,advanceTo,snapshot,rangePose,
    start(ms){time=ms*1000; unlock=time+100000;},
    release(ms){advanceTo(ms); drive.release(ms);},
    shove(n){if (time>=unlock) {manual=n; pushUntil=time+120000;}},
    sensor(us) {
      if (time!==null && time>us) throw Error('IMU read precedes physics sample.');
      // Undo the reference GY-521 axes, rotate into the actual mounting,
      // then apply the same sensor convention expected by the program.
      function mounted(v) {
        if (!fixture.imuAxes) return v.slice();
        const body=[v[1],-v[0],v[2]];
        const [x,y,z]=fixture.imuAxes.map(axis=>dot(axis,body));
        return [-y,x,z];
      }
      return {accel:mounted(reading.accel),gyro:mounted(reading.gyro)};
    }};
}
