'use strict';

// Fixtures exercise acquisition and fitting. All readings here are synthetic.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {context,load,plan,B,D,P,E,worker}=require('./check_components.cjs');
const lab=require('../docs/lib/laboratory.js');
load('lib/measurement-view');
const {M,A,stream}=vm.runInContext('({M:DeckMeasurements,A:DeckStudy,stream:DeckInstrumentStream})',context);
const evaluate=async(p,run,measure)=>(await worker(p,p.program,run,measure)).frame;
const clock={column:0,unit:'s',zero:10,shift:0};
const metadata={name:'Trial 1',source:'Instrument CSV',date:'2026-03-01',specimen:'Test board',instrument:'Synthetic',
  feed:'@lead',volts:5,saved:123,notes:'Fixture only',role:'fit',clock};
const mapping=[
  {column:1,metric:'voltage/breadboard/A5',label:'Midpoint',unit:'V',input:'mV',tolerance:.03},
  {column:2,metric:'resistor/ma',label:'Branch',unit:'mA',input:'A',tolerance:.01}
];
const c={...metadata,mapping,text:'\ufeffs,"V, midpoint",A\r\n10,2480,.0025\r\n10.005,0,\r\n10.02,2540,2.5e-3\r\n'};
function parse() {
  const table=M.parse(c.text);
  assert.equal(table.columns[1],'V, midpoint');
  const times=M.align(table,clock,20);
  assert.deepEqual([...times],[0,5,20]);
  assert.deepEqual([...M.align(table,{...clock,shift:2},22)],[2,7,22]);
  const points=M.series(table,times,clock,mapping);
  assert.deepEqual(structuredClone(points),[[[0,2.48],[5,0],[20,2.54]],[[0,2.5],[20,2.5]]]);
  assert.deepEqual([...M.align(M.parse('us\tangle\n32000\t1'),{...clock,unit:'µs',zero:0},32)],[32]);
  assert.ok(!M.units('g').includes('kg'));
  assert.ok(M.units('g').includes('m/s²'));
  assert.equal(M.parse('ms,"a;b"\n0,2').columns[1],'a;b');
  assert.equal(M.parse('0;2.5\n10;3').rows.length,2);
  assert.equal(M.parse('t,"a""b"\n0,2').columns[1],'a"b');
  for (const text of ['','ms,ms\n0,4','t,a\n0,NaN','ms,v\n0,1.3.4','"a,b\n0,1',
    '0,1\n1,2,3','0,1\n'.repeat(501),'x'.repeat(M.limit+1)]) assert.throws(()=>M.parse(text));
  for (const text of ['10,2\n10,3','10,2\n9,3','9,2','10.0001,2','10.021,2',',2'])
    assert.throws(()=>M.align(M.parse(text),clock,20));
  for (const edit of [{column:0},{column:2},{input:'mA'},{metric:'resistor/ma'},{tolerance:0}])
    assert.throws(()=>M.series(table,times,clock,[{...mapping[0],...edit},mapping[1]]));
}

async function records() {
  const d=lab.divider(B,D,P).circuit;
  d.id='design-'+'a'.repeat(32);
  const p=plan(d),record=E.finish(E.capture(p),lab.burst(p,5,15,2));
  assert.throws(()=>M.trials({...c,date:'2026-02-31'},record));
  const trials=M.trials(c,record);
  let calls=0;
  const report=await A.compare(p,trials,(p,r,m)=>{
    calls++;assert.deepEqual([...m.times],[0,5,20]);
    return evaluate(p,r,m);
  });
  assert.equal(calls,1);
  assert.deepEqual([...report.results[0].values],[2.5,0,2.5]);
  assert.ok(!report.results[0].pass && report.results[1].pass);
  assert.ok(Math.abs(report.results[0].bias+.02/3)<1e-8);
  assert.equal(report.results[1].rmse,0);
  await assert.rejects(A.compare(p,trials,async(...args)=>{
    const r=await evaluate(...args);r.series[0].values[0]=null;return r;
  }),/Missing reading/);
  const files=new Map();
  const vfs={mkdir:async()=>{},fileSystem:{
    async readFile(k) {if (!files.has(k)) throw {code:'ENOENT'};return files.get(k);},
    async write(k,v,opts) {
      if (opts.exclusive?files.has(k):opts.expectedFile?.mtime!==files.get(k)?.mtime) throw {code:'ESTALE'};
      const revision={mtime:(files.get(k)?.mtime||0)+1,fileId:1};
      files.set(k,{...revision,bytes:new TextEncoder().encode(v)});
      return revision;
    }
  }};
  const one=A.open(vfs,d.id),two=A.open(vfs,d.id);
  const empty=await one.read();await two.read();
  const book=A.append(empty,trials,c);
  await one.save(book);
  await assert.rejects(two.save(book),/another tab/);
  const copy=await two.read();
  assert.ok(E.same(copy,book));
  assert.equal(copy.captures[0].text,c.text);
  assert.equal(copy.trials.length,2);
  assert.throws(()=>A.append(book,trials,c),/different/);
  const leak={...c,name:'Leaked',role:'check',clock:{...clock,shift:1}};
  assert.throws(()=>A.append(book,M.trials(leak,record),leak),/same role/);
  const corrupt=structuredClone(copy);
  corrupt.trials[0].points[0][1]=100;
  await assert.rejects(two.save(corrupt),/disagree/);
  await two.save(A.remove(copy,copy.trials[0]));
  const cleared=await one.read();
  assert.equal(cleared.trials.length,0);assert.equal(cleared.captures.length,0);
}

