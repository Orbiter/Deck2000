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
  function withCell(base) {
    const instances=base.groups.flatMap(g=>g.members.map(m=>m.instance));
    const holder=base.groups[0].members.find(m=>m.instance.helper==='electronics_18650_battery_shield_v3')?.instance;
    if (!holder || instances.some(b=>b.helper===DeckDuoCell.helper)) return base;
    // Center of the cylindrical cut in the centered V3 mesh, in mm.
    // The cell mesh's positive end is +X, the cradle marking is at -X.
    const axes=DeckPhysical.axes(holder.rotation);
    const position=holder.position.map((v,i)=>v+8*axes[0][i]+5.2*axes[2][i]);
    const [x,y,z]=holder.rotation;
    let id='duo-cell';
    while (instances.some(b=>b.id===id)) id+='-1';
    const instance={...DeckDuoCell,id,position,rotation:[-x,-y,z+180]};
    const cell=DeckPhysical.properties([DeckPhysical.resolve(instance,DeckPhysicalCatalog)]);
    return {...base,cell:{...cell,instance}};
  }
  const fields={
    payloadG:['Deck load (g)',0,200,0],offsetMm:['Load X (mm)',-40,40,0],
    pushN:['Side push (N)',-3,3,.18],pushMs:['Push at (ms)',1600,14000,2300],
    ...Object.fromEntries(Object.entries(DeckLegSettings.fields).filter(([id])=>!['payloadG','gapMm'].includes(id)))
  };
  function defaults() {
    const both=['left','right'].map(s=>DeckLegSettings.defaults(s));
    return {side:'robot',support:'spring',playback:false,cell:true,highStep:true,centers:both.flatMap(s=>s.centers),
      gains:both.flatMap(s=>s.gains),grams:[DeckPhysical.groupGrams(DeckTorso),...both.flatMap(s=>s.grams)],
      ...Object.fromEntries(Object.entries(fields).map(([id,f])=>[id,f[3]]))};
  }
  function massBounds(i) {
    if (i) return DeckLegSettings.massBounds(i<=7?'left':'right',(i-1)%7);
    return [Math.floor(DeckTorso.massKg*500),Math.ceil(DeckTorso.massKg*3000)];
  }
  function valid(o) {
    const range=(n,min,max)=>Number.isFinite(n) && n>=min && n<=max;
    return o?.side==='robot' && ['spring','free'].includes(o.support) && typeof o.playback==='boolean' &&
      (o.cell===undefined || typeof o.cell==='boolean') &&
      (o.highStep===undefined || typeof o.highStep==='boolean') &&
      Object.entries(fields).every(([id,[,min,max]])=>range(o[id],min,max)) && Number.isInteger(o.pushMs) &&
      Array.isArray(o.grams) && o.grams.length===15 && o.grams.every((n,i)=>range(n,...massBounds(i))) &&
      Array.isArray(o.centers) && o.centers.length===6 && o.centers.every(n=>range(n,1300,1700)) &&
      Array.isArray(o.gains) && o.gains.length===6 && o.gains.every(n=>Number.isFinite(n) && range(Math.abs(n),5,20));
  }
  return {fixture,withCell,fields,defaults,valid,massBounds};
})();

// Sensor position relative to the hip reference, in body axes. The mounted
// GY-521 X points forward (-Y), Y to the right (+X), as in duo.py.
function DeckRobotIMU(r,omega,alpha,specific,rigid=DeckRigid()) {
  const [x,y,z]=omega;
  const [ax,ay,az]=rigid.acceleration(specific,omega,alpha,r);
  return {accel:[-ay/9.81,ax/9.81,az/9.81],gyro:[-y,x,z].map(n=>n*180/Math.PI)};
}

