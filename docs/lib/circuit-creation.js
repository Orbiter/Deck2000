'use strict';

// A template is reusable data. Creating a project decides which settings,
// source and workspace files travel together. No view or global VFS here.
const DeckCircuitCreation=(()=>{
  // The generated pages normally preload the inventory. A cached page or
  // a failed script request must not break every consumer at evaluation time.
  async function loadTemplates() {
    if (typeof DeckAxialResistor==='undefined')
      await DeckResources.script('lib/axial-resistor.js');
    if (typeof DeckPotentiometer==='undefined')
      await DeckResources.script('lib/potentiometer.js');
    if (typeof DeckComponentGenerators==='undefined')
      await DeckResources.script('lib/component-generators.js');
    if (typeof DeckComponentConfigurator==='undefined')
      await DeckResources.script('lib/component-configurator.js');
    if (typeof DeckCircuitTemplates==='undefined')
      await DeckResources.script('lib/circuit-templates.js');
    if (typeof DeckCircuitTemplates==='undefined')
      throw Error('Could not initialize lib/circuit-templates.js. Reload the page or check the offline library.');
    return DeckCircuitTemplates;
  }
  const store=vfs=>DeckDesignStore.open(vfs,'circuits',DeckCircuitSession.check);
  function plans(data) {
    return DeckCircuitSession.check(data).map(result=>
      DeckSimulationSync.plan(result,data.layout.simulation));
  }
  function target(all) {
    const plan=all.find(p=>!p.problem && p.controller);
    if (!plan) throw Error(all[0]?.problem||'This circuit has no programmable controller.');
    return plan;
  }
  function withSource(vfs,name,data,plan,source) {
    return store(vfs).createWithSimulation(name,data,dir=>DeckSources.initialCopy(dir,plan,source));
  }

  // A plain copy keeps the wiring and settings. A linked model additionally
  // takes a private copy of a compatible assignment, never the recordings.
  async function personal(vfs,name,pick,model) {
    const templates=await loadTemplates();
    const template=pick?.data || (pick?await templates.clone(pick.id):templates.blank());
    const data=model?await templates.project(template,model):template;
    let warning;
    if (model && pick?.data) {
      let plan,source;
      try {
        plan=target(plans(data));
        const from=DeckSources.open(vfs,pick.data.id,plan);
        const path=await from.read();
        if (path) source=await from.source(path);
      } catch (error) {warning=error.message;}
      if (source!==undefined) return {id:await withSource(vfs,name,data,plan,source)};
    }
    const entry=await store(vfs).create(name,data);
    return {id:entry.data.id,warning};
  }

  // Published sketches use the component runtime even for pairings with
  // a dedicated built-in demonstration. Keep the default for IDE copies.
  async function example(id,{temporary=false,guide=false}={}) {
    const templates=await loadTemplates();
    const item=templates.get(id);
    if (!item?.programmable || temporary && !item.guide?.startsWith('wiring/'))
      throw Error('This wiring has no programmable simulation. Choose another wiring guide.');
    const [data,sketch]=await Promise.all([templates.clone(id),
      temporary || guide?templates.guideSketch(id):undefined,templates.loadSimulator()]);
    if (guide && !sketch) throw Error('There is no supported guide sketch for this circuit.');
    if (temporary || guide) data.layout.simulation={...data.layout.simulation,components:true};
    const all=plans(data),plan=target(all);
    const {mode,controller}=plan;
    const source=sketch||DeckFirmware.program(mode,plan.routing).source;
    if (!source) throw Error('No simulation example is available for this controller.');
    // Exclude disconnected meter checks and incompatible operating states.
    const states=all.filter(p=>!p.problem && p.controller===controller && p.mode===mode)
      .map(p=>p.resolved.state);
    return {item,data,states,mode,controller,source,sketch:!!sketch};
  }

  async function studio(vfs,id,names,guide=false) {
    const prepared=await example(id,{guide});
    const label=prepared.item.label+(prepared.sketch?' · Guide sketch':'');
    let name=label;
    for (let n=2;names.has(name);n++) name=label+' ('+n+')';
    const project=await withSource(vfs,name,prepared.data,prepared,prepared.source);
    return {id:project,state:prepared.states[0]};
  }

  // A guide runs entirely in memory until the user saves a verified draft.
  async function trial(id) {
    const {item,data,states,mode,controller,source,sketch}=await example(id,{temporary:true});
    return {data:DeckDesignStore.copy('circuits',item.name,data),guide:item.guide,states,mode,controller,source,
      title:sketch?'Guide sketch':'Simulation example',path:'/example'+DeckSources.extension(mode)};
  }
  async function save(vfs,name,data,trial,program,state=trial.states[0]) {
    const plan=plans(data).find(p=>p.resolved.state===state);
    if (!plan || plan.problem || !trial.states.includes(state) ||
        plan.mode!==trial.mode || plan.controller!==trial.controller)
      throw Error('Resolve the circuit checks before saving the program.');
    return store(vfs).createWithSimulation(name,data,dir=>DeckSources.initialFiles(dir,plan,program));
  }
  return Object.freeze({loadTemplates,personal,studio,trial,save});
})();
