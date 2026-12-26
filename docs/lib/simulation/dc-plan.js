'use strict';

// Values at the gearbox output. The TT, #997 and #5133 rows use published
// motor data. Inertia, friction and all chassis parameters are estimates.
const DeckDCSettings=(()=>{
  const fields={
    rpm:['Free speed (rpm)',1,1500],torque:['Stall torque (mN·m)',1,2000],
    free:['Free current (mA)',0,5000],stall:['Stall current (mA)',1,10000],
    inertia:['Inertia (g·cm²)',10,20000],load:['Opposing load (mN·m)',0,2000],
    diameter:['Wheel diameter (mm)',10,250]
  };
  const geometry={
    mass:['Chassis and payload (g)',100,20000,600],track:['Wheel track (mm)',50,800,150],
    length:['Chassis length (mm)',60,1000,180],grip:['Tire friction',0,1.5,.7],
    rolling:['Rolling resistance',0,.2,.02],offset:['Sensor ahead of axle (mm)',-500,500,0]
  };
  const profiles={
    motor_tt_dual_shaft:['TT · 12215-48',3,110,27,120,450,110,65],
    motor_n20_encoder:['Pololu 5133',6,720,32.36,70,670,55,48],
    pip:['Pololu 997 · scaled to 5 V',5,175,196.133,100,1333.333,180,48],
    motor_n20:['N20',6,180,35,65,650,55,48],
    motor_n20_m4_55:['N20 · M4 × 0.7',6,100,45,65,650,45,48],
    motor_jgy370:['JGY-370',12,30,260,90,850,400,65],
    dual:['Generic DC',null,150,30,60,500,100,65]
  };
  function profile(definition,volts) {
    const [label,rated,rpm,torque,free,stall,inertia,diameter]=profiles[definition];
    const small=definition==='dual' && volts===5;
    return {label,rated,defaults:{rpm,torque:small?8:torque,free:small?25:free,stall:small?150:stall,
      inertia,diameter,load:0,side:'bench',reverse:false}};
  }
  function validate(d) {
    function bounded(obj,defs) {
      for (const [k,[name,min,max]] of Object.entries(defs))
        if (!Number.isFinite(obj?.[k]) || obj[k]<min || obj[k]>max) throw Error(name+' must be '+min+' to '+max+'.');
    }
    bounded(d,geometry);
    if (!Array.isArray(d.motors) || new Set(d.motors.map(m=>m?.key)).size!==d.motors.length)
      throw Error('Invalid DC motor list.');
    for (const m of d.motors) {
      bounded(m,fields);
      if (typeof m.key!=='string' || typeof m.reverse!=='boolean' || !['left','right','bench'].includes(m.side))
        throw Error('Invalid wheel assignment.');
      if (m.free>=m.stall) throw Error('Stall current must exceed free current.');
      if (m.torque*1e4/m.inertia/(m.rpm*Math.PI/30)>4000)
        throw Error('Motor response is too fast for this solver. Check inertia, torque and speed units.');
    }
  }
  function resolve(channels,raw) {
    if (raw!==undefined) validate(raw);
    const cfg=Object.fromEntries(Object.entries(geometry).map(([k,f])=>[k,raw?.[k]??f[3]]));
    cfg.motors=channels.map(c=>{
      const saved=raw?.motors.find(m=>m.key===c.key);
      return {...c.defaults,key:c.key,...saved};
    });
    validate(cfg);
    return cfg;
  }
  return {fields,geometry,profile,validate,resolve};
})();

// Only numeric constants in the generated simulation exercises may vary.
// An assigned source always supplies its own constants.
function DeckControlSettings(r,options,settings) {
  const fields=r.pip?{
    nod:['Head tilt (°)',-12,12,12,1],
    duration:['Drive duration (ms)',0,5000,1500,20]
  }:r.dc.rover && r.dc.stopAtRange && r.sensors.some(s=>s.kind==='sonar')?
    {forward:r.mode==='pico'?['Forward PWM (16-bit)',0,65534,42000,1]:['Forward PWM (8-bit)',0,254,165,1]}:{};
  const values={};
  for (const [k,[,lo,hi,initial,step]] of Object.entries(fields)) {
    const v=options.tuning?.[k]??initial;
    if (!Number.isInteger(v) || v<lo || v>hi || v%step!==0)
      throw Error('Invalid virtual program settings. Reset the drivetrain.');
    values[k]=v;
  }
  if (options.tuning && Object.keys(fields).length) settings.tuning=values;
  r.control={fields,values};
}

