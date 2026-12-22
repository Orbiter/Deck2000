// Browser regression for the offline start page. Same setup as render_previews.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

async function check() {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    const errors = [], bundles = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{ if (req.url().includes('/mesh-')) bundles.push(req.url()); });
    await page.addInitScript(() => {
      // Watch the transition on the actual card canvas, independent of RAF timing.
      const ctx = CanvasRenderingContext2D.prototype, draw = ctx.drawImage;
      ctx.drawImage = function(source,...args) {
        const result = draw.call(this,source,...args);
        this.canvas.dataset.frame = source instanceof HTMLImageElement ? 'still' : 'live';
        return result;
      };
    });
    const url = pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href;
    await page.goto(url+'#view=models');
    const card = id=>page.locator('article').filter({has:page.locator('canvas[aria-label="'+id+'.json"]')});
    await page.waitForFunction(()=> {
      const shown = [...document.querySelectorAll('#list article canvas')].filter(c=>c.getBoundingClientRect().top<innerHeight);
      return shown.length && shown.every(c=>c.dataset.frame==='still');
    });
    const ids = await page.evaluate(()=>Object.keys(modelCatalog));
    for (const id of ids) {
      await card(id).scrollIntoViewIfNeeded();
      await card(id).locator('canvas[data-frame="still"]').waitFor();
    }
    const [download] = await Promise.all([page.waitForEvent('download'),card('rat01').locator('.download').click()]);
    assert.equal(JSON.parse(fs.readFileSync(await download.path())).id,'rat01');
    assert.deepEqual(bundles,[],'Browsing and downloading JSON should not build meshes');

    const lid = card('rat01').locator('.lid-toggle');
    await lid.click();
    await card('rat01').locator('.lid-toggle[aria-pressed=true]').waitFor();
    await lid.click();
    await card('rat01').locator('canvas').click();
    await page.locator('.expanded .drive-toggle').click();
    await page.locator('.expanded .drive-spacing').waitFor();
    await page.locator('.expanded .wall-toggle').click();
    await page.locator('.expanded .wall-toggle[aria-pressed=true]').waitFor();
    await page.locator('.expanded .wall-toggle').click();
    await page.locator('.expanded .instrument button').last().click();
    await page.locator('.expanded canvas[aria-label="rat01-blank.json"][data-frame="live"]').waitFor();
    await page.locator('.expanded .instrument button').first().click();
    await page.locator('.expanded .download:enabled').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.expanded').waitFor({state:'detached'});

    const cube = card('cube');
    await cube.scrollIntoViewIfNeeded();
    const canvas = cube.locator('canvas'), box = await canvas.boundingBox();
    const x = box.x+box.width/2, y = box.y+box.height/2;
    const axes = ()=>cube.locator('.axes').innerHTML();
    const home = await axes();
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+55,y+20,{steps:5});
    await page.mouse.up();
    await cube.locator('canvas[data-frame="live"]').waitFor();
    assert.notEqual(await axes(),home);
    assert.equal(await page.locator('.expanded').count(),0);
    await cube.locator('.reset').click();
    await page.waitForFunction(html=>document.querySelector('canvas[aria-label="cube.json"]').parentNode.querySelector('.axes').innerHTML===html,home);
    await card('cyberrack').locator('.wire').click();
    await card('cyberrack').locator('canvas[data-frame="live"]').waitFor();
    await card('deck9').locator('canvas').press('ArrowUp');
    await card('deck9').locator('canvas[data-frame="live"]').waitFor();
    await card('chick').locator('canvas').click();
    await page.locator('.expanded [data-hop]').waitFor();
    await page.locator('.expanded .edit-model').click();
    await page.locator('.editing [data-action=download]:enabled').waitFor();
    await page.waitForFunction(()=>document.querySelector('.editing .selection-size')?.textContent.includes('XYZ'));
    await page.evaluate(checkTransparency);
    await page.evaluate(checkCatalogSections);
    assert.equal(new Set(bundles).size,bundles.length,'Duplicate bundle requests');
    assert.deepEqual(errors,[]);
    console.log(ids.length+' grid previews, JSON, motion, swaps, drag, reset, wireframe, keyboard and editor OK.');
  } finally {
    await browser.close();
  }
}

