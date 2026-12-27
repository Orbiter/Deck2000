'use strict';

function DeckOptimizationPanel(el,add,shape,api,tolerances) {
  if (!api.change) return {configure(){},draw(){},cancel(){}};
  const O=DeckOptimization,E=DeckExperiment,box=el('opt'),ui=id=>el('opt-'+id);
  const form=ui('setup'),pick=ui('pick'),result=ui('result'),bar=ui('progress');
  const budget=ui('budget'),seed=ui('seed');
  const fmt=n=>Number.isFinite(n)?String(+n.toPrecision(6)):'—';
  let plan,m,cfg,active,record,restored,job,report;
  const archive=DeckStudyArchive(ui,O,'search',controls,()=>report,message);
  function message(text,error=false) {
    ui('status').textContent=text;
    ui('status').dataset.error=String(error);
  }
  function controls() {
    const busy=!!job || !!active;
    archive.draw(busy);
    form.disabled=busy;
    ui('run').disabled=busy || !record || !cfg?.axes.length;
    ui('stop').hidden=bar.hidden=!job;
    result.inert=busy;
  }
  function clear() {
    report=null;
    result.replaceChildren();
    message('');
    controls();
  }
  function cancel(reset=true) {
    if (reset) restored=null;
    job?.runner?.close();
    job=null;
    clear();
  }
  ui('stop').onclick=()=>{cancel(false);message('Cancelled. Design unchanged.');};
  function cost() {
    const c=cfg.robust;
    const n=c?(c.method==='corners'?2**new Set(c.axes.map(a=>a.lot||'@'+a.id)).size:c.count):0;
    const total=(n+1)*cfg.budget;
    ui('cost').textContent='Up to '+fmt(total)+' replays including the reference. '+
      (total>512?'Reduce the budget or tolerance builds to fit 512 replays.':
        'Small discrete grids run in full. Larger searches sample and refine promising settings.');
  }
  function input(parent,row,key,label,choices) {
    const node=add(add(parent,'label','',label),choices?'select':'input');
    node.dataset.field=key;
    if (choices) for (const [k,v] of choices) node.add(new Option(v,k));
    else Object.assign(node,{type:'number',step:'any'});
    node.value=row[key]??'';
    node.oninput=()=>{
      row[key]=choices?node.value:node.value==='' && !node.validity?.badInput?null:node.valueAsNumber;
      clear();
    };
    return node;
  }
  function group(key,row,title,removable=true) {
    const block=add(ui(key),'div','tolerance-input');
    const line=add(block,'div','sim-line');
    add(line,'strong','',title);
    if (removable) add(line,'button','btn','Remove').onclick=()=>{
      cfg[key].splice(cfg[key].indexOf(row),1);render();
    };
    return block;
  }
  function requirement(key,q,i) {
    const goal=key==='goals';
    const block=group(key,q,(goal?'Goal ':'Constraint ')+(i+1),!goal || i>0);
    const channel=input(block,q,'id','Channel',Array.from(m.outputs.values(),o=>[o.id,o.label+' ('+o.unit+')']));
    const grid=add(block,'div','tolerance-grid');
    input(grid,q,'measure','Compare',[['end','End value'],['min','Sampled minimum'],['max','Sampled maximum']]);
    if (goal) {
      const kind=input(grid,q,'kind','Goal',[['min','Minimize'],['max','Maximize'],['target','Match target']]);
      const target=input(grid,q,'target','Target');
      target.parentElement.hidden=q.kind!=='target';
      kind.onchange=()=>{q.kind=kind.value;target.parentElement.hidden=q.kind!=='target';clear();};
      input(grid,q,'scale','Scale per point').min=1e-12;
    } else {
      input(grid,q,'low','At least');
      input(grid,q,'high','At most');
    }
    input(grid,q,'error','Error ± (optional)').min=0;
    channel.onchange=()=>{
      Object.assign(q,{id:channel.value,error:null},goal?{target:null,scale:1}:{low:null,high:null});
      render();
    };
  }
  function render() {
    clear();
    const available=[...m.fields.values()].filter(f=>!cfg.axes.some(a=>a.id===f.id));
    pick.replaceChildren();
    for (const f of available) pick.add(new Option(f.label,f.id));
    pick.value=available[0]?.id||'';
    ui('add').disabled=!available.length || cfg.axes.length>=6;
    ui('goal').disabled=cfg.goals.length===2;
    ui('limit').disabled=cfg.limits.length===4;
    for (const key of ['axes','goals','limits','variation']) ui(key).replaceChildren();
    for (const a of cfg.axes) {
      const f=m.fields.get(a.id);
      const block=group('axes',a,f.label+' · '+fmt(f.value));
      add(block,'small','',f.choices?'Choices · '+f.choices.join(', '):
        'Range '+fmt(f.min)+' to '+fmt(f.max)+(f.step?' · increments of '+f.step:'')+
        (f.control?' · generated program':f.branch?' · nominal part value':' · simulation setting'));
      const grid=add(block,'div','tolerance-grid');
      input(grid,a,'low','Low');
      input(grid,a,'high','High');
      if (!f.choices) input(grid,a,'step','Step').min=f.step||0;
    }
    for (const key of ['goals','limits']) cfg[key].forEach((q,i)=>requirement(key,q,i));
    const r=cfg.robust;
    ui('clear').hidden=!r;
    ui('import').disabled=!m.tolerance.fields.size;
    const area=ui('variation');
    if (r) {
      add(area,'strong','',r.method==='corners'?'All corners + nominal':r.count+' draws + nominal · seed '+r.seed);
      for (const a of r.axes) {
        const f=m.tolerance.fields.get(a.id);
        add(area,'div','',f.label+' · '+fmt(a.low)+' to '+fmt(a.high)+' · '+a.basis+
          (r.method==='sample'?' · '+a.shape:'')+(a.lot?' · batch '+a.lot:''));
      }
      add(area,'p','','Each design faces the same draws. Part and wheel ranges scale with the chosen value. Other deviations keep their absolute size. Copy again after editing Tolerances.');
    } else add(area,'p','','Nominal only. To compare worst cases, set up Tolerances and copy its inputs here.');
    budget.value=cfg.budget;
    seed.value=cfg.seed;
    cost();
  }
  function objective(id,kind='min',target=null) {
    return {id,kind,measure:'end',target,scale:1,error:null};
  }
  function defaults() {
    const first=m.fields.values().next().value;
    const capacitor=plan.routing.capacitors?.[0];
    const channel=[capacitor?.id+'/capacitorV','forward','voltage/breadboard/A5',...m.outputs.keys()]
      .find(id=>m.outputs.has(id));
    const goal=channel==='forward'?objective(channel,'max'):channel==='voltage/breadboard/A5'?
      objective(channel,'target',2):channel.endsWith('/capacitorV')?objective(channel,'target',2.5):
      objective(channel,'target',channel.endsWith('/angle')?15:0);
    cfg={version:1,budget:16,seed:42,axes:[O.domain(first)],goals:[goal],limits:[],robust:null};
    render();
  }
  ui('add').onclick=()=>{
    if (!pick.value || cfg.axes.length>=6) return;
    cfg.axes.push(O.domain(m.fields.get(pick.value)));render();
  };
  const secondary=()=>['energy','peakRoll','power',...m.outputs.keys()].find(id=>id!==cfg.goals[0].id && m.outputs.has(id))||cfg.goals[0].id;
  ui('goal').onclick=()=>{cfg.goals.push(objective(secondary()));render();};
  ui('limit').onclick=()=>{
    cfg.limits.push({id:secondary(),measure:'end',low:null,high:null,error:null});render();
  };
  ui('import').onclick=()=>{
    const {method,count,seed,axes}=tolerances.settings();
    cfg.robust={method,count,seed,axes};render();
  };
  ui('clear').onclick=()=>{cfg.robust=null;render();};
  for (const [node,key] of [[budget,'budget'],[seed,'seed']]) node.oninput=()=>{
    cfg[key]=node.valueAsNumber;clear();cost();
  };

  function configure(p,id) {
    cancel();
    plan=p;record=null;active=false;
    m=O.model(p);
    box.hidden=!m.fields.size || !m.outputs.size;
    archive.configure(id,box.hidden);
    if (!box.hidden) defaults();
  }
  function refresh() {
    // Program tuning disappears when a source file takes over.
    if (!plan || plan.problem || !plan.routing.control) return;
    const next=O.model(plan);
    if (!E.same([...next.fields.keys()],[...m.fields.keys()])) {
      const previous=record,running=active;
      configure(plan,archive.id);draw(running,previous);
    }
  }
  function draw(running,stopped) {
    if (box.hidden) return;
    active=running;record=restored||stopped;
    const status=active?'Stop your run to optimize it.':record?
      (restored?'Saved timeline · ':'Reference · ')+record.run.now+' ms · '+record.run.actions.length+' timed inputs.':'Run the circuit and stop it, or repeat a saved search.';
    if (ui('context').textContent!==status) ui('context').textContent=status;
    controls();
  }
  async function execute(restore=false,choice=null) {
    if (job || active) return;
    const reference=choice?report.reference:restore?archive.saved?.record:record;
    if (!reference) return;
    const config=structuredClone(choice?report.config:restore?archive.saved.config:cfg);
    if (!choice) clear();
    const ticket=job={};
    bar.value=0;controls();
    try {
      const program=await api.program();
      if (job!==ticket) return;
      const p={...plan,program};
      if (!E.matches(reference.snapshot,E.capture(p))) throw Error('Circuit, settings or program changed. Stop a new reference run.');
      O.validate(config,m);
      if (restore) {
        restored=reference;
        draw(false,reference);
        cfg=structuredClone(config);
        render();
      }
      const runner=ticket.runner=DeckStudy.runner(p);
      if (choice) {
        const patch=await O.verify(p,reference,config,choice,api.settings(),runner.evaluate,(i,n)=>{
          bar.max=n;bar.value=i;message('Checking selected design · build '+(i+1)+' of '+n+'…');
        });
        if (job!==ticket) return;
        const latest=await api.program();
        if (job!==ticket) return;
        if (!E.matches(reference.snapshot,E.capture({...plan,program:latest}))) throw Error('The design changed. Search again.');
        if (!api.change(patch.settings,patch.circuit)) throw Error('Could not update this circuit.');
        await api.replay(patch.replay);
        message('Applied the nominal design. Undo restores the previous values.');
        return;
      }
      const data=await O.search(p,reference,config,runner.evaluate,(i,max,k,n)=>{
        bar.max=max*n;bar.value=i*n+k;
        message('Design '+(i+1)+' of '+max+' · build '+(k+1)+' of '+n+'…');
      });
      if (job!==ticket) return;
      DeckOptimizationReport(result,add,shape,m,config,data,fmt,row=>execute(false,row));
      report={reference,config,data,registry:m,filename:'optimization-'+plan.mode+'.csv'};
      message('Finished · '+data.eligible.length+' eligible of '+data.rows.length+' designs · '+data.replays+' replays.',!data.best);
    } catch (e) {if (job===ticket) message(e.message,true);}
    finally {
      ticket.runner?.close();
      if (job===ticket) {job=null;controls();}
    }
  }
  ui('run').onclick=()=>execute();
  ui('restore').onclick=()=>execute(true);
  return {configure,draw,refresh,cancel};
}

