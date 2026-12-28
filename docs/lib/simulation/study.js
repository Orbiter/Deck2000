'use strict';

// Parameter setters are rebuilt from the live component definitions. Neither
// object paths nor code from a measurement file are sent to the worker.
const DeckStudy=(()=>{
  const same=(a,b)=>DeckExperiment.same(a,b);
  const number=n=>Number.isFinite(n) && Math.abs(n)<=1e12;
  function check(ok,msg) {if (!ok) throw Error(msg);}
  function massLabel(side,i) {
    if (side==='robot' && !i) return 'Torso & deck';
    const prefix=side!=='robot'?'':i<=7?'L · ':'R · ';
    const labels={upperDrive:'Upper crank',upperRod:'Upper rod',lowerDrive:'Lower crank',lowerRod:'Lower rod',
      carrier:'Knee & motor',fork:'Fork & motor',foot:'Foot & horn'};
    const group=DeckLegFixtures.left.groups[side==='robot'?(i-1)%7+1:i+1];
    return prefix+labels[group.id];
  }
  function model(p) {
    const r=p.routing,options=p.options,fields=new Map(),outputs=p.channels.outputs;
    function parameter(id,label,value,[min,max],set,choices) {
      fields.set(id,{id,label,value,min,max,set,choices});
    }
    function group(prefix,label,types,data,edit,omit=[]) {
      for (const [k,[name,min,max]] of Object.entries(types)) {
        if (omit.includes(k) || !Number.isFinite(data[k])) continue;
        const limits=k==='gain'?data[k]<0?[-20,-5]:[5,20]:[min,max];
        parameter(prefix+k,label+name,data[k],limits,(o,v)=>{edit(o)[k]=v;});
      }
    }
    if (r.control && !p.program) for (const [k,[label,min,max,,step]] of Object.entries(r.control.fields)) {
      const id='program/'+k;
      parameter(id,'Program · '+label,r.control.values[k],[min,max],(o,v)=>{
        o.tuning??={...r.control.values};
        o.tuning[k]=v;
      });
      Object.assign(fields.get(id),{step,control:true});
    }
    const mobile=r.mobile;
    if (mobile?.enabled) {
      const kind=mobile.kind;
      group(kind+'/',kind.toUpperCase()+' · ',DeckMobileFields(kind),mobile,o=>o.mobile);
    }
    if (r.leg) {
      const leg=r.leg,robot=leg.side==='robot',cfg=robot?DeckRobotSettings:DeckLegSettings;
      if (!leg.playback) {
        parameter('scale','DUO · gait scale',options.scale,[0,1],(o,v)=>{o.scale=v;},[0,.25,.5,.75,1]);
        fields.get('scale').designOnly=true;
      }
      leg.grams.forEach((mass,i)=>{
        const limits=robot?cfg.massBounds(i):cfg.massBounds(leg.side,i);
        parameter('mass/'+i,'DUO · '+massLabel(leg.side,i)+' (g)',mass,limits,(o,v)=>{o.leg.grams[i]=v;});
      });
      group('leg/','DUO · ',cfg.fields,leg,o=>o.leg,['pushMs','pushN','gravity']);
      r.fixture.motors.forEach((id,i)=>{
        parameter(id+'/zero',id+' · neutral (µs)',leg.centers[i],[1300,1700],(o,v)=>{o.leg.centers[i]=v;});
        parameter(id+'/gain',id+' · gain (µs/°)',leg.gains[i],leg.gains[i]<0?[-20,-5]:[5,20],(o,v)=>{o.leg.gains[i]=v;});
      });
    }
    (r.drives||[]).forEach((drive,i)=>{
      const {id}=drive;
      group(id+'/',id+' · ',DeckServoSettings.fields,drive,o=>o.drives[i],
        drive.stallMa?['minDeg','maxDeg']:['idleMa','freeMa','stallMa','minDeg','maxDeg']);
    });
    if (r.dc) {
      if (r.dc.rover) {
        group('chassis/','Chassis · ',DeckDCSettings.geometry,r.dc.cfg,o=>o.drivetrain);
      }
      r.dc.cfg.motors.forEach((m,i)=>{
        group(m.key+'/',m.key+' · ',DeckDCSettings.fields,m,o=>o.drivetrain.motors[i],m.side==='bench'?['diameter']:[]);
      });
    }
    const {sources,loads}=r.power;
    sources.forEach(s=>{
      const prefix='feed/'+s.id+'/';
      if (outputs.has(prefix+'volts')) {
        parameter(prefix+'resistanceOhm',s.label+' · series resistance (Ω)',s.resistanceOhm??0,
          [0,DeckPowerSettings.sourceFields.resistanceOhm[1]],(o,v)=>{
            o.power.sources.find(row=>row.id===s.id).resistanceOhm=v;
          });
      }
    });
    if (loads.some(l=>l.kind==='servo' && l.baseMa!=null && l.origin!=='Servo settings')) {
      const base=options.power?.servo||DeckPowerSettings.servo;
      group('sg90/','SG90 group · ',DeckServoSettings.fields,base,o=>((o.power??={}).servo??={...base}));
    }
    for (const l of loads) if (l.editable && !l.off && l.baseMa!=null) {
      const {id,baseMa,fullMa}=l;
      for (const k of ['baseMa','fullMa']) if (l[k]!=null) {
        const name=k==='baseMa'?'idle':'active';
        parameter('load/'+id+'/'+k,id+' · '+name+' (mA)',l[k],[0,1e6],(o,v)=>{
          if (v===l[k]) return;
          const list=((o.power??={}).loads??=[]);
          let ref=list.find(x=>x.id===id);
          if (!ref) list.push(ref={id,baseMa,...(fullMa!=null?{fullMa}:{})});
          ref[k]=v;
          ref.measured=false; // A fitted coefficient is always an estimate.
        });
      }
    }
    return {fields,outputs,sources};
  }

  function points(text,end) {
    const rows=text.trim().split(/\r?\n/);
    if (/^(?:time_)?ms[,\t ]+value$/i.test(rows[0])) rows.shift();
    const data=rows.map(s=>{
      const pair=s.trim().split(/\s*,\s*|\s+/);
      check(pair.length===2 && pair.every(v=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v)),
        'Use one time in milliseconds and one value per line, separated by a comma.');
      return pair.map(Number);
    });
    validatePoints(data,end);
    return data;
  }
  function validatePoints(data,end) {
    check(Array.isArray(data) && data.every(p=>Array.isArray(p) && p.length===2 && number(p[1])) &&
      DeckObservationTimes(data.map(p=>p[0]),end),
      'Use 1–500 finite samples with increasing whole milliseconds from 0 to '+end+'.');
  }
  function trial(t,id) {
    const text=(s,n)=>typeof s==='string' && !!s.trim() && s.length<=n;
    check(t && text(t.name,64) && text(t.notes,500) && text(t.metric,200) && text(t.label,300) &&
      text(t.unit,20) && text(t.feed,160) && number(t.volts) && t.volts>0 && number(t.tolerance) && t.tolerance>0 &&
      ['fit','check'].includes(t.role) && Number.isFinite(t.saved) && t.run?.now>0 && t.run.now<=60000 &&
      t.snapshot && !t.snapshot.fault,
      'Give the trial a name, conditions, measured voltage and positive error tolerance. Use a fault-free run up to 60 s.');
    DeckExperiment.validate(t,id);
    validatePoints(t.points,t.run.now);
    return t;
  }
  const matches=(a,b)=>DeckExperiment.compatible(a,b);
  function validate(book,id) {
    check(book?.version===1 && book.id===id && Array.isArray(book.trials) && book.trials.length<=16,
      'Use up to 16 trials per circuit.');
    const names=new Set();
    for (const t of book.trials) {
      trial(t,id);
      check(!names.has(t.name),'Choose a different trial name.');
      names.add(t.name);
    }
    DeckMeasurements.verify(book);
    check(!book.report || typeof book.report==='string' && book.report.length<=1000000,'Invalid study report.');
    return book;
  }
  // The entire acquisition changes in one revision. Never split channels
  // from one physical run between training and independent validation.
  function append(book,items,capture) {
    for (const t of items) {
      trial(t,book.id);
      if (book.trials.some(x=>x.metric===t.metric && x.role!==t.role && same(x.points,t.points) &&
          same(x.run,t.run) && DeckExperiment.matches(x.snapshot,t.snapshot)))
        throw Error('Use an independent observation for the check trial.');
    }
    const next={...book,trials:book.trials.concat(items),report:null,experiment:null};
    if (capture) {
      const previous=book.captures||[];
      check(!previous.some(c=>c.name===capture.name),'Choose a different measurement name.');
      check(!previous.some(c=>c.role!==capture.role && same(DeckMeasurements.parse(c.text).rows,
        DeckMeasurements.parse(capture.text).rows)),'Keep every channel of one recording in the same role.');
      next.captures=previous.concat(capture);
    }
    return validate(next,book.id);
  }
  function remove(book,t) {
    const keep=x=>t.capture===undefined?x!==t:x.capture!==t.capture;
    return {...book,trials:book.trials.filter(keep),report:null,experiment:null,
      captures:(book.captures||[]).filter(c=>c.name!==t.capture)};
  }
  // Optimistic writes use the same VFS contract as project.json. No changes
  // to trials, reports or working settings on a conflicting write.
  function open(vfs,id) {
    return DeckFiles.simulation(vfs,id,'calibration',{
      empty:()=>({version:1,id,trials:[]}),validate:book=>validate(book,id),
      unavailable:'Reload the calibration file first.',
      changed:'Calibration changed in another tab. Reload the trials before continuing.'
    });
  }

  // Search only explicit numeric controls. The normal planner checks the
  // resulting combination (motor stability, ratings, wiring, geometry...).
  function vary(p,axes,values) {
    const {fields}=model(p),o=structuredClone(p.options);
    axes.forEach(({id},i)=>{
      const f=fields.get(id),v=values[i];
      check(f && number(v) && v>=f.min && v<=f.max && (!f.choices || f.choices.includes(v)),
        'Invalid setting for '+id+'.');
      f.set(o,v);
    });
    return o;
  }
  function apply(settings,p,axes,values) {
    const next=structuredClone(settings||{}),o=vary(p,axes,values);
    for (const k of ['mobile','drivetrain','power','tuning']) if (!same(o[k],p.options[k])) next[k]=o[k];
    if (!same(o.drives,p.options.drives)) {
      const changed=o.drives.filter((d,i)=>!same(d,p.options.drives[i]));
      next.drives=(next.drives||[]).filter(d=>!changed.some(c=>c.id===d.id)).concat(changed);
    }
    if (DeckCapabilities.isDuo(p.mode)) {
      delete next.leg;delete next.cycles;delete next.scale;
      next.duo={...next.duo,cycles:o.cycles,scale:o.scale,...(o.leg?{leg:o.leg}:{})};
    }
    return next;
  }
  function range(field,axis) {
    const {min,max,count}=axis;
    check(field && number(min) && number(max) && min<max && min>=field.min && max<=field.max,
      'Use increasing bounds inside the parameter range.');
    if (field.choices) {
      const steps=field.choices.filter(x=>x>=min && x<=max);
      check(steps.length>=2,'Include at least two gait scales.');
      return steps;
    }
    check(Number.isInteger(count) && count>=2 && count<=15,'Choose 2–15 values per parameter.');
    const grid=Array.from({length:count},(_,i)=>i===0?min:i===count-1?max:min+(max-min)*i/(count-1));
    if (!field.step) return grid;
    check(min%field.step===0 && max%field.step===0,'Use multiples of '+field.step+' for this program setting.');
    return [...new Set(grid.map(n=>Math.round(n/field.step)*field.step))];
  }
  function residuals(t,values) {
    check(values.length===t.points.length && values.every(number),'Missing prediction.');
    const errors=t.points.map(([,y],i)=>values[i]-y);
    const rmse=Math.sqrt(errors.reduce((sum,e)=>sum+e*e,0)/errors.length);
    const max=Math.max(...errors.map(Math.abs));
    return {name:t.name,label:t.label,unit:t.unit,role:t.role,values,rmse,max,pass:max<=t.tolerance,
      bias:errors.reduce((a,b)=>a+b)/errors.length,tolerance:t.tolerance};
  }
  function readout(p,key) {
    const out=p.channels.outputs.get(key);
    check(out,'Unavailable or incomplete reading. Check the sensor or load references.');
    return out;
  }
  // Evaluate the physical sample times in one worker pass, including
  // timed inputs between display frames. Missing samples are never zero.
  async function compare(p,trials,evaluate) {
    const current=DeckExperiment.capture(p),first=trials[0];
    check(first && matches(first.snapshot,current),'Restore the matching circuit, state, program and mechanical mode first.');
    const times=[...new Set(trials.flatMap(t=>t.points.map(([ms])=>ms)))].sort((a,b)=>a-b);
    const ids=trials.map(t=>{
      trial(t,current.circuit.id);
      check(DeckExperiment.matches(first.snapshot,t.snapshot) && same(first.run,t.run) &&
        t.unit===readout(p,t.metric).unit && p.routing.power.sources.some(f=>f.id===t.feed),
        'Measurement channels, supply or run changed.');
      return t.metric;
    });
    const {series,over,partial}=await evaluate(p,first.run,{times,ids});
    const index=new Map(times.map((ms,i)=>[ms,i]));
    return {over,partial,original:DeckExperiment.matches(first.snapshot,current),
      results:trials.map((t,i)=>{
        const column=series[i];
        check(column?.id===t.metric && column.unit===t.unit && column.values.length===times.length,
          'Wrong simulated output for '+t.label+'.');
        const values=t.points.map(([ms])=>column.values[index.get(ms)]);
        check(values.every(number),'Missing reading for '+t.label+'. Check the channel and measurement times.');
        return residuals(t,values);
      })};
  }
  // One replay at a time. An optional second axis either participates in
  // the search or represents an uncertainty range around a design.
  async function search(p,current,trials,config,evaluate,progress=()=>{}) {
    const {axes,goal,target,metric,robust,limit}=config;
    const fit=goal==='fit',{fields}=model(p);
    check(['fit','min','max','target'].includes(goal) && (goal!=='target' || number(target)),'Enter a numeric target.');
    check(axes.length===1 || axes.length===2 && axes[0].id!==axes[1].id,'Choose one or two distinct parameters.');
    check(!robust || !fit && axes.length===2,'Choose a second parameter for uncertainty.');
    check(!limit || !fit && ['min','max'].includes(limit.kind) && number(limit.value),'Check the constraint.');
    check(!current.snapshot.fault,'Clear the simulated fault first.');
    check(DeckExperiment.matches(current.snapshot,DeckExperiment.capture(p)),'Setup changed. Compare again.');
    if (current.run) DeckExperiment.validate(current,current.snapshot.circuit.id);
    const edit=axes.some(a=>fields.get(a.id)?.control);
    check(!edit || !fit && !p.program,'Program controls are available for generated design experiments only.');
    check(!fit || !axes.some(a=>fields.get(a.id)?.designOnly),'Use gait settings for design comparisons only.');
    const margin=config.margin??0;
    check(number(margin) && margin>=0,'Use a nonnegative prediction error bound.');
    const grid=axes.map(a=>range(fields.get(a.id),a));
    const baseline=axes.map(a=>fields.get(a.id).value);
    const xgrid=grid[0],ygrid=grid[1]||[null];
    if (robust && !ygrid.includes(baseline[1])) ygrid.push(baseline[1]);
    const training=[],holdout=[];
    let outcome;
    if (fit) {
      const captures=new Map();
      for (const t of trials) {
        trial(t,current.snapshot.circuit.id);
        if (!matches(current.snapshot,t.snapshot)) continue;
        // Legacy single-channel trials keep their own timeline. All
        // channels from the same instrument log share one sequence of
        // solver steps, even when individual samples are missing.
        const key=t.capture??t;
        if (!captures.has(key)) {
          const item={trials:[],original:DeckExperiment.rebuild(t.snapshot,p.program)};
          captures.set(key,item);
          (t.role==='fit'?training:holdout).push(item);
        }
        const item=captures.get(key),first=item.trials[0];
        check(!first || first.role===t.role && first.feed===t.feed,'Use one role and supply per physical run.');
        const output=readout(item.original,t.metric);
        check(item.original.routing.power.sources.some(s=>s.id===t.feed) && output.unit===t.unit,
          'Changed unit or supply on '+t.name+'.');
        item.trials.push(t);
      }
      check(training.length,'Save a matching fit trial first.');
    } else {
      check(current.run?.now>0 && current.run.now<=60000,'Stop a run of up to 60 seconds first.');
      outcome=readout(p,metric);
      if (limit) readout(p,limit.metric);
    }
    const candidates=[baseline];
    for (const x of xgrid) for (const y of robust?[baseline[1]]:ygrid) {
      const pair=y===null?[x]:[x,y];
      if (!same(pair,baseline)) candidates.push(pair);
    }
    const total=candidates.length*(fit?training.length:robust?ygrid.length:1)+2*holdout.length;
    check(total<=160,'Reduce the search to at most 160 simulation runs.');
    let n=0;
    function candidate(original,test,params) {
      progress(++n,total);
      return DeckExperiment.variant(test.snapshot,p.program,vary(original,axes,params),edit);
    }
    async function design(params) {
      const next=candidate(p,current,params);
      const key=metric,times=[current.run.now],out=readout(next,key);
      const ids=[key];
      if (limit && limit.metric!==key) ids.push(readout(next,limit.metric).id);
      const {series,over,partial}=await evaluate(next,current.run,{times,ids});
      const primary=series[0];
      check(primary?.id===key && primary.unit===out.unit && primary.values.length===times.length &&
        primary.values.every(number),'Missing reading for '+out.label+'.');
      const constraint=limit?series.at(-1).values.at(-1):undefined;
      if (limit) check(series.at(-1).id===limit.metric && number(constraint),'Missing constraint reading.');
      return {values:primary.values,constraint,over,partial};
    }
    async function fitRun({trials,original},params) {
      const t=trials[0],next=candidate(original,t,params);
      const {results,over,partial}=await compare(next,trials,evaluate);
      const voltage=original.routing.power.sources.find(s=>s.id===t.feed).v;
      return results.map(r=>({...r,voltage,over,partial}));
    }
    const loss=v=>goal==='min'?v:goal==='max'?-v:Math.abs(v-target);
    async function assess(params) {
      if (fit) {
        const results=[];
        for (const input of training) results.push(...await fitRun(input,params));
        const score=Math.sqrt(results.reduce((sum,r)=>sum+(r.rmse/r.tolerance)**2,0)/results.length);
        return {params,score,results,pass:results.every(r=>r.pass)};
      }
      const scenarios=[];
      for (const y of robust?ygrid:[null]) {
        const s=await design(y===null?params:[params[0],y]);
        const blocked=s.over?'Over current budget':limit &&
          (!number(s.constraint) || (limit.kind==='min'?s.constraint<limit.value:s.constraint>limit.value))?'Outside constraint':'';
        scenarios.push({y,value:s.values[0],partial:s.partial,constraint:s.constraint,blocked});
      }
      const values=scenarios.map(s=>s.value);
      const nominal=scenarios.find(s=>s.y==null || s.y===baseline[1]);
      return {params,scenarios,score:Math.max(...values.map(loss)),min:Math.min(...values),max:Math.max(...values),
        value:nominal.value,reason:scenarios.find(s=>s.blocked)?.blocked};
    }
    const rows=[];
    let best;
    for (const params of candidates) {
      let row;
      try {row=await assess(params);}
      catch(e) {
        if (e.name==='AbortError' || e.fatal) throw e;
        row={params,reason:e.message};
      }
      rows.push(row);
      if (!row.reason && number(row.score) && (!best || row.score<best.score-1e-10)) best=row;
    }
    const base=rows[0];
    if (!best) {
      const reasons=[...new Set(rows.map(r=>r.reason).filter(Boolean))];
      throw Error('No usable candidates. '+(reasons.slice(0,3).join(' · ') || 'Check readings and bounds.'));
    }
    check(!fit || !base.reason,'Baseline unavailable. '+base.reason);
    // Hold-out values are used only after the winning coefficients freeze.
    if (fit) for (const item of holdout) {
      for (const row of new Set([base,best])) {
        try {row.results.push(...await fitRun(item,row.params));}
        catch(e) {
          if (e.name==='AbortError' || e.fatal) throw e;
          for (const t of item.trials) row.results.push({name:t.name,role:'check',reason:e.message,pass:false});
        }
      }
    }
    const eligible=rows.filter(r=>!r.reason);
    const viable=fit?eligible.filter(r=>r.pass):[];
    const spans=axes.map((_,i)=>viable.length?[Math.min(...viable.map(r=>r.params[i])),Math.max(...viable.map(r=>r.params[i]))]:null);
    // A validated absolute prediction error can act in opposite directions
    // on two designs. For a target, compare distances from that target.
    const overlap=!fit && (robust || margin>0) && !base.reason &&
      Math.min(...base.scenarios.map(s=>loss(s.value)))-best.score<=2*margin;
    const edge=grid.some((g,i)=>!(i===1 && robust) && (best.params[i]===g[0] || best.params[i]===g.at(-1)));
    const held=best.results?.filter(r=>r.role==='check')||[];
    return {config,base,best,rows,spans,outcome,overlap,edge,edit,checks:held.length,
      passed:held.length>0 && held.every(r=>r.pass),viable:viable.length,eligible:eligible.length};
  }

  function runner(plan) {
    const pool=DeckExperiment.workers(plan);
    return {evaluate:(p,run,measure)=>pool.observe(p,{...measure,run}),close:pool.close};
  }
  return {model,massLabel,points,trial,matches,open,append,remove,compare,apply,vary,search,runner,residuals};
})();
