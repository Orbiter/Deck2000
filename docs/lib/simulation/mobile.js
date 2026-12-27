'use strict';

// PIP's display has its own USB source adapter and runs independently.
// Resolve the branching harness on the actual breadboard, including each
// fuse. Never turn a USB socket, open wire or ground clip into a supply.
function DeckPipHarness({find,check,host,lib,resolved,rail,rails,external}) {
  const {parts,net,nets,occupied}=resolved;
  const one=k=>{
    check(find(k).length===1,'Check the PIP '+k+' connection.');
    return find(k)[0];
  };
  const buck=one('buck'),adapter=one('adapter'),display=one('cyd'),bridge=one('drv');
  const imu=one('imu'),range=one('range'),motor=one('motor');
  const servos=find('servo'),fuses=find('fuse'),feeds=find('dc');
  const wiring=new Set(['pico','buck','adapter','cyd','drv','imu','range','motor','servo','fuse','dc']);
  check([...wiring,'clips'].flatMap(find).length===parts.length && host===one('pico') && !find('usb').length && motor.definition==='motor_n20' &&
    servos.length===3 && feeds.length===2 && fuses.length===5,'Use the PIP drive, independent face and two protected supply paths.');
  const at=(p,k)=>p.id+'/'+k;
  const clips=new Set(find('clips').map(p=>p.id));
  const noOther=(n,list)=>nets[n].every(t=>clips.has(t.split('/')[0]) || list.includes(t));
  const g=net(host,8);
  check(rails[g]===0 && [[buck,3],[buck,4],[adapter,'IN−'],[bridge,7],[bridge,8],[bridge,9],
    [range,2],[imu,2],[imu,7],...servos.map(p=>[p,'GND']),...feeds.map(p=>[p,'−'])].every(([p,k])=>net(p,k)===g),
    'Check the PIP common return, AD0 and both unused bridge inputs.');
  check(resolved.cables.length===1 && resolved.cabled(adapter,'usb',display,'usb') &&
    ![1,4,5,6].some(k=>occupied.has(net(bridge,k))) && !occupied.has(net(buck,1)) &&
    Object.keys(lib.definitions[display.definition].contacts).every(k=>k==='usb' || !occupied.has(net(display,k))),
    'Leave EN, unused bridge outputs and face data pins open. Cable the independent USB adapter to the face only.');
  const supply=feeds.find(p=>net(p,'+')===net(servos[0],'+')),bench=feeds.find(p=>p!==supply);
  check(supply?.parameters?.voltageV===4.8 && servos.every(p=>net(p,'+')===net(supply,'+')) &&
    noOther(net(supply,'+'),[at(supply,'+'),...servos.map(p=>at(p,'+'))]),'Check the independent 4.8 V servo rail.');
  const vin=bench.parameters?.voltageV??9;
  check(Number.isFinite(vin) && vin>=7 && vin<=12,'This simulation accepts a 7–12 V virtual bench input.');
  const input=net(bench,'+'),output=net(buck,5);
  const paths=[[bench,'+',buck,2],[buck,5,host,39],[buck,5,imu,1],[buck,5,bridge,10],[buck,5,adapter,'IN+']];
  const ends=new Set([input,output,net(supply,'+')]);
  const upstream=[at(buck,5)];
  for (const [from,a,to,b] of paths) {
    const n=net(from,a),m=net(to,b);
    const f=fuses.find(p=>net(p,1)===n && net(p,2)===m);
    check(f && !ends.has(m) && noOther(m,[at(f,2),at(to,b)]),'Check the separate fuse path to '+to.id+'.');
    ends.add(m);
    if (from===bench) check(noOther(input,[at(bench,'+'),at(f,1)]),'Isolate the bench input.');
    else upstream.push(at(f,1));
  }
  check(noOther(output,upstream) && [...ends].every(n=>!(n in rails)) &&
    net(range,1)===net(host,36) && noOther(net(host,36),[at(host,36),at(range,1)]),'Separate each PIP power branch and the range sensor supply.');
  for (const n of ends) {
    rail(n,n===input || n===net(buck,2)?vin:n===net(supply,'+')?4.8:5);
    external.add(n);
  }
  const axes=DeckRobotConfigs.axes.map(({driver:id})=>servos.find(p=>(p.modelInstance||p.id)===id)?.id);
  check(axes.every(Boolean),'Assign all three PIP servos.');
  return {input,output,axes,display:display.id,imu:imu.id,range:range.id,motor:motor.id};
}

