'use strict';

const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const Store=require('../docs/lib/design-store.js');
const {fixture,read}=require('./model_workspace_fixture.cjs');
const app=fixture();
const {mechanism:M,pages,catalog,entries}=app;
const models=Store.open(app.vfs,'models',catalog.validatePersonalModel);
const source=entries.find(e=>e.id==='robot-pan-tilt');
const plain=x=>JSON.parse(JSON.stringify(x));
const joint=(m,id)=>m.joints.find(j=>j.child===id);
const body=(a,id)=>a.bodies.find(b=>b.id===id);
const near=(actual,expected)=>expected.forEach((v,i)=>assert(Math.abs(actual[i]-v)<1e-8,actual+' vs '+expected));
const capture=n=>M.captureResolved(n,[],pages);

function catalogBuilds() {
  const keys=['parent','joint-kind','axis','driver','pivot-x','pivot-y','pivot-z','min','max','travel',
    'body-mass','mass-source','apply-joint','revert-joint'];
  for (const page of ['deck2000_models','user_models','simulation','user_circuits','ide']) {
    const prefix=page.endsWith('models')?'model':'sim';
    const html=read(page+'.html');
    for (const key of keys) assert.equal(html.split('id="'+prefix+'-'+key+'"').length,2,page+' · '+key);
    assert(!html.includes('{{JOINT_FIELDS}}'));
  }
  let total=0;
  for (const item of entries) {
    const panels=[item,...Object.values(item.lidar||{})].flatMap(b=>b.blank?[b,b.blank]:[b]);
    for (const build of item.withL9110S?panels.flatMap(b=>[b,item.withL9110S(b)]):panels) {
      total++;
      const n=build.assembly.neutral;
      const snapshot=capture(n),rig=M.prepare(snapshot,[]);
      const mechanism=M.definition(n,snapshot);
      assert(!mechanism.joints.some(j=>j.child.includes('/')));
      const next=M.capture({...n.model,mechanism},n.sourceId,[],pages);
      assert.deepEqual(plain(M.prepare(next,[]).links),plain(rig.links),build.assembly.draftId);
      for (const j of snapshot.joints) if (j.pivot) near(joint(next,j.child).pivot,j.pivot);
    }
  }
  assert.equal(total,56);
  // An altered build can have the same model ID. Never reuse a replaced
  // component as a drive just because its instance name matches.
  const modified=plain(source.assembly.model);
  modified.instances.find(b=>b.id==='pan').helper='motor_n20';
  const a=M.capture(modified,source.id,[],pages);
  assert(!joint(a,'deck'));
  const grip=plain(entries.find(e=>e.id==='robot-twin-gripper').assembly.model);
  grip.instances=grip.instances.filter(b=>!['servo-b','horn-a'].includes(b.id));
  const detached=M.capture(grip,grip.id,[],pages);
  assert(!joint(detached,'claw-b'));
  assert(!joint(detached,'claw-a'));
}

function validation() {
  const model=plain(source.assembly.model),m=M.definition(source.assembly.neutral,capture(source.assembly.neutral));
  model.mechanism=plain(m);
  const good={body:'deck',grams:3.71,status:'estimated'};
  const check=fn=>{
    const bad=plain(model);
    fn(bad.mechanism);
    assert.throws(()=>M.validateModel(bad));
    assert.throws(()=>catalog.validatePersonalModel({model:bad,name:bad.name,source:bad.id}));
  };
  for (const field of [{driver:'camera'},{driver:'missing'},{axis:'A'},{travel:0},{limits:[0,0]},
    {limits:[1,3]},{parent:'camera'},{pivotLocal:[0,0]},{device:'pin'},{child:'other'}])
    check(m=>Object.assign(joint(m,'deck'),field));
  check(m=>m.joints.push({child:'pan',parent:'deck',kind:'fixed'}));
  check(m=>m.joints.push({...joint(m,'deck')}));
  check(m=>{joint(m,'deck').limits=[-5,0];m.joints.push({...joint(m,'deck'),child:'base',limits:[0,1]});});
  check(m=>{joint(m,'deck').parent='';m.joints.push({child:'pan',parent:'deck',kind:'fixed'});});
  for (const weights of [[good,good],[{...good,body:'unknown'}],[{...good,grams:0}],[{...good,status:'guess'}]])
    check(m=>{m.masses=weights;});
  check(m=>{m.bindings=[];});
  check(m=>{m.version=2;});
  M.validateModel(model);
  const checkCatalog=spawnSync('python3',['-B','-c',[
    'import json,sys',
    'from tools.update_models import validate',
    'model=json.load(sys.stdin)',
    'items=model["instances"]',
    'parts={p["part"]+s for p in items if "part" in p for s in (".obj",".stl")}',
    'helpers={p.get("helper") for p in items}',
    'with open("docs/parts/mechanics.json") as source: library=json.load(source)',
    'def run(): validate(model,model["id"],parts,helpers,set(),library)',
    'run()',
    'model["mechanism"]["masses"]=[{"body":"deck","grams":0,"status":"estimated"}]',
    'try: run()',
    'except ValueError as e: assert "positive grams" in str(e), e',
    'else: raise AssertionError("Invalid catalog mass was accepted")'
  ].join('\n')],{cwd:__dirname+'/..',input:JSON.stringify(model),encoding:'utf8'});
  assert.equal(checkCatalog.status,0,checkCatalog.stderr);
}

