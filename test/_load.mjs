import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.setDefaultTimeout(600000);
const logs = []; page.on('console', (m) => logs.push(m.type() + ': ' + m.text().slice(0, 300))); page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://localhost:8123/?aircraft=${process.argv[2] || 'jet'}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__bs && window.__bs.loadTimes, null, { timeout: 600000 });
// K and ` keys reach the game now
await page.click('#btnAir'); await page.evaluate(() => window.__bs.advance(0.3));
const before = await page.evaluate(() => window.__bs.post.preset);
await page.keyboard.press('KeyK'); await page.evaluate(() => window.__bs.advance(0.1));
const after = await page.evaluate(() => window.__bs.post.preset);
await page.keyboard.press('Backquote'); await page.evaluate(() => window.__bs.advance(0.6));
const fpsText = await page.evaluate(() => document.body.innerText.match(/calls[^\n]*/)?.[0] || document.querySelector('#fps')?.textContent);
console.log(logs.filter(l => /load|error|warn/i.test(l)).join('\n'));
console.log('K:', before, '->', after, '| perf readout:', fpsText);
await browser.close();
