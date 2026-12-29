// Exercise file:// and flat HTML URLs without publishing or starting a server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
const {paths:menuPaths} = require('../docs/lib/site-header.js');
const {slug,publicName} = require('./page_names.cjs');
const {categories,wiringCategories} = require('./categories.cjs');
const docs = path.resolve(__dirname,'../docs');
const site = 'https://deck2000.org/';
const local = pathToFileURL(docs+'/').href;
const nano = 'arduino-nano-v3';

assert.equal(slug('0.96″ I²C · 128 × 64'),'0-96-inch-i2c-128x64');
assert.equal(slug('M2.5 × 6 · 90°'),'m2-5x6-90-degree');
for (const [id,expected] of [
  ['electronics_raspberry_pi_4b','raspberry-pi-4-model-b'],
  ['electronics_raspberry_pi_pico2','raspberry-pi-pico-2-rp2350'],
  ['electronics_esp32_s3_devkitc_1','espressif-esp32-s3-devkitc-1'],
  ['electronics_ads1115','ads1115-16-bit-i2c-adc'],
  ['electronics_ams1117','ams1117-fixed-linear-voltage-regulator'],
  ['resistor','axial-resistor'],
  ['pcb_perfboard_030_070_01p6','prototyping-pcb-30x70x1-6-mm'],
  ['electronics_relay_5v_1ch','5-v-single-channel-relay-module'],
  ['motor_n20_encoder','pololu-5133-n20-gear-motor-with-encoder'],
  ['electronics_pca9685','adafruit-815-pca9685-16-channel-servo-driver'],
  ['electronics_ina219','adafruit-904-ina219-current-sensor']
]) assert.equal(publicName('electronics',{id}).slug,expected);

async function checkCollections(page,url) {
  const collections = categories.map(([key,label])=>key+'/'+slug(label)+'.html');
  collections.push(...wiringCategories.map(([board])=>'wiring/'+slug(board)+'-wiring-diagrams.html'));
  await page.setViewportSize({width:375,height:812});
  for (const dir of collections) {
    await page.goto(url(dir));
    const wiring = dir.startsWith('wiring/');
    const result = await page.evaluate(wiring=>{
      const schema = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)[0];
      const paths = [...document.querySelectorAll(wiring ? '.diagram-card' : '.collection-card h2 a')];
      return {
        fits:document.documentElement.scrollWidth<=innerWidth,
        listed:schema.mainEntity.itemListElement.map(item=>item.url),
        links:paths.map(a=>a.href),
        simulations:[...document.querySelectorAll('.collection-card .simulate-model')].map(a=>a.href),
        previews:[...document.querySelectorAll('.collection-card .still')].map(a=>a.href)
      };
    },wiring);
    assert.ok(result.fits,dir);
    assert.deepEqual(result.links,result.listed.map(link=>url(link.slice(site.length))),dir);
    if (!wiring) assert.deepEqual(result.previews,result.links.map(path=>path.replace('.html','-3d.html')),dir);
    assert.deepEqual(result.simulations,dir.startsWith('models/')?result.previews.map(path=>path+'#simulate=1'):[],dir);
  }
}

async function checkFacets(page,key,total) {
  // Static cards can still be visible when the interactive library failed.
  const facets = page.locator('#library > .library-sidebar > .facets');
  const first = facets.locator('#types .facet').first();
  await first.waitFor();
  const bar = await facets.boundingBox(), grid = await page.locator('#list').boundingBox();
  assert.ok(bar.x>=0 && bar.width>0 && bar.x+bar.width<=grid.x,key+' left sidebar');
  const credit = page.locator('.site-credit');
  assert.equal(await credit.innerText(),'Impressum');
  const link = await credit.locator('a[href="impressum.html"]').boundingBox();
  assert.ok(link.y>=bar.y+bar.height && link.x>=bar.x && link.x+link.width<=bar.x+bar.width,
    'Impressum below the '+key+' filters');
  const count = Number(await first.locator('small').innerText());
  assert.ok(count>0 && count<total,key+' filter count');
  await first.click();
  assert.equal(await page.locator('#list article:visible').count(),count,key+' filtered grid');
  await facets.locator('#all').click();
  assert.equal(await page.locator('#list article:visible').count(),total,key+' reset filters');

  await page.setViewportSize({width:375,height:812});
  const toggle = facets.locator('#facet-toggle');
  await toggle.click();
  assert.ok(await first.isVisible(),key+' mobile filters');
  await toggle.click();
  assert.ok(await first.isHidden(),key+' mobile filters closed');
  assert.ok(await credit.locator('a').isVisible(),key+' mobile Impressum link');
  await page.setViewportSize({width:1360,height:850});
}

