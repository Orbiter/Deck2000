'use strict';

const DeckViewer = (() => {
  const T = THREE;
  function redraw(view) {
    if (view.pending) return;
    view.pending = requestAnimationFrame(() => {
      view.pending = 0;
      if (!view.borrowed) DeckModelScene.render(view);
    });
  }
  function change(view, dx=0, dy=0, factor=1) {
    if (!view.state) return;
    activate(view);
    const state = view.state;
    state.angle -= dx;
    state.elevation = Math.max(-Math.PI/2,Math.min(Math.PI/2,state.elevation+dy));
    state.zoom = Math.max(.25,Math.min(view.session ? 1000 : 8,state.zoom*factor));
    redraw(view);
  }
  function controls(view) {
    const {panel,canvas} = view;
    function showNavigationHelp() {
      // A single canvas follows the card into the workspace.
      const mode = view.session ? (view.session.inspect ? 'select' : 'move') :
        panel.closest('.expanded') ? 'object' : 'grid';
      const help = document.getElementById('navigation-help');
      for (const entry of help.querySelectorAll('[data-views]')) {
        entry.hidden = !entry.dataset.views.split(' ').includes(mode);
      }
      help.showModal();
      help.scrollTop = 0;
    }
    panel.querySelector('.navigation-info').onclick = showNavigationHelp;
    const pointers = new Map();
    const distance = () => {
      const [a,b] = pointers.values();
      return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
    };
    function start(e) {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,e);
    }
    function move(e) {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const before = pointers.size === 2 ? distance() : 0;
      pointers.set(e.pointerId,e);
      if (before) change(view,0,0,distance()/before);
      else change(view,(e.clientX-prev.clientX)*.012,(e.clientY-prev.clientY)*.012);
    }
    function finish(e) { pointers.delete(e.pointerId); }
    function wheel(e) {
      if (document.activeElement !== canvas && !e.ctrlKey && !panel.closest('.expanded')) return;
      e.preventDefault();
      change(view,0,0,Math.exp(-Math.sign(e.deltaY)*Math.min(.2,Math.abs(e.deltaY)*.002)));
    }
    function help(e) {
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return false;
      e.preventDefault();
      showNavigationHelp();
      return true;
    }
    function keys(e) {
      if (help(e)) return;
      const keys = {ArrowUp:[0,-.12],ArrowDown:[0,.12],ArrowLeft:[-.12],ArrowRight:[.12],'+':[0,0,1.15],'-':[0,0,1/1.15]};
      if (!Object.hasOwn(keys,e.key)) return;
      e.preventDefault();
      change(view,...keys[e.key]);
    }
    const wire = panel.querySelector('.wire');
    wire.onclick = () => {
      activate(view);
      view.wire = !view.wire;
      wire.setAttribute('aria-pressed',view.wire);
      redraw(view);
    };
    panel.querySelector('.reset').onclick = reset;
    function reset() {
      if (!view.model) return;
      view.resetDiscs?.();
      if (view.model.bodies) DeckModelScene.fit(view.model);
      Object.assign(view.state,view.model.initial);
      change(view);
    }
    // Gallery gestures belong to the card only while it owns the surface.
    function preview(enabled) {
      if (!enabled) {
        for (const id of pointers.keys()) if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
        pointers.clear();
      }
      const method=enabled?'addEventListener':'removeEventListener';
      for (const [type,handler] of Object.entries({pointerdown:start,pointermove:move,lostpointercapture:finish,
        wheel,keydown:keys,dblclick:reset})) canvas[method](type,handler,{passive:false});
    }
    preview(true);
    return {preview,help,reset};
  }

  function stopPreview(view) {
    view.resetAssembly?.();
    if (view.clock?.active) view.clock.reset();
    view.resetPip?.();
  }

  function detachPip(view) {
    if (!view.resetPip) return;
    view.resetPip = null;
    view.panel.closest('article').querySelector('.pip-controls')?.remove();
  }

  function display(view,model) {
    view.model = model;
    view.state ??= {...model.initial};
    const {resolved} = model;
    if (!resolved?.model) return;
    const {sourceId} = resolved;
    for (const key of ['lid','drive','walls']) if (view[key]) view[key].disabled = !model.inspections[key];
    const options=[];
    const pip=sourceId==='chick';
    const named=view.animation || pip;
    const issue=named && DeckModelPlayback.problem(resolved);
    const play=view.panel.querySelector('.motion-toggle');
    const warning=issue ? (pip?'PIP':view.animation.label)+' unavailable. '+issue : '';
    if (play) {
      play.disabled=!!issue;
      play.title=warning;
    }
    if (!issue && view.animation) options.push(DeckModelPlayback.demonstration(model,view.animation));
    if (!issue && pip) {
      view.resetPip=pipControls(view.panel.closest('article'),model,()=>redraw(view),()=>view.state,view.scene.cutaway,view.clock);
      options.push(...view.resetPip.actions);
    }
    const sweeps=view.session?.motion?.sweeps(resolved);
    view.clock.install(options.concat(sweeps?.sources || []),warning || sweeps?.warning);
  }

  // The card lends the workspace its mounted scene. Only a card that was
  // already live needs its published assembly back after the workspace closes.
  function startSession(view,editor) {
    const scene = view.scene ??= DeckModelScene.create();
    const live = !!view.loading;
    const previousState = view.state && {...view.state};
    const restore = view.model?.bodies && DeckModelScene.framing(view.model,view.state);
    view.loading = null;
    const session = {
      revision:0,handles:moveHandles(view.panel),download:editor.download,
      assembled:()=>{ if (!previewing()) editor.assembled(session.resolved); },
      get inspect() { return !session.probe && (!editor.moving() || previewing()); },
      pick(id,toggle) {
        session.pendingPick = null;
        editor.select(id ? [id] : [],toggle);
      }
    };
    function previewing() { return !!(view.previewing || view.clock.active || view.resetPip?.active()); }
    view.session = session;
    view.overlay = (ctx,camera,ratio)=>{
      if (!session.ready) return;
      const offset = view.model.group.position;
      session.navigation.render(camera.matrixWorldInverse.elements);
      const pivot = session.probe || previewing() ? null : session.selected?.position;
      session.handles.render(pivot,offset,view.projection,editor.moving());
      session.probe?.draw(ctx,view.projection,offset,ratio);
      session.motion?.project();
      session.pendingPick?.();
    };
    view.inputs.preview(false);
    const controls = DeckControls.attach(view,editor,{pick:DeckModelScene.pick,change,redraw});
    view.download.disabled = true;
    return {
      connectMotion(find,modelSession) {
        session.motion=DeckModelMotion(view,find,modelSession);
        session.motion.update();
      },
      testState(changes) { session.motion?.testState(changes); },
      suspendMotion() { return session.motion?.suspend(); },
      lend() {
        if (view.session!==session || !session.ready || view.borrowed) throw Error('Wait for the assembly to finish loading.');
        controls.pause();
        stopPreview(view);
        const {canvas,model,state}=view;
        const position=model.group.position.clone(),extent=model.extent.clone();
        const label=canvas.getAttribute('aria-label'),title=canvas.title;
        const description=canvas.getAttribute('aria-description');
        canvas.removeAttribute('aria-description');
        const slot=document.createComment('model canvas');
        canvas.before(slot);
        view.borrowed=true;
        canvas.title='Drag to orbit · Scroll to zoom · Space to run or pause';
        scene.highlight();
        scene.opacity(new Set());
        const surface=session.surface={canvas,scene,state:{...state},transport:session.motion.transport.lend(),restore(){
          if (surface.closed) return;
          surface.closed=true;
          surface.transport.restore();
          session.surface=null;
          slot.replaceWith(canvas);
          if (description!==null) canvas.setAttribute('aria-description',description);
          if (label===null) canvas.removeAttribute('aria-label');
          else canvas.setAttribute('aria-label',label);
          canvas.title=title;
          model.group.quaternion.identity();
          model.group.position.copy(position);
          model.extent.copy(extent);
          view.borrowed=false;
          controls.resume();
          // A controller may still be parsing a mesh. Reinstalling the
          // neutral revision supersedes that request on disconnect.
          if (editor.driven()) session.resolved=null;
        }};
        return surface;
      },
      experiment(record,report) { return session.motion.experiment(record,report); },
      updateTransparency() {
        scene.opacity(editor.transparent);
        redraw(view);
      },
      guide(...args) { session.handles.guide(...args); redraw(view); },
      bounds(selected,connections) {
        return DeckLayout.bounds(view.model.bodies,selected,connections,view.model.group.position);
      },
      probe(tool) {
        if (tool) stopPreview(view);
        session.setProbe(tool);
        if (tool) session.handles.guide([]);
        redraw(view);
      },
      pose(apply) {
        scene.pose(apply);
        redraw(view);
      },
      get previewing() { return previewing(); },
      pointer() {
        if (session.probe) session.probe.exit();
        session.setProbe(null);
        redraw(view);
      },
      async update(draft,event) {
        const {resolved,physicalRevision,reviewing} = draft;
        const revision = ++session.revision;
        if (session.resolved && session.resolved!==resolved && !reviewing && !session.reviewing &&
            session.physicalRevision===physicalRevision) {
          scene.presentation(resolved);
          session.resolved=resolved;
        } else if (session.resolved!==resolved || session.reviewing!==reviewing) {
          if (session.requested!==resolved || event==='review' || event==='return') session.pendingPick=null;
          session.requested=resolved;
          stopPreview(view);
          detachPip(view);
          view.clock.install([]);
          session.ready = false;
          session.resolved = null;
          view.download.disabled = true;
          const model = await scene.mount(resolved);
          if (!model || session!==view.session || revision!==session.revision) return;
          display(view,model);
          session.physicalRevision=physicalRevision;
          session.reviewing=reviewing;
          session.resolved = resolved;
          session.ready = true;
        } else if (event!=='selection' && !previewing()) {
          scene.resetPose();
        }
        view.download.disabled = editor.download().disabled;
        Object.assign(session,scene.highlight(draft.selection,draft.focusedId));
        scene.opacity(editor.transparent);
        session.probe?.paint?.();
        session.motion?.selection();
        redraw(view);
        return true;
      },
      close() {
        if (view.session!==session) return;
        session.surface?.restore();
        stopPreview(view);
        detachPip(view);
        view.clock.install([]);
        session.motion?.close();
        controls.dispose();
        session.handles.remove();
        view.session = view.overlay = view.projection = null;
        view.inputs.preview(true);
        restore?.();
        view.model = null;
        view.state = previousState;
        if (live) load(view,true);
        else {
          scene.dispose();
          if (view.visible && view.file.preview) {
            showPreview(view,view.file);
            view.download.disabled = false;
          } else if (view.visible) load(view);
        }
      }
    };
  }

  const views = new WeakMap();
  const resize = new ResizeObserver(entries => {
    for (const {target} of entries) {
      const view = views.get(target);
      if (view.visible) redraw(view);
    }
  });
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const view = views.get(entry.target);
      view.visible = entry.isIntersecting;
      if (view.visible) {
        if (view.session) redraw(view);
        else load(view);
      }
      else {
        if (!view.session) view.clock?.pause();
        if (!view.borrowed) view.canvas.width = view.canvas.height = 1;
        // Release decoded stills after scrolling past them. Keep live poses.
        if (view.model?.image && !view.loading) view.model = null;
      }
    }
  },{rootMargin:'220px 0px'});

  // One inspection at a time, with the same cancellation and restoration
  // rules for slider changes, staged covers and isolated RAT assemblies.
  function assemblyControls(view,tools) {
    const {panel,drive,walls,lid} = view;
    const explode = tools.querySelector('.explode-toggle');
    const play = tools.querySelector('.motion-toggle');
    const spacing = tools.querySelector('label');
    const slider = spacing.querySelector('input');
    const separate = panel.querySelector('.drive-spacing');
    const range = separate?.querySelector('input');
    const openLabel = lid?.textContent;
    let active, inspection, phase = 0, request = 0;
    function pressed(mode) {
      active = mode;
      view.previewing = !!mode;
      if (lid) {
        lid.setAttribute('aria-pressed',mode==='lid');
        lid.textContent = mode==='lid' ? 'Close '+view.model.resolved.cover.label : openLabel;
      }
      explode.setAttribute('aria-pressed',mode==='explode');
      explode.textContent = mode==='explode' ? 'Assemble' : 'Explode';
      spacing.hidden = mode!=='explode';
      if (drive) {
        for (const [key,label] of [['drive','Motor mount'],['walls','Wall screws']]) {
          view[key].textContent = key===mode ? 'Full model' : label;
          view[key].setAttribute('aria-pressed',key===mode);
        }
        tools.hidden = mode==='walls' || mode==='drive';
        separate.hidden = !tools.hidden;
        range.setAttribute('aria-label',mode==='walls' ? 'Separate walls and screws' : 'Separate motor mounting parts');
      }
    }
    function apply(amount) {
      phase = amount;
      inspection.apply(amount);
      if (active==='explode') slider.value = Math.round(100*amount);
      if (active==='drive' || active==='walls') range.value = Math.round(100*amount);
      redraw(view);
    }
    function reset() {
      request++;
      view.clock.cancelTransition();
      if (!inspection) return;
      inspection.restore();
      inspection = null;
      phase = 0;
      pressed(null);
      view.session?.assembled();
      redraw(view);
    }
    async function toggle(mode,button) {
      if (button.disabled || (view.session && !view.session.ready)) return;
      const ticket = ++request;
      if (view.session) view.session.probe?.exit();
      else if (!view.model?.meshes) await load(view,true);
      if (ticket!==request || !view.model?.meshes || button.disabled) return;
      if (mode==='play') {
        if (view.clock.playing && view.clock.source?.id==='demo') view.clock.reset();
        else view.clock.play('demo');
        return;
      }
      const closing = active===mode;
      if (!closing) {
        reset();
        view.clock.pause();
        view.resetPip?.beforeInspection();
        pressed(mode);
      }
      if (!closing) inspection = DeckModelScene.inspection(view.model,view.state,mode);
      if (mode==='drive' || mode==='walls') return closing ? reset() : apply(1);
      const from = phase, target = closing ? 0 : 1;
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 :
        (mode==='lid' && view.model.resolved.cover.rat ? 1550 : 720)*Math.abs(target-from);
      view.clock.transition(duration,t=>{
        apply(from+(target-from)*t*t*(3-2*t));
        if (closing && t===1) reset();
      });
    }
    for (const input of [slider,range]) if (input) input.oninput = ()=>{
      if (!inspection || (input===slider ? active!=='explode' : active!=='drive' && active!=='walls')) return;
      view.clock.cancelTransition();
      apply(input.valueAsNumber/100);
    };
    for (const [mode,button] of Object.entries({explode,lid,play,drive,walls}))
      if (button) button.onclick = ()=>toggle(mode,button);
    return reset;
  }

  // A grid card needs the initial pose only. Keep the same canvas and
  // camera when it becomes interactive, including inputs during the load.
  function showPreview(view,file) {
    if (view.model?.image) return redraw(view);
    const {initial,extent,image:src,rotation} = file.preview;
    const image = new Image();
    image.decoding = 'async';
    const model = {initial,extent:new T.Vector3(...extent),group:new T.Group(),image};
    if (rotation) model.group.quaternion.fromArray(rotation);
    view.model = model;
    view.state = {...initial};
    image.onload = () => { if (view.model === model) redraw(view); };
    image.onerror = () => { if (view.model === model) activate(view); };
    image.src = src;
  }

  function activate(view) {
    if (view.model?.image && !view.loading && !view.session) load(view,true);
  }

  // Only the standalone preview changes. The kit download and editor keep both discs.
  function discControls(view) {
    const {model,panel,file} = view;
    const buttons = panel.closest('article')?.querySelector('.disc-controls');
    if (!buttons) return;
    const flip = buttons.querySelector('.flip-servo'), hide = buttons.querySelector('.hide-discs');
    const body = model.group.children[0], front = body.quaternion.clone();
    const discs = model.meshes.filter(mesh=>file.discs.includes(mesh.name));
    let rear = false;
    function show(back,visible) {
      rear = back;
      body.quaternion.copy(front);
      if (rear) body.rotateX(Math.PI);
      for (const mesh of discs) mesh.visible = visible;
      flip.textContent = rear ? 'Show front' : 'Show rear';
      hide.textContent = visible ? 'Hide discs' : 'Show discs';
      redraw(view);
    }
    flip.disabled = hide.disabled = false;
    flip.onclick = () => {
      view.state = {...model.initial};
      show(!rear,discs[0].visible);
    };
    hide.onclick = () => show(rear,!discs[0].visible);
    return () => show(false,true);
  }

  async function load(view,live=false) {
    const {file,format,panel} = view;
    if (!file || view.session) return;
    if (file.preview && !view.loading && !live) {
      showPreview(view,file);
      if (!panel.closest('.expanded')) {
        view.download.disabled = false;
        return;
      }
    }
    const loading = view.loading ??= (async ()=>{
      const scene = file.layers && (view.scene ??= DeckModelScene.create());
      if (file.neutral) return scene.mount(file.neutral);
      file.blob ??= await DeckCatalog.read(file);
      if (file!==view.file || (scene && scene!==view.scene)) return;
      if (file.layers) return scene.mount(file,file.blob);
      // Reusing a part card across OBJ/STL switches should not parse
      // the same geometry or reinitialize its comment editor twice.
      const parts = view.parts ??= new WeakMap();
      if (!parts.has(file)) {
        const mesh = DeckModelScene.part(file,format,view.onComment);
        parts.set(file,mesh);
        mesh.catch(()=>parts.delete(file));
      }
      return parts.get(file);
    })();
    try {
      const model = await loading;
      if (!model || view.loading!==loading || view.session) return;
      panel.querySelector('.warning').textContent = '';
      panel.querySelector('.actions').hidden = false;
      if (view.model!==model) {
        if (file.neutral) {
          view.scene.opacity(new Set());
          view.scene.highlight();
        }
        display(view,model);
        if (file.discs) view.resetDiscs = discControls(view);
      }
      view.download.disabled = false;
      redraw(view);
    } catch (error) {
      if (view.loading!==loading || view.session) return;
      view.loading = null;
      panel.querySelector('.warning').textContent = 'Could not load ' + file.name + '.';
      panel.querySelector('.actions').hidden = true;
      console.error(error);
    }
  }

  function create(panel, onComment, onDownload, animation) {
    const canvas = panel.querySelector('canvas'), download = panel.querySelector('.download');
    const view = {panel, canvas, download, axes:panel.querySelector('.axes'), onComment, animation};
    view.inputs=controls(view);
    const tools = panel.querySelector('.assembly-views');
    view.lid = tools?.querySelector('.lid-toggle');
    view.drive = panel.closest('article')?.querySelector('.drive-toggle');
    view.walls = panel.closest('article')?.querySelector('.wall-toggle');
    const play=tools?.querySelector('.motion-toggle');
    if (tools) view.clock=DeckModelPlayback.create(()=>{
      view.session?.probe?.exit();
      view.resetAssembly?.();
    },()=>{
      if (play) {
        const running=view.clock.playing && view.clock.source?.id==='demo';
        play.setAttribute('aria-pressed',running);
        const label=running?'Stop':animation.label;
        if (play.textContent!==label) play.textContent=label;
      }
      view.resetPip?.sync();
      view.session?.motion?.update();
      if (view.model) redraw(view);
    });
    if (tools) view.resetAssembly = assemblyControls(view,tools);
    download.onclick = async () => {
      if (view.session) return view.session.download().click();
      const file = view.file;
      download.disabled = true;
      try {
        file.blob ??= await DeckCatalog.read(file);
        onDownload(file);
      } catch (error) {
        panel.querySelector('.warning').textContent = 'Could not download '+file.name+'.';
        console.error(error);
      } finally {
        if (view.file === file && !view.session) download.disabled = false;
      }
    };
    views.set(panel,view);
    resize.observe(panel);
    observer.observe(panel);
    return {
      get loading() { return view.loading; },
      closeInspection() {
        if (!view.previewing) return false;
        view.resetAssembly();
        return true;
      },
      restoreAssembly() {
        stopPreview(view);
        view.resetDiscs?.();
      },
      select(file, format) {
        if (view.file === file) return;
        this.restoreAssembly();
        detachPip(view);
        view.clock?.install([]);
        view.scene?.dispose();
        view.scene = null;
        view.loading = view.state = null;
        view.resetDiscs = null;
        view.projection = null;
        if (view.drive) view.walls.disabled = view.drive.disabled = true;
        view.format = format;
        view.file = file;
        view.model = null;
        canvas.width = canvas.height = 1;
        canvas.setAttribute('aria-label',file?.name || 'Unavailable');
        download.disabled = true;
        download.title = 'Download ' + format.toUpperCase();
        download.setAttribute('aria-label', download.title);
        panel.querySelector('.warning').textContent = '';
        panel.querySelector('.actions').hidden = false;
        if (view.visible) load(view);
      },
      mountWorkspace(editor) {
        if (view.session) throw Error('The model workspace is already open.');
        this.restoreAssembly();
        return startSession(view,editor);
      },
      redraw() { if (view.visible) redraw(view); },
      focus() {
        if (panel.closest('.expanded')) activate(view);
        canvas.focus({preventScroll:true});
      }
    };
  }

  function drawPoints(ctx,a,b) {
    if (b) {
      ctx.setLineDash([5,4]);
      ctx.strokeStyle = '#d79500';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const [position,label,color] of [[a,'A','#00877f'],[b,'B','#ffc12e']]) {
      if (!position) continue;
      const [x,y] = position;
      ctx.fillStyle = color;
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x,y,11,0,Math.PI*2); ctx.fill(); ctx.stroke();
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = label==='A' ? 'white' : '#1c2125';
      ctx.fillText(label,x,y+4);
    }
  }

  return {create,drawPoints};
})();
