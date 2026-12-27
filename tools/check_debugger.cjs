'use strict';
// Run the production blob and clock. The test owns interval ticks so that
// time only advances on a command or an explicit simulated display refresh.
const assert=require('node:assert/strict'),vm=require('node:vm');
const {context,S,P,B,D,T,worker,load,E,src,plan,nano,pico}=require('./check_components.cjs');
load('lib/laboratory');
const lab=vm.runInContext('DeckLab',context);
const filter=lab.transient(B,D,P,'nano-rc');
const bench=plan(filter.circuit,filter.layout.simulation);
const compile=(p,source)=>src.build(p.mode,'/bench.ino',source);
async function debug(p,program) {
  let tick;
  const timers={setInterval:fn=>{tick=fn;return 1;},clearInterval(){tick=null;}};
  const w=await worker(p,program,null,null,timers,true);
  async function drive(command,value) {
    await w.send(command,value);
    for (let i=0;!w.frame.done && !w.frame.paused;i++) {
      assert.ok(i<120 && tick,'Expected a debugger stop.');
      await w.send('displayed');
      await tick();
    }
    assert.ok(!w.frame.error,w.frame.error);
    return w.frame;
  }
  return {w,step:action=>drive('debugStep',action),resume:()=>drive('resume')};
}
const sketch=`int total=0;
int twice(int x) {
  int temp=x*2;
  delay(3);
  return temp;
}
void setup() {
  pinMode(9,OUTPUT);
  digitalWrite(9,HIGH);
  int n=twice(4);
  total=n+1;
  Serial.println(total);
}
void loop(){
  delay(10);
  total++;
}`;

async function statements() {
  const built=await compile(bench,sketch);
  const {w,step,resume}=await debug(bench,built);
  assert.equal(w.frame.now,0);
  assert.equal(w.frame.debug.reason,'Entry');
  assert.equal(w.frame.debug.point.line,8);
  assert.deepEqual(w.frame.debug.lines,[3,4,5,8,9,10,11,12,15,16]);
  await w.send('breakpoints',[10,12,16]);
  const first=await resume();
  assert.equal(first.debug.point.line,10);
  assert.equal(first.debug.reason,'Breakpoint');
  assert.equal(first.voltage[bench.routing.gpio[9]],5);
  assert.deepEqual(first.debug.calls[0].values,[]);
  const inside=await step('into');
  assert.deepEqual(inside.debug.calls.map(c=>[c.name,c.line]),[['twice',3],['setup',10]]);
  assert.equal(inside.debug.calls[0].values[0].value,4);
  const temp=await step('over');
  assert.deepEqual(temp.debug.calls[0].values.map(v=>v.value),[4,8]);
  const caller=await step('out');
  assert.equal(caller.now,3);
  assert.equal(caller.debug.point.line,11);
  assert.equal(caller.debug.calls[0].values[0].value,8);
  assert.equal(caller.debug.globals[0].value,0);
  const second=await resume();
  assert.equal(second.debug.globals[0].value,9);
  assert.deepEqual(second.serial,[]);
  const third=await resume();
  assert.equal(third.now,13);
  assert.deepEqual(third.serial,[{ms:3,text:'9'}]);
  assert.equal((await resume()).now,23);
  assert.equal(w.frame.debug.globals[0].value,10);
  await w.send('breakpoints',[]);
  assert.deepEqual(w.frame.debug.breakpoints,[]);
  const final=await w.send('stop');
  assert.equal(final.complete,false);
  assert.throws(()=>E.finish(E.capture(bench),final),/Incomplete/);
  const snapshot=E.capture(bench);
  assert.throws(()=>E.prepare(bench,{debug:true,replay:{snapshot,run:{now:10,actions:[]}}}),/live controller/);
  const again=await debug(bench,built);
  assert.deepEqual(again.w.frame.debug.breakpoints,[]);
  await again.w.send('breakpoints',[10]);
  await again.resume();
  assert.equal((await again.step('over')).debug.point.line,11);
  assert.equal(again.w.frame.now,3);
  await assert.rejects(again.w.send('breakpoints',[7]),/no executable statement/);
}

async function timing() {
  const normal=await worker(bench);
  const {w,resume,step}=await debug(bench);
  await w.send('breakpoints',[13]);
  const hit=await resume();
  assert.equal(hit.now,100);
  assert.equal(hit.debug.globals[0].value,1);
  while (normal.frame.now<100) await normal.send('step');
  assert.deepEqual(hit.readings,normal.frame.readings);
  assert.deepEqual(hit.edges,normal.frame.edges);
  await step('into');
  const next=await step('into');
  assert.deepEqual(next.serial,normal.frame.serial);
  assert.equal(next.serial[0].text,'A0 646');
  // Pause within a supply interval, then resume on the original grid.
  const source=`void setup(){
  pinMode(9,OUTPUT);
  digitalWrite(9,HIGH);
  delayMicroseconds(555);
  delayMicroseconds(9445);
  Serial.println(analogRead(A0));
}
void loop(){delay(100);}`;
  const usb=bench.routing.power.sources[0].id;
  const sag=plan(filter.circuit,{power:{sources:[{id:usb,feedback:true,resistanceOhm:5}]}});
  const program=await compile(sag,source);
  const plain=await worker(sag,program);
  const reference=await plain.send('step');
  const test=await debug(sag,program);
  await test.w.send('breakpoints',[5,6]);
  assert.equal((await test.resume()).now,.555);
  assert.equal((await test.resume()).now,10);
  // At the line-6 stop the 10 ms event group has not finished yet.
  // Compare at 20 ms, after both clocks have committed the supply tick.
  const observed=await test.w.send('step');
  assert.equal(observed.now,reference.now);
  assert.deepEqual(observed.serial,reference.serial);
  assert.deepEqual(observed.voltage,reference.voltage);
  assert.deepEqual(observed.readings,reference.readings);
}

