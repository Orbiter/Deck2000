'use strict';
// Exercise the production readers on live frames and in the embedded worker.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,load,template,plan,worker,nano,pico,E}=require('./check_components.cjs');
load('lib/simulation/channel-view');
const {DeckChannelHistory,DeckMPU6050,DeckStudy}=vm.runInContext('({DeckChannelHistory,DeckMPU6050,DeckStudy})',context);

async function instruments() {
  const p=plan(template(nano,'electronics_ads1115'));
  const ids=['ads1115/volts','ads1115/counts'],times=[0,10,20],run={now:20,actions:[]};
  const {channels}=p;
  assert.equal(DeckStudy.model(p).outputs,channels.outputs);
  const request=ids=>E.prepare(p,{observation:{run,times,ids}}).message;
  for (const bad of [[],Array(1),[ids[0],ids[0]],['constructor'],['__proto__'],[{path:['now']}],undefined])
    assert.throws(()=>request(bad),/observation channels/);
  assert.throws(()=>E.prepare(p,{observation:{run,times:Array(1),ids}}),/observation times/);
  const message=request(ids);
  assert.equal(message.traces,p.traces);
  const result=(await worker(p,null,message.replay,message.measure)).frame;
  const [volts,counts]=result.series;
  assert.deepEqual(result.series.map(s=>s.id),ids);
  assert.deepEqual([volts.unit,counts.unit],['V','counts']);
  assert.deepEqual(counts.values,[null,13200,13200]);
  assert.equal(volts.values[0],null);
  assert.ok(Math.abs(volts.values[1]-1.65)<1e-10);
  const live=(await worker(p)).frame;
  delete live.instruments;
  for (const row of result.series) assert.equal(channels.read(row.id,live),row.values.at(-1));
  await assert.rejects(worker(p,null,run,{times,ids:['unknown']}),/observation channels/);
  for (const volts of [null,'1',false,NaN,Infinity,-Infinity])
    assert.equal(channels.read(ids[0],{instrumentData:{ads1115:{volts}}}),null);
  const rail=[...channels.outputs.keys()].find(id=>id.startsWith('voltage/') && channels.read(id,live)>0);
  assert.ok(rail);
  assert.equal(channels.read(rail,{}),null);
  const sample=(await worker(p,null,run,{times,ids:[rail]})).frame;
  assert.equal(sample.series[0].values.at(-1),channels.read(rail,live));

  const partial=plan(template(pico,'electronics_ams1117'));
  const frame=(await worker(partial)).frame;
  assert.ok(!partial.channels.outputs.has('energy'));
  assert.ok(!partial.channels.outputs.has('feed/power/ma'));
  assert.ok(!partial.channels.outputs.has('load/ams1117/ma'));
  assert.equal(partial.channels.read('ina219/ma',frame),33); // Quantized shunt voltage.

  const history=DeckChannelHistory(channels);
  const append=(now,volts)=>history.append({now,instrumentData:{ads1115:{volts}}});
  append(0);append(1,1);append(1,0);append(2,-.25);
  assert.equal(history.csv(ids[0]),'ms,value\n0,\n1,0\n2,-0.25\n');
  for (let i=3;i<510;i++) append(i,i);
  const points=history.points(ids[0]);
  assert.equal(points.length,500);
  assert.equal(points[0][0],10);
  assert.equal(points.at(-1)[1],509);
  append(1,0);
  assert.equal(history.csv(ids[0]),'ms,value\n1,0\n');
  history.clear();
  assert.equal(history.points(ids[0]).length,0);
}

function inertial() {
  let conversions=0;
  const sensor=DeckMPU6050(()=>{
    conversions++;
    return {gyro:[-50,0,50],accel:[1,0,-1]};
  });
  assert.equal(sensor.snapshot(),null);
  sensor.write([0x6b,0],0);
  sensor.write([0x1b,8,16],0);
  sensor.write([0x3b],1000);
  sensor.read(14,1000);
  const pointer=sensor.register;
  assert.deepEqual([...sensor.snapshot().accel],[1,0,-1]);
  assert.deepEqual([...sensor.snapshot().gyro],[-50,0,50]);
  assert.equal(sensor.register,pointer);
  assert.equal(conversions,1);
  sensor.write([0x6b,128],2000);
  assert.equal(sensor.snapshot(),null);
}

inertial();
instruments().then(()=>console.log('Verified numerical channels, multi-series sampling, missing data, latched IMU readings and bounded CSV history.'));
