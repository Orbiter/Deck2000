'use strict';

// Values are simulation inputs in mA, never component limits. The sources
// and simplifying assumptions for the defaults are listed in CIRCUITS.md.
// [supply terminal, current at rest, current at full activity, activity].
const DeckPowerSettings=(()=>{
  const profiles={
    adc:['1',null],shunt:['1',null],ldo:['1',null],pd:['VIN',null],pca:['L5',null],
    relay:['VCC',null,null,'energized'],fan:['+',null,null,'full speed'],stsBridge:['DC +',null],
    pi:[null,null],nano:[null,19],pico:[null,12.427],esp32:[null,60],esp8266:[null,null],esp12e:[null,null],cyd:[null,null],
    imu:['1',3.9],range:['1',.006,19,'ranging'],light:['1',.00001,.12,'converting'],sonar:['1',15],pir:['VCC',.05,.2,'triggered'],
    angle:['1',6.5],pressure:['5',.0001,.65,'converting'],compass:['1',.003,.85,'200 Hz at OSR 512'],
    sound:['VCC',null],rain:['4',null],vibration:['J2.3',null],
    oled:['2',1,39,'all pixels'],lcd:['3',null],tft:['2',null],
    matrix:['1',.15,155,'max intensity'],digits:['3',1,40,'all segments'],
    pixels:['+5V',1,60,'white per pixel'],
    radioTX:['2',0,20,'DATA high'],radioRX:['1',null],gnss:['1',29],
    player:['1',null,null,'playing'],amp:['6',null,null,'playing'],
    encoder:['4',null],drv:['10',1.7],tb:['1',null],tbLogic:['2',1.1],l9110:['3',null]
  };
  const servo={idleMa:4,freeMa:50,stallMa:550};
  const sourceFields={limitMa:['Current budget (mA)',1e6],capacityMah:['Usable capacity (mAh)',1e8],
    resistanceOhm:['Series resistance (Ω)',10000],cutoffV:['Stop below (V)',1000],stopMa:['Stop above (mA)',1e6]};
  function validate(cfg,parts) {
    const bounded=(v,max=1e6)=>Number.isFinite(v) && v>=0 && v<=max;
    const validKeys=(v,keys)=>v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).every(k=>keys.includes(k));
    if (!validKeys(cfg,['sources','loads','servo'])) throw Error('Invalid power settings.');
    for (const kind of ['sources','loads']) {
      const rows=cfg[kind]===undefined?[]:cfg[kind];
      if (!Array.isArray(rows) || new Set(rows.map(a=>a?.id)).size!==rows.length)
        throw Error('Duplicate or invalid power settings.');
      for (const row of rows) {
        if (typeof row?.id!=='string') throw Error('Missing power setting ID.');
        const part=parts.find(p=>p.id===row.id || kind==='loads' &&
          p.definition==='electronics_tb6612fng' && p.id+'/logic'===row.id);
        if (kind==='sources') {
          if (!validKeys(row,['id','feedback',...Object.keys(sourceFields)]) ||
              'feedback' in row && typeof row.feedback!=='boolean' ||
              row.id!=='@lead' && !['power','usb'].includes(part?.definition))
            throw Error('Unknown power source.');
          for (const [k,[label,max]] of Object.entries(sourceFields)) if (k in row &&
              (!bounded(row[k],max) || !row[k] && k!=='resistanceOhm'))
            throw Error(label+' must be '+(k==='resistanceOhm'?'zero or positive':'positive')+' and at most '+max+'.');
        } else if (!part || !validKeys(row,['id','baseMa','fullMa','measured']) || !bounded(row.baseMa) ||
            typeof row.measured!=='boolean' || 'fullMa' in row && (!bounded(row.fullMa) || row.fullMa<row.baseMa))
          throw Error('Use 0–1000000 mA and keep the active current at or above the idle value.');
      }
    }
    const s=cfg.servo;
    if (s!==undefined && (!validKeys(s,Object.keys(servo)) || !Object.keys(servo).every(k=>bounded(s[k],5000)) ||
        s.idleMa>s.freeMa || !s.freeMa || s.freeMa>=s.stallMa))
      throw Error('Use 0 ≤ idle ≤ moving < stalled ≤ 5000 mA, with a positive moving current.');
  }
  return {profiles,sourceFields,servo,validate};
})();

