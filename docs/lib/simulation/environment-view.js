'use strict';

// The SVG projects the worker's rays. The only scene calculated in the
// view is the idle preview before a worker has started.
function DeckWorldPanel(el,add,shape,change,send) {
  const box=el('environment'),map=el('world-map'),fields=DeckWorldFields();
  const output=el('world-readings'),controls=el('world-controls');
  let spec,config,mount,preview,draft,active,locked,drag,scale,vehicle;
  let X=160,Y=155,spatialSensors;
  const terrain=DeckTerrainEditor(el,add,shape,change,(value,patch)=>{
    change({...config,terrain:value,environment:{...draft,...patch}});
  });
  const track=el('track');
  track.onchange=()=>{
    if (!change || track.disabled || !['ridges','flat'].includes(track.value)) return;
    change({...config,terrain:track.value==='ridges'?DeckWalkingTrack():DeckFlatFloor()});
  };
  const sliders=new Map(),rows=new Map(),links=new Map();
  const set=(node,label)=>{if (node.textContent!==label) node.textContent=label;};
  function save(reset=false) {
    const next={...config};
    if (reset) {
      delete next.environment;
      delete next.terrain;
      if (box.hidden) delete next.followers;
    } else {
      next.environment={...draft};
      const followers=[...links].filter(([,select])=>select.value).map(([id,node])=>
        node.value.startsWith('dc:')?{id,motor:node.value.slice(3)}:{id,servo:node.value});
      if (followers.length) next.followers=followers;
      else delete next.followers;
    }
    change(next);
  }
  el('clear-world').onclick=el('world-default').onclick=()=>save(true);
  el('world-save').onclick=()=>save();
  function edit(patch) {
    if (locked) return;
    if (active) send('trigger',{world:patch});
    else {
      preview.change(patch);
      display(preview.snapshot(0));
    }
  }
  function slider(parent,key) {
    const [label,unit,min,max]=fields[key];
    const row=add(parent,'label','sim-world-slider');
    add(row,'span','',label);
    const input=add(row,'input'),value=add(row,'output');
    Object.assign(input,{id:'sim-world-'+key,type:'range',min,max,step:1});
    value.setAttribute('for',input.id);
    input.oninput=()=>edit({[key]:Number(input.value)});
    input.onchange=()=>{if (!locked && !active) save();};
    sliders.set(key,{input,value,unit});
  }
  function configure(plan,settings) {
    const focused=document.activeElement?.id;
    const expanded=controls.querySelector('details')?.open;
    spec=plan.routing;
    config=settings;
    box.hidden=!spec?.environment;
    el('clear-world').hidden=!(change && plan.problem && (settings?.environment || settings?.followers || settings?.terrain));
    drag=null;
    if (box.hidden) return;
    output.replaceChildren();
    controls.replaceChildren();
    el('world-rays').replaceChildren();
    sliders.clear();rows.clear();links.clear();
    const has=(...kinds)=>spec.sensors.some(s=>kinds.includes(s.kind));
    const spatial=spatialSensors=has('range','sonar','pir');
    el('map').hidden=!spec.spatial;
    if (spec.spatial) {
      terrain.configure(spec,plan.mode);
      if (spec.duo && spec.leg?.side==='robot') {
        track.value=!spec.terrain || DeckExperiment.same(spec.terrain,DeckFlatFloor())?'flat':
          DeckExperiment.same(spec.terrain,DeckWalkingTrack())?'ridges':'custom';
        set(el('track-hint'),track.value==='custom'?'Edit the existing terrain under Physical world.':
          spec.leg.playback?'Recorded commands do not react to the IMU.':
          'Use Continuous to walk. Compare contact heights and roll correction below the robot. Edit individual ramps under Physical world.');
      }
      const note=spec.dc?.rover?'Set solid contact under Robot settings. Ramps and grip zones affect the wheels.':
        DeckCapabilities.isDuo(plan.mode)?'Use complete robot mode for foot and body contact. Gravity is set under mechanical settings.':
        spec.mobile?.kind==='stride'?'Enable walking for toe contact.':spec.pip?'Hops use the surface under the foot.':
        spec.mechanism?.spatial?'Add contact spheres where parts should touch the scene. The rest of the model passes through.':
        'Balls and obstacles can cross the sensor beam.';
      const target=spec.environment.width && spec.environment.height?
        'The yellow target can also move during a run. ':'Increase target width and height to restore the yellow target. ';
      set(el('map-note'),(change?'Drag loose objects while idle. ':'')+(spatial?target:'')+note);
    }
    for (const {id,kind,address} of spec.sensors) {
      const row=add(output,'div','sim-world-sensor');
      add(row,'span','',id+(address?' · 0x'+address.toString(16):''));
      const reading=add(row,'strong'),note=add(row,'small');
      let line,dot;
      if (['sonar','range','pir'].includes(kind)) {
        const g=el('world-rays');
        line=shape(g,'path',{fill:'none','stroke-width':2});
        dot=shape(g,'circle',{r:4.5,fill:'#fff',stroke:'#182437'});
      }
      rows.set(id,{reading,note,line,dot});
      if (!spec.pip && !spec.duo && ['angle','range','sonar','compass','pir'].includes(kind) && (spec.servos.length || spec.dc)) {
        const label=add(row,'label','','Follow shaft');
        const select=add(label,'select');
        const mounted=spec.mechanism?.bindings.find(b=>b.device===id)?.body;
        select.add(new Option(mounted?'Model · '+mounted:'Bench',''));
        for (const s of spec.servos) select.add(new Option(s.id,s.id));
        for (const c of spec.dc?.channels||[]) select.add(new Option('DC · '+c.key,'dc:'+c.key));
        const source=spec.followers.find(f=>f.id===id);
        select.value=source?.motor?'dc:'+source.motor:source?.servo||'';
        select.onchange=()=>save();
        links.set(id,select);
      }
    }
    if (spec.spatial && spec.dc?.rover) vehicle=DeckDCMap(el('world-rays'),shape,spec.dc);
    else vehicle=null;
    if (spatial) for (const name of ['distance','side']) slider(controls,name);
    if (has('pir')) slider(controls,'warm');
    for (const [kind,key] of [['light','lux'],['pressure','pressure'],['compass','north'],
      ['compass','field'],['angle','angle'],['angle','magnet'],['angle','agc'],['rain','wet'],['sound','noise'],['vibration','shake']])
      if (has(kind)) slider(controls,key);
    if (has('sonar','pressure')) slider(controls,'temperature');
    if (spatial || has('compass')) {
      const more=add(controls,'details');
      more.open=!!expanded;
      add(more,'summary','',spatial?'Target, wall & measurement':'Bench orientation');
      if (spatial) for (const name of ['width','height','sweep','wall']) slider(more,name);
      if (!spec.pip && !spec.duo) for (const name of ['yaw','pitch']) slider(more,name);
      if (has('range','sonar')) slider(more,'scatter');
      if (spatial) add(more,'p','','Zero width removes the target. Set wall distance to zero to remove the wall. Sweep repeats every 4 s. '+
        (spec.mobile?.kind==='rover' && spec.mobile.enabled?'The chassis stops at the wall or target.':'Balls and contact spheres hit the wall and target.'));
    }
    const notes=[];
    if (spec.guard) notes.push('Obstacle stop centers DUO below 300 mm or on no return.');
    else if (spec.duo) notes.push('The original DUO gait leaves the distance sensor idle. Try DUO · Obstacle stop to use it.');
    if (spec.obstacleServo!=null) notes.push('The generated program moves the servo below 300 mm.');
    if (has('sound','vibration','rain')) notes.push('Digital threshold at 50% of simulated input.');
    if (has('range')) notes.push('Virtual register subset only. Use hardware-specific initialization on a real sensor.');
    if (has('pir')) notes.push('Move a warm target through the beam to trigger motion.');
    notes.push(change?'Edit the starting scene while idle. Changes during a run are recorded.':'Run to change inputs. Edit the starting scene in My Circuits.');
    set(el('world-help'),notes.join(' '));
    el('world-actions').hidden=!change;
    mount=DeckCapabilities.isDuo(plan.mode)?()=>({origin:spec.rangeMount,dir:spec.rangeDir||[0,-1,0]}):
      spec.mechanism?DeckServoSystem(spec,spec.servos).mount:null;
    preview=DeckEnvironment(spec,mount);
    for (const {input} of sliders.values()) if (input.id===focused) input.focus({preventScroll:true});
  }
  function draw(sample,running,replay,review=false) {
    if (box.hidden) return;
    active=running;
    locked=review || !!replay || !active && (!change || !!sample);
    track.disabled=!change || running || review || !!replay || track.value==='custom';
    terrain.lock(locked || active);
    for (const {input} of sliders.values()) input.disabled=locked;
    for (const select of links.values()) select.disabled=review || running || !change;
    el('world-save').disabled=review || running || !sample;
    el('world-default').disabled=review || running;
    set(el('world-state'),review?'Review':replay?'Replay':active?(sample?.paused?'Paused':'Live'):sample?'Stopped':'Start');
    if (!sample) preview=DeckEnvironment(spec,mount);
    display(sample?.environment||preview.snapshot(0),sample);
  }
  function display(world,sample) {
    draft=world.values;
    for (const [key,{input,value,unit}] of sliders) {
      const n=draft[key];
      input.value=String(n);
      set(value,['warm','magnet'].includes(key)?n?'Yes':'No':String(n)+(unit?' '+unit:''));
    }
    if (!el('map').hidden) {
      const drive=sample?.drivetrain;
      if (!drag) {
        const target=spatialSensors && draft.width && draft.height;
        const b=spec.dc?.rover?drive?.body:sample?.mobile;
        const bx=b?.x||sample?.leg?.position?.[0]||0,by=b?.y??sample?.leg?.position?.[1]??-(b?.distance||0);
        let half=Math.max(180,target?Math.abs(draft.side)+draft.sweep+draft.width/2:0,Math.abs(bx)+150);
        let front=Math.max(160-by,spatialSensors?draft.wall:0,target?draft.distance+160:0),back=Math.max(120,by+135);
        for (const o of terrain.items(sample)) {
          if (o.radius) {
            half=Math.max(half,Math.abs(o.x)+o.radius);
            front=Math.max(front,o.radius-o.y);back=Math.max(back,o.radius+o.y);
            continue;
          }
          const a=o.yaw*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
          const depth=(o.width*s+o.depth*c)/2;
          half=Math.max(half,Math.abs(o.x)+(o.width*c+o.depth*s)/2);
          front=Math.max(front,depth-o.y);back=Math.max(back,depth+o.y);
        }
        scale=Math.min(145/half,145/(front+back));
        Y=20+front*scale;
      }
      terrain.draw(scale,X,Y,sample);
      vehicle?.(drive,scale,X,Y);
      const x=X+world.center*scale,y=Y-draft.distance*scale;
      const w=spatialSensors?draft.width*scale:0,h=120*scale;
      for (const [k,v] of Object.entries({x:x-w/2,y:y-h,width:w,height:draft.height?h:0}))
        el('world-target').setAttribute(k,v);
      el('world-wall').setAttribute('d',spatialSensors && draft.wall?'M0 '+(Y-draft.wall*scale)+'H320':'');
      const step=scale>.12?100:scale>.065?250:500;
      let path='M160 0V178M0 '+Y+'H320';
      for (let i=1;i*step*scale<161;i++) {
        const d=i*step*scale;
        path+='M'+(160-d)+' 0V178M'+(160+d)+' 0V178M0 '+(Y-d)+'H320M0 '+(Y+d)+'H320';
      }
      el('world-grid').setAttribute('d',path);
      set(el('world-scale'),step+' mm grid');
    }
    for (const {id,beam,reading,count,us} of world.sensors) {
      const row=rows.get(id);
      const open=sample?.rangeConnected===false;
      set(row.reading,open?'Bus open':reading??'Waiting for program');
      let detail=count?'Sample '+count+' · '+(us/1000000).toFixed(3)+' s':'';
      if (beam) {
        const xy=p=>(X+p[0]*scale)+' '+(Y+p[1]*scale);
        row.line.setAttribute('d','M'+xy(beam.origin)+'L'+xy(beam.end));
        row.line.setAttribute('stroke',beam.mm==null?'#a4b7c8':'#5ee6c4');
        row.line.setAttribute('stroke-dasharray',beam.mm==null?'4 3':'none');
        row.dot.setAttribute('transform','translate('+xy(beam.origin)+')');
        detail='Aim · '+beam.hit+(beam.mm==null?'':' '+Math.round(beam.mm)+' mm')+(detail?' · '+detail:'');
      }
      set(row.note,detail);
    }
  }
  function position(e) {
    const point=map.createSVGPoint();
    point.x=e.clientX;point.y=e.clientY;
    const p=point.matrixTransform(map.getScreenCTM().inverse());
    return {x:(p.x-X)/scale,y:(Y-p.y)/scale};
  }
  function move(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const p=position(e);
    if (drag.object) {
      const bound=v=>Math.max(-4000,Math.min(4000,Math.round(v)));
      drag.object.x=bound(p.x-drag.x);
      drag.object.y=bound(drag.y-p.y);
      display(preview.snapshot(0));
      return;
    }
    edit({side:Math.max(-2000,Math.min(2000,Math.round(p.x-drag.x))),
      distance:Math.max(50,Math.min(4000,Math.round(p.y-drag.y)))});
  }
  map.onpointerdown=e=>{
    if (locked || drag || e.button!==0) return;
    const p=position(e),grab=e.target===el('world-target');
    const id=Number(e.target.closest('[data-object]')?.dataset.object);
    if (id) {
      const object=terrain.start(id);
      if (!object) return;
      drag={id:e.pointerId,x:p.x-object.x,y:p.y+object.y,object};
      map.setPointerCapture(e.pointerId);
      return;
    }
    if (!spatialSensors || !draft.width || !draft.height) return;
    // Keep the grabbed point under the pointer. Range is measured to
    // the front face, so snapping its center would add 60 mm on click.
    drag={id:e.pointerId,x:grab?p.x-draft.side:0,y:grab?p.y-draft.distance:0};
    map.setPointerCapture(e.pointerId);
    if (!grab) move(e);
  };
  map.onpointermove=move;
  map.onpointerup=map.onpointercancel=map.onlostpointercapture=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    const object=drag.object;
    drag=null;
    if (!active && !locked) {
      if (object) terrain.save();
      else save();
    }
  };
  return {configure,draw};
}

