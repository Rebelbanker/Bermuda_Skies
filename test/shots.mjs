// Screenshot helper: node test/shots.mjs <outDir> [aircraft,aircraft..] [extra query e.g. "lowq"]
// Loads the game (server must be running), starts each aircraft in flight and saves chase/rear/cockpit/side shots.
import { chromium } from 'playwright';
const out = process.argv[2] || '/tmp/shots';
const crafts = (process.argv[3] || 'jet,ultralight,ppg').split(',');
const q = process.argv[4] ? '&' + process.argv[4] : '';
const W = Number(process.env.VW || 960), H = Number(process.env.VH || 540);
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.setDefaultTimeout(240000);
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
for (const c of crafts) {
  await page.goto(`http://localhost:8123/?aircraft=${c}${q}`, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${c}-menu.png` });
  await page.click('#btnAir');
  await page.evaluate(() => window.__bs.advance(2));
  for (const v of (process.env.VIEWS || 'chase,rear,side,cockpit').split(',')) {
    await page.keyboard.press({ chase: 'F5', rear: 'F3', side: 'F6', cockpit: 'F1' }[v]);
    await page.evaluate(() => window.__bs.advance(1.2));
    await page.screenshot({ path: `${out}/${c}-${v}.png` });
  }
}
console.log('errors/warnings:', errs.length ? errs.slice(0, 12) : 'none');
await browser.close();
