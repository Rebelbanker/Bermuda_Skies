// Flight model tests: the ALPHA JET on the unified 6-DoF model — run with: npm test
// (node test/flight.test.mjs). Headless: performance numbers, control senses, take-off / landing,
// crash rules, trim, ASSIST, autopilot, airbrake / afterburner, and the keyboard joystick path.
// Aerobatics (loop, Immelmann, rolls, spins…) for all three aircraft: test/aerobatics.test.mjs.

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
const AF = AIRFRAMES.jet;
const flat = () => 3;                 // dry land 3 m above the sea (model water level 0)

function mk(init, groundHeight = () => -200) {
  const m = createFlightModel({ groundHeight, airframe: AF });
  m.reset(init);
  return m;
}
// trimmed level flight heading north
const air = (V, { alt = 1500, gear = false, thr } = {}) =>
  mk({ x: 0, y: alt, z: 0, vx: 0, vy: 0, vz: -V, yaw: 0, onGround: false, gearDown: gear, throttle: thr });
function fly(m, secs, ctl, each, dt = 1 / 60) {
  for (let i = 0, n = Math.round(secs / dt); i < n; i++) {
    if (ctl) ctl(m, i * dt);
    m.step(dt);
    if (each) each(m, i * dt);
    if (m.state.crashed) break;
  }
}
const handsOff = (m) => { m.input.pitch = 0; m.input.roll = 0; m.input.rudder = 0; };

console.log('Alpha Jet — flight model tests');

// ---- trim & performance ----
{
  const m = air(130);
  const thr = m.state.throttle;
  const h0 = m.state.pos.y;
  fly(m, 60, (mm) => { mm.input.throttle = thr; });
  check('trim: an air start flies hands-off level (60 s, ±100 ft)', Math.abs(m.state.pos.y - h0) * FT < 100, `${((m.state.pos.y - h0) * FT).toFixed(0)} ft`);
  check('trim: and holds its speed (±3 kt)', Math.abs(m.state.speed - 130) * KT < 3, `${(m.state.speed * KT).toFixed(1)} kt`);
}
{
  const m = air(100);
  const t = m.solveTrim({ V: 58, gamma: 0, gearDown: false, flapExt: 0 });
  check('stall: clean 1 g stall AoA reached near 110-125 kt (trim AoA at 113 kt > 14°)', t.alpha * DEG > 14, `${(t.alpha * DEG).toFixed(1)}°`);
  const g = m.solveTrim({ V: 70, gamma: 0, gearDown: true, flapExt: 1 });
  const c = m.solveTrim({ V: 70, gamma: 0, gearDown: false, flapExt: 0 });
  check('flaps: lower the trimmed AoA at 136 kt by 3-8°', c.alpha - g.alpha > 3 / DEG && c.alpha - g.alpha < 8 / DEG, `${((c.alpha - g.alpha) * DEG).toFixed(1)}°`);
  check('flaps: small trim change (< 0.15 elevator)', Math.abs(c.elevator - g.elevator) < 0.15, `${(c.elevator - g.elevator).toFixed(3)}`);
}
{
  // level-flight top speed: where the trim throttle reaches 100 % (no afterburner; no transonic drag yet)
  const m = air(150);
  let vmax = 0;
  for (let V = 150; V < 320; V += 5) { if (m.solveTrim({ V, gamma: 0, gearDown: false, flapExt: 0 }).throttle < 0.999) vmax = V; }
  check('top speed: full power (no AB) level flight tops out at 450-560 kt (real: ~540)', vmax * KT > 450 && vmax * KT < 560, `${(vmax * KT).toFixed(0)} kt`);
}

