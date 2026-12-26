'use strict';

const DeckSimulation = (() => {
  // Compile a snapshot from actual contact groups, never from guide identity
  // or expected bus lines. Keep the editor and its saved circuit untouched.
  function plan(doc,library,state,fault=false,options={}) {
    // An applied DUO experiment supplies the initial rig. Transient bench
    // controls (including explicitly disabling mechanics) still take priority.
    if (options.duo) options={...options, ...Object.fromEntries(['leg','cycles','scale']
      .filter(k=>!Object.hasOwn(options,k)).map(k=>[k,options.duo[k]]))};
    const result=DeckBehaviors.plan(doc,library,state??doc.states[0],fault,options,standardPlan);
    const plan=result.routing?.servos?.length?DeckServoSettings.configure(result,options,doc.instances):result;
    if (plan.mode==='fixture') return plan;
    const rig=plan.routing?.mechanism;
    if (rig) {
      plan.options.inertiaRevision=DeckServoInertiaRevision;
      for (const {id,degrees} of rig.limits) {
        const motor=plan.routing.drives?.find(m=>m.id===id);
        if (motor && Math.max(motor.minDeg,degrees[0])>=Math.min(motor.maxDeg,degrees[1]))
          return {mode:plan.mode,problem:'Joint stops conflict with the shaft limits on '+id+'.'};
      }
      const dc=plan.routing.dc;
      if (dc && options.assembly.model?.startsWith('design-')) {
        const drivers=['electronics_drv8833','electronics_tb6612fng','electronics_l9110s'];
        const mounted=rig.bodies.filter(b=>drivers.includes(b.helper));
        const wired=doc.instances.filter(p=>drivers.includes(p.definition) && !p.disconnectedIn?.includes(state??doc.states[0]));
        if (mounted.length && wired.some(p=>!rig.bindings.some(b=>b.device===p.id && b.body)))
          return {mode:plan.mode,problem:'Match each wired motor driver to the installed driver type and assign its body.'};
        const {massKg,centerMm,inertiaKgM2}=rig.properties;
        dc.knownMass=massKg*1000;
        // The extra chassis load stays centered at the drive axle. The
        // assembly tensor is about its own center, so shift it to that axle.
        if (centerMm) dc.yawInertia=inertiaKgM2[2]+massKg*1e-6*
          (centerMm[0]**2+(centerMm[1]-dc.cfg.offset)**2);
      }
    }
    const scene=plan.routing?.sensors?.length || plan.routing?.dc?.rover || rig || options.terrain?
      DeckWorldPlan(plan,options):plan;
    const mobile=DeckMobilePlan(scene,options);
    if (mobile.routing?.terrain && !mobile.problem) {
      const issue=DeckTerrainStart(mobile.routing,mobile.routing.terrain);
      if (issue) return {mode:mobile.mode,problem:issue+' Undo the change or reset the scene.'};
    }
    return DeckPowerPlan(doc,library,state??doc.states[0],mobile,options);
  }
  function standardPlan(doc,library,state,fault,options,mode) {
    if (mode!=='motion') return DeckBreadboardPlan(doc,library,state,fault,options,mode);
    const {controller,sensor} = DeckNanoProgram;
    const available = doc.instances.filter(p=>!p.disconnectedIn?.includes(state));
    const find = definition=>available.filter(p=>p.definition===definition);
    const [nano] = find(controller), [pir] = find(sensor);
    if (doc.scope==='continuity') return {problem:'This continuity test must remain unpowered.'};
    if (find(controller).length!==1 || find(sensor).length!==1)
      return {problem:'This first simulation needs one Arduino Nano V3 and one HC-SR501. In My circuits, choose “Try motion sensor” to start with a wired copy.'};
    const unsupported = available.find(p=>![controller,sensor,'usb',DeckBoard.board].includes(p.definition));
    if (unsupported) return {problem:'No simulation model for '+unsupported.id+' in this test. Use just the Nano, HC-SR501, USB supply and breadboard.'};
    const out = pir.id+'/OUT', input = nano.id+'/12';
    const key = DeckCircuit.key;
    // A test fault opens the source terminal only. Recompute the remaining
    // path so the floating side still includes any intermediate jumpers.
    const snapshot = fault ? {...doc,links:doc.links.filter(l=>
      ![l.a,l.b,l.through].some(end=>end && key(end)===out))} : doc;
    const resolved = DeckCircuit.resolve(snapshot,library,state);
    const {index,nets,cables,links,diagnostics} = resolved;
    const net = contact=>index.get(contact);
    const usb = find('usb');
    if (usb.length!==1 || !cables.some(l=>{
      const ends = [key(l.a),key(l.b)];
      return ends.includes(nano.id+'/usb') && ends.includes(usb[0].id+'/usb');
    })) return {problem:'Connect one USB supply to the Nano USB connector with a cable.'};
    const vcc = net(pir.id+'/VCC'), ground = net(pir.id+'/GND');
    const powerPins = ['27','ICSP.2'], groundPins = ['4','29','ICSP.6'];
    const on = (pins,n)=>pins.some(pin=>net(nano.id+'/'+pin)===n);
    if (!on(powerPins,vcc) || !on(groundPins,ground))
      return {problem:'Check sensor power. VCC must reach Nano 5V and GND must reach Nano GND.'};
    if (powerPins.some(pin=>on(groundPins,net(nano.id+'/'+pin))) ||
        [net(out),net(input)].some(n=>on(powerPins,n) || on(groundPins,n)))
      return {problem:'Signal and supply connections overlap. Separate OUT, D9, 5V and GND before running.'};
    const issue = diagnostics.find(d=>d.rule!=='missing-OUT');
    if (issue) return {problem:'Resolve “'+issue.rule+'” in Checks before running.'};
    const allowed = new Set(['12',...powerPins,...groundPins,'usb']);
    for (const l of DeckBoard.inUse(links,library)) for (const [id,pin] of [l.a,l.b]) {
      if (id===nano.id && !allowed.has(pin))
        return {problem:'Nano contact '+pin+' is outside this test. The guide sketch reads D9 (contact 12).'};
    }
    const rails = {};
    for (const pin of powerPins) rails[net(nano.id+'/'+pin)] = 5;
    for (const pin of groundPins) rails[net(nano.id+'/'+pin)] = 0;
    const group = n=>({
      pins:nets[n],
      wires:links.filter(l=>net(key(l.a))===n).map(l=>l.id)
    });
    return {mode:'motion',controller:nano.id,out,input,index,group,
      traces:[{name:'Sensor OUT',id:out,net:net(out)},{name:'Nano D9',id:input,net:net(input)}],
      rails,
      routing:{outputNet:net(out),inputNet:net(input)}};
  }

  // Pure virtual-time runner shared by the worker and headless tests.
  // A command at t follows any automatic release at t, before the next
  // instruction. Rendering frequency and wall time never enter this clock.
  function create(routing,image,processor,meter) {
    const {inputNet,outputNet} = routing;
    const nets = new Map([[outputNet,false]]);
    const serial = [], edges = [], actions = [];
    let now = 0, release = Infinity, buffer = '', complete = true;
    function transmit(cycle,byte) {
      if (byte===10) {
        serial.push({ms:cycle*1000/image.clockHz,text:buffer});
        if (serial.length>100) serial.shift();
        buffer = '';
      } else if (byte!==13 && buffer.length<2048) buffer += String.fromCharCode(byte);
    }
    // A floating input has no deterministic logic value. Do not silently
    // substitute zero. Keep the sensor running so both probes can be seen.
    const cpu = nets.has(inputNet) ? processor(image,()=>nets.get(inputNet),transmit) : null;
    function drive(level) {
      if (nets.get(outputNet)===level) return;
      nets.set(outputNet,level);
      if (meter) meter.activity(routing.power.loads.find(l=>l.kind==='pir').id,now,Number(level));
      edges.push({ms:now,level});
      if (edges.length>256) edges.shift();
    }
    function trigger() {
      if (actions.length<4096) actions.push(now);
      else complete = false;
      drive(true);
      release = now+1000;
    }
    function advance(ms) {
      if (!Number.isInteger(ms) || ms<0 || ms>100) throw Error('Invalid simulation time step');
      const target = now+ms;
      while (now<target) {
        now = Math.min(target,release);
        cpu?.advance(now*image.clockHz/1000);
        if (now===release) { drive(false); release = Infinity; }
      }
    }
    function snapshot() {
      return {now,out:nets.get(outputNet),input:nets.get(inputNet) ?? null,
        edges:edges.slice(),serial:buffer && image?.custom?serial.concat({ms:now,text:buffer}):serial.slice(),complete};
    }
    return {advance,trigger,snapshot,actions,get now(){return now;}};
  }

  // The blob worker works from file:// without fetching scripts from a
  // local origin. Source and compiled data arrive by structured clone.
  function worker(create,processor,image) {
    let run, timer, replay, cursor, paused, pending, matrix, meter;
    // Keep controls ordered even when MicroPython suspends and resumes.
    let queue=Promise.resolve();
    function guard(action) {
      queue=queue.then(action).catch(error=>{
        clearInterval(timer);
        postMessage({error:error.message || String(error)});
      });
      return queue;
    }
    function update(done=false) {
      pending = true;
      postMessage({...run.snapshot(done),power:meter?.snapshot(run.now),paused,done,replaying:!!replay,
        actions:done ? run.actions : undefined});
    }
    // Close the supply loop on a virtual grid common to play, step,
    // replay and calibration. The short matrix demo uses 10 µs ticks.
    async function advanceTo(to) {
      if (!meter?.feedback) return run.advance(to-run.now);
      const quantum=matrix ? .01 : 1;
      while (run.now<to && !meter.trip && !run.finished) {
        const before=run.now;
        const end=Math.min(to,Math.round((before+quantum)*1e6)/1e6);
        await run.advance(end-before);
        if (run.now<=before) break;
        if (meter.tick(run.now)) run.refreshSupply?.(run.now);
      }
    }
    async function seek(to) {
      while (cursor<replay.actions.length) {
        const item=replay.actions[cursor];
        const event=typeof item==='number'?item:item.ms;
        if (event>to) break;
        cursor++;
        await advanceTo(event);
        if (meter?.trip || run.now<event) return;
        run.trigger(item.value);
      }
      await advanceTo(to);
    }
    // Same controller, solver clock and event order as Replay, without
    // waiting for animation frames or posting whole scenes for each point.
    async function measure({times,path,factor,limit}) {
      const values=[];
      let constraint;
      for (const to of times) {
        do {
          const start=run.now;
          await seek(Math.min(to,start+20));
          if (meter?.trip) throw Error(meter.trip.message);
          if (run.now<to && (run.finished || run.now<=start)) throw Error('Program ended before the observation.');
          if (run.now<to) meter?.snapshot(run.now);
        } while (run.now<to);
        const frame=run.snapshot(),power=meter?.snapshot(run.now);
        if (frame.failure || frame.mobile?.failed || frame.leg?.fallen || frame.halted || frame.complete===false)
          throw Error(frame.failure || 'Lost support or interrupted run.');
        const read=keys=>keys.reduce((v,k)=>v?.[k],{...frame,power});
        const value=read(path);
        if (limit) {
          const bounded=read(limit.path);
          if (!Number.isFinite(bounded)) throw Error('Missing constraint reading.');
          constraint=bounded*limit.factor;
        }
        if (!Number.isFinite(value)) throw Error('No reading at '+to+' ms.');
        values.push(value*factor);
      }
      const power=meter?.snapshot(run.now);
      postMessage({values,constraint,over:!!power?.feeds.some(s=>s.overMs>0),partial:!!power?.feeds.some(s=>s.unknown)});
    }
    async function advance(step) {
      if (matrix) step = .01;
      if (replay) {
        const to = Math.min(Math.round((run.now+step)*1e6)/1e6,replay.now);
        await seek(to);
        if (run.finished || to===replay.now) { clearInterval(timer); update(true); return; }
      } else await advanceTo(Math.round((run.now+step)*1e6)/1e6);
      if (meter?.trip || run.finished || (matrix && run.now>=.5)) { clearInterval(timer); update(true); return; }
      update();
    }
    function play() {
      clearInterval(timer);
      paused = false;
      // Slow rendering can slow the simulation, never enqueue an unbounded
      // backlog of frames or skip CPU work to catch up with wall time.
      timer = setInterval(()=>{
        if (pending) return;
        pending=true;
        return guard(()=>advance(20));
      },20);
    }
    onmessage = ({data})=>guard(async()=>{
      if (meter?.trip && data.type!=='start') return;
      switch (data.type) {
        case 'displayed': pending = false; break;
        case 'start':
          matrix = ['matrix','chain'].includes(data.routing.mode);
          const program=data.program||image;
          if (data.program?.custom && data.routing.leg?.playback) throw Error('Choose live feedback to run an edited controller.');
          meter=data.routing.power?DeckPower(data.routing.power):null;
          run = await create(data.routing,program,processor,meter);
          cursor = 0;
          replay = data.replay;
          if (data.measure) return measure(data.measure);
          paused = data.step;
          if (!paused) play();
          await advance(paused?10:20);
          break;
        case 'trigger': if (!replay) { run.trigger(data.value); update(); } break;
        case 'step': if (paused) await advance(10); break;
        case 'pause': clearInterval(timer); paused = true; update(); break;
        case 'resume': play(); update(); break;
        case 'stop': clearInterval(timer); update(true); break;
      }
    });
  }
  function program(mode,routing) {
    if (DeckBehaviors.component(mode)) return {id:mode,inputs:'components-v4-'+mode,
      clockHz:mode==='nano'?16000000:undefined,source:routing?.source,
      adapter:DeckBehaviors.python(mode)?DeckDuoProgram.adapter:undefined};
    if (mode==='duo' && routing?.guard)
      return {...DeckDuoProgram,source:DeckDuoProgram.guardSource,inputs:DeckDuoProgram.inputs+'-guard'};
    return mode==='duo'?DeckDuoProgram:DeckNanoPrograms[mode];
  }
  function workerSource(mode='motion',custom=false) {
    if (mode==='fixture') return '('+worker+')('+DeckFixtureRun+',null,null);';
    const image=program(mode);
    const dynamics=[DeckStrideFloor,DeckActuator,DeckServoSystem,DeckKinematics];
    if (DeckBehaviors.component(mode) || ['duo','stride'].includes(mode)) dynamics.push(DeckTerrain,DeckWorldVector);
    if (DeckBehaviors.component(mode) || mode==='duo') dynamics.push(DeckWorldFields,DeckWorldValid,DeckEnvironment,DeckPressureCurve,DeckI2CInstrument);
    if (DeckBehaviors.component(mode)) {
      const library=[DeckPower,DeckHopper,DeckRoverContact,DeckClock,DeckSerialInput,DeckBMP085,DeckInstruments,DeckNetwork,DeckTextDisplay,DeckOLED,DeckVisualDevices,DeckCommunication,DeckPeripheralInput,DeckPulse,DeckMPU6050,DeckDeviceBus,DeckSignalSensors,DeckDCInput,DeckDrivetrain,...dynamics,
        ...(DeckBehaviors.python(mode)?[DeckLoadMicroPython,DeckPicoProgram,DeckPicoInterfaces]:[DeckCompile,DeckSketch]),
        ...(mode==='esp32'?[DeckLEDC]:['esp8266','esp12e'].includes(mode)?[DeckSoftPWM]:[])];
      return library.map(String).join('\n')+'\n('+worker+')('+DeckComponentRun+',null,'+JSON.stringify(image)+');';
    }
    const api=image?.runtime==='arduino-api';
    const duo=mode==='duo';
    const runner=duo?DeckDuo:api?DeckController:mode==='motion'?create:DeckNetwork;
    const processor=api || duo?DeckMPU6050:custom?DeckSketchCPU:DeckAvr;
    const runtime=duo?[DeckLoadMicroPython,DeckDrive,DeckLeg,DeckRobotIMU,DeckRobot].map(f=>f.toString()).join('\n')+'\n':
      custom?DeckSketch.toString()+'\n':'';
    const motion=duo || mode==='stride'?dynamics.map(String).join('\n')+'\n':'';
    return DeckPower.toString()+'\n'+motion+runtime+'('+worker.toString()+')('+runner.toString()+','+processor.toString()+','+JSON.stringify(image||null)+');';
  }
  return {plan,create,workerSource,program};
})();