// Table buttons are the keyboard-accessible selectors for the chart.
function DeckOptimizationReport(root,add,shape,m,cfg,data,fmt,apply) {
  const {base,best,eligible,rows,margin}=data;
  const dual=cfg.goals.length===2,front=eligible.filter(r=>r.front);
  const title=r=>r.index?'Design '+r.index:'Reference';
  const describe=q=>m.outputs.get(q.id).label+' ('+m.outputs.get(q.id).unit+')';
  const name=g=>({min:'Minimize',max:'Maximize',target:'Target '+fmt(g.target)})[g.kind]+' · '+describe(g);
  const score=r=>r.reason||fmt(r.score);
  const note=text=>add(root,'p','tolerance-alert',text);
  add(root,'strong','',data.exhaustive?'Complete discrete search':'Adaptive search · seed '+cfg.seed);
  add(root,'p','',data.exhaustive?'All permitted combinations were tested.':'Best among tested settings. A better design may exist between samples.');
  if (best) {
    const cards=add(root,'div','tolerance-grid');
    for (const [label,value] of [['Reference score',score(base)],['Best score · '+title(best),fmt(best.score)],
        [dual?'Pareto designs':'Builds per design',dual?front.length:data.builds]]) {
      const card=add(cards,'div','tolerance-card');
      add(card,'span','',label);add(card,'strong','',value);
    }
    if (base===best) add(root,'p','','The reference already has the lowest tested score.');
    if (eligible.length>1 && eligible.every(r=>r.score===best.score))
      note('All eligible designs tied. Check that the selected output responds during this run.');
    if (data.overlap) note('Inconclusive comparison. The score difference is within the combined error bounds.');
    if (margin===null) add(root,'p','','Prediction error is unquantified for at least one goal.');
  } else note('No design met every requirement. Review the rejected designs below.');
  if (!base.inBounds) note('The reference is outside the search grid. It is shown for comparison only.');
  if (rows.some(r=>r.partial)) note('Some builds have incomplete power data. Check all unknown loads.');
  const buttons=new Map();
  let focus=()=>{};
  if (eligible.length>=2) {
    const svg=shape(root,'svg',{class:'tolerance-plot',viewBox:'0 0 510 192',role:'img',
      'aria-label':dual?'Tradeoff between worst losses across eligible designs':'Eligible scores by design and best score so far'});
    const x=r=>dual?r.losses[0]:r.index,y=r=>dual?r.losses[1]:r.score;
    const project=(get,start,end)=>{
      const lo=Math.min(...eligible.map(get)),hi=Math.max(...eligible.map(get));
      return {lo,hi,at:r=>lo===hi?(start+end)/2:start+(end-start)*(get(r)-lo)/(hi-lo)};
    };
    const X=project(x,86,487),Y=project(y,150,17);
    const text=(x,y,label,anchor='end')=>{shape(svg,'text',{x,y,fill:'#c8d8e6','font-size':11,'text-anchor':anchor}).textContent=label;};
    shape(svg,'path',{d:'M78 10V158H498',stroke:'#697f90',fill:'none'});
    for (const [p,v] of Y.lo===Y.hi?[[84,Y.lo]]:[[150,Y.lo],[17,Y.hi]]) text(72,p+4,fmt(v));
    text(86,177,fmt(X.lo),'start');if (X.hi!==X.lo) text(487,177,fmt(X.hi));
    const points=dual?front.slice().sort((a,b)=>x(a)-x(b)):rows.filter(r=>r.inBounds && !r.reason);
    let running=Infinity;
    const path=points.map((r,i)=>{
      running=Math.min(running,Y.hi===Y.lo?0:y(r));
      const h=dual?Y.at(r):Y.lo===Y.hi?Y.at(r):150-133*(running-Y.lo)/(Y.hi-Y.lo);
      return (i?(dual?'L':'H'):'M')+X.at(r)+(i && !dual?'V':' ')+h;
    }).join('');
    shape(svg,'path',{d:path,stroke:'#54e4c5','stroke-width':2,fill:'none'});
    for (const r of eligible) {
      const point=shape(svg,'circle',{r:4,cx:X.at(r),cy:Y.at(r),fill:r.front?'#54e4c5':'#84adc9',class:'opt-dot'});
      shape(point,'title',{}).textContent=title(r)+' · '+fmt(r.score);
      point.onclick=()=>choose(r);
    }
    const ring=shape(svg,'circle',{r:7,stroke:'#ffb150','stroke-width':2,fill:'none','pointer-events':'none'});
    focus=r=>{
      ring.setAttribute('visibility',r.inBounds && !r.reason?'visible':'hidden');
      if (r.inBounds && !r.reason) {ring.setAttribute('cx',X.at(r));ring.setAttribute('cy',Y.at(r));}
    };
    add(root,'p','',dual?'Horizontal · '+name(cfg.goals[0])+' · Vertical · '+name(cfg.goals[1])+
      '. Green shows the Pareto frontier. No tested choice improves one loss without worsening the other.':
      'Horizontal · design number. Vertical · score. Green tracks the lowest score so far.');
  }
  add(root,'p','','Loss uses the value for minimize, its negative for maximize and absolute deviation for targets. Lower is better. Orange marks the selection.');
  const detail=add(root,'div','opt-detail');
  function choose(row) {
    focus(row);
    for (const [r,b] of buttons) b.setAttribute('aria-pressed',String(r===row));
    detail.replaceChildren();
    add(detail,'strong','',title(row)+' · '+row.stage+(row.front && dual?' · Pareto':''));
    for (const [i,a] of cfg.axes.entries()) {
      const f=m.fields.get(a.id);
      add(detail,'div','',f.label+' · '+fmt(f.value)+' → '+fmt(row.values[i])+
        (row.values[i]===a.low || row.values[i]===a.high?' · boundary':''));
    }
    const specs=[...cfg.goals,...cfg.limits];
    const range=r=>r?fmt(r.value)+(cfg.robust?' ['+fmt(r.low)+' … '+fmt(r.high)+']':''):'—';
    if (row.ranges) {
      add(detail,'p','',cfg.robust?'Reference → selection · nominal [tested range]':'Reference → selection');
      for (const [i,q] of specs.entries()) {
        const interval=row.ranges[i],error=q.error??0;
        const fail=!q.kind && (interval.low-error<(q.low??-Infinity) || interval.high+error>(q.high??Infinity));
        const bound=q.kind?name(q):describe(q)+' · '+(q.low??'−∞')+' to '+(q.high??'∞');
        add(detail,'div',fail?'tolerance-alert':'',bound+' · '+q.measure+' · '+
          range(base.ranges?.[i])+' → '+range(interval)+(fail?' · outside constraint':''));
      }
    }
    if (row.reason) add(detail,'p','tolerance-alert',row.reason);
    else if (row.index) {
      if (!base.reason) {
        const gain=base.score-row.score;
        const text=margin!==null && Math.abs(gain)<=2*margin?'Inconclusive within error bounds.':
          gain>0?'Lower score by '+fmt(gain):gain<0?'Higher score by '+fmt(-gain):'Equal scores.';
        add(detail,'p','',text);
      }
      if (row.partial) add(detail,'p','tolerance-alert','Power coverage is incomplete.');
      if (cfg.axes.some(a=>m.fields.get(a.id).control))
        add(detail,'p','','This changes the generated simulation program.');
      const button=add(detail,'button','btn primary','Verify, apply & replay');
      button.id='sim-opt-apply';
      button.onclick=()=>apply(row);
    }
    if (cfg.robust && row.builds.length) {
      const builds=add(detail,'details');
      add(builds,'summary','',row.builds.length+' of '+data.builds+' builds evaluated');
      for (const [i,b] of row.builds.entries()) {
        const settings=cfg.robust.axes.map((a,j)=>m.tolerance.fields.get(a.id).label+' '+fmt(b.inputs?.[j]));
        add(builds,'p','',[(i?'Build '+i:'Nominal'),...settings,b.error||b.warning||
          b.readings.map((v,j)=>describe(specs[j])+' '+fmt(v)).join(' / '),b.over?'Over budget':''].filter(Boolean).join(' · '));
      }
    }
  }
  const table=add(add(root,'div','tolerance-scroll'),'table');
  const headers=add(add(table,'thead'),'tr'),body=add(table,'tbody');
  for (const h of ['Design',...cfg.goals.map(q=>describe(q)), 'Score / issue']) add(headers,'th','',h);
  const ordered=[base,...eligible.filter(r=>r!==base),...rows.slice(1).filter(r=>r.reason)];
  for (const row of ordered) {
    const tr=add(body,'tr');
    const b=add(add(tr,'td'),'button','btn',row.index?row.index+(row.front && dual?' •':''):'Ref');
    buttons.set(row,b);
    b.onclick=()=>choose(row);
    for (const [i,g] of cfg.goals.entries()) add(tr,'td','',fmt(row.ranges?.[i].value));
    add(tr,'td',row.reason?'tolerance-alert':'',score(row));
  }
  choose(best||base);
}