// Follow the already validated, state-specific power nets. Equal voltages
// are not grounds for merging sources. A fuse passes one source identity.
function DeckPowerPlan(doc,lib,state,plan,options) {
  if (plan.problem || !plan.routing) return plan;
  try {
    const cfg=options.power===undefined?{}:options.power,r=plan.routing,rails=r.rails||plan.rails;
    DeckPowerSettings.validate(cfg,doc.instances);
    const parts=doc.instances.filter(p=>!p.disconnectedIn?.includes(state));
    const host=parts.find(p=>p.id===plan.controller);
    const net=(p,k)=>plan.index.get(p.id+'/'+k);
    const sources=[],loads=[],owners={},usb=new Map();
    function supply(id,label,v,assumed=false) {
      if (!(Number.isFinite(v) && v>0)) throw Error('Power source voltage missing at '+id+'.');
      const saved=cfg.sources?.find(x=>x.id===id);
      if (saved?.feedback && saved.cutoffV>v) throw Error('Stop voltage exceeds the nominal '+v+' V at '+id+'.');
      return sources.push({id,label,v,assumed,...saved})-1;
    }
    if (r.drive!=null) owners[r.drive]=supply('@lead','Test lead',5);
    for (const p of parts) {
      if (p.definition==='power') {
        const n=net(p,'+');
        owners[n]=supply(p.id,p.label||p.id,rails[n],p.parameters?.voltageV==null);
      }
      if (p.definition==='usb') {
        const cable=doc.links.find(l=>l.kind==='cable' && [l.a,l.b].some(a=>a[0]===p.id));
        const board=cable && [cable.a,cable.b].find(a=>a[0]!==p.id)?.[0];
        usb.set(board,supply(p.id,board===host?.id?'Controller USB':r.instruments?.some(d=>d.id===board)?'PD source':'Display USB',5));
      }
    }
    const labels=sources.map(s=>s.label);
    for (const s of sources) if (labels.indexOf(s.label)!==labels.lastIndexOf(s.label)) s.label+=' · '+s.id;
    const fuses=parts.filter(p=>p.definition==='fuse').map(p=>[net(p,1),net(p,2)]);
    for (let pass=0;pass<fuses.length;pass++) for (const [a,b] of fuses) {
      if (a in owners) owners[b]=owners[a];
      else if (b in owners) owners[a]=owners[b];
    }
    if (r.supply && !r.supply.closed) {
      const sw=parts.find(p=>p.definition==='electronics_kcd1');
      const feed=owners[net(sw,'tab0')];
      owners[r.supply.output]=feed;
      sources[feed].switchOpen=true;
    }
    if (r.pip) {
      // The four 5 V branches, independent face and Pico VSYS share a
      // lossless regulator. Only the servo bank has its own source.
      owners[r.pip.output]=owners[r.pip.input];
      for (const [a,b] of fuses) if (a===r.pip.output) owners[b]=owners[a];
    }
    const main=r.controllerSupply!=null?owners[r.controllerSupply]:r.pip?owners[r.pip.input]:host?(usb.get(host.id)??owners[net(host,'J1.21')]):0;
    if (r.pca) owners[r.pca.bus]=owners[r.pca.supply];
    if (r.ldo) owners[r.ldo.output]=owners[r.ldo.input];
    for (const [n,v] of Object.entries(rails)) if (v>0 && !(n in owners)) owners[n]=main;
    for (const n of Object.values(r.gpio||{})) if (!(n in owners)) owners[n]=main;
    function add(id,label,feed,v,kind,values) {
      if (!sources[feed]) throw Error('Cannot resolve power for '+id+'.');
      loads.push({id,label,feed,v,kind,...values});
    }
    const unpowered=n=>!!r.supply && !r.supply.closed && r.supply.output===n;
    function reference(p,id,label,kind) {
      const [pin,baseMa,fullMa,activity]=DeckPowerSettings.profiles[kind];
      const n=pin?net(p,pin):null,feed=pin?owners[n]:usb.get(p.id)??main;
      const v=r.pip && !pin?5:rails[n]??sources[feed]?.v;
      const idle=kind==='tbLogic' && v===5?1.5:baseMa;
      const override=cfg.loads?.find(x=>x.id===id);
      if (override && !!activity!==('fullMa' in override)) throw Error('Check current values for '+id+'.');
      const count=kind==='pixels'?r.io.pixels.rows*r.io.pixels.cols:1;
      add(id,label,feed,v,kind,{baseMa:idle,fullMa,activity,count,off:unpowered(n),editable:true,
        origin:override?.measured?'Measured input':override?'User estimate':baseMa==null?'Unknown':'Estimate',...override});
      return feed;
    }
    for (const p of parts) {
      const device=DeckBehaviors.device(lib.version,p.definition);
      // The Hall sensors take logic power independently of the winding.
      const kind=p.definition==='motor_n20_encoder'?'encoder':device.kind;
      const label=kind==='encoder'?'Hall encoder':kind==='cyd'?
        (r.pip?'Independent face · USB':'ESP32 display · I²C text firmware'):p.label||device.label;
      if (DeckPowerSettings.profiles[kind]) {
        const feed=reference(p,p.id,kind==='tb'?label+' · VM':label,kind);
        if (kind==='tb') reference(p,p.id+'/logic',label+' · VCC','tbLogic');
        if (kind==='matrix') owners[net(p,8)]=feed;
        if (kind==='sonar') owners[net(p,3)]=feed;
      } else if (kind==='servo' || kind==='rds') {
        const custom=r.drives?.find(d=>d.id===p.id && d.stallMa);
        const {idleMa,freeMa,stallMa}=custom||(kind==='rds'?{idleMa:null}:cfg.servo||DeckPowerSettings.servo);
        const omitted=r.leg && !r.fixture.motors.includes(p.id);
        add(p.id,p.id,owners[net(p,'+')],kind==='rds'?5:4.8,kind,{baseMa:omitted?null:idleMa,freeMa,stallMa,
          origin:omitted?'Outside leg model':custom?'Servo settings':kind==='rds'?'Unknown':cfg.servo?'User estimate':'Trial SG90'});
      } else if (kind==='buffer' || kind==='lvc') {
        for (const channel of lib.definitions[p.definition].channels)
          owners[net(p,channel.output)]=owners[net(p,14)];
      }
    }
    for (const ch of r.dc?.channels||[]) {
      const feed=owners[ch.supplyNet];
      for (const n of ch.out) owners[n]=feed;
      add('@motor/'+ch.key,ch.key,feed,ch.v,'motor',{baseMa:0,off:unpowered(ch.supplyNet),origin:'Motor model'});
    }
    // Account for branch current only at driven boundaries, once per feed.
    if (r.resistors?.length || r.leds?.length || r.pulls && Object.keys(r.pulls).length || r.button || plan.mode==='esp32' || plan.mode==='pi' || r.softwarePWM) {
      sources.forEach(({v},i)=>add('@dc'+i,'LEDs & resistors',i,v,'network',{baseMa:0,origin:'DC solver'}));
    }
    for (const row of cfg.loads||[]) if (parts.some(p=>p.id===row.id.split('/')[0]) &&
        !loads.some(l=>l.editable && l.id===row.id)) throw Error('No current reference for '+row.id+'.');
    for (const [i,s] of sources.entries()) if (s.feedback)
      s.suspended=loads.some(l=>l.feed===i && !l.off && l.baseMa==null);
    r.power={sources,loads,owners,main,...(r.ldo?{ldo:r.ldo}:{})};
    plan.options={...plan.options,powerVersion:cfg.sources?.some(s=>s.feedback)?2:1,...(options.power?{power:cfg}:{})};
    return plan;
  } catch (e) {return {mode:plan.mode,support:plan.support,problem:e.message};}
}

