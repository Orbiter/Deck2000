// Resolve the same graph as the offline editor. No guessed material properties.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const docs = path.join(__dirname,'../docs');
const context = vm.createContext({});
for (const name of ['three.min','assembly','mechanics']) {
  vm.runInContext(fs.readFileSync(path.join(docs,'lib',name+'.js'),'utf8'),context);
}
const mechanics = vm.runInContext('DeckMechanics',context);

function report(model,library) {
  if (model.version !== 1 || model.units !== 'mm' || !Array.isArray(model.instances) || !model.instances.length)
    throw Error('Expected a v1 assembly in millimeters.');
  const ids = new Set();
  for (const item of model.instances) {
    if (ids.has(item.id) || !item.id || !!item.part === !!item.helper ||
        ![item.position,item.rotation].every(v => Array.isArray(v) && v.length===3 && v.every(Number.isFinite)))
      throw Error('Invalid or duplicate instance ' + item.id);
    ids.add(item.id);
  }
  const resolved = mechanics.resolve(model,library);
  if (resolved.issues.length) throw Error(resolved.issues.map(i => i.message).join('\n'));
  const missing = [];
  const bodies = [...model.instances,...resolved.pieces].map(item => {
    const key = item.part || item.helper;
    const properties = item.variant ? null : library.bodies[key] || null;
    if (!properties) missing.push(item.id + ' · material, mass, center of mass and inertia');
    return {id:item.id,asset:key,variant:item.variant || null,position:item.position,rotation:item.rotation,properties};
  });
  for (const joint of resolved.connections) {
    if (!joint.properties) missing.push(joint.id + ' · preload, friction, stiffness and failure limits');
    if (library.hardware[joint.insert].qualification !== 'qualified') missing.push(joint.id + ' · qualified insert and installation');
  }
  return {version:1,model:model.id,units:{length:'mm',angle:'deg',mass:'kg',force:'N',inertia:'kg m²'},
    bodies,connections:resolved.connections,warnings:resolved.warnings,missing,simulationReady:false,
    scope:'Declared joints only. Loads, supports, contacts and a validated solver model are still required.'};
}

if (require.main === module) {
  try {
    const arg = process.argv[2];
    if (!arg) throw Error('Usage: node tools/check_mechanics.cjs PATH/TO/model.json');
    const [model,library] = arg === '--stdin' ? JSON.parse(fs.readFileSync(0,'utf8')) :
      [JSON.parse(fs.readFileSync(arg,'utf8')),require('../docs/parts/mechanics.json')];
    const result = report(model,library);
    if (arg !== '--stdin') console.log(JSON.stringify(result,null,2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {mechanics, report};
