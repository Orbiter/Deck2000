'use strict';

// Use the browser library in a separate realm as well as the Node adapter.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const api=require('../docs/lib/component-generators.js');
const {context,load,templates,checkCircuit,S,D,T}=require('./check_components.cjs');
const {database}=require('./check_infrastructure.cjs');

function families() {
  const fixed=id=>({id,reference:'helper'});
  const sizes=[[40,10],[40,20],[60,10]];
  const variants=sizes.map(([width,depth])=>({
    component:'fan_0'+width+'_0'+width+'_'+depth,parameters:{width,depth}
  }));
  for (const {component} of variants) assert.ok(D.definitions[component]);
  const fans={id:'fans',reference:'helper',generator:{type:'selection',version:1},
    parameters:{width:{type:'integer',unit:'mm'},depth:{type:'integer',unit:'mm'}},variants};
  const plate={id:'plate',generator:{type:'parametric',implementation:'plate',version:2},parameters:{
    width:{type:'number',minimum:10,maximum:100,step:5,unit:'mm'},
    count:{type:'integer',minimum:1,default:2},rim:{type:'boolean',default:false},
    finish:{type:'color',default:'#FFAA00'},offset:{type:'vector',size:3,default:[0,0,0]},
    surface:{type:'choice',choices:['plain','rough'],default:'plain'},
    holes:{type:'pattern',choices:['grid','edge'],optional:true},
    fan:{type:'component',choices:variants.map(v=>v.component),optional:true}
  }};
  const components=variants.map(v=>fixed(v.component));
  const {library,catalog}=vm.runInContext(`({catalog:DeckCatalog,library:DeckCatalog.create({
    files:partCatalog,descriptions:partDescriptions,assemblies:modelCatalog,mechanics:mechanicsCatalog,
    variants:variantCatalog,references:helperCatalog,wiring:{profile:id=>DeckPages.entries[id]?.wiring},
    previews:DeckPages.previews})})`,context);
  const registry=api.catalog(library,[fans,plate],{plate:({width,count})=>({span:width*count})});
  assert.deepEqual(registry.options('fans',{width:60}).depth.choices,[10]);
  assert.deepEqual(registry.options('fans',{depth:20}).width.choices,[40]);
  const fan=registry.resolve('fans',{width:40,depth:20});
  assert.equal(fan.component,'fan_040_040_20');
  const model=catalog.firstComponent(fan.reference,fan.component).model;
  assert.equal(model.instances[0].helper,'fan_040_040_20');
  assert.throws(()=>registry.patch('fans',{width:40,depth:20},{width:60}),/combination/);
  assert.throws(()=>registry.resolve('fans',{width:60,depth:20}),/combination/);
  assert.throws(()=>registry.resolve('fans',{width:60}),/Missing/);
  assert.throws(()=>registry.resolve(components[0].id,{width:40}),/Unknown parameter/);
  assert.throws(()=>api.create([...components,{...fans,variants:[...variants,variants[0]]}]),/Duplicate/);
  const unavailable={width:{type:'integer',default:60},depth:{type:'integer',default:20}};
  assert.throws(()=>api.create([...components,{...fans,parameters:unavailable}]),/default combination/);
  assert.throws(()=>api.create([...components,{...fans,
    parameters:{...fans.parameters,depth:{type:'integer',optional:true}}}]),/required scalar/);
  assert.throws(()=>api.create([...components,{...fans,variants:[
    {...variants[0],parameters:{width:40}}]}]),/Incomplete/);
  assert.throws(()=>api.create([fans]),/Unknown component/);
  assert.throws(()=>api.create([plate]),/Unknown generator/);
  assert.throws(()=>api.create([{...plate,generator:{...plate.generator,implementation:'toString'}}]),/Unknown generator/);
  assert.throws(()=>api.create([fixed('a'),fixed('a')]),/duplicate/);
  assert.throws(()=>registry.resolve('constructor'),/Unknown/);
  assert.throws(()=>registry.resolve('plate',JSON.parse('{"__proto__":{}}')),/Unknown/);
  const input={finish:'#FFAA00',width:20,offset:[0,-0,0]};
  const variant=registry.resolve('plate',input,2);
  assert.equal(variant.properties.span,40);
  assert.ok(Object.isFrozen(variant) && Object.isFrozen(variant.properties));
  assert.throws(()=>{variant.parameters.offset[0]=1;},TypeError);
  assert.throws(()=>{registry.describe('plate').parameters.count.default=12;},TypeError);
  input.offset[0]=42;
  plate.parameters.count.default=4;
  assert.deepEqual(variant.parameters.offset,[0,0,0]);
  assert.equal(registry.defaults('plate').count,2);
  assert.equal(variant.identity,registry.identity('plate',{width:20,finish:'#ffaa00'}));
  assert.notEqual(variant.identity,registry.identity('plate',{width:25}));
  assert.throws(()=>registry.resolve('plate',{width:20},1),/version/);
  for (const patch of [{width:11},{width:105},{width:'20'},{width:NaN},{width:Infinity},{rim:1},
      {count:1.5},{surface:'other'},{fan:'motor_sg90'},{holes:'custom'},{offset:[1,2]},
      {finish:'red'},{implementation:'plate'}])
    assert.throws(()=>registry.resolve('plate',{width:20,...patch}));
}

