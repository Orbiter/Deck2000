'use strict';

// A saved circuit owns a copy of the neutral placements, so editing the
// original assembly cannot silently change a recording. All units are mm,
// degrees and grams. A fastener joint alone never implies a movable axis.
const DeckMechanism=(()=>{
  function capture(model,source,parts,pages) {
    // Resolve the same installed hardware and cover as the model viewer.
    // The source ID selects the variant namespace for personal copies.
    const file=DeckCatalog.personalModel({...model,id:source},null).files.json;
    const owners=new Map();
    for (const j of model.mechanics?.joints||[]) {
      owners.set(j.id+'/screw',j.through.instance);
      owners.set(j.id+'/insert',j.seat.instance);
    }
    const bodies=file.layers.map(({instance})=>{
      const {id,part,helper,variant,position,rotation,color}=instance;
      const mass=variant?null:pages[part||helper]?.mass;
      return {id,...(part?{part}:{helper}),...(variant?{variant}:{}),...(color?{color}:{}),
        ...(owners.has(id)?{owner:owners.get(id)}:{}),
        position:[...position],rotation:[...rotation],mass:mass?{grams:mass.grams,status:mass.status}:null};
    });
    const assembly={version:1,name:model.name,model:model.id,source,bodies,bindings:[],joints:[]};
    if (file.cover && (file.cover.rat || bodies.some(b=>file.cover.parts.includes(b.id)))) assembly.cover=file.cover;
    for (const b of bodies) if (b.owner) assembly.joints.push({child:b.id,parent:b.owner,kind:'fixed'});
    // Personal copies keep the original rig where the same bodies still
    // exist. The copy's ID and placements always remain its own.
    if (source!==model.id && Object.hasOwn(modelCatalog,source)) {
      const template=capture(modelCatalog[source],source,[],pages);
      return refresh(template,assembly,parts);
    }
    // A reference linkage expressed in exactly the same data as user joints.
    if (model.id==='robot-pan-tilt') {
      const tilted=new Set(['tilt-horn','pivot','pivot-nut','camera']);
      const fixed=new Set(['base','pan','left','right']);
      for (const {id} of model.instances) {
        if (fixed.has(id)) continue;
        if (id==='deck' || id==='cradle') {
          const pan=id==='deck';
          assembly.joints.push({child:id,parent:pan?'pan':'tilt',kind:'revolute',
            pivot:pan?[0,0,28.9]:[-27.1,0,68],axis:pan?'Z':'X',driver:pan?'pan':'tilt',travel:90});
        } else assembly.joints.push({child:id,parent:tilted.has(id)?'cradle':'deck',kind:'fixed'});
      }
    }
    // The horn centers in the neutral assembly define the bearing axes.
    function hinge(driver,horn,child,axis,travel) {
      const pivot=bodies.find(b=>b.id===horn).position;
      assembly.joints.push({child,parent:driver,kind:'revolute',pivot:[...pivot],axis,driver,travel},
        {child:horn,parent:child,kind:'fixed'});
    }
    if (model.id==='robot-twin-gripper') {
      hinge('servo-a','horn-a','claw-a','Z',90);
      hinge('servo-b','horn-b','claw-b','Z',-90);
    }
    if (model.id==='chick') {
      // The moving assemblies and pivots match the PIP assembly drawing.
      const turn=(child,parent,driver,axis,pivot)=>assembly.joints.push(
        {child,parent,driver,axis,pivot,travel:90,kind:'revolute'});
      turn('neck-yoke','pan','pan','Z',[0,19,90.9]);
      turn('head-shell','neck-tilt','neck-tilt','X',[0,17,114]);
      turn('beak-jaw','head-jaw','head-jaw','X',[0,-25,121.8]);
      turn('cam','drive','drive','Y',[0,-6.5,27]);
      for (const {id} of model.instances) {
        if (['neck-yoke','head-shell','beak-jaw'].includes(id)) continue;
        const parent=id.startsWith('beak-')?'beak-jaw':id.startsWith('head-')?'head-shell':
          id.startsWith('neck-')?'neck-yoke':null;
        if (parent) assembly.joints.push({child:id,parent,kind:'fixed'});
      }
    }
    if (model.id==='robot-stride') for (const leg of ['front-left','front-right','rear-left','rear-right']) {
      hinge(leg+'-hip',leg+'-hip-horn',leg+'-link','X',90);
      assembly.joints.push({child:leg+'-knee',parent:leg+'-link',kind:'fixed'});
      hinge(leg+'-knee',leg+'-knee-horn',leg+'-lever','X',90);
    }
    if (['rat01','rat01-mini','rat01-sprint'].includes(model.id)) {
      const mini=model.id==='rat01-mini';
      for (const axle of mini?['front-','rear-']:[]) {
        for (const side of ['left','right']) {
          const key=axle+side;
          assembly.joints.push({child:key+'-tire',parent:key+'-rim',kind:'fixed'});
        }
      }
      for (const motor of bodies.filter(b=>['motor_n20','motor_tt_dual_shaft'].includes(b.helper))) {
        const wheel=bodies.find(b=>b.id===motor.id.replace(/-motor$/,mini?'-rim':'-wheel'));
        if (wheel) assembly.joints.push({child:wheel.id,parent:motor.id,driver:motor.id,
          kind:'revolute',pivot:wheel.position.slice(),axis:'X',travel:90});
      }
    }
    assembly.bindings=associate(assembly,parts);
    return assembly;
  }
  function refresh(previous,next,parts) {
    const old=new Map(previous.bodies.map(b=>[b.id,b]));
    const retained=new Map();
    for (const b of next.bodies) {
      const was=old.get(b.id);
      if (!was || b.part!==was.part || b.helper!==was.helper || b.variant!==was.variant) continue;
      retained.set(b.id,b);
      if (was.override) {
        b.mass=was.mass && {...was.mass};
        b.override=true;
      }
    }
    // New bodies inherit applicable presets. Explicit user joints win for
    // retained bodies. A removed parent or drive cannot be reused by name.
    const joints=new Map(next.joints.map(j=>[j.child,j]));
    for (const j of previous.joints) {
      const child=retained.get(j.child);
      if (!child || child.owner) continue;
      if (j.parent && !retained.has(j.parent) || j.driver && !retained.has(j.driver)) {
        joints.delete(j.child);
        continue;
      }
      const updated={...j};
      if (j.kind!=='fixed') {
        // Pivots are in neutral assembly axes. Translate the axis with
        // its motor, retaining the manually placed offset from that body.
        const before=old.get(j.driver),after=retained.get(j.driver);
        updated.pivot=j.pivot.map((v,i)=>v+(after.position[i]-before.position[i]));
      }
      joints.set(j.child,updated);
    }
    const bindings=previous.bindings.filter(({body,device})=>parts.some(p=>p.id===device &&
      (body===null || retained.get(body)?.helper===p.definition)));
    const result={...next,joints:[...joints.values()],bindings};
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
          !vector(b.position) || !vector(b.rotation) || (b.mass && (!Number.isFinite(b.mass.grams) ||
          b.mass.grams<=0 || !['measured','estimated'].includes(b.mass.status)))) throw Error('Invalid mechanical body '+b.id+'.');
      ids.set(b.id,b);
    }
    const bindings=associate(assembly,parts);
    const stops=new Map();
    const links=new Map();
    for (const j of joints) {
      if (!ids.has(j.child) || links.has(j.child) || j.parent && !ids.has(j.parent))
        throw Error('Each body needs one valid parent or a fixed base.');
      if (j.kind!=='fixed' && (!['prismatic','revolute'].includes(j.kind) ||
          !['motor_sg90','motor_rds3218','motor_n20','motor_n20_encoder','motor_n20_m4_55','motor_tt_dual_shaft','motor_jgy370'].includes(ids.get(j.driver)?.helper) || !['X','Y','Z'].includes(j.axis) ||
          !vector(j.pivot) || !Number.isFinite(j.travel) || !j.travel || Math.abs(j.travel)>10000))
        throw Error('Check joint type, axis, pivot, travel and actuator body.');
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
    const limits=bindings.filter(b=>stops.has(b.body)).map(b=>({id:b.device,degrees:stops.get(b.body)}));
    return {bodies,bindings,joints:sorted,limits};
  }
  // Columns of Rz Ry Rx, the fixed-axis convention used by placeInstance.
  function axes(rotation) {
    const [x,y,z]=rotation.map(v=>v*Math.PI/180);
    const [a,b,c]=[x,y,z].map(Math.cos),[d,e,f]=[x,y,z].map(Math.sin);
    return [[b*c,b*f,-e],[c*e*d-a*f,f*e*d+a*c,b*d],[c*e*a+f*d,f*e*a-c*d,b*a]];
  }
  function physical(b) {
    const key=b.part||b.helper;
    const shape=b.variant?null:DeckServoShapes[key];
    const nominal=Object.hasOwn(DeckServoNominal,key)?DeckServoNominal[key]:null;
    const mass=b.mass || (!b.override && nominal?{grams:nominal,status:'estimated'}:null);
    return {...b,shape,mass};
  }
  // Aggregate in assembly coordinates using the parallel axis theorem.
  // Never count an unknown body as a measured zero or invent its inertia.
  function properties(bodies) {
    const pairs=[[0,0],[1,1],[2,2],[0,1],[0,2],[1,2]];
    const unknown=[],approximate=[],members=[];
    let massKg=0;
    for (const b of bodies) {
      if (!b.mass) {unknown.push(b.id);continue;}
      if (!b.shape) approximate.push(b.id);
      const R=axes(b.rotation),m=b.mass.grams/1000;
      const p=b.position.map((v,i)=>R.reduce((s,col,k)=>s+col[i]*(b.shape?.[k]||0),v));
      members.push({R,m,p,shape:b.shape});
      massKg+=m;
    }
    const centerMm=massKg?[0,1,2].map(i=>members.reduce((s,t)=>s+t.m*t.p[i],0)/massKg):null;
    const inertiaKgM2=massKg?pairs.map(([i,j])=>members.reduce((sum,{R,m,p,shape})=>{
      const d=p.map((v,k)=>v-centerMm[k]);
      const term=(i===j?d.reduce((s,v)=>s+v*v,0):0)-d[i]*d[j];
      const local=shape?pairs.reduce((s,[u,v],k)=>s+shape[k+3]*
        (R[u][i]*R[v][j]+(u===v?0:R[v][i]*R[u][j])),0):0;
      return sum+m*(local+term)*1e-6;
    },0)):null;
    return {massKg,centerMm,inertiaKgM2,unknown,approximate};
  }
  function prepare(assembly,parts) {
    const rig=compile(assembly,parts);
    rig.bodies=rig.bodies.map(physical);
    rig.properties=properties(rig.bodies);
    return rig;
  }
  // The circuit remains the project root. Program assignments and trials
  // are already keyed by its stable design ID, independent of model names.
  function link(settings,assembly,parts) {
    const next={...settings};
    const old=settings?.assembly;
    if (old?.source!==assembly?.source) {
      delete next.mobile;
      delete next.duo;
    }
    if (!assembly) {
      delete next.assembly;
      delete next.followModel;
      next.components=!['robot-duo','robot-stride'].includes(old?.source);
      return next;
    }
    compile(assembly,parts);
    const count=id=>parts.filter(p=>p.definition===id).length;
    const duo=assembly.source==='robot-duo' && count('electronics_raspberry_pi_pico2')===1 && count('motor_sg90')===6;
    const stride=assembly.source==='robot-stride' && count('electronics_arduino_nano_v3')===1 && count('motor_sg90')===8;
    next.assembly=assembly;
    next.components=!(duo || stride);
    if (duo && !next.duo) next.duo={cycles:1,scale:.25,leg:DeckRobotSettings.defaults()};
    if (old?.model!==assembly.model) next.followModel=!!assembly.updated;
    return next;
  }
  return {capture,compile,associate,refresh,axes,prepare,properties,link};
})();

