// Flight model tests: the BAC LIGHTNING F6 — the challenge aircraft. Run with: node test/lightning.test.mjs (also part of npm test).
// Covers what the Lightning adds to the unified 6-DoF model: the real atmosphere (density, speed of sound, equivalent airspeed),
// the transonic drag rise and top speeds, internal fuel with burn rates and flame-out, plus the usual handling numbers.

import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { pathHolder } from './pilot.mjs';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
const KT = 1.94384, FT = 3.28084, FPM = 196.85, DEG = 180 / Math.PI;
const AF = AIRFRAMES.lightning;
const flat = () => 5;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function mk(init, groundHeight = () => -500, airframe = AF) {
  const m = createFlightModel({ groundHeight, airframe });
  m.reset(init);
  return m;
}
const air = (V, alt, extra = {}) => mk({ x: 0, y: alt, z: 0, vx: 0, vy: 0, vz: -V, yaw: 0, onGround: false, gearDown: false, ...extra });
function fly(m, secs, ctl, dt = 1 / 60) {
  for (let i = 0, n = Math.round(secs / dt); i < n; i++) {
    if (ctl && ctl(m, i * dt) === 'done') return i * dt;
    m.step(dt);
    if (m.state.crashed) return -1;
  }
  return secs;
}

console.log('BAC Lightning F6 — flight model tests');

// ---- the atmosphere ----
{
  const m = air(150, 10, { gearDown: false });
  m.step(1 / 60);
  check('atmosphere: sea-level density 1.225 kg/m3, speed of sound 340 m/s', Math.abs(m.state.rho - 1.225) < 0.01 && Math.abs(m.state.speed / m.state.mach - 340.3) < 1.0, `rho ${m.state.rho.toFixed(3)}`);
  const h = air(250, 36089 / FT);
  h.step(1 / 60);
  check('atmosphere: 36,000 ft is 29.7 % density, 295 m/s speed of sound', Math.abs(h.state.rho / 1.225 - 0.297) < 0.01 && Math.abs(h.state.speed / h.state.mach - 295.1) < 1.5, `sigma ${(h.state.rho / 1.225).toFixed(3)} a ${(h.state.speed / h.state.mach).toFixed(1)}`);
  check('atmosphere: equivalent airspeed = TAS x sqrt(sigma)', Math.abs(h.state.eas - h.state.speed * Math.sqrt(h.state.rho / 1.225)) < 0.5, `eas ${h.state.eas.toFixed(1)}`);
  const a = createFlightModel({ groundHeight: () => -500, airframe: AIRFRAMES.jet });
  a.reset({ x: 0, y: 8000, z: 0, vx: 0, vy: 0, vz: -150, yaw: 0, onGround: false, gearDown: false });
  a.step(1 / 60);
  check('atmosphere: the Alpha Jet still flies in sea-level air (unchanged)', Math.abs(a.state.rho - 1.225) < 0.001, `rho ${a.state.rho}`);
}

// ---- top speed: the transonic drag rise ----
{
  const top = (altFt, secs) => {
    const m = air(250, Math.max(altFt, 300) / FT, { fuel: 1e6 });
    m.input.autopilot = true;
    fly(m, secs, (mm) => { mm.input.afterburner = true; mm.input.throttle = 1; });
    return m.state;
  };
  const s0 = top(0, 150);
  check('top speed: sea level in reheat is about Mach 1.1 (not Mach 2)', s0.mach > 1.0 && s0.mach < 1.2 && !s0.crashed, `M${s0.mach.toFixed(2)}`);
  const s36 = top(36000, 250);
  check('top speed: 36,000 ft in reheat is Mach 1.7-2.0', s36.mach > 1.7 && s36.mach < 2.05 && !s36.crashed, `M${s36.mach.toFixed(2)}`);
  check('top speed: the airspeed indicator (EAS) reads far less than true airspeed up there', s36.eas < s36.speed * 0.65, `eas ${(s36.eas * KT).toFixed(0)} tas ${(s36.speed * KT).toFixed(0)} kt`);
}

