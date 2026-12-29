'use strict';

// One source for Verify, Compile, Run, Debug and replay. Studio supplies its
// active tab. A guide owns an in-memory example. Personal circuits read the
// assigned revision unless the user has explicitly opened an editor buffer.
function DeckProgramWorkspace({el,listen,signal,studio,trial,target,showProgram,debug,change,reset,use,render}) {
  const ui=id=>document.getElementById('program-'+id);
  const report=DeckProgramEditor.status(ui('result'));
  const sources=DeckSimulationSync.scope();
  const personal=!studio && !trial;
  let editor,draft,file,opening=false,saving=false,loading=false,copying=false;
  let binding,assignment,fetching,sourceError,stale=false;
  let active=false,review=false,starting=false,enabled=true,debugging=false;
  const buffer=()=>studio || draft;
  const compatible=()=>!file || (file.mode===target()?.mode && file.controller===target()?.controller);
  const unavailable=()=>!!draft && !compatible();
  let tab;
  try {tab=window.sessionStorage;} catch {}
  const checks=DeckHardwareChecks.create(tab,recovery);
  function recovery(plan=target()) {
    if (signal.aborted) return;
    const {profile}=DeckDeployment.resolve(plan);
    const inspect=checks.forBoard(profile).warning;
    const deploy=ui('deploy');
    deploy.toggleAttribute('data-recovery',inspect);
    const label=inspect?'Put on controller · Inspect hardware':'Put on controller';
    if (deploy.textContent!==label) deploy.textContent=label;
  }
  const currentProgram=()=>({
    plan:target(),path:file?.path || studio?.path,changed:stale || unavailable(),
    origin:trial?.title || (file?.generated?'Simulation example':'Editor file'),dirty:buffer()?.dirty,
    text:buffer()?.text,buffer:studio?.buffer || draft,locked:!enabled || active || review || starting || saving || opening || loading || copying || buffer()?.checking,
    guide:trial?.guide,temporary:!!trial,
    download:ui('download').disabled?null:()=>buffer()?.download()
  });
  const monitor=DeckHardwareMonitor(el('hardware'),signal,currentProgram,checks,()=>deployment.open());
  const builds=DeckFirmwareBuildView(ui('builds'),signal,currentProgram,(line,column)=>buffer()?.locate(line,column),
    selection=>deployment.open(selection));
  const deployment=DeckDeploymentView(ui('deploy'),signal,currentProgram,monitor.open,builds.open,checks);
  const message=value=>{el('assignment').textContent=value;};
  function controls() {
    const plan=target(),program=buffer();
    recovery(plan);
    const ready=!!plan?.controller && !plan.problem && compatible();
    const locked=opening || saving || loading || review || starting;
    const canBuild=!!program && ready && enabled && !locked && !program.checking;
    for (const id of ['verify','compile']) ui(id).disabled=!canBuild;
    const debugText=debugging?'Show debugger':'Debug';
    if (ui('debug').textContent!==debugText) ui('debug').textContent=debugText;
    ui('debug').disabled=debugging?review:!canBuild || active || el('debug').hidden || el('debug-start').disabled;
    ui('builds').hidden=!builds.supports(plan);
    ui('download').disabled=!program || !!studio && !enabled && !program.checking;
    const open=el('open-program');
    open.hidden=!!studio || !draft && !ready;
    open.disabled=opening || loading || review || starting;
    if (!personal && !draft) return;
    if (draft) {
      ui('save').disabled=!canBuild || copying || !trial && !file.generated && !draft.dirty;
      ui('copy').hidden=!!trial || !draft.dirty && !stale;
      ui('copy').disabled=copying || saving;
      ui('restore').disabled=!draft.dirty || saving || review;
      ui('cancel').disabled=saving || copying;
      const label=!compatible()?'Target changed':stale?'File changed elsewhere':draft.dirty?'Unsaved draft':
        trial?'Temporary':file.generated?'Example':'Saved';
      if (ui('state').textContent!==label) ui('state').textContent=label;
    }
    if (!personal) return;
    for (const id of ['source','copy-source','refresh']) el(id).disabled=locked || !!draft;
    el('edit-source').hidden=!!draft || !ready || !!sourceError;
    el('edit-source').disabled=locked;
    const editText=assignment?'Edit saved file':'Edit example';
    if (el('edit-source').textContent!==editText) el('edit-source').textContent=editText;
    el('sketch').hidden=!!draft || !ready || !!plan.routing.connectionTest;
  }
  function update(state) {
    // Board readings can arrive fifty times a second. Only touch the
    // program actions when their availability actually changes.
    if (active===state.active && review===state.review && starting===state.starting &&
        enabled===state.enabled && debugging===state.debugging) return;
    ({active,review,starting,enabled,debugging}=state);
    controls();
  }
  for (const action of ['Verify','Compile']) {
    ui(action.toLowerCase()).onclick=()=>buffer().build(action).catch(()=>{}); // The editor displays the diagnostic.
  }
  ui('debug').onclick=debug;
  ui('download').onclick=()=>buffer()?.download();
  function describe() {
    controls();
    if (!compatible()) return report('Restore the original controller and operating mode to use this draft.',true);
    if (stale) return report('The saved file or assignment changed. Download your draft or save a draft copy before reopening.',true);
    report(draft.dirty?'Run and Debug use this draft. Changes have not been saved.':
      trial?'Edit this example and run it here. Save to My Circuits to keep a private copy.':
      file.generated?'Run this draft before saving a private copy.':'Run uses this draft. Saving updates all circuits assigned to this file.');
  }
  function changed() {
    change();
    describe();
  }
  function focus() {
    ui('editor').scrollIntoView?.({block:'nearest'});
    editor.ace.resize(true);
    editor.ace.focus();
  }
  async function mount(source,valid) {
    editor??=await DeckProgramEditor.mount(ui('code'),{run:el('run'),save:ui('save'),signal});
    if (signal.aborted || !valid()) return;
    file=source;
    draft=editor.open(file,report,changed,controls);
    ui('path').textContent=trial?.title || file.path;
    ui('language').textContent=draft.language;
    ui('save').textContent=trial?'Save to My Circuits':file.generated?'Save and assign':'Verify and save';
    ui('restore').textContent=trial || file.generated?'Restore example':'Revert';
    ui('cancel').hidden=!!trial && !trial.blank;
    ui('editor').hidden=false;
    describe();
  }
  function close() {
    draft?.dispose();
    file=draft=null;
    stale=false;
    if (!studio) ui('editor').hidden=true;
  }
  if (!studio) {
    ui('restore').onclick=()=>{
      if (window.confirm('Replace this draft with the text you opened?')) draft.restore();
    };
    ui('cancel').onclick=()=>{
      if (saving || draft.dirty && !window.confirm('Discard your changes to this program?')) return;
      close();
      controls();
      if (personal) reload();
      else {
        reset();
        if (!target().problem) {use();render();}
        showProgram?.(false);
      }
    };
    ui('editor').addEventListener('keydown',event=>event.stopPropagation(),{signal});
  }
  if (personal) {
    listen(window,'beforeunload',event=>{
      if (draft?.dirty || saving || copying) {event.preventDefault();event.returnValue=true;}
    });
    ui('copy').onclick=async()=>{
      const original=file,text=draft.text;
      copying=true;
      controls();
      try {
        const path=await original.saveDraft(text);
        if (file===original) report('Saved a separate draft at '+path+'. The assignment is unchanged.');
      } catch (error) {
        if (file===original) report(error.message,true);
      } finally {copying=false;controls();}
    };
    ui('save').onclick=async()=>{
      if (saving || !draft) return;
      const current=target(),valid=sources.current(),original=file;
      saving=true;
      editor.ace.setReadOnly(true);
      controls();
      try {
        const image=await draft.build('Verify');
        if (!valid() || target()!==current || !compatible() || DeckSources.normalize(draft.text)!==image.source)
          throw Error('The circuit or draft changed. Verify again.');
        await original.save(image);
        if (file!==original || signal.aborted) return;
        close();
        reload('saved');
      } catch (error) {
        if (file!==original) return;
        if (DeckFiles.conflict(error)) {
          stale=true;
          describe();
        } else report(error.message,true);
      } finally {
        saving=false;
        if (!signal.aborted) {editor.ace.setReadOnly(false);controls();}
      }
    };
  }
  async function edit() {
    if (draft) {
      showProgram?.();
      return focus();
    }
    if ((!personal && !trial?.blank) || !target()?.controller) return;
    showProgram?.();
    if (opening) return;
    const valid=sources.current(),current=target();
    opening=true;
    controls();
    try {
      await fetching;
      if (!valid()) return;
      if (sourceError) throw Error(sourceError);
      // An initially empty model board acquires its controller through
      // the parts editor. Its first draft has no saved assignment yet.
      const source=trial?{...DeckSources.example(current),states:[current.resolved.state]}:
        await DeckSources.open(await window.vfsReady,current.base.document.id,current).checkout(current.program);
      if (!valid()) return;
      await mount(source,valid);
      if (!valid() || !draft) return;
      el('files').hidden=true;
      // Loading a saved file can outlive the user's visit to Program.
      if (!ui('editor').closest('[hidden]')) focus();
      render();
    } catch (error) {
      if (valid()) {
        el('files').open=true;
        message(error.message);
        el('files').scrollIntoView?.({block:'nearest'});
      }
    } finally {opening=false;controls();}
  }
  el('open-program').onclick=el('edit-source').onclick=edit;

  async function refresh(action,path) {
    const current=target(),valid=sources.begin();
    loading=true;
    sourceError=null;
    assignment=undefined;
    el('files').hidden=false;
    controls();
    el('file-label').textContent='Controller program';
    message('Reading workspace…');
    try {
      if (action==='copy') await binding.copy();
      if (action==='assign') await binding.assign(path);
      if (!valid()) return;
      const link=DeckSources.open(await window.vfsReady,current.base.document.id,current);
      if (!valid()) return;
      binding=link;
      const files=await link.files();
      if (!valid()) return;
      const select=el('source');
      const starter=DeckCapabilities.component(current.mode)?'Generated':'Bundled';
      select.replaceChildren(new Option(starter+' program',''));
      el('copy-source').textContent='Copy '+starter.toLowerCase()+' program';
      for (const file of files) select.add(new Option(file,file));
      const selected=await link.read();
      if (!valid()) return;
      if (selected && !files.includes(selected)) select.add(new Option('Missing · '+selected,selected));
      select.value=assignment=selected;
      let program;
      if (selected) {
        const source=await link.source(selected);
        if (!valid()) return;
        program={source,path:selected,inputs:await DeckSources.revision(current.mode,selected,source)};
      }
      if (!valid()) return;
      use(program);
      render();
      el('file-label').textContent='Controller program · '+(selected?selected.split('/').at(-1):starter);
      message(action==='saved'?'Program saved. Run to test the changes.':
        action==='external'?'Controller program changed in the workspace. Run again to test it.':
        selected?'Run reads the saved file. Open Program to test a draft.':
        'Edit the example or choose a saved '+DeckSources.extension(current.mode)+' file.');
    } catch (error) {
      if (!valid()) return;
      sourceError=error.message;
      if (assignment===undefined) el('source').selectedIndex=-1;
      use();render();
      message(error.message);
      el('file-label').textContent='Controller program · Check assignment';
      el('files').open=true;
      el('code').textContent='';
      el('restore').hidden=true;
    } finally {if (valid()) {loading=false;controls();}}
  }
  function reload(action,path) {
    const plan=target();
    if (!plan || plan.problem || !plan.controller || draft) return;
    if (plan.program) use();
    reset();
    fetching=refresh(action,path);
    return fetching;
  }
  // An external write cannot replace an open buffer or advance the revision
  // used by its eventual commit. Run always identifies which text it uses.
  async function check() {
    const current=target();
    if (!personal || !current?.controller || current.problem || saving) return;
    const valid=sources.current(),opened=file;
    await fetching;
    if (!valid()) return;
    try {
      const link=DeckSources.open(await window.vfsReady,current.base.document.id,current);
      const path=await link.read();
      if (path===assignment && (!path || await link.source(path)===(opened?.source??current.program?.source)) && !sourceError) return;
    } catch {if (sourceError) return;}
    if (!valid() || opened!==file) return;
    if (draft) {stale=true;describe();render();}
    else reload('external');
  }
  el('source').onchange=()=>reload('assign',el('source').value);
  el('refresh').onclick=()=>reload();
  el('copy-source').onclick=()=>reload('copy');
  if (personal) {
    listen(window,'focus',check);
    listen(window.vfs,'change',check);
  }
  function cancel() {
    deployment.close();
    builds.close();
    monitor.close();
    sources.cancel();
    binding=fetching=undefined;
    loading=false;
    draft?.reset();
  }
  function configure() {
    const plan=target();
    el('files').hidden=true;
    if (draft) describe();
    if (plan.problem) return controls();
    if (personal && !draft && plan.controller) fetching=refresh();
    else if (buffer()) use();
    controls();
  }
  async function resolve(compare,valid) {
    const current=target();
    if (!current.controller) return;
    if (unavailable()) throw Error('Restore the controller for this draft.');
    if (buffer()) return buffer().build();
    const requireCurrent=()=>{
      if (!valid()) throw Error('Circuit changed. Start again.');
    };
    await fetching;
    requireCurrent();
    if (!DeckFirmware.ready(current.mode)) await DeckFirmware.load(current.mode);
    requireCurrent();
    if (trial) return;
    const link=DeckSources.open(await window.vfsReady,current.base.document.id,current);
    const path=await link.read();
    requireCurrent();
    if (path!==assignment) throw Error('Program assignment changed. Refresh files before running.');
    if (!path) return;
    const source=await link.source(path);
    requireCurrent();
    if (compare && source!==current.program?.source)
      throw Error('Assigned file changed. Refresh the program and repeat the run.');
    const program=await DeckSources.build(current.mode,path,source);
    requireCurrent();
    return program;
  }
  async function example(keep) {
    if (!trial.blank) await mount(trial,()=>true);
    ui('save').onclick=()=>keep.click();
  }
  function detach() {
    cancel();
    close();
    enabled=debugging=false;
    controls();
  }
  return {update,configure,cancel,detach,check,reload,resolve,example,edit,
    get exampleTarget(){return trial && (file||trial);},
    get writing(){return saving || copying;},
    get ready(){return fetching;},get draft(){return buffer();},get blocked(){return unavailable();},
    get persistable(){return personal && (!draft || !file.generated && !draft.dirty && !stale);},
    error:message=>buffer()?.error(message),locate:(...args)=>buffer()?.locate?.(...args)};
}
