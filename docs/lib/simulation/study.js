'use strict';

// Parameter setters are rebuilt from the live component definitions. Neither
// object paths nor code from a measurement file are sent to the worker.
const DeckStudy=(()=>{
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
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
    const r=p.routing,options=p.options,fields=new Map(),outputs=new Map();
    function parameter(id,label,value,[min,max],set,choices) {
      fields.set(id,{id,label,value,min,max,set,choices});
    }
    function metric(id,label,unit,path,factor=1) {
      outputs.set(id,{id,label,unit,path,factor});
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
      if (kind!=='rover') metric('forward','Forward displacement','mm',['mobile','distance']);
      if (kind==='pip') for (const [key,label,unit] of [
        ['flight','Height','mm'],['peak','Peak height','mm'],['lean','Lean','°'],['lift','Cam lift','mm'],
        ['work','Spring energy','mJ'],['hops','Hop count','hops']])
        metric('pip/'+key,label,unit,['mobile',key],key==='lean'?180/Math.PI:1);
      if (kind==='stride') {
        for (const k of ['pitch','roll','yaw']) metric(k,'Body '+k,'°',['mobile',k],180/Math.PI);
        mobile.legs.forEach(({name},i)=>{
          for (const [k,u] of [['slip','mm'],['force','N']])
            metric(name+'/'+k,name+' · '+k,u,['mobile','feet',i,k]);
        });
      }
      if (kind==='rover') metric('blocked','Time blocked','s',['mobile','blocked']);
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
      for (const [k,label,unit] of [['force','Ground force','N'],['peakForce','Peak ground force','N'],['peakError','Peak joint error','°']])
        metric('leg/'+k,label,unit,['leg',k]);
      if (robot) {
        for (const [i,name] of ['roll','pitch'].entries()) {
          metric(name,'Body '+name,'°',['leg','attitude',i]);
          metric('slip/'+i,(i?'Right':'Left')+' foot slip','mm',['leg','slip',i]);
          metric('normal/'+i,(i?'Right':'Left')+' foot load','N',['leg','normal',i]);
        }
        for (const [i,label] of ['roll','pitch','roll rate'].entries())
          metric('imu/'+i,'IMU · '+label,i===2?'°/s':'°',['observed',i]);
        metric('forward','Forward position','mm',['leg','position',1],-1);
        metric('height','Torso height','mm',['leg','position',2]);
        metric('peakRoll','Peak roll','°',['leg','peakRoll']);
        metric('peakPitch','Peak pitch','°',['leg','peakPitch']);
      } else {
        for (const k of ['travel','lift','stroke']) metric('leg/'+k,'Foot '+k,'mm',['leg',k]);
      }
      r.fixture.motors.forEach((id,i)=>{
        parameter(id+'/zero',id+' · neutral (µs)',leg.centers[i],[1300,1700],(o,v)=>{o.leg.centers[i]=v;});
        parameter(id+'/gain',id+' · gain (µs/°)',leg.gains[i],leg.gains[i]<0?[-20,-5]:[5,20],(o,v)=>{o.leg.gains[i]=v;});
        metric(id+'/angle',id+' · shaft angle','°',['leg','angle',i]);
        metric(id+'/speed',id+' · speed','°/s',['leg','speed',i]);
        metric(id+'/torque',id+' · torque','mN·m',['leg','torque',i]);
      });
    }
    (r.drives||[]).forEach((drive,i)=>{
      const {id}=drive;
      group(id+'/',id+' · ',DeckServoSettings.fields,drive,o=>o.drives[i],
        drive.stallMa?['minDeg','maxDeg']:['idleMa','freeMa','stallMa','minDeg','maxDeg']);
      for (const [k,label,unit] of [['angle','shaft angle','°'],['speed','speed','°/s'],['torque','torque','mN·m'],
        ['turns','travel','rev'],['work','positive work','J'],['stallMs','near stall','ms']])
        metric(id+'/'+k,id+' · '+label,unit,['servos',i,k]);
    });
    if (r.dc) {
      if (r.dc.rover) {
        group('chassis/','Chassis · ',DeckDCSettings.geometry,r.dc.cfg,o=>o.drivetrain);
        metric('forward','Forward displacement','mm',['drivetrain','body','y'],-1);
        metric('right','Right displacement','mm',['drivetrain','body','x']);
        metric('speed','Forward speed','mm/s',['drivetrain','body','speed'],1000);
        metric('heading','Heading','°',['drivetrain','body','yaw'],180/Math.PI);
        metric('distance','Path length','mm',['drivetrain','body','distance']);
        if (r.terrain) {
          metric('rise','Axle height','mm',['drivetrain','body','z']);
          metric('grade','Uphill angle','°',['drivetrain','body','pitch'],-180/Math.PI);
          metric('crossSlope','Cross slope','°',['drivetrain','body','roll'],180/Math.PI);
        }
      }
      r.dc.cfg.motors.forEach((m,i)=>{
        group(m.key+'/',m.key+' · ',DeckDCSettings.fields,m,o=>o.drivetrain.motors[i],m.side==='bench'?['diameter']:[]);
        for (const [k,u] of [['rpm','rpm'],['turns','rev'],['current','mA'],['torque','mN·m'],['slip','mm'],['stallMs','ms']])
          metric(m.key+'/'+k,m.key+' · '+k,u,['drivetrain','motors',i,k]);
      });
    }
    r.sensors?.forEach(({id,kind},i)=>{
      if (['sonar','range'].includes(kind)) metric(id+'/range',id+' · distance','mm',['environment','sensors',i,'value']);
    });
    const {sources,loads}=r.power;
    // Do not optimize the apparent efficiency of a partial subtotal.
    const complete=sources.map((_,i)=>!loads.some(l=>l.feed===i && !l.off && l.baseMa==null));
    if (complete.every(Boolean)) {
      metric('energy','Total energy','mWh',['power','mwh']);
      metric('watts','Mean power','mW',['power','avg']);
    }
    sources.forEach((s,i)=>{
      if (complete[i] && s.feedback) {
        const prefix='feed/'+s.id+'/';
        metric(prefix+'volts',s.label+' · terminal voltage','V',['power','feeds',i,'volts']);
        metric(prefix+'minV',s.label+' · minimum voltage','V',['power','feeds',i,'minV']);
        parameter(prefix+'resistanceOhm',s.label+' · series resistance (Ω)',s.resistanceOhm??0,
          [0,DeckPowerSettings.sourceFields.resistanceOhm[1]],(o,v)=>{
            o.power.sources.find(row=>row.id===s.id).resistanceOhm=v;
          });
      }
      if (complete[i]) for (const [k,label,unit] of [['avg','mean current','mA'],['ma','current','mA'],
        ['peak','peak current','mA'],['mwh','energy','mWh']])
        metric('feed/'+s.id+'/'+k,s.label+' · '+label,unit,['power','feeds',i,k]);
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
    check(Array.isArray(data) && data.length>=1 && data.length<=500 &&
      data.every((p,i)=>Array.isArray(p) && p.length===2 && Number.isInteger(p[0]) &&
        p[0]>=0 && p[0]<=end && (!i || data[i-1][0]<p[0]) && number(p[1])),
      'Use 1–500 finite samples with increasing whole milliseconds from 0 to '+end+'.');
  }
  function trial(t,id) {
    const text=(s,n)=>typeof s==='string' && !!s.trim() && s.length<=n;
    check(t && text(t.name,64) && text(t.notes,500) && text(t.metric,200) && text(t.label,300) &&
      text(t.unit,20) && text(t.feed,160) && number(t.volts) && t.volts>0 && number(t.tolerance) && t.tolerance>0 &&
      ['fit','check'].includes(t.role) && Number.isFinite(t.saved) && t.run?.now>0 && t.run.now<=60000 &&
      t.snapshot?.options && t.snapshot.behaviorVersion===1 && !t.snapshot.fault,
      'Give the trial a name, conditions, measured voltage and positive error tolerance. Use a fault-free run up to 60 s.');
    DeckRecording.validate({...t,kind:'simulation',version:1},id);
    validatePoints(t.points,t.run.now);
    return t;
  }
  function matches(a,b) {
    const feedback=o=>(o.power?.sources||[]).filter(s=>s.feedback).map(s=>s.id).sort();
    return same(feedback(a.options),feedback(b.options)) && a.mode===b.mode && a.state===b.state && a.controller===b.controller &&
      same(a.circuit,b.circuit) && same(a.program,b.program) &&
      a.options.leg?.side===b.options.leg?.side && a.options.leg?.playback===b.options.leg?.playback &&
      same(a.options.assembly,b.options.assembly) && same(a.options.terrain,b.options.terrain) &&
      same(a.options.environment,b.options.environment) && same(a.options.followers,b.options.followers) &&
      a.options.mobile?.enabled===b.options.mobile?.enabled && a.options.inertiaRevision===b.options.inertiaRevision;
  }
  function validate(book,id) {
    check(book?.version===1 && book.id===id && Array.isArray(book.trials) && book.trials.length<=16,
      'Use up to 16 trials per circuit.');
    const names=new Set();
    for (const t of book.trials) {
      trial(t,id);
      check(!names.has(t.name),'Choose a different trial name.');
      names.add(t.name);
    }
    check(!book.report || typeof book.report==='string' && book.report.length<=1000000,'Invalid study report.');
    return book;
  }
  // Optimistic writes use the same VFS contract as project.json. No changes
  // to trials, reports or working settings on a conflicting write.
  function open(vfs,id) {
    check(/^design-[a-f0-9]{32}$/.test(id),'Choose a personal circuit.');
    const dir='/user_simulations/'+id+'/',path=dir+'calibration.json';
    const fs=vfs.fileSystem;
    let original,loaded=false;
    async function read() {
      loaded=false;
      try { original=await fs.readFile(path); }
      catch(e) {if (e.code!=='ENOENT') throw e; original=null;}
      const book=original?JSON.parse(new TextDecoder().decode(original.bytes)):{version:1,id,trials:[]};
      validate(book,id);
      loaded=true;
      return book;
    }
    async function save(book) {
      check(loaded,'Reload the calibration file first.');
      validate(book,id);
      const data=JSON.stringify(book,null,2)+'\n';
      await vfs.mkdir(dir);
      try {
        const mtime=await fs.write(path,data,{returnMtime:true,...(original?{expectedFile:original}:{exclusive:true})});
        original={mtime,bytes:new TextEncoder().encode(data),fileId:original?.fileId};
      } catch(e) {
        if (['EEXIST','ESTALE'].includes(e.code)) throw Error('Calibration changed in another tab. Reload the trials before continuing.');
        throw e;
      }
    }
    return {read,save};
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
    if (p.mode==='duo') {
      delete next.leg;delete next.cycles;delete next.scale;
      next.duo={cycles:o.cycles,scale:o.scale,...(o.leg?{leg:o.leg}:{})};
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
    const out=model(p).outputs.get(key);
    check(out,'Unavailable or incomplete reading. Check the sensor or load references.');
    return out;
  }
  function rebuild(snapshot,program,options,edit=false) {
    const {circuit,state,mode}=snapshot;
    const p=DeckSimulation.plan(circuit,DeckCircuitCatalog,state,false,options);
    check(!p.problem && p.mode===mode,p.problem||'Incompatible simulation.');
    p.program=program;
    check(edit && !program || same(DeckRecording.inputs(circuit,state,p,false).program,snapshot.program),'The controller program changed.');
    return p;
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
      for (const t of trials) {
        trial(t,current.snapshot.circuit.id);
        if (!matches(current.snapshot,t.snapshot)) continue;
        const original=rebuild(t.snapshot,p.program,t.snapshot.options);
        check(same(original.options,t.snapshot.options),'Trial settings changed for '+t.name+'.');
        const output=readout(original,t.metric),feed=model(original).sources.find(s=>s.id===t.feed);
        check(feed && output.unit===t.unit,'Changed unit or supply on '+t.name+'.');
        const item={t,original,voltage:feed.v};
        (t.role==='fit'?training:holdout).push(item);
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
    async function run(original,test,params,key,times) {
      progress(++n,total);
      const opts=vary(original,axes,params);
      const next=rebuild(test.snapshot,p.program,opts,edit);
      const out=readout(next,key);
      const sample=await evaluate(next,test.run,{times,path:out.path,factor:out.factor,
        ...(limit?{limit:readout(next,limit.metric)}:{})});
      check(sample?.values?.length===times.length && sample.values.every(number),'Missing reading.');
      return sample;
    }
    async function compare({t,original,voltage},params) {
      const sample=await run(original,t,params,t.metric,t.points.map(point=>point[0]));
      return {...residuals(t,sample.values),voltage,over:sample.over,partial:sample.partial};
    }
    const loss=v=>goal==='min'?v:goal==='max'?-v:Math.abs(v-target);
    async function assess(params) {
      if (fit) {
        const results=[];
        for (const input of training) results.push(await compare(input,params));
        const score=Math.sqrt(results.reduce((sum,r)=>sum+(r.rmse/r.tolerance)**2,0)/results.length);
        return {params,score,results,pass:results.every(r=>r.pass)};
      }
      const scenarios=[];
      for (const y of robust?ygrid:[null]) {
        const s=await run(p,current,y===null?params:[params[0],y],metric,[current.run.now]);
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
        try {row.results.push(await compare(item,row.params));}
        catch(e) {
          if (e.name==='AbortError' || e.fatal) throw e;
          row.results.push({name:item.t.name,role:'check',reason:e.message,pass:false});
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

  function runner(mode,program) {
    const url=URL.createObjectURL(new Blob([DeckSimulation.workerSource(mode,!!program)],{type:'text/javascript'}));
    let closed=false,abort;
    function evaluate(p,replay,measure) {
      return new Promise((resolve,reject)=>{
        const instance=new Worker(url);
        function finish(data,error) {
          clearTimeout(timer);
          instance.terminate();
          abort=null;
          if (error) reject(error);
          else resolve(data);
        }
        const timer=setTimeout(()=>finish(null,Object.assign(Error('Experiment timed out. Use a shorter run.'),{fatal:true})),30000);
        abort=()=>finish(null,Object.assign(Error('Cancelled.'),{name:'AbortError'}));
        if (closed) return abort();
        instance.onmessage=({data})=>finish(data,data.error?Error(data.error):null);
        instance.onerror=()=>finish(null,Object.assign(Error('Could not run the experiment worker.'),{fatal:true}));
        instance.postMessage({type:'start',step:true,program,routing:p.routing,replay,measure});
      });
    }
    function close() {
      if (!closed) {closed=true;abort?.();URL.revokeObjectURL(url);}
    }
    return {evaluate,close};
  }
  return {model,massLabel,points,trial,matches,open,apply,vary,search,runner,residuals};
})();
