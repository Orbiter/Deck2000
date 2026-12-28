'use strict';

// Discovery must work before the circuit gallery, worker, meshes or VFS load.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {read,fixture}=require('./model_workspace_fixture.cjs');
const registry=vm.runInNewContext(read('lib/model-simulations.js')+';DeckModelSimulations');
const expected={
  'robot-duo':['walking','free-standing','fast-walk','obstacle-stop','center','balance'],
  'robot-stride':['walking'],chick:['hop'],'robot-twin-gripper':['grip'],
  'robot-pan-tilt':['pan-tilt','supply-sag'],
  rat01:['drive','sonar-stop'],'rat01-mini':['drive','sonar-stop'],'rat01-sprint':['drive','sonar-stop','push']
};
assert.deepEqual([...registry.sources].sort(),Object.keys(expected).sort());
const duo={source:'robot-duo'};
assert.throws(()=>{registry.select(duo,'balance').duo.leg.pushN=1;},/read only/);
for (const id of [null,'','__proto__','push',{template:'robot-duo'}])
  assert.throws(()=>registry.select(duo,id),/Unknown/);
assert.throws(()=>registry.sourceForTemplate('constructor'),/Unknown/);
assert.equal(registry.select({source:'constructor'}).kind,'mechanics');

const {context,templates,load,S,D,E,src,worker}=require('./check_components.cjs');
Object.assign(context,{Blob,EventTarget,document:{createElement:()=>({}),head:{append(s){s.onload();}}}});
for (const name of ['design-store','simulation/sync','circuit-creation']) load('lib/'+name);
const {catalog,models,make,designs}=vm.runInContext(
  '({catalog:DeckCatalog,models:modelCatalog,make:DeckCircuitCreation,designs:DeckDesignStore})',context);

// Exercise the live program beyond calibration, the first push and the
// obstacle. A valid startup alone cannot detect an unstable walking preset.
async function walking(id,plan,program) {
  const {routing}=E.prepare(plan,{continuous:true}).message;
  const test=await worker({...plan,routing},program);
  for (let i=0;i<800 && !test.frame.done && test.frame.now<8000;i++) await test.send('step');
  const frame=await test.send('stop');
  assert.equal(frame.failure,'',id);
  assert(!frame.leg.fallen,id);
  if (id==='obstacle-stop') {
    assert(frame.serial.some(row=>row.text.startsWith('Obstacle mm ')));
    assert.equal(frame.active,0);
    return;
  }
  assert.equal(frame.now,8000);
  assert.equal(frame.active,6);
  if (id==='center') assert(frame.servos.every(s=>s.min===1500 && s.max===1500));
  else assert(frame.leg.meanForwardMmS>0,id);
  if (id==='balance') assert(frame.trace.some(row=>row.pushN<0));
  if (id==='free-standing') assert(frame.trace.every(row=>!row.pushN));
}

async function execute(trial) {
  const {mode,path,source,configuration:{id},data:{circuit,layout:{simulation}}}=trial;
  const program=path.endsWith('.py')?{id:mode,custom:true,source}:await src.build(mode,path,source);
  assert(trial.states.length);
  for (const state of trial.states) {
    const plan=S.plan(circuit,D,state,false,simulation);
    assert(!plan.problem,plan.problem);
    assert.equal(plan.controller,trial.controller);
    assert.equal(plan.mode,mode);
    if (mode==='duo') {
      const {leg,guard,terrain}=plan.routing;
      assert(leg.cell);
      assert.equal(leg.support,['free-standing','balance'].includes(id)?'free':'spring');
      assert.equal(leg.highStep,id!=='fast-walk');
      assert.equal(plan.options.scale,id==='center'?0:id==='fast-walk'?1:.25);
      assert.equal(terrain.objects.length,id==='fast-walk'?0:4);
      assert.equal(!!guard,id==='obstacle-stop');
      assert.equal(source.includes('Obstacle mm'),!!guard);
      await walking(id,plan,program);
      continue;
    }
    if (id==='supply-sag') assert(simulation.power.sources[0].feedback);
    if (id==='push') assert.equal(simulation.terrain.objects[0].kind,'ball');
    const {frame}=await worker(plan,program);
    assert(frame.paused && (frame.mechanism?.length || frame.leg),id);
  }
}

