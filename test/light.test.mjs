// Light-aircraft flight model tests (ultralight + powered paraglider) — run with: npm test
// Simulates js/lightModel.js headlessly, like flight.test.mjs does for the jet.

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createLightModel, ULTRALIGHT, PPG, attitudeQuat } from '../js/lightModel.js';
import { qRotate, qRotateInv } from '../js/math3d.js';
import { loadWorldNode, CLS } from '../js/world.js';

const dataDir = fileURLToPath(new URL('../data/', import.meta.url));
const haveWorld = fs.existsSync(dataDir + 'bermuda.json');

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
const KT = 1.94384, FPM = 196.85, DEG = 180 / Math.PI;
const flat = () => 0.6;               // dry land just above the waterline
const sea = () => -20;

function mk(profile, init, groundHeight = flat) {
  const m = createLightModel({ groundHeight, profile });
  m.reset(init);
  return m;
}
function air(profile, { alt = 400, thr = 0.5, v = profile.vTrim, gh = sea } = {}) {
  const m = mk(profile, { x: 0, y: alt, z: 0, vz: -v, yaw: 0, onGround: false, throttle: thr }, gh);
  m.input.throttle = thr;
  return m;
}
function ground(profile) {
  return mk(profile, { x: 0, y: 0.6 + profile.gearH, z: 0, yaw: 0, onGround: true, throttle: 0 });
}
function fly(m, seconds, ctl, dt = 1 / 60, each) {
  for (let i = 0, n = Math.round(seconds / dt); i < n; i++) {
    if (ctl) ctl(m, i * dt);
    m.step(dt);
    if (each) each(m, i * dt);
    if (m.state.crashed) break;
  }
}
const bankDeg = (s) => { const u = qRotateInv(s.q, { x: 0, y: 1, z: 0 }); return -Math.atan2(u.x, u.y) * DEG; };
const pitchDeg = (s) => { const u = qRotateInv(s.q, { x: 0, y: 1, z: 0 }); return -Math.asin(Math.max(-1, Math.min(1, u.z))) * DEG; };
const hdgDeg = (s) => ((Math.atan2(s.vel.x, -s.vel.z) * DEG) + 360) % 360;

console.log('light aircraft tests');

// ---- attitude construction ----
{
  const q = attitudeQuat(Math.PI / 2, 0, 0, 0);               // heading east, level
  const f = qRotate(q, { x: 0, y: 0, z: -1 });
  check('attitude: heading 090 points the nose east (+x)', f.x > 0.999, JSON.stringify(f));
  const qb = attitudeQuat(0, 0, 0.5, 0);                       // right bank
  const r = qRotate(qb, { x: 1, y: 0, z: 0 });
  check('attitude: right bank lowers the right wing', r.y < -0.4, `r.y=${r.y.toFixed(2)}`);
  const qa = attitudeQuat(0, 0, 0, 0.1);                       // angle of attack
  check('attitude: alpha raises the nose above the flight path', Math.abs(pitchDeg({ q: qa }) - 5.73) < 0.1, `p=${pitchDeg({ q: qa }).toFixed(2)}`);
}

