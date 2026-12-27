'use strict';

// Display worker readings verbatim, including reviewed frames. Changes go
// through the same revision, undo and persistence path as other run settings.
function DeckElectricalPanel(el,add,change) {
  const part=id=>el('electrical-'+id);
  const number=v=>Number.isFinite(v)?String(+v.toPrecision(4)):'—';
  const fields=part('fields'),controls=part('settings'),rows=part('rows');
  let model,cells;
  function configure(plan,settings) {
    const r=plan.routing,clear=el('clear-electrical');
    function reset() {
      const next={...settings};
      delete next.electrical;
      change(next);
    }
    clear.hidden=!change || !settings?.electrical || !plan.problem;
    clear.onclick=part('reset').onclick=reset;
    const supported=plan.mode==='bench' || plan.mode==='blink' || DeckCapabilities.component(plan.mode);
    const editable=change && supported && (r?.resistors?.length || r?.leds?.length);
    const available=!plan.problem && (r?.electrical || editable);
    el('electrical').hidden=!available;
    model=available && r.electrical;
    if (!available) return;
    fields.replaceChildren();
    rows.replaceChildren();
    part('error').textContent='';
    part('reset').hidden=!settings?.electrical;
    controls.hidden=!change;
    const cfg=model||DeckElectrical.defaults;
    const step=add(add(fields,'label','','Step (µs)'),'select');
    for (const n of DeckElectrical.steps) add(step,'option','',n).value=n;
    step.value=cfg.stepUs;
    function input(title,value,min,max) {
      const node=add(add(fields,'label','',title),'input');
      Object.assign(node,{type:'number',step:'any',value,min,max,required:true});
      return node;
    }
    const esr=r.capacitors?.length?input('Capacitor ESR (Ω)',cfg.esrOhm,.001,10000):null;
    const lead=r.drive!=null?input('Test lead (Ω)',cfg.leadOhm,0,1e6):null;
    const windings=r.resistors.map(({id})=>[id,input(id+' series L (mH)',cfg.windings.find(w=>w.id===id)?.mH??0,0,100000)]);
    part('hint').textContent=(esr?'ESR is a series resistance on each capacitor. ':'')+
      (windings.length?'Set L above zero to model a winding with that resistance. ':'')+
      'Edit part values in My Circuits. Stop or reset the run to change the model.';
    part('apply').onclick=()=>{
      try {
        const numeric=node=>{
          if (!String(node.value).trim()) throw Error('Fill in each value. Use 0 for no winding or ideal test lead.');
          return Number(node.value);
        };
        const electrical={version:1,stepUs:numeric(step),esrOhm:esr?numeric(esr):cfg.esrOhm,
          leadOhm:lead?numeric(lead):0,windings:windings.map(([id,n])=>({id,mH:numeric(n)})).filter(w=>w.mH!==0)};
        DeckElectrical.validate(electrical,plan.resolved.parts);
        change({...settings,electrical});
      } catch (error) { part('error').textContent=error.message; }
    };
    cells=[...r.leds,...r.resistors,...r.capacitors||[]].map(b=>{
      const row=add(rows,'tr');
      const value=b.farad?number(b.farad*1e6)+' µF':b.ohm?number(b.ohm)+' Ω':'LED';
      const label=add(row,'th','',b.id);
      const suffix=b.henry?' · '+number(b.henry*1000)+' mH':'';
      const spec=add(label,'span','',value+suffix);
      const cols=['volts','ma','peakMa','storedMj','lossMw'].map(key=>[key,add(row,'td')]);
      return {cols,track:b.track && spec,suffix};
    });
    draw(null,false);
  }
  function draw(frame,active) {
    if (el('electrical').hidden) return;
    controls.disabled=active;
    const result=frame?.electrical;
    part('live').hidden=!result;
    part('state').textContent=!model?'Apply the transient model to measure branch power, losses and peaks.':
      model.stepUs+' µs step · '+(result?number(result.storedMj)+' mJ stored · '+number(result.lossMw)+' mW lost'+
        (result.leadMa==null?'':' · '+number(result.leadMa)+' mA at lead'):'Press Step to inspect the first 10 ms.');
    if (!result) return;
    const {trace,focus}=result;
    part('focus').textContent=focus+' · 1 ms samples';
    part('span').textContent=trace[0][0]+' – '+trace.at(-1)[0]+' ms';
    function plot(index,top,path,legend,unit) {
      const samples=trace.map(p=>p[index]);
      const valid=samples.filter(Number.isFinite);
      const low=Math.min(0,...valid),high=Math.max(0,...valid);
      const y=v=>(top+54-46*(v-low)/(high-low||1)).toFixed(2);
      part(path).setAttribute('d',samples.map((v,i)=>v==null?'':(samples[i-1]!=null?'L':'M')+
        (480*i/Math.max(1,samples.length-1)).toFixed(2)+' '+y(v)).join(''));
      part(legend).textContent=valid.length?number(low)+' to '+number(high)+' '+unit:'Open';
      return 'M0 '+y(0)+'H480';
    }
    part('zero').setAttribute('d',plot(1,0,'voltage','v','V')+plot(2,63,'current','i','mA'));
    cells.forEach(({cols,track,suffix},i)=>{
      if (track) track.textContent=number(frame.readings[i].ohm)+' Ω'+suffix;
      for (const [key,node] of cols) node.textContent=number(frame.readings[i][key]);
    });
    part('charge').textContent=frame.readings.filter(b=>b.chargeUc!=null)
      .map(b=>b.id+' · '+number(b.capacitorV)+' V across C · '+number(b.chargeUc)+' µC').join(' / ');
  }
  return {configure,draw};
}