async function catalogBuilds() {
  let total=0,runs=0;
  for (const item of fixture().entries) {
    const panels=[item,...Object.values(item.lidar||{})].flatMap(b=>b.blank?[b,b.blank]:[b]);
    for (const choice of item.withL9110S?panels.flatMap(b=>[b,item.withL9110S(b)]):panels) {
      total++;
      const {neutral,build}=choice.assembly,{model,sourceId:source}=neutral;
      const record={source,model,build};
      const {defaultId,configurations}=registry.describe(record);
      const ids=(expected[source]||[]).filter(id=>!build || (id!=='drive' && !build.includes('l9110s')));
      assert.deepEqual(Array.from(configurations,c=>c.id),[...ids,'mechanics'],source+' '+build);
      assert.equal(defaultId,!build && ids.length?ids[0]:'mechanics');
      assert.equal(registry.select(neutral).id,defaultId);
      assert.equal(registry.select({source,build}).id,defaultId);
      assert.equal(templates.forModel(record)?.id,registry.select(record).template);
      assert.equal(templates.forModel(record,'mechanics'),undefined);
      const wiring=await make.wiring(neutral,{build});
      const {assembly}=wiring.data.layout.simulation;
      assert.equal(assembly.model,model.id);
      assert.equal(assembly.build||'',build);
      assert(wiring.data.circuit.instances.some(p=>D.definitions[p.definition].breadboard));
      if (defaultId==='mechanics') {
        assert(wiring.blank && !wiring.source);
        assert.equal(wiring.data.circuit.instances.length,1);
        assert.equal(wiring.data.circuit.links.length,0);
        const [board]=wiring.data.circuit.instances;
        assert(assembly.bindings.every(({device,body})=>device===board.id &&
          assembly.bodies.find(b=>b.id===body)?.helper===board.definition));
        await assert.rejects(make.fromModel(neutral,{build}),/wiring|circuit/);
        if (build && expected[source]) assert.throws(()=>registry.select(record,'drive'),/wiring|circuit/);
      } else assert.equal(wiring.configuration.id,defaultId);
      for (const id of ids) {
        const trial=await make.fromModel(neutral,{build},id);
        assert.equal(trial.configuration.id,id);
        assert.equal(trial.data.source,registry.select(record,id).template);
        assert.equal(registry.sourceForTemplate(trial.data.source),source);
        const snapshot=trial.data.layout.simulation.assembly;
        assert.equal(snapshot.source,source);
        assert.equal(snapshot.build||'',build);
        assert(snapshot.bindings.every(b=>b.body));
        await execute(trial);
        runs++;
      }
    }
  }
  assert.equal(total,56);
  console.log(total+' model builds with editable breadboards · '+runs+' compatible configuration and build combinations executed.');
}

async function personal() {
  const record=designs.copy('models','My biped',{...duo,model:models[duo.source]});
  const snapshot=JSON.stringify(record),resolved=catalog.resolveModel(record.model,record.source);
  const a=await make.fromModel(resolved,{updated:37},'balance');
  const sim=a.data.layout.simulation;
  assert.equal(sim.assembly.model,record.id);
  assert.equal(sim.assembly.updated,37);
  sim.duo.leg.centers[0]=0;
  const b=await make.fromModel(resolved);
  assert.notEqual(a.data.id,b.data.id);
  assert.equal(b.configuration.id,'walking');
  assert(b.data.layout.simulation.duo.leg.centers[0]>0);
  assert.equal(JSON.stringify(record),snapshot);
  await assert.rejects(make.fromModel(resolved,{},'push'),/Unknown/);
  assert.equal(registry.select(record).id,'walking');
  assert.equal(registry.select({source:'rat01',model:{instances:[{helper:'electronics_l9110s'}]}}).kind,'mechanics');
  const {vfs}=fixture();
  const files=designs.open(vfs,'circuits',vm.runInContext('DeckCircuitSession.check',context));
  const sources=vm.runInContext('DeckSources',context);
  for (const source of registry.sources) {
    const owner=designs.copy('models','Personal '+source,{source,model:models[source]});
    const example=await make.fromModel(catalog.resolveModel(owner.model,source),{updated:42});
    const id=await make.keepModel(vfs,example);
    const {data}=await files.read(id);
    assert.equal(data.layout.simulation.assembly.model,owner.id,source);
    assert.equal(data.layout.simulation.assembly.source,source);
    assert(data.layout.simulation.followModel,source);
    const plan=S.plan(data.circuit,D,example.states[0],false,data.layout.simulation);
    assert(!plan.problem,plan.problem);
    const program=sources.open(vfs,id,plan),path=await program.read();
    assert(path.startsWith('/user_simulations/'+id+'/'),source);
    assert.equal(await program.source(path),example.source,source);
  }
  assert.equal((await files.list()).entries.length,registry.sources.length);
  console.log('Reopened private programs and assembly links for all eight personal controller models.');
  console.log('Verified source identity, revision, immutable defaults, isolated trials and invalid choices.');
}
catalogBuilds().then(personal).catch(error=>{console.error(error);process.exitCode=1;});
