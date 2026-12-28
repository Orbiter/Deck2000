'use strict';

// One versioned, bounded DUO test. All observations come from the normal
// planner, firmware runtime and channel readers, never from rendered frames.
const DeckTwin=(()=>{
  const E=DeckExperiment, M=DeckMeasurements;
  const times=Array.from({length:492},(_,i)=>1450+10*i);
  const end=6363, before=2300;
  // Compare each firmware sample during the 120 ms push. With a heavier
  // deck the first IMU change may still round to the same PWM command.
  const probesAfter=Array.from({length:7},(_,i)=>2315+17*i);
  const motors=['left-upper-motor','left-lower-motor','left-roll','right-upper-motor','right-lower-motor','right-roll'];
  const metrics=[
    ['angle','Six shaft angles','°',motors.map(id=>id+'/angle')],
    ['response','Left roll response','ms',[]],
    ['roll','Tracked body roll','°',['roll']],
    ['imu','IMU roll','°',['imu/0']],
    ['rate','IMU roll rate','°/s',['imu/2']],
    ['load','Foot loads','N',['normal/0','normal/1']],
    ['contact','Contact transitions','ms',[]],
    ['slip','Cumulative slip','mm',['slip/0','slip/1']],
    ['current','Servo supply','mA',['feed/servo-supply/ma']]
  ].map(([key,label,unit,ids])=>({key,label,unit,ids}));
  const signals=metrics.flatMap(m=>m.ids);
  const columns=['ms',...metrics.flatMap(m=>m.ids.map(id=>id+' ('+m.unit+')'))];
  const commands=motors.map(id=>id+'/command');
  const probes=['duo/calibration','duo/feedback','duo/released','duo/complete','energy','feed/servo-supply/peak',
    ...motors.map(id=>id+'/torque'),...commands];
  const maximum=v=>Math.max(...v.map(Math.abs));
  const check=(ok,message)=>{if (!ok) throw Error(message);};
  const text=(s,n)=>typeof s==='string' && s.trim() && s.length<=n;
  const supports=p=>DeckCapabilities.isDuo(p.mode) && p.routing?.leg?.side==='robot';
  const revisions=['A','B'];
  function setup(p) {
    // The bounded, spring-anchored test stays on the level start area.
    // Keep edited surfaces and nonstandard grip out of the reference run.
    const terrain=p.options?.terrain;
    const standard=!terrain || E.same(terrain,DeckFlatFloor()) || E.same(terrain,DeckWalkingTrack());
    check(supports(p) && !p.fault && !p.program && !p.options.leg.playback && !p.options.assembly &&
      p.options.leg.support==='spring' && p.options.cycles===1 && p.options.scale===.25 &&
      p.options.leg.pushN===.18 && p.options.leg.pushMs===before && standard,
      'Use the DUO biped starter with the original live program, standard ridges or flat floor, spring support, one 25% cycle, 0.18 N at 2300 ms and no fault.');
    p.channels.select([...signals,...probes]);
    return E.finish(E.capture(p),{now:end,actions:[]});
  }

  function response(data) {
    const v=data['left-roll/angle'], start=times.indexOf(1550);
    const i=v.findIndex((x,i)=>i>start && times[i]<=before && Math.abs(x-v[start])>=.5);
    return i<0?null:times[i]-1550;
  }
  function contact(v) {
    const loaded=v.map(n=>n>.05);
    return {start:loaded[0],events:times.filter((_,i)=>i && loaded[i]!==loaded[i-1])};
  }

  async function run(p,evaluate,progress=()=>{}) {
    const record=setup(p), {snapshot}=record;
    const variant=patch=>E.variant(snapshot,undefined,{...snapshot.options,...patch},true);
    const grid=[...new Set([...times,...probesAfter,end])].sort((a,b)=>a-b);
    const regular=times.map(t=>grid.indexOf(t));
    async function replay(plan,label) {
      progress(label);
      const result=await evaluate(plan,record.run,{times:grid,ids:[...signals,...probes]});
      check(!result.partial && !result.over && !result.warning,result.warning || 'Incomplete or overloaded power model.');
      const rows=Object.fromEntries(result.series.map(s=>[s.id,s.values]));
      const last=id=>rows[id].at(-1);
      const event=t=>Object.fromEntries(['imu/0','imu/2',...commands].map(id=>[id,rows[id][grid.indexOf(t)]]));
      check(last('duo/complete')===1 && last('duo/calibration')===100 && last('duo/feedback')===188 &&
        last('duo/released')===6 && motors.every(id=>last(id+'/torque')===0 && last(id+'/command')===null) &&
        Number.isFinite(last('energy')) && Number.isFinite(last('feed/servo-supply/peak')),
        'Incomplete DUO cycle, supply reading or PWM release.');
      const data=Object.fromEntries(signals.map(id=>[id,regular.map(i=>rows[id][i])]));
      check(Object.values(data).every(v=>v.length===times.length && v.every(Number.isFinite)) &&
        [before,...probesAfter].every(t=>Object.values(event(t)).every(Number.isFinite)),'Missing DUO observation.');
      const summary={calibration:last('duo/calibration'),feedback:last('duo/feedback'),released:last('duo/released'),
        peak:maximum(data.roll),delay:response(data),slipLeft:data['slip/0'].at(-1),slipRight:data['slip/1'].at(-1),
        current:last('feed/servo-supply/peak'),energy:last('energy'),contacts:[0,1].map(i=>contact(data['normal/'+i]))};
      return {data,summary,before:event(before),samples:probesAfter.map(event)};
    }
    const A=await replay(p,'1/4 · Running A at 25%');
    const repeat=await replay(E.rebuild(snapshot),'2/4 · Checking deterministic replay');
    check(E.same(A,repeat),'DUO replay diverged.');
    const control=await replay(variant({leg:{...snapshot.options.leg,pushN:0}}),'3/4 · Checking feedback without the push');
    const changed=(i,ids)=>ids.filter(id=>control.samples[i][id]!==A.samples[i][id]);
    const responseIndex=probesAfter.findIndex((_,i)=>changed(i,['imu/0','imu/2']).length && changed(i,commands).length);
    check(E.same(A.before,control.before) && responseIndex>=0,
      'Could not isolate a sensor and servo response to the push.');
    const candidate=variant({scale:.5});
    const B=await replay(candidate,'4/4 · Running B at 50%');
    const differences=changed(responseIndex,commands);
    for (const trial of [A,B,control]) {
      trial.after=trial.samples[responseIndex];
      delete trial.samples;
    }
    const groups=p.routing.fixture.groups,members=groups.flatMap(g=>g.members);
    const {grams,payloadG}=snapshot.options.leg;
    const cell=snapshot.options.leg.cell!==false && p.routing.fixture.cell?.instance;
    if (cell) members.push({instance:cell,mass:cell.mass});
    const measured=members.filter(m=>m.mass?.status==='measured');
    const mass={placements:members.length,measured:measured.length,
      measuredG:measured.reduce((sum,m)=>sum+m.mass.grams,0),
      overrides:groups.filter((g,i)=>DeckPhysical.groupGrams(g)!==grams[i]).length,
      modelG:grams.reduce((sum,v)=>sum+v,payloadG)+(cell?cell.mass.grams:0)};
    return {version:1,record,mass,timesMs:times,channels:p.channels.select(signals),
      candidate:{scale:candidate.options.scale,program:E.capture(candidate).program},A,B,
      replayMatched:true,control:{pushN:0,beforeMs:before,afterMs:probesAfter[responseIndex],
        before:control.before,after:control.after,changed:differences}};
  }

  // Keep the simulated export deliberately distinct from an instrument log.
  function csv(report) {
    const header=report?['simulation',...columns]:columns;
    const rows=(report?revisions:['']).flatMap(k=>times.map((ms,i)=>[
      ...(report?[k]:[]),ms,...signals.map(id=>report?report[k].data[id][i]:'')
    ].join(',')));
    return [header.join(','),...rows,''].join('\r\n');
  }
  function read(text) {
    const table=M.parse(text);
    check(E.same(table.columns,columns),'Use the blank DUO template with the original column names and units.');
    check(E.same(table.rows.map(row=>row[0]),times),'Provide every 10 ms from 1450 through 6360 ms.');
    const data=Object.fromEntries(signals.map((id,i)=>[id,table.rows.map(row=>row[i+1])]));
    check(Object.values(data).every(v=>v.every(Number.isFinite)),'Fill every reading. Missing values cannot be scored.');
    for (const id of ['normal/0','normal/1','feed/servo-supply/ma','slip/0','slip/1'])
      check(data[id].every((v,i,a)=>v>=0 && (!id.startsWith('slip/') || !i || v>=a[i-1])),
        'Check signs and cumulative slip in '+id+'.');
    return data;
  }

  function register(report,protocol,now=Date.now()) {
    const book={version:1,id:report.record.snapshot.circuit.id,reference:report,protocol,registered:now,trials:[]};
    validate(book,book.id);
    return book;
  }
  function validate(book,id) {
    check(book?.id===id && book.version===1 && book.reference?.version===1 &&
      Number.isSafeInteger(book.registered) && book.registered>0 && Array.isArray(book.trials) && book.trials.length<=12,
      'Invalid DUO validation record. Use up to 12 runs.');
    E.validate(book.reference.record,id);
    const {basis,setup,limits,minChange}=book.protocol;
    check(Number.isFinite(minChange) && minChange>0,'Set a positive minimum useful reduction in peak roll.');
    check(text(basis,500) && text(setup,500),'Describe the test setup and how you determined the limits.');
    for (const {key,label,unit} of metrics) {
      const pair=limits[key];
      check(Number.isFinite(pair?.limit) && Number.isFinite(pair?.uncertainty) &&
        pair.limit>pair.uncertainty && pair.uncertainty>0 && (unit!=='ms' || pair.uncertainty>=10),
        label+' needs a limit greater than its positive uncertainty. Allow at least 10 ms for timing.');
    }
    const seen=new Set(),logs=[];
    for (const t of book.trials) {
      check(t.physical===true && revisions.includes(t.gait) && text(t.name,64) && text(t.notes,240) &&
        Number.isSafeInteger(t.saved) && t.saved>=book.registered && /^\d{4}-\d\d-\d\d$/.test(t.date) &&
        Number.isFinite(Date.parse(t.date)) && new Date(t.date).toISOString().slice(0,10)===t.date &&
        t.date>=day(book.registered) && t.date<=day(t.saved),
        'Confirm a new independent physical run. Enter gait, run ID, instruments, conditions and date since registration.');
      const data=read(t.text);
      check(!seen.has(t.name.trim()) && !logs.some(other=>E.same(other,data)),'Duplicate run ID or recording.');
      check(!revisions.some(k=>signals.every(id=>data[id].every((v,i)=>
        Math.abs(book.reference[k].data[id][i]-v)<=1e-6))),'A simulation cannot serve as physical evidence.');
      logs.push(data);
      seen.add(t.name.trim());
    }
    return logs;
  }
  function day(ms) {
    const d=new Date(ms);
    return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
  }
  function open(vfs,id) {
    return DeckFiles.simulation(vfs,id,'validation',{
      empty:()=>null,validate:b=>validate(b,id),unavailable:'Reload validation evidence first.',
      changed:'Evidence changed in another tab. Reload before continuing.'
    });
  }

  function residuals(expected,actual) {
    const errors={},worst={};
    for (const {key,ids} of metrics) {
      for (const id of ids) expected[id].forEach((value,i)=>{
        const error=Math.abs(value-actual[id][i]);
        if (error<=(errors[key]??-1)) return;
        errors[key]=error;
        worst[key]={id,ms:times[i],expected:value,actual:actual[id][i]};
      });
    }
    const a=response(expected),b=response(actual);
    errors.response=a===null || b===null?null:Math.abs(a-b);
    const offsets=[];
    let mismatch=false;
    for (const id of ['normal/0','normal/1']) {
      const x=contact(expected[id]),y=contact(actual[id]);
      if (x.start!==y.start || x.events.length!==y.events.length) mismatch=true;
      else x.events.forEach((v,i)=>offsets.push(v-y.events[i]));
    }
    errors.contact=mismatch?'mismatch':offsets.length?maximum(offsets):null;
    return {errors,worst};
  }
  // Score again from raw data. Never take a pass flag from disk. Require
  // a fresh reproduction of both programs, settings and predictions.
  function assess(report,book,calibration) {
    const gap=report.B.summary.peak-report.A.summary.peak;
    const pending={gap,status:'Physical validation pending',decision:'Inconclusive',trials:[]};
    if (!book) return pending;
    check(E.same(book.reference,report),'The circuit, simulator or settings differ from registration. Restore the original or use a new circuit copy.');
    const logs=validate(book,report.record.snapshot.circuit.id);
    check(calibration?.id===book.id && Array.isArray(calibration.trials),'Reload calibration records.');
    const fit=calibration.trials.filter(t=>t.role==='fit' && signals.includes(t.metric));
    const trials=logs.map((data,i)=>{
      const {gait,name}=book.trials[i];
      check(!fit.some(t=>t.points.length>=2 && t.points.every(([ms,v])=>data[t.metric][times.indexOf(ms)]===v)),
        'This recording overlaps calibration data. Reserve independent trials.');
      return {name,gait,...residuals(report[gait].data,data),peak:maximum(data.roll)};
    });
    const bounds={},counts={};
    let failed=false,missing=false,untimed=false;
    for (const gait of revisions) {
      const group=trials.filter(t=>t.gait===gait);
      counts[gait]=group.length;
      if (!group.length) continue;
      const result=bounds[gait]={};
      for (const {key} of metrics) {
        const {uncertainty,limit}=book.protocol.limits[key];
        const values=group.map(t=>t.errors[key]);
        if (values.includes('mismatch')) {failed=true;result[key]='mismatch';}
        else {
          const finite=values.filter(Number.isFinite);
          if (finite.length<values.length) {
            if (key==='contact') untimed=true;
            else missing=true;
          }
          result[key]=finite.length?Math.max(...finite)+uncertainty:null;
          if (result[key]>limit) failed=true;
        }
      }
    }
    const result={...pending,trials,bounds,counts,untimed};
    if (failed) result.status='Outside registered limits';
    else if (counts.A>=2 && counts.B>=2) {
      result.status=missing?'Inconclusive · no response onset':untimed?
        'Within limits for sustained contact only · transition timing untested':'Within limits for the recorded conditions';
      result.margin=bounds.A.roll+bounds.B.roll;
      result.minChange=book.protocol.minChange;
      if (!missing && Math.abs(gap)>result.margin+result.minChange)
        result.decision=(gap>0?'A':'B')+' has lower sampled peak roll under the tested conditions';
    }
    return result;
  }

  return {supports,metrics,times,setup,run,csv,read,register,assess,open};
})();
