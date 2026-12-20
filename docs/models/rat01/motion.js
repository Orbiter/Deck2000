'use strict';

// Animate the preview's local transforms only. Editor and downloads use the
// fully seated assembly. The four screw covers stay attached to the walls.
function ratPreviewMotion(model, file) {
  const mini = file.motion === 'explode';
  const packed = file.json.id === 'rat01-pack';
  const lab = file.json.id === 'rat01-deck';
  const boards = ['controller','breadboard','imu'];
  const roof = [], screws = [], wheels = [];
  file.layers.forEach(({instance},i) => {
    const id = instance.owner || instance.id;
    const node = model.group.children[i];
    const part = {node, home:node.position.clone()};
    if (id.endsWith('-lock')) {
      screws.push({...part, orientation:node.quaternion.clone()});
    } else if (mini && (id.endsWith('-rim') || id.endsWith('-tire'))) {
      wheels.push(part);
    } else if (id.startsWith('shell') || id === 'lid' || id.startsWith('lid-') ||
        id.startsWith('deck-') || (packed && id.endsWith('-wheel')) ||
        (lab && boards.includes(id))) {
      roof.push(part);
    }
  });
  const center = model.group.position.clone(), size = model.extent.clone();
  let open = false, phase = 0, frame;
  function ramp(start, end) {
    const t = Math.min(1,Math.max(0,(phase-start)/(end-start)));
    return t*t*(3-2*t);
  }
  function pose() {
    // M3 × 0.5. Five turns clear the insert, then the return spring
    // parks the screw under its cover. Reverse the sequence to close.
    const turns = 5*ramp(0,.27);
    const travel = .5*turns + 1.15*ramp(.27,.34);
    for (const {node,home,orientation} of screws) {
      node.position.y = home.y + Math.sign(home.y)*travel;
      node.quaternion.copy(orientation);
      node.rotateZ(-2*Math.PI*turns);
    }
    const lift = (mini ? 86 : 124)*ramp(.34,.81), back = (mini ? 60 : 104)*ramp(.77,1);
    const spread = mini ? 26*ramp(.08,.58) : 0;
    for (const {node,home} of wheels) node.position.x = home.x + Math.sign(home.x)*spread;
    for (const {node,home} of roof) node.position.set(home.x,home.y+back,home.z+lift);
    model.group.position.set(center.x,center.y-back/2,center.z-(lift)/2);
    model.extent.set(size.x+2*spread,size.y+back,size.z+lift);
  }
  return (button, redraw, restore = false) => {
    cancelAnimationFrame(frame);
    open = restore ? button.getAttribute('aria-pressed') === 'true' : !open;
    button.setAttribute('aria-pressed',open);
    button.textContent = mini ? (open ? 'Assemble' : 'Explode') : (open ? 'Close lid' : 'Open lid');
    const target = Number(open), from = phase, start = performance.now();
    const duration = restore || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1550;
    function animate(now) {
      const dt = duration ? Math.max(0,now-start)/duration : 1;
      phase = open ? Math.min(1,from+dt) : Math.max(0,from-dt);
      pose();
      redraw();
      if (phase !== target) frame = requestAnimationFrame(animate);
    }
    animate(start);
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
  if (/^(front|rear)(-extension|-(left|right))?$/.test(id)) return [0,end*24];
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
  const mini = file.motion === 'explode';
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