async function checkPinout(page,url,interactive) {
  const slug='raspberry-pi-4-model-b';
  const target=url('pinouts/'+slug+'.html');
  await page.goto(url('electronics.html'));
  const badge=page.locator('#list .open-pinout[href$="/'+slug+'.html"]');
  if (interactive) {
    await page.locator('#list article canvas').first().waitFor({state:'attached'});
    const overlay=page.locator('#list article').filter({has:page.locator('.open-pinout[href$="/'+slug+'.html"]')}).locator('.pinout-hover');
    assert.equal(await overlay.getAttribute('src'),null);
    await badge.hover();
    await overlay.evaluate(img=>img.decode());
    assert.ok(await overlay.isVisible());
  }
  await badge.click();
  await page.waitForURL(target);
  assert.equal(await page.locator('#pin-table-1 tbody tr').count(),40);
  assert.equal(await page.locator('#pin-table-2 tbody tr').count(),28);
  assert.equal(await page.locator('.pin-map .contact').count(),40);
  assert.equal(await page.locator('.pin-tools').isVisible(),interactive);
  await page.locator('.socket-links a[href="#socket-camera"]').click();
  await page.locator('#socket-camera svg a[href="#socket-camera-14"]').click();
  assert.equal(page.url(),target+'#socket-camera-14');
  assert.match(await page.locator('tr:target').innerText(),/SDA/);
  await page.locator('#socket-camera a[href="#main-pinout"]').click();
  if (interactive) {
    await page.locator('#pwm').click();
    assert.equal(await page.locator('.contact:not(.dim)').count(),4);
    await page.locator('.contact[data-pin="12"]').click();
    assert.equal(page.url(),target+'#pin-12');
    await page.reload();
    assert.match(await page.locator('.pin-readout').innerText(),/GPIO18/);
    await page.locator('.pin-tools input').fill('BCM2');
    assert.equal(await page.locator('.contact:not(.dim)').count(),1);
    await page.locator('.pin-tools input').press('Enter');
    assert.equal(page.url(),target+'#pin-3');
    await page.locator('[data-action=rotate]').click();
    await page.locator('[data-action=reset]').click();
    assert.equal(page.url(),target);
  }
  await page.setViewportSize({width:375,height:812});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if (interactive) {
    await page.locator('[data-action=face]').click();
    await page.locator('[data-port=lan]').click();
    assert.match(await page.locator('.pin-readout').innerText(),/Ethernet/);
  }
  await page.locator('.crumbs a[href$="pinouts.html"]').click();
  const cards=page.locator('.pin-cards a');
  assert.equal(await cards.count(),Object.keys(require('./pinouts.cjs')).length);
  if (interactive) {
    await page.locator('#pinout-search').fill('Pi 5');
    assert.equal(await page.locator('.pin-cards a:visible').count(),1);
    await page.locator('#pinout-search').fill('');
  }
  for (const [file,count,filter,visible,contact,hash] of [
    ['raspberry-pi-2-model-b',40,'pwm',4,'12','pin-12'],
    ['raspberry-pi-3-model-b',40,'pcm',4,'35','pin-35'],
    ['raspberry-pi-5',40,'pwm',6,'8','pin-8'],
    ['raspberry-pi-zero-2-w',40,'i2c',2,'3','pin-3'],
    ['raspberry-pi-pico-2-rp2350',50,'debug',3,'SWD.3','pin-swd-3'],
    ['arduino-a000005-nano-v3-atmega328p',36,'pwm',6,'ICSP.1','pin-icsp-1'],
    ['heltec-wifi-lora-32-v4-esp32-s3-oled',40,'i2c',4,'J2.13','pin-j2-13'],
    ['nodemcu-lolin-v3-esp8266',30,'reserved',6,'L3','pin-l3'],
    ['d1-mini-c-esp8266-usb-c',16,'strap',3,'R3','pin-r3'],
    ['d1mini-lite-esp8285',16,'adc',1,'R6','pin-r6'],
    ['ai-thinker-esp-12e-esp8266-wifi-module',22,'reserved',6,'9','pin-9'],
    ['espressif-esp32-s3-devkitc-1',44,'adc',20,'J3.10','pin-j3-10'],
    ['adafruit-815-pca9685-16-channel-servo-driver',62,'pwm',16,'CH7.P','pin-ch7-p'],
    ['joy-it-sen-us01-hc-sr04-ultrasonic-distance-sensor',4,'i2c',2,'3','pin-3'],
    ['max7219-8x8-led-matrix',10,'serial',6,'8','pin-8'],
    ['ads1115-16-bit-i2c-adc',10,'adc',4,'7','pin-7'],
    ['adafruit-904-ina219-current-sensor',8,'sense',4,'7','pin-7'],
    ['ams1117-fixed-linear-voltage-regulator',3,'output',1,'2','pin-2'],
    ['mt3608-adjustable-boost-converter',4,'ground',2,'2','pin-2'],
    ['tp4056-usb-c-lithium-battery-charger-with-protection',6,'battery',2,'4','pin-4'],
    ['seeed-studio-104020111-grove-16x2-i2c-lcd-white-on-blue',4,'i2c',2,'1','pin-1'],
    ['seeed-studio-101020031-grove-piezo-vibration-sensor',6,'nc',1,'J1.R','pin-j1-r'],
    ['xy-mk-5v-type-433-mhz-rf-receiver',5,'output',2,'3','pin-3'],
    ['fs1000a-433-mhz-rf-transmitter',4,'rf',1,'4','pin-4'],
    ['hw-069-tm1637-4-digit-7-segment-display',4,'serial',2,'2','pin-2'],
    ['hw-104-pam8403-stereo-audio-amplifier',9,'speaker',4,'1','pin-1'],
    ['mp3-tf-16p-uart-audio-player',16,'usb',2,'14','pin-14'],
    ['pololu-5133-n20-gear-motor-with-encoder',6,'encoder',2,'3','pin-3']
  ]) {
    await page.locator('.pin-cards a[href$="/'+file+'.html"]').click();
    const address=url('pinouts/'+file+'.html');
    await page.waitForURL(address);
    assert.equal(await page.locator('#pin-table-1 tbody tr').count(),count);
    assert.equal(await page.locator('.contact').count(),count);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),file);
    if (interactive) {
      await page.locator('#'+filter).click();
      assert.equal(await page.locator('.contact:not(.dim)').count(),visible);
      await page.locator('#all-pins').click();
      await page.locator('.contact[data-pin="'+contact+'"] text').first().click();
      assert.equal(page.url(),address+'#'+hash);
      if (filter==='speaker') {
        assert.deepEqual(await page.locator('.pin-related button').allTextContents(),['2']);
        await page.locator('.pin-tools input').fill('R');
        assert.deepEqual(await page.locator('.contact:not(.dim)').evaluateAll(nodes=>nodes.map(n=>n.dataset.pin)),['7']);
      }
      if (filter==='sense') {
        await page.locator('#bank-2').click();
        assert.deepEqual(await page.locator('.contact:not(.dim)').evaluateAll(nodes=>nodes.map(n=>n.dataset.pin)),['7','8']);
        await page.reload();
        assert.equal(await page.locator('#bank-2').getAttribute('aria-pressed'),'true');
        await page.locator('.pin-tools input').fill('VIN-');
        assert.deepEqual(await page.locator('.contact:not(.dim)').evaluateAll(nodes=>nodes.map(n=>n.dataset.pin)),['5','7']);
        await page.locator('.pin-tools input').fill('VIN+');
        assert.deepEqual(await page.locator('.contact:not(.dim)').evaluateAll(nodes=>nodes.map(n=>n.dataset.pin)),['6','8']);
      }
      if (file==='raspberry-pi-5') {
        assert.match(await page.locator('.pin-readout').innerText(),/UART0_TX/);
        await page.locator('#i2s').click();
        assert.equal(await page.locator('.contact:not(.dim)').count(),10);
      }
      if (count===62) {
        await page.locator('.channel-select').selectOption('7');
        assert.equal(page.url(),address+'#channel-7');
        await page.reload();
        assert.equal(await page.locator('.contact:not(.dim)').count(),3);
        assert.equal(await page.locator('.channel-select').inputValue(),'7');
      }
    }
    await page.locator('.crumbs a[href$="pinouts.html"]').click();
  }
  await page.locator('.pin-cards a[href$="/'+slug+'.html"]').click();
  await page.waitForURL(target);
  await page.setViewportSize({width:1360,height:850});
}

