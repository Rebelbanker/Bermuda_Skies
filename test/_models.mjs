// node test/_models.mjs <outDir> '<json list of {name, craft, az, el, dist, fov, gear, target}>'  (server must be running)
import { chromium } from 'playwright';
const out = process.argv[2]; const shots = JSON.parse(process.argv[3]);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
const errs = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.goto('http://localhost:8123/test/_model.html'); await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
for (const s of shots) { await page.evaluate((s) => window.show(s.craft || 'jet', s), s); await page.screenshot({ path: `${out}/${s.name}.png` }); console.log('shot', s.name); }
console.log('errors:', errs.length ? errs.slice(0, 8) : 'none'); await browser.close();
