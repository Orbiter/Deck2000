'use strict';

function DeckDCInput(cfg,value) {
  if (!cfg || !value || typeof value!=='object' || Object.keys(value).length!==1) return false;
  if (Object.hasOwn(value,'steer')) return ['L','F','R','S'].includes(value.steer);
  if (Object.hasOwn(value,'grip')) return Number.isFinite(value.grip) && value.grip>=0 && value.grip<=1.5;
  if (Object.hasOwn(value,'lift')) return typeof value.lift==='boolean';
  return Object.hasOwn(value,'lock') && (value.lock===null || cfg.motors.some(m=>m.key===value.lock));
}

// A bridge is driven by actual transitions on its resolved pins. Integrate
// each piece of the PWM cycle separately, even across a controller sleep.
function DeckDrivetrain(spec,clock,network,meter) {
  const {channels,cfg,rover,inputs,encoders}=spec.dc;
  const hopper=spec.pip && spec.mobile.enabled?DeckHopper(spec.mobile,spec.terrain):null;
  const tau=Math.PI*2,mass=(cfg.mass+spec.dc.knownMass)/1000,half=cfg.track/2000;
  const rectangle=((2*half)**2+(cfg.length/1000)**2)/12;
  const inertia=spec.dc.yawInertia==null?mass*rectangle:cfg.mass/1000*rectangle+spec.dc.yawInertia;
  const wheels=cfg.motors.filter(m=>m.side!=='bench').length;
  const g=spec.terrain?spec.terrain.gravity/100:9.81;
  const ground=mass*g/Math.max(1,wheels);
  const terrain=rover && spec.terrain?DeckTerrain(spec.terrain):null;
  const state={grip:cfg.grip,lift:false,lock:null},rx=[];
  if (spec.dc.steering) state.steer='F';
  const body={x:0,y:0,yaw:0,speed:0,rate:0,distance:0,accel:0};
  let contact,collisions;
  // Resolve the ground plane at the tire patches. The longitudinal
  // component of gravity resists climbing and assists the descent.
  function groundPose(b) {
    const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
    let left=0,right=0,nLeft=0,slope=0,yz=0,yy=0;
    for (const u of units) if (u.arm) {
      const x=-u.arm*1000,y=u.axle;
      const floor=terrain.surface(b.x+c*x-s*y,b.y+s*x+c*y,true);
      const n=floor.normal;
      const grade=(n[1]*c-n[0]*s)/n[2];
      slope+=grade;
      if (x<0) {left+=floor.height;nLeft++;}
      else right+=floor.height;
      yz+=y*floor.height;
      yy+=y*y;
      u.floor=floor;
      u.grade=grade;
    }
    // Fit a plane to the support heights. A single axle has no forward
    // baseline, so only that case needs the local longitudinal tangent.
    left/=nLeft;
    right/=wheels-nLeft;
    b.z=(left+right)/2;
    b.pitch=Math.atan(yy?yz/yy:-slope/wheels);
    b.roll=Math.atan((left-right)/(half*2000));
  }
  const trail=[[0,0]],scope=[],commands=new Map(),pins=new Map();
  const units=channels.map((ch,i)=>{
    const m=cfg.motors[i],J=m.inertia*1e-7,r=m.diameter/2000;
    const arm=!rover?0:m.side==='left'?half:m.side==='right'?-half:0;
    const sign=m.reverse?-1:1;
    const side=cfg.motors.filter(motor=>motor.side===m.side);
    const axle=side.length<2?0:(side.indexOf(m)/(side.length-1)-.5)*cfg.length*.58;
    const bounds=spec.mechanism?.limits?.find(b=>b.id===m.key)?.degrees;
    const stops=bounds?.map(n=>n*sign*Math.PI/180).sort((a,b)=>a-b);
    return {ch,m,J,r,arm,axle,sign,stops,w:0,theta:0,count:0,mode:'Coast',u:0,amps:0,torque:0,
      effort:0,peak:0,slip:0,stalled:0,sumI:0,sumT:0,sumU:0,braking:0,powered:0,
      // Limit contact stiffness for very light wheels on a heavy chassis.
      stiffness:Math.min(35,1200/(r*r/J+wheels*(1/mass+arm*arm/inertia)))};
  });
  if (terrain) groundPose(body);
  const put=(n,v)=>{if ((network.voltage[n]??null)!==v) network.driveNet(n,v,clock.now);};
  const high=k=>k.fixed??!!pins.get(k.pin);
  const phase=[0,2,3,1];
  function encoder(c,next) {
    // All four edges count. The Hall disk is on the motor shaft before
    // the 29.86:1 gearbox. Preserve its fractional phase across reversals.
    if (!Number.isSafeInteger(next) || Math.abs(c.count-next)>128) throw Error('Encoder speed outside simulation limits.');
    while (c.count!==next) {
      c.count+=Math.sign(next-c.count);
      const bits=phase[c.count&3];
      put(spec.gpio[c.ch.encoder[0]],bits&2?3.3:0);
      put(spec.gpio[c.ch.encoder[1]],bits&1?3.3:0);
    }
  }
  for (const pin of encoders) put(spec.gpio[pin],0);
  function bridge(c) {
    const {ch}=c,a=high(ch.a),b=high(ch.b),gate=high(ch.gate);
    for (const k of [ch.a,ch.b]) if (k.buffer!=null) put(k.buffer,high(k)?5:0);
    c.mode=!high(ch.enable)?'Standby':!gate || a && b?'Brake':!a && !b?
      ch.kind==='l9110'?'Standby':'Coast':a?'Forward':'Reverse';
    const l=ch.kind==='l9110';
    const open=!l && ['Standby','Coast'].includes(c.mode);
    const out1=open?null:(l?a:c.mode==='Forward')?ch.v:0;
    const out2=open?null:(l?b:c.mode==='Reverse')?ch.v:0;
    put(ch.out[0],out1);put(ch.out[1],out2);
    c.u=(out1-out2)*ch.polarity/ch.v;
  }
  units.forEach(bridge);
  // A divided IMU sample may be up to 256 ms older than the read. Keep
  // a ring on the fixed 100 µs grid, independent of PWM transition times.
  const history=rover && spec.imus.length?new Array(2600):null;
  const rigid=history && DeckRigid();
  function inertial(sample,us,mount) {
    const index=Math.floor(us/100);
    const slot=history[index%history.length];
    const now=slot?.tick===index?slot:history[(index+history.length-1)%history.length];
    if (!now) return;
    const prev=history[(now.tick+history.length-10)%history.length];
    const dt=(prev?10:now.tick)*.0001;
    const a=(now.speed-(prev?.speed||0))/dt,alpha=(now.rate-(prev?.rate||0))/dt;
    const x=(mount?.origin[0]||0)/1000,y=mount?(mount.origin[1]-cfg.offset)/1000:0;
    const [ax,ay]=rigid.acceleration([now.speed*now.rate,-a,0],[0,0,now.rate],[0,0,alpha],[x,y,0]);
    const basis=mount?.basis||[[1,0,0],[0,1,0],[0,0,1]];
    if (terrain) {
      // The sensor already includes vertical gravity in chassis axes.
      const down=basis.map(axis=>DeckWorldVector(axis,now)[2]);
      basis.forEach((axis,i)=>{sample.accel[i]+=(down[i]*g-axis[2]*g)/9.81;});
    }
    basis.forEach(([u,v,w],i)=>{
      sample.accel[i]+=(ax*u+ay*v)/9.81;
      sample.gyro[i]+=w*now.rate*360/tau;
    });
  }
  let t=0,lastScope=0;
  function advance() {
    const dt=(clock.us-t)/1e6;
    if (dt<=0) return;
    const start=t/1000;
    t=clock.us;
    let force=0,moment=0;
    for (const c of units) {
      const {ch,m,J,r,arm,sign}=c;
      const brake=c.mode==='Brake',ratio=c.w/(m.rpm*tau/60);
      // Quasi-static winding current with speed-dependent back EMF.
      // An open bridge carries no current. Short braking retains back EMF.
      const id='@motor/'+ch.key;
      const applied=c.u*(meter?.ratio(id)??1);
      const current=c.u || brake?m.stall*applied-(m.stall-m.free)*ratio:0;
      // Bridge input power is Vm * u * Iw. Short braking circulates
      // winding current locally. This model never credits returned energy.
      meter?.set(id,start,Math.max(0,c.u*current),c.u?m.stall/ch.v:0);
      const torque=m.torque*(current-m.free*ratio)/m.stall;
      let reaction=0,load=m.load*.001;
      if (arm && !state.lift) {
        const slip=c.w*r*sign-body.speed-arm*body.rate;
        const normal=ground*(c.floor?.normal[2]??1);
        const limit=normal*state.grip*(c.floor?.grip??1);
        const f=Math.max(-limit,Math.min(limit,c.stiffness*slip));
        reaction=f*r*sign;
        const drive=f-normal*(c.grade||0);
        force+=drive;moment+=drive*arm;
        c.slip+=Math.abs(slip)*dt*1000;
        load+=normal*cfg.rolling*r;
      }
      if (hopper) load+=hopper.resistance();
      const w=c.w+dt*(torque*.001-reaction)/J;
      const prev=c.w;
      c.w=state.lock===m.key?0:Math.sign(w)*Math.max(0,Math.abs(w)-load*dt/J);
      // A forward-only cam cannot rewind through its release edge.
      if (hopper && c.w*sign<0) c.w=0;
      c.theta+=(prev+c.w)*dt/2;
      if (c.stops && (c.theta<c.stops[0] || c.theta>c.stops[1])) {
        c.theta=Math.max(c.stops[0],Math.min(c.theta,c.stops[1]));
        c.w=0;
      }
      hopper?.step(c,dt);
      if (ch.encoder.length) encoder(c,Math.trunc(c.theta/tau*12*29.86));
      c.sumI+=Math.abs(current)*dt;c.sumT+=torque*dt;c.sumU+=applied*dt;
      c.peak=Math.max(c.peak,Math.abs(current));
      if (c.u) c.powered+=dt;
      if (brake) c.braking+=dt;
    }
    if (!rover) {
      if (collisions && hopper) hopper.collide(collisions,dt,t);
      return;
    }
    // Planar differential drive with longitudinal tire slip. No lateral
    // translation in the body frame. Positive yaw turns towards +X.
    body.accel=force/mass;
    body.speed+=dt*body.accel;
    body.rate=(body.rate+dt*moment/inertia)/(1+dt*(wheels>2?4:.5));
    if (collisions) {
      const s=Math.sin(body.yaw),c=Math.cos(body.yaw);
      const axis=([x,y],dir)=>{
        const u=s*dir[0]-c*dir[1],a=((x-body.x)*dir[1]-(y-body.y)*dir[0])*.001;
        return {inv:u*u/mass+a*a/inertia,speed:()=>u*body.speed+a*body.rate,
          push(j){body.speed+=u*j/mass;body.rate+=a*j/inertia;}};
      };
      collisions.step(dt,t,DeckMobileSolids(spec,body,axis));
    }
    const yaw=body.yaw+body.rate*dt/2,travel=body.speed*dt*1000;
    const next={x:body.x+Math.sin(yaw)*travel,y:body.y-Math.cos(yaw)*travel,yaw:body.yaw+body.rate*dt};
    if (terrain) groundPose(next);
    if (!contact || contact.move(body,next,t,dt)) {
      Object.assign(body,next);
      body.distance+=Math.abs(travel);
    } else if (terrain) groundPose(body);
  }
  function tick() {
    advance();
    hopper?.record(t);
    if (history) history[t/100%history.length]={tick:t/100,speed:body.speed,rate:body.rate,pitch:body.pitch,roll:body.roll};
    if (t-lastScope>=20000) {
      const dt=(t-lastScope)/1e6;
      for (const c of units) {
        c.amps=c.sumI/dt;c.torque=c.sumT/dt;c.effort=c.sumU/dt;
        c.status=c.powered>0?c.effort<0?'Reverse':'Forward':c.braking>0?'Brake':c.mode;
        c.stalled=Math.abs(c.effort)>.08 && Math.abs(c.w)<.1?c.stalled+dt*1000:0;
        c.sumI=c.sumT=c.sumU=c.powered=c.braking=0;
      }
      scope.push(units.map(c=>[c.w*60/tau,c.amps]));
      if (scope.length>100) scope.shift();
      lastScope=t;
      const [x,y]=trail.at(-1);
      if (Math.hypot(body.x-x,body.y-y)>=2) trail.push([body.x,body.y]);
      if (trail.length>500) trail.shift();
    }
    clock.after(100,tick);
  }
  clock.after(100,tick);
  function edge(pin,value) {
    if (!inputs.includes(pin)) return;
    advance();
    pins.set(pin,value);
    for (const c of units) bridge(c);
  }
  function pwm(pin,hz,duty) {
    if (!inputs.includes(pin) || !Number.isInteger(hz) || hz<50 || hz>2000 ||
        !Number.isFinite(duty) || duty<0 || duty>1) throw Error('Use motor PWM with 50–2000 Hz and a valid duty.');
    const active=commands.get(pin);
    if (active && active.hz===hz && active.duty===duty) return;
    const cmd={hz,duty};
    commands.set(pin,cmd);
    function write(high) {
      put(spec.gpio[pin],high?spec.logic:0);
      edge(pin,high);
    }
    function cycle() {
      if (commands.get(pin)!==cmd) return;
      write(duty>0);
      if (duty===0 || duty===1) return;
      clock.after(1e6*duty/hz,()=>{if (commands.get(pin)===cmd) write(false);});
      clock.after(1e6/hz,cycle);
    }
    cycle();
  }
  function change(input) {
    if (!DeckDCInput(cfg,input)) throw Error('Invalid drivetrain input.');
    if (input.steer) {
      if (!spec.dc.steering) throw Error('This circuit has no steering input.');
      if (rx.length<64) rx.push(input.steer.charCodeAt(0));
    }
    advance();
    Object.assign(state,input);
  }
  function snapshot() {
    return {body:{...body},state:{...state},scope:scope.slice(),trail:trail.slice(),
      motors:units.map(c=>({key:c.m.key,status:c.stalled>=100?'Stalled':c.status||c.mode,
        ...(c.floor?{surface:c.floor.label,grip:c.floor.grip*state.grip}:{}),
        rpm:c.w*60/tau,turns:c.theta/tau,mm:c.ch.def==='motor_n20_m4_55'?c.theta*.7/tau:null,
        effort:c.effort,current:c.amps,peak:c.peak,torque:c.torque,slip:c.slip,
        count:c.ch.encoder.length?c.count:null,stallMs:c.stalled}))};
  }
  function scene(world) {
    collisions=world?.collisions;
    if (spec.mobile?.kind==='rover' && spec.mobile.enabled && world) contact=DeckRoverContact(spec,world);
  }
  return {change,edge,pwm,hopper,body,scene,mobile:()=>hopper?.snapshot()||contact?.snapshot(body),snapshot,inertial,rx,shaft:id=>units.find(u=>u.m.key===id),cancel:pin=>commands.delete(pin)};
}