// World geometry is a circuit edit. The live target remains a timed input.
// Keep the controls mounted during saves so keyboard focus survives a replan.
function DeckTerrainEditor(el,add,shape,change,commit) {
  const panel=el('terrain'),fields=el('terrain-fields'),objects=el('world-objects');
  const error=message=>{el('terrain-error').textContent=message;};
  const names={block:'Block',ramp:'Ramp',patch:'Grip zone',ball:'Ball',contact:'Contact sphere'};
  const colors={block:'#ef8966',ramp:'#60cbbc',patch:'#8398ec',ball:'#fb794d',contact:'#55cffa'};
  const defaults=DeckFlatFloor;
  let data=defaults(),selected=0,mode,current,locked=true,version=0;
  const item=()=>data.objects.find(o=>o.id===selected);
  const number=(parent,id,label,lo,hi,step=1)=>{
    const row=add(parent,'label','',label),input=add(row,'input');
    Object.assign(input,{id:'sim-terrain-'+id,type:'number',min:lo,max:hi,step,required:true});
    return input;
  };
  const button=(parent,label,fn)=>{
    const b=add(parent,'button','btn',label);
    b.type='button'; b.onclick=fn;
    return b;
  };
  const pair=parent=>add(parent,'div','sim-pair');
  const layout=add(add(fields,'label','','Start with a scene'),'select');
  layout.id='sim-terrain-layout';
  for (const [k,v] of [['','Choose a layout…'],['clear','Clear floor'],['course','Obstacle course'],
    ['ridges','DUO · Low ridges (1 mm)'],['hill','Ramp crossing'],['split','Split grip'],['steps','Small steps'],
    ['impact','Two-ball impact'],['cross','Rolling obstacle'],['push','Rover push'],['drop','Drop onto a part']]) layout.add(new Option(v,k));
  const floorSettings=pair(fields);
  const gravity=number(floorSettings,'gravity','Gravity (m/s²)',1,20,.01);
  const friction=number(floorSettings,'floor','Floor grip (%)',0,150);
  const actions=add(fields,'div','sim-buttons');
  const createButtons={};
  for (const [kind,title] of Object.entries(names)) {
    const b=createButtons[kind]=button(actions,'+ '+title,()=>{
      if (data.objects.length>=24) return error('A world can contain up to 24 objects.');
      const count=data.objects.length;
      if (kind==='ball' || kind==='contact') {
        const o=kind==='ball'?ball(0,-320,140,30):contact(preferred());
        if (kind==='ball') {
          // Find an open launch point rather than stacking new balls.
          while (o.x<3800 && DeckTerrainStart(current,data)) o.x+=80;
        }
        selected=o.id;
        save();
        return;
      }
      const o=create(kind,0,-350-40*count,kind==='block'?140:300,kind==='ramp'?400:140,
        kind==='patch'?0:kind==='ramp'?35:180,kind==='patch'?20:100);
      selected=o.id;
      save();
    });
    b.dataset.kind=kind;
  }
  const edit=add(fields,'div');
  const pick=add(add(edit,'label','','Selected object'),'select');
  pick.id='sim-terrain-object';
  pick.onchange=()=>{select(Number(pick.value));drawLast();};
  const part=add(add(edit,'label','','Attached to part'),'select');
  part.id='sim-terrain-part';
  part.onchange=()=>{
    if (locked) return;
    item().body=part.value;
    save();
  };
  const params={};
  for (const row of [
    [['x','X right (mm)',-4000,4000],['y','Forward (mm)',-4000,4000]],
    [['width','Width (mm)',10,4000],['depth','Depth (mm)',10,4000]],
    [['height','Height (mm)',1,1200],['yaw','Rotation (°)',-180,180]],
    [['z','Center Z (mm)',-4000,4000],['radius','Radius (mm)',5,300]],
    [['grip','Local grip (%)',0,150],['bounce','Bounce (%)',0,100]],
    [['grams','Mass (g)',1,10000],['vz','Up (mm/s)',-3000,3000]],
    [['vx','Right (mm/s)',-3000,3000],['vy','Rearward (mm/s)',-3000,3000]]
  ]) {
    const group=pair(edit);
    for (const [key,label,lo,hi] of row) params[key]=number(group,key,label,lo,hi);
  }
  const note=add(edit,'p');
  const tools=add(edit,'div','sim-buttons');
  button(tools,'Duplicate',()=>{
    if (data.objects.length>=24) return error('Remove an object before duplicating another.');
    const o=item();
    const offset=o.radius?2*o.radius+10:60;
    const copy=insert({...o,x:o.x+offset<=4000?o.x+offset:o.x-offset,y:o.radius?o.y:Math.max(-4000,o.y-60)});
    selected=copy.id;save();
  });
  button(tools,'Remove',()=>{
    data.objects=data.objects.filter(o=>o.id!==selected);
    selected=0;save();
  });
  const reuse=add(fields,'div','sim-buttons');
  const list=add(fields,'select');
  list.hidden=true;
  list.setAttribute('aria-label','Use the scene from another saved circuit');
  const imports=new Map();
  button(reuse,'Copy from My Circuits…',async()=>{
    const ticket=version;
    try {
      const store=DeckDesignStore.open(await window.vfsReady,'circuits',DeckCircuitSession.check);
      const {entries}=await store.list();
      if (ticket!==version || locked) return;
      imports.clear();
      list.replaceChildren(new Option('Choose a circuit…',''));
      for (const {data:record} of entries) {
        const simulation=record.layout.simulation;
        if (!DeckTerrainValid(simulation?.terrain)) continue;
        imports.set(record.id,simulation);
        list.add(new Option(record.name,record.id));
      }
      list.hidden=!imports.size;
      error(imports.size?'':'No saved physical worlds yet.');
    } catch(e) {error(e.message);}
  });
  list.onchange=()=>{
    const from=imports.get(list.value);
    if (!from || locked) return;
    data=structuredClone(from.terrain);
    selected=0;
    save(DeckWorldValid(from.environment)?from.environment:{});
  };
  add(fields,'p','','Changes save with this circuit. Undo restores the previous scene. Local grip replaces floor grip and scales tire or foot friction. Forward is −Y.');
  function create(kind,x,y,width,depth,height,grip=100,yaw=0) {
    return insert({kind,x,y,width,depth,height,grip,yaw});
  }
  function ball(x,y,z,radius,extra={}) {
    return insert({kind:'ball',x,y,z,radius,grams:50,vx:0,vy:0,vz:0,grip:40,bounce:45,...extra});
  }
  function preferred() {
    const rig=current.mechanism;
    const moving=new Set(rig.joints.filter(j=>j.kind!=='fixed').map(j=>j.child));
    return rig.bodies.find(b=>b.id===item()?.body)||
      rig.bodies.filter(b=>!b.owner).sort((a,b)=>Number(moving.has(b.id))-Number(moving.has(a.id))||
        b.position[2]-a.position[2])[0];
  }
  function contact(b) {
    const z=Math.max(0,Math.ceil(16-b.position[2]));
    const offset=DeckRigid().map(DeckBodyAxes(b.rotation),[0,0,z]).map(Math.round);
    return insert({kind:'contact',body:b.id,x:offset[0],y:offset[1],z:offset[2],radius:15,grip:55,bounce:35});
  }
  function insert(o) {
    let id=1;
    while (data.objects.some(o=>o.id===id)) id++;
    o.id=id;
    data.objects.push(o);
    return o;
  }
  layout.onchange=()=>{
    if (!layout.value) return;
    data=defaults();
    if (layout.value==='ridges') {
      data=DeckWalkingTrack();
      layout.value='';selected=0;
      save();
      return;
    }
    if (layout.value==='impact') {
      ball(-150,-270,35,35,{vx:550,grip:0,bounce:90});
      ball(100,-270,35,35,{grip:0,bounce:90});
      create('block',350,-270,30,260,150);
    }
    if (layout.value==='cross' || layout.value==='push') {
      const scene=DeckMovingScene(layout.value,current.dc?.rover?current.dc.cfg:null);
      data=scene.terrain;
      layout.value='';selected=0;
      save(scene.environment);
      return;
    }
    if (layout.value==='drop') {
      const b=preferred();
      contact(b);
      ball(Math.round(b.position[0]),Math.round(b.position[1]),Math.ceil(Math.max(16,b.position[2]))+120,24);
    }
    if (layout.value==='course') {
      create('block',-160,-360,360,80,170,100,15);
      create('block',185,-720,420,90,120,100,-18);
      create('block',0,-1150,940,60,220);
    }
    if (layout.value==='hill') {
      create('ramp',0,-400,600,600,15);
      create('block',0,-1050,720,75,240);
    }
    if (layout.value==='split') create('patch',-160,-300,320,1050,0,8);
    if (layout.value==='steps') {
      const start=current.dc?.rover?Math.ceil(current.dc.cfg.length/2+Math.abs(current.dc.cfg.offset)):0;
      create('block',0,-92-start,220,40,3);
      create('block',0,-170-start,220,60,6);
      create('block',0,-260-start,220,80,9);
    }
    layout.value='';selected=0;
    save({width:0,wall:0,sweep:0});
  };
  function save(environment={}) {
    if (locked) return;
    let issue=!DeckTerrainValid(data)?'Check object dimensions, center height and grip.':
      DeckTerrainStart({...current,environment:{...current.environment,...environment}},data);
    if (!issue && current.mechanism?.test?.support==='free' && !data.objects.some(o=>o.kind==='contact'))
      issue='Reset to a fixed base before removing the last contact sphere.';
    if (issue) {
      configure(current,mode);
      drawLast();
      return error(issue);
    }
    error('');
    commit(structuredClone(data),environment);
  }
  for (const [key,node] of Object.entries({...params,gravity,floor:friction})) node.onchange=()=>{
    if (locked) return;
    if (!node.checkValidity()) {node.reportValidity();return;}
    const v=Number(node.value);
    const prev=structuredClone(data);
    if (key==='floor') data.grip=v;
    else if (key==='gravity') data.gravity=Math.round(v*100);
    else item()[key]=key==='y'?-v:v;
    if (!DeckTerrainValid(data)) {
      data=prev;select(selected);
      error(item()?.radius?'Check the radius and center height.':'Use a ramp depth at least four times the height.');
    } else save();
  };
  function select(id) {
    selected=id;
    const o=item();
    edit.hidden=!o;
    if (!o) return;
    pick.value=String(o.id);
    part.parentElement.hidden=o.kind!=='contact';
    if (o.body) part.value=o.body;
    for (const [key,input] of Object.entries(params)) {
      input.parentElement.hidden=input.disabled=!Object.hasOwn(o,key) || key==='height' && o.kind==='patch';
      input.value=input.disabled?'':key==='y'?-o.y:o[key];
      input.parentElement.parentElement.hidden=[...input.parentElement.parentElement.children].every(row=>row.hidden);
    }
    params.z.min=o.kind==='ball'?o.radius:-4000;
    params.height.max=o.kind==='ramp'?Math.floor(o.depth/4):1200;
    note.textContent=o.kind==='ball'?'A solid sphere. Set center height at least equal to its radius. Velocity uses world axes, with negative Y forward. Bounce is the percentage of incoming normal speed retained.':
      o.kind==='contact'?'A massless sphere attached to the part. Right, forward and Z are offsets along local +X, −Y and +Z. Position it with these fields. Only marked regions collide with the world.':
      o.kind==='patch'?'A flat patch changes grip without blocking a beam.':
      o.kind==='ramp'?'Two slopes meet at the center ridge. Approach along the depth. Maximum rise is one quarter of depth.':
      'A solid block has vertical sides. A low block can be below the sensor beam.';
  }
  function configure(spec,type) {
    version++;
    mode=type;
    data=structuredClone(spec.terrain||defaults());
    current=spec;
    const canAttach=!!current.mechanism?.spatial;
    createButtons.contact.hidden=!canAttach;
    for (const option of layout.children) {
      if (option.value==='ridges') option.hidden=!spec.duo;
      if (option.value==='push') option.hidden=!spec.dc?.rover;
      if (option.value==='drop') option.hidden=!canAttach;
    }
    part.replaceChildren();
    if (canAttach) for (const b of current.mechanism.bodies) part.add(new Option(b.id,b.id));
    list.hidden=true;
    fields.hidden=!change;
    gravity.parentElement.hidden=DeckCapabilities.isDuo(mode);
    gravity.value=data.gravity/100;
    friction.value=data.grip;
    pick.replaceChildren();
    error('');
    for (const o of data.objects) pick.add(new Option(names[o.kind]+' '+o.id,String(o.id)));
    select(item()?.id||data.objects[0]?.id||0);
    const count=data.objects.length;
    el('terrain-title').textContent='Physical world · '+(count?count+(count===1?' object':' objects'):'Flat floor');
  }
  function lock(value) {locked=fields.disabled=value;}
  function start(id) {
    if (locked || !id) return;
    select(id);
    panel.open=true;
    return item()?.body?null:item();
  }
  function items(sample) {
    const moved=sample?.environment?.collisions?.objects;
    return data.objects.map(o=>{
      if (!o.radius) return o;
      let p=moved?.find(b=>b.id===o.id)?.center;
      if (!p && o.body) {
        const b=current.mechanism.bodies.find(b=>b.id===o.body);
        const math=DeckRigid();
        p=math.add(b.position,math.rotate(DeckBodyAxes(b.rotation),[o.x,o.y,o.z]));
      }
      return p?{...o,x:p[0],y:p[1],z:p[2]}:o;
    });
  }
  let drawLast=()=>{},lastMap;
  function draw(scale,X,Y,sample) {
    drawLast=()=>draw(scale,X,Y,sample);
    const key=[version,selected,item()?.x,item()?.y,panel.open,X,Y,scale].join('/');
    if (key!==lastMap || data.objects.some(o=>o.radius)) {
      lastMap=key;
      drawObjects(scale,X,Y,sample);
    }
    drawContact(scale,X,Y,sample);
  }
  function drawObjects(scale,X,Y,sample) {
    objects.replaceChildren();
    for (const o of items(sample)) {
      const group=shape(objects,'g',{'data-object':o.id,transform:'translate('+(X+o.x*scale)+' '+(Y+o.y*scale)+') rotate('+(o.yaw||0)+')'});
      if (o.radius) {
        const color=colors[o.kind];
        shape(group,'circle',{r:Math.max(3,o.radius*scale),stroke:color,fill:color,'fill-opacity':o.body?.25:.85,'stroke-width':1.5});
        shape(group,'title',{}).textContent=names[o.kind]+' '+o.id+' · Z '+o.z.toFixed(1)+' mm';
        shape(group,'text',{x:0,y:3,'text-anchor':'middle','font-size':10,fill:'white'}).textContent=o.id;
        continue;
      }
      const w=o.width*scale,d=o.depth*scale,color=colors[o.kind];
      shape(group,'rect',{x:-w/2,y:-d/2,width:w,height:d,fill:color,'fill-opacity':o.kind==='patch'?.36:.74,
        stroke:o.id===selected && panel.open?'white':color,'stroke-width':1.5,'stroke-dasharray':o.kind==='patch'?'4 2':''});
      if (o.kind==='ramp') shape(group,'path',{d:'M'+(-w/2)+' 0H'+(w/2),stroke:'#e1fff6','stroke-width':1.5});
      const title=shape(group,'title',{});
      title.textContent=names[o.kind]+' '+o.id+' · '+o.height+' mm · '+o.grip+'% grip';
      shape(group,'text',{x:0,y:3,'text-anchor':'middle','font-size':10,fill:'white'}).textContent=o.id;
    }
  }
  function drawContact(scale,X,Y,sample) {
    const mobile=sample?.mobile,body=sample?.drivetrain?.body,leg=sample?.leg;
    const status=el('ground-state'),robot=el('world-robot');
    robot.replaceChildren();
    const meters=[];
    if (current.dc?.rover) {
      if (mobile?.hit) meters.push('Contact · '+mobile.hit);
      if (body && current.terrain) meters.push('Rise '+body.z.toFixed(1)+' mm','Pitch '+(-body.pitch*180/Math.PI).toFixed(1)+'°');
      const surfaces=sample?.drivetrain?.motors.filter(m=>m.surface).map(m=>m.surface+' '+m.grip.toFixed(2));
      if (surfaces?.length) meters.push('Grip · '+[...new Set(surfaces)].join(' / '));
    } else if (current.mechanism || current.leg || current.mobile) {
      const p=leg?.position;
      const x=p?.[0]??mobile?.x??0,y=p?.[1]??mobile?.y??-(mobile?.distance||0);
      const group=shape(robot,'g',{transform:'translate('+(X+x*scale)+' '+(Y+y*scale)+') rotate('+((mobile?.yaw||0)*180/Math.PI)+')'});
      shape(group,'circle',{r:Math.max(4,scale*40),fill:'#4197be',stroke:'#c2e9ff','fill-opacity':.7});
      shape(group,'path',{d:'M-4 0L0 -8L4 0Z',fill:'#fff'});
      const surfaces=leg?.surfaces||mobile?.feet?.map(f=>f.surface).filter(Boolean)||[mobile?.surface].filter(Boolean);
      if (surfaces.length) meters.push('Contact · '+[...new Set(surfaces)].join(' / '));
    }
    const collision=sample?.environment?.collisions,last=collision?.last;
    const panel=el('collisions'),moving=el('moving');
    panel.hidden=!collision;
    if (collision) {
      el('impact').textContent=last?collision.count+(collision.count===1?' contact start':' contact starts')+' · Last at '+last.ms.toFixed(1)+' ms · '+
        last.a+' / '+last.b+' · '+last.impulse.toFixed(3)+' mN·s':'No contact yet';
      const text=collision.objects.map(o=>{
        const item=data.objects.find(p=>p.id===o.id);
        return names[item.kind]+' '+o.id+' · Z '+o.center[2].toFixed(1)+' mm · '+Math.hypot(...o.velocity).toFixed(1)+' mm/s';
      }).join('\n');
      if (moving.textContent!==text) moving.textContent=text;
    }
    if (last && sample.now-last.ms<120) {
      const [x,y]=last.point;
      shape(robot,'circle',{cx:X+x*scale,cy:Y+y*scale,r:5,stroke:'#ffe08c','stroke-width':2,fill:'none'});
    }
    status.textContent=meters.join(' · ');
    status.hidden=!meters.length;
  }
  return {configure,lock,draw,start,save,items};
}


