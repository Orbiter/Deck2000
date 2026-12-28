'use strict';

// Exercise the real catalog, placement, planner and transactional VFS.
// The resource loader here acknowledges scripts already loaded by the fixture.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,templates,checkCircuit,load,plan,src,D,nano,pico,B,P}=require('./check_components.cjs');
const {database}=require('./check_infrastructure.cjs');
const requests=[];
Object.assign(context,{Blob,EventTarget,IDBKeyRange:{bound:(lower,upper)=>({lower,upper})},
  document:{createElement:()=>({}),head:{append(s){requests.push(s.src);s.onload();}}}});
for (const name of ['workspace/vfs','design-store','wiring','simulation/sync','circuit-creation']) load('lib/'+name);
const {creation,designs,firmware}=vm.runInContext('({creation:DeckCircuitCreation,designs:DeckDesignStore,firmware:DeckFirmware})',context);
const workspace=()=>new context.VirtualFileSystem(database());
const open=vfs=>designs.open(vfs,'circuits',checkCircuit);
const ids=items=>Array.from(items,x=>x.id).sort();
const grouped=programmable=>[...templates.exampleGroups({programmable}).values()].flat();
const servo=nano+'--motor_sg90';

async function inventory() {
  const sources=templates.sources(),all=ids(sources);
  assert.equal(new Set(all).size,all.length);
  assert.deepEqual(ids(grouped(false)).concat(templates.motion).sort(),all);
  assert.deepEqual(ids(grouped(true)),ids(sources.filter(e=>e.programmable)));
  for (const item of sources) {
    assert.equal(item,templates.get(item.id));
    assert.ok(Object.isFrozen(item) && item.label && item.name && item.info,item.id);
    assert.equal(item.programmable,!D.entries[item.id]?.fixture,item.id);
    if (item.kind==='catalog') assert.equal(item.guide,D.entries[item.id].guide);
  }
  assert.equal(templates.forModel({source:'robot-pan-tilt',model:{instances:[]}}).id,'simulation-pan-tilt');
  assert.equal(templates.forModel({source:'rat01',model:{instances:[{helper:'electronics_l9110s'}]}}),undefined);
  assert.ok(templates.get(templates.blink).programmable);
  const vfs=workspace();
  for (const id of ['','__proto__','constructor','../models',null,{id:servo,bundle:'other'}]) {
    await assert.rejects(templates.clone(id),/Unknown/);
    await assert.rejects(creation.studio(vfs,id,new Set()),/no programmable/);
  }
  const fixture=sources.find(item=>!item.programmable);
  await assert.rejects(creation.studio(vfs,fixture.id,new Set()),/no programmable/);
  await assert.rejects(templates.starter('not-a-starter'),/Unknown/);
  assert.deepEqual(requests,[]);
  const store=open(vfs);
  assert.equal((await store.list()).entries.length,0);
  const blank=await creation.personal(vfs,'Empty board');
  const data=(await store.read(blank.id)).data;
  assert.equal(data.circuit.instances.length,1);
  assert.equal(data.layout.simulation.components,true);
  const original=await creation.personal(vfs,'Original',{id:servo,bundle:'not-a-bundle'});
  const saved=(await store.read(original.id)).data;
  const copy=await creation.personal(vfs,'Copy',{data:saved});
  const next=(await store.read(copy.id)).data;
  assert.notEqual(copy.id,original.id);
  assert.equal(next.source,servo);
  assert.deepEqual(next.layout,saved.layout);
  assert.deepEqual({...next.circuit,id:saved.id},{...saved.circuit});
  assert.deepEqual(requests,['circuits/'+D.entries[servo].bundle+'.js']);
  const esp='electronics_esp32_s3_devkitc_1',oled=esp+'--display_ssd1306_096';
  const full='electronics_breadboard_830';
  for (const id of [oled,'simulation-lux-esp32_s3_devkitc_1','simulation-power-pixels']) {
    const data=await templates.clone(id);
    assert.equal(data.circuit.instances.find(P.isBoard).definition,full,id);
    checkCircuit(data);
  }
  const trial=await creation.trial(oled);
  assert.equal(trial.data.circuit.instances.find(P.isBoard).definition,full);
  const copyId=await creation.personal(vfs,'ESP32 and OLED',{id:oled});
  const reopened=(await store.read(copyId.id)).data;
  assert.deepEqual(structuredClone(reopened.circuit.links),structuredClone(trial.data.circuit.links));
  assert.equal(reopened.circuit.instances.find(P.isBoard).definition,full);
  assert.equal(saved.circuit.instances.find(P.isBoard).definition,B.board);
  console.log(all.length+' immutable circuit templates · '+grouped(true).length+' programmable examples · lazy blank and personal copies.');
}

