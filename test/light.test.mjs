// Flight model tests: the ULTRALIGHT and the POWERED PARAGLIDER on the unified 6-DoF model
// (js/flightModel.js + js/airframes.js) — run with: npm test  (node test/light.test.mjs).
// Performance, control senses, take-off / landing, crash rules, autopilot, and the paraglider's
// two-body behaviour (pendulum, brakes, speed bar, collapses).

import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { KeyPilot } from './keys.mjs';
import { pathHolder } from './pilot.mjs';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
const KT = 1.94384, FPM = 196.85, FT = 3.28084, DEG = 180 / Math.PI;
const flat = () => 2;                 // dry land 2 m above the sea
const sea = () => -30;

function mk(id, init, groundHeight = sea) {
  const m = createFlightModel({ groundHeight, airframe: AIRFRAMES[id] });
  m.reset(init);
  return m;
}
const air = (id, V, { alt = 500, thr } = {}) =>
  mk(id, { x: 0, y: alt, z: 0, vx: 0, vy: 0, vz: -V, yaw: 0, onGround: false, gearDown: true, throttle: thr });
const ground = (id) => mk(id, { x: 0, y: 2, z: 0, yaw: 0, onGround: true, throttle: 0 }, flat);
function fly(m, secs, ctl, each, dt = 1 / 60) {
  for (let i = 0, n = Math.round(secs / dt); i < n; i++) {
    if (ctl) ctl(m, i * dt);
    m.step(dt);
    if (each) each(m, i * dt);
    if (m.state.crashed) break;
  }
}
const handsOff = (m) => { m.input.pitch = 0; m.input.roll = 0; m.input.rudder = 0; };
// steady climb rate / speed at a throttle setting (after the pendulum / phugoid settles)
function steady(id, V, thr, secs = 40) {
  const m = air(id, V, { alt: 800 });
  fly(m, secs, (mm) => { mm.input.throttle = thr; });
  let vs = 0, v = 0, n = 0;
  fly(m, 15, (mm) => { mm.input.throttle = thr; }, (mm) => { vs += mm.state.vel.y; v += mm.state.speed; n++; });
  return { fpm: vs / n * FPM, kt: v / n * KT };
}

console.log('Ultralight + paraglider — flight model tests');

