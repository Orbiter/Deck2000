'use strict';

// The portable experiment is {snapshot, run}. Only the planner supplies
// routing, only the current firmware build supplies executable instructions,
// and only the worker supplies the completed timeline.
const DeckExperiment=(()=>{
  const behaviorVersion=1;
  function copy(value) {
    // Match the on-disk representation, including omitted optional fields.
    // Never freeze the actual editor document, calibration or worker frame.
    return JSON.parse(JSON.stringify(value,(_,v)=>{
      if (typeof v==='number' && !Number.isFinite(v) || typeof v==='function')
        throw Error('Invalid simulation data.');
      return v;
    }),(_,v)=>v && typeof v==='object'?Object.freeze(v):v);
  }
  function same(a,b) {
    if (a===b) return true;
    if (!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b))
      return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k) && same(a[k],b[k]));
  }
  // Keep the labels in the original recording for inspection. Only the
  // display label on an instance can change without altering its inputs.
  function sameCircuit(a,b) {
    if (a===b) return true;
    if (!Array.isArray(a?.instances) || !Array.isArray(b?.instances)) return false;
    const inputs=circuit=>({...circuit,instances:circuit.instances.map(({label,...part})=>part)});
    return same(inputs(a),inputs(b));
  }
  function firmware(plan) {
    const program=plan.program || DeckSimulation.program(plan.mode,plan.routing);
    if (!program) return null;
    const {source,inputs:revision,path}=program;
    return {source,revision,...(path?{path}:{})};
  }
  function capture(plan) {
    if (plan.problem) throw Error(plan.problem);
    const {base:{document:circuit,state},fault}=plan;
    return copy({circuit,state,behaviorVersion,mode:plan.mode,controller:plan.controller||null,
      program:firmware(plan),options:plan.options||{},fault});
  }
  // Only the original, unconfigured power meter can reproduce pre-meter runs.
  function replayOptions(saved,current) {
    if (saved?.powerVersion===undefined && current?.powerVersion===1 && !current.power)
      return {...saved,powerVersion:1};
    return saved;
  }
  function identity(saved,current) {
    if (saved.behaviorVersion!==behaviorVersion || current.behaviorVersion!==behaviorVersion)
      return 'Simulation version changed.';
    if (saved.state!==current.state || !sameCircuit(saved.circuit,current.circuit)) return 'Circuit or switch state changed.';
    if (saved.mode!==current.mode || saved.controller!==current.controller) return 'Controller or simulation mode changed.';
    if (!same(saved.program,current.program)) return 'Controller program changed.';
    return '';
  }
  function difference(saved,current) {
    const problem=identity(saved,current);
    if (problem) return problem;
    if (!same({...saved,circuit:current.circuit,options:replayOptions(saved.options,current.options)},current))
      return 'Simulation settings changed.';
    return '';
  }
  const matches=(saved,current)=>!difference(saved,current);

  // Calibrations permit different loads, surfaces and supply values. Each
  // trial must still reproduce its own exact setup before any variations.
  function compatible(a,b) {
    const feedback=o=>(o.power?.sources||[]).filter(s=>s.feedback).map(s=>s.id).sort();
    return !identity(a,b) && !a.fault && !b.fault && same(feedback(a.options),feedback(b.options)) &&
      a.options.leg?.side===b.options.leg?.side && a.options.leg?.playback===b.options.leg?.playback &&
      same(a.options.electrical,b.options.electrical) && same(a.options.assembly,b.options.assembly) && same(a.options.terrain,b.options.terrain) &&
      same(a.options.environment,b.options.environment) && same(a.options.followers,b.options.followers) &&
      a.options.mobile?.enabled===b.options.mobile?.enabled && a.options.inertiaRevision===b.options.inertiaRevision;
  }

  // Restore only controls local to the bench. Replan against the current
  // design so even a new persistent option participates in the comparison.
  function restore(saved,current,settings) {
    const {mode,base}=current, {fault,options:o}=saved;
    const options={};
    if (mode==='bench') Object.assign(options,{drive:o.drive,ground:o.ground});
    if (DeckCapabilities.isDuo(mode)) Object.assign(options,{leg:o.leg,cycles:o.cycles,scale:o.scale,duoTarget:o.duoTarget});
    if (current.faults) options.failure=o.failure;
    try {
      const next=DeckSimulation.planResolved(base,DeckCircuitCatalog,fault,{...options,...settings});
      next.program=current.program;
      return {options,fault,problem:difference(saved,capture(next))};
    } catch (error) { return {problem:error.message}; }
  }
  // Rebuild an exact reference before varying any study parameters. Only
  // explicit generated-program controls may change the generated source.
  function variant(snapshot,program,options,regenerate=false) {
    const {circuit,state,mode,controller,fault}=snapshot;
    const p=DeckSimulation.plan(circuit,DeckCircuitCatalog,state,fault,options);
    if (p.problem) throw Error(p.problem);
    if (p.mode!==mode || (p.controller||null)!==controller || snapshot.behaviorVersion!==behaviorVersion)
      throw Error('Incompatible simulation.');
    p.program=program;
    if (regenerate ? program || snapshot.program?.path : !same(firmware(p),snapshot.program))
      throw Error('The controller program changed.');
    return p;
  }
  function rebuild(snapshot,program) {
    const p=variant(snapshot,program,snapshot.options);
    const problem=difference(snapshot,capture(p));
    if (problem) throw Error(problem);
    return p;
  }
  function validate({snapshot,run},id) {
    if (!snapshot?.circuit || typeof id!=='string' || snapshot.circuit.id!==id || !Array.isArray(snapshot.circuit.instances) ||
        typeof snapshot.state!=='string' || typeof snapshot.mode!=='string' || typeof snapshot.fault!=='boolean' ||
        snapshot.behaviorVersion!==behaviorVersion || !snapshot.options || Array.isArray(snapshot.options) ||
        typeof snapshot.options!=='object' || !Array.isArray(run?.actions) || run.actions.length>4096 ||
        !(Number.isFinite(run.now) && run.now>=0 && run.now<=Number.MAX_SAFE_INTEGER/1e6))
      throw Error('Invalid simulation recording.');
    if (!Array.isArray(snapshot.circuit.states) || !snapshot.circuit.states.includes(snapshot.state))
      throw Error('Invalid simulation state.');
    if (snapshot.options.electrical!==undefined)
      DeckElectrical.validate(snapshot.options.electrical,snapshot.circuit.instances);
    if (snapshot.options.assembly?.rigid!==undefined)
      DeckMechanism.compile(snapshot.options.assembly,snapshot.circuit.instances);
    const active=DeckCircuit.activeParts(snapshot.circuit.instances,snapshot.state);
    const inventory=DeckCapabilities.inventory(DeckCapabilities.version,active);
    const inputs=new Set(active.map(p=>inventory.get(p)?.input));
    const program=DeckCapabilities.firmware(snapshot.mode);
    // A device can be present without being able to run this firmware.
    // Use the active controller's profile, just as the planner does.
    const host=inventory.get(snapshot.controller);
    if (program ? typeof snapshot.controller!=='string' || inventory.hosts.length!==1 || !host?.board ||
        (program.duo ? host.id!==DeckRobotConfigs.duo.controller ||
          program.duo.id!==(snapshot.options?.duoTarget??host.id) :
          host.board.program!==program && !host.examples.includes(snapshot.mode)) ||
        typeof snapshot.program?.source!=='string' ||
        typeof snapshot.program.revision!=='string' || (snapshot.program.path!==undefined &&
          !DeckSources.valid(snapshot.program.path,snapshot.mode)) :
        !['fixture','bench'].includes(snapshot.mode) || snapshot.controller!==null || snapshot.program!==null)
      throw Error('Invalid controller program in recording.');
    const components=program?.component,sketch=components && !program.python;
    const matrix = program?.matrix;
    if (matrix ? run.now>.5 || run.actions.length : !Number.isInteger(run.now))
      throw Error('Invalid run duration.');
    if (snapshot.options?.activeLow!==undefined && typeof snapshot.options.activeLow!=='boolean')
      throw Error('Invalid relay polarity.');
    if (snapshot.options?.worldVersion!==undefined &&
        (snapshot.options.worldVersion!==1 || !DeckWorldValid(snapshot.options.environment)))
      throw Error('Invalid environment recording.');
    if (snapshot.options?.terrain!==undefined && (snapshot.options.worldVersion!==1 || !DeckTerrainValid(snapshot.options.terrain)))
      throw Error('Invalid physical world in recording.');
    for (const o of snapshot.options.terrain?.objects||[]) {
      if (o.kind==='contact' && !snapshot.options.assembly?.bodies?.some(b=>b.id===o.body))
        throw Error('Invalid contact sphere attachment in recording.');
    }
    if (snapshot.options?.dcVersion!==undefined) {
      if (snapshot.options.dcVersion!==1 || !components)
        throw Error('Invalid drivetrain recording.');
      DeckDCSettings.validate(snapshot.options.drivetrain);
    }
    if (snapshot.options?.powerVersion!==undefined || snapshot.options?.power!==undefined) {
      DeckPowerSettings.validate(snapshot.options.power===undefined?{}:snapshot.options.power,snapshot.circuit.instances);
      const feedback=snapshot.options.power?.sources?.some(s=>s.feedback);
      if (snapshot.options.powerVersion!==(feedback?2:1)) throw Error('Invalid power model revision.');
    }
    if (snapshot.options?.mobileVersion!==undefined || snapshot.options?.mobile!==undefined) {
      if (snapshot.options.mobileVersion!==1 || !DeckMobileValid(snapshot.options.mobile))
        throw Error('Invalid robot conditions.');
    }
    const drives=snapshot.options?.drives;
    if (drives!==undefined) {
      if (snapshot.options.driveVersion!==1 || !Array.isArray(drives) ||
          new Set(drives.map(d=>d?.id)).size!==drives.length ||
          drives.some(d=>!active.some(p=>inventory.get(p)?.joint==='servo' && p.id===d?.id)))
        throw Error('Invalid servo calibration in recording.');
      drives.forEach(DeckServoSettings.validate);
    }
    const robot=DeckCapabilities.isDuo(snapshot.mode) && snapshot.options?.leg?.side==='robot';
    if (run.continuous!==undefined && (typeof run.continuous!=='boolean' || !DeckCapabilities.isDuo(snapshot.mode) ||
        run.continuous && snapshot.options.leg?.playback))
      throw Error('Invalid continuous run.');
    if (DeckCapabilities.isDuo(snapshot.mode)) {
      const o=snapshot.options;
      // Runs saved before the wear controls can still be opened and
      // replaced. The program fingerprint gates actual replay.
      const leg=o?.leg && {lossPct:0,playDeg:0,...o.leg};
      if (!o || ![1,2,3,4].includes(o.cycles) || ![0,.25,.5,.75,1].includes(o.scale) ||
          typeof o.failure!=='string' || typeof snapshot.fault!=='boolean' ||
          (o.leg!==undefined && !(robot?DeckRobotSettings:DeckLegSettings).valid(leg)) || (robot && o.leg.playback && (o.cycles!==1 || o.scale!==.25)) ||
          (!run.continuous && run.now>(robot?16200:o.leg?15400:15000)))
        throw Error('Invalid DUO recording.');
    }
    // Resolve only recordings that contain live controls. A switch ID on
    // its own cannot tell a GPIO input from a switched motor supply.
    let controls;
    function accepts(value,kind) {
      if (!controls) {
        const p=DeckSimulation.plan(snapshot.circuit,DeckCircuitCatalog,snapshot.state,snapshot.fault,snapshot.options);
        controls=!p.problem && p.mode===snapshot.mode?p.routing.controls||[]:[];
      }
      return controls.some(c=>c.id===value.id && c.kind===kind);
    }
    let last = 0;
    for (const action of run.actions) {
      const ms = snapshot.mode==='motion'?action:action?.ms;
      const value=action?.value;
      const kind=DeckDeviceInput(value);
      const valid=snapshot.mode==='motion' ||
        (kind==='wiperPercent' || kind==='closed') && accepts(value,kind) ||
        sketch && kind==='serial' ||
        components && kind==='io' && DeckPeripheralInput(value.io,inputs) ||
        snapshot.options?.dcVersion===1 && kind==='dc' &&
          (value.dc?.steer===undefined || sketch && snapshot.options.stopAtRange) &&
          DeckDCInput(snapshot.options.drivetrain,value.dc) ||
        (components || DeckCapabilities.isDuo(snapshot.mode)) && snapshot.options?.worldVersion===1 &&
          kind==='world' && DeckWorldValid(value.world) ||
        components && (kind==='motion' || kind==='gyro') && inventory.get(value.id)?.input===kind ||
        snapshot.mode==='fixture' && kind==='touch' && inputs.has(kind) ||
        snapshot.mode==='bench' && [true,false,null].includes(value) ||
        snapshot.mode==='stride' && ['1','4','x'].includes(value) ||
        robot && [-1,1].includes(value) ||
        !robot && DeckCapabilities.isDuo(snapshot.mode) && Array.isArray(value) && value.length===3 &&
          value.every((n,i)=>Number.isFinite(n) && Math.abs(n)<=(i===2?150:30)) ||
        snapshot.mode==='imu' && Array.isArray(value) && value.length===3 &&
          value.every(n=>Number.isFinite(n) && Math.abs(n)<=250);
      if (!Number.isInteger(ms) || ms<last || ms>run.now || !valid)
        throw Error('Invalid simulation input.');
      last = ms;
    }
  }

  function finish(snapshot,frame) {
    if (frame.complete===false || frame.done===false) throw Error('Incomplete simulation timeline.');
    const run={now:frame.now,actions:frame.actions};
    if (frame.continuous!==undefined) run.continuous=frame.continuous;
    validate({snapshot,run},snapshot.circuit.id);
    return Object.freeze({snapshot,run:copy(run)});
  }

  // Exact replay checks the entire setup. An observation intentionally
  // reuses the reference timeline on a separately planned study candidate.
  function prepare(plan,{step=false,replay,observation,debug=false,continuous=false}={}) {
    if (debug && (replay || observation || !plan.controller || plan.routing.leg?.playback ||
        !DeckCapabilities.firmware(plan.mode)?.python && !DeckCapabilities.component(plan.mode) && !plan.program))
      throw Error('Debug a live controller program. Make a source copy of a native example first.');
    const snapshot=capture(plan),program=plan.program;
    if (program && (!program.custom || program.id!==plan.mode))
      throw Error('Rebuild the program for this circuit.');
    let timeline,measure;
    if (replay) {
      const problem=difference(replay.snapshot,snapshot);
      if (problem) throw Error(problem);
      timeline=finish(snapshot,replay.run).run;
    }
    if (observation) {
      const {run,times,ids}=observation;
      if (replay || !run || run.now<=0 || run.now>60000 || snapshot.fault || !DeckObservationTimes(times,run.now))
        throw Error('Invalid experiment observation times.');
      timeline=finish(snapshot,run).run;
      plan.channels.select(ids);
      measure={times,ids};
    }
    // Run length belongs to the timeline. Replay and measurement must use
    // the recorded gait even when the live controls have since changed.
    const live=timeline?timeline.continuous:continuous;
    const routing=live && DeckCapabilities.isDuo(plan.mode) && !plan.routing.leg?.playback?
      {...plan.routing,continuous:true}:plan.routing;
    return {snapshot,message:{type:'start',routing,program,step,...(debug?{debug:true}:{}),replay:timeline,measure,
      traces:measure?plan.traces:undefined}};
  }

  // Reuse the script URL for a sweep, never a worker or its device state.
  function workers(reference) {
    const mode=reference.mode,edited=!!reference.program;
    const pool=DeckWorkers(DeckSimulation.workerSource(mode,edited));
    function setup(plan,options) {
      if (plan.mode!==mode || !!plan.program!==edited) throw Error('Firmware target changed.');
      return prepare(plan,options);
    }
    function start(plan,options) {
      const {snapshot,message}=setup(plan,options);
      return {snapshot,worker:pool.start(message)};
    }
    async function observe(plan,observation) {
      const {message}=setup(plan,{step:true,observation});
      return pool.request(message,{timeout:30000,expired:'Experiment timed out. Use a shorter run.',
        failed:'Could not run the experiment worker.'});
    }
    return {start,observe,close:pool.close};
  }
  return Object.freeze({capture,finish,validate,same,sameCircuit,matches,compatible,restore,rebuild,variant,prepare,workers});
})();
