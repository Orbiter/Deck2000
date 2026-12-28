'use strict';

// Distances are mm, angles degrees. A design stores initial conditions.
// Numeric live edits share the input timeline with controller and IMU events.
function DeckWorldFields() {
  return {
    distance:['Target distance','mm',50,4000,500],
    side:['Target offset','mm',-2000,2000,0],
    width:['Target width','mm',0,2000,300],
    height:['Target height','mm',0,1200,300],
    sweep:['Sideways sweep','mm',0,2000,0],
    wall:['Back wall','mm',0,4000,0],
    yaw:['Bench yaw','°',-180,180,0],
    pitch:['Bench pitch','°',-90,90,0],
    scatter:['Range noise','mm',0,60,0],
    temperature:['Air temperature','°C',-10,50,20],
    pressure:['Air pressure','hPa',300,1100,1013],
    lux:['Illuminance','lx',0,50000,500],
    north:['Field direction','°',-180,180,0],
    field:['Horizontal field','µT',0,250,35],
    angle:['Magnet offset','°',0,359,0],
    magnet:['Magnet present','',0,1,1],
    agc:['Simulated AS5600 gain','counts',0,128,64],
    wet:['Plate wetness','%',0,100,0],
    noise:['Sound level','%',0,100,0],
    shake:['Vibration','%',0,100,0],
    warm:['Warm target','',0,1,0]
  };
}
function DeckWorldValid(values) {
  const fields=DeckWorldFields();
  return values && typeof values==='object' && !Array.isArray(values) &&
    Object.keys(values).length>0 && Object.entries(values).every(([key,v])=>
      Object.hasOwn(fields,key) && Number.isInteger(v) && v>=fields[key][2] && v<=fields[key][3]);
}
function DeckFlatFloor() {
  return {version:1,gravity:981,grip:100,objects:[]};
}

// Keep the start clear for IMU calibration. Oblique ridges load the two
// soles at different times. Widen the lane farther out to allow for drift.
// These are ordinary editable world objects, also used in saved runs.
function DeckWalkingTrack() {
  const objects=Array.from({length:4},(_,i)=>({
    id:i+1,kind:'ramp',x:0,y:-(154+i*212),yaw:(i%2?1:-1)*(i<2?12:9),
    height:1,width:i<2?260:770,depth:98,grip:100
  }));
  return {...DeckFlatFloor(),objects};
}

function DeckWorldPlan(plan,options) {
  const r=plan.routing;
  if (!r || plan.problem) return plan;
  const mobile=r.dc?.rover || r.pip || plan.mode==='stride' && options.assembly;
  const spatial=mobile || r.mechanism || r.sensors?.some(s=>['range','sonar','pir'].includes(s.kind));
  if (options.terrain!==undefined && !DeckTerrainValid(options.terrain))
    return {problem:'Invalid physical world. Reset the scene and check dimensions, grip and ramp slopes.'};
  if (!r.sensors?.length && !spatial) return plan;
  r.sensors??=[];
  r.spatial=!!spatial;
  const walking=r.duo && r.leg?.side==='robot' && !r.leg.playback;
  const terrain=options.terrain??(walking?DeckWalkingTrack():null);
  if (terrain && spatial) r.terrain=plan.options.terrain=terrain;
  const fields=DeckWorldFields(),config=options.environment;
  if (!r.sensors.some(d=>d.kind==='angle')) delete fields.agc;
  const values=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f[4]]));
  const followers=options.followers??[];
  if (config!==undefined && !DeckWorldValid(config) || !Array.isArray(followers) ||
      followers.some(link=>typeof link?.id!=='string' ||
        (typeof link.servo==='string')===(typeof link.motor==='string')) ||
      new Set(followers.map(s=>s.id)).size!==followers.length)
    return {problem:'Invalid environment settings. Reset the scene to use the default values.'};
  r.environment=plan.options.environment=Object.assign(values,config);
  if (r.dc?.rover && !r.sensors.some(s=>['range','sonar','pir'].includes(s.kind))) {
    // A sensorless drivetrain must never collide with an invisible target.
    values.width=values.wall=0;
  }
  r.followers=plan.options.followers=(r.pip?[]:followers).filter(link=>
    r.sensors.some(s=>s.id===link.id) && (r.servos.some(p=>p.id===link.servo) ||
      r.dc?.channels.some(c=>c.key===link.motor)));
  plan.options.worldVersion=1;
  return plan;
}

