// Browser regression for the offline start page. Same setup as render_previews.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const {paths:menuPaths} = require('../docs/lib/site-header.js');

// Exercise the real offline entry at phone width. Report local lab timings
// without turning machine-specific time thresholds into correctness checks.
async function checkMobile(browser) {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,
    hasTouch:true,deviceScaleFactor:3,reducedMotion:'reduce'});
  const requests = [], errors = [];
  page.on('request',req=>requests.push(req.url()));
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.gridMetrics = {layoutShift:0,longTasks:0};
    for (const type of ['largest-contentful-paint','layout-shift','longtask']) {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) continue;
      new PerformanceObserver(list=>{
        for (const entry of list.getEntries()) {
          if (type==='largest-contentful-paint') window.gridMetrics.lcp = Math.round(entry.startTime);
          if (type==='layout-shift' && !entry.hadRecentInput) window.gridMetrics.layoutShift += entry.value;
          if (type==='longtask') window.gridMetrics.longTasks++;
        }
      }).observe({type,buffered:true});
    }
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function(source,...args) {
      const result = draw.call(this,source,...args);
      if (source instanceof HTMLImageElement) this.canvas.dataset.still = 'true';
      return result;
    };
  });
  const root = pathToFileURL(path.resolve(__dirname,'../docs')+'/');
  for (const key of ['models','parts','construction','electronics']) {
    requests.length = 0;
    await page.goto(new URL(key==='models'?'index.html':menuPaths[key],root).href);
    await page.waitForURL(new URL(menuPaths[key],root).href);
    const cards = page.locator('#list article:not([hidden])');
    await cards.first().locator('canvas[data-still]').waitFor();
    const stats = await page.evaluate(async ()=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      return {...window.gridMetrics,firstPaint:performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
        stills:document.querySelectorAll('#list canvas[data-still]').length};
    });
    console.log(key+' mobile startup',stats);
    assert.ok(stats.stills < await cards.count(),key+' should skip distant previews');
    assert.equal(await page.locator('#list .parts-list').count(),0);
    await cards.last().scrollIntoViewIfNeeded();
    await cards.last().locator('canvas[data-still]').waitFor();
    assert.deepEqual(requests.filter(src=>/\/mesh-|\/models\/previews\.js|\/lib\/(editor|wiring|mounts)\.js/.test(src)),[]);
    assert.deepEqual(errors,[]);
  }
  await page.close();
}

