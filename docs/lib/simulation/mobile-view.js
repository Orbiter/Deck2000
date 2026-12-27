'use strict';

function DeckMobilePanel(el,add,change) {
  const box=el('mobile'),clear=el('clear-mobile');
  let outputs,controls,status,warning,cfg;
  function configure(plan,settings) {
    box.replaceChildren();
    clear.hidden=!change || !plan.mobileReset;
    clear.onclick=()=>change({...settings,mobile:plan.mobileReset});
    cfg=plan.routing?.mobile;
    box.hidden=!cfg;
    if (!cfg) return;
    const {kind,enabled}=cfg;
    const [title,option,note]={
      pip:['PIP · Hopper','Load the cam and springs','Timed drive has no index feedback. The range sensor sees the scene. Landing uses the surface under the foot. The independent face is static.'],
      stride:['STRIDE · Foot contact','Enable walking contact','Each toe shows load and cumulative slip. Beyond the tilt or drop limit the chassis freezes.'],
      rover:['Differential drive','Solid obstacles, target and wall','Planar contact stops the chassis. The wheels can keep slipping. A moving target cannot push the rover.']
    }[kind];
    const head=add(box,'div','sim-line');
    add(head,'h3','',title);
    status=add(head,'strong');
    status.id='sim-mobile-status';
    controls=[];
    outputs=[];
    const stats=add(box,'div','mobile-stats');
    function metric(key,label,id=key,digits=1,suffix) {
      const row=add(stats,'div');
      add(row,'span','',label);
      const value=add(row,'strong');
      value.id='sim-mobile-'+key;
      const unit=plan.channels.outputs.get(id).unit;
      outputs.push(frame=>{
        const n=plan.channels.read(id,frame);
        value.textContent=n==null?'—':n.toFixed(digits)+(suffix??(unit==='°'?unit:' '+unit));
      });
    }
    if (enabled) {
      if (kind==='pip') {
        metric('hops','Hops','pip/hops',0,'');
        metric('flight','Height','pip/flight');
        metric('peak','Peak','pip/peak');
        metric('distance','Forward','forward');
        metric('lean','Lean','pip/lean');
        metric('phase','Cam','pip/phase',0);
        metric('lift','Lift','pip/lift');
        metric('work','Stored','pip/work');
        metric('load','Cam load','pip/load');
      } else if (kind==='stride') {
        metric('distance','Forward','forward');
        metric('x','Right','right');
        metric('contacts','Feet down','contacts',0,' / 4');
        for (const key of ['pitch','roll','yaw']) metric(key,key[0].toUpperCase()+key.slice(1));
        const toes=add(box,'div','mobile-feet');
        ['Front left','Front right','Rear left','Rear right'].forEach((label,i)=>{
          const row=add(toes,'div');
          add(row,'span','',label);
          const value=add(row,'strong'),id=cfg.legs[i].name;
          outputs.push(frame=>{
            const force=plan.channels.read(id+'/force',frame),slip=plan.channels.read(id+'/slip',frame);
            row.classList.toggle('loaded',!!force);
            value.textContent=force==null || slip==null?'—':force.toFixed(2)+' N · '+slip.toFixed(1)+' mm';
          });
        });
      } else {
        metric('x','Right','right');
        metric('y','Forward','forward');
        metric('blocked','Blocked','blocked',2);
      }
    }
    warning=add(box,'p','mobile-warning');
    if (enabled) add(box,'p','',cfg.grams.toFixed(1)+' g simulated · '+note);
    const details=add(box,'details');
    add(details,'summary','',change?'Robot settings':'Robot conditions');
    const toggle=add(add(details,'label','sim-fault',option),'input');
    toggle.type='checkbox';
    toggle.checked=enabled;
    toggle.id='sim-mobile-enabled';
    controls.push(toggle);
    const fields=Object.entries(DeckMobileFields(kind)).map(([k,[label,lo,hi]])=>{
      const field=add(add(details,'label','',label),'input');
      Object.assign(field,{id:'sim-mobile-set-'+k,type:'number',step:'any',min:lo,max:hi,value:cfg[k]});
      controls.push(field);
      return [k,field,label,lo,hi];
    });
    if (change) {
      const apply=add(details,'button','btn','Apply robot settings');
      apply.id='sim-mobile-apply';
      const error=add(details,'p');
      error.setAttribute('role','alert');
      controls.push(apply);
      apply.onclick=()=>{
        const mobile={kind,enabled:toggle.checked};
        for (const [k,field,label,lo,hi] of fields) {
          const value=parseFloat(field.value);
          if (!(value>=lo && value<=hi)) {
            error.textContent='Enter '+label+' between '+lo+' and '+hi+'.';
            return;
          }
          mobile[k]=value;
        }
        change({...settings,mobile});
      };
    }
    draw();
  }
  function draw(sample,active) {
    if (!cfg) return;
    for (const control of controls) control.disabled=!!active || !change;
    const m=sample?.mobile;
    status.textContent=cfg.enabled?m?.status||'Ready':cfg.kind==='rover'?'Sensors only':'On stand';
    for (const show of outputs) show(sample);
    warning.textContent=m?.kind==='pip' && m.lift>.05 && (m.status==='At rest' || !active)?
      'Stopped with '+m.lift.toFixed(2)+' mm of spring compression above preload.':
      m?.failed?'Support lost. Reset to test another gait.':'';
  }
  return {configure,draw};
}
