'use strict';

// Convex polygons in mm, centered on the 57.6 × 43.2 mm active TFT area.
// The drawing is display content. It never becomes a part or a BOM item.
function pipArtwork(mood) {
  const layers = [];
  const polygon = (color,points,level) => layers.push({color,points,level});
  const ellipse = (color,x,y,a,b,level) => polygon(color,Array.from({length:40},(_,i) => [
    x+a*Math.cos(i*Math.PI/20), y+b*Math.sin(i*Math.PI/20)
  ]),level);
  const ink = '#061327', ice = '#44ffef', light = '#faffff';
  polygon(ink,[[-28.8,-21.6],[28.8,-21.6],[28.8,21.6],[-28.8,21.6]],0);
  for (const s of [-1,1]) {
    const x = s*13;
    if (mood === 'fierce') {
      const eye = (color,coords,z) => {
        const points = coords.map(([u,v])=>[s*u,v]);
        polygon(color,s<0 ? points.reverse() : points,z);
      };
      eye('#ff4520',[[3,0],[10,-7],[19,-7],[24,-1],[24,9]],1);
      eye('#fff377',[[10,1],[12,-5],[16,-5],[18,4]],2);
      eye('#ff7432',[[2,3],[24,13],[25,17],[2,7]],3);
    } else {
      if (mood === 'happy') {
        for (let i=-8;i<=8;i++) ellipse(ice,x+i,5-i*i*.11,1.9,1.9,1);
      } else {
        ellipse(ice,x,2,8.4,11.8,1);
        ellipse('#087dba',x,3,6.6,9.3,2);
        ellipse(ink,x,4,5.9,8.1,3);
        ellipse(light,x-2.6,8,2.7,3,4);
        ellipse(light,x+2.5,2,1.25,1.5,4);
      }
      for (let i=0;i<3;i++) {
        const u = s*(16+i*3.5);
        polygon('#ff6681',[[u-2,-14],[u,-14],[u+2,-10],[u,-10]],1);
      }
    }
  }
  return layers;
}

function pipScreen(group, meshes) {
  const screens = new Map();
  for (const mood of ['sweet','happy','fierce']) {
    const objects = new Map();
    for (const {color,points,level} of pipArtwork(mood)) {
      const data = objects.get(color) || {text:'',count:0};
      for (const [x,y] of points) data.text += `v ${x+1.9} ${y} ${5.44+level*.018}\n`;
      for (let i=2;i<points.length;i++) data.text += `f ${data.count+1} ${data.count+i} ${data.count+i+1}\n`;
      data.count += points.length;
      objects.set(color,data);
    }
    const layers = [];
    for (const [color,{text}] of objects) {
      const mesh = new THREE.OBJLoader().parse(text).children[0];
      mesh.material = new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.65,roughness:1});
      mesh.userData.tint = mesh.material.color.clone();
      group.add(mesh);
      meshes.push(mesh);
      layers.push(mesh);
    }
    screens.set(mood,layers);
  }
  return mood => {
    for (const [name,layers] of screens) for (const mesh of layers) mesh.visible = name === mood;
  };
}

// Design inputs, not measurements. Distances are mm, times are seconds.
// The two springs each deliver 2 N at 25 mm and 17.4 N at 14 mm.
const pipDrive = {
  rocker:112, land:13, mass:.400, head:.180, height:106, arm:28, rise:42,
  sprung:.90, stroke:11, preload:2, rate:1.4, efficiency:.70,
  start:3.5, hz:2, release:.024, gravity:9810, hops:3
};

function pipBalance(nod,pan) {
  const d = pipDrive, rad = Math.PI/180, a = nod*rad;
  const fraction = d.head/d.mass, yaw = Math.cos(pan*rad);
  // The tilt axle is 2 mm in front of the pan axis.
  const forward = fraction*((2+d.arm*Math.cos(a)+d.rise*Math.sin(a))*yaw-(2+d.arm));
  const height = d.height+fraction*(d.rise*(Math.cos(a)-1)-d.arm*Math.sin(a));
  // Estimate the lean at full wind. Beyond this arc the tangent lands bear the load.
  const limit = d.land*rad;
  const lean = Math.max(-limit,Math.min(limit,Math.atan2(forward,d.rocker-height+d.sprung*d.stroke)));
  const work = d.stroke*(2*d.preload+d.rate*d.stroke); // N mm, both springs
  const headroom = d.efficiency*work/(d.mass*d.gravity/1000)-d.sprung*d.stroke*Math.cos(lean);
  const heightGain = Math.max(0,headroom)*Math.cos(lean)**2;
  const travel = 4*heightGain*Math.tan(lean);
  return {forward,lean,heightGain,travel,flight:Math.sqrt(8*heightGain/d.gravity)};
}

