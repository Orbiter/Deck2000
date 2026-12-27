// Run against an isolated browser profile, never a user's local workspace.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {pathToFileURL} = require('node:url');
const docs = path.join(__dirname, '../docs');
const lib = path.join(docs, 'lib/workspace');

async function checkModules() {
  // Exercise shared UI helpers without requiring a browser or touching IndexedDB.
  const aceDir = path.join(lib,'vendor/ace-1.45.2');
  const ace = require(path.join(aceDir,'ace.js'));
  require(path.join(aceDir,'ext-modelist.js'));
  for (const file of fs.readdirSync(aceDir).filter(name=>name.startsWith('mode-'))) require(path.join(aceDir,file));
  const zip = require(path.join(lib,'vendor/zip-2.25.0.min.js'));
  const context = vm.createContext({window:{ace}, zip, TextEncoder, TextDecoder, Uint8Array, Blob, EventTarget,
    WritableStream, TypeError, console});
  for (const file of ['vfs','files','vfs-browser','vfs-editor','studio-workspace','studio-state']) {
    vm.runInContext(fs.readFileSync(path.join(lib,file+'.js'),'utf8'),context,{filename:file+'.js'});
  }
  // Match the theme at editor creation and respond to DeckHeader's event
  // without opening another editor or replacing the current session.
  const root = {dataset:{theme:'dark'}};
  const document = context.document = Object.assign(new EventTarget(),{documentElement:root});
  const themes = [];
  context.getComputedStyle = ()=>({getPropertyValue:key=>key==='--mono' ? 'test-mono' : ''});
  context.window.ace = {edit(host,options) {
    assert.equal(options.fontFamily,'test-mono');
    themes.push(options.theme.isDark);
    return {setTheme:theme=>themes.push(theme.isDark)};
  }};
  context.createVfsAceEditor({});
  root.dataset.theme='light';
  document.dispatchEvent(new Event('deck2000-theme'));
  assert.deepEqual(themes,[true,false]);
  context.window.ace = ace;
  const tree = context.buildVfsTree(['Blink/','Blink/Blink.ino','data.bin','empty/']);
  assert.equal(tree.children.get('Blink').children.get('Blink.ino').path,'/Blink/Blink.ino');
  assert.equal(tree.children.get('empty').type,'folder');
  assert.deepEqual([...context.vfsSourceBytes('00 01 7f\nff',true)],[0,1,127,255]);
  for (const invalid of ['01 2','00 xy']) assert.throws(()=>context.vfsSourceBytes(invalid,true),/hexadecimal/);
  for (const [file,mode] of [['Blink.ino','c_cpp'],['a.json','json'],['b.py','python'],['a.unknown','text']]) {
    const {session} = context.createVfsAceSession(file,'hello');
    assert.equal(session.getMode().$id,'ace/mode/'+mode);
    session.insert({row:0,column:5},'!');
    assert.equal(session.getValue(),'hello!');
    session.destroy();
  }
  // The archive codec works independently of the object store.
  const {archive} = new context.VirtualFileSystem({});
  const pack = async entries=>{
    const {blob,name} = await archive.writeFolder('demo',entries,'demo/');
    return archive.readFolder(new File([blob],name));
  };
  const {entries} = await pack([{path:'empty/',value:''},{path:'demo.ino',value:'// µ'},
    {path:'bytes.bin',value:Uint8Array.of(0,255)}]);
  assert.equal(entries[0].path,'empty/');
  assert.equal(entries[1].value,'// µ');
  assert.deepEqual([...entries[2].value],[0,255]);
  await assert.rejects(pack([{path:'../unexpected', value:'outside'}]),/Unsafe filename|Invalid ZIP path/);
  let stored;
  const settings = {update: async (key,fn)=>{
    assert.equal(key,'studio.session');
    return stored = fn(structuredClone(stored));
  }};
  const workspace = vm.runInContext('new StudioWorkspace({})',context);
  const draft = value=>({version:1,tabs:[{path:'/x',base:'initial',draft:value}]});
  const first = draft('one'), second = draft('two');
  await context.writeStudioState(settings,first,workspace);
  await context.writeStudioState(settings,second,workspace);
  assert.equal(context.studioDrafts(stored.tabs[0]).length,2);
  await context.writeStudioState(settings,{version:1,tabs:[]},workspace,first);
  assert.equal(stored.tabs[0].draft,'two');
  console.log('Tree, Ace themes and sessions, binary editing, ZIP round trip, path checks and concurrent draft recovery passed.');
}