// Start in the editor. The picker borrows cards from the same grids.
async function checkCatalogSections() {
  const find = selector => document.querySelector(selector);
  const check = (ok,message) => { if (!ok) throw Error(message); };
  async function until(selector) {
    for (let i=0;i<240;i++) {
      if (find(selector)) return find(selector);
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    throw Error('Missing '+selector);
  }
  const types = root => [...document.querySelectorAll(root+' input')].map(input=>input.value).sort().join(',');
  function checkOrigin(key, thirdParty) {
    const active = find('.sections [aria-current="page"]');
    const label = active.closest('[role=group]').getAttribute('aria-labelledby');
    const expected = thirdParty ? 'Third-party components' : 'Deck2000 designs';
    check(active.dataset.view===key && document.getElementById(label).textContent===expected,key+' group');
    const visible = document.querySelectorAll('.library-intro [data-intro]:not([hidden])');
    check(visible.length===1 && visible[0].dataset.intro===key,key+' introduction');
    check(visible[0].textContent.includes(thirdParty ? 'Deck2000 does not sell' : 'designed by Deck2000'),key+' origin');
  }
  const electronics = 'connector,controllers,displays,electronics,emitter,fan,motor,power';
  function checkStrutFasteners(filters, list) {
    const screws = find(filters+' input[value=screw]');
    const struts = find(filters+' input[value=aluminium-struts]');
    for (const toggle of [screws,struts,screws]) {
      toggle.click();
      const bolts = document.querySelectorAll(list+' article:not([hidden]) canvas:is([aria-label*="_bolt_square_"],[aria-label*="_bolt_wing_"])');
      check(bolts.length===6,list+' should show each of the six T-slot bolts once');
      const nuts = document.querySelectorAll(list+' article:not([hidden]) canvas[aria-label="aluminium-struts_10x10_nut_slot_m3.obj"]');
      check(nuts.length===1,list+' should show the M3 T-slot nut once');
      const standoffs = document.querySelectorAll(list+' article:not([hidden]) canvas[aria-label="aluminium-struts_10x10_spacer_m3.obj"]');
      check(standoffs.length===Number(screws.checked),list+' should show the 8 mm M3 standoff only in Screws & Nuts');
    }
    struts.click();
  }
  find('.editing [data-action=browse]').click();
  find('#picker [data-library=construction]').click();
  check(find('.picker-types input[value=screw]'),'Editor construction filters');
  checkStrutFasteners('.picker-types','#picker-list');
  find('#picker [data-library=electronics]').click();
  check(types('.picker-types')===electronics,'Editor electronics filters');
  check(find('.picker-types input').value==='controllers','Controllers first in the editor');
  check(find('#picker-list canvas[aria-label="electronics_arduino_nano_v3.obj"]'),'Nano V3.0 in the editor');
  check(find('#picker-list canvas[aria-label="electronics_nodemcu_lolin_v3.obj"]'),'LoLin V3 in the editor');
  check(find('#picker-list canvas[aria-label="electronics_esp12e_esp8266.obj"]'),'ESP-12E in the editor');
  check(find('#picker-list canvas[aria-label="electronics_d1_mini_lite_esp8285.obj"]'),'D1 Mini Lite in the editor');
  find('.picker-types input[value=emitter]').click();
  check(find('#picker-list article:not([hidden]) canvas[aria-label="electronics_mp3_tf_16p.obj"]'),'MP3 in editor Emitter filter');
  check(find('#picker-list article:not([hidden]) canvas[aria-label="electronics_hw069_tm1637.obj"]'),'HW-069 in editor Emitter filter');
  find('#picker .picker-close').click();
  location.hash = 'view=helpers';
  await until('.sections [data-view=construction][aria-current]');
  checkOrigin('construction',true);
  check(location.hash==='#view=construction' && find('#page-title').textContent==='Construction Library','Old Helpers link');
  check(!find('#format input') && !find('#types input[value=fan]'),'Construction filters and OBJ only');
  checkStrutFasteners('#types','#list');
  find('.sections [data-view=electronics]').click();
  await until('.sections [data-view=electronics][aria-current]');
  checkOrigin('electronics',true);
  check(!find('#format input') && types('#types')===electronics,'Electronics filters and OBJ only');
  check(find('#types input').value==='controllers','Controllers first in Electronics');
  find('#types input[value=fan]').click();
  check(find('#list article:not([hidden]) canvas').getAttribute('aria-label').startsWith('fan_'),'Fan grid');
  location.hash = 'view=helpers&type=power&helper=electronics_usb_a_2_wire';
  await until('.expanded .wiring select');
  check(location.hash.includes('view=electronics&type=connector'),'Old USB socket link');
  check(find('.expanded .wiring a[href*="view=electronics"]'),'Controller link');
  location.hash = 'view=electronics&type=audio&helper=electronics_mp3_tf_16p';
  await until('.expanded canvas[aria-label="electronics_mp3_tf_16p.obj"]');
  check(location.hash.includes('type=emitter') && find('#types input[value=emitter]:checked'),'Old Audio link selects Emitter');
  check(find('.expanded .connection pre').textContent.includes('01/001.mp3'),'MP3 first test');
  const controller = find('.expanded .wiring select');
  controller.value = 'electronics_raspberry_pi_5';
  controller.dispatchEvent(new Event('change'));
  check(find('.expanded .connection pre').textContent.includes('/dev/ttyAMA0'),'Pi 5 UART example');
  const next = find('.expanded [aria-label="Next wiring step"]');
  for (const step of ['Player power','UART','Speaker']) {
    check(find('.expanded .circuit:not([hidden]) svg').textContent.includes(step),'MP3 '+step);
    if (!next.disabled) next.click();
  }
  controller.value = 'electronics_d1_mini_lite_esp8285';
  controller.dispatchEvent(new Event('change'));
  check(find('.expanded .connection pre').textContent.includes('player(D6, D5)'),'Lite serial example');
  check(find('.expanded .supply').textContent.includes('Micro-USB'),'Lite USB supply');
  controller.value = 'electronics_nodemcu_lolin_v3';
  controller.dispatchEvent(new Event('change'));
  check(find('.expanded .connection pre').textContent.includes('player(D6, D5)'),'LoLin V3 serial example');
  controller.value = 'electronics_arduino_nano_v3';
  controller.dispatchEvent(new Event('change'));
  check(find('.expanded .connection pre').textContent.includes('player(8, 7)'),'Nano serial example');
  find('.expanded .references a[href*="connect=electronics_mp3_tf_16p"]').click();
  await until('.expanded canvas[aria-label="electronics_arduino_nano_v3.obj"]');
  check(find('.expanded .wiring select').value==='electronics_mp3_tf_16p','Nano reverse wiring link');
  check(find('.expanded .connection').textContent.includes('BSS138'),'Nano level converter');
  location.hash = 'view=parts';
  await until('.sections [data-view=parts][aria-current]');
  checkOrigin('parts',false);
  find('#format input[value=stl]').click();
  await until('#list article:not([hidden]) canvas[aria-label$=".stl"]');
  find('#format input[value=obj]').click();
  const edit = await until('#list article:not([hidden]) .edit:enabled');
  edit.click();
  const form = edit.closest('article').querySelector('form');
  form.querySelector('input').value = 'Test copy';
  form.querySelector('.cancel').click();
  check(form.hidden,'Close OBJ comment editor');
  find('.sections [data-view=models]').click();
  await until('.sections [data-view=models][aria-current]');
  checkOrigin('models',false);
}

// Use the editor's visible canvas so this also exercises the software renderer.
async function checkTransparency() {
  const editor = document.querySelector('.editing');
  const canvas = editor.querySelector('canvas');
  const control = key=>editor.querySelector('[data-action="transparent-'+key+'"]');
  const all = control('all'), selection = control('selection'), reset = control('reset');
  const pressed = button=>button.getAttribute('aria-pressed');
  const frame = ()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function coverage() {
    await frame();
    await frame();
    const {data} = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
    let alpha = 0;
    for (let i=3;i<data.length;i+=4) alpha += data[i];
    return alpha;
  }
  const original = await coverage();
  all.click();
  const faded = await coverage();
  if (!(faded > 0 && faded < original)) throw Error('Expected translucent geometry');
  all.click();
  if (await coverage() !== original) throw Error('Material restoration failed');
  selection.click();
  if (pressed(all)!=='mixed' || pressed(selection)!=='true') throw Error('Single-part transparency failed');
  canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'a',ctrlKey:true,bubbles:true}));
  if (pressed(selection)!=='mixed') throw Error('Expected a mixed selection');
  selection.click();
  if (pressed(all)!=='true') throw Error('Group transparency failed');
  reset.click();
  if (pressed(all)!=='false' || !reset.disabled) throw Error('Transparency reset failed');
}
check().catch(error=>{console.error(error);process.exitCode=1;});