// A virtual controller exercise. All motion is caused by outputs, with no
// privileged access to the cam angle or the physics state.
function DeckPipProgram(r) {
  const {sda,scl,port}=r.i2c,channel=r.dc.channels[0];
  const [pan,nod,jaw]=r.pip.axes.map(id=>r.servos.find(s=>s.id===id).pin);
  return [
    '# PIP simulation only. Timed control cannot index the cam.',
    'from machine import Pin, PWM, I2C','from time import sleep_ms',
    'NOD = '+r.control.values.nod,'STOP_MM = 200','DRIVE_MS = '+r.control.values.duration,'',
    'def run():',
    '    bus = I2C('+port+', sda=Pin('+sda+'), scl=Pin('+scl+'), freq=100000)',
    '    drive = Pin('+channel.a.pin+', Pin.OUT)','    brake = Pin('+channel.b.pin+', Pin.OUT)',
    '    drive.value(0)','    brake.value(0)',
    '    pan = PWM(Pin('+pan+'), freq=50, duty_ns=1500000)',
    '    nod = PWM(Pin('+nod+'), freq=50, duty_ns=1500000 + NOD * 10000)',
    '    beak = PWM(Pin('+jaw+'), freq=50, duty_ns=1500000)',
    '    bus.writeto_mem(0x68, 0x6b, bytes([0]))',
    '    bus.writeto_mem(0x29, 0, bytes([2]))',
    '    sleep_ms(400)',
    '    elapsed = 0',
    '    while elapsed < DRIVE_MS:',
    '        data = bus.readfrom_mem(0x29, 30, 2)',
    '        mm = 256 * data[0] + data[1]',
    '        accel = bus.readfrom_mem(0x68, 0x3b, 6)',
    '        z = accel[4] * 256 + accel[5]',
    '        if mm == 65535 or mm < STOP_MM:',
    '            print("Range stop", mm)','            break',
    '        drive.value(1)',
    '        beak.duty_ns(1620000 if z < 5000 else 1500000)',
    '        if elapsed % 100 == 0:',
    '            print("Range mm", mm, "Accel Z", z)',
    '        sleep_ms(20)','        elapsed += 20',
    '    if elapsed:', '        brake.value(1)','        sleep_ms(200)',
    '    drive.value(0)','    brake.value(0)',
    '    nod.duty_ns(1500000)','    beak.duty_ns(1500000)',
    '    print("Drive off")','    while True:','        sleep_ms(100)',''
  ].join('\n');
}