function catalog() {
  const registry=api.circuits(D),browser=vm.runInContext('DeckBoard.generators(DeckCircuitCatalog)',context);
  const ids=Object.keys(D.definitions);
  for (const id of ids) {
    assert.equal(registry.resolve(id).component,id);
    assert.equal(browser.identity(id),registry.identity(id));
  }
  const regulator='electronics_ams1117';
  assert.deepEqual(registry.defaults(regulator),{outputV:3.3});
  for (const v of [1.2,1.5,1.8,2.5,3.3,5])
    assert.equal(registry.resolve(regulator,{outputV:v}).parameters.outputV,v);
  assert.throws(()=>registry.resolve(regulator,{outputV:4}));
  assert.throws(()=>registry.patch(regulator,{outputV:5},{outputV:null}),/Missing/);
  assert.throws(()=>registry.patch('resistor',{},{outputV:null}),/Unknown/);
  assert.deepEqual(registry.patch('resistor',{powerW:.5,resistanceOhm:330},{powerW:null}),{resistanceOhm:330});
  assert.deepEqual(registry.resolve('resistor').parameters,{});
  for (const presets of [[],[0],[220,220],['330'],[NaN]]) {
    const field={type:'number',exclusiveMinimum:0,presets};
    assert.throws(()=>api.circuits({definitions:{test:{parameters:{value:field}}}}),/Invalid/);
  }
  let count=0;
  for (const doc of T.values()) for (const part of doc.instances) {
    const variant=registry.resolve(part.definition,part.parameters);
    assert.equal(variant.component,part.definition);
    assert.deepEqual(variant.parameters,{...part.parameters});
    count++;
  }
  console.log(ids.length+' circuit definitions · '+count+' unchanged instances in '+T.size+' circuits.');
}

function extensions() {
  const lib={definitions:{board:{}}};
  const original=api.circuits(lib);
  assert.equal(api.circuits(lib),original);
  lib.definitions.resistor=D.definitions.resistor;
  const expanded=api.circuits(lib);
  assert.equal(expanded.resolve('resistor',{resistanceOhm:330}).parameters.resistanceOhm,330);
  lib.definitions.resistor={};
  assert.throws(()=>api.circuits(lib).resolve('resistor',{resistanceOhm:330}),/Unknown parameter/);
  delete lib.definitions.resistor;
  assert.throws(()=>api.circuits(lib).resolve('resistor'),/Unknown component/);
  assert.throws(()=>original.resolve('resistor'),/Unknown component/);
}

async function roundTrip() {
  Object.assign(context,{Blob,EventTarget,Event,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})}});
  load('lib/workspace/vfs');
  load('lib/design-store');
  const {store,session}=vm.runInContext('({store:DeckDesignStore,session:DeckCircuitSession})',context);
  const vfs=new context.VirtualFileSystem(database());
  const library=store.open(vfs,'circuits',checkCircuit);
  const entry=await library.create('Generator test',templates.laboratory('divider'));
  const persistence=library.session(entry),edits=session.open(entry.data,{persistence});
  const [a,b]=edits.result.find('resistor'),pins=JSON.stringify(edits.data.circuit.links);
  const params={resistanceOhm:4700,powerW:.25,tolerancePercent:1};
  const original=edits.data;
  assert.throws(()=>edits.addComponent('resistor',{resistanceOhm:0}));
  assert.throws(()=>edits.updateComponent(a.id,{parameters:{tolerancePercent:101}}));
  assert.equal(edits.data,original);
  assert.ok(!edits.canUndo);
  edits.updateComponent(a.id,{parameters:params});
  assert.equal(edits.result.find('resistor')[1].parameters.resistanceOhm,1000);
  assert.ok(edits.undo() && edits.redo());
  assert.ok(await edits.save(),persistence.status);
  const saved=(await library.read(entry.data.id)).data;
  const [first,second]=saved.circuit.instances.filter(p=>p.definition==='resistor');
  assert.deepEqual({...first.parameters},params);
  assert.equal(second.id,b.id);
  assert.equal(JSON.stringify(saved.circuit.links),pins);
  const plan=S.planResolved(checkCircuit(saved)[0],D,false,saved.layout.simulation);
  assert.ok(!plan.problem,plan.problem);
  const branch=plan.routing.resistors.find(r=>r.id===first.id);
  assert.equal(branch.ohm,4700);
  assert.equal(branch.watts,.25);
  const blank=session.open(templates.blank());
  const id=blank.addComponent('resistor',params);
  const resistor=blank.data.circuit.instances.find(p=>p.id===id);
  assert.deepEqual({...resistor.parameters},params);
  assert.ok(blank.undo() && blank.redo());
  console.log('Generator selection, revision, validation, undo, VFS and simulated resistor properties verified.');
}

families();
catalog();
extensions();
roundTrip().catch(error=>{console.error(error);process.exitCode=1;});