// Events from the GPIO, actuator and device solvers can arrive in different
// orders. Merge by virtual time before integrating. Zero-length transitions
// contribute neither a peak nor energy. No rendered frame is a time source.
function DeckPower(spec) {
  const {sources,loads,owners,main,ldo}=spec;
  const inputs=sources.map(s=>({v:s.v,volts:s.v,min:s.v,ratio:1,peak:0,charge:0,energy:0,ma:0,
    overMs:0,limit:s.limitMa,unknown:0,window:0,slope:0,integral:0,trace:[],low:s.v}));
  const meters=new Map(),events=[],history=[];
  const circuits=[];
  let ms=0,peak=0,energy=0,bin=0,next=20;
  for (const load of loads) {
    const supply=inputs[load.feed],unknown=load.baseMa==null && !load.off;
    if (unknown) supply.unknown++;
    const ma=unknown?null:load.off?0:load.baseMa*(load.count||1);
    const meter={load,ma,last:ma,energy:0,peak:0,slope:0,lastSlope:0};
    meters.set(load.id,meter);
    if (load.kind==='network') circuits.push(meter);
  }
  inputs.forEach((s,i)=>{s.feedback=!!sources[i].feedback && !s.unknown;});
  const active=inputs.filter(s=>s.feedback);
  const ratio=id=>inputs[meters.get(id)?.load.feed]?.ratio??1;
  // A linear regulator draws the output current plus its own separately
  // editable quiescent draw. Above dropout the output stays regulated.
  function voltage(net,v) {
    const source=inputs[owners[net]??main];
    if (ldo && +net===ldo.output) return Math.max(0,Math.min(v,source.volts-ldo.dropout));
    return v>0?v*(source?.ratio??1):v;
  }
  function change(m,t,ma,slope=0) {
    if (!m || m.ma===null || m.load.off || ma===m.last && slope===m.lastSlope) return;
    if (!Number.isFinite(t) || !Number.isFinite(ma) || ma<0) throw Error('Invalid load on '+m.load.label+'.');
    m.last=ma;
    m.lastSlope=slope;
    events.push({t,m,ma,slope});
  }
  function set(id,t,ma,slope) {change(meters.get(id),t,ma,slope);}
  function activity(id,t,fraction) {
    const m=meters.get(id);
    if (!m || m.ma===null) return;
    const {baseMa,fullMa,count}=m.load;
    change(m,t,count*(baseMa+(fullMa-baseMa)*Math.max(0,Math.min(1,fraction))));
  }
  function servo(id,t,motor,torque,rate) {
    const m=meters.get(id);
    if (!m || m.ma===null) return;
    const {baseMa,freeMa,stallMa}=m.load;
    const effort=motor?.command!=null?Math.min(1,Math.abs(torque)/motor.stall):0;
    const moving=motor?.command!=null?Math.min(1-effort,Math.abs(rate)/motor.speed):0;
    const extra=(stallMa-baseMa)*effort+(freeMa-baseMa)*moving;
    change(m,t,baseMa+ratio(id)*extra,extra/m.load.v);
  }
  function dc(t,fixed,values,branches,leds) {
    if (!circuits.length) return;
    const draws=new Map(),ma=inputs.map(()=>0),slopes=inputs.map(()=>0);
    for (const {a,b,ohm} of branches.concat(leds)) {
      const dv=values[a]-values[b];
      if (!Number.isFinite(dv)) continue;
      const i=ohm?1000*dv/ohm:100*Math.max(0,dv-2);
      if (fixed[a]>0) draws.set(a,(draws.get(a)||0)+i);
      if (fixed[b]>0) draws.set(b,(draws.get(b)||0)-i);
      // Bound the incremental conductance seen at each driven boundary.
      // Keep the iteration stable even at a diode's conduction threshold.
      if (active.length) for (const n of [a,b]) if (fixed[n]>0) {
        const feed=owners[n]??main;
        if (!inputs[feed].volts) continue;
        if (ldo && n===ldo.output) continue;
        slopes[feed]+=1000/(ohm||10)*(fixed[n]/inputs[feed].volts)**2;
      }
    }
    for (const [n,current] of draws) {
      const feed=owners[n]??main;
      // Other lower-voltage rails use ideal conversion. No credit for backfeed.
      if (ldo && n===ldo.output) {
        ma[feed]+=Math.max(0,current);
        // Use the entire resistive path, including the series shunt.
        if (inputs[feed].volts-ldo.dropout<=fixed[n]) slopes[feed]+=Math.max(0,current)/fixed[n];
      } else if (inputs[feed].volts) ma[feed]+=Math.max(0,current)*fixed[n]/inputs[feed].volts;
    }
    circuits.forEach(m=>change(m,t,ma[m.load.feed],slopes[m.load.feed]));
  }
  function drive() {
    for (const s of inputs) s.ma=s.slope=0;
    for (const {ma,load,slope} of meters.values()) {
      const s=inputs[load.feed];
      if (ma) s.ma+=ma*load.v/s.v;
      if (slope) s.slope+=slope*(load.v/s.v)**2;
    }
    return inputs.reduce((mw,s)=>mw+s.volts*s.ma,0);
  }
  let mw=drive();
  function integrate(end) {
    const dt=end-ms;
    if (dt<=0) return;
    for (const m of meters.values()) if (m.ma!==null) {
      m.energy+=dt*m.ma*m.load.v*inputs[m.load.feed].ratio;
      m.peak=Math.max(m.peak,m.ma);
    }
    for (const s of inputs) {
      s.charge+=dt*s.ma;
      s.energy+=dt*s.ma*s.volts;
      if (s.feedback) {
        s.window+=dt*s.ma;
        s.integral+=dt*s.slope;
      }
      s.peak=Math.max(s.peak,s.ma);
      if (s.ma>s.limit) s.overMs+=dt;
    }
    peak=Math.max(peak,mw);
    energy+=dt*mw;
    while (next<=end) {
      bin+=(next-ms)*mw;
      history.push(bin/20);
      for (const s of active) {
        s.trace.push(s.low);
        if (s.trace.length>150) s.trace.shift();
        s.low=s.volts;
      }
      if (history.length>150) history.shift();
      bin=0;ms=next;next+=20;
    }
    bin+=(end-ms)*mw;
    ms=end;
  }
  function flush(now) {
    events.sort((a,b)=>a.t-b.t);
    let i=0;
    while (i<events.length && events[i].t<=now+1e-8) {
      const t=events[i].t;
      integrate(Math.min(t,now));
      do {
        const {m,ma,slope}=events[i++];
        m.ma=ma;m.slope=slope;
      } while (i<events.length && events[i].t===t);
      mw=drive();
    }
    events.splice(0,i);
    integrate(now);
  }

  // One causal supply update per fixed electrical interval, never per
  // repaint. I and G are the preceding interval's mean current (mA) and
  // incremental conductance (mA/V). Solve V = Voc - R·(I + G·ΔV)/1000
  // about the held terminal voltage. Stall slope includes back EMF at
  // fixed speed. Loads without a voltage law draw their reference current.
  let previous=0,trip=null;
  function tick(now) {
    if (trip || now<=previous) return;
    flush(now);
    const dt=now-previous;
    previous=now;
    let changed=false;
    for (const [i,s] of inputs.entries()) if (s.feedback) {
      const {id,label,resistanceOhm=0,stopMa,cutoffV,capacityMah}=sources[i];
      const ma=s.window/dt,g=s.integral/dt,r=resistanceOhm/1000;
      s.window=s.integral=0;
      const v=Math.max(0,Math.min(s.v,s.volts+(s.v-s.volts-r*ma)/(1+r*g)));
      if (Math.abs(v-s.volts)>1e-12 || !v) {
        changed=true;
        s.volts=v;
        s.ratio=v/s.v;
        s.min=Math.min(s.min,v);
        s.low=Math.min(s.low,v);
      }
      const reason=ma>stopMa?'Overcurrent':s.charge>=capacityMah*3600000?'Capacity exhausted':
        !v?'Voltage collapse':v<cutoffV?'Undervoltage':'';
      if (reason && !trip) {
        const detail=reason==='Overcurrent'?ma.toFixed(2)+' mA > '+stopMa+' mA':
          reason==='Capacity exhausted'?capacityMah+' mAh':v.toFixed(3)+' V'+(v?' < '+cutoffV+' V':'');
        trip={id,ms:now,ma,v,reason,message:reason+' · '+label+' · '+detail+' at '+now+' ms'};
      }
    }
    if (changed) mw=drive();
    return changed;
  }
  function snapshot(now) {
    flush(now);
    const feeds=inputs.map((s,i)=>{
      const {capacityMah,resistanceOhm}=sources[i];
      const mah=s.charge/3600000,avg=now?s.charge/now:0;
      const remaining=capacityMah==null || s.unknown?null:Math.max(0,capacityMah-mah);
      return {ma:s.ma,avg,peak:s.peak,mah,mw:s.ma*s.volts,mwh:s.energy/3600000,unknown:s.unknown,overMs:s.overMs,
        remaining,hours:remaining!=null && avg>0?remaining/avg:null,
        volts:s.volts,feedback:s.feedback,trace:s.trace.slice(),
        minV:s.feedback?s.min:resistanceOhm==null || s.unknown?null:Math.max(0,s.v-s.peak*resistanceOhm/1000)};
    });
    return {mw,trip,avg:now?energy/now:0,peak,mwh:energy/3600000,history:history.slice(),feeds,
      loads:Array.from(meters.values(),m=>({ma:m.ma,peak:m.ma==null?null:m.peak,
        volts:m.load.off?0:m.load.v*inputs[m.load.feed].ratio,
        mw:m.ma==null?null:m.ma*m.load.v*inputs[m.load.feed].ratio,mwh:m.ma==null?null:m.energy/3600000}))};
  }
  return {set,activity,servo,dc,snapshot,ratio,voltage,tick,feedback:!!active.length,get trip(){return trip;}};
}