// Contact settings are part of the immutable run inputs. An assembly can
// also run on a support (joints and sensors active, base fixed).
function DeckMobileFields(kind) {
  const extra=['Unlisted mass (g)',0,1000,60];
  if (kind==='stride') return {extra,grip:['Foot friction',0,1.5,.75],
    stiffness:['Floor stiffness per toe (N/mm)',.2,4,1.4]};
  if (kind==='pip') return {extra,head:['Extra head mass (g)',0,300,25],
    rate:['Spring rate each (N/mm)',.1,3,1.4],preload:['Preload each (N)',0,8,2],
    friction:['Cam friction',0,.3,.06],efficiency:['Release efficiency',0,1,.7]};
  return {};
}
function DeckMobileDefaults(kind,enabled) {
  const values=Object.fromEntries(Object.entries(DeckMobileFields(kind)).map(([k,f])=>[k,f[3]]));
  return {kind,enabled,...values};
}
function DeckMobileValid(o) {
  if (!o || !['pip','stride','rover'].includes(o.kind) || typeof o.enabled!=='boolean') return false;
  const fields=DeckMobileFields(o.kind);
  return Object.keys(o).length===2+Object.keys(fields).length &&
    Object.entries(fields).every(([k,[,lo,hi]])=>Number.isFinite(o[k]) && o[k]>=lo && o[k]<=hi);
}
function DeckMobilePlan(plan,options) {
  const r=plan.routing;
  if (!r || plan.problem) return plan;
  const assembly=options.assembly;
  const kind=DeckRobotConfigs.mobile(plan,assembly);
  if (!kind) return plan;
  try {
    const cfg=options.mobile??DeckMobileDefaults(kind,kind==='pip' || kind==='rover' && !!r.terrain);
    if (!DeckMobileValid(cfg) || cfg.kind!==kind) throw Error('Invalid robot conditions. Reset robot settings.');
    const {bodies,bindings,joints}=r.mechanism||{bodies:[],bindings:[],joints:[]};
    const sum=list=>DeckPhysical.summary(list).grams;
    const total=sum(bodies);
    const mobile={...cfg,grams:total+(cfg.extra||0)+(cfg.head||0)};
    const servo=body=>{
      const device=bindings.find(b=>b.body===body)?.device;
      return r.servos.findIndex(p=>p.id===device);
    };
    const joint=(child,driver,axis,parent)=>{
      const j=joints.find(l=>l.child===child);
      if (j?.kind!=='revolute' || j.axis!==axis || j.driver!==driver || j.parent!==parent || j.travel!==90)
        throw Error('Restore the '+child+' hinge or turn off floor simulation.');
      return j.pivot;
    };
    if (kind==='stride' && cfg.enabled) {
      mobile.legs=DeckRobotConfigs.stride.legs.map(name=>{
        const hip=name+'-hip',knee=name+'-knee',link=name+'-link';
        const i=servo(hip),j=servo(knee);
        const h=joint(link,hip,'X',hip),k=joint(name+'-lever',knee,'X',knee);
        if (i<0 || j<0 || !joints.some(l=>l.child===knee && l.parent===link && l.kind==='fixed') ||
          Math.abs(Math.hypot(k[1]-h[1],k[2]-h[2])-45.2)>.1 ||
          Math.abs(h[2]-80)>.1 || Math.abs(Math.abs(h[1])-25)>.1)
          throw Error('Check STRIDE servo bindings and link lengths or use the fixed support.');
        return {name,i,j,h,k,x:Math.sign(k[0])*60,end:Math.sign(h[1])};
      });
      if (mobile.grams<100 || mobile.grams>1500) throw Error('Use 100–1500 g for this STRIDE floor model.');
    }
    if (kind==='pip') {
      if (r.dc.cfg.motors[0].side!=='bench') throw Error('The PIP shaft drives the cam. Reset the drivetrain settings.');
      mobile.axes=r.pip.axes.map(id=>r.servos.findIndex(s=>s.id===id));
      const head=sum(bodies.filter(b=>/^(head|beak)-/.test(b.owner||b.id)));
      mobile.headGrams=(head||180)+cfg.head;
      if (!bodies.length) mobile.grams+=400;
      if (cfg.enabled) {
        if (mobile.grams<=mobile.headGrams || mobile.grams<250 || mobile.grams>2500)
          throw Error('Check PIP body and head mass. Use 250–2500 g total.');
        if (bodies.length) {
          if (assembly.source!==DeckRobotConfigs.pip.source || DeckRobotConfigs.axes.some(({driver},i)=>servo(driver)!==mobile.axes[i]) ||
              !bindings.some(b=>b.body==='drive' && b.device===r.pip.motor) ||
              !bindings.some(b=>b.body==='range' && b.device===r.pip.range) ||
              !bindings.some(b=>b.body==='imu' && b.device===r.pip.imu))
            throw Error('Restore the PIP assembly and actuator and sensor assignments or remove spring loading.');
          for (const {child,driver,axis} of DeckRobotConfigs.pip.hinges) joint(child,driver,axis,driver);
        }
      }
    }
    if (kind==='rover') {
      mobile.grams=r.dc.knownMass+r.dc.cfg.mass;
      if (cfg.enabled && !r.environment)
        throw Error('Restore the range scene or turn off solid obstacles in Robot settings.');
    }
    r.mobile=mobile;
    // A pre-contact STRIDE or RAT copy can still replay its supported run.
    if (options.mobile || cfg.enabled) {
      plan.options.mobile=cfg;
      plan.options.mobileVersion=1;
    }
    if (cfg.enabled) plan.support.accuracy={pip:'Estimated cam, spring release and flight',
      stride:'Estimated four-toe contact and chassis dynamics',rover:'Planar tire forces and solid obstacles'}[kind];
    return plan;
  } catch(e) {
    return {mode:plan.mode,support:plan.support,problem:e.message,mobileReset:DeckMobileDefaults(kind,false)};
  }
}

