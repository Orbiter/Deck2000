'use strict';

// Collision shapes are explicit. A ball is an independent solid sphere.
// A contact sphere is massless and follows a named part's frame. Coordinates
// are mm in the world and velocities, rates and impulses use SI units.
function DeckCollisionShape(o) {
  const valid=(n,min,max)=>Number.isInteger(n) && n>=min && n<=max;
  const ball=o.kind==='ball';
  const keys=['id','kind','x','y','z','radius','grip','bounce',...ball?['grams','vx','vy','vz']:['body']];
  return Object.keys(o).every(k=>keys.includes(k)) && valid(o.radius,5,300) &&
    valid(o.bounce,0,100) && valid(o.grip,0,150) &&
    (ball?valid(o.z,o.radius,4000) && valid(o.grams,1,10000) &&
      [o.vx,o.vy,o.vz].every(v=>valid(v,-3000,3000)):
      o.kind==='contact' && valid(o.z,-4000,4000) && typeof o.body==='string' && o.body.length>0);
}

// A contact direction is a row of the point velocity Jacobian. Reuse
// the factored mass matrix so impacts include base and joint reactions.
// In DUO the solved increment is an acceleration, hence the dt scale.
function DeckContactAxis(system,row,rates,scale=1,onImpulse) {
  const delta=system.response(row);
  let inv=0;
  for (let i=0;i<row.length;i++) inv+=row[i]*delta[i];
  return {inv,speed() {
    let v=0;
    for (let i=0;i<row.length;i++) v+=row[i]*(rates[i]+scale*system.rhs[i]);
    return v;
  },push(j) {
    for (let i=0;i<row.length;i++) system.rhs[i]+=delta[i]*j/scale;
    onImpulse?.(j);
  }};
}

// Closest point on a box or a triangular prism. Work in the object's
// horizontal axes. The ramp cross-section includes the ridge and toe
// edges, so a glancing hit on a corner uses its actual radial normal.
function DeckSphereSolid(center,r,o) {
  if (o.basis) {
    const math=DeckRigid(),local=math.map(o.basis,math.sub(center,o.center));
    const hit=DeckSphereSolid(local,r,{...o,basis:null});
    if (hit) hit.normal=math.rotate(o.basis,hit.normal);
    return hit;
  }
  const dx=center[0]-o.x,dy=center[1]-o.y;
  const x=o.c*dx+o.s*dy,y=o.c*dy-o.s*dx,z=center[2]-(o.bottom||0);
  const {w,d,h}=o;
  if (Math.abs(x)>w+r || Math.abs(y)>d+r || z>h+r || z< -r) return;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  let a=x-clamp(x,-w,w),b=y-clamp(y,-d,d),c=z-clamp(z,0,h);
  const slope=o.grade||0;
  if (slope && (z>h-Math.abs(y)*slope || Math.abs(y)>d)) {
    const t=clamp((Math.abs(y)+slope*(h-z))/(1+slope*slope),0,d);
    b=y-(y<0?-t:t);
    c=z-h+t*slope;
  }
  let dist=Math.hypot(a,b,c);
  if (dist>r+1e-8) return;
  if (dist>1e-10) {a/=dist;b/=dist;c/=dist;}
  else {
    const k=1/Math.hypot(1,slope);
    const top=(h-z-slope*Math.abs(y))*k;
    const min=Math.min(w-Math.abs(x),d-Math.abs(y),top,z);
    if (min===top) {a=0;b=(y<0?-1:1)*slope*k;c=k;}
    else if (min===z) {a=b=0;c=-1;}
    else if (min===w-Math.abs(x)) {a=x<0?-1:1;b=c=0;}
    else {b=y<0?-1:1;a=c=0;}
    dist=-min;
  }
  return {normal:[o.c*a-o.s*b,o.s*a+o.c*b,c],depth:r-dist};
}

