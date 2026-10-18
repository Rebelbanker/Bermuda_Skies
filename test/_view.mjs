// node test/_view.mjs <outDir> '<json>'  — json: { craft, q, W, H, shots: [{ name, pose:{x,y,z,hd,speed}, view (chase|rear|side|cockpit|hud), keys:[..], advance, thr, ab, zoom, nohud (true hides the 2D HUD overlay) }] }
import { chromium } from 'playwright';
const out = process.argv[2];
const cfg = JSON.parse(process.argv[3]);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: cfg.W || 960, height: cfg.H || 540 } });
page.setDefaultTimeout(300000);
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 400)); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.goto(`http://localhost:8123/?aircraft=${cfg.craft || 'jet'}&${cfg.q || 'lowq&q=high'}`, { waitUntil: 'load' });
await page.waitForTimeout(2500);
await page.click('#btnAir');
await page.evaluate(() => window.__bs.advance(0.5));
for (const sh of cfg.shots) {
  if (sh.pose) {
    await page.evaluate((p) => {
      const b = window.__bs, hd = (p.hd ?? 90) * Math.PI / 180, sp = p.speed ?? 60;
      b.model.reset({ x: p.x, y: p.y, z: p.z, vx: Math.sin(hd) * sp, vy: p.vy ?? 0, vz: -Math.cos(hd) * sp, yaw: -hd, onGround: !!p.onGround, gearDown: !!p.gear, throttle: p.thr ?? 0.5 });
    }, sh.pose);
  }
  if (sh.view) await page.keyboard.press({ chase: 'F5', rear: 'F3', side: 'F6', cockpit: 'F1', hud: 'F2' }[sh.view]);
  for (const k of sh.keys || []) await page.keyboard.press(k);
  if (sh.nohud !== undefined) await page.evaluate((v) => { document.getElementById('hud').style.display = v ? 'none' : ''; }, !!sh.nohud);
  if (sh.zoom) for (let i = 0; i < sh.zoom; i++) await page.keyboard.press('KeyZ');
  await page.evaluate((s) => window.__bs.advance(s), sh.advance ?? 0.6);
  await page.screenshot({ path: `${out}/${sh.name}.png` });
  console.log('shot', sh.name);
}
console.log('errors/warnings:', errs.length ? errs.slice(0, 12) : 'none');
await browser.close();
