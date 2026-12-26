'use strict';

// Scope and controls follow the probed input, even on a shared PWM net.
// Settings are saved with the circuit. The IDE only inspects that snapshot.
function DeckServoPanel(el,add,change) {
  const box=el('shaft'),fields=new Map(),outputs=new Map();
  let selected,drives,settings,loads;
  const text=(key,v)=>{if (el(key).textContent!==v) el(key).textContent=v;};
  for (const [label,key,units,digits] of [
    ['Tracking error','error','°',1],['Velocity','speed','°/s',1],
    ['Motor torque','torque',' mN·m',2],['Peak torque','peakTorque',' mN·m',2],
    ['Gravity','gravity',' mN·m',2],['Current','current',' mA',0],
    ['Travel','turns',' rev',3],['Reversals','reversals','',0],
    ['Positive work','work',' J',4],['Near stall','stallMs',' ms',1]
  ]) {
    const row=add(el('drive-values'),'div','sim-line');
    add(row,'span','',label);
    outputs.set(key,{node:add(row,'strong'),units,digits});
  }
  for (const [label,keys,note] of [
    ['Response',['centerUs','gain','minDeg','maxDeg','speedDps','torqueMNm','delayMs','deadbandUs','backlashDeg','rotor']],
    ['Wear',['lossPct','playDeg','friction'],'Try lower torque, extra backlash or friction. Wear stays fixed during a run.'],
    ['Additional load',['payloadG','armMm','loadMNm'],'The tip mass lifts on a separate horizontal arm at neutral. Applied torque is signed and constant.'],
    ['Current estimate',['idleMa','freeMa','stallMa'],'Enter reference currents here. With three zeros, SG90 uses trial values and RDS3218 current stays unknown.']
  ]) {
    const group=add(el('drive-fields'),'fieldset');
    add(group,'legend','',label);
    if (note) add(group,'p','',note);
    const grid=add(group,'div','sim-pair');
    for (const key of keys) {
      const [name,min,max]=DeckServoSettings.fields[key];
      const input=add(add(grid,'label','',name),'input');
      Object.assign(input,{id:'sim-drive-'+key,type:'number',step:'any',min,max});
      fields.set(key,input);
    }
  }
  text('calibration-note',change?'Stop the run to edit this servo. Apply saves to this circuit and resets the run.':
    'These settings come from My Circuits. Edit them in the circuit simulator.');
  function save(cfg) {
    const next={...settings};
    const list=(next.drives||[]).filter(s=>s.id!==selected);
    if (cfg) list.push(cfg);
    if (list.length) next.drives=list;
    else delete next.drives;
    change(next);
  }
  el('apply-drive').onclick=()=>{
    try {
      const cfg={id:selected};
      for (const [key,input] of fields) cfg[key]=parseFloat(input.value);
      DeckServoSettings.validate(cfg);
      save(cfg);
    } catch (e) {text('drive-error',e.message);}
  };
  el('reset-drive').onclick=()=>save(null);
  el('clear-drives').onclick=()=>{
    const next={...settings};
    delete next.drives;
    change(next);
  };
  function configure(plan,config) {
    selected=null;
    settings=config;
    drives=plan.routing?.drives;
    loads=plan.routing?.power?.loads;
    box.hidden=!drives;
    el('clear-drives').hidden=!(change && plan.problem && config?.drives);
    el('apply-drive').hidden=el('reset-drive').hidden=!change;
  }
  function draw(sample,probe,active) {
    if (!drives) return;
    const cfg=drives.find(d=>d.id+'/PWM'===probe)||drives.find(d=>d.id===selected)||drives[0];
    if (cfg.id!==selected) {
      selected=cfg.id;
      text('shaft-name',selected);
      text('drive-error','');
      for (const [key,input] of fields) input.value=String(cfg[key]);
    }
    for (const input of fields.values()) input.disabled=!change || active;
    el('apply-drive').disabled=el('reset-drive').disabled=active;
    const s=sample?.servos.find(d=>d.id===selected);
    const angle=n=>n==null?'—':n.toFixed(1)+'°';
    text('drive-state',s?.status||'Idle');
    el('drive-state').dataset.warning=String(!!(s?.limited || s?.clipped));
    text('target-angle',angle(s?.target));
    text('shaft-angle',angle(s?.angle));
    for (const [key,{node,units,digits}] of outputs) {
      const v=key==='error'?(s?.target==null?null:s.target-s.angle):s?.[key];
      const trial=key==='current' && v==null && !cfg.stallMa?
        sample?.power?.loads[loads?.findIndex(l=>l.id===selected)]?.ma:null;
      const label=trial!=null?'≈ '+trial.toFixed(digits)+units:v==null?'—':v.toFixed(digits)+units;
      if (node.textContent!==label) node.textContent=label;
    }
    const trace=s?.trace||[];
    for (const [index,name] of ['target','shaft'].entries()) {
      let path='',pen=false;
      trace.forEach((point,i)=>{
        const value=point[index];
        if (value==null) {pen=false;return;}
        const x=300-2*(trace.length-1-i),y=(48-value*.5).toFixed(2);
        path+=pen && !index?'H'+x+'V'+y:(pen?'L':'M')+x+' '+y;
        pen=true;
      });
      el(name+'-trace').setAttribute('d',path);
    }
  }
  return {configure,draw};
}