async function starters() {
  const expected=['simulation-pan-tilt',templates.motion,'robot-duo','simulation-rover-sprint',
    'simulation-pico-obstacle','rc','rlc','nano-rc','divider'];
  assert.deepEqual(Array.from(templates.starters,item=>item.id),expected);
  for (const {id,scene} of templates.starters) {
    const data=await templates.starter(id);
    checkCircuit(data);
    const settings=data.layout.simulation;
    const p=plan(data.circuit,settings);
    assert.ok(!p.problem,id+' · '+p.problem);
    if (scene) {
      const ball=settings.terrain.objects[0];
      assert.equal(ball.kind,'ball');
      assert.equal(ball.vx,scene==='push'?0:570);
      assert.equal((await templates.clone(id)).layout.simulation.terrain,undefined);
    }
    if (id==='robot-duo') assert.ok(settings.duo.leg);
    if (id==='rlc') assert.equal(settings.electrical.windings[0].mH,1000);
    const first=JSON.stringify(data);
    data.circuit.instances.pop();
    assert.equal(JSON.stringify(await templates.starter(id)),first,id);
  }
  console.log('Verified independent workbench projects, robot settings, moving scenes and laboratory circuits.');
}

async function studio() {
  const vfs=workspace(),store=open(vfs);
  const first=templates.get(templates.blink),names=new Set([first.label,first.label+' (2)']);
  const plain=await creation.studio(vfs,first.id,names);
  assert.equal((await store.read(plain.id)).data.name,first.label+' (3)');
  await assert.rejects(creation.studio(vfs,pico+'--motor_sg90',names,true),/no supported guide/);
  assert.equal((await store.list()).entries.length,1);
  const full=process.argv.includes('--full');
  const examples=full?ids(grouped(true)):[first.id,servo,nano+'--display_max7219_8x8',pico+'--motor_sg90','robot-duo','simulation-pan-tilt',
    'simulation-pico-obstacle','simulation-serial-servo','simulation-rover-sprint','simulation-power-pixels'];
  let count=0,guides=0;
  for (const id of examples) {
    const sketch=await templates.guideSketch(id);
    for (const guide of sketch?[false,true]:[false]) {
      // Use a clean workspace for each example, as on first use.
      const db=workspace();
      const project=await creation.studio(db,id,new Set(),guide);
      const data=(await open(db).read(project.id)).data;
      assert.equal(data.source,id);
      const p=plan(data.circuit,data.layout.simulation);
      assert.equal(project.state,p.resolved.state,id);
      const link=src.open(db,project.id,p),file=await link.read();
      assert.ok(file.startsWith('/user_simulations/'+project.id+'/'),id);
      const text=await link.source(file);
      if (guide) {
        guides++;
        assert.equal(text,sketch);
        assert.equal(data.layout.simulation.components,true);
        assert.equal(text,(await creation.trial(id)).source);
      } else {
        count++;
        assert.equal(text,src.normalize(firmware.program(p.mode,p.routing).source),id);
      }
    }
  }
  assert.ok(guides>0);
  console.log(count+' Code Studio examples and '+guides+' guide sketch'+(guides===1?'':'es')+' reopened with private assigned programs.');
}

(async()=>{await inventory();await starters();await studio();})().catch(error=>{console.error(error);process.exitCode=1;});
