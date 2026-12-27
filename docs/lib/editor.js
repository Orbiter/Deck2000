'use strict';

const DeckEditor = (() => {
  const sessions = new Map();
  const lib = typeof document!=='undefined' && document.currentScript?.src;
  let storage;
  async function modelStorage() {
    if (typeof DeckDesignStore==='undefined')
      await DeckResources.scripts(['lib/workspace/vfs.js','lib/workspace/files.js','lib/design-store.js']);
    return DeckDesignStore.open(await VirtualFileSystem.open(),'models',DeckCatalog.validatePersonalModel);
  }

  // Update auto-generated names in the parsed draft while preserving custom IDs.
  function migrateHelpers(saved, assembly) {
    if (!assembly.references) return;
    const names = new Set(saved.instances.map(item => item?.id));
    for (const item of saved.instances) {
      if (item?.part && !item.variant && !item.helper && assembly.helperAliases?.get(item.part) === 'electronics_usb_a_2_wire') {
        item.helper = item.part;
        delete item.part;
      }
      const before = item?.helper;
      const after = assembly.helperAliases?.get(before);
      if (!after || !assembly.references[after]) continue;
      if (after === 'electronics_mpu6050_gy521_compact') {
        // The compact board has its pads on +Y. Preserve the old header direction
        // in local coordinates, even in a draft with a tilted carrier.
        const group = new THREE.Group();
        placeInstance(group,item);
        group.rotateZ(Math.PI/2);
        item.rotation = group.rotation.toArray().slice(0,3).map(r=>Number((r*180/Math.PI).toFixed(8)) || 0);
        if (saved.id === 'chick') {
          const seat = assembly.references[after].placement.seat;
          group.translateZ(-1.65-seat[2]);
          item.position = group.position.toArray().map(n=>Number(n.toFixed(8)) || 0);
        }
      } else if (after === 'insert_m3_5p7' || after === 'electronics_usb_a_2_wire') {
        // Keep the mounting face fixed. The wired socket's leads shift its mesh center.
        const group = new THREE.Group();
        placeInstance(group,item);
        const shift = after === 'insert_m3_5p7' ? new THREE.Vector3(0,0,(5.7-4)/2) :
          new THREE.Vector3(0,0,6.8).sub(new THREE.Vector3(...assembly.references[after].placement.seat));
        shift.applyQuaternion(group.quaternion);
        item.position = group.position.add(shift).toArray().map(n=>Number(n.toFixed(8)) || 0);
      }
      item.helper = after;
      if (typeof item.id !== 'string' || !item.id.startsWith(before)) continue;
      const suffix = item.id.slice(before.length);
      if (!/^(-\d+)*$/.test(suffix) || names.has(after+suffix)) continue;
      item.id = after+suffix;
      names.add(item.id);
      for (const joint of saved.mechanics?.joints || []) {
        for (const end of [joint.through,joint.seat]) {
          if (end.instance === before+suffix) end.instance = item.id;
        }
      }
    }
  }

  function canRestore(saved, assembly) {
    if (saved?.id !== assembly.model.id || saved.version !== 1 || saved.units !== 'mm' ||
        !Array.isArray(saved.instances) || !saved.instances.length) return false;
    if (saved.mechanics && (!assembly.mechanics || !DeckMechanics.validFormat(saved.mechanics))) return false;
    migrateHelpers(saved,assembly);
    // Match old drafts (including moved and duplicated parts) against the
    // Custom designs used by this model. Prefer local meshes if still present.
    const custom = new Map();
    for (const {part} of assembly.model.instances) {
      if (!part?.startsWith('custom_')) continue;
      const design = part.split('_')[2];
      const former = {'lift-off-lid':'lift-off'}[design] || design;
      custom.set(former,part);
    }
    for (const item of saved.instances) {
      if (item?.part && custom.has(item.variant) && !assembly.layer(item).encoded) {
        item.part = custom.get(item.variant);
        delete item.variant;
      }
    }
    // The Deck 9 screw lands grew from 3 to 9 mm. Preserve the original
    // engagement in saved frames.
    const rails = new Set(saved.instances.filter(item =>
      item?.part === 'mount_deck9_side_040_160_019' && !item.variant).map(item => item.id));
    for (const joint of saved.mechanics?.joints || []) {
      joint.insert = assembly.helperAliases?.get(joint.insert) || joint.insert;
      if (rails.has(joint.through.instance) && /^(top|bottom)-(inner|outer)$/.test(joint.through.port) &&
          joint.screw === 'screw_m3_06') joint.screw = 'screw_m3_12';
    }
    const ids = new Set();
    return saved.instances.every(item => {
      if (typeof item?.id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(item.id) ||
          ids.has(item.id) || !!item.part === !!item.helper || (item.helper && item.variant)) return false;
      ids.add(item.id);
      return assembly.layer(item).encoded && [item.position,item.rotation].every(
        v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));
    });
  }

  // Persist only v1 model data. Each reference keeps its own draft and history.
  function draftFor(assembly) {
    const source = assembly.model;
    const draftId = assembly.draftId || source.id;
    if (sessions.has(draftId)) return sessions.get(draftId);
    // Keep earlier drafts intact when a new frame changes mounting positions.
    const revision = ['rat01','rat01-pack'].includes(source.id) ? '.lidar'
      : ['cyberpi4','rat01-sprint','deck9-case'].includes(source.id)
      ? '.inlays' : source.id==='rat01-mini' ? '.frame2' : '';
    const key = 'deck2000.draft.v1.' + draftId + revision;
    let data = structuredClone(source);
    let status = 'Original · edits stay in this browser';
    if (assembly.persistence) status = 'Saved in this browser';
    else try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (canRestore(saved,assembly)) {
        data.instances = saved.instances;
        if (saved.mechanics) data.mechanics = saved.mechanics;
        else delete data.mechanics;
        status = 'Local draft restored';
      } else if (saved) {
        status = 'Saved draft unavailable · using original';
      }
    } catch { status = 'Session only · download to keep edits'; }

    let current = {data, selection:[data.instances[0].id]};
    let unsaved=false;
    // Selection belongs to the revision for pivot restoration, never to the saved model.
    const history=DeckEditHistory.create({
      limit:100,read:()=>current,save:next=>save(next.data),publish:next=>{current=next;}
    });
    function save(model) {
      if (assembly.persistence) return assembly.persistence.save(model);
      try {
        localStorage.setItem(key,JSON.stringify(model));
        status = 'Draft saved in this browser';
        unsaved=false;
      } catch {
        unsaved=true;
        status = 'Session only · download to keep edits';
      }
    }
    function append(items,item) {
      const base = item.id || item.part || item.helper;
      let id = base, n = 2;
      while (items.some(entry => entry.id === id)) id = base + '-' + n++;
      items.push({...structuredClone(item),id});
      return id;
    }
    function install(data,joints) {
      if (!joints.length) return;
      const mechanics = data.mechanics ??= {version:1,joints:[]};
      let n = 1;
      for (const joint of joints) {
        while (mechanics.joints.some(j => j.id === 'bolt-' + n)) n++;
        mechanics.joints.push({...structuredClone(joint),id:'bolt-' + n++});
      }
    }

    const session = {
      get data() { return current.data; },
      get unsaved() { return unsaved; },
      get status() { return assembly.persistence?.status || status; },
      get selection() { return current.selection; },
      get selected() { return current.data.instances.find(item => item.id === current.selection.at(-1)); },
      get rotation() { return current.selection.length>1 ? [0,0,0] : this.selected?.rotation; },
      get canUndo() { return history.canUndo; },
      get canRedo() { return history.canRedo; },
      get undoLabel() { return history.undoLabel; },
      get redoLabel() { return history.redoLabel; },
      undo:history.undo,
      redo:history.redo,
      // Selection order is editor state only. The last member anchors the handles.
      select(id,toggle=false) {
        if (current.data.instances.some(item => item.id === id)) this.selectMany([id],toggle);
      },
      selectMany(ids,toggle=false) {
        const selection = new Set(toggle ? current.selection : []);
        for (const id of ids) {
          if (!current.data.instances.some(item => item.id === id)) continue;
          if (toggle && selection.has(id)) selection.delete(id);
          else selection.add(id);
        }
        current = {...current,selection:[...selection]};
      },
      change(label,edit) {
        return history.change(label,next=>{
          const items = next.data.instances;
          const index = items.findIndex(item => item.id === next.selection.at(-1));
          edit(items,index,next);
        });
      },
      set(field,axis,value) {
        if (!this.selected) return;
        const values = [...(field==='rotation' ? this.rotation : this.selected.position)];
        values[axis] = value;
        this.transform(field,values);
      },
      // Use the same translation for previews, commits and copies. Read each
      // member's starting coordinates from the draft, never from a preview.
      project(item,field,values) {
        const anchor = this.selected;
        if (field==='rotation' && current.selection.length>1)
          return DeckLayout.rotate(item,anchor.position,values);
        if (field !== 'position' || item.id === anchor.id) return {[field]:values};
        return {position:item.position.map((n,i) => {
          const delta = values[i]-anchor.position[i];
          return delta === 0 ? n : Number((n+delta).toFixed(9));
        })};
      },
      transform(field,values) {
        if (!this.selected) return;
        const start = field==='rotation' ? this.rotation : this.selected.position;
        if (!values.every(Number.isFinite) || values.every((n,i) => n === start[i])) return;
        this.change(field==='rotation'?'rotation':'move', items => {
          for (const item of items) {
            if (current.selection.includes(item.id)) Object.assign(item,this.project(item,field,[...values]));
          }
        });
      },
      align(layout,axis,side) {
        const shifts = DeckLayout.align(layout,axis,side);
        if (!shifts.size) return;
        const i = 'xyz'.indexOf(axis);
        this.change('alignment', items=>{
          for (const item of items) if (shifts.has(item.id))
            item.position[i] = Number((item.position[i]+shifts.get(item.id)).toFixed(9));
        });
      },
      drop(layout) {
        this.set('position',2,Number((this.selected.position[2]-layout.total.min.z).toFixed(9)));
      },
      move(position) { this.transform('position',position); },
      fasten(pair) {
        this.change('fastening', (items,i,next) => install(next.data,Array.isArray(pair) ? pair : [pair]));
      },
      unfasten(id) {
        this.change('fastener removal', (items,i,next) => {
          const m = next.data.mechanics;
          m.joints = m.joints.filter(j => j.id !== id);
          if (!m.joints.length) delete next.data.mechanics;
        });
      },
      add(item) {
        this.change('component addition', (items,i,next) => {
          next.selection = [append(items,item)];
          // Insert the complete kit once. Keep the main helper as the anchor
          // and the moving component independently selectable in the draft.
          const companion = assembly.references?.[item.helper]?.placement?.companion;
          if (companion) {
            const pose = DeckLayout.rotate(companion,[0,0,0],item.rotation);
            pose.position = pose.position.map((v,axis)=>v+item.position[axis]);
            next.selection.unshift(append(items,{helper:companion.helper,...pose}));
          }
        });
      },
      duplicate(field='position',values) {
        if (!this.selected) return;
        if (!values) {
          values = [...this.selected.position];
          values[0] += 10;
        }
        this.change('duplication', (items,i,next) => {
          const copies = new Map();
          for (const id of current.selection) {
            const item = current.data.instances.find(entry => entry.id === id);
            copies.set(id,append(items,{...item,...this.project(item,field,values)}));
          }
          next.selection = [...copies.values()];
          if (copies.size < 2 || !assembly.mechanics || !current.data.mechanics) return;
          const valid = new Set(DeckMechanics.resolve(current.data,assembly.mechanics).connections.map(j=>j.id));
          const internal = current.data.mechanics.joints.filter(j=>valid.has(j.id) &&
            copies.has(j.through.instance) && copies.has(j.seat.instance));
          const remap = ref=>({...ref,instance:copies.get(ref.instance)});
          install(next.data,internal.map(j=>({...j,through:remap(j.through),seat:remap(j.seat)})));
        });
      },
      remove() {
        const removed = new Set(current.selection);
        if (!removed.size || current.data.instances.length === removed.size) return;
        this.change('component removal', (items,i,next) => {
          const remaining = items.filter(item => !removed.has(item.id));
          next.data.instances = remaining;
          const m = next.data.mechanics;
          if (m) {
            m.joints = m.joints.filter(j => !removed.has(j.through.instance) && !removed.has(j.seat.instance));
            if (!m.joints.length) delete next.data.mechanics;
          }
          next.selection = removed.size > 1 ? [] : [remaining[Math.min(i,remaining.length-1)].id];
        });
      },
      reset() {
        // A reset that only selects the first part must preserve redo.
        if (JSON.stringify(current.data)===JSON.stringify(source)) return this.select(source.instances[0].id);
        this.change('model reset', (items, i, next) => {
          next.data = structuredClone(source);
          next.selection = [source.instances[0].id];
        });
      }
    };
    sessions.set(draftId,session);
    return session;
  }

  function open(row, browse, download, done) {
    const {el, item, view} = row;
    const assembly = item.assembly;
    const draft = draftFor(assembly);
    const ui = document.querySelector('#edit-tools').content.firstElementChild.cloneNode(true);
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
    let connections = [];
    const stage = view.edit({
      transparent,
      historyShortcut:DeckHistoryControls.shortcut,
      current:() => draft.selected,
      rotation:() => draft.rotation,
      internal:item => connections.some(j=>j.id===item.id.split('/')[0] &&
        draft.selection.includes(j.through.instance) && draft.selection.includes(j.seat.instance)),
      selection:() => draft.selection,
      step:() => Number(grid.value),
      includes:id => draft.selection.includes(id),
      select(ids,toggle) {
        draft.selectMany(ids,toggle);
        refresh();
      },
      project:(item,field,value) => draft.project(item,field,value),
      snap:(value,axis,bypass) => mounts.drag(value,axis,bypass),
      preview(field,value) {
        for (const control of fields) {
          if (control.field === field) control.input.value = value[control.axis];
        }
      },
      commit(field,value,copy) {
        if (copy) draft.duplicate(field,value);
        else draft.transform(field,value);
        refresh();
      },
      command(action) {
        if (layout.command(action)) return;
        if (action === 'duplicate') {
          if (!draft.selected) return;
          draft.duplicate('position',draft.selected.position);
          refresh();
        } else button(action).click();
      },
      refresh
    });
    const fasteners = jointTools(find,button,stage,draft,refresh,assembly.mechanics);
    const mounts = mountTools(find,button,stage,draft,refresh,fasteners,assembly.references);
    const layout = layoutTools({el,ui,view,stage,draft,refresh,restoreGuides:mounts.preview});
    liftTools({el,ui,view,find,button,stage,draft,refresh,library:assembly.mechanics});
    el.classList.add('editing');
    el.append(ui);
    find('h2').textContent = item.name;
    const state = find('.save-state');
    const beforeUnload=event=>{
      if (draft.unsaved) { event.preventDefault(); event.returnValue=true; }
    };
    if (!assembly.persistence) window.addEventListener('beforeunload',beforeUnload);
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
        let entry;
        if (assembly.persistence) entry = await assembly.persistence.copy(name);
        else {
          storage ??= modelStorage().catch(error=>{ storage = null; throw error; });
          entry = await (await storage).create(name,{source:assembly.model.id,model:draft.data});
        }
        location.assign(new URL('../user_models.html?edit='+entry.data.id,lib));
      } catch (error) {
        state.textContent = 'Copy failed · '+error.message;
      } finally { copy.disabled = false; }
    };

    let activeId;
    function refresh() {
      const {instances} = draft.data;
      const active = draft.selected;
      // Return arrow keys to the canvas after a selection from any sidebar list.
      if (activeId !== active?.id) {
        activeId = active?.id;
        view.focus();
      }
      const count = draft.selection.length;
      updateTransparency();
      const all = count === instances.length;
      find('.amount').textContent = count + ' of ' + instances.length + ' selected';
      select.replaceChildren(...instances.map(i => new Option(i.id,i.id)));
      select.value = active?.id || '';
      find('.source').textContent = !active ? 'Click a component or select an instance.' :
        count > 1 ? 'Pivot and reference · ' + active.id : [active.part || active.helper,active.variant].filter(Boolean).join(' / ');
      const members = find('.selection-members');
      members.hidden = count < 2;
      members.replaceChildren();
      if (count > 1) {
        for (const id of draft.selection) {
          const unselect = document.createElement('button');
          unselect.textContent = id + ' ×';
          unselect.title = 'Deselect ' + id;
          unselect.onclick = () => { draft.select(id,true); refresh(); view.focus(); };
          members.append(unselect);
        }
      }
      state.textContent = draft.status;
      state.toggleAttribute('data-error',draft.unsaved || !!assembly.persistence?.failed);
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
      const resolved = fasteners.resolve();
      connections = resolved.connections || [];
      layout.update(connections);
      mounts.update(resolved);
      stage.update([...instances,...resolved.pieces].map(assembly.layer),draft.selection).then(ready=>{
        if (ready) layout.ready();
      }).catch(error => {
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
        input.onchange = () => {
          draft.set(field,axis,input.valueAsNumber);
          refresh();
        };
        input.onkeydown = event => {
          if (event.key === 'Enter') input.blur();
          if (event.key === 'Escape') {
            event.preventDefault();
            input.value = field==='rotation' ? draft.rotation[axis] : draft.selected.position[axis];
            input.blur();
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
            refresh();
          };
          find('.turn').append(turn);
        }
      }
    }
    select.onchange = () => { draft.select(select.value); refresh(); };
    grid.onchange = () => view.focus();
    for (const action of ['undo','redo','duplicate','remove','reset']) {
      button(action).onclick = () => { draft[action](); refresh(); };
    }
    button('browse').onclick = () => browse((kind,key) => {
      const position = draft.selected ? [...draft.selected.position] : [0,0,0];
      if (draft.selected) position[0] += 10;
      draft.add({[kind]:key, position, rotation:[0,0,0]});
      refresh();
    });
    button('download').onclick = () => download({
      name:'model.json', blob:new Blob([JSON.stringify(draft.data,null,2) + '\n'],{type:'application/json'})
    });
    button('done').onclick = done;
    refresh();
    return () => {
      window.removeEventListener('beforeunload',beforeUnload);
      el.classList.remove('editing','testing');
      layout.remove();
      ui.remove();
      stage.close();
    };
  }
  return {open, draftFor};
})();
