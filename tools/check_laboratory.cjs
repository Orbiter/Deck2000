'use strict';
// Exercise the lab against the actual worker. No timer, drawing or interpolated
// display sample can serve as the reference for a PWM or bus measurement.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,templates,load,plan,S,B,P,D,T,E,nano,pico,worker,template}=require('./check_components.cjs');
const lab=require('../docs/lib/laboratory.js');
const network=vm.runInContext('DeckNetwork',context);
const near=(actual,expected)=>assert.ok(Number.isFinite(actual) && Math.abs(actual-expected)<1e-7,actual+' vs '+expected);
const trace=(p,f,id)=>lab.trace(p,f,id,n=>p.channels.voltage(n,f));
async function advance(w,ms) {
  while (w.frame.now<ms && !w.frame.done) await w.send('step');
  return w.frame;
}

async function meter() {
  const d=templates.laboratory('divider');
  P.validate(d);
  assert.equal(P.seats(d).length,4);
  const p=plan(d.circuit),before=JSON.stringify(E.capture(p));
  const n=pin=>p.resolved.net('breadboard/'+pin);
  const w=await worker(p),volts=pin=>p.channels.voltage(n(pin),w.frame);
  near(lab.difference(volts('A5'),volts('A6')),2.5);
  near(lab.difference(volts('A5'),volts('A1')),-2.5);
  near(p.channels.read('resistor/ma',w.frame),2.5);
  assert.equal(lab.difference(volts('F5'),volts('A6')),null);
  const ohms=(a,b)=>lab.resistance(p,n(a),n(b),network);
  near(ohms('A1','A6'),2000);
  near(ohms('A1','A5'),1000);
  near(ohms('E6','E9'),0);
  assert.equal(ohms('A5','F5'),Infinity);
  assert.equal(lab.resistance(plan(template(nano,'motor_sg90')),1,2,network),null);
  assert.equal(JSON.stringify(E.capture(p)),before);
  for (const bad of [[0,2,1],[1,.5,1],[1,1,1001],[60,1,1000],[1,1,-1]])
    assert.throws(()=>lab.burst(p,...bad));
  assert.throws(()=>lab.burst(plan(template(nano,'motor_sg90')),5,15,10));
  assert.throws(()=>lab.burst(plan(d.circuit,{drive:'breadboard/A1',ground:'breadboard/C1'}),5,15,10));
  const burst=lab.burst(p,5,15,10);
  assert.equal(burst.actions.length,21);
  const record=E.finish(E.capture(p),burst);
  const replay=await worker(p,null,record.run);
  const final=await advance(replay,200);
  assert.ok(final.done && final.level===null);
  assert.deepEqual(final.actions,burst.actions);
  const points=trace(p,final,'breadboard/A1');
  const midpoint=trace(p,final,'breadboard/A5');
  const stats=lab.statistics(points,final.now,1.65);
  near(stats.duty,25);near(stats.hz,50);near(stats.width,5);
  near(stats.average,1.25);near(stats.rms,2.5);
  near(lab.statistics(midpoint,final.now,1.65).max,2.5);
  const again=await advance(await worker(p,null,E.finish(E.capture(p),final).run),200);
  assert.deepEqual(trace(p,again,'breadboard/A1'),points);
  const triggered=lab.windowFor(points,final.now,50,1.65,'rising');
  assert.deepEqual(triggered,{start:150,end:200,hit:160});
  assert.equal(lab.windowFor(points,final.now,50,1.65,'falling').hit,145);
  assert.equal(lab.windowFor(points,final.now,50,7,'rising').hit,undefined);
  near(lab.at(points,151),0);
  near(lab.at(lab.clip(points,141,175),142),5);
  near(lab.at(midpoint,141),2.5);
  assert.deepEqual(lab.sampleRows([points,midpoint],200).slice(0,2),[[0,5,2.5],[5,0,0]]);
  assert.equal(lab.csv([['ms','=A1','a"b'],[0,null,-1]]),'"ms","\'=A1","a""b"\r\n0,,-1\r\n');
}

