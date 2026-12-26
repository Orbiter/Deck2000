'use strict';

function DeckMechanismPanel(el,add,change) {
  const box=el('assembly'),model=el('model'),child=el('child'),kind=el('joint-kind');
  const error=message=>{el('model-error').textContent=message;};
  let settings,mode,assembly,bodies,parts,preview,epoch=0,fields=[],selected;
  const collections=new Map();
  function choice(select,text,value) { select.add(new Option(text,value)); }
  async function refresh() {
    try {
      await DeckCircuitDesigner.loadModels();
      const store=DeckDesignStore.open(await window.vfsReady,'models',DeckCatalog.validatePersonalModel);
      const {entries,errors}=await store.list();
      collections.clear();
      model.replaceChildren();
      function option(m,source,prefix) {
        collections.set(m.id,{m,source});
        choice(model,prefix+' · '+m.name,m.id);
      }
      for (const {data} of entries) option(data.model,data.source||data.id,'Mine');
      for (const m of Object.values(modelCatalog)) option(m,m.id,'Deck2000');
      model.value=collections.has(assembly?.model)?assembly.model:collections.has(selected)?selected:'robot-pan-tilt';
      if (errors.length) error(errors[0]);
    } catch (e) {error(e.message);}
  }
  box.ontoggle=()=>{if (box.open && change) refresh();};
  function save(next) {
    try {
      if (next) DeckMechanism.compile(next,parts);
      const config={...settings,components:mode!=='stride' || !!next && next.model!=='robot-stride'};
      if (next?.model!==assembly?.model) delete config.mobile;
      if (next) config.assembly=next;
      else delete config.assembly;
      change(config);
    } catch (e) {error(e.message);}
  }
  el('components').onchange=()=>{
    if (!assembly) change({...settings,components:el('components').checked});
  };
  el('detach').onclick=()=>save(null);
  el('link-model').onclick=()=>{
    const pick=collections.get(model.value);
    if (!pick) return error('Select a model first.');
    selected=pick.m.id;
    save(DeckMechanism.capture(pick.m,pick.source,parts,DeckPages.entries));
  };
  const dims=['x','y','z'];
  function jointType() {
    el('actuator').hidden=kind.value==='fixed';
    el('pivot').hidden=kind.value!=='revolute';
    el('travel-unit').textContent=kind.value==='prismatic'?'Travel (mm)':'Travel (°)';
  }
  function edit() {
    const body=assembly.bodies.find(b=>b.id===child.value);
    if (!body) return;
    const mass=bodies.find(b=>b.id===body.id)?.mass;
    el('body-mass').value=mass?.grams??'';
    el('mass-source').value=mass?.status||'estimated';
    const j=assembly.joints.find(j=>j.child===child.value);
    kind.value=j?.kind||'fixed';
    el('parent').replaceChildren();
    choice(el('parent'),'World','');
    for (const b of assembly.bodies) if (!b.owner && b!==body) choice(el('parent'),b.id,b.id);
    el('parent').value=j?.parent||'';
    if (j?.driver) el('driver').value=j.driver;
    el('axis').value=j?.axis||'Z';
    el('travel').value=j?.travel??90;
    dims.forEach((v,i)=>{el('pivot-'+v).value=(j?.pivot||body.position)[i];});
    jointType();
  }
  child.onchange=edit;
  kind.onchange=jointType;
  el('apply-joint').onclick=()=>{
    const joint={child:child.value,parent:el('parent').value,kind:kind.value};
    if (joint.kind!=='fixed') Object.assign(joint,{driver:el('driver').value,axis:el('axis').value,
      pivot:dims.map(v=>parseFloat(el('pivot-'+v).value)),travel:parseFloat(el('travel').value)});
    const grams=el('body-mass').value;
    const mass=grams===''?null:{grams:Number(grams),status:el('mass-source').value};
    const updated=assembly.bodies.map(b=>b.id===child.value?{...b,mass}:b);
    save({...assembly,bodies:updated,joints:assembly.joints.filter(j=>j.child!==child.value).concat(joint)});
  };
  function configure(doc,plan,config) {
    const ticket=++epoch;
    preview?.dispose();
    preview=null;
    settings=config;
    mode=plan.mode;
    assembly=config?.assembly;
    box.hidden=change?!assembly && !doc.instances.some(p=>['electronics_arduino_nano_v3','electronics_raspberry_pi_pico2',...Object.keys(DeckESP32)].includes(p.definition)):!assembly;
    el('preview').hidden=true;
    fields=[];
    error('');
    const generic=['nano','esp32','pico'].includes(plan.mode);
    el('components').checked=generic;
    el('components').disabled=!!assembly || !change || generic && !config?.components;
    el('model-settings').hidden=!change;
    el('detach').disabled=!assembly;
    el('bindings').replaceChildren();
    el('joints').hidden=!assembly || !change;
    el('assembly-title').textContent=assembly?'Model assignments & joints':'Components & mechanical model';
    parts=doc.instances;
    if (!assembly) return;
    const mechanism=plan.routing?.mechanism;
    if (!mechanism) {
      el('joints').hidden=true;
      error('Check the wiring or reload the model to rebuild assignments.');
      return;
    }
    bodies=mechanism.bodies;
    const {joints}=mechanism;
    const bindings=DeckMechanism.associate(assembly,parts);
    const current=child.value;
    child.replaceChildren();
    el('driver').replaceChildren();
    for (const body of bodies) {
      if (body.owner) continue;
      choice(child,body.id,body.id);
      if (['motor_sg90','motor_n20','motor_n20_encoder','motor_n20_m4_55','motor_tt_dual_shaft','motor_jgy370'].includes(body.helper)) choice(el('driver'),body.id,body.id);
    }
    child.value=bodies.find(b=>b.id===current)?.id||joints.find(j=>j.kind!=='fixed')?.child||bodies[0].id;
    edit();
    add(el('bindings'),'h3','','Circuit → model');
    for (const p of parts) {
      const candidates=bodies.filter(b=>b.helper===p.definition);
      if (!candidates.length) continue;
      const label=add(el('bindings'),'label','',p.id);
      const select=add(label,'select');
      choice(select,'Unassigned','');
      for (const b of candidates) choice(select,b.id,b.id);
      select.value=bindings.find(b=>b.device===p.id)?.body||'';
      select.disabled=!change;
      select.onchange=()=>{
        // Moving an assignment also frees the old body for unique matching.
        const next=bindings.filter(b=>b.device!==p.id && b.body!==select.value);
        next.push({device:p.id,body:select.value||null});
        save({...assembly,bindings:next});
      };
    }
    el('preview').hidden=false;
    el('model-title').textContent=assembly.name;
    const known=bodies.filter(b=>b.mass),grams=known.reduce((sum,b)=>sum+b.mass.grams,0);
    const measured=known.filter(b=>b.mass.status==='measured').length;
    el('mass').textContent=bodies.length+' bodies · '+grams.toFixed(2)+' g known subtotal · '+measured+
      ' measured · '+(known.length-measured)+' estimated · '+(bodies.length-known.length)+' unknown';
    const moving=new Set();
    for (const j of joints) if (j.kind!=='fixed' || moving.has(j.parent)) moving.add(j.child);
    const missing=bodies.filter(b=>moving.has(b.id) && !b.mass);
    if (missing.length) el('mass').textContent+=' · Load omitted for '+missing.map(b=>b.id).join(', ')+'.';
    el('joint-values').replaceChildren();
    for (const [i,j] of joints.entries()) if (j.kind!=='fixed') {
      const row=add(el('joint-values'),'div','sim-line');
      add(row,'span','',j.child+' · '+j.axis);
      const linked=mechanism.bindings.some(b=>b.body===j.driver);
      fields.push({i,linked,unit:j.kind==='revolute'?'°':' mm',output:add(row,'strong')});
    }
    if (!fields.length) add(el('joint-values'),'p','','Fixed assembly. Use the joint editor to define motion.');
    preview=DeckMechanismPreview(el,assembly,()=>ticket===epoch,plan.routing.dc?.rover,plan.routing.mobile);
    draw();
  }
  function draw(sample) {
    for (const {output,i,unit,linked} of fields) output.textContent=linked?
      (sample?.mechanism?.[i].value??0).toFixed(1)+unit:'Assign actuator';
    preview?.draw(sample?.mechanism,sample?.mobile,sample?.environment);
  }
  return {configure,draw};
}

