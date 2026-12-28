'use strict';

// Catalog drafts are local to a build. A personal document already has a
// revision-checked writer and must never read or replace a catalog draft.
const DeckModelDrafts = (() => {
  const local = new Map(), personal = new WeakMap();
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
      DeckCatalog.resolveFitSample(item,assembly.references);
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
      for (const j of saved.mechanism?.joints || []) {
        for (const key of ['child','parent','driver']) if (j[key]===before+suffix) j[key]=item.id;
      }
      for (const w of saved.mechanism?.masses || []) if (w.body===before+suffix) w.body=item.id;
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
    if (Object.hasOwn(saved,'mechanism')) DeckMechanism.validateModel(saved);
    const ids = new Set();
    return saved.instances.every(item => {
      if (typeof item?.id !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(item.id) ||
          ids.has(item.id) || !!item.part === !!item.helper || (item.helper && item.variant)) return false;
      ids.add(item.id);
      return assembly.layer(item).encoded && [item.position,item.rotation].every(
        v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite));
    });
  }

  function catalog(assembly,draftId) {
    const source = assembly.model;
    // Keep earlier drafts intact when a new frame changes mounting positions.
    const revision = ['rat01','rat01-pack'].includes(source.id) ? '.lidar'
      : ['cyberpi4','rat01-sprint','deck9-case'].includes(source.id)
      ? '.inlays' : source.id==='rat01-mini' ? '.frame2' : '';
    const key = 'deck2000.draft.v1.' + draftId + revision;
    let baseline, rejected, recovery, unsaved=false, status='Original · edits stay in this browser';
    function conflict(reason) {
      recovery=reason;
      status=reason==='retry'?'Storage unavailable · retry or save a copy':
        reason==='invalid'?'Unreadable draft preserved · save a copy':
        'Draft changed elsewhere · reload or save a copy';
    }
    function restore() {
      let raw;
      try { raw=localStorage.getItem(key); }
      catch { conflict('retry'); return; }
      try {
        const saved=JSON.parse(raw);
        let data=source;
        if (raw!==null) {
          if (!canRestore(saved,assembly)) throw Error('Invalid draft');
          data=structuredClone(source);
          data.instances=saved.instances;
          for (const field of ['mechanics','mechanism']) {
            if (saved[field]) data[field]=saved[field];
            else delete data[field];
          }
          if (JSON.stringify(data)===JSON.stringify(source)) data=source;
        }
        baseline=raw;
        recovery=null;
        unsaved=false;
        status=data===source?'Original · edits stay in this browser':'Local draft restored';
        return data;
      } catch {
        rejected=raw;
        conflict('invalid');
      }
    }
    // localStorage has no conditional transaction. Compare the exact input
    // before each write, including undo, redo and retries after quota errors.
    function verify() {
      try {
        const raw=localStorage.getItem(key);
        if (recovery==='invalid' && raw===rejected) return false;
        if (raw!==baseline && !(baseline===undefined && raw===null)) conflict('reload');
        else return true;
      } catch { conflict('retry'); }
      return false;
    }
    function save(model) {
      unsaved=true;
      if (!verify()) return;
      try {
        const next=JSON.stringify(model);
        localStorage.setItem(key,next);
        baseline=next;
        status='Draft saved in this browser';
        recovery=null;
        unsaved=false;
      } catch { conflict('retry'); }
    }
    async function copy(name,model) {
      storage ??= modelStorage().catch(error=>{ storage = null; throw error; });
      return (await storage).create(name,{source:source.id,build:assembly.build,model});
    }
    return {get status(){return status;},get unsaved(){return unsaved;},get recovery(){return recovery;},
      restore,save,copy,verify};
  }

  // A local draft stays open in the grid cache across build switches. Keep
  // its unload warning even while a different assembly is on screen.
  if (typeof window!=='undefined') window.addEventListener?.('beforeunload',event=>{
    if ([...local.values()].some(session=>session.unsaved)) {
      event.preventDefault();
      event.returnValue=true;
    }
  });

  function draftFor(assembly,session,options) {
    const {persistence} = assembly;
    const cache = persistence ? personal : local;
    const key = persistence || assembly.draftId || assembly.model.id;
    if (!cache.has(key)) {
      session ??= DeckModelSession.open(assembly);
      session.edit(persistence || catalog(assembly,key),options);
      cache.set(key,session);
    } else if (session && session!==cache.get(key) && session.selection.length) {
      // Reopening an existing draft preserves its history. Transfer the
      // inspected pivot only if it still exists in the edited assembly.
      const draft = cache.get(key);
      const ids = session.selection.filter(id=>draft.resolved.describe(id));
      if (ids.length) {
        if (draft.resolved.describe(session.focusedId)?.owner===ids.at(-1))
          ids[ids.length-1] = session.focusedId;
        draft.selectMany(ids);
      }
    }
    return cache.get(key);
  }
  // An inspection URL starts on the published assembly. Enable saving on
  // the first construction command or when the Move tool is requested.
  function workspace(assembly,move) {
    if (assembly.persistence || move) return draftFor(assembly,undefined,{selectFirst:move});
    const key = assembly.draftId || assembly.model.id;
    if (local.has(key)) return local.get(key);
    const adapter = catalog(assembly,key);
    return DeckModelSession.open(assembly,{
      copySource:adapter.copy,
      beginEdit(session) {
        session.edit(adapter,{selectFirst:false});
        local.set(key,session);
      }
    });
  }
  return {draftFor,workspace};
})();
