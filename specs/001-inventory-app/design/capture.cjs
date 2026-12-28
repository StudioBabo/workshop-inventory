// Documentation only. Never import this script or prototype into the app.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve, join } = require('node:path');
const { mkdirSync } = require('node:fs');
const assert = require('node:assert/strict');

async function main() {
  if (!process.argv[2]) throw Error('Pass a fresh output directory (see README.md)');
  const out = resolve(process.argv[2]);
  mkdirSync(out, { recursive: false }); // never overwrite approved references
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  const errors = [];
  try {
    console.log('Chromium', browser.version());
    const file = pathToFileURL(join(__dirname, 'prototype.html')).href;
    const box = '3f2b8c1e-9a4d-4f6b-8e21-000000000001';
    const page = await browser.newPage({ viewport: {width:390,height:844},
      deviceScaleFactor:1, locale:'en-US', timezoneId:'UTC', reducedMotion:'reduce' });
    page.setDefaultTimeout(4000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    await page.clock.setFixedTime(new Date('2026-12-27T12:00:00Z'));
    await page.context().setOffline(true);
    await page.goto(file);
    const go = route => page.evaluate(r => window.go('#/' + r), route);
    async function snap(name) {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name);
      await page.screenshot({path:join(out, name + '.png'), animations:'disabled', caret:'hide'});
      console.log(name, await page.locator('#heading').innerText());
    }
    await snap('items');
    await page.click('.dock a');
    await page.fill('#w-title', 'M3 standoffs brass');
    await snap('add-title');
    await page.click('#next');
    assert.equal(await page.inputValue('#w-qty'), '1');
    await snap('add-quantity');
    await page.fill('#w-qty', '2.5');
    await page.click('.dock button');
    await page.waitForSelector('#w-err:visible');
    await snap('invalid');
    await page.click('#cancel');
    await page.waitForSelector('.item');
    await go('items/i1');
    await snap('detail');
    await page.click('[data-act=adjust]');
    await page.fill('#amt', '12');
    await snap('adjust');
    await page.click('dialog form .btn');
    await page.waitForSelector('.toast button');
    await snap('undo');
    await page.click('.toast button');
    assert.equal(await page.locator('.counter .count').innerText(),'50');
    await page.reload(); // clear transient status messages
    await go('items/i4');
    await snap('zero');
    await go('containers');
    await snap('containers');
    await go('containers/'+box);
    await snap('container');
    await page.click('[data-act=box-loc]');
    await snap('picker');
    await page.keyboard.press('Escape');
    await go('locations');
    await snap('locations');
    await go('locations/l2');
    await snap('location');
    await page.click('[data-act=del-place]');
    await snap('confirm');
    await page.click('dialog .btn.quiet');
    await go('search?q=screw');
    await snap('search');
    await go('search?q=flux%20capacitor');
    await snap('empty');
    const label = n => go('containers/'+box.slice(0,-1)+n+'/labels/list');
    await label(5); // Plumbing tub: neither container nor item has a location.
    assert.match(await page.locator('#paper tbody').innerText(), /No location known/);
    await label(2); // Tool case: the tape measure has its own location.
    const row = name => page.locator('#paper tbody tr').filter({hasText:name}).innerText();
    assert.match(await row('Tape measure'), /Workbench · own/);
    assert.match(await row('Combination pliers'), /Garage – Pegboard · via box/);
    await snap('list-label');
    await go('containers/'+box+'/labels/qr');
    await snap('qr-label');
    await go('scan');
    await snap('scan');
    await page.click('text=Deleted box label');
    await page.waitForSelector('.empty');
    await snap('missing');
    await go('about');
    await snap('about');
    await go('items');
    await page.setViewportSize({width:1280,height:900});
    await page.click('a.open[href="#/items/i5"]');
    await page.waitForSelector('.panes.two');
    await snap('desktop');
    // Run extra navigation checks after the gallery so focus and hover cannot alter it.
    await page.setViewportSize({width:390,height:844});
    await go('items');
    await page.click('.dock a');
    await page.fill('#w-title', 'M3 standoffs brass');
    await page.click('#next');
    await page.fill('#w-qty', '2.5');
    await page.click('#lead');
    assert.equal(await page.inputValue('#w-title'), 'M3 standoffs brass');
    await page.click('#next');
    assert.equal(await page.inputValue('#w-qty'), '2.5');
    await page.click('#cancel');
    await page.waitForSelector('.item');
    assert.equal(await page.locator('.item').filter({hasText:'M3 standoffs brass'}).count(), 0);
    await page.click('.dock a');
    assert.equal(await page.inputValue('#w-title'), '');
    await page.fill('#w-title', 'Discard this draft');
    await page.click('#lead');
    await page.waitForSelector('.item');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
