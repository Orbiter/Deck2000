'use strict';

// Resolve the supported USB bench from contacts, including the header posts.
// Never bridge a fuse or rail in the circuit document.
function DeckDuoPlan(base,lib,fault,options) {
  const {document:doc,find}=base;
  const {controller,outputs}=DeckRobotConfigs.duo;
  const target=DeckCapabilities.current(options.duoTarget??controller)?.board?.duo;
  const mode=target?.mode??'duo',fail=problem=>({mode,problem});
  if (!target) return fail('Select a supported virtual DUO controller.');
  const host=find(controller), gyros=find('electronics_mpu6050_gy521_compact');
  const range=find('electronics_vl53l0x'), usb=find('usb'), supply=find('power');
  const servos=find('motor_sg90'), fuses=find('fuse');
  if (doc.scope==='continuity') return fail('Keep a continuity test unpowered.');
  if (![host,gyros,range,usb,supply].every(a=>a.length===1) || servos.length!==outputs.length || fuses.length!==1+outputs.length ||
      supply[0].parameters?.voltageV!==4.8)
    return fail('DUO needs one USB-powered Pico 2, GY-521, range sensor, six SG90s and its separate fused 4.8 V supply.');
  const whole=options.leg?.side==='robot', playback=whole && options.leg.playback;
  const faults=[['identity','Wrong IMU identity'],['sda','Open IMU SDA'],['scl','Open IMU SCL'],
    ['moving','Motion during calibration'],['tilt','Excessive tilt · 24°'],['rate','Excessive rate · 120°/s'],
    ['invalid','Invalid gravity vector'],['deadline','Missed deadline · 61 ms'],['loss','Lose IMU during feedback']]
    .filter(([id])=>!playback || !['tilt','rate','invalid','deadline'].includes(id));
  if (whole) faults.push(['break-sda','Open SDA at the timed push']);
  const failure=faults.some(([key])=>options.failure===key)?options.failure:'identity';
  const cycles=!playback && [1,2,3,4].includes(options.cycles)?options.cycles:1;
  const scale=!playback && [0,.25,.5,.75,1].includes(options.scale)?options.scale:.25;
  const pico=host[0], imu=gyros[0], tof=range[0];
  const opened=fault && (failure==='sda'?'4':failure==='scl'?'3':null);
  const resolved=opened?base.openContact(imu,opened):base;
  const {net,occupied}=resolved;
  const pin=no=>net(pico,no);
  const problem=DeckWiringProblem(resolved,mode);
  if (problem) return {mode,problem,resolved};
  if (!resolved.cabled(pico,'usb',usb[0],'usb'))
    return fail('Connect USB to the Pico 2. Keep the battery holder disconnected.');
  const {pins}=DeckCapabilities.device(lib.version,pico.definition).board;
  const {g,v,five,sda,scl}=lib.definitions[pico.definition].routes;
  const gnd=pin(g), logic=pin(v), vbus=pin(five), positive=net(supply[0],'+');
  if (new Set([gnd,logic,vbus,positive]).size!==4 || net(supply[0],'−')!==gnd)
    return fail('Check the common return and isolate the three positive supply rails.');
  if (net(imu,'1')!==vbus || net(imu,'2')!==gnd || net(tof,'1')!==logic || net(tof,'2')!==gnd)
    return fail('Check the GY-521 and range sensor supplies, ground clips and explicit rail links.');
  const ad=net(imu,'7');
  if (ad!==gnd && ad!==logic) return fail('Check the IMU AD0 reference.');
  const rails={[gnd]:0,[logic]:3.3,[vbus]:5,[positive]:4.8};
  // One undivided input to the main fuse, then six distinct protected branches.
  const ends=resolved.fuses.map(({a,b})=>[a,b]);
  const main=ends.filter(pair=>pair.includes(positive));
  if (main.length!==1) return fail('Check the main servo fuse and supply connection.');
  const distribution=main[0].find(n=>n!==positive);
  const branches=ends.filter(pair=>pair!==main[0]);
  const loads=branches.map(pair=>pair.find(n=>n!==distribution));
  if (distribution==null || distribution in rails || !branches.every(p=>p.includes(distribution)) ||
      loads.some(n=>n==null || n in rails) || new Set(loads).size!==outputs.length ||
      !loads.every(n=>servos.some(s=>net(s,'+')===n)) || servos.some(s=>net(s,'GND')!==gnd))
    return fail('Check all six servo returns and individual fuse paths. Do not bypass or join branches.');
  for (const n of [distribution,...loads]) rails[n]=4.8;

  // Keep the actual socket nets, including moved or disconnected leads.
  // Map in harness order, not numeric GPIO order (e.g. BCM27 before BCM22).
  const contacts=Object.fromEntries(outputs.map((n,i)=>[target.outputs[i],pins[n]]));
  const labels=Object.fromEntries(target.outputs.map(n=>[n,target.bridge?'PWM CH'+n:DeckCapabilities.gpioLabel(target.kind,n)]));
  const gpio=Object.fromEntries(Object.entries(contacts).map(([gp,no])=>[gp,pin(no)]));
  const supported=[sda,scl,g,v,five,...Object.values(contacts)];
  const signals=[...Object.values(gpio),pin(sda),pin(scl)];
  for (const no of Object.keys(lib.definitions[pico.definition].contacts))
    if (!supported.includes(no) && occupied.has(pin(no))) return fail('Pico 2 contact '+no+' is outside this bench.');
  if (new Set(signals).size!==outputs.length+2 || signals.some(n=>n in rails))
    return fail('Separate Pico 2 PWM, I²C and supply contacts.');
  const bus=[['SDA',sda,'4'],['SCL',scl,'3']].map(([name,no,pad])=>({
    name,upstream:pin(no),downstream:net(imu,pad),range:net(tof,pad),
    connected:pin(no)===net(imu,pad)
  }));
  const pads=bus.flatMap(l=>[l.downstream,l.range]);
  if (pads.some(n=>n in rails || Object.values(gpio).includes(n)) ||
      bus[0].downstream===bus[1].downstream || bus[0].range===bus[1].range)
    return fail('Check sensor bus lines for shorts.');
  const inputs=servos.map(p=>({id:p.id,input:net(p,'PWM')}));
  if (inputs.some(s=>s.input in rails || pads.includes(s.input) || bus.some(l=>l.upstream===s.input)))
    return fail('Separate servo inputs from the I²C and power lines.');
  const traces=inputs.map(p=>({id:p.id+'/PWM',name:p.id,net:p.input}));
  const routing={mode,duo:target,labels,imuId:imu.id,cycles,scale,fault:fault?failure:null,rails,gpio,contacts,servos:inputs,bus,
    address:ad===gnd?0x68:0x69,leds:[],resistors:[],panels:[]};
  let mechanical=Object.values(DeckLegFixtures).every(f=>f.motors.every(id=>inputs.some(s=>s.id===id)));
  routing.sensors=[{id:tof.id,kind:'range',address:41}];
  const mount=DeckTorso.members.find(m=>m.instance.id==='range').instance;
  routing.rangeMount=mount.position;
  const settings={failure,cycles,scale};
  if (target.id!==controller) settings.duoTarget=target.id;
  if (options.guard) {
    settings.guard=true;
    routing.guard=!playback;
  }
  if (options.assembly) {
    try {
      const rig=DeckMechanism.attach(options.assembly,resolved,routing,settings);
      const build=DeckDuoAssembly(rig,pico,imu,tof);
      routing.rangeMount=build.range.position;
      routing.rangeDir=DeckPhysical.axes(build.range.rotation)[2];
      mechanical=true;
      if (options.leg) {
        const fixture=routing.fixture=build.fixture(options.leg.side);
        const grams=fixture.groups.slice(whole?0:1).map(DeckPhysical.groupGrams);
        // Keep explicit calibration on an unchanged group. Any change to
        // its calculated mass resets that group to its new physical value.
        const old=options.leg;
        const leg={...old,assemblyGrams:grams,grams:grams.map((v,i)=>
          old.assemblyGrams?.[i]===v?old.grams?.[i]:v)};
        if (!(whole?DeckRobotSettings:DeckLegSettings).valid(leg))
          throw Error('DUO settings or group masses exceed the supported solver range.');
        settings.leg=routing.leg=leg;
      }
    } catch (e) {return fail(e.message);}
  } else if (options.leg && mechanical) {
    if (!(whole?DeckRobotSettings:DeckLegSettings).valid(options.leg)) return fail('Invalid DUO mechanical settings.');
    settings.leg=routing.leg=options.leg;
    routing.fixture=whole?DeckRobotSettings.fixture():DeckLegFixtures[options.leg.side];
  }
  if (whole && routing.fixture) routing.fixture=DeckRobotSettings.withCell(routing.fixture);
  return {mode,controller:pico.id,supported,resolved,routing,traces,faults,mechanical,options:settings};
}

