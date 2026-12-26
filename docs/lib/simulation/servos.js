'use strict';

// These ranges bound numerical experiments. Defaults are estimates for the
// existing 4.8 V SG90 fixtures. They are not verified part specifications.
const DeckServoSettings=(()=>{
  const fields={
    centerUs:['Neutral (µs)',1300,1700,1500],gain:['Signed µs/°',-20,20,1000/90],
    minDeg:['Lower stop (°)',-90,0,-90],maxDeg:['Upper stop (°)',0,90,90],
    speedDps:['Free speed (°/s)',90,750,460],torqueMNm:['Stall torque (mN·m)',10,3000,110],
    delayMs:['Delay (ms)',0,150,20],deadbandUs:['Deadband (µs)',0,40,3],
    backlashDeg:['Backlash (°)',0,10,.6],friction:['Drag (mN·m)',0,50,0],
    lossPct:['Torque loss (%)',0,90,0],playDeg:['Extra play (°)',0,15,0],
    payloadG:['Tip mass (g)',0,1000,0],armMm:['Arm length (mm)',0,300,30],
    loadMNm:['Applied torque (mN·m)',-500,500,0],rotor:['Drive inertia (g·cm²)',10,1000,60],
    idleMa:['Idle (mA)',0,5000,0],freeMa:['Moving (mA)',0,5000,0],stallMa:['Stalled (mA)',0,5000,0]
  };
  function defaults(id,mode) {
    const values=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f[3]]));
    if (mode==='stride') Object.assign(values,{gain:id.includes('-right-')?-10:10,minDeg:-25,maxDeg:25});
    if (mode==='duo') {
      const fixture=Object.values(DeckLegFixtures).find(f=>f.motors.includes(id));
      if (fixture) Object.assign(values,{gain:fixture.gains[fixture.motors.indexOf(id)],minDeg:-25,maxDeg:25});
    }
    return {id,...values};
  }
  function validate(v) {
    if (!v || typeof v.id!=='string' || Object.keys(v).some(k=>k!=='id' && !Object.hasOwn(fields,k)))
      throw Error('Invalid servo settings.');
    for (const [k,[label,lo,hi]] of Object.entries(fields))
      if (!Number.isFinite(v[k]) || v[k]<lo || v[k]>hi) throw Error(label+' must be between '+lo+' and '+hi+'.');
    if (Math.abs(v.gain)<5) throw Error('Use ±5 to ±20 µs per degree.');
    if (v.minDeg>=v.maxDeg) throw Error('The lower stop must be below the upper stop.');
    if ((v.idleMa || v.freeMa || v.stallMa) && !(v.idleMa<=v.freeMa && v.freeMa>0 && v.freeMa<v.stallMa))
      throw Error('Set idle ≤ moving < stalled current, or leave all three at zero.');
    if (v.payloadG && !v.armMm) throw Error('Enter a nonzero arm length for the tip mass.');
  }
  function configure(plan,options,parts) {
    const r=plan.routing;
    if (!r?.servos?.length || r.leg) return plan;
    try {
      if (plan.mode==='stride' && options.assembly) {
        r.mechanism=DeckMechanism.prepare(options.assembly,parts);
        plan.options.assembly=options.assembly;
      }
      const overrides=options.drives??[];
      if (!Array.isArray(overrides) || new Set(overrides.map(s=>s?.id)).size!==overrides.length)
        throw Error('Duplicate or invalid servo settings.');
      overrides.forEach(validate);
      r.drives=r.servos.map(({id,rds})=>overrides.find(s=>s.id===id)||
        {...defaults(id,plan.mode),...(rds?{torqueMNm:2108,speedDps:300,rotor:300}:{})});
      if (r.pip) for (const [i,id] of r.pip.axes.entries()) {
        const d=r.drives.find(d=>d.id===id);
        if (!overrides.includes(d)) Object.assign(d,{gain:10,minDeg:[-25,-12,0][i],maxDeg:[25,12,14][i]});
      }
      plan.options.drives=r.drives;
      plan.options.driveVersion=1;
      plan.support.accuracy=r.servos.some(s=>s.rds)?'Estimated 180° RDS3218 dynamics · 5 V trial':'Estimated SG90 dynamics · 4.8 V reference';
      return plan;
    } catch (e) {return {mode:plan.mode,support:{...plan.support,connectivity:'Blocked'},problem:e.message};}
  }
  return {fields,defaults,validate,configure};
})();

