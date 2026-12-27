'use strict';

// Manufacturing variation is sampled once per physical build. Firmware,
// user inputs and solver settings are the same throughout the population.
const DeckTolerance=(()=>{
  const E=DeckExperiment,finite=Number.isFinite;
  function check(ok,message) {if (!ok) throw Error(message);}
  function model(p) {
    const r=p.routing,options=p.options,fields=new Map(),outputs=p.channels?.outputs;
    if (p.problem || !r?.power || DeckCapabilities.firmware(p.mode)?.matrix) return {fields,outputs};
    const instances=new Map(p.base.document.instances.map(b=>[b.id,b]));
    function add(id,label,value,min,max,set,details={}) {
      if (finite(value) && value>=min && value<=max)
        fields.set(id,{id,label,value,min,max,set,...details});
    }
    // Nominal part markings are used by the wiring and device checks.
    // Apply the as-built values only to their resolved solver branches.
    for (const [kind,list,key,name,scale,low,high] of [
      ['resistor',r.resistors,'ohm','Resistance (Ω)',1,.001,1e10],
      ['capacitor',r.capacitors,'farad','Capacitance (µF)',1e6,1e-6,1e7]
    ]) for (const [i,b] of (list||[]).entries()) {
      const part=instances.get(b.id);
      if (part?.definition!==kind && !(kind==='capacitor' && part?.definition==='polarized-capacitor')) continue;
      const percent=part.parameters?.tolerancePercent;
      add('part/'+b.id+'/'+key,b.id+' · '+name,b[key]*scale,low,high,(routing,v)=>{
        const branch=(kind==='capacitor'?routing.capacitors:routing.resistors)[i];
        check(branch?.id===b.id,'The branch mapping changed.');
        branch[key]=v/scale;
      },{resolved:true,branch:true,percent,write(doc,value){
        const target=doc.instances.find(p=>p.id===b.id);
        target.parameters[kind==='capacitor'?'capacitanceF':'resistanceOhm']=value/scale;
      }});
    }
    // Both halves belong to one physical track. Sample its total resistance
    // once, keeping the dial position fixed even at either stop.
    for (const id of new Set((r.resistors||[]).map(b=>b.track).filter(Boolean))) {
      const {resistanceOhm,wiperPercent,tolerancePercent}=instances.get(id).parameters;
      add('part/'+id+'/ohm',id+' · Track resistance (Ω)',resistanceOhm,.01,1e10,(routing,v)=>{
        const control=routing.controls.find(c=>c.id===id);
        control.resistanceOhm=v;
        DeckSetTrack(routing.resistors,control,wiperPercent);
      },{resolved:true,branch:true,percent:tolerancePercent,write(doc,value){
        doc.instances.find(p=>p.id===id).parameters.resistanceOhm=value;
      }});
    }
    if (r.capacitors?.length) add('passive/esr','Capacitors · common ESR (Ω)',r.electrical.esrOhm,.001,10000,
      (o,v)=>{o.electrical.esrOhm=v;});
    for (const [i,w] of (r.electrical?.windings||[]).entries())
      add('winding/'+w.id,w.id+' · Inductance (mH)',w.mH,.001,1e5,(o,v)=>{o.electrical.windings[i].mH=v;});
    // Offsets live on the device, so the recorded external motion and
    // gravity stay fixed while the firmware sees a different measurement.
    const imus=r.imus||(r.imuId?[{id:r.imuId}]:p.mode==='imu'?[{id:'imu'}]:[]);
    for (const [i,{id}] of imus.entries()) {
      for (const [kind,label,bound] of [['gyro','Gyro bias (°/s)',50],['accel','Accelerometer bias (g)',.5]]) {
        for (const [k,axis] of [...'XYZ'].entries())
          add('imu/'+id+'/'+kind+axis,id+' · '+axis+' '+label,0,-bound,bound,(routing,v)=>{
            const device=routing.imus?.[i]??routing;
            const bias=device.imuBias??={};
            (bias[kind]??=[0,0,0])[k]=v;
          },{resolved:true});
      }
    }
    // Share ranges and validated setters with calibration. A controller
    // policy or a discrete design choice is never a manufacturing draw.
    for (const f of DeckStudy.model(p).fields.values()) {
      if (f.control || f.designOnly || f.choices || f.step) continue;
      add(f.id,f.label,f.value,f.min,f.max,f.set);
    }
    const assembly=options.assembly,rig=r.mechanism;
    if (assembly && rig) {
      const bodies=new Map(rig.bodies.map(b=>[b.id,b]));
      assembly.bodies.forEach(({id},i)=>{
        const mass=bodies.get(id)?.mass;
        if (mass) add('body/'+id+'/grams',id+' · Body mass (g)',mass.grams,mass.grams/10,mass.grams*10,
          (o,v)=>{o.assembly.bodies[i].mass={grams:v,status:'estimated'};},{origin:mass.status});
      });
      assembly.joints.forEach((j,i)=>{
        if (j.kind==='fixed') return;
        const id='joint/'+j.child+'/',label=j.child+' · ';
        const [min,max]=j.travel<0?[-10000,-.0001]:[.0001,10000];
        add(id+'travel',label+'Travel ('+(j.kind==='revolute'?'°':'mm')+')',j.travel,min,max,
          (o,v)=>{o.assembly.joints[i].travel=v;});
        if (j.kind==='revolute') for (const [k,axis] of [...'XYZ'].entries()) {
          if (j.axis!==axis) add(id+'pivot'+axis,label+'Pivot '+axis+' offset (mm)',0,-10,10,
            (o,v)=>{o.assembly.joints[i].pivot[k]+=v;});
        }
      });
    }
    return {fields,outputs};
  }
  function domain(field) {
    const {value,min,max,percent}=field;
    const declared=finite(percent) && percent>0 && percent<=100;
    const width=declared?Math.abs(value)*percent/100:value?Math.abs(value)*.05:(max-min)*.01;
    return {id:field.id,low:Math.max(min,Math.min(value,+(value-width).toPrecision(12))),
      high:Math.min(max,Math.max(value,+(value+width).toPrecision(12))),shape:'uniform',lot:'',
      basis:declared && value-width>=min && value+width<=max?'specified':'assumed'};
  }
  function validate(cfg,registry) {
    check(cfg?.version===1 && ['sample','corners'].includes(cfg.method) &&
      Number.isInteger(cfg.seed) && cfg.seed>=0 && cfg.seed<=4294967295 &&
      Number.isInteger(cfg.count) && cfg.count>=4 && cfg.count<=128,
      'Use a whole seed from 0 to 4294967295 and 4–128 builds.');
    check(typeof cfg.metric==='string' && cfg.metric.length<=256 && (!registry || registry.outputs.has(cfg.metric)) &&
      ['end','min','max'].includes(cfg.measure),'Select an available output and measurement.');
    check([cfg.low,cfg.high].every(n=>n===null || finite(n)) &&
      (cfg.low===null || cfg.high===null || cfg.low<=cfg.high),'Check the lower and upper output limits.');
    check(cfg.error===null || finite(cfg.error) && cfg.error>=0,'Enter a nonnegative output error bound.');
    check(Array.isArray(cfg.axes) && cfg.axes.length>=1 && cfg.axes.length<=8,'Select 1–8 manufacturing inputs.');
    const seen=new Set(),groups=new Set();
    for (const a of cfg.axes) {
      check(typeof a?.id==='string' && a.id.length<=256 && !seen.has(a.id) &&
        finite(a.low) && finite(a.high) && a.low<a.high &&
        ['uniform','triangle'].includes(a.shape) && ['','A','B','C','D'].includes(a.lot) &&
        ['assumed','specified','measured'].includes(a.basis),'Check input names, ranges and batch groups. Use each input once.');
      const f=registry?.fields.get(a.id);
      if (registry) {
        check(f,'An input is no longer available. Review the circuit.');
        check(a.low>=f.min && a.high<=f.max && a.low<=f.value && a.high>=f.value,
          f.label+' must include the nominal value and stay within '+f.min+' to '+f.max+'.');
      }
      seen.add(a.id);
      groups.add(a.lot||'@'+a.id);
    }
    check(cfg.method!=='corners' || groups.size<=7,'At most 7 independent dimensions can use all corners.');
  }
  // Deterministic PRNG, local to this experiment. Each independent dimension
  // has one draw per stratum. A shared batch uses the same quantile, so
  // differently scaled parts can track one another without new randomness.
  function strata(keys,size,seed,corners=false) {
    let state=seed;
    function random() {
      state=(state+0x6d2b79f5)>>>0;
      let t=Math.imul(state^(state>>>15),1|state);
      t^=t+Math.imul(t^(t>>>7),61|t);
      return ((t^(t>>>14))>>>0)/4294967296;
    }
    const columns=new Map();
    for (const id of keys) {
      if (columns.has(id)) continue;
      const list=Array.from({length:size},(_,i)=>corners?(i>>columns.size)&1:(i+random())/size);
      if (!corners) for (let i=size-1;i>0;i--) {
        const j=Math.floor(random()*(i+1));
        [list[i],list[j]]=[list[j],list[i]];
      }
      columns.set(id,list);
    }
    return columns;
  }
  function design(cfg,registry) {
    validate(cfg,registry);
    const keys=cfg.axes.map(a=>a.lot||'@'+a.id);
    const corners=cfg.method==='corners',size=corners?2**new Set(keys).size:cfg.count;
    const columns=strata(keys,size,cfg.seed,corners);
    const nominal=cfg.axes.map(a=>registry.fields.get(a.id).value);
    const builds=Array.from({length:size},(_,i)=>cfg.axes.map(({low,high,shape},k)=>{
      const q=columns.get(keys[k])[i],span=high-low;
      if (corners) return q?high:low;
      if (shape==='uniform') return low+q*span;
      const mode=nominal[k];
      return q<(mode-low)/span?low+Math.sqrt(q*span*(mode-low)):high-Math.sqrt((1-q)*span*(high-mode));
    }));
    return {nominal,builds,keys};
  }
  function variant(p,snapshot,registry,axes,values) {
    const o=structuredClone(snapshot.options);
    const inputs=axes.map(a=>registry.fields.get(a.id));
    inputs.forEach((f,i)=>{
      const v=values[i];
      check(finite(v) && v>=f.min && v<=f.max,'Invalid build value for '+f.label+'.');
      if (!f.resolved && v!==f.value) f.set(o,v);
    });
    const next=E.variant(snapshot,p.program,o);
    inputs.forEach((f,i)=>{if (f.resolved) f.set(next.routing,values[i]);});
    return next;
  }
  function stats(list) {
    if (!list.length) return null;
    const sorted=list.slice().sort((a,b)=>a-b);
    function quantile(q) {
      const pos=q*(sorted.length-1),i=Math.floor(pos);
      return sorted[i]+(pos-i)*(sorted[Math.ceil(pos)]-sorted[i]);
    }
    return {count:list.length,min:sorted[0],p05:quantile(.05),median:quantile(.5),p95:quantile(.95),max:sorted.at(-1)};
  }
  function ranks(values) {
    const order=values.map((_,i)=>i).sort((a,b)=>values[a]-values[b]),result=[];
    for (let i=0;i<order.length;) {
      let j=i+1;
      while (j<order.length && values[order[j]]===values[order[i]]) j++;
      for (let k=i;k<j;k++) result[order[k]]=(i+j-order.length)/2;
      i=j;
    }
    return result;
  }
  function correlation(a,b) {
    if (a.length<4) return null;
    const x=ranks(a),y=ranks(b),dot=(u,v)=>u.reduce((s,n,i)=>s+n*v[i],0);
    const scale=Math.sqrt(dot(x,x)*dot(y,y));
    return scale?dot(x,y)/scale:null;
  }
  function report(rows,nominal,times,cfg,design,registry) {
    const valid=rows.filter(r=>!r.error),results=valid.map(r=>r.value);
    const summary=stats(results),limits=cfg.low!==null || cfg.high!==null;
    const bands=times.map((ms,i)=>({ms,...stats(valid.map(r=>r.trace[i]).filter(finite))}));
    const association=Array.from(new Set(design.keys),key=>{
      const i=design.keys.indexOf(key),label=key.startsWith('@')?registry.fields.get(cfg.axes[i].id).label:'Batch '+key;
      return {label,rho:correlation(valid.map(r=>r.values[i]),results)};
    }).sort((a,b)=>Math.abs(b.rho)-Math.abs(a.rho));
    return {rows,nominal,times,bands,summary,association,limits,
      inside:valid.filter(r=>r.verdict==='within').length,outside:valid.filter(r=>r.verdict==='outside').length,
      uncertain:valid.filter(r=>r.verdict==='inconclusive').length,failed:rows.length-valid.length,
      over:valid.filter(r=>r.over).length,partial:valid.filter(r=>r.partial).length};
  }
  function reference(p,record) {
    const {snapshot,run:timeline}=record;
    E.validate(record,snapshot.circuit.id);
    check(!snapshot.fault && E.matches(snapshot,E.capture(p)),'Use a fault-free recording from the current circuit, settings and program.');
    check(Number.isInteger(timeline.now) && timeline.now>0 && timeline.now<=60000,
      'Stop a run at a whole millisecond between 1 ms and 60 s.');
    const intervals=Math.min(timeline.now,100);
    return Array.from({length:intervals+1},(_,i)=>Math.round(i*timeline.now/intervals));
  }
  function reading(data,output,times,measure) {
    const trace=data?.values;
    check(data?.id===output.id && data.unit===output.unit && trace?.length===times.length,
      'The observation channel changed.');
    check(finite(trace.at(-1)) && (measure==='end' || trace.every(finite)),
      'Missing readings. Try the end value or a different channel.');
    return measure==='end'?trace.at(-1):measure==='max'?Math.max(...trace):Math.min(...trace);
  }
  async function run(p,record,cfg,evaluate,progress=()=>{}) {
    const registry=model(p);
    const {snapshot,run:timeline}=record;
    const times=reference(p,record);
    const grid=design(cfg,registry),output=registry.outputs.get(cfg.metric);
    async function test(values,index) {
      progress(index,grid.builds.length+1);
      const next=index?variant(p,snapshot,registry,cfg.axes,values):E.rebuild(snapshot,p.program);
      const result=await evaluate(next,timeline,{times,ids:[output.id]});
      const data=result.series?.[0],trace=data?.values;
      const value=reading(data,output,times,cfg.measure);
      const minus=value-(cfg.error??0),plus=value+(cfg.error??0);
      const low=cfg.low??-Infinity,high=cfg.high??Infinity;
      const verdict=cfg.low===null && cfg.high===null?'observed':
        minus>=low && plus<=high?'within':plus<low || minus>high?'outside':'inconclusive';
      return {index,values,trace,value,verdict,over:!!result.over,partial:!!result.partial};
    }
    const nominal=await test(grid.nominal,0),rows=[];
    for (const [i,values] of grid.builds.entries()) {
      try {rows.push(await test(values,i+1));}
      catch (error) {
        if (error.name==='AbortError' || error.fatal) throw error;
        rows.push({index:i+1,values,error:error.message||'Build failed.'});
      }
    }
    return report(rows,nominal,times,cfg,grid,registry);
  }
  // The saved setup contains a reference experiment and a sampling
  // recipe. Always replan against the current source before running it.
  function open(vfs,id) {
    return DeckFiles.simulation(vfs,id,'tolerances',{
      empty:()=>null,
      validate(data) {
        check(data?.version===1 && data.id===id && data.record?.snapshot,'Invalid tolerance study.');
        E.validate(data.record,id);
        validate(data.config);
      },
      unavailable:'Reload the saved tolerance study first.',
      changed:'Another tab changed the tolerance study. Reload it first.'
    });
  }
  function exportRows(data,cfg,registry) {
    const out=registry.outputs.get(cfg.metric);
    const headers=['build','status','output','unit','measure','result','lower','upper','error_bound','over_budget','partial_power',
      'method','seed',...cfg.axes.map(a=>registry.fields.get(a.id).label+' ['+a.low+'..'+a.high+
        ', '+a.basis+(cfg.method==='sample'?', '+a.shape:'')+(a.lot?', batch '+a.lot:'')+']'),
      ...data.times.map(t=>t+' ms')];
    return [headers,...[data.nominal,...data.rows].map(r=>[r.index||'nominal',
      r.error||r.verdict,cfg.metric,out.unit,cfg.measure,
      r.value,cfg.low,cfg.high,cfg.error,r.over,r.partial,cfg.method,cfg.method==='sample'?cfg.seed:null,
      ...r.values,...(r.trace||data.times.map(()=>null))])];
  }
  return {model,domain,design,run,stats,correlation,validate,open,exportRows,strata,reference,reading,variant};
})();
