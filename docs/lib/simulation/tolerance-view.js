'use strict';

// Manufacturing studies run only on a stopped experiment. Nothing from a
// sampled assembly is written back into the editor or the calibration book.
function DeckTolerancePanel(el,add,shape,program) {
  if (!program) return {configure(){},draw(){},cancel(){}};
  const U=DeckTolerance,box=el('tolerance'),part=id=>el('tolerance-'+id);
  const form=part('setup'),pick=part('pick'),result=part('result'),bar=part('progress');
  const output=part('output'),method=part('method'),count=part('count'),seed=part('seed');
  const fmt=v=>Number.isFinite(v)?String(+v.toPrecision(5)):'—';
  let plan,registry,active,record,job,report;
  const archive=DeckStudyArchive(part,U,'study',controls,()=>report,message);
  const inputs=new Map();
  function message(text,error=false) {
    part('status').textContent=text;
    part('status').dataset.error=String(error);
  }
  function controls() {
    archive.draw(!!job || !!active);
    form.disabled=!!active || !!job;
    part('run').disabled=!!active || !!job || !record || !inputs.size;
    part('cancel').hidden=bar.hidden=!job;
    part('add').disabled=inputs.size>=8 || !pick.value;
  }
  function clear() {
    report=null;
    result.replaceChildren();
    message('');
    controls();
  }
  function cancel() {
    job?.runner?.close();
    job=null;
    clear();
  }
  part('cancel').onclick=()=>{cancel();message('Study cancelled.');};
  function rows() {
    const options=[...registry.fields.values()].filter(f=>!inputs.has(f.id));
    pick.replaceChildren();
    for (const f of options) pick.add(new Option(f.label,f.id));
    pick.value=options[0]?.id||'';
    const list=part('inputs');
    list.replaceChildren();
    for (const a of inputs.values()) {
      const field=registry.fields.get(a.id);
      const group=add(list,'div','tolerance-input');
      const line=add(group,'div','sim-line');
      add(line,'strong','',field.label+' · '+fmt(field.value));
      const remove=add(line,'button','btn','Remove');
      remove.onclick=()=>{inputs.delete(a.id);rows();clear();};
      const source=field.origin?' · '+field.origin+' nominal mass':field.percent?' · Part tolerance ±'+field.percent+'%':'';
      add(group,'small','','Valid range '+fmt(field.min)+' to '+fmt(field.max)+source);
      const grid=add(group,'div','tolerance-grid');
      function control(key,label,choices) {
        const node=add(add(grid,'label','',label),choices?'select':'input');
        if (choices) for (const [k,v] of choices) node.add(new Option(v,k));
        else Object.assign(node,{type:'number',step:'any',min:field.min,max:field.max,required:true});
        node.value=a[key];
        node.oninput=()=>{
          a[key]=choices?node.value:node.valueAsNumber;
          if (!choices) provenance.value=a.basis='assumed';
          clear();describe();
        };
        return node;
      }
      control('low','Low');
      control('high','High');
      const provenance=control('basis','Range source',[['assumed','Assumed'],['specified','Specified'],['measured','Measured']]);
      control('shape','Distribution',[['uniform','Uniform'],['triangle','Triangular']]).disabled=method.value==='corners';
      control('lot','Batch',[['','Independent'],...['A','B','C','D'].map(k=>[k,'Batch '+k])]);
    }
    describe();
  }
  function describe() {
    const corners=method.value==='corners';
    const dims=new Set([...inputs.values()].map(a=>a.lot||'@'+a.id)).size;
    count.disabled=seed.disabled=corners;
    part('method-note').textContent=corners?
      2**dims+' corners plus nominal. Each batch moves to its low or high bound together. Interior extremes can be missed.':
      'Each independent input or batch uses a shuffled set of equal probability intervals. Triangular distributions peak at nominal. Reuse the seed to repeat the draws.';
    for (const key of ['low','high','error']) part(key).placeholder=registry.outputs.get(output.value)?.unit||'Optional';
  }
  part('add').onclick=()=>{
    if (inputs.size>=8 || !registry.fields.has(pick.value)) return;
    inputs.set(pick.value,U.domain(registry.fields.get(pick.value)));
    rows();clear();
  };
  method.onchange=()=>{rows();clear();};
  output.onchange=()=>{part('low').value=part('high').value=part('error').value='';describe();clear();};
  for (const node of [seed,count,part('measure'),part('low'),part('high'),part('error')]) node.oninput=clear;
  function settings() {
    const limit=id=>part(id).value==='' && !part(id).validity?.badInput?null:part(id).valueAsNumber;
    const sampled=method.value==='sample';
    return {version:1,method:method.value,seed:sampled?seed.valueAsNumber:0,count:sampled?count.valueAsNumber:4,
      metric:output.value,measure:part('measure').value,low:limit('low'),high:limit('high'),error:limit('error'),
      axes:structuredClone([...inputs.values()])};
  }
  function populate(config) {
    const f=[...registry.fields.values()],capacitor=plan.routing.capacitors?.[0];
    const suggested=[capacitor?.id+'/capacitorV','forward','imu/countsX','voltage/breadboard/A5',...registry.outputs.keys()]
      .find(id=>registry.outputs.has(id));
    const motion=['chassis/mass','mass/0','leg/friction'].map(id=>registry.fields.get(id)).filter(Boolean);
    const defaults=suggested==='forward' && motion.length?motion:f.filter(v=>v.branch).slice(0,2);
    inputs.clear();
    for (const a of config?.axes|| (defaults.length?defaults:[f[0]]).map(U.domain))
      inputs.set(a.id,{...a});
    output.value=config?.metric||suggested;
    method.value=config?.method||'sample';
    part('measure').value=config?.measure||'end';
    seed.value=config?.method==='sample'?config.seed:42;
    count.value=config?.method==='sample'?config.count:16;
    part('low').value=config?.low??'';
    part('high').value=config?.high??'';
    part('error').value=config?.error??'';
    rows();
  }
  function configure(p,id) {
    cancel();
    plan=p;record=null;active=false;
    registry=U.model(p);
    box.hidden=!registry.fields.size || !registry.outputs.size;
    archive.configure(id,box.hidden);
    if (box.hidden) return;
    output.replaceChildren();
    for (const q of registry.outputs.values()) output.add(new Option(q.label+' ('+q.unit+')',q.id));
    populate();
    controls();
  }
  function draw(running,stopped) {
    if (box.hidden) return;
    active=running;
    record=stopped;
    const status=active?'Stop the run to use its timed inputs.':record?
      'Reference · '+record.run.now+' ms · '+record.run.actions.length+' timed inputs.':'Run the circuit and stop it, or repeat a saved study.';
    if (part('context').textContent!==status) part('context').textContent=status;
    controls();
  }
  async function simulate(restore) {
    if (job || active) return;
    const reference=restore?archive.saved?.record:record;
    if (!reference) return;
    const config=restore?archive.saved.config:settings();
    clear();
    const ticket=job={};
    bar.value=0;
    controls();
    try {
      U.validate(config,registry);
      const built=await program();
      if (job!==ticket) return;
      const current={...plan,program:built};
      if (!DeckExperiment.matches(reference.snapshot,DeckExperiment.capture(current)))
        throw Error('Circuit, program or settings changed. Stop a new reference run.');
      if (restore) populate(config);
      const runner=ticket.runner=DeckStudy.runner(current);
      const data=await U.run(current,reference,config,runner.evaluate,(i,total)=>{
        bar.max=total;bar.value=i;
        message(i?'Build '+i+' of '+(total-1)+'…':'Replaying the nominal build…');
      });
      if (job!==ticket) return;
      DeckToleranceReport(result,add,shape,registry,config,data);
      report={reference,config,data,registry,filename:'tolerances-'+plan.mode+'.csv'};
      message('Finished · '+(data.rows.length-data.failed)+' of '+data.rows.length+' builds evaluated · '+reference.run.now+' ms each.',!!data.failed);
    } catch (e) {if (job===ticket) message(e.message,true);}
    finally {
      ticket.runner?.close();
      if (job===ticket) {job=null;controls();}
    }
  }
  part('run').onclick=()=>simulate(false);
  part('restore').onclick=()=>simulate(true);
  return {configure,draw,cancel,settings};
}

