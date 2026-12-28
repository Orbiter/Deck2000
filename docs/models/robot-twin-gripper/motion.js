// The saved pose is 16° open per side. Close to 2° and open to 30°,
// keeping the fingers just clear of each other at the end of the stroke.
const twinGripDegrees = 14;
function twinGripperMotion(model) {
  const axis = new THREE.Vector3(0,0,1);
  const moving = [];
  function track(node,pivot,sign) {
    moving.push({node,pivot,sign,home:node.position.clone(),orientation:node.quaternion.clone()});
  }
  for (const [side,sign] of [['a',-1],['b',1]]) {
    const horn = model.group.getObjectByName('horn-'+side);
    const pivot = horn.position.clone();
    track(horn,pivot,sign);
    track(model.group.getObjectByName('claw-'+side),pivot,sign);
    // The spline is inside the centered SG90 OBJ. Express the horn axis
    // in that mesh's parent frame, leaving the housing and leads fixed.
    const shaft = model.group.getObjectByName('servo-'+side).getObjectByName('output');
    track(shaft,shaft.parent.worldToLocal(horn.getWorldPosition(new THREE.Vector3())),sign);
  }
  return phase => {
    const angle = twinGripDegrees*Math.PI/180*Math.sin(2*Math.PI*phase);
    for (const {node,pivot,sign,home,orientation} of moving) {
      node.position.copy(home);
      node.quaternion.copy(orientation);
      if (!angle) continue;
      node.position.sub(pivot).applyAxisAngle(axis,sign*angle).add(pivot);
      node.rotateOnWorldAxis(axis,sign*angle);
    }
  };
}
