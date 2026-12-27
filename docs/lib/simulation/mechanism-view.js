'use strict';

function DeckMechanismPanel(el,add,change,selection,signal) {
  const box=el('assembly'),model=el('model'),child=el('child'),kind=el('joint-kind');
  const error=message=>{el('model-error').textContent=message;};
  const rigid=DeckRigidPanel(el,add,save);
  const choices=new Map(),dims=['x','y','z'];
  let settings,assembly,rig,parts,preview,epoch=0,fields=[],selected,listing=0;
  let plane='XY',lastRevision,editing=false,constrained=false,axle;
  const choice=(select,text,value)=>select.add(new Option(text,value));
  const personal=()=>DeckFiles.isDesignId(assembly?.model);
  function revision() {
    const current=choices.get(assembly?.model);
    el('linked').hidden=!change || !personal();
    el('sync-model').disabled=!assembly || !current;
    el('link-model').disabled=!model.value || assembly?.model===model.value;
    if (!personal()) return;
    el('follow-model').checked=!!settings?.followModel;
    el('edit-model').href='user_models.html?edit='+assembly.model;
    el('edit-model').hidden=!current;
    el('revision').textContent=!current?'Source unavailable. The saved snapshot is still usable.':
      assembly.updated===current.updated?'Up to date · '+assembly.name:
      'Saved model changed. Update to keep compatible joints, assignments and mass overrides.';
  }
  async function refresh() {
    const request=++listing,version=epoch;
    try {
      await DeckModules.loadModels();
      const store=DeckDesignStore.open(await window.vfsReady,'models',DeckCatalog.validatePersonalModel);
      const {entries,errors}=await store.list();
      if (request!==listing || version!==epoch) return;
      const previous=model.value;
      choices.clear();
      model.replaceChildren();
      function option(m,source,prefix,updated) {
        choices.set(m.id,{m,source,updated});
        choice(model,prefix+' · '+m.name,m.id);
      }
      for (const {data} of entries) option(data.model,data.source||data.id,'Mine',data.updated);
      for (const m of Object.values(modelCatalog)) option(m,m.id,'Deck2000');
      model.value=[previous,assembly?.model,selected,'robot-pan-tilt'].find(id=>choices.has(id));
      revision();
      if (errors.length) error(errors[0]);
      const latest=choices.get(assembly?.model);
      const stamp=assembly?.model+'/'+latest?.updated;
      // Do not reapply a revision the user has just undone. A model change
      // invalidates a run like any other undoable circuit edit.
      if (latest?.updated && settings?.followModel && lastRevision!==stamp) {
        lastRevision=stamp;
        if (assembly.updated!==latest.updated && !editing) attach(latest,true);
      }
    } catch (e) {if (request===listing) error(e.message);}
  }
  box.ontoggle=()=>{if (box.open && change) refresh();};
  if (change) window.addEventListener('focus',()=>{if (parts && (box.open || personal())) refresh();},{signal});
  function save(next) {
    try {
      change(DeckRobotProject.link(settings,next,parts));
    } catch (e) {error(e.message);}
  }
  function attach(pick,update=false) {
    if (!pick) return error('Select an available model first.');
    try {
      selected=pick.m.id;
      const next=DeckMechanism.capture(pick.m,pick.source,parts,DeckPages.entries);
      if (pick.updated) next.updated=pick.updated;
      if (update) {
        const merged=DeckMechanism.refresh(assembly,next,parts);
        const lost=assembly.joints.filter(j=>(j.parent || j.driver) && !j.child.includes('/') &&
          !merged.joints.some(k=>k.child===j.child && k.driver===j.driver && k.parent===j.parent));
        if (lost.length && !confirm('Removed or replaced parts affect '+lost.map(j=>j.child).join(', ')+'. Update and discard these joints?')) return;
        save(merged);
      } else save(next);
    } catch(e) {error(e.message);}
  }
  el('components').onchange=()=>{
    if (!assembly) change({...settings,components:el('components').checked});
  };
  model.onchange=revision;
  el('detach').onclick=()=>save(null);
  el('link-model').onclick=()=>attach(choices.get(model.value));
  el('sync-model').onclick=()=>attach(choices.get(assembly.model),true);
  el('follow-model').onchange=()=>{
    lastRevision=null;
    change({...settings,followModel:el('follow-model').checked});
  };

  function draft() {
    const joint={child:child.value,parent:el('parent').value,kind:kind.value};
    if (joint.kind!=='fixed') {
      Object.assign(joint,{driver:el('driver').value,axis:el('axis').value,
        pivot:dims.map(v=>parseFloat(el('pivot-'+v).value)),travel:parseFloat(el('travel').value)});
      if (el('min').value || el('max').value) joint.limits=['min','max'].map(id=>parseFloat(el(id).value));
    }
    const original=rig.bodies.find(b=>b.id===child.value).mass;
    const grams=el('body-mass').value;
    const mass=grams===''?null:{grams:Number(grams),status:el('mass-source').value};
    const changed=original?.grams!==mass?.grams || original?.status!==mass?.status;
    const bodies=assembly.bodies.map(b=>b.id===child.value && changed?{...b,mass,override:true}:b);
    const joints=assembly.joints.filter(j=>j.child!==child.value);
    joints.push(joint);
    return {...assembly,bodies,joints};
  }
  function edit() {
    const body=rig.bodies.find(b=>b.id===child.value);
    if (!body) return;
    editing=false;
    error('');
    el('body-mass').value=body.mass?.grams??'';
    el('mass-source').value=body.mass?.status||'estimated';
    const j=rig.joints.find(j=>j.child===child.value);
    kind.value=j.kind;
    kind.disabled=constrained;
    el('parent').replaceChildren();
    choice(el('parent'),constrained?'Torso':'World','');
    for (const b of rig.bodies) if (!b.owner && b!==body) choice(el('parent'),b.id,b.id);
    el('parent').value=j.parent||'';
    if (j.driver) el('driver').value=j.driver;
    el('axis').value=j.axis||'Z';
    el('travel').value=j.travel??90;
    el('min').value=j.limits?.[0]??'';
    el('max').value=j.limits?.[1]??'';
    el('scrub').value=0;
    dims.forEach((v,i)=>{el('pivot-'+v).value=(j.pivot||body.position)[i];});
    renderDraft();
  }
  function balance({bodies,properties},draftMass=false) {
    const stats=el('model-balance'),{measured,estimated,unknown,grams}=DeckPhysical.summary(bodies);
    stats.hidden=false;
    stats.replaceChildren();
    const label=unknown.length?'Known mass · subtotal':'Assembly mass';
    add(stats,'strong','',(draftMass?'Draft · ':'')+label);
    add(stats,'b','',properties.centerMm?grams.toFixed(2)+' g':'Unknown');
    add(stats,'small','',measured.count+' measured ('+measured.grams.toFixed(2)+' g) · '+
      estimated.count+' estimated ('+estimated.grams.toFixed(2)+' g) · '+unknown.length+' unknown');
    if (properties.centerMm) {
      for (const [label,values,unit] of [['Center of mass',properties.centerMm,'mm'],
        ['Inertia about center',properties.inertiaKgM2.slice(0,3).map(v=>v*1e7),'g·cm²']]) {
        add(stats,'strong','',label+' · '+unit);
        const grid=add(stats,'div','sim-vector');
        values.forEach((v,i)=>add(grid,'span','','XYZ'[i]+' '+v.toFixed(2)));
      }
    }
    add(stats,'small','','Neutral pose · '+(unknown.length?'Omitted '+unknown.join(', '):'Includes installed hardware')+
      (properties.approximate.length?' · Point mass for '+properties.approximate.join(', '):''));
  }
  function renderDraft() {
    const moving=kind.value!=='fixed',linear=kind.value==='prismatic';
    el('actuator').hidden=!moving;
    el('pivot').hidden=kind.value!=='revolute';
    for (const [id,label] of [['min','Lower stop'],['max','Upper stop'],['travel','Travel']])
      el(id+'-unit').textContent=label+(linear?' (mm)':' (°)');
    const span=Math.abs(Number(el('travel').value))||90,slider=el('scrub');
    slider.min=el('min').value||-span;
    slider.max=el('max').value||span;
    const displacement=moving?Number(slider.value):0;
    el('scrub-label').textContent=displacement.toFixed(1)+(linear?' mm':'°');
    let previewRig=rig,poses=[];
    try {
      const next=draft();
      const proposed=DeckMechanism.prepare(next,parts);
      const joint=proposed.joints.find(j=>j.child===child.value);
      if (moving) {
        // Preview the draft on an isolated shaft, even before wiring it.
        const tree=DeckKinematics({...proposed,bindings:[{body:joint.driver,device:'preview'}]},[{id:'preview'}]);
        poses=tree.snapshot([displacement*Math.PI/(2*joint.travel)],[0]);
      }
      previewRig=proposed;
      const body=proposed.bodies.find(b=>b.id===child.value);
      const saved=assembly.bodies.find(b=>b.id===body.id);
      const draftMass=next.bodies.find(b=>b.id===body.id)!==saved;
      balance(proposed,draftMass);
      const source=draftMass?'Draft weight':saved.override?'Personal weight':saved.mass?'Saved catalog weight':'Simulation estimate';
      el('mass-note').textContent=body.mass?source+' · '+DeckPhysical.distribution(body,DeckPhysicalCatalog):
        'Unknown weight. This body contributes no load to the simulation.';
      error('');
    } catch (e) {
      balance(rig);
      el('mass-note').textContent='';
      error(e.message);
    }
    el('joint-map-note').textContent=constrained?'DUO keeps its four-bar axes. Use fixed parents for added loads.':
      'Dots select bodies. The cross is the neutral center of mass.'+(kind.value==='revolute'?' Click the grid to place the pivot.':'');
    DeckJointMap(el('rig-map'),plane,previewRig,poses,child.value,id=>{child.value=id;edit();},
      kind.value==='revolute'?(axes,xy)=>{
        axes.forEach((axis,i)=>{el('pivot-'+dims[axis]).value=xy[i].toFixed(2);});
        editing=true;renderDraft();
      }:null);
    preview?.draw(poses);
  }
  child.onchange=edit;
  el('joints').oninput=e=>{
    if (e.target===child) return;
    editing=true;
    renderDraft();
  };
  el('views').onclick=e=>{
    if (!e.target.dataset.plane) return;
    plane=e.target.dataset.plane;
    for (const b of el('views').children) b.setAttribute('aria-pressed',String(b===e.target));
    renderDraft();
  };
  el('revert-joint').onclick=edit;
  el('apply-joint').onclick=()=>save(draft());
  function detach() {
    ++epoch;
    ++listing;
    preview?.dispose();
    preview=null;
    settings=assembly=parts=rig=lastRevision=undefined;
    choices.clear();
  }
  function configure(doc,plan,config) {
    const ticket=++epoch;
    preview?.dispose();
    preview=null;
    axle=plan.routing?.dc?.rover?plan.routing.dc.cfg.offset:null;
    settings=config;
    assembly=config?.assembly;
    rigid.configure(assembly,plan,!!change);
    parts=doc.instances;
    constrained=assembly?.source===DeckRobotConfigs.duo.source && !settings.components;
    box.hidden=change?!assembly && !parts.some(p=>DeckCapabilities.device(DeckCircuitCatalog.version,p.definition)?.board):!assembly;
    el('preview').hidden=el('model-balance').hidden=el('mapping').hidden=el('joints').hidden=true;
    fields=[];
    editing=false;
    error('');
    const generic=DeckCapabilities.component(plan.mode);
    el('components').checked=generic;
    el('components').disabled=!!assembly || !change || generic && !config?.components;
    el('model-settings').hidden=!change;
    el('detach').disabled=!assembly;
    el('bindings').replaceChildren();
    el('assembly-title').textContent=assembly?'Robot · '+assembly.name:'Components & mechanical model';
    revision();
    if (change && (box.open || personal())) refresh();
    if (!assembly) return;
    // Keep assignments editable even if planning is blocked by wiring or an
    // incomplete assembly. The editor must never substitute a stock model.
    try {rig=plan.routing?.mechanism||DeckMechanism.prepare(assembly,parts);}
    catch(e) {error(e.message);return;}
    const {bodies,joints,properties}=rig;
    const bindings=DeckMechanism.associate(assembly,parts);
    const current=child.value;
    child.replaceChildren();
    el('driver').replaceChildren();
    for (const body of bodies) {
      if (body.owner) continue;
      choice(child,body.id,body.id);
      if (DeckCapabilities.current(body.helper)?.joint) choice(el('driver'),body.id,body.id);
    }
    balance(rig);
    let count=0,assigned=0;
    for (const p of parts) {
      const candidates=bodies.filter(b=>b.helper===p.definition);
      if (!candidates.length) continue;
      const label=add(el('bindings'),'label','',p.id);
      const select=add(label,'select');
      choice(select,'Unassigned','');
      for (const b of candidates) choice(select,b.id,b.id);
      select.value=bindings.find(b=>b.device===p.id)?.body||'';
      count++;
      if (select.value) assigned++;
      select.disabled=!change;
      select.onchange=()=>{
        // Swap two occupied slots in one edit, even for identical servos.
        const before=bindings.find(b=>b.device===p.id)?.body;
        const next=bindings.filter(b=>b.device!==p.id).map(b=>
          select.value && b.body===select.value?{...b,body:before||null}:b);
        next.push({device:p.id,body:select.value||null});
        save({...assembly,bindings:next});
      };
    }
    el('mapping').hidden=false;
    const unmatched=(plan.resolved?.parts||parts).filter(p=>DeckPages.entries[p.definition] && !DeckBoard.isBoard(DeckCircuitCatalog,p) &&
      !bindings.some(b=>b.device===p.id && b.body));
    el('mapping-title').textContent='Assigned devices · '+assigned+' of '+count+' matches'+(unmatched.length?' · Review':'');
    if (unmatched.length) add(el('bindings'),'p','','No body assigned to '+unmatched.map(p=>p.id).join(', ')+'. Check part types and duplicate devices.');
    const loose=bodies.filter(b=>DeckCapabilities.current(b.helper)?.joint && !bindings.some(l=>l.body===b.id));
    if (loose.length) add(el('bindings'),'p','','Unwired actuators · '+loose.map(b=>b.id).join(', '));
    if (!count) add(el('bindings'),'p','','No matching electronic components. Add matching parts to the model or the circuit.');
    el('joints').hidden=!change;
    child.value=bodies.find(b=>b.id===current)?.id||joints.find(j=>j.kind!=='fixed')?.child||bodies[0].id;
    if (change) edit();
    if (constrained && plan.routing?.leg) return;
    // Show the neutral assembly and draft poses while wiring is incomplete.
    // Keep simulation controls inaccessible until the planner accepts it.
    const live=!!plan.routing?.mechanism && !plan.problem;
    el('preview').hidden=false;
    el('model-title').textContent=assembly.name+(live?'':' · Preview only');
    const moving=new Set();
    for (const j of joints) if (j.kind!=='fixed' || moving.has(j.parent)) moving.add(j.child);
    const missing=bodies.filter(b=>moving.has(b.id) && !b.mass);
    el('mass').textContent=(properties.centerMm?(properties.massKg*1000).toFixed(2)+' g known':'Unknown mass')+
      ' · '+properties.unknown.length+' unknown'+
      (missing.length?' · Load omitted for '+missing.map(b=>b.id).join(', ')+'.':'');
    el('joint-values').replaceChildren();
    for (const [i,j] of joints.entries()) if (j.kind!=='fixed') {
      const row=add(el('joint-values'),'div','sim-line');
      add(row,'span','',j.child+' · '+j.axis);
      const linked=rig.bindings.some(b=>b.body===j.driver);
      fields.push({i,linked,unit:j.kind==='revolute'?'°':' mm',output:add(row,'strong')});
    }
    if (!fields.length) add(el('joint-values'),'p','',constrained?'Enable complete robot simulation for the DUO linkage.':'Fixed assembly. Use the joint editor to define motion.');
    preview=DeckMechanismPreview(el,assembly,()=>ticket===epoch,plan.routing?.dc?.rover,plan.routing?.mobile,plan.routing?.terrain,selection,
      plan.routing?.sensors?.some(s=>['sonar','range','pir'].includes(s.kind)));
    draw();
  }
  function draw(sample,active) {
    rigid.draw(sample,active);
    for (const {output,i,unit,linked} of fields) output.textContent=linked?
      (sample?.mechanism?.[i].value??0).toFixed(1)+unit:'Assign actuator';
    // A differential drive has a chassis pose even without an obstacle scene.
    const pose=sample?.mobile??(axle!=null && sample?.drivetrain?
      {kind:'rover',offset:axle,...sample.drivetrain.body}:null);
    preview?.draw(sample?.mechanism,pose,sample?.environment,
      sample?.rigid?.center||rig?.properties?.centerMm);
  }
  return {configure,draw,detach};
}

