'use strict';

// One mounted surface for published models, alternate builds and personal files.
// The entry URL only determines the initial pointer tool and draft policy.
const DeckModelWorkspace = (() => {
  function open(row,{move,browse,download,done,partsList,bar,notify,from,remember}) {
    const {el,item,view} = row;
    const session = row.modelSession = DeckModelDrafts.workspace(item.assembly,move);
    const ui = document.querySelector('#model-workspace').content.firstElementChild.cloneNode(true);
    const find = selector => ui.querySelector(selector);
    const button = action => find('[data-action="'+action+'"]');
    const preview = el.querySelector('.preview'), info = el.querySelector('.info');
    const side = find('.model-side'), tree = find('.model-tree');
    const panels = {properties:find('.edit-tools'),parts:find('.workspace-parts'),details:info};
    const filter = find('.tree-search'), rows = find('.tree-rows');
    const compact = matchMedia('(max-width: 1199px)');
    if (item.files.json.cover?.rat) find('[data-panel="details"]').textContent = 'Build';
    if (item.assembly.sourceId==='chick') find('[data-panel="details"]').textContent = 'Motion';
    let moving = move, highlight, previous, displayed,resume,revision=session.physicalRevision;
    const members = new Map();
    side.before(preview);
    side.append(info);
    el.append(ui);

    function panel(name) {
      displayed = name;
      for (const [key,node] of Object.entries(panels)) {
        node.hidden = name!==key;
        find('[data-panel="'+key+'"]').setAttribute('aria-pressed',name===key);
      }
      if (name==='parts') highlight?.(session.focusedId);
    }
    for (const name of Object.keys(panels)) find('[data-panel="'+name+'"]').onclick = () => panel(name);
    function showTree(visible) {
      tree.hidden = !visible;
      button('tree').setAttribute('aria-expanded',visible);
      if (visible) members.get(session.focusedId)?.scrollIntoView({block:'nearest'});
    }
    button('tree').onclick = () => showTree(tree.hidden);
    button('hide-tree').onclick = () => { showTree(false); button('tree').focus(); };
    showTree(!compact.matches);
    panel('properties');

    function filterRows() {
      const term = filter.value.trim().toLowerCase();
      for (const node of members.values()) node.hidden = !node.title.toLowerCase().includes(term);
      for (const group of rows.children) {
        group.hidden = !group.querySelector('button:not([hidden])');
        if (term && !group.hidden) group.open = true;
      }
    }
    filter.oninput = filterRows;
    function showMembers(instances) {
      // Driven bodies may belong to a pinned revision. Keep the existing tree
      // when the same parts are present, even if their placements have changed.
      if (instances.length===members.size && instances.every(({id,part,helper})=>
        members.get(id)?.dataset.component===(part || helper))) return;
      const groups = new Map();
      members.clear();
      rows.replaceChildren();
      for (const instance of instances) {
        const {id,part,helper} = instance;
        const entry = DeckPages.entries[part || helper];
        const kind = part ? 'Printed parts' : id.includes('/') ? 'Fasteners' :
          entry?.path?.startsWith('electronics/') ? 'Electronics' : 'Construction';
        if (!groups.has(kind)) {
          const group = document.createElement('details');
          const summary = document.createElement('summary');
          group.append(summary);
          group.open = kind!=='Fasteners';
          groups.set(kind,group);
          rows.append(group);
        }
        const node = document.createElement('button');
        node.type = 'button';
        node.dataset.instance = id;
        node.dataset.component = part || helper;
        node.textContent = id;
        node.title = id+' · '+(entry?.name || part || helper);
        node.onclick = event => {
          const toggle=!session.controller && event.shiftKey;
          session.select(id,toggle);
          if (!session.controller) panel('properties');
          if (compact.matches && !toggle) showTree(false);
        };
        groups.get(kind).append(node);
        members.set(id,node);
      }
      for (const [kind,group] of groups) group.firstChild.textContent = kind+' · '+(group.childElementCount-1);
      filterRows();
    }
    function assembly() {
      const current = session.resolved.layers, before = previous?.layers;
      showMembers(current.map(layer=>layer.instance));
      if (before?.length===current.length && current.every(({instance:p},i)=>{
        const q = before[i].instance;
        return p.id===q.id && DeckCatalog.sameGeometry(p,q) && p.color===q.color;
      })) return;
      panels.parts.replaceChildren();
      highlight = partsList(panels.parts,session.resolved.bill);
    }

    let electronics,closed=false,opening=false;
    const setup=DeckModelSetup({session,persistence:item.assembly.persistence,find,notify,
      refresh(){if (!closed && !electronics?.connected) perspectives.construction(editor.tests.dynamic);},
      async browse(){
        await setup.ready();
        return (await connection()).circuits();
      },
      change:request=>openPerspective(request.create?'wiring':'simulate',request)
    });
    const perspectives=DeckModelPerspectives({el,find,button,session,activate,setup});
    const mechanics = DeckModelMechanics(find,session,!!item.assembly.persistence);
    function refresh(model,event) {
      if (session.controller) {
        if (event==='review') showMembers(session.resolved.model.instances);
        highlightMember(session.focusedId);
        return;
      }
      if (event==='disconnect') showMembers(session.resolved.layers.map(layer=>layer.instance));
      if (revision!==session.physicalRevision || session.reviewing) {
        revision=session.physicalRevision;
        resume=null;
      }
      if (previous!==session.resolved) {
        if (previous && !session.reviewing && !electronics?.connected) perspectives.construction(editor.tests.dynamic);
        if (previous && event==='edit') notify('Saved draft restored. Review its positions before editing.');
        assembly();
        previous = session.resolved;
      }
      const focus = session.focusedId;
      highlightMember(focus);
      highlight(focus,displayed==='parts');
      const part = session.resolved.describe(focus,DeckPages.entries);
      const mass = part && DeckPhysical.resolve({...part.instance,mass:part.mass},DeckPhysicalCatalog).mass;
      find('.edit-heading h2').textContent = focus || 'Select a component';
      find('.model-mass').textContent = !part ? 'Pick in the assembly or the 3D view.' :
        (mass ? mass.grams+' g · '+mass.status : 'Mass unknown')+
        (part.joint ? ' · Moves with '+part.owner : '');
      if (!session.reviewing) mechanics();
      if (displayed==='properties' && event==='selection' && !editor.tests.active) panels.properties.scrollTop = 0;
    }
    function highlightMember(focus) {
      const selected = new Set(session.selection);
      for (const [id,node] of members) {
        node.setAttribute('aria-pressed',selected.has(id) || id===focus);
        if (id===focus) node.setAttribute('aria-current','true');
        else node.removeAttribute('aria-current');
      }
      const active = members.get(focus);
      if (active && !tree.hidden && !active.hidden) {
        active.parentElement.open = true;
        active.scrollIntoView({block:'nearest'});
      }
    }
    const editor = DeckEditor.bind(row,ui,{browse,download,done,notify,escape,moving:()=>moving,
      onDynamics:perspectives.construction,
      cancelMove:()=>{if (resume && moving) choose(false);}});
    editor.stage.connectMotion(find,session);
    const status = find('.save-state');
    status.classList.add('object-status');
    bar.querySelector('.object-nav').before(status);
    const detach = session.subscribe(refresh);
    refresh();
    function pointer(value) {
      moving = value;
      button('select').setAttribute('aria-pressed',!moving);
      button('move').setAttribute('aria-pressed',moving);
      ui.classList.toggle('moving',moving);
    }
    function choose(value) {
      if (session.reviewing) return;
      if (editor.tests.active) editor.tests.exit();
      if (value) {
        resume=editor.suspend() || resume;
        if (!resume) view.restoreAssembly();
      }
      pointer(value);
      editor.stage.pointer();
      if (value) {
        session.activate();
        if (!session.selected) session.select(session.data.instances[0].id);
      } else {
        resume?.();
        resume=null;
      }
      panel('properties');
      view.focus();
    }
    pointer(move);
    let linkedId;
    function linkCircuit(id) {
      if (linkedId===(id||undefined)) return;
      linkedId=id||undefined;
      setup.link(linkedId);
    }
    linkCircuit(from);
    async function connection() {
      await DeckResources.script('lib/model-electronics.js');
      if (closed) throw Error('This model has closed.');
      return electronics??=DeckModelElectronics.bind({session,persistence:item.assembly.persistence,
        container:ui,stage:editor.stage,notify,perspectives,setup,
        linked(id){linkedId=id;remember?.(id);},
        async prepare(){
          await editor.ready;
          if (session.reviewing) throw Error('Return from replay before connecting a circuit.');
          editor.tests.preview();
          if (editor.tests.active) editor.tests.exit();
          view.restoreAssembly();
        }});
    }
    function activate(name) {
      setup.dismiss();
      if (electronics?.connected) return name==='model'?electronics.leave():electronics.navigate(name);
      if (name==='model') {
        if (session.reviewing) editor.tests.exit();
        if (editor.tests.active) editor.tests.exit();
        view.focus();
        return;
      }
      return openPerspective(name);
    }
    async function openPerspective(perspective,request={}) {
      if (closed || opening) return false;
      opening=true;
      perspectives.loading(true);
      try {
        if (electronics?.connected && !await electronics.leave()) return false;
        await Promise.all([setup.ready(),editor.ready]);
        if (closed) return false;
        if (session.reviewing) throw Error('Return from replay before simulating.');
        if (button('test').disabled) throw Error('Wait for the assembly to finish loading.');
        const value=request.choice??setup.value;
        const id=request.id??(!request.create && setup.project(value)?value:undefined);
        if (perspective==='simulate' && !id && setup.configuration(value).kind==='mechanics') {
          if (request.choice) {
            linkedId=undefined;
            remember?.();
            await setup.remember(request.choice);
            if (closed) return false;
          }
          if (editor.tests.dynamic) perspectives.construction(true);
          else {
            if (compact.matches) showTree(false);
            panel('properties');
            view.restoreAssembly();
            editor.tests.enter(true);
          }
          const {model,sourceId}=session.resolved;
          const reason=DeckModelSimulations.describe({model,sourceId,build:session.build}).reason;
          if (reason) notify(reason);
          return true;
        }
        const controller=await connection();
        await controller.open({...request,perspective,id});
        return controller.connected;
      } catch (error) {
        if (!closed) notify(error.message);
        return false;
      } finally {
        opening=false;
        perspectives.loading(false);
      }
    }
    button('select').onclick = () => choose(false);
    button('move').onclick = () => choose(true);
    button('test').onclick = () => {
      if (compact.matches) showTree(false);
      panel('properties');
      if (editor.tests.active) editor.tests.exit();
      else editor.tests.enter();
    };
    function escape() {
      if (setup.dismiss()) return true;
      if (compact.matches && !tree.hidden) showTree(false);
      else if (editor.tests.active) editor.tests.exit();
      else if (editor.stage.previewing) { if (!view.closeInspection()) view.restoreAssembly(); }
      else if (moving) choose(false);
      else return false;
      return true;
    }
    return {
      ready:editor.ready, panel, linkCircuit, get displayed() {return displayed;}, get moving() {return moving;},
      simulate:()=>perspectives.select('simulate'),focusPerspective:perspectives.focus,
      get connected(){return electronics?.connected;},
      disconnect:()=>electronics?.leave(),
      close() {
        if (closed) return;
        closed=true;
        perspectives.close();
        electronics?.close();
        detach();
        editor.close();
        status.remove();
        info.hidden = false;
        el.append(preview,info);
        ui.remove();
        row.modelSession = null;
      }
    };
  }
  return {open};
})();