// Match both physical leads to exactly one H-bridge. No driver, channel,
// direction, encoder or GPIO is selected by the wiring guide name.
function DeckDCPlan({find,check,net,names,occupied,claim,signal,trace,rails,external,lib,routing:r,options,settings,implicit,buffers}) {
  const channels=[],loads=[],outputNets=new Set();
  const inputs=[],encoders=[],matched=new Set();
  const volts=(p,k,v)=>check(rails[net(p,k)]===v,'Check '+p.id+' pin '+k+' · expected '+v+' V.');
  const vm=(p,k)=>{
    const n=net(p,k);
    if (r.supply && n===r.supply.output) return r.supply.v;
    check(external.has(n),'Use an independent motor supply at '+p.id+'.');
    return rails[n];
  };
  for (const p of find('motor')) {
    const encoder=p.definition==='motor_n20_encoder';
    loads.push({p,key:p.id,a:encoder?'6':'A+',b:encoder?'5':'A−',encoder});
  }
  for (const p of find('pair')) for (const k of ['A','B'])
    loads.push({p,key:p.id+'/'+k,a:k+'+',b:k+'−'});
  const control=(p,k,logic=false)=>{
    const n=net(p,k);
    if (logic && (rails[n]===r.logic || rails[n]===0)) return {fixed:!!rails[n]};
    const pin=r.supply?signal(n,'DRV8833 input '+k,true):signal(n,p.id+' '+k);
    inputs.push(pin);
    trace(p,k,p.id+' · '+r.labels[pin]);
    return {pin};
  };
  let pullup=false;
  for (const kind of ['drv','tb','l9110']) for (const p of find(kind)) {
    const tb=kind==='tb',drv=kind==='drv',supply=tb?'1':drv?'10':'3',v=vm(p,supply);
    let enable={fixed:true};
    if (tb) {
      volts(p,'2',r.logic);volts(p,'3',0);volts(p,'16',0);
      if (occupied.has(net(p,'8'))) volts(p,'8',0);
      enable=control(p,'12',true);
    } else if (drv) {
      volts(p,'9',0);
      check(!occupied.has(net(p,'6')),'The DRV8833 fault output is outside this model.');
      if (occupied.has(net(p,'1'))) enable=control(p,'1',true);
      else pullup=true;
    } else volts(p,'4',0);
    check((r.pip?[5]:tb?[6,12]:drv?[3,6]:[5]).includes(v),'Check the motor voltage on '+p.id+'.');
    if (r.supply && !r.supply.closed) enable={fixed:false};
    const pairs=tb?[[4,5,11,10,9],[7,6,13,14,15]]:drv?[[2,3,12,11],[4,5,8,7]]:[[7,8,2,1],[9,10,6,5]];
    for (const [i,[one,two,in1,in2,pwm]] of pairs.entries()) {
      if (r.pip && i===1) continue; // Second channel grounded and outputs open.
      if (![one,two,in1,in2,pwm].some(k=>k && occupied.has(net(p,k)))) continue;
      const out=[net(p,one),net(p,two)],name=p.id+' · '+(i?'B':'A');
      for (const n of out) {
        check(!names.has(n),'Motor output cannot drive controller GPIO.');
        claim(n,name);outputNets.add(n);
      }
      const match=loads.filter(l=>out.includes(net(l.p,l.a)) || out.includes(net(l.p,l.b)));
      const m=match[0];
      check(match.length===1 && !matched.has(m.key) && out.includes(net(m.p,m.a)) && out.includes(net(m.p,m.b)) &&
        net(m.p,m.a)!==net(m.p,m.b),'Connect both '+name+' outputs to one motor.');
      matched.add(m.key);
      const def=m.p.definition,profile=DeckDCSettings.profile(r.pip?'pip':def,v);
      check(!profile.rated || profile.rated===v && kind!=='l9110' && !implicit.has(net(p,supply)),
        'Set the separate motor supply for '+m.key+' to '+profile.rated+' V on a supported driver.');
      const input=k=>{
        if (kind!=='l9110') return control(p,k);
        const n=net(p,k),buf=buffers.get(n);
        check(buf && buf.rail===net(p,supply),'Use the four enabled buffer channels on the same 5 V supply.');
        buffers.delete(n);
        const pin=signal(buf.n,name+' control');
        inputs.push(pin);trace(p,k,name+' · buffered '+r.labels[pin]);
        return {pin,buffer:n};
      };
      const a=input(in1),b=input(in2),gate=tb?control(p,pwm,true):{fixed:true};
      const encoder=[];
      if (m.encoder) {
        volts(m.p,'1',0);volts(m.p,'4',3.3);
        for (const k of ['3','2']) {
          const pin=signal(net(m.p,k),m.key+' encoder');
          encoders.push(pin);encoder.push(pin);
          trace(m.p,k,m.key+' · '+(k==='3'?'A':'B')+' · '+r.labels[pin]);
        }
      }
      trace(p,one,name+' · OUT1');trace(p,two,name+' · OUT2');
      if (def==='dual') profile.defaults.side=m.a==='A+'?'left':'right';
      channels.push({...profile,key:m.key,id:m.p.id,def,name,side:i?'right':'left',kind,v,supplyNet:net(p,supply),a,b,gate,enable,out,encoder,
        polarity:net(m.p,m.a)===out[0]?1:-1});
    }
  }
  check(!buffers.size && matched.size===loads.length && channels.length,'Connect each DC motor through a supported driver.');
  check(channels.length<=8,'Use up to eight DC motors.');
  check(![...r.resistors,...r.leds].some(p=>outputNets.has(p.a)||outputNets.has(p.b)),
    'Additional loads on motor outputs are unsupported.');
  if (r.supply) for (const ch of channels)
    ch.defaults.side=ch.side;
  const cfg=settings.drivetrain=DeckDCSettings.resolve(channels,options.drivetrain);
  const rover=['left','right'].every(side=>cfg.motors.some(m=>m.side===side));
  settings.dcVersion=1;
  if (options.stopAtRange || r.supply && options.stopAtRange!==false) {
    check(r.sensors.some(s=>['range','sonar'].includes(s.kind)),'The stop experiment needs its range sensor.');
    settings.stopAtRange=true;
  }
  const knownMass=options.assembly?.bodies?.reduce((sum,b)=>sum+(b.mass?.grams||0),0)||0;
  check(Number.isFinite(knownMass),'Check body masses in the mechanical model.');
  r.dc={channels,cfg,rover,supply:r.supply,knownMass,steering:rover && settings.stopAtRange===true && r.mode!=='pico',inputs,encoders,pullup,implicit:!!implicit.size,stopAtRange:!!settings.stopAtRange};
}