// Orthographic picking, independent of WebGL. Use neutral extents so the
// grid doesn't move with the preview slider or a newly placed pivot.
function DeckJointMap(box,plane,rig,poses,id,select,pivot) {
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 300 196');
  svg.setAttribute('aria-label',plane+' assembly projection · millimeters');
  const axes=[...plane].map(name=>'XYZ'.indexOf(name));
  const {bodies,joints}=rig;
  const joint=joints.find(j=>j.child===id);
  const centers=new Map(bodies.map(b=>[b.id,b.position]));
  const extents=axes.map(i=>{
    const values=bodies.map(b=>b.position[i]);
    return [Math.min(...values),Math.max(...values)];
  });
  const [x,y]=extents.map(([lo,hi])=>(lo+hi)/2);
  const scale=Math.min(5,252/(extents[0][1]-extents[0][0]),148/(extents[1][1]-extents[1][0]));
  const xy=p=>[150+(p[axes[0]]-x)*scale,98-(p[axes[1]]-y)*scale];
  function shape(tag,attrs) {
    const node=document.createElementNS(ns,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    svg.append(node);
    return node;
  }
  const line=([x1,y1],[x2,y2],cls)=>shape('line',{x1,y1,x2,y2,class:cls});
  const step=[1,2,5,10,20,50,100,200,500,1000].find(v=>v*scale>=20)||Math.ceil(20/scale);
  const X=150-x*scale,Y=98+y*scale,pitch=step*scale;
  for (let i=X%pitch;i<300;i+=pitch) line([i,0],[i,196],'grid');
  for (let i=Y%pitch;i<196;i+=pitch) line([0,i],[300,i],'grid');
  shape('text',{x:8,y:16}).textContent=plane[0]+' →   '+plane[1]+' ↑    '+step+' mm grid';
  for (const j of joints) if (j.parent)
    line(xy(centers.get(j.child)),xy(centers.get(j.parent)),j===joint?'active':'link');
  const moving=poses.find(p=>p.id===id);
  if (moving) {
    const [cx,cy]=xy(moving.position);
    line(xy(centers.get(id)),[cx,cy],'active');
    shape('circle',{cx,cy,r:8,class:'ghost'});
  }
  for (const b of bodies.filter(b=>!b.owner).sort((a,b)=>Number(a.id===id)-Number(b.id===id))) {
    const [cx,cy]=xy(b.position);
    const dot=shape('circle',{cx,cy,r:b.id===id?6:4,class:'body '+(b.id===id?'selected':b.helper?'device':'')});
    const title=document.createElementNS(ns,'title');
    title.textContent=b.id;
    dot.append(title);
    dot.onclick=e=>{e.stopPropagation();select(b.id);};
  }
  if (rig.properties.centerMm) {
    const [u,v]=xy(rig.properties.centerMm);
    line([u-7,v],[u+7,v],'center');
    line([u,v-7],[u,v+7],'center');
  }
  if (joint.kind!=='fixed') {
    const [u,v]=xy(joint.kind==='prismatic'?centers.get(id):joint.pivot);
    const axis=plane.indexOf(joint.axis);
    if (axis>=0) line(axis?[u,0]:[0,v],axis?[u,196]:[300,v],'axis');
    shape('circle',{cx:u,cy:v,r:10,class:'axis'});
    shape('text',{x:8,y:188}).textContent=joint.axis+' axis · '+(axis<0?'out of plane':'in plane');
  }
  if (pivot) svg.onclick=e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    pivot(axes,[x+(p.x-150)/scale,y-(p.y-98)/scale]);
  };
  box.replaceChildren(svg);
}