function revisions() {
  const data=Store.copy('models','Arm',{source:source.id,model:source.assembly.model});
  const n=catalog.resolveModel(data.model,source.id);
  const baseline=capture(n),original=plain(baseline);
  const mechanism=M.definition(n,baseline);
  const pan=data.model.instances.find(b=>b.id==='pan');
  Object.assign(pan,{position:[10,20,30],rotation:[0,0,90]});
  Object.assign(joint(mechanism,'deck'),{pivotLocal:[3,4,5],limits:[-8,4]});
  data.model.mechanism=mechanism;
  const after=M.capture(data.model,source.id,[],pages);
  near(joint(after,'deck').pivot,[6,23,35]);
  assert.deepEqual(plain(M.refresh(baseline,after,[])),plain(after));
  assert.deepEqual(plain(baseline),original);
  // A legacy experiment has no inherited-joint baseline. Retain its own
  // shaft setting when explicitly updating to new motor placements.
  delete original.modelJoints;
  joint(original,'deck').limits=[-5,5];
  body(original,'deck').mass={grams:8,status:'estimated'};
  body(original,'deck').override=true;
  const old=plain(original);
  const preserved=M.refresh(original,plain(after),[]);
  assert.deepEqual(joint(preserved,'deck').limits,[-5,5]);
  near(joint(preserved,'deck').pivot,[4.8,20,44.4]);
  assert.equal(body(preserved,'deck').mass.grams,8);
  assert.deepEqual(original,old);
  const stale=plain(baseline);
  body(stale,'pan').helper='motor_n20';
  assert.throws(()=>M.definition(n,stale),/geometry/);
  stale.source='other';
  assert.throws(()=>M.definition(n,stale));
  // The circuit inspector may reserialize the same fields in another order.
  const reordered=plain(baseline);
  reordered.joints=reordered.joints.map(j=>Object.fromEntries(Object.entries(j).reverse()));
  assert.deepEqual(plain(M.refresh(reordered,after,[])),plain(after));
  const modern=plain(baseline);
  joint(modern,'deck').limits=[-4,9];
  assert.deepEqual(joint(M.refresh(modern,after,[]),'deck').limits,[-4,9]);
}

