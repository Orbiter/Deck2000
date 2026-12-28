'use strict';

const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,load,D,T,templates,B,template,plan,worker,nano,src}=require('./check_components.cjs');
const {page}=require('./simulation/editor_page.cjs');
const {document,Option,Element}=page('user_circuits.html');
Object.assign(context,{document,Option});
load('lib/board-view');
const {view,session,footprint}=vm.runInContext(
  '({view:DeckBoardView,session:DeckCircuitSession,footprint:DeckFootprints.resistor})',context);
const registry=B.generators(D);
const render=(resistanceOhm,tolerancePercent,powerW)=>{
  const values={};
  if (resistanceOhm!==undefined) values.resistanceOhm=resistanceOhm;
  if (tolerancePercent!==undefined) values.tolerancePercent=tolerancePercent;
  if (powerW!==undefined) values.powerW=powerW;
  const variant=registry.resolve('resistor',values);
  assert.deepEqual({...variant.properties.electrical},values);
  return variant.properties.visual;
};
const stripes=svg=>Array.from(svg.matchAll(/data-band="(\w+)"/g),m=>m[1]);
const names=(...args)=>stripes(render(...args).svg);
// Two worked examples on Vishay chart 49411, then independent checks of
// repeated digits, leading zeros after the decimal point and both metals.
assert.deepEqual(names(560000,5),['Green','Blue','Yellow','Gold']);
assert.deepEqual(names(237,1),['Red','Orange','Violet','Black','Brown']);
assert.deepEqual(names(4700,5),['Yellow','Violet','Red','Gold']);
assert.deepEqual(names(4700,1),['Yellow','Violet','Black','Brown','Brown']);
assert.deepEqual(names(.22,10),['Red','Red','Silver','Silver']);
assert.deepEqual(names(2.2,5),['Red','Red','Gold','Gold']);
assert.deepEqual(names(1,.1),['Brown','Black','Black','Silver','Violet']);
assert.deepEqual(names(.1,1),['Brown','Black','Silver','Brown']);
assert.deepEqual(names(1000,20),['Brown','Black','Red']);
assert.match(render(1000,20).note,/±20%/);
assert.ok(!render(1000,20).unknown);
assert.equal(render(4700,5,.125).svg,render(4700,5,1).svg);
assert.match(render(4700,5,.125).description,/0\.125 W/);
for (const tolerance of [undefined,3,7.5]) {
  const visual=render(330,tolerance);
  assert.deepEqual(stripes(visual.svg),['Orange','Orange','Brown']);
  assert.ok(visual.unknown && visual.svg.includes('stroke-dasharray'));
  assert.doesNotMatch(visual.description,/±20%/);
}
assert.equal(render().svg,footprint.svg.slice(footprint.svg.indexOf('>')+1,-4));
assert.deepEqual(names(),[]);
for (const ohms of [.001,.099,1.2345,1.0000000000000002,4321,1e12]) {
  const visual=render(ohms,1);
  assert.deepEqual(stripes(visual.svg),[]);
  assert.match(visual.note,/No exact/);
}
for (const invalid of [-1,0,Infinity,NaN,'220']) assert.throws(()=>render(invalid,5));
const digits='Black Brown Red Orange Yellow Green Blue Violet Grey White'.split(' ');
const multipliers=['Silver','Gold',...digits];
const toleranceColors=[[.05,'Grey'],[.1,'Violet'],[.25,'Blue'],[.5,'Green'],[1,'Brown'],
  [2,'Red'],[5,'Gold'],[10,'Silver']];
for (const [t,color] of toleranceColors) assert.equal(names(1000,t).at(-1),color);
// Reconstruct the value from the actual painted stripes, independently of
// the generator's chosen band count and visible legend.
let checked=0;
for (let exponent=-2;exponent<=9;exponent++) for (let n=10;n<=999;n++) {
  const ohms=Number(n+'e'+exponent);
  const bands=names(ohms,n<100?5:1);
  assert.equal(bands.pop(),n<100?'Gold':'Brown');
  const power=multipliers.indexOf(bands.pop())-2;
  const decimal=bands.map(b=>digits.indexOf(b)).join('');
  assert.equal(Number(decimal+'e'+power),ohms);
  checked++;
}