// The preview renders the worker's transforms over preparePart placements.
// Exploded offsets and the camera are local to the view.
function DeckMechanismPreview(el,assembly,current,rover,mobile,terrain,selection,hasTarget) {
  let motion,world,grid,target,wall,identity,terrainGroup;
  const preset=DeckRobotConfigs.get(assembly.source);
  const ground=rover?(preset?.rover?.ground??-8):0;
  // Compose the chassis pose with the existing joint hierarchy. The same
  // matrices drive the WebGL view and the offline body-center fallback.
  function chassis(m) {
    if (!m || typeof THREE==='undefined') return null;
    // The offline Three.js build exposes transforms through Object3D.
    identity??=new THREE.Group().matrix;
    const translation=(...xyz)=>identity.clone().makeTranslation(...xyz);
    if (m.kind==='pip') {
      const sole=translation(0,-6.5-112*m.lean-m.distance,112+m.flight)
        .multiply(identity.clone().makeRotationX(m.lean)).multiply(translation(0,6.5,-112));
      const body=sole.clone().multiply(translation(0,0,-m.lift));
      const springs=sole.clone().multiply(translation(0,0,50))
        .multiply(identity.clone().makeScale(1,1,1-m.lift/25)).multiply(translation(0,0,-50));
      return {x:0,y:-m.distance,pose:id=>id.startsWith('spring-')?springs:
        id.startsWith('foot-') || id==='slider'?sole:body};
    }
    const turn=identity.clone().makeRotationZ(m.yaw);
    const base=translation(m.x,m.y,0);
    if (m.kind==='stride') {
      base.multiply(translation(0,0,80+m.z)).multiply(turn)
        .multiply(identity.clone().makeRotationY(m.roll)).multiply(identity.clone().makeRotationX(m.pitch))
        .multiply(translation(0,0,-80));
    } else base.multiply(translation(0,0,m.z||0)).multiply(turn)
      .multiply(identity.clone().makeRotationX(m.pitch||0)).multiply(identity.clone().makeRotationY(m.roll||0))
      .multiply(translation(0,-m.offset,0));
    return {x:base.elements[12],y:base.elements[13],pose:()=>base};
  }
  const box=el('model-scene'),button=el('explode'),note=el('model-note');
  let renderer,scene,camera,objects=[],radius,center,poses,drag,angle=-1.05,elevation=.42,exploded=false;
  const bodies=assembly.bodies;
  const free=assembly.rigid?.support==='free';
  let centroid,marker;
  const mark=el('rigid-mark');
  mark.onchange=()=>draw(poses);
  const lid=document.createElement('button');
  lid.className='btn';
  lid.hidden=true;
  button.parentElement.insertBefore(lid,button);
  let width,height,opened=false,travel;
  function toggle(open,explode) {
    opened=open;
    exploded=explode;
    button.textContent=exploded?'Assemble':'Explode';
    button.setAttribute('aria-pressed',String(exploded));
    if (assembly.cover) {
      lid.textContent=(opened?'Close ':'Open ')+assembly.cover.label;
      lid.setAttribute('aria-pressed',String(opened));
    }
    draw(poses);
  }
  const mid=[0,1,2].map(i=>bodies.reduce((sum,b)=>sum+b.position[i],0)/bodies.length);
  const size=Math.max(15,...bodies.map(b=>Math.hypot(...b.position.map((v,i)=>v-mid[i]))));
  const canvas=document.createElementNS('http://www.w3.org/2000/svg','svg');
  canvas.setAttribute('viewBox','-150 -120 300 240');
  const points=bodies.map(b=>{
    const dot=document.createElementNS(canvas.namespaceURI,'circle');
    dot.setAttribute('r',b.helper?4:6);
    dot.setAttribute('fill',b.color||'#149b91');
    if (selection) dot.dataset.body=b.id;
    canvas.append(dot);
    return dot;
  });
  const cross=document.createElementNS(canvas.namespaceURI,'path');
  cross.setAttribute('d','M-6 0H6M0 -6V6');
  cross.setAttribute('stroke','#ffb715');
  cross.setAttribute('stroke-width',2.5);
  cross.setAttribute('pointer-events','none');
  box.replaceChildren(canvas);
  note.textContent='Loading model geometry…';
  button.textContent='Explode';
  button.setAttribute('aria-pressed','false');
  function spread(i) {
    if (opened) return travel[i];
    if (!exploded) return [0,0,0];
    const v=bodies[i].position.map((n,k)=>n-mid[k]);
    if (Math.hypot(...v)<1) v[2]=i%2?1:-1;
    return v.map(n=>n*size*.48/Math.hypot(...v));
  }
  function draw(next,body,environment,com) {
    poses=next;
    if (arguments.length>1) {motion=body;world=environment;}
    const base=chassis(motion);
    if (arguments.length>1) centroid=com;
    const follow=free && centroid?centroid.map((v,i)=>v-mid[i]):[base?.x||0,base?.y||0,0];
    const visible=!!centroid && mark.checked && !opened && !exploded && !base;
    if (marker) {
      marker.visible=!!visible;
      if (visible) marker.position.set(...centroid);
    }
    const byId=new Map(poses?.map(p=>[p.id,p]));
    if (!renderer) {
      if (visible) {
        const [x,y,z]=centroid.map((v,k)=>(v-mid[k]-follow[k])*100/size);
        cross.setAttribute('transform','translate('+(y*Math.cos(angle)-x*Math.sin(angle))+' '+
          (-z*Math.cos(elevation)+(x*Math.cos(angle)+y*Math.sin(angle))*Math.sin(elevation))+')');
        canvas.append(cross);
      } else cross.remove();
      bodies.forEach((b,i)=>{
        const offset=spread(i);
        let pos=byId.get(b.id)?.position||b.position;
        if (base) pos=new THREE.Vector3(...pos).applyMatrix4(base.pose(b.owner||b.id)).toArray();
        const [x,y,z]=pos.map((v,k)=>(v-mid[k]+offset[k]-follow[k])*(exploded || opened?60:100)/size);
        points[i].setAttribute('cx',y*Math.cos(angle)-x*Math.sin(angle));
        points[i].setAttribute('cy',-z*Math.cos(elevation)+(x*Math.cos(angle)+y*Math.sin(angle))*Math.sin(elevation));
      });
      return;
    }
    for (const [i,{node,id}] of objects.entries()) {
      const p=byId.get(id);
      node.matrix.identity();
      if (p) {
        const [a,b,c]=p.basis,[x,y,z]=p.offset;
        node.matrix.set(a[0],b[0],c[0],x,a[1],b[1],c[1],y,a[2],b[2],c[2],z,0,0,0,1);
      }
      if (base) node.matrix.premultiply(base.pose(bodies[i].owner||id));
      spread(i).forEach((v,k)=>{node.matrix.elements[12+k]+=v;});
      node.matrixWorldNeedsUpdate=true;
    }
    const w=box.clientWidth||300,h=box.clientHeight||235,aspect=w/h;
    const extent=radius*(opened?2.2:exploded?1.6:1.08)/Math.min(aspect,1);
    if (width!==w || height!==h) {
      width=w; height=h;
      renderer.setSize(w,h,false);
    }
    Object.assign(camera,{left:-extent*aspect,right:extent*aspect,top:extent,bottom:-extent});
    const focus=center.clone().add(new THREE.Vector3(...follow));
    terrainGroup?.userData.update(world?.collisions,exploded || opened);
    if (grid) {
      grid.position.set(Math.round(focus.x/25)*25,Math.round(focus.y/25)*25,ground);
      const v=hasTarget && world?.values;
      target.visible=!!(v?.width && v.height);
      wall.visible=!!v?.wall;
      if (target.visible) {
        target.position.set(world.center,-v.distance-60,v.height/2);
        target.scale.set(v.width,120,v.height);
      }
      if (wall.visible) {
        wall.position.set(focus.x,-v.wall-2,radius);
        wall.scale.set(8*radius,4,2*radius);
      }
    }
    camera.position.set(Math.cos(angle)*Math.cos(elevation),Math.sin(angle)*Math.cos(elevation),Math.sin(elevation))
      .multiplyScalar(5*radius).add(focus);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  button.onclick=()=>toggle(false,!exploded);
  lid.onclick=()=>toggle(!opened,false);
  // Keep the release on the picked canvas or body. Capturing on the
  // enclosing box would bypass its child's pointerup listener.
  box.onpointerdown=e=>{
    drag=[e.clientX,e.clientY];
    e.target.setPointerCapture(e.pointerId);
  };
  box.onpointermove=e=>{
    if (!drag) return;
    angle-=(e.clientX-drag[0])*.012;
    elevation=Math.max(-1.5,Math.min(1.5,elevation+(e.clientY-drag[1])*.012));
    drag=[e.clientX,e.clientY];
    draw(poses);
  };
  box.onpointerup=box.onpointercancel=box.onlostpointercapture=()=>{drag=null;};
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>draw(poses));
  observer?.observe(box);
  let detach=selection?.projection(canvas,points);
  function dispose() {
    detach?.();
    lid.remove();
    observer?.disconnect();
    scene?.traverse(m=>{if (m.isMesh || m.isLineSegments) {m.geometry.dispose();m.material.dispose();}});
    renderer?.dispose();
    renderer=null;
  }
  async function load() {
    await DeckModules.loadModels();
    if (!current()) return;
    const T=THREE;
    if (assembly.cover) {
      const cover=assembly.cover;
      if (cover.rat) {
        await DeckResources.script('models/rat01/motion.js');
        if (!current()) return;
        const nodes=bodies.map(b=>{const node=new T.Group();placeInstance(node,b);return node;});
        const pose=ratPreviewMotion({group:{children:nodes}},
          {sourceId:assembly.source,layers:bodies.map(instance=>({instance}))});
        pose(1);
        travel=nodes.map((node,i)=>node.position.toArray().map((n,k)=>n-bodies[i].position[k]));
      } else {
        travel=bodies.map(b=>{
          if (!cover.parts.includes(b.owner||b.id)) return [0,0,0];
          if (cover.withdraw && b.id.endsWith('/screw')) {
            const node=new T.Group();
            placeInstance(node,b);
            return new T.Vector3(0,0,-cover.withdraw).applyQuaternion(node.quaternion).toArray();
          }
          return cover.travel;
        });
      }
      lid.textContent='Open '+cover.label;
      lid.setAttribute('aria-pressed','false');
      lid.hidden=false;
    }
    if (!window.WebGL2RenderingContext) throw Error('WebGL unavailable.');
    if (preset===DeckRobotConfigs.pip) {
      await DeckResources.script('models/chick/motion.js');
      if (!current()) return;
    }
    scene=new T.Scene();
    scene.add(new T.HemisphereLight(0xffffff,0x8999af,1.9));
    const key=new T.DirectionalLight(0xffffff,2);
    key.position.set(1,-2,3);
    scene.add(key);
    const cache=new Map();
    for (const b of bodies) {
      const data=b.helper?helperCatalog[b.helper]?.obj:b.variant?variantCatalog[assembly.source+'/'+b.variant]:partCatalog[b.part+'.obj'];
      if (!data) throw Error('Mesh unavailable for '+b.id+'.');
      const id=data.src+'/'+data.key;
      if (!cache.has(id)) cache.set(id,new T.OBJLoader().parse(await (await DeckCatalog.unpack(data)).text()));
      if (!current()) return;
      const group=preparePart(cache.get(id).clone(),b).group;
      const material=new T.MeshStandardMaterial({color:b.color||helperCatalog[b.helper]?.color||'#388bc0',side:T.DoubleSide});
      group.traverse(m=>{if (m.isMesh) m.material=material;});
      if (b.id==='head-screen' && preset===DeckRobotConfigs.pip) pipScreen(group,[])('sweet');
      const node=new T.Group();
      node.matrixAutoUpdate=false;
      node.add(group);
      scene.add(node);
      objects.push({id:b.id,node});
    }
    const bounds=new T.Box3().setFromObject(scene);
    radius=Math.max(1,bounds.getSize(new T.Vector3()).length()/2);
    center=bounds.getCenter(new T.Vector3());
    if (terrain) {
      terrainGroup=DeckTerrainMesh(terrain,assembly);
      terrainGroup.position.z=ground;
      scene.add(terrainGroup);
    }
    if (mobile?.enabled || rover || terrain) {
      const lines=[];
      for (let i=-1000;i<=1000;i+=25) {
        for (const n of [-1000,1000]) lines.push(new T.Vector3(i,n,0));
        for (const n of [-1000,1000]) lines.push(new T.Vector3(n,i,0));
      }
      grid=new T.LineSegments(undefined,new T.LineBasicMaterial({color:0x8999af,transparent:true,opacity:.35}));
      grid.geometry.setFromPoints(lines);
      const cube=new T.OBJLoader().parse([
        'v -.5 -.5 -.5','v .5 -.5 -.5','v .5 .5 -.5','v -.5 .5 -.5',
        'v -.5 -.5 .5','v .5 -.5 .5','v .5 .5 .5','v -.5 .5 .5',
        'f 4 3 2 1','f 5 6 7 8','f 1 2 6 5','f 2 3 7 6','f 3 4 8 7','f 4 1 5 8'
      ].join('\n')).children[0].geometry;
      const obstacle=color=>new T.Mesh(cube,
        new T.MeshStandardMaterial({color,transparent:true,opacity:.32,depthWrite:false}));
      target=obstacle(0xe08938);
      wall=obstacle(0x5486a2);
      scene.add(grid,target,wall);
    }
    marker=new T.LineSegments(undefined,new T.LineBasicMaterial({color:0xffae00,depthTest:false}));
    marker.geometry.setFromPoints([0,1,2].flatMap(k=>[-1,1].map(sign=>
      new T.Vector3(...[0,1,2].map(i=>i===k?sign*radius*.09:0)))));
    marker.renderOrder=10;
    scene.add(marker);
    camera=new T.OrthographicCamera(-1,1,1,-1,.01,12*radius);
    camera.up.set(0,0,1);
    renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    draw(poses);
    detach?.();
    box.replaceChildren(renderer.domElement);
    detach=selection?.attach(renderer.domElement,scene,camera,objects,()=>draw(poses));
    note.textContent=terrain?.objects.some(o=>o.radius)?
      'Orange balls · Blue contact spheres · '+(free?'Camera follows the center of mass.':'25 mm grid'):
      grid?'Drag to rotate · Camera follows travel · 25 mm grid':
      rover?'Drag to rotate · The camera follows the chassis. See the overhead view for travel.':
      free?'Drag to rotate · Free flight · Camera follows the center of mass. No contacts.':
      'Drag to rotate · Fixed base, gravity and estimated inertia. No collisions.';
  }
  load().catch(e=>{
    if (!current()) return;
    renderer?.dispose();
    renderer=null;
    note.textContent=e.message+' Showing body centers. Drag to rotate.';
    draw(poses);
  });
  return {draw,dispose};
}
// Only an applied test enters the assembly snapshot. Readings follow frame review.
function DeckRigidPanel(el,add,change) {
  const box=el('rigid'),field=id=>el('rigid-'+id);
  const vectors={},support=field('support'),target=field('target');
  const fmt=v=>Number.isFinite(v)?String(Math.abs(v)<1e-10?0:+v.toPrecision(5)):'—';
  const xyz=v=>v?v.map(fmt).join(' / '):'—';
  const zero=[0,0,0];
  const output={};
  let assembly,rig,spec;
  for (const [key,label] of [['center','Center · mm'],['speed','Velocity · mm/s'],['rate','Base rate · °/s'],
    ['angular','Angular momentum · mN·m·s'],['kinetic','Kinetic energy · mJ'],['potential','Gravity energy · mJ']]) {
    const cell=add(field('live'),'div');
    add(cell,'span','',label);
    output[key]=add(cell,'strong');
  }
  for (const [key,label] of [['pointMm','Local point (mm)'],['forceN','Force (N)'],['torqueMNm','Torque (mN·m)']]) {
    const row=add(field('vectors'),'div','rigid-axis');
    add(row,'strong','',label);
    vectors[key]=[...'XYZ'].map(axis=>{
      const wrap=add(row,'label','',axis);
      const input=add(wrap,'input');
      input.id='rigid-'+key+'-'+axis;
      input.type='number';input.step='any';
      input.setAttribute('aria-label',label+' '+axis);
      return input;
    });
  }
  function help() {
    const free=support.value==='free';
    const scene=spec?.routing?.terrain;
    field('gravity-field').hidden=!free || !!scene;
    field('help').textContent=scene?'Gravity follows the scene ('+scene.gravity/100+' m/s²). Only attached contact spheres interact with the floor, balls and obstacles.':free?
      'Use 0 for weightless motion or 9.81 for gravity toward −Z. The camera follows the falling assembly.':
      'The support holds the base. Loads on moving links act through the joints. Gravity follows the scene.';
  }
  support.onchange=help;
  function reset() {
    const next={...assembly};
    delete next.rigid;
    change(next);
  }
  el('clear-rigid').onclick=field('reset').onclick=reset;
  field('apply').onclick=()=>{
    try {
      const read=input=>input.value.trim()===''?NaN:Number(input.value);
      const test={version:1,support:support.value,target:target.value,durationMs:read(field('duration')),
        gravity:support.value==='free'?read(field('gravity')):0};
      for (const [key,inputs] of Object.entries(vectors)) test[key]=inputs.map(read);
      const next={...assembly,rigid:test};
      const draft=DeckMechanism.prepare(next,spec.resolved.document.instances);
      DeckMechanism.support({...spec.routing,mechanism:draft});
      change(next);
    } catch (e) {field('error').textContent=e.message;}
  };
  function configure(model,plan,editable) {
    assembly=model;spec=plan;rig=plan.routing?.mechanism;
    el('clear-rigid').hidden=!editable || !model?.rigid || !plan.problem;
    field('error').textContent='';
    box.hidden=!rig?.spatial || !!plan.problem;
    if (box.hidden) return;
    field('controls').hidden=!editable;
    const {test,links,bodies,properties}=rig;
    const unknown=properties.unknown.length;
    field('overview').textContent=links.length+' rigid links · '+bodies.length+' parts · '+
      (properties.massKg*1000).toFixed(2)+' g known · XYZ in world axes'+
      (unknown?' · Partial mass. '+unknown+' unknown masses omitted.':'')+
      (properties.approximate.length?' · '+properties.approximate.length+' point masses.':'');
    const list=field('members');
    list.replaceChildren();
    for (const link of links) {
      const line=add(list,'details');
      add(line,'summary','',(link.id==='@base'?'Base':link.id)+' · '+link.members.length+' parts · '+
        (link.massKg?(link.massKg*1000).toFixed(2)+' g known':'Unknown mass'));
      add(line,'p','',link.members.join(', '));
      if (link.massKg) {
        add(line,'p','','Rest center XYZ (mm) · '+xyz(link.centerMm));
        add(line,'p','','Central inertia XX, YY, ZZ, XY, XZ, YZ (g·cm²) · '+link.inertiaKgM2.map(v=>fmt(v*1e7)).join(', '));
      }
      if (link.unknown.length) add(line,'p','','Omitted masses · '+link.unknown.join(', '));
    }
    target.replaceChildren();
    for (const b of bodies) target.add(new Option(b.id,b.id));
    target.value=test?.target || links.find(l=>l.id!=='@base')?.id || bodies[0].id;
    support.value=test?.support||'fixed';
    field('gravity').value=String(test?.gravity??0);
    field('duration').value=String(test?.durationMs??100);
    for (const [key,inputs] of Object.entries(vectors))
      inputs.forEach((input,i)=>{input.value=String(test?.[key][i]??0);});
    help();
    draw();
  }
  function draw(sample,active=false) {
    if (box.hidden) return;
    const b=sample?.rigid,test=rig.test;
    field('controls').disabled=active;
    const status=test?.support==='free'?'Free flight':'Fixed base';
    field('status').textContent=status+(test && [...test.forceN,...test.torqueMNm].some(Boolean)?
      ' · '+test.target+(sample?(sample.now<test.durationMs?' · Load active':' · Load ended'):' · '+test.durationMs+' ms'):'');
    for (const [k,out] of Object.entries(output)) {
      const value=b?.[k]??(k==='center'?rig.properties.centerMm:null);
      out.textContent=Array.isArray(value)?xyz(value):fmt(value);
    }
  }
  return {configure,draw};
}
