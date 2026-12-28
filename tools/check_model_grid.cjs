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
    assert.deepEqual(requests.filter(src=>/\/mesh-|\/models\/previews\.js|\/lib\/(navigation|editor-controls|editor|model-session|model-perspectives|model-drafts|model-workspace|model-mechanics|model-motion|model-dynamics|model-tests|model-electronics|model-bench|circuit-workspace|simulation\/joint-fields|simulation\/mechanism|wiring|mounts)\.js/.test(src)),[]);
    if (key==='models') {
      // Start on a real card after measuring lazy loading. A change of
      // pointer tool or fullscreen state must keep the original canvas.
      await page.locator('#list canvas[aria-label="cube.json"]').tap();
      const mounted=page.locator('#detail .model-workspace');
      await mounted.locator('[data-action=download]:enabled').waitFor();
      const canvas=await mounted.locator('canvas').elementHandle();
      const destination=page.url();
      await mounted.locator('[data-action=move]').tap();
      await mounted.locator('[data-action=tree]').tap();
      await mounted.locator('[data-instance="front-top"]').tap();
      assert.equal(await mounted.locator('.instance').inputValue(),'front-top');
      await mounted.locator('[data-action=select]').tap();
      await page.locator('.object-fullscreen').tap();
      await page.locator('.object-fullscreen').tap();
      assert.equal(page.url(),destination);
      assert(await canvas.evaluate(c=>c===document.querySelector('.model-workspace canvas')));
      assert.equal(await mounted.locator('.instance').inputValue(),'front-top');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.locator('.object-back').tap();
      await page.waitForURL(new URL(menuPaths.models,root).href);
      await page.locator('#list .returned-card').waitFor();
    }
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
      assert.match(await card(id).locator('.simulate-model').getAttribute('href'),/-3d\.html#simulate=1$/);
      await card(id).scrollIntoViewIfNeeded();
      await card(id).locator('canvas[data-frame="still"]').waitFor();
    }
    const [download] = await Promise.all([page.waitForEvent('download'),card('rat01').locator('.download').click()]);
    assert.equal(JSON.parse(fs.readFileSync(await download.path())).id,'rat01');
    assert.deepEqual(bundles,[],'Browsing and downloading JSON should not build meshes');

    for (const [id,label] of [['robot-twin-gripper','Grip'],['feetech-st3215','Swing'],
      ['robot-stride','Walk'],['robot-duo','Walk']]) {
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
      assert(await page.evaluate(()=>typeof DeckModelWorkspace==='object' && typeof DeckModelSession==='object'));
      const bar=joint.locator('.model-transport');
      const run=bar.locator('[data-motion=play]');
      assert(await play.isHidden() && await run.isVisible());
      if (id==='robot-twin-gripper') {
        const before=page.url();
        const original=await joint.locator('canvas').elementHandle();
        await joint.locator('[data-instance="claw-a"]').click();
        const time=bar.locator('.motion-time input');
        await run.click();
        assert.equal(await play.textContent(),'Stop');
        await run.click();
        assert.equal(await play.textContent(),'Grip');
        await time.press('Home');
        await bar.locator('[data-motion=step]').click();
        assert(Math.abs(Number(await time.inputValue())-1000/60)<.001);
        const source=bar.locator('.motion-source');
        await source.selectOption('sweep/claw-a');
        await time.press('End');
        await joint.locator('.motion-handle').press('ArrowRight');
        assert.equal(await bar.locator('.motion-travel output').textContent(),'1.0°');
        await bar.locator('[data-motion=reset]').click();
        assert.equal(await time.inputValue(),'0');
        await source.selectOption('demo');
        const field=joint.locator('input[aria-label="Y position"]');
        const y=Number(await field.inputValue());
        await run.click();
        await run.click();
        await joint.locator('[data-action=move]').click();
        await field.fill(String(y+1));
        await field.press('Enter');
        await joint.locator('[data-action=undo]:enabled').waitFor();
        await run.click();
        assert.equal(await play.textContent(),'Stop');
        await run.click();
        await joint.locator('[data-action=undo]').click();
        assert.equal(await field.inputValue(),String(y));
        assert.equal(await joint.locator('.instance').inputValue(),'claw-a');
        assert.equal(page.url(),before);
        assert(await original.evaluate(canvas=>canvas===document.querySelector('.model-workspace canvas')));
        await joint.locator('[data-action=select]').click();
      }
      await run.click();
      await joint.locator('.explode-toggle').click();
      assert.equal(await play.textContent(),label);
      await joint.locator('.explode-toggle[aria-pressed=true]').waitFor();
      await page.keyboard.press('Escape');
      await joint.locator('.explode-toggle[aria-pressed=false]').waitFor();
      await joint.locator('[data-action=done]').click();
      await page.locator('.expanded').waitFor({state:'detached'});
      await page.goto(url);
    }

    const head=card('robot-pan-tilt');
    await head.locator('.expand').click();
    await head.locator('[data-action=download]:enabled').waitFor();
    await head.locator('[data-instance="camera"]').click();
    await head.locator('[data-action=test]').click();
    await head.locator('[data-action=dynamics]').click();
    assert.equal(await head.locator('.dynamics-target select').inputValue(),'camera');
    assert.equal(await head.locator('.dynamics-mode').inputValue(),'drive/cradle');
    await head.locator('.dynamics-partial input').check();
    await head.locator('.dynamics-drive input').fill('30');
    await head.locator('[data-action=run-test]').click();
    await head.locator('.dynamics-report').waitFor();
    await head.locator('.motion-time input').press('End');
    await head.locator('.motion-time input').press('Home');
    await head.locator('[data-motion=step]').click();
    assert.equal(await head.locator('.motion-time input').inputValue(),'10');
    await head.locator('.motion-marker.mass-center').waitFor();
    await head.locator('[data-action=move]').click();
    assert.match(await head.locator('.motion-state').textContent(),/Editing at rest/);
    await head.locator('[data-action=select]').click();
    assert.equal(await head.locator('.motion-time input').inputValue(),'10');
    await head.locator('[data-action=test]').click();
    await head.locator('[data-action=replay-test]').click();
    await head.locator('.motion-state').filter({hasText:'Read-only replay'}).waitFor();
    assert(await head.locator('.dynamics-drive input').isDisabled());
    assert(await head.locator('[data-action=undo]').isDisabled());
    await head.locator('[data-action=test]').click();
    await head.locator('[data-action=test]:enabled').waitFor();
    assert(await head.locator('.dynamics-drive input').isEnabled());
    await head.locator('[data-action=test]').click();
    assert.equal(await head.locator('.instance').inputValue(),'camera');
    const mounted=await head.locator('canvas').elementHandle();
    const shared=await head.locator('.model-transport').elementHandle();
    const transport=head.locator('.model-transport');
    const motion=id=>transport.locator('[data-motion='+id+']');
    assert(await page.evaluate(()=>typeof DeckCircuitWorkspace==='undefined'));
    await head.locator('[data-instance="pan"]').click();
    const perspectives=page.getByRole('navigation',{name:'Model perspectives'});
    const perspective=name=>perspectives.getByRole('button',{name,exact:true});
    await perspective('Model').focus();
    await page.keyboard.press('ArrowRight');
    assert(await perspective('Simulate').evaluate(button=>button===document.activeElement));
    await page.keyboard.press('Enter');
    const stage=page.locator('#detail .model-workspace[data-model-stage]');
    await stage.locator('.model-bench #bench').waitFor();
    assert(await stage.locator('#wb-board').isHidden());
    assert(await stage.locator('.circuit-toolbar').isHidden());
    assert(await stage.locator('#sim-run').isHidden());
    assert(await stage.locator('#wb-timeline').isHidden());
    assert(await shared.evaluate(node=>node===document.querySelector('.model-workspace .model-transport')));
    assert(await motion('play').isVisible() && await transport.locator('.motion-speed').isHidden());
    assert(await stage.locator('#wb-inspector').isVisible());
    assert(await stage.locator('.model-toolbar').isHidden());
    assert.equal(await page.locator('.model-connect').count(),0);
    await page.waitForFunction(()=>!document.getElementById('sim-model-note').textContent.includes('Loading model geometry'));
    if (await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2')))
      assert(await mounted.evaluate(canvas=>canvas===document.querySelector('#sim-model-scene canvas')));
    assert.equal(await page.locator('#sim-probe').inputValue(),'pan/PWM');
    const tree=stage.locator('.model-tree');
    if (!await tree.isVisible()) await stage.locator('[data-action=tree]').click();
    await tree.locator('[data-instance="tilt"]').click();
    assert.equal(await page.locator('#wb-body').inputValue(),'tilt');
    assert.equal(await page.locator('#sim-probe').inputValue(),'tilt/PWM');
    assert.equal(await page.locator('.model-bench .object-nav').count(),0);
    await stage.locator('[data-side=controls]').click();
    assert(await stage.locator('#wb-controls .model-setup').isVisible());
    await stage.locator('[data-side=mechanics]').click();
    assert(await stage.locator('#sim-rigid-controls').isVisible());
    await stage.locator('[data-side=world]').click();
    assert(await stage.locator('#wb-right #sim-world-map').isVisible());
    assert(await stage.locator('#wb-model').isVisible());
    await stage.locator('[data-side=inspect]').click();
    await stage.getByRole('button',{name:'Measure on probe A'}).click();
    await page.locator('#wb-lab').waitFor();
    assert.match(await page.locator('#lab-probes button').first().getAttribute('title'),/tilt/i);
    await page.locator('#lab-tool').selectOption('pwm');
    for (const [view,target] of [['Wiring','#wb-board'],['Program','#wb-program'],['Lab','#wb-lab'],['Analysis','#wb-signals'],['Simulate','#wb-model']]) {
      await perspective(view).click();
      await page.locator(target).waitFor();
      assert.equal(await perspectives.locator('[aria-current]').textContent(),view);
      assert.equal(await page.locator('#sim-probe').inputValue(),'tilt/PWM');
      if (view==='Lab') {
        assert.equal(await page.locator('#lab-tool').inputValue(),'pwm');
        assert(await page.locator('#wb-model').isVisible());
        assert(await page.locator('#wb-right').isHidden());
        assert(await page.locator('#wb-dock [data-dock=power]').isHidden());
        await page.locator('#lab-probes button').first().click();
        await page.locator('#wb-board').waitFor();
        await page.locator('#lab-close').click();
        assert.equal(await page.locator('#circuit-board').getAttribute('data-tool'),'select');
      } else if (view==='Analysis') {
        assert(await page.locator('#wb-dock [data-dock=lab]').isHidden());
        await page.locator('#wb-dock [data-dock=power]').click();
        await page.locator('#wb-power').waitFor();
      }
      if (view==='Wiring') {
        const wiring=page.locator('.model-workspace[data-controller-view=wiring]');
        await wiring.locator('#wb-board #circuit-board').waitFor();
        assert(await wiring.locator('#wb-dock').isHidden());
        assert(await wiring.locator('#tool-wire').isVisible());
        assert(await wiring.locator('#add-component').isVisible());
        await wiring.locator('[data-view=split]').click();
        assert(await wiring.locator('#wb-model').isVisible());
        assert(await wiring.locator('#wb-board').isVisible());
        assert.equal(await perspectives.locator('[aria-current]').textContent(),'Wiring');
      }
      if (view==='Program') {
        const program=page.locator('.model-workspace[data-controller-view=program]');
        const editor=program.locator('#program-code');
        await editor.waitFor();
        await program.locator('#wb-serial').waitFor();
        assert(await program.locator('#wb-model').isVisible());
        assert(await program.locator('#wb-board').isHidden());
        const position=await editor.boundingBox();
        assert(position.width>400 && position.height>180);
        assert(position.x+position.width<=(await program.locator('#wb-model').boundingBox()).x);
        await program.locator('[data-dock=debug]').click();
        await program.locator('#wb-debug').waitFor();
        assert.deepEqual(await editor.boundingBox(),position);
        await program.locator('#program-debug').click();
        await program.locator('#sim-debug-location').filter({hasText:'Line'}).waitFor();
        await program.locator('#program-code .deck-execution-line').waitFor();
        assert(await program.locator('#sim-debug-code').isHidden());
        await program.locator('[data-dock=serial]').click();
        assert(await editor.isVisible());
        await motion('reset').click();
        assert.equal(await program.locator('#sim-state').textContent(),'Idle');
      }
    }
    await motion('step').click();
    await transport.locator('.motion-state').filter({hasText:'Paused'}).waitFor();
    await motion('step').click();
    await motion('prev').click();
    await transport.locator('.motion-state').filter({hasText:'Review'}).waitFor();
    assert(await motion('play').isDisabled() && await motion('latest').isEnabled());
    assert.equal(await transport.locator('.motion-time output').textContent(),await page.locator('#sim-clock').textContent());
    assert.equal(await page.locator('#wb-frame').textContent(),await page.locator('#sim-clock').textContent());
    await page.locator('.model-perspectives [data-action=perspective-model]').click();
    await head.locator('[data-action=download]:enabled').waitFor();
    assert(await mounted.evaluate(canvas=>canvas===document.querySelector('.model-workspace canvas')));
    assert(await shared.evaluate(node=>node===document.querySelector('.model-workspace .model-transport')));
    assert(await transport.locator('.motion-speed').isVisible() && await motion('latest').isHidden());
    assert.equal(await head.locator('.instance').inputValue(),'tilt');
    assert.equal(await page.locator('#bench').count(),0);
    assert.equal(await head.locator('.model-toolbar [data-action=tree]').count(),1);
    assert.equal(await head.locator('[data-action=electronics],[data-action=return-circuit]').count(),0);
    const setup=page.getByRole('combobox',{name:'Simulation setup'});
    await setup.selectOption('pan-tilt');
    await page.locator('#wb-save-name').fill('Camera recovery');
    await page.locator('#wb-keep:enabled').click();
    await page.locator('#wb-title').filter({hasText:'Camera recovery'}).waitFor();
    await page.locator('#wb-keep').waitFor({state:'hidden'});
    await page.waitForFunction(()=>/^design-/.test(document.querySelector('.model-configuration')?.value));
    const id=new URLSearchParams(new URL(page.url()).hash.slice(1)).get('from');
    assert.match(id,/^design-[0-9a-f]{32}$/);
    assert.equal(await setup.inputValue(),id);
    await page.locator('.model-workspace[data-controller-view=simulate] #wb-model').waitFor();
    assert.equal(await page.locator('#wb-title').textContent(),'Camera recovery');
    await perspective('Model').click();
    await perspective('Wiring').click();
    await page.locator('.model-workspace[data-controller-view=wiring] #wb-board').waitFor();
    assert.equal(await page.locator('#wb-title').textContent(),'Camera recovery');
    assert.equal(await page.locator('.model-connect').count(),0);
    await perspective('Model').click();
    await perspective('Program').click();
    await page.locator('.model-workspace[data-controller-view=program] #program-editor').waitFor();
    assert.equal(await page.locator('#wb-title').textContent(),'Camera recovery');
    assert.match(await page.locator('#program-path').textContent(),/\.ino$/);
    await setup.selectOption('circuits');
    await page.locator('.model-circuit-search:enabled').fill('camera recovery');
    assert.equal(await page.locator('.model-circuit-source option').count(),2);
    await page.locator('.model-circuit-cancel').click();
    assert(await page.locator('.model-circuits').isHidden());
    assert(await page.locator('#program-editor').isVisible());
    assert.equal(await page.locator('#wb-title').textContent(),'Camera recovery');
    await page.locator('.model-perspectives [data-action=perspective-model]').click();
    await head.locator('[data-action=done]').click();
    await page.goto(url);

    // A fresh gallery visit has no #from link. Restore the personal circuit
    // before lending the scene and allow an explicit temporary alternative.
    await card('robot-pan-tilt').locator('.simulate-model').click();
    await page.locator('.model-workspace[data-controller-view=simulate] #wb-model').waitFor();
    assert.equal(await setup.inputValue(),id);
    assert.equal(await page.locator('#wb-title').textContent(),'Camera recovery');
    await setup.selectOption('supply-sag');
    await page.locator('#wb-title').filter({hasText:'Servo supply sag'}).waitFor();
    await page.locator('#wb-keep:enabled').waitFor();
    assert.equal(await setup.inputValue(),'supply-sag');
    await perspective('Model').click();
    await head.locator('[data-action=done]').click();
    await page.goto(url);
    await card('robot-duo').locator('.simulate-model').click();
    await page.locator('.model-workspace[data-model-stage] #leg-stage').waitFor();
    assert(await page.locator('#wb-board').isHidden());
    await page.locator('[data-side=world]').click();
    const track=page.locator('#wb-world #sim-track');
    await track.selectOption('flat');
    assert.equal(await track.inputValue(),'flat');
    await page.locator('.model-bench .wb-toolbar #undo').click();
    assert.equal(await track.inputValue(),'ridges');
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await page.locator('.model-connect').count(),0);
    await page.locator('.model-perspectives [data-action=perspective-model]').click();
    await page.locator('.object-nav a').filter({hasText:'Overview'}).click();
    await page.locator('.overview .simulate-model').click();
    await page.locator('.model-bench #bench').waitFor();
    await page.locator('.model-perspectives [data-action=perspective-model]').click();
    await page.goto(url);
    const roverLink=await card('rat01').locator('.simulate-model').getAttribute('href');
    await page.goto(roverLink.replace('#simulate=1','#driver=l9110s&simulate=1'));
    await page.locator('.dynamics-panel').waitFor();
    assert.equal(new URL(page.url()).hash,'#driver=l9110s');
    assert(await page.evaluate(()=>typeof DeckCircuitWorkspace==='undefined'));
    await page.goto(url);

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
    await page.locator('.expanded [data-panel=details]').click();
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
    await cube.locator('[data-action=hide-tree]').click();
    await cube.locator('[data-panel=parts]').click();
    // Preserve the original 936 x 900 picking area independently of the workspace toolbar.
    const inset=await canvas.evaluate(node=>node.getBoundingClientRect().top);
    await page.setViewportSize({width:1282,height:900+Math.round(inset)});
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
    await page.locator('.expanded [data-panel=details]').click();
    await page.locator('.expanded .pip-controls [data-bias="0"]').waitFor();
    assert(await page.locator('.expanded [data-hop]').isHidden());
    await page.locator('.expanded .motion-source').selectOption('chirp');
    await page.locator('.expanded [data-motion=play]').click();
    await page.locator('.expanded [data-motion=reset]').click();
    await page.locator('.expanded [data-action=move]').click();
    await page.locator('.model-workspace [data-action=download]:enabled').waitFor();
    assert(await page.evaluate(()=>typeof DeckModelSession==='object' && typeof DeckModelDrafts==='object'));
    await checkNavigationHelp(page.locator('.model-workspace'),'Select');
    await page.waitForFunction(()=>document.querySelector('.model-workspace .selection-size')?.textContent.includes('XYZ'));
    await page.evaluate(checkTransparency);
    await page.goto(url+'#view=editor&model=chick');
    await page.locator('.model-workspace [data-action=download]:enabled').waitFor();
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
  find('.model-workspace [data-action=browse]').click();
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
  const editor = document.querySelector('.model-workspace');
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
