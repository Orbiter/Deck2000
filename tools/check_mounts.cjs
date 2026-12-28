// Check helper and mount navigation against the same offline catalogs as index.html.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
const {catalog, references, mounts, mechanics, models, DeckMechanics} = vm.runInNewContext([
  read('parts/catalog.js'), read('components/catalog.js'), read('models/catalog.js'),
  read('lib/three.min.js'), read('lib/assembly.js'), read('lib/mechanics.js'), read('lib/mounts.js'), read('lib/catalog.js'),
  '({catalog:DeckCatalog.create({files:partCatalog,references:helperCatalog,assemblies:modelCatalog,'+
    'variants:variantCatalog,mechanics:mechanicsCatalog}), references:helperCatalog,'+
    'mounts:DeckMounts, mechanics:mechanicsCatalog, models:modelCatalog, DeckMechanics})'
].join('\n'));
const parts = new Map(catalog.parts.entries.map(item=>[item.id,item]));
const helpers = new Map([...catalog.construction.entries,...catalog.electronics.entries].map(item=>[item.id,item]));
assert.equal(helpers.size,Object.keys(references).length);
assert.equal(helpers.size,catalog.construction.entries.length+catalog.electronics.entries.length);
// The standalone view and its download share the detailed thread geometry.
// Assembly joints keep their lightweight, nominal fit envelopes.
for (const item of catalog.construction.entries.filter(entry=>entry.groups.includes('screw'))) {
  const {obj,detailObj} = references[item.id];
  const file = item.files.obj;
  const original = ['insert_m3_5p7','aluminium-struts_10x10_washer_m3'].includes(item.id);
  assert.equal(!!detailObj,!original,item.id+' thread mesh');
  assert.equal(file.encoded,detailObj || obj,item.id+' download');
  assert.equal(file.layers[0].encoded,file.encoded,item.id+' preview');
  assert.ok(file.layers[0].instance.fastener,item.id+' metal finish');
}
const strutFasteners = ['bolt_square_m3_06','bolt_square_m3_10','bolt_square_m3_12',
  'bolt_square_m3_20','bolt_square_m3_25','bolt_wing_m3_06','nut_slot_m3'];
for (const id of strutFasteners) {
  const item = helpers.get('aluminium-struts_10x10_'+id);
  assert.deepEqual([...item.groups],['aluminium-struts','screw'],id+' facets');
}
const standoffs = ['aluminium-struts_10x10_spacer_m3','screw_standoff_m3_20'];
for (const id of standoffs) {
  const standoff = helpers.get(id);
  assert.deepEqual([...standoff.groups],['screw']);
  assert.equal(standoff.facetName,'Screws & Nuts');
}
for (const model of catalog.models.entries) {
  for (const {instance,encoded} of model.files.json.layers) {
    const ref = references[instance.helper];
    if (ref?.detailObj || ref?.kitObj) assert.equal(encoded,ref.obj,model.id+' assembly '+instance.helper);
  }
}
for (const library of [catalog.construction,catalog.electronics]) {
  assert.deepEqual([...library.formats],['obj']);
  for (const item of library.entries) assert.equal(item.href,'#view='+library.key+'&helper='+item.id);
}
const connected = new Set();
const usbSockets = catalog.electronics.entries.filter(item =>
  references[item.id].placement?.mount === 'mount_usb-a_030_040_03');
assert.deepEqual(Array.from(usbSockets,item=>item.id),['electronics_usb_a_2_wire']);

function checkPair(from, to) {
  for (const [source, target] of [[from,to],[to,from]]) {
    const item = helpers.get(source) || parts.get(source);
    assert.ok(item, 'Unknown entry '+source);
    const href = helpers.get(target)?.href || '#view=parts&part='+target;
    const matches = item.links?.filter(([label,url])=>label && url===href);
    assert.equal(matches?.length,1,source+' should link once to '+target);
  }
  if (parts.has(to)) connected.add(to);
}

