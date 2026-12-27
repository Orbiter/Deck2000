'use strict';

// Exercise the offline planner and its real worker entry point.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,templates,S,P,B,D,worker,load,E,src,plan,nano,template}=require('../check_components.cjs');
vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
load('lib/laboratory');
const {lab,U,robot,O}=vm.runInContext(
  '({lab:DeckLab,U:DeckTolerance,robot:DeckRobotSettings,O:DeckOptimization})',context);
const near=(x,y)=>assert.ok(Number.isFinite(x) && Math.abs(x-y)<1e-8,x+' ≠ '+y);
const capture=(p,now,actions=[])=>E.finish(E.capture(p),{now,actions});
async function evaluate(p,replay,measure) {
  const {message}=E.prepare(p,{observation:{...measure,run:replay}});
  return (await worker(p,message.program,message.replay,message.measure)).frame;
}
async function sample(id,options={}) {
  const data=templates.get(id)?await templates.clone(id):templates.laboratory(id);
  const doc=data.circuit;
  const p=S.plan(doc,D,doc.states.at(-1),false,{...data.layout.simulation,...options});
  assert.ok(!p.problem,p.problem);
  return p;
}
module.exports={assert,near,capture,evaluate,sample,lab,U,robot,O,S,D,E,src,plan,nano,template};
