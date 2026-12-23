// The two discs are submeshes in the servo's frame. The yoke and its
// screws are separate instances in the assembly frame.
function feetechJointMotion(model) {
  const pivot = new THREE.Vector3(0,0,40);
  const axis = new THREE.Vector3(0,1,0);
  const moving = [];
  function track(node,center,direction) {
    moving.push({node,center,direction,home:node.position.clone(),orientation:node.quaternion.clone()});
  }
  for (const node of model.group.children) {
    if (node.name === 'yoke' || /^(drive|idler)-/.test(node.name)) track(node,pivot,axis);
  }
  const servo = model.group.getObjectByName('servo');
  for (const name of ['drive_disc','idler_disc']) {
    track(servo.getObjectByName(name),new THREE.Vector3(12.5,0,0),new THREE.Vector3(0,0,1));
  }
  return phase => {
    const angle = 55*Math.PI/180*Math.sin(2*Math.PI*phase);
    for (const {node,center,direction,home,orientation} of moving) {
      node.position.copy(home);
      node.quaternion.copy(orientation);
      if (!angle) continue;
      node.position.sub(center).applyAxisAngle(direction,angle).add(center);
      node.rotateOnWorldAxis(direction,angle);
    }
  };
}
