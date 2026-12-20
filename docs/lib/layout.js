'use strict';

const DeckLayout = (() => {
  const clean = n => Number(n.toFixed(9));

  // One world rotation acts on both the displacement from the pivot and
  // the existing orientation. Serialize back to the model's fixed XYZ axes.
  function rotate(item,pivot,degrees) {
    const turn = new THREE.Group(), body = new THREE.Group();
    placeInstance(turn,{position:[0,0,0],rotation:degrees});
    placeInstance(body,item);
    const origin = new THREE.Vector3(...pivot);
    body.position.sub(origin).applyQuaternion(turn.quaternion).add(origin);
    body.quaternion.premultiply(turn.quaternion);
    // Keep angles close to a quarter turn precise enough for the 0.001 mm
    // bore check. Use the singular form only at the actual pole.
    body.updateMatrix();
    const m = body.matrix.elements, cosY = Math.hypot(m[0],m[1]);
    const angles = [
      cosY>1e-10 ? Math.atan2(m[6],m[10]) : 0,
      Math.atan2(-m[2],cosY),
      cosY>1e-10 ? Math.atan2(m[1],m[0]) : Math.atan2(-m[4],m[5])
    ];
    return {
      position:body.position.toArray().map(clean),
      rotation:angles.map(r=>clean(r*180/Math.PI))
    };
  }

  // Precise vertex bounds in model coordinates, independent of orbit and pan.
  function bounds(bodies,selection,connections,offset) {
    const boxes = new Map(selection.map(id=>[id,new THREE.Box3()]));
    const links = connections.filter(j=>boxes.has(j.through.instance) && boxes.has(j.seat.instance));
    const internal = new Set(links.map(j=>j.id));
    for (const {instance,piece} of bodies) {
      const box = boxes.get(instance.owner || instance.id);
      if (!box || (instance.owner && !internal.has(instance.id.split('/')[0]))) continue;
      piece.group.updateWorldMatrix(true,true);
      box.expandByObject(piece.group,true);
    }
    const total = new THREE.Box3();
    const inverse = offset.clone().negate();
    for (const box of boxes.values()) total.union(box.translate(inverse));
    // Keep fastened sets together when aligning one assembly to another.
    const groups = [];
    const remaining = new Set(selection);
    for (const id of remaining) {
      const members = DeckMechanics.connected(id,links);
      const box = new THREE.Box3();
      for (const member of members) {
        remaining.delete(member);
        box.union(boxes.get(member));
      }
      groups.push({members,box});
    }
    return {total,groups,anchor:selection.at(-1)};
  }

  function align(layout,axis,side) {
    const {groups,anchor} = layout;
    const edge = box => side==='center' ? (box.min[axis]+box.max[axis])/2 : box[side][axis];
    const reference = edge(groups.find(g=>g.members.has(anchor)).box);
    const shifts = new Map();
    for (const {members,box} of groups) {
      const delta = clean(reference-edge(box));
      if (delta) for (const id of members) shifts.set(id,delta);
    }
    return shifts;
  }

  return {rotate,bounds,align};
})();
