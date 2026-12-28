'use strict';

function DeckMechanismPanel(el,add,change,selection,signal,applyLoad=change) {
  const box=el('assembly'),model=el('model'),child=el('child'),kind=el('joint-kind');
  const error=message=>{el('model-error').textContent=message;};
  const rigid=DeckRigidPanel(el,add,change?save:next=>applyLoad?.({...settings,assembly:next}));
  const choices=new Map(),dims=['x','y','z'];
  let settings,assembly,rig,parts,partsId,preview,epoch=0,fields=[],selected,listing=0;
  let camera,previewKey,plane='XY',lastRevision,editing=false,constrained=false,axle;
  const choice=(select,text,value)=>select.add(new Option(text,value));
  const personal=()=>DeckFiles.isDesignId(assembly?.model);
  // For a catalog build the active local draft can differ from the
  // published assembly, even under the same ID. Only update on request.
  const local=()=>!personal() && selection?.surface?.resolved;
  function revision() {
    const current=choices.get(assembly?.model);
    el('linked').hidden=!change || !personal();
    // A catalog variant can only be refreshed from that build's own
    // workspace. The default published record would erase its options.
    el('sync-model').disabled=!assembly || !local() && (!current || !personal() && !!DeckCatalog.snapshotBuild(assembly));
    el('link-model').disabled=!model.value || assembly?.model===model.value;
    if (!personal() || !change) return;
    el('follow-model').checked=!!settings?.followModel;
    if (current) el('edit-model').href=DeckCatalog.modelLink(assembly,DeckPages.entries,partsId);
    el('edit-model').hidden=!current || !!selection?.surface;
    const state=DeckRobotProject.sourceState(assembly,current);
    el('revision').textContent={
      missing:'Source unavailable. The saved snapshot is still usable.',
      conflict:'The model file was replaced or its revision changed unexpectedly. Review the source before updating.',
      current:'Up to date · '+assembly.name,
      changed:'Saved model changed. Update to keep compatible joints, assignments and mass overrides.'
    }[state];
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
      function option(m,source,prefix,revision) {
        choices.set(m.id,{m,source,...revision});
        choice(model,prefix+' · '+m.name,m.id);
      }
      for (const entry of entries) {
        const {data}=entry;
        option(data.model,data.source||data.id,'Mine',{build:data.build,...DeckDesignStore.modelRevision(entry)});
      }
      for (const m of Object.values(modelCatalog)) option(m,m.id,'Deck2000');
      model.value=[previous,assembly?.model,selected,'robot-pan-tilt'].find(id=>choices.has(id));
      revision();
      if (errors.length) error(errors[0]);
      const latest=choices.get(assembly?.model);
      if (!personal()) return;
      const state=DeckRobotProject.sourceState(assembly,latest);
      selection?.sourceChanged?.(assembly,state);
      const stamp=[assembly.model,latest?.updated,latest?.modelFile?.id].join('/');
      // Do not reapply a revision the user has just undone. A model change
      // invalidates a run like any other undoable circuit edit.
      if (settings?.followModel && !editing && lastRevision!==stamp && ['current','changed'].includes(state)) {
        lastRevision=stamp;
        if (state==='changed') attach(latest,true);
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
      DeckRobotProject.identify(next,pick);
      if (update) {
        const merged=DeckMechanism.refresh(assembly,next,parts);
        const changes=DeckRobotProject.losses(assembly,merged);
        if (personal() && DeckRobotProject.sourceState(assembly,pick)==='conflict') changes.unshift('the linked model revision');
        if (changes.length && !window.confirm('Updating this model removes or changes '+changes.join(', ')+'. Continue?')) return;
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
  el('sync-model').onclick=()=>{
    const resolved=local();
    if (el('sync-model').disabled) return;
    attach(resolved?{m:resolved.model,source:resolved.sourceId,build:selection.surface.build}:choices.get(assembly.model),true);
  };
  el('follow-model').onchange=()=>{
    lastRevision=null;
    change({...settings,followModel:el('follow-model').checked});
  };

  const jointFields=DeckJointFields(el);
  const draft=()=>jointFields.draft(assembly,rig,child.value);
  const balance=(rig,changed)=>jointFields.balance(el('model-balance'),add,rig,changed);
  function edit() {
    if (!child.value) return;
    editing=false;
    error('');
    jointFields.load(rig,child.value,constrained);
    el('scrub').value=0;
    renderDraft();
  }
  function renderDraft() {
    const moving=jointFields.units(),linear=kind.value==='prismatic';
    el('displacement').hidden=!moving;
    const slider=el('scrub');
    let previewRig=rig,poses=[];
    try {
      const next=draft();
      const proposed=DeckMechanism.prepare(next,parts);
      const joint=proposed.joints.find(j=>j.child===child.value);
      if (moving) {
        const motion=DeckPrescribedMotion(proposed);
        [slider.min,slider.max]=motion.range(joint);
        const displacement=Math.min(slider.max,Math.max(slider.min,Number(slider.value)));
        el('scrub-label').textContent=displacement.toFixed(1)+(linear?' mm':'°');
        poses=motion.sample(joint,displacement);
      }
      previewRig=proposed;
      const body=proposed.bodies.find(b=>b.id===child.value);
      const saved=assembly.bodies.find(b=>b.id===body.id);
      const draftMass=next.bodies.find(b=>b.id===body.id)!==saved;
      balance(proposed,draftMass);
      const source=draftMass?'Draft weight':saved.override?'Personal weight':saved.modelMass?'Saved model weight':saved.mass?'Saved catalog weight':'Simulation estimate';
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
  function unmount() {
    preview?.dispose();
    preview=previewKey=null;
  }
  function detach() {
    ++epoch;
    ++listing;
    unmount();
    camera=settings=assembly=parts=rig=lastRevision=undefined;
    choices.clear();
  }
  function configure(doc,plan,config) {
    ++epoch;
    axle=plan.routing?.dc?.rover?plan.routing.dc.cfg.offset:null;
    settings=config;
    if (!camera || assembly?.model!==config?.assembly?.model) camera={angle:-1.05,elevation:.42,zoom:1};
    assembly=config?.assembly;
    rigid.configure(assembly,plan,!!applyLoad);
    parts=doc.instances;
    partsId=doc.id;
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
    if (selection?.surface) {
      el('model').disabled=true;
      el('link-model').hidden=el('detach').hidden=true;
      el('sync-model').textContent=local()?'Use current model':'Update from My Models';
    }
    el('detach').disabled=!assembly;
    el('bindings').replaceChildren();
    el('assembly-title').textContent=assembly?'Robot · '+assembly.name:'Components & mechanical model';
    revision();
    if (change && (box.open || personal())) refresh();
    if (!assembly) return unmount();
    // Keep assignments editable even if planning is blocked by wiring or an
    // incomplete assembly. The editor must never substitute a stock model.
    try {rig=plan.routing?.mechanism||DeckMechanism.prepare(assembly,parts);}
    catch(e) {error(e.message);return unmount();}
    const {bodies,joints,properties}=rig;
    const bindings=DeckMechanism.associate(assembly,parts);
    const current=child.value;
    child.replaceChildren();
    for (const body of bodies) {
      if (body.owner) continue;
      choice(child,body.id,body.id);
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
    if (constrained && plan.routing?.leg) {
      unmount();
      if (change) edit();
      return;
    }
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
    // A changed wire, controller or joint can produce a new plan without
    // changing the installed parts. Keep the mounted canvas in that case.
    const options={rover:!!plan.routing?.dc?.rover,mobile:!!plan.routing?.mobile?.enabled,
      terrain:plan.routing?.terrain,hasTarget:plan.routing?.sensors?.some(s=>['sonar','range','pir'].includes(s.kind))};
    const key=JSON.stringify([assembly.model,assembly.source,assembly.bodies,assembly.cover,assembly.rigid?.support,options]);
    if (key!==previewKey) {
      unmount();
      preview=DeckMechanismPreview(el,assembly,{...options,selection,state:camera});
      previewKey=key;
    }
    if (change) edit();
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


// Compose the chassis and linkage exactly once. PIP's springs deform in
// assembly Z, before the rigid lean and flight of the whole mechanism.
function DeckChassisFrame(m) {
  if (!m || typeof THREE==='undefined') return null;
  const identity=new THREE.Group().matrix;
  const translation=(...xyz)=>identity.clone().makeTranslation(...xyz);
  if (m.kind==='pip') {
    const root=translation(0,-6.5-112*m.lean-m.distance,112+m.flight)
      .multiply(identity.clone().makeRotationX(m.lean)).multiply(translation(0,6.5,-112));
    const body=translation(0,0,-m.lift);
    const springs=translation(0,0,50).multiply(identity.clone().makeScale(1,1,1-m.lift/25))
      .multiply(translation(0,0,-50));
    return {root,x:0,y:-m.distance,local:id=>id.startsWith('spring-')?springs:
      id.startsWith('foot-') || id==='slider'?null:body};
  }
  const turn=identity.clone().makeRotationZ(m.yaw);
  const root=translation(m.x,m.y,0);
  if (m.kind==='stride') {
    root.multiply(translation(0,0,80+m.z)).multiply(turn)
      .multiply(identity.clone().makeRotationY(m.roll)).multiply(identity.clone().makeRotationX(m.pitch))
      .multiply(translation(0,0,-80));
  } else root.multiply(translation(0,0,m.z||0)).multiply(turn)
    .multiply(identity.clone().makeRotationX(m.pitch||0)).multiply(identity.clone().makeRotationY(m.roll||0))
    .multiply(translation(0,-m.offset,0));
  return {root,x:root.elements[12],y:root.elements[13]};
}

async function DeckMechanismAssembly(assembly,{terrain,grid,ground,hasTarget,mid},surface) {
  const mounted=await DeckRobotAssembly(DeckCatalog.snapshot(assembly),surface);
  const {scene,model,group,center}=mounted;
  const radius=Math.max(1,model.extent.length()/2);
  const overlays={assembly,terrain,ground,grid:grid && {step:25,span:1000},
    mark:radius*.09,targets:grid && hasTarget?radius:0};
  function frame({poses,motion,world,centroid,show},mode) {
    const base=DeckChassisFrame(motion);
    scene.frame(poses||[],mode,base?.local);
    if (base) {
      group.position.setFromMatrixPosition(base.root);
      group.quaternion.setFromRotationMatrix(base.root);
    } else {
      group.position.set(0,0,0);
      group.quaternion.identity();
    }
    const follow=assembly.rigid?.support==='free' && centroid?
      centroid.map((v,i)=>v-mid[i]):[base?.x||0,base?.y||0,0];
    const span=2*radius*(mode==='lid'?2.2:mode==='explode'?1.6:1.08);
    return {focus:center.clone().add(new THREE.Vector3(...follow)),width:span,height:span,distance:5*radius,
      environment:world,collisions:world?.collisions,centroid:show && !base?centroid:null};
  }
  return {...mounted,frame,overlays};
}

function DeckMechanismPreview(el,assembly,{rover,mobile,terrain,selection,hasTarget,state}={}) {
  const box=el('model-scene'),explode=el('explode'),caption=el('model-note');
  const mark=el('rigid-mark');
  const {bodies,cover,source}=assembly;
  const preset=DeckRobotConfigs.get(source);
  const ground=rover?(preset?.rover?.ground??-8):0;
  const grid=!!(mobile || rover || terrain);
  const free=assembly.rigid?.support==='free';
  const mid=[0,1,2].map(i=>bodies.reduce((sum,b)=>sum+b.position[i],0)/bodies.length);
  const size=Math.max(15,...bodies.map(b=>Math.hypot(...b.position.map((v,i)=>v-mid[i]))));
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','-150 -120 300 240');
  const points=bodies.map(b=>{
    const dot=document.createElementNS(ns,'circle');
    dot.setAttribute('r',b.helper?4:6);
    dot.setAttribute('fill',b.color||'#149b91');
    dot.dataset.body=b.id;
    const title=document.createElementNS(ns,'title');
    title.textContent=b.id;
    dot.append(title);
    svg.append(dot);
    return dot;
  });
  const cross=document.createElementNS(ns,'path');
  cross.setAttribute('d','M-6 0H6M0 -6V6');
  cross.setAttribute('stroke','#ffb715');
  cross.setAttribute('stroke-width',2.5);
  cross.setAttribute('pointer-events','none');
  box.replaceChildren(svg);
  caption.textContent='Loading model geometry…';
  let travel,prepared=false;
  const offsets=bodies.map((b,i)=>{
    const v=b.position.map((n,k)=>n-mid[k]);
    if (Math.hypot(...v)<1) v[2]=i%2?1:-1;
    return v.map(n=>n*size*.48/Math.hypot(...v));
  });
  function project({poses,motion,centroid,show},{angle,elevation,zoom},mode) {
    if (mode==='lid' && prepared && !travel && typeof DeckModelScene!=='undefined')
      travel=DeckModelScene.coverOffsets(DeckCatalog.snapshot(assembly)).map(v=>v.toArray());
    const base=DeckChassisFrame(motion);
    const follow=free && centroid?centroid.map((v,i)=>v-mid[i]):[base?.x||0,base?.y||0,0];
    function xy(pos) {
      const [x,y,z]=pos.map((v,k)=>(v-mid[k]-follow[k])*(mode?60:100)*zoom/size);
      return [y*Math.cos(angle)-x*Math.sin(angle),
        -z*Math.cos(elevation)+(x*Math.cos(angle)+y*Math.sin(angle))*Math.sin(elevation)];
    }
    if (centroid && show && !mode && !base) {
      cross.setAttribute('transform','translate('+xy(centroid).join(' ')+')');
      svg.append(cross);
    } else cross.remove();
    const byId=new Map(poses?.map(p=>[p.id,p]));
    bodies.forEach((b,i)=>{
      let pos=byId.get(b.id)?.position||b.position;
      const offset=mode==='lid'?travel?.[i]:mode==='explode'?offsets[i]:null;
      if (base) {
        const point=new THREE.Vector3(...pos),local=base.local?.(b.owner||b.id);
        if (local) point.applyMatrix4(local);
        if (offset) point.add(new THREE.Vector3(...offset));
        pos=point.applyMatrix4(base.root).toArray();
      } else if (offset) pos=pos.map((v,k)=>v+offset[k]);
      const [x,y]=xy(pos);
      points[i].setAttribute('cx',x);
      points[i].setAttribute('cy',y);
    });
  }
  const home={angle:-1.05,elevation:.42,zoom:1};
  const surface=DeckRobotView({
    box,svg,caption,explode,points,selection,home,state:state||{...home},project,
    cover:cover?.label,label:assembly.name||'Mechanical model',
    async prepare(current) {
      await DeckModules.loadModels();
      if (!current()) return;
      if (cover?.rat) await DeckResources.script('models/rat01/motion.js');
      prepared=true;
      if (window.WebGL2RenderingContext && bodies.some(b=>b.id==='head-screen'))
        await DeckResources.script('models/chick/motion.js');
    },
    build:surface=>DeckMechanismAssembly(assembly,{terrain,grid,ground,hasTarget,mid},surface),
    caption2D:error=>error.message+' Showing body centers. Drag to rotate.',
    caption3D:terrain?.objects.some(o=>o.radius)?
      'Orange balls · Blue contact spheres · '+(free?'Camera follows the center of mass.':'25 mm grid'):
      grid?'Drag to rotate · Camera follows travel · 25 mm grid':
      free?'Drag to rotate · Free flight · Camera follows the center of mass. No contacts.':
      'Drag to rotate · Fixed base, gravity and estimated inertia. No collisions.'
  });
  let sample={};
  mark.onchange=()=>{sample.show=mark.checked;surface.redraw();};
  function draw(poses,motion,world,centroid) {
    if (arguments.length>1) sample={motion,world,centroid};
    sample.poses=poses;
    sample.show=mark.checked;
    surface.draw(sample);
  }
  draw();
  return {draw,ready:surface.ready,dispose(){mark.onchange=null;surface.dispose();}};
}

// Only an applied test enters the assembly snapshot. Readings follow frame review.
function DeckRigidPanel(el,add,change) {
  const box=el('rigid'),field=id=>el('rigid-'+id);
  const support=field('support'),target=field('target');
  let assembly,rig,spec;
  const {fmt,xyz,read,write,draw:readings}=DeckRigidFields(field,add,'rigid-');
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
      const test=read(support.value==='free');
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
    write(test);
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
    readings(b,rig.properties.centerMm);
  }
  return {configure,draw};
}
