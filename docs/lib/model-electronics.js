'use strict';

// The circuit tools are an optional perspective on the open assembly.
// The outer workspace retains the draft, its camera and its history.
const DeckModelElectronics=(()=>{
  const root=new URL('../',document.currentScript.src);
  const url=path=>new URL(path,root).href;
  async function load() {
    await DeckResources.script('lib/model-bench.js');
    const {styles,provided,storage,scripts}=DeckModelBench;
    DeckResources.provided(provided);
    if (typeof DeckDesignRecovery!=='undefined') DeckResources.provided(storage);
    for (const style of styles) {
      const href=url('lib/'+style+'.css');
      if ([...document.styleSheets].some(sheet=>sheet.href===href)) continue;
      const link=document.createElement('link');
      link.rel='stylesheet';
      link.href=href;
      document.head.append(link);
    }
    await DeckResources.scripts([...storage,...scripts]);
    if (!window.vfsReady) {
      window.vfsReady=openVfs();
      window.vfsReady.catch(()=>{}); // A temporary trial never waits for browser storage.
    }
    return DeckCircuitCreation.loadTemplates();
  }

  function bind({session,persistence,container,stage,prepare,notify,linked:remember,perspectives,setup}) {
    let closed=false,panel,host,opening=false,leaving;
    const toolbar=container.querySelector('.model-toolbar');
    const assembly=container.querySelector('[data-action="tree"]');
    const active=()=>!closed;
    function dispose() {
      const current=host;
      host=null;
      current?.workspace?.dispose();
      // If opening failed before the circuit acquired the canvas, there
      // was no perspective to return it during disposal.
      if (current && !current.surface.closed) current.surface.restore();
      if (panel) {
        toolbar.prepend(assembly);
        panel.remove();
        delete container.dataset.controllerView;
        container.removeAttribute('data-model-stage');
      }
      panel=null;
      if (active()) perspectives?.construction();
    }
    function leave() {
      if (leaving) return leaving;
      const current=host;
      if (!current?.leave) return Promise.resolve(false);
      leaving=current.leave().then(ok=>{
        if (!ok || host!==current) return false;
        dispose();
        perspectives?.focus();
        return true;
      }).finally(()=>{leaving=null;});
      return leaving;
    }
    const revision=()=>({...persistence?.revision,build:session.build});
    function matches(data) {
      const assembly=data.layout.simulation?.assembly;
      return assembly?.model===session.data.id && assembly.source===session.resolved.sourceId &&
        DeckCatalog.snapshotBuild(assembly)===(session.build||'') &&
        (!assembly.modelFile || assembly.modelFile.id===persistence?.revision?.modelFile?.id);
    }
    async function ready() {
      await prepare();
      if (persistence && (!await persistence.flush() || !await persistence.verify()))
        throw Error('Resolve the model save conflict before connecting.');
    }
    async function readLinked(store,id,expected=setup?.project(id)?.fileId) {
      const entry=await store.read(id);
      if (!matches(entry.data)) throw Object.assign(Error('The saved circuit uses a different model or build. Choose another circuit in Setup.'),{code:'MISMATCH'});
      if (expected && expected!==entry.file.fileId)
        throw Object.assign(Error('The linked circuit file was replaced. Review the replacement in Setup.'),{code:'MISMATCH'});
      return entry;
    }
    async function show(vfs,store,entry,initial,state) {
      const savedSetup=store && setup?.project(entry.data.id);
      if (savedSetup && savedSetup.fileId===entry.file.fileId) state??=savedSetup.state;
      const surface=stage.lend();
      Object.assign(surface,{session,resolved:session.resolved,temporary:!store,
        build:session.build,revision:store?'Saved snapshot':'Model revision '+session.physicalRevision});
      const current=host={surface,url,initial,state,active:()=>active() && current===host,
        stateChanged(state) {
          if (store && current.active()) setup?.remember(null,entry,vfs,state);
        },
        reveal(dock) {
          // On narrow screens the instruments are below the stage. Scroll
          // only on explicit navigation, never on a frame or panel update.
          if (dock.hidden || current.perspective==='program') panel.scrollTop=0;
          else dock.scrollIntoView({block:'nearest'});
        },
        presentViews(id,available,modelStage) {
          if (!current.active()) return;
          current.perspective=id;
          container.dataset.controllerView=id;
          container.toggleAttribute('data-model-stage',modelStage);
          perspectives?.show(id,available);
        },
        mounted(workspace){current.workspace=workspace;},
        copied(entry){notify('Saved a circuit copy · '+entry.data.name);},
        async reload(saved) {
          if (!current.active()) return;
          if (!matches(saved.data)) throw Error('The saved circuit now uses another model or build. Return to the model to choose another circuit.');
          dispose();
          try {await show(vfs,store,saved,current.perspective);}
          catch (error) {if (active()) notify(error.message);}
        },
        async saved(id,state) {
          if (!current.active()) return;
          const view=current.perspective;
          perspectives?.loading(true);
          try {
            const storage=await window.vfsReady;
            const files=DeckDesignStore.open(storage,'circuits',DeckCircuitSession.check);
            const saved=await readLinked(files,id);
            if (!current.active()) return;
            // Bind the new revision-checked files in the same perspective.
            // Releasing the trial stops its worker before the next mount.
            dispose();
            await show(storage,files,saved,view,state);
            if (active()) notify('Saved to My Circuits · '+saved.data.name);
          } catch (error) {
            // The write has committed. Even if the file disappears before
            // re-opening, never leave the locked trial covering the model.
            if (current.active()) dispose();
            if (active()) notify('Circuit saved in My Circuits. Could not reopen it. '+error.message);
          } finally {if (active()) perspectives?.loading(false);}
        }};
      panel=document.createElement('section');
      panel.className='design-page workbench model-bench';
      panel.setAttribute('aria-label','Model simulation · '+entry.data.name);
      // Only trusted, generated UI goes through the HTML parser.
      panel.innerHTML=DeckModelBench.html;
      panel.querySelector('#wb-title').textContent=entry.data.name;
      panel.querySelector('#wb-project').hidden=true;
      panel.querySelector('#wb-assembly').hidden=true;
      panel.querySelector('#circuit-done').hidden=true;
      // The assembly tree and its toggle keep their selection, search and
      // keyboard bindings. Only the construction tools yield to the controller.
      container.dataset.controllerView='loading';
      container.append(panel);
      panel.querySelector('.wb-toolbar').prepend(assembly);
      try {
        await DeckWorkbench.connect(current,vfs,store,entry);
        if (!current.active()) return;
        if (store) {
          remember?.(entry.data.id);
          await setup?.remember(null,entry,vfs,current.workspace.session.result.state);
          if (!current.active()) return;
        }
        perspectives?.focus();
      } catch (error) {
        if (current.active()) dispose();
        throw error;
      }
    }

    const trial=id=>DeckCircuitCreation.fromModel(session.resolved,revision(),id);
    const wiring=id=>DeckCircuitCreation.wiring(session.resolved,revision(),id);
    // Both entry points must validate the same live revision before
    // lending the scene. A stored choice is re-read by ID on every open.
    async function start(vfs,store,create,initial) {
      await ready();
      if (!active()) return;
      const revision=session.revision;
      const entry=await create();
      if (!active()) return;
      if (session.revision!==revision)
        throw Error('The model changed while opening the simulation. Try again.');
      if (!matches(entry.data))
        throw Error('The saved circuit now uses another model or build. Choose another circuit in Setup.');
      await show(vfs,store,entry,initial);
    }

    // Only an unconfigured model needs discovery. Never choose between
    // different experiments by timestamp or by the display name of a file.
    async function automatic(vfs,templates,perspective,create) {
      const store=DeckDesignStore.open(vfs,'circuits',DeckCircuitSession.check);
      async function resolve() {
        if (!active()) return true;
        const before=session.revision;
        let result;
        try {result=await store.list();}
        catch {
          notify('Could not check My Circuits. Using a temporary setup.');
          return false;
        }
        if (!active()) return true;
        if (before!==session.revision) throw Error('The model changed during setup. Try again.');
        const linked=result.entries.filter(({data})=>matches(data));
        setup.list(linked);
        if (linked.length) {
          await templates.loadSimulator();
          const usable=linked.filter(({data})=>{
            const {assembly,followModel}=data.layout.simulation;
            if (persistence) {
              const status=DeckRobotProject.sourceState(assembly,{source:session.resolved.sourceId,...revision()});
              if (status!=='current' && !(status==='changed' && followModel)) return false;
            } else if (session.physicalRevision || !sameBuild(assembly)) return false;
            return DeckCircuitCreation.programmable(data);
          });
          if (usable.length===1) {
            const id=usable[0].data.id;
            await start(vfs,store,()=>readLinked(store,id),perspective);
            return true;
          }
          notify('Choose a saved circuit in Setup to use its snapshot and program. Opening a temporary example.');
          return false;
        }
        // Browsing, catalog trials and custom blank boards never create
        // files. Only the first automatic controller on a personal model does.
        if (!persistence || result.errors.length || setup.configuration('auto').kind!=='controller') return false;
        await ready();
        if (!active()) return true;
        const draft=await create();
        if (!active()) return true;
        if (draft.blank) return false;
        if (before!==session.revision || !matches(draft.data))
          throw Error('The model changed during setup. Try again.');
        let id;
        try {id=await DeckCircuitCreation.keepModel(vfs,draft);}
        catch (error) {
          if (!active()) return true;
          notify('Could not save the personal simulation. Using a temporary setup. '+error.message);
          return false;
        }
        if (active()) await start(vfs,store,()=>readLinked(store,id),perspective);
        return true;
      }
      // Recheck the list inside the lock when another tab is creating the
      // same personal model's first simulation.
      if (!persistence) return resolve();
      // Some local file origins allow IndexedDB but deny Web Locks.
      let entered=false;
      try {
        const locks=globalThis.navigator?.locks;
        if (locks) return await locks.request(setup.key,()=>{entered=true;return resolve();});
      } catch (error) {if (entered || error.name!=='SecurityError') throw error;}
      return resolve();
    }
    function sameBuild(assembly) {
      const bodies=new Map(assembly.bodies.map(body=>[body.id,body]));
      return bodies.size===session.resolved.layers.length && session.resolved.layers.every(({instance:p})=>{
        const b=bodies.get(p.id);
        return b && DeckCatalog.sameGeometry(p,b) && ['position','rotation'].every(key=>p[key].every((v,i)=>v===b[key][i]));
      });
    }

    // The Setup form can be opened while the current controller is running.
    // Send it descriptions only. Re-read the chosen file before opening it.
    async function circuits() {
      const templates=await load();
      const vfs=await window.vfsReady;
      const store=DeckDesignStore.open(vfs,'circuits',DeckCircuitSession.check);
      const {entries,errors}=await store.list();
      const linked=entries.filter(({data})=>matches(data));
      const items=[
        ...linked.map(({data,file})=>({kind:'linked',id:data.id,fileId:file.fileId,label:'Open · '+data.name})),
        {kind:'blank',label:'Blank breadboard'},
        ...entries.map(({data,file})=>({kind:'copy',id:data.id,fileId:file.fileId,label:'Copy · '+data.name})),
        ...templates.sources().map(({name,id})=>({kind:'template',id,label:'Template · '+name}))
      ];
      return {items,warning:errors[0]||''};
    }
    async function createProject(vfs,store,templates,{source,name}) {
      let template;
      if (source.kind==='copy') {
        template=await store.read(source.id);
        if (template.file.fileId!==source.fileId) throw Error('This circuit was replaced. Refresh Setup before copying it.');
      } else if (source.kind==='template') {
        template=templates.get(source.id);
        if (!template) throw Error('Choose an available circuit template.');
      } else if (source.kind!=='blank') throw Error('Choose a starting circuit.');
      if (!active()) return;
      const result=await DeckCircuitCreation.personal(vfs,name,template,
        {model:session.data,source:session.resolved.sourceId,...revision()});
      if (result.warning && active()) notify('Copied the wiring without the program. '+result.warning);
      return store.read(result.id);
    }
    async function open({perspective='simulate',id,fileId,choice,create}={}) {
      if (closed || opening || host) return;
      opening=true;
      try {
        const templates=await load();
        if (!active()) return;
        if (!id && !create) {
          const value=choice??setup?.value??'auto';
          const configuration=value==='auto'?undefined:value;
          const example=()=>perspective==='wiring'?wiring(configuration):trial(configuration);
          if (value==='auto' && setup?.storage && await automatic(setup.storage,templates,perspective,example)) return;
          if (!active()) return;
          await start(null,null,example,perspective);
          if (host && choice) {
            remember?.();
            await setup.remember(choice);
          }
          return;
        }
        const vfs=await window.vfsReady;
        if (!active()) return;
        if (!vfs) throw Error('Browser storage is unavailable.');
        const store=DeckDesignStore.open(vfs,'circuits',DeckCircuitSession.check);
        if (create) return await start(vfs,store,()=>createProject(vfs,store,templates,create),'wiring');
        try {
          await start(vfs,store,()=>readLinked(store,id,fileId),perspective);
        } catch (error) {
          if (active() && setup && ['ENOENT','MISMATCH'].includes(error.code)) {
            const selected=setup.value===id;
            setup.forget(id);
            if (selected) {
              remember?.();
              await setup.remember('auto');
              perspectives?.construction();
            }
          }
          if (error.code==='ENOENT') throw Error('This circuit is missing. Choose another circuit in Setup.');
          throw error;
        }
      } catch (error) {if (active()) notify(error.message);}
      finally {opening=false;}
    }
    return {open,circuits,navigate:id=>host?.navigate?.(id),leave,get connected(){return !!host;},close(){
      closed=true;
      dispose();
    }};
  }
  return {bind};
})();