// =============================================== ULTRALIGHT
const UL = ULTRALIGHT;
{
  const m = ground(UL);
  let lof = null;
  fly(m, 40, (mm, t) => {
    mm.input.throttle = 1;
    mm.input.pitch = mm.state.onGround && mm.state.speed > 16 ? 1 : 0;
    if (!lof && !mm.state.onGround) lof = { v: mm.state.speed, d: -mm.state.pos.z };
  });
  check('ultralight takeoff: lifts off', !!lof);
  if (lof) {
    check('ultralight takeoff: lift-off at 30-42 kt', lof.v * KT > 30 && lof.v * KT < 42, `${(lof.v * KT).toFixed(1)} kt`);
    check('ultralight takeoff: ground run < 150 m', lof.d < 150, `${lof.d.toFixed(0)} m`);
  }
  check('ultralight takeoff: climbing away, no crash', !m.state.crashed && m.state.pos.y > 40, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
}
{
  const out = {};
  for (const thr of [0, 0.6, 1]) {
    const m = air(UL, { thr });
    fly(m, 30, (mm) => { mm.input.throttle = thr; });
    out[thr] = m.state;
  }
  const trimKt = out[0.6].speed * KT;
  check('ultralight trim: hands-off speed 40-48 kt', trimKt > 40 && trimKt < 48, `${trimKt.toFixed(1)} kt`);
  check('ultralight trim: ~60% power holds level (±250 fpm)', Math.abs(out[0.6].vsi * FPM) < 250, `${(out[0.6].vsi * FPM).toFixed(0)} fpm`);
  check('ultralight climb: full power climbs 450-1000 fpm', out[1].vsi * FPM > 450 && out[1].vsi * FPM < 1000, `${(out[1].vsi * FPM).toFixed(0)} fpm`);
  const glide = out[0].speed / -out[0].vsi;
  check('ultralight glide: idle glide ratio 5-8 : 1', glide > 5 && glide < 8, `${glide.toFixed(1)} : 1`);
}
{
  const a = air(UL), b = air(UL);
  fly(a, 15, (m) => { m.input.pitch = 1; });
  fly(b, 15, (m) => { m.input.pitch = -1; });
  check('ultralight stick: back slows it down (stick = speed)', a.state.speed * KT < 37, `${(a.state.speed * KT).toFixed(1)} kt`);
  check('ultralight stick: forward speeds it up', b.state.speed * KT > 52, `${(b.state.speed * KT).toFixed(1)} kt`);
  const c = air(UL); fly(c, 1); const p0 = pitchDeg(c.state);
  fly(c, 0.8, (m) => { m.input.pitch = 1; });
  check('ultralight stick: back (DOS ↓) raises the nose', pitchDeg(c.state) - p0 > 3, `d=${(pitchDeg(c.state) - p0).toFixed(1)}`);
}
{
  const m = air(UL, { thr: 0.65 });
  fly(m, 1);
  const y0 = m.state.pos.y, h0 = hdgDeg(m.state);
  fly(m, 0.5, (mm) => { mm.input.roll = 1; });
  fly(m, 1, (mm) => { mm.input.roll = 0; });
  const b0 = bankDeg(m.state);
  fly(m, 8);
  const b1 = bankDeg(m.state);
  check('ultralight roll: → banks right', b0 > 12, `${b0.toFixed(1)}°`);
  check('ultralight roll: bank holds hands-off (8 s, < 3°)', Math.abs(b1 - b0) < 3, `${b0.toFixed(1)} -> ${b1.toFixed(1)}`);
  check('ultralight roll: turns right', ((hdgDeg(m.state) - h0 + 360) % 360) > 20 && ((hdgDeg(m.state) - h0 + 360) % 360) < 180, `hdg ${h0.toFixed(0)} -> ${hdgDeg(m.state).toFixed(0)}`);
  check('ultralight roll: turn holds altitude (±60 ft)', Math.abs(m.state.pos.y - y0) * 3.28 < 60, `${((m.state.pos.y - y0) * 3.28).toFixed(0)} ft`);
  fly(m, 1.2, (mm) => { mm.input.roll = -1; });
  fly(m, 1, (mm) => { mm.input.roll = 0; });
  check('ultralight roll: ← rolls back through level', bankDeg(m.state) < -3, `${bankDeg(m.state).toFixed(1)}°`);
}
{
  // low power, steep bank, stick held back -> stalls, then recovers by itself
  const m = air(UL, { thr: 0.2, alt: 500 });
  let minSF = 1;
  fly(m, 12, (mm, t) => { mm.input.roll = t < 1.3 ? 1 : 0; mm.input.pitch = t > 2 && t < 10 ? 1 : 0; }, 1 / 60, (mm) => { minSF = Math.min(minSF, mm.state.stallFactor); });
  check('ultralight stall: a loaded turn at low speed stalls', minSF < 0.8, `min stallFactor ${minSF.toFixed(2)}`);
  fly(m, 6, (mm) => { mm.input.pitch = 0; });
  check('ultralight stall: recovers hands-off', m.state.stallFactor > 0.95 && !m.state.crashed, `sf=${m.state.stallFactor.toFixed(2)}`);
}
{
  // approach with a little power, flare just above the ground, brake to a stop
  const m = air(UL, { alt: 40, thr: 0.3, gh: flat });
  let td = null;
  fly(m, 70, (mm) => {
    const s = mm.state;
    mm.input.throttle = s.onGround ? 0 : 0.3;
    mm.input.pitch = !s.onGround && s.pos.y - 0.6 - UL.gearH < 5 ? 1 : 0;
    mm.input.brakes = s.onGround;
  }, 1 / 60, (mm) => { for (const e of mm.state.events) if (e.type === 'touchdown' && !td) td = { vy: e.vy, v: mm.state.speed }; });
  check('ultralight landing: touches down, no crash', !!td && !m.state.crashed, m.state.crashReason);
  if (td) {
    check('ultralight landing: gentle (< 400 fpm)', td.vy * FPM > -400, `${(td.vy * FPM).toFixed(0)} fpm`);
    check('ultralight landing: touchdown 28-42 kt', td.v * KT > 28 && td.v * KT < 42, `${(td.v * KT).toFixed(1)} kt`);
  }
  check('ultralight landing: brakes to a stop, LANDED shown', m.state.speed < 0.5 && m.state.landed, `v=${m.state.speed.toFixed(1)} landed=${m.state.landed}`);
}
{
  const m = mk(UL, { x: 0, y: 30, z: 0, vz: -25, vy: -9, yaw: 0, onGround: false, throttle: 0 });
  fly(m, 10, (mm) => { mm.input.pitch = -1; });
  check('ultralight: diving into the ground is a hard landing', m.state.crashed && m.state.crashReason === 'hard-landing', m.state.crashReason);
  const w = air(UL, { alt: 30, thr: 0 });
  fly(w, 30);
  check('ultralight: gliding into the sea is a splashdown', w.state.crashed && w.state.crashReason === 'splashdown', w.state.crashReason);
}
{
  const m = air(UL, { thr: 0.9 });
  fly(m, 3, (mm, t) => { mm.input.roll = t < 0.8 ? 1 : 0; mm.input.throttle = 0.9; });
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 30);
  check('ultralight autopilot: wings level', Math.abs(bankDeg(m.state)) < 2, `${bankDeg(m.state).toFixed(1)}°`);
  check('ultralight autopilot: altitude ±40 ft, speed near trim', Math.abs(m.state.pos.y - y0) * 3.28 < 40 && Math.abs(m.state.speed - UL.vTrim) < 1.5,
    `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)} ft v=${(m.state.speed * KT).toFixed(1)} kt`);
  check('ultralight autopilot: the autothrottle settles part power', m.state.throttle > 0.35 && m.state.throttle < 0.85, `thr=${m.state.throttle.toFixed(2)}`);
}

