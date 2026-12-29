'use strict';

// Code Studio supplies its own tabs. The other hosts use one lazy Ace
// instance, with a new session (including undo history) for each draft.
const DeckProgramEditor=(()=>{
  function status(node) {
    return (message,error=false)=>{
      node.textContent=message;
      node.toggleAttribute('data-error',error);
    };
  }
  function bind({active,target,editor,report,validate,controls,assigned}) {
    let annotated,marked,gutter,breaks,executionMarker;
    // Keep the worker's paused statement visible even when the cursor
    // moves to a caller or the user navigates to another line.
    function execution(line) {
      const session=active()?.session;
      if (executionMarker) {
        if (executionMarker.session===session && executionMarker.line===line) return;
        executionMarker.session.removeMarker(executionMarker.id);
        executionMarker=null;
      }
      if (session?.highlightLines && Number.isInteger(line) && line>0 && line<=session.getLength()) {
        const {id}=session.highlightLines(line-1,line-1,'deck-execution-line');
        executionMarker={session,id,line};
      }
    }
    function clearBreakpoints() {
      if (gutter) gutter.editor.off('guttermousedown',gutter.click);
      marked?.clearBreakpoints();
      gutter=marked=breaks=null;
    }
    // Breakpoints belong to the running worker. Ace just mirrors its
    // acknowledged list and forwards gutter clicks while paused.
    function breakpoints(lines,toggle) {
      const session=active()?.session,view=editor();
      if (marked===session && !!toggle===!!gutter && lines && breaks===lines.join(',')) return;
      clearBreakpoints();
      if (!session?.setBreakpoints || !view || !lines) return;
      marked=session;
      breaks=lines.join(',');
      session.setBreakpoints(lines.map(line=>line-1));
      if (!toggle) return;
      function click(event) {
        if (active()?.session!==session || !event.domEvent.target.classList.contains('ace_gutter-cell')) return;
        toggle(event.getDocumentPosition().row+1);
        event.stop();
      }
      gutter={editor:view,click};
      view.on('guttermousedown',click);
    }
    function clear() {
      annotated?.clearAnnotations();
      annotated=null;
    }
    function locate(line,col=1) {editor()?.gotoLine(line,Math.max(0,col-1),true);}
    function error(message) {
      report(message,true);
      const point=DeckProgramSession.diagnostic(message);
      if (!point || !active()?.session) return;
      annotated=active().session;
      annotated.setAnnotations([point]);
      locate(point.row+1,point.column+1);
    }
    function read() {
      const file=active(),plan=target();
      if (!plan || !file?.session || file.binary) return;
      return {target:plan,mode:plan.mode,buffer:file.session,path:file.path,
        source:DeckSources.normalize(file.session.getValue())};
    }
    function notify({action,draft,image,checking,error:problem}) {
      controls?.();
      if (checking) {
        clear();
        report('Checking '+draft.path.split('/').at(-1)+'…');
      } else if (problem) error(problem.message);
      else {
        const profile=DeckCapabilities.firmware(draft.mode);
        const summary=profile.description+(profile.python?'':' · '+image.instructions.length+' simulation instructions');
        const result=action==='Verify'?'Verified for simulation':action==='Compile'?'Compiled for simulation':'Simulation program';
        const file=active();
        const suffix=assigned && draft.path!==assigned()?' · Unassigned':'';
        report(result+' · '+file.name+(file.dirty?' (draft)':'')+' · '+summary+suffix);
      }
    }
    const session=DeckProgramSession.create({read,validate,notify});
    function changed() {
      if (!session.changed()) return false;
      execution();
      clearBreakpoints();
      clear();
      return true;
    }
    function reset() {session.reset();clear();execution();clearBreakpoints();}
    function download() {
      const file=active();
      if (file?.session && !file.binary)
        DeckResources.download(file.path.split('/').at(-1),new Blob([file.session.getValue()],{type:'text/plain;charset=utf-8'}));
    }
    return {build:session.build,changed,reset,error,locate,breakpoints,execution,download,
      get text(){const file=active();return file?.binary?undefined:file?.session?.getValue();},
      get dirty(){return active()?.dirty;},get buffer(){return active()?.session;},
      get path(){return active()?.path;},get checking(){return session.checking;}};
  }

  async function mount(host,{run,save,signal}) {
    await DeckResources.script('lib/workspace/vfs-editor.js');
    await loadVfsAce();
    if (signal.aborted) throw Error('This program editor is closed.');
    const ace=createVfsAceEditor(host,signal);
    const empty=ace.session;
    ace.setOptions({enableKeyboardAccessibility:true,textInputAriaLabel:'Controller program'});
    bindVfsProgramKeys(ace,run,save);
    const resize=new ResizeObserver(()=>ace.resize());
    resize.observe(host);
    signal?.addEventListener('abort',()=>{resize.disconnect();ace.destroy();},{once:true});
    function open(target,report,onChange,controls) {
      const {path,mode}=target,source=DeckSources.normalize(target.source);
      const {session,language}=createVfsAceSession(path,source);
      ace.setSession(session);
      const python=DeckCapabilities.python(mode);
      ace.setOptions({tabSize:python?4:2,useSoftTabs:true});
      const file={path,session,name:path.split('/').at(-1),dirty:false};
      const draft=bind({active:()=>file,target:()=>target,editor:()=>ace,report,controls});
      session.on('change',()=>{
        file.dirty=DeckSources.normalize(session.getValue())!==source;
        if (draft.changed()) onChange();
      });
      function dispose() {
        draft.reset();
        ace.setSession(empty);
        session.destroy();
      }
      return {build:draft.build,error:draft.error,locate:draft.locate,breakpoints:draft.breakpoints,execution:draft.execution,
        download:draft.download,reset:draft.reset,dispose,
        language:python?'MicroPython':language,get dirty(){return file.dirty;},
        get checking(){return draft.checking;},get text(){return session.getValue();},
        restore(){session.setValue(source);ace.focus();}};
    }
    return {open,ace};
  }

  return {bind,mount,status};
})();