async function controlFlow() {
  const source=`const int FIRST=1;
int total=0;
void setup(){
  byte values[]={0,1,2,3,4,5};
  for (byte i : values) {
    switch (i) {
      case 0: continue;
      case FIRST:
      case 2: total+=i; break;
      case 3: total+=5;
      default: total+=10;
    }
    if (i==4) break;
  }
  int x=4;
  do { if (--x==2) continue;
    total+=x;
  } while (x);
  for (int j=0;j<4;j++) {
    if (j==1) continue;
    total+=j;
  }
  while (true) { switch ('x') { case 'x': total++; break; } break; }
  Serial.println(total);
}
void loop(){delay(50);}`;
  const program=await compile(bench,source);
  const regular=await worker(bench,program);
  assert.equal(regular.frame.serial[0].text,'38');
  const {w,resume}=await debug(bench,program);
  await w.send('breakpoints',[15,24]);
  assert.equal((await resume()).debug.point.line,15);
  assert.deepEqual(w.frame.debug.calls[0].values[0].value,[0,1,2,3,4,5]);
  assert.ok(!w.frame.debug.calls[0].values.some(v=>v.name==='i'));
  await resume();
  assert.equal(w.frame.debug.globals.find(v=>v.name==='total').value,38);
  for (const body of ['continue;','break;','switch(0){case 1:break;case 1:break;}',
    'switch(0){default:break;default:break;}','switch(0){case 0: int x=1;}'])
    await assert.rejects(compile(bench,'void setup(){'+body+'} void loop(){}'),/Line 1/);
  const bad=await compile(bench,'void setup(){ int n=0;\n int x=5/n; } void loop(){ delay(1); }');
  const fault=await debug(bench,bad);
  const failed=await fault.step('into');
  assert.equal(failed.debug.point.line,2);
  const stop=await fault.step('over');
  assert.ok(stop.done && !stop.complete);
  assert.match(stop.debug.fault,/Line 2.*division by zero/);
  assert.equal(stop.debug.calls[0].values[0].value,0);
  await assert.rejects(worker(bench,bad),/division by zero/);
}

async function profiles() {
  const covered=new Set();
  async function compare(p,program) {
    // At the entry stop no instruction has run past the first source
    // point or sleep. Advancing by time must now match ordinary execution.
    const plain=await worker(p,program),{w}=await debug(p,program);
    for (let i=0;i<5;i++) {
      if (i) await plain.send('step');
      const observed=await w.send('step');
      for (const key of ['now','serial','edges','voltage','transactions','readings','servos','power'])
        assert.deepEqual(observed[key],plain.frame[key],p.mode+' · '+key+' at step '+i);
    }
    covered.add(p.mode);
  }
  await compare(bench);
  for (const key of [nano+'--electronics_mb102_breadboard',nano+'--electronics_hc_sr501',
    nano+'--display_max7219_8x8',nano+'--display_max7219_8x8--chain',
    nano+'--electronics_mpu6050_gy521_compact','robot-stride']) {
    const p=plan(T.get(key));
    assert.throws(()=>E.prepare(p,{debug:true}),/Make a source copy/);
    const program=await compile(p,S.program(p.mode,p.routing).source);
    const {w,step}=await debug(p,program);
    assert.equal(w.frame.debug.reason,'Entry',p.mode);
    const next=await step('into');
    assert.equal(next.debug.count,2,p.mode);
    assert.equal(next.debug.reason,'Step');
    await compare(p,program);
  }
  for (const id of ['electronics_d1_mini_esp8266_usb_c','electronics_esp12e_esp8266','electronics_esp32_s3_devkitc_1']) {
    const p=plan(T.get(id+'--electronics_ads1115'));
    const {w,step}=await debug(p);
    assert.equal(w.frame.debug.kind,'source');
    assert.equal((await step('over')).debug.count,2);
    await compare(p);
  }
  for (const key of [pico+'--electronics_ads1115','electronics_raspberry_pi_4b--electronics_ads1115','robot-duo']) {
    const p=plan(T.get(key));
    const {w,step}=await debug(p);
    assert.equal(w.frame.debug.kind,'sleep');
    assert.equal(w.frame.now,0);
    const wake=w.frame.debug.wake.duration;
    const second=await step('into');
    assert.equal(second.now,wake/1000);
    assert.equal(second.debug.count,2);
    assert.equal(second.debug.calls,undefined);
    await compare(p);
  }
  assert.equal(covered.size,13);
}

(async()=>{
  await statements();
  await timing();
  await controlFlow();
  await profiles();
  console.log('Verified source stepping, call frames, breakpoints, faults, control flow, time and MicroPython sleep steps across 13 profiles.');
})().catch(error=>{console.error(error);process.exitCode=1;});