async function checkProgramming(page,url,interactive) {
  const manual='controller-programming.html';
  await page.goto(url('wiring.html'));
  await page.locator('.controller-manual').click();
  await page.waitForURL(url(manual));
  for (const [hash,steps,count] of [['#esp-flashing',6,5],['#nano-flashing',5,1]]) {
    const flashing=page.locator(hash);
    await page.locator('a[href="'+hash+'"]').first().click();
    await page.waitForURL(url(manual+hash));
    if (!interactive && !await flashing.locator('li').first().isVisible()) await flashing.locator('summary').click();
    await flashing.locator('li').first().waitFor();
    assert.equal(await flashing.locator('li').count(),steps);
    assert.equal(await page.locator('.board-manual a[href="'+hash+'"]').count(),count);
    await flashing.locator('summary').click();
  }
  const boards=page.locator('#choose-board a');
  const links=await boards.evaluateAll(links=>links.map(a=>a.hash));
  assert.equal(links.length,require('../docs/lib/capabilities.js').controllers.length);
  await page.setViewportSize({width:375,height:812});
  for (const hash of links) {
    await page.locator('#choose-board a[href="'+hash+'"]').click();
    await page.waitForURL(url(manual+hash));
    const active=page.locator('.board-manual:visible');
    assert.equal(await active.count(),1);
    assert.equal(await active.getAttribute('id'),hash.slice(1));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),hash);
  }
  await page.locator('.board-manual:visible a[href^="pinouts/"]').click();
  await page.locator('.controller-manual').click();
  await page.waitForURL(url(manual+links.at(-1)));
  await page.setViewportSize({width:1360,height:850});
  for (const [guide,extension] of [['arduino-nano-v3-to-rotary-potentiometer','.ino'],
    ['esp32-s3-devkitc-1-to-ws2812b-8x8-rgb-led-matrix','.py']]) {
    await page.goto(url('wiring/'+guide+'.html'));
    const button=page.locator('[data-example-file]');
    assert.equal(await button.isVisible(),interactive);
    if (interactive) {
      const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
      assert.ok(download.suggestedFilename().endsWith(extension));
      assert.equal(fs.readFileSync(await download.path(),'utf8'),await page.locator('#example-code + pre code').textContent()+'\n');
    }
    await page.locator('#setup .controller-manual').click();
    await page.locator('.board-manual:target').waitFor();
  }
}

