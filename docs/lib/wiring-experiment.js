'use strict';

// A guide is immutable. Look up its trusted document and use the same
// placement, planner and program compiler as the personal circuit editor.
const DeckWiringExperiment=(()=>{
  const designer=DeckCircuitDesigner;
  const $=id=>document.getElementById('wb-'+id);
  async function prepare(id) {
    const {entries}=DeckCircuitCatalog;
    if (!Object.hasOwn(entries,id) || entries[id].fixture || !entries[id].guide.startsWith('wiring/'))
      throw Error('This wiring has no programmable simulation. Choose another wiring guide.');
    const pick=designer.sources().find(item=>item.id===id);
    const [template]=await Promise.all([designer.clone(pick),designer.loadSimulator()]);
    template.layout.simulation={...template.layout.simulation,components:true};
    const data=DeckDesignStore.copy('circuits',pick.name,template);
    const plans=designer.check(data).map(result=>
      DeckSimulation.planResolved(result,DeckCircuitCatalog,false,data.layout.simulation));
    // Some guides include a second, disconnected meter test. Only expose
    // states that can execute the same program on the same controller.
    const plan=plans.find(p=>!p.problem && p.controller);
    if (!plan) throw Error(plans[0].problem||'This circuit has no programmable controller.');
    const {mode,controller}=plan;
    const states=plans.filter(p=>!p.problem && p.controller===controller && p.mode===mode).map(p=>p.resolved.state);
    const sketch=await designer.guideSketch(id);
    const source=sketch||DeckFirmware.program(mode,plan.routing).source;
    if (!source) throw Error('No simulation example is available for this controller.');
    return {data,guide:entries[id].guide,states,mode,controller,source,
      title:sketch?'Guide sketch':'Simulation example',path:'/example'+DeckSources.extension(mode)};
  }

  async function save(vfs,name,data,plan,program) {
    const store=DeckDesignStore.open(vfs,'circuits',designer.check);
    return store.createWithSimulation(name,data,dir=>DeckSources.initialFiles(dir,plan,program));
  }

  // Code Studio and the workbench share the offline editor, language modes,
  // compiler and worker. Only the text buffer lives here.
  async function editor(trial,invalidate) {
    await DeckResources.script('lib/workspace/vfs-editor.js');
    await loadVfsAce();
    const host=$('code'),result=$('result');
    const ace=createVfsAceEditor(host);
    const {session,language}=createVfsAceSession(trial.path,trial.source);
    ace.setSession(session);
    const python=DeckCapabilities.python(trial.mode);
    ace.setOptions({tabSize:python?4:2,useSoftTabs:true,
      enableKeyboardAccessibility:true,textInputAriaLabel:'Controller program'});
    // Use the visible controls so paused, replay and save guards also apply
    // to the keyboard. In particular, a shortcut must never bypass Verify.
    for (const [name,key,button] of [
      ['toggleSimulation','Enter',document.getElementById('sim-run')],
      ['saveCircuit','S',$('keep')]
    ]) ace.commands.addCommand({name,bindKey:{win:'Ctrl-'+key,mac:'Command-'+key},exec:()=>button.click()});
    new ResizeObserver(()=>ace.resize()).observe(host);
    $('source').hidden=true;
    $('experiment').classList.add('workspace');
    $('experiment').hidden=false;
    $('source-title').textContent=trial.title+' · '+(python?'MicroPython':language);
    let version=0,compiled;
    function status(message,error=false) {
      result.textContent=message;
      result.toggleAttribute('data-error',error);
    }
    function locate(line,col=1) {ace.gotoLine(line,col-1,true);}
    function error(message) {
      status(message,true);
      const match=[...message.matchAll(/line (\d+)(?:, column (\d+))?/ig)].at(-1);
      if (!match) return;
      const line=Number(match[1]),col=Number(match[2]||1);
      session.setAnnotations([{row:line-1,column:col-1,text:message.split('\n').at(-1),type:'error'}]);
      locate(line,col);
    }
    async function build() {
      const current=version;
      session.clearAnnotations();
      status('Checking program…');
      try {
        compiled??=DeckSources.build(trial.mode,trial.path,session.getValue());
        const program=await compiled;
        if (current!==version) throw Error('Program changed. Run again.');
        status('Verified for simulation');
        return program;
      } catch (e) {
        if (current===version) {compiled=null;error(e.message);}
        throw e;
      }
    }
    function describe() {
      $('restore').disabled=session.getValue()===trial.source;
      status('Ctrl/⌘ + Enter to run or pause. Editing stops the simulation.');
    }
    session.on('change',()=>{
      version++;
      compiled=null;
      session.clearAnnotations();
      invalidate();
      describe();
    });
    describe();
    $('verify').onclick=()=>build().catch(()=>{}); // Diagnostics are shown by build().
    $('restore').onclick=()=>{
      if (!window.confirm('Replace this draft with the original example?')) return;
      ace.setValue(trial.source,-1);
      ace.focus();
    };
    return {build,error,locate,get dirty(){return session.getValue()!==trial.source;}};
  }
  return {prepare,editor,save};
})();
