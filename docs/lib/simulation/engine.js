'use strict';

const DeckSimulation = (() => {
  // Compile a snapshot from actual contact groups, never from guide identity
  // or expected bus lines. Keep the editor and its saved circuit untouched.
  function plan(doc,library,state,fault=false,options={}) {
    let resolved;
    try { resolved=DeckCircuit.resolve(doc,library,state); }
    catch (error) { return {problem:error.message}; }
    return planResolved(resolved,library,fault,options);
  }
  // The editor already resolved this exact revision for Checks and drawing.
  // Keep the host-side view separate from the serializable worker routing.
  function planResolved(base,library,fault=false,options={}) {
    const result=compile(base,library,fault,options);
    const resolved=result.resolved||base;
    // A temporary fault can remove links from resolved. Keep the original
    // circuit and state for the experiment so replay applies the fault once.
    const channels=result.problem?null:DeckChannels(result.routing,result.traces);
    return {...result,channels,base,fault,resolved,index:resolved.index,group:resolved.group,diagnostics:resolved.diagnostics};
  }
  function compile(base,library,fault,options) {
    options=DeckRobotConfigs.options(options);
    const result=DeckBehaviors.plan(base,library,fault,options);
    const plan=result.routing?.servos?.length?DeckServoSettings.configure(result,options):result;
    if (plan.problem) return plan;
    if (options.electrical!==undefined && !plan.routing?.electrical)
      return {problem:'This simulation uses a dedicated circuit. Reset the electrical settings first.'};
    if (plan.routing?.electrical && plan.support) {
      plan.support.accuracy='Transient network · '+plan.routing.electrical.stepUs+' µs · modeled component values';
      if (plan.mode==='bench') {
        plan.support.program='Transient test';
        plan.support.runtime='Transient nodal solver';
      }
    }
    if (plan.mode==='fixture') return plan;
    if (!plan.routing.electrical) for (const b of plan.routing.resistors||[]) {
      const watts=base.parts.find(p=>p.id===b.id)?.parameters?.powerW;
      if (watts>0) b.watts=watts;
    }
    const rig=plan.routing?.mechanism;
    if (rig) {
      const dc=plan.routing.dc;
      // Older rover trials could use a different subtotal and a rectangular
      // inertia approximation. Keep them out of replay and calibration.
      plan.options.inertiaRevision=DeckPhysicalCatalog.revision+(dc?.rover?'-axle-v2':'');
      for (const {id,degrees} of rig.limits) {
        const motor=plan.routing.drives?.find(m=>m.id===id);
        if (motor && Math.max(motor.minDeg,degrees[0])>=Math.min(motor.maxDeg,degrees[1]))
          return {mode:plan.mode,problem:'Joint stops conflict with the shaft limits on '+id+'.'};
      }
      if (dc) {
        const bridge=id=>DeckCapabilities.device(library.version,id)?.bridge;
        const mounted=rig.bodies.filter(b=>bridge(b.helper));
        const wired=base.parts.filter(p=>bridge(p.definition));
        if (mounted.length && wired.some(p=>!rig.bindings.some(b=>b.device===p.id && b.body)))
          return {mode:plan.mode,problem:'Match each wired motor driver to the installed driver type and assign its body.'};
        const {massKg,centerMm}=rig.properties;
        dc.knownMass=massKg*1000;
        if (!Number.isFinite(dc.knownMass)) return {mode:plan.mode,problem:'Check body masses in the mechanical model.'};
        // The extra chassis load stays centered at the drive axle. The
        // assembly tensor is about its own center, so shift it to that axle.
        if (centerMm) dc.yawInertia=DeckPhysical.about(rig.properties,[0,dc.cfg.offset,centerMm[2]])[2];
      }
    }
    const scene=plan.routing?.sensors?.length || plan.routing?.dc?.rover || rig || options.terrain?
      DeckWorldPlan(plan,options):plan;
    const mobile=DeckMobilePlan(scene,options);
    if (mobile.routing?.mechanism && !mobile.problem) {
      try {DeckMechanism.support(mobile.routing);}
      catch (error) {return {mode:mobile.mode,problem:error.message};}
    }
    if (mobile.routing?.terrain && !mobile.problem) {
      const issue=DeckTerrainStart(mobile.routing,mobile.routing.terrain);
      if (issue) return {mode:mobile.mode,problem:issue+' Undo the change or reset the scene.'};
    }
    return DeckPowerPlan(mobile.resolved||base,library,mobile,options);
  }
  // The blob worker works from file:// without fetching scripts from a
  // local origin. Source and compiled data arrive by structured clone.
  function worker(create,processor,image,target) {
    let run, timer, replay, cursor, paused, pending, matrix, meter, debug, nextTick;
    // Keep controls ordered even when MicroPython suspends and resumes.
    let queue=Promise.resolve();
    function guard(action) {
      queue=queue.then(action).catch(error=>{
        clearInterval(timer);
        postMessage({error:error.message || String(error)});
      });
      return queue;
    }
    function update(done=false,fault) {
      pending = true;
      postMessage({...run.snapshot(done),power:meter?.snapshot(run.now),paused,done,replaying:!!replay,
        ...(debug?{debug:{...debug.snapshot(paused||done),fault},complete:false}:{}),
        actions:done ? run.actions : undefined});
    }
    // Close the supply loop on a virtual grid common to play, step,
    // replay and calibration. The short matrix demo uses 10 µs ticks.
    async function advanceTo(to) {
      if (!meter?.feedback) return run.advance(to-run.now);
      const quantum=matrix ? .01 : 1;
      while (run.now<to && !meter.trip && !run.finished) {
        const before=run.now;
        // A debugger can suspend *inside* the supply interval, including
        // halfway through a group of coincident events. Retain its deadline.
        const end=debug?Math.min(to,nextTick):Math.min(to,Math.round((before+quantum)*1e6)/1e6);
        await run.advance(Math.max(0,end-before));
        if (debug?.paused) break;
        if (debug && run.now+1e-8<nextTick) break;
        if (debug) nextTick=Math.round((nextTick+quantum)*1e6)/1e6;
        else if (run.now<=before) break;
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
    async function measure({times,ids},routing,traces) {
      if (!replay || !DeckObservationTimes(times,replay.now)) throw Error('Invalid experiment observation times.');
      const channels=DeckChannels(routing,traces);
      const series=channels.select(ids).map(({id,unit})=>({id,unit,values:[]}));
      let power,warning;
      for (const to of times) {
        do {
          const start=run.now;
          await seek(Math.min(to,start+20));
          if (meter?.trip) throw Error(meter.trip.message);
          if (run.now<to && (run.finished || run.now<=start)) throw Error('Program ended before the observation.');
          if (run.now<to) meter?.snapshot(run.now);
        } while (run.now<to);
        const frame=run.snapshot();
        power=meter?.snapshot(run.now);
        if (frame.failure || frame.mobile?.failed || frame.leg?.fallen || frame.halted || frame.complete===false)
          throw Error(frame.failure || 'Lost support or interrupted run.');
        warning ||= frame.warning;
        const sample={...frame,power};
        for (const row of series) row.values.push(channels.read(row.id,sample));
      }
      postMessage({series,...(warning?{warning}:{}),over:!!power?.feeds.some(s=>s.overMs>0),partial:!!power?.feeds.some(s=>s.unknown)});
    }
    async function advance(step) {
      try { await execute(step); }
      catch (error) {
        if (!debug) throw error;
        // Keep the halted frame available for inspection. A fault cannot
        // resume and debug frames never become replayable measurements.
        clearInterval(timer);
        paused=true;
        update(true,error.message||String(error));
      }
    }
    async function execute(step) {
      if (matrix) step = .01;
      if (debug?.paused) {clearInterval(timer);paused=true;update();return;}
      if (replay) {
        const to = Math.min(Math.round((run.now+step)*1e6)/1e6,replay.now);
        await seek(to);
        if (run.finished || to===replay.now) { clearInterval(timer); update(true); return; }
      } else await advanceTo(Math.round((run.now+step)*1e6)/1e6);
      if (debug?.paused) {clearInterval(timer);paused=true;}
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
          const program=DeckFirmwareImage(target,image,data.routing,data.program);
          matrix=target.matrix;
          nextTick=matrix ? .01 : 1;
          if (data.debug && (data.measure || data.replay || !program || data.routing.leg?.playback ||
              !target.python && !target.component && !target.edited))
            throw Error('Debug a live sketch or a MicroPython program. Copy native examples first.');
          debug=data.debug?DeckFirmwareDebug(target.python):null;
          meter=data.routing.power?DeckPower(data.routing.power):null;
          run=await create(data.routing,debug?{...program,debugSession:debug}:program,processor,meter,target);
          cursor = 0;
          replay = data.replay;
          if (data.measure) return measure(data.measure,data.routing,data.traces);
          paused = data.step;
          if (!paused) play();
          await advance(paused?10:20);
          break;
        case 'trigger': if (!replay) { run.trigger(data.value); update(); } break;
        case 'breakpoints':
          if (!debug || !paused) throw Error('Pause a debugging session before changing breakpoints.');
          debug.breakpoints(data.value);
          update();
          break;
        case 'debugStep':
          if (!debug || !paused) break;
          debug.resume(data.value);
          play();
          await advance(20);
          break;
        case 'step':
          if (paused) {debug?.resume('continue');await advance(10);}
          break;
        case 'pause': clearInterval(timer); paused = true; update(); break;
        case 'resume': debug?.resume('continue');play();update();break;
        case 'stop': clearInterval(timer); update(true); break;
      }
    });
  }
  function workerSource(mode='motion',edited=false) {
    const {target,library,run,processor=null,image=null}=DeckFirmware.worker(mode,edited);
    return [DeckFirmwareImage,DeckChannels,DeckObservationTimes,DeckFirmwareDebug,...library].map(String).join('\n')+'\n('+worker+')('+run+','+processor+','+
      JSON.stringify(image)+','+JSON.stringify(target)+');';
  }
  return {plan,planResolved,workerSource,program:DeckFirmware.program};
})();
