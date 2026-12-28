'use strict';

const DeckEditor = (() => {
  const lib = document.currentScript.src;
  function bind(row, ui, {browse,download,done,notify,moving,cancelMove,escape,onDynamics}) {
    const {el, item, view} = row;
    const assembly = item.assembly;
    const draft = row.modelSession;
    const find = selector => ui.querySelector(selector);
    const button = name => find('[data-action="' + name + '"]');
    const select = find('.instance');
    const grid = find('.grid-step');
    const fields = [];
    // Keep view settings local to this editor, outside draft history and exports.
    const transparent = new Set();
    const allParts = button('transparent-all');
    const selectedParts = button('transparent-selection');
    const restoreOpacity = button('transparent-reset');
    function updateTransparency() {
      const ids = new Set(draft.data.instances.map(item => item.id));
      for (const id of transparent) if (!ids.has(id)) transparent.delete(id);
      function pressed(control, count, total) {
        control.setAttribute('aria-pressed', !count ? 'false' : count === total ? 'true' : 'mixed');
      }
      pressed(allParts,transparent.size,ids.size);
      pressed(selectedParts,draft.selection.filter(id=>transparent.has(id)).length,draft.selection.length);
      selectedParts.disabled = !draft.selected;
      restoreOpacity.disabled = !transparent.size;
    }
    function toggleTransparency(ids) {
      const clear = ids.every(id=>transparent.has(id));
      for (const id of ids) {
        if (clear) transparent.delete(id);
        else transparent.add(id);
      }
      updateTransparency();
      stage.updateTransparency();
    }
    allParts.onclick = () => toggleTransparency(draft.data.instances.map(item=>item.id));
    selectedParts.onclick = () => toggleTransparency(draft.selection);
    restoreOpacity.onclick = () => toggleTransparency([...transparent]);
    let tests;
    const stage = view.mountWorkspace({
      transparent,moving:()=>!tests?.active && moving(),cancelMove,escape,
      revision:()=>draft.physicalRevision,
      driven:()=>!!draft.controller,
      download:()=>button('download'),
      assembled:resolved=>{ if (draft.resolved===resolved) layout.ready(); },
      historyShortcut:DeckHistoryControls.shortcut,
      current:() => draft.selected,
      rotation:() => draft.rotation,
      internal:item => {
        const {joint} = draft.resolved.describe(item.id);
        return joint && draft.selection.includes(joint.through.instance) && draft.selection.includes(joint.seat.instance);
      },
      selection:() => draft.selection,
      step:() => Number(grid.value),
      includes:id => draft.selection.includes(id),
      select(ids,toggle) {
        draft.selectMany(ids,toggle);
      },
      project:(item,field,value) => draft.project(item,field,value),
      snap:(value,axis,bypass) => mounts.drag(value,axis,bypass),
      preview(field,value) {
        for (const control of fields) {
          if (control.field === field) control.input.value = value[control.axis];
        }
      },
      commit(field,value,copy) {
        const changed = copy ? draft.duplicate(field,value) : draft.transform(field,value);
        if (!changed) refresh(); // Undo a drag preview that snapped back to its start.
      },
      command(action) {
        if (tests?.active && !(tests.dynamic && !draft.reviewing && ['undo','redo'].includes(action))) return;
        if (layout.command(action)) return;
        if (action === 'duplicate') {
          if (!draft.selected) return;
          draft.duplicate('position',draft.selected.position);
        } else button(action).click();
      },
      refresh
    });
    const fasteners = jointTools(find,button,stage,draft,assembly.mechanics);
    const mounts = mountTools(find,button,stage,draft,fasteners,assembly.references);
    const inspector = find('.edit-tools');
    const layout = layoutTools({el,ui:inspector,view,stage,draft,restoreGuides:mounts.preview});
    tests=liftTools({el,ui:inspector,view,find,button,stage,draft,refresh,notify,onDynamics});
    function suspend() {
      tests.preview();
      return stage.suspendMotion();
    }
    const color=find('.model-color input');
    button('color').onclick=()=>draft.color(color.value);
    button('default-color').onclick=()=>draft.color(null);
    const state = find('.save-state');
    const warning=document.createElement('p'),recover=document.createElement('button');
    warning.className='save-state';
    warning.setAttribute('role','alert');
    warning.setAttribute('data-error','');
    recover.className='btn';
    button('download').before(warning,recover);
    recover.onclick=()=>{
      if (draft.recovery==='retry' || !draft.unsaved || window.confirm('Discard the open edits and reload the saved draft?'))
        draft.recoverDraft();
    };
    const checkDraft=()=>draft.checkDraft();
    if (!assembly.persistence) {
      checkDraft();
      window.addEventListener('storage',checkDraft);
      window.addEventListener('pageshow',checkDraft);
    }
    const copy = document.createElement('button');
    copy.className = 'btn primary';
    copy.textContent = assembly.persistence ? 'Save a copy' : 'Save to My Designs';
    button('download').before(copy);
    button('download').classList.remove('primary');
    if (assembly.persistence) {
      button('reset').title = 'Restore the version opened at the start of this edit';
      button('reset').textContent = 'Revert edits';
      assembly.persistence.bind(state,copy);
    }
    copy.onclick = async () => {
      const name = window.prompt('Name the new model',draft.data.name+' copy');
      if (!name) return;
      copy.disabled = true;
      try {
        const entry = await draft.copy(name);
        location.assign(new URL('../user_models.html?edit='+entry.data.id,lib));
      } catch (error) {
        state.textContent = 'Copy failed · '+error.message;
      } finally { copy.disabled = false; }
    };

    let activeId, mounted, refreshId = 0;
    function refresh(model,event) {
      if (draft.controller) return;
      const request = ++refreshId;
      tests.sync(event);
      const {instances} = draft.resolved.model;
      const active = draft.selected;
      // Return arrow keys to the canvas after a selection from any sidebar list.
      if (activeId !== active?.id) {
        activeId = active?.id;
        view.focus();
      }
      const count = draft.selection.length;
      if (!draft.reviewing) updateTransparency();
      const all = count === instances.length;
      find('.amount').textContent = count + ' of ' + instances.length + ' selected';
      select.replaceChildren(...instances.map(i => new Option(i.id,i.id)));
      select.value = active?.id || '';
      find('.source').textContent = !active ? '' :
        count > 1 ? 'Pivot and reference · ' + active.id : [active.part || active.helper,active.variant].filter(Boolean).join(' / ');
      const members = find('.selection-members');
      members.hidden = count < 2;
      members.replaceChildren();
      if (count > 1) {
        for (const id of draft.selection) {
          const unselect = document.createElement('button');
          unselect.textContent = id + ' ×';
          unselect.title = 'Deselect ' + id;
          unselect.onclick = () => { draft.select(id,true); view.focus(); };
          members.append(unselect);
        }
      }
      state.textContent = draft.reviewing?'Read-only replay':draft.status || 'Original · Move resumes your draft';
      state.toggleAttribute('data-error',!!draft.recovery || !!assembly.persistence?.failed);
      const reveal=recover.hidden && draft.recovery && !draft.reviewing;
      recover.hidden=warning.hidden=!draft.recovery || draft.reviewing;
      warning.textContent=draft.recovery?draft.status:'';
      if (reveal) warning.scrollIntoView({block:'nearest'});
      recover.textContent=draft.recovery==='retry'?'Retry storage':'Reload draft';
      for (const {input, field, axis} of fields) {
        input.disabled = !active;
        input.value = !active ? '' : field==='rotation' ? draft.rotation[axis] : active.position[axis];
      }
      find('.rotation-title').textContent = count>1 ? 'Rotate together' : 'Rotation';
      find('.rotation-unit').textContent = count>1 ? 'relative degrees' : 'degrees';
      for (const turn of find('.turn').children) turn.disabled = !active;
      button('duplicate').disabled = !active;
      button('joints').disabled = count !== 1;
      button('mounts').disabled = !active;
      DeckHistoryControls.refresh(draft,button('undo'),button('redo'));
      button('remove').disabled = !active || all;
      button('remove').textContent = count > 1 ? 'Remove (' + count + ')' : 'Remove';
      find('.remove-note').hidden = !all;
      color.disabled=button('color').disabled=!active;
      color.value=active && (draft.resolved.describe(active.id).instance.color || active.defaultColor) || '#566473';
      button('default-color').disabled=!instances.some(p=>p.color && draft.selection.includes(p.id));
      button('download').disabled=draft.reviewing;
      if (!draft.reviewing) {
        const resolved = fasteners.resolve();
        layout.update(resolved.connections);
        mounts.update(resolved);
      }
      if (stage.previewing) find('.selection-size').hidden = true;
      if (event==='review' || event==='return') mounted=null;
      button('test').disabled=!draft.reviewing && mounted!==draft.resolved;
      return stage.update(draft,event).then(ready=>{
        if (request!==refreshId || !ready) return;
        mounted=draft.resolved;
        button('test').disabled=false;
        tests.mounted();
        if (!stage.previewing && !draft.reviewing) layout.ready();
      }).catch(error => {
        if (request!==refreshId) return;
        state.textContent = 'Could not load a mesh. Check the catalogs.';
        console.error(error);
      });
    }
    for (const field of ['position','rotation']) {
      const box = find('.' + field);
      for (const [axis, label] of ['X','Y','Z'].entries()) {
        const control = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'number';
        input.step = 'any';
        input.required = true;
        input.setAttribute('aria-label',label + ' ' + field);
        let resume;
        input.onfocus = () => { resume=suspend(); };
        input.onblur = () => { resume?.(); resume=null; };
        input.onchange = () => {
          if (!draft.set(field,axis,input.valueAsNumber)) refresh();
        };
        input.onkeydown = event => {
          if (event.key === 'Enter') input.blur();
          if (event.key === 'Escape') {
            event.preventDefault();
            input.value = field==='rotation' ? draft.rotation[axis] : draft.selected.position[axis];
            input.blur();
            cancelMove?.();
          }
        };
        fields.push({input,field,axis});
        control.append(label,input);
        box.append(control);
        if (field === 'rotation') {
          const turn = document.createElement('button');
          turn.className = 'btn';
          turn.textContent = label + ' +90°';
          turn.onclick = () => {
            draft.set(field,axis,(draft.rotation[axis]+90)%360);
          };
          find('.turn').append(turn);
        }
      }
    }
    select.onchange = () => draft.select(select.value);
    grid.onchange = () => view.focus();
    for (const action of ['undo','redo','duplicate','remove','reset']) {
      button(action).onclick = () => draft[action]();
    }
    button('browse').onclick = () => browse((kind,key) => {
      const position = draft.selected ? [...draft.selected.position] : [0,0,0];
      if (draft.selected) position[0] += 10;
      draft.add({[kind]:key, position, rotation:[0,0,0]});
    });
    button('download').onclick = () => download({
      name:'model.json', blob:new Blob([JSON.stringify(draft.data,null,2) + '\n'],{type:'application/json'})
    });
    button('done').onclick = done;
    const detach = draft.subscribe(refresh);
    const ready = refresh();
    return {stage,tests,suspend,ready,close() {
      refreshId++;
      detach();
      tests.close();
      window.removeEventListener('storage',checkDraft);
      window.removeEventListener('pageshow',checkDraft);
      layout.remove();
      stage.close();
    }};
  }
  return {bind};
})();