// Chart and tables share the same sampled builds. Disconnected observations
// create gaps. The nominal curve is never included in the population.
function DeckToleranceReport(root,add,shape,registry,cfg,data) {
  const {nominal,bands,times,rows,summary,failed,limits,inside,outside,uncertain,over,partial}=data;
  const sampled=cfg.method==='sample';
  const channel=registry.outputs.get(cfg.metric);
  const number=v=>Number.isFinite(v)?String(+v.toPrecision(5)):'—';
  const units=v=>number(v)+' '+channel.unit;
  const measure={end:'End value',min:'Sampled minimum',max:'Sampled maximum'}[cfg.measure];
  add(root,'strong','',channel.label+' · '+measure);
  const assumptions=cfg.axes.filter(a=>a.basis==='assumed').length;
  add(root,'p','',(sampled?'Stratified sampling · seed '+cfg.seed:'All corners')+
    ' · '+assumptions+' of '+cfg.axes.length+' ranges assumed.'+
    (limits && cfg.error===null?' No output error bound provided.':''));
  const cards=add(root,'div','tolerance-grid');
  function card(name,value) {
    const cell=add(cards,'div','tolerance-card');
    add(cell,'span','',name);
    add(cell,'strong','',value);
  }
  card('Nominal',units(nominal.value));
  if (summary) {
    card('Observed range',number(summary.min)+' – '+units(summary.max));
    if (sampled) {
      card('Median',units(summary.median));
      card('5th – 95th percentile',number(summary.p05)+' – '+units(summary.p95));
    }
    if (cfg.error!==null) card('Range including ±'+number(cfg.error),number(summary.min-cfg.error)+' – '+units(summary.max+cfg.error));
    if (limits) {
      card('Within limits',inside+' / '+summary.count);
      card('Outside limits',String(outside));
      if (cfg.error) card('Inconclusive',String(uncertain));
    }
  }
  card('Failed builds',String(failed));
  if (failed) add(root,'p','tolerance-alert','Failed builds are listed below and excluded from all statistics.');
  if (over || partial || nominal.over || nominal.partial)
    add(root,'p','tolerance-alert','Power · '+over+' builds over budget · '+partial+' with incomplete load data.'+
      (nominal.over?' Nominal exceeds budget.':'')+(nominal.partial?' Nominal load data are incomplete.':''));
  let highlight=()=>{};
  if (summary) {
    const svg=shape(root,'svg',{viewBox:'0 0 510 192',class:'tolerance-plot',role:'img',
      'aria-label':channel.label+' simulated response range and nominal response over time'});
    const values=[...nominal.trace,...bands.flatMap(b=>[b.min,b.max])].filter(Number.isFinite);
    const lo=Math.min(...values),hi=Math.max(...values);
    const pad=(hi-lo)*.08||Math.max(Math.abs(hi)*.05,.001);
    const x=i=>78+419*times[i]/times.at(-1),y=v=>12+146*(hi+pad-v)/(hi-lo+2*pad);
    const text=(x,y,label,anchor='end')=>{shape(svg,'text',{x,y,fill:'#c8d8e6','font-size':11,'text-anchor':anchor}).textContent=label;};
    for (let i=0;i<5;i++) {
      const t=12+i*36.5;
      shape(svg,'path',{d:'M78 '+t+'H497',stroke:'#31485a'});
      text(72,t+4,number(hi+pad-i*(hi-lo+2*pad)/4));
    }
    text(78,180,'0 ms','start');
    text(497,180,times.at(-1)+' ms');
    const point=(v,i)=>x(i).toFixed(2)+' '+y(v).toFixed(2);
    function fill(low,high,color) {
      let top=[],bottom=[];
      for (let i=0;i<=bands.length;i++) {
        const b=bands[i];
        if (b?.count) {top.push(point(b[high],i));bottom.push(point(b[low],i));}
        else if (top.length) {
          shape(svg,'path',{d:'M'+top.concat(bottom.reverse()).join('L')+'Z',fill:color});
          top=[];bottom=[];
        }
      }
    }
    const path=trace=>trace.map((v,i)=>Number.isFinite(v)?
      (Number.isFinite(trace[i-1])?'L':'M')+point(v,i):'').join('');
    function line(trace,color) {
      return shape(svg,'path',{d:path(trace),fill:'none',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'});
    }
    fill('min','max','#20536b');
    if (sampled) {
      fill('p05','p95','#227c88');
      line(bands.map(b=>b.median),'#52f0d7');
    }
    const guides=[cfg.low,cfg.high].filter(v=>v!=null && v>=lo-pad && v<=hi+pad);
    for (const v of guides) shape(svg,'path',{d:'M78 '+y(v)+'H497',stroke:'#ffa5b3','stroke-dasharray':'3 4'});
    line(nominal.trace,'#fff').setAttribute('stroke-dasharray','5 3');
    const selected=line([],'#ffb150');
    add(root,'p','','Blue · observed range. '+(sampled?'Teal · 5th–95th percentiles and median. ':'')+
      'White · nominal. Orange · selected build. '+(guides.length?'Pink · limits in view. ':'')+
      times.length+' sample times. Peaks between samples may be missed.');
    if (bands.some(b=>b.count!==summary.count)) add(root,'p','','The band at each time includes only available readings.');
    const correlations=data.association.filter(a=>a.rho!=null);
    if (correlations.length) {
      const legend=add(root,'details');
      add(legend,'summary','','Rank correlation · '+correlations[0].label+' · '+number(correlations[0].rho));
      for (const {label,rho} of correlations) {
        const row=add(legend,'div','sim-line');
        add(row,'span','',label);
        add(row,'strong','',number(rho));
      }
      add(legend,'p','','Spearman correlation with the selected result, from −1 to +1. A batch counts as one input. Small samples and nonlinear effects can mislead.');
    }
    highlight=trace=>selected.setAttribute('d',path(trace||[]));
  }
  const detail=add(root,'p','tolerance-detail');
  const table=add(add(root,'div','tolerance-scroll'),'table');
  const headers=add(add(table,'thead'),'tr'),body=add(table,'tbody');
  for (const heading of ['Build',channel.unit,'Result','Power']) add(headers,'th','',heading);
  const buttons=[];
  function choose(row) {
    for (const [b,index] of buttons) b.setAttribute('aria-pressed',String(index===row.index));
    highlight(row.index?row.trace:null);
    const names=cfg.axes.map((a,i)=>registry.fields.get(a.id).label+' '+number(row.values[i]));
    detail.textContent=(row.index?'Build '+row.index:'Nominal')+' · '+(row.error||units(row.value))+' · '+names.join(' / ');
  }
  for (const row of [nominal,...rows]) {
    const tr=add(body,'tr');
    const button=add(add(tr,'td'),'button','btn',row.index||'Nominal');
    button.onclick=()=>choose(row);buttons.push([button,row.index]);
    add(tr,'td','',number(row.value));
    add(tr,'td',row.error || limits && row.verdict!=='within'?'tolerance-alert':'',
      row.error||row.verdict[0].toUpperCase()+row.verdict.slice(1));
    add(tr,'td','',row.error?'—':[row.over?'Over budget':'',row.partial?'Partial':''].filter(Boolean).join(' · ')||'—');
  }
  choose(rows.find(r=>r.error)||rows.find(r=>limits && r.verdict!=='within')||rows.find(r=>r.value===summary?.max)||nominal);
}
