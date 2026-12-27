'use strict';

function DeckStudyPanel(el,add,shape,api) {
  const box=el('study'),root=el('study-body'),S=DeckStudy;
  if (!api.change) return {configure(){},draw(){},cancel(){}};
  let plan,model,book,store,design,active,record,job,winner,reading,saving=false;
  const measurements=api.measurements;
  let issue='';
  const set=(node,s)=>{if (node.textContent!==s) node.textContent=s;};
  const fmt=v=>Number.isFinite(v)?String(Number(v.toPrecision(5))):'—';
  const id=(node,key)=>{node.id='study-'+key;return node;};
  function button(parent,key,label) {return id(add(parent,'button','btn',label),key);}
  function control(parent,key,label,tag='input') {
    const field=add(parent,'label','',label);
    return id(add(field,tag),key);
  }
  function choices(select,items,preferred=select.value) {
    select.replaceChildren();
    for (const [k,name] of items) select.add(new Option(name,k));
    select.value=items.some(([k])=>k===preferred)?preferred:items[0]?.[0]??'';
  }
  function select(parent,key,label,items) {
    const node=control(parent,key,label,'select');
    if (items) choices(node,items);
    return node;
  }
  function numeric(parent,key,label) {
    const node=control(parent,key,label);
    node.type='number';node.step='any';
    return node;
  }
  const pair=parent=>add(parent,'div','study-pair');
  const help=add(root,'p','study-help');
  const mode=select(root,'mode','Task',[
    ['fit','Fit to measurements'],['target','Match a target'],['min','Minimize'],['max','Maximize']]);
  const fit=add(root,'div');
  const list=id(add(fit,'div','study-trials'),'trials');
  const capture=add(fit,'details');
  add(capture,'summary','','Add a physical trial');
  add(capture,'p','','Use observations from the same real circuit and input sequence. Time starts at program start. Reserve independent trials for checking the fit.');
  const name=control(capture,'name','Trial name');
  name.maxLength=64;
  const role=select(capture,'role','Use for',[['fit','Fitting'],['check','Independent check']]);
  const quantity=select(capture,'quantity','Measured output');
  const feed=select(capture,'feed','Observed supply');
  const conditions=pair(capture);
  const volts=numeric(conditions,'volts','Measured V'),tolerance=numeric(conditions,'tolerance','Error tolerance');
  const notes=control(capture,'notes','Conditions and source','textarea');
  notes.rows=2;notes.maxLength=500;
  notes.placeholder='Load, surface, instrument, sample ID, date…';
  const samples=control(capture,'samples','Time in ms, value · one pair per line','textarea');
  samples.rows=4;
  samples.placeholder='ms,value';
  const pointHint=add(capture,'p');
  const save=button(capture,'save','Save trial');
  const objective=add(root,'div');
  const metric=select(objective,'metric','Output at the end of the run');
  const target=numeric(objective,'target','Target value');
  const margin=numeric(objective,'margin','Absolute prediction error (optional)');
  margin.min='0';
  add(objective,'p','study-help','Use an error bound from independent measurements in the output unit. Overlapping ranges make a comparison inconclusive.');
  const constraint=select(objective,'constraint','Additional requirement',[['','None'],['min','At least'],['max','At most']]);
  const bound=add(objective,'div');
  const constrained=select(bound,'bounded','Constrained output');
  const threshold=numeric(bound,'threshold','Required value');
  const knobs=add(root,'div');
  const strategy=select(knobs,'strategy','Search');
  const axes=['a','b'].map((key,i)=>{
    const row=add(knobs,'div','study-axis');
    const which=select(row,key,i?'Second parameter':'Parameter');
    const domain=add(row,'p');
    const range=add(row,'div','study-range');
    const min=numeric(range,key+'-min','Low'),max=numeric(range,key+'-max','High');
    const count=numeric(range,key+'-count','Steps');
    Object.assign(count,{min:'2',max:'15',step:'1',value:i?'3':'5'});
    function update() {
      const field=model.fields.get(which.value);
      if (!field) return;
      const {value:v,min:lo,max:hi,choices}=field;
      set(domain,'Current '+fmt(v)+' · '+(choices?'Discrete '+choices.join(', '):'Range '+lo+' to '+hi));
      const d=Math.abs(v)*.2 || Math.min(1,(hi-lo)/4);
      min.step=max.step=field.step||'any';
      min.value=String(choices || field.step?lo:Math.max(lo,Number((v-d).toPrecision(6))));
      max.value=String(choices || field.step?hi:Math.min(hi,Number((v+d).toPrecision(6))));
      count.parentElement.hidden=!!choices;
    }
    which.onchange=update;
    return {row,which,update,read:()=>({id:which.value,min:parseFloat(min.value),max:parseFloat(max.value),count:Number(count.value)})};
  });
  const method=add(knobs,'p','study-help');
  const buttons=add(root,'div','sim-buttons');
  const run=button(buttons,'run','Fit measurements'),stop=button(buttons,'stop','Cancel');
  run.className='btn primary';
  const bar=id(add(root,'progress'),'progress');
  const status=id(add(root,'p','study-message'),'status');
  status.setAttribute('role','status');
  const result=id(add(root,'div'),'result');
  const apply=button(root,'apply','Apply estimate');
  const archive=add(root,'details','study-archive');
  add(archive,'summary','','Last saved report');
  const summary=add(archive,'pre');
  const reload=button(root,'reload','Reload trials');
  add(root,'p','study-help','Local to this circuit. Fitted values remain estimates. Results are exploratory and cannot establish hardware safety.');
  function message(s,error=false) {
    set(status,s);
    status.dataset.error=String(error);
  }
  function clear() {
    winner=null;
    result.replaceChildren();
    apply.hidden=true;
    message('');
  }
  function cancel() {
    job?.runner?.close();
    job=null;
    clear();
    controls();
  }
  function controls() {
    const busy=!!job || !!reading || saving;
    const locked=busy || active;
    measurements?.sync({plan,model,book,active,record,busy,issue});
    run.disabled=!!locked || !book || (!record && mode.value!=='fit');
    save.disabled=!!locked || !record || !book;
    reload.disabled=!!locked;
    stop.hidden=bar.hidden=!job;
    apply.hidden=!winner;
    apply.disabled=!!locked;
    for (const n of root.querySelectorAll('input,textarea,select')) n.disabled=busy;
    for (const n of list.querySelectorAll('button')) n.disabled=!!locked;
  }
  function unit() {
    const q=model.outputs.get(quantity.value);
    const out=model.outputs.get(metric.value);
    set(pointHint,'Value and absolute tolerance in '+(q?.unit||'the selected unit')+'. Set tolerance from repeatability before fitting.');
    target.placeholder=margin.placeholder=out?.unit||'';
    threshold.placeholder=model.outputs.get(constrained.value)?.unit||'';
  }
  function layout() {
    const fitting=mode.value==='fit';
    const fields=[...model.fields.values()].filter(f=>!(fitting && f.designOnly) && (!f.control || !fitting && !plan.program)).map(f=>[f.id,f.label]);
    axes.forEach(({which,update},i)=>{
      const previous=which.value;
      choices(which,fields,fields.some(([id])=>id===previous)?previous:fields[i]?.[0]);
      if (previous!==which.value) update();
    });
    fit.hidden=!fitting;
    objective.hidden=fitting;
    target.parentElement.hidden=mode.value!=='target';
    bound.hidden=!constraint.value;
    choices(strategy,[['single','One parameter'],['pair','Two parameters'],
      ...(!fitting?[['robust','One parameter with uncertainty']]:[])]);
    axes[1].row.hidden=strategy.value==='single';
    set(run,fitting?'Fit measurements':'Compare designs');
    set(method,fitting?'Trials have equal weight. Each error is divided by its tolerance. Check trials stay out of the search.':
      strategy.value==='robust'?'The second parameter varies across its range. Choose the first for the best worst case. Only the first is applied.':
      'Search the grid and compare with current settings. A fall, early stop or exceeded current budget excludes a design.');
    controls();
    unit();
  }
  function renderTrials() {
    list.replaceChildren();
    archive.hidden=!book?.report;
    set(summary,book?.report||'');
    if (!book || box.hidden) return;
    if (!book.trials.length) add(list,'p','','No measurements yet. To explore simulated settings, select a design task above.');
    const now=api.inputs();
    for (const t of book.trials) {
      const row=add(list,'details');
      const linked=S.matches(now,t.snapshot);
      add(row,'summary','',t.name+(t.capture?' · '+t.label:'')+' · '+(t.role==='fit'?'Fit':'Check')+(linked?'':' · Different setup'));
      add(row,'p','',t.label+' · ±'+fmt(t.tolerance)+' '+t.unit+' · '+t.points.length+' samples · '+t.feed+' '+fmt(t.volts)+' V');
      add(row,'p','',t.notes);
      add(row,'p','',new Date(t.saved).toLocaleString()+' · '+t.run.now+' ms · '+t.run.actions.length+' inputs');
      if (!linked) add(row,'p','','Excluded. Restore the original circuit, state, program and mechanical mode to use this trial.');
      const text=add(row,'textarea');
      text.readOnly=true;
      text.setAttribute('aria-label',t.name+' readings');
      text.value=t.points.map(p=>p.join(',')).join('\n');
      if (t.capture) add(row,'p','','Physical run · '+t.capture+'. Its channels are stored and removed together.');
      const remove=add(row,'button','btn',t.capture?'Remove physical run':'Remove trial');
      let confirm=false;
      remove.onclick=async()=>{
        if (!confirm) {confirm=true;set(remove,'Confirm removal');return;}
        await persist(S.remove(book,t),'Removed.');
      };
    }
    controls();
  }
  async function load() {
    if (!plan || (box.hidden && !measurements?.available) || reading || saving || job) return;
    issue='';
    clear();
    const ticket=reading={};
    controls();
    try {
      const next=S.open(await window.vfsReady,design),data=await next.read();
      if (ticket!==reading) return;
      store=next;book=data;
      renderTrials();
    } catch(e) {if (ticket===reading) {issue=e.message;message(issue,true);}}
    finally {if (ticket===reading) {reading=null;controls();}}
  }
  async function persist(next,note) {
    if (!store || saving) return false;
    issue='';
    const instance=store;
    saving=true;
    controls();
    try {
      await instance.save(next);
      if (instance!==store) return false;
      book=next;
      clear();
      renderTrials();
      message(note);
      return true;
    } catch(e) {if (instance===store) {issue=e.message;message(issue,true);}return false;}
    finally {saving=false;controls();}
  }
  reload.onclick=load;
  box.ontoggle=()=>{if (box.open && !book) load();};
  save.onclick=async()=>{
    try {
      const q=model.outputs.get(quantity.value);
      const t={saved:Date.now(),name:name.value.trim(),role:role.value,notes:notes.value.trim(),metric:q.id,
        label:q.label,unit:q.unit,feed:feed.value,volts:parseFloat(volts.value),tolerance:parseFloat(tolerance.value),
        points:S.points(samples.value,record.run.now),...record};
      if (await persist(S.append(book,[t]),'Saved '+t.name+'.')) {
        samples.value=name.value='';
        capture.open=false;
      }
    } catch(e) {message(e.message,true);}
  };
  mode.onchange=strategy.onchange=constraint.onchange=()=>{clear();layout();};
  constrained.onchange=quantity.onchange=unit;
  metric.onchange=()=>{margin.value=target.value='';unit();};
  root.addEventListener('input',()=>{if (!job) clear();},{signal:api.signal});
  stop.onclick=()=>{cancel();message('Cancelled. Settings unchanged.');};
  function configure(p,idValue) {
    cancel();
    plan=p;record=null;active=false;
    set(help,'');
    if (idValue!==design) {
      design=idValue;
      book=store=reading=null;issue='';
      name.value=notes.value=samples.value=volts.value=tolerance.value='';
    }
    model=p.routing?.power && !p.problem && !['matrix','chain'].includes(p.mode)?S.model(p):null;
    box.hidden=!model?.fields.size || !model.outputs.size;
    if (measurements) measurements.available=!!(model?.outputs.size && model.sources.length);
    if (box.hidden) {
      controls();
      if (measurements?.available && !book) load();
      return;
    }
    if (!model.outputs.has(metric.value)) margin.value=target.value='';
    const outputs=[...model.outputs.values()].map(q=>[q.id,q.label+' ('+q.unit+')']);
    for (const pick of [metric,quantity,constrained]) choices(pick,outputs);
    choices(feed,model.sources.map(s=>[s.id,s.label+' · '+s.v+' V']));
    layout();
    axes.forEach(a=>a.update());
    renderTrials();
    if (box.open && !book) load();
  }
  function draw(running,stopped) {
    if (box.hidden && !measurements?.available) return;
    if (active===running && record===stopped && help.textContent) return;
    active=running;
    record=stopped;
    set(help,active?'Stop to keep the timed inputs for this experiment.':record?
      'Stopped at '+record.run.now+' ms · '+record.run.actions.length+' timed inputs. All candidates use this timeline.':
      'Run and stop to add measurements or compare designs. Saved trials can be fitted without another run.');
    controls();
  }

  function plot(parent,t,original,after) {
    const all=[...t.points.map(p=>p[1]),...original,...after];
    const lo=Math.min(...all)-t.tolerance,hi=Math.max(...all)+t.tolerance;
    const start=t.points[0][0],end=t.points.at(-1)[0];
    const x=i=>start===end?150:12+(t.points[i][0]-start)/(end-start)*276;
    const y=v=>9+(hi-v)/(hi-lo)*92;
    const svg=shape(parent,'svg',{viewBox:'0 0 300 110',role:'img','aria-label':'Measured samples and predicted '+t.label});
    for (const [values,color] of [[original,'#acb8cc'],[after,'#53dfcb'],[t.points.map(p=>p[1]),'#ffcb67']]) {
      shape(svg,'polyline',{points:values.map((v,i)=>x(i)+','+y(v)).join(' '),fill:'none',stroke:color,'stroke-width':1.8});
      if (values.length<=45) values.forEach((v,i)=>shape(svg,'circle',{cx:x(i),cy:y(v),r:2.6,fill:color}));
    }
    const caption=add(parent,'div','study-legend');
    for (const s of ['Current','Fitted','Measured']) add(caption,'span','',s);
    add(parent,'p','',start+'–'+end+' ms · '+fmt(lo)+' to '+fmt(hi)+' '+t.unit);
  }
  function report(data,context) {
    const {config:c,best,base,rows,checks,passed,eligible,viable,spans,outcome}=data;
    const fit=c.goal==='fit',notes=[],title=fit?'Measurement fit':'Design comparison';
    const out=outcome?outcome.label+' ('+outcome.unit+')':'Tolerance-normalized error';
    const params=r=>r.params.map(fmt).join(' / ');
    const bound=c.limit && model.outputs.get(c.limit.metric);
    const achieved=r=>{
      if (!r.scenarios) return '—';
      const values=r.scenarios.map(s=>s.constraint);
      const worst=c.limit.kind==='min'?Math.min(...values):Math.max(...values);
      return fmt(worst)+' '+bound.unit;
    };
    const score=r=>r.reason|| (fit?fmt(r.score):fmt(r.value)+(c.robust?' ['+fmt(r.min)+' … '+fmt(r.max)+']':''));
    const lines=[title+' · '+new Date().toISOString(),plan.mode+' · '+context.snapshot.state+' · '+(context.snapshot.program?.path||'Default program'),
      out+' · '+c.goal+(c.goal==='target'?' '+fmt(c.target):'')+(fit?'':' at '+context.run.now+' ms')];
    const note=s=>{notes.push(s);lines.push(s);};
    add(result,'h3','',title);
    c.axes.forEach(({id},i)=>{
      const f=model.fields.get(id);
      const text=f.label+' · '+(c.robust && i===1?'varied only':fmt(base.params[i])+' → '+fmt(best.params[i]));
      add(result,'strong','study-pick',text);
      lines.push(text);
      if (spans[i]) note('Sampled span within fit tolerances · '+f.label+' '+spans[i].map(fmt).join(' to '));
    });
    const change=out+' · '+score(base)+' → '+score(best);
    add(result,'p','',change);
    lines.push(change,eligible+' of '+rows.length+' settings eligible.');
    if (fit) {
      note(!checks?'No independent check. Treat the result as provisional.':passed?
        'All '+checks+' independent checks within tolerance.':'Independent check outside tolerance or unavailable.');
      if (!book.trials.some(t=>t.role==='fit' && DeckExperiment.matches(t.snapshot,context.snapshot)))
        note('The active settings differ from every fit trial. Verify the estimate in this setup.');
      if (!best.pass) note('At least one fitted sample exceeds its tolerance.');
      if (viable>1) note(viable+' settings meet all fit tolerances. The data do not isolate one setting.');
      if (best.results.some(r=>r.over)) note('A simulated supply exceeded its current budget.');
      if (best.results.some(r=>r.partial)) note('Power totals omit unknown loads.');
      for (const [i,r] of best.results.entries()) {
        const t=book.trials.find(t=>t.name===r.name),before=base.results[i];
        const row=add(result,'details');
        row.open=i===0 || !r.pass;
        const text=(r.role==='fit'?'Fit':'Check')+' · '+r.name+' · '+(r.pass?'Within tolerance':'Review');
        add(row,'summary','',text);
        lines.push(text,t.notes);
        if (r.reason) {add(row,'p','',r.reason);lines.push(r.reason);continue;}
        const numbers=r.label+' · RMSE '+fmt(before.rmse)+' → '+fmt(r.rmse)+' '+r.unit+
          ' · Bias '+fmt(r.bias)+' · Max |error| '+fmt(r.max)+' · Limit ±'+fmt(r.tolerance);
        add(row,'p','',numbers);lines.push(numbers,t.feed+' · '+t.volts+' V observed · '+r.voltage+' V nominal');
        if (r.voltage!==t.volts) note(t.name+' supply differs from nominal ('+t.volts+' vs '+r.voltage+' V).');
        if (!before.reason) plot(row,t,before.values,r.values);
        const csv=['ms,measured,current,fitted,error',...t.points.map(([ms,v],j)=>
          [ms,v,before.values?.[j]??'',r.values[j],r.values[j]-v].join(','))].join('\n');
        const table=add(row,'textarea');
        table.readOnly=true;
        table.setAttribute('aria-label',r.name+' residuals');
        table.value=csv;
        lines.push(csv);
      }
    } else {
      if (data.edit) note('Changing the generated simulation program only. Assigned source files remain unchanged.');
      note('Simulation only · '+context.run.now+' ms. No physical accuracy claim.');
      if (best.scenarios.some(s=>s.partial)) note('Unknown loads excluded from power budgets.');
      if (bound) {
        const requirement=bound.label+' '+(c.limit.kind==='min'?'≥ ':'≤ ')+fmt(c.limit.value)+' '+bound.unit;
        const text=requirement+' · '+(c.robust?'Worst case ':'')+achieved(base)+' → '+achieved(best);
        add(result,'p','',text);
        lines.push(text);
      }
      if (c.robust) {
        note('Predicted range '+fmt(best.min)+' to '+fmt(best.max)+' '+outcome.unit+'. Ranked by worst case.');
      }
      if (c.margin) note('Allowing ±'+fmt(c.margin)+' '+outcome.unit+' prediction error per design.');
      if (data.overlap && best!==base) note('Inconclusive difference. The predicted ranges overlap.');
      if (!c.margin) note('No independent prediction error bound provided.');
      if (c.axes.some(a=>a.id.startsWith('load/') || a.id.startsWith('sg90/')))
        note('Changing a load estimate changes the prediction only. Verify consumption independently.');
    }
    if (best===base) note('No improvement over the current settings.');
    else if (data.edge) note('Best sampled setting at a search boundary.');
    if (eligible<rows.length) note((rows.length-eligible)+' settings excluded. See the candidate list.');
    for (const text of notes) add(result,'p','study-note',text);
    const table=add(result,'details');
    add(table,'summary','','All candidates · '+rows.length);
    lines.push('Parameters · '+out+(bound?' · '+bound.label+' ('+bound.unit+')':''));
    if (c.robust || bound) lines.push('  Scenario · '+[c.robust?model.fields.get(c.axes[1].id).label:'',out,bound?.label].filter(Boolean).join(' · '));
    for (const r of rows) {
      const row=add(table,'div','sim-line');
      add(row,'span','',params(r)+(r===best?' ✓':''));
      add(row,'strong','',score(r)+(bound && r.scenarios?' · '+achieved(r):''));
      lines.push(params(r)+' · '+score(r));
      for (const s of r.scenarios||[]) if (c.robust || c.limit)
        lines.push('  '+[s.y,s.value,s.constraint,s.blocked].filter(k=>k!=null).join(' · '));
    }
    return lines.join('\n');
  }
  function config() {
    return {goal:mode.value,axes:axes.filter(a=>!a.row.hidden).map(a=>a.read()),
      robust:mode.value!=='fit' && strategy.value==='robust',metric:metric.value,
      margin:mode.value==='fit' || !margin.value?0:Number(margin.value),
      target:mode.value==='target'?parseFloat(target.value):null,
      limit:mode.value!=='fit' && constraint.value?{kind:constraint.value,metric:constrained.value,value:parseFloat(threshold.value)}:null};
  }
  run.onclick=async()=>{
    if (job || active || !book) return;
    clear();
    const current=job={};
    const cfg=config();
    controls();
    bar.value=0;
    message('Checking program and trials…');
    try {
      const program=await api.program();
      if (job!==current) return;
      const reference={...plan,program};
      const context=record||{snapshot:DeckExperiment.capture(reference),run:null};
      const runner=current.runner=S.runner(reference);
      const data=await S.search(reference,context,book.trials,cfg,runner.evaluate,(n,total)=>{
        bar.max=total;bar.value=n-1;
        message('Simulating '+n+' / '+total+'…');
      });
      if (job!==current) return;
      const output=report(data,context);
      const experiment={...context,config:cfg,selection:data.best.params};
      // Keep the entire reference experiment for inspection in the VFS.
      // An archived result can never be applied without rerunning the search.
      const next={...book,report:output,experiment};
      await store.save(next);
      if (job!==current) return;
      book=next;
      archive.hidden=false;
      set(summary,output);
      if (data.best!==data.base) winner={cfg,params:data.best.params,snapshot:context.snapshot};
      set(apply,record?'Apply estimate & replay':'Apply estimate');
      message('Finished · '+data.eligible+' eligible settings. Saved locally.');
    } catch(e) {if (job===current) message(e.message,true);}
    finally {
      current.runner?.close();
      if (job===current) {job=null;controls();}
    }
  };
  apply.onclick=async()=>{
    const pick=winner;
    if (!pick || active || job) return;
    try {
      const program=await api.program();
      if (winner!==pick || active || !DeckExperiment.matches(pick.snapshot,DeckExperiment.capture({...plan,program})))
        throw Error('Setup changed. Compare again.');
      const axes=pick.cfg.robust?pick.cfg.axes.slice(0,1):pick.cfg.axes;
      const settings=S.apply(api.settings(),plan,axes,pick.params);
      const test=DeckExperiment.variant(pick.snapshot,program,settings,axes.some(a=>model.fields.get(a.id).control));
      const replay=record && DeckExperiment.finish(DeckExperiment.capture(test),record.run);
      if (!api.change(settings)) throw Error('Could not update this circuit.');
      if (replay) await api.replay(replay);
      message('Applied to this circuit. Undo restores the previous settings.');
    } catch(e) {message(e.message,true);}
  };
  // One VFS revision and one calibration book across both workbench tabs.
  measurements?.bind({
    program:api.program,reload:load,
    async save(source,trials,expected) {
      if (!book || book!==expected || active || job || saving || reading) throw Error('Calibration changed. Review the run again.');
      const next=source?S.append(book,trials,source):S.remove(book,trials[0]);
      if (!await persist(next,source?'Saved '+source.name+'.':'Physical run removed.'))
        throw Error(issue || 'Measurement was not saved. Reload the trials.');
    }
  });
  return {configure,draw,cancel,refresh(){if (!box.hidden) {layout();renderTrials();}}};
}

