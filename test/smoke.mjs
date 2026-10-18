// Headless browser smoke test — run with: node test/smoke.mjs  (server must be running: npm start)
// Flies the real game through the real keyboard path with the DOS-style controls (keyboard joystick,
// stick-and-rudder by default):
// JET: menu -> runway takeoff (SHIFT+= , ↓ rotate) -> gear up -> bank -> trim ] -> ASSIST (F) holds
// the bank -> cockpit view (camera must roll with the jet) -> HUD view -> autopilot -> pause -> restart.
// ULTRALIGHT: pick it on the menu -> runway takeoff -> fixed gear -> bank -> cockpit view.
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

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-swiftshader'] });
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
    trim: s.trim, assist: s.assist,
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
  for (let i = 0; i < 80; i++) { await advance(0.25); f = await flight(); if (f.kt >= 125) break; }
  expect(f.throttle > 0.95, 'SHIFT += gives full power');
  expect(f.kt >= 125 && f.onGround, `accelerates to rotation speed (${f.kt.toFixed(0)} kt)`);
  await shot('3-takeoff-roll');

  // DOS stick: ↓ = stick back = nose up (a short hold: the keyboard stick ramps up, full back
  // stick at 125 kt would scrape the tail)
  await hold('ArrowDown', 0.7);
  await advance(4);
  f = await flight();
  expect(!f.onGround && f.pitch > 3 && f.ft > 90, `↓ rotates and climbs (pitch ${f.pitch.toFixed(1)}°, ${f.ft.toFixed(0)} ft)`);
  await tap('KeyG'); await advance(3);
  expect(!(await flight()).gearDown, 'G retracts the gear in the air');
  // climb out: power back to 60 %, hands off on the take-off trim
  for (let i = 0; i < 4; i++) await tap('Minus');
  await advance(12);
  await shot('4-climb');

  // roll right after takeoff, release: stick and rudder, so the bank stays roughly where it was put
  await hold('ArrowRight', 0.25); await advance(1);
  const b0 = (await flight()).bankR;
  await advance(4);
  const b1 = (await flight()).bankR;
  expect(b0 > 10, `→ banks right after takeoff (${b0.toFixed(1)}°)`);
  expect(Math.abs(b1 - b0) < 10, `bank stays put hands-off (${b0.toFixed(1)}° -> ${b1.toFixed(1)}°)`);
  await hold('ArrowLeft', 0.8); await advance(0.8);
  expect((await flight()).bankR < -5, '← rolls back through level into a left bank');
  // trim: ] trims nose up
  const t0 = (await flight()).trim;
  await hold('BracketRight', 1.0);
  expect((await flight()).trim > t0 + 0.1, `] trims nose up (${t0.toFixed(2)} -> ${(await flight()).trim.toFixed(2)})`);
  await hold('BracketLeft', 1.0);
  // ASSIST (F): holds the bank it is left in
  await tap('KeyF'); await advance(0.2);
  expect((await flight()).assist, 'F turns ASSIST on');
  await hold('ArrowRight', 0.6); await advance(3);
  const a0 = (await flight()).bankR;
  await advance(4);
  const a1 = (await flight()).bankR;
  expect(Math.abs(a1 - a0) < 3, `ASSIST holds the bank (${a0.toFixed(1)}° -> ${a1.toFixed(1)}°)`);
  await tap('KeyF'); await advance(0.2);
  expect(!(await flight()).assist, 'F turns ASSIST off again');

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
  await hold('ArrowUp', 0.6); await advance(0.3);
  const p1 = (await flight()).pitch;
  expect(p1 < p0 - 3, `↑ pushes the nose down (${p0.toFixed(1)}° -> ${p1.toFixed(1)}°)`);

  // autopilot levels the wings
  await hold('ArrowRight', 0.4);
  await tap('KeyP'); await advance(4);
  f = await flight();
  expect(f.autopilot && Math.abs(f.bankR) < 3, `P autopilot levels the wings (${f.bankR.toFixed(1)}°, ap ${f.autopilot}, ${f.kt.toFixed(0)} kt, pitch ${f.pitch.toFixed(0)}°)`);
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

  // ================= LIGHTNING F6 =================
  const quit = async () => { await page.keyboard.down('Alt'); await page.keyboard.press('KeyQ'); await page.keyboard.up('Alt'); await advance(0.2); };
  await quit();
  expect(await page.locator('#menu').isVisible(), 'ALT+Q back to the menu');
  expect((await page.locator('.ac-card').count()) === 4, 'menu: four aircraft cards');
  await page.click('[data-aircraft="lightning"]'); await advance(0.2);
  expect((await flight()).aircraft === 'lightning', 'menu: Lightning selected');
  expect((await page.textContent('#btnAir')).includes('370'), 'menu: start buttons relabelled for the Lightning');
  await page.click('#btnRunway'); await advance(0.5);
  f = await flight();
  expect(f.onGround && f.kt < 1 && !f.crashed, 'lightning: on runway 12');
  expect((await page.textContent('#topbar')).includes('FUEL'), 'lightning: fuel shown in the top bar');
  await tap('Equal', ['Shift']); await tap('KeyA');
  for (let i = 0; i < 120; i++) { await advance(0.25); f = await flight(); if (f.kt >= 150) break; }
  expect(f.kt >= 150 && f.onGround, `lightning: reheat roll to rotation speed (${f.kt.toFixed(0)} kt)`);
  await hold('ArrowDown', 0.5); await advance(5);
  f = await flight();
  expect(!f.onGround && f.ft > 50 && !f.crashed, `lightning: ↓ rotates and she flies (${f.ft.toFixed(0)} ft, ${f.kt.toFixed(0)} kt, pitch ${f.pitch.toFixed(0)}°)`);
  await tap('KeyG'); await advance(3);
  expect(!(await flight()).gearDown, 'lightning: G retracts the gear');
  await tap('F1'); await advance(0.3);
  f = await flight();
  expect(f.view === 'cockpit' && f.camDot > 0.9999, 'lightning: F1 cockpit camera locked to the airframe');
  await shot('8a-lightning-cockpit');
  await tap('F5'); await advance(0.5);
  await shot('8b-lightning-chase');

  // ================= ULTRALIGHT =================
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
  await hold('ArrowDown', 0.6); await advance(6);
  f = await flight();
  expect(!f.onGround && f.ft > 40 && !f.crashed, `ultralight: ↓ lifts off and climbs (${f.ft.toFixed(0)} ft, ${f.kt.toFixed(0)} kt)`);
  await tap('KeyG'); await advance(0.2);
  expect((await flight()).gearDown, 'ultralight: G does nothing (fixed gear)');
  await hold('ArrowRight', 0.5); await advance(1.2);
  const ub0 = (await flight()).bankR;
  await advance(4);
  const ub1 = (await flight()).bankR;
  expect(ub0 > 8 && Math.abs(ub1 - ub0) < 10, `ultralight: → banks and stays roughly there (${ub0.toFixed(1)}° -> ${ub1.toFixed(1)}°)`);
  await hold('ArrowLeft', 0.5); await advance(1);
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
  await advance(8);
  const pb1 = (await flight()).bankR;
  expect(pb0 > 18, `paraglider: holding → turns (bank ${pb0.toFixed(1)}°)`);
  expect(Math.abs(pb1) < 5, `paraglider: release and the wing swings back level (${pb1.toFixed(1)}°)`);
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