const instances=[...T.values()].flatMap(c=>c.instances).filter(p=>p.definition==='resistor');
for (const p of instances) {
  const {visual}=registry.resolve(p.definition,p.parameters).properties;
  assert.ok(visual.bands.length>=3);
  assert.equal(!!visual.unknown,p.parameters.tolerancePercent===undefined);
}
assert.deepEqual(structuredClone(footprint.pins),{'1':[10,9],'2':[90,9]});
const edits=session.open(templates.laboratory('divider'));
const [first,second]=edits.result.find('resistor');
const before=JSON.stringify(edits.data.circuit.links);
const svg=new Element('svg');
function draw(mini=false) {
  if (mini) view.thumbnail(svg,edits.data,edits.result,templates.title);
  else view.draw(svg,edits.data,edits.result,{},templates.title);
  return id=>svg.querySelectorAll('[data-part]').find(p=>p.dataset.part===id);
}
const art=node=>node.querySelectorAll('svg')[0].innerHTML;
const original=art(draw()(second.id));
const values={resistanceOhm:4700,tolerancePercent:5,powerW:.25};
assert.ok(edits.updateComponent(first.id,{parameters:values}));
for (const mini of [true,false]) {
  const part=draw(mini);
  assert.equal(art(part(first.id)),render(4700,5,.25).svg);
  assert.match(part(first.id)['aria-label'],/Yellow · Violet · Red · Gold/);
  assert.equal(art(part(second.id)),original);
}
assert.ok(edits.undo());
assert.equal(art(draw()(first.id)),original);
assert.ok(edits.redo());
assert.ok(edits.rotateComponent(first.id));
assert.equal(art(draw()(first.id)),render(4700,5,.25).svg);
assert.ok(edits.undo());
assert.equal(JSON.stringify(edits.data.circuit.links),before);
assert.doesNotMatch(JSON.stringify(edits.data),/data-band|<svg|visual|presets/);
const stored=JSON.parse(JSON.stringify(edits.data));
const reopened=session.open(stored);
view.draw(svg,reopened.data,reopened.result,{},templates.title);
assert.equal(art(svg.querySelectorAll('[data-part]').find(p=>p.dataset.part===first.id)),render(4700,5,.25).svg);
stored.circuit.instances.find(p=>p.id===first.id).parameters.tolerancePercent=101;
const invalid=session.open(stored);
view.thumbnail(svg,invalid.data,invalid.result,templates.title);
const unmarked=svg.querySelectorAll('[data-part]').find(p=>p.dataset.part===first.id);
assert.deepEqual(stripes(art(unmarked)),[]);
assert.match(unmarked['aria-label'],/Invalid value for Tolerance/);
assert.ok(invalid.updateComponent(first.id,{parameters:{tolerancePercent:1}}));
console.log(checked+' exact axial resistor codes · '+instances.length+' catalog resistors · inline and thumbnail drawings, rotation, independent variants and history.');

// Run the actual programs on the breadboard nets. On the bare ESP-12E
// the additional strap resistors must stay separate from R1 and R2.
async function dividers() {
  load('lib/wiring');
  vm.runInContext('var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
  const examples=[...T.values()].filter(c=>c.pairing?.device==='resistor');
  assert.equal(new Set(examples.map(c=>c.pairing.controller)).size,13);
  for(const {pairing:{controller}} of examples) {
    const doc=template(controller,'resistor');
    const sketch=await templates.guideSketch(controller+'--resistor');
    const [upper,lower]=doc.instances.filter(p=>p.definition==='resistor');
    for(const part of [upper,lower])
      assert.deepEqual({...part.parameters},{resistanceOhm:10000,tolerancePercent:5,powerW:.25});
    for(const [a,b] of [[10000,10000],[4700,10000],[10000,4700]]){
      upper.parameters.resistanceOhm=a;
      lower.parameters.resistanceOhm=b;
      const p=plan(doc);
      assert.ok(!p.problem,controller+' · '+p.problem);
      const mid=p.resolved.net(upper,'2');
      assert.equal(mid,p.resolved.net(lower,'1'));
      const direct=controller===nano;
      const volts=(direct?5:3.3)*b/(a+b);
      assert.equal(!!sketch,!p.routing.python,controller);
      const program=sketch?await src.build(p.mode,'/divider.ino',sketch):undefined;
      const w=await worker(p,program);
      while(w.frame.now<115 && !w.frame.done) await w.send('step');
      assert.ok(Math.abs(w.frame.voltage[mid]-volts)<1e-6,controller);
      if(direct){
        assert.ok(!p.routing.outputs.includes(14));
        assert.match(p.routing.source,/analogRead\(A0\)/);
        assert.equal(w.frame.serial[0].text,String(Math.round(1023*b/(a+b))));
      }else{
        assert.equal(w.frame.instrumentData.ads1115.counts,Math.round(volts/.000125),controller);
      }
    }
  }
  console.log('Verified '+examples.length+' controller dividers at three ratios each.');
}
dividers().catch(error=>{console.error(error);process.exitCode=1;});