// Shared by the scene editor and workbench starter cards. Always return
// fresh initial data, never state from a previous experiment.
function DeckMovingScene(kind,drive) {
  const ball={kind:'ball',id:1,x:-300,y:-350,z:80,radius:80,grams:50,vx:570,vy:0,vz:0,grip:40,bounce:0};
  if (kind==='push') {
    Object.assign(ball,{x:0,y:-Math.ceil(drive.length/2+Math.abs(drive.offset)+92),radius:24,z:24,vx:0,bounce:10});
  }
  return {terrain:{version:1,gravity:981,grip:100,objects:[ball]},
    environment:{width:0,wall:drive?1500:0,sweep:0}};
}

// One physical scene for every sensor in the circuit. Model coordinates
// use X right, Y rear, Z up. An unmounted instrument looks toward -Y.
function DeckEnvironment(spec,frame,dc) {
  const body=dc?.body,terrain=spec.terrain?DeckTerrain(spec.terrain):null;
  const state={...spec.environment},rad=Math.PI/180;
  const collisions=terrain && DeckCollisions(spec,terrain,state);
  const recent=new Map(),types=new Map(spec.sensors.map(s=>[s.id,s.kind]));
  const sources=new Map(spec.followers.map(link=>[link.id,link]));
  const range=kind=>kind==='sonar' || kind==='range' || kind==='pir';
  function change(patch) {
    if (!DeckWorldValid(patch)) throw Error('Invalid environment input.');
    Object.assign(state,patch);
  }
  function report(id,us,value,reading) {
    const count=(recent.get(id)?.count||0)+1;
    recent.set(id,{us,count,value,reading});
  }
  // An explicit virtual shaft link takes precedence over a physical mount.
  function localPose(id,us) {
    const source=sources.get(id);
    const shaft=source?.motor && dc?.shaft(source.motor);
    const mounted=source?.motor?{angle:shaft?shaft.theta*shaft.sign/rad:0}:frame?.(id,us,source?.servo);
    if (mounted?.origin) return mounted;
    const angle=mounted?.angle||0;
    const y=(state.yaw+angle)*rad,p=state.pitch*rad;
    const x=[Math.cos(y),Math.sin(y),0],rear=[-Math.sin(y),Math.cos(y),0];
    const dir=[-rear[0]*Math.cos(p),-rear[1]*Math.cos(p),Math.sin(p)];
    const up=[rear[0]*Math.sin(p),rear[1]*Math.sin(p),Math.cos(p)];
    return {origin:[0,0,100],basis:[x,dir.map(v=>-v),up],dir,angle};
  }
  function pose(id,us) {
    const local=localPose(id,us);
    if (!spec.dc?.rover) return local;
    const rotate=v=>DeckWorldVector(v,body||{});
    const [x,y,z]=local.origin;
    const origin=rotate([x,y-spec.dc.cfg.offset,z]);
    origin[0]+=body?.x||0;origin[1]+=body?.y||0;origin[2]+=body?.z||0;
    return {...local,origin,basis:local.basis.map(rotate),dir:rotate(local.dir)};
  }
  const center=us=>state.side+state.sweep*Math.sin(us*Math.PI/2000000);
  function ray(id,us) {
    const {origin,dir}=pose(id,us);
    const max=types.get(id)==='range'?2000:4000;
    let distance=Infinity,hit='None';
    if (dir[2]<-1e-8 && origin[2]>=0) {distance=-origin[2]/dir[2];hit='Floor';}
    if (state.wall && dir[1]<-1e-8) {
      const t=(-state.wall-origin[1])/dir[1];
      if (t>=0 && t<distance) {distance=t;hit='Wall';}
    }
    // Intersect a rectangular solid using the three axis-aligned slabs.
    if (state.width && state.height) {
      const x=center(us),lo=[x-state.width/2,-state.distance-120,0];
      const hi=[x+state.width/2,-state.distance,state.height];
      let near=0,far=Infinity;
      for (let i=0;i<3;i++) {
        if (Math.abs(dir[i])<1e-8) {
          if (origin[i]<lo[i] || origin[i]>hi[i]) {far=-1;break;}
        } else {
          const a=(lo[i]-origin[i])/dir[i],b=(hi[i]-origin[i])/dir[i];
          near=Math.max(near,Math.min(a,b));
          far=Math.min(far,Math.max(a,b));
        }
      }
      if (near<=far && near<distance) {distance=near;hit='Target';}
    }
    const solid=terrain?.ray(origin,dir,Math.min(distance,max));
    if (solid && solid.mm<distance) {distance=solid.mm;hit=solid.label;}
    const moving=collisions?.ray(origin,dir,Math.min(distance,max));
    if (moving && moving.mm<distance) {distance=moving.mm;hit=moving.label;}
    if (distance>max) hit='None';
    else if (distance<20) hit='Too close';
    const end=origin.map((v,i)=>v+dir[i]*Math.min(max,distance));
    return {id,origin,dir,end,hit,mm:distance<20 || distance>max?null:distance};
  }
  function measure(id,us) {
    const beam=ray(id,us);
    if (beam.mm===null) return null;
    // A repeatable perturbation keyed to device and virtual sample time.
    let seed=us|0;
    for (const c of id) seed=Math.imul(seed^c.charCodeAt(0),16777619);
    seed=Math.imul(seed^(seed>>>16),0x45d9f3b);
    return Math.max(0,Math.round(beam.mm+state.scatter*seed/2147483648));
  }
  function snapshot(us) {
    return {...collisions?{collisions:collisions.snapshot()}:{},values:{...state},center:center(us),sensors:spec.sensors.map(({id,kind})=>({
      id,kind,...recent.get(id),...(range(kind)?{beam:ray(id,us)}:{})
    }))};
  }
  return {state,report,change,pose,ray,measure,center,snapshot,terrain,collisions};
}