// Match tools/chick.py. Measure the upper envelope on the trailing side
// of the shaft, including the first contact before the ramp reaches x=0.
function pipLift(phase) {
  let lift = 0;
  for (let a=Math.max(38,Math.ceil(phase));a<=Math.min(360,phase+42);a++) {
    const t = (a-38)/322, r = 6+11*t*(1+.7*(1-t));
    lift = Math.max(lift,r*Math.cos((a-phase)*Math.PI/180)-6);
  }
  return lift;
}

function pipStep(seconds,balance) {
  const d = pipDrive;
  const turns = Math.min(d.hops,seconds*d.hz);
  const angle = turns*360, phase = angle+d.start;
  const releases = Math.min(d.hops,Math.floor(phase/360));
  const winding = pipLift(phase%360);
  if (!releases) return {angle,lift:winding,flight:0,progress:0};
  const since = seconds-(releases-d.start/360)/d.hz;
  if (since < d.release) {
    return {angle,lift:Math.max(winding,d.stroke*Math.cos(Math.PI*since/(2*d.release))),flight:0,progress:releases-1};
  }
  const time = since-d.release;
  // While airborne the next turn retracts the legs. Let the mass center
  // follow the parabola until the returning soles actually meet the floor.
  const flight = Math.max(0,d.gravity*time*(balance.flight-time)/2 +
    d.sprung*winding*Math.cos(balance.lean));
  return {angle,lift:winding,flight,progress:releases-1+Math.min(1,time/balance.flight)};
}