// Both population studies persist only an input recipe and reference, never
// an executable worker or a patch. A late read cannot cross design IDs.
function DeckStudyArchive(ui,engine,name,controls,report,message) {
  let design,store,saved,pending;
  function draw(busy) {
    const locked=busy || !!pending;
    ui('restore').hidden=!saved;
    ui('restore').disabled=ui('reload').disabled=locked;
    ui('save').hidden=ui('export').hidden=!report();
    ui('save').disabled=locked || !store;
    const label=(saved?'Replace saved ':'Save ')+name;
    if (ui('save').textContent!==label) ui('save').textContent=label;
  }
  async function file(write=false) {
    if (pending || !design) return;
    const ticket=pending={},id=design;
    controls();
    try {
      if (write) {
        const {config,reference}=report();
        const data={version:1,id,config,record:reference};
        await store.save(data);
        if (ticket!==pending) return;
        saved=data;
      } else {
        const current=engine.open(await window.vfsReady,id);
        const data=await current.read();
        if (ticket!==pending) return;
        store=current;saved=data;
      }
      const count=saved?.config.axes.length;
      ui('file').textContent=saved?'Saved locally · '+count+(count===1?' input · ':' inputs · ')+saved.record.run.now+
        ' ms. Run saved '+name+' restores the setup and timeline.':'No saved '+name+' for this design.';
    } catch (error) {
      if (ticket!==pending) return;
      ui('file').textContent=error.message;
      store=saved=null;
    } finally {if (ticket===pending) {pending=null;controls();}}
  }
  function configure(id,hidden) {
    if (design!==id) {
      design=id;pending=store=saved=null;
      ui('file').textContent='';
    }
    if (!hidden && !store && !pending) file();
  }
  ui('reload').onclick=()=>file();
  ui('save').onclick=()=>file(true);
  ui('export').onclick=async()=>{
    try {
      const {data,config,registry,filename}=report();
      const rows=engine.exportRows(data,config,registry);
      if (typeof DeckLab==='undefined') await DeckResources.scripts(['lib/laboratory.js']);
      DeckResources.download(filename,new Blob([DeckLab.csv(rows)],{type:'text/csv;charset=utf-8'}));
    } catch (e) {message(e.message,true);}
  };
  return {draw,configure,get saved(){return saved;},get id(){return design;}};
}
