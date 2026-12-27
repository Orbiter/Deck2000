'use strict';

// The IDE always executes the active editor buffer. Saving and assigning a
// file is a separate, explicit action. My Circuits only reads saved bytes.
function DeckStudioSimulation({vfs,active,editor,openFile,refreshTree,saveFile,showExplorer}) {
  const store=DeckDesignStore.open(vfs,'circuits',DeckCircuitSession.check);
  let templates;
  const el=id=>document.getElementById('studio-'+id);
  const studio=document.getElementById('code-studio'),select=el('circuit');
  const transport=document.getElementById('sim-transport');
  transport.hidden=true;
  let choices=new Map();
  let persistence,recovery,retryEdit;
  let selected,link,assigned,guide,programs,busy=false;
  function status(message,error=false) {
    document.getElementById('program-result').textContent=message;
    document.getElementById('program-result').toggleAttribute('data-error',error);
  }
  function view(show) {
    if (show) showExplorer(false);
    else canvas.cancel();
    studio.toggleAttribute('data-bench',show);
    bench.hidden=!show;
    el('view').textContent=show?'Hide bench':'Show bench';
    el('view').setAttribute('aria-expanded',String(show));
    if (show && selected) workspace.show();
    editor()?.resize(true);
  }
  function controls() {
    const file=active();
    const blocked=busy || !!persistence?.failed;
    canvas.refreshHistory(blocked || !selected);
    const runnable=selected && !selected.problem && file?.session && !file.binary && DeckSources.valid(file.path,selected.plan.mode);
    select.disabled=busy || !!persistence?.dirty;
    el('refresh').disabled=busy;
    el('program').disabled=blocked || !select.value || !!selected?.problem;
    el('guide').hidden=!guide;
    el('guide').disabled=busy || !guide;
    el('program').textContent=!selected?'Create copy':assigned?'Open program':'Copy program';
    el('view').disabled=busy || !selected;
    el('assign').disabled=blocked || !runnable;
    const enabled=!!runnable && !blocked && !programs.checking;
    // A controller-free test can run directly from its circuit.
    workspace.panel?.setLaunchEnabled(enabled || !!selected && !selected.plan.controller && !blocked);
    transport.hidden=!selected;
  }
  function describe() {
    if (!selected) return status(guide?
      'Create copy uses the simulator program. Create with guide sketch uses the original Arduino example from the wiring guide.':
      'Create a personal circuit and its source file, or choose a saved circuit.');
    const {plan}=selected;
    if (!plan.problem && !plan.controller)
      return status('Run or step the circuit test. Connect a supported controller to run a program.');
    if (selected.problem) return status(selected.problem,true);
    const file=active(), name=plan.support.controller;
    const profile=DeckCapabilities.firmware(plan.mode);
    const kind=profile.description+(profile.python?'':' · simulation only');
    const current=file?.session && DeckSources.valid(file.path,plan.mode);
    const action=current?(file.path===assigned?'Assigned file':'Unassigned file')+
      (file.dirty?' · Run uses this draft':' · Run uses the open tab'):'Open a '+DeckSources.extension(plan.mode)+' program';
    status(name+' · '+kind+' · '+action+(assigned && file?.path!==assigned?' · Assigned to '+assigned:''));
  }
  function changed() {
    // Refocusing or saving the same tab leaves its running program intact.
    if (programs?.changed() && selected?.plan.controller) workspace.panel?.programChanged();
    if (!busy) {controls();describe();}
  }
  async function validateProgram() {
    if (selected.problem) throw Error(selected.problem);
    const session=persistence;
    if (!await session.verify()) throw Error(session.status);
  }
  function updateTarget(edits) {
    const {plan}=workspace.panel;
    selected={data:edits.data,edits,plan,problem:controllerProblem(plan)};
  }
  function controllerProblem(plan) {
    return plan.problem || (!plan.controller && 'Connect a supported controller to run a program.');
  }
  async function readAssignment() {
    const {data,plan,problem}=selected;
    link=assigned=null;
    if (!problem) {
      link=DeckSources.open(vfs,data.id,plan);
      assigned=await link.read();
    }
  }
  // All operating states share the same file revision and wiring history.
  // Keep the board editable when an intermediate connection blocks a run.
  function editBoard(command) {
    return perform(async()=>{
      if (!selected || persistence.state==='conflict') return false;
      retryEdit=command;
      let accepted;
      try {
        accepted=await command(selected.edits);
        if (!accepted) return false;
      } catch (error) {
        if (persistence.failed) throw Error(persistence.status);
        throw error;
      }
      retryEdit=null;
      // The session has already published the revision to the workspace.
      // A color change or a move outside the board keeps the same target.
      const changed=selected.plan!==workspace.panel.plan;
      if (changed) programs.reset();
      updateTarget(selected.edits);
      if (changed) await readAssignment();
      describe();
      return accepted;
    });
  }
  // Both state selectors operate on the open project. Changing state
  // invalidates its readings without closing the bench or replacing history.
  function selectState(state) {
    return perform(async()=>{
      const {data,edits}=selected;
      const changed=!persistence.dirty && edits.setOperatingState(state);
      select.value=data.id+'/'+edits.result.state;
      if (!changed) return false;
      programs.reset();
      updateTarget(edits);
      await readAssignment();
      await vfs.put('studio.circuit',select.value);
      await persistence.verify();
      describe();
      return true;
    });
  }
  const workspace=DeckCircuitWorkspace.mount({
    title:id=>templates.title(id),disabled:()=>busy?'Wait for the current edit to finish.':
      persistence?.failed && 'Resolve the circuit save error before editing.',
    edit:editBoard,
    showDebug(){workspace.showPanel('controls');},
    onPanel(){if (bench.hidden) view(true);},
    selectState,
    onSelection({part}){if (part) workspace.showPanel('components');},
    onProbe(){workspace.showPanel('inspect');}
  });
  const {bench,canvas}=workspace;
  async function selectTarget() {
    programs.reset();
    view(false);
    workspace.showPanel('controls',false);
    recovery=retryEdit=null;
    const choice=choices.get(select.value);
    persistence=choice?.persistence;
    selected=link=assigned=guide=null;
    if (!choice) {
      workspace.detach();
      guide=await templates.guideSketch(select.value);
      return describe();
    }
    choice.edits.setOperatingState(choice.state);
    workspace.attach(choice.edits);
    workspace.simulation({studio:programs,settings:false,beforeStart(){if (bench.hidden) view(true);}});
    workspace.draw();
    updateTarget(choice.edits);
    recovery=workspace.bindRecovery(persistence,{
      before:document.getElementById('program-result'),status:el('circuit-save'),
      blocked:()=>busy && 'Wait for the current operation to finish.',
      onRetry:()=>editBoard(retryEdit),
      onCopy:reopen,onReload:reopen,onChange:controls
    });
    await readAssignment();
    await vfs.put('studio.circuit',select.value);
    describe();
  }
  // Refresh only the circuit binding. Open source buffers, including
  // unsaved drafts, must survive recovery and never be assigned to a copy.
  function reopen(entry) {
    return perform(async()=>{
      const visible=!bench.hidden;
      await refresh(entry.data.id+'/'+selected.edits.result.state,true);
      if (visible) view(true);
      await refreshTree();
    });
  }
  async function refresh(id=select.value,required=false) {
    const {entries,errors}=await store.list();
    const groups=[],next=new Map();
    const group=(name)=>{
      const node=document.createElement('optgroup');
      node.label=name;
      groups.push(node);
      return node;
    };
    for (const [name,items] of templates.exampleGroups({programmable:true})) {
      const templates=group('New · '+name);
      for (const {id,label} of items) templates.append(new Option('New · '+label,id));
    }
    const personal=group('My circuits');
    for (const entry of entries) {
      const persistence=store.session(entry,{confirmed:true});
      const edits=DeckCircuitWorkspace.prepare(entry.data,{persistence}),{data}=edits;
      // A project must remain editable before a controller is installed
      // and after one is removed. Only firmware actions require a target.
      for (const {state} of edits.results) {
        const key=data.id+'/'+state;
        next.set(key,{edits,state,persistence});
        personal.append(new Option(data.name+(data.circuit.states.length>1?' · '+state:''),key));
      }
    }
    // Keep the current binding until the replacement has been validated
    // and is selectable, including after a concurrent delete or bad edit.
    const project=id.split('/')[0];
    const byId=[...next.keys()].find(key=>key.startsWith(project+'/'));
    if (required && !byId)
      throw Error('Could not reopen the circuit. '+(errors[0]||'It was removed or is unavailable.'));
    choices=next;
    if (!choices.size) groups.pop();
    select.replaceChildren(...groups);
    select.value=choices.has(id)?id:byId||
      (templates.get(id)?.programmable?id:templates.blink);
    await selectTarget();
    if (errors.length) status('Some circuit files could not be opened. '+errors[0],true);
  }
  async function program(useGuide=false) {
    if (!selected) {
      const names=new Set([...choices.values()].map(item=>item.edits.data.name));
      const {id,state}=await DeckCircuitCreation.studio(vfs,select.value,names,useGuide);
      await refresh(id+'/'+state,true);
      if (!assigned) throw Error('Could not open the new program. Refresh the circuit list.');
    }
    if (!assigned) {
      if (!await persistence.verify()) throw Error(persistence.status);
      assigned=await link.copy();
    }
    await refreshTree();
    await openFile(assigned);
    if (active()?.path!==assigned) throw Error('Cannot open '+assigned+'. Refresh or assign another file.');
    describe();
    view(true);
  }
  async function assign() {
    const file=active();
    const image=await programs.build('Verify');
    if (file!==active() || image.path!==file.path || image.source!==DeckSources.normalize(file.session.getValue()))
      throw Error('The active program changed. Verify it again.');
    await saveFile(file);
    if (file!==active() || file.dirty || file.error || file.saving) throw Error('Save the current file successfully before assigning it.');
    if (!await persistence.verify()) throw Error(persistence.status);
    if (file!==active() || file.dirty || file.saving) throw Error('The active program changed. Assign it again.');
    assigned=await link.assign(file.path,{file:file.snapshot,source:file.session.getValue()});
    await refreshTree();
    describe();
  }
  async function perform(task) {
    if (busy) return false;
    busy=true;
    controls();
    try { return await task(); }
    catch (e) {status(e.message,true);return false;}
    finally {busy=false;controls();}
  }
  select.onchange=()=>{
    const choice=choices.get(select.value);
    if (selected && choice?.edits===selected.edits) return selectState(choice.state);
    return perform(async()=>{
      await selectTarget();
      // Inactive choices may have changed since the list was populated.
      if (persistence) await persistence.verify();
    });
  };
  el('refresh').onclick=()=>{
    if (!recovery || recovery.confirmDiscard()) return perform(()=>refresh());
  };
  el('program').onclick=()=>perform(program);
  el('guide').onclick=()=>perform(()=>program(true));
  el('assign').onclick=()=>perform(assign);
  el('view').onclick=()=>view(bench.hidden);
  perform(async()=>{
    templates=await DeckCircuitCreation.loadTemplates();
    await templates.loadSimulator();
    programs=DeckProgramEditor.bind({active,editor,report:status,controls,assigned:()=>assigned,
      target:()=>selected?.plan,validate:validateProgram});
    const previous=await vfs.get('studio.circuit').catch(()=>undefined);
    await refresh(typeof previous==='string'?previous:'');
  });
  return {changed,showFiles(){if (!bench.hidden) view(false);}};
}