// The four-bar closure and sole contact points are specific to DUO. Keep
// those constraints, but rebuild the rigid groups from the user's snapshot.
// No geometry, inertias or actuator assignments are written to the preset.
function DeckDuoAssembly(rig,pico,imu,tof) {
  const bodies=new Map(rig.bodies.map(b=>[b.id,b]));
  const byBody=new Map(rig.bindings.map(b=>[b.body,b.device]));
  const bound=device=>bodies.get(rig.bindings.find(b=>b.device===device.id)?.body);
  const gyro=bound(imu),range=bound(tof);
  if (!gyro || !range || !bound(pico)) throw Error('Assign the Pico 2, IMU and range sensor to the DUO body.');
  const ref=DeckRobotSettings.fixture(),groupOf=new Map();
  const structural=new Map();
  for (const leg of Object.values(DeckLegFixtures)) for (const group of leg.groups)
    for (const {instance} of group.members) structural.set(instance.id,instance);
  for (const group of ref.groups) for (const {instance} of group.members)
    if (structural.has(instance.id)) groupOf.set(instance.id,group.id);
  for (const [id,base] of structural) {
    const b=bodies.get(id);
    if (!b || b.part!==base.part || b.helper!==base.helper || b.variant ||
        ['position','rotation'].some(field=>base[field].some((n,i)=>Math.abs(n-b[field][i])>1e-5)))
      throw Error('Restore '+id+' to its DUO placement. The four-bar solver needs the original leg geometry.');
  }
  for (const j of rig.joints) {
    if (j.kind!=='fixed') throw Error('DUO uses its six linkage axes. Use fixed attachments for additional bodies.');
    const parent=groupOf.get(j.parent)||'torso';
    if (structural.has(j.child)) {
      if (j.parent && groupOf.get(j.child)!==parent) throw Error('Cannot rigidly join separate DUO links.');
    } else groupOf.set(j.child,parent);
  }
  if ([gyro,range,bound(pico)].some(b=>groupOf.get(b.id)!=='torso'))
    throw Error('Keep the DUO controller and sensors on the torso.');
  const drives=ref.motors.map(id=>byBody.get(id));
  if (drives.some(id=>!id)) throw Error('Assign a wired servo to each of the six DUO drives.');
  function fixture(side) {
    const robot=side==='robot';
    if (!robot && !['left','right'].includes(side)) throw Error('Choose a DUO leg or the complete robot.');
    const base=robot?ref:DeckLegFixtures[side];
    const groups=base.groups.map(g=>{
      const key=robot?g.id:side+'-'+g.id;
      const list=g.id==='support'?g.members.map(m=>bodies.get(m.instance.id)):
        rig.bodies.filter(b=>groupOf.get(b.id)===key);
      const properties=DeckPhysical.properties(list);
      const missing=properties.unknown.concat(properties.approximate);
      if (missing.length || !properties.massKg)
        throw Error('DUO needs mass and geometry for '+(missing.join(', ')||key)+'. Check the body editor.');
      return {...g,...properties,members:list.map(instance=>({instance})),
        sources:list.map(b=>b.id+' · '+b.mass.status)};
    });
    return {...base,personal:true,groups,motors:base.motors.map(id=>byBody.get(id)),
      imu:gyro.position,imuAxes:DeckPhysical.axes(gyro.rotation)};
  }
  return {range,fixture};
}
