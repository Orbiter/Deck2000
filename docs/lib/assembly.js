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

function placeInstance(group, instance) {
  group.name = instance.id;
  group.position.fromArray(instance.position);
  // Fixed axes X, Y, Z give Rz * Ry * Rx for column vectors.
  const [x, y, z] = instance.rotation.map(degrees => (degrees % 360) * Math.PI / 180);
  group.rotation.set(x, y, z, 'ZYX');
}