// World coordinates use assembly millimeters, with -Y forward. The same
// bounded data drives sensing, contact, previews and saved experiments.
function DeckTerrainValid(value) {
  const valid=(n,a,b)=>Number.isInteger(n) && n>=a && n<=b;
  if (!value || value.version!==1 || !valid(value.grip,0,150) ||
      !valid(value.gravity,100,2000) || !Array.isArray(value.objects) || value.objects.length>24 ||
      Object.keys(value).some(k=>!['version','grip','gravity','objects'].includes(k))) return false;
  const ids=new Set();
  for (const o of value.objects) {
    if (!o || !valid(o.id,1,999) || ids.has(o.id) || !valid(o.x,-4000,4000) || !valid(o.y,-4000,4000)) return false;
    ids.add(o.id);
    if (o.kind==='ball' || o.kind==='contact') {
      if (!DeckCollisionShape(o)) return false;
      continue;
    }
    if (!['block','ramp','patch'].includes(o.kind) || !valid(o.yaw,-180,180) ||
        !valid(o.width,10,4000) || !valid(o.depth,10,4000) || !valid(o.grip,0,150) ||
        !(o.kind==='patch'?o.height===0:valid(o.height,1,o.kind==='ramp'?Math.floor(o.depth/4):1200)) ||
        Object.keys(o).some(k=>!['id','kind','x','y','yaw','width','depth','height','grip'].includes(k))) return false;
  }
  return true;
}

// Convex solids described by outward unit normals and plane distances.
// Ramps have two equal slopes meeting at a ridge across the local X axis.
function DeckTerrain(data) {
  const floor={id:0,label:'Floor',height:0,normal:[0,0,1],grip:data.grip/100};
  const objects=data.objects.filter(o=>o.kind!=='ball' && o.kind!=='contact').map(o=>{
    const a=o.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const w=o.width/2,d=o.depth/2,h=o.height;
    const label=({block:'Block',ramp:'Ramp',patch:'Grip'})[o.kind]+' '+o.id;
    const grade=o.kind==='ramp'?h/d:0,k=1/Math.hypot(1,grade);
    const top=side=>[-s*side*grade*k,c*side*grade*k,k,h*k];
    const planes=[[c,s,0,w],[-c,-s,0,w],[-s,c,0,d],[s,-c,0,d],top(1)];
    if (grade) planes.push(top(-1));
    return {...o,c,s,w,d,h,grade,label,planes};
  });
  const solids=objects.filter(o=>o.height);
  const ceiling=Math.max(0,...solids.map(o=>o.h));
  function ray(origin,dir,max) {
    let hit=null;
    for (const o of solids) {
      const x=origin[0]-o.x,y=origin[1]-o.y,z=origin[2];
      let near=0,far=max;
      for (const [a,b,c,h] of o.planes) {
        const d=h-a*x-b*y-c*z,v=a*dir[0]+b*dir[1]+c*dir[2];
        if (Math.abs(v)<1e-10) {if (d<0) {far=-1;break;}}
        else if (v>0) far=Math.min(far,d/v);
        else near=Math.max(near,d/v);
        if (near>far) break;
      }
      if (near<=far && z+near*dir[2]>=0 && (!hit || near<hit.mm))
        hit={mm:near,label:o.label};
    }
    return hit;
  }
  function surface(x,y,ignoreBlocks=false) {
    let best=floor;
    for (const o of objects) {
      if (ignoreBlocks && o.kind==='block') continue;
      const dx=x-o.x,dy=y-o.y,v=o.c*dy-o.s*dx;
      if (Math.abs(v)>o.d || Math.abs(o.c*dx+o.s*dy)>o.w) continue;
      const height=o.h-o.grade*Math.abs(v);
      if (height<best.height || height===0 && best.height>0) continue;
      best={id:o.id,label:o.label,height,grip:o.grip/100,
        normal:o.planes[o.grade && v<0?5:4],kind:o.kind};
    }
    return best;
  }
  // Point contact at the nearest exterior face. At steps this gives
  // a lateral reaction rather than teleporting the foot onto the top.
  function contact(x,y,z) {
    if (z>=ceiling) return null;
    const ground=surface(x,y);
    if (z>=ground.height) return null;
    let normal=ground.normal,depth=(ground.height-z)*normal[2];
    if (ground.height>0 && z>=0) {
      const o=solids.find(o=>o.id===ground.id);
      for (let i=0;i<4;i++) {
        const n=o.planes[i],d=n[3]-n[0]*(x-o.x)-n[1]*(y-o.y);
        if (d<depth) {normal=n;depth=d;}
      }
    }
    return {normal,depth,height:ground.height,grip:ground.grip,label:ground.label};
  }
  // Oriented rectangular footprint against vertical-sided blocks.
  // Signed penetration on the two local axes of each rectangle.
  function overlap(x,y,c,s,half,span,z=0) {
    let value=-Infinity,hit='';
    for (const o of solids) {
      if (o.kind!=='block' || o.h<=z) continue;
      const dx=x-o.x,dy=y-o.y;
      const u=Math.abs(o.c*c+o.s*s),v=Math.abs(o.s*c-o.c*s);
      const depth=Math.min(o.w+half*u+span*v-Math.abs(o.c*dx+o.s*dy),
        o.d+half*v+span*u-Math.abs(o.c*dy-o.s*dx),
        half+o.w*u+o.d*v-Math.abs(c*dx+s*dy),
        span+o.w*v+o.d*u-Math.abs(c*dy-s*dx));
      if (depth>value) {value=depth;hit=o.label;}
    }
    return {value,hit};
  }
  return {surface,contact,ray,overlap,solids};
}