// PIP. The gear shaft supplies the spring work. One cam revolution can
// release at most once. Shaft angle is never inferred from elapsed time.
function DeckHopper(cfg,terrainData) {
  const terrain=terrainData?DeckTerrain(terrainData):null;
  // Retain the MPU sample interval even when a sketch reads slowly.
  const history=new Array(2600);
  const rad=Math.PI/180,tau=2*Math.PI,g=terrain?terrainData.gravity*10:9810,mass=cfg.grams*.001;
  const fraction=cfg.headGrams/cfg.grams;
  // Upper envelope of the one-degree cam profile in tools/chick.py,
  // interpolated between stations. Spring work is in N mm (mJ).
  const lift=Array.from({length:361},(_,a)=>{
    let h=0;
    for (let b=Math.max(38,a);b<=Math.min(a+42,360);b++) {
      const t=(b-38)/322,r=6+11*t*(1+.7*(1-t));
      h=Math.max(h,r*Math.cos((b-a)*rad)-6);
    }
    return h;
  });
  const state={kind:'pip',distance:0,velocity:0,lean:0,rate:0,flight:0,peak:0,hops:0,cycles:0,
    lift:0,load:0,work:0,phase:3.5,status:'At rest',pan:0,nod:0,jaw:0,accel:1};
  const s=state;
  let base=0;
  if (terrain) {
    const floor=terrain.surface(0,0);
    s.flight=base=floor.height;
    s.surface=floor.label;
  }
  let time=0,release=-1,air=-1,launch=0,lastImpact=-1,wind=0;
  function joints(q) {
    [s.pan,s.nod,s.jaw]=cfg.axes.map(i=>q[i]);
  }
  function resistance() {
    const i=Math.floor(s.phase);
    const force=2*(cfg.preload+cfg.rate*wind);
    const slope=(lift[i+1]-lift[i])/rad;
    s.load=wind>0 && release<0?force*(Math.max(0,slope)+cfg.friction*(6+wind)):0;
    return s.load*.001;
  }
  function step(shaft,dt) {
    time+=dt;
    const angle=Math.max(0,shaft.theta*shaft.sign/tau*360+3.5);
    const turns=Math.floor(angle/360);
    s.phase=angle-turns*360;
    const i=Math.floor(s.phase);
    wind=lift[i]+(lift[i+1]-lift[i])*(s.phase-i);
    if (turns>s.cycles) {
      s.cycles=turns;
      if (air<0 && release<0) release=time;
    }
    s.lift=wind;
    if (release>=0) s.lift=Math.max(wind,11*Math.cos(Math.min(1,(time-release)/.024)*Math.PI/2));
    s.work=s.lift*(2*cfg.preload+cfg.rate*s.lift);
    if (air<0) {
      const x=fraction*((2+28*Math.cos(s.nod)+42*Math.sin(s.nod))*Math.cos(s.pan)-30);
      const z=106+fraction*(42*(Math.cos(s.nod)-1)-28*Math.sin(s.nod));
      const target=Math.max(-13*rad,Math.min(13*rad,Math.atan2(x,112-z+.90*s.lift)));
      s.rate+=dt*(625*(target-s.lean)-50*s.rate);
      s.lean+=dt*s.rate;
    }
    if (release>=0 && time-release>=.024) {
      release=-1;
      const available=cfg.efficiency*11*(2*cfg.preload+11*cfg.rate)-mass*g*.001*9.9*Math.cos(s.lean);
      if (available>0) {
        const speed=Math.sqrt(2000*available/mass);
        s.velocity=speed*Math.sin(s.lean);
        launch=speed*Math.cos(s.lean);
        s.hops++;air=time;s.rate=0;
      }
    }
    if (air>=0) {
      const t=time-air;
      s.flight=base+launch*t-g*t*t/2+.90*s.lift*Math.cos(s.lean);
      const next=s.distance+s.velocity*dt;
      if (terrain && terrain.overlap(0,-next,1,0,35,32,s.flight).value>0) s.velocity=0;
      else s.distance=next;
      const floor=terrain?.surface(0,-s.distance);
      s.peak=Math.max(s.peak,s.flight-base);
      if (s.flight<=(floor?.height||0) && t>0) {
        s.flight=base=floor?.height||0;
        if (terrain) s.surface=floor.label;
        s.velocity=0;air=-1;lastImpact=time;
      }
    }
    s.accel=air>=0?0:release>=0?1+Math.PI**2*9.9/(4*g*.024**2)*Math.cos((time-release)/.024*Math.PI/2):
      lastImpact>=0 && time-lastImpact<.012?1+launch/(g*.012):1;
    if (terrain) s.accel*=g/9810;
    s.status=air>=0?'Airborne':release>=0?'Spring release':Math.abs(shaft.w)<.01?'At rest':'Winding';
  }
  function mount(p) {
    const c=Math.cos(s.lean),a=Math.sin(s.lean);
    const rot=([x,y,z])=>[x,y*c-z*a,y*a+z*c];
    const [x,y,z]=p.origin;
    const origin=rot([x,y+6.5,z-s.lift-112]);
    origin[1]-=6.5+112*s.lean+s.distance;
    origin[2]+=112+s.flight;
    return {...p,origin,basis:p.basis.map(rot),dir:rot(p.dir)};
  }
  // The GY-521 sits on the chassis, rotated 180° about Z.
  function record(us) {
    const tick=us/100;
    history[tick%history.length]={tick,rate:s.rate,accel:s.accel,lean:s.lean};
  }
  record(0);
  function imu(rates,us) {
    const tick=Math.floor(us/100);
    const slot=history[tick%history.length];
    const sample=slot?.tick===tick?slot:history[(tick+history.length-1)%history.length];
    return {gyro:[rates[0]-sample.rate/rad,rates[1],rates[2]],
      accel:[0,-sample.accel*Math.sin(sample.lean),sample.accel*Math.cos(sample.lean)]};
  }
  function collide(scene,dt,us) {
    // The hop model constrains X and prescribes the ballistic arc. Only
    // airborne forward momentum is free to change on impact.
    const up=air<0?0:(launch-g*(time-air))*.001;
    const axis=(at,d)=>({inv:air<0?0:d[1]**2/mass,
      speed:()=>d[2]*up-d[1]*s.velocity*.001,
      push(j){if (air>=0) s.velocity-=1000*j*d[1]/mass;}});
    scene.step(dt,us,DeckMobileSolids({mobile:cfg},s,axis));
  }
  return {joints,resistance,step,mount,record,imu,collide,snapshot:()=>({...s})};
}