async function fromScratch() {
  const part=source.assembly.model.instances.find(b=>b.id==='deck').part;
  const model={version:1,units:'mm',instances:[
    {id:'motor',helper:'motor_sg90',position:[5,10,20],rotation:[0,0,90]},
    {id:'arm',part,position:[5,10,30],rotation:[0,0,0]},
    {id:'load',part,position:[5,10,40],rotation:[0,0,0]}
  ]};
  const record=await models.create('From components',{model});
  const writer=models.session(record);
  const item=catalog.personalModel(record.data.model);
  item.assembly.persistence={bind() {},save:model=>writer.save({...writer.data,model})};
  const scene=await app.open(item);
  const ui=app.editorHost(),work=ui.open(item,scene);
  await work.ready;
  const {session}=work;
  const panel=ui.find('.model-mechanism'),el=key=>ui.find('#model-'+key);
  panel.open=true;
  panel.ontoggle();
  session.select('arm');
  assert.equal(el('joint-kind').value,'fixed');
  const inputs={'joint-kind':'revolute',parent:'motor',driver:'motor',axis:'Z',travel:'-90',
    'pivot-x':'1','pivot-y':'13','pivot-z':'25',min:'-10',max:'20'};
  for (const [key,value] of Object.entries(inputs)) el(key).value=value;
  el('apply-joint').click();
  assert.equal(ui.find('.mechanism-error').textContent,'');
  near(joint(session.data.mechanism,'arm').pivotLocal,[3,4,5]);
  session.select('load');
  el('parent').value='arm';
  el('body-mass').value='4.23';
  el('mass-source').value='estimated';
  el('apply-joint').click();
  const local=plain(joint(session.data.mechanism,'arm').pivotLocal);
  session.select('motor');
  session.set('rotation',2,180);
  session.set('position',0,10);
  assert.deepEqual(plain(joint(session.data.mechanism,'arm').pivotLocal),local);
  assert(await writer.flush());
  const retrieved=(await models.read(record.data.id)).data.model;
  const rig=M.prepare(M.capture(retrieved,retrieved.id,[],pages),[]);
  near(joint(rig,'arm').pivot,[7,6,25]);
  assert.equal(joint(rig,'arm').travel,-90);
  assert.deepEqual(plain(rig.links.find(l=>l.id==='arm').members),['arm','load']);
  assert.deepEqual(plain(body(rig,'load').mass),{grams:4.23,status:'estimated'});
  assert.equal(rig.bindings.length,0);
  work.close();
  await scene.view.loading;
  scene.close();
}

