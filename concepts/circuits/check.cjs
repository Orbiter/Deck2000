'use strict';
// Run with node concepts/circuits/check.cjs. Read-only, no dependencies.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.resolve(__dirname,'../..',file),'utf8');
const specs = require('../../tools/pinouts.cjs');
const library = require('../../docs/components/library.json');
const {scenario,analyze,strip} = require('./trace.js');

function inventory() {
  const [profiles,diagrams] = vm.runInNewContext(['wiring','wiring-art','wiring-diagrams']
    .map(name => read('docs/lib/'+name+'.js')).join('\n')+'\n;[DeckWiring,WiringDiagrams]');
  const ids = Object.keys(library).filter(id => profiles.profile(id));
  const hosts = ids.filter(id => profiles.profile(id).host);
  const devices = ids.filter(id => !profiles.profile(id).host);
  const counts = {hosts:hosts.length, devices:devices.length, both:0, pinoutOnly:0,
    placementOnly:0, neither:0, pinoutContacts:0, auxiliaryContacts:0, placementPins:0,
    supported:0, unsupported:0, pairedPinouts:0, rows:0, connection:0, rail:0, setup:0,
    paths:0, sheets:0};
  for (const id of ids) {
    const spec = specs[id], n = library[id].placement?.pins?.length || 0;
    counts[spec ? (n ? 'both' : 'pinoutOnly') : (n ? 'placementOnly' : 'neither')]++;
    counts.placementPins += n;
    counts.pinoutContacts += spec?.pins.length || 0;
    for (const socket of spec?.connectors || []) counts.auxiliaryContacts += socket.pins.length;
  }
  for (const id of devices) {
    const device = profiles.profile(id);
    for (const hostId of hosts) for (const input of device.options) {
      const host = profiles.profile(hostId), plan = device.connect(host,input);
      if (plan.reason) {
        counts.unsupported++;
        continue;
      }
      counts.supported++;
      if (specs[id] && specs[hostId]) counts.pairedPinouts++;
      const compiled = require('../../tools/circuits.cjs').compile(id,host,device,plan,input);
      for (const block of compiled.blocks) counts.rows += block.rows.length;
      const groups = diagrams.project(host,compiled.sheets);
      for (const group of groups) {
        assert.ok(['connection','rail','setup'].includes(group.kind));
        counts[group.kind]++;
        counts.paths += group.paths.length;
      }
      counts.sheets += diagrams.views(host,plan,groups).length;
    }
  }
  const wiring = path.resolve(__dirname,'../../docs/wiring');
  counts.guides = fs.readdirSync(wiring).filter(name=>name.includes('-to-') && name.endsWith('.html')).length;
  counts.drawings = fs.readdirSync(path.join(wiring,'diagrams')).filter(name=>name.endsWith('.svg')).length;
  console.log(counts);
}

function checkFixture() {
  const html = read('concepts/circuits/duo.html');
  const data = JSON.parse(html.match(/<script id="circuit" type="application\/json">([^<]+)<\/script>/)[1]);
  const model = JSON.parse(read('docs/models/robot-duo/model.json'));
  const guide = read('tools/guides/robot-duo.html');
  const firmware = read('docs/models/robot-duo/duo.py');
  assert.equal(model.id,data.model);
  const helpers = Object.fromEntries(model.instances.map(i=>[i.id,i.helper]));
  const expected = {
    pico:'electronics_raspberry_pi_pico2', 'pico-front':'electronics_header_1x20',
    'imu-header':'electronics_header_1x8', breadboard:'electronics_mb102_breadboard',
    imu:'electronics_mpu6050_gy521_compact', range:'electronics_vl53l0x'
  };
  assert.deepEqual([...data.modelInstances].sort(),Object.keys(expected).sort());
  for (const [id,helper] of Object.entries(expected)) assert.equal(helpers[id],helper);
  assert.match(guide,/C1–C20, H1–H20/);
  assert.match(guide,/INT at F22 and VCC at F29/);
  const bus = data.buses[0];
  assert.equal(bus.kind,'i2c');
  assert.equal(bus.controller.peripheral,'I2C0');
  assert.equal(bus.frequencyHz,100000);
  assert.deepEqual(bus.targets.map(t=>[t.instance,t.address7]),[['imu',0x68],['range',0x29]]);
  assert.match(guide,/0x29.*0x68/);
  assert.match(firmware,/ADDRESS = 0x68/);
  assert.match(firmware,/I2C\(0, sda=Pin\(4\), scl=Pin\(5\), freq=100000/);
  const guideWiring = analyze(data);
  assert.equal(guideWiring.nets.length,2);
  assert.equal(guideWiring.bridged,false);
  assert.ok(guideWiring.checks.every(c=>!c.missing.length));
  assert.equal(data.links.length,8);
  const attached = (id,pin) => data.links.find(l=>l.a[0]===id && l.a[1]===String(pin));
  for (const [role,gp,row,sensorPin] of [['sda',4,6,4],['scl',5,7,3]]) {
    const other = row+20;
    const signal = role.toUpperCase();
    assert.ok(guide.includes('<td>'+signal+'</td><td>A'+row+' to J'+other+'</td><td>'+signal+' to I'+other+'</td>'));
    // Swapping two leads within a clip changes the layout but preserves the net.
    assert.deepEqual(attached('pico',row).b,['breadboard','C'+row]);
    assert.deepEqual(attached('imu',sensorPin).b,['breadboard','F'+other]);
    assert.deepEqual(attached('range',sensorPin).b,['breadboard','I'+other]);
    assert.deepEqual(attached('breadboard','A'+row).b,['breadboard','J'+other]);
    for (const board of [bus.controller,...bus.targets]) {
      const contact = specs[helpers[board.instance]].pins.find(p=>String(p.number)===board[role]);
      assert.equal(contact.name,board===bus.controller ? 'GP'+gp : signal);
      if (board===bus.controller) assert.ok(contact.alt.includes('I2C0_'+signal));
    }
    const expectedNet = ['pico/'+row,'pico-front/'+row,'imu-header/'+(other-21),
      'imu/'+sensorPin,'range/'+sensorPin,...[...'ABCDE'].map(x=>'breadboard/'+x+row),
      ...[...'FGHIJ'].map(x=>'breadboard/'+x+other)];
    assert.deepEqual(guideWiring.nets[guideWiring.index.get('pico/'+row)],expectedNet.sort());
  }
  const open = analyze(scenario(data,'open'));
  assert.equal(open.nets.length,3);
  assert.deepEqual(open.checks.map(c=>c.missing),[['imu','range'],[]]);
  assert.equal(open.index.get('imu/4'),open.index.get('range/4'));
  const bridge = analyze(scenario(data,'bridge'));
  assert.equal(bridge.nets.length,1);
  assert.ok(bridge.bridged);
  const crossed = JSON.parse(JSON.stringify(data));
  for (const l of crossed.links) if (l.kind==='jumper') l.b[1]=l.b[1]==='J26'?'J27':'J26';
  const swap = analyze(crossed);
  assert.equal(swap.nets.length,2);
  assert.ok(swap.checks.every(c=>c.missing.length===2));
  assert.deepEqual(analyze({...data,links:[...data.links].reverse()}).nets,guideWiring.nets);
  assert.throws(()=>analyze({...data,links:[...data.links,data.links[0]]}),/Occupied hole/);
  assert.throws(()=>strip('A31'),/Unknown terminal/);
  assert.ok(!strip('E1').includes('F1'));
  console.log('DUO signals agree with the model, pinouts, guide and firmware assignments. Topology tests passed.');
}
inventory();
checkFixture();
