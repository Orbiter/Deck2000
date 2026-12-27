'use strict';

// Only these typed, instance-addressed values can change a running network.
// Topology and component ratings always come from the validated plan.
function DeckOperatingInput(value) {
  if (!value || typeof value!=='object' || Array.isArray(value) || typeof value.id!=='string' ||
      !Object.hasOwn(value,'id') || Object.keys(value).length!==2) return;
  if (Object.hasOwn(value,'closed') && typeof value.closed==='boolean') return 'closed';
  if (Object.hasOwn(value,'wiperPercent') && Number.isFinite(value.wiperPercent) &&
      value.wiperPercent>=0 && value.wiperPercent<=100) return 'wiperPercent';
}

// Keep branch identities for transient history. Only the solver uses a
// finite contact resistance at the stops. The rating follows actual travel.
function DeckSetTrack(resistors,control,wiperPercent) {
  const {id,resistanceOhm,powerW}=control;
  const halves=resistors.filter(b=>b.track===id);
  if (halves.length!==2) throw Error('The potentiometer mapping changed.');
  DeckTrackSplit({resistanceOhm,wiperPercent}).forEach((ohm,i)=>{
    halves[i].ohm=Math.max(.001,ohm);
    if (powerW && ohm>0) halves[i].watts=powerW*(ohm/resistanceOhm);
    else delete halves[i].watts;
  });
}

// Values belonging to a physical part live on the circuit. Solver choices,
// capacitor series resistance and optional winding models live on the run.
const DeckElectrical=(()=>{
  const defaults=Object.freeze({version:1,stepUs:100,esrOhm:1,leadOhm:0,windings:Object.freeze([])});
  const steps=[10,20,50,100,200,500];
  const within=(v,a,b)=>Number.isFinite(v) && v>=a && v<=b;
  // Keep the tap as a real network node. Loading it changes both the
  // terminal voltage and branch currents.
  function tracks(r,resolved,pots,trace) {
    for (const p of pots) {
      const {resistanceOhm:total,powerW:watts}=p.parameters||{};
      if (!within(total,.01,1e10)) throw Error('Set the track resistance from 0.01 Ω to 10 GΩ for '+p.id+'.');
      if (watts!==undefined && !(Number.isFinite(watts) && watts>0)) throw Error('Check the track power rating on '+p.id+'.');
      const [a,tap,b]=['1','2','3'].map(pin=>resolved.net(p,pin));
      if (r.logic) {
        const ends=[r.rails[a],r.rails[b]];
        const supply=ends.includes(r.logic) || ends.includes(3.3);
        if (!ends.includes(0) || !supply || tap in r.rails)
          throw Error('Connect '+p.id+' across ground and the logic supply. Keep its wiper off the rails.');
      }
      const control={id:p.id,kind:'wiperPercent',initial:p.parameters.wiperPercent,net:tap,resistanceOhm:total,powerW:watts};
      (r.controls??=[]).push(control);
      r.resistors.push({id:p.id+':1–2',track:p.id,a,b:tap},{id:p.id+':2–3',track:p.id,a:tap,b});
      DeckSetTrack(r.resistors,control,control.initial);
      trace(p,'2',p.id+' · Wiper');
    }
    if (r.leds.length+r.resistors.length>64) throw Error('Use up to 64 passive branches. A potentiometer uses two.');
  }
  function validate(config,parts) {
    if (!config || config.version!==1 || Object.keys(config).some(k=>!Object.hasOwn(defaults,k)) ||
        !steps.includes(config.stepUs) || !within(config.esrOhm,.001,10000) ||
        !within(config.leadOhm,0,1e6) || !Array.isArray(config.windings) || config.windings.length>32)
      throw Error('Check the electrical step, capacitor ESR and test lead resistance.');
    const seen=new Set();
    for (const w of config.windings) {
      if (!w || !within(w.mH,.001,100000) || Object.keys(w).length!==2 || seen.has(w.id) ||
          !parts.some(p=>p.id===w.id && p.definition==='resistor'))
        throw Error('Assign each winding to one resistor and use 0.001–100000 mH. Reset electrical settings if a part was removed.');
      seen.add(w.id);
    }
  }
  function attach(r,resolved,caps,options,settings) {
    const {net,parts}=resolved;
    const cfg=options?.electrical??defaults;
    if (options?.electrical!==undefined) validate(options.electrical,parts);
    if (!caps.length && options?.electrical===undefined) return;
    if (r.panels.length && !r.logic) throw Error('Use component mode for a transient circuit with a display.');
    if (cfg.leadOhm && r.drive==null) throw Error('Lead resistance requires the virtual test lead. Reset electrical settings.');
    const count=caps.length+r.leds.length+r.resistors.length;
    if (!count) throw Error('Add a passive branch or reset the electrical settings.');
    if (count>64) throw Error('Use up to 64 passive branches.');
    const capacitors=caps.map(p=>{
      const polarized=p.definition==='polarized-capacitor';
      const a=net(p,polarized?'+':'1'),b=net(p,polarized?'−':'2');
      const {capacitanceF:farad,ratingV}=p.parameters||{};
      if (!within(farad,1e-12,10)) throw Error('Set capacitance in farads for '+p.id+' (1 pF to 10 F).');
      if (ratingV!==undefined && !within(ratingV,.001,1e6)) throw Error('Check the voltage rating on '+p.id+'.');
      if (a===b) throw Error(p.id+' is bypassed. Separate its leads.');
      const v=r.rails[a]-r.rails[b];
      if (polarized && v<0) throw Error(p.id+' is reverse biased. Check capacitor polarity.');
      if (ratingV!=null && Math.abs(v)>ratingV) throw Error(p.id+' exceeds its voltage rating.');
      return {id:p.id,a,b,farad,polarized,ratingV};
    });
    for (const w of cfg.windings) {
      const branch=r.resistors.find(b=>b.id===w.id);
      if (!branch) throw Error('The winding needs a modeled resistor branch.');
      branch.henry=w.mH*.001;
    }
    for (const b of r.resistors) {
      if (!within(b.ohm,.001,1e10)) throw Error('Set resistance between 0.001 Ω and 10 GΩ for '+b.id+'.');
      const watts=parts.find(p=>p.id===b.id)?.parameters?.powerW;
      if (watts!==undefined) {
        if (!Number.isFinite(watts) || watts<=0) throw Error('Check the power rating on '+b.id+'.');
        b.watts=watts;
      }
    }
    r.capacitors=capacitors;
    r.electrical=settings.electrical=cfg;
    if (r.drive!=null && cfg.leadOhm) r.leadSource=-1; // private source boundary, outside resolved net indices
    r.testPoints??=[];
    const seen=new Set(r.testPoints.map(p=>p.net));
    for (const p of [...capacitors,...r.resistors,...r.leds]) {
      for (const n of [p.a,p.b]) {
        if (seen.has(n) || r.rails[n]===0) continue;
        seen.add(n);
        const id=resolved.group(n).pins.find(k=>k.startsWith(p.id+'/'));
        if (id) r.testPoints.push({id,net:n});
      }
    }
  }
  return {defaults,steps,validate,tracks,attach};
})();

