// Headless browser smoke test — run with: node test/smoke.mjs  (server must be running: npm start)
// Flies the real game through the real keyboard path with the DOS-style controls:
// JET: menu -> runway takeoff (SHIFT+= , ↓ rotate) -> gear up -> bank -> cockpit view
// (camera must roll with the jet) -> HUD view -> autopilot -> pause -> restart.
// ULTRALIGHT: pick it on the menu -> runway takeoff -> fixed gear -> bank holds -> cockpit view.
// PARAGLIDER: pick it -> beach foot launch -> brake-toggle turn, wing levels on release -> cruise hold.
// Fails on page errors, console errors or wrong control responses.
//
// Software WebGL in a headless browser can run at only a few fps, so the test
// drives game time with window.__bs.advance(seconds) — the same update path
// as a real frame (input -> physics -> camera -> HUD), just at a fixed step.

import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const URL = process.env.URL || 'http://localhost:8123/?lowq';
const SHOTS = process.env.SHOTS || ''; // directory to save screenshots (optional)

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: Number(process.env.VW || 640), height: Number(process.env.VH || 400) } });

page.setDefaultTimeout(120000);
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

async function shot(name) {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  console.log(`  shot: ${name}`);
}
const advance = (sec) => page.evaluate((s) => window.__bs.advance(s), sec);
const hold = async (key, sec) => { await page.keyboard.down(key); await advance(sec); await page.keyboard.up(key); };
const tap = async (key, mods = []) => {
  for (const m of mods) await page.keyboard.down(m);
  await page.keyboard.press(key);
  for (const m of mods) await page.keyboard.up(m);
};
const flight = () => page.evaluate(() => {
  const b = window.__bs, s = b.model.state, q = s.q;
  const ux = 2 * (q.x * q.y + q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z - q.w * q.x);
  const c = b.camera.quaternion;
  return {
    aircraft: b.aircraft,
    state: b.state, view: b.view, onGround: s.onGround, crashed: s.crashed, reason: s.crashReason,
    kt: s.speed * 1.944, ft: s.pos.y * 3.28, vsi: s.vsi, gearDown: s.gearDown, throttle: s.throttle,
    pitch: -Math.asin(uz) * 57.2958, bankR: -Math.atan2(ux, uy) * 57.2958, autopilot: b.autopilot,
    camDot: Math.abs(c.x * q.x + c.y * q.y + c.z * q.z + c.w * q.w),   // 1 = camera == airframe attitude
  };
});
function expect(cond, msg) { if (!cond) throw new Error(msg); console.log(`  ok  ${msg}`); }

