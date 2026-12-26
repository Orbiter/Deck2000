'use strict';

// The SVG projects the worker's rays. The only scene calculated in the
// view is the idle preview before a worker has started.
function DeckWorldPanel(el,add,shape,change,send) {
  const box=el('environment'),map=el('world-map'),fields=DeckWorldFields();
  const output=el('world-readings'),controls=el('world-controls');
  let spec,config,mount,preview,draft,active,locked,drag,scale,vehicle;
  const sliders=new Map(),rows=new Map(),links=new Map();
  const set=(node,label)=>{if (node.textContent!==label) node.textContent=label;};
  function save(reset=false) {
    const next={...config};
    if (reset) {
      delete next.environment;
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
    el('clear-world').hidden=!(change && plan.problem && (settings?.environment || settings?.followers));
    drag=null;
    if (box.hidden) return;
    output.replaceChildren();
    controls.replaceChildren();
    el('world-rays').replaceChildren();
    sliders.clear();rows.clear();links.clear();
    const has=(...kinds)=>spec.sensors.some(s=>kinds.includes(s.kind));
    const spatial=has('range','sonar','pir');
    el('map').hidden=!spatial;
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
      if (!spec.pip && spec.mode!=='duo' && ['angle','range','sonar','compass','pir'].includes(kind) && (spec.servos.length || spec.dc)) {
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
    if (spatial && spec.dc?.rover) vehicle=DeckDCMap(el('world-rays'),shape,spec.dc);
    else vehicle=null;
    if (spatial) for (const name of ['distance','side']) slider(controls,name);
    if (has('pir')) slider(controls,'warm');
    for (const [kind,key] of [['light','lux'],['pressure','pressure'],['compass','north'],
      ['compass','field'],['angle','angle'],['angle','magnet'],['rain','wet'],['sound','noise'],['vibration','shake']])
      if (has(kind)) slider(controls,key);
    if (has('sonar','pressure')) slider(controls,'temperature');
    if (spatial || has('compass')) {
      const more=add(controls,'details');
      more.open=!!expanded;
      add(more,'summary','',spatial?'Target, wall & measurement':'Bench orientation');
      if (spatial) for (const name of ['width','height','sweep','wall']) slider(more,name);
      if (!spec.pip && spec.mode!=='duo') for (const name of ['yaw','pitch']) slider(more,name);
      if (has('range','sonar')) slider(more,'scatter');
      if (spatial) add(more,'p','','Zero width removes the target. Set wall distance to zero to remove the wall. Sweep repeats every 4 s. '+
        (spec.mobile?.kind==='rover' && spec.mobile.enabled?'The chassis stops at the wall or target.':'Surfaces affect sensing only.'));
    }
    const notes=[];
    if (spec.guard) notes.push('Obstacle stop centers DUO below 300 mm or on no return.');
    else if (spec.mode==='duo') notes.push('The original DUO gait leaves the distance sensor idle. Try DUO · Obstacle stop to use it.');
    if (spec.obstacleServo!=null) notes.push('The generated program moves the servo below 300 mm.');
    if (has('sound','vibration','rain')) notes.push('Digital threshold at 50% of simulated input.');
    if (has('range')) notes.push('Virtual register subset only. Use hardware-specific initialization on a real sensor.');
    if (has('pir')) notes.push('Move a warm target through the beam to trigger motion.');
    notes.push(change?'Edit the starting scene while idle. Changes during a run are recorded.':'Run to change inputs. Edit the starting scene in My Circuits.');
    set(el('world-help'),notes.join(' '));
    el('world-actions').hidden=!change;
    mount=spec.mode==='duo'?()=>({origin:spec.rangeMount,dir:[0,-1,0]}):
      spec.mechanism?DeckServoSystem(spec,spec.servos).mount:null;
    preview=DeckEnvironment(spec,mount);
    for (const {input} of sliders.values()) if (input.id===focused) input.focus({preventScroll:true});
  }
  function draw(sample,running,replay) {
    if (box.hidden) return;
    active=running;
    locked=!!replay || !active && (!change || !!sample);
    for (const {input} of sliders.values()) input.disabled=locked;
    for (const select of links.values()) select.disabled=running || !change;
    el('world-save').disabled=running || !sample;
    el('world-default').disabled=running;
    set(el('world-state'),replay?'Replay':active?'Live':sample?'Stopped':'Start');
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
      if (!drag) scale=Math.min(145/Math.max(800,draft.distance+160,draft.wall,160-(drive?.body.y||0)),
        144/Math.max(400,Math.abs(draft.side)+draft.sweep+draft.width/2,Math.abs(drive?.body.x||0)+180));
      vehicle?.(drive,scale,160,155);
      const x=160+world.center*scale,y=155-draft.distance*scale;
      const w=draft.width*scale,h=Math.max(4,120*scale);
      for (const [k,v] of Object.entries({x:x-w/2,y:y-h,width:w,height:draft.height?h:0}))
        el('world-target').setAttribute(k,v);
      el('world-wall').setAttribute('d',draft.wall?'M0 '+(155-draft.wall*scale)+'H320':'');
      const step=scale>.12?100:scale>.065?250:500;
      let path='M160 0V178M0 155H320';
      for (let i=1;i*step*scale<161;i++) {
        const d=i*step*scale;
        path+='M'+(160-d)+' 0V178M'+(160+d)+' 0V178M0 '+(155-d)+'H320';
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
        const xy=p=>(160+p[0]*scale)+' '+(155+p[1]*scale);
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
    return {x:(p.x-160)/scale,y:(155-p.y)/scale};
  }
  function move(e) {
    if (!drag || drag.id!==e.pointerId) return;
    const p=position(e);
    edit({side:Math.max(-2000,Math.min(2000,Math.round(p.x-drag.x))),
      distance:Math.max(50,Math.min(4000,Math.round(p.y-drag.y)))});
  }
  map.onpointerdown=e=>{
    if (locked || drag || e.button!==0) return;
    const p=position(e),grab=e.target===el('world-target');
    // Keep the grabbed point under the pointer. Range is measured to
    // the front face, so snapping its center would add 60 mm on click.
    drag={id:e.pointerId,x:grab?p.x-draft.side:0,y:grab?p.y-draft.distance:0};
    map.setPointerCapture(e.pointerId);
    if (!grab) move(e);
  };
  map.onpointermove=move;
  map.onpointerup=map.onpointercancel=map.onlostpointercapture=e=>{
    if (!drag || drag.id!==e.pointerId) return;
    drag=null;
    if (!active && !locked) save();
  };
  return {configure,draw};
}
