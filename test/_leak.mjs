import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.setDefaultTimeout(900000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 200)); });
await page.goto('http://localhost:8123/?aircraft=jet&q=low', { waitUntil: 'load' });
await page.waitForFunction(() => window.__bs && window.__bs.loadTimes, null, { timeout: 900000 });
const snap = (tag) => page.evaluate((tag) => { if (window.gc) gc(); const m = window.__bs.renderer.info.memory, p = window.__bs.renderer.info.programs; return `${tag}: geo ${m.geometries} tex ${m.textures} programs ${p ? p.length : '?'} heap ${(performance.memory.usedJSHeapSize / 1e6).toFixed(0)} MB scene children ${window.__bs.scene.children.length}`; }, tag);
console.log(await snap('start'));
const ids = ['jet', 'lightning', 'ultralight', 'ppg', 'goose', 'clipper'];
for (let round = 0; round < 2; round++) {
  for (const id of ids) {
    await page.evaluate((id) => { window.__bs.selectAircraft(id); }, id);
    await page.click('#btnAir');
    await page.evaluate(() => window.__bs.advance(1.0, 1 / 30));
    for (const v of ['F1', 'F5']) { await page.keyboard.press(v); await page.evaluate(() => window.__bs.advance(0.3, 1 / 30)); }
    for (let k = 0; k < 3; k++) { await page.keyboard.press('KeyR'); await page.evaluate(() => window.__bs.advance(0.3, 1 / 30)); }
    await page.keyboard.press('Alt+KeyQ'); await page.evaluate(() => window.__bs.advance(0.2, 1 / 30));
  }
  console.log(await snap('after round ' + (round + 1)));
}
console.log('errors:', errs.length ? [...new Set(errs)].slice(0, 8) : 'none');
await browser.close();
