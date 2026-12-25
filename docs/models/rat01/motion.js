'use strict';

// Animate the preview's local transforms only. Editor and downloads use the
// fully seated assembly. The four screw covers stay attached to the walls.
function ratPreviewMotion(model, file) {
  const mini = (file.sourceId || file.json.id) === 'rat01-mini';
  const packed = (file.sourceId || file.json.id) === 'rat01-pack';
  const roof = [], screws = [];
  file.layers.forEach(({instance},i) => {
    const id = instance.owner || instance.id;
    const node = model.group.children[i];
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

// Both inspection modes use the original installed transforms at zero travel.
function ratDrivePreview(file, model, assemble, fit, walls=false) {
  const mini = (file.sourceId || file.json.id) === 'rat01-mini';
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
  const pieces = [];
  file.layers.forEach(({instance},i) => {
    const travel = walls ? ratWallTravel(instance) :
      Object.hasOwn(offsets,instance.id) && [offsets[instance.id],0];
    if (!travel) return;
    const group = model.group.children[i].clone();
    const meshes = [], edges = [];
    group.traverse(o => {
      if (o.isMesh) meshes.push(o);
      if (o.isLineSegments) edges.push(o);
    });
    pieces.push({group,meshes,edges,travel,x:group.position.x,y:group.position.y});
  });
  const preview = assemble(pieces);
  preview.initial = walls ? {angle:-1.05,elevation:.63,zoom:1.10} : mini ? {angle:-1.10,elevation:.32,zoom:1.17} :
    {angle:-1.84,elevation:.27,zoom:1.30};
  preview.separate = amount => {
    for (const {group,x,y,travel} of pieces) {
      group.position.x = x + travel[0]*amount;
      group.position.y = y + travel[1]*amount;
    }
    fit(preview);
  };
  return preview;
}