// ---- control senses ----
{
  const a = air(150), b = air(150);
  const p0 = a.state.pitch;
  fly(a, 1, (m) => { m.input.pitch = 0.5; });
  fly(b, 1, (m) => { m.input.pitch = -0.5; });
  check('pitch: stick back (DOS ↓) raises the nose', (a.state.pitch - p0) * DEG > 4, `${((a.state.pitch - p0) * DEG).toFixed(1)}°`);
  check('pitch: stick forward lowers it', (b.state.pitch - p0) * DEG < -4, `${((b.state.pitch - p0) * DEG).toFixed(1)}°`);
  const r = air(150), l = air(150);
  fly(r, 0.5, (m) => { m.input.roll = 1; }); fly(r, 0.5, handsOff);
  fly(l, 0.5, (m) => { m.input.roll = -1; }); fly(l, 0.5, handsOff);
  check('roll: stick right banks right, left banks left, symmetric', r.state.bank * DEG > 30 && Math.abs(r.state.bank + l.state.bank) * DEG < 2,
    `R ${(r.state.bank * DEG).toFixed(1)} L ${(l.state.bank * DEG).toFixed(1)}`);
  const y = air(150);
  fly(y, 2, (m) => { m.input.rudder = 1; });
  check('rudder: right pedal yaws the nose right', y.state.heading * DEG > 2, `hdg ${(y.state.heading * DEG).toFixed(1)}°`);
}
{
  // roll rate at 300 kt with full aileron: ~210°/s (real Alpha Jet ~200°/s)
  const m = air(155);
  let rolled = 0, t = 0;
  fly(m, 3, (mm) => { mm.input.roll = 1; if (rolled < 2 * Math.PI) t += 1 / 60; }, (mm) => { rolled += -mm.state.omega.z / 60; });
  check('roll rate: 170-250°/s at 300 kt', 360 / t > 170 && 360 / t < 250, `${(360 / t).toFixed(0)}°/s`);
}

// ---- trim, ASSIST, autopilot ----
{
  const m = air(130);
  const t0 = m.state.trim;
  fly(m, 1, (mm) => { mm.input.trim = 1; });
  fly(m, 0.5, (mm) => { mm.input.trim = 0; });
  check('trim: nose-up trim key moves the trim', m.state.trim > t0 + 0.1, `${t0.toFixed(2)} -> ${m.state.trim.toFixed(2)}`);
  const p0 = m.state.pitch;
  fly(m, 2, handsOff);
  check('trim: and the nose comes up hands-off', m.state.pitch > p0 + 0.03, `${(p0 * DEG).toFixed(1)} -> ${(m.state.pitch * DEG).toFixed(1)}°`);
}
{
  // ASSIST: speed change with the throttle, hands off: auto-trim holds level
  const m = air(130);
  m.input.assist = true;
  const h0 = m.state.pos.y;
  fly(m, 30, (mm) => { mm.input.throttle = 0.6; });
  check('ASSIST: auto-trim holds altitude through a power change (±150 ft)', Math.abs(m.state.pos.y - h0) * FT < 150, `${((m.state.pos.y - h0) * FT).toFixed(0)} ft`);
  fly(m, 0.25, (mm) => { mm.input.roll = 1; });
  fly(m, 1.5, handsOff);
  const b0 = m.state.bank;
  fly(m, 10, handsOff);
  check('ASSIST: holds the bank it is left in (10 s, ±3°)', Math.abs(m.state.bank - b0) * DEG < 3 && b0 * DEG > 20, `${(b0 * DEG).toFixed(1)} -> ${(m.state.bank * DEG).toFixed(1)}`);
  // g protection: full back stick at 400 kt stays under the limit
  const g = air(205);
  g.input.assist = true;
  let gmax = 0;
  fly(g, 3, (mm) => { mm.input.pitch = 1; }, (mm) => { gmax = Math.max(gmax, mm.state.gLoad); });
  check('ASSIST: full back stick at 400 kt stays within the 8 g limit', gmax < 8.3, `max ${gmax.toFixed(1)} g`);
}
{
  // artificial feel: even without ASSIST full back stick at 400 kt is ~8-9 g, not 15
  const g = air(205);
  let gmax = 0;
  fly(g, 2, (mm) => { mm.input.pitch = 1; }, (mm) => { gmax = Math.max(gmax, mm.state.gLoad); });
  check('feel: full back stick at 400 kt pulls 6.5-11 g (not 15+)', gmax > 6.5 && gmax < 11, `max ${gmax.toFixed(1)} g`);
}
{
  const m = air(170);
  fly(m, 0.6, (mm) => { mm.input.roll = -1; });
  fly(m, 0.5, (mm) => { mm.input.roll = 0; mm.input.pitch = -0.3; });
  handsOff(m);
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 25);
  check('autopilot: wings level', Math.abs(m.state.bank) * DEG < 2, `${(m.state.bank * DEG).toFixed(1)}°`);
  check('autopilot: holds the altitude it was engaged at (±200 ft)', Math.abs(m.state.pos.y - y0) * FT < 200, `${((m.state.pos.y - y0) * FT).toFixed(0)} ft`);
}
{
  const a = air(170, { thr: 0.6 }), b = air(170, { thr: 0.6 });
  fly(a, 10, (m) => { m.input.throttle = 0.6; }); fly(b, 10, (m) => { m.input.throttle = 0.6; m.input.brakes = true; });
  check('airbrake: B slows the jet', b.state.speed < a.state.speed - 10 / KT, `${(a.state.speed * KT).toFixed(0)} vs ${(b.state.speed * KT).toFixed(0)} kt`);
  const c = air(170, { thr: 0.6 });
  fly(c, 2, (m) => { m.input.throttle = 0.6; m.input.afterburner = true; });
  check('afterburner: not lit below full throttle', c.state.ab < 0.05, `ab=${c.state.ab.toFixed(2)}`);
  fly(c, 3, (m) => { m.input.throttle = 1; m.input.afterburner = true; });
  check('afterburner: lit at full throttle', c.state.ab > 0.9, `ab=${c.state.ab.toFixed(2)}`);
}

