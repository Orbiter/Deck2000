'use strict';

// Both inspectors edit an isolated world-space snapshot. Only the host
// decides whether to persist a model definition or an experiment override.
function DeckJointFields(el) {
  const kind=el('joint-kind'),dims=['x','y','z'];
  const choice=(select,text,value)=>select.add(new Option(text,value));
  function draft(assembly,rig,id) {
    const joint={child:id,parent:el('parent').value,kind:kind.value};
    if (joint.kind!=='fixed') {
      Object.assign(joint,{driver:el('driver').value,axis:el('axis').value,
        pivot:dims.map(v=>parseFloat(el('pivot-'+v).value)),travel:parseFloat(el('travel').value)});
      if (el('min').value || el('max').value) joint.limits=['min','max'].map(id=>parseFloat(el(id).value));
    }
    const original=rig.bodies.find(b=>b.id===id).mass;
    const weight=el('body-mass');
    const grams=weight.validity?.badInput?NaN:weight.value;
    const mass=grams===''?null:{grams:Number(grams),status:el('mass-source').value};
    const changed=original?.grams!==mass?.grams || original?.status!==mass?.status;
    const bodies=assembly.bodies.map(b=>b.id===id && changed?{...b,mass,override:true}:b);
    const joints=assembly.joints.filter(j=>j.child!==id);
    joints.push(joint);
    return {...assembly,bodies,joints};
  }
  function load(rig,id,constrained=false) {
    const body=rig.bodies.find(b=>b.id===id);
    if (!body) return;
    el('body-mass').value=body.mass?.grams??'';
    el('mass-source').value=body.mass?.status||'estimated';
    const j=rig.joints.find(j=>j.child===id);
    kind.value=j.kind;
    kind.disabled=constrained;
    el('parent').replaceChildren();
    choice(el('parent'),constrained?'Torso':'World','');
    for (const b of rig.bodies) if (!b.owner && b!==body) choice(el('parent'),b.id,b.id);
    el('parent').value=j.parent||'';
    el('driver').replaceChildren();
    for (const b of rig.bodies) if (!b.owner && b!==body && DeckCapabilities.current(b.helper)?.joint)
      choice(el('driver'),b.id,b.id);
    if (j.driver) el('driver').value=j.driver;
    el('axis').value=j.axis||'Z';
    el('travel').value=j.travel??90;
    el('min').value=j.limits?.[0]??'';
    el('max').value=j.limits?.[1]??'';
    dims.forEach((v,i)=>{el('pivot-'+v).value=(j.pivot||body.position)[i];});
    units();
  }
  function units() {
    const moving=kind.value!=='fixed',linear=kind.value==='prismatic';
    el('actuator').hidden=!moving;
    el('pivot').hidden=kind.value!=='revolute';
    for (const [id,label] of [['min','Lower stop'],['max','Upper stop'],['travel','Travel']])
      el(id+'-unit').textContent=label+(linear?' (mm)':' (°)');
    return moving;
  }
  function balance(stats,add,{bodies,properties},draftMass=false) {
    const {measured,estimated,unknown,grams}=DeckPhysical.summary(bodies);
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
  return {draft,load,units,balance};
}

// The model and circuit inspectors use identical units, load coordinates
// and reference axes. Each host chooses which gravity field applies.
function DeckRigidFields(field,add,prefix) {
  const vectors={};
  const fmt=v=>Number.isFinite(v)?String(Math.abs(v)<1e-10?0:+v.toPrecision(5)):'—';
  const xyz=v=>v?v.map(fmt).join(' / '):'—';
  const output={};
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
      input.id=prefix+key+'-'+axis;
      input.type='number';input.step='any';
      input.setAttribute('aria-label',label+' '+axis);
      return input;
    });
  }
  function read(useGravity) {
    const number=input=>input.value.trim()===''?NaN:Number(input.value);
    const test={version:1,support:field('support').value,target:field('target').value,
      durationMs:number(field('duration')),gravity:useGravity?number(field('gravity')):0};
    for (const [key,inputs] of Object.entries(vectors)) test[key]=inputs.map(number);
    return test;
  }
  function write(test) {
    field('gravity').value=String(test?.gravity??0);
    field('duration').value=String(test?.durationMs??100);
    for (const [key,inputs] of Object.entries(vectors))
      inputs.forEach((input,i)=>{input.value=String(test?.[key]?.[i]??0);});
  }
  function draw(b,center) {
    for (const [k,out] of Object.entries(output)) {
      const value=b?.[k]??(k==='center'?center:null);
      out.textContent=Array.isArray(value)?xyz(value):fmt(value);
    }
  }
  return {read,write,draw,fmt,xyz};
}