// ---- fuel ----
{
  const m = air(150, 3000, { fuel: 3600 });
  m.input.autopilot = true;
  fly(m, 30, (mm) => { mm.input.afterburner = true; mm.input.throttle = 1; });
  const burnedAb = 3600 - m.state.fuel;
  check('fuel: full reheat burns about 8.7 kg/s', burnedAb > 8.7 * 30 * 0.8 && burnedAb < 8.7 * 30 * 1.15, `${(burnedAb / 30).toFixed(1)} kg/s`);
  const d = air(150, 3000, { fuel: 3600 });
  d.input.autopilot = true;
  fly(d, 30, (mm) => { mm.input.afterburner = false; mm.input.throttle = 0.3; });
  const burnedDry = 3600 - d.state.fuel;
  check('fuel: part throttle burns a third as much as reheat', burnedDry < burnedAb * 0.4 && burnedDry > 0.2 * 30, `${(burnedDry / 30).toFixed(1)} kg/s`);
  check('fuel: ~4.5 t internal, mid-sortie start ~3.6 t (79 %)', AF.fuel.capacity === 4550 && AF.fuel.start === 3600);
  const e = air(150, 3000, { fuel: 25 }), f = air(150, 3000, { fuel: 1e6 });
  let flamed = false;
  const burn = (mm) => { mm.input.afterburner = true; mm.input.throttle = 1; for (const ev of mm.state.events) if (ev.type === 'flameout') flamed = true; };
  fly(e, 14, burn); fly(f, 14, burn);
  check('fuel: runs dry and the engines flame out (event; with fuel she keeps accelerating, without she does not)', flamed && e.state.fuel <= 0 && e.state.speed < f.state.speed - 20, `fuel ${e.state.fuel.toFixed(1)} v ${e.state.speed.toFixed(0)} vs ${f.state.speed.toFixed(0)} m/s`);
  check('fuel: a gliding flame-out is not an instant crash (still flying after 10 s)', !e.state.crashed);
}

// ---- handling ----
{
  const m = air(500 / KT, 5000 / FT);
  let gmax = 0;
  fly(m, 4, (mm) => { mm.input.pitch = 1; mm.input.throttle = 1; mm.input.afterburner = true; gmax = Math.max(gmax, mm.state.gLoad); if (mm.state.gLoad > 12) return 'done'; });
  check('g: full back stick at 500 kt pulls 6.5-8.3 g (not 12)', gmax > 6.5 && gmax < 8.3, `${gmax.toFixed(1)} g`);
  const slow = air(250 / KT, 5000 / FT);
  let gslow = 0;
  fly(slow, 4, (mm) => { mm.input.pitch = 1; mm.input.throttle = 1; gslow = Math.max(gslow, mm.state.gLoad); });
  check('g: at 250 kt she stalls out of the turn well before 7 g', gslow < 5.5, `${gslow.toFixed(1)} g`);
  const roll = (kt) => { const r = air(kt / KT, 3000 / FT); let p = 0; fly(r, 2, (mm) => { mm.input.roll = 1; mm.input.throttle = 1; p = Math.max(p, Math.abs(mm.state.omega.z) * DEG); }); return p; };
  const r250 = roll(250), r450 = roll(450), r650 = roll(650);
  check('roll: 120-200 deg/s at 250 kt', r250 > 120 && r250 < 200, `${r250.toFixed(0)}`);
  check('roll: never wildly over 300 deg/s at speed (aileron gearing)', r450 < 320 && r650 < 320, `${r450.toFixed(0)} / ${r650.toFixed(0)}`);
}
{
  // static stability and trim
  const m = air(170 / KT, 1500 / FT, { gearDown: true });
  const t = m.solveTrim({ V: 170 / KT, gamma: 0, gearDown: true, flapExt: 1 });
  check('trim: 170 kt gear down needs only ~10 degrees of nose-up', t.alpha * DEG > 7 && t.alpha * DEG < 13, `alpha ${(t.alpha * DEG).toFixed(1)}`);
  const f = air(450 / KT, 5000 / FT);
  const tf = f.solveTrim({ V: 450 / KT, gamma: 0, gearDown: false, flapExt: 0 });
  check('trim: 450 kt level needs a touch of nose-down trim, and little power', tf.alpha * DEG < 0 && tf.throttle < 0.3, `alpha ${(tf.alpha * DEG).toFixed(1)} thr ${tf.throttle.toFixed(2)}`);
  // approach: the Lightning needs real power on the approach (it is a draggy delta)
  const ta = f.solveTrim({ V: 170 / KT, gamma: -3 / DEG, gearDown: true, flapExt: 1 });
  check('approach: 170 kt on a 3 degree glide needs 15-40 % throttle (do not chop it)', ta.throttle > 0.15 && ta.throttle < 0.4, `thr ${ta.throttle.toFixed(2)}`);
}

