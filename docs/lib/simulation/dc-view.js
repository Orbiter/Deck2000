'use strict';

// Draw the plan view in the same mm coordinates as the range beams.
// Circuits without a spatial sensor get a separate, centered track view.
function DeckDCMap(parent,shape,spec) {
  const {track,length,motors,offset}=spec.cfg;
  const trail=shape(parent,'path',{stroke:'#6bc5ff',fill:'none','stroke-width':2});
  const body=shape(parent,'g',{'pointer-events':'none'});
  shape(body,'rect',{x:-track/2-10,y:-length/2-offset,width:track+20,height:length,rx:14,
    fill:'#257398',stroke:'#c2e9ff','stroke-width':5});
  shape(body,'path',{transform:'translate(0 '+(-offset)+')',d:'M-24 0L0 -35L24 0H9V30H-9V0Z',fill:'#e6fafc'});
  for (const side of ['left','right']) {
    const wheels=motors.filter(m=>m.side===side);
    wheels.forEach((m,i)=>{
      const y=wheels.length===1?0:(i/(wheels.length-1)-.5)*length*.58;
      shape(body,'rect',{x:(side==='left'?-1:1)*track/2-9,y:y-m.diameter/2,width:18,
        height:m.diameter,rx:4,fill:'#152333',stroke:'#84d9e8','stroke-width':4});
    });
  }
  return (drive,scale,x,y)=>{
    const b=drive?.body||{x:0,y:0,yaw:0};
    trail.setAttribute('d',(drive?.trail||[]).map(([a,b],i)=>
      (i?'L':'M')+(x+a*scale).toFixed(1)+' '+(y+b*scale).toFixed(1)).join(''));
    body.setAttribute('transform','translate('+(x+b.x*scale)+' '+(y+b.y*scale)+') rotate('+
      b.yaw*180/Math.PI+') scale('+scale+')');
  };
}