async function workspace() {
  const record=await models.create('My pan and tilt',{source:source.id,model:source.assembly.model});
  const writer=models.session(record);
  const item=catalog.personalModel(record.data.model,source);
  item.assembly.persistence={bind() {},save:model=>writer.save({...writer.data,model}),copy:writer.copy};
  const scene=await app.open(item);
  const ui=app.editorHost(),work=ui.open(item,scene);
  const {session}=work;
  await work.ready;
  const details=ui.find('.model-mechanism'),message=ui.find('.mechanism-error');
  const el=id=>ui.find('#model-'+id);
  const stats=()=>ui.find('.mechanism-stats').children.map(node=>node.textContent);
  const preview=()=>ui.find('.mechanism-fields').oninput({target:el('body-mass')});
  const before=plain(session.data);
  session.select('deck');
  details.open=true;
  details.ontoggle();
  assert.equal(message.textContent,'');
  assert.equal(el('driver').value,'pan');
  assert.equal(el('joint-kind').value,'revolute');
  const initial=stats();
  el('body-mass').value='13.8';
  el('mass-source').value='measured';
  preview();
  assert.match(stats()[0],/Draft/);
  assert.notEqual(stats()[1],initial[1]);
  assert.deepEqual(plain(session.data),before);
  el('revert-joint').click();
  assert.deepEqual(stats(),initial);
  el('body-mass').value='13.8';
  el('mass-source').value='measured';
  el('min').value='-5';
  el('apply-joint').click();
  assert.match(message.textContent,/stops/);
  assert(!session.canUndo);
  el('max').value='7';
  el('apply-joint').click();
  assert.equal(message.textContent,'');
  assert.equal(session.undoLabel,'mechanism');
  assert.equal(session.focusedId,'deck');
  const applied=plain(session.data);
  const mechanism=applied.mechanism;
  assert.deepEqual(mechanism.masses,[{body:'deck',grams:13.8,status:'measured'}]);
  assert.deepEqual(applied.mechanics,before.mechanics);
  assert.deepEqual(applied.instances,before.instances);
  assert.deepEqual(joint(mechanism,'deck').limits,[-5,7]);
  assert.match(ui.find('.model-mass').textContent,/13.8 g · measured/);
  assert(!Object.hasOwn(mechanism,'bindings'));
  assert(!Object.hasOwn(joint(mechanism,'deck'),'pivot'));
  session.undo();
  assert.deepEqual(plain(session.data),before);
  session.redo();
  assert.deepEqual(plain(session.data),applied);
  el('use-default').click();
  el('apply-joint').click();
  assert.equal(session.data.mechanism.masses.length,0);
  assert.deepEqual(stats(),initial);
  session.undo();
  session.selectMany(['pan','deck']);
  session.duplicate();
  const [pan,deck]=session.selection;
  const duplicate=joint(session.data.mechanism,deck);
  assert.equal(duplicate.driver,pan);
  assert.equal(duplicate.parent,pan);
  assert.equal(session.data.mechanism.masses.find(m=>m.body===deck).grams,13.8);
  session.select(pan);
  session.remove();
  assert(!joint(session.data.mechanism,deck));
  session.undo();
  session.undo();
  assert.deepEqual(plain(session.data),applied);
  session.select('deck');
  session.remove();
  assert.equal(session.data.mechanism.masses.length,0);
  assert(!session.data.mechanism.joints.some(j=>j.child==='deck'||j.parent==='deck'));
  session.undo();
  await scene.view.loading;
  ui.button('download').click();
  assert.deepEqual(JSON.parse(await work.exported.blob.text()),applied);
  assert(await writer.flush());
  const restored=(await models.read(record.data.id)).data;
  assert.deepEqual(restored.model,applied);
  const savedCopy=await session.copy('Independent');
  const copied=(await models.read(savedCopy.data.id)).data;
  assert.deepEqual(copied.model.mechanism,mechanism);
  const copy=catalog.personalModel(copied.model,source);
  const rig=M.prepare(capture(copy.assembly.neutral),[]);
  assert.equal(body(rig,'deck').mass.grams,13.8);
  assert.equal(body(rig,'deck').mass.status,'measured');
  assert.deepEqual(plain(joint(rig,'deck').limits),[-5,7]);
  assert.equal(app.storage.size,0);

  // Now introduce an independent legacy circuit. Listing cannot change
  // either file. Adoption transfers only the joints, never its loads.
  app.script('lib/workspace/files.js');
  app.script('lib/design-store.js');
  app.lookup('window').vfsReady=Promise.resolve(app.vfs);
  const circuits=Store.open(app.vfs,'circuits',()=>{});
  const assembly=plain(capture(session.resolved));
  delete assembly.modelJoints;
  const hinge=joint(assembly,'deck');
  Object.assign(hinge,{kind:'prismatic',travel:12,limits:[-2,3]});
  Object.assign(body(assembly,'deck'),{override:true,mass:{grams:80,status:'estimated'}});
  assembly.bindings.push({device:'servo',body:'pan'});
  const circuit=await circuits.create('Earlier run',{circuit:{},layout:{simulation:{assembly}}});
  await el('find-circuits').click();
  assert.equal(message.textContent,'');
  assert.equal(el('circuit').value,circuit.data.id);
  assert.deepEqual(plain(session.data),applied);
  el('adopt').click();
  assert.match(message.textContent,/Adopted/);
  assert.equal(joint(session.data.mechanism,'deck').kind,'prismatic');
  assert.deepEqual(plain(session.data.mechanism.masses),mechanism.masses);
  assert.equal(session.data.mechanism.bindings,undefined);
  assert.deepEqual((await circuits.read(circuit.data.id)).data,circuit.data);
  session.undo();
  assert.deepEqual(plain(session.data),applied);
  assert(await writer.flush());
  work.close();
  await scene.view.loading;
  scene.close();
}

function localDraft() {
  const session=app.drafts.workspace(source.assembly,false);
  assert(!session.editable);
  const m=M.definition(session.resolved,capture(session.resolved));
  m.masses.push({body:'camera',grams:12,status:'estimated'});
  session.setMechanism(m);
  const reopened=app.freshDrafts().draftFor(source.assembly);
  assert.deepEqual(plain(reopened.data.mechanism),plain(m));
  assert.equal(source.assembly.model.mechanism,undefined);
  session.undo();
  assert.equal(app.freshDrafts().draftFor(source.assembly).data.mechanism,undefined);
}

async function main() {
  catalogBuilds();
  validation();
  revisions();
  await fromScratch();
  await workspace();
  localDraft();
  console.log('Verified reusable model mechanics, catalog validation, pivots, masses, undo, export, storage, copies and explicit circuit adoption.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