// =============================================== POWERED PARAGLIDER
const P = PPG;
{
  const m = ground(P);
  let lof = null;
  fly(m, 30, (mm, t) => {
    mm.input.throttle = 1;
    mm.input.pitch = mm.state.onGround && mm.state.speed > 6.5 ? 0.6 : 0;
    if (!lof && !mm.state.onGround) lof = { v: mm.state.speed, d: -mm.state.pos.z };
  });
  check('paraglider launch: the wing lifts the pilot off', !!lof);
  if (lof) {
    check('paraglider launch: lift-off at 14-22 kt', lof.v * KT > 14 && lof.v * KT < 22, `${(lof.v * KT).toFixed(1)} kt`);
    check('paraglider launch: foot-launch run < 40 m', lof.d < 40, `${lof.d.toFixed(0)} m`);
  }
  check('paraglider launch: climbs out, no crash', !m.state.crashed && m.state.pos.y > 40, `y=${m.state.pos.y.toFixed(0)}`);
}
{
  const out = {};
  for (const thr of [0, 0.3, 1]) {
    const m = air(P, { thr });
    fly(m, 30, (mm) => { mm.input.throttle = thr; });
    out[thr] = m.state;
  }
  const trimKt = out[0.3].speed * KT;
  check('paraglider trim: hands-off 20-25 kt', trimKt > 20 && trimKt < 25, `${trimKt.toFixed(1)} kt`);
  check('paraglider trim: ~30% power holds level (±150 fpm)', Math.abs(out[0.3].vsi * FPM) < 150, `${(out[0.3].vsi * FPM).toFixed(0)} fpm`);
  check('paraglider climb: full power 450-900 fpm', out[1].vsi * FPM > 450 && out[1].vsi * FPM < 900, `${(out[1].vsi * FPM).toFixed(0)} fpm`);
  const glide = out[0].speed / -out[0].vsi;
  check('paraglider glide: idle glide ratio 7-9.5 : 1', glide > 7 && glide < 9.5, `${glide.toFixed(1)} : 1`);
}
{
  const a = air(P, { thr: 0.3 }), b = air(P, { thr: 0.3 });
  fly(a, 15, (m) => { m.input.pitch = 1; });
  fly(b, 15, (m) => { m.input.pitch = -1; });
  check('paraglider: brakes (↓) slow it to 15-19 kt', a.state.speed * KT > 15 && a.state.speed * KT < 19, `${(a.state.speed * KT).toFixed(1)} kt`);
  check('paraglider: speed bar (↑) 28-36 kt', b.state.speed * KT > 28 && b.state.speed * KT < 36, `${(b.state.speed * KT).toFixed(1)} kt`);
}
{
  const m = air(P, { thr: 0.45 });
  fly(m, 1);
  let turned = 0, last = hdgDeg(m.state), tFull = null;
  fly(m, 25, (mm) => { mm.input.roll = 1; }, 1 / 60, (mm, t) => {
    const h = hdgDeg(mm.state); turned += ((h - last + 540) % 360) - 180; last = h;
    if (tFull === null && turned >= 360) tFull = t;
  });
  const held = bankDeg(m.state);
  check('paraglider turn: holding → gives a 25-40° bank', held > 25 && held < 40, `${held.toFixed(1)}°`);
  check('paraglider turn: a 360 in under 20 s', tFull !== null && tFull < 20, `t=${tFull}`);
  fly(m, 4, (mm) => { mm.input.roll = 0; });
  check('paraglider turn: release and the wing levels itself (< 4°)', Math.abs(bankDeg(m.state)) < 4, `${bankDeg(m.state).toFixed(1)}°`);
  check('paraglider turn: no crash', !m.state.crashed);
}
{
  const m = air(P, { alt: 40, thr: 0, gh: flat });
  let td = null;
  fly(m, 60, (mm) => {
    const s = mm.state;
    mm.input.throttle = 0;
    mm.input.pitch = !s.onGround && s.pos.y - 0.6 - P.gearH < 3 ? 1 : 0;
  }, 1 / 60, (mm) => { for (const e of mm.state.events) if (e.type === 'touchdown' && !td) td = { vy: e.vy, v: mm.state.speed }; });
  check('paraglider landing: glide in + flare, no crash', !!td && !m.state.crashed, m.state.crashReason);
  if (td) check('paraglider landing: soft feet-first touchdown (< 300 fpm)', td.vy * FPM > -300, `${(td.vy * FPM).toFixed(0)} fpm`);
  check('paraglider landing: comes to a stop, LANDED', m.state.speed < 0.5 && m.state.landed);
  const h = mk(P, { x: 0, y: 25, z: 0, vz: -12, vy: -7, yaw: 0, onGround: false, throttle: 0 });
  fly(h, 10, (mm) => { mm.input.pitch = -1; });
  check('paraglider: slamming in at 1,400 fpm is a hard landing', h.state.crashed && h.state.crashReason === 'hard-landing', h.state.crashReason);
}
{
  const m = air(P, { thr: 0.7 });
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 30);
  check('paraglider cruise hold: altitude ±40 ft, wing level', Math.abs(m.state.pos.y - y0) * 3.28 < 40 && Math.abs(bankDeg(m.state)) < 2,
    `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)} ft`);
}

