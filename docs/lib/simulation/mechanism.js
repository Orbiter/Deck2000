'use strict';

// A saved circuit owns a copy of the neutral placements, so editing the
// original assembly cannot silently change a recording. All units are mm,
// degrees and grams. A fastener joint alone never implies a movable axis.
const DeckMechanism=(()=>{
  // Model pivots belong to the drive. The solver and the two inspectors
  // use the neutral assembly axes and absolute mm, including in old files.
  function localPivot(body,point) {
    return DeckBodyAxes(body.rotation).map(col=>col.reduce((s,n,i)=>s+n*(point[i]-body.position[i]),0));
  }
  function worldPivot(body,local) {
    const axes=DeckBodyAxes(body.rotation);
    return body.position.map((v,i)=>axes.reduce((s,col,k)=>s+col[i]*local[k],v));
  }
  function fields(record,keys) {
    return record && typeof record==='object' && !Array.isArray(record) &&
      Object.keys(record).every(key=>keys.includes(key));
  }
  // Also called by the catalog builder. Never accept device assignments,
  // generated screws or experimental loads as part of the model document.
  function validateModel({id,instances,mechanism:m}) {
    if (!fields(m,['version','joints','masses']) || m.version!==1 || !Array.isArray(m.joints) ||
        !Array.isArray(m.masses)) throw Error('Invalid model mechanism.');
    const ids=new Map(instances.map(b=>[b.id,b])),weighed=new Set();
    for (const w of m.masses) {
      if (!fields(w,['body','grams','status']) || !ids.has(w.body) || weighed.has(w.body) || !DeckPhysical.validMass(w))
        throw Error('Each mass needs a unique component, positive grams and measured or estimated status.');
      weighed.add(w.body);
    }
    const joints=m.joints.map(j=>{
      const keys=['child','parent','kind'];
      if (j?.kind!=='fixed') keys.push('axis','driver','pivotLocal','travel','limits');
      if (!fields(j,keys) || typeof j.parent!=='string') throw Error('Invalid model joint.');
      if (j.kind==='fixed') return {...j};
      const {pivotLocal,...joint}=j;
      if (!ids.has(j.driver) || !Array.isArray(pivotLocal) || pivotLocal.length!==3 ||
          !pivotLocal.every(n=>Number.isFinite(n) && Math.abs(n)<1e6))
        throw Error('Check the drive and its local pivot.');
      return {...joint,pivot:worldPivot(ids.get(j.driver),pivotLocal)};
    });
    compile({version:1,source:id,bodies:instances,joints,bindings:[]},[]);
    const links=new Map(joints.map(j=>[j.child,j]));
    for (const j of joints) {
      for (let body=j.driver;body;body=links.get(body)?.parent)
        if (body===j.child) throw Error('The drive cannot be part of the link it moves.');
    }
    return structuredClone(joints);
  }
  function modelJoint(j,bodies,original) {
    const {child,parent,kind,driver,axis,pivot,travel,limits}=j;
    const link={child,parent,kind};
    if (kind!=='fixed') {
      const motor=bodies.get(driver);
      if (!motor || !Array.isArray(pivot) || pivot.length!==3 || !pivot.every(Number.isFinite))
        throw Error('Check the drive and pivot.');
      // Do not round-trip an unchanged pivot through floating point rotations.
      const unchanged=original?.driver===driver &&
        worldPivot(motor,original.pivotLocal).every((v,i)=>pivot[i]===v);
      Object.assign(link,{driver,axis,travel,pivotLocal:unchanged?[...original.pivotLocal]:localPivot(motor,pivot)});
      if (limits!==undefined) link.limits=structuredClone(limits);
    }
    return link;
  }
  // An experiment may have different placements. Convert using its own
  // drive frames, then let validation project onto the current model.
  function definition(neutral,snapshot) {
    const {model,sourceId}=neutral;
    if (!Array.isArray(snapshot?.bodies) || !Array.isArray(snapshot.joints))
      throw Error('This circuit has no usable mechanism.');
    compile({version:snapshot.version,source:snapshot.source,bodies:snapshot.bodies,joints:snapshot.joints,bindings:[]},[]);
    const bodies=new Map(snapshot.bodies.filter(b=>!b.owner).map(b=>[b.id,b]));
    if (snapshot.model!==model.id || snapshot.source!==sourceId ||
        bodies.size!==model.instances.length || model.instances.some(b=>!DeckCatalog.sameGeometry(b,bodies.get(b.id))))
      throw Error('The source model, component IDs or geometry have changed.');
    const joints=[];
    for (const j of snapshot.joints) {
      if (!bodies.has(j.child)) {
        if (snapshot.bodies.some(b=>b.owner && b.id===j.child && j.kind==='fixed' && b.owner===j.parent)) continue;
        throw Error('Unknown joint component '+j.child+'.');
      }
      joints.push(modelJoint(j,bodies));
    }
    const mechanism={version:1,joints,masses:structuredClone(model.mechanism?.masses||[])};
    validateModel({...model,mechanism});
    return mechanism;
  }
  // A first edit captures the compatible preset. Later edits update one
  // link and leave all other local coordinates and masses untouched.
  function editModel(neutral,draft,id,resetMass) {
    const {model}=neutral;
    const bodies=new Map(draft.bodies.filter(b=>!b.owner).map(b=>[b.id,b]));
    const body=bodies.get(id),selected=draft.joints.find(j=>j.child===id);
    if (!body || !selected) throw Error('Select one component to edit.');
    const mechanism=model.mechanism?structuredClone(model.mechanism):definition(neutral,draft);
    if (model.mechanism) {
      const byId=new Map(mechanism.joints.map(j=>[j.child,j]));
      byId.set(id,modelJoint(selected,bodies,byId.get(id)));
      mechanism.joints=[...byId.values()];
    }
    if (resetMass || body.override) {
      mechanism.masses=mechanism.masses.filter(w=>w.body!==id);
      if (!resetMass && body.mass) mechanism.masses.push({body:id,...body.mass});
    }
    validateModel({...model,mechanism});
    return mechanism;
  }
  function capture(model,source,parts,pages) {
    return captureResolved(DeckCatalog.resolveModel(model,source),parts,pages);
  }
  // An open model session can supply the exact revision already on screen.
  // The resulting simulation snapshot must remain independently editable.
  function captureResolved(neutral,parts,pages,compatible) {
    const {model,sourceId:source,layers,cover}=neutral;
    // Trigonometric placement can produce -0. JSON stores both signs as 0.
    // Use the persisted representation from the first planning pass.
    const coordinate=n=>n===0?0:n;
    const bodies=layers.map(({instance})=>{
      const {id,part,helper,variant,position,rotation,color}=instance;
      const info=neutral.describe(id,pages);
      const mass=info.modelMass?{...info.mass}:DeckPhysical.snapshot(instance,info.mass);
      return {id,...(part?{part}:{helper}),...(variant?{variant}:{}),...(color?{color}:{}),
        ...(info.modelMass?{modelMass:true}:{}),
        ...(info.joint?{owner:info.owner}:{}),
        position:position.map(coordinate),rotation:rotation.map(coordinate),mass};
    });
    const assembly={version:1,name:model.name,model:model.id,source,bodies,bindings:[],joints:[]};
    if (cover) assembly.cover=structuredClone(cover);
    for (const b of bodies) if (b.owner) assembly.joints.push({child:b.id,parent:b.owner,kind:'fixed'});
    let result=assembly;
    if (Object.hasOwn(model,'mechanism')) {
      assembly.joints.push(...validateModel(model));
    } else if (Object.hasOwn(modelCatalog,source) && model!==modelCatalog[source]) {
      // A clone or draft can have the catalog ID but different geometry.
      const target=new Map(bodies.map(b=>[b.id,b]));
      const original=DeckCatalog.resolveModel(modelCatalog[source],source);
      const template=captureResolved(original,[],pages,b=>DeckCatalog.sameGeometry(b,target.get(b.id)));
      result=refresh(template,assembly,parts);
    } else DeckRobotConfigs.populate(assembly,model.instances,compatible);
    result.bindings=associate(result,parts);
    // Compare against the last capture on an explicit update. Earlier
    // experiments have no baseline, so keep all their compatible joints.
    if (model!==modelCatalog[source])
      result.modelJoints=structuredClone(result.joints.filter(j=>!j.child.includes('/')));
    return result;
  }
  function sameJoint(a,b) {
    // Field order changes when the circuit inspector writes a mass edit.
    return a && ['child','parent','kind','axis','driver','travel'].every(k=>a[k]===b[k]) &&
      ['pivot','limits'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
  }
  function refresh(previous,next,parts) {
    next={...next,bodies:next.bodies.map(b=>({...b}))};
    const old=new Map(previous.bodies.map(b=>[b.id,b]));
    const retained=new Map();
    for (const b of next.bodies) {
      const was=old.get(b.id);
      if (!DeckCatalog.sameGeometry(was,b)) continue;
      retained.set(b.id,b);
      if (was.override) {
        b.mass=was.mass && {...was.mass};
        b.override=true;
      }
    }
    // New bodies inherit applicable presets. Explicit user joints win for
    // retained bodies. A removed parent or drive cannot be reused by name.
    const joints=new Map(next.joints.map(j=>[j.child,j]));
    const baseline=new Map((previous.modelJoints||[]).map(j=>[j.child,j]));
    for (const j of previous.joints) {
      if (sameJoint(baseline.get(j.child),j)) continue;
      const child=retained.get(j.child);
      if (!child || child.owner) continue;
      if (j.parent && !retained.has(j.parent) || j.driver && !retained.has(j.driver)) {
        continue;
      }
      const updated=structuredClone(j);
      if (j.kind!=='fixed') {
        const before=old.get(j.driver),after=retained.get(j.driver);
        updated.pivot=before.rotation.every((v,i)=>v===after.rotation[i]) ?
          j.pivot.map((v,i)=>v+(after.position[i]-before.position[i])) :
          worldPivot(after,localPivot(before,j.pivot));
      }
      joints.set(j.child,updated);
    }
    const bindings=previous.bindings.filter(({body,device})=>parts.some(p=>p.id===device &&
      (body===null || retained.get(body)?.helper===p.definition)));
    const result={...next,joints:[...joints.values()],bindings};
    if (previous.rigid && retained.has(previous.rigid.target)) result.rigid=structuredClone(previous.rigid);
    result.bindings=associate(result,parts);
    compile(result,parts);
    return result;
  }

  function associate({bodies,bindings},parts) {
    const linked=[],taken=new Set(),used=new Set();
    function bind(p,b) {
      if (!p || !b || p.definition!==b.helper || taken.has(b.id) || used.has(p.id))
        throw Error('A model assignment is stale or duplicated. Reassign or detach the model.');
      linked.push({device:p.id,body:b.id});
      taken.add(b.id);
      used.add(p.id);
    }
    for (const {device,body} of bindings) {
      if (body===null && !used.has(device) && parts.some(p=>p.id===device)) {
        used.add(device);
        linked.push({device,body});
      } else bind(parts.find(p=>p.id===device),bodies.find(b=>b.id===body));
    }
    for (const p of parts) {
      const exact=bodies.find(b=>b.id===(p.modelInstance||p.id) && b.helper===p.definition);
      if (exact && !taken.has(exact.id) && !used.has(p.id)) bind(p,exact);
    }
    for (const p of parts) if (!used.has(p.id)) {
      const matches=bodies.filter(b=>!taken.has(b.id) && b.helper===p.definition);
      if (matches.length===1 && parts.filter(q=>!used.has(q.id) && q.definition===p.definition).length===1) bind(p,matches[0]);
    }
    return linked;
  }
  function compile(assembly,parts) {
    const {bodies,joints}=assembly;
    const valid=id=>typeof id==='string' && /^[a-z0-9][a-z0-9_-]*$/.test(id);
    const vector=v=>Array.isArray(v) && v.length===3 && v.every(n=>Number.isFinite(n) && Math.abs(n)<1e6);
    if (assembly.version!==1 || !Array.isArray(bodies) || !bodies.length || !Array.isArray(joints) ||
        !Array.isArray(assembly.bindings) || !valid(assembly.source)) throw Error('Invalid assembly snapshot.');
    const ids=new Map();
    for (const b of bodies) {
      const hardware=b.owner && valid(b.owner) && /^[a-z0-9][a-z0-9_-]*\/(screw|insert)$/.test(b.id);
      if ((!valid(b.id) && !hardware) || ids.has(b.id) || !valid(b.part||b.helper) || !!b.part===!!b.helper ||
          !vector(b.position) || !vector(b.rotation) || (b.mass!=null && !DeckPhysical.validMass(b.mass))) throw Error('Invalid mechanical body '+b.id+'.');
      ids.set(b.id,b);
    }
    if (assembly.rigid!==undefined) validateLoad(assembly.rigid,ids);
    const bindings=associate(assembly,parts);
    const links=new Map();
    for (const j of joints) {
      if (!ids.has(j.child) || links.has(j.child) || j.parent && !ids.has(j.parent))
        throw Error('Each body needs one valid parent or a fixed base.');
      if (j.kind!=='fixed' && (!['prismatic','revolute'].includes(j.kind) ||
          !DeckCapabilities.current(ids.get(j.driver)?.helper)?.joint || !['X','Y','Z'].includes(j.axis) ||
          !vector(j.pivot) || !Number.isFinite(j.travel) || !j.travel || Math.abs(j.travel)>10000))
        throw Error('Check joint type, axis, pivot, travel and actuator body.');
      links.set(j.child,j);
    }
    const sorted=[],visiting=new Set(),seen=new Set();
    function visit(id) {
      if (seen.has(id)) return;
      if (visiting.has(id)) throw Error('A joint cannot depend on itself. Check the parent chain.');
      visiting.add(id);
      const joint=links.get(id)||{kind:'fixed',child:id,parent:''};
      if (joint.parent) visit(joint.parent);
      sorted.push(joint);
      seen.add(id);
      visiting.delete(id);
    }
    for (const id of ids.keys()) visit(id);
    // Intersect all joint stops on the same physical output shaft.
    const stops=driveLimits(joints);
    const limits=bindings.filter(b=>stops.has(b.body)).map(b=>({id:b.device,degrees:stops.get(b.body)}));
    return {bodies,bindings,joints:sorted,limits};
  }
  function driveLimits(joints) {
    const stops=new Map();
    for (const j of joints) {
      if (j.limits!==undefined) {
        const bounds=j.limits;
        if (j.kind==='fixed' || !Array.isArray(bounds) || bounds.length!==2 ||
            !bounds.every(n=>Number.isFinite(n) && Math.abs(n)<=10000) ||
            bounds[0]>0 || bounds[1]<0 || bounds[0]>=bounds[1])
          throw Error('Joint stops must include the neutral position with lower < upper.');
        const degrees=bounds.map(v=>v*90/j.travel);
        const [min,max]=stops.get(j.driver)||[-Infinity,Infinity];
        const interval=[Math.max(min,Math.min(...degrees)),Math.min(max,Math.max(...degrees))];
        if (interval[0]>=interval[1]) throw Error('Conflicting stops on '+j.driver+'.');
        stops.set(j.driver,interval);
      }
    }
    return stops;
  }
  function validateLoad(test,ids) {
    const vector=(v,max)=>Array.isArray(v) && v.length===3 && v.every(n=>Number.isFinite(n) && Math.abs(n)<=max);
    if (!test || test.version!==1 || !ids.has(test.target) || !['free','fixed'].includes(test.support) ||
        !vector(test.pointMm,1000) || !vector(test.forceN,100) || !vector(test.torqueMNm,5000) ||
        !Number.isFinite(test.gravity) || test.gravity<0 || test.gravity>20 ||
        !Number.isInteger(test.durationMs) || test.durationMs<1 || test.durationMs>60000)
      throw Error('Check the support, load point, force, torque, gravity and duration.');
  }
  // An explicit moving joint starts a link. Every fixed descendant is
  // integrated once with that link. Retain all instance IDs for picking,
  // sensors and loads. Independent fixed roots share the base.
  function links(rig) {
    const bodies=new Map(rig.bodies.map(b=>[b.id,b])),owner=new Map(),groups=new Map();
    for (const {child,parent,kind} of rig.joints) {
      const id=kind==='fixed'?(owner.get(parent)??'@base'):child;
      owner.set(child,id);
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(bodies.get(child));
    }
    return [...groups].map(([id,members])=>({id,members:members.map(b=>b.id),...DeckPhysical.properties(members)}));
  }
  function support(r) {
    const rig=r.mechanism,test=rig.test;
    // A mobile base already has its own support and contact dynamics.
    rig.spatial=!r.dc && !r.leg && !r.duo && !r.mobile?.enabled;
    if (!test) return;
    if (!rig.spatial) throw Error('Reset the rigid body test before using a drivetrain, floor or dedicated linkage.');
    if (test.support==='free') {
      if (r.terrain && !r.terrain.objects.some(o=>o.kind==='contact'))
        throw Error('Free flight in a scene needs a contact sphere. Add it with the base fixed or reset the scene.');
      if (r.drives?.some(d=>d.payloadG || d.loadMNm))
        throw Error('Use assembly masses and body loads in free flight. Remove separate servo tip masses and applied torques.');
      const [x,y,z,xy,xz,yz]=rig.properties.inertiaKgM2||[];
      if (!(x>0 && x*y>xy*xy && (x*y-xy*xy)*z+2*xy*xz*yz>x*yz*yz+y*xz*xz))
        throw Error('Free flight needs known mass with inertia about all three axes.');
    }
  }
  function prepare(assembly,parts) {
    const rig=compile(assembly,parts);
    rig.bodies=rig.bodies.map(b=>DeckPhysical.resolve(b,DeckPhysicalCatalog));
    rig.properties=DeckPhysical.properties(rig.bodies);
    rig.links=links(rig);
    if (assembly.rigid) rig.test=assembly.rigid;
    return rig;
  }
  function attach(assembly,resolved,routing,settings) {
    const rig=prepare(assembly,resolved.document.instances);
    rig.bindings=rig.bindings.filter(b=>resolved.active(b.device));
    settings.assembly=assembly;
    routing.mechanism=rig;
    return rig;
  }
  return {capture,captureResolved,validateModel,definition,editModel,compile,driveLimits,associate,refresh,prepare,attach,support};
})();

// Neutral coordinates and pose translations in mm. Generalized rates,
// accelerations, loads and central inertia tensors use SI units.
function DeckKinematics(rig,servos,dc,g=9.81) {
  const {bodies,bindings,joints,test}=rig;
  const R=DeckRigid();
  const {zero,unit,add,sub,dot,rotate,cross,scale,arm,point,velocity}=R;
  const rad=Math.PI/180,n=servos.length,free=test?.support==='free';
  const lookup=new Map(bodies.map(b=>[b.id,b]));
  const motors=new Map(bindings.map(b=>[b.body,servos.findIndex(p=>p.id===b.device)]));
  const shafts=new Map(bindings.map(b=>[b.body,dc?.shaft(b.device)]));
  const indices=new Map(joints.map((j,i)=>[j.child,i]));
  const sensors=new Map(bindings.map(b=>[b.device,indices.get(b.body)]));
  const nodes=joints.map(j=>{
    const b=lookup.get(j.child);
    return {j,b,axes:DeckBodyAxes(b.rotation),shaft:shafts.get(j.driver),
      parent:indices.get(j.parent),motor:motors.get(j.driver)??-1};
  });
  // Uncompiled draft poses and standalone shaft tests can also use the
  // same solver, with one body per link.
  const links=rig.links?rig.links.map(l=>({id:l.id,index:indices.get(l.members[0]),axes:unit,
    mass:l.massKg,center:l.centerMm,inertia:l.inertiaKgM2})):nodes.map(({b},index)=>{
    const {axes,centerMm:center,massKg:mass,localMm2}=DeckBodyFrame(b);
    return {id:b.id,index,axes,mass,center,inertia:mass?localMm2.map(v=>v*mass*1e-6):null};
  });
  const base={basis:unit,offset:zero,rate:zero,alpha:zero,origin:zero,a:zero,velocity:zero,path:[]};
  const anchor=free?rig.properties.centerMm:zero;
  const quaternion=[0,0,0,1];
  let root=base;
  function floating(basis,origin,speed,rate,a,alpha) {
    // Translation and spin about a material reference on the base.
    // These six coordinates share the same matrix as all the joints.
    const path=Array.from({length:6},(_,k)=>({i:n+k,axis:unit[k%3],origin,rev:k>=3}));
    return {basis,origin,offset:sub(origin,rotate(basis,anchor)),velocity:speed,rate,a,alpha,path};
  }
  if (free) root=floating(unit,anchor,zero,zero,zero,zero);
  const acceleration=(p,x)=>R.acceleration(p.a,p.rate,p.alpha,arm(x,p.origin));
  function solve(q,v,acc,start=root) {
    const poses=[];
    for (const {j,parent,motor:i,shaft} of nodes) {
      const p=poses[parent]||start;
      if (j.kind==='fixed' || i<0 && !shaft) {poses.push(p);continue;}
      const k='XYZ'.indexOf(j.axis),rev=j.kind==='revolute';
      const speed=shaft?shaft.w*shaft.sign:v[i];
      const ratio=j.travel/90,value=(shaft?shaft.theta*shaft.sign:q[i])/rad*ratio;
      const axis=scale(p.basis[k],rev?ratio:ratio*.001/rad);
      let {basis,offset,rate,alpha}=p,origin,a,linear;
      if (rev) {
        origin=point(p,j.pivot);
        a=acceleration(p,origin);
        linear=velocity(p,origin);
        const spin=scale(axis,speed);
        alpha=add(add(alpha,cross(rate,spin)),axis,acc?.[i]||0);
        rate=add(rate,spin);
        const c=Math.cos(value*rad),s=Math.sin(value*rad);
        basis=unit.map(col=>rotate(p.basis,R.turn(col,k,c,s)));
        offset=sub(origin,rotate(basis,j.pivot));
      } else {
        origin=offset=add(offset,basis[k],value);
        linear=add(velocity(p,origin),axis,speed);
        a=add(add(acceleration(p,origin),cross(rate,axis),2*speed),axis,acc?.[i]||0);
      }
      poses.push({basis,offset,origin,rate,alpha,a,velocity:linear,value,path:shaft?p.path:p.path.concat({i,axis,origin,rev})});
    }
    return poses;
  }
  const axesAt=(p,node)=>node.axes===unit?p.basis:node.axes.map(axis=>rotate(p.basis,axis));
  const linear=(joint,x)=>joint.rev?cross(joint.axis,arm(x,joint.origin)):joint.axis;
  const target=test && indices.get(test.target);
  const application=test && add(nodes[target].b.position,rotate(nodes[target].axes,test.pointMm));
  let force=zero,couple=zero,appliedAt=zero;
  function load(q,v,M,rhs,gravity,us=0) {
    // The IMU retains the previous step's actual acceleration. Only
    // velocity bias belongs on the right hand side of the next solve.
    const poses=solve(q,v,null,free?{...root,a:zero,alpha:zero}:root);
    for (const link of links) {
      const p=poses[link.index],mass=link.mass;
      if (!mass || !p.path.length) continue;
      const center=point(p,link.center);
      const I=R.tensor(axesAt(p,link),link.inertia);
      const torque=R.torque(I,p.rate,p.alpha),bias=acceleration(p,center);
      const columns=p.path.map(j=>{
        const w=j.rev?j.axis:zero;
        return {i:j.i,w,u:linear(j,center),moment:I(w)};
      });
      // Multiple joints may share a shaft. Retain the cross terms between
      // their columns, including off-diagonal inertia and nested sliders.
      for (const {i,u,w} of columns) {
        const weight=-g*mass*u[2];
        rhs[i]+=weight-mass*dot(bias,u)-dot(w,torque);
        gravity[i]+=weight;
        for (const col of columns) M[i][col.i]+=mass*dot(u,col.u)+dot(w,col.moment);
      }
    }
    if (test) {
      const p=poses[target],active=us<test.durationMs*1000;
      appliedAt=point(p,application);
      force=active?test.forceN:zero;
      couple=active?scale(test.torqueMNm,.001):zero;
      for (const j of p.path)
        rhs[j.i]+=dot(linear(j,appliedAt),force)+(j.rev?dot(j.axis,couple):0);
    }
  }

  // Centroidal quantities use the actual moving links. Aggregate angular
  // momentum is about the moving center of mass, never the assembly origin.
  function totals(poses,inertia) {
    let mass=0,sum=zero,momentum=zero,kinetic=0;
    const bodies=[];
    for (const link of links) {
      if (!link.mass) continue;
      const p=poses[link.index],center=point(p,link.center),v=velocity(p,center);
      const I=R.tensor(axesAt(p,link),link.inertia),spin=I(p.rate);
      mass+=link.mass;
      sum=add(sum,center,link.mass);
      momentum=add(momentum,v,link.mass);
      const energy=.5*(link.mass*dot(v,v)+dot(p.rate,spin));
      kinetic+=energy;
      bodies.push({id:link.id,center,v,rate:p.rate,mass:link.mass,I,spin,energy});
    }
    if (!mass) return null;
    const center=scale(sum,1/mass),speed=scale(momentum,1/mass);
    let angular=zero;
    for (const b of bodies) {
      const r=arm(b.center,center);
      angular=add(add(angular,b.spin),cross(r,sub(b.v,speed)),b.mass);
      if (inertia) for (let j=0;j<3;j++) {
        const column=add(b.I(unit[j]),cross(r,cross(unit[j],r)),b.mass);
        for (let i=j;i<3;i++) inertia[i][j]+=column[i];
      }
    }
    return {mass,center,speed,angular,kinetic,bodies};
  }
  // Integrate external linear and angular impulse separately. After joint
  // integration, correct only the six free coordinates for discretization
  // drift. Internal actuation and stop impulses cannot propel a free robot.
  const projection=free && DeckMassSystem(3);
  let centroid=anchor,translation=zero,momentum=zero;
  function contacts(q,v,system,scene,dt,time,bound) {
    if (!scene.links.length) return scene.step(dt,time);
    const poses=solve(q,v);
    const speeds=free?[...v,...root.velocity,...root.rate]:v;
    sync(q,v,scene,poses);
    for (const shape of scene.links) {
      const pose=poses[indices.get(shape.part)];
      shape.axis=(at,dir)=>{
        const row=new Float64Array(speeds.length);
        for (const j of pose.path) row[j.i]+=dot(linear(j,at),dir);
        return DeckContactAxis(system,row,speeds,1,free?impulse=>{
          translation=add(translation,dir,impulse/rig.properties.massKg);
          momentum=add(momentum,cross(arm(at,centroid),dir),impulse);
        }:null);
      };
    }
    scene.step(dt,time,null,()=>system.constrain(bound));
  }
  function sync(q,v,scene,poses) {
    if (!scene?.links.length) return;
    poses??=solve(q,v);
    for (const shape of scene.links) {
      const p=poses[indices.get(shape.part)];
      shape.p=point(p,shape.rest);
      shape.v=velocity(p,shape.p);
      shape.spin=p.rate;
    }
  }
  function advance(q,v,delta,dt) {
    if (!free) return;
    const a=scale(force,1/rig.properties.massKg);
    a[2]-=g;
    momentum=add(momentum,add(couple,cross(arm(appliedAt,centroid),force)),dt);
    centroid=add(centroid,add(translation,a,.5*dt),dt*1000);
    translation=add(translation,a,dt);
    const dv=delta.slice(n,n+3),dw=delta.slice(n+3,n+6);
    R.integrate(quaternion,add(root.rate,dw,.5),dt,true);
    const rows=R.rows(quaternion),basis=unit.map(axis=>R.map(rows,axis));
    const rate=add(root.rate,dw),speed=add(root.velocity,dv);
    const predicted=floating(basis,centroid,speed,rate,zero,zero);
    projection.matrix.fill(0);
    const current=totals(solve(q,v,null,predicted),projection.rows);
    projection.rhs.set(sub(momentum,current.angular));
    projection.solve();
    const omega=add(rate,projection.rhs);
    const origin=add(centroid,sub(centroid,current.center));
    const corrected=add(add(speed,sub(translation,current.speed)),cross(projection.rhs,arm(origin,centroid)));
    if (Math.hypot(...omega)>1000 || Math.hypot(...corrected)>10000)
      throw Error('Unstable free motion. Reduce the load or check the mass distribution.');
    root=floating(basis,origin,corrected,omega,scale(sub(corrected,root.velocity),1/dt),scale(sub(omega,root.rate),1/dt));
  }
  const history=[];
  const mounted=bindings.some(b=>lookup.get(b.body)?.helper==='electronics_mpu6050_gy521_compact');
  function remember(us,q,v,acc) {
    if (!mounted) return;
    history.push({us,q:q.slice(),v:v.slice(),acc:acc.slice(),root});
    while (history.length>1 && history[1].us<us-256000) history.shift();
  }
  function sample(id,us,rates) {
    const index=sensors.get(id);
    if (index==null) return null;
    const s=history.findLast(sample=>sample.us<=us);
    const p=s?solve(s.q,s.v,s.acc,s.root)[index]:base;
    const node=nodes[index],axes=axesAt(p,node);
    const specific=acceleration(p,point(p,node.b.position));
    specific[2]+=g;
    return {gyro:axes.map((axis,i)=>dot(axis,p.rate)/rad+rates[i]),accel:axes.map(axis=>dot(axis,specific)/9.81)};
  }
  function snapshot(q,v,poses=solve(q,v)) {
    return poses.map((p,i)=>{
      const {b,j,motor}=nodes[i];
      return {id:b.id,basis:p.basis,offset:p.offset,value:j.kind==='fixed' || motor<0 && !nodes[i].shaft?0:p.value,
        rate:scale(p.rate,1/rad),position:point(p,b.position)};
    });
  }
  function state(q,v,us) {
    const poses=solve(q,v),mechanism=snapshot(q,v,poses);
    if (!rig.spatial) return {mechanism};
    const body=totals(poses);
    if (!body) return {mechanism};
    const {mass,center,speed,angular,kinetic}=body;
    const active=test && us<test.durationMs*1000;
    const rigid={center,speed:scale(speed,1000),rate:scale(root.rate,1/rad),angular:scale(angular,1000),
      kinetic:kinetic*1000,potential:mass*g*center[2],force:active?test.forceN:zero,
      torque:active?test.torqueMNm:zero,loadPoint:test?point(poses[target],application):null,
      links:body.bodies.map(b=>({id:b.id,center:b.center,speed:scale(b.v,1000),rate:scale(b.rate,1/rad),kinetic:b.energy*1000}))};
    return {mechanism,rigid};
  }
  function mount(id,q,v) {
    const index=sensors.get(id);
    if (index==null) return null;
    const node=nodes[index],p=solve(q,v)[index],basis=axesAt(p,node);
    return {origin:point(p,node.b.position),basis,dir:basis[2],
      angle:Math.atan2(basis[0][1],basis[0][0])/rad};
  }
  return {load,advance,contacts,sync,remember,sample,snapshot,state,mount,free};
}

// A mechanical coordinate belongs to a shaft, including when several links
// share the drive. Omitted shafts stay locked at their neutral positions.
function DeckShafts(rig,allowed=()=>true) {
  const limits=DeckMechanism.driveLimits(rig.joints);
  const shafts=[...new Set(rig.joints.filter(j=>j.kind!=='fixed' && allowed(j.driver)).map(j=>j.driver))];
  const bindings=shafts.map(body=>({body,device:body}));
  const tree=(test,g)=>DeckKinematics({...rig,bindings,test},shafts.map(id=>({id})),undefined,g);
  function range(joint) {
    const bounds=limits.get(joint.driver)||[-90,90];
    return bounds.map(v=>v*joint.travel/90).sort((a,b)=>a-b);
  }
  return {shafts,tree,range,limits};
}

// Prescribed displacement, independent of wiring, mass, loads and time.
function DeckPrescribedMotion(rig) {
  const axes=DeckShafts(rig);
  const {shafts,range}=axes,tree=axes.tree();
  const zero=shafts.map(()=>0);
  function sample(joint,value) {
    if (!Number.isFinite(value)) throw Error('Enter a finite joint position.');
    const [min,max]=range(joint);
    const radians=Math.max(min,Math.min(max,value))*Math.PI/(2*joint.travel);
    return tree.snapshot(shafts.map(id=>id===joint.driver?radians:0),zero);
  }
  return {range,sample};
}
