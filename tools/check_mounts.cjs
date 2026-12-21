// Check helper and mount navigation against the same offline catalogs as index.html.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
const {catalog, references, mounts, mechanics, models, DeckMechanics} = vm.runInNewContext([
  read('parts/catalog.js'), read('helpers/catalog.js'), read('models/catalog.js'),
  read('lib/three.min.js'), read('lib/assembly.js'), read('lib/mechanics.js'), read('lib/mounts.js'), read('lib/catalog.js'),
  '({catalog:DeckCatalog.create({files:partCatalog,references:helperCatalog,assemblies:modelCatalog,'+
    'variants:variantCatalog,mechanics:mechanicsCatalog}), references:helperCatalog,'+
    'mounts:DeckMounts, mechanics:mechanicsCatalog, models:modelCatalog, DeckMechanics})'
].join('\n'));
const parts = new Map(catalog.parts.entries.map(item=>[item.id,item]));
const helpers = new Map(catalog.helpers.entries.map(item=>[item.id,item]));
const connected = new Set();

function checkPair(from, to) {
  for (const [source, target] of [[from,to],[to,from]]) {
    const item = helpers.get(source) || parts.get(source);
    assert.ok(item, 'Unknown entry '+source);
    const href = (helpers.has(target) ? '#view=helpers&helper=' : '#view=parts&part=')+target;
    const matches = item.links?.filter(([label,url])=>label && url===href);
    assert.equal(matches?.length,1,source+' should link once to '+target);
  }
  if (parts.has(to)) connected.add(to);
}