async function fit() {
  vm.runInContext('var DeckBoardView={};var document={createElement(){return {}},head:{append(s){s.onload()}}}',context);
  load('lib/circuit-designer');
  const designer=vm.runInContext('DeckCircuitDesigner',context);
  const d=await designer.clone(designer.sources().find(e=>e.id==='simulation-pan-tilt'));
  const opts=d.layout.simulation,p=plan(d.circuit,opts);
  const reference=plan(d.circuit,{...opts,drives:[{...p.routing.drives[0],centerUs:1550}]});
  const record=E.finish(E.capture(p),{now:1000,actions:[]});
  const metric='pan/angle';
  async function capture(times,role) {
    const {series}=await evaluate(reference,record.run,{times,ids:[metric]});
    const text=times.map((ms,i)=>[ms,series[0].values[i]*Math.PI/180].join(',')).join('\n');
    return {...metadata,name:role,role,feed:'power',text,clock:{column:0,unit:'ms',zero:0,shift:0},
      mapping:[{metric,column:1,label:'Pan',unit:'°',input:'rad',tolerance:.1}]};
  }
  const train=await capture([100,200,500,850],'fit'),test=await capture([300,900],'check');
  const train2={...train,text:train.text.split('\n').map((line,i)=>line+','+(i===2?'':90)).join('\n'),
    mapping:[...train.mapping,{column:2,metric:'tilt/angle',label:'Tilt',input:'°',unit:'°',tolerance:500}]};
  const trials=[...M.trials(train2,record),...M.trials(test,record)];
  const cfg={goal:'fit',axes:[{id:'pan/centerUs',min:1400,max:1600,count:5}]};
  let count=0;
  const result=await A.search(p,record,trials,cfg,async(q,run,spec)=>{
    if (count++<5) {
      assert.deepEqual([...spec.ids],['pan/angle','tilt/angle']);
      assert.deepEqual([...spec.times],[100,200,500,850]);
    } else assert.deepEqual([...spec.times],[300,900]);
    return evaluate(q,run,spec);
  });
  assert.equal(count,7);
  assert.equal(result.best.params[0],1550);
  assert.ok(result.passed && result.checks===1);
  const before=await A.compare(p,trials.slice(0,1),evaluate);
  const after=await A.compare(reference,trials.slice(0,1),evaluate);
  assert.ok(before.original && !before.results[0].pass && !after.original && after.results[0].pass);
}

async function serial() {
  const chunks=['ms,ang','le\r\n0,','2.1\n10,3.2\n11,'];
  let closed=0,unlocked=0,cancelled=0,text;
  const reader={async read(){return chunks.length?{value:new TextEncoder().encode(chunks.shift())}:{done:true};},
    releaseLock(){unlocked++;},async cancel(){cancelled++;}};
  const port={async open(opts){assert.equal(opts.baudRate,115200);},readable:{getReader:()=>reader},
    async close(){closed++;},get writable(){throw Error('Never access the output stream.');}};
  const api={requestPort:async()=>port};
  const end=await stream(api,115200,s=>{text=s;}).done;
  assert.equal(M.parse(text).rows.length,2);
  assert.ok(end.tail);
  chunks.push('0,3\n','1,4\n');
  const session=stream(api,115200,()=>session.stop());
  await session.done;
  assert.equal(chunks.length,1);
  chunks.push('x'.repeat(M.limit));
  await assert.rejects(stream(api,115200,()=>{}).done,/256 KiB/);
  assert.deepEqual([closed,unlocked,cancelled],[3,3,3]);
}
(async()=>{
  parse();await records();await fit();await serial();
  console.log('Verified physical log import, clock and unit alignment, serial capture, grouped storage, comparison, servo fit and independent checks.');
})().catch(e=>{console.error(e);process.exitCode=1;});
