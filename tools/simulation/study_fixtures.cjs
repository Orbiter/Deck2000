'use strict';

// Exercise the offline planner and its real worker entry point.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,S,P,B,D,worker,load,E,src,plan,nano,template}=require('../check_components.cjs');
vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/circuit-designer');
load('lib/laboratory');
const {designer,lab,U,robot,O}=vm.runInContext(
  '({designer:DeckCircuitDesigner,lab:DeckLab,U:DeckTolerance,robot:DeckRobotSettings,O:DeckOptimization})',context);
const near=(x,y)=>assert.ok(Number.isFinite(x) && Math.abs(x-y)<1e-8,x+' ≠ '+y);
const capture=(p,now,actions=[])=>E.finish(E.capture(p),{now,actions});
async function evaluate(p,replay,measure) {
  const {message}=E.prepare(p,{observation:{...measure,run:replay}});
  return (await worker(p,message.program,message.replay,message.measure)).frame;
}
async function sample(id,options={}) {
  const data=['rc','rlc','nano-rc'].includes(id)?lab.transient(B,D,P,id):id==='divider'?lab.divider(B,D,P):
    await designer.clone(designer.sources().find(e=>e.id===id));
  const doc=data.circuit;
  const p=S.plan(doc,D,doc.states.at(-1),false,{...data.layout.simulation,...options});
  assert.ok(!p.problem,p.problem);
  return p;
}
module.exports={assert,near,capture,evaluate,sample,lab,U,robot,O,S,D,E,src,plan,nano,template};
