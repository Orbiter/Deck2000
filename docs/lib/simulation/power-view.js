'use strict';

// One instrument in both editors. Only My Circuits can persist parameters.
// Selecting another feed is a view operation, even during replay.
function DeckPowerPanel(el,add,shape,change) {
  const box=el('power'),root=el('power-body'),warning=el('power-warning');
  const label=(node,text)=>{if (node.textContent!==text) node.textContent=text;};
  const fixed=(n,d=2)=>Number(n.toFixed(d)).toString();
  const current=n=>n==null?'—':n>0 && n<.01?fixed(n*1000)+' µA':fixed(n,n<1?3:2)+' mA';
  const watts=n=>n==null?'—':n>=1000?fixed(n/1000,3)+' W':n>0 && n<.01?fixed(n*1000)+' µW':fixed(n)+' mW';
  const energy=n=>n==null?'—':n>0 && n<.001?fixed(n*1e6,2)+' nWh':fixed(n,4)+' mWh';
  const time=h=>h<1/60?fixed(h*3600,1)+' s':h<1?fixed(h*60,1)+' min':fixed(h,2)+' h';
  const row=(parent,name,id)=>{
    const line=add(parent,'div','sim-line');
    add(line,'span','',name);
    const value=add(line,'strong');
    value.id='sim-power-'+id;
    return value;
  };
  const totals=add(root,'div','power-stats');
  const average=row(totals,'Run average','average'),peak=row(totals,'Peak','peak');
  const recent=row(totals,'Last 20 ms','recent');
  const plot=add(root,'div','power-plot'),key=add(plot,'span');
  const svg=shape(plot,'svg',{viewBox:'0 0 300 48','aria-label':'Total power, 20 ms averages over the last 3 seconds'});
  const area=shape(svg,'path',{fill:'#19ad9b',opacity:.23});
  const line=shape(svg,'path',{fill:'none',stroke:'#56ebca','stroke-width':2,'stroke-linejoin':'round'});
  const select=add(add(root,'label','','Power source'),'select');
  select.id='sim-power-feed';
  const partial=add(root,'p','power-partial');
  const values=add(root,'div','power-stats');
  const live=row(values,'Current now','now'),avg=row(values,'Average','avg'),max=row(values,'Peak current','max');
  const used=row(values,'Charge used','used'),wh=row(values,'Energy','energy');
  const sourcePower=row(values,'Source power','watts');
  const terminal=row(values,'Terminal voltage','volts'),minimum=row(values,'Minimum voltage','minimum');
  const rail=add(root,'div','power-plot'),railKey=add(rail,'span');
  const graph=shape(rail,'svg',{viewBox:'0 0 300 48','aria-label':'Terminal voltage, 20 ms minima over the last 3 seconds'});
  const cutoff=shape(graph,'path',{stroke:'#ffa35c','stroke-dasharray':'4 3',fill:'none'});
  const trace=shape(graph,'path',{stroke:'#72caff','stroke-width':2,fill:'none','stroke-linejoin':'round'});
  const gauge=add(root,'div','power-gauge'),bar=add(gauge,'div');
  gauge.setAttribute('aria-hidden','true');
  const budget=add(root,'p','power-budget'),life=add(root,'p','power-life');
  const table=add(root,'div','power-loads');
  const note=add(root,'p');
  const setup=add(root,'details');
  add(setup,'summary','','Supply and load settings');
  const feedFields=add(setup,'div','power-fields');
  const inputs=[];
  function field(parent,name,id) {
    const input=add(add(parent,'label','',name),'input');
    Object.assign(input,{id:'sim-power-'+id,type:'number',step:'any',min:0});
    inputs.push(input);
    return input;
  }
  const feedback=add(add(setup,'label','sim-fault','Enable supply feedback'),'input');
  feedback.type='checkbox';
  feedback.id='sim-power-feedback';
  const limits=Object.entries(DeckPowerSettings.sourceFields).map(([k,[name,max]])=>{
    const f=field(feedFields,name,k);
    f.max=max;f.placeholder='Unset';
    return [k,f];
  });
  function toggle() {
    for (const [k,f] of limits) if (k==='cutoffV' || k==='stopMa') f.parentElement.hidden=!feedback.checked;
  }
  feedback.onchange=toggle;
  add(setup,'p','','Feedback applies voltage drop to this feed. Enter usable capacity at this voltage. The budget only warns.');
  add(setup,'p','','With feedback on, crossing a test threshold, voltage collapse or empty capacity ends the whole run. Leave thresholds blank to omit them.');
  const deviceLabel=add(setup,'label','','Load reference');
  const device=add(deviceLabel,'select');
  device.id='sim-power-device';
  const fields=add(setup,'div','power-fields');
  const base=field(fields,'','base'),full=field(fields,'','full'),stall=field(fields,'Stalled (mA)','stall');
  const baseName=add(base.parentElement,'span'),fullName=add(full.parentElement,'span');
  base.before(baseName);full.before(fullName);
  const measured=add(add(setup,'label','sim-fault','Measured reference currents'),'input');
  measured.type='checkbox';
  measured.id='sim-power-measured';
  const hint=add(setup,'p');
  const actions=add(setup,'div','sim-buttons');
  const apply=add(actions,'button','btn primary','Apply settings'),reset=add(actions,'button','btn','Reset selection');
  apply.id='sim-power-apply';reset.id='sim-power-reset';
  const error=add(setup,'p','power-error');
  error.setAttribute('role','alert');
  add(root,'p','power-foot',change?'Stop to edit. Applying saves the source and selected reference to this circuit and resets the run.':
    'Edit power settings in My Circuits.');
  add(root,'p','power-foot','Estimated loads. Conversion is lossless except for the AMS1117 test. No inrush, heating or hardware protection model. Test thresholds cannot certify safety.');
  let spec,doc,settings,rows,selected,reference,sample,running;
  const source=()=>spec.sources[selected];
  const cfg=()=>settings?.power||{};
  function loadReference() {
    reference=spec.loads.find(l=>l.id===device.value);
    const shared=device.value==='@servo',s=cfg().servo||DeckPowerSettings.servo;
    fields.hidden=!reference && !shared;
    measured.parentElement.hidden=!reference;
    measured.checked=reference?.measured||false;
    base.value=String(shared?s.idleMa:reference?.baseMa??'');
    full.value=String(shared?s.freeMa:reference?.fullMa??'');
    stall.value=String(s.stallMa);
    base.placeholder='Unknown';full.placeholder='Unknown';
    baseName.textContent=shared?'Idle (mA)':reference?.kind==='ldo'?'Quiescent (mA)':reference?.activity?'Idle (mA)':'Draw (mA)';
    fullName.textContent=shared?'Moving (mA)':'Active (mA)';
    full.parentElement.hidden=!shared && !reference?.activity;
    stall.parentElement.hidden=!shared;
    hint.textContent=shared?'Shared SG90 estimates. Individual servo calibration takes precedence.':
      reference?.activity?'Active means '+reference.activity+'. '+(reference.count>1?'Both values are per pixel.':''):
      reference?'Constant draw at '+reference.v+' V. Enter the component alone, excluding external loads.':'';
    error.textContent='';
  }
  function choose() {
    selected=Math.max(0,spec.sources.findIndex(s=>s.id===select.value));
    const s=source();
    for (const [k,f] of limits) f.value=String(s[k]??'');
    feedback.checked=!!s.feedback;
    toggle();
    const old=device.value;
    device.replaceChildren();
    table.replaceChildren();
    rows=[];
    let servo=false;
    for (const [i,l] of spec.loads.entries()) if (l.feed===selected) {
      const row=add(table,'div','power-load');
      const info=add(row,'div');
      add(info,'b','',l.label);
      const volts=add(info,'small');
      const numbers=add(row,'div');
      rows.push({i,l,row,volts,ma:add(numbers,'b'),wh:add(numbers,'small')});
      if (l.editable) device.add(new Option(l.id+' · '+l.label,l.id));
      if (l.kind==='servo') servo=true;
    }
    if (servo) device.add(new Option('SG90 · shared trial values','@servo'));
    deviceLabel.hidden=!device.options.length;
    device.value=[...device.options].some(o=>o.value===old)?old:device.options[0]?.value||'';
    loadReference();
    draw(sample,running);
  }
  select.onchange=choose;
  device.onchange=loadReference;
  function save(clear) {
    if (!change || running) return;
    const power=structuredClone(cfg());
    const set=(key,id,value)=>{
      const list=(power[key]||[]).filter(r=>r.id!==id);
      if (value) list.push({id,...value});
      if (list.length) power[key]=list;
      else delete power[key];
    };
    const number=f=>String(f.value).trim()?Number(f.value):NaN;
    try {
      if (!clear && inputs.some(f=>!f.parentElement.hidden && f.validity?.badInput)) throw Error('Enter a number.');
      const raw=Object.fromEntries(limits.filter(([,f])=>String(f.value).trim()).map(([k,f])=>[k,number(f)]));
      if (feedback.checked) {
        raw.feedback=true;
        if (!clear && raw.cutoffV>source().v) throw Error('Stop voltage must be at most '+source().v+' V.');
      } else {
        delete raw.stopMa;
        delete raw.cutoffV;
      }
      set('sources',source().id,!clear && Object.keys(raw).length?raw:null);
      if (device.value==='@servo') {
        if (clear) delete power.servo;
        else power.servo={idleMa:number(base),freeMa:number(full),stallMa:number(stall)};
      } else if (reference) {
        const blank=base.value==='' && (!reference.activity || full.value==='');
        const row={measured:measured.checked,baseMa:number(base),...(reference.activity?{fullMa:number(full)}:{})};
        const changed=row.baseMa!==reference.baseMa || row.fullMa!==reference.fullMa || row.measured!==!!reference.measured;
        if (clear || blank) set('loads',reference.id,null);
        else if (changed) set('loads',reference.id,row);
      }
      DeckPowerSettings.validate(power,doc.instances);
      const next={...settings};
      if (Object.keys(power).length) next.power=power;
      else delete next.power;
      change(next);
    } catch (e) {error.textContent=e.message;}
  }
  apply.onclick=()=>save(false);
  reset.onclick=()=>save(true);
  el('clear-power').onclick=()=>{
    const next={...settings};
    delete next.power;
    change(next);
  };
  function configure(circuit,plan,options) {
    spec=plan.routing?.power;doc=circuit;settings=options;
    box.hidden=!spec;
    warning.hidden=true;
    el('clear-power').hidden=!(change && plan.problem && options?.power!==undefined);
    if (!spec) return;
    const enabled=spec.sources.find(s=>s.feedback);
    if (plan.routing.pixelSweep || enabled) box.open=true;
    const previous=select.value;
    select.replaceChildren();
    for (const s of spec.sources) select.add(new Option(s.label+(s.label.includes(s.v+' V')?'':' · '+s.v+' V')+(s.switchOpen?' · drive off':''),s.id));
    select.value=spec.sources.find(s=>s.id===previous)?.id||enabled?.id||spec.sources[0].id;
    actions.hidden=!change;
    sample=null;running=false;
    choose();
  }
  box.ontoggle=()=>{if (box.open) draw(sample,running);};
  function draw(frame,active) {
    if (!spec) return;
    sample=frame;running=active;
    const p=sample?.power,s=source(),feed=p?.feeds[selected];
    const unknown=rows.filter(({l})=>l.baseMa==null && !l.off).length;
    const empty=unknown && rows.every(({l,i})=>l.baseMa==null ||
      (l.kind==='network' && !p?.loads[i].peak && !p?.loads[i].ma));
    const f=empty?null:feed;
    label(partial,unknown?(empty?'Current unknown.':'Subtotal only.')+' Missing '+unknown+
      ' load reference'+(unknown===1?'':'s')+'.':'');
    const missing=spec.loads.filter(l=>l.baseMa==null && !l.off).length;
    label(el('power-total'),(missing?'Subtotal · ':p?'Estimate · ':'')+(p?watts(p.mw)+' · '+energy(p.mwh):'Consumption & budgets'));
    const alerts=[];
    if (p?.trip) alerts.push(p.trip.message);
    for (const feed of spec.sources) if (feed.suspended)
      alerts.push(feed.label+' · feedback paused until all load currents are known');
    p?.feeds.forEach((v,i)=>{
      const feed=spec.sources[i];
      if (v.overMs>0) alerts.push(feed.label+' exceeded '+current(feed.limitMa)+' · peak '+current(v.peak));
      if (v.remaining===0) alerts.push(feed.label+' · capacity used');
    });
    warning.hidden=!alerts.length;
    label(warning,alerts.join(' · '));
    for (const field of [...inputs,feedback,measured,apply,reset]) field.disabled=!change || active;
    if (!box.open) return;
    label(average,watts(p?.avg));label(peak,watts(p?.peak));
    const history=p?.history||[],scale=Math.max(.001,...history);
    label(recent,watts(history.at(-1)));
    label(key,'Last 3 s · 20 ms average · '+watts(history.length?scale:0)+' full scale');
    const start=300-2*history.length;
    const d=history.map((v,i)=>(i?'L':'M')+(start+i*2)+' '+fixed(46-44*v/scale)).join('');
    line.setAttribute('d',d);
    area.setAttribute('d',d?d+'L300 48H'+start+'Z':'');
    label(live,current(f?.ma));label(avg,current(f?.avg));label(max,current(f?.peak));
    label(used,f?fixed(f.mah,6)+' mAh':'—');label(wh,energy(f?.mwh));
    label(sourcePower,watts(f?.mw));
    const applied=s.feedback && !s.suspended;
    label(terminal,f?fixed(f.volts,3)+' V':s.v+' V nominal');
    minimum.parentElement.hidden=!applied;
    label(minimum,f?.minV!=null?fixed(f.minV,3)+' V':'—');
    rail.hidden=!applied;
    if (applied) {
      const data=f?.trace||[],bottom=Math.max(0,Math.min(s.v*.95,s.cutoffV??s.v,...data)-.02);
      const y=v=>fixed(2+44*(s.v-v)/(s.v-bottom));
      label(railKey,'20 ms minima · '+fixed(bottom,3)+'–'+s.v+' V'+(s.cutoffV?' · stop below '+s.cutoffV+' V':''));
      cutoff.setAttribute('d',s.cutoffV?'M0 '+y(s.cutoffV)+'H300':'');
      trace.setAttribute('d',data.map((v,i)=>(i?'L':'M')+(300-2*(data.length-i))+' '+y(v)+'h2').join(''));
    }
    const ratio=f && s.limitMa?f.ma/s.limitMa:null;
    gauge.hidden=ratio==null;
    bar.style.width=ratio==null?'0%':Math.min(100,ratio*100)+'%';
    gauge.dataset.over=String(ratio>1);
    label(budget,[s.limitMa?(ratio==null?'Budget ':fixed(ratio*100,1)+'% of ')+current(s.limitMa):'',f?.overMs?'over for '+fixed(f.overMs,3)+' ms':'',
      applied?'Feedback on':f?.minV!=null?'Advisory min '+fixed(f.minV,3)+' V':'Ideal voltage'].filter(Boolean).join(' · '));
    label(life,!s.capacityMah?'':!f || unknown?'Capacity '+s.capacityMah+' mAh'+(unknown?' · incomplete load data':''):
      fixed(f.remaining,4)+' mAh left'+(f.hours!=null?' · '+time(f.hours)+' at run average':''));
    for (const {i,l,row,volts,ma,wh} of rows) {
      const v=p?.loads[i];
      label(volts,l.off?'Drive off':fixed(v?.volts??l.v,3)+' V · '+l.origin);
      row.hidden=l.kind==='network' && !v?.peak && !v?.ma;
      label(ma,v?.ma===null?'Unknown':current(v?.ma));
      label(wh,v?.mw!=null?watts(v.mw)+' · '+energy(v.mwh):'—');
    }
    label(note,[s.assumed?'Assumed source voltage.':'',s.switchOpen?'Drive switch open.':'',
      missing?missing+' unknown load'+(missing===1?'':'s')+' excluded across all sources.':'',
      spec.loads.some(l=>l.origin==='Trial SG90')?'Trial SG90 currents apply until calibrated.':''].filter(Boolean).join(' '));
  }
  return {configure,draw};
}