async function check(browser,offline,javaScriptEnabled=true) {
  const page = await browser.newPage({javaScriptEnabled,viewport:{width:1360,height:850}});
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on('pageerror',err=>{ console.error(err); errors.push(err.message); });
  page.on('dialog',async dialog=>{errors.push(dialog.message()); await dialog.dismiss();});
  page.on('filechooser',()=>errors.push('Unexpected file chooser'));
  await page.addInitScript(()=>{delete window.showSaveFilePicker;});
  // Resolve production URLs against the checkout. Never contact the live domain.
  await page.route(/^https?:/,route=>{
    const url = route.request().url();
    if (offline || !url.startsWith(site)) {
      errors.push(url);
      return route.abort();
    }
    const pathname = new URL(url).pathname;
    const file = path.join(docs,pathname,pathname.endsWith('/')?'index.html':'');
    if (!fs.existsSync(file)) {
      errors.push(file);
      return route.fulfill({status:404});
    }
    return route.fulfill({path:file});
  });
  const url = file => offline ? local+(file || 'index.html') : site+file;
  const sitemap = fs.readFileSync(path.join(docs,'sitemap.xml'),'utf8');
  function staticLinks(key) {
    const html = fs.readFileSync(path.join(docs,menuPaths[key]),'utf8');
    return [...html.matchAll(/class="static-title" href="([^"]+)"/g)].map(match=>match[1]);
  }
  const menu = javaScriptEnabled ? page : page.frameLocator('.menu-frame');
  const current = key=>menu.locator('.sections [data-view="'+key+'"]'+(javaScriptEnabled?'[aria-current]':':target'));
  const section = async key=>{
    if (javaScriptEnabled && await page.locator('#menu-toggle').isVisible()) await page.locator('#menu-toggle').click();
    await menu.locator('.sections [data-view="'+key+'"]').click();
    await page.waitForURL(url(menuPaths[key]));
    await current(key).waitFor({state:'attached'});
    assert.equal(page.url(),url(menuPaths[key]));
    // History navigation must leave the same sharing tags as a fresh visit.
    const head = fs.readFileSync(path.join(docs,menuPaths[key]),'utf8').split('</head>')[0];
    const [live,expected] = await page.evaluate(html=>{
      const fields = doc=>[...doc.querySelectorAll('meta[property^="og:"],meta[name^="twitter:"]')]
        .map(tag=>[tag.getAttribute('property') || tag.name,tag.content]);
      return [fields(document),fields(new DOMParser().parseFromString(html,'text/html'))];
    },head);
    assert.deepEqual(live,expected,key+' social metadata');
  };
  async function openHome(entry) {
    await page.goto(url(entry));
    await page.waitForURL(url('deck2000_models.html'));
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),site+'deck2000_models.html');
    assert.equal(await page.locator('meta[http-equiv=refresh]').count(),0);
    await current('models').waitFor();
    const destinations = await menu.locator('.sections a').evaluateAll(nodes=>nodes.map(a=>a.href));
    assert.deepEqual(destinations,['deck2000_models','deck2000_parts','user_models','user_circuits','construction','electronics','wiring'].map(name=>url(name+'.html')));
    for (const width of [375,941,1024,1360]) {
      await page.setViewportSize({width,height:850});
      const fits = await menu.locator('header').evaluate(el=>
        el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight);
      assert.ok(fits,'Menu overflow at '+width+'px');
    }
  }
  await checkPinout(page,url,javaScriptEnabled);
  await checkProgramming(page,url,javaScriptEnabled);
  await openHome('');
  for (const kind of ['user_models','user_circuits']) {
    await section(kind);
    if (javaScriptEnabled) await page.locator('#add-design').waitFor();
    else await page.locator('.design-page noscript').waitFor({state:'attached'});
    await page.locator('.design-page a[href="simulation.html"]').click();
    await page.waitForURL(url('simulation.html'));
    await current('user_circuits').waitFor();
    assert.equal(await page.locator('h1').innerText(),'Circuit workspace');
    if (javaScriptEnabled) await page.locator('#wb-starters button').first().waitFor();
  }
  await section('models');
  const notice = page.locator('.library-sidebar > .site-credit a[href="impressum.html"]');
  assert.equal(await page.locator('.site-credit').innerText(),'Impressum');
  assert.ok(await notice.isVisible());
  assert.equal(await menu.locator('header a[href$="impressum.html"]').count(),0);
  await notice.click();
  await page.waitForURL(url('impressum.html'));
  assert.equal(await page.locator('h1').innerText(),'Impressum');
  assert.match(await page.locator('#michael-christen').innerText(),/Michael Christen/);
  const privacy = page.locator('main > section#gdpr:last-child');
  assert.equal(await privacy.locator('h2').innerText(),'GDPR statement');
  const [about] = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.equal(await privacy.locator('p').innerText(),about.hasPart.text+' GitHub Privacy Statement');
  assert.equal(await privacy.locator('a').getAttribute('href'),about.hasPart.citation);
  const github = page.locator('main .github-link');
  assert.equal(await github.getAttribute('href'),'https://github.com/Orbiter/Deck2000');
  assert.ok((await github.evaluate(el=>getComputedStyle(el,'::before').backgroundImage)).includes(url('img/github.svg')));
  await section('electronics');
  const pcb='electronics/prototyping-pcb-30x70x1-6-mm';
  assert.equal(staticLinks('parts').filter(file=>file.includes('prototyping-pcb-')).length,0);
  assert.equal(staticLinks('electronics').filter(file=>file.includes('prototyping-pcb-')).length,4);
  if (javaScriptEnabled) {
    await page.locator('#query').fill('PCB 3x7');
    const card=page.locator('#list article:visible');
    assert.equal(await card.count(),1);
    assert.equal(await card.locator('.open-wiring').count(),0);
    await card.locator('h2 .open').click();
  } else await page.locator('.static-title[href="'+pcb+'.html"]').click();
  await page.waitForURL(url(pcb+'.html'));
  assert.equal(await page.locator('.downloads [download]').count(),2);
  assert.equal(await page.locator('.part-mass').innerText(),'6 g · measured (bare PCB)');
  await page.locator('.collection-links a[href$="prototyping-pcbs.html"]').click();
  assert.equal(await page.locator('.collection-card').count(),4);
  await section('electronics');
  if (javaScriptEnabled) {
    await page.locator('#query').fill('axial resistor');
    const card=page.locator('#list article:visible');
    assert.equal(await card.count(),1);
    assert.equal(await card.locator('.open-wiring strong').innerText(),'13 Wiring Diagrams');
    await card.locator('h2 .open').click();
  } else await page.locator('.static-title[href$="axial-resistor.html"]').click();
  assert.equal(page.url(),url('electronics/axial-resistor.html'));
  assert.equal(await page.locator('#wiring .diagram-card').count(),13);
  const configure=page.locator('.downloads a[href*="configure=1"]');
  assert.equal(await configure.evaluate(a=>a.href),url('simulation.html?template=electronics_arduino_nano_v3--resistor&configure=1'));
  await section('models');
  if (!javaScriptEnabled) {
    assert.equal(await page.locator('.static-card .simulate-model').count(),staticLinks('models').length);
    await page.locator('[data-intro=models] a[href="models/robot-rovers.html"]').click();
    await page.locator('.collection-card h2 a[href$="rat-01-modular-robot-rover.html"]').click();
    await page.locator('.object-nav a[href$="rat-01-modular-robot-rover-build-guide.html"]').click();
    assert.equal(page.url(),url('models/rat-01-modular-robot-rover-build-guide.html'));
    await openHome('index.html');
    await section('wiring');
    await page.locator('#diagrams a[href$="raspberry-pi-4-to-ssd1306-oled-display-i2c.html"]').click();
    await page.locator('.object-nav a[href$="-3d.html"]').click();
    await page.locator('.wiring-feature img').evaluate(img=>img.decode());
    await page.locator('.all-diagrams').click();
    await page.locator('#wiring .diagram-card').first().waitFor({state:'attached'});
    assert.equal(await page.locator('#wiring .diagram-card').count(),13);
    await section('models');
    await page.locator('.static-preview[href*="cyberpi-"]').click();
    assert.equal(page.url(),url('models/cyberpi-3d.html'));
    await page.locator('.mesh-facts').waitFor();
    await page.goBack();
    await page.locator('.static-title[href*="sg90-pan-and-tilt"]').click();
    await page.locator('table a[download]').first().waitFor();
    await page.locator('table a[href*="sg90-micro-servo-motor.html"]').click();
    await page.locator('a[href*="wiring/arduino-nano-v3-"]').first().click();
    assert.match(await page.locator('table').first().innerText(),/D9/);
    await page.locator('ol li').first().waitFor();
    await section('parts');
    await page.locator('.static-title[href*="sg90-servo-motor-mount-"]').first().click();
    await page.locator('[download]').first().waitFor({state:'attached'});
    assert.equal(await page.locator('[download]').count(),2);
    await checkCollections(page,url);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log((offline?'Offline':'Hosted')+' redirect, navigation, parts list, wiring and downloads OK without JavaScript.');
    return;
  }
  await page.locator('#list article').first().waitFor();
  await section('models');
  for (const [key,id] of [['models','cyberpi4.json'],['parts','bezel_ssd1306_030_029_004.obj'],
    ['construction','aluminium-struts_10x10_axle_30.obj'],['electronics','display_grove_lcd_16x2_white_blue.obj']]) {
    if (key!=='models') await section(key);
    const links = staticLinks(key);
    const rendered = await page.locator('#list article h2 a').evaluateAll(nodes=>nodes.map(a=>a.href));
    assert.deepEqual(rendered,links.map(url),key+' grid links differ from static HTML');
    assert.equal(new Set(links).size,links.length);
    await checkFacets(page,key,links.length);
    for (const file of links) {
      assert.ok(file.startsWith(key+'/') && file.endsWith('.html') && file.split('/').length===2,file);
      assert.ok(fs.existsSync(path.join(docs,file)) && sitemap.includes('<loc>'+site+file+'</loc>'),file);
    }
    const canvas = page.locator('canvas[aria-label="'+id+'"]');
    const card = page.locator('#list article').filter({has:canvas});
    const href = await card.locator('h2 a').evaluate(a=>a.href);
    if (key==='models') assert.equal(href,url('models/cyberpi.html'));
    assert.match(href,new RegExp('/'+key+'/[a-z0-9-]+[.]html$'));
    const viewer = href.replace('.html','-3d.html');
    await canvas.click();
    await page.waitForURL(viewer);
    await page.locator('.expanded .download:enabled').waitFor();
    assert.equal(await page.locator('.expanded canvas').getAttribute('aria-label'),id);
    assert.ok(await page.locator('header.site-header').isVisible());
    assert.equal(await page.locator('#detail .object-nav [aria-current]').innerText(),key==='models'?'Model workspace':'3D Model');
    if (key==='models') {
      assert.equal(await page.locator('#detail .model-workspace canvas').count(),1);
      assert.equal(await page.locator('#detail .pointer-tools [aria-pressed=true]').getAttribute('data-action'),'select');
      assert.equal(await page.locator('#detail .object-nav a[href$="-editor.html"]').count(),0);
    }
    assert.equal(await page.locator('#detail .object-back').evaluate(a=>a.href),url(menuPaths[key]));
    assert.equal(await page.locator('dialog[open]').count(),0);
    await page.locator('.object-fullscreen').click();
    assert.ok(await page.locator('header').isHidden());
    assert.equal(await page.locator('.object-fullscreen').innerText(),'Exit fullscreen');
    await page.keyboard.press('Escape');
    assert.equal(page.url(),viewer);
    assert.ok(await page.locator('header').isVisible());
    const viewerTitle = await page.title();
    assert.match(viewerTitle,/3D Model/);
    await page.reload();
    assert.equal(page.url(),viewer);
    assert.equal(await page.title(),viewerTitle);
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),site+viewer.split('/').slice(-2).join('/'));
    await page.locator('.expanded .download:enabled').waitFor();
    await page.goBack();
    await card.locator('h2 a').click();
    assert.equal(page.url(),href);
    assert.notEqual(await page.title(),viewerTitle);
    if (key==='models') assert.equal(await page.locator('.downloads .simulate-model').evaluate(a=>a.href),viewer+'#simulate=1');
    await page.locator('.downloads a[href$="-3d.html"]').click();
    await page.locator('.expanded .download:enabled').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.expanded').waitFor({state:'detached'});
    assert.equal(page.url(),href);
    await page.goto(url(menuPaths[key]));
  }
  // Keep the 3D tile, wiring badge and object title independent. Previewing
  // a diagram must not replace the interactive model or change the URL.
  const oled = 'electronics/joy-it-sbc-oled01-ssd1306-i2c-oled-display';
  const display = page.locator('#list article').filter({has:page.locator('a.open[href$="joy-it-sbc-oled01-ssd1306-i2c-oled-display.html"]')});
  const badge = display.locator('.open-wiring');
  const overlay = display.locator('.wiring-hover');
  const featured = page.locator('.expanded .wiring-feature');
  const pi = 'raspberry-pi-4';
  const oledGuide = key=>url('wiring/'+key+'-to-ssd1306-oled-display-i2c.html');
  await section('construction');
  await page.locator('#query').fill('M3x10 socket');
  await page.locator('#list article:visible .open[href$="m3x10-socket-head-cap-screw.html"]').waitFor();
  await page.locator('#query').fill('');
  await section('electronics');
  await page.locator('#query').fill('18650 measured');
  const cell=page.locator('#list article:visible').filter({has:page.locator('a.open[href$="18650-battery-cell.html"]')});
  assert.equal(await cell.locator('.part-mass').innerText(),'44.7 g · measured');
  await cell.locator('.open-wiring').hover();
  await cell.locator('.wiring-hover').evaluate(img=>img.decode());
  assert.match(await cell.locator('.wiring-hover').getAttribute('src'),/18650-battery-cell-isolation-/);
  await cell.locator('.open-wiring').click();
  await page.waitForURL(url('electronics/18650-battery-cell.html#wiring'));
  await page.locator('#wiring .wiring-feature img').evaluate(img=>img.decode());
  assert.equal(await page.locator('#wiring .diagram-card').count(),0);
  await page.locator('.object-nav a[href$="-3d.html"]').click();
  await featured.waitFor();
  assert.equal(await page.locator('.expanded .part-mass').innerText(),'44.7 g · measured');
  await section('electronics');
  // Category terms are still searchable when omitted from a board's name.
  await page.locator('#query').fill('ESP32-S3-DevKitC-1 development board');
  await page.locator('#list article:visible .open[href$="espressif-esp32-s3-devkitc-1.html"]').waitFor();
  await page.locator('#query').fill('Joy-IT SBC-OLED01 I2C');
  assert.equal(await page.locator('#list article:visible').count(),1);
  assert.equal(await display.locator('h2 a').innerText(),'SSD1306 0.96″ OLED Display');
  await page.locator('#query').fill('');
  await page.locator('[data-intro=electronics] a[href$="oled-displays.html"]').click();
  await page.locator('.collection-card .still[href$="ssd1306-i2c-oled-display-3d.html"]').click();
  await featured.waitFor();
  assert.equal(page.url(),url(oled+'-3d.html'));
  await page.keyboard.press('Escape');
  await page.waitForURL(url(oled+'.html'));
  await section('electronics');
  const blankBoards=page.locator('#list article:has(.open[href*="/prototyping-pcb-"])');
  assert.equal(await blankBoards.count(),4);
  assert.equal(await blankBoards.locator('.open-wiring').count(),0);
  assert.equal(await page.locator('#list .open-wiring').count(),await page.locator('#list article').count()-4);
  assert.match(await badge.innerText(),/13 Wiring Diagrams/);
  await badge.hover();
  await overlay.waitFor();
  await overlay.evaluate(img=>img.decode());
  assert.match(await overlay.getAttribute('src'),/pi-4-b-ssd1306/);
  assert.equal(page.url(),url('electronics.html'));
  await display.locator('canvas').hover();
  await overlay.waitFor({state:'hidden'});
  await display.locator('canvas').click();
  await featured.waitFor();
  assert.equal(page.url(),url(oled+'-3d.html'));
  assert.equal(await featured.locator('.wiring-sample').evaluate(a=>a.href),oledGuide(pi));
  await featured.locator('.all-diagrams').click();
  assert.equal(page.url(),url(oled+'.html#wiring'));
  await page.locator('#wiring .diagram-card').first().waitFor({state:'attached'});
  assert.match(await page.title(),/^SSD1306 .*SBC-OLED01.*Wiring/);
  assert.match(await page.locator('h1').innerText(),/^Joy-IT SBC-OLED01 SSD1306/);
  assert.equal(await page.locator('#wiring .diagram-card').count(),13);
  assert.equal(await page.locator('#wiring h3').count(),4);
  await page.locator('.diagram-shortcuts a[href="#wiring-arduino"]').click();
  await page.locator('#wiring-arduino .diagram-card img').click();
  assert.equal(page.url(),oledGuide(nano));
  await page.locator('.sections [data-view=wiring][aria-current]').waitFor();
  assert.match(await page.title(),/Arduino Nano V3 to SSD1306 OLED .*I²C Wiring/);
  await page.locator('.object-nav a[href$="-3d.html"]').click();
  await featured.waitFor();
  assert.equal(await featured.locator('.wiring-sample').evaluate(a=>a.href),oledGuide(nano));
  await featured.locator('img').evaluate(img=>img.decode());
  // An HDMI display cannot use the Nano. Its fallback must leave the
  // visitor's controller choice intact for the next supported component.
  await page.goto(url('electronics/pcb800168-9-inch-hdmi-touch-monitor-3d.html'));
  await featured.waitFor();
  assert.match(await featured.locator('.wiring-sample').evaluate(a=>a.href),/raspberry-pi-.*hdmi/);
  await page.goto(url('electronics.html'));
  await badge.hover();
  await overlay.waitFor();
  assert.match(await overlay.getAttribute('src'),/nano.*ssd1306/);
  await badge.click();
  assert.equal(page.url(),url(oled+'.html#wiring'));

  await section('models');
  await section('wiring');
  const gallery = page.locator('#diagrams .diagram-card');
  const visible = page.locator('#diagrams .diagram-card:not([hidden])');
  const guides = fs.readdirSync(path.join(docs,'wiring')).filter(f=>f.includes('-to-') && f.endsWith('.html')).sort();
  assert.deepEqual(await gallery.evaluateAll(cards=>cards.map(a=>a.href.split('/').pop()).sort()),guides);
  const controllerFilter = page.locator('select[name=controller]');
  for (const [label,file] of [
    ['Arduino Nano V3','arduino-nano-v3-to-hc-sr04-ultrasonic-sensor.html'],
    ['ESP32-S3-DevKitC-1','esp32-s3-devkitc-1-to-sg90-servo.html'],
    ['D1 Mini ESP8266 USB-C','d1-mini-esp8266-usb-c-to-sg90-servo.html'],
    ['Raspberry Pi 4','raspberry-pi-4-to-pololu-5133-n20-encoder.html']
  ]) {
    await controllerFilter.selectOption({label});
    const files = await visible.evaluateAll(cards=>cards.map(a=>a.href.split('/').pop()));
    assert.ok(files.includes(file),file);
    assert.deepEqual(files.sort(),guides.filter(f=>f.startsWith(slug(label)+'-to-')),label);
  }
  await controllerFilter.selectOption('');
  const search = page.locator('#diagram-filters input');
  await search.fill('LM393 sound sensor module');
  const soundGuides = guides.filter(f=>f.endsWith('-to-lm393-sound-sensor.html'));
  assert.ok(soundGuides.length);
  assert.deepEqual(await visible.evaluateAll(cards=>cards.map(a=>a.href.split('/').pop()).sort()),soundGuides);
  await search.fill('ssd1306 i2c');
  assert.equal(await visible.count(),13);
  await page.locator('select[name=category]').selectOption('displays');
  await page.locator('select[name=type]').selectOption('spi');
  await page.locator('#no-diagrams').waitFor();
  await page.locator('select[name=type]').selectOption('i2c');
  await controllerFilter.selectOption(pi);
  assert.equal(await visible.count(),1);
  assert.equal(await visible.evaluate(a=>a.href),oledGuide(pi));
  await page.reload();
  assert.equal(await visible.count(),1);
  await visible.click();
  assert.equal(page.url(),oledGuide(pi));
  const launch=page.locator('a[data-simulate]');
  assert.equal(await launch.innerText(),'Simulate & Program');
  const inspector = page.locator('.circuit-panel');
  assert.equal(await launch.getAttribute('href'),'../simulation.html?template='+await inspector.locator('[data-variant]').inputValue());
  assert.equal(await page.locator('script[src*="circuits/"]').count(),0);
  await inspector.locator(':scope > summary').click();
  await inspector.getByText('Download circuit JSON').waitFor();
  assert.match(await inspector.innerText(),/connected nets/);
  assert.match(await inspector.textContent(),/SDA/);
  assert.equal(await page.locator('script[src*="circuits/"]').count(),2);
  await page.goBack();
  assert.equal(await visible.count(),1);
  await page.locator('#diagram-filters button').click();
  assert.equal(await visible.count(),guides.length);
  assert.equal(page.url(),url('wiring.html'));
  await controllerFilter.selectOption('raspberry-pi-5');
  await page.setViewportSize({width:375,height:812});
  await page.goto(url(oled+'-3d.html'));
  await featured.locator('.sample-heading span').click();
  assert.equal(page.url(),oledGuide('raspberry-pi-5'));
  await page.setViewportSize({width:1360,height:850});
  await section('parts');
  assert.equal(await page.locator('[data-intro=parts] a[download]').getAttribute('href'),'parts/masses.csv');
  await page.locator('#query').fill('estimated');
  const estimatedPart=page.locator('#list article:visible').first();
  assert.match(await estimatedPart.locator('.part-mass').innerText(),/g · estimated/);
  await estimatedPart.locator('a.open').click();
  await page.locator('.weight-note summary').click();
  assert.match(await page.locator('.weight-note p').innerText(),/g\/cm³/);
  await section('parts');
  await page.locator('#query').fill('');
  await page.locator('#format input[value=stl]').click();
  const stl = page.locator('#list canvas[aria-label$=".stl"]').first();
  await stl.waitFor();
  const stlName = await stl.getAttribute('aria-label');
  await stl.click();
  await page.locator('.expanded .download:enabled').waitFor();
  assert.equal(await page.locator('.expanded canvas').getAttribute('aria-label'),stlName);
  await page.goBack();
  await stl.waitFor();
  await page.locator('#format input[value=obj]').click();
  const first = page.locator('#list article').first();
  const file = await first.locator('canvas').getAttribute('aria-label');
  const source = fs.readFileSync(path.join(docs,'parts',file),'utf8');
  await first.locator('.edit:enabled').click();
  await first.locator('form input').fill('Test copy');
  const saved = page.waitForEvent('download');
  await first.locator('form [type=submit]').click();
  const copy = fs.readFileSync(await (await saved).path(),'utf8');
  assert.equal(copy,source.replace(/^#.*/,'# Test copy'));
  assert.equal(fs.readFileSync(path.join(docs,'parts',file),'utf8'),source);
  await section('construction');
  await page.locator('#list article .download:enabled').first().waitFor();
  await section('electronics');
  await page.locator('#list article .download:enabled').first().waitFor();
  await page.goBack();
  await page.locator('[data-view=construction][aria-current]').waitFor();
  await page.goForward();
  await page.locator('[data-view=electronics][aria-current]').waitFor();
  await page.locator('#list .open[href*="sg90-micro-servo-motor.html"]').click();
  assert.equal(page.url(),url('electronics/sg90-micro-servo-motor.html'));
  await page.locator('a[href*="wiring/arduino-nano-v3-"]').first().click();
  await page.locator('.schematics svg:visible').waitFor();
  assert.match(await page.locator('table').first().innerText(),/D9/);
  assert.equal(page.url(),url('wiring/arduino-nano-v3-to-sg90-servo.html'));
  assert.equal(await page.locator('#wiring-steps figure').count(),1);
  await page.locator('.switch-controller summary').click();
  await page.locator('.switch-controller a[href$="arduino-nano-v3-to-sg90-servo-pair-via-pca9685-i2c.html"]').click();
  assert.match(await page.locator('.sheet:visible svg').textContent(),/BSS138/);
  await page.locator('.resources a[href$="adafruit-815-pca9685-16-channel-servo-driver.html"]').click();
  await page.locator('#wiring a[href$="arduino-nano-v3-to-sg90-servo-pair-via-pca9685-i2c.html"]').click();
  const matrix='wiring/raspberry-pi-2-to-max7219-8x8-led-matrix';
  await page.goto(url(matrix+'.html#diagram-2'));
  await page.locator('#diagram-2:visible').waitFor();
  assert.equal(await page.locator('.sheet-tools select').inputValue(),'1');
  await page.goto(url(matrix+'.html#diagram-1'));
  const overview=page.locator('#diagram-1:visible svg');
  assert.match(await overview.getAttribute('aria-label'),/74AHCT125.*Pi 2 B to MAX7219/);
  for(const [gpio,terminal] of [[18,'DIN'],[23,'CS'],[24,'CLK']])
    await overview.locator('.trace[aria-label*="GPIO'+gpio+'"][aria-label$="'+terminal+'"]').waitFor();
  await page.locator('.switch-controller summary').click();
  assert.equal(await page.locator('.switch-controller a[href$="-to-max7219-8x8-led-matrix.html"]').count(),13);
  await page.locator('.switch-controller a[href$="raspberry-pi-2-to-max7219-8x8-led-matrix-two-chained-modules.html"]').click();
  await page.locator('.sheet-tools select').selectOption('3');
  assert.match(await page.locator('.sheet:visible svg').textContent(),/DOUT.*DIN/);
  await page.goto(url('wiring/arduino-nano-v3-to-sg90-servo.html'));
  await page.locator('.resources a[href$="arduino-a000005-nano-v3-atmega328p.html"]').click();
  await page.locator('#wiring a[href$="arduino-nano-v3-to-sg90-servo.html"]').click();
  assert.equal(page.url(),url('wiring/arduino-nano-v3-to-sg90-servo.html'));
  const lcd = 'electronics/seeed-studio-104020111-grove-16x2-i2c-lcd-white-on-blue';
  await page.goto(url(lcd+'-3d.html'));
  await page.locator('#detail .object-nav a[href$="#wiring"]').click();
  assert.equal(page.url(),url(lcd+'.html#wiring'));
  await page.locator('#wiring a[href*="raspberry-pi-4-to-"]').click();
  assert.equal(page.url(),url('wiring/raspberry-pi-4-to-grove-16x2-lcd-i2c.html'));
  assert.equal(await page.locator('canvas').count(),0);
  const trace = page.locator('.sheet:visible .trace').first();
  await trace.press('Enter');
  assert.equal(await trace.getAttribute('aria-pressed'),'true');
  await page.locator('[aria-label="Zoom in"]').click();
  assert.equal(await page.locator('.sheet:visible svg').evaluate(svg=>svg.style.width),'150%');
  await page.locator('.switch-controller summary').click();
  await page.locator('.switch-controller a[href*="arduino-nano-v3"]').click();
  assert.equal(page.url(),url('wiring/arduino-nano-v3-to-grove-16x2-lcd-i2c.html'));
  await page.goBack();
  assert.equal(page.url(),url('wiring/raspberry-pi-4-to-grove-16x2-lcd-i2c.html'));

  await page.goto(url('wiring/arduino-nano-v3-to-d24v50f5-12-v-bench-supply.html'));
  await page.locator('.switch-controller summary').click();
  await page.locator('.switch-controller a[href*="arduino-nano-v3-to-d24v50f5-protected-3s"]').click();
  assert.equal(page.url(),url('wiring/arduino-nano-v3-to-d24v50f5-protected-3s-battery-pack.html'));
  await page.goto(url('wiring/raspberry-pi-5-to-mp3-tf-16p-uart.html'));
  assert.match(await page.locator('pre').textContent(),/01\/001.mp3/);
  assert.match(await page.locator('pre').textContent(),/ttyAMA0/);
  for (const step of ['UART','Speaker']) {
    assert.ok((await page.locator('.sheet:visible svg').textContent()).includes(step),step);
    const next = page.locator('[aria-label="Next wiring step"]');
    if (await next.isEnabled()) await next.click();
  }
  const svgDownload = page.waitForEvent('download');
  await page.locator('[aria-label="Download all wiring steps as SVG"]').click();
  assert.match(fs.readFileSync(await (await svgDownload).path(),'utf8'),/height="1200"/);
  for (const controller of ['d1-mini-lite-esp8285','nodemcu-lolin-v3-esp8266',nano]) {
    await page.locator('.switch-controller summary').click();
    await page.locator('.switch-controller a[href*="/'+controller+'-to-"]').click();
    const isNano = controller===nano;
    assert.ok((await page.locator('pre').textContent()).includes(isNano?'player(8, 7)':'player(D6, D5)'));
    assert.ok((await page.locator('main').textContent()).includes(isNano?'BSS138':'Micro-USB'));
  }
  await page.goto(url('deck2000_parts.html'));
  await page.locator('#list .open[href*="sg90-servo-motor-mount-"]').first().click();
  assert.equal(page.url(),url('parts/sg90-servo-motor-mount-30x40x3-mm.html'));
  await page.locator('[download]').first().waitFor({state:'attached'});
  assert.equal(await page.locator('[download]').count(),2);
  await page.locator('.downloads .primary').click();
  await page.locator('.expanded .edit:enabled').waitFor();
  await page.goto(url('construction.html'));
  await section('models');
  await page.locator('#list .open[href*="120-mm-cube-frame.html"]').click();
  await page.goBack();
  await page.locator('#list article').first().waitFor();
  assert.equal(page.url(),url('deck2000_models.html'));
  await page.goForward();
  await page.locator('.object-nav a[href$="-editor.html"]').click();
  await page.locator('.model-workspace [data-action=download]:enabled').waitFor();
  assert.equal(await page.locator('.object-bar [aria-current]').innerText(),'Model workspace');
  const modelViews=page.locator('#detail > .model-perspectives');
  assert.deepEqual(await modelViews.locator('button:visible').allTextContents(),['Model','Simulate','Wiring']);
  assert.equal(await modelViews.locator('[aria-current]').innerText(),'Model');
  assert.equal(await page.locator('#detail .object-nav a[href$="-3d.html"]').count(),0);
  assert.equal(await page.locator('#detail .pointer-tools [aria-pressed=true]').getAttribute('data-action'),'move');
  assert.ok(await page.locator('#nav-models').isVisible());
  assert.ok(await page.locator('.object-bar .save-state').isVisible());
  assert.equal(page.url(),url('models/120-mm-cube-frame-editor.html'));
  await modelViews.locator('[data-action=perspective-wiring]').click();
  await page.locator('.model-workspace[data-controller-view=wiring] #circuit-board').waitFor();
  assert.equal(await page.locator('.model-connect').count(),0);
  assert(await page.locator('#add-component').isVisible());
  assert(await page.locator('#wb-keep').isVisible());
  await modelViews.locator('[data-action=perspective-model]').click();
  await page.locator('.model-toolbar [data-action=select]').click();
  await page.locator('.model-tabs [data-panel=details]').click();
  assert.equal(page.url(),url('models/120-mm-cube-frame-editor.html'));
  await page.locator('.expanded .mesh-facts').waitFor();
  await page.locator('.object-back').click();
  await page.waitForURL(url(menuPaths.models));
  await page.locator('#query').fill('cube');
  const filtered=page.url();
  await page.locator('#list .open[href*="120-mm-cube-frame.html"]').click();
  await page.locator('.object-bar a[href$="-editor.html"]').click();
  await page.locator('.model-workspace').waitFor();
  await page.locator('.object-back').click();
  await page.waitForURL(filtered);
  await page.locator('.returned-card').waitFor();
  assert.equal(await page.locator('#query').inputValue(),'cube');
  await page.goto(url('electronics/l9110s-dual-h-bridge-motor-driver.html'));
  const layouts = page.locator('a[href$="-3d.html#driver=l9110s"]');
  assert.equal(await layouts.count(),4);
  await layouts.filter({hasText:'Mini'}).click();
  await page.locator('.model-tabs [data-panel=details]').click();
  const drivers = page.getByRole('group',{name:'Motor driver',exact:true});
  const alternate = drivers.getByRole('button',{name:'L9110S'});
  await alternate.waitFor();
  assert.deepEqual(await modelViews.locator('button:visible').allTextContents(),['Model','Simulate','Wiring']);
  assert.equal(await alternate.getAttribute('aria-pressed'),'true');
  const motors = page.locator('.expanded .electronic-parts li').filter({hasText:'L9110S'});
  assert.equal(await motors.locator('.quantity').textContent(),'2×');
  const previousURL=page.url();
  await page.locator('.model-toolbar [data-action=move]').click();
  await page.locator('.model-workspace [data-action=done]').waitFor();
  assert.equal(page.url(),previousURL);
  await page.locator('.model-toolbar [data-action=select]').click();
  await page.locator('.model-tabs [data-panel=details]').click();
  await alternate.waitFor();
  await drivers.getByRole('button',{name:'DRV8833'}).click();
  await modelViews.locator('[data-action=perspective-program]').waitFor();
  assert.deepEqual(await modelViews.locator('button:visible').allTextContents(),
    ['Model','Simulate','Wiring','Program','Lab','Analysis']);
  assert.equal(await motors.count(),0);
  assert(!page.url().includes('driver='));
  await alternate.click();
  assert.equal(await motors.count(),1);
  assert(page.url().endsWith('#driver=l9110s'));
  await page.setViewportSize({width:375,height:812});
  await page.goto(url('models/sg90-pan-and-tilt-ov5647-camera-mount-3d.html'));
  await modelViews.locator('[data-action=perspective-program]').click();
  await page.locator('#wb-program #program-editor').waitFor();
  await page.locator('#program-deploy').click();
  const panel=page.locator('.deployment-panel');
  assert.ok((await panel.locator('a').last().getAttribute('href')).startsWith(url('controller-programming.html#')));
  await panel.locator('#deploy-checks > summary').click();
  await panel.locator('#deploy-checks-report').waitFor();
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await panel.getByRole('button',{name:'Close',exact:true}).click();
  assert.equal(await page.locator('.model-connect').count(),0);
  assert.equal(await modelViews.locator('[aria-current]').innerText(),'Program');
  const code=page.locator('#program-code');
  const position=await code.boundingBox();
  assert.ok(position.width>260 && position.height>=180 && position.x+position.width<=375);
  await page.locator('#wb-dock [data-dock=debug]').click();
  await page.locator('#wb-debug').waitFor();
  assert.ok(await code.isVisible());
  assert.equal((await code.boundingBox()).width,position.width);
  await page.locator('#wb-dock [data-dock=serial]').click();
  assert.ok(await code.isVisible());
  await page.locator('#sim-hardware').click();
  const hardware=page.locator('.hardware-panel');
  await hardware.locator('#monitor-checks > summary').click();
  await hardware.locator('#monitor-checks-report').waitFor();
  assert.ok(await hardware.evaluate(el=>el.open && el.scrollWidth<=el.clientWidth));
  assert.ok(await hardware.locator('#hardware-output').isHidden());
  await hardware.locator('#hardware-close').click();
  assert.ok(await code.isVisible());
  assert.ok(await modelViews.evaluate(nav=>nav.getBoundingClientRect().right<=innerWidth &&
    nav.getBoundingClientRect().top>=0 && nav.scrollWidth<=nav.clientWidth));
  await modelViews.locator('[data-action=perspective-wiring]').click();
  await page.locator('#wb-board #circuit-board').waitFor();
  assert.ok(await page.locator('#wb-board').evaluate(board=>{
    const r=board.getBoundingClientRect();
    return r.left>=0 && r.right<=innerWidth && r.height>=160;
  }));
  assert.ok(await page.locator('#board-tools').evaluate(row=>row.getBoundingClientRect().right<=innerWidth));
  await modelViews.locator('[data-action=simulate]').click();
  await page.locator('.model-workspace[data-model-stage] #sim-model-scene').waitFor();
  assert.ok(await page.locator('#wb-board').isHidden());
  assert.ok(await page.locator('.model-workspace .model-transport').evaluate(row=>{
    const rect=row.getBoundingClientRect();
    return row.scrollWidth<=row.clientWidth && rect.right<=innerWidth && rect.height>0 && rect.bottom<=innerHeight+1;
  }));
  assert.ok(await page.locator('#wb-timeline').isHidden());
  for (const [tab,panel] of [['world','#wb-world'],['mechanics','#wb-mechanics'],['controls','#wb-controls']]) {
    await page.locator('#wb-right [data-side='+tab+']').click();
    assert.ok(await page.locator(panel).evaluate(el=>el.clientWidth>0 && el.getBoundingClientRect().right<=innerWidth));
  }
  await modelViews.locator('[data-action=perspective-lab]').click();
  await page.locator('#lab-tool').waitFor();
  assert.ok(await page.locator('#wb-dock').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
  await modelViews.locator('[data-action=perspective-model]').click();
  await page.locator('#detail .model-workspace:not([data-controller-view]) .model-toolbar').waitFor();
  await page.goto(url('simulation.html?template=electronics_arduino_nano_v3--motor_sg90&panel=program'));
  await page.locator('#program-builds').click();
  assert.ok(await page.locator('#firmware-check').isHidden());
  assert.match(await page.locator('#firmware-setup').innerText(),/Deck2000 Builder/);
  await page.locator('#firmware-help summary').click();
  assert.match(await page.locator('#firmware-help pre').innerText(),/build\.cjs --check/);
  await page.locator('#firmware-prepare').click();
  await page.locator('#firmware-pending').waitFor();
  assert.ok(await page.locator('#firmware-compile').isHidden());
  assert.ok(await page.locator('#firmware-download').isEnabled());
  assert.ok(await page.locator('.firmware-panel').evaluate(el=>el.open && el.scrollWidth<=el.clientWidth));
  assert.ok((await page.locator('#firmware-source').innerText()).includes('Servo'));
  await page.locator('#firmware-cancel').click();
  assert.equal(await page.locator('#firmware-request').inputValue(),'');
  await page.locator('#firmware-close').click();
  await page.goto(url('simulation.html?template=electronics_raspberry_pi_5--electronics_bh1750_gy302&panel=program'));
  await page.locator('#program-deploy').click();
  await page.locator('#pi-guide').waitFor();
  assert.match(await page.locator('#pi-source').inputValue(),/from smbus2 import/);
  assert.ok(await page.locator('#pi-transfer').isHidden());
  assert.ok(await page.locator('#pi-download').isEnabled());
  assert.ok(await page.locator('.deployment-panel').evaluate(el=>el.open && el.scrollWidth<=el.clientWidth));
  await page.locator('.deployment-panel').getByRole('button',{name:'Close',exact:true}).click();
  await page.goto(url('models/120-mm-cube-frame-editor.html'));
  await page.locator('#detail .model-workspace').waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
    document.querySelector('#detail').getBoundingClientRect().top>=document.querySelector('header').getBoundingClientRect().bottom));
  await page.locator('#menu-toggle').click();
  assert.ok(await page.locator('#nav-models').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#nav-models').isHidden());
  await page.locator('.object-fullscreen').click();
  await page.locator('.object-fullscreen').click();
  assert.ok(await page.locator('#detail .model-workspace').isVisible());
  await section('parts');
  for (const dir of ['deck2000_models.html','models/rat-01-modular-robot-rover.html','parts/sg90-servo-motor-mount-30x40x3-mm.html',
    'electronics/sg90-micro-servo-motor.html','wiring.html','wiring/arduino-nano-v3-to-sg90-servo.html',
    'wiring/heltec-wifi-lora-32-v4-to-axial-fan.html']) {
    await page.goto(url(dir));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),dir);
    const before = await page.locator('html').getAttribute('data-theme');
    await page.locator('#theme').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'),before==='dark'?'light':'dark');
  }
  assert.deepEqual(errors,[]);
  console.log((offline?'Offline':'Hosted')+' navigation, test OBJ download, wiring, editor and mobile layout OK.');
  await page.close();
}

(async()=>{
  const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  try {
    await check(browser,false,false);
    await check(browser,true,false);
    await check(browser,true);
    await check(browser,false);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err); process.exitCode=1;});