// A personal experiment uses the selected assembly's running gear. Keep
// its ESP32 wiring document and all model placements unchanged.
function DeckRoverExample(data,pick,model,lib) {
  const B=DeckBoard;
  data.source=pick.id;
  const mini=model.id==='rat01-mini',items=data.circuit.instances;
  const board=items.find(p=>p.id==='controller').definition;
  const nano=board==='electronics_arduino_nano_v3';
  const pins=lib.definitions[board].contacts;
  const pin=label=>['controller',Object.keys(pins).find(k=>pins[k].label===label)];
  const wire=(a,b)=>B.connect(data,lib,a,b);
  const control=nano?['D3','D5','D6','D11']:['GP8','GP9','GP10','GP11','GP12','GP13','GP14','GP15'];
  const power=B.add(data,lib,'power');
  items.find(p=>p.id===power).parameters={voltageV:mini?6:3};
  wire([power,'−'],pin('GND'));
  function install(id,definition) {
    items.push({id,definition});
    data.layout.positions[B.positionKey(id)]=[0,0];
  }
  for (const prefix of mini?['front-','rear-']:['']) {
    const driver=mini?prefix+'driver':'bridge';
    install(driver,'electronics_drv8833');
    wire([power,'+'],[driver,'10']);
    wire([power,'−'],[driver,'9']);
    for (const k of ['12','11','8','7']) wire(pin(control.shift()),[driver,k]);
    for (const [side,a,b] of [['left','2','3'],['right','4','5']]) {
      const id=prefix+side+'-motor';
      install(id,mini?'motor_n20':'motor_tt_dual_shaft');
      wire([driver,a],[id,'A+']);
      wire([driver,b],[id,'A−']);
    }
  }
  return DeckRoverSetup(data,model,lib);
}

// Use the same geometry and mass assumptions for the original switched
// circuits and the earlier Nano / Pico experiments.
function DeckRoverSetup(data,model,lib) {
  const mini=model.id==='rat01-mini';
  const assembly=DeckMechanism.capture(model,model.id,data.circuit.instances,DeckPages.entries);
  const options={components:true,assembly,stopAtRange:true,environment:{distance:950},mobile:{kind:'rover',enabled:true}};
  const prepared=DeckPlacement.prepare(data);
  const plan=DeckSimulation.plan(prepared.circuit,lib,prepared.circuit.states[0],false,options);
  if (plan.problem) throw Error(plan.problem);
  const cfg=plan.routing.dc.cfg;
  for (const m of cfg.motors) m.side=m.key.includes('left')?'left':'right';
  const wheels=assembly.bodies.filter(b=>mini?b.part==='tire_sport_048_048_014':b.helper==='wheel_tt_065');
  const xs=wheels.map(b=>b.position[0]);
  cfg.track=Math.max(...xs)-Math.min(...xs);
  cfg.offset=wheels.reduce((v,b)=>v+b.position[1],0)/wheels.length;
  cfg.mass=mini?240:model.id==='rat01'?450:300;
  prepared.layout.simulation={...options,drivetrain:cfg};
  return prepared;
}
