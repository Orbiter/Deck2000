'use strict';

// Design datums in millimeters, relative to the same centered pivot as the OBJ.
// Rail stations describe contact surfaces, not a guarantee of drilled holes.
const DeckMounts = (() => {
  const vector = (...xyz) => new THREE.Vector3(...xyz);
  const unit = (axis, sign = 1) => vector().setComponent(axis,sign);
  const signs = [-1,1];
  const tolerance = 0.001;
  const parallel = (a,b) => Math.abs(a.dot(b)) > .999999;
  const opposite = (a,b) => a.dot(b) < -.999999;
  const vertical = v => Math.abs(v.z) > .999999;
  const same = (a,b) => a.distanceTo(b) < tolerance;
  const clean = n => Number(n.toFixed(6));
  const axisName = v => ['X','Y','Z'].map((a,i) =>
    Math.abs(v.getComponent(i)) > .999999 ? (v.getComponent(i)>0 ? '+' : '−') + a : '').join('');
  const key = v => v.toArray().map(clean).join(',');

  const adapterBore = (profile,onMount)=>profile==='pass-m3' || (onMount && profile==='pass-m3-4mm');

  function describe(item,library,placement,showInsertSeats,boardSeats) {
    const group = new THREE.Group();
    placeInstance(group,item);
    const rotate = v => v.clone().applyQuaternion(group.quaternion);
    const world = v => rotate(v).add(group.position);
    const part = item.part || item.helper;
    const [a,b,c] = part.split('_').filter(n => /^\d+$/.test(n)).map(Number);
    const body = {item, center:group.position, points:[], axes:[0,1,2].map(i => rotate(unit(i)))};
    // A cut-down panel or frame can lose its feet, corners and hole pattern.
    // Only the original blank has the layout described by its filename.
    if (item.variant) return body;
    function add(kind,label,local,normal) {
      const point = {kind,label,body,position:world(local),normal:rotate(normal)};
      body.points.push(point);
      return point;
    }
    function rail(axis, size) {
      const length = size[axis];
      body.rail = body.axes[axis];
      body.size = size;
      for (const sign of signs) {
        const direction = unit(axis,sign);
        const thread = placement?.endThread ? ' · ' + placement.endThread + ' × ' + placement.threadDepth + ' mm deep' : '';
        add('end',(sign < 0 ? 'End A' : 'End B') + thread,direction.clone().multiplyScalar(length/2),direction);
      }
      for (let d=5;d<length;d+=10) {
        for (const face of [0,1,2].filter(i => i !== axis)) {
          for (const sign of signs) {
            const normal = unit(face,sign);
            const pos = unit(axis,d-length/2).setComponent(face,sign*size[face]/2);
            const point = add('rail',d + ' mm · ' + (axisName(rotate(normal)) || axisName(normal)),pos,normal);
            point.outer = d === 5 || d === length-5;
          }
        }
      }
    }
    // A single print can carry multiple devices on different faces.
    // The seat is at the top of the standoffs, not on the printed surface.
    for (const board of boardSeats || []) {
      const pose = new THREE.Group();
      placeInstance(pose,{position:board.mountSeat,rotation:board.mountRotation});
      const normal = unit(2).applyQuaternion(pose.quaternion);
      if (board.kind === 'horn') {
        const socket = add('socket',board.mountLabel,pose.position,normal.negate());
        socket.drive = board.driver;
        socket.slotAxis = board.slotAxis;
        continue;
      }
      const seat = add('mountSeat',board.mountLabel,pose.position,normal);
      seat.seatY = rotate(unit(1).applyQuaternion(pose.quaternion));
      seat.site = board.mountSite;
      const origin = vector(...board.seat);
      const holes = board.kind === 'motor' ? board.faceHoles || signs.map(sign => [0,sign*board.pitch/2]) : board.holes || [];
      holes.forEach(([x,y],i) => {
        const offset = vector(x,y,origin.z).sub(origin).applyQuaternion(pose.quaternion);
        const label = board.mountLabel+' · '+(i+1);
        add('mountReference',label,offset.add(pose.position),normal);
        if (part === 'plate_inlay_pcb_065_129_03')
          add('postHole',label,vector(offset.x,offset.y,c/2),normal);
      });
    }
    const hardware = item.helper && library?.hardware[part];
    const onMount = !!placement?.mount && item.part === placement.mount;
    const tilt = onMount && placement.mountTilt ? placement.mountTilt * Math.PI / 180 : 0;
    const seatNormal = unit(2,onMount ? 1 : -1).applyAxisAngle(unit(0),tilt);
    if (tilt) body.seatY = rotate(unit(1).applyAxisAngle(unit(0),tilt));
    const seats = onMount ? placement.mountSeats || [placement.mountSeat] : [placement?.seat];
    if ((placement?.mount || placement?.mounts) && placement.kind !== 'horn') {
      if (!onMount) body.mounts = placement.mounts || [placement];
      const label = placement.kind === 'motor' ? (placement.pitch ? 'Motor seat · ' + placement.pitch + ' mm pitch' : 'Servo seat') :
        {pcb:'PCB seat', disc:'Magnet seat', switch:'Rocker switch seat', panelSocket:'Panel socket seat',
          monitor:'Display tray seat', matrix:'Matrix carrier', servoJoint:'U-bracket mounting face',
          pack:'Battery bed', bearing:'Bearing shoulder'}[placement.kind];
      seats.forEach((seat,i) => add(onMount ? 'mountSeat' : 'deviceSeat',
        seats.length > 1 ? label+' · '+(i+1) : label,vector(...seat),seatNormal));
    }
    const edgeConnector = part === 'connector_edge_050_030_013';
    const cradle = part === 'mount_feetech_cradle_050_044_020';
    if (cradle || onMount || part.startsWith('connector_hex-') || edgeConnector || part === 'plate_inlay_grid_065_099_03') {
      for (const group of library?.parts[part] || []) {
        if (edgeConnector ? group.profile !== 'pass-m3-2mm' : !adapterBore(group.profile,onMount)) continue;
        const direction = vector(...group.inward);
        for (const [id,entry] of Object.entries(group.ports)) {
          const exit = vector(...entry).addScaledVector(direction,library.profiles[group.profile].depth);
          add('adapterHole',id,exit,direction).depth = library.profiles[group.profile].depth;
        }
      }
    }
    // The slot endpoints locate accessories, without declaring threads in a slot.
    if (edgeConnector) {
      for (const [x,y] of [[20,-10],[20,0],[20,10],[40,0]]) {
        for (const span of [36,40]) {
          const position = vector(x-23+(40-span)/2,y,-6.5);
          add('shelf'+span,span+' mm · '+y,position,unit(2,-1));
        }
      }
    }
    const bridge = part === 'handle_bridge_020_084_032';
    if (bridge || part === 'mount_ssd1306_044_034_020' || part === 'plate_blank_044_034_008') {
      for (const sign of signs) {
        const pos = bridge ? vector(0,20*sign,-16) : vector(18*sign,0,-c/2);
        add(bridge ? 'base40' : 'base36',sign<0?'Base A':'Base B',pos,unit(2,-1));
      }
    }
    if (placement?.kind === 'guard') {
      add('guard','Inside face',vector(0,0,-1.5),unit(2,-1)).matrix = placement.matrix;
    } else if (placement?.guard && !onMount) {
      add('guardSeat','Clear front guard',vector(...placement.guardSeat),unit(2));
    } else if (placement?.kind === 'profile') {
      body.profile = placement;
      rail(0,[placement.length,10,10]);
    } else if (placement?.kind === 'servoJoint') {
      if (!onMount) {
        const pivot = add(placement.moving ? 'socket' : 'shaft','Joint axis',
          vector(...placement.pivot),unit(1));
        pivot.drive = placement.drive;
        pivot.swivel = true;
      }
    } else if (placement?.kind === 'motor') {
      const z = seats[0][2];
      const outward = unit(2,onMount ? 1 : -1);
      const bore = !onMount && placement.thread ? placement.thread + ' thread ' : 'Through hole ';
      const holes = placement.faceHoles || signs.map(sign=>[0,sign*placement.pitch/2]);
      for (const [x,y,height] of seats) holes.forEach(([dx,dy],i)=>{
        add('motorReference',bore + String.fromCharCode(65+i),vector(x+dx,y+dy,height),outward);
      });
      if (!onMount && placement.oppositeSeat) {
        add('deviceSeat', 'Opposite gearbox face',vector(...placement.oppositeSeat),unit(2,1));
      }
      if (!onMount) placement.shaftEnds.forEach((tip,i) => {
        const side = Math.sign(tip[2]-z);
        add('shaft','Output shaft ' + (i ? 'B' : 'A'),vector(...tip),unit(2,side)).drive = placement.drive;
      });
      if (!onMount && placement.counterAxis) {
        // The passive pivot cannot mate with a splined horn.
        add('motorReference','Countershaft tip',vector(...placement.counterAxis),unit(2,-1));
        placement.discFaces.forEach((face,i) => {
          add('motorReference',i ? 'Idler disc face' : 'Drive disc face',vector(...face),unit(2,i ? -1 : 1));
        });
      }
    } else if (onMount && placement.kind === 'horn') {
      const [x,y,z] = placement.mountSeat;
      for (const sign of placement.reversible ? signs : [1]) {
        const socket = add('socket','Horn seat',vector(x,y,z*sign),unit(2,-sign));
        socket.drive = placement.driver;
        socket.slotAxis = placement.slotAxis;
      }
    } else if (placement?.kind === 'wheel' || placement?.kind === 'horn') {
      const horn = placement.kind === 'horn';
      const socket = add('socket',horn ? 'Horn hub' : 'Wheel hub',vector(...placement.socket),unit(2,-1));
      socket.drive = placement.drive;
      socket.swivel = horn;
      if (horn) add('shaft','Horn face',vector(...placement.face),unit(2)).drive = item.helper;
    } else if (placement?.kind === 'pcb') {
      if (onMount && placement.adapter) {
        add('socket','Horn seat',vector(...placement.socket),vector(...placement.socketNormal)).drive = placement.adapter;
      }
      const [dx,dy,z] = onMount ? placement.mountSeat : [0,0,placement.bottom];
      placement.holes.forEach(([x,y],i) => {
        const label = 'Hole ' + (i+1) + ' · ' + (onMount ? '' : 'Ø' + placement.diameter + ' mm · ') + placement.fastener;
        add(onMount ? 'mountReference' : 'pcb', label,
          vector(x+dx,y*Math.cos(tilt)+dy,z+y*Math.sin(tilt)),seatNormal);
      });
      if (onMount) (placement.mountBolts || []).forEach(({name,position},i) => {
        add('mountReference',name + ' ' + (i+1),vector(...position),unit(2));
      });
      if (!onMount && placement.opticalCenter)
        add('opticalReference','Optical axis · local +Z',vector(...placement.opticalCenter),unit(2));
      for (const {name,x,y} of onMount ? [] : placement.pins || []) {
        add('pcb','Pin ' + name + ' · Ø' + placement.pinHoleDiameter + ' mm',
          vector(x,y,placement.bottom),unit(2,-1));
      }
    } else if (placement?.kind === 'plate') {
      placement.holes.forEach(([x,y],i) => {
        for (const sign of signs) {
          add('bracket','Hole ' + (i+1) + ' · ' + axisName(unit(2,sign)),
            vector(x,y,sign*placement.thickness/2),unit(2,sign));
        }
      });
    } else if (hardware) {
      if (hardware.kind === 'screw') body.screw = hardware;
      const screw = hardware.kind === 'screw';
      const z = screw ? (hardware.headHeight-hardware.length)/2 : -hardware.length/2;
      add('hardware',screw ? 'Head bearing face' : 'Thread entry',vector(0,0,z),unit(2));
    } else if (part === 'mount_feetech_yoke_030_046_040') {
      // The spline tip sits 1.3 mm behind the face of the driven disc.
      const socket = add('socket','25T joint axis',vector(0,-17.35,10),unit(1));
      socket.drive = 'feetech-25t';
      socket.swivel = true;
      for (const group of library?.parts[part] || []) {
        const profile = library.profiles[group.profile];
        for (const [id,entry] of Object.entries(group.ports)) {
          const inward = vector(...group.inward);
          if (profile.kind === 'insertSeat') add('insertSeat',id,vector(...entry),inward.negate());
          else add('discHole',id,vector(...entry),inward).depth = profile.depth;
        }
      }
    } else if (part === 'rail_m3_060_010_010' || part === 'rail_m3_040_010_018') {
      // The raised crossbar has off-center end seats, not a centered rail axis.
      if (part === 'rail_m3_060_010_010') rail(0,[a,b,c]);
      if (showInsertSeats || part === 'rail_m3_040_010_018') {
        for (const group of library?.parts[part] || [])
          for (const [id,entry] of Object.entries(group.ports))
            add('insertSeat',id,vector(...entry),vector(...group.inward).negate());
      }
    } else if (part.startsWith('strut_')) {
      // The OBJ length axis varies across the three profiles.
      if (part.includes('nut-s')) rail(1,[b,a,c]);
      else if (part.includes('holes-b')) rail(2,[b,c,a]);
      else rail(0,[a,b,c]);
      // The verified bores can be offset from the nominal rail stations.
      if (showInsertSeats) {
        for (const group of library?.parts[part] || []) {
          if (group.profile !== 'seat-m3') continue;
          for (const [id,entry] of Object.entries(group.ports))
            add('insertSeat',id,vector(...entry),vector(...group.inward).negate());
        }
      }
      // Nominal 2.5 mm panel engagement. The long and side profiles are
      // exported in different orientations, including the two side lengths.
      const groove = part.includes('nut-s') ? unit(0,a === 120 ? -1 : 1) :
        a === 200 ? unit(2) : unit(1);
      for (const sign of part.includes('nut-d') ? signs : [1]) {
        const n = groove.clone().multiplyScalar(sign);
        const pos = n.clone().multiplyScalar(2.5);
        if (c === 8) pos.z += 1;
        const seat = add('groove','Groove ' + axisName(rotate(n)),pos,n);
        seat.span = part.includes('nut-s') ? a-14 : a+5;
      }
    } else if (part === 'mount_deck9_tray_192_145_03') {
      // Only the two long edges slide into grooves, 2.5 mm at each rail.
      for (const sign of signs) {
        const edge = add('edge',sign < 0 ? 'Lower rail' : 'Upper rail',unit(1,sign*72.5),unit(1,sign));
        edge.direction = body.axes[0];
        edge.span = 192;
      }
    } else if (part === 'connector_pcb_m2p5_006_006_07') {
      add('postShoulder','Locating shoulder',unit(2,1.5),unit(2));
    } else if (Object.hasOwn(frameInlays,part)) {
      add('glueSeat','Cover plate ledge',vector(0,0,frameInlays[part].ledge-c/2),unit(2));
    } else if (part.startsWith('plate_inlay_')) {
      // A raised inlay bears on its flat back. Thin carriers can be flipped.
      for (const sign of c===3 ? signs : [-1]) {
        add('glueFace',sign < 0 ? 'Glue face A' : 'Glue face B',unit(2,sign*c/2),unit(2,sign));
      }
      for (const group of library?.parts[part] || []) {
        if (group.profile !== 'seat-m3-6p8') continue;
        for (const [id,entry] of Object.entries(group.ports))
          add('insertSeat',id,vector(...entry),vector(...group.inward).negate());
      }
      if (part==='plate_inlay_slots_065_129_03') {
        for (const x of [-14,-13,13,14]) for (const y of [-20,20])
          add('shelf40','Bridge · '+x+' mm',vector(x,y,c/2),unit(2));
      }
    } else if (part === 'plate_105_085_03') {
      for (const axis of [0,1]) for (const s of signs) {
        const normal = unit(axis,s);
        const edge = add('edge','Edge ' + axisName(normal),unit(axis,s*(axis ? a : b)/2),normal);
        edge.direction = body.axes[1-axis];
        edge.span = axis ? b : a;
      }
    } else if (part.startsWith('connector_corner_')) {
      for (const group of library?.parts[part] || []) {
        for (const [id,[x,y]] of Object.entries(group.ports)) for (const s of signs) {
          add('bracket',id + ' · ' + axisName(unit(2,s)),vector(x,y,s*c/2),unit(2,s));
        }
      }
    } else if (part.startsWith('blade_')) {
      body.blade = true;
      for (const x of signs) for (const y of signs) {
        add('blade',(y<0?'Front':'Rear') + (x<0?' · A':' · B'),vector(x*a/2,y*(b/2-5),0),unit(0,x));
      }
    } else if (part.startsWith('handle_') && !bridge) {
      const axis = a === 80 ? 0 : 2;
      const side = a === 80 ? -1 : 1;
      for (const s of signs) {
        add('grip',s<0?'Base A':'Base B',unit(axis,s*(a/2-5)).setY(side*b/2),unit(1,side));
      }
    } else if (part === 'plate_face_vent_060_150_10') {
      for (const x of signs) for (const y of signs)
        add('shelf36','36 mm instrument',vector(18*x,46*y,-2),unit(2));
      for (const x of signs) for (const y of signs) {
        add('end','Strut ' + (y<0?'A':'B') + (x<0?' · left':' · right'),
          vector(x*a/2,y*(b/2-5),0),unit(0,x));
      }
    } else if (part.startsWith('plate_face-')) {
      body.face = true;
      // Compact walls have inset floor screws.
      // Use the back of each real clearance hole instead of nominal corners.
      if (a === 40 && library?.parts[part]) {
        for (const group of library.parts[part]) {
          if (group.profile !== 'pass-m3-2mm') continue;
          const inward = vector(...group.inward);
          for (const [id,entry] of Object.entries(group.ports))
            add('panel',id,vector(...entry).addScaledVector(inward,2),inward).clearance = true;
        }
        return body;
      }
      const depth = c ? c/2 : a === 120 ? 1.8 : 1.3;
      for (const x of b === 10 ? [0] : signs) for (const y of signs) {
        add('panel',(x===0?'Center':x<0?'Left':'Right') + (y<0?' · bottom':' · top'),
          vector(x*(b/2-5),y*(a/2-5),-depth),unit(2,-1));
      }
      if (part.includes('rim-b')) {
        for (const x of signs) for (const y of signs) {
          add('handleSeat','Handle ' + (x<0?'left':'right') + (y<0?' · lower':' · upper'),
            vector(x*(b/2-5),y*(a/2-5),depth-.6),unit(2));
        }
      }
    } else if (part.startsWith('connector_corner-')) {
      const top = part.startsWith('connector_corner-t_');
      const sign = top ? 1 : -1;
      body.stack = top ? 'Socket' : 'Foot';
      body.centers = [world(vector(-6,sign*6,0))];
      // The locating feature is 12 mm from each edge. The rail is 5 mm in.
      add('corner','Corner seat',vector(-13,sign*13,-c/2),unit(2,-1));
    } else if (/^frame-[bt]_holes-[ab]_/.test(part)) {
      body.stack = part.startsWith('frame-t') ? 'Socket' : 'Foot';
      body.centers = [];
      for (const x of signs) for (const y of signs) {
        body.centers.push(world(vector(x*(a/2-12),y*(b/2-12),0)));
      }
      if (showInsertSeats) {
        for (const group of library?.parts[part] || []) {
          if (group.profile !== 'seat-m3-d4') continue;
          for (const [id,entry] of Object.entries(group.ports))
            add('insertSeat',id,vector(...entry),vector(...group.inward).negate());
        }
      }
      // Modeled feet and sockets shift the centered mesh pivot.
      for (const y of signs) for (let d=5;d<a;d+=10) {
        add('rail',(y<0?'Front':'Rear') + ' · ' + d + ' mm',
          vector(d-a/2,y*(b/2-5),-6.5),unit(2,-1));
      }
    } else if (part.startsWith('connector_pad_')) {
      body.pad = true;
      const raised = a === 50;
      if (raised) body.lip = rotate(unit(1,-1));
      add('pad','Joint center',vector(0,raised ? 1.5 : 0,raised ? 0 : c/2),unit(2));
    } else if (part.startsWith('frame-s_fan_')) {
      add('frame','Outer fan seat',vector(c/2,0,0),unit(0));
      for (const y of signs) for (const z of signs) {
        add('rail',(y<0?'Front':'Rear') + (z<0?' · lower':' · upper'),
          vector(-c/2,y*(a/2-5),z*(b/2-5)),unit(0,-1));
        // The panel and handle share the same two outer seats on the front.
        const frontGrip = y < 0 && [80,100,120].includes(a);
        const inset = frontGrip || a === 120 ? 5 : 15;
        const seat = add('panelSeat',(frontGrip ? 'Front panel / handle' : y<0?'Panel A':'Panel B') +
          (z<0?' · lower':' · upper'),vector(0,y*a/2,z*(b/2-inset)),unit(1,y));
        if (frontGrip) seat.handle = 'handle_' + String(a).padStart(3,'0') + '_25_10';
        if ((a === 40 || a === 60) && y < 0) {
          add('panelSeat','Front panel · outer ' + (z<0?'lower':'upper'),
            vector(0,-a/2,z*(b/2-5)),unit(1,-1));
        }
      }
    } else if (part.startsWith('plate_vent_')) {
      add('grille','Inner face',vector(-c/2,0,0),unit(0,-1));
    } else if (placement?.kind === 'fan') {
      const {size:[width,height,depth],patterns} = placement;
      if (width === 60 && height === 60) {
        for (const axis of [0,1]) for (const s of signs) {
          add('bay','Bay edge ' + axisName(unit(axis,s)),unit(axis,s*width/2),unit(axis,s));
        }
      }
      body.fanParts = placement.relatedParts;
      const face = body.fanParts ? 'fan' : 'fanReference';
      for (const s of signs) {
        const label = s < 0 ? 'Outlet' : 'Intake';
        add(face,label + ' face',unit(2,s*depth/2),unit(2,s));
        for (const [dx,dy] of patterns) {
          let index = 0;
          for (const x of signs) for (const y of signs) {
            add('fanReference',label + ' · ' + dx + ' × ' + dy + ' mm · Hole ' + (++index),
              vector(x*dx/2,y*dy/2,s*depth/2),unit(2,s));
          }
        }
      }
    }
    return body;
  }

  // Two consecutive 60 mm posts, 70 mm on center, bound a square opening.
  // Only expose its seats if both horizontal rails meet both post ends.
  function sideBays(bodies) {
    const posts = bodies.filter(b => b.rail && vertical(b.rail)).sort((a,b) => a.center.y-b.center.y);
    for (const [i,left] of posts.entries()) {
      const right = posts.slice(i+1).find(p => Math.abs(p.center.x-left.center.x)<tolerance &&
        Math.abs(p.center.z-left.center.z)<tolerance);
      if (!right || Math.abs(right.center.y-left.center.y-70)>tolerance ||
          [left,right].some(b => Math.max(...b.size)!==60)) continue;
      const center = left.center.clone().lerp(right.center,.5);
      const seats = signs.map(sign => {
        const normal = unit(2,sign);
        const position = center.clone().addScaledVector(normal,-30);
        const body = bodies.find(b => b.rail && parallel(b.rail,unit(1)) &&
          signs.every(s => b.points.some(p => p.kind === 'rail' && parallel(p.normal,normal) &&
            p.normal.dot(normal)>0 && same(p.position,position.clone().add(unit(1,s*35))))));
        return {kind:'baySeat',normal,position,body,label:'Bay at Y ' + clean(center.y)};
      });
      if (seats.every(s => s.body)) for (const seat of seats) seat.body.points.push(seat);
    }
  }

  // Derive splice seats from pairs of touching, coaxial rail ends.
  function joints(bodies) {
    const ends = bodies.filter(b => b.rail).flatMap(b => b.points.filter(p => p.kind === 'end'));
    const seats = [];
    for (const [i,a] of ends.entries()) for (const b of ends.slice(i+1)) {
      if (!same(a.position,b.position) || !opposite(a.normal,b.normal)) continue;
      for (const [axis,v] of a.body.axes.entries()) {
        if (parallel(v,a.normal)) continue;
        for (const s of signs) {
          const normal = v.clone().multiplyScalar(s);
          seats.push({kind:'joint',body:a.body,label:b.body.item.id + ' ' + axisName(normal),
            normal,position:a.position.clone().addScaledVector(normal,a.body.size[axis]/2)});
        }
      }
    }
    return seats;
  }

  const mates = {
    end:['end','rail'], blade:['rail'], grip:['end','rail','handleSeat','panelSeat'], corner:['rail'],
    pad:['joint'], bay:['baySeat'], fan:['frame','grille'], panel:['end','rail','panelSeat'],
    bracket:['rail'], edge:['groove'], deviceSeat:['mountSeat'], socket:['shaft'], guard:['guardSeat'],
    postShoulder:['postHole'], adapterHole:['insertSeat'], base36:['shelf36'], base40:['shelf40']
  };
  function compatible(a,b) {
    if (a.body === b.body || !opposite(a.normal,b.normal)) return false;
    if (a.kind === 'glueSeat' || b.kind === 'glueSeat') {
      const [seat,face] = a.kind === 'glueSeat' ? [a,b] : [b,a];
      return face.kind === 'glueFace' && frameInlays[seat.body.item.part].plates.includes(face.body.item.part) &&
        parallel(seat.body.axes[0],face.body.axes[0]);
    }
    // Only measured panel bores can seat on the side of a frame.
    if ((a.clearance && b.kind==='insertSeat') || (b.clearance && a.kind==='insertSeat')) {
      const seat = a.clearance ? b : a;
      return !!seat.body.stack && Math.abs(seat.normal.x)>.999999;
    }
    // A measured M3 clearance bore can also land on a tapped extrusion end.
    // These are alignment datums only, never insert seats or resolved joints.
    if ((a.kind === 'adapterHole' && b.kind === 'end') || (b.kind === 'adapterHole' && a.kind === 'end'))
      return (a.kind === 'end' ? a : b).body.profile?.endThread === 'M3';
    if (!mates[a.kind]?.includes(b.kind) && !mates[b.kind]?.includes(a.kind)) return false;
    if (a.kind === 'grip' || b.kind === 'grip') {
      const [grip,seat] = a.kind === 'grip' ? [a,b] : [b,a];
      if (seat.kind === 'panelSeat' && seat.handle !== grip.body.item.part) return false;
    }
    if (a.kind === 'fan' || b.kind === 'fan') {
      const [fan,seat] = a.kind === 'fan' ? [a,b] : [b,a];
      return Object.hasOwn(fan.body.fanParts,seat.body.item.part);
    }
    if (a.kind === 'guard' || b.kind === 'guard') {
      const [guard,seat] = a.kind === 'guard' ? [a,b] : [b,a];
      return guard.matrix === seat.body.item.helper && parallel(guard.body.axes[0],seat.body.axes[0]);
    }
    if (a.kind === 'deviceSeat' || b.kind === 'deviceSeat') {
      const [device,seat] = a.kind === 'deviceSeat' ? [a.body,b] : [b.body,a];
      const mount = seat.body;
      if (!device.mounts.some(option => option.mount === (mount.item.part || mount.item.helper) && option.mountSite === seat.site)) return false;
      if (seat.seatY) return device.axes[1].dot(seat.seatY) > .999999;
      // Either TT case face can seat on the saddle, but its axle cutout must point forward along local X.
      if (mount.item.part === 'mount_tt_saddle_036_027_007') return device.axes[0].dot(mount.axes[0]) > .999999;
      return device.axes[1].dot(mount.seatY || mount.axes[1]) > .999999;
    }
    if (a.kind === 'socket' || b.kind === 'socket') {
      const [socket,shaft] = a.kind === 'socket' ? [a,b] : [b,a];
      return !!a.drive && a.drive === b.drive &&
        (a.swivel || b.swivel || parallel(socket.body.axes[socket.slotAxis ?? 0],shaft.body.axes[0]));
    }
    if (a.kind === 'pad' && !parallel(a.body.axes[0],b.body.rail)) return false;
    if (a.kind === 'edge' || b.kind === 'edge') {
      const [edge,groove] = a.kind === 'edge' ? [a,b] : [b,a];
      return edge.span <= groove.span && parallel(edge.direction,groove.body.rail);
    }
    const corner = a.kind === 'corner' ? a : b.kind === 'corner' ? b : null;
    if (corner) {
      const rail = corner === a ? b : a;
      if (!rail.outer || !vertical(corner.normal) || !parallel(rail.body.rail,unit(1))) return false;
      if ((corner.body.stack === 'Socket') !== (rail.normal.z > 0)) return false;
    }
    if ((a.kind === 'blade' || b.kind === 'blade') && !vertical(a.normal)) return false;
    if (['grip','panel'].some(k => a.kind === k || b.kind === k) && Math.abs(a.normal.y)<.999999) return false;
    if ((a.kind === 'bay' || b.kind === 'bay') &&
        !parallel((a.kind === 'bay' ? a : b).body.axes[2],unit(0))) return false;
    return true;
  }

  function analyze(items,selected,library,references,connections = []) {
    const mounts = new Map(), boardSeats = new Map();
    for (const [driver,{placement}] of Object.entries(references || {})) {
      const options = placement?.mounts || (placement?.mount ? [placement] : []);
      // Shared mounts use the same seat coordinates for each compatible device.
      for (const option of options) {
        if (option.mountRotation) {
          if (!boardSeats.has(option.mount)) boardSeats.set(option.mount,new Map());
          boardSeats.get(option.mount).set(option.mountSite,{...placement,...option,driver});
        } else if (!mounts.has(option.mount)) mounts.set(option.mount,{...placement,...option,driver});
      }
    }
    const showInsertSeats = items.some(item => !item.variant && (item.part === 'connector_edge_050_030_013' ||
      item.part === 'plate_inlay_grid_065_099_03' ||
      (item.part?.startsWith('plate_face-') && library?.parts[item.part]?.some(group => group.profile==='pass-m3-2mm')) ||
      ((mounts.has(item.part) || boardSeats.has(item.part) || item.part?.startsWith('connector_hex-')) &&
        library?.parts[item.part]?.some(group => adapterBore(group.profile,mounts.has(item.part))))));
    const bodies = items.map(item => describe(item,library,item.helper ?
      references?.[item.helper]?.placement : !item.variant && mounts.get(item.part),showInsertSeats,boardSeats.get(item.part || item.helper)?.values()));
    // A mobile base can use the recessed face up to keep the feet clear
    // of the ground. Require matching motor plates on opposite side rails.
    const drives = bodies.filter(b=>
      (b.item.part==='mount_n20_030_030_03' && b.axes[1].z>.999999) ||
      (b.item.part==='mount_n20_corner_043_040_023' && Math.abs(b.axes[1].z)>.999999));
    for (const base of bodies.filter(b=>b.stack==='Foot' && b.axes[2].z>.999999)) {
      const seats = base.points.filter(p=>p.kind==='insertSeat');
      const mounted = drives.filter(d=>d.points.filter(p=>p.kind==='adapterHole' &&
        seats.some(q=>same(q.position,p.position) && compatible(p,q))).length>=2);
      if (!mounted.some(d=>mounted.some(e=>opposite(d.axes[2],e.axes[2])))) continue;
      base.invertedDriveFloor = true;
      for (const point of base.points.filter(p=>p.kind==='rail')) {
        point.position.addScaledVector(base.axes[2],10);
        point.normal.negate();
      }
    }
    sideBays(bodies);
    const current = bodies.find(b => b.item.id === selected);
    const points = bodies.flatMap(b => b.points).concat(joints(bodies));
    const rails = bodies.filter(b => b.rail);
    const mid = new THREE.Box3().setFromPoints(rails.map(b => b.center)).getCenter(vector());
    const occupied = new Map();
    const conflicts = new Set();
    const byPosition = new Map();
    for (const p of points) {
      const k = key(p.position);
      const group = byPosition.get(k) || [];
      for (const q of group) {
        if (compatible(p,q)) {
          if (occupied.has(p)) conflicts.add(occupied.get(p).body).add(q.body);
          if (occupied.has(q)) conflicts.add(occupied.get(q).body).add(p.body);
          occupied.set(p,q);
          occupied.set(q,p);
        }
      }
      group.push(p);
      byPosition.set(k,group);
    }
    const matches = [];
    for (const source of current?.points || []) {
      for (const target of points) {
        if (!compatible(source,target)) continue;
        if (current.lip && current.lip.dot(mid.clone().sub(target.position)) < -tolerance) continue;
        const owner = occupied.get(target);
        if (owner && owner.body !== current) continue;
        const delta = target.position.clone().sub(source.position);
        const position = current.center.clone().add(delta).toArray().map(clean);
        matches.push({source,target,position,distance:delta.length()});
      }
    }
    matches.sort((a,b) => a.distance-b.distance);
    return {points:current?.points || [],matches,issues:checks(bodies,occupied,conflicts,mid,connections)};
  }

  // Axis drags must never change either of the other coordinates.
  function snap(matches,position,axis,value) {
    let best, distance = 2;
    for (const match of matches) {
      const diff = axis == null ? Math.hypot(match.position[0]-value[0],match.position[1]-value[1]) :
        Math.abs(match.position[axis]-value);
      if (diff > distance || match.position.some((n,i) =>
          (axis == null ? i === 2 : i !== axis) && Math.abs(n-position[i]) > 1e-6)) continue;
      best = match;
      distance = diff;
    }
    return best;
  }

  function checks(bodies,occupied,conflicts,mid,connections) {
    const issues = [];
    const stacks = bodies.filter(b => b.stack);
    const bolted = new Set(connections.flatMap(c => [c.through.instance,c.seat.instance]));
    const boxes = [];
    // Bonded faces are supported without a screw or a rail station.
    // Test the footprint and plane in local coordinates, even on a rotated tray.
    function onFace(point,host,x,y,z) {
      const delta = point.clone().sub(host.center);
      return Math.abs(delta.dot(host.axes[0]))<=x+tolerance &&
        Math.abs(delta.dot(host.axes[1]))<=y+tolerance &&
        Math.abs(Math.abs(delta.dot(host.axes[2]))-z)<tolerance;
    }
    const gridSupports = new Set();
    // A removable inlay uses a pair of shelf screws in place of a glue joint.
    const trays = new Set();
    for (const carrier of bodies.filter(b=>b.item.part==='plate_inlay_pcb_065_129_03')) {
      const seats = connections.filter(c=>c.through.instance===carrier.item.id && c.seat.port.startsWith('shelf-'));
      if (seats.some(a=>seats.some(b=>a.seat.instance===b.seat.instance && a.seat.port!==b.seat.port)))
        trays.add(carrier);
    }
    for (const grid of bodies.filter(b=>b.item.part==='plate_inlay_grid_065_099_03')) {
      // Count actual fastened supports, not nearby rails or aligned grid holes.
      const supports = new Set(connections.filter(c=>c.through.instance===grid.item.id).map(c=>c.seat.instance));
      if (supports.size >= 2) trays.add(grid);
      for (const rail of bodies.filter(b=>b.rail && parallel(b.rail,grid.axes[2]))) {
        // A 10 mm post can straddle the edge. Require at least 3 mm overlap.
        if (rail.points.some(p=>p.kind==='end' && onFace(p.position,grid,51.5,34.5,1.5) &&
            p.normal.dot(grid.center.clone().sub(p.position))>0)) {
          gridSupports.add(rail);
          trays.add(grid);
        }
      }
    }
    // Match the head bearing face, shaft direction and available thread depth.
    // A rail station or a nearby screw alone cannot establish this contact.
    function atThreadedSeat(point) {
      const screw = point.body.screw;
      if (screw?.thread !== 'm3') return false;
      for (const [hole,end] of occupied) {
        // The free disc and the splined disc rotate with the U. Check
        // actual bearing planes and engagement only on a seated yoke.
        if (hole.kind === 'socket' && end.drive === 'feetech-25t') {
          for (const bore of hole.body.points.filter(p=>p.kind==='discHole')) {
            const engagement = screw.length-bore.depth;
            const thickness = bore.normal.dot(end.normal)<0 ? 2.5 : 2.1;
            if (engagement>0 && engagement<=thickness && same(point.position,bore.position) &&
                point.normal.dot(bore.normal)>.999999) return true;
          }
        }
        if (hole.kind !== 'adapterHole' || end.kind !== 'end' || !end.body.profile) continue;
        const engagement = screw.length-hole.depth;
        if (engagement <= 0 || engagement > end.body.profile.threadDepth || !opposite(point.normal,end.normal)) continue;
        if (same(point.position.clone().addScaledVector(point.normal,hole.depth),end.position)) return true;
      }
      return false;
    }
    function bondedPad(pad) {
      if (pad.item.part!=='connector_pad_25_10_03') return false;
      const touches = (id,x,y,z) => bodies.some(host => host.item.part===id &&
        parallel(pad.axes[2],host.axes[2]) && onFace(pad.center,host,x,y,z));
      return touches('plate_inlay_grid_065_099_03',44.5,27.5,3) ||
        (touches('frame-c_holes-a_080_150_10',40,70,6.5) && touches('plate_face_vent_060_150_10',30,70,6.5));
    }
    for (const b of bodies) {
      const {item,axes,points} = b;
      const warn = message => issues.push({id:item.id,message});
      const linked = kind => points.filter(p => p.kind === kind && occupied.has(p));
      if (points.some(p => p.kind === 'hardware' && !atThreadedSeat(p)))
        warn('Loose hardware. Use Fasteners on a connector or strut to create a joint.');
      if (conflicts.has(b)) warn('Another component already uses this mounting point.');
      if (points.some(p => p.kind === 'glueFace') && !linked('glueFace').length &&
          !trays.has(b))
        warn(item.part==='plate_inlay_pcb_065_129_03' ? 'Fit both shelf screws or bond the inlay to its matching frame.' :
          item.part==='plate_inlay_grid_065_099_03' ? 'Fasten the grid to two supports or seat it on a matching frame.' :
          'Center the plate on the ledge of its matching generic frame.');
      if (points.some(p => p.kind === 'postShoulder') && !linked('postShoulder').length)
        warn('Seat the locating post in a PCB inlay hole.');
      if (points.some(p => p.kind === 'edge' && !occupied.has(p)))
        warn('Align the panel edges with the matching grooves.');
      if (points.some(p => p.kind === 'bracket') && new Set(linked('bracket').map(p => occupied.get(p).body)).size < 2)
        warn('Bridge two frame members with the corner connector.');
      if (b.blade) {
        if (!vertical(axes[0])) warn('Rotate the blade so its height runs along Z.');
        else if (linked('blade').length < 4) warn('Seat all four blade corners on rail stations.');
      }
      // A side wall or an inner row of screws can miss all four nominal
      // front panel contacts. A resolved fastening verifies the actual seat.
      if (b.face) {
        if (Math.abs(axes[2].z)>tolerance) warn('Stand the panel upright.');
        else if (!bolted.has(item.id) && !linked('panel').length) warn('Seat the faceplate against the frame.');
      }
      if (b.stack) {
        const top = b.stack === 'Socket';
        if (!b.invertedDriveFloor && axes[2].z*(top ? 1 : -1)<.999999) warn(top ? 'Point the socket up.' : 'Point the foot down.');
        if (points.some(p => p.kind === 'corner') && !linked('corner').length) warn('Seat the corner on the rack.');
        const peers = stacks.filter(other => other.stack !== b.stack);
        // A floor with a freestanding cover has no matching stack sockets.
        const posts = new Set(linked('rail').map(p=>occupied.get(p).body).filter(r=>r.rail && vertical(r.rail)));
        const standalone = !top && !peers.length && (bolted.has(item.id) || posts.size>=4);
        if (!standalone && b.centers.some(p => !peers.some(other => other.centers.some(q =>
          Math.hypot(p.x-q.x,p.y-q.y)<tolerance)))) {
          warn('Align foot and socket centers in XY. Mount feet below the rack and sockets on top.');
        }
      }
      if (b.pad) {
        // A flat pad can also bridge two distinct bodies via its real bores.
        const seats = new Set(connections.filter(c=>c.through.instance===item.id).map(c=>c.seat.instance));
        if (!linked('pad').length && seats.size < 2 && !bondedPad(b)) warn('Center the pad across two joined rail ends.');
        if (b.lip && bodies.some(other => other.rail) && b.lip.dot(mid.clone().sub(b.center)) < -tolerance)
          warn('Turn the raised lip toward the inside to keep the front clear.');
      }
      if (points.some(p => p.kind === 'grip') && linked('grip').length < 2)
        warn('Seat both handle bases on the frame or panel.');
      if (points.some(p => p.kind === 'frame') && Math.abs(axes[0].x)<.999999)
        warn('Mount the fan frame on a side with its normal along X.');
      const framed = linked('fan').some(p => occupied.get(p).kind === 'frame');
      const bayFan = points.some(p => p.kind === 'bay');
      if (b.fanParts && !framed && !bayFan)
        warn('Center the fan on a compatible side frame.');
      if (points.some(p => p.kind === 'grille') && !linked('grille').length)
        warn('Seat the grille on an exposed fan face.');
      if (bayFan && !framed && (!parallel(axes[2],unit(0)) || linked('bay').length < 2))
        warn('Fit the 60 mm fan in a side bay or on its side frame.');
      if (b.rail && !gridSupports.has(b) && !points.some(p => occupied.has(p)))
        warn('This strut has no matching contact. Check the rail ends and stations.');
      if (b.rail && axes.every(v => axisName(v))) {
        const half = vector();
        axes.forEach((v,i) => half.addScaledVector(vector(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z)),b.size[i]/2));
        const box = new THREE.Box3(b.center.clone().sub(half),b.center.clone().add(half));
        for (const other of boxes) {
          const size = box.clone().intersect(other.box).getSize(vector());
          if (Math.min(size.x,size.y,size.z)>tolerance) warn('Rail overlaps ' + other.id + '.');
        }
        boxes.push({id:item.id,box});
      }
    }
    return issues;
  }
  return {analyze,snap};
})();
