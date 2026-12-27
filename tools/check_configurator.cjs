'use strict';

const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,D,T}=require('./check_components.cjs');
const {page}=require('./simulation/editor_page.cjs');
const {document,Option,Element}=page('user_circuits.html');
Object.assign(context,{document,Option});
const {ui,api,helpers,library,first}=vm.runInContext(`({
  ui:DeckComponentConfigurator,api:DeckComponentGenerators,helpers:helperCatalog,
  first:DeckCatalog.firstComponent,library:DeckCatalog.create({
    files:partCatalog,descriptions:partDescriptions,assemblies:modelCatalog,mechanics:mechanicsCatalog,
    variants:variantCatalog,references:helperCatalog,wiring:{profile:id=>DeckPages.entries[id]?.wiring},
    previews:DeckPages.previews})})`,context);
const registry=api.circuits(D);
const field=(root,key)=>root.querySelectorAll('[data-parameter]').find(n=>n.dataset.parameter===key);
const control=(root,key,tag='input')=>field(root,key).querySelectorAll(tag)[0];
const put=(input,value)=>{input.value=String(value);input.emit('change');};
const dialog=()=>document.body.querySelectorAll('dialog')[0];
const submit=()=>dialog().querySelectorAll('form')[0].emit('submit');
const params=result=>JSON.parse(JSON.stringify(result.variant.parameters));

function existing() {
  let total=0;
  for (const doc of T.values()) for (const p of doc.instances) {
    if (!ui.available(registry,p.definition,p.parameters)) continue;
    const root=new Element();
    const form=ui.mount(root,registry,p.definition,{values:p.parameters});
    const result=form.read();
    assert.ok(result,p.definition);
    assert.deepEqual(params(result),{...p.parameters},p.definition);
    assert.deepEqual(Object.keys(result.changes),[],p.definition);
    total++;
  }
  assert.ok(total>1000);
  console.log(total+' configured instances preserved across '+T.size+' circuits.');
}
function typed() {
  const def={id:'plate',generator:{type:'parametric',version:1,implementation:'plate'},parameters:{
    copies:{type:'integer',minimum:1,step:1,default:2},tint:{type:'color',optional:true},
    rounded:{type:'boolean',default:false},base:{type:'component',choices:['wheel']},
    pattern:{type:'pattern',choices:['rect','cross']},offset:{type:'vector',size:3,unit:'mm',optional:true}
  }};
  const set=api.create([{id:'wheel',name:'Wheel'},def],{plate:values=>values});
  const root=new Element(),form=ui.mount(root,set,'plate');
  assert.equal(form.read(),undefined);
  put(control(root,'base','select'),'wheel');
  put(control(root,'pattern','select'),'cross');
  const cells=field(root,'offset').querySelectorAll('input');
  put(cells[0],1);
  assert.equal(form.read(),undefined);
  put(cells[1],0);
  put(cells[2],-9);
  const copies=control(root,'copies');
  put(copies,2.1);
  assert.equal(form.read(),undefined);
  put(copies,3);
  assert.deepEqual(params(form.read()),{copies:3,rounded:false,offset:[1,0,-9],pattern:'cross',base:'wheel'});
  const [color,use]=field(root,'tint').querySelectorAll('input');
  use.checked=true;
  use.emit('change');
  put(color,'#ffbbaa');
  put(control(root,'rounded','select'),'true');
  assert.equal(params(form.read()).tint,'#ffbbaa');
  assert.equal(params(form.read()).rounded,true);
  form.reset();
  assert.ok(!use.checked && color.disabled);
  assert.equal(form.read(),undefined);
  assert.equal(copies.value,'2');
}
async function electronics() {
  const config=ui.circuit(registry,id=>id),inserted=[];
  const add=(id,parameters)=>inserted.push({id,parameters});
  config.insert('motor_sg90',add);
  assert.equal(inserted[0].id,'motor_sg90');
  assert.ok(!dialog());
  config.insert('capacitor',add);
  const cap=control(dialog(),'capacitanceF');
  const units=control(dialog(),'capacitanceF','select');
  assert.equal(units.value,'-6');
  put(cap,100);
  put(units,-9);
  assert.equal(cap.value,'100000');
  put(units,0);
  assert.equal(cap.value,'0.0001');
  put(control(dialog(),'ratingV'),16);
  await submit();
  assert.deepEqual({...inserted[1].parameters},{capacitanceF:.0001,ratingV:16});
  config.insert('electronics_ams1117',add);
  const choice=control(dialog(),'outputV','select');
  assert.equal(choice.value,'3.3');
  put(choice,'');
  await submit();
  assert.ok(dialog().open);
  put(choice,1.8);
  await submit();
  assert.deepEqual({...inserted[2].parameters},{outputV:1.8});
  const root=new Element(),original=Object.freeze({powerW:.25,resistanceOhm:6800});
  const form=config.mount(root,{definition:'resistor',parameters:original});
  const number=control(root,'resistanceOhm');
  assert.equal(number.value,'6.8');
  put(control(root,'powerW'),'');
  assert.deepEqual({...form.read().changes},{powerW:null});
  put(number,'');
  assert.ok(form.read().unfinished);
  form.reset();
  assert.deepEqual(params(form.read()),{...original});
  number.validity={badInput:true};
  assert.equal(form.read(),undefined);
  assert.equal(number['aria-invalid'],'true');
}
async function fans() {
  const [family]=api.modelFamilies(helpers);
  const members=Object.values(library).flatMap(l=>l.entries).filter(e=>helpers[e.id]?.placement?.kind==='fan');
  assert.equal(members.length,13);
  assert.equal(family.variants.length,members.length);
  const selected=[];
  const picker=ui.models(library,helpers,id=>'previews/'+id+'.webp',variant=>selected.push(variant));
  for (const item of members) {
    const details=new Element(),el={querySelector:s=>{assert.equal(s,'.details');return details;}};
    picker.prepare({el,item});
    picker.prepare({el,item});
    assert.equal(details.children.length,1);
    const button=details.firstChild;
    button.click();
    assert.ok(dialog().open);
    const frame=control(dialog(),'frame','select'),depth=control(dialog(),'depth','select');
    const [x,y,z]=helpers[item.id].placement.size;
    assert.equal(frame.value,x+' × '+y);
    assert.equal(depth.value,String(z));
    put(frame,'40 × 40');
    put(depth,20);
    put(frame,'140 × 150');
    assert.equal(depth.value,'');
    assert.deepEqual(depth.options.map(o=>o.value),['','25']);
    await submit();
    assert.ok(dialog().open);
    put(depth,25);
    await submit();
    const chosen=selected.pop();
    assert.equal(first(chosen.reference,chosen.component).model.instances[0].helper,'fan_140_150_25');
    button.click();
    dialog().emit('cancel');
    assert.ok(!dialog() && !selected.length);
    picker.add(item);
    assert.equal(selected.pop().component,item.id);
  }
  console.log('Verified all '+members.length+' fan sizes, filtering, preview selection, cancellation and exact model references.');
}
(async()=>{
  existing();
  typed();
  await electronics();
  await fans();
  console.log('Verified typed inputs, unit changes, sparse drafts, reset, invalid submissions and fixed one-click insertion.');
})().catch(error=>{console.error(error);process.exitCode=1;});