checkPair(...standoffs);
for (const [id,{placement:p}] of Object.entries(references)) {
  assert.deepEqual(Object.keys(helpers.get(id).files), ['obj'], id+' should be OBJ only');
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
  for (const part of Object.keys(p.relatedParts || {})) checkPair(id,part);
  for (const option of p.mounts || (p.mount ? [p] : [])) {
    checkPair(id,option.mount);
    if (option.adapter) checkPair(option.adapter,option.mount);
  }
}
for (const id of parts.keys()) {
  if (id.startsWith('mount_')) assert.ok(connected.has(id),id+' has no helper');
}
for (const [old,{id:part}] of catalog.parts.partReplacements) {
  assert.ok(!parts.has(old) && parts.has(part),old+' should lead to '+part);
}
for (const model of catalog.models.entries) {
  for (const {part,colors,quantity} of model.bill.parts) {
    if (part.startsWith('decor_')) {
      const tiles = models[model.id].instances.filter(i => i.part===part);
      assert.equal(quantity,tiles.length,part);
      for (const tile of tiles) assert.equal(colors.get(tile.color),tiles.filter(t=>t.color===tile.color).length,part);
    }
    if (parts.get(part).group!=='custom' && !/^(mount|glide|decor|rail)_/.test(part)) continue;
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
const joint = DeckMechanics.resolve(models.rds3218,mechanics);
assert.equal(joint.issues.length,0);
assert.equal(joint.warnings.length,0);
assert.equal(joint.connections.length,10);
assert.equal(joint.connections.filter(c=>c.through.instance==='encoder' &&
  c.seat.instance==='sensor-arm' && c.engagement===4.4).length,4);
checkPair('electronics_as5600','magnet_ndfeb_diametral_006_02p5');
checkPair('electronics_d24v50f5','electronics_3s_18650_holder');
checkPair('motor_rds3218','moving-parts_rds3218_yoke');
// The catalog shows a complete kit. In a draft its moving U is a separate
// instance, concentric with the shaft, even when the kit is rotated.
{
  const helper = 'motor_rds3218', file = helpers.get(helper).files.obj;
  assert.ok(references[helper].kitObj);
  assert.equal(file.encoded,references[helper].kitObj);
  assert.equal(file.layers[0].encoded,file.encoded);
  const sessions = vm.runInNewContext([read('lib/three.min.js'),read('lib/assembly.js'),
    read('lib/layout.js'),read('lib/edit-history.js'),read('lib/model-session.js'),'DeckModelSession'].join('\n'),{structuredClone});
  const draft = sessions.open(catalog.models.entries.find(m=>m.id==='cube').assembly).edit();
  const before = draft.data.instances.length;
  for (const rotation of [[0,0,0],[15,40,90]]) {
    draft.add({helper,position:[120,150,210],rotation});
    assert.equal(draft.selection.length,2);
    assert.equal(draft.selected.helper,helper);
    const pair = draft.data.instances.slice(before);
    assert.equal(pair.length,2);
    assert.equal(pair[1].helper,'moving-parts_rds3218_yoke');
    const {matches} = mounts.analyze(pair,draft.selected.id,mechanics,references);
    assert.ok(matches.some(m=>m.target.body.item.id===pair[1].id && m.distance<1e-5));
    draft.undo();
    assert.equal(draft.data.instances.length,before);
  }
}
// The pan platform attaches to the double horn, not the servo's mounting tabs.
const platform = parts.get('mount_sg90_pan_090_040_03');
assert.equal(platform.group,'mount');
assert.equal(platform.name,'SG90 · Pan-tilt platform mount');
checkPair('moving-parts_sg90_double_horn',platform.id);
checkPair('motor_sg90',platform.id);
assert.match(references.motor_sg90.placement.relatedParts[platform.id],/via double horn/);
assert.ok(!references.motor_sg90.placement.mounts.some(option=>option.mount===platform.id));
const tiltStand = parts.get('mount_sg90_tilt_040_049_015');
assert.equal(tiltStand.group,'mount');
assert.equal(tiltStand.name,'SG90 · Pan-tilt servo mount');
assert.ok(tiltStand.search.includes('sg90 tilt stand'));
checkPair('motor_sg90',tiltStand.id);
assert.equal(references.motor_sg90.placement.mounts.find(option=>option.mount===tiltStand.id)?.label,'Pan-tilt servo mount');
const rails = ['left','left','right','right'];
const duo = DeckMechanics.resolve(models['robot-duo'],mechanics);
assert.equal(duo.issues.length,0);
assert.equal(duo.warnings.length,0);
assert.equal(duo.connections.length,4);
assert.ok(duo.connections.every(c=>c.through.instance==='expansion' && c.seat.instance==='hips' && c.engagement===3));
const duoBuild = catalog.models.entries.find(item=>item.id==='robot-duo');
assert.equal(duoBuild.bill.count,16);
assert.equal(duoBuild.bill.parts.length,7);
const deckParts = new Set(duoBuild.files.json.cover.parts);
assert.ok(deckParts.has('expansion') && !deckParts.has('hips'));
for (const [key,count] of Object.entries({
  electronics_header_1x20:2, electronics_header_1x8:1, screw_m2p5_06_small:6,
  screw_m3_06:4, insert_m3_5p7:4
})) {
  const row = duoBuild.bill.helpers.find(item=>item.id===key);
  assert.equal(row?.quantity,count,key);
  const liftsWithDeck = key.startsWith('electronics_header_') || key==='screw_m2p5_06_small';
  assert.ok(row.instanceIds.every(id=>deckParts.has(id)===liftsWithDeck),key);
}
const examples = {
  'robot-duo': {
    hips:['left-upper-motor','right-upper-motor'], expansion:['breadboard','battery','range'],
    breadboard:['expansion','imu','pico'], pico:['breadboard'], imu:['breadboard']
  },
  chick: {
    carrier:['drive','pan','imu'], pan:['carrier','neck-horn'], 'neck-horn':['pan','neck-yoke'],
    'neck-yoke':['neck-horn','neck-tilt','head-bearing'],
    'neck-tilt':['neck-yoke','head-pitch-horn'], 'head-pitch-horn':['neck-tilt','head-shell'],
    breast:['range','bridge','controller','buck'],
    'head-shell':['head-screen','head-jaw','head-pitch-horn'], 'head-jaw':['head-shell','beak-horn'],
    'beak-horn':['head-jaw','beak-jaw'], 'beak-jaw':['beak-horn'],
    'corner-0':['rail-5','rail-5','rail-0','rail-0']
  },
  'feetech-st3215': {servo:['cradle','yoke'],cradle:['servo',...rails,'left','right'],yoke:['servo']},
  rds3218: {servo:['foot','fork'],fork:['servo','link'],foot:['servo',...rails,'left','right'],
    encoder:['sensor-arm'],'sensor-arm':['encoder','left','right'],magnet:['magnet-cap']},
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
// The rain plate rests on the rails. Its four PCB holes are not cradle bores.
{
  const helper='electronics_rain_sensor_yl83', p=references[helper].placement;
  const pair=[
    {id:'base',part:p.mount,position:[0,0,0],rotation:[0,0,0]},
    {id:'rain',helper,position:[0,0,0],rotation:[p.mountTilt,0,0]}
  ];
  const snap=mounts.analyze(pair,'rain',mechanics,references).matches.find(m=>m.source.kind==='deviceSeat');
  pair[1].position=snap.position;
  const plate=mounts.analyze(pair,'rain',mechanics,references);
  const base=mounts.analyze(pair,'base',mechanics,references);
  assert.ok(plate.matches.some(m=>m.distance<1e-5 && m.target.kind==='mountSeat'));
  assert.equal(plate.points.filter(p=>p.kind==='pcb' && p.label.startsWith('Hole ')).length,4);
  assert.equal(base.points.filter(p=>p.kind==='mountReference').length,0);
  assert.equal(base.points.filter(p=>p.kind==='adapterHole').length,4);
}
// Only the driven end of the C018 accepts a splined horn. The rear post and
// the aluminium faces are independent layout references for a U-profile.
{
  const helper='motor_feetech_st3215_c018';
  const servo={id:'servo',helper,position:[0,0,0],rotation:[0,90,0]};
  const {points}=mounts.analyze([servo],servo.id,mechanics,references);
  const axis=points.filter(p=>p.kind==='shaft' || p.kind==='motorReference');
  const [drive,pivot,front,rear]=axis;
  assert.equal(points.filter(p=>p.kind==='shaft').length,1);
  assert.equal(pivot.kind,'motorReference');
  for (const point of axis) {
    assert.ok(Math.abs(point.position.z+12.5)<1e-6 && Math.abs(point.position.y)<1e-6);
  }
  assert.ok(drive.normal.dot(pivot.normal)<-.99999);
  assert.ok(Math.abs(drive.position.distanceTo(pivot.position)-36.5)<1e-6);
  assert.ok(Math.abs(front.position.distanceTo(rear.position)-37.3)<1e-6);
  const joint = models['feetech-st3215'].instances;
  for (const change of [{position:[7,22,40]}, {rotation:[-90,0,0]}, {helper:'screw_m3_10'}]) {
    const moved = joint.map(item=>item.id==='drive-0' ? {...item,...change} : item);
    const {issues} = mounts.analyze(moved,'drive-0',mechanics,references);
    assert.ok(issues.some(i=>i.id==='drive-0' && i.message.includes('Loose hardware')));
  }
  const obj=read('components/'+helper+'.obj');
  for (const name of [...helpers.get(helper).files.obj.discs,'counter_axis','socket']) {
    assert.ok(obj.includes('o '+name+'\n'),name);
  }
}
// The JGY-370 shaft is offset from the center of the four face screws.
{
  const pair=[
    {id:'plate',part:'mount_jgy370_050_056_008',position:[0,0,0],rotation:[0,0,0]},
    {id:'motor',helper:'motor_jgy370',position:[0,-18.125,5],rotation:[0,0,0]}
  ];
  for (const item of pair) {
    const {points,matches}=mounts.analyze(pair,item.id,mechanics,references);
    assert.ok(matches.some(m=>m.distance<1e-5),item.id);
    const holes=points.filter(p=>p.kind==='motorReference');
    assert.deepEqual(Array.from(holes,p=>[...p.position.toArray()]),[[-9,-17,0],[-9,16,0],[9,-17,0],[9,16,0]]);
    if(item.part)assert.equal(points.filter(p=>p.kind==='adapterHole').length,4);
  }
}
// Both faces of a TT case are usable. The Sprint flips one motor.
for (const model of ['rat01','rat01-pack','rat01-sprint']) {
  for (const side of ['left','right']) {
    const motor = side+'-motor', saddle = side+'-saddle';
    const pair = models[model].instances.filter(item => [motor,saddle].includes(item.id));
    const {matches} = mounts.analyze(pair,motor,mechanics,references);
    assert.ok(matches.some(m => m.target.body.item.id === saddle && m.distance < 1e-5),model+' '+side);
  }
}
// Check the helper-to-part alignment separately from the rim connections.
for (const [id,part] of [['shell-display','shell-pod'],...['front-left','front-right','rear-left','rear-right']
  .map(k=>[k+'-motor',k+'-mount'])]) {
  const pair = models['rat01-mini'].instances.filter(item => [id,part].includes(item.id));
  const {matches} = mounts.analyze(pair,id,mechanics,references);
  assert.ok(matches.some(m => m.target.body.item.id === part && m.distance < 1e-5),id);
}
for (const accessory of ['handle_bridge_020_084_032','mount_ssd1306_044_034_020','plate_blank_044_034_008'])
  checkPair('connector_edge_050_030_013',accessory);
checkPair('wheel_n20_038_038_014','tire_sport_048_048_014');
// C frames work open or with a centered plate, either broad face down.
for (const [size,inlay] of [['080_120','065_99'],['080_150','065_129'],['120_150','105_135']]) {
  const frame = {id:'frame',part:'frame-c_holes-a_'+size+'_10',position:[0,0,5],rotation:[0,0,0]};
  const plate = {id:'plate',part:'plate_inlay_'+inlay+'_03',position:[0,0,0],rotation:[0,0,0]};
  checkPair(frame.part,plate.part);
  assert.equal(parts.get(frame.part).group,'frame');
  assert.equal(parts.get(plate.part).group,'plate');
  assert.equal(mounts.analyze([frame],frame.id,mechanics,references).issues.length,0);
  const fit = () => mounts.analyze([frame,plate],plate.id,mechanics,references);
  plate.position = [...fit().matches[0].position];
  assert.deepEqual(plate.position,[0,0,4.498]);
  assert.equal(fit().issues.length,0);
  plate.rotation = [180,0,0];
  assert.ok(fit().matches[0].distance<1e-5);
  plate.rotation = [0,0,90];
  assert.equal(fit().matches.length,0);
  plate.rotation = [0,0,0];
  plate.part = size==='080_120' ? 'plate_inlay_065_129_03' : 'plate_inlay_065_99_03';
  assert.equal(fit().matches.length,0);
}
// Raised plates fit with their flat back down. A half-turn in the
// plane preserves the attachment pattern, turning the bosses down does not.
for (const [part,hosts,seats] of [
  ['plate_inlay_dual_065_099_08',['frame-c_holes-a_080_120_10','frame-r_inlay_080_120_05'],8],
  ['plate_inlay_sonar_065_099_08',['frame-c_holes-a_080_120_10','frame-r_inlay_080_120_05'],8],
  ['plate_inlay_triple_065_129_08',['frame-c_holes-a_080_150_10'],12],
  ['plate_inlay_six_105_135_08',['frame-c_holes-a_120_150_10'],24]
]) {
  for (const mount of ['mount_kcd1_030_040_03','mount_usb-a_030_040_03','mount_vl53l0x_030_030_05','plate_face-c_vent_030_040_03'])
    checkPair(part,mount);
  for (const host of hosts) {
    checkPair(host,part);
    const thin = host.startsWith('frame-r');
    const frame = {id:'rim',part:host,position:[0,0,thin ? 2.5 : 5],rotation:[0,0,0]};
    const panel = {id:'inlay',part,position:[0,0,thin ? 6 : 6.998],rotation:[0,0,180]};
    const fit = () => mounts.analyze([frame,panel],panel.id,mechanics,references);
    assert.equal(fit().points.filter(p=>p.kind==='insertSeat').length,seats,part);
    assert.ok(fit().matches.some(m=>m.source.kind==='glueFace' && m.distance<1e-5),part);
    panel.rotation = [180,0,0];
    assert.equal(fit().matches.length,0,part);
  }
}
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
// All Deck 9 frames use the same full-height tabs. Check the installed hardware
// and the screw choice the editor offers when refitting one rail.
for (const id of ['deck9','deck9-case']) {
  const model = models[id];
  const rails = model.instances.filter(item=>item.part==='mount_deck9_side_040_160_019');
  assert.equal(rails.length,2,id);
  const installed = DeckMechanics.resolve(model,mechanics);
  assert.equal(installed.issues.length,0,id);
  const enclosed = id === 'deck9-case';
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
    assert.equal(DeckMechanics.aligned(choices).filter(onRail).length,joints.length,id);
  }
  if (enclosed) {
    const original = models.deck9.instances;
    for (const item of original.filter(i=>i.part))
      assert.deepEqual(model.instances.find(i=>i.id===item.id),item);
    for (const [id,support] of [['pi','left-inlay'],['battery','right-inlay'],['monitor','tray']]) {
      const board = mounts.analyze(model.instances,id,mechanics,references);
      assert.ok(board.matches.some(m=>m.distance<1e-5 && m.target.body.item.id===support),id);
    }
    const lifted = DeckMechanics.connected('floor',installed.connections);
    const front = 'plate_face-c_vent_040_110_02';
    const panels = model.instances.filter(i=>i.id.startsWith('front-'));
    assert.deepEqual(Array.from(panels,i=>i.part),[front,front]);
    const bill = catalog.models.entries.find(m=>m.id===id).bill;
    const wall = 'plate_face-a_shelf_040_150_18', inlay = 'plate_inlay_pcb_065_129_03';
    const post = 'connector_pcb_m2p5_006_006_07';
    for (const [part,count] of [[wall,2],[inlay,2],[post,8]]) {
      const row = bill.parts.find(item=>item.part===part);
      assert.equal(row.quantity,count);
      assert.equal(row.file.name,part+'.stl');
      assert.equal(parts.get(part).group,part===post?'connector':'plate');
    }
    for (const asset of [wall,post,'frame-c_holes-a_080_150_10']) checkPair(inlay,asset);
    for (const side of ['left','right']) {
      const fasteners = installed.connections.filter(c=>c.through.instance===side+'-inlay');
      assert.equal(fasteners.length,2);
      assert.ok(fasteners.every(c=>c.seat.instance===side+'-wall' && c.seat.port.startsWith('shelf-') &&
        c.grip===3 && c.engagement===3 && c.screw==='screw_m3_06'));
    }
    const frontRow = bill.parts.find(item=>item.part===front);
    assert.equal(frontRow.quantity,2);
    assert.equal(frontRow.file.name,front+'.stl');
    assert.equal(catalog.parts.partReplacements.get('plate_face-a_vent_040_110_02').id,front);
    assert.equal(catalog.parts.partReplacements.get('plate_face-a_vent_040_220_02').id,front);

    // The rear center cable plate can still be exchanged for a 60 mm vent.
    const swapped = structuredClone(model);
    const center = swapped.instances.find(i=>i.id==='rear-center');
    const small = 'plate_face-c_vent_040_060_02';
    assert.equal(catalog.parts.partReplacements.get('plate_face-a_vent_040_060_02').id,small);
    assert.equal(parts.get(small).name,small);
    checkPair(center.part,small);
    for (const part of [center.part,small]) {
      assert.deepEqual([...parts.get(part).groups],['plate']);
      const [holes] = mechanics.parts[part];
      assert.equal(holes.profile,'pass-m3-2mm');
      assert.equal(Object.keys(holes.ports).length,4);
      for (const [row,y] of [['low',-15],['high',15]]) {
        assert.deepEqual([...holes.ports[row+'-a']],[-25,y,1]);
        assert.deepEqual([...holes.ports[row+'-b']],[25,y,1]);
      }
    }
    assert.ok(parts.get(center.part).links.some(([,url])=>url==='#view=models&model=deck9-case'));
    center.part = small;
    assert.equal(DeckMechanics.resolve(swapped,mechanics).issues.length,0);
    const vent = 'plate_face-c_vent_040_080_02', usb = 'plate_face-a_usb_040_080_02';
    assert.equal(catalog.parts.partReplacements.get('plate_face-a_vent_040_080_02').id,vent);
    assert.equal(model.instances.find(i=>i.id==='rear-right').part,vent);
    assert.equal(bill.parts.find(item=>item.part===vent).file.name,vent+'.stl');
    checkPair(vent,usb);
    checkPair(front,vent);
    for (const id of [front,vent,usb]) {
      const part = parts.get(id);
      assert.deepEqual([...part.groups],['plate']);
      if (id===vent || id===front) assert.equal(part.name,id);
      else assert.notEqual(part.name,id);
      assert.ok(!part.name.includes('Deck 9'));
      assert.ok(part.links.some(([,url])=>url==='#view=models&model=deck9-case'));
      const faces = mechanics.parts[id];
      assert.equal(faces.length,id===usb ? 1 : 2);
      for (const {profile,ports,inward} of faces) {
        assert.equal(profile,'pass-m3-2mm');
        const holes = Object.values(ports).map(([x,y,z])=>{
          assert.equal(z,-inward[2]);
          return x+','+y;
        });
        const columns = id===front ? [-50,0,50] : [-35,35];
        const expected = columns.flatMap(x=>id===usb && x<0 ? [x+',-15'] : [x+',-15',x+',15']);
        assert.deepEqual(holes.sort(),expected.sort());
      }
    }
    for (const panel of ['front-left','front-right','rear-left','rear-center','rear-right']) {
      const side = panel.split('-')[1];
      const bolts = installed.connections.filter(c=>c.through.instance===panel);
      assert.equal(bolts.length,2,panel);
      assert.ok(bolts.every(c=>c.screw==='screw_m3_06' && c.grip===2));
      const targets = bolts.map(c=>c.seat.instance);
      assert.deepEqual(Array.from(targets).sort(),side==='center' ? ['floor','floor'] : ['floor',side+'-wall']);
    }
    const links = model.instances.filter(i=>i.part==='connector_pad_25_10_03');
    assert.equal(links.length,4);
    for (const link of links) {
      const joints = installed.connections.filter(c=>c.through.instance===link.id);
      assert.equal(joints.length,2);
      assert.ok(joints.every(c=>c.screw==='screw_m3_06' && Math.abs(c.axis[0])===1 && c.engagement===3));
      assert.ok(joints.some(c=>c.seat.port.startsWith('bracket-')));
      assert.ok(joints.some(c=>c.seat.instance.endsWith('-wall')));
    }
    for (const item of model.instances.filter(i=>i.part && !original.some(o=>o.id===i.id))) {
      if (item.part === post) {
        const {matches} = mounts.analyze(model.instances,item.id,mechanics,references);
        const host = item.id.startsWith('pi-') ? 'left-inlay' : 'right-inlay';
        assert.ok(matches.some(m=>m.distance<1e-5 && m.target.body.item.id===host),item.id);
        continue; // Bonded posts have no M3 joint.
      }
      if (item.part !== inlay && item.id !== 'floor' && !links.includes(item)) assert.match(item.part,/^plate_face-[ac]_.*_040_/);
      assert.ok(item.part && !item.variant && lifted.has(item.id),item.id);
    }
    for (const key of ['left','right','upper','lower']) assert.ok(lifted.has(key),key);
    const {issues} = mounts.analyze(model.instances,'floor',mechanics,references,installed.connections);
    assert.equal(issues.length,0,JSON.stringify(issues));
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
const drivePlate = 'plate_tt_070_150_02';
checkPair('rail_side_150_015_008',drivePlate);
checkPair('mount_tt_saddle_036_027_007',drivePlate);
const cover = 'retainer_m3_030_010_005';
for (const plate of ['plate_end_060_080_008','plate_sonar_080_050_008','plate_switch_080_050_008']) {
  checkPair(plate,cover);
}
const cradle = 'mount_ssd1306_044_034_020';
const blank = 'plate_blank_044_034_008';
const lidarTile = 'mount_vl53l0x_040_020_03';
checkPair('plate_end_050_080_008',lidarTile);
for (const id of ['rat01','rat01-pack']) {
  const model = catalog.models.entries.find(entry=>entry.id===id);
  const drafts = new Set();
  for (const [mode,base] of Object.entries({both:model,...model.lidar})) {
    const count = mode==='both' ? 2 : mode==='none' ? 0 : 1;
    for (const build of [base,base.blank]) {
      drafts.add(build.assembly.draftId);
      const {json,cover} = build.files.json;
      assert.equal(json,build.assembly.model);
      assert(cover.rat);
      const items = json.instances;
      const qty = key => build.bill.parts.find(p=>p.part===key)?.quantity ||
        build.bill.helpers.find(p=>p.id===key)?.quantity || 0;
      assert.equal(qty('electronics_vl53l0x'),count);
      assert.equal(qty(lidarTile),count);
      assert.equal(qty('screw_m2p5_12_button'),count*2);
      assert.equal(qty('nut_m2p5_02'),4+count*2);
      assert.equal(qty('decor_grille_040_020_002'),10-count);
      assert.equal(qty('electronics_hc_sr04'),1);
      for (const end of ['front','rear']) {
        const key = end+'-lidar';
        const fitted = mode==='both' || mode===end;
        assert.equal(items.filter(i=>i.id.startsWith(key)).length,fitted ? 6 : 0);
        assert.equal(items.some(i=>i.id===end+'-left-upper'),!fitted);
        if (fitted) {
          const {matches} = mounts.analyze(items,key,mechanics,references);
          assert(matches.some(m=>m.target.body.item.id===key+'-tile' && m.distance<1e-5),key);
        }
      }
    }
  }
  assert.equal(drafts.size,8);
}
checkPair(cradle,blank);
checkPair(cradle,'bezel_ssd1306_030_029_004');
// Export the same placed boards to the solid-intersection check. The model
// variants in the browser are assembled on demand, not stored as extra OBJs.
const driverLayouts = {};
const driver = helpers.get('electronics_l9110s');
for (const model of catalog.models.entries) {
  const {id} = model;
  assert.equal(!!model.withL9110S,['rat01','rat01-pack','rat01-mini','rat01-sprint'].includes(id),id);
  if (!model.withL9110S) continue;
  const expected = id==='rat01-mini' ? ['front-driver','rear-driver'] : ['bridge'];
  assert(driver.links.some(([,url])=>url==='#view=models&model='+id+'&driver=l9110s'));
  const drafts = new Set();
  for (const trim of [model,...Object.values(model.lidar || {})]) {
    for (const base of [trim,trim.blank]) {
      const before = JSON.stringify(base.files.json.json);
      const build = model.withL9110S(base);
      const {json,cover,layers,name} = build.files.json;
      assert.equal(json,build.assembly.model);
      assert.equal(json.id,id);
      assert.equal(cover,base.files.json.cover);
      assert(cover.rat);
      assert.equal(name,build.assembly.draftId+'.json');
      assert.equal(build.assembly.draftId,base.assembly.draftId+'-l9110s');
      assert(!drafts.has(name));
      drafts.add(name);
      assert.deepEqual(build.bill.parts,base.bill.parts);
      assert.equal(build.bill.helperCount,base.bill.helperCount);
      assert(!build.bill.helpers.some(h=>h.id==='electronics_drv8833'));
      const boards = build.bill.helpers.find(h=>h.id===driver.id);
      assert.equal(boards.quantity,expected.length);
      assert.deepEqual([...boards.instanceIds],expected);
      assert.equal(layers.length,base.files.json.layers.length);
      for (const [i,layer] of layers.entries()) {
        const old = base.files.json.layers[i];
        if (!expected.includes(layer.instance.id)) assert.deepEqual(layer,old);
        else {
          assert.equal(old.instance.helper,'electronics_drv8833');
          assert.equal(layer.encoded,references[driver.id].obj);
        }
      }
      const placed = json.instances.filter(i=>i.helper===driver.id);
      assert.deepEqual(placed,driverLayouts[id] ??= placed);
      assert.equal(JSON.stringify(base.files.json.json),before);
    }
  }
}
if (process.argv.includes('--driver-layouts')) {
  console.log(JSON.stringify(driverLayouts));
  return;
}
for (const model of catalog.models.entries.filter(entry => entry.id.startsWith('rat01'))) {
  for (const assembly of [model.assembly,model.blank.assembly]) {
    if (model.id !== 'rat01-mini') {
      const glides = assembly.model.instances.filter(i=>i.part?.startsWith('glide_'));
      assert.equal(glides.length,1,model.id);
      assert.equal(glides[0].part,'glide_front_080_013_018');
      assert.equal(glides[0].position[2],model.id === 'rat01-pack' ? 9 : 1);
      const base = assembly.model.instances.find(i=>i.id==='base');
      const width = model.id === 'rat01-sprint' ? '080' : '220';
      assert.equal(base.part,'frame-b_holes-a_'+width+'_150_10');
      assert.ok(!base.variant && parts.get(base.part).group==='frame');
      assert.ok(parts.get(base.part).links.some(([,href])=>href==='#view=models&model='+model.id));
    }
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
  assert.ok(parts.get(blank).links.some(([,url])=>url==='#view=models&model='+model.id+'&panel=blank'));
  assert.equal(swap.id,part.id);
  assert.deepEqual(swap.position,part.position.map((v,i)=> i===2 ? v-6 : v));
  assert.equal(model.blank.bill.count,model.bill.count-1);
  assert.equal(model.blank.bill.helperCount,model.bill.helperCount-1);
  assert(!model.blank.files.json.layers.some(({instance:i}) => /ssd1306/.test(i.helper || i.part)));
  const display = model.assembly.model.instances.find(i=>i.helper==='display_ssd1306_096');
  const {matches} = mounts.analyze(model.assembly.model.instances,display.id,mechanics,references);
  assert.ok(matches.some(m => m.target.body.item.id === part.id && m.distance < 1e-5),model.id);
}
for (const name of ['rat01-sprint','rat01-mini']) {
  const model = catalog.models.entries.find(e=>e.id===name);
  for (const build of [model,model.blank]) {
    const {instances} = build.assembly.model;
    for (const item of instances) {
      const edge = item.part==='connector_edge_050_030_013';
      const motor = item.part==='mount_n20_corner_043_040_023';
      if (!(edge || motor || item.part==='handle_bridge_020_084_032' || item.id.endsWith('-pod'))) continue;
      const {matches} = mounts.analyze(instances,item.id,mechanics,references);
      const seated = matches.filter(m=>m.distance<1e-5 && (edge || motor ?
        m.target.body.item.part?.startsWith('frame-') : m.target.body.item.part==='connector_edge_050_030_013'));
      assert.equal(seated.length,edge?3:2,name+' '+item.id);
    }
  }
}
const mini = catalog.models.entries.find(item=>item.id==='rat01-mini');
for (const build of [mini,mini.blank]) {
  const instances = build.assembly.model.instances;
  const corner = parts.get('mount_n20_corner_043_040_023');
  const corners = build.bill.parts.find(row=>row.part===corner.id);
  assert.equal(corners.quantity,4);
  assert.equal(corners.file.encoded,corner.files.stl.encoded);
  assert.equal(corner.group,'mount');
  const vent = parts.get('plate_face-c_vent_040_070_02');
  const vents = build.bill.parts.find(row=>row.part===vent.id);
  assert.equal(vents.quantity,2);
  assert.equal(vents.file.encoded,vent.files.stl.encoded);
  assert.ok(vent.links.some(([,url])=>url==='#view=models&model=rat01-mini'));
  for (const side of ['left','right']) {
    const wall = instances.find(i=>i.id===side+'-wall');
    assert.equal(wall.part,vent.id);
    assert.equal(build.assembly.layer(wall).encoded,vent.files.obj.encoded);
    const {matches,issues} = mounts.analyze(instances,wall.id,mechanics,references);
    assert.equal(matches.filter(m=>m.distance<1e-5 && m.target.body.item.id==='floor').length,2);
    assert.ok(!issues.some(issue=>issue.id===wall.id),wall.id);
  }
  for (const [id,key] of [['floor','frame-b_holes-a_120_150_10'],['shell','frame-t_holes-a_120_150_10']]) {
    const item = instances.find(i=>i.id===id);
    assert.equal(item.part,key);
    assert.ok(!item.variant);
    const part = parts.get(key);
    assert.equal(build.assembly.layer(item).encoded,part.files.obj.encoded);
    assert.equal(build.bill.parts.find(row=>row.part===key).file.encoded,part.files.stl.encoded);
    assert.ok(part.links.some(([,url])=>url==='#view=models&model=rat01-mini'));
    const {points,issues} = mounts.analyze(instances,id,mechanics,references);
    assert.ok(!issues.some(issue=>issue.id===id),id);
    assert.equal(part.group,'frame');
    assert.equal(points.filter(p=>p.kind==='rail').length,24);
  }
}
// The former local panels must use the same files in the editor, the
// printable bill and Parts, including both walls and the blank builds.
for (const [id,count] of Object.entries({cyberpi4:2,rat01:4,'rat01-pack':4,'rat01-sprint':1,'rat01-mini':0})) {
  const model = catalog.models.entries.find(item=>item.id===id);
  for (const build of [model,model.blank].filter(Boolean)) {
    const instances = build.assembly.model.instances;
    if (id.startsWith('rat01') && id!=='rat01-mini') {
      const wall = parts.get(drivePlate);
      const row = build.bill.parts.find(row=>row.part===drivePlate);
      assert.equal(row.quantity,2,id);
      assert.equal(row.file.encoded,wall.files.stl.encoded);
      assert.ok(wall.links.some(([,url])=>url==='#view=models&model='+id));
      for (const side of ['left','right']) {
        const panel = instances.find(item=>item.id===side+'-wall');
        assert.equal(panel.part,drivePlate);
        assert.equal(build.assembly.layer(panel).encoded,wall.files.obj.encoded);
        assert.equal(instances.find(item=>item.id===side+'-saddle').part,'mount_tt_saddle_036_027_007');
      }
    }
    assert.ok(!instances.some(item=>item.variant || item.part?.startsWith('custom_')),id);
    const inlays = instances.filter(item=>item.part?.startsWith('plate_inlay_'));
    assert.equal(inlays.length,count,id);
    const {connections} = DeckMechanics.resolve(build.assembly.model,mechanics);
    for (const item of inlays) {
      const part = parts.get(item.part);
      assert.equal(part.group,'plate');
      assert.equal(build.assembly.layer(item).encoded,part.files.obj.encoded);
      const row = build.bill.parts.find(row=>row.part===item.part);
      assert.equal(row.file.encoded,part.files.stl.encoded);
      assert.equal(row.quantity,inlays.filter(other=>other.part===item.part).length);
      assert.ok(part.links.some(([,url])=>url==='#view=models&model='+id));
      const fit = mounts.analyze(instances,item.id,mechanics,references,connections);
      assert.equal(fit.matches.filter(m=>m.source.kind==='glueFace' && m.distance<1e-5).length,
                   id==='rat01-sprint' ? 0 : 1,item.id);
      assert.ok(!fit.issues.some(issue=>issue.id===item.id || issue.id.startsWith('tray-') ||
        issue.message.includes('Center the pad')),id);
      if (id==='rat01-sprint') {
        const raised = instances.map(i=>i===item ? {...i,position:[0,4,43]} : i);
        const issues = mounts.analyze(raised,item.id,mechanics,references,connections).issues;
        assert.equal(issues.filter(issue=>issue.id.startsWith('tray-')).length,4);
      }
    }
  }
}
const rearPlate = parts.get('plate_face-a_rim-b_120_100');
assert.equal(rearPlate.group,'plate');
assert.ok(rearPlate.links.some(([,url])=>url==='#view=models&model=cyberpi4'));
assert.equal(models.cyberpi4.instances.find(i=>i.id==='rear').part,rearPlate.id);
const rearSeats = mounts.analyze(models.cyberpi4.instances,'rear',mechanics,references).matches;
assert.deepEqual(Array.from(rearSeats.filter(m=>m.distance<.001),m=>m.target.body.item.id).sort(),
                 ['left-frame','left-frame','right-frame','right-frame']);
const customParts = catalog.parts.entries.filter(part=>part.group==='custom');
for (const part of customParts) {
  assert.deepEqual([...part.groups],['custom'],part.id);
  assert.equal(part.facetName,'Custom');
  assert.notEqual(part.name,part.id);
  assert.ok(part.files.obj?.encoded && part.files.stl?.encoded,part.id);
  assert.ok(part.links?.length,part.id);
}
for (const id of parts.keys()) {
  if (/^(chick_|mount_deck9_|mount_rds3218_grip_)/.test(id))
    assert.equal(parts.get(id).group,'custom',id);
}
for (const [id,group] of [['frame-b_holes-a_220_150_10','frame'],['plate_face-a_vent_080_150_02','plate'],
  [drivePlate,'plate'],[blank,'plate'],['plate_sonar_080_050_008','plate'],['plate_switch_080_050_008','plate'],
  ['plate_end_060_080_008','plate'],['handle_bridge_020_084_032','handle'],['rail_side_150_015_008','strut'],
  [cover,'mount'],['mount_sg90_claw_030_084_05','mount'],['mount_ov5647_yoke_040_053_018','mount'],
  ['mount_bearing_opposed_046_040_020','mount'],['mount_n20_030_030_03','mount'],['connector_hex-120_025_052_03','connector'],['decor_strip_030_010_002','decor']])
  assert.equal(parts.get(id).group,group,id);
console.log('Verified two-way links for '+connected.size+' parts and checked '+customParts.length+' custom designs.');