// This same pulse receiver and torque law drive a free shaft, the joint
// tree, and the constrained DUO solvers. Radians, seconds and N·m internally.
function DeckActuator(cfg) {
  const rad=Math.PI/180,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const lo=cfg.minDeg*rad,hi=cfg.maxDeg*rad;
  const ratedSpeed=cfg.speedDps*rad;
  const ratedStall=cfg.torqueMNm*.001*(1-(cfg.lossPct||0)/100);
  let speed=ratedSpeed,stall=ratedStall;
  const half=(cfg.backlashDeg+(cfg.playDeg||0))*rad/2;
  const queue=[];
  let pulse=null,command=null,goal=null,clipped=false,expires=Infinity;
  function receive(width,us) {
    if (!Number.isFinite(width) || width<500 || width>2500) return;
    if (us>=expires) release();
    expires=cfg.explicitRelease?Infinity:us+60000;
    // Keep a bounded backlog even for rapidly toggled software GPIO.
    if (queue.length>=512) throw Error('Too many queued servo pulses.');
    queue.push({width,at:us+cfg.delayMs*1000});
  }
  function release() {
    queue.length=0;
    pulse=command=goal=null;
    clipped=false;
    expires=Infinity;
  }
  function latch(us,angle,supply=1) {
    speed=ratedSpeed*supply;
    stall=ratedStall*supply;
    if (us>=expires) release();
    while (queue.length && queue[0].at<=us) {
      const {width}=queue.shift();
      if (pulse!==null && Math.abs(width-pulse)<=cfg.deadbandUs) continue;
      pulse=width;
      const request=(width-cfg.centerUs)/cfg.gain*rad;
      command=clamp(request,lo,hi);
      clipped=Math.abs(command-request)>1e-10;
      // The output follows the nearest engaged tooth after a reversal.
      goal=clamp(goal??angle,command-half,command+half);
    }
  }
  function effort(angle,rate,damping) {
    actuator.saturated=false;
    actuator.slope=0;
    if (goal===null) return 0;
    const demand=.85*(goal-angle)-damping*rate;
    const fraction=clamp(rate/speed,-1,1);
    const torque=clamp(demand,-stall*(1+Math.min(0,fraction)),stall*(1-Math.max(0,fraction)));
    actuator.saturated=torque!==demand;
    actuator.slope=actuator.saturated?(Math.abs(rate)<speed && demand*rate>=0?stall/speed:0):damping;
    return torque;
  }
  const actuator={receive,latch,release,effort,get speed(){return speed;},get stall(){return stall;},lo,hi,saturated:false,slope:0,
    get command(){return command;},get pulse(){return pulse;},get goal(){return goal;},
    get clipped(){return clipped;},get waiting(){return !!queue.length;}};
  return actuator;
}

