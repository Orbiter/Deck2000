'use strict';

// Applicability is tied to the definition in a specific catalog revision.
// A published wiring pairing alone does not establish executable support.
const DeckBehaviors = (() => {
  const nano='electronics_arduino_nano_v3', imu='electronics_mpu6050_gy521_compact';
  const names={bench:'DC test',motion:'Motion',blink:'Blink',matrix:'8×8 matrix',chain:'Matrix chain',
    duo:'duo.py',stride:'STRIDE',imu:'GY-521 gyro'};
  // The original demonstration programs remain available for exact matches.
  // Any other supported wiring is compiled as a collection of devices.
  function plan(base,library,fault,options) {
    if (library.version!==DeckCapabilities.version) return {problem:'No simulation models for catalog version '+library.version+'.'};
    const {document:doc,parts,state}=base;
    const inventory=DeckCapabilities.inventory(library.version,parts);
    const {get,has,find}=inventory;
    if (inventory.connectionTest(doc.scope)) return DeckFixturePlan(base,library,options,inventory);
    const servos=find('servo'),sensor=find('imu')[0];
    const screens=find('matrix').length;
    const hosts=inventory.hosts.length;
    const compose=()=>DeckComponents.plan(base,library,options,inventory);
    if (inventory.hosts.some(p=>!get(p).examples.length)) return compose();
    const {duo,stride}=DeckRobotConfigs;
    const preset=DeckRobotConfigs.dedicated(options.assembly?.source,parts);
    if (hosts && (options.components || options.assembly && !preset)) return compose();
    const mode=has('pico') && servos.length?duo.mode:sensor?'imu':servos.length?stride.mode:has('pir')?'motion':
      screens?(screens===1?'matrix':'chain'):has('nano')?'blink':'bench';
    const dedicated=options.leg || fault || mode==='duo' && has('range') && servos.length===duo.outputs.length;
    if (hosts===1 && !dedicated && (
        has('pico') || servos.length && servos.length!==stride.outputs.length || find('imu').length>1 ||
        find('pir').length>1 || screens>2 ||
        parts.some(p=>!get(p)?.examples.includes(mode)))) return compose();
    const unsupported=parts.filter(p=>!get(p)?.examples.includes(mode));
    const devices=[...new Set(parts.filter(p=>!get(p)?.board && !unsupported.includes(p))
      .map(p=>get(p).label))];
    const support={state,devices,missing:unsupported.map(p=>p.id),catalog:library.version,accuracy:'Unmeasured'};
    if (unsupported.length) {
      const {diagnostics}=base;
      support.connectivity=diagnostics.length?'Check wiring':'Resolved';
      return {support,problem:'No simulation model for '+support.missing.join(', ')+' in this combination.'};
    }
    const result=mode==='duo'?DeckDuoPlan(base,library,fault,options):
      mode==='stride' || mode==='imu' ? controllerPlan(mode,base,library,fault,options,servos,sensor)
      : mode==='motion'?DeckMotionPlan(base,library,fault)
      : DeckBreadboardPlan(base,library,fault,options,mode);
    if (result.problem && hosts===1 && !dedicated) {
      // A remap may be outside the bundled program but fully executable.
      const candidate=compose();
      if (!candidate.problem) return candidate;
    }
    const program=DeckCapabilities.firmware(result.mode??mode);
    support.program=result.routing?.guard?'DUO · obstacle stop':names[mode];
    if (result.routing?.leg) {
      support.devices.push(result.routing.leg.side==='robot'?'DUO · full body and mounted IMU':'DUO · '+result.routing.leg.side+' leg with fixed hip');
      if (result.routing.leg.playback) support.program='DUO · recorded pulse sequence';
      support.accuracy='Estimated mechanics · no hardware calibration';
    }
    support.runtime=DeckFirmware.label(result.mode??mode)??'DC solver';
    support.controller=mode==='duo'?DeckCapabilities.current(duo.controller).label:find('nano').length===1?DeckCapabilities.current(nano).label:null;
    if (result.routing?.duo) {
      const {duo:target,labels,contacts}=result.routing;
      support.controller=DeckCapabilities.current(target.id).label;
      support.pins=target.outputs.map(pin=>labels[pin]+' → socket '+contacts[pin]).join(', ');
      support.bus=['SDA','SCL'].map((name,i)=>name+' '+DeckCapabilities.gpioLabel(target.kind,target.wire[i])).join(' · ');
      if (!result.routing.leg?.playback) support.program=program.name+program.extension+(result.routing.guard?' · obstacle stop':'');
    }
    support.connectivity=result.problem?'Blocked':(result.resolved||base).diagnostics.length?'Check wiring':'Resolved';
    if (mode==='motion' && result.routing && result.routing.inputNet!==result.routing.outputNet)
      support.connectivity='D9 floating · sketch suspended';
    if (result.routing?.servos?.some(s=>!Object.values(result.routing.gpio).includes(s.input)))
      support.connectivity='Open servo input';
    if (result.routing?.bus?.some(l=>!l.connected || l.range!=null && l.upstream!==l.range))
      support.connectivity='Bus open or crossed';
    if ((program?.backend==='arduino-api' || program?.python) && typeof WebAssembly==='undefined')
      return {support,problem:'This sketch requires WebAssembly support.'};
    return {...result,support};
  }

  function controllerPlan(mode,base,lib,fault,options,servos,sensor) {
    const {document:doc,find}=base;
    const fail=problem=>({mode,problem});
    const host=find(nano)[0], adapter=find('level')[0], supply=find('power')[0];
    const stride=mode==='stride';
    if (doc.scope==='continuity') return fail('Keep a continuity test unpowered.');
    if (find(nano).length!==1 || find('usb').length!==1) return fail('Use one classic Nano V3 with a USB supply.');
    if (stride && (servos.length!==DeckRobotConfigs.stride.outputs.length || find('power').length!==1 || supply.parameters?.voltageV!==4.8))
      return fail('The STRIDE sketch uses eight SG90s and its separate 4.8 V supply. Choose STRIDE in the example menu.');
    if (!stride && (find(imu).length!==1 || find('level').length!==1))
      return fail('Use one GY-521 and one level converter in the Nano test.');

    const faults=stride ? servos.map(p=>[p.id,p.id+' PWM']) :
      [['sda','Open SDA'],['scl','Open SCL'],['address','AD0 high · 0x69']];
    const choice=faults.some(([key])=>key===options?.failure)?options.failure:
      stride?servos.at(-1).id:'sda';
    const target=stride ? choice+'/PWM' : sensor.id+'/'+({sda:'4',scl:'3',address:'7'}[choice]);
    const resolved=fault?base.openContact(target):base;
    const {net,usedLinks}=resolved;
    const pin=no=>net(host,no);
    const traces=[];
    const trace=(p,no,name)=>traces.push({name,id:p.id+'/'+no,net:net(p,no)});
    const problem=DeckWiringProblem(resolved,mode);
    if (problem) return {mode,problem,resolved};
    if (!resolved.cabled(host,'usb',find('usb')[0],'usb')) return fail('Connect the Nano USB cable.');
    const {railPins,pins}=DeckCapabilities.device(lib.version,host.definition).board;
    const {v,sda,scl}=lib.definitions[host.definition].routes;
    const ground=railPins[0].map(pin), high=railPins[5].map(pin);
    const rails={};
    for (const n of ground) rails[n]=0;
    for (const n of high) {
      if (n in rails) return fail('Nano supply shorted to ground.');
      rails[n]=5;
    }
    if (pin(v) in rails) return fail('Separate the Nano supply rails.');
    rails[pin(v)]=3.3;
    const gpio={};
    const outputs=DeckRobotConfigs.stride.outputs;
    const supported=stride?[...outputs.map(d=>pins[d]),v]:[sda,scl,v];
    const valid=new Set([...supported,...railPins[0],...railPins[5],'usb']);
    for (const l of usedLinks) for (const [id,no] of [l.a,l.b,...(l.through?[l.through]:[])]) {
      if (id===host.id && !valid.has(no)) return fail('Nano contact '+no+' is outside this test.');
      if (id===sensor?.id && DeckCapabilities.device(lib.version,sensor.definition).unused.includes(no)) return fail('GY-521 contact '+no+' is outside this test.');
    }
    const routing={mode,rails,gpio,leds:[],resistors:[],panels:[]};
    if (stride) {
      const positive=net(supply,'+'), negative=net(supply,'−');
      if (positive in rails || !ground.includes(negative))
        return fail('Keep the STRIDE supply positive separate and connect its return to Nano ground.');
      rails[positive]=4.8;
      for (const d of outputs) gpio[d]=pin(pins[d]);
      if (new Set(Object.values(gpio)).size!==outputs.length || Object.values(gpio).some(n=>n in rails))
        return fail('Servo control outputs overlap a power rail or another output.');
      if (fault) {
        const source=Object.keys(gpio).find(d=>base.net(host,pins[d])===base.net(target));
        if (source) routing.openedPin=Number(source);
      }
      routing.servos=[];
      for (const p of servos) {
        const input=net(p,'PWM');
        if (input in rails) return fail('Separate '+p.id+' PWM from the supply rails.');
        if (net(p,'+')!==positive || net(p,'GND')!==negative) return fail('Check the supply and return at '+p.id+'.');
        routing.servos.push({id:p.id,input});
        trace(p,'PWM',p.id);
      }
    } else {
      if (!high.includes(net(sensor,'1')) || !ground.includes(net(sensor,'2')) ||
          !high.includes(net(adapter,'HV')) || net(adapter,'LV')!==pin(v) || !ground.includes(net(adapter,'GND')))
        return fail('Check GY-521 power and the HV, LV and ground references of the level converter.');
      const ad=net(sensor,'7');
      const address=fault && choice==='address' ? 0x69 : ground.includes(ad)?0x68:ad===pin(v)?0x69:null;
      if (address===null) return fail('AD0 needs a defined ground or LV reference.');
      const buses=[['SDA',sda,'4'],['SCL',scl,'3']];
      if (fault && choice==='address') rails[ad]=3.3;
      const channels=lib.definitions[adapter.definition].channels.filter(c=>c.bidirectional)
        .map(c=>[net(adapter,c.output),net(adapter,c.input)]);
      const hv=[pin(sda),pin(scl),...channels.map(pair=>pair[0])];
      const lv=[net(sensor,'4'),net(sensor,'3'),...channels.map(pair=>pair[1])];
      if (hv.some(n=>lv.includes(n)) || [...hv,...lv].some(n=>n in rails) ||
          hv[0]===hv[1] || lv[0]===lv[1] || new Set(hv.slice(2)).size!==channels.length || new Set(lv.slice(2)).size!==channels.length)
        return fail('The I²C lines are bridged or bypass the converter. Check both voltage segments.');
      routing.address=address;
      routing.bus=buses.map(([name,contact,pad])=>{
        const upstream=pin(contact), downstream=net(sensor,pad);
        const translated=channels.find(([n])=>n===upstream)?.[1];
        trace(sensor,pad,name+' · GY-521');
        return {name,upstream,downstream,translated,connected:translated===downstream};
      });
    }
    const settings={failure:choice};
    if (stride && options.assembly) {
      try { DeckMechanism.attach(options.assembly,resolved,routing,settings); }
      catch (error) { return fail(error.message); }
    }
    return {mode,controller:host.id,supported,resolved,routing,traces,faults,options:settings};
  }
  return {plan};
})();
