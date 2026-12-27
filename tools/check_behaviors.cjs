'use strict';
// Exercise the same built-in models in isolation and in the shipped workers.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,template,plan,worker,nano,pico,R,E,S}=require('./check_components.cjs');
const {clock,devices,bus,sensor,convert}=vm.runInContext(
  '({clock:DeckClock,devices:DeckDeviceSet,bus:DeckI2CBus,sensor:DeckI2CInstrument,convert:DeckConversion})',context);

function subscriptions() {
  const c=clock(),a=devices(c),b=devices(c),seen=[];
  a.onPin(0,(pin,high)=>seen.push([pin,high]),()=>seen.push('release'));
  a.onPin(0,()=>seen.push('second'));
  b.onPin(0,()=>seen.push('other run'));
  a.edge(1,false);
  a.edge(0,true);
  a.release(0);
  assert.deepEqual(seen,[[0,true],'second','release']);
  a.reserve(7,'Receiver',true);
  a.checkPin(7,0);
  assert.throws(()=>a.checkPin(7,1),/Receiver/);
  assert.throws(()=>a.reserve(7),/Conflicting/);
  a.reserve(8);
  assert.throws(()=>a.checkPin(8,0),/reserved/);
  let samples=0;
  const sample=()=>samples++;
  a.onInput('motion',sample,'pir');
  a.observe('samples',()=>samples);
  assert.throws(()=>a.onInput('motion',sample,'pir'),/Duplicate/);
  assert.throws(()=>a.observe('samples',sample),/Duplicate/);
  const event={id:'pir',motion:true};
  assert.throws(()=>b.trigger(event),/Invalid/);
  for (const bad of [{...event,gyro:[1,2,3]},{...event,id:'other'}])
    assert.throws(()=>a.trigger(bad),/Invalid/);
  assert.equal(a.actions.length,0);
  a.trigger(event);
  assert.equal(a.snapshot().samples,1);
  assert.equal(a.snapshot().samples,1);
  assert.equal(c.us,0);
  for (let i=1;i<=4096;i++) a.trigger(event);
  assert.equal(a.actions.length,4096);
  assert.equal(a.complete,false);
  assert.equal(b.complete,true);
}

async function conversions() {
  const c=clock(),seen=[];
  const timer=convert((at,fn)=>c.after(at-c.us,()=>fn(at)));
  timer.schedule(0,1000,true,at=>seen.push(at));
  await c.advance(1);
  timer.schedule(c.us,3000,false,at=>seen.push(at));
  await c.advance(3);
  assert.deepEqual(seen,[1000,4000]);
  timer.schedule(c.us,1000,true,at=>seen.push(at));
  timer.sleep(c.us);
  await c.advance(3);
  assert.deepEqual(seen,[1000,4000]);
  assert.throws(()=>timer.schedule(c.us,0,true,()=>{}),/conversion time/);
}

// Changing the display update rate must leave device motion, queued events
// and the data returned to the next firmware instruction unchanged.
async function readings() {
  const {run,processor,target}=vm.runInContext("DeckFirmware.worker('nano')",context);
  for (const part of ['fan_040_040_10','motor_feetech_st3215_c018','electronics_ads1115']) {
    const p=plan(template(nano,part)),image=S.program(p.mode,p.routing);
    const slow=await run(structuredClone(p.routing),image,processor,null,target);
    const fast=await run(structuredClone(p.routing),image,processor,null,target);
    for (let i=0;i<5;i++) {
      await slow.advance(80);
      for (let j=0;j<20;j++) {
        await fast.advance(4);
        fast.snapshot();
      }
      assert.deepEqual(structuredClone(slow.snapshot()),structuredClone(fast.snapshot()),part);
    }
  }
}

async function addresses() {
  const c=clock(),wire=bus(c),samples=[];
  const world={state:{},measure:()=>345,report:(id,us,value)=>samples.push([id,us,value])};
  function connect(id,pin,address) {
    const target={id,address,xshut:pin,kind:'range'};
    wire.attach(target,later=>sensor(target,world,later),{pin,initial:0x29,change(){}});
  }
  const fixed={id:'fixed',address:0x30};
  wire.attach(fixed,()=>({read:()=>[123]}));
  assert.throws(()=>wire.attach(fixed,()=>({})),/Duplicate/);
  assert.throws(()=>wire.attach({...fixed,address:0x80},()=>({})),/Invalid/);
  connect('front',0,0x31);
  connect('side',1,0x32);
  assert.throws(()=>connect('third',1,0x33),/Shared XSHUT/);
  assert.throws(()=>wire.transfer(0x29,[192],1),/collision/);
  wire.reset(1,true);
  assert.throws(()=>wire.transfer(0x29,[0x8a,0x30],0),/occupied/);
  assert.equal(wire.transfer(0x30,[],1).data[0],123);
  wire.transfer(0x29,[0x8a,0x31],0);
  assert.equal(wire.transfer(0x29,[],0).ack,false);
  wire.transfer(0x31,[0,1],0);
  await c.advance(5);
  // The pending 33 ms sample must not complete in a new power cycle.
  wire.reset(0,true);
  wire.reset(0,false);
  assert.equal(wire.transfer(0x31,[],0).ack,false);
  wire.transfer(0x29,[0,1],0);
  await c.advance(28);
  assert.deepEqual(samples,[]);
  assert.equal(wire.transfer(0x29,[19],1).data[0],0);
  await c.advance(5);
  assert.deepEqual(samples,[['front',38000,345]]);
  assert.deepEqual([...wire.transfer(0x29,[30],2).data],[1,89]);
  for (let i=0;i<40;i++) wire.transfer(0x29,[192],1);
  assert.equal(wire.history.length,32);
}

async function inputs() {
  for (const host of [nano,pico,'electronics_esp32_s3_devkitc_1']) {
    const doc=template(host,'electronics_mpu6050_gy521_compact');
    const p=plan(doc,{components:true});
    const [{id,address}]=p.routing.imus;
    const snapshot=E.capture(p);
    const live=await worker(p),value={id,gyro:[-15,0,9]};
    await live.send('trigger',value);
    await live.send('step');
    const run=await live.send('stop');
    const save={version:1,kind:'simulation',saved:1,snapshot,run};
    R.validate(save,doc.id);
    assert.deepEqual(run.rates[address],value.gyro);
    const replay=await worker(p,null,run);
    await replay.send('step');
    assert.deepEqual(replay.frame.rates,run.rates);
    assert.deepEqual(replay.frame.transactions,run.transactions);
    for (const bad of [{...value,id:'missing'},{id,gyro:[0,0,251]},{id,motion:true},
        {...value,motion:true},{...value,world:{angle:90}}]) {
      run.actions[0].value=bad;
      assert.throws(()=>R.validate(save,doc.id),/Invalid simulation input/);
      await assert.rejects((await worker(p)).send('trigger',bad),/Invalid device input/);
    }
  }
}

(async()=>{
  subscriptions();
  await conversions();
  await readings();
  await addresses();
  await inputs();
  console.log('Verified device isolation, shared pins, input ownership, conversion timing, I²C reset and replay on three controllers.');
})().catch(error=>{console.error(error);process.exitCode=1;});
