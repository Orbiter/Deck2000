'use strict';
// Compare equivalent experiments across subsystem boundaries. Use the same
// planner and offline workers as the editor, with no browser or wall clock.
const assert=require('node:assert/strict');
const Circuit=require('../docs/lib/circuit.js');
const {S,D,T,E,template,plan,worker,nano,pico}=require('./check_components.cjs');

function views() {
  const doc=template(nano,'electronics_hc_sr501');
  const original=JSON.stringify(doc),view=Circuit.resolve(doc,D);
  const ready=S.planResolved(view,D);
  assert.ok(!ready.problem,ready.problem);
  assert.equal(ready.resolved,view);
  assert.equal(ready.index,view.index);
  assert.equal(ready.group,view.group);
  assert.equal(ready.diagnostics,view.diagnostics);
  assert.ok(view.connected(ready.out,ready.input));
  assert.ok(!view.connected('unknown/a','unknown/b'));
  const fault=S.planResolved(view,D,true);
  assert.ok(!fault.problem,fault.problem);
  assert.ok(!fault.resolved.connected(ready.out,ready.input));
  assert.equal(fault.resolved.blocking,undefined);
  const issue=fault.diagnostics.find(d=>d.rule==='missing-OUT');
  assert.equal(issue.severity,'warning');
  assert.equal(issue.state,'run');
  assert.equal(issue.actual,'open');
  assert.ok(issue.contacts.some(ref=>Circuit.key(ref)===ready.out));
  assert.ok(view.connected(ready.out,ready.input));
  assert.equal(JSON.stringify(doc),original);
  // Neither consumers nor subsequent edits can mutate a compiled view.
  assert.throws(()=>view.parts[0].label='invalid',TypeError);
  assert.throws(()=>view.links[0].a.pop(),TypeError);
  assert.throws(()=>view.group(0).pins.pop(),TypeError);
  assert.equal(view.index.set,undefined);
  doc.links.length=0;
  assert.ok(!Circuit.resolve(doc,D).connected(ready.out,ready.input));
  assert.ok(view.connected(ready.out,ready.input));
  assert.ok(view.document.links.length);
  assert.doesNotThrow(()=>structuredClone(ready.routing));

  const servo=Circuit.resolve(template(nano,'motor_sg90'),D);
  const pin=servo.net('controller/15');
  assert.equal(servo.connections('controller',15)[0].kind,'seat');
  assert.ok(!servo.occupied.has(pin));
  assert.ok(!servo.connectedNets.includes(servo.group(pin).pins));
  assert.ok(servo.occupied.has(servo.net('servo/PWM')));
  const duo=Circuit.resolve(T.get('robot-duo'),D);
  assert.ok(!duo.active('battery'));
  assert.ok(duo.connected('pico/6',['imu','4']));
  assert.equal(duo.connections('pico-front/6')[0],duo.connections('pico/6')[0]);
  const open=duo.openContact('pico-front/6');
  assert.ok(!open.connected('pico/6','imu/4'));
  assert.ok(open.connected('imu/4','range/4'));
  assert.throws(()=>duo.openContact('pico/invalid'),/Unknown endpoint/);

  const rat=structuredClone(T.get('rat01'));
  rat.buses[0].states=['drive-on'];
  const [off,on]=Circuit.resolveAll(rat,D);
  assert.equal(off.document,on.document);
  assert.equal(off.buses.length+1,on.buses.length);
  const sw=on.find('electronics_kcd1')[0];
  assert.ok(on.switchClosed(sw) && !off.switchClosed(sw));
  assert.equal(off.openSwitch(sw),off);
  assert.equal(off.powerSource('bridge/10'),undefined);
  assert.equal(on.powerSource('bridge/10'),'drive-pack');
  assert.equal(on.openSwitch(sw).powerSource('bridge/10'),undefined);
  assert.equal(on.powerSource('bridge/10'),'drive-pack');
  for (const doc of [rat,template(nano,'electronics_kcd1')]) {
    const {id}=doc.instances.find(p=>p.definition==='electronics_kcd1');
    doc.links.push({id:'bypass',kind:'wire',a:[id,'tab0'],b:[id,'tab1']});
    for (const view of Circuit.resolveAll(doc,D)) {
      assert.ok(view.diagnostics.some(d=>d.rule==='bypassed-switch' && d.severity==='error'));
      assert.match(S.planResolved(view,D).problem,/bypass/);
    }
  }
}