// =============================================== ULTRALIGHT
{
  const m = ground('ultralight');
  check('ultralight: sits on its wheels', m.state.onGround && !m.state.crashed);
  let lof = null;
  fly(m, 40, (mm) => {
    mm.input.throttle = 1;
    mm.input.pitch = mm.state.onGround && mm.state.speed * KT > 33 ? 0.35 : 0;
    if (!lof && !mm.state.onGround) lof = { kt: mm.state.speed * KT, d: Math.hypot(mm.state.pos.x, mm.state.pos.z) };
  });
  check('ultralight take-off: lifts off at 30-42 kt', lof && lof.kt > 30 && lof.kt < 42, lof ? `${lof.kt.toFixed(1)} kt` : 'never');
  check('ultralight take-off: ground run < 150 m', lof && lof.d < 150, lof ? `${lof.d.toFixed(0)} m` : '');
  check('ultralight take-off: climbs away', !m.state.crashed && m.state.pos.y > 40, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  const cruise = steady('ultralight', 22.5, air('ultralight', 22.5).state.throttle);
  check('ultralight cruise: trimmed air start holds ~44 kt level (±150 fpm)', Math.abs(cruise.fpm) < 150 && Math.abs(cruise.kt - 43.7) < 3, `${cruise.kt.toFixed(1)} kt ${cruise.fpm.toFixed(0)} fpm`);
  const climb = steady('ultralight', 22.5, 1);
  check('ultralight climb: full power 450-1000 fpm', climb.fpm > 450 && climb.fpm < 1000, `${climb.fpm.toFixed(0)} fpm`);
  const idle = steady('ultralight', 22.5, 0);
  const glide = (idle.kt / KT) / (-idle.fpm / FPM);
  check('ultralight glide: idle 5-8 : 1', glide > 5 && glide < 8, `${glide.toFixed(1)} : 1`);
}
{
  const m = air('ultralight', 22.5);
  const t = m.solveTrim({ V: 13.8, gamma: 0 });
  check('ultralight stall: 1 g stall around 25-29 kt (trim AoA at 27 kt within 2° of the stall)', t.alpha * DEG > 12, `${(t.alpha * DEG).toFixed(1)}°`);
  const r = air('ultralight', 22.5), l = air('ultralight', 22.5);
  fly(r, 0.8, (mm) => { mm.input.roll = 1; }); fly(r, 0.5, handsOff);
  fly(l, 0.8, (mm) => { mm.input.roll = -1; }); fly(l, 0.5, handsOff);
  check('ultralight roll: right / left symmetric', r.state.bank * DEG > 15 && Math.abs(r.state.bank + l.state.bank) * DEG < 2, `R ${(r.state.bank * DEG).toFixed(1)} L ${(l.state.bank * DEG).toFixed(1)}`);
  const p = air('ultralight', 22.5);
  const p0 = p.state.pitch;
  fly(p, 1, (mm) => { mm.input.pitch = 0.5; });
  check('ultralight pitch: stick back raises the nose', (p.state.pitch - p0) * DEG > 3, `${((p.state.pitch - p0) * DEG).toFixed(1)}°`);
}
{
  // approach on a 3° glide path with a little power, flare at 5 m, brake
  const m = mk('ultralight', { x: 0, y: 2 + 40, z: 0, vx: 0, vy: 0, vz: -20, yaw: 0, onGround: false }, flat);
  const hp = pathHolder(m);
  let td = null;
  fly(m, 90, (mm) => {
    const s = mm.state, agl = s.vpos.y - 2 - 1.25;
    if (s.onGround) { handsOff(mm); mm.input.throttle = 0; mm.input.brakes = true; }
    else if (agl > 5) { mm.input.throttle = 0.3; hp(-0.05); }
    else { mm.input.throttle = 0; hp(-0.012); }
    if (!td && s.onGround) td = { fpm: s.vel.y * FPM, kt: s.speed * KT };
  });
  check('ultralight landing: touches down, no crash', td && !m.state.crashed, m.state.crashReason);
  if (td) check('ultralight landing: gentle (< 400 fpm) at 25-45 kt', td.fpm > -400 && td.kt > 25 && td.kt < 45, `${td.fpm.toFixed(0)} fpm ${td.kt.toFixed(1)} kt`);
  check('ultralight landing: brakes to a stop, LANDED', m.state.speed < 0.5 && m.state.landed, `v=${m.state.speed.toFixed(1)}`);
  const h = mk('ultralight', { x: 0, y: 2 + 15, z: 0, vx: 0, vy: -9, vz: -25, yaw: 0, onGround: false, throttle: 0.5 }, flat);
  fly(h, 6, (mm) => { mm.input.pitch = -0.3; });
  check('ultralight: diving into the ground crashes', h.state.crashed && ['hard-landing', 'terrain'].includes(h.state.crashReason), h.state.crashReason);
  const w = mk('ultralight', { x: 0, y: 40, z: 0, vx: 0, vy: 0, vz: -22, yaw: 0, onGround: false, throttle: 0 }, () => -10);
  fly(w, 60);
  check('ultralight: gliding into the sea is a splashdown', w.state.crashed && w.state.crashReason === 'splashdown', w.state.crashReason);
}
{
  const m = air('ultralight', 22.5);
  fly(m, 0.8, (mm) => { mm.input.roll = 1; });
  handsOff(m);
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 30);
  check('ultralight autopilot: wings level, altitude ±50 ft', Math.abs(m.state.bank) * DEG < 2 && Math.abs(m.state.pos.y - y0) * FT < 50,
    `${(m.state.bank * DEG).toFixed(1)}° ${((m.state.pos.y - y0) * FT).toFixed(0)} ft`);
  check('ultralight autopilot: autothrottle settles part power', m.state.throttle > 0.3 && m.state.throttle < 0.9, `thr=${m.state.throttle.toFixed(2)}`);
}