// Rotate a body-local vector into the terrain-following chassis frame.
// Roll about Y, pitch about X, then yaw about Z.
function DeckWorldVector([x,y,z],body) {
  const {pitch=0,roll=0,yaw=0}=body;
  const a=Math.cos(pitch),b=Math.sin(pitch),c=Math.cos(roll),s=Math.sin(roll);
  const u=c*x+s*z,w=c*z-s*x,v=a*y-b*w;
  const C=Math.cos(yaw),S=Math.sin(yaw);
  return [C*u-S*v,S*u+C*v,b*y+a*w];
}


// Reject invalid starting overlaps before integrating a large artificial
// impulse. The walking solvers can settle onto small shims at release.
function DeckTerrainStart(spec,data) {
  const field=DeckTerrain(data);
  const links=data.objects.filter(o=>o.kind==='contact');
  if (links.length && (!spec.mechanism?.spatial || links.some(o=>!spec.mechanism.bodies.some(b=>b.id===o.body))))
    return 'Contact spheres need a matching part on a fixed or free assembly. Remove them or reset the scene.';
  const collisions=DeckCollisions({...spec,terrain:data},field,spec.environment);
  if (collisions) {
    const issue=collisions.check(DeckMobileSolids(spec));
    if (issue) return issue;
  }
  if (spec.dc?.rover && spec.mobile?.enabled!==false) {
    const {offset,track,length}=spec.dc.cfg;
    const start=field.overlap(0,-offset,1,0,track/2+10,length/2);
    if (start.value>0) return start.hit+' overlaps the starting chassis. Move it away from the robot.';
  }
  if (spec.leg?.side==='robot' || spec.mobile?.kind==='stride' && spec.mobile.enabled) {
    const points=spec.leg?.side==='robot'?spec.fixture.ankles.flatMap(([x,y])=>
      [-19,19].flatMap(a=>[-27,27].map(b=>[x+a,y+b]))):spec.mobile.legs.map(l=>[l.x,l.end*32]);
    for (const [x,y] of points) {
      const surface=field.surface(x,y);
      if (surface.height>5) return surface.label+' starts inside a foot. Leave at most 5 mm under a foot at release.';
    }
    const blocked=field.overlap(0,0,1,0,55,55,35);
    if (blocked.value>0) return blocked.hit+' overlaps the starting body. Move it clear.';
  }
  if (spec.pip && spec.mobile?.enabled && field.overlap(0,0,1,0,35,32).value>0)
    return 'Move blocks clear of the starting foot.';
  return '';
}
