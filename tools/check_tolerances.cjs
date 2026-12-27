'use strict';

// Software fixtures only. No sample here represents a measured production lot.
const {assert,near,capture,evaluate,sample,lab,U,robot,S,src,plan,nano,template}=require('./simulation/study_fixtures.cjs');
function config(p,metric,ids,extra={}) {
  const m=U.model(p);
  return {version:1,method:'corners',seed:42,count:8,metric,measure:'end',
    low:null,high:null,error:null,axes:ids.map(id=>U.domain(m.fields.get(id))),...extra};
}
const resistor='part/resistor/ohm',cap='part/capacitor/farad',output='capacitor/capacitorV';
async function divider() {
  const p=await sample('divider'),m=U.model(p),record=capture(p,100);
  const c=config(p,'voltage/breadboard/A5',[resistor,'part/resistor-2/ohm'],{low:2.4,high:2.6});
  const before=JSON.stringify([p.base.document,p.options,p.routing,record,c]);
  assert.equal(c.axes[0].basis,'assumed');
  assert.equal(U.design(c,m).builds.length,4);
  const data=await U.run(p,record,c,evaluate);
  near(data.nominal.value,2.5);
  near(data.summary.min,2.375);
  near(data.summary.max,2.625);
  assert.equal(data.inside,2);
  assert.equal(data.outside,2);
  assert.equal(data.failed,0);
  assert.equal(data.bands[0].count,4);
  assert.equal(data.bands.at(-1).median,2.5);
  assert.equal(JSON.stringify([p.base.document,p.options,p.routing,record,c]),before);
  const table=U.exportRows(data,c,m);
  assert.equal(table.length,6);
  assert.ok(table.every(r=>r.length===table[0].length));
  assert.match(lab.csv(table),/950\.?.*1050/);
  const bounded=await U.run(p,record,{...c,error:.03},evaluate);
  assert.equal(bounded.uncertain,2);
  assert.equal(bounded.outside,0);
  const shared={...c,axes:c.axes.map(a=>({...a,lot:'A'}))};
  const corners=await U.run(p,record,shared,evaluate);
  assert.equal(corners.inside,2);
  assert.equal(corners.rows.length,2);
  near(corners.summary.min,2.5);
  near(corners.summary.max,2.5);
  const tracked=await U.run(p,record,{...shared,method:'sample'},evaluate);
  assert.equal(tracked.association.length,1);
  assert.equal(tracked.association[0].rho,null);
  assert.ok(tracked.rows.every(row=>row.values[0]===row.values[1]));
  const sampled={...c,method:'sample'};
  const a=await U.run(p,record,sampled,evaluate);
  const b=await U.run(p,record,sampled,evaluate);
  assert.deepEqual(a,b);
  assert.notDeepEqual(U.design({...sampled,seed:0},m).builds,U.design(sampled,m).builds);
  for (const i of [0,1]) {
    const bins=new Set(a.rows.map(r=>Math.floor(8*(r.values[i]-950)/100)));
    assert.equal(bins.size,8);
  }
  const triangle=U.design({...sampled,axes:sampled.axes.map(a=>({...a,shape:'triangle'}))},m);
  assert.ok(triangle.builds.every((values,i)=>Math.abs(values[0]-1000)<Math.abs(a.rows[i].values[0]-1000)));
  near(U.correlation([1,1,3,4],[12,12,8,7]),-1);
  near(U.stats([1,2,3,4]).p05,1.15);
  assert.equal(U.stats([]),null);
  for (const bad of [{seed:-1},{seed:2**32},{count:129},{method:'unbounded'},{metric:'unavailable'},
      {error:-1},{low:3},{axes:[]},{axes:[c.axes[0],c.axes[0]]},
      ...[{id:'missing'},{high:NaN},{low:0},{high:960},{lot:'E'},{shape:'other'},{basis:'verified'}]
        .map(patch=>({axes:[{...c.axes[0],...patch}]}))])
    assert.throws(()=>U.design({...c,...bad},m));
  const changed=structuredClone(record);
  const part=changed.snapshot.circuit.instances.find(p=>p.id==='resistor');
  part.label='Divider input';
  near((await U.run(p,changed,c,evaluate)).nominal.value,data.nominal.value);
  part.parameters.resistanceOhm=1500;
  await assert.rejects(U.run(p,changed,c,evaluate),/current circuit/);
  await assert.rejects(U.run(p,capture(p,0),c,evaluate),/millisecond/);
  await assert.rejects(U.run(p,capture(p,60001),c,evaluate));
  return {record,c,p};
}
async function failures({record,c,p}) {
  // A failed worker, missing reading and partial load must remain distinct.
  let calls=0;
  async function observe(...args) {
    const data=await evaluate(...args);
    calls++;
    if (calls===2) throw Error('Rejected build');
    if (calls===3) data.series[0].values[1]=null;
    if (calls===4) data.series[0].values[100]=null;
    if (calls===5) { data.partial=true;data.over=true; }
    return data;
  }
  const report=await U.run(p,record,c,observe);
  assert.equal(report.failed,2);
  assert.equal(report.summary.count,2);
  assert.equal(report.bands[1].count,1);
  assert.equal(report.partial,1);
  assert.equal(report.over,1);
  assert.match(report.rows[0].error,/Rejected/);
  assert.match(report.rows[2].error,/Missing/);
  calls=0;
  assert.equal((await U.run(p,record,{...c,measure:'min'},observe)).failed,3);
  calls=0;
  await assert.rejects(U.run(p,record,c,(...args)=>{
    if (calls++) throw Object.assign(Error('Cancelled'),{name:'AbortError'});
    return evaluate(...args);
  }),/Cancelled/);
  assert.equal(calls,2);
  await assert.rejects(U.run(p,record,c,async()=>({series:[]})),/channel changed/);
}
async function transient() {
  const rc=await sample('rc');
  const cfg=config(rc,output,[resistor,cap]);
  const d=await U.run(rc,capture(rc,100),cfg,evaluate);
  near(d.nominal.value,3.15784591944);
  assert.ok(d.summary.min<3 && d.summary.max>3.3);
  const rlc=await sample('rlc');
  const peak=await U.run(rlc,capture(rlc,100),config(rlc,output,['winding/resistor'],{measure:'max'}),evaluate);
  near(peak.nominal.value,8.02947716772);
  assert.ok(peak.summary.min<8 && peak.summary.max>8);
  const pixels=await sample('simulation-power-pixels');
  const current=config(pixels,'feed/power/avg',['load/matrix/fullMa']);
  current.axes[0].low=10;
  const budget=await U.run(pixels,capture(pixels,2200),current,evaluate);
  assert.equal(budget.over,1);
  assert.equal(budget.failed,0);
  const q=await sample('nano-rc');
  const source=S.program(q.mode,q.routing).source;
  q.program=await src.build('nano','/bench.ino',source.replace('delay(100)','delay(180)'));
  const r=capture(q,100),c=config(q,output,[cap,'passive/esr']);
  const edited=await U.run(q,r,c,evaluate);
  near(edited.nominal.value,d.nominal.value);
  assert.equal(edited.failed,0);
  assert.ok(edited.summary.max>edited.summary.min);
  q.program=await src.build('nano','/bench.ino',source);
  await assert.rejects(U.run(q,r,c,evaluate),/current circuit/);
}
async function mechanical() {
  const p=await sample('simulation-pan-tilt'),m=U.model(p);
  assert.ok(!m.fields.has('program/tilt'));
  const varied=config(p,'pan/angle',['pan/speedDps','joint/deck/pivotX']);
  const pan=await U.run(p,capture(p,100),varied,evaluate);
  assert.equal(pan.failed,0);
  assert.notEqual(pan.rows[0].value,pan.rows[1].value);
  assert.notEqual(pan.rows[0].value,pan.rows[2].value);
  const dims=config(p,'pan/angle',[...m.fields.keys()].slice(0,8));
  assert.throws(()=>U.design(dims,m),/7 independent/);
  dims.axes[0].lot=dims.axes[1].lot='A';
  assert.equal(U.design(dims,m).builds.length,128);
  const rover=await sample('simulation-rover-sprint'),base='body/base/grams';
  const original=JSON.stringify(rover.options);
  const field=U.model(rover).fields.get(base);
  assert.equal(field.origin,'measured');
  assert.equal(field.value,64);
  assert.equal(U.domain(field).basis,'assumed');
  const mass=[];
  const run=await U.run(rover,capture(rover,100),config(rover,'forward',[base]),(q,...args)=>{
    const {dc,mechanism}=q.routing;
    mass.push([dc.knownMass,dc.yawInertia,mechanism.properties.massKg]);
    return evaluate(q,...args);
  });
  assert.equal(run.failed,0);
  near(mass[1][0],mass[0][0]-3.2);
  near(mass[2][2],mass[0][2]+.0032);
  assert.ok(mass[2][1]>mass[1][1]);
  assert.ok(run.rows[0].value>run.rows[1].value);
  assert.equal(JSON.stringify(rover.options),original);
  const rat=await sample('rat01');
  const part=U.model(rat).fields.get('part/echo-high/ohm');
  assert.equal(U.domain(part).basis,'specified');
  near(U.domain(part).low,326.7);
  const timed=capture(rat,440,[{ms:200,value:{dc:{steer:'L'}}}]);
  const trip=await U.run(rat,timed,config(rat,'forward',['chassis/mass']),evaluate);
  assert.equal(trip.failed,0);
  assert.ok(trip.summary.max>trip.summary.min);
}
async function sensors() {
  const p=plan(template(nano,'electronics_mpu6050_gy521_compact'));
  const c=config(p,'imu/countsX',['imu/imu/gyroX']);
  const d=await U.run(p,capture(p,450),c,evaluate);
  near(d.nominal.value,0);
  near(d.summary.min,-131);
  near(d.summary.max,131);
  assert.equal(p.routing.imuBias,undefined);
  // A component-mode controller reads the biased, quantized accelerometer.
  const pico=plan(template('electronics_raspberry_pi_pico2','electronics_mpu6050_gy521_compact'));
  const id=pico.routing.imus[0].id;
  const acceleration=config(pico,id+'/accelZ',['imu/'+id+'/accelZ']);
  const z=await U.run(pico,capture(pico,500),acceleration,evaluate);
  near(z.nominal.value,1);
  near(z.summary.min,1-164/16384);
  near(z.summary.max,1+164/16384);
  const duo=await sample('robot-duo',{leg:robot.defaults()});
  const m=U.model(duo);
  assert.ok(!m.fields.has('scale') && m.fields.has('leg/friction'));
  const rig=await U.run(duo,capture(duo,450),config(duo,'imu/gyroX',['mass/0','imu/imu/gyroX']),evaluate);
  assert.equal(rig.failed,0);
  near(rig.summary.min,-1);
  near(rig.summary.max,1);
  // A full Pico 2 run with control active, past the supported startup.
  const roll=config(duo,'peakRoll',['left-roll/zero','mass/0','leg/friction']);
  const motion=await U.run(duo,capture(duo,2200),roll,evaluate);
  assert.equal(motion.failed,0);
  assert.equal(motion.summary.count,8);
  assert.ok(motion.summary.min<motion.nominal.value && motion.nominal.value<motion.summary.max);
  assert.equal(motion.association[0].label,m.fields.get('left-roll/zero').label);
}
async function storage({record,c}) {
  const id='design-'+'a'.repeat(32);
  record=structuredClone(record);
  record.snapshot.circuit.id=id;
  const data={id,record,config:c,version:1};
  let file=null,n=0;
  const fail=code=>{throw Object.assign(Error(code),{code});};
  const db={mkdir:async()=>{},fileSystem:{
    readFile:async()=>file?structuredClone(file):fail('ENOENT'),
    write:async(path,text,opts)=>{
      assert.equal(path,'/user_simulations/'+id+'/tolerances.json');
      if (opts.exclusive && file) fail('EEXIST');
      if (!opts.exclusive && opts.expectedFile.mtime!==file.mtime) fail('ESTALE');
      file={bytes:new TextEncoder().encode(text),mtime:++n};
      return {mtime:n};
    }
  }};
  assert.throws(()=>U.open(db,'../'));
  const a=U.open(db,id),b=U.open(db,id);
  await assert.rejects(a.save(data),/Reload/);
  assert.equal(await a.read(),null);
  await b.read();
  await a.save(data);
  await assert.rejects(b.save(data),/Another tab/);
  assert.deepEqual(structuredClone(await b.read()),structuredClone(data));
  await a.save(data);
  await assert.rejects(b.save(data),/Another tab/);
  await assert.rejects(a.save({...data,config:{...c,method:'unknown'}}));
  await assert.rejects(a.save({...data,id:'wrong'}));
}
(async()=>{
  const fixture=await divider();
  await failures(fixture);
  await transient();
  await mechanical();
  await sensors();
  await storage(fixture);
  console.log('Verified tolerance sampling, batch tracking, error bounds, electrical and mechanical workers, MPU6050 offsets, failures and saved studies.');
})().catch(error=>{console.error(error);process.exitCode=1;});