function DeckCollisions(spec,terrain,state) {
  const shapes=spec.terrain.objects.filter(o=>o.kind==='ball' || o.kind==='contact').sort((a,b)=>a.id-b.id);
  if (!shapes.length) return null;
  const {dot,zero,add,sub,scale,cross,arm,rotate}=DeckRigid();
  const gravity=spec.leg?.side==='robot'?spec.leg.gravity:spec.terrain.gravity/100;
  const visible=spec.sensors.some(s=>['sonar','range','pir'].includes(s.kind));
  const parts=spec.mechanism?.bodies||[];
  const items=shapes.map(o=>{
    const attached=o.kind==='contact';
    const b=attached && parts.find(b=>b.id===o.body);
    const offset=[o.x,o.y,o.z];
    const rest=b?add(b.position,rotate(DeckBodyAxes(b.rotation),offset)):offset;
    const mass=o.grams*.001;
    const item={id:o.id,part:o.body,attached,rest,p:rest.slice(),radius:o.radius,
      label:attached?'Contact '+o.id:'Ball '+o.id,bounce:o.bounce/100,grip:o.grip/100,
      v:attached?zero:scale([o.vx,o.vy,o.vz],.001),spin:zero,impulse:0,hits:0};
    if (!attached) {
      item.inv=1/mass;
      item.inertia=.4*mass*(o.radius*.001)**2;
      item.axis=(point,dir)=>{
        const m=cross(arm(point,item.p),dir);
        return {inv:item.inv+dot(m,m)/item.inertia,
          speed:()=>dot(item.v,dir)+dot(item.spin,m),
          push(j) {
            item.v=add(item.v,dir,j*item.inv);
            item.spin=add(item.spin,m,j/item.inertia);
          }};
      };
    }
    return item;
  });
  const balls=items.filter(o=>!o.attached),links=items.filter(o=>o.attached);
  function ray(origin,dir,max) {
    let hit;
    for (const o of balls) {
      const d=sub(o.p,origin),l=dot(dir,d),k=o.radius**2-dot(d,d)+l*l;
      if (k<0 || l+Math.sqrt(k)<0) continue;
      const mm=Math.max(0,l-Math.sqrt(k));
      if (mm<=max && (!hit || mm<hit.mm)) hit={mm,label:o.label};
    }
    return hit;
  }
  // Existing targets are kinematic. Only a visible range scene has a
  // target and back wall. A manual reposition has no prescribed velocity.
  const fixed=terrain.solids.map(o=>({...o,grip:o.grip/100}));
  function obstacles(us,robot) {
    const list=fixed.slice();
    if (visible && state.width && state.height) {
      const phase=us*Math.PI/2000000;
      list.push({x:state.side+state.sweep*Math.sin(phase),y:-state.distance-60,c:1,s:0,
        w:state.width/2,d:60,h:state.height,label:'Target',grip:1,
        velocity:[state.sweep*Math.PI/2000*Math.cos(phase),0,0]});
    }
    if (robot) list.push(...robot);
    return list;
  }
  const floor={label:'Floor'},wall={label:'Wall',grip:1};
  // Keep a contact episode until the surfaces separate by 0.1 mm.
  // This tolerance affects counting and restitution only. A positive
  // gap cannot transmit an impulse, even at very slow rolling speeds.
  const gap=.1;
  function pairs(us,robot,visit) {
    const solids=obstacles(us,robot);
    for (const [i,o] of items.entries()) {
      const p=o.p,r=o.radius;
      if (p[2]<=r+gap) {
        floor.grip=terrain.surface(p[0],p[1],true).grip;
        visit(o,floor,[0,0,1],r-p[2]);
      }
      if (visible && state.wall && p[1]+state.wall<=r+gap)
        visit(o,wall,[0,1,0],r-p[1]-state.wall);
      for (const block of solids) {
        const hit=DeckSphereSolid(p,r+gap,block);
        if (hit) visit(o,block,hit.normal,hit.depth-gap);
      }
      for (let j=0;j<i;j++) {
        const b=items[j],sum=r+b.radius;
        if (o.attached && b.attached || Math.abs(p[0]-b.p[0])>sum+gap) continue;
        const d=sub(p,b.p),len=Math.hypot(...d);
        if (len<=sum+gap) visit(o,b,len>1e-10?scale(d,1/len):[1,0,0],sum-len);
      }
    }
  }
  function check(robot) {
    let issue='';
    pairs(0,robot,(a,b,n,depth)=>{
      if (depth>1e-6 && !issue) issue=a.label+' starts inside '+b.label+'. Separate the shapes before running.';
    });
    return issue;
  }
  // Equal and opposite impulses at one point. Static surfaces have zero
  // inverse mass. Accumulated impulses keep simultaneous contacts unilateral.
  let touch=new Set();
  let last=null,count=0,peak=0,contacts=[];
  function step(dt,us,robot,constrain) {
    const constraints=[],nearby=new Set();
    for (const o of balls) o.v[2]-=gravity*dt;
    pairs(us,robot,(a,b,n,depth)=>{
      const key=a.label+'|'+b.label;
      const fresh=!touch.has(key);
      if (!fresh) nearby.add(key);
      if (depth< -1e-8) return;
      const point=add(a.p,n,-a.radius);
      function direction(d) {
        const x=a.axis(point,d),y=b.axis?.(point,d);
        return {inv:x.inv+(y?.inv||0),speed:()=>x.speed()-(y?y.speed():dot(d,b.velocity||zero)),
          push(j){x.push(j);y?.push(-j);}};
      }
      const normal=direction(n),v=normal.speed();
      if (normal.inv<1e-12) return;
      const bounce=Math.min(a.bounce,b.bounce??1);
      const rebound=v<-.035 && fresh?-bounce*v:0;
      const inv=(a.inv||0)+(b.inv||0);
      // Correct overlap independently of rebound, except at a robot-only
      // contact where the articulated solver must move the contact point.
      if (depth>0 && inv) {
        if (a.inv) a.p=add(a.p,n,depth*a.inv/inv);
        if (b.inv) b.p=add(b.p,n,-depth*b.inv/inv);
      }
      const target=Math.max(rebound,!inv?Math.min(.4,.14*Math.max(0,depth-.01)*.001/dt):0);
      const tangents=[];
      const grip=Math.sqrt(a.grip*b.grip);
      if (grip) {
        const t=cross(n,Math.abs(n[0])<.7?[1,0,0]:[0,1,0]);
        const t1=scale(t,1/Math.hypot(...t));
        for (const d of [t1,cross(n,t1)]) tangents.push({...direction(d),j:0});
      }
      constraints.push({a,b,key,point,n,normal,target,grip,tangents,j:0,fresh});
    });
    for (let pass=0;constraints.length && pass<6;pass++) {
      for (const row of constraints) {
        const {normal,target,tangents}=row;
        const j=Math.max(0,row.j+(target-normal.speed())/normal.inv);
        normal.push(j-row.j);
        row.j=j;
        if (!tangents.length) continue;
        const trial=tangents.map(t=>t.inv>1e-12?t.j-t.speed()/t.inv:0);
        const k=Math.min(1,row.grip*j/(Math.hypot(...trial)||1));
        for (const [i,t] of tangents.entries()) {
          const next=k*trial[i];
          t.push(next-t.j);
          t.j=next;
        }
      }
      constrain?.();
    }
    contacts=[];
    for (const {a,b,key,j,point,n,fresh} of constraints) {
      if (j<=1e-12) continue;
      const impulse=j*1000;
      const event={a:a.label,b:b.label,point,normal:n,ms:us/1000,impulse};
      contacts.push(event);
      nearby.add(key);
      if (fresh) {count++;last=event;}
      peak=Math.max(peak,impulse);
      for (const o of [a,b]) if (o.id!=null && o.p) {
        o.impulse+=impulse;
        if (fresh) o.hits++;
      }
    }
    touch=nearby;
    for (const o of balls) {
      if (!(Math.hypot(...o.v)<18 && Math.hypot(...o.spin)<10000))
        throw Error('Unstable collision. Reduce launch speed or check the mass and contact shapes.');
      o.p=add(o.p,o.v,dt*1000);
    }
  }
  function snapshot() {
    return {count,peak,last,contacts,objects:items.map(o=>({id:o.id,center:o.p,velocity:scale(o.v,1000),
      spin:o.spin,impulse:o.impulse,hits:o.hits,...o.attached?{}:{
        kinetic:500*(dot(o.v,o.v)/o.inv+o.inertia*dot(o.spin,o.spin))}}))};
  }
  return {links,step,ray,check,snapshot};
}

