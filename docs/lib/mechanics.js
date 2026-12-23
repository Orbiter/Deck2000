'use strict';

// All geometry uses the assembly pivot. A station in the placement grid
// never authorizes a screw. Only named ports in the mechanical library do.
const DeckMechanics = (() => {
  const validId = id => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(id);
  const fields = (obj,names) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === names.length && names.every(k => Object.hasOwn(obj,k));
  const portKey = ref => ref.instance + '/' + ref.port;
  const endpoint = ref => fields(ref,['instance','port']) && validId(ref.instance) && validId(ref.port);
  const rounded = v => v.toArray().map(n => Number(n.toFixed(8)));

  function validFormat(mechanics) {
    if (mechanics === undefined) return true;
    if (!fields(mechanics,['version','joints']) || mechanics.version !== 1 || !Array.isArray(mechanics.joints)) return false;
    const ids = new Set();
    return mechanics.joints.every(j => {
      const keys = ['id','kind','through','seat','insert','screw'];
      if (j?.properties !== undefined) {
        keys.push('properties');
        const p = j.properties;
        const params = ['preloadN','friction','axialNPerMm','shearNPerMm','pulloutN','shearLimitN'];
        if (!fields(p,[...params,'source']) || typeof p.source !== 'string' || !p.source.trim() ||
            params.some(k => !Number.isFinite(p[k]) || p[k]<0 || (p[k]===0 && !['preloadN','friction'].includes(k)))) return false;
      }
      if (!fields(j,keys) || j.kind !== 'insertScrew' ||
          !validId(j.id) || ids.has(j.id) || !endpoint(j.through) || !endpoint(j.seat) ||
          !validId(j.insert) || !validId(j.screw)) return false;
      ids.add(j.id);
      return true;
    });
  }

  function portsFor(item,library) {
    const asset = item.part || item.helper;
    if (!asset || item.variant || !Object.hasOwn(library.parts,asset)) return [];
    const group = new THREE.Group();
    placeInstance(group,item);
    return library.parts[asset].flatMap(row => {
      const profile = library.profiles[row.profile];
      const axis = new THREE.Vector3(...row.inward).applyQuaternion(group.quaternion);
      return Object.entries(row.ports).map(([port,xyz]) => {
        const ref = {instance:item.id,port};
        const position = new THREE.Vector3(...xyz).applyQuaternion(group.quaternion).add(group.position);
        return {ref,label:portKey(ref),profile,axis,position,exit:position.clone().addScaledVector(axis,profile.depth)};
      });
    });
  }

  // Layout references keep existing alignments visible without approving a physical fit.
  function layoutOnly(pocket,insertId) {
    return pocket.layoutInsert === insertId && pocket.accepts.length === 0;
  }

  function fit(through,seat,screwId,insertId,library) {
    if (!through || !seat) return 'Missing part or port. Check variant and instance references.';
    if (through.ref.instance === seat.ref.instance) return 'A joint needs two separate components.';
    const hole = through.profile, pocket = seat.profile;
    if (hole.kind !== 'clearance' || pocket.kind !== 'insertSeat') return 'Expected a clearance hole and an insert seat.';
    const screw = library.hardware[screwId], insert = library.hardware[insertId];
    if (screw?.kind !== 'screw' || insert?.kind !== 'insert') return 'Unknown or incompatible hardware.';
    if (!layoutOnly(pocket,insertId) && (!pocket.accepts.includes(insertId) || insert.seatDiameter !== pocket.diameter ||
        insert.length > pocket.depth || (insert.minDepth ?? 0) > pocket.depth ||
        (insert.minWall ?? 0) > (pocket.wallThickness ?? 0)))
      return 'Insert does not fit the declared seat.';
    if (screw.thread !== insert.thread) return 'Screw and insert threads differ.';
    const thread = library.threads[screw.thread];
    if (thread.diameter >= hole.diameter || screw.headDiameter <= hole.diameter) return 'Check shank clearance and head support.';
    const reach = screw.length-hole.depth;
    if (reach <= 0 || reach >= pocket.depth) return 'Screw cannot engage or bottoms out.';
    if (Math.min(reach,insert.length) < (hole.minEngagement ?? 0)) return 'Insufficient thread engagement.';
    if (through.axis.dot(seat.axis) < 1-1e-8) return 'Incompatible bore directions.';
    return null;
  }

  function hardware(j,through,seat,library) {
    const group = new THREE.Group();
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),seat.axis);
    group.rotation.reorder('ZYX');
    const rotation = [group.rotation.x,group.rotation.y,group.rotation.z].map(r => r*180/Math.PI);
    const screw = library.hardware[j.screw], insert = library.hardware[j.insert];
    function piece(role,start,offset,color) {
      // A slash cannot occur in a user-defined instance ID.
      return {id:j.id+'/'+role,helper:j[role],owner:through.ref.instance,color,rotation,
        position:rounded(start.clone().addScaledVector(seat.axis,offset))};
    }
    return [piece('screw',through.position,(screw.length-screw.headHeight)/2,'#9babbc'),
      piece('insert',seat.position,insert.length/2,'#d7a23c')];
  }

  function resolve(model,library) {
    if (!validFormat(model.mechanics)) throw Error('Invalid mechanics v1 joint data.');
    const ports = model.instances.flatMap(item => portsFor(item,library));
    const index = new Map(ports.map(p => [p.label,p]));
    const used = new Set(), pieces = [], issues = [], warnings = [], connections = [];
    for (const j of model.mechanics?.joints || []) {
      const through = index.get(portKey(j.through)), seat = index.get(portKey(j.seat));
      let error = fit(through,seat,j.screw,j.insert,library);
      for (const ref of [j.through,j.seat]) {
        if (used.has(portKey(ref))) error ??= 'Mounting port used by another joint.';
        used.add(portKey(ref));
      }
      if (!error && through.exit.distanceTo(seat.position) > .001) error = 'Clearance exit and insert seat no longer coincide.';
      if (error) {
        issues.push({id:j.through.instance,message:j.id + ' · ' + error});
        continue;
      }
      const insert = library.hardware[j.insert], screw = library.hardware[j.screw];
      const layout = layoutOnly(seat.profile,j.insert);
      if (layout) {
        const p = seat.profile;
        warnings.push({id:j.seat.instance,message:seat.label+' · Layout only. Ø'+p.diameter+' × '+p.depth+
          ' mm seat needs Ø'+insert.seatDiameter+' mm, depth ≥'+insert.minDepth+' mm and wall ≥'+insert.minWall+' mm.'});
      }
      pieces.push(...hardware(j,through,seat,library));
      connections.push({...j,layoutOnly:layout,origin:rounded(seat.position),axis:rounded(seat.axis),
        grip:through.profile.depth,engagement:Math.min(insert.length,screw.length-through.profile.depth),
        bottomClearance:seat.profile.depth-(screw.length-through.profile.depth)});
    }
    return {ports,used,pieces,connections,issues,warnings};
  }

  function candidates(analysis,active,library) {
    const available = analysis.ports.filter(p => !analysis.used.has(p.label));
    const results = [];
    for (const through of available.filter(p => p.profile.kind === 'clearance')) {
      for (const seat of available.filter(p => p.profile.kind === 'insertSeat')) {
        if (through.ref.instance !== active && seat.ref.instance !== active) continue;
        const inserts = seat.profile.layoutInsert ? [seat.profile.layoutInsert] : seat.profile.accepts;
        for (const insert of inserts) for (const screw of Object.keys(library.hardware)) {
          if (fit(through,seat,screw,insert,library)) continue;
          const delta = seat.position.clone().sub(through.exit);
          if (seat.ref.instance === active) delta.negate();
          const joint = {kind:'insertScrew',through:through.ref,seat:seat.ref,insert,screw};
          results.push({joint,through,seat,delta,distance:delta.length(),layoutOnly:layoutOnly(seat.profile,insert)});
        }
      }
    }
    return results.sort((a,b) => a.distance-b.distance);
  }

  // Never pick a mate or hardware arbitrarily when several combinations fit.
  function aligned(choices) {
    const pairs = choices.filter(c=>c.distance<=.001);
    const counts = new Map();
    for (const {through,seat} of pairs) for (const p of [through,seat])
      counts.set(p.label,(counts.get(p.label)||0)+1);
    return pairs.filter(c=>counts.get(c.through.label)===1 && counts.get(c.seat.label)===1).map(c=>c.joint);
  }
  function connected(start,connections) {
    const links = new Map();
    for (const joint of connections) {
      const a = joint.through.instance, b = joint.seat.instance;
      if (!links.has(a)) links.set(a,[]);
      if (!links.has(b)) links.set(b,[]);
      links.get(a).push(b);
      links.get(b).push(a);
    }
    const ids = new Set(Array.isArray(start) ? start : [start]);
    for (const id of ids) for (const next of links.get(id) || []) ids.add(next);
    return ids;
  }

  return {resolve,candidates,aligned,validFormat,portKey,connected};
})();