async function signals() {
  const p=plan(template(nano,'motor_sg90')),w=await worker(p);
  const f=await advance(w,110);
  const raw=trace(p,f,'servo/PWM');
  const stats=lab.statistics(raw,f.now,1.65);
  // 10 ms displays cannot themselves resolve this 1.75 ms pulse.
  near(stats.width*1000,f.servos[0].width);
  near(stats.hz,50);near(stats.duty,8.75);
  assert.equal(stats.cycles,5);
  assert.equal(lab.statistics(raw,f.now,6).hz,null);
  assert.deepEqual(lab.trace(p,f,'servo/PWM',()=>undefined),[]);
  const gaps=[[0,0],[1,5],[2,null],[3,0],[4,5]];
  const interrupted=lab.statistics(gaps,5,1);
  assert.equal(interrupted.period,null);
  assert.equal(interrupted.width,null);
  near(interrupted.duration,4);
  near(interrupted.average,2.5);
  assert.equal(lab.at(lab.clip(gaps.slice(2),0,4),.5),undefined);
  const doc=template(nano,'electronics_hc_sr501');
  const split=S.plan(doc,D,doc.states[0],true);
  const motion=await worker(split);
  const high=await motion.send('trigger');
  near(lab.at(trace(split,high,split.out),high.now),3.3);
  assert.equal(lab.at(trace(split,high,split.input),high.now),null);
  load('lib/simulation/channel-view');
  const History=vm.runInContext('DeckChannelHistory',context);
  const history=History(p.channels);
  history.append(f);
  history.append(await w.send('step'));
  assert.equal(history.points('servo/width')[0][1],1750);
}

async function buses() {
  const p=plan(template(nano,'electronics_l76k_gnss')),w=await worker(p);
  const f=await advance(w,110);
  const bytes=lab.uart(trace(p,f,'l76k_gnss/3'),f.now,1.65,9600);
  assert.ok(bytes.every(e=>e.status==='OK'));
  assert.match(String.fromCharCode(...bytes.flatMap(e=>e.bytes)),/^\$GNGGA,/);
  const start=[[0,3.3],[1,0]];
  assert.equal(lab.uart(start,10,1,1000).length,0);
  assert.equal(lab.uart(start,11,1,1000)[0].status,'Framing error');
  const interrupted=start.concat([[3,null],[3.1,0],[10,3.3]]);
  assert.deepEqual(lab.uart(interrupted,11,1,1000),[{ms:1,bytes:[],status:'Gap'}]);
  // A missing bit is different from a lost clock. Recover byte alignment
  // on the next select even when the previous message had incomplete data.
  const clock=[[0,0],...Array.from({length:48},(_,i)=>[i+2,i%2?0:5])];
  const select=[[0,5],[1,0],[33,5],[33.5,0]];
  const data=[[0,5],[3,null],[5,5]];
  const decoded=lab.spi(data,clock,select,1,0);
  assert.deepEqual(decoded.map(e=>e.status),['Gap','OK','OK']);
  const broken=clock.map(([t,v])=>[t,t===4?null:v]);
  assert.deepEqual(lab.spi(data,broken,select,1,0),[{ms:48,bytes:[255],status:'OK'}]);
  for (const mode of [0,1,2,3])
    assert.equal(lab.spi([[0,5]],clock,select,1,mode)[0].ms,[16,17,17,16][mode]);
  const matrix=plan(template(nano,'display_max7219_8x8'));
  const picture=await advance(await worker(matrix),.11);
  const traces=matrix.traces.map(t=>trace(matrix,picture,t.id));
  const words=lab.spi(...traces,1.65,0).map(e=>e.bytes[0]);
  assert.deepEqual(words.slice(0,4),[15,0,9,0]);
  assert.deepEqual(lab.spi(traces[0],traces[1],[],1.65,0),[]);
  const imu=plan(template(nano,'electronics_mpu6050_gy521_compact'));
  const first=lab.i2c((await worker(imu)).frame)[0];
  assert.equal(first.ms,.29);
  assert.deepEqual(first.bytes,[107,1]);
  const adc=plan(template(nano,'electronics_ads1115'));
  const read=lab.i2c(await advance(await worker(adc),30)).find(t=>t.direction==='Read' && t.register===0);
  assert.equal(read.address,72);
  assert.deepEqual(read.bytes,[51,144]);
  const duo=B.create(D,T.get('robot-duo')).circuit;
  for (const fault of [false,true]) {
    const robot=S.plan(duo,D,duo.states[0],fault,{failure:'sda'});
    const t=lab.i2c((await worker(robot)).frame)[0];
    assert.equal(t.address,104);
    assert.equal(t.register,117);
    assert.equal(t.status,fault?'NACK':'ACK');
    assert.deepEqual(t.bytes,fault?[]:[104]);
  }
  for (const board of [nano,pico]) {
    const display=plan(template(board,'display_st7789_130'));
    const f=await advance(await worker(display),620);
    const log=f.visual.tft.transfers;
    assert.ok(log.length>0 && log.length<=32);
    assert.ok(log.every(t=>t.ms<=f.now && t.bytes.length<=16));
    if (board===nano) assert.ok(log.every(t=>!t.bytes.length && t.length>0));
    else assert.ok(log.some(t=>t.operation==='Command' && t.bytes.length));
  }
}

(async()=>{
  await meter();
  await signals();
  await buses();
  console.log('Verified lab probes, passive resistance, pulse replay, RMS, triggers, gaps, PWM, serial decoding, I²C, SPI and CSV.');
})().catch(error=>{console.error(error);process.exitCode=1;});
