'use strict';
// Classic file:// scripts share one global scope. Verify the dependency
// convention even for declarations used only inside a deferred callback.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const modules=require('../docs/lib/simulation/modules.js');
const docs=path.resolve(__dirname,'../docs');
const dir='lib/simulation/';
const read=name=>fs.readFileSync(path.join(docs,name+'.js'),'utf8');

function dependencies() {
  const names=[dir+'modules',...modules.engine,...modules.editor];
  const files=fs.readdirSync(path.join(docs,dir)).filter(f=>f.endsWith('.js')).map(f=>dir+f.slice(0,-3));
  assert.deepEqual(names.slice().sort(),files.sort(),'Register each simulation script exactly once in modules.js');
  const owners=new Map(),references=new Map();
  for (const name of names) {
    // Deck-prefixed identifiers are reserved for shared globals. This is
    // a source convention, not a parser for arbitrary JavaScript or Python.
    const code=read(name).replace(/^\s*\/\/.*$/gm,'');
    const declarations=code.matchAll(/^(?:const|class|(?:async )?function) (Deck[A-Z]\w*)\b/gm);
    for (const [,id] of declarations) {
      assert.ok(!owners.has(id),id+' declared in '+owners.get(id)+' and '+name);
      owners.set(id,name);
    }
    references.set(name,new Set(code.match(/\bDeck[A-Z]\w*/g)));
    function exclude(pattern) {
      const match=code.match(pattern);
      if (match) assert.fail(name+' must not depend on '+match[0]);
    }
    if (modules.engine.includes(name)) {
      exclude(/\b(?:window|localStorage|indexedDB)\.\w+|\bdocument\.(?:getElementById|createElement|querySelector)\b/);
    }
    if (name!==dir+'workers') exclude(/\bnew\s+Worker\s*\(|\bURL\.createObjectURL\s*\(/);
    if (name!==dir+'engine') exclude(/\bDeckCircuit\.resolve\b|\bDeckFirmware\.worker\b/);
    if (name!==dir+'experiment') exclude(/\bDeckSimulation\.workerSource\b/);
  }
  const external=new Set(['DeckCircuit','DeckBoard','DeckCapabilities','DeckCircuitCatalog',
    'DeckCatalog','DeckLoadMicroPython','DeckFiles','DeckPages','DeckPlacement','DeckResources']);
  const views=new Set(['DeckCircuitDesigner','DeckDesignStore','DeckFootprints','DeckLab']);
  const loaded=new Set();
  for (const [name,ids] of references) {
    loaded.add(name);
    for (const id of ids) {
      const provider=owners.get(id);
      if (provider) assert.ok(loaded.has(provider),name+' uses '+id+' before '+provider+' in modules.js');
      else assert.ok(external.has(id) || modules.editor.includes(name) && views.has(id),name+' depends on unknown or editor-only '+id);
    }
  }
  return owners.size;
}

// Exercise a common controller-to-servo circuit without a DOM, workspace,
// model geometry, MicroPython binary, worker factory or wall clock. Reopen
// plain JSON in a different realm so no cached plan or closure can survive.
function headless() {
  const context=vm.createContext({structuredClone,Date:undefined});
  vm.runInContext('Math.random=()=>{throw Error("Use deterministic simulation inputs.")}',context);
  for (const file of ['lib/circuit','lib/capabilities','lib/board','circuits/catalog','circuits/motor_sg90',...modules.engine])
    vm.runInContext(read(file),context,{filename:file+'.js'});
  return vm.runInContext('({circuit:DeckCircuit,board:DeckBoard,library:DeckCircuitCatalog,docs:DeckCircuitDocuments,'+
    'profiles:DeckCapabilities,simulation:DeckSimulation,experiment:DeckExperiment})',context);
}

function isolation() {
  const a=headless(),b=headless();
  for (const {id,kind} of a.profiles.controllers) {
    const doc=a.board.create(a.library,a.docs.get(id+'--motor_sg90')).circuit;
    const before=JSON.stringify(doc),view=a.circuit.resolve(doc,a.library,doc.states[0]);
    const plan=a.simulation.planResolved(view,a.library);
    assert.ok(!plan.problem,id+' · '+plan.problem);
    assert.equal(plan.mode,kind,id);
    assert.equal(plan.resolved,view);
    const {snapshot,message}=a.experiment.prepare(plan,{step:true});
    const saved=JSON.parse(JSON.stringify(a.experiment.finish(snapshot,{now:100,actions:[]})));
    const rebuilt=b.experiment.rebuild(saved.snapshot);
    const replay=b.experiment.prepare(rebuilt,{step:true,replay:saved}).message;
    assert.deepEqual(structuredClone(replay),structuredClone({...message,replay:saved.run}),id);
    assert.deepEqual([...plan.channels.outputs.keys()],[...rebuilt.channels.outputs.keys()],id);
    assert.equal(JSON.stringify(doc),before,id);
  }
  return a.profiles.controllers.length;
}

console.log('Verified '+modules.engine.length+' headless and '+modules.editor.length+' view scripts, '+
  dependencies()+' shared declarations and independent replay planning for '+isolation()+' controllers.');