// Floating base with six independent linkage coordinates. All force and
// inertia calculations are in the rotating hip frame, in SI units. The
// unknown base acceleration is inertial acceleration expressed in that frame.
function DeckRobot(fixture,settings,stepUs=200,meter,terrainData,slidingSupport=false) {
  const terrain=terrainData?DeckTerrain(terrainData):null;
  const surfaces=new Set();
  if (![100,200,250].includes(stepUs)) throw Error('Invalid robot step.');
  const dt=stepUs/1e6, rad=Math.PI/180, drive=DeckDrive(fixture,settings,meter);
  const {gravity,friction}=settings;
  const rigid=DeckRigid();
  const {zero,unit,add:plus,sub,scale,cross,dot,map}=rigid;
  const meters=p=>scale(p,.001), local=p=>meters(sub(p,fixture.hips));
  const links=fixture.links.map(meters), imu=local(fixture.imu), anchor=meters(fixture.hips);
  const bodies=fixture.groups.map((g,i)=>{
    const {massKg:mass,inertiaKgM2}=DeckGroupLoad(g,settings.grams[i]);
    const arm=g.pivot?meters(sub(g.centerMm,g.pivot)):null;
    return {mass,arm,axis:g.axis,stage:g.stages,center:local(g.centerMm),
      inertia:rigid.matrix(inertiaKgM2)};
  });
  const load=[settings.offsetMm*.001,0,.056];
  if (fixture.cell && settings.cell!==false) {
    const {massKg:mass,centerMm,inertiaKgM2}=fixture.cell;
    bodies.push({mass,center:local(centerMm),inertia:rigid.matrix(inertiaKgM2),stage:0,axis:null});
  }
  if (settings.payloadG) bodies.push({mass:settings.payloadG*.001,center:load,stage:0,axis:null});
  const massG=bodies.reduce((m,b)=>m+b.mass*1000,0);
  const q=Array(6).fill(0), rate=q.slice(), axes=q.map((_,i)=>unit[i%3===2?1:0]);
  const pos=anchor.slice(), velocity=zero.slice(), omega=zero.slice(), quat=[0,0,0,1];
  const angles=q.slice(), sines=q.slice();
  let R=unit, shifts=[zero,zero,zero,zero,zero];
  const world=v=>map(R,v),body=v=>rigid.rotate(R,v);
  const turn=(r,i)=>rigid.turn(r,i%3===2?1:0,angles[i],sines[i]);
  const timeSeries=[], slip=[0,0], normal=[0,0], slipRate=[0,0];
  // Highest loaded corner of each sole. An airborne foot has no reading.
  const groundMm=[null,null];
  let trimDeg=null;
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
    R=rigid.rows(quat);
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
  const system=DeckMassSystem(12),{matrix:M,rhs}=system;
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
    const torque=rigid.torque(v=>map(I,v),w,cross(omega,spin));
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
    let up=R[2],depth=-pos[2]-dot(up,point),grip=1,surface;
    if (terrain) {
      const p=scale(plus(pos,world(point)),1000);
      surface=terrain.contact(...p);
      if (!surface) return;
      up=body(surface.normal);
      depth=surface.depth*.001;
      grip=surface.grip;
    }
    if (depth<=0) return;
    const vel=plus(v,plus(cross(omega,point),relative));
    const vz=dot(up,vel), speed=sub(vel,scale(up,vz));
    const load=Math.max(0,1400*depth-3.5*vz);
    if (!load) return;
    if (surface) surfaces.add(surface.label);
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
      groundMm[b.foot]=Math.max(groundMm[b.foot]??0,surface?.height??0);
      normal[b.foot]+=load;
      slipRate[b.foot]+=vt*load;
    }
  }
  function bound(k,accel) {
    if (k<6) return;
    const i=k-6, predicted=q[i]+dt*(rate[i]+dt*accel);
    if (Math.abs(predicted)>drive.limit)
      return ((Math.sign(predicted)*drive.limit-q[i])/dt-rate[i])/dt;
  }
  let scene;
  const collisionSpec={leg:settings,fixture};
  function collide(v) {
    // The chassis and each foot transmit an impact to the floating base
    // and the corresponding carriage. The foot envelope omits the ankle tilt.
    const pose={position:scale(pos,1000),basis:unit.map(world),shifts:shifts.map(a=>scale(a,1000))};
    const rates=[...v,...omega,...rate];
    const axis=(at,dir,stage)=>{
      const center=sub(body(sub(meters(at),pos)),shifts[stage]);
      locate({center,stage});
      const row=new Float64Array(12),d=body(dir);
      for (let k=0;k<count;k++) row[active[k]]=dot(d,J[active[k]]);
      return DeckContactAxis(system,row,rates,dt);
    };
    scene.step(dt,time,DeckMobileSolids(collisionSpec,pose,axis),()=>system.constrain(bound));
  }
  function step() {
    drive.latch(time,q);
    if (time<unlock) {
      if (scene) scene.step(dt,time,DeckMobileSolids(collisionSpec));
      time+=stepUs;
      return;
    }
    const down=scale(R[2],-gravity), v=body(velocity);
    M.fill(0); rhs.fill(0);
    for (const b of bodies) dynamics(b,down);
    surfaces.clear();
    groundMm.fill(null);
    normal.fill(0); slipRate.fill(0); chassis=0;
    for (const b of footPoints) contact(b,v);
    for (const b of shell) contact(b,v);
    for (let i=0;i<2;i++) if (normal[i]>0) slip[i]+=1000*dt*slipRate[i]/normal[i];
    force=normal[0]+normal[1]+chassis;
    peakForce=Math.max(peakForce,force);
    if (settings.support==='spring') {
      // The walking stand slides freely along world Y. It neither pulls
      // the hips back to the start nor provides any forward thrust.
      const reaction=sub(scale(sub(anchor,pos),110),scale(velocity,6));
      if (slidingSupport) reaction[1]=0;
      const f=body(reaction);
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
    if (system.solve(bound)) stopped=true;
    if (scene) collide(v);
    const accel=[rhs[0],rhs[1],rhs[2]], alpha=[rhs[3],rhs[4],rhs[5]];
    const sample=DeckRobotIMU(imu,omega,alpha,sub(accel,down),rigid);
    // Causal first-order smoothing. The trial time constant is unmeasured.
    for (const key of ['accel','gyro']) for (let i=0;i<3;i++)
      reading[key][i]+=dt/(.008+dt)*(sample[key][i]-reading[key][i]);
    const a=world(accel);
    for (let i=0;i<3;i++) {
      velocity[i]+=dt*a[i]; pos[i]+=dt*velocity[i];
      omega[i]+=dt*alpha[i];
    }
    if (!Number.isFinite(pos[2])) throw Error('Unstable DUO motion.');
    rigid.integrate(quat,omega,dt);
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
        timeSeries.push([time/1000,...drive.command.map(degrees),...q.map(degrees),roll,pitch,...normal,...groundMm,trimDeg]);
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
  // Measure the lowest corner gap in the solved pose, including foot roll,
  // body tilt and the local terrain. Contact spring compression counts as zero.
  function clearance() {
    const gap=[Infinity,Infinity];
    for (const {foot,center,stage,arm,axis} of footPoints) {
      const local=plus(plus(center,shifts[stage]),turn(arm,axis));
      const [x,y,z]=scale(plus(pos,world(local)),1000);
      const height=terrain?terrain.surface(x,y).height:0;
      gap[foot]=Math.min(gap[foot],Math.max(0,z-height));
    }
    return gap;
  }
  function snapshot(withHistory=true) {
    return {robot:true,held:time===null || time<unlock,released:drive.released,
      angle:q.map(degrees),command:drive.command.map(degrees),pulse:drive.pulse.slice(),
      torque:drive.torque.map(n=>n*1000),speed:rate.map(degrees),saturated:drive.saturated,
      position:scale(pos,1000),quaternion:quat.slice(),shifts:shifts.map(v=>scale(v,1000)),
      attitude:attitude(),peakRoll,peakPitch,slip:slip.slice(),normal:normal.slice(),chassis,
      supportN,supportMoment,push,fallen,force,massG,peakForce,peakError,stopped,
      groundMm:groundMm.slice(),clearanceMm:clearance(),trimDeg,...(terrain?{surfaces:[...surfaces]}:{}),
      history:withHistory?timeSeries.slice():undefined};
  }
  kinematics();
  function rangePose(position,dir=[0,-1,0]) {
    return {origin:scale(plus(pos,world(local(position))),1000),dir:world(dir)};
  }
  return {receive:drive.receive,advanceTo,snapshot,rangePose,collisions:c=>{scene=c;},
    start(ms){time=ms*1000; unlock=time+100000;},
    // Report the program's correction alongside contact history. Only the
    // actual pulses received at the servo inputs drive the mechanism.
    reportTrim(deg){trimDeg=deg;},
    release(ms){advanceTo(ms); drive.release(ms);trimDeg=null;},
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