// Conservative contact envelopes for the existing mobile solvers. Explicit
// response axes preserve their allowed motions (e.g. wheels have no sideslip).
function DeckMobileSolids(spec,p={},axis) {
  const box=(label,x,y,bottom,w,d,h,yaw=0)=>({label,x,y,bottom,w,d,h,c:Math.cos(yaw),s:Math.sin(yaw),grip:.6,axis});
  const m=spec.mobile;
  if (m?.enabled && m.kind==='rover') {
    const {track,length,offset}=spec.dc.cfg,yaw=p.yaw||0;
    return [box('Chassis',(p.x||0)+Math.sin(yaw)*offset,(p.y||0)-Math.cos(yaw)*offset,p.z||0,track/2+10,length/2,80,yaw)];
  }
  if (m?.enabled && m.kind==='stride')
    return [box('STRIDE chassis',p.x||0,p.y||0,54+(p.z||0),55,55,50,p.yaw)];
  if (m?.enabled && m.kind==='pip')
    return [box('PIP',0,-(p.distance||0),p.flight||0,35,32,140)];
  if (spec.leg?.side==='robot') {
    const origin=p.position||spec.fixture.hips;
    const r=DeckRigid(),basis=p.basis||r.unit;
    const shapes=[];
    const part=(name,offset,stage,w,d,h)=>{
      const center=r.add(origin,r.rotate(basis,offset));
      const b=box(name,0,0,-h/2,w,d,h);
      b.center=center;
      b.basis=basis;
      if (axis) b.axis=(at,dir)=>axis(at,dir,stage);
      shapes.push(b);
    };
    part('DUO deck',[0,-6,19],0,50,49,60);
    for (const [i,ankle] of spec.fixture.ankles.entries()) {
      const stage=2+i*2;
      const foot=r.add(r.sub(ankle,spec.fixture.hips),p.shifts?.[stage]||r.zero);
      part('DUO foot '+(i+1),r.add(foot,[0,0,-9]),stage,19,27,24);
    }
    return shapes;
  }
  return [];
}
