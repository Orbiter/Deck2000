'use strict';

// Animate the preview's local transforms only. Editor and downloads use the
// fully seated assembly. The four screw covers stay attached to the walls.
function ratPreviewMotion(model) {
  const mini = model.sourceId === 'rat01-mini';
  const packed = model.sourceId === 'rat01-pack';
  const roof = [], screws = [];
  model.bodies.forEach(({owner:id,piece:{group:node}}) => {
    const part = {node, home:node.position.clone()};
    if (id.endsWith('-lock')) {
      screws.push({...part, orientation:node.quaternion.clone()});
    } else if (id.startsWith('shell') || id === 'lid' || id.startsWith('lid-') ||
        (packed && id.endsWith('-wheel'))) {
      roof.push(part);
    }
  });
  let phase;
  function ramp(start, end) {
    const t = Math.min(1,Math.max(0,(phase-start)/(end-start)));
    return t*t*(3-2*t);
  }
  return amount => {
    phase = amount;
    // M3 × 0.5. All rims now take six turns. The spring
    // parks the screw under its cover. Reverse the sequence to close.
    const turns = 6*ramp(0,.27);
    const travel = .5*turns + .65*ramp(.27,.34);
    for (const {node,home,orientation} of screws) {
      node.position.y = home.y + Math.sign(home.y)*travel;
      node.quaternion.copy(orientation);
      node.rotateZ(-2*Math.PI*turns);
    }
    const lift = (mini ? 86 : 124)*ramp(.34,.81), back = (mini ? 60 : 104)*ramp(.77,1);
    for (const {node,home} of roof) node.position.set(home.x,home.y+back,home.z+lift);
  };
}

// The case stays together without the roof, latches, trim or payload.
// Pull the screws along their own axes. Inserts remain in their carriers.
function ratWallTravel({id,part,helper,position:[x,y]}) {
  const end = Math.sign(y), side = Math.sign(x);
  if (id === 'base' || id === 'floor') return [0,0];
  if (/^(left|right)-wall$/.test(id)) return [side*25,0];
  if (/^(left|right)-wall-rail$/.test(id)) return [side*43,0];
  if (/^(left|right)-rail-/.test(id)) return [side*(id.endsWith('-bolt') ? 12 : 43),0];
  if (/^(left|right)-wall-(rim|nose|tail)-/.test(id))
    return [id.endsWith('-bolt') ? side*(id.endsWith('-60-bolt') ? 62 : 43) : 0,0];
  if (/^(front|rear)(-extension|-inlay|-(left|right))?$/.test(id)) return [0,end*24];
  if (!/^(front|rear)-(left|right)-/.test(id)) return;
  if (id.endsWith('-mount')) return [side*20,0];
  if (id.includes('-foot-') && /-foot-(0|20)(-bolt)?$/.test(id))
    return [id.endsWith('-bolt') ? side*37 : 0,0];
  if (part && (id.endsWith('-post') || id.endsWith('-tie'))) return [0,0];
  if (id.includes('-cap-') || id.endsWith('-lock') || id.includes('-face-')) return;
  if (helper?.startsWith('insert_m3_')) return [0,0];
  if (helper?.startsWith('screw_m3_')) return [0,end*41];
}

// Describe a subset of the installed assembly. The common scene applies
// these offsets to its existing parts and restores their visibility on exit.
function ratInspection(model,walls) {
  const mini = model.sourceId === 'rat01-mini';
  const offsets = mini ? {
    'front-right-motor':0, 'front-right-mount':15,
    'front-right-foot-0':3, 'front-right-foot-20':3,
    'front-right-foot-0-bolt':28, 'front-right-foot-20-bolt':28,
    'front-right-face-0':28, 'front-right-face-2':28
  } : {
    'right-motor':0, 'right-saddle':30, 'right-wall':57,
    'right-gear-lower-nut':-23, 'right-gear-upper-nut':-23,
    'right-gear-lower-bolt':126, 'right-gear-upper-bolt':126
  };
  const travel = model.bodies.map(({instance})=>{
    if (walls) return ratWallTravel(instance);
    if (Object.hasOwn(offsets,instance.id)) return [offsets[instance.id],0];
  });
  const initial = walls ? {angle:-1.05,elevation:.63,zoom:1.10} : mini ? {angle:-1.10,elevation:.32,zoom:1.17} :
    {angle:-1.84,elevation:.27,zoom:1.30};
  if (travel.some(delta=>delta && (delta[0] || delta[1]))) return {initial,travel};
}