// STRIDE: a floating chassis with compliant unilateral toe contacts.
// Coordinates are SI, X to the right, Y rearward. Small tilt about X/Y
// and full yaw. Reaction forces act on the body AND on both leg motors.
function DeckStrideFloor(cfg,terrainData) {
  const terrain=terrainData?DeckTerrain(terrainData):null;
  const mass=cfg.grams*.001,g=terrain?terrainData.gravity/100:9.81,stiffness=cfg.stiffness*1000;
  const ix=mass*.00145,iy=mass*.00165,iz=mass*.0023;
  const legs=cfg.legs.map(l=>({...l,tx:0,ty:0,normal:0,slip:0}));
  let x=0,y=0,z=0,vx=0,vy=0,vz=0,a=0,b=0,yaw=0,wa=0,wb=0,w=0;
  let elapsed=0,travel=0,failed=false;
  function step(q,v,rhs,dt) {
    elapsed+=dt;
    // Support while the first eight pulses arrive and latch.
    if (elapsed<.08 || failed) return;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    let Fx=0,Fy=0,Fz=0,Mx=0,My=0,Mz=0;
    for (const l of legs) {
      const {h,k,i,j,end}=l;
      const hip=q[i],lower=hip+q[j];
      const sy=(p,r,t)=>(p*Math.cos(t)-r*Math.sin(t))*.001;
      const sz=(p,r,t)=>(p*Math.sin(t)+r*Math.cos(t))*.001;
      const uy=sy(k[1]-h[1],k[2]-h[2],hip),uz=sz(k[1]-h[1],k[2]-h[2],hip);
      const ly=sy(end*32-k[1],6-k[2],lower),lz=sz(end*32-k[1],6-k[2],lower);
      const X=l.x*.001,Y=h[1]*.001+uy+ly,Z=uz+lz;
      const dy=-uz*v[i]-lz*(v[i]+v[j]),dz=uy*v[i]+ly*(v[i]+v[j]);
      const rx=X+b*Z,ry=Y-a*Z;
      let gap=.074+z+Z+a*Y-b*X;
      const vertical=vz+dz+wa*Y+a*dy-wb*X;
      let ux=c*vx+s*vy+wb*Z+b*dz-w*ry;
      let uy0=-s*vx+c*vy+dy-wa*Z-a*dz+w*rx;
      let nx=0,ny=0,nz=1,grip=1;
      if (terrain) {
        const Xw=1000*(x+c*rx-s*ry),Yw=1000*(y+s*rx+c*ry);
        const surface=terrain.contact(Xw,Yw,gap*1000);
        l.surface=surface?.label;
        if (surface) {
          gap=-surface.depth*.001;
          const [u,v,w]=surface.normal;
          nx=c*u+s*v;ny=c*v-s*u;nz=w;
          grip=surface.grip;
        } else gap-=terrain.surface(Xw,Yw).height*.001;
      }
      const closing=vertical*nz+ux*nx+uy0*ny;
      l.gap=gap*1000;
      const normal=l.normal=gap<0?Math.max(0,-stiffness*gap-4*closing):0;
      if (!normal) {l.tx=l.ty=0;continue;}
      // Tangential tread deformation sticks up to the friction circle.
      ux-=nx*closing;uy0-=ny*closing;
      l.tx+=ux*dt;l.ty+=uy0*dt;
      const limit=cfg.grip*grip*normal,kt=320;
      const length=Math.hypot(l.tx,l.ty);
      if (length*kt>limit) {
        const scale=limit/(length*kt);
        l.slip+=length*(1-scale);
        l.tx*=scale;l.ty*=scale;
      }
      const fx=-kt*l.tx-2*ux,fy=-kt*l.ty-2*uy0;
      const scale=Math.min(1,limit/Math.max(1e-10,Math.hypot(fx,fy)));
      const along=scale*(fx*nx+fy*ny);
      const tx=fx*scale+nx*(normal-along),ty=fy*scale+ny*(normal-along),tz=nz*(normal-along);
      Fx+=c*tx-s*ty;Fy+=s*tx+c*ty;Fz+=tz;
      Mx+=ry*tz-Z*ty;My+=Z*tx-rx*tz;Mz+=rx*ty-ry*tx;
      const verticalForce=tz+b*tx-a*ty,across=ty+a*tz;
      rhs[i]+=verticalForce*(uy+ly)-across*(uz+lz);
      rhs[j]+=verticalForce*ly-across*lz;
    }
    vx+=dt*Fx/mass;vy+=dt*Fy/mass;vz+=dt*(Fz/mass-g);
    wa=(wa+dt*Mx/ix)/(1+dt*9);wb=(wb+dt*My/iy)/(1+dt*9);
    w=(w+dt*Mz/iz)/(1+dt*1.5);
    x+=dt*vx;y+=dt*vy;z+=dt*vz;
    travel+=Math.hypot(vx,vy)*dt;
    a+=dt*wa;b+=dt*wb;yaw+=dt*w;
    if (![x,y,z,a,b,yaw].every(Number.isFinite)) throw Error('Unstable gait. Reduce the load or contact stiffness.');
    if (Math.hypot(a,b)>.38 || z<-.025) {
      failed=true;
      for (const l of legs) l.normal=0;
    }
  }
  function snapshot() {
    const feet=legs.map(l=>({id:l.name,gap:l.gap??0,force:l.normal,slip:l.slip*1000,...(terrain?{surface:l.surface}:{})}));
    const contacts=feet.filter(f=>f.force>0).length;
    return {kind:'stride',x:x*1000,y:y*1000,z:z*1000,distance:-y*1000,travel:travel*1000,
      pitch:a,roll:b,yaw,feet,contacts,failed,status:failed?'Support lost · chassis limit':
      elapsed<.08?'Supported':contacts?'Grounded':'No contact'};
  }
  function collide(scene,us,dt) {
    const cx=x*1000,cy=y*1000,cz=80+z*1000;
    const axis=(at,[i,j,k])=>{
      const rx=(at[0]-cx)*.001,ry=(at[1]-cy)*.001,rz=(at[2]-cz)*.001;
      const u=ry*k-rz*j,v=rz*i-rx*k,t=rx*j-ry*i;
      const held=failed || elapsed<.08;
      return {inv:held?0:1/mass+u*u/ix+v*v/iy+t*t/iz,
        speed:()=>held?0:i*vx+j*vy+k*vz+u*wa+v*wb+t*w,
        push(f) {
          if (held) return;
          vx+=i*f/mass;vy+=j*f/mass;vz+=k*f/mass;
          wa+=u*f/ix;wb+=v*f/iy;w+=t*f/iz;
        }};
    };
    scene.step(dt,us,DeckMobileSolids({mobile:cfg},{x:cx,y:cy,z:z*1000,yaw},axis));
  }
  return {step,snapshot,collide};
}