// Integrate on a fixed grid independent of worker messages and rendering.
// Each channel has one generalized coordinate, even with no attached model.
function DeckServoSystem(spec,inputs,stepUs=500,dc,meter) {
  if (!Number.isInteger(stepUs) || stepUs<50 || stepUs>500 || 1000%stepUs) throw Error('Invalid servo time step.');
  const rad=Math.PI/180,dt=stepUs/1e6,n=inputs.length;
  // A fixed assembly can still carry a tilted sensor with no actuators.
  const drives=spec.drives||[];
  if (drives.length!==n) throw Error('Missing shaft calibration.');
  function actuator(cfg) {
    const limits=spec.mechanism?.limits?.find(l=>l.id===cfg.id)?.degrees;
    return DeckActuator(limits?{...cfg,minDeg:Math.max(limits[0],cfg.minDeg),
      maxDeg:Math.min(limits[1],cfg.maxDeg)}:cfg);
  }
  const channels=drives.map(cfg=>({
    cfg,motor:actuator(cfg),seen:false,peak:0,stallMs:0,blockedMs:0,turns:0,work:0,
    direction:0,reversals:0,current:null,status:'Waiting',torque:0,gravity:0,limited:false,trace:[]
  }));
  const g=spec.terrain && spec.mode!=='duo'?spec.terrain.gravity/100:9.81;
  const tree=spec.mechanism?DeckKinematics(spec.mechanism,inputs,dc,g):null;
  const floor=spec.mobile?.kind==='stride' && spec.mobile.enabled?DeckStrideFloor(spec.mobile,spec.terrain):null;
  const zeros=()=>Array(n).fill(0);
  const q=zeros(),v=zeros(),acc=zeros(),M=Array.from({length:n},zeros),rhs=zeros();
  const gravity=zeros(),efforts=zeros();
  let time=0;
  // A positive definite mass matrix with implicit motor damping. Solve for
  // delta velocity. Lock any coordinate which would cross a hard stop, then
  // re-solve so that its reaction is also felt by its parent.
  const factors=Array.from({length:n},zeros),delta=zeros(),fixed=zeros();
  function solve() {
    fixed.fill(false);
    for (let attempt=0;attempt<=n;attempt++) {
      for (let i=0;i<n;i++) {
        if (fixed[i]) continue;
        const row=factors[i];
        let b=rhs[i]*dt;
        for (let k=0;k<n;k++) if (fixed[k]) b-=M[i][k]*delta[k];
        for (let j=0;j<=i;j++) if (!fixed[j]) {
          let value=M[i][j];
          for (let k=0;k<j;k++) if (!fixed[k]) value-=row[k]*factors[j][k];
          if (j===i) {
            if (!(value>0 && Number.isFinite(value))) throw Error('Invalid servo inertia.');
            row[j]=Math.sqrt(value);
          } else {
            row[j]=value/factors[j][j];
            b-=row[j]*delta[j];
          }
        }
        delta[i]=b/row[i];
      }
      for (let i=n-1;i>=0;i--) if (!fixed[i]) {
        for (let j=i+1;j<n;j++) if (!fixed[j]) delta[i]-=factors[j][i]*delta[j];
        delta[i]/=factors[i][i];
      }
      let hit=false;
      for (let i=0;i<n;i++) if (!fixed[i]) {
        const {motor,seen}=channels[i];
        const target=q[i]+(v[i]+delta[i])*dt;
        const bounded=seen?Math.max(motor.lo,Math.min(motor.hi,target)):0;
        if (target!==bounded) {
          fixed[i]=hit=true;
          delta[i]=(bounded-q[i])/dt-v[i];
        }
      }
      if (!hit) break;
    }
  }
  function step() {
    for (const row of M) row.fill(0);
    rhs.fill(0);
    gravity.fill(0);
    tree?.load(q,v,M,rhs,gravity);
    floor?.step(q,v,rhs,dt);
    for (const [i,c] of channels.entries()) {
      const {motor,cfg}=c;
      const supply=meter?.ratio(cfg.id)??1;
      motor.latch(time,q[i],supply);
      if (motor.command!==null) c.seen=true;
      const mass=cfg.payloadG*.001,arm=cfg.armMm*.001;
      const weight=-g*mass*arm*Math.cos(q[i]);
      gravity[i]+=weight;
      const torque=efforts[i]=motor.effort(q[i],v[i],.004);
      const slip=Math.tanh(v[i]/.15),drag=cfg.friction*.001;
      rhs[i]+=torque+weight+cfg.loadMNm*.001-.00055*v[i]-drag*slip;
      M[i][i]+=cfg.rotor*1e-7+mass*arm*arm+dt*(motor.slope+.00055+drag*(1-slip*slip)/.15);
    }
    solve();
    for (const [i,c] of channels.entries()) {
      const {motor,cfg}=c;
      acc[i]=delta[i]/dt;
      v[i]+=delta[i];
      if (!Number.isFinite(v[i]) || Math.abs(v[i])>1000) throw Error('Unstable servo motion. Check the applied load and inertia.');
      q[i]=Math.max(motor.lo,Math.min(motor.hi,q[i]+v[i]*dt));
      const torque=c.torque=efforts[i];
      c.gravity=gravity[i];
      c.peak=Math.max(c.peak,Math.abs(torque));
      c.limited=motor.saturated;
      c.turns+=Math.abs(v[i])*dt/(2*Math.PI);
      c.work+=Math.max(0,torque*v[i])*dt;
      if (Math.abs(v[i])>rad) {
        const dir=Math.sign(v[i]);
        if (c.direction && dir!==c.direction) c.reversals++;
        c.direction=dir;
      }
      const blocked=Math.abs(torque)>=.95*motor.stall && Math.abs(v[i])<5*rad;
      c.blockedMs=blocked?c.blockedMs+stepUs/1000:0;
      if (blocked) c.stallMs+=stepUs/1000;
      c.status=motor.command===null?(motor.waiting?'Delay':c.seen?'Released':'Waiting'):
        c.blockedMs>=100?'Stalled':fixed[i]?'At stop':motor.clipped?'Clipped':motor.saturated?'Torque limit':
        Math.abs(v[i])>rad?'Moving':'Holding';
      meter?.servo(cfg.id,(time+stepUs)/1000,motor,torque,v[i]);
      c.current=cfg.stallMa && motor.command!==null?cfg.idleMa+(meter?.ratio(cfg.id)??1)*(
        (cfg.stallMa-cfg.idleMa)*Math.abs(torque)/motor.stall+
        (cfg.freeMa-cfg.idleMa)*Math.min(Math.abs(v[i])/motor.speed,1-Math.abs(torque)/motor.stall)):null;
      if ((time+stepUs)%10000===0) {
        c.trace.push([motor.command===null?null:motor.command/rad,q[i]/rad,torque*1000]);
        if (c.trace.length>150) c.trace.shift();
      }
    }
    dc?.hopper?.joints(q);
    time+=stepUs;
    tree?.remember(time,q,v,acc);
  }
  function advanceTo(us) {
    if (!n) return;
    while (time+stepUs<=us) step();
  }
  function receive(i,width,us) {
    advanceTo(us);
    channels[i].motor.receive(width,us);
  }
  function release(i,us) {
    advanceTo(us);
    const c=channels[i];
    c.motor.release();
    meter?.servo(c.cfg.id,us/1000);
    c.torque=c.blockedMs=0;
    c.limited=false;
    c.current=null;
    c.status='Released';
  }
  function snapshot() {
    return {mobile:floor?.snapshot(),mechanism:tree?.snapshot(q,v),servos:inputs.map((input,i)=>{
      const c=channels[i],m=c.motor;
      return {...input,angle:q[i]/rad,target:m.command===null?null:m.command/rad,
        speed:v[i]/rad,torque:c.torque*1000,gravity:c.gravity*1000,peakTorque:c.peak*1000,
        current:c.current,status:c.status,limited:c.limited,clipped:m.clipped,
        turns:c.turns,reversals:c.reversals,work:c.work,stallMs:c.stallMs,trace:c.trace.slice()};
    })};
  }
  return {advanceTo,receive,release,snapshot,mount(id,us,source) {
    advanceTo(us);
    const i=source?inputs.findIndex(p=>p.id===source):-1;
    return i<0?tree?.mount(id,q,v):{angle:q[i]/rad};
  },sample(id,us,rates) {
    advanceTo(us);
    return tree?.sample(id,us,rates);
  }};
}