// =============================================== POWERED PARAGLIDER
{
  const m = ground('ppg');
  check('paraglider: stands on the ground, wing overhead', m.state.onGround && m.state.canopy.pos.y - m.state.pos.y > 5);
  let lof = null;
  fly(m, 40, (mm) => {
    mm.input.throttle = 1;
    if (!lof && !mm.state.onGround) lof = { kt: mm.state.speed * KT, d: Math.hypot(mm.state.pos.x, mm.state.pos.z) };
  });
  check('paraglider launch: the wing lifts the pilot off at 16-25 kt', lof && lof.kt > 16 && lof.kt < 25, lof ? `${lof.kt.toFixed(1)} kt` : 'never');
  check('paraglider launch: foot-launch run < 45 m', lof && lof.d < 45, lof ? `${lof.d.toFixed(0)} m` : '');
  check('paraglider launch: climbs out, no crash', !m.state.crashed && m.state.pos.y > 40, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  const trim = steady('ppg', 12, 0.33);
  check('paraglider trim: hands-off 22-26 kt', trim.kt > 22 && trim.kt < 26, `${trim.kt.toFixed(1)} kt`);
  check('paraglider trim: ~1/3 power holds level (±200 fpm)', Math.abs(trim.fpm) < 200, `${trim.fpm.toFixed(0)} fpm`);
  const climb = steady('ppg', 12, 1);
  check('paraglider climb: full power 350-900 fpm', climb.fpm > 350 && climb.fpm < 900, `${climb.fpm.toFixed(0)} fpm`);
  const idle = steady('ppg', 12, 0);
  const glide = (idle.kt / KT) / (-idle.fpm / FPM);
  check('paraglider glide: idle 6.5-9 : 1', glide > 6.5 && glide < 9, `${glide.toFixed(1)} : 1`);
}
{
  const a = air('ppg', 12), b = air('ppg', 12);
  fly(a, 25, (mm) => { mm.input.pitch = 0.6; mm.input.throttle = 0.33; });
  fly(b, 25, (mm) => { mm.input.pitch = -1; mm.input.throttle = 0.33; });
  check('paraglider: brakes (↓) slow it down (15-21 kt)', a.state.speed * KT > 15 && a.state.speed * KT < 21, `${(a.state.speed * KT).toFixed(1)} kt`);
  check('paraglider: speed bar (↑) 29-38 kt', b.state.speed * KT > 29 && b.state.speed * KT < 38, `${(b.state.speed * KT).toFixed(1)} kt`);
  check('paraglider: the speed bar does not tuck the wing (no collapse)', b.state.collapse < 0.05, `collapse ${b.state.collapse.toFixed(2)}`);
}
{
  const m = air('ppg', 12, { alt: 600 });
  let held = 0, turned = 0, t360 = null;
  fly(m, 25, (mm, t) => { mm.input.roll = 0.65; mm.input.throttle = 0.33; }, (mm, t) => {
    if (t > 8) held = Math.max(held, mm.state.bank * DEG);
    turned += -(mm.state.omega.y) / 60;
    if (t360 === null && Math.abs(turned) > 2 * Math.PI) t360 = t;
  });
  check('paraglider turn: a held toggle (2/3) banks it 20-50° into the turn', held > 20 && held < 50, `${held.toFixed(1)}°`);
  check('paraglider turn: a 360 in under 25 s', t360 !== null && t360 < 25, `t=${t360}`);
  fly(m, 15, (mm) => { handsOff(mm); mm.input.throttle = 0.33; });
  check('paraglider turn: let go and the wing levels itself (< 5°)', Math.abs(m.state.bank) * DEG < 5, `${(m.state.bank * DEG).toFixed(1)}°`);
  check('paraglider turn: no collapse, no crash', m.state.collapse < 0.05 && !m.state.crashed);
}
{
  // the pilot really hangs: power swings him forward under the wing (the pendulum), then it damps out
  const m = air('ppg', 12, { alt: 600 });
  let maxSwing = 0;
  const rel = () => { const c = m.state.canopy.pos, p = m.state.pos; return Math.atan2(-(c.z - p.z), c.y - p.y) * DEG; };
  const r0 = rel();
  fly(m, 6, (mm) => { mm.input.throttle = 1; }, () => { maxSwing = Math.max(maxSwing, Math.abs(rel() - r0)); });
  check('paraglider pendulum: full power swings the pilot relative to the wing (> 4°)', maxSwing > 4, `${maxSwing.toFixed(1)}°`);
}
{
  // a collapse: big brake-release surge with the speed bar slammed on — and it re-inflates
  const m = air('ppg', 12, { alt: 800 });
  let maxCol = 0, minLine = 9;
  fly(m, 4, (mm) => { mm.input.pitch = 1; mm.input.throttle = 0.2; });
  fly(m, 25, (mm, t) => { mm.input.pitch = t < 3 ? -1 : 0; mm.input.throttle = 0.2; }, (mm) => { maxCol = Math.max(maxCol, mm.state.collapse); minLine = Math.min(minLine, mm.state.lineG); });
  check('paraglider: a full stall then release surges and recovers (no crash, wing open)', !m.state.crashed && m.state.collapse < 0.05, `collapse ${m.state.collapse.toFixed(2)}`);
}
{
  // an asymmetric collapse from over-driven wingovers: deflates, then re-inflates by itself
  const m = air('ppg', 12, { alt: 900 });
  let maxCol = 0, side = 1, t0 = 0;
  fly(m, 30, (mm, t) => {
    const p = -mm.state.omega.z;
    if (t - t0 > 0.8 && ((side > 0 && p < -0.05 && mm.state.bank > 0.3) || (side < 0 && p > 0.05 && mm.state.bank < -0.3) || t - t0 > 4)) { side = -side; t0 = t; }
    mm.input.roll = side * 0.9; mm.input.rudder = side; mm.input.throttle = 0.35;
  }, (mm) => { maxCol = Math.max(maxCol, mm.state.collapse); });
  fly(m, 25, (mm) => { handsOff(mm); mm.input.throttle = 0.35; });
  check('paraglider: over-driven wingovers collapse it', maxCol > 0.3, `max collapse ${maxCol.toFixed(2)}`);
  check('paraglider: and it re-inflates hands-off', m.state.collapse < 0.05 && !m.state.crashed, `collapse ${m.state.collapse.toFixed(2)} ${m.state.crashReason}`);
}
{
  const m = mk('ppg', { x: 0, y: 2 + 60, z: 0, vx: 0, vy: 0, vz: -12, yaw: 0, onGround: false, throttle: 0 }, flat);
  let td = null, flare = 0;
  fly(m, 120, (mm) => {
    const s = mm.state, agl = s.vpos.y - 2 - 0.95;
    mm.input.throttle = 0;
    if (agl < 1.5) flare = Math.min(1, flare + 2 / 60);
    mm.input.pitch = flare;
    if (!td && s.onGround) td = { fpm: s.vel.y * FPM, kt: s.speed * KT };
  });
  check('paraglider landing: glide in + flare, no crash', td && !m.state.crashed, m.state.crashReason);
  if (td) check('paraglider landing: soft feet-first touchdown (< 300 fpm)', td.fpm > -300, `${td.fpm.toFixed(0)} fpm`);
  check('paraglider landing: comes to a stop, LANDED', m.state.speed < 0.5 && m.state.landed, `v=${m.state.speed.toFixed(1)}`);
  const h = mk('ppg', { x: 0, y: 2 + 25, z: 0, vx: 0, vy: 0, vz: -12, yaw: 0, onGround: false, throttle: 0 }, flat);
  fly(h, 30, (mm) => { mm.input.pitch = -1; mm.input.roll = 1; });
  check('paraglider: spiralling into the ground is a crash', h.state.crashed, h.state.crashReason);
}
{
  const m = air('ppg', 12, { alt: 300 });
  fly(m, 2, (mm) => { mm.input.roll = 0.5; });
  handsOff(m);
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 40);
  check('paraglider cruise hold: altitude ±50 ft, wing level', Math.abs(m.state.pos.y - y0) * FT < 50 && Math.abs(m.state.bank) * DEG < 3,
    `${((m.state.pos.y - y0) * FT).toFixed(0)} ft ${(m.state.bank * DEG).toFixed(1)}°`);
}
{
  // keyboard: the beach launch the way a player does it, then a held → turn and release
  const p = new KeyPilot('ppg', { x: 0, y: 2, z: 0, yaw: 0, onGround: true, throttle: 0 }, { groundHeight: flat });
  p.fullPower();
  const up = p.until((q) => !q.s.onGround, 30);
  p.advance(8);
  check('keys: paraglider runs, lifts off and climbs (SHIFT=)', up && !p.s.crashed && p.s.pos.y - 2 > 15, `${(p.s.pos.y - 2).toFixed(0)} m`);
  p.hold('ArrowRight', 2.5);
  const b0 = p.bank;
  p.advance(8);
  check('keys: held → turns, released the wing swings back level', b0 > 15 && Math.abs(p.bank) < 5, `${b0.toFixed(1)}° -> ${p.bank.toFixed(1)}°`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
