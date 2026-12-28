// Deck2000 v1. Pass a fresh, unparented OBJ or STL object for each instance.
// The part browser uses the same local origin without an assembly placement.
function preparePart(mesh, instance) {
  const box = new THREE.Box3().setFromObject(mesh);
  if (box.isEmpty()) throw Error('No geometry found');
  mesh.position.sub(box.getCenter(new THREE.Vector3()));
  const group = new THREE.Group();
  group.add(mesh);
  if (instance) placeInstance(group, instance);
  return {group, size:box.getSize(new THREE.Vector3())};
}

// Shared by the live viewer and the static grid camera data. Rotate only
// the preview, never the source axes used for dimensions and placement.
function partPreviewPose(group,size,preview) {
  const tolerance = .005;
  if (preview.previewRotation) {
    placeInstance(group,{id:'preview', rotation:preview.previewRotation, position:[0,0,0]});
  } else if (size.z > Math.min(size.x,size.y) + tolerance) {
    if (size.x + tolerance < size.y) group.rotation.y = Math.PI/2;
    else group.rotation.x = -Math.PI/2;
  }
  const extent = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
  const longY = extent.y + tolerance >= extent.x;
  const initial = preview.initial || {angle:longY ? -.59 : -Math.PI/2-.59, elevation:.59, zoom:1};
  return {extent,initial};
}

function componentPreviewPose(fastener) {
  return {angle:-1.2,elevation:1.05,zoom:fastener ? 1.28 : 1.12};
}

function placeInstance(group, instance) {
  group.name = instance.id;
  group.position.fromArray(instance.position);
  // Fixed axes X, Y, Z give Rz * Ry * Rx for column vectors.
  const [x, y, z] = instance.rotation.map(degrees => (degrees % 360) * Math.PI / 180);
  group.rotation.set(x, y, z, 'ZYX');
}

// Plate and frame meshes share XY axes. The small frame is landscape.
// The lip height is measured from the back face, independent of orientation.
const shortInlays = ['plate_inlay_065_99_03','plate_inlay_grid_065_099_03',
  'plate_inlay_dual_065_099_08','plate_inlay_sonar_065_099_08'];
const frameInlays = {
  'frame-c_holes-a_080_120_10':{ledge:2.998,plates:shortInlays},
  'frame-r_inlay_080_120_05':{ledge:2,plates:shortInlays},
  'frame-c_holes-a_080_150_10':{ledge:2.998,plates:['plate_inlay_065_129_03','plate_inlay_slots_065_129_03','plate_inlay_pcb_065_129_03','plate_inlay_triple_065_129_08']},
  'frame-c_holes-a_120_150_10':{ledge:2.998,plates:['plate_inlay_105_135_03','plate_inlay_six_105_135_08']}
};

