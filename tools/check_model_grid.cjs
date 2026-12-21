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
    assert.equal(new Set(bundles).size,bundles.length,'Duplicate bundle requests');
    assert.deepEqual(errors,[]);
    console.log(ids.length+' grid previews, JSON, motion, swaps, drag, reset, wireframe, keyboard and editor OK.');
  } finally {
    await browser.close();
  }
}
check().catch(error=>{console.error(error);process.exitCode=1;});
