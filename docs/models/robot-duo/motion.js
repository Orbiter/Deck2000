// Two parallel links per stage keep both carriers parallel to the hip frame.
// Positive roll about Y shifts the hips toward the right support foot.
function duoGait(phase, scale, correction) {
  const t = 2*(phase-Math.floor(phase));
  const stance = t<1 ? 1 : -1;
  const u = t%1;
  const v = Math.max(0,Math.min(1,2*u-.5));
  const roll = stance*scale*Math.PI/24*Math.sin(Math.PI*Math.min(.5,2*u,2-2*u))+correction*Math.PI/180;
  const stride = stance*scale*5*(2*v*v*(3-2*v)-1);
  const lift = scale*6*Math.sin(Math.PI*v)**2;
  function leg(side) {
    const y = side*stride;
    const down = 92-side*23.5*Math.tan(roll)-(side===stance ? 0 : lift/Math.cos(roll));
    const direction = Math.atan2(y,down);
    const bend = Math.acos(Math.hypot(y,down)/104);
    return {y,down,upper:direction-bend,lower:direction+bend};
  }
  return {roll,left:leg(-1),right:leg(1)};
}

function duoMotion(model) {
  const X = new THREE.Vector3(1,0,0), Y = new THREE.Vector3(0,1,0);
  const rest = Math.acos(46/52);
  const parts = model.group.children.map(node=>({
    node,home:node.position.clone(),orientation:node.quaternion.clone()
  }));
  return (phase,scale,correction=0) => {
    const pose = duoGait(phase,scale,correction);
    // Rotate around the ankle midpoint. The viewer follows the pelvis in Y.
    const roll = model.group.quaternion.clone().setFromAxisAngle(Y,pose.roll);
    for (const {node,home,orientation} of parts) {
      const p = node.position.copy(home);
      node.quaternion.copy(orientation);
      if (!scale && !correction) continue;
      const [side,stage,type] = node.name.split('-');
      const leg = pose[side];
      if (leg) {
        const dy = 52*(Math.sin(leg.upper)+Math.sin(rest));
        const dz = 46-52*Math.cos(leg.upper);
        const foot = stage==='foot' || (stage==='roll' && type==='horn');
        if (stage==='upper' || stage==='lower') {
          const upper = stage==='upper';
          if (type!=='motor') {
            const pivot = new THREE.Vector3(0,(side==='left' ? 12 : -12)*(type==='rod' ? -1 : 1)
              -(upper ? 0 : 52*Math.sin(rest)),upper ? 164 : 94);
            const delta = leg[stage]+(upper ? rest : -rest);
            p.sub(pivot).applyAxisAngle(X,delta).add(pivot);
            node.rotateOnWorldAxis(X,delta);
          }
          if (!upper) { p.y+=dy; p.z+=dz; }
        } else if (['knee','top','base'].includes(stage)) {
          p.y+=dy; p.z+=dz;
        } else if (stage!=='hip') {
          p.y+=leg.y;
          p.z+=92-leg.down;
          if (foot) p.z+=21-home.z;
        }
        if (foot) {
          p.z-=21;
          p.applyQuaternion(roll);
          p.z+=home.z;
          continue;
        }
      }
      p.z-=21;
      p.applyQuaternion(roll);
      p.z+=21;
      node.quaternion.premultiply(roll);
    }
  };
}