try {
  console.log('loading page...');
  await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(2000); // let the scene build + first frames render

  expect(await page.locator('#menu').isVisible(), 'main menu visible');
  await shot('1-menu');

  await page.click('#btnRunway');
  await advance(0.5);
  expect(!(await page.locator('#menu').isVisible()), 'menu hidden after start');
  await shot('2-on-runway');

  // gear is locked on the ground
  await tap('KeyG'); await advance(0.2);
  expect((await flight()).gearDown, 'G on the ground does not retract the gear');

  // SHIFT + =  -> max power, then the takeoff roll
  await tap('Equal', ['Shift']);
  let f;
  for (let i = 0; i < 40; i++) { await advance(0.5); f = await flight(); if (f.kt >= 115) break; }
  expect(f.throttle > 0.95, 'SHIFT += gives full power');
  expect(f.kt >= 115 && f.onGround, `accelerates to rotation speed (${f.kt.toFixed(0)} kt)`);
  await shot('3-takeoff-roll');

  // DOS stick: ↓ = stick back = nose up
  await hold('ArrowDown', 1.4);
  await advance(3);
  f = await flight();
  expect(!f.onGround && f.pitch > 3 && f.ft > 90, `↓ rotates and climbs (pitch ${f.pitch.toFixed(1)}°, ${f.ft.toFixed(0)} ft)`);
  await tap('KeyG'); await advance(3);
  expect(!(await flight()).gearDown, 'G retracts the gear in the air');
  await shot('4-climb');

  // roll right after takeoff, release: bank holds
  await hold('ArrowRight', 0.4); await advance(1);
  const b0 = (await flight()).bankR;
  await advance(4);
  const b1 = (await flight()).bankR;
  expect(b0 > 15, `→ banks right after takeoff (${b0.toFixed(1)}°)`);
  expect(Math.abs(b1 - b0) < 3, `bank holds hands-off (${b0.toFixed(1)}° -> ${b1.toFixed(1)}°)`);
  await hold('ArrowLeft', 0.8); await advance(0.8);
  expect((await flight()).bankR < -5, '← rolls back through level into a left bank');

  // cockpit view: the camera is locked to the airframe (rolls with the jet)
  await tap('F1'); await advance(0.2);
  f = await flight();
  expect(f.view === 'cockpit' && f.camDot > 0.9999, `F1 cockpit camera rolls with the jet (bank ${f.bankR.toFixed(0)}°)`);
  await shot('5-cockpit');
  await tap('F2'); await advance(0.2);
  expect((await flight()).view === 'hud', 'F2 full-HUD view');
  await shot('6-hud');

  // ↑ = stick forward = nose down
  const p0 = (await flight()).pitch;
  await hold('ArrowUp', 0.8);
  expect((await flight()).pitch < p0 - 3, '↑ pushes the nose down');

  // autopilot levels the wings
  await hold('ArrowRight', 0.4);
  await tap('KeyP'); await advance(4);
  f = await flight();
  expect(f.autopilot && Math.abs(f.bankR) < 3, `P autopilot levels the wings (${f.bankR.toFixed(1)}°)`);
  await hold('ArrowDown', 0.2);
  expect(!(await flight()).autopilot, 'stick input disconnects the autopilot');

  // back to chase
  await tap('F5'); await advance(0.5);
  expect((await flight()).view === 'chase', 'F5 chase view');

  // pause + resume
  await tap('Escape'); await advance(0.1);
  expect(await page.locator('#pause').isVisible(), 'ESC pauses');
  await tap('Escape'); await advance(0.1);

  // quick restart (R)
  await tap('KeyR'); await advance(0.5);
  f = await flight();
  expect(f.onGround && f.kt < 1 && !f.crashed, 'R restarts on the runway');
  await shot('7-restart');

  if ((await page.locator('#hud').count()) !== 1) throw new Error('HUD canvas missing');

  // ================= ULTRALIGHT =================
  const quit = async () => { await page.keyboard.down('Alt'); await page.keyboard.press('KeyQ'); await page.keyboard.up('Alt'); await advance(0.2); };
  await quit();
  expect(await page.locator('#menu').isVisible(), 'ALT+Q back to the menu');
  await page.click('[data-aircraft="ultralight"]'); await advance(0.2);
  expect((await flight()).aircraft === 'ultralight', 'menu: ultralight selected');
  expect((await page.textContent('#btnAir')).includes('1,200'), 'menu: start buttons relabelled for the ultralight');
  await page.click('#btnRunway'); await advance(0.5);
  f = await flight();
  expect(f.onGround && f.kt < 1 && !f.crashed, 'ultralight: on runway 12');
  await tap('Equal', ['Shift']);
  for (let i = 0; i < 30; i++) { await advance(0.5); f = await flight(); if (f.kt >= 32) break; }
  expect(f.kt >= 32 && f.onGround, `ultralight: accelerates to ~35 kt (${f.kt.toFixed(0)} kt)`);
  await hold('ArrowDown', 1.5); await advance(6);
  f = await flight();
  expect(!f.onGround && f.ft > 40 && !f.crashed, `ultralight: ↓ lifts off and climbs (${f.ft.toFixed(0)} ft, ${f.kt.toFixed(0)} kt)`);
  await tap('KeyG'); await advance(0.2);
  expect((await flight()).gearDown, 'ultralight: G does nothing (fixed gear)');
  await hold('ArrowRight', 0.5); await advance(1.2);
  const ub0 = (await flight()).bankR;
  await advance(4);
  const ub1 = (await flight()).bankR;
  expect(ub0 > 8 && Math.abs(ub1 - ub0) < 3, `ultralight: → banks and holds (${ub0.toFixed(1)}° -> ${ub1.toFixed(1)}°)`);
  await tap('F1'); await advance(0.3);
  f = await flight();
  expect(f.view === 'cockpit' && f.camDot > 0.9999, 'ultralight: F1 cockpit camera locked to the airframe');
  await shot('8-ultralight-cockpit');
  await tap('F5'); await advance(0.5);
  await shot('9-ultralight-chase');

  // ================= POWERED PARAGLIDER =================
  await quit();
  await page.click('[data-aircraft="ppg"]'); await advance(0.2);
  expect((await flight()).aircraft === 'ppg', 'menu: paraglider selected');
  await page.click('#btnRunway'); await advance(0.5);
  f = await flight();
  expect(f.onGround && !f.crashed, 'paraglider: standing on the beach');
  await tap('Equal', ['Shift']);
  let launched = false;
  for (let i = 0; i < 24; i++) {
    await page.keyboard.down('ArrowDown'); await advance(0.25); await page.keyboard.up('ArrowDown'); await advance(0.25);
    f = await flight(); if (!f.onGround) { launched = true; break; }
  }
  expect(launched && !f.crashed, `paraglider: runs and lifts off the beach (${f.kt.toFixed(0)} kt)`);
  await advance(8);
  f = await flight();
  expect(!f.onGround && f.ft > 60 && !f.crashed, `paraglider: climbs out (${f.ft.toFixed(0)} ft)`);
  await shot('10-paraglider-climb');
  await hold('ArrowRight', 2.5);
  const pb0 = (await flight()).bankR;
  await advance(4);
  const pb1 = (await flight()).bankR;
  expect(pb0 > 18, `paraglider: holding → turns (bank ${pb0.toFixed(1)}°)`);
  expect(Math.abs(pb1) < 5, `paraglider: release and the wing levels itself (${pb1.toFixed(1)}°)`);
  await tap('KeyP'); await advance(3);
  expect((await flight()).autopilot, 'paraglider: P engages cruise hold');
  await tap('F1'); await advance(0.3);
  expect((await flight()).view === 'cockpit', 'paraglider: F1 pilot view');
  await shot('11-paraglider-pilot');
  await tap('F6'); await advance(0.8);
  await shot('12-paraglider-side');
} catch (e) {
  console.error('SMOKE FAIL:', e.message);
  await shot('error');
  await browser.close();
  process.exit(1);
}

// filter out benign noise (e.g., WebGL warnings are fine, errors are not)
const realErrors = errors.filter((e) => !/Autoplay|audio/i.test(e));
if (realErrors.length) {
  console.error('SMOKE FAIL: page errors:\n' + realErrors.join('\n'));
  await browser.close();
  process.exit(1);
}
console.log('SMOKE OK — no page errors. console errors:', errors.length);
if (SHOTS && errors.length) writeFileSync(`${SHOTS}/errors.txt`, errors.join('\n'));
await browser.close();
process.exit(0);