async function check() {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    await checkMobile(browser);
    const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    const errors = [], bundles = [];
    page.on('pageerror',e=>errors.push(e.message));
    // Separate documents have separate bundle caches.
    page.on('request',req=>{
      if (req.isNavigationRequest()) {
        if (new Set(bundles).size!==bundles.length) errors.push('Duplicate bundle requests');
        bundles.length=0;
      }
      if (req.url().includes('/mesh-')) bundles.push(req.url());
    });
    await page.addInitScript(() => {
      // Watch the transition on the actual card canvas, independent of RAF timing.
      const ctx = CanvasRenderingContext2D.prototype, draw = ctx.drawImage;
      ctx.drawImage = function(source,...args) {
        const result = draw.call(this,source,...args);
        this.canvas.dataset.frame = source instanceof HTMLImageElement ? 'still' : 'live';
        return result;
      };
    });
    const url = pathToFileURL(path.resolve(__dirname,'../docs',menuPaths.models)).href;
    await page.goto(url);
    assert.deepEqual(errors,[],'The model grid must initialize without script errors');
    const card = id=>page.locator('article').filter({has:page.locator('canvas[aria-label="'+id+'.json"]')});
    async function checkNavigationHelp(root,firstAction) {
      const help = page.locator('#navigation-help');
      const before = page.url();
      await root.locator('.navigation-info').click();
      await help.waitFor();
      assert.equal(await help.locator('dt:visible').first().textContent(),firstAction);
      await page.keyboard.press('Escape');
      await help.waitFor({state:'hidden'});
      assert.equal(page.url(),before);
      await root.locator('canvas').press('?');
      await help.locator('button').click();
      await help.waitFor({state:'hidden'});
    }
    await page.waitForFunction(()=> {
      const shown = [...document.querySelectorAll('#list article canvas')].filter(c=>c.getBoundingClientRect().top<innerHeight);
      return shown.length && shown.every(c=>c.dataset.frame==='still');
    });
    const ids = await page.evaluate(()=>Object.keys(modelCatalog));
    for (const id of ids) {
      assert.equal(await card(id).locator('.explode-toggle').count(),1,id);
      await card(id).scrollIntoViewIfNeeded();
      await card(id).locator('canvas[data-frame="still"]').waitFor();
    }
    const [download] = await Promise.all([page.waitForEvent('download'),card('rat01').locator('.download').click()]);
    assert.equal(JSON.parse(fs.readFileSync(await download.path())).id,'rat01');
    assert.deepEqual(bundles,[],'Browsing and downloading JSON should not build meshes');

    for (const [id,label] of [['robot-twin-gripper','Grip'],['feetech-st3215','Swing']]) {
      const joint = card(id);
      const play = joint.locator('.motion-toggle');
      assert.equal(await play.textContent(),label);
      await play.click();
      await joint.locator('canvas[data-frame="live"]').waitFor();
      assert.equal(await play.textContent(),'Stop');
      await joint.locator('canvas').evaluate(async canvas=>{
        const start = canvas.toDataURL();
        for (let i=0;i<20;i++) {
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if (canvas.toDataURL()!==start) return;
        }
        throw Error('Expected joint motion');
      });
      await play.click();
      assert.equal(await play.getAttribute('aria-pressed'),'false');
      await joint.locator('.expand').click();
      await page.locator('.expanded .download:enabled').waitFor();
      await play.click();
      await joint.locator('.explode-toggle').click();
      assert.equal(await play.textContent(),label);
      await joint.locator('.explode-toggle[aria-pressed=true]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.expanded').waitFor({state:'detached'});
      await page.goto(url);
    }

    const lid = card('rat01').locator('.lid-toggle');
    await lid.click();
    await card('rat01').locator('.lid-toggle[aria-pressed=true]').waitFor();
    await card('rat01').locator('.explode-toggle').click();
    assert.equal(await lid.getAttribute('aria-pressed'),'false');
    await card('rat01').locator('canvas').click();
    const spacing = page.locator('.expanded .assembly-views input');
    await spacing.waitFor();
    await spacing.press('Home');
    assert.equal(await spacing.inputValue(),'0');
    await spacing.press('End');
    assert.equal(await spacing.inputValue(),'100');
    await page.locator('.expanded .drive-toggle').click();
    assert.equal(await spacing.isVisible(),false);
    await page.locator('.expanded .drive-spacing').waitFor();
    await page.locator('.expanded .wall-toggle').click();
    await page.locator('.expanded .wall-toggle[aria-pressed=true]').waitFor();
    await page.locator('.expanded .wall-toggle').click();
    const instrument = page.getByRole('group',{name:'Instrument panel',exact:true});
    const lidar = page.getByRole('group',{name:'LiDAR',exact:true});
    await instrument.getByRole('button',{name:'Blank plate'}).click();
    await page.locator('.expanded canvas[aria-label="rat01-blank.json"][data-frame="live"]').waitFor();
    await lidar.getByRole('button',{name:'None'}).click();
    await page.locator('.expanded canvas[aria-label="rat01-blank-lidar-none.json"][data-frame="live"]').waitFor();
    const tile = page.locator('.expanded .print-parts a[href*="vl53l0x-lidar-grille-tile"]');
    assert.equal(await tile.count(),0);
    assert(page.url().includes('panel=blank') && page.url().includes('lidar=none'));
    const drivers = page.getByRole('group',{name:'Motor driver',exact:true});
    await drivers.getByRole('button',{name:'L9110S'}).click();
    await page.locator('.expanded canvas[aria-label="rat01-blank-lidar-none-l9110s.json"][data-frame="live"]').waitFor();
    const [alternate] = await Promise.all([page.waitForEvent('download'),page.locator('.expanded .download').click()]);
    const instances = JSON.parse(fs.readFileSync(await alternate.path())).instances;
    assert.equal(instances.find(i=>i.id==='bridge').helper,'electronics_l9110s');
    assert(!instances.some(i=>i.helper==='electronics_vl53l0x' || i.helper==='display_ssd1306_096'));
    await lidar.getByRole('button',{name:'Both'}).click();
    assert.equal(await tile.count(),1);
    await instrument.getByRole('button',{name:'OLED display'}).click();
    await page.locator('.expanded canvas[aria-label="rat01-l9110s.json"][data-frame="live"]').waitFor();
    await drivers.getByRole('button',{name:'DRV8833'}).click();
    assert(!page.url().includes('driver='));
    await page.locator('.expanded .download:enabled').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.expanded').waitFor({state:'detached'});

    await page.goto(url);
    const cube = card('cube');
    await cube.scrollIntoViewIfNeeded();
    await checkNavigationHelp(cube,'Rotate');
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
    await canvas.click();
    await cube.locator('.camera-tools').waitFor();
    await checkNavigationHelp(cube,'Find a part');
    assert.equal(await cube.locator('.parts-total').textContent(),'12 parts');
    assert.equal(await cube.locator('.lid-toggle').count(),0);
    await cube.locator('.explode-toggle').click();
    assert.equal(await cube.locator('.explode-toggle').textContent(),'Assemble');
    await cube.locator('.explode-toggle').click();
    // Keep the 900px-high picking fixture independent of the two navigation rows.
    const inset=await canvas.evaluate(node=>node.getBoundingClientRect().top);
    await page.setViewportSize({width:1440,height:900+Math.round(inset)});
    await page.waitForFunction(()=>document.querySelector('.expanded canvas').clientHeight===900);
    const selected = cube.locator('.parts-list li[aria-current="true"]');
    // At the home pose in this viewport, hit the left post, then two
    // different instances of the same horizontal strut.
    const targets = [[193,528,'strut_holes-b_nut-f_100_10_10'],
                     [391,719,'strut_holes-a_nut-s_120_10_10'],
                     [373,435,'strut_holes-a_nut-s_120_10_10']];
    const samples = () => canvas.evaluate(async (el,points) => {
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const ctx = el.getContext('2d');
      return points.map(([x,y])=>ctx.getImageData(
        x*el.width/el.clientWidth-4,y*el.height/el.clientHeight-4,9,9
      ).data.join());
    },targets);
    const original = await samples();
    for (const [i,[x,y,part]] of targets.entries()) {
      await canvas.click({position:{x,y}});
      assert.equal(await selected.count(),1);
      assert.equal(await selected.locator('.quantity').textContent(),'4×');
      assert.equal(await selected.locator('.get-stl').getAttribute('title'),'Download '+part+'.stl');
      const changed = (await samples()).map((value,j)=>value!==original[j]);
      assert.deepEqual(changed,targets.map((_,j)=>i===j),'Only the clicked copy should change color');
    }
    await canvas.click({position:{x:820,y:730}});
    assert.deepEqual(await samples(),original,'Clicking the background restores all finishes');
    await canvas.click({position:{x:373,y:435}});
    await canvas.press('f');
    await cube.locator('.reset').click();
    await canvas.click({position:{x:820,y:730}});
    assert.equal(await selected.count(),0);
    const detail = await canvas.boundingBox();
    await page.mouse.move(detail.x+193,detail.y+528);
    await page.keyboard.down('Control');
    await page.mouse.down();
    await page.mouse.move(detail.x+250,detail.y+530,{steps:4});
    await page.mouse.up();
    await page.keyboard.up('Control');
    await page.waitForFunction(html=>document.querySelector('.expanded .axes').innerHTML!==html,home);
    assert.equal(await selected.count(),0);
    await page.keyboard.press('Escape');
    await page.locator('.expanded').waitFor({state:'detached'});
    await page.setViewportSize({width:1440,height:900});
    await page.goto(url);
    await card('cyberrack').locator('.wire').click();
    await card('cyberrack').locator('canvas[data-frame="live"]').waitFor();
    await card('deck9').locator('canvas').press('ArrowUp');
    await card('deck9').locator('canvas[data-frame="live"]').waitFor();
    await card('chick').locator('canvas').click();
    await page.locator('.expanded [data-hop]').waitFor();
    await page.locator('.expanded .edit-model').click();
    await page.locator('.editing [data-action=download]:enabled').waitFor();
    await checkNavigationHelp(page.locator('.editing'),'Select');
    await page.waitForFunction(()=>document.querySelector('.editing .selection-size')?.textContent.includes('XYZ'));
    await page.evaluate(checkTransparency);
    await page.goto(url+'#view=editor&model=chick');
    await page.locator('.editing [data-action=download]:enabled').waitFor();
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
      for (const id of ['aluminium-struts_10x10_spacer_m3','screw_standoff_m3_20']) {
        const standoffs = document.querySelectorAll(list+' article:not([hidden]) canvas[aria-label="'+id+'.obj"]');
        check(standoffs.length===Number(screws.checked),list+' should show '+id+' only in Screws & Nuts');
      }
    }
    struts.click();
  }
  find('.editing [data-action=browse]').click();
  find('#picker [data-library=parts]').click();
  check(find('.picker-types .facet:last-child input[value=custom]'),'Custom last in the Parts picker');
  find('.picker-types input[value=custom]').click();
  check(find('#picker-list article:not([hidden]) canvas[aria-label="chick_carrier_116_102_73.obj"]'),'Chick carrier in Custom');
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
  location.hash = 'view=electronics';
  await until('.sections [data-view=electronics][aria-current]');
  checkOrigin('electronics',true);
  check(!find('#format input') && types('#types')===electronics,'Electronics filters and OBJ only');
  check(find('#types input').value==='controllers','Controllers first in Electronics');
  find('#types input[value=fan]').click();
  check(find('#list article:not([hidden]) canvas').getAttribute('aria-label').startsWith('fan_'),'Fan grid');
  location.hash = 'view=helpers&type=power&helper=electronics_usb_a_2_wire';
  await until('.expanded .open-wiring');
  check(location.hash.includes('view=electronics&type=connector'),'Old USB socket link');
  check(find('.expanded .open-wiring[href$=".html#wiring"]'),'Wiring guide selection');
  location.hash = 'view=electronics&type=audio&helper=electronics_mp3_tf_16p';
  await until('.expanded canvas[aria-label="electronics_mp3_tf_16p.obj"]');
  check(location.hash.includes('type=emitter') && find('#types input[value=emitter]:checked'),'Old Audio link selects Emitter');
  check(find('.expanded .open-wiring[href$=".html#wiring"]'),'MP3 wiring guides');
  location.hash = 'view=parts';
  await until('.sections [data-view=parts][aria-current]');
  checkOrigin('parts',false);
  check(find('#types .facet:last-child input[value=custom]'),'Custom last in Parts');
  find('#format input[value=stl]').click();
  await until('#list article:not([hidden]) canvas[aria-label$=".stl"]');
  find('#format input[value=obj]').click();
  const edit = await until('#list article:not([hidden]) .edit:enabled');
  edit.click();
  const form = edit.closest('article').querySelector('form');
  form.querySelector('input').value = 'Test copy';
  form.querySelector('.cancel').click();
  check(form.hidden,'Close OBJ comment editor');
  location.hash = 'view=parts&type=frame&part=frame-t_service_110_149_13';
  await until('.expanded canvas[aria-label="frame-t_holes-a_120_150_10.obj"]');
  check(find('#types input[value=frame]:checked'),'Mini V2 frame replacement');
  check(!find('#types input[value=chick]'),'PIP parts moved to Custom');
  location.hash = 'view=parts&type=custom&part=custom_rat01-sprint_intake-left_150_070_17';
  await until('.expanded canvas[aria-label="plate_tt_070_150_02.obj"]');
  check(find('#types input[value=plate]:checked'),'Old Sprint intake opens the shared TT plate');
  check(find('#toast').textContent.includes('four 30 mm posts'),'Sprint replacement includes tray support instructions');
  location.hash = 'view=parts&type=custom&part=plate_face-a_cable_040_060_02';
  await until('.expanded canvas[aria-label="plate_face-a_cable_040_060_02.obj"]');
  check(find('#types input[value=plate]:checked'),'Old cable panel bookmark selects Plate');
  location.hash = 'model=plate_face-a_vent_040_220_02&type=custom';
  await until('.expanded canvas[aria-label="plate_face-c_vent_040_110_02.obj"]');
  check(find('#types input[value=plate]:checked'),'Old full-width vent bookmark selects Plate');
  check(find('#toast').textContent.includes('Print two copies'),'Full-width vent replacement quantity');
  location.hash = 'view=parts&type=custom&part=mount_sg90_pan_090_040_03';
  await until('.expanded canvas[aria-label="mount_sg90_pan_090_040_03.obj"]');
  check(find('#types input[value=mount]:checked'),'Old SG90 pan deck bookmark selects Mounts');
  location.hash = 'view=models';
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