// World-space joint kinematics and rigid body dynamics. Neutral placements
// are in mm. Jacobians, gravity, moments and accelerations use SI units.
function DeckKinematics({bodies,bindings,joints},servos,dc,g=9.81) {
  const rad=Math.PI/180,unit=[[1,0,0],[0,1,0],[0,0,1]],zero=[0,0,0];
  const add=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const rotate=(basis,v)=>basis.reduce((sum,col,i)=>add(sum,col,v[i]),zero);
  const frame=(index,angle)=>{
    const a=angle*rad,c=Math.cos(a),s=Math.sin(a);
    const b=(index+1)%3,d=(index+2)%3;
    const basis=unit.slice();
    basis[b]=add(unit[b].map(n=>n*c),unit[d],s);
    basis[d]=add(unit[d].map(n=>n*c),unit[b],-s);
    return basis;
  };
  const lookup=new Map(bodies.map(b=>[b.id,b]));
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  const scale=(v,s)=>v.map(x=>x*s);
  const arm=(point,origin)=>scale(add(point,origin,-1),.001);
  const motors=new Map(bindings.map(b=>[b.body,servos.findIndex(p=>p.id===b.device)]));
  const shafts=new Map(bindings.map(b=>[b.body,dc?.shaft(b.device)]));
  const indices=new Map(joints.map((j,i)=>[j.child,i]));
  const sensors=new Map(bindings.map(b=>[b.device,indices.get(b.body)]));
  const nodes=joints.map(j=>{
    const b=lookup.get(j.child);
    const axes=b.rotation.reduceRight((basis,angle,i)=>frame(i,angle).map(v=>rotate(basis,v)),unit);
    const local=b.shape?.slice(0,3)||zero;
    const center=add(b.position,rotate(axes,local));
    const mass=(b.mass?.grams||0)*.001;
    const inertia=(b.shape?.slice(3)||[0,0,0,0,0,0]).map(n=>n*mass*1e-6);
    return {j,b,axes,center,mass,inertia,shaft:shafts.get(j.driver),parent:indices.get(j.parent),motor:motors.get(j.driver)??-1};
  });
  const base={basis:unit,offset:zero,rate:zero,alpha:zero,origin:zero,a:zero,path:[]};
  function acceleration(p,point) {
    const r=arm(point,p.origin);
    return add(add(p.a,cross(p.alpha,r)),cross(p.rate,cross(p.rate,r)));
  }
  function solve(q,v,acc) {
    const poses=[];
    for (const {j,parent,motor:i,shaft} of nodes) {
      const p=poses[parent]||base;
      if (j.kind==='fixed' || i<0 && !shaft) {poses.push(p);continue;}
      const k='XYZ'.indexOf(j.axis),rev=j.kind==='revolute';
      const speed=shaft?shaft.w*shaft.sign:v[i];
      const ratio=j.travel/90,value=(shaft?shaft.theta*shaft.sign:q[i])/rad*ratio;
      const axis=scale(p.basis[k],rev?ratio:ratio*.001/rad);
      let {basis,offset,rate,alpha}=p,origin,a;
      if (rev) {
        origin=add(offset,rotate(basis,j.pivot));
        a=acceleration(p,origin);
        const spin=scale(axis,speed);
        alpha=add(add(alpha,cross(rate,spin)),axis,acc?.[i]||0);
        rate=add(rate,spin);
        basis=frame(k,value).map(col=>rotate(p.basis,col));
        offset=add(origin,rotate(basis,j.pivot),-1);
      } else {
        origin=offset=add(offset,basis[k],value);
        a=add(add(acceleration(p,origin),cross(rate,axis),2*speed),axis,acc?.[i]||0);
      }
      poses.push({basis,offset,origin,rate,alpha,a,value,path:shaft?p.path:p.path.concat({i,axis,origin,rev})});
    }
    return poses;
  }
  // Apply the local inertia tensor after rotating the body's neutral axes.
  function tensor(p,node) {
    const axes=node.axes.map(axis=>rotate(p.basis,axis));
    const [xx,yy,zz,xy,xz,yz]=node.inertia;
    return w=>{
      const [x,y,z]=axes.map(u=>dot(w,u));
      return rotate(axes,[xx*x+xy*y+xz*z,xy*x+yy*y+yz*z,xz*x+yz*y+zz*z]);
    };
  }
  function load(q,v,M,rhs,gravity) {
    const poses=solve(q,v);
    for (let k=0;k<nodes.length;k++) {
      const p=poses[k],node=nodes[k],mass=node.mass;
      if (!mass || !p.path.length) continue;
      const center=add(p.offset,rotate(p.basis,node.center));
      const I=tensor(p,node);
      const torque=add(I(p.alpha),cross(p.rate,I(p.rate)));
      const bias=acceleration(p,center);
      const columns=p.path.map(({i,axis,origin,rev})=>{
        const w=rev?axis:zero;
        const u=rev?cross(w,arm(center,origin)):axis;
        return {i,w,u,moment:I(w)};
      });
      // Jᵀ m J and Jᵀ I J include every moving ancestor. Repeated indices
      // represent several parts driven by one shaft and sum into one row.
      for (const {i,u,w} of columns) {
        const weight=-g*mass*u[2];
        rhs[i]+=weight-mass*dot(bias,u)-dot(w,torque);
        gravity[i]+=weight;
        for (const col of columns) M[i][col.i]+=mass*dot(u,col.u)+dot(w,col.moment);
      }
    }
  }
  const history=[];
  const mounted=bindings.some(b=>lookup.get(b.body)?.helper==='electronics_mpu6050_gy521_compact');
  function remember(us,q,v,acc) {
    if (!mounted) return;
    history.push({us,q:q.slice(),v:v.slice(),acc:acc.slice()});
    // The MPU divider can put a sample up to 256 ms in the past.
    while (history.length>1 && history[1].us<us-256000) history.shift();
  }
  function sample(id,us,rates) {
    const index=sensors.get(id);
    if (index==null) return null;
    const s=history.findLast(sample=>sample.us<=us);
    const p=s?solve(s.q,s.v,s.acc)[index]:base;
    const node=nodes[index],axes=node.axes.map(axis=>rotate(p.basis,axis));
    const force=acceleration(p,add(p.offset,rotate(p.basis,node.b.position)));
    force[2]+=g;
    return {gyro:axes.map((axis,i)=>dot(axis,p.rate)/rad+rates[i]),accel:axes.map(axis=>dot(axis,force)/9.81)};
  }
  function snapshot(q,v) {
    return solve(q,v).map((p,i)=>{
      const {b,j,motor}=nodes[i];
      return {id:b.id,basis:p.basis,offset:p.offset,value:j.kind==='fixed' || motor<0 && !nodes[i].shaft?0:p.value,
        rate:scale(p.rate,1/rad),position:add(p.offset,rotate(p.basis,b.position))};
    });
  }
  function mount(id,q,v) {
    const index=sensors.get(id);
    if (index==null) return null;
    const node=nodes[index],p=solve(q,v)[index];
    const basis=node.axes.map(axis=>rotate(p.basis,axis));
    return {origin:add(p.offset,rotate(p.basis,node.b.position)),basis,dir:basis[2],
      angle:Math.atan2(basis[0][1],basis[0][0])/rad};
  }
  return {load,remember,sample,snapshot,mount};
}