for (const [id,{placement:p}] of Object.entries(references)) {
  if (!p) continue;
  if (p.guard) {
    assert.equal(references[p.guard].placement.matrix,id);
    checkPair(id,p.guard);
  }
  for (const modelId of p.mountModels || (p.mountModel ? [p.mountModel] : [])) {
    const model = catalog.models.entries.find(item => item.id === modelId);
    assert.ok(model?.bill.helpers.some(item => item.id === id),id+' missing from '+modelId);
    assert.ok(helpers.get(id).links.some(([,url]) => url === '#view=models&model='+modelId),
              id+' missing frame link');
  }
  if (p.fitFor) {
    assert.ok(!parts.has(id) && helpers.get(id).files.stl, id+' should be a printable helper only');
    assert.equal(p.mount,references[p.fitFor].placement.mount);
    checkPair(id,p.fitFor);
  }
  for (const part of Object.keys(p.relatedParts || {})) checkPair(id,part);
  for (const option of p.mounts || (p.mount ? [p] : [])) {
    checkPair(id,option.mount);
    if (option.adapter) checkPair(option.adapter,option.mount);
  }
}
for (const id of parts.keys()) {
  if (id.startsWith('mount_')) assert.ok(connected.has(id),id+' has no helper');
}
for (const [old,part] of catalog.parts.trimReplacements) {
  assert.ok(!parts.has(old) && parts.has(part),old+' should lead to '+part);
}
for (const model of catalog.models.entries) {
  for (const {part,colors,quantity} of model.bill.parts) {
    if (part.startsWith('decor_')) {
      const tiles = models[model.id].instances.filter(i => i.part===part);
      assert.equal(quantity,tiles.length,part);
      for (const tile of tiles) assert.equal(colors.get(tile.color),tiles.filter(t=>t.color===tile.color).length,part);
    }
    if (!/^(mount|glide|decor|rail)_/.test(part)) continue;
    const links = parts.get(part).links?.filter(([,url]) => url === '#view=models&model='+model.id);
    assert.equal(links?.length,1,part+' should link once to '+model.id);
  }
}
// The rear hatch has its own joints, all removable from behind the head.
const chick = DeckMechanics.resolve(models.chick,mechanics);
assert.equal(chick.issues.length,0,JSON.stringify(chick.issues));
const rearJoints = chick.connections.filter(c=>c.through.instance === 'head-cover');
assert.equal(rearJoints.length,4);
for (const joint of rearJoints) {
  assert.equal(joint.seat.instance,'head-shell');
  assert.equal(joint.engagement,3);
  assert.equal(joint.axis[1],-1);
  assert.equal(joint.origin[1],40);
}
// The moving bracket must mate at the pivot even in the angled example pose.
checkPair('motor_rds3218','moving-parts_rds3218_yoke');
const rails = ['left','left','right','right'];
const examples = {
  chick: {
    carrier:['drive','pan','imu'], pan:['carrier','neck-horn'], 'neck-horn':['pan','neck-yoke'],
    'neck-yoke':['neck-horn','neck-tilt','head-bearing'],
    'neck-tilt':['neck-yoke','head-pitch-horn'], 'head-pitch-horn':['neck-tilt','head-shell'],
    breast:['range','bridge','controller','buck'], 'head-tray':['head-pack'],
    'head-shell':['head-screen','head-jaw','head-pitch-horn'], 'head-jaw':['head-shell','beak-horn'],
    'beak-horn':['head-jaw','beak-jaw'], 'beak-jaw':['beak-horn'],
    'corner-0':['rail-5','rail-5','rail-0','rail-0']
  },
  rds3218: {servo:['foot','fork'],fork:['servo','link'],foot:['servo',...rails]},
  'robot-gripper': {base:['servo',...rails],fork:['servo','finger']},
  'robot-pan-tilt': {
    base:['pan',...rails],'pan-horn':['pan','deck'],tilt:['tilt-stand','tilt-horn'],
    'bearing-stand':['bearing'],cradle:['camera','tilt-horn']
  },
  'robot-twin-gripper': {
    base:['servo-a','servo-b',...rails],'horn-a':['servo-a','claw-a'],'horn-b':['servo-b','claw-b']
  }
};
for (const [model,points] of Object.entries(examples)) {
  for (const [id,targets] of Object.entries(points)) {
    const {matches,issues} = mounts.analyze(models[model].instances,id,mechanics,references);
    assert.equal(issues.length,0,JSON.stringify(issues));
    const seated = Array.from(matches.filter(m=>m.distance<1e-5),m=>m.target.body.item.id);
    assert.deepEqual(seated.sort(),targets.sort(),model+' '+id+' mounting points');
  }
}
// Both faces of a TT case are usable. The Sprint flips one motor.
for (const model of ['rat01','rat01-pack','rat01-deck','rat01-sprint']) {
  for (const side of ['left','right']) {
    const motor = side+'-motor', saddle = side+'-saddle';
    const pair = models[model].instances.filter(item => [motor,saddle].includes(item.id));
    const {matches} = mounts.analyze(pair,motor,mechanics,references);
    assert.ok(matches.some(m => m.target.body.item.id === saddle && m.distance < 1e-5),model+' '+side);
  }
}
// Test the Mini's catalog seats independently of the custom shell and its
// manually placed hardware, which have no verified mechanical ports.
for (const [id,part] of [['shell-display','shell-pod'],['front-left-motor','front-left-mount']]) {
  const pair = models['rat01-mini'].instances.filter(item => [id,part].includes(item.id));
  const {matches} = mounts.analyze(pair,id,mechanics,references);
  assert.ok(matches.some(m => m.target.body.item.id === part && m.distance < 1e-5),id);
}
checkPair('wheel_n20_038_038_014','tire_sport_048_048_014');
checkPair('decor_deck2000_080_010_002','decor_deck2000_060_008_002');
// The 40 and 60 mm frames gain two outer panel seats on the front only.
for (const size of [40,60]) {
  const frame = {id:'frame',part:`frame-s_fan_0${size}_0${size}_10`,position:[0,size/2,size/2],rotation:[0,0,0]};
  const {points} = mounts.analyze([frame],frame.id,mechanics,references);
  const seats = y => Array.from(points.filter(p=>p.kind==='panelSeat' && p.position.y===y),
    p=>p.position.z).sort((a,b)=>a-b);
  assert.deepEqual(seats(0),[5,15,size-15,size-5]);
  assert.deepEqual(seats(size),[15,size-15]);
}
// Both frames use the same full-height tabs. Check the installed hardware
// and the screw choice the editor offers when refitting one rail.
for (const id of ['deck9','rat01-deck']) {
  const model = models[id];
  const rails = model.instances.filter(item=>item.part==='mount_deck9_side_040_160_019');
  assert.equal(rails.length,2,id);
  const installed = DeckMechanics.resolve(model,mechanics);
  for (const rail of rails) {
    const onRail = joint=>joint.through.instance===rail.id;
    const joints = installed.connections.filter(onRail);
    assert.equal(joints.length,4,id);
    for (const joint of joints) {
      assert.equal(joint.screw,'screw_m3_12');
      assert.equal(joint.grip,9);
      assert.equal(joint.engagement,3);
    }
    const loose = {...model,mechanics:{version:1,joints:model.mechanics.joints.filter(j=>!onRail(j))}};
    const choices = DeckMechanics.candidates(DeckMechanics.resolve(loose,mechanics),rail.id,mechanics);
    assert.equal(DeckMechanics.aligned(choices).filter(onRail).length,4,id);
  }
}
// All three Deck 9 seats must coexist. Reversing the tray in space must
// preserve the alignment of the rear boards, their posts and the display.
const deck = models.deck9.instances;
for (const orientation of [0,90]) {
  const items = orientation ? deck.map(item => {
    const [x,y,z] = item.position, [rx,ry,rz] = item.rotation;
    return {...item, position:[-y,x,z], rotation:[rx,ry,rz+orientation]};
  }) : deck;
  const tray = mounts.analyze(items,'tray',mechanics,references);
  assert.equal(tray.issues.length,0,JSON.stringify(tray.issues));
  const targets = Array.from(tray.matches.filter(m=>m.distance<1e-5),m=>m.target.body.item.id);
  assert.deepEqual(targets.sort(),['battery','lower','monitor','pi','upper']);
  for (const id of ['pi','battery']) {
    const board = mounts.analyze(items,id,mechanics,references);
    const posts = items.filter(item=>item.id.startsWith(id+'-post-'));
    assert.equal(posts.length,4);
    for (const {position:[x,y]} of posts) {
      assert.ok(board.points.some(p=>p.kind==='pcb' && Math.hypot(p.position.x-x,p.position.y-y)<1e-5),id);
    }
    const reversed = items.map(i=>i.id===id?{...i,rotation:[180,0,i.rotation[2]+180]}:i);
    assert.ok(!mounts.analyze(reversed,id,mechanics,references).matches.some(m=>m.target.body.item.id==='tray'));
  }
}
// Both handle bases must land on the smooth front. The 80 and 100 mm
// frames keep their separate rear panel pattern, 15 mm from either end.
for (const size of ['080','100','120']) {
  const half = Number(size)/2;
  const frame = {id:'frame',part:`frame-s_fan_${size}_${size}_10`,position:[0,half,half],rotation:[0,0,0]};
  const grip = {id:'grip',part:`handle_${size}_25_10`,position:[0,-12.5,half],rotation:size==='080'?[0,90,180]:[0,0,0]};
  checkPair(frame.part,grip.part);
  const {matches,issues} = mounts.analyze([frame,grip],grip.id,mechanics,references);
  assert.equal(issues.length,0,grip.part);
  assert.equal(matches.filter(m=>m.distance<1e-5).length,2,frame.part);
  const {points} = mounts.analyze([frame],frame.id,mechanics,references);
  const rear = points.filter(p=>p.kind==='panelSeat' && p.normal.y>0);
  const inset = size==='120' ? 5 : 15;
  assert.deepEqual(Array.from(rear,p=>p.position.z),[inset,2*half-inset]);
}
checkPair('rail_side_150_015_006','plate_face-a_vent_080_150_02');
const cover = 'retainer_m3_030_010_005';
for (const plate of ['plate_end_060_080_008','plate_sonar_080_050_007','plate_switch_080_050_006']) {
  checkPair(plate,cover);
}
const cradle = 'mount_ssd1306_044_034_020';
const blank = 'plate_blank_044_034_006';
checkPair(cradle,blank);
checkPair(cradle,'bezel_ssd1306_030_029_004');
for (const model of catalog.models.entries.filter(entry => entry.id.startsWith('rat01'))) {
  for (const assembly of [model.assembly,model.blank.assembly]) {
    const caps = assembly.model.instances.filter(i => i.part === cover);
    assert.equal(caps.length,4);
    for (const cap of caps) {
      const joints = assembly.model.mechanics.joints.filter(j => j.through.instance === cap.id);
      assert.equal(joints.length,2);
      assert.equal(joints[0].seat.instance,joints[1].seat.instance);
    }
  }
  assert(parts.get(cover).links.some(([,url]) => url === '#view=models&model='+model.id));
  const part = model.assembly.model.instances.find(i => i.part === cradle);
  const swap = model.blank.assembly.model.instances.find(i => i.part === blank);
  assert.equal(swap.id,part.id);
  assert.deepEqual(swap.position,part.position.map((v,i)=> i===2 ? v-7 : v));
  assert.equal(model.blank.bill.count,model.bill.count-1);
  assert.equal(model.blank.bill.helperCount,model.bill.helperCount-1);
  assert(!model.blank.files.json.layers.some(({instance:i}) => /ssd1306/.test(i.helper || i.part)));
  const display = model.assembly.model.instances.find(i=>i.helper==='display_ssd1306_096');
  const {matches} = mounts.analyze(model.assembly.model.instances,display.id,mechanics,references);
  assert.ok(matches.some(m => m.target.body.item.id === part.id && m.distance < 1e-5),model.id);
}
const mini = models['rat01-mini'].instances;
for (const part of mini.filter(item => item.variant)) {
  const {points} = mounts.analyze(mini,part.id,mechanics,references);
  assert.equal(points.length,0,part.id+' should not snap to the original blank');
}
console.log('Verified two-way links for '+connected.size+' parts.');
