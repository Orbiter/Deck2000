'use strict';

// Project creation can call the planner and capture catalog geometry.
// Planning an existing circuit never constructs or edits its project.
const DeckRobotProject=(()=>{
  function duo({leg,...options}={}) {
    return {...DeckRobotConfigs.duo.defaults,...options,leg:{...DeckRobotSettings.defaults(),...leg}};
  }

  // The circuit remains the project root. Program assignments and trials
  // are already keyed by its stable design ID, independent of model names.
  function link(settings,assembly,parts) {
    const next={...settings};
    const old=settings?.assembly;
    if (old?.source!==assembly?.source) {
      delete next.mobile;
      delete next.duo;
    }
    if (!assembly) {
      delete next.assembly;
      delete next.followModel;
      next.components=!DeckRobotConfigs.get(old?.source)?.mode;
      return next;
    }
    DeckMechanism.compile(assembly,parts);
    const preset=DeckRobotConfigs.dedicated(assembly.source,parts);
    next.assembly=assembly;
    next.components=!preset;
    if (preset===DeckRobotConfigs.duo && !next.duo)
      next.duo=duo();
    if (old?.model!==assembly.model) next.followModel=!!assembly.updated;
    return next;
  }

  // A personal experiment uses the selected assembly's running gear. Keep
  // its ESP32 wiring document and all model placements unchanged.
  function example(data,pick,model,lib) {
    const B=DeckBoard;
    data.source=pick.id;
    const {axles,motor,volts}=DeckRobotConfigs.get(model.id).rover,items=data.circuit.instances;
    const board=items.find(p=>p.id==='controller').definition;
    const {kind,board:{pins,railPins}}=DeckCapabilities.device(lib.version,board);
    const pin=n=>['controller',pins[n]];
    const wire=(a,b)=>B.connect(data,lib,a,b);
    const control=kind==='nano'?[3,5,6,11]:[8,9,10,11,12,13,14,15];
    const power=B.add(data,lib,'power',{voltageV:volts});
    wire([power,'−'],['controller',railPins[0][0]]);
    function install(id,definition) {
      items.push({id,definition});
      data.layout.positions[B.positionKey(id)]=[0,0];
    }
    for (const prefix of axles) {
      const driver=prefix?prefix+'driver':'bridge';
      install(driver,'electronics_drv8833');
      wire([power,'+'],[driver,'10']);
      wire([power,'−'],[driver,'9']);
      for (const k of ['12','11','8','7']) wire(pin(control.shift()),[driver,k]);
      for (const [side,a,b] of [['left','2','3'],['right','4','5']]) {
        const id=prefix+side+'-motor';
        install(id,motor);
        wire([driver,a],[id,'A+']);
        wire([driver,b],[id,'A−']);
      }
    }
    return setup(data,model,lib);
  }

  // Use the same geometry and mass assumptions for the original switched
  // circuits and the earlier Nano / Pico experiments.
  function setup(data,model,lib) {
    const {wheel,mass}=DeckRobotConfigs.get(model.id).rover;
    const assembly=DeckMechanism.capture(model,model.id,data.circuit.instances,DeckPages.entries);
    const options={components:true,assembly,stopAtRange:true,environment:{distance:950},mobile:{kind:'rover',enabled:true}};
    const prepared=DeckPlacement.prepare(data);
    const plan=DeckSimulation.plan(prepared.circuit,lib,prepared.circuit.states[0],false,options);
    if (plan.problem) throw Error(plan.problem);
    const cfg=plan.routing.dc.cfg;
    for (const m of cfg.motors) m.side=m.key.includes('left')?'left':'right';
    const wheels=assembly.bodies.filter(b=>(b.part||b.helper)===wheel);
    const xs=wheels.map(b=>b.position[0]);
    cfg.track=Math.max(...xs)-Math.min(...xs);
    cfg.offset=wheels.reduce((v,b)=>v+b.position[1],0)/wheels.length;
    cfg.mass=mass;
    prepared.layout.simulation={...options,drivetrain:cfg};
    return prepared;
  }
  function identify(snapshot,{build,updated,modelFile}) {
    if (build) snapshot.build=build;
    if (updated) snapshot.updated=updated;
    if (modelFile) snapshot.modelFile={...modelFile};
  }
  function sourceState(snapshot,current) {
    if (!current) return 'missing';
    const before=snapshot.modelFile,after=current.modelFile;
    if (snapshot.source!==current.source || before && before.id!==after?.id ||
        current.updated<snapshot.updated || before && current.updated===snapshot.updated && before.mtime!==after?.mtime)
      return 'conflict';
    return current.updated===snapshot.updated?'current':'changed';
  }
  function lostBindings(before,after) {
    const assigned=new Map(after.bindings.map(b=>[b.device,b.body]));
    return before.bindings.filter(b=>b.body && assigned.get(b.device)!==b.body)
      .map(b=>b.device+' → '+b.body);
  }
  function losses(before,after) {
    const changes=lostBindings(before,after);
    for (const j of before.joints) {
      if ((j.parent || j.driver) && !j.child.includes('/') && !after.joints.some(k=>
          k.child===j.child && k.driver===j.driver && k.parent===j.parent && k.kind===j.kind))
        changes.push('joint '+j.child);
    }
    for (const b of before.bodies)
      if (b.override && !after.bodies.some(next=>next.id===b.id && next.override)) changes.push('mass override '+b.id);
    if (before.rigid && !after.rigid) changes.push('load test '+before.rigid.target);
    return changes;
  }
  return Object.freeze({link,duo,setup,example,identify,sourceState,lostBindings,losses});
})();