function protection() {
  const doc=structuredClone(T.get('robot-duo'));
  // Six branches share a source across two fuses without shorting the nets.
  const supply='servo-supply',load='left-upper-motor';
  const normal=Circuit.resolve(doc,D);
  assert.equal(normal.powerSource(load,'+'),supply);
  assert.ok(!normal.connected(supply+'/+',load+'/+'));
  assert.equal(normal.fusedNets(normal.net(supply,'+')).length,8);
  const fault=(a,b)=>{
    const data=structuredClone(doc);
    data.links.push({id:'extra',kind:'wire',a,b});
    return Circuit.resolve(data,D);
  };
  const rejects=(view,rule)=>assert.ok(view.diagnostics.some(d=>d.severity==='error' && d.rule===rule),rule);
  rejects(fault([load,'+'],[supply,'−']),'shorted-source');
  rejects(fault([load,'+'],[supply,'+']),'fuse-loop');
  rejects(fault(['servo-main-fuse','1'],['servo-main-fuse','2']),'bypassed-fuse');
  const high=fault([load,'+'],['pico','6']);
  const error=high.diagnostics.find(d=>d.rule==='above-nominal-voltage');
  assert.equal(error.severity,'error');
  assert.equal(error.actualV,4.8);
  assert.equal(error.maximumV,3.3);
  assert.match(Circuit.describe(error),/pico\/6.*4\.8 V.*3\.3 V/);
  const blocked=S.planResolved(high,D);
  assert.ok(blocked.problem && !blocked.routing);
  assert.ok(blocked.diagnostics.includes(error));
  doc.instances.push({id:'second',definition:'power',parameters:{voltageV:4.8}});
  for (let i=0;i<2;i++) {
    doc.instances.reverse();
    const joined=fault([load,'+'],['second','+']);
    rejects(joined,'parallel-sources');
    assert.equal(joined.powerSource(load,'+'),undefined);
  }
}

async function supplies() {
  // Two independent 5 V supplies. The two states exchange only the USB leads.
  const doc=template(nano,'electronics_esp32_2432s028r');
  doc.states.push('crossed');
  const leads=doc.links.filter(l=>l.kind==='cable');
  assert.equal(leads.length,2);
  for (const [i,l] of leads.entries()) {
    l.states=['run'];
    doc.links.push({...l,id:l.id+'b',states:['crossed'],b:leads[1-i].b});
  }
  for (const reverse of [false,true]) {
    if (reverse) doc.links.reverse();
    for (const state of doc.states) {
      const p=S.plan(doc,D,state);
      assert.ok(!p.problem,p.problem);
      const {sources,loads,main}=p.routing.power;
      const controller=state==='run'?'controller-usb':'usb';
      const screen=state==='run'?'usb':'controller-usb';
      const {resolved}=p;
      assert.equal(resolved.powerSource('controller/usb'),controller);
      assert.equal(resolved.powerSource('esp32_2432s028r/usb'),screen);
      assert.ok(resolved.cabled(controller,'usb','controller','usb'));
      assert.ok(!resolved.connected(controller+'/usb','controller/usb'));
      assert.ok(!resolved.occupied.has(resolved.net('controller/usb')));
      const source=id=>sources[loads.find(l=>l.id===id).feed].id;
      assert.equal(source('controller'),controller,state+' reverse='+reverse);
      assert.equal(source('esp32_2432s028r'),screen);
      assert.equal(sources[main].id,controller);
      // Unknown screen current must follow the correct supply and must
      // remain distinct from a measured zero.
      const {power}=(await worker(p)).frame;
      const load=loads.findIndex(l=>l.id==='esp32_2432s028r');
      const feed=sources.findIndex(s=>s.id===screen);
      assert.equal(power.loads[load].ma,null);
      assert.equal(power.feeds[main].unknown,0);
      assert.equal(power.feeds[feed].unknown,1);
      const zero={id:'esp32_2432s028r',baseMa:0,measured:true};
      const measured=await worker(S.plan(doc,D,state,false,{power:{loads:[zero]}}));
      assert.equal(measured.frame.power.loads[load].ma,0);
      assert.equal(measured.frame.power.feeds[feed].unknown,0);
    }
  }
}