// Construct the same rectangular footprints and ridge planes shown on the map.
// Use the offline viewer's OBJ reader and local millimeter coordinates.
function DeckTerrainMesh(data,assembly) {
  const T=THREE,group=new T.Group(),moving=[];
  // The offline Three.js subset includes an OBJ reader. Build one unit
  // sphere for the entire preview and scale clones in world millimeters.
  function sphere() {
    const obj=[],steps=20;
    for (let j=0;j<=10;j++) {
      const t=Math.PI*j/10;
      for (let i=0;i<steps;i++) {
        const a=2*Math.PI*i/steps;
        obj.push('v '+[Math.cos(a)*Math.sin(t),Math.sin(a)*Math.sin(t),Math.cos(t)].join(' '));
      }
    }
    for (let j=0;j<10;j++) for (let i=0;i<steps;i++) {
      const a=j*steps+i+1,b=j*steps+(i+1)%steps+1;
      if (j) obj.push('f '+[a,a+steps,b].join(' '));
      if (j<9) obj.push('f '+[b,a+steps,b+steps].join(' '));
    }
    return new T.OBJLoader().parse(obj.join('\n')).children[0].geometry;
  }
  let geometry;
  for (const o of data.objects) {
    if (o.radius) {
      const b=assembly?.bodies.find(b=>b.id===o.body),math=DeckRigid();
      const p=[o.x,o.y,o.z];
      const start=b?math.add(b.position,math.rotate(DeckBodyAxes(b.rotation),p)):p;
      const mesh=new T.Mesh(geometry??=sphere(),new T.MeshStandardMaterial(o.body?
        {color:0x55cffa,transparent:true,opacity:.48,depthWrite:false,wireframe:true}:{color:0xff7442}));
      mesh.scale.setScalar(o.radius);
      mesh.position.set(...start);
      group.add(mesh);
      moving.push({mesh,start,id:o.id});
      continue;
    }
    const ramp=o.kind==='ramp',patch=o.kind==='patch';
    const w=o.width/2,d=o.depth/2,h=patch?.4:o.height;
    const points=[[-w,-d,0],[w,-d,0],[w,d,0],[-w,d,0],[-w,ramp?0:-d,h],[w,ramp?0:-d,h]];
    if (!ramp) points.push([w,d,h],[-w,d,h]);
    const faces=ramp?['1 2 6 5','5 6 3 4','1 5 4','2 3 6']:
      ['1 2 6 5','5 6 7 8','2 3 7 6','3 4 8 7','4 1 5 8'];
    const obj=points.map(v=>'v '+v.join(' ')).concat(faces.map(f=>'f '+f)).join('\n');
    const mesh=new T.OBJLoader().parse(obj);
    const material=new T.MeshStandardMaterial({color:ramp?0x60cbbc:patch?0x8398ec:0xef8966,
      side:T.DoubleSide,transparent:true,opacity:patch?.52:.76});
    mesh.traverse(m=>{if (m.isMesh) m.material=material;});
    if (ramp) {
      // Mark the crest without exaggerating a shallow slope in the model.
      const ridge=new T.LineSegments(undefined,new T.LineBasicMaterial({color:0xbffff5}));
      ridge.geometry.setFromPoints([new T.Vector3(-w,0,h),new T.Vector3(w,0,h)]);
      mesh.add(ridge);
    }
    mesh.position.set(o.x,o.y,0);
    mesh.quaternion.setFromAxisAngle(new T.Vector3(0,0,1),o.yaw*Math.PI/180);
    group.add(mesh);
  }
  group.userData.update=(state,inspect)=>{
    group.visible=!inspect;
    for (const {mesh,start,id} of moving)
      mesh.position.set(...(state?.objects.find(o=>o.id===id)?.center||start));
  };
  return group;
}
