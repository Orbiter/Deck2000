'use strict';

// Only declared design variables can change a candidate. Calibration inputs,
// sensor biases, current estimates and safety limits stay out of the search.
const DeckOptimization=(()=>{
  const E=DeckExperiment,S=DeckStudy,U=DeckTolerance;
  const number=v=>Number.isFinite(v) && Math.abs(v)<=1e12;
  const integer=(n,min,max)=>Number.isInteger(n) && n>=min && n<=max;
  function check(condition,message) {if (!condition) throw Error(message);}
  function model(p) {
    const tolerance=U.model(p),{outputs}=tolerance,fields=new Map();
    if (p.problem || !p.routing.power || DeckCapabilities.firmware(p.mode)?.matrix) return {fields,outputs};
    const r=p.routing,allow=new Set(['pip/rate','pip/preload','chassis/track','chassis/length','chassis/offset']);
    if (r.leg?.payloadG) allow.add('leg/offsetMm');
    for (const motor of r.dc?.cfg.motors||[]) allow.add(motor.key+'/diameter');
    for (const drive of r.drives||[]) {
      allow.add(drive.id+'/centerUs');
      if (drive.payloadG) allow.add(drive.id+'/armMm');
    }
    for (const f of S.model(p).fields.values())
      if (f.control || f.designOnly || allow.has(f.id)) fields.set(f.id,f);
    // Keep signal conditioners, bus pull-ups and device protection networks
    // out of automatic part selection. Only simple passive test circuits.
    const passive=p.base.parts.every(b=>['resistor','capacitor','polarized-capacitor','usb'].includes(b.definition) ||
      b.id===p.controller || DeckBoard.isBoard(DeckCircuitCatalog,b));
    if (passive) for (const f of tolerance.fields.values()) if (f.branch) fields.set(f.id,f);
    return {fields,outputs,tolerance};
  }
  function domain(f) {
    const step=f.step||0;
    const width=Math.abs(f.value)*.5 || (f.max-f.min)/4;
    const whole=f.choices || step;
    return {id:f.id,low:whole?f.min:Math.max(f.min,+(f.value-width).toPrecision(12)),
      high:whole?f.max:Math.min(f.max,+(f.value+width).toPrecision(12)),step};
  }
  const aligned=(v,step)=>Math.abs(v/step-Math.round(v/step))<1e-7;
  function scenarios(cfg) {
    if (!cfg.robust) return null;
    const {axes,method,count,seed}=cfg.robust;
    return {version:1,method,count,seed,axes,metric:cfg.goals[0].id,measure:'end',low:null,high:null,error:null};
  }
  function validate(cfg,m) {
    check(cfg?.version===1 && integer(cfg.seed,0,4294967295) && integer(cfg.budget,4,128),
      'Use a whole budget of 4–128 designs and a seed from 0 to 4294967295.');
    check(Array.isArray(cfg.axes) && integer(cfg.axes.length,1,6),'Select 1–6 design variables.');
    const seen=new Set();
    for (const a of cfg.axes) {
      check(typeof a?.id==='string' && a.id.length<=256 && !seen.has(a.id) && number(a.low) && number(a.high) &&
        a.low<a.high && number(a.step) && a.step>=0,'Use unique variables and increasing bounds.');
      seen.add(a.id);
      if (a.step) check(aligned(a.high-a.low,a.step) && integer(Math.round((a.high-a.low)/a.step),1,1e9),
        'The range must contain a whole number of steps.');
      if (!m) continue;
      const f=m.fields.get(a.id);
      check(f,'An optimization variable is no longer available. Check the program and circuit.');
      check(a.low>=f.min && a.high<=f.max,f.label+' must stay between '+f.min+' and '+f.max+'.');
      if (f.choices) check(!a.step && f.choices.filter(v=>v>=a.low && v<=a.high).length>=2,'Include at least two gait scales.');
      if (f.step) check(a.step>=f.step && a.low%f.step===0 && a.step%f.step===0 && a.high%f.step===0,
        f.label+' requires multiples of '+f.step+'.');
    }
    check(Array.isArray(cfg.goals) && integer(cfg.goals.length,1,2) && Array.isArray(cfg.limits) && cfg.limits.length<=4,
      'Select one or two goals and up to four constraints.');
    for (const q of [...cfg.goals,...cfg.limits]) {
      check(typeof q?.id==='string' && q.id.length<=256 && (!m || m.outputs.has(q.id)) &&
        ['end','max','min'].includes(q.measure),'Choose an available channel and measurement.');
      check(q.error===null || number(q.error) && q.error>=0,'Use a nonnegative absolute error bound.');
    }
    for (const g of cfg.goals) {
      check(['min','max','target'].includes(g.kind) && (g.kind!=='target'||number(g.target)) &&
        number(g.scale) && g.scale>=1e-12,'Check the goal, target and positive score scale.');
    }
    for (const l of cfg.limits)
      check((number(l.low)||l.low===null) && (number(l.high)||l.high===null) &&
        (l.low!==null || l.high!==null) && (l.low===null || l.high===null || l.low<=l.high),
        'Enter at least one limit and check their order.');
    if (cfg.robust!==null) {
      const c=scenarios(cfg);
      U.validate(c,m?.tolerance);
      const n=c.method==='sample'?c.count:2**new Set(c.axes.map(a=>a.lot||'@'+a.id)).size;
      check((n+1)*cfg.budget<=512,'Maximum 512 replays. Reduce the design budget or tolerance builds.');
    }
  }

  // A finite lattice is searched exhaustively whenever it fits the budget.
  // Continuous searches combine a space-filling start with pattern moves
  // around the best feasible design or the least constraint violation.
  function dimension(a,f) {
    const {low,high,step}=a,span=high-low;
    const values=f.choices?.filter(v=>v>=low && v<=high);
    const n=values?.length??(step?Math.round(span/step)+1:Infinity);
    const at=i=>values?values[i]:i===n-1?high:i===0?low:+(low+i*step).toPrecision(14);
    function project(v) {
      if (values) return values.reduce((x,y)=>Math.abs(y-v)<Math.abs(x-v)?y:x);
      if (v<=low || v>=high) return v<=low?low:high;
      return step?at(Math.round((v-low)/step)):Math.min(high,Math.max(low,+v.toPrecision(14)));
    }
    return {n,at,span,low,high,project,step:values?values[1]-values[0]:step,
      accepts:v=>v>=low && v<=high && (!values || values.includes(v)) && (!step || aligned(v-low,step))};
  }
  function quality(r) {return r.reason?(Number.isFinite(r.violation)?1:2):0;}
  function order(a,b) {
    return quality(a)-quality(b) || a.violation-b.violation || a.score-b.score || a.index-b.index;
  }
  async function explore(m,cfg,assess) {
    const fields=cfg.axes.map(a=>m.fields.get(a.id));
    const dims=cfg.axes.map((a,i)=>dimension(a,fields[i]));
    const original=fields.map(f=>f.value);
    const included=dims.every((d,i)=>d.accepts(original[i]));
    const total=dims.reduce((s,d)=>s*d.n,1)+(included?0:1);
    const exhaustive=total<=cfg.budget,maximum=Math.min(total,cfg.budget);
    const rows=[],seen=new Set();
    let leader;
    async function visit(params,stage) {
      if (rows.length>=maximum) return;
      const baseline=!rows.length;
      const values=baseline?params:dims.map((d,i)=>d.project(params[i]));
      const key=values.join(',');
      if (seen.has(key)) return;
      seen.add(key);
      const index=rows.length;
      const result=await assess(values,index,maximum);
      const row={...result,values,index,stage,inBounds:!baseline||included};
      rows.push(row);
      if (row.inBounds && (!leader || order(row,leader)<0)) leader=row;
    }
    await visit(original,'Reference');
    if (exhaustive) {
      for (let k=0;k<total-(included?0:1);k++) {
        let j=k;
        await visit(dims.map(d=>{const i=j%d.n;j=Math.floor(j/d.n);return d.at(i); }),'Grid');
      }
    } else {
      const mid=dims.map(d=>d.low+d.span/2);
      await visit(mid,'Center');
      const columns=U.strata(cfg.axes.map(a=>a.id),Math.max(2,Math.floor(maximum*.35)),cfg.seed);
      const draws=[...columns.values()];
      if (dims.length===1 || 4*2**dims.length<=maximum) {
        for (let k=0;k<2**dims.length;k++)
          await visit(dims.map((d,i)=>(k>>i)&1?d.high:d.low),'Boundary');
      }
      for (let j=0;j<draws[0].length && rows.length<maximum;j++)
        await visit(dims.map((d,i)=>d.low+draws[i][j]*d.span),'Sample');
      let radius=.25;
      while (rows.length<maximum && radius>1e-8) {
        const before=leader;
        for (const [i,d] of dims.entries()) {
          for (const sign of [-1,1]) {
            const values=before.values.slice();
            values[i]+=sign*Math.max(radius*d.span,d.step);
            await visit(values,'Refine');
          }
        }
        if (before===leader) radius/=2;
      }
      // Snapping can collapse many proposals onto the same discrete values.
      // Fill the remaining budget without rerunning duplicate candidates.
      if (rows.length<maximum) {
        const extra=[...U.strata(cfg.axes.map(a=>a.id),maximum*4,cfg.seed^0x76543210).values()];
        for (let j=0;j<extra[0].length && rows.length<maximum;j++)
          await visit(dims.map((d,i)=>d.low+extra[i][j]*d.span),'Sample');
      }
    }
    const eligible=rows.filter(r=>r.inBounds && !r.reason).sort(order);
    for (const r of eligible) r.front=!eligible.some(q=>q.losses.every((v,i)=>v<=r.losses[i]) &&
      q.losses.some((v,i)=>v<r.losses[i]));
    return {rows,base:rows[0],best:eligible[0],eligible,exhaustive};
  }

  function variant(p,snapshot,m,cfg,values,settings) {
    const axes=[],params=[];
    let circuit=snapshot.circuit,edit=false;
    cfg.axes.forEach((a,i)=>{
      const f=m.fields.get(a.id),value=values[i];
      check(number(value) && dimension(a,f).accepts(value),'Design value outside its bounds.');
      if (value===f.value) return;
      if (f.write) {
        if (circuit===snapshot.circuit) circuit=structuredClone(circuit);
        f.write(circuit,value);
      } else {
        axes.push(a);params.push(value);
        if (f.control) edit=true;
      }
    });
    const options=S.vary(p,axes,params);
    const next=E.variant({...snapshot,circuit},p.program,options,edit);
    const actual=model(next);
    for (const [i,a] of cfg.axes.entries()) {
      const field=actual.fields.get(a.id);
      check(field && Math.abs(field.value-values[i])<=1e-10*Math.max(1,Math.abs(values[i])),
        'The planner did not accept '+a.id+'.');
    }
    return {next,circuit:circuit===snapshot.circuit?undefined:circuit,
      settings:axes.length?S.apply(settings,p,axes,params):settings};
  }
  // Each candidate faces the same draws. Part and wheel size variations
  // follow the nominal proportion. Other offsets stay in their own units.
  function buildValues(m,candidate,axes,draw) {
    return axes.map(({id},i)=>{
      const before=m.tolerance.fields.get(id),after=candidate.fields.get(id);
      check(after,'Missing tolerance input '+id+'.');
      if (before.value===after.value) return draw[i];
      return before.branch || id.endsWith('/diameter')?draw[i]*after.value/before.value:
        after.value+(draw[i]-before.value);
    });
  }
  const loss=(g,v)=>g.kind==='target'?Math.abs(v-g.target):g.kind==='min'?v:-v;
  function summarize(builds,cfg) {
    const failed=builds.find(b=>b.error);
    const partial=builds.some(b=>b.partial);
    if (failed) return {builds,partial,reason:failed.error};
    const all=[...cfg.goals,...cfg.limits];
    const ranges=all.map((_,i)=>{
      const values=builds.map(b=>b.readings[i]);
      return {value:values[0],low:Math.min(...values),high:Math.max(...values)};
    });
    const losses=cfg.goals.map((g,i)=>Math.max(...builds.map(b=>loss(g,b.readings[i]))));
    const score=losses.reduce((s,v,i)=>s+v/cfg.goals[i].scale,0);
    check(Number.isFinite(score),'Invalid objective score.');
    let violation=0;
    for (const [i,l] of cfg.limits.entries()) {
      const {low,high}=ranges[cfg.goals.length+i],error=l.error??0;
      const miss=Math.max(0,(l.low??-Infinity)-(low-error),high+error-(l.high??Infinity));
      violation+=miss/Math.max(1,Math.abs(l.low??0),Math.abs(l.high??0));
    }
    const reason=builds.find(b=>b.warning)?.warning || (builds.some(b=>b.over)?'Over current budget':
      violation?'Outside constraint':'');
    return {ranges,losses,score,reason,builds,partial,violation:reason && reason!=='Outside constraint'?Infinity:violation};
  }
  function context(p,record,cfg) {
    const m=model(p),times=U.reference(p,record);
    validate(cfg,m);
    const specs=[...cfg.goals,...cfg.limits],ids=[...new Set(specs.map(q=>q.id))];
    const variation=scenarios(cfg);
    const draws=variation?U.design(variation,m.tolerance).builds:[];
    const axes=variation?.axes||[];
    async function test(next,evaluate,notify) {
      const candidate=U.model(next),snapshot=E.capture(next),builds=[];
      for (let i=0;i<=draws.length;i++) {
        notify(i,draws.length+1);
        let inputs;
        try {
          inputs=i?buildValues(m,candidate,axes,draws[i-1]):axes.map(a=>candidate.fields.get(a.id).value);
          const plan=i?U.variant(next,snapshot,candidate,axes,inputs):next;
          const result=await evaluate(plan,record.run,{times,ids});
          const readings=specs.map(q=>U.reading(result.series[ids.indexOf(q.id)],m.outputs.get(q.id),times,q.measure));
          builds.push({inputs,readings,over:!!result.over,partial:!!result.partial,warning:result.warning||''});
        } catch (e) {
          if (e.name==='AbortError' || e.fatal) throw e;
          builds.push({inputs,error:e.message||'Invalid build.'});
          break;
        }
      }
      return summarize(builds,cfg);
    }
    return {m,test,draws};
  }
  async function search(p,record,cfg,evaluate,progress=()=>{}) {
    const {m,test,draws}=context(p,record,cfg),snapshot=record.snapshot;
    const result=await explore(m,cfg,async(values,index,max)=>{
      let next;
      try {next=index?variant(p,snapshot,m,cfg,values).next:E.rebuild(snapshot,p.program);}
      catch (e) {return {reason:e.message||'Invalid design.',builds:[]};}
      return test(next,evaluate,(i,count)=>progress(index,max,i,count));
    });
    const {base,best}=result;
    const comparable=best && !base.reason && best!==base;
    const margin=cfg.goals.every(g=>g.error!==null)?cfg.goals.reduce((s,g)=>s+g.error/g.scale,0):null;
    const gain=comparable?base.score-best.score:null;
    return {...result,margin,gain,overlap:gain!==null && margin!==null && Math.abs(gain)<=2*margin,
      builds:draws.length+1,replays:result.rows.reduce((n,r)=>n+r.builds.length,0)};
  }
  // Rebuild and independently rerun the selected candidate before offering a
  // patch. Only nominal values may be committed. A saved file contains no patch.
  async function verify(p,record,cfg,row,settings,evaluate,progress=()=>{}) {
    const {m,test}=context(p,record,cfg);
    check(row?.index>0 && !row.reason && row.inBounds && row.values.length===cfg.axes.length,'Choose an eligible change.');
    const patch=variant(p,record.snapshot,m,cfg,row.values,settings);
    const confirmed=await test(patch.next,evaluate,progress);
    check(!confirmed.reason && E.same(confirmed.builds,row.builds),'The selected design did not reproduce. Search again.');
    return {circuit:patch.circuit,settings:patch.settings,replay:E.finish(E.capture(patch.next),record.run)};
  }
  function open(vfs,id) {
    return DeckFiles.simulation(vfs,id,'optimization',{
      empty:()=>null,
      validate(data) {
        check(data?.version===1 && data.id===id && data.record?.snapshot,'Invalid optimization study.');
        E.validate(data.record,id);
        validate(data.config);
      },
      unavailable:'Read the saved optimization first.',
      changed:'Another tab changed this optimization. Reload it first.'
    });
  }
  function exportRows(result,cfg,m) {
    const specs=[...cfg.goals,...cfg.limits],axes=cfg.robust?.axes||[];
    const header=['design','stage','build','design_status','build_issue','score','pareto','over_budget','partial_power',
      'search_seed','budget','variation','variation_seed',
      ...cfg.axes.map(a=>m.fields.get(a.id).label+' ['+a.low+'..'+a.high+', step '+a.step+']'),
      ...axes.map(a=>'As built · '+m.tolerance.fields.get(a.id).label+' ['+a.low+'..'+a.high+', '+a.basis+
        (a.lot?', batch '+a.lot:'')+(cfg.robust.method==='sample'?', '+a.shape:'')+']'),
      ...specs.map(q=>[q.id,q.measure,m.outputs.get(q.id).unit,q.kind?
        q.kind+(q.kind==='target'?' '+q.target:'')+' / '+q.scale:'constraint '+(q.low??'')+'..'+(q.high??''),
        q.error==null?'':'±'+q.error].join(' ').trim())];
    return [header,...result.rows.flatMap(r=>(r.builds.length?r.builds:[{}]).map((b,i)=>[
      r.index||'reference',r.stage,i||'nominal',r.reason||(!r.inBounds?'outside bounds':'eligible'),
      b.error||b.warning,r.score,r.front,b.over,b.partial,cfg.seed,cfg.budget,cfg.robust?.method,
      cfg.robust?.method==='sample'?cfg.robust.seed:null,
      ...r.values,...axes.map((_,k)=>b.inputs?.[k]),...specs.map((_,k)=>b.readings?.[k])]))];
  }
  return {model,domain,validate,search,verify,open,exportRows};
})();
