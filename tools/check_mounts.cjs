// Check helper and mount navigation against the same offline catalogs as index.html.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname,'../docs',file),'utf8');
const {catalog, references, mounts, mechanics, models} = vm.runInNewContext([
  read('parts/catalog.js'), read('helpers/catalog.js'), read('models/catalog.js'),
  read('lib/three.min.js'), read('lib/assembly.js'), read('lib/mechanics.js'), read('lib/mounts.js'), read('lib/catalog.js'),
  '({catalog:DeckCatalog.create({files:partCatalog,references:helperCatalog,assemblies:modelCatalog,'+
    'variants:variantCatalog,mechanics:mechanicsCatalog}), references:helperCatalog,'+
    'mounts:DeckMounts, mechanics:mechanicsCatalog, models:modelCatalog})'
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
  if (p.fitPart) checkPair(id,p.fitPart);
  for (const part of Object.keys(p.relatedParts || {})) checkPair(id,part);
  for (const option of p.mounts || (p.mount ? [p] : [])) {
    checkPair(id,option.mount);
    if (p.fitPart) checkPair(p.fitPart,option.mount);
    if (option.adapter) checkPair(option.adapter,option.mount);
  }
}
for (const id of parts.keys()) {
  if (id.startsWith('mount_')) assert.ok(connected.has(id),id+' has no helper');
}
for (const model of catalog.models.entries) {
  for (const {part} of model.bill.parts) {
    if (!part.startsWith('mount_')) continue;
    const links = parts.get(part).links?.filter(([,url]) => url === '#view=models&model='+model.id);
    assert.equal(links?.length,1,part+' should link once to '+model.id);
  }
}
// The moving bracket must mate at the pivot even in the angled example pose.
checkPair('motor_rds3218','moving-parts_rds3218_yoke');
const rails = ['left','left','right','right'];
const examples = {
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
console.log('Verified two-way links for '+connected.size+' parts.');