function DeckDCPanel(el,add,shape,change,send) {
  const box=el('dc'),get=k=>el('dc-'+k),fields=new Map(),outputs=new Map();
  const {geometry,fields:motorFields}=DeckDCSettings;
  let dc,channels,settings,cards,selected,map,sample,running,replay;
  const set=(node,s)=>{if (node.textContent!==s) node.textContent=s;};
  const text=(k,s)=>set(get(k),s);
  const event=dc=>send('trigger',{dc});
  for (const [group,defs] of [['fields',motorFields],['geometry',geometry]]) {
    for (const [key,[name,min,max]] of Object.entries(defs)) {
      const field=add(add(get(group),'label','',name),'input');
      Object.assign(field,{id:'sim-dc-set-'+key,type:'number',step:'any',min,max});
      fields.set(key,field);
    }
  }
  for (const [name,key,units,precision] of [
    ['Signed drive','effort','%',1],['Shaft turns','turns',' rev',3],['Motor torque','torque',' mN·m',2],
    ['Winding current','current',' mA',0],['Peak current','peak',' mA',0],['Near stall','stallMs',' ms',0],
    ['Encoder edges','count','',0],['Screw travel','mm',' mm',2],['Accumulated slip','slip',' mm',1]
  ]) {
    const row=add(get('values'),'div','sim-line');
    add(row,'span','',name);
    outputs.set(key,{row,value:add(row,'strong'),units,precision});
  }
  const steer={left:'L',forward:'F',right:'R',brake:'S'};
  for (const [button,code] of Object.entries(steer)) get(button).onclick=()=>event({steer:code});
  get('surface').oninput=()=>event({grip:Number(get('surface').value)});
  get('lock').onchange=()=>event({lock:get('lock').value||null});
  get('lift').onchange=()=>event({lift:get('lift').checked});
  el('clear-dc').onclick=()=>{
    const next={...settings};
    delete next.drivetrain;
    delete next.tuning;
    change(next);
  };
  function choose(key) {
    selected=key;
    const motor=dc.cfg.motors.find(m=>m.key===key);
    for (const [k,node] of fields) node.value=String(motor[k]??dc.cfg[k]);
    get('side').value=motor.side;get('reverse').checked=motor.reverse;
    text('error','');
    draw(sample,running,replay);
  }
  function save(reset) {
    const next=structuredClone(dc.cfg);
    const i=next.motors.findIndex(m=>m.key===selected),motor=next.motors[i];
    if (reset) Object.assign(motor,dc.channels[i].defaults,{side:motor.side});
    else {
      for (const [k,node] of fields)
        (Object.hasOwn(motorFields,k)?motor:next)[k]=node.value.trim()?Number(node.value):NaN;
      motor.side=get('side').value;motor.reverse=get('reverse').checked;
    }
    try {
      DeckDCSettings.validate(next);
      change({...settings,drivetrain:next});
    } catch (e) {text('error',e.message);}
  }
  get('apply').onclick=()=>save(false);
  get('reset').onclick=()=>save(true);
  function configure(plan,options) {
    dc=plan.routing?.dc;channels=plan.channels;settings=options;
    box.hidden=!dc;
    el('clear-dc').hidden=!(change && plan.problem && (settings?.drivetrain || settings?.tuning));
    if (!dc) return;
    sample=null;running=false;replay=false;
    const cfg=dc.cfg;
    get('channels').replaceChildren();get('lock').replaceChildren();
    get('lock').add(new Option('All shafts free',''));
    get('settings').hidden=!change;
    get('rover').hidden=!dc.rover;
    get('steer').hidden=!dc.steering;
    get('side').parentElement.hidden=!!plan.routing.pip;
    get('geometry').hidden=!!plan.routing.pip;
    text('mass',plan.routing.pip?'The cam uses the mass and spring settings under Robot settings.':(dc.knownMass?dc.knownMass.toFixed(1)+' g from model masses plus the allowance below. ':'')+
      'Total '+(dc.knownMass+cfg.mass).toFixed(1)+' g. Assign a wheel on each side for travel.');
    get('map').replaceChildren();
    const spatial=plan.routing.sensors.some(s=>['range','sonar','pir'].includes(s.kind));
    get('map').hidden=spatial || !!plan.routing.spatial || !dc.rover;
    get('map').style.display=get('map').hidden?'none':'';
    map=get('map').hidden?null:DeckDCMap(get('map'),shape,dc);
    text('label',plan.routing.pip?'PIP · geared cam shaft · 5 V branch':(dc.rover?(cfg.mass+dc.knownMass).toFixed(0)+' g · '+cfg.track+' mm track':'Bench · shaft test')+
      (dc.stopAtRange?' · Starter brakes near 250 mm or on no return':' · Starter tests direction and braking'));
    cards=dc.channels.map((c,i)=>{
      const card=add(get('channels'),'button','dc-channel');
      card.type='button';
      const svg=shape(card,'svg',{viewBox:'0 0 42 42','aria-hidden':true});
      shape(svg,'circle',{cx:21,cy:21,r:17,fill:'#162937',stroke:'#7293af','stroke-width':3});
      const dial=shape(svg,'g',{});
      shape(dial,'path',{d:'M21 21V7M11 31L21 21L31 31',stroke:'#56dcc7','stroke-width':3,fill:'none'});
      shape(dial,'circle',{cx:21,cy:9,r:3,fill:'#ffcf5a'});
      const info=add(card,'span');
      add(info,'b','',c.key);
      const side=cfg.motors[i].side;
      add(info,'small','',c.name+' · '+side);
      const status=add(card,'span');
      const velocity=add(status,'b'),mode=add(status,'small');
      card.onclick=()=>choose(c.key);
      get('lock').add(new Option(c.key,c.key));
      return {card,dial,velocity,mode};
    });
    choose(dc.channels.find(c=>c.key===selected)?.key||dc.channels[0].key);
  }
  function draw(frame,active,repeat) {
    if (!dc) return;
    sample=frame;running=active;replay=repeat;
    const d=frame?.drivetrain,state=d?.state;
    for (const field of [...fields.values(),get('side'),get('reverse'),get('apply'),get('reset')])
      field.disabled=!!active || !change;
    for (const key of ['lift','lock','surface']) get(key).disabled=!d || !active || !!repeat;
    if (dc.steering) for (const [button,code] of Object.entries(steer)) {
      get(button).disabled=!d || !active || !!repeat;
      get(button).setAttribute('aria-pressed',String((state?.steer||'F')===code));
    }
    get('lift').checked=!!state?.lift;
    get('lock').value=state?.lock||'';
    const mu=state?.grip??dc.cfg.grip;
    get('surface').value=String(mu);
    text('friction',mu.toFixed(2));
    text('state',state?.lock?'Shaft jam':state?.lift?'Lifted':repeat?'Replay':active?'Live':d?'Stopped':'Ready');
    cards.forEach(({card,dial,velocity,mode},i)=>{
      const m=d?.motors[i];
      card.setAttribute('aria-pressed',String(dc.channels[i].key===selected));
      dial.setAttribute('transform','rotate('+(m?.turns||0)*360+' 21 21)');
      set(velocity,(m?.rpm||0).toFixed(1)+' rpm');
      set(mode,m?.status||'Idle');
      card.dataset.jam=String(m?.status==='Stalled');
    });
    const body=d?.body||{x:0,y:0,distance:0,speed:0,yaw:0};
    if (dc.rover) {
      text('travel',(channels.read('distance',frame)??0).toFixed(1)+' mm');
      text('speed',(channels.read('speed',frame)??0).toFixed(0)+' mm/s · '+((channels.read('heading',frame)??0)%360).toFixed(1)+'°');
      text('xy',body.x.toFixed(1)+' / '+body.y.toFixed(1)+' mm');
      if (map) {
        const points=d?.trail||[[0,0]];
        const x=points.map(p=>p[0]),y=points.map(p=>p[1]),margin=Math.max(dc.cfg.track,dc.cfg.length);
        const scale=Math.min(290/(Math.max(...x)-Math.min(...x)+2*margin),145/(Math.max(...y)-Math.min(...y)+2*margin));
        map(d,scale,150-scale*(Math.min(...x)+Math.max(...x))/2,75-scale*(Math.min(...y)+Math.max(...y))/2);
      }
    }
    const i=dc.channels.findIndex(c=>c.key===selected),c=dc.channels[i],cfg=dc.cfg.motors[i];
    const voltage=frame?.voltage[c.supplyNet]??c.v;
    text('selected',c.label+' · '+Number(voltage.toFixed(3))+' V');
    text('rpm-key','±'+cfg.rpm+' rpm');text('ma-key',cfg.stall+' mA');
    for (const [k,out] of outputs) {
      const id=c.key+'/'+k;
      out.row.hidden=!channels.outputs.has(id) || k==='slip' && (!dc.rover || cfg.side==='bench');
      if (out.row.hidden) continue;
      const value=channels.read(id,frame);
      set(out.value,value==null?'—':value.toFixed(out.precision)+out.units);
    }
    const scope=d?.scope||[];
    for (const [j,key] of ['rpm','ma'].entries()) {
      get(key+'-plot').setAttribute('d',scope.map((row,n)=>{
        const x=300-3*(scope.length-1-n);
        const y=j?84-80*row[i][1]/cfg.stall:43-40*row[i][0]/cfg.rpm;
        return (n?'L':'M')+x+' '+Math.max(1,Math.min(85,y)).toFixed(1);
      }).join(''));
    }
    const rated=['motor_tt_dual_shaft','motor_n20_encoder'].includes(c.def);
    const original=Object.keys(c.defaults).filter(k=>['rpm','torque','free','stall'].includes(k))
      .every(k=>c.defaults[k]===cfg[k]);
    const notes=[!original?'Custom motor values.':rated?'Published speed, torque and current inputs.':'Estimated motor inputs.',
      'Drive, torque and current averaged over 20 ms.'];
    if (dc.steering) notes.push('Buttons send L, F, R or S to the sketch through Serial.');
    if (dc.implicit) notes.push('Generic pair assumes a virtual 6 V rail.');
    if (dc.pullup) notes.push('Open EEP assumes an onboard pull-up.');
    if (c.def==='motor_n20_m4_55') notes.push('Ideal screw displacement without end stops.');
    if (dc.supply) notes.push((dc.supply.closed?'Switch closed.':'Switch open. Select drive-on to power the motors.')+
      ' Nominal motor rail '+dc.supply.v+' V'+(dc.supply.assumed?' (assumed).':'.')+' Intact fuses assumed.');
    else if (dc.stopAtRange) notes.push('Substitute controller. Model geometry uses the same range scene.');
    text('note',notes.join(' '));
  }
  return {configure,draw};
}