// Also usable in a standalone IndexedDB test environment with the workspace scripts loaded.
async function checkStorage() {
  const name = 'deck2000.test.' + crypto.randomUUID();
  const open = () => VirtualFileSystem.open({databaseName:name});
  const db = await open();
  const second = await open();
  function verify(value) { if (!value) throw new Error('VFS test failed at ' + new Error().stack); }
  async function rejects(action, code) {
    try { await action(); } catch (error) { if (error.code === code) return; throw error; }
    throw new Error('Expected ' + code);
  }
  try {
    await db.mkdir('/Blink/data/');
    await db.put('/Blink/Blink.ino','void setup() {}\n');
    await db.put('studio.session',{version:1,tabs:[]});
    verify((await second.ls('/')).join(',') === 'Blink/,Blink/Blink.ino,Blink/data/');
    const file = {path:'/Blink/Blink.ino', ...await readVfsSource(second,'/Blink/Blink.ino')};
    verify(file.text === 'void setup() {}\n' && !file.binary);
    await db.put(file.path,'newer');
    await rejects(()=>writeVfsSource(second,file,'stale'),'ESTALE');
    verify(await db.get(file.path) === 'newer');
    await rejects(()=>db.fileSystem.write(file.path,'old',{exclusive:true}),'EEXIST');
    await rejects(()=>db.fileSystem.mv('/Blink/','/Blink/data/loop/'),'EINVAL');
    await db.fileSystem.write('/Blink/data/x.bin',Uint8Array.of(0,255,1));
    const binary = {path:'/Blink/data/x.bin', ...await readVfsSource(db,'/Blink/data/x.bin')};
    verify(binary.binary && binary.text === '00 ff 01');
    await writeVfsSource(db,binary,'fe 00 01');
    await writeVfsSource(db,binary,'ff 00 0a');
    await db.fileSystem.mv('/Blink/data/','/Blink/assets/',{overwrite:false});
    verify((await second.fileSystem.readBytes('/Blink/assets/x.bin')).join(',') === '255,0,10');
    const zip = await db.archive.exportFolder('/Blink/');
    const copy = await db.archive.importFolder(new File([zip.blob],zip.name));
    verify(copy === '/Blink (2)/' && await db.get(copy+'Blink.ino') === 'newer');
    verify((await db.fileSystem.readBytes(copy+'assets/x.bin')).join(',') === '255,0,10');
    await db.deleteTree(copy);
    verify((await db.readFolderTree('/')).every(entry=>entry.path.startsWith('Blink/')));
    const reopened = await open();
    try { verify(await reopened.get(file.path) === 'newer'); } finally { reopened.close(); }
  } finally {
    db.close();
    second.close();
    await new Promise((resolve,reject)=>{
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
  }
}

async function checkPages() {
  const {chromium} = require('playwright-core');
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const context = await browser.newContext({offline:true});
    const errors = [];
    context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
    context.on('request',req=>{ if (/^https?:/.test(req.url())) errors.push(req.url()); });
    const url = name => pathToFileURL(path.join(docs,name)).href;
    async function checkAppearance(page) {
      assert.equal(await page.locator('header .sections a[aria-current]').count(),0);
      assert.equal(await page.locator('a[href$="/ide.html"], a[href$="/explorer.html"]').count(),0);
      assert.equal(await page.locator('main.workspace .tools .btn.primary').count(),1);
      for (const width of [375,820,1280]) {
        await page.setViewportSize({width,height:820});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
          [...document.querySelectorAll('.workspace-pane')].every(pane=>
            pane.getBoundingClientRect().height>100)), 'Workspace layout at '+width);
      }
      const readColors = ()=>page.evaluate(()=>({
        theme:document.documentElement.dataset.theme,
        surface:getComputedStyle(document.querySelector('.workspace-pane')).backgroundColor
      }));
      const before = await readColors();
      await page.click('#theme');
      const after = await readColors();
      assert.notEqual(after.theme,before.theme);
      assert.notEqual(after.surface,before.surface);
    }
    const explorer = await context.newPage();
    await explorer.goto(url('explorer.html'));
    await explorer.waitForSelector('#finder-list li');
    await checkAppearance(explorer);
    await explorer.evaluate(checkStorage);
    explorer.once('dialog',dialog=>dialog.accept('Blink.ino'));
    await explorer.click('#finder-create-file');
    await explorer.waitForSelector('#vfs-editor[open] .ace_content');
    await explorer.evaluate(()=>ace.edit('vfs-editor-input').setValue('void setup() {}',-1));
    await explorer.click('#vfs-editor-save');
    await explorer.waitForFunction(()=>document.querySelector('#finder-preview-body').textContent.includes('void setup'));
    const ide = await context.newPage();
    await ide.goto(url('ide.html'));
    await ide.click('[data-studio-file="/Blink.ino"] .studio-filename');
    await ide.waitForFunction(()=>document.querySelector('#studio-language').textContent === 'Arduino C++');
    await checkAppearance(ide);
    assert.equal(await ide.evaluate(()=>getComputedStyle(document.querySelector('#studio-editor')).backgroundColor),
      await ide.evaluate(()=>getComputedStyle(document.querySelector('#studio-workbench')).backgroundColor));
    assert.equal(await ide.evaluate(()=>ace.edit('studio-editor').getValue()),'void setup() {}');
    await ide.evaluate(()=>ace.edit('studio-editor').setValue('void loop() {}',-1));
    await ide.keyboard.press('Control+s');
    await ide.waitForFunction(()=>document.querySelector('#studio-save-status').dataset.state === 'saved');
    await explorer.bringToFront();
    await explorer.waitForFunction(()=>document.querySelector('#finder-preview-body').textContent.includes('void loop'));
    await ide.bringToFront();
    await ide.evaluate(()=>ace.edit('studio-editor').setValue('edited draft',-1));
    await ide.waitForFunction(async()=> (await vfs.get('studio.session')).tabs[0]?.draft === 'edited draft');
    await ide.reload();
    await ide.waitForFunction(()=>document.querySelector('#studio-save-status').dataset.state === 'dirty');
    assert.equal(await ide.evaluate(()=>ace.edit('studio-editor').getValue()),'edited draft');
    assert.equal(await explorer.evaluate(()=>vfs.get('/Blink.ino')),'void loop() {}');
    await ide.evaluate(()=>vfs.put('/Blink.ino','external edit'));
    await ide.click('#studio-save');
    await ide.waitForFunction(()=>document.querySelector('#studio-save-status').dataset.state === 'error');
    assert.equal(await explorer.evaluate(()=>vfs.get('/Blink.ino')),'external edit');
    await ide.setViewportSize({width:375,height:720});
    await ide.click('#studio-toggle');
    assert.ok(await ide.locator('#studio-editor').isVisible());
    await ide.setViewportSize({width:1280,height:840});
    await ide.click('#studio-program');
    await ide.waitForFunction(()=>document.querySelector('#studio-path').textContent.endsWith('/Blink.ino') &&
      ace.edit('studio-editor').getValue().includes('delay(1000)'));
    await ide.waitForFunction(()=>document.querySelector('#sim-power-apply')?.disabled);
    const plug=ide.locator('[data-socket="breadboard/I12"]');
    await ide.click('#fit');
    const boardWidth=()=>ide.locator('#circuit-board').evaluate(svg=>svg.viewBox.baseVal.width);
    const fitted=await boardWidth();
    await ide.click('#zoom-in');
    assert.ok(await boardWidth()<fitted);
    await ide.locator('#circuit-board').press('Home');
    assert.equal(await boardWidth(),fitted);
    await plug.dragTo(ide.locator('[data-end="breadboard/J12"]'));
    await ide.waitForSelector('[data-socket="breadboard/J12"]');
    await ide.click('#undo');
    await plug.waitFor();
    const sketch=await ide.textContent('#studio-path');
    const target=await ide.inputValue('#studio-circuit');
    const original=await ide.evaluate(()=>ace.edit('studio-editor').getValue());
    await ide.evaluate(text=>ace.edit('studio-editor').setValue(text,-1),original.replace('delay','oops'));
    // A competing edit must not move this board, overwrite the saved
    // circuit or make reloading the circuit discard the active source draft.
    await ide.evaluate(async id=>{
      const designs=DeckDesignStore.open(await vfsReady,'circuits',DeckCircuitSession.check);
      await designs.rename(await designs.read(id),'Edited elsewhere');
    },target.split('/')[0]);
    await plug.dragTo(ide.locator('[data-end="breadboard/J12"]'));
    const recovery=ide.locator('.design-recovery');
    await recovery.waitFor();
    assert.match(await recovery.innerText(),/pending edit/);
    assert.ok(await plug.isVisible());
    assert.ok(await ide.isDisabled('#sim-run'));
    assert.ok(await ide.isDisabled('#studio-circuit'));
    const reload=recovery.getByRole('button',{name:'Reload saved'});
    for (const decision of ['dismiss','accept']) {
      const prompt=ide.waitForEvent('dialog');
      const click=reload.click();
      const confirmation=await prompt;
      assert.match(confirmation.message(),/Discard the unsaved changes/);
      await confirmation[decision]();
      await click;
    }
    await recovery.waitFor({state:'hidden'});
    await ide.waitForFunction(()=>!document.querySelector('#studio-circuit').disabled);
    assert.match(await ide.locator('#studio-circuit option:checked').innerText(),/Edited elsewhere/);
    assert.ok(await plug.isVisible());
    assert.ok(await ide.isDisabled('#redo'));
    assert.equal(await ide.evaluate(()=>ace.edit('studio-editor').getValue()),original.replace('delay','oops'));
    await ide.click('#program-verify');
    await ide.waitForFunction(()=>ace.edit('studio-editor').session.getAnnotations().some(a=>a.text.includes('oops')));
    const edited=original.replaceAll('1000','200').replace('delay(200);','Serial.println(millis()); delay(200);');
    await ide.evaluate(text=>ace.edit('studio-editor').setValue(text,-1),edited);
    await ide.click('#program-compile');
    await ide.waitForFunction(()=>document.querySelector('#program-result').textContent.includes('Compiled for simulation'));
    await ide.click('#program-debug');
    await ide.waitForFunction(()=>document.querySelector('#sim-debug-location').textContent.includes('setup · Line 5'));
    assert.equal(await ide.evaluate(()=>ace.edit('studio-editor').getCursorPosition().row),4);
    await ide.click('#sim-debug-into');
    await ide.waitForFunction(()=>document.querySelector('#sim-debug-location').textContent.includes('setup · Line 6'));
    assert.equal(await ide.evaluate(()=>ace.edit('studio-editor').getCursorPosition().row),5);
    await ide.click('#sim-debug-stop');
    await ide.waitForFunction(()=>document.querySelector('#sim-state').textContent==='Stopped');
    await ide.click('#sim-run');
    await ide.waitForFunction(()=>document.querySelector('#sim-serial').textContent.includes('0.400 s'));
    assert.ok((await ide.textContent('#sim-power-total')).includes('mWh'));
    assert.equal(await ide.evaluate(async path=>(await readVfsSource(await vfsReady,path)).text,sketch),original);
    await ide.click('#sim-stop');
    await ide.click('#studio-assign');
    await ide.waitForFunction(()=>document.querySelector('#studio-save-status').dataset.state==='saved' &&
      !document.querySelector('#studio-assign').disabled);
    const circuit=await context.newPage();
    await circuit.goto(url('user_circuits.html')+'?edit='+target.split('/')[0]);
    await circuit.waitForFunction(path=>document.querySelector('#sim-source').value===path,sketch);
    await circuit.click('#sim-run');
    await circuit.waitForFunction(()=>document.querySelector('#sim-serial').textContent.includes('0.400 s'));
    await circuit.click('#sim-stop');
    await circuit.waitForFunction(()=>document.querySelector('#sim-state').textContent==='Stopped');
    await circuit.click('#sim-open-program');
    await circuit.waitForSelector('#program-editor:not([hidden]) .ace_content');
    assert.equal(await circuit.evaluate(()=>ace.edit('program-code').getValue()),edited);
    await circuit.evaluate(()=>ace.edit('program-code').setValue('invalid program',-1));
    await circuit.click('#program-save');
    await circuit.waitForSelector('#program-result[data-error]');
    assert.equal(await circuit.evaluate(async path=>(await vfsReady).get(path),sketch),edited);
    await circuit.evaluate(code=>ace.edit('program-code').setValue(code+'\n// Circuit edit\n',-1),edited);
    await circuit.click('#program-save');
    await circuit.waitForFunction(()=>document.getElementById('sim-code').textContent.includes('Circuit edit'));
    assert.equal(await ide.evaluate(()=>ace.edit('studio-editor').getValue()),edited);
    await circuit.evaluate(async path=>(await vfsReady).fileSystem.rm(path),sketch);
    await circuit.click('#sim-run');
    await circuit.waitForFunction(()=>document.querySelector('#sim-problem').textContent.includes('missing'));
    await ide.bringToFront();
    await ide.selectOption('#studio-circuit','simulation-pan-tilt');
    await ide.click('#studio-program');
    await ide.waitForFunction(()=>ace.edit('studio-editor').getValue().includes('motor9.attach(9)'));
    await ide.evaluate(()=>{
      const editor=ace.edit('studio-editor');
      editor.setValue(editor.getValue().replace('1250 + 500','1100 + 500'),-1);
    });
    await ide.click('#sim-run');
    await ide.waitForFunction(()=>document.querySelector('#sim-servos').textContent.includes('1600 µs'));
    await ide.waitForFunction(()=>document.querySelector('#sim-target-angle').textContent==='9.0°' &&
      parseFloat(document.querySelector('#sim-shaft-angle').textContent)>5 &&
      document.querySelector('#sim-joint-values').textContent.includes(document.querySelector('#sim-shaft-angle').textContent));
    await ide.click('#sim-explode');
    assert.equal(await ide.getAttribute('#sim-explode','aria-pressed'),'true');
    await ide.click('#sim-explode');
    await ide.click('#sim-stop');
    await ide.selectOption('#studio-circuit','electronics_arduino_nano_v3--display_grove_lcd_16x2_white_blue');
    await ide.click('#studio-program');
    await ide.waitForFunction(()=>ace.edit('studio-editor').getValue().includes('GROVE LCD 16x2'));
    await ide.evaluate(()=>{
      const editor=ace.edit('studio-editor');
      editor.setValue(editor.getValue().replace('GROVE LCD 16x2','FROM STUDIO'),-1);
    });
    await ide.click('#sim-run');
    await ide.waitForFunction(()=>document.querySelector('#sim-displays .sim-face')?.textContent.includes('FROM STUDIO'));
    await ide.click('#sim-stop');
    await ide.selectOption('#studio-circuit','electronics_nodemcu_lolin_v3--electronics_bmp180_gy68');
    await ide.click('#studio-guide');
    await ide.waitForFunction(()=>ace.edit('studio-editor').getValue().includes('Adafruit_BMP085 sensor'));
    await ide.click('#sim-run');
    await ide.waitForFunction(()=>document.querySelector('#sim-serial').textContent.includes('1013.00 hPa'));
    await ide.selectOption('#studio-circuit','simulation-serial-servo');
    await ide.click('#studio-program');
    await ide.waitForFunction(()=>ace.edit('studio-editor').getValue().includes('write(135)'));
    await ide.evaluate(()=>{
      const editor=ace.edit('studio-editor');
      editor.setValue(editor.getValue().replace('write(135)','write(120)'),-1);
    });
    await ide.click('#sim-run');
    await ide.fill('#sim-serial-input','R');
    await ide.click('#sim-serial-send');
    await ide.waitForFunction(()=>document.querySelector('#sim-serial').textContent.includes('Command (us) 1667'));
    await ide.selectOption('#studio-circuit','robot-duo');
    await ide.click('#studio-program');
    await ide.waitForFunction(()=>document.querySelector('#studio-path').textContent.endsWith('/duo.py'));
    await ide.evaluate(()=>{
      const editor=ace.edit('studio-editor');
      editor.setValue(editor.getValue().replace('bias = calibrate',"print('Edited')\n    bias = calibrate"),-1);
    });
    await ide.click('#sim-run');
    await ide.waitForFunction(()=>document.querySelector('#sim-serial').textContent.includes('Edited'));
    await ide.click('#sim-stop');
    assert.deepEqual(errors,[]);
    console.log('Offline IndexedDB, archives, both UIs, keyboard save, draft reload and stale writes passed.');
  } finally { await browser.close(); }
}

if (require.main === module) {
  checkModules().then(()=>process.argv.includes('--logic') ? undefined : checkPages())
    .catch(error=>{ console.error(error); process.exitCode = 1; });
}
module.exports = {checkStorage};
