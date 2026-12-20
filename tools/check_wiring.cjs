// Check offline catalog coverage and diagram structure. Run with node tools/check_wiring.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const docs = path.join(__dirname, '../docs');
const read = name => fs.readFileSync(path.join(docs,name),'utf8');
const diagrams = vm.runInNewContext([read('lib/wiring-art.js'),read('lib/wiring-diagrams.js'),'WiringDiagrams'].join('\n'));
const catalog = vm.runInNewContext([
  read('parts/catalog.js'), read('lib/wiring.js'), read('lib/catalog.js'),
  'DeckCatalog.create({files:partCatalog, descriptions:partDescriptions, references, wiring:DeckWiring})'
].join('\n'), {references:JSON.parse(read('helpers/library.json'))});

for (const {id,description} of [...catalog.parts.entries,...catalog.helpers.entries]) {
  assert.ok(description?.trim(),id+' needs a description');
}
const hosts = [], devices = [];
for (const item of catalog.helpers.entries) {
  const {id,group,wiring} = item;
  if (item.fitFor) {
    assert.ok(!wiring && catalog.helpers.entries.find(entry=>entry.id===item.fitFor)?.wiring,
              id+' is an unpowered fit model and needs a wired counterpart');
    continue;
  }
  const electrical = ['electronics','power','controllers','displays','motor','fan'].includes(group);
  assert.equal(!!wiring,electrical,id+' electrical guide');
  if (!electrical) continue;
  assert.ok(wiring.type && wiring.summary,id);
  assert.equal(!!wiring.host,group==='controllers',id);
  (wiring.host ? hosts : devices).push(item);
}
assert.ok(hosts.length && devices.length);
let supported = 0, sheets = 0;
for (const {id,wiring} of devices) {
  let plans = 0;
  for (const host of hosts) {
    const key = id+' and '+host.id;
    const plan = wiring.connect(host.wiring);
    const pages = diagrams.build(id,host.wiring,wiring,plan);
    assert.equal(pages.length > 0,!plan.reason,key);
    if (!plan.reason) assert.ok(pages.some(p=>[p.left,p.right].some(d=>d.name===host.wiring.name)),key);
    // Catch drift between the illustrated GPIO contacts and the text guide.
    const table = JSON.stringify(plan.blocks || []);
    for (const field of ['a','b','c','d','sda','scl','g','v','five','dcInput']) {
      const pin = host.wiring[field];
      if (!pin || !table.includes('"'+pin+'"')) continue;
      assert.ok(pages.some(p=>p.left.name===host.wiring.name &&
        p.paths.some(w=>w.from===p.left.pins[pin])),key+' missing '+pin);
    }
    pages.forEach((page,i)=>{
      const svg = diagrams.render(page,i,pages.length);
      assert.ok(svg.includes('Without warranty. Be careful and read the original documentation.'),key);
      assert.doesNotMatch(svg,/NaN|undefined|Infinity|\[object Object\]/,key);
      assert.ok(page.paths.length && page.note,key);
      for (const {from,to} of page.paths) for (const pin of [from,to]) {
        assert.ok(pin.label && pin.x>=0 && pin.x<=280 && pin.y>=0 && pin.y<=440,key);
      }
      sheets++;
    });
    assert.doesNotMatch(JSON.stringify(plan),/undefined|\[object Object\]/,key);
    if (id.startsWith('display_ws2812b_')) {
      const pixels = id.split('_').pop().split('x').reduce((n,size)=>n*Number(size),1);
      assert.ok(plan.example?.title && plan.example.code.includes(', '+pixels),key+' pixel count');
      assert.ok(plan.example.code.includes(host.wiring.pi ? 'board.SPI()' : 'Pin('+host.wiring.pixelPin+','),key+' data output');
      assert.ok(plan.blocks.some(block=>block.rows.some(([,to])=>to.startsWith('DIN'))),key+' data input');
      assert.ok(plan.caution.includes((pixels*.06).toFixed(2)+' A'),key+' current estimate');
    }
    if (plan.reason) {
      assert.ok(!plan.blocks && !plan.steps,key);
      continue;
    }
    assert.ok(plan.blocks.length && plan.steps.length,key);
    for (const block of plan.blocks) {
      assert.ok(block.left && block.right && block.rows.length,key);
      for (const [from,to,kind] of block.rows) {
        assert.ok(from && to && ['signal','clock','ground','power'].includes(kind),key);
      }
    }
    plans++;
  }
  assert.ok(plans,id+' has no supported controller');
  supported += plans;
}
console.log(hosts.length+' controllers, '+devices.length+' devices, '+supported+' wiring plans, '+sheets+' drawings, '+
  (hosts.length*devices.length-supported)+' compatibility notices');