// Chassis envelope against the exact target and wall seen by the range
// sensors. Separating-axis overlap, in mm. Perfectly inelastic hard stop.
// If a live edit moves an obstacle onto the chassis, allow retreat.
function DeckRoverContact(spec,world) {
  const {track,length,offset}=spec.dc.cfg;
  const half=track/2+10,span=length/2;
  function depth(b,us) {
    const {distance,width,height,wall}=world.state;
    const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
    const x=b.x+s*offset,y=b.y-c*offset;
    const ax=Math.abs(c),ay=Math.abs(s);
    const reach=half*ay+span*ax;
    const back=wall?reach-wall-y:-Infinity;
    const solid=world.terrain?.overlap(x,y,c,s,half,span,b.z);
    const closest=solid && solid.value>back?solid:{value:back,hit:'Wall'};
    if (!width || !height) return closest;
    const dx=x-world.center(us),dy=y+distance+60;
    const box=Math.min(width/2+half*ax+span*ay-Math.abs(dx),60+reach-Math.abs(dy),
      half+ax*width/2+ay*60-Math.abs(c*dx+s*dy),
      span+ay*width/2+ax*60-Math.abs(c*dy-s*dx));
    return box>closest.value?{value:box,hit:'Target'}:closest;
  }
  let hit='',blocked=0;
  function move(body,next,us,dt) {
    // A drive can roll over the ridge but cannot climb its vertical sides.
    if (Math.abs((next.z||0)-(body.z||0))>3) {
      body.speed=body.rate=0;
      hit='Ramp edge';
      blocked+=dt;
      return false;
    }
    const proposed=depth(next,us);
    if (proposed.value>0 && proposed.value>=depth(body,us).value) {
      body.speed=body.rate=0;
      hit=proposed.hit;
      blocked+=dt;
      return false;
    }
    hit='';
    return true;
  }
  return {move,snapshot:body=>({kind:'rover',x:body.x,y:body.y,yaw:body.yaw,z:body.z,pitch:body.pitch,roll:body.roll,offset,
    distance:body.distance,blocked,hit,status:hit?'Contact · '+hit:'Clear'})};
}
