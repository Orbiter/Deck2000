'use strict';

// The same readers run on a displayed frame and inside the offline worker.
// Channel IDs are persistent. Net numbers, array indices and conversion
// factors are private to this particular plan and never come from the VFS.
function DeckChannels(r,traces=[]) {
  const outputs=new Map(),readers=new Map(),degrees=180/Math.PI;
  const bit=value=>typeof value==='boolean'?Number(value):null;
  let group='Motion';
  function add(id,label,unit,get,scale=1) {
    if (outputs.has(id)) throw Error('Duplicate observation channel '+id+'.');
    outputs.set(id,Object.freeze({id,label,unit,group}));
    readers.set(id,frame=>{
      const raw=get(frame);
      if (!Number.isFinite(raw)) return null;
      const value=raw*scale;
      return Number.isFinite(value)?value:null;
    });
  }
  function read(id,frame) {
    const reader=readers.get(id);
    if (!reader) throw Error('Unknown observation channel '+id+'.');
    return frame?reader(frame):null;
  }
  // Missing conversions, floating pins and unknown loads stay missing.
  // Only the device itself can turn such a reading into a measured zero.
  function select(ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length>outputs.size ||
        new Set(ids).size!==ids.length || Array.from(ids).some(id=>!readers.has(id)))
      throw Error('Invalid observation channels.');
    return ids.map(id=>outputs.get(id));
  }
  function fields(id,get,rows) {
    for (const [key,label,unit,scale] of rows)
      add(id+'/'+key,id+' · '+label,unit,f=>get(f)?.[key],scale);
  }

  const mobile=r.mobile;
  if (mobile?.enabled) {
    const {kind}=mobile;
    if (kind!=='rover') add('forward','Forward displacement','mm',f=>f.mobile?.distance);
    if (kind==='pip') for (const [key,label,unit] of [
      ['flight','Height','mm'],['peak','Peak height','mm'],['lean','Lean','°'],['lift','Cam lift','mm'],
      ['work','Spring energy','mJ'],['hops','Hop count','hops'],['phase','Cam','°'],['load','Cam load','mN·m']])
      add('pip/'+key,label,unit,f=>f.mobile?.[key],key==='lean'?degrees:1);
    if (kind==='stride') {
      for (const k of ['pitch','roll','yaw']) add(k,'Body '+k,'°',f=>f.mobile?.[k],degrees);
      mobile.legs.forEach(({name},i)=>fields(name,f=>f.mobile?.feet?.[i],[['slip','slip','mm'],['force','force','N']]));
      add('right','Right displacement','mm',f=>f.mobile?.x);
      add('contacts','Feet down','feet',f=>f.mobile?.contacts);
    }
    if (kind==='rover') add('blocked','Time blocked','s',f=>f.mobile?.blocked);
  }
  if (r.leg) {
    for (const [k,label,unit] of [['force','Ground force','N'],['peakForce','Peak ground force','N'],['peakError','Peak joint error','°']])
      add('leg/'+k,label,unit,f=>f.leg?.[k]);
    if (r.leg.side==='robot') {
      for (const [i,name] of ['roll','pitch'].entries()) {
        add(name,'Body '+name,'°',f=>f.leg?.attitude?.[i]);
        add('slip/'+i,(i?'Right':'Left')+' foot slip','mm',f=>f.leg?.slip?.[i]);
        add('normal/'+i,(i?'Right':'Left')+' foot load','N',f=>f.leg?.normal?.[i]);
        add('ground/'+i,(i?'Right':'Left')+' foot contact height','mm',f=>f.leg?.groundMm?.[i]);
        add('clearance/'+i,(i?'Right':'Left')+' foot clearance','mm',f=>f.leg?.clearanceMm?.[i]);
      }
      add('forward','Forward position','mm',f=>f.leg?.position?.[1],-1);
      add('height','Torso height','mm',f=>f.leg?.position?.[2]);
      add('peakRoll','Peak roll','°',f=>f.leg?.peakRoll);
      add('peakPitch','Peak pitch','°',f=>f.leg?.peakPitch);
    } else {
      for (const k of ['travel','lift','stroke']) add('leg/'+k,'Foot '+k,'mm',f=>f.leg?.[k]);
    }
  }
  if (r.duo) for (const [i,label] of ['roll','pitch','roll rate'].entries())
    add('imu/'+i,'IMU · '+label,i===2?'°/s':'°',f=>f.invalid || !f.calibration && !f.feedback?null:f.observed?.[i]);

  if (r.duo) {
    group='DUO controller';
    if (r.leg?.side==='robot') add('duo/trim','Program roll correction','°',f=>f.leg?.trimDeg);
    add('duo/calibration','Calibration samples','samples',f=>f.calibration);
    add('duo/feedback','Feedback samples','samples',f=>f.feedback);
    add('duo/released','Released PWM channels','channels',f=>f.released);
    add('duo/complete','Program complete','state',f=>bit(f.phase==='Complete'));
    for (const [i,{id}] of r.servos.entries())
      add(id+'/command',id+' · commanded pulse','µs',f=>f.servos?.[i]?.command);
  }

  group='Servos';
  const shaft=[['angle','shaft angle','°'],['speed','speed','°/s'],['torque','torque','mN·m']];
  if (r.leg) r.fixture.motors.forEach((id,i)=>{
    for (const [k,label,unit] of shaft) add(id+'/'+k,id+' · '+label,unit,f=>f.leg?.[k]?.[i]);
  });
  r.drives?.forEach(({id},i)=>fields(id,f=>f.servos?.[i],[...shaft,
    ['turns','travel','rev'],['work','positive work','J'],['stallMs','near stall','ms'],
    ['target','shaft target','°'],['peakTorque','peak torque','mN·m']]));
  r.servos?.forEach(({id},i)=>fields(id,f=>f.servos?.[i],[
    ['width','pulse width','µs'],['period','pulse period','µs'],['count','pulse count','pulses']]));

  if (r.mechanism?.spatial && r.mechanism.properties.massKg) {
    group='Rigid bodies';
    function vector(id,label,key,unit,get) {
      for (const [i,axis] of [...'XYZ'].entries())
        add(id+'/'+key+axis,label+' '+axis,unit,f=>get(f)?.[key]?.[i]);
    }
    const total=f=>f.rigid;
    vector('rigid','Center of mass','center','mm',total);
    vector('rigid','Center velocity','speed','mm/s',total);
    vector('rigid','Base rate','rate','°/s',total);
    vector('rigid','Angular momentum','angular','mN·m·s',total);
    vector('rigid','Applied force','force','N',total);
    vector('rigid','Applied torque','torque','mN·m',total);
    add('rigid/kinetic','Link kinetic energy','mJ',f=>f.rigid?.kinetic);
    add('rigid/potential','Gravitational energy','mJ',f=>f.rigid?.potential);
    for (const [i,link] of r.mechanism.links.filter(l=>l.massKg).entries()) {
      const prefix='link/'+link.id,name=link.id==='@base'?'Base':link.id;
      const get=f=>f.rigid?.links[i];
      vector(prefix,name+' · center','center','mm',get);
      vector(prefix,name+' · speed','speed','mm/s',get);
      vector(prefix,name+' · rate','rate','°/s',get);
      add(prefix+'/kinetic',name+' · kinetic energy','mJ',f=>get(f)?.kinetic);
    }
  }
  const shapes=r.terrain?.objects.filter(o=>o.kind==='ball' || o.kind==='contact').sort((a,b)=>a.id-b.id);
  if (shapes?.length) {
    group='Collisions';
    const scene=f=>f.environment?.collisions;
    add('collision/count','Contact starts','events',f=>scene(f)?.count);
    add('collision/active','Active contacts','pairs',f=>scene(f)?.contacts.length);
    add('collision/peak','Peak normal impulse per step','mN·s',f=>scene(f)?.peak);
    for (const [i,o] of shapes.entries()) {
      const prefix='object/'+o.id+'/',label=(o.kind==='ball'?'Ball ':'Contact ')+o.id+' · ';
      const get=f=>scene(f)?.objects[i];
      for (const [k,d] of [...'XYZ'].entries()) {
        add(prefix+'center'+d,label+d,'mm',f=>get(f)?.center[k]);
        add(prefix+'speed'+d,label+'velocity '+d,'mm/s',f=>get(f)?.velocity[k]);
        add(prefix+'spin'+d,label+'spin '+d,'°/s',f=>get(f)?.spin[k],degrees);
      }
      add(prefix+'hits',label+'contact starts','events',f=>get(f)?.hits);
      add(prefix+'impulse',label+'total normal impulse','mN·s',f=>get(f)?.impulse);
      if (o.kind==='ball') add(prefix+'kinetic',label+'kinetic energy','mJ',f=>get(f)?.kinetic);
    }
  }
  group='Drivetrain';
  if (r.dc?.rover) {
    for (const [id,label,unit,key,scale] of [
      ['forward','Forward displacement','mm','y',-1],['right','Right displacement','mm','x'],
      ['speed','Forward speed','mm/s','speed',1000],['heading','Heading','°','yaw',degrees],
      ['distance','Path length','mm','distance'],
      ...r.terrain?[['rise','Axle height','mm','z'],['grade','Uphill angle','°','pitch',-degrees],
        ['crossSlope','Cross slope','°','roll',degrees]]:[]])
      add(id,label,unit,f=>f.drivetrain?.body?.[key],scale);
  }
  r.dc?.channels.forEach(({key,encoder,def},i)=>{
    fields(key,f=>f.drivetrain?.motors?.[i],[
      ['rpm','rpm','rpm'],['turns','turns','rev'],['current','current','mA'],['torque','torque','mN·m'],
      ['slip','slip','mm'],['stallMs','stallMs','ms'],['peak','peak current','mA'],['effort','signed drive','%',100],
      ...encoder.length?[['count','encoder edges','edges']]:[],
      ...def==='motor_n20_m4_55'?[['mm','screw travel','mm']]:[]]);
  });

  group='Sensors';
  r.sensors?.forEach(({id,kind},i)=>{
    const value=f=>f.environment?.sensors?.[i]?.value;
    const sensor=(key,label,unit,get=value,scale)=>add(id+'/'+key,id+' · '+label,unit,get,scale);
    if (kind==='sonar' || kind==='range') sensor('range','distance','mm');
    if (kind==='light') sensor('lux','illuminance','lx');
    if (kind==='angle') sensor('angle','magnet angle','°',value,360/4096);
    if (kind==='pressure') {
      sensor('temperature','sampled temperature','°C',f=>value(f)?.[0]);
      sensor('pressure','sampled pressure','hPa',f=>value(f)?.[1]);
    }
    if (kind==='compass') for (const [j,axis] of ['X','Y','Z'].entries())
      sensor('field'+axis,'field '+axis,'µT',f=>value(f)?.[j]);
    if (['rain','sound','vibration','pir'].includes(kind)) sensor('active','active','0/1',f=>bit(value(f)));
  });
  for (const [i,axis] of ['X','Y','Z'].entries()) {
    if (r.mode==='imu') {
      add('imu/gyro'+axis,'Gyro input '+axis,'°/s',f=>f.gyro?.[i]);
      // The Nano bus monitor records bytes actually received by the sketch.
      // An edited sketch may program a different range, so keep raw counts.
      add('imu/counts'+axis,'Gyro register '+axis,'counts',f=>{
        const reg=0x43+2*i;
        const t=f.transactions?.findLast(t=>t.read && t.ack && t.register<=reg && reg+1<t.register+t.bytes.length);
        if (!t) return null;
        const j=reg-t.register;
        return (t.bytes[j]<<24 | t.bytes[j+1]<<16)>>16;
      });
    }
    for (const {id} of r.imus||(r.imuId?[{id:r.imuId}]:[])) {
      add(id+'/gyro'+axis,id+' · angular rate '+axis,'°/s',f=>f.inertial?.[id]?.gyro[i]);
      add(id+'/accel'+axis,id+' · acceleration '+axis,'g',f=>f.inertial?.[id]?.accel[i]);
    }
  }
  if (r.outputNet!=null) add('motion','Motion detected','0/1',f=>bit(f.out));

  group='Instruments';
  const instruments={
    adc:[['counts','ADC counts','counts'],['volts','sampled voltage','V']],
    shunt:[['volts','bus voltage','V'],['ma','shunt current','mA'],['mw','load power','mW']],
    pd:[['volts','contract','V']],pca:[['frequency','PWM frequency','Hz']],
    ldo:[['input','input voltage','V'],['output','output voltage','V']],
    fan:[['duty','duty','%'],['speed','relative speed','%']],
    relay:[['energized','energized','0/1']],
    sts:[['position','position','counts'],['goal','goal','counts'],['errors','packet errors','errors']]
  };
  function instrument({id},kind) {
    fields(id,f=>f.instrumentData?.[id],instruments[kind]);
  }
  for (const device of r.instruments||[]) instrument(device,device.kind);
  for (const kind of ['ldo','fan','relay','sts']) if (r[kind]) instrument(r[kind],kind);

  group='Interfaces';
  const io=r.io;
  if (io?.uart) {
    const {id,kind}=io.uart;
    fields(id,f=>f.comm?.uart,[['sent','bytes sent','bytes'],['received','bytes received','bytes'],
      ['overruns','receive overruns','bytes']]);
    if (kind==='gnss') {
      const position=f=>f.comm?.uart?.position;
      add(id+'/fix',id+' · position fix','0/1',f=>bit(position(f)?.fix));
      fields(id,f=>position(f)?.fix?position(f):null,[['lat','latitude','°'],['lon','longitude','°']]);
    } else {
      fields(id,f=>f.comm?.uart,[['errors','packet errors','errors'],['volume','volume','steps']]);
      add(id+'/playing',id+' · playing','0/1',f=>bit(f.comm?.uart?.playing));
    }
  }
  for (const key of ['tx','rx']) if (io?.[key])
    fields(io[key].id,f=>f.comm?.[key],[['count','radio frames','frames'],['word','word','code']]);
  r.panels?.forEach(({id},i)=>add(id+'/frames',id+' · latched words','words',f=>f.screens?.[i]?.frames));
  for (const kind of ['digits','pixels','tft']) if (io?.[kind])
    fields(io[kind].id,f=>f.visual?.[kind],[['frames','frames','frames']]);
  for (const kind of ['lcd','cyd']) if (io?.[kind]) {
    const {id}=io[kind];
    fields(id,f=>f.displays?.find(d=>d.id===id),[['writes','display writes','writes']]);
  }
  if (r.oled) add(r.oled.id+'/on',r.oled.id+' · display enabled','0/1',f=>bit(f.oled?.on));
  for (const {id,label,unit,value} of r.connectionTest?.checks||[]) add(id,label,unit,()=>value);
  const media=r.connectionTest?.media;
  if (media) {
    add('media/frame','Synthetic frame','frames',f=>f.media?.frame);
    if (media!=='CSI') for (const [i,key] of ['X','Y'].entries())
      add('media/touch'+key,'Touch '+key,'%',f=>f.media?.touch?.[i]);
  }

  group='Power';
  // A subtotal can look more efficient than a complete design. Never
  // expose partial totals as objectives, constraints or measurements.
  const complete=r.power?.sources.map((_,i)=>!r.power.loads.some(l=>l.feed===i && !l.off && l.baseMa==null))||[];
  if (complete.length && complete.every(Boolean)) {
    add('energy','Total energy','mWh',f=>f.power?.mwh);
    add('watts','Mean power','mW',f=>f.power?.avg);
    add('power','Instantaneous power','mW',f=>f.power?.mw);
  }
  r.power?.sources.forEach((s,i)=>{
    if (!complete[i]) return;
    for (const [key,label,unit] of [
      ...s.feedback?[['volts','terminal voltage','V'],['minV','minimum voltage','V']]:[],
      ['avg','mean current','mA'],['ma','current','mA'],['peak','peak current','mA'],['mwh','energy','mWh']])
      add('feed/'+s.id+'/'+key,s.label+' · '+label,unit,f=>f.power?.feeds?.[i]?.[key]);
  });
  r.power?.loads.forEach(({id,kind,feed,baseMa,off},i)=>{
    if (baseMa==null && !off) return;
    // The solver numbers network loads by feed order. Persist the supply
    // identity instead so the channel still names the same branch on replan.
    const source=r.power.sources[feed];
    const network=kind==='network',label=network?source.label+(r.electrical?' · Transient network':' · DC network'):id;
    const prefix=network?'network/'+source.id:'load/'+id;
    for (const [key,name,unit] of [['ma','load current','mA'],['mwh','load energy','mWh']])
      add(prefix+'/'+key,label+' · '+name,unit,f=>f.power?.loads?.[i]?.[key]);
  });
  if (r.electrical) {
    group='Electrical';
    add('electrical/stored','Stored energy','mJ',f=>f.electrical?.storedMj);
    add('electrical/loss','Branch losses','mW',f=>f.electrical?.lossMw);
    if (r.drive!=null) add('electrical/lead','Test lead current','mA',f=>f.electrical?.leadMa);
  }
  const branches=[...r.leds||[],...r.resistors||[],...r.capacitors||[]];
  for (const [i,{id,farad,henry}] of branches.entries()) {
    const branch=(key,name,unit)=>add(id+'/'+key,id+' · '+name,unit,f=>f.readings?.[i]?.[key]);
    branch('ma','branch current','mA');
    if (branches[i].track) branch('ohm','track resistance','Ω');
    if (!r.electrical) continue;
    branch('volts','terminal voltage','V');
    branch('mw','terminal power','mW');
    branch('lossMw','loss','mW');
    branch('heatMj','dissipated energy','mJ');
    branch('peakMa','peak absolute current','mA');
    if (farad || henry) branch('storedMj','stored energy','mJ');
    if (farad) {
      branch('capacitorV','capacitor voltage','V');
      branch('chargeUc','charge','µC');
    }
  }

  group='Signals';
  for (const [i,{id,kind,adc}] of (r.controls||[]).entries()) {
    if (kind==='closed') add(id+'/closed',id+' · Switch closed','0/1',f=>bit(f.operating?.[i]));
    else add(id+'/wiperPercent',id+' · Wiper position','%',f=>f.operating?.[i]);
    if (adc!=null) add(id+'/adc',id+' · Last '+r.labels[adc]+' sample','counts',f=>f.adc?.[adc]);
  }
  const seen=new Set();
  for (const {id,net} of [...traces,...(r.testPoints||[])]) {
    if (seen.has(id) || r.connectionTest && !Object.hasOwn(r.rails,net)) continue;
    seen.add(id);
    add('voltage/'+id,id+' · voltage','V',f=>voltage(net,f));
  }
  function voltage(net,frame) {
    if (r.outputNet!=null) {
      if (net===r.outputNet) return frame.out==null?null:frame.out?3.3:0;
      if (net===r.inputNet) return null;
    }
    return frame.voltage?.[net]??null;
  }
  return {outputs,read,select,voltage};
}

// Both the experiment host and its worker check the same virtual sample times.
function DeckObservationTimes(times,end) {
  return Array.isArray(times) && times.length>=1 && times.length<=500 &&
    Array.from(times).every((t,i)=>Number.isInteger(t) && t>=0 && t<=end && (!i || times[i-1]<t));
}