// Preview translations only. Spread the installed centers, then separate
// nested pieces such as an inlay inside a frame or a stack of display layers.
function explodedOffsets(model,file) {
  const size = model.extent;
  const span = Math.max(size.x,size.y,size.z);
  const gap = Math.min(14,span*.065);
  const scale = new THREE.Vector3(.72,.72,Math.min(3,Math.max(1,span*.55/size.z)));
  model.group.updateMatrixWorld();
  const center = new THREE.Box3().setFromObject(model.group).getCenter(new THREE.Vector3());
  const parts = file.layers.map(({instance},i) => {
    const group = model.group.children[i];
    const box = new THREE.Box3().setFromObject(group);
    const dims = box.getSize(new THREE.Vector3());
    const offset = box.getCenter(new THREE.Vector3()).sub(center).multiply(scale);
    // Keep the display above its recessed mounting tray.
    if (instance.id === 'monitor' && instance.helper?.startsWith('display_hdmi_'))
      offset.z += span*.23;
    if ((file.sourceId || file.json.id).startsWith('matrix-')) {
      if (instance.id === 'guard') offset.z += span*.23;
      if (instance.id === 'matrix') offset.z -= span*.12;
    }
    if (file.cover?.rat && /^(lid|shell)(-|$)/.test(instance.id)) offset.z += span*.22;
    return {instance,group,box,offset,area:dims.x*dims.y+dims.x*dims.z+dims.y*dims.z};
  });
  const byId = new Map(parts.map(p=>[p.instance.id,p]));
  const placed = [];
  function place(piece,clearance) {
    const {box,offset} = piece;
    box.translate(offset).expandByScalar(clearance/2);
    // Find the shortest axis-aligned slide out of every overlapping box.
    // Each face encountered extends the slide, so this also handles stacks.
    if (placed.some(other=>box.intersectsBox(other))) {
      let best = Infinity, axis;
      for (const key of ['z','x','y']) {
        for (const sign of [1,-1]) {
          const trial = box.clone();
          let travel = 0;
          for (let other; (other = placed.find(b=>trial.intersectsBox(b)));) {
            const step = sign > 0 ? other.max[key]-trial.min[key]+.01 : other.min[key]-trial.max[key]-.01;
            trial.min[key] += step;
            trial.max[key] += step;
            travel += step;
            if (Math.abs(travel) >= Math.abs(best)) break;
          }
          if (Math.abs(travel) < Math.abs(best)) {
            best = travel;
            axis = key;
          }
        }
      }
      offset[axis] += best;
      box.min[axis] += best;
      box.max[axis] += best;
    }
    placed.push(box);
  }
  // Place large panels first. Resolved screws pull out of their clearance
  // holes and inserts out of their seats along the joint's local Z axis.
  const bodies = parts.filter(p=>!p.instance.owner).sort((a,b)=>b.area-a.area);
  for (const body of bodies) place(body,body.area > gap*gap*4 ? gap : gap*.45);
  for (const joint of file.json.mechanics?.joints || []) {
    for (const role of ['insert','screw']) {
      const piece = byId.get(joint.id+'/'+role);
      if (!piece) continue;
      const screw = role === 'screw';
      const parent = byId.get((screw ? joint.through : joint.seat).instance);
      const axis = new THREE.Vector3(0,0,1).applyQuaternion(piece.group.quaternion);
      piece.offset.copy(parent.offset).addScaledVector(axis,-(screw ? gap+12 : 7));
      place(piece,gap*.3);
    }
  }
  return parts.map(p=>p.offset);
}

// All renderers, pickers and framing tools must skip hidden subassemblies.
function assemblyVisible(node) {
  for (; node; node=node.parent) if (!node.visible) return false;
  return true;
}

// Testing the triangle depth works in both renderers
// and lets the user reach parts through holes in the front mesh.
function pickAssembly(view,x,y) {
  const T=THREE;
  let hit, componentId, depth = Infinity, through = false;
  const bounds = new T.Box3();
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  view.model.group.updateMatrixWorld();
  for (const mesh of view.model.meshes) {
    if (!assemblyVisible(mesh)) continue;
    // Prefer a solid part behind a faded cover. If every hit is faded,
    // keep the nearest one selectable, including in the all-parts view.
    const faded = !!mesh.userData.faded;
    if (hit && !through && faded) continue;
    const matrix = view.projection.clone().multiply(mesh.matrixWorld);
    // Zoom at the pointer also picks on every wheel event. Skip whole
    // components outside the pointer before testing individual triangles.
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
    if (x < bounds.min.x || x > bounds.max.x || y < bounds.min.y || y > bounds.max.y) continue;
    const points = mesh.geometry.attributes.position;
    for (let i=0; i<points.count; i+=3) {
      a.fromBufferAttribute(points,i).applyMatrix4(matrix);
      b.fromBufferAttribute(points,i+1).applyMatrix4(matrix).sub(a);
      c.fromBufferAttribute(points,i+2).applyMatrix4(matrix).sub(a);
      const det = b.x*c.y - c.x*b.y;
      if (Math.abs(det)<1e-12) continue;
      const u = ((x-a.x)*c.y - (y-a.y)*c.x)/det;
      const v = ((y-a.y)*b.x - (x-a.x)*b.y)/det;
      if (u<0 || v<0 || u+v>1) continue;
      const z = a.z + u*b.z + v*c.z;
      if (z < -1 || z > 1) continue;
      if ((through && !faded) || z < depth || (z === depth && mesh.userData.instanceId === view.session?.selected?.name)) {
        through = faded;
        depth = z;
        hit = mesh.userData.instanceId;
        componentId = mesh.userData.componentId;
      }
    }
  }
  return hit && {id:hit,depth,componentId};
}
