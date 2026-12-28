'use strict';

// A model opens on its neutral source. The first editing tool adds history
// and a storage adapter. Inspection alone never reads or writes a draft.
const DeckModelSession = (() => {
  function freeze(value) {
    if (value && typeof value==='object' && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  }

  function open(assembly,{beginEdit,copySource}={}) {
    const source = freeze(assembly.model);
    const observers = new Set();
    let current = {data:source,selection:Object.freeze([])};
    let resolved = assembly.neutral, history, persistence, recovered, revision = 0;
    // Conservative by default. Only instance finishes are known to have
    // no mechanical effect. New model fields invalidate the run by default.
    const physical=data=>JSON.stringify({...data,instances:data.instances.map(({color,...body})=>body)});
    let physicalRevision=0,signature=physical(source),live;
    function notify(kind) {
      for (const observer of observers) observer(session,kind);
    }
    // History retains model data and ordered IDs only. Derived meshes,
    // port indices and parts lists live for the current revision.
    function prepare(next) {
      if (Object.hasOwn(next.data,'mechanism')) DeckMechanism.validateModel(next.data);
      const data = freeze(next.data);
      const neutral = data===source ? assembly.neutral : assembly.resolve(data);
      const selection = Object.freeze(next.selection.filter(id=>neutral.describe(id)));
      const focus = neutral.describe(next.focus)?.owner===selection.at(-1) ? next.focus : undefined;
      return {snapshot:{data,selection,focus},neutral};
    }
    function publish({snapshot,neutral},kind) {
      if (current.data!==snapshot.data) {
        revision++;
        const next=physical(snapshot.data);
        if (next!==signature) physicalRevision++;
        signature=next;
      }
      current = snapshot;
      resolved = neutral;
      notify(kind);
    }
    function edit(adapter,{selectFirst=true}={}) {
      if (history || live) return session;
      persistence = adapter;
      const data = adapter?.restore?.() || source;
      return initialize(data,selectFirst);
    }
    function initialize(data,selectFirst) {
      const selection = current.selection.filter(id=>data.instances.some(p=>p.id===id));
      if (!selection.length && selectFirst) selection.push(data.instances[0].id);
      const initial = prepare({...current,data,selection});
      history = DeckEditHistory.create({
        limit:100,read:()=>current,prepare,publish,
        save:next=>persistence?.save(next.snapshot.data)
      });
      publish(initial,'edit');
      return session;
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
      source, edit, build:assembly.build, hasMechanics:!!assembly.mechanics,
      get editable() { return !!history && !live; },
      activate() { if (!history && !live) beginEdit?.(session); },
      get revision() { return revision; },
      get physicalRevision() { return physicalRevision; },
      get resolved() { return resolved; },
      get data() { return live?.controller?.snapshotOnly?current.data:(live?.current || current).data; },
      get reviewing() { return !!live; },
      get controller() { return live?.controller; },
      // Only the displayed assembly and selection change during review.
      // The writer, model data and both history stacks stay on the live edit.
      review(recorded,id,controller) {
        if (live && (!controller || live.controller!==controller) || history?.pending) return false;
        // A replan can replace a driven snapshot while its source and
        // construction history remain suspended exactly once.
        live??={current,resolved,controller};
        resolved=recorded;
        const part=recorded.describe(id);
        current={data:recorded.model,selection:Object.freeze(part?[part.owner]:[]),focus:part?.joint?id:undefined};
        notify('review');
        return true;
      },
      returnToModel(keepSelection=false) {
        if (!live) return;
        const driven=!!live.controller;
        const id=keepSelection && this.focusedId;
        ({current,resolved}=live);
        live=null;
        const part=id && resolved.describe(id);
        if (part && id!==this.focusedId)
          current={...current,selection:Object.freeze([part.owner]),focus:part.joint?id:undefined};
        notify(driven?'disconnect':'return');
      },
      get unsaved() { return !!persistence?.unsaved && this.data!==recovered; },
      get recovery() { return persistence?.recovery; },
      checkDraft() {
        if (live || !persistence?.restore) return;
        const previous=this.recovery;
        persistence.verify();
        if (previous!==this.recovery) notify('storage');
      },
      recoverDraft() {
        if (live || !this.recovery) return;
        if (this.recovery==='retry' && this.unsaved) persistence.save(current.data);
        else {
          const saved=persistence.restore();
          if (saved) return initialize(saved,false);
        }
        notify('storage');
      },
      get status() { return persistence?.status || ''; },
      get selection() { return current.selection; },
      get selected() { return current.data.instances.find(item=>item.id===current.selection.at(-1)); },
      get focusedId() { return current.focus ?? current.selection.at(-1); },
      get rotation() { return current.selection.length>1 ? [0,0,0] : this.selected?.rotation; },
      get canUndo() { return !live && !!history?.canUndo; },
      get canRedo() { return !live && !!history?.canRedo; },
      get undoLabel() { return history?.undoLabel; },
      get redoLabel() { return history?.redoLabel; },
      undo:()=>!live && history?.undo(),
      redo:()=>!live && history?.redo(),
      async copy(name) {
        if (live) throw Error('Return to the model before copying.');
        const data=current.data;
        const copy=await (persistence?.copy || copySource)(name,data);
        if (data!==current.data) throw Error('Copy saved. Newer edits are still open here.');
        recovered=data;
        return copy;
      },
      subscribe(observer) {
        observers.add(observer);
        return ()=>observers.delete(observer);
      },
      select(id,toggle=false) {
        if (resolved.describe(id)) this.selectMany([id],toggle);
      },
      // Generated hardware can be inspected directly but cannot become an
      // independent editable body. The last selected owner is the pivot.
      selectMany(ids,toggle=false) {
        if (history?.pending) return;
        const selection = new Set(toggle ? current.selection : []);
        const owners = new Set();
        let focus;
        for (const id of ids) {
          const info = resolved.describe(id);
          if (!info) continue;
          owners.add(info.owner);
          focus = info.joint ? id : undefined;
        }
        for (const owner of owners) {
          if (toggle && selection.has(owner)) selection.delete(owner);
          else selection.add(owner);
        }
        const ordered = Object.freeze([...selection]);
        if (resolved.describe(focus)?.owner!==ordered.at(-1)) focus=undefined;
        current = {...current,selection:ordered,focus};
        notify('selection');
      },
      change(label,edit) {
        if (live) return false;
        if (!history && beginEdit) {
          this.activate();
          // A saved draft can have different instances and coordinates.
          // Never apply a command calculated on the published build to it.
          if (current.data!==source) return false;
        }
        if (!history) throw Error('Open the model for editing first.');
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
        return this.transform(field,values);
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
        return this.change(field==='rotation'?'rotation':'move', items => {
          for (const item of items) {
            if (current.selection.includes(item.id)) Object.assign(item,this.project(item,field,[...values]));
          }
        });
      },
      align(layout,axis,side) {
        const shifts = DeckLayout.align(layout,axis,side);
        if (!shifts.size) return;
        const i = 'xyz'.indexOf(axis);
        return this.change('alignment', items=>{
          for (const item of items) if (shifts.has(item.id))
            item.position[i] = Number((item.position[i]+shifts.get(item.id)).toFixed(9));
        });
      },
      drop(layout) {
        return this.set('position',2,Number((this.selected.position[2]-layout.total.min.z).toFixed(9)));
      },
      move(position) { return this.transform('position',position); },
      fasten(pair) {
        return this.change('fastening', (items,i,next) => install(next.data,Array.isArray(pair) ? pair : [pair]));
      },
      unfasten(id) {
        return this.change('fastener removal', (items,i,next) => {
          const m = next.data.mechanics;
          m.joints = m.joints.filter(j => j.id !== id);
          if (!m.joints.length) delete next.data.mechanics;
        });
      },
      add(item) {
        return this.change('component addition', (items,i,next) => {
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
      setMechanism(mechanism) {
        return this.change('mechanism', (items,i,next) => {
          next.data.mechanism = structuredClone(mechanism);
        });
      },
      color(value) {
        if (!current.selection.length || value!=null && !/^#[0-9a-f]{6}$/i.test(value)) return false;
        return this.change('color',items=>{
          for (const item of items) if (current.selection.includes(item.id)) {
            if (value==null) delete item.color;
            else item.color=value;
          }
        });
      },
      duplicate(field='position',values) {
        if (!this.selected) return;
        if (!values) {
          values = [...this.selected.position];
          values[0] += 10;
        }
        return this.change('duplication', (items,i,next) => {
          const copies = new Map();
          for (const id of current.selection) {
            const item = current.data.instances.find(entry => entry.id === id);
            copies.set(id,append(items,{...item,...this.project(item,field,values)}));
          }
          next.selection = [...copies.values()];
          const rig = next.data.mechanism;
          if (rig) {
            for (const w of current.data.mechanism.masses)
              if (copies.has(w.body)) rig.masses.push({...w,body:copies.get(w.body)});
            for (const joint of current.data.mechanism.joints) {
              const refs = ['child','parent','driver'].filter(key=>joint[key]);
              if (!refs.every(key=>copies.has(joint[key]))) continue;
              const copy = structuredClone(joint);
              for (const key of refs) copy[key] = copies.get(joint[key]);
              rig.joints.push(copy);
            }
          }
          if (copies.size < 2 || !assembly.mechanics || !current.data.mechanics) return;
          const valid = new Set(resolved.analysis.connections.map(j=>j.id));
          const internal = current.data.mechanics.joints.filter(j=>valid.has(j.id) &&
            copies.has(j.through.instance) && copies.has(j.seat.instance));
          const remap = ref=>({...ref,instance:copies.get(ref.instance)});
          install(next.data,internal.map(j=>({...j,through:remap(j.through),seat:remap(j.seat)})));
        });
      },
      remove() {
        const removed = new Set(current.selection);
        if (!removed.size || current.data.instances.length === removed.size) return;
        return this.change('component removal', (items,i,next) => {
          const rig = next.data.mechanism;
          if (rig) {
            rig.joints = rig.joints.filter(j=>![j.child,j.parent,j.driver].some(id=>removed.has(id)));
            rig.masses = rig.masses.filter(w=>!removed.has(w.body));
          }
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
        if (live) return false;
        // A reset that only selects the first part must preserve redo.
        if (JSON.stringify(current.data)===JSON.stringify(source)) return this.select(source.instances[0].id);
        return this.change('model reset', (items, i, next) => {
          next.data = structuredClone(source);
          next.selection = [source.instances[0].id];
        });
      }
    };
    return session;
  }
  // A circuit may be the entry point, with only the recorded bodies left
  // after deletion of the original. Never reconstruct editable model JSON
  // from that snapshot or run another clock for it.
  function drive(source,pick) {
    let session,unsubscribe,frame,assembly,writing=false;
    function select(id) {
      if (!session || id===session.focusedId) return;
      writing=true;
      try { session.selectMany(id?[id]:[]); }
      finally { writing=false; }
    }
    function reset() {
      unsubscribe?.();
      session?.returnToModel(true);
      session=frame=assembly=unsubscribe=undefined;
    }
    function install(snapshot,bodies) {
      if (!bodies.size) return reset();
      const instances=Array.from(bodies.values(),row=>structuredClone(row.body));
      const index=new Map(instances.map(body=>[body.id,body]));
      const model=freeze({id:snapshot.model,name:snapshot.name,instances});
      const neutral={model,sourceId:snapshot.source||model.id,describe(id) {
        const instance=index.get(id);
        if (instance) return {instance,owner:instance.owner||id,joint:!!instance.owner};
      }};
      if (!source && session && session.source.id!==model.id) reset();
      if (!session) {
        session=source||open({model,neutral});
        unsubscribe=session.subscribe((current,kind)=>{
          if (!writing && kind==='selection') pick(current.focusedId);
        });
      }
      assembly=snapshot;
      if (!session.review(neutral,session.focusedId,driver))
        throw Error('Finish the current model operation before connecting a controller.');
    }
    const driver={install,select,reset,snapshotOnly:!source,present(value){frame=value;},
      get session(){return session;},get assembly(){return assembly;},get frame(){return frame;}};
    return driver;
  }
  return {open,drive};
})();
