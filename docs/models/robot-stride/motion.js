// STRIDE · angles in the YZ plane from vertically down toward the rear.
// The two diagonals share 20% of each cycle on the ground during handover.
function strideAngles(end, phase, scale) {
  const upper = 45.2, lower = 40;
  const stance = phase < .6;
  const u = stance ? phase/.6 : (phase-.6)/.4;
  const travel = stance ? 2*u-1 : Math.cos(Math.PI*u);
  const y = end*7 + scale*8*travel;
  const down = 74 - (stance ? 0 : scale*7*Math.sin(Math.PI*u)**2);
  const bend = end*Math.acos((y*y+down*down-upper*upper-lower*lower)/(2*upper*lower));
  const hip = Math.atan2(y,down) + Math.atan2(lower*Math.sin(bend),upper+lower*Math.cos(bend));
  return [hip,hip-bend];
}

function strideMotion(model) {
  const byName = new Map(model.group.children.map(node=>[node.name,node]));
  const axis = new THREE.Vector3(1,0,0);
  const legs = [];
  for (const end of [-1,1]) for (const side of [-1,1]) {
    const prefix = (end < 0 ? 'front-' : 'rear-') + (side < 0 ? 'left-' : 'right-');
    const hip = byName.get(prefix+'hip-horn').position.clone();
    const knee = byName.get(prefix+'knee-horn').position.clone();
    const [a,b] = strideAngles(end,0,0);
    function segment(names, pivot) {
      const parts = names.map(name=>{
        const node = byName.get(prefix+name);
        return {node,home:node.position.clone(),orientation:node.quaternion.clone()};
      });
      return (angle,origin) => {
        for (const {node,home,orientation} of parts) {
          node.position.copy(home).sub(pivot).applyAxisAngle(axis,angle).add(origin);
          node.quaternion.copy(orientation);
          node.rotateOnWorldAxis(axis,angle);
        }
      };
    }
    const upper = segment(['hip-horn','link','knee'],hip);
    const lower = segment(['knee-horn','lever'],knee);
    legs.push((phase,scale)=>{
      const [thigh,shin] = strideAngles(end,(phase+(end===side ? 0 : .5))%1,scale);
      upper(thigh-a,hip);
      lower(shin-b,knee.clone().sub(hip).applyAxisAngle(axis,thigh-a).add(hip));
    });
  }
  return (phase,scale) => legs.forEach(move=>move(phase,scale));
}
