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
function DeckWorldPlan(plan,options) {
  const r=plan.routing;
  if (!r || !r.sensors?.length) return plan;
  const fields=DeckWorldFields(),config=options.environment;
  const values=Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f[4]]));
  const followers=options.followers??[];
  if (config!==undefined && !DeckWorldValid(config) || !Array.isArray(followers) ||
      followers.some(link=>typeof link?.id!=='string' ||
        (typeof link.servo==='string')===(typeof link.motor==='string')) ||
      new Set(followers.map(s=>s.id)).size!==followers.length)
    return {problem:'Invalid environment settings. Reset the scene to use the default values.'};
  r.environment=plan.options.environment=Object.assign(values,config);
  r.followers=plan.options.followers=(r.pip?[]:followers).filter(link=>
    r.sensors.some(s=>s.id===link.id) && (r.servos.some(p=>p.id===link.servo) ||
      r.dc?.channels.some(c=>c.key===link.motor)));
  plan.options.worldVersion=1;
  return plan;
}

// One physical scene for every sensor in the circuit. Model coordinates
// use X right, Y rear, Z up. An unmounted instrument looks toward -Y.
function DeckEnvironment(spec,frame,dc) {
  const body=dc?.body;
  const state={...spec.environment},rad=Math.PI/180;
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
    const yaw=body?.yaw||0,c=Math.cos(yaw),s=Math.sin(yaw);
    const rotate=([x,y,z])=>[c*x-s*y,s*x+c*y,z];
    const [x,y,z]=local.origin;
    const origin=rotate([x,y-spec.dc.cfg.offset,z]);
    origin[0]+=body?.x||0;origin[1]+=body?.y||0;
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
    return {values:{...state},center:center(us),sensors:spec.sensors.map(({id,kind})=>({
      id,kind,...recent.get(id),...(range(kind)?{beam:ray(id,us)}:{})
    }))};
  }
  return {state,report,change,pose,ray,measure,center,snapshot};
}