// ---- take-off, landing, crashes ----
{
  const m = mk({ x: 0, y: 5, z: 0, yaw: 0, onGround: true, gearDown: true, throttle: 0 }, flat);
  check('ground: sits on its wheels', m.state.onGround && !m.state.crashed);
  let lof = null;
  fly(m, 45, (mm) => {
    mm.input.throttle = 1;
    mm.input.pitch = mm.state.onGround && mm.state.speed * KT > 125 ? 0.45 : 0;
    if (!lof && !mm.state.onGround) lof = { kt: mm.state.speed * KT, d: Math.hypot(mm.state.pos.x, mm.state.pos.z) };
    if (!mm.state.onGround && mm.state.pos.y > 40) mm.state.gearDown = false;
  });
  check('take-off: lifts off at 125-150 kt', lof && lof.kt > 125 && lof.kt < 150, lof ? `${lof.kt.toFixed(0)} kt` : 'never');
  check('take-off: ground run 450-900 m', lof && lof.d > 450 && lof.d < 900, lof ? `${lof.d.toFixed(0)} m` : '');
  check('take-off: climbs away (gear up) without crashing', !m.state.crashed && m.state.pos.y > 150, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  // approach at ~150 kt, gear + flaps, on a 3° glide path, flare at 5 m, brake
  const m = mk({ x: 0, y: 3 + 60, z: 0, vx: 0, vy: 0, vz: -77, yaw: 0, onGround: false, gearDown: true }, flat);
  const hp = pathHolder(m);
  let td = null;
  fly(m, 90, (mm) => {
    const s = mm.state, agl = s.vpos.y - 3 - 1.6;
    if (s.onGround) { handsOff(mm); mm.input.throttle = 0; mm.input.brakes = true; }
    else if (agl > 5) { mm.input.throttle = 0.25; hp(-0.05); }
    else { mm.input.throttle = 0; hp(-0.012); }
    if (!td && s.onGround) td = { fpm: s.vel.y * FPM, kt: s.speed * KT };
  });
  check('landing: touches down without crashing', td && !m.state.crashed, m.state.crashReason);
  if (td) check('landing: gentle touchdown (< 600 fpm) at 115-160 kt', td.fpm > -600 && td.kt > 115 && td.kt < 160, `${td.fpm.toFixed(0)} fpm, ${td.kt.toFixed(0)} kt`);
  check('landing: brakes to a stop, LANDED', m.state.speed < 0.5 && m.state.landed, `v=${m.state.speed.toFixed(1)}`);
}
{
  const h = mk({ x: 0, y: 3 + 15, z: 0, vx: 0, vy: -16, vz: -90, yaw: 0, onGround: false, gearDown: true, throttle: 0.4 }, flat);
  fly(h, 8);
  check('hard landing: 3,000 fpm into the runway crashes', h.state.crashed && h.state.crashReason === 'hard-landing', h.state.crashReason);
  const g = mk({ x: 0, y: 3 + 8, z: 0, vx: 0, vy: -4, vz: -80, yaw: 0, onGround: false, gearDown: false, throttle: 0.4 }, flat);
  fly(g, 16);
  check('gear-up: belly landing crashes as gear-up', g.state.crashed && g.state.crashReason === 'gear-up', g.state.crashReason);
  const w = mk({ x: 0, y: 40, z: 0, vx: 0, vy: -5, vz: -100, yaw: 0, onGround: false, gearDown: false, throttle: 0.6 }, () => -6);
  fly(w, 25, (mm) => { mm.input.pitch = -0.2; });
  check('water: flying into the sea is a splashdown', w.state.crashed && w.state.crashReason === 'splashdown', w.state.crashReason);
}

// ---- automatic trim (always on in the game) and nose-wheel steering, every aeroplane ----
for (const [id, V] of [['jet', 130], ['lightning', 200], ['ultralight', 22.5], ['goose', 62], ['clipper', 62]]) {
  const mkAuto = (v) => {
    const m = createFlightModel({ groundHeight: () => -9000, airframe: AIRFRAMES[id] });
    m.reset({ x: 0, y: 1500, z: 0, vx: 0, vy: 0, vz: -v, onGround: false, gearDown: false, trimThrottle: true });
    m.input.autoTrim = true;
    return m;
  };
  const m = mkAuto(V), h0 = m.state.pos.y, v0 = m.state.speed;
  m.input.throttle = Math.min(1, m.input.throttle + 0.35);
  let gLo = 9, gHi = -9;
  fly(m, 25, null, () => { gLo = Math.min(gLo, m.state.gLoad); gHi = Math.max(gHi, m.state.gLoad); });
  check(`auto-trim ${id}: power up, hands off: 1 g (±0.1) and level (±100 ft) while it speeds up`, gLo > 0.9 && gHi < 1.1 && Math.abs(m.state.pos.y - h0) * FT < 100 && m.state.speed > v0 * 1.05,
    `${gLo.toFixed(2)}-${gHi.toFixed(2)} g, ${((m.state.pos.y - h0) * FT).toFixed(0)} ft, ${(m.state.speed / v0).toFixed(2)}x`);
  const q = mkAuto(V);
  fly(q, 1, (mm) => { mm.input.pitch = 0.35; }); q.input.pitch = 0; fly(q, 8);
  check(`auto-trim ${id}: pull, let go: back to 1 g (±0.12)`, Math.abs(q.state.gLoad - 1) < 0.12 && !q.state.crashed, `${q.state.gLoad.toFixed(2)} g`);
  const s = mkAuto(V);
  let warn = 0;
  s.input.throttle = 0; fly(s, 90, null, () => { warn = Math.max(warn, s.state.stallWarn); });
  check(`auto-trim ${id}: power off, hands off 90 s: sinks without stalling`, !s.state.spinning && Math.abs(s.state.pitch) < 0.5 && s.state.vel.y < 0, `pitch ${(s.state.pitch * DEG).toFixed(0)}° warn ${warn.toFixed(2)}`);
}
for (const id of ['jet', 'lightning', 'ultralight', 'goose', 'clipper', 'ppg']) {
  const sea = id === 'goose' || id === 'clipper';
  const m = createFlightModel({ groundHeight: () => (sea ? -20 : 3), airframe: AIRFRAMES[id], waterLevel: 0 });
  m.reset({ x: 0, y: 5, z: 0, onGround: true, gearDown: !sea, throttle: 0 });
  m.input.throttle = 0.35; fly(m, 5);
  const h = m.state.heading; m.input.rudder = 0.1; fly(m, 2);
  check(`steering ${id}: right rudder turns right on the ground / water`, m.state.heading > h + 0.003, `${((m.state.heading - h) * DEG).toFixed(1)}°`);
}

// ---- the keyboard path (js/controls.js: keyboard joystick, same as the game) ----
{
  const p = new KeyPilot('jet', { x: 0, y: 5, z: 0, yaw: 0, onGround: true, gearDown: true, throttle: 0 }, { groundHeight: flat });
  p.fullPower();
  p.until((q) => q.kt >= 125, 60);
  p.hold('ArrowDown', 0.7);
  p.advance(4);
  check('keys: SHIFT= then a short ↓ hold at 125 kt rotates and climbs', !p.s.onGround && p.fpm > 500 && !p.s.crashed, `${p.fpm.toFixed(0)} fpm ${p.s.crashReason}`);
  p.gear(); p.advance(8);
  check('keys: gear up, hands-off climb continues (take-off trim)', p.fpm > 300 && !p.s.crashed, `${p.fpm.toFixed(0)} fpm`);
  const taps = [];
  for (const h of [0.1, 0.2, 0.33]) {
    const q = new KeyPilot('jet', { x: 0, y: 1000, z: 0, vx: 0, vy: 0, vz: -110, onGround: false, gearDown: false });
    q.hold('ArrowRight', h); q.advance(1);
    taps.push(q.bank);
  }
  check('keys: roll taps are progressive (short tap = few degrees, longer = more)', taps[0] < 5 && taps[1] > taps[0] && taps[2] > 20, taps.map((b) => b.toFixed(0)).join(' / '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