function pipControls(article, model, redraw, camera) {
  const ui = document.createElement('div');
  ui.className = 'pip-controls';
  ui.innerHTML = `<div role="group" aria-label="Expression">
      <button class="btn" data-mood="sweet" aria-pressed="true">Sweet</button>
      <button class="btn" data-mood="happy" aria-pressed="false">Happy</button>
      <button class="btn" data-mood="fierce" aria-pressed="false">Fierce</button>
    </div>
    <label>Turn <input type="range" min="-25" max="25" value="0" name="pan"><output>0°</output></label>
    <label>Nod <input type="range" min="-12" max="12" value="0" name="nod"><output>0°</output></label>
    <label>Beak <input type="range" min="0" max="14" value="0" name="beak"><output>0°</output></label>
    <div role="group" aria-label="Hop direction">
      <button class="btn" data-bias="-12">Back</button>
      <button class="btn" data-bias="0">Up</button>
      <button class="btn" data-bias="12">Forward</button>
    </div>
    <small class="pip-balance"></small>
    <div><button class="btn" data-chirp>Chirp</button><button class="btn" data-hop>Hop ×3</button>
    <label><input type="checkbox" name="slow">¼ speed</label></div>
    <div><button class="btn" data-view-pip="-1.30">Front</button>
    <button class="btn" data-view-pip="0">Side</button>
    <button class="btn" data-view-pip="1.72">Rear</button>
    <label><input type="checkbox" name="cut">Cutaway</label></div>
    <small class="pip-key" hidden>Battery shown in turquoise</small>`;
  article.querySelector('.details').after(ui);
  const [pan,nod,beak,slow,cut] = ui.querySelectorAll('input');
  const buttons = ui.querySelectorAll('[data-mood]');
  const choices = ui.querySelectorAll('[data-bias]');
  const readout = ui.querySelector('.pip-balance');
  const hop = ui.querySelector('[data-hop]'), chirp = ui.querySelector('[data-chirp]');
  const pieces = model.group.children.map(group => ({
    group, id:group.name, origin:group.position.clone(), rotation:group.quaternion.clone()
  }));
  const screen = pieces.find(p=>p.id === 'head-screen').group.userData.screen;
  const shaft = pieces.find(p=>p.id === 'drive').group.getObjectByName('shaft');
  const axis = (x,y,z) => new THREE.Vector3(x,y,z);
  const neck = axis(0,19,90.9), jaw = axis(0,-25,121.8), axle = axis(0,-6.5,27);
  const pitch = axis(0,17,114), rocker = axis(0,-6.5,pipDrive.rocker);
  const X = axis(1,0,0), Y = axis(0,1,0), Z = axis(0,0,1), rad = Math.PI/180;
  function turn(group,pivot,direction,degrees) {
    group.position.sub(pivot).applyAxisAngle(direction,degrees*rad).add(pivot);
    group.rotateOnWorldAxis(direction,degrees*rad);
  }
  let frame = 0, distance = 0, balance, previousCamera;
  const cover = new Set(['head-name','head-crest','head-mark-left','head-mark-right','wing-left','wing-right']);
  // Only the cutaway changes the finish. Keep the saved model and editor colors intact.
  const shell = pieces.filter(p => p.id === 'head-shell' || p.id === 'breast');
  const battery = pieces.find(p => p.id === 'head-pack').group;
  function showInterior(show) {
    ui.querySelector('.pip-key').hidden = !show;
    for (const {group} of shell) group.traverse(node => {
      if (node.isLineSegments) node.material.opacity = show ? .065 : .68;
      if (!node.isMesh) return;
      Object.assign(node.material,{
        transparent:show, opacity:show ? .10 : 1, depthWrite:!show,
        side:show ? THREE.FrontSide : THREE.DoubleSide, needsUpdate:true
      });
    });
    battery.traverse(node => {
      if (!node.isMesh) return;
      if (show) node.material.color.setHex(0x04dfcb);
      else node.material.color.copy(node.userData.tint);
    });
  }
  function pose(lift=0,flight=0,angle=0,gape=beak.valueAsNumber,progress=0) {
    if (shaft) shaft.rotation.z = angle*rad;
    for (const {group,id,origin,rotation} of pieces) {
      group.position.copy(origin);
      group.quaternion.copy(rotation);
      if (id.startsWith('beak-')) turn(group,jaw,X,gape);
      if (id.startsWith('head-') || id.startsWith('beak-')) turn(group,pitch,X,nod.valueAsNumber);
      if (/^(head|neck|beak)-/.test(id)) turn(group,neck,Z,pan.valueAsNumber);
      if (id === 'cam') turn(group,axle,Y,angle);
      if (id.startsWith('spring-')) {
        group.scale.z = (25-lift)/25;
        group.position.z += lift/2;
      }
      if (cover.has(id) || id.startsWith('head-cover')) group.visible = !cut.checked;
      if (id !== 'slider' && !id.startsWith('foot-')) group.position.z -= lift;
      // Roll without sliding about the cylindrical sole, then advance only in flight.
      turn(group,rocker,X,balance.lean/rad);
      group.position.y -= pipDrive.rocker*balance.lean + distance + progress*balance.travel;
      group.position.z += flight;
    }
    redraw();
  }
  function mood(button) {
    for (const b of buttons) b.setAttribute('aria-pressed',b === button);
    screen(button.dataset.mood);
    redraw();
  }
  for (const button of buttons) button.onclick = () => mood(button);
  function stop() {
    cancelAnimationFrame(frame);
    slow.disabled = hop.disabled = chirp.disabled = false;
    pose();
  }
  function trim() {
    balance = pipBalance(nod.valueAsNumber,pan.valueAsNumber);
    for (const range of [pan,nod,beak]) range.nextElementSibling.value = range.value+'°';
    for (const b of choices) b.setAttribute('aria-pressed',+b.dataset.bias === nod.valueAsNumber && !pan.valueAsNumber);
    const reach = balance.travel ? Math.abs(balance.travel).toFixed(0)+' mm '+
      (balance.travel > 0 ? 'forward' : 'back') : 'vertical';
    readout.textContent = 'Est. shift '+Math.abs(balance.forward).toFixed(1)+' mm · '+reach+' · '+pipDrive.hz+' Hz target';
    distance = 0;
    stop();
  }
  for (const range of [pan,nod,beak]) range.oninput = trim;
  for (const b of choices) b.onclick = () => { pan.value = 0; nod.value = b.dataset.bias; trim(); };
  for (const b of ui.querySelectorAll('[data-view-pip]')) b.onclick = () => {
    Object.assign(camera(),{angle:+b.dataset.viewPip,elevation:.12});
    redraw();
  };
  cut.onchange = () => {
    const state = camera();
    showInterior(cut.checked);
    if (cut.checked) {
      previousCamera = {...state};
      Object.assign(state,{angle:1.10,elevation:.40});
    } else if (previousCamera) {
      Object.assign(state,previousCamera);
      previousCamera = null;
    }
    stop();
  };
  function play(duration,motion,land=false) {
    slow.disabled = hop.disabled = chirp.disabled = true;
    const start = performance.now();
    function step(now) {
      const t = (now-start)/duration;
      if (t >= 1 || !article.classList.contains('expanded')) {
        if (land && t >= 1) distance += pipDrive.hops*balance.travel;
        return stop();
      }
      motion(t);
      frame = requestAnimationFrame(step);
    }
    step(start);
  }
  chirp.onclick = () => play(780,t => {
    const open = Math.sin(2*Math.PI*t)**2;
    pose(0,0,0,beak.valueAsNumber*(1-open)+(beak.valueAsNumber>7?0:14)*open);
  });
  hop.onclick = () => {
    const d = pipDrive;
    const duration = d.hops/d.hz+d.release+balance.flight;
    const state = camera();
    // Frame the whole run even when viewed from the side.
    state.zoom = Math.min(state.zoom,.91);
    distance = -d.hops*balance.travel/2;
    play(1000*duration*(slow.checked ? 4 : 1),t => {
      const {lift,flight,angle,progress} = pipStep(t*duration,balance);
      pose(lift,flight,angle,Math.max(beak.valueAsNumber,12*Math.sin(Math.PI*(progress%1))),progress);
    },true);
  };
  trim();
  return () => {
    if (cut.checked) {
      cut.checked = false;
      cut.onchange();
    }
    slow.checked = false;
    pan.value = nod.value = beak.value = 0;
    mood(buttons[0]);
    trim();
  };
}
