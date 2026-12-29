'use strict';

// No network, credentials or hardware. Use --local-sftp for a real OpenSSH
// client/server pair talking over pipes inside a temporary directory.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const {D,context}=require('./check_components.cjs');
const {setupGuide,database,start,workerDriver}=require('./simulation/editor_host.cjs');
const deployment=require('../docs/lib/simulation/deployment.js');
const pi=require('../docs/lib/simulation/pi-deployment.js');
const {pairing,options,transfer}=require('./firmware/pi.cjs');
const docs=path.resolve(__dirname,'../docs');
const read=f=>fs.readFileSync(path.join(docs,f),'utf8');
const wiring=vm.runInContext(read('lib/wiring.js')+';DeckWiring',context);
const circuits=vm.runInContext('DeckCircuitDocuments',context);
const profiles=deployment.profiles.filter(p=>p.transport==='linux');
function listings() {
  assert.deepEqual(profiles.map(p=>p.piModel),['2b','3b','4b','5','zero2w']);
  const sources=[];
  for (const profile of profiles) {
    assert.equal(profile.helper,'sftp');
    assert(!profile.directUpload);
    for (const [id,item] of Object.entries(D.entries)) {
      if (!id.startsWith(profile.id+'--')) continue;
      const doc=circuits.get(id);
      const entry=pi.listing(profile,doc,D);
      assert.equal(entry?.guide,item.guide,id);
      const code=pi.example(entry,wiring);
      const published=read(item.guide).match(/<h3 id="example-code">[^<]+<\/h3><pre><code>([\s\S]+?)<\/code>/);
      if (!published) {assert.equal(code,undefined,id);continue;}
      const text=published[1].replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&');
      assert.equal(code,text+'\n',id);
      pi.checkSource(code);
      assert(pi.requirements(code).length,id);
      assert(!pi.listing(profile,{...doc,instances:[]},D));
      assert(!pi.listing({...profile,id:'other'},doc,D));
      sources.push(code);
    }
  }
  assert(sources.length>=130);
  const syntax=spawnSync('python3',['-c','import json,sys\nfor text in json.load(sys.stdin): compile(text,"main.py","exec")'],
    {input:JSON.stringify(sources),encoding:'utf8'});
  assert.equal(syntax.status,0,syntax.stderr);
  return sources.length;
}
async function panel() {
  const h=setupGuide('electronics_raspberry_pi_5--electronics_bh1750_gy302');
  h.load('lib/workbench.js');
  await h.until(()=>h.session && h.el('sim-state').textContent==='Idle');
  const simulated=h.session.getValue();
  const ui=id=>h.context.document.body.querySelectorAll('dialog').at(-1).querySelectorAll('[id]').find(n=>n.id==='pi-'+id);
  await h.el('program-deploy').click();
  await h.until(()=>ui('source').value.includes('smbus2'));
  h.window.confirm=()=>true;
  await ui('draft').click();
  assert.equal(ui('source').value,simulated);
  assert.match(ui('validation').textContent,/MicroPython/);
  assert(ui('download').disabled);
  await ui('guide').click();
  assert.match(ui('packages').textContent,/python3-smbus2/);
  const pair=async data=>{ui('helper').value=JSON.stringify(data);await ui('helper').emit('change');};
  await pair(pi.pair('3b','other'));
  assert(ui('review').hidden);
  assert.match(ui('pairing').textContent,/differs/);
  await pair(pi.pair('5','lab-pi'));
  await ui('review').click();
  assert(ui('request').value);
  ui('source').value='print("edited")\n';
  await ui('source').emit('input');
  assert.equal(ui('request').value,'');
  assert(ui('transfer').hidden);
  await ui('review').click();
  await ui('response').emit('input');
  ui('response').value=JSON.stringify({...pi.pair('5','lab-pi'),sha256:'mismatch',folder:'bad'});
  await ui('response').emit('change');
  assert.match(ui('status').textContent,/Unverified/);
  const warning=h.context.document.body.querySelectorAll('dialog').at(-1).querySelectorAll('[id]').find(n=>n.id==='deploy-checks-warning');
  assert(!warning.hidden);
  assert.match(h.el('program-deploy').textContent,/Inspect hardware/);
  assert(ui('commands').hidden);
  assert.equal(h.session.getValue(),simulated);
  await ui('review').click();
  h.session.setValue('# changed');
  await ui('response').emit('input');
  assert(ui('response').disabled && !ui('request').value);
  assert.match(ui('status').textContent,/reopen/);
  h.window.emit('pagehide');
}
async function editors() {
  const db=database(),trial=setupGuide('electronics_raspberry_pi_4b--electronics_bh1750_gy302',db);
  trial.load('lib/workbench.js');
  await trial.until(()=>trial.session && trial.el('sim-state').textContent==='Idle');
  trial.commands.saveProgram.exec();
  await trial.until(()=>trial.workers.length || trial.redirect);
  if (!trial.redirect) {
    const drive=await workerDriver(trial.workers.at(-1));
    await drive('verifyPython');
  }
  await trial.until(()=>trial.redirect);
  const id=trial.redirect.searchParams.get('circuit');
  const read=async p=>new TextDecoder().decode((await trial.vfs.fileSystem.readFile(p)).bytes);
  const {path:file}=JSON.parse(await read('/user_simulations/'+id+'/source.json'));
  const before=await read(file);
  trial.window.emit('pagehide');
  for (const page of ['user_circuits.html','simulation.html','ide.html']) {
    const h=await start(page,db,id,file,true);
    if (page!=='ide.html') await h.el('sim-open-program').click();
    const edited='print("hardware draft · μ")\n';
    h.session.setValue(edited);
    await h.el('program-deploy').click();
    const panel=h.context.document.body.querySelectorAll('dialog').at(-1);
    const ui=id=>panel.querySelectorAll('[id]').find(n=>n.id==='pi-'+id);
    await h.until(()=>ui('source').value.includes('smbus2'));
    h.window.confirm=()=>true;
    await ui('draft').click();
    assert.equal(ui('source').value,edited);
    const doc=h.context.document,create=doc.createElement,timeout=h.context.setTimeout;
    let download;
    doc.createElement=tag=>{
      const el=create(tag);
      if (tag==='a') el.click=()=>{download={name:el.download,blob:require('node:buffer').resolveObjectURL(el.href)};};
      return el;
    };
    h.context.setTimeout=(fn,ms)=>ms===30000?fn():timeout(fn,ms);
    await ui('download').click();
    assert.equal(download?.name,'main.py',ui('status').textContent);
    assert.equal(await download.blob.text(),edited);
    assert.equal(await read(file),before);
    assert.equal(h.session.getValue(),edited);
    h.window.emit('pagehide');
  }
}
function localClient(host,cwd,batch) {
  const server=['/usr/libexec/sftp-server','/usr/lib/openssh/sftp-server'].find(p=>fs.existsSync(p));
  assert(server,'Install OpenSSH sftp-server to run --local-sftp');
  const args=options(host).slice(0,-1).concat('-D',server);
  const run=input=>spawnSync('/usr/bin/sftp',args,{cwd,input,encoding:'utf8',timeout:10000});
  const first=run(batch);
  assert.equal(first.status,0,first.stderr);
  const folder=batch.match(/^mkdir (deck2000-[0-9a-f]{24})\n/)[1];
  assert.equal(fs.statSync(path.join(cwd,folder)).mode&0o777,0o700);
  const file=path.join(cwd,folder,'main.py');
  assert.equal(fs.statSync(file).mode&0o777,0o600);
  const collision=run(batch.replace('put main.py main.py','put main.py replaced.py'));
  assert.notEqual(collision.status,0);
  assert(!fs.existsSync(path.join(cwd,folder,'replaced.py')));
}
async function copies() {
  for (const host of ['-oProxyCommand=xxx','a b','a\nls','a;rm','a:b','a/a','a@b@c','%h','']) assert.throws(()=>pi.pair('5',host));
  assert.throws(()=>pi.pair('pico2','lab-pi'));
  assert.throws(()=>pairing({}),/No Pi/);
  for (const bad of ['','\0','a'.repeat(65537),'ü'.repeat(32769),'from machine import Pin','import micropython','sleep_ms(5)'])
    assert.throws(()=>pi.checkSource(bad));
  const target=pairing({DECK_PI_MODEL:'5',DECK_PI_HOST:'demo@lab-pi.local'});
  const args=options(target.host);
  assert.equal(args.at(-1),target.host);
  for (const key of ['StrictHostKeyChecking=yes','BatchMode=yes','ClearAllForwardings=yes','ForwardAgent=no'])
    assert(args.includes('-o'+key));
  const source='print("café · μ")\n# $HOME\n';
  const req=await pi.request(target,source);
  let called=0,tmp;
  function fake(host,cwd,batch) {
    called++;
    tmp=cwd;
    assert.equal(host,target.host);
    assert(!batch.includes(source));
    assert(!batch.includes(host));
    assert.match(batch,/^mkdir deck2000-[a-f0-9]{24}\n/);
    assert.equal(fs.readFileSync(path.join(cwd,'main.py'),'utf8'),source);
    fs.writeFileSync(path.join(cwd,'readback.py'),source);
  }
  for (const change of [{source:'print(1)'},{board:'unknown'},{host:'my-other-pi'},{path:'../other'},{command:'run'},{sha256:'bad'}])
    await assert.rejects(transfer({...req,...change},target,undefined,fake));
  await assert.rejects(transfer(req,target,AbortSignal.abort(),fake));
  assert.equal(called,0);
  const ok=await transfer(req,target,undefined,fake);
  assert.equal(pi.receipt(ok,req),ok.folder);
  const repeat=await pi.request(target,source);
  assert.throws(()=>pi.receipt(ok,repeat),/Unverified/);
  assert(!fs.existsSync(tmp));
  assert.throws(()=>pi.receipt({...ok,folder:'../unsafe'},req));
  await assert.rejects(transfer(req,target,undefined,(_,root)=>{
    tmp=root;fs.writeFileSync(path.join(root,'readback.py'),source.toUpperCase());
  }),/differ/);
  assert(!fs.existsSync(tmp));
  if (process.argv.includes('--local-sftp')) {
    const actual=await transfer(req,target,undefined,localClient);
    assert.notEqual(pi.receipt(actual,req),ok.folder);
    console.log('Verified local OpenSSH SFTP copy, permissions, readback and refusal to reuse a folder.');
  }
}
(async()=>{
  const count=listings();
  await panel();
  await editors();
  await copies();
  console.log('Verified '+count+' Python 3 examples for five Pi models, source separation, pairing, stale requests and SFTP checks.');
})().catch(error=>{console.error(error);process.exitCode=1;});