// =============================================== real Bermuda (needs data/ from `npm run bake`)
if (!haveWorld) {
  console.log('  --  real-map light-aircraft tests skipped (run "npm run bake" first)');
} else {
  const world = await loadWorldNode(dataDir);
  const T = await import('../js/terrain.js');
  T.setWorld(world);
  const { AIRCRAFT } = await import('../js/aircraft.js');
  const b = world.computeBeachStart();
  check('map: found a beach launch site', !!b && world.classAt(b.x, b.z) === CLS.BEACH, JSON.stringify(b));
  if (b) check('map: launch run of >= 45 m of clear, flat sand', b.clear >= 45, `clear=${b.clear}`);
  const st = AIRCRAFT.ppg.starts();
  check('map: paraglider stands on the rendered beach', Math.abs(st.ground.y - (T.meshHeight(st.ground.x, st.ground.z) + P.gearH)) < 0.01);

  // real launch from the beach start: full power, a touch of brake, climb out along the shore
  {
    const m = AIRCRAFT.ppg.makeModel();
    m.reset(st.ground);
    let lof = null;
    fly(m, 60, (mm) => {
      mm.input.throttle = 1;
      mm.input.pitch = mm.state.onGround && mm.state.speed > 6.5 ? 0.6 : 0;
      if (!lof && !mm.state.onGround) lof = Math.hypot(mm.state.pos.x - st.ground.x, mm.state.pos.z - st.ground.z);
    });
    check('map: beach launch lifts off before the sand runs out', lof !== null && lof < b.clear, `run ${lof && lof.toFixed(0)} m of ${b.clear}`);
    check('map: beach launch climbs out safely (60 s)', !m.state.crashed && m.state.pos.y > 100, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
  }
  // ultralight from TXKF runway 12
  {
    const u = AIRCRAFT.ultralight;
    const s0 = u.starts().ground;
    check('map: ultralight sits on its wheels on runway 12', Math.abs(s0.y - (T.meshHeight(s0.x, s0.z) + UL.gearH)) < 0.01);
    const m = u.makeModel();
    m.reset(s0);
    fly(m, 40, (mm) => { mm.input.throttle = 1; mm.input.pitch = mm.state.onGround && mm.state.speed > 16 ? 1 : 0; });
    check('map: ultralight takes off from runway 12 and climbs', !m.state.crashed && m.state.pos.y > 30, `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
  }
  // air starts: over water just off the island, heading for it
  for (const id of ['ultralight', 'ppg']) {
    const a = AIRCRAFT[id].starts().air;
    let landAhead = false;
    const hd = -a.yaw;
    for (let d = 100; d <= 2500; d += 100) if (world.classAt(a.x + Math.sin(hd) * d, a.z - Math.cos(hd) * d) !== CLS.SEA) { landAhead = true; break; }
    check(`map: ${id} air start has the island within 2.5 km ahead`, landAhead);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