async function servos() {
  // Equivalent pulses at different GPIOs should give the same physical
  // response. Update the command between 20 ms frames, avoiding a race
  // between the controller sleep and PWM reload at exactly 500 ms.
  async function motion(doc) {
    const p=plan(doc);
    assert.ok(!p.problem,p.problem);
    p.routing.source=p.routing.source.replace(/\b(delay|sleep_ms)\(500\)/,'$1(490)');
    const w=await worker(p),samples=[];
    for (let i=0;i<60;i++) {
      const {now,servos:[s]}=await w.send('step');
      samples.push([now,s.width,s.period,s.angle,s.speed,s.torque,s.work]);
    }
    return samples;
  }
  const doc=template(nano,'motor_sg90'),reference=await motion(doc);
  assert.ok(reference.some(s=>s[1]===1750 && s[3]>15));
  assert.ok(reference.some(s=>s[1]===1250 && s[3]<-15));
  for (const board of [pico,'electronics_esp32_s3_devkitc_1'])
    assert.deepEqual(await motion(template(board,'motor_sg90')),reference,board);
  for (const part of doc.instances) part.label='Display name '+part.id;
  assert.deepEqual(await motion(doc),reference,'renamed parts');
  doc.links.reverse();
  assert.deepEqual(await motion(doc),reference,'reordered wires');
}

function recordings() {
  const doc=template(nano,'motor_sg90');
  const inputs=options=>E.capture(plan(doc,options));
  const current=inputs(),legacy=structuredClone(current);
  assert.equal(current.options.powerVersion,1);
  delete legacy.options.powerVersion;
  assert.ok(E.matches(legacy,current));
  assert.ok(!Object.hasOwn(legacy.options,'powerVersion'));
  const feedback=inputs({power:{sources:[{id:'power',feedback:true,resistanceOhm:1}]}});
  assert.equal(feedback.options.powerVersion,2);
  assert.ok(!E.matches(legacy,feedback));
  assert.ok(!E.matches(current,feedback));
  assert.ok(!E.matches(current,{...current,fault:true}));
  assert.ok(!E.matches(current,{...current,program:{...current.program,source:'changed'}}));
  const header=template(nano,'electronics_header_1x8');
  const fixture=E.capture(plan(header));
  assert.equal(fixture.mode,'fixture');
  assert.ok(E.matches(JSON.parse(JSON.stringify(fixture)),fixture));
  assert.ok(!E.matches({...fixture,options:{powerVersion:1}},fixture));
}

async function clock() {
  // One play tick spans two steps. Hold back the display acknowledgement
  // to exercise worker backpressure without racing a real interval.
  const p=plan(template(nano,'electronics_hc_sr501'));
  let tick;
  const timers={setInterval(fn){tick=fn;},clearInterval(){tick=null;}};
  const live=await worker(p,null,null,null,timers);
  await live.send('trigger');
  await live.send('resume');
  await tick();
  assert.equal(live.frame.now,10);
  await live.send('displayed');
  await tick();
  assert.equal(live.frame.now,30);
  const paused=await live.send('pause');
  assert.equal(tick,null);
  assert.equal(paused.now,30);
  assert.ok(paused.paused);
  await live.send('step');
  const run=await live.send('stop');
  assert.equal(run.now,40);
  assert.deepEqual(run.actions,[10]);
  assert.ok(run.serial.some(line=>line.text==='Motion'));
  const replay=await worker(p,null,{now:run.now,actions:run.actions});
  for (let i=0;i<3;i++) await replay.send('step');
  assert.ok(replay.frame.done);
  for (const key of ['now','actions','serial','edges','input','out','power'])
    assert.deepEqual(replay.frame[key],run[key],key);
}

(async()=>{
  views();
  protection();
  await supplies();
  await servos();
  recordings();
  await clock();
  console.log('Verified resolved states, faults, fuse paths, supply identity, unknown loads, label and wire order independence, equivalent servo motion and virtual time.');
})().catch(error=>{console.error(error);process.exitCode=1;});