// Backward Euler companion branches. The nodal solve and LED active set
// are shared with the static network. Storage changes only on accepted
// time intervals. A source transition solves at zero elapsed time first.
function DeckTransient(spec,solve,publish) {
  const {stepUs,esrOhm,leadOhm}=spec.electrical;
  const {leds,resistors,capacitors}=spec;
  const branches=[...leds,...resistors,...capacitors];
  const history=new Map(branches.map(p=>[p,{v:0,i:0,peak:0,loss:0}]));
  // The compact chart samples one branch at 1 ms. The signal recorder
  // still has the full solver edges and each part has its own channels.
  const focus=capacitors[0]||resistors.find(p=>p.henry)||branches[0];
  const focusIndex=branches.indexOf(focus);
  const trace=[],notes=new Set();
  let time=0,fixed,extra=[],summary;
  function compute(at) {
    const dt=(at-time)*1e-6;
    const active=resistors.map(p=>{
      if (!p.henry) return p;
      const i=history.get(p).i;
      if (!dt) return {...p,ohm:Infinity,amp:i};
      const z=p.henry/dt;
      return {...p,ohm:p.ohm+z,drop:-z*i};
    });
    for (const p of capacitors) active.push({...p,ohm:esrOhm+dt/p.farad,drop:history.get(p).v});
    active.push(...extra);
    const {volts,relative,islands}=solve(fixed,active);
    const paths=active.slice();
    let stored=0,dissipation=0;
    const readings=branches.map((p,index)=>{
      const s=history.get(p),diode=index<leds.length;
      const b=active[index-leds.length];
      // Reference offsets cancel within one island. An inactive diode
      // between separate islands has no defined voltage across it.
      if (islands.get(p.a)!==islands.get(p.b)) {
        notes.add(p.id+' has an open path. Check both leads and the return.');
        return {id:p.id,led:diode,lit:false,ma:null,volts:null,mw:null,lossMw:0,
          peakMa:s.peak*1000,heatMj:s.loss*1000,storedMj:0,floating:true};
      }
      const dv=relative[p.a]-relative[p.b];
      const i=diode?Math.max(0,dv-2)/10:b.amp??((dv-(b.drop||0))/b.ohm);
      if (!Number.isFinite(i) || Math.abs(i)>1e6 || !Number.isFinite(dv) || Math.abs(dv)>1e9)
        throw Error('Unstable transient at '+p.id+'. Check for a winding without a discharge path.');
      if (p.farad) {
        s.v+=dt*i/p.farad;
        if (p.polarized && (dv<-.001 || s.v<-.001)) throw Error(p.id+' is reverse biased at '+(at/1000).toFixed(3)+' ms. Check polarity.');
        if (p.ratingV && Math.max(Math.abs(dv),Math.abs(s.v))>p.ratingV+1e-7)
          throw Error(p.id+' exceeds its '+p.ratingV+' V rating at '+(at/1000).toFixed(3)+' ms.');
      }
      if (diode && dv<-.01) notes.add(p.id+' is reverse biased.');
      if (diode && p.a===p.b) notes.add(p.id+' is bypassed.');
      const open=volts[p.a]==null || volts[p.b]==null;
      if (open) notes.add(p.id+' has a floating terminal. Absolute voltage is unknown.');
      const loss=diode?dv*i:i*i*(p.ohm||esrOhm);
      if (p.watts && loss>p.watts) notes.add(p.id+' exceeded its '+p.watts+' W rating.');
      const energy=p.farad ? .5*p.farad*s.v*s.v : p.henry ? .5*p.henry*i*i : 0;
      s.i=i;
      s.loss+=loss*dt;
      s.peak=Math.max(s.peak,Math.abs(i));
      dissipation+=loss;stored+=energy;
      if (!diode) paths[index-leds.length]={...b,ma:1000*i};
      return {id:p.id,led:diode,lit:diode && i>1e-6,ma:i*1000,volts:dv,mw:dv*i*1000,lossMw:loss*1000,
        peakMa:s.peak*1000,heatMj:s.loss*1000,storedMj:energy*1000,floating:open,
        ...(p.farad?{chargeUc:p.farad*s.v*1e6,capacitorV:s.v}:{})};
    });
    const leadMa=spec.drive==null?null:spec.leadSource!=null?
      (fixed[spec.leadSource]==null?0:1000*(fixed[spec.leadSource]-volts[spec.drive])/leadOhm):
      readings.reduce((sum,r,i)=>sum+(r.ma??0)*((branches[i].a===spec.drive)-(branches[i].b===spec.drive)),0);
    if (focus && at%1000===0) {
      const row=readings[focusIndex];
      if (trace.at(-1)?.[0]===at/1000) trace.pop();
      trace.push([at/1000,row.volts,row.ma]);
      if (trace.length>321) trace.shift();
    }
    summary={storedMj:1000*stored,lossMw:1000*dissipation,leadMa,focus:focus?.id};
    time=at;
    publish(at/1000,fixed,volts,paths,readings,[...notes].join(' '));
  }
  function advance(ms,gridOnly=false) {
    let end=Math.round(ms*1e6)/1000;
    if (end<time-1e-6) throw Error('Electrical time moved backwards.');
    if (!fixed) return;
    // Inspecting a suspended instruction must not introduce another
    // integration interval. Reads and source changes still solve exactly
    // at the event, even between two ordinary grid points.
    if (gridOnly) end=Math.floor(end/stepUs)*stepUs;
    while (time<end) compute(Math.min(end,(Math.floor(time/stepUs)+1)*stepUs));
  }
  function connect(ms,sources,bias) {
    advance(ms);
    fixed={...sources};extra=[...bias];
    if (spec.leadSource!=null && spec.drive in fixed) {
      fixed[spec.leadSource]=fixed[spec.drive];
      delete fixed[spec.drive];
      extra.push({a:spec.leadSource,b:spec.drive,ohm:leadOhm});
    }
    compute(time);
  }
  return {advance,connect,snapshot:()=>({...summary,trace:trace.slice()})};
}