// The preview renders the worker's transforms over preparePart placements.
// Exploded offsets and the camera are local to the view.
function DeckMechanismPreview(el,assembly,current,rover,mobile) {
  let motion,world,grid,target,wall,identity;
  const ground=rover?(assembly.model==='rat01-mini'?-4:-8):0;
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
    } else base.multiply(turn).multiply(translation(0,-m.offset,0));
    return {x:base.elements[12],y:base.elements[13],pose:()=>base};
  }
  const box=el('model-scene'),button=el('explode'),note=el('model-note');
  let renderer,scene,camera,objects=[],radius,center,poses,drag,angle=-1.05,elevation=.42,exploded=false;
  const bodies=assembly.bodies;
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
    canvas.append(dot);
    return dot;
  });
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
  function draw(next,body,environment) {
    poses=next;
    if (arguments.length>1) {motion=body;world=environment;}
    const base=chassis(motion);
    const follow=[base?.x||0,base?.y||0,0];
    const byId=new Map(poses?.map(p=>[p.id,p]));
    if (!renderer) {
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
    if (grid) {
      grid.position.set(Math.round(focus.x/25)*25,Math.round(focus.y/25)*25,ground);
      const v=world?.values;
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
  box.onpointerdown=e=>{drag=[e.clientX,e.clientY];box.setPointerCapture(e.pointerId);};
  box.onpointermove=e=>{
    if (!drag) return;
    angle-=(e.clientX-drag[0])*.012;
    elevation=Math.max(-1.5,Math.min(1.5,elevation+(e.clientY-drag[1])*.012));
    drag=[e.clientX,e.clientY];
    draw(poses);
  };
  box.onpointerup=box.onpointercancel=()=>{drag=null;};
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(()=>draw(poses));
  observer?.observe(box);
  function dispose() {
    lid.remove();
    observer?.disconnect();
    scene?.traverse(m=>{if (m.isMesh || m.isLineSegments) {m.geometry.dispose();m.material.dispose();}});
    renderer?.dispose();
    renderer=null;
  }
  async function load() {
    await DeckCircuitDesigner.loadModels();
    if (!current()) return;
    const T=THREE;
    if (assembly.cover) {
      const cover=assembly.cover;
      if (cover.rat) {
        await DeckCircuitDesigner.load('models/rat01/motion');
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
    if (assembly.model==='chick') {
      await DeckCircuitDesigner.load('models/chick/motion');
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
      if (b.id==='head-screen' && assembly.model==='chick') pipScreen(group,[])('sweet');
      const node=new T.Group();
      node.matrixAutoUpdate=false;
      node.add(group);
      scene.add(node);
      objects.push({id:b.id,node});
    }
    const bounds=new T.Box3().setFromObject(scene);
    radius=Math.max(1,bounds.getSize(new T.Vector3()).length()/2);
    center=bounds.getCenter(new T.Vector3());
    if (mobile?.enabled) {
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
    camera=new T.OrthographicCamera(-1,1,1,-1,.01,12*radius);
    camera.up.set(0,0,1);
    renderer=new T.WebGLRenderer({antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    draw(poses);
    box.replaceChildren(renderer.domElement);
    note.textContent=grid?'Drag to rotate · Camera follows travel · 25 mm grid':
      rover?'Drag to rotate · The camera follows the chassis. See the overhead view for travel.':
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