// ---- take-off and landing ----
{
  const m = mk({ x: 0, y: 5, z: 0, yaw: 0, onGround: true, gearDown: true, throttle: 0 }, flat);
  check('ground: sits on its long main legs (origin 2.1 m up)', m.state.onGround && !m.state.crashed && Math.abs(m.state.vpos.y - 5 - 2.1) < 0.15, `${(m.state.vpos.y - 5).toFixed(2)}`);
  let rot = null, lof = null;
  fly(m, 60, (mm, t) => {
    const s = mm.state, kt = s.speed * KT;
    mm.input.throttle = 1; mm.input.afterburner = true;
    if (s.onGround) mm.input.pitch = kt > 150 ? 0.5 : 0;
    else mm.input.pitch = clamp((8 - s.pitch * DEG) * 0.08 - s.omega.x * 1.5, -0.3, 0.5);
    if (kt > 150 && !rot) rot = { kt, d: -s.pos.z };
    if (!lof && !s.onGround) lof = { kt, d: -s.pos.z, t };
    if (lof && !s.onGround && t - lof.t > 4) mm.input.gearDown = false;
  });
  check('take-off: reheat, rotate at 150 kt, lift off at 165-200 kt', lof && lof.kt > 165 && lof.kt < 200, lof ? `${lof.kt.toFixed(0)} kt` : 'never');
  check('take-off: ground run of 350-900 m', lof && lof.d > 350 && lof.d < 900, lof ? `${lof.d.toFixed(0)} m` : '');
  check('take-off: climbs away gear up without crashing', !m.state.crashed && m.state.pos.y > 200, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  // approach at ~170 kt on a 3 degree glide (trimmed, hands off, power on), round out at 14 m (sink-rate and pitch-rate damped: she is sensitive), cut the power, brake to a stop
  const V = 87, g3 = 3 / DEG;
  const m = mk({ x: 0, y: 5 + 2.1 + 60, z: 0, vx: 0, vy: -V * Math.sin(g3), vz: -V * Math.cos(g3), yaw: 0, onGround: false, gearDown: true }, flat);
  let td = null;
  fly(m, 150, (mm) => {
    const s = mm.state, agl = s.vpos.y - 5 - 2.1;
    if (s.onGround) { const kt = s.speed * KT; mm.input.pitch = kt > 110 ? 0.5 : 0; mm.input.roll = 0; mm.input.rudder = 0; mm.input.throttle = 0; mm.input.afterburner = false; mm.input.brakes = kt < 130; }   // aerodynamic braking: hold the nose up
    else if (agl > 14) { mm.input.pitch = 0; mm.input.roll = 0; }
    else { mm.input.throttle = 0; mm.input.pitch = clamp(0.05 * (-(0.5 + 0.12 * agl) - s.vel.y) - 1.0 * s.omega.x, -0.3, 0.5); }
    if (!td && s.onGround) td = { fpm: s.vel.y * FPM, kt: s.speed * KT };
  });
  check('landing: touches down without crashing', td && !m.state.crashed, m.state.crashReason);
  if (td) check('landing: gentle touchdown (< 700 fpm) at 140-185 kt', td.fpm > -700 && td.kt > 140 && td.kt < 185, `${td.fpm.toFixed(0)} fpm, ${td.kt.toFixed(0)} kt`);
  check('landing: brakes to a stop, LANDED', m.state.speed < 0.5 && m.state.landed, `v=${m.state.speed.toFixed(1)}`);
}
{
  // a hard arrival is fatal, and so is an arrival with the gear up
  const h = mk({ x: 0, y: 5 + 20, z: 0, vx: 0, vy: -16, vz: -90, yaw: 0, onGround: false, gearDown: true, throttle: 0.4 }, flat);
  fly(h, 8);
  check('hard landing: 3,000 fpm into the runway crashes', h.state.crashed && h.state.crashReason === 'hard-landing', h.state.crashReason);
  const g = mk({ x: 0, y: 5 + 8, z: 0, vx: 0, vy: -4, vz: -85, yaw: 0, onGround: false, gearDown: false, throttle: 0.4 }, flat);
  fly(g, 16);
  check('gear-up: belly landing crashes as gear-up', g.state.crashed && g.state.crashReason === 'gear-up', g.state.crashReason);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
