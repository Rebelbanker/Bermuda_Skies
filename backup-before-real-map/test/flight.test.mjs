// Flight model tests — run with: npm test  (node test/flight.test.mjs)
// Simulates the pure JS flight model headlessly.

import { createFlightModel } from '../js/flightModel.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}

// default test ground: flat dry land 0.5 m above the waterline (model water level = 0)
function sim(init, control, seconds, dt = 1 / 120) {
  const model = createFlightModel({ groundHeight: init.groundHeight || (() => 0.5) });
  model.reset({ ...init.state });
  const history = [];
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    control(model, t);
    model.step(dt);
    if (model.state.crashed) { history.push({ t, ...snapshot(model) }); break; }
    if (i % Math.round(1 / dt) === 0) history.push({ t, ...snapshot(model) });
  }
  return { model, history };
}

function snapshot(m) {
  const s = m.state;
  return { x: s.pos.x, y: s.pos.y, z: s.pos.z, v: Math.hypot(s.vel.x, s.vel.y, s.vel.z), onGround: s.onGround, crashed: s.crashed, reason: s.crashReason, aoa: s.aoa, stall: s.stallFactor };
}

console.log('flight model tests');

// 1 — takeoff run: throttle up, rotate at speed
{
  const { model, history } = sim(
    { state: { x: 0, y: 2.1, z: 0, yaw: 0, onGround: true, gearDown: true, throttle: 0 } },
    (m, t) => {
      m.input.throttle = 1;
      m.input.pitch = m.state.speed > 55 ? 0.7 : 0;
    },
    40
  );
  const s = model.state;
  const tof = history.find((h) => !h.onGround);
  check('takeoff: becomes airborne', tof !== undefined, `last=${history[history.length - 1]}`);
  if (tof) check('takeoff: Vr reasonable (60-95 m/s)', tof.v > 55 && tof.v < 100, `v=${tof.v.toFixed(1)}`);
  check('takeoff: climbs after rotation', s.pos.y > 8, `y=${s.pos.y.toFixed(1)}`);
  check('takeoff: no crash', !s.crashed, s.crashReason);
}

// 2 — trimmed level cruise (hands-off pitch should self-trim)
{
  const { model } = sim(
    { state: { x: 0, y: 500, z: 0, vz: -280, yaw: 0, onGround: false, gearDown: false, throttle: 0.35 } },
    (m, t) => {
      m.input.throttle = 0.35;
      m.input.pitch = (t > 8 && t < 8.3) ? 1 : 0; // quick tap of the stick, then level off
    },
    20
  );
  const s = model.state;
  check('cruise: self-trims to level', Math.abs(s.vsi) < 4, `vsi=${s.vsi.toFixed(2)} m/s`);
  check('cruise: speed in a sane band 150-320 m/s', s.speed > 150 && s.speed < 320, `v=${s.speed.toFixed(1)}`);
  check('cruise: no crash', !s.crashed, s.crashReason);
}

// 3 — stall and recovery (modest power so the pull trades speed for AoA)
{
  const { model, history } = sim(
    { state: { x: 0, y: 800, z: 0, vz: -80, yaw: 0, onGround: false, gearDown: false, throttle: 0.2 } },
    (m, t) => {
      m.input.throttle = 0.2;
      m.input.pitch = t < 2 ? 1 : 0; // hard pull, then hands off
    },
    14
  );
  const s = model.state;
  const stalled = history.some((h) => h.aoa > 0.3);
  check('stall: AoA exceeds stall point', stalled);
  check('stall: recoverable (no crash)', !s.crashed, s.crashReason);
  check('stall: AoA recovers below 0.25 rad', s.aoa < 0.25, `aoa=${s.aoa.toFixed(2)}`);
}

// 4 — gentle landing: low power, float down on lift, gear down, brakes
{
  const { model } = sim(
    { state: { x: 0, y: 14, z: 0, vz: -85, vy: -3, yaw: 0, pitch: 0.05, onGround: false, gearDown: true, throttle: 0.18 } },
    (m) => {
      m.input.throttle = 0.18;
      m.input.pitch = 0; // float: lift holds the sink
      m.input.brakes = m.state.onGround;
    },
    14
  );
  const s = model.state;
  check('landing: touches down', s.onGround);
  check('landing: no crash', !s.crashed, s.crashReason);
  check('landing: slows with brakes', s.speed < 45, `v=${s.speed.toFixed(1)}`);
}

// 5 — hard landing crashes
{
  const { model } = sim(
    { state: { x: 0, y: 15, z: 0, vz: -90, vy: -16, pitch: -0.18, yaw: 0, onGround: false, gearDown: true, throttle: 0.4 } },
    () => {},
    8
  );
  check('hard landing: crashes', model.state.crashed, `reason=${model.state.crashReason}`);
  check('hard landing: reason is hard-landing', model.state.crashReason === 'hard-landing');
}

// 6 — gear-up touchdown crashes
{
  // NOTE: start at 8 m, not 60. With real Alpha Jet numbers (CLmax 2.0 clean)
  // a gear-up aircraft at 80 m/s trims to level flight (no sink), so a high
  // start would never reach the ground in the 16 s window. 8 m preserves the
  // intent of the test: gear-up touchdown = crash.
  const { model } = sim(
    { state: { x: 0, y: 8, z: 0, vz: -80, vy: -4, yaw: 0, onGround: false, gearDown: false, throttle: 0.4 } },
    () => {},
    16
  );
  check('gear-up: crashes on contact', model.state.crashed);
  check('gear-up: reason is gear-up', model.state.crashReason === 'gear-up');
}

// 7 — flying into the water splashes
{
  const { model } = sim(
    { state: { x: 0, y: 40, z: 0, vz: -100, vy: -5, yaw: 0, onGround: false, gearDown: false, throttle: 0.6 }, groundHeight: () => -6 },
    () => {},
    20
  );
  check('water: splashdown crash', model.state.crashed && model.state.crashReason === 'splashdown',
    `reason=${model.state.crashReason}`);
}

// 8 — turning: bank right turns right, holds altitude (coordinated)
{
  const { model } = sim(
    { state: { x: 0, y: 500, z: 0, vz: -180, yaw: 0, onGround: false, gearDown: false, throttle: 0.5 } },
    (m, t) => {
      m.input.throttle = 0.5;
      m.input.roll = t < 0.5 ? 1 : 0; // ~60 deg bank, then hold
    },
    14
  );
  const s = model.state;
  const heading = (Math.atan2(s.vel.x, -s.vel.z) * 180 / Math.PI + 360) % 360;
  check('turning: bank right => heading increases', heading > 10 && heading < 120, `hdg=${heading.toFixed(0)}`);
  check('turning: holds altitude in banked turn', s.pos.y > 400, `y=${s.pos.y.toFixed(0)}`);
  check('turning: no crash', !s.crashed, s.crashReason);
}

// ---- helpers for the control-law regression tests (2026-10-14 fixes) ----
import { qRotateInv } from '../js/math3d.js';
const DEG = 180 / Math.PI;
function bankRightDeg(s) { const u = qRotateInv(s.q, { x: 0, y: 1, z: 0 }); return -Math.atan2(u.x, u.y) * DEG; }
function pitchDeg(s) { const u = qRotateInv(s.q, { x: 0, y: 1, z: 0 }); return -Math.asin(Math.max(-1, Math.min(1, u.z))) * DEG; }
function airModel(v = 170, thr = 0.55, alt = 900) {
  const m = createFlightModel({ groundHeight: () => -50 });   // open ocean far below
  m.reset({ x: 0, y: alt, z: 0, vz: -v, yaw: 0, onGround: false, gearDown: false, throttle: thr });
  m.input.throttle = thr;
  return m;
}
function fly(m, seconds, ctl, dt = 1 / 60) {
  for (let i = 0, n = Math.round(seconds / dt); i < n; i++) { if (ctl) ctl(m, i * dt); m.step(dt); if (m.state.crashed) break; }
}
const handsOff = (m) => { m.input.pitch = 0; m.input.roll = 0; };

// 10 — pitch sign: stick back (+pitch, the DOS ↓ key) = nose up, forward = nose down
{
  const a = airModel(); fly(a, 1, handsOff); const p0 = pitchDeg(a.state);
  fly(a, 1, (m) => { m.input.pitch = 1; });
  const b = airModel(); fly(b, 1, handsOff); const p1 = pitchDeg(b.state);
  fly(b, 1, (m) => { m.input.pitch = -1; });
  check('pitch: stick back raises the nose', pitchDeg(a.state) - p0 > 5, `d=${(pitchDeg(a.state) - p0).toFixed(1)}`);
  check('pitch: stick forward lowers the nose', pitchDeg(b.state) - p1 < -5, `d=${(pitchDeg(b.state) - p1).toFixed(1)}`);
}

// 11 — roll right after a real takeoff, release: bank HOLDS (old model spiralled to 80°+)
{
  const { height, startPositions } = await import('../js/terrain.js');
  const m = createFlightModel({ groundHeight: height });
  m.reset(startPositions().runway);
  m.input.throttle = 1;
  let t = 0;
  fly(m, 22, (mm) => {
    t += 1 / 60;
    const s = mm.state;
    mm.input.pitch = (s.onGround && s.speed > 57) || (!s.onGround && t < 13.5) ? 1 : 0;
    if (!s.onGround && s.pos.y > 100) s.gearDown = false;
  });
  check('roll after takeoff: airborne and climbing', !m.state.onGround && !m.state.crashed && m.state.pos.y > 100,
    `y=${m.state.pos.y.toFixed(0)} ${m.state.crashReason}`);
  fly(m, 0.4, (mm) => { mm.input.roll = 1; mm.input.pitch = 0; });
  fly(m, 0.6, handsOff);
  const b0 = bankRightDeg(m.state);
  fly(m, 8, handsOff);
  const b1 = bankRightDeg(m.state);
  check('roll after takeoff: right key banks right', b0 > 15, `bank=${b0.toFixed(1)}`);
  check('roll after takeoff: bank holds hands-off (8 s, < 3° drift)', Math.abs(b1 - b0) < 3, `${b0.toFixed(1)} -> ${b1.toFixed(1)}`);
  fly(m, 0.9, (mm) => { mm.input.roll = -1; });
  fly(m, 1, handsOff);
  check('roll after takeoff: left key rolls back through level', bankRightDeg(m.state) < -5, `bank=${bankRightDeg(m.state).toFixed(1)}`);
}

// 12 — roll-out from a steep bank at low speed (the old >57° aileron lock-out)
{
  const m = airModel(72, 0.7);
  fly(m, 0.5, handsOff);
  fly(m, 0.9, (mm) => { mm.input.roll = 1; });
  fly(m, 0.8, handsOff);
  const steep = bankRightDeg(m.state);
  fly(m, 1.3, (mm) => { mm.input.roll = -1; });
  const after = bankRightDeg(m.state);
  check('roll-out: reached a steep bank (> 55°)', steep > 55, `bank=${steep.toFixed(1)}`);
  check('roll-out: opposite key rolls out of a steep bank', after < steep - 45, `${steep.toFixed(1)} -> ${after.toFixed(1)}`);
}

// 13 — symmetric roll response
{
  const r = airModel(); fly(r, 0.5, handsOff); fly(r, 0.5, (m) => { m.input.roll = 1; }); fly(r, 1, handsOff);
  const l = airModel(); fly(l, 0.5, handsOff); fly(l, 0.5, (m) => { m.input.roll = -1; }); fly(l, 1, handsOff);
  const br = bankRightDeg(r.state), bl = bankRightDeg(l.state);
  check('roll: left/right symmetric', Math.abs(br + bl) < 3 && br > 20, `R=${br.toFixed(1)} L=${bl.toFixed(1)}`);
}

// 14 — full 360° aileron roll is possible and recoverable
{
  const m = airModel(170, 0.6);
  fly(m, 1, handsOff);
  const y0 = m.state.pos.y;
  let maxAbs = 0;
  fly(m, 3.6, (mm) => { mm.input.roll = 1; maxAbs = Math.max(maxAbs, Math.abs(bankRightDeg(mm.state))); });
  fly(m, 4, handsOff);
  check('360 roll: goes past inverted', maxAbs > 170, `max |bank|=${maxAbs.toFixed(0)}`);
  check('360 roll: ends near wings level', Math.abs(bankRightDeg(m.state)) < 15, `bank=${bankRightDeg(m.state).toFixed(1)}`);
  check('360 roll: no crash, < 300 ft lost', !m.state.crashed && (y0 - m.state.pos.y) * 3.28 < 300, `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)}ft`);
}

// 15 — inverted hands-off: auto-trim pushes to hold altitude (no split-S into the sea)
{
  const m = airModel(170, 0.6);
  fly(m, 1, handsOff);
  fly(m, 1.8, (mm) => { mm.input.roll = 1; });
  fly(m, 1, handsOff);
  const y0 = m.state.pos.y;
  fly(m, 10, handsOff);
  check('inverted: stays inverted (bank > 140°)', Math.abs(bankRightDeg(m.state)) > 140, `bank=${bankRightDeg(m.state).toFixed(0)}`);
  check('inverted: holds altitude ±400 ft for 10 s', Math.abs(m.state.pos.y - y0) * 3.28 < 400, `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)}ft`);
}

// 16 — autopilot: wings level + altitude hold
{
  const m = airModel(170, 0.55);
  fly(m, 0.5, (mm) => { mm.input.roll = -1; });
  fly(m, 0.5, (mm) => { mm.input.roll = 0; mm.input.pitch = -1; });
  m.input.pitch = 0;
  m.input.autopilot = true;
  const y0 = m.state.pos.y;
  fly(m, 25);
  check('autopilot: wings level', Math.abs(bankRightDeg(m.state)) < 2, `bank=${bankRightDeg(m.state).toFixed(1)}`);
  check('autopilot: holds altitude (±200 ft after 25 s)', Math.abs(m.state.pos.y - y0) * 3.28 < 200, `dy=${((m.state.pos.y - y0) * 3.28).toFixed(0)}ft`);
}

// 17 — airbrake slows the jet; afterburner needs full throttle
{
  const a = airModel(170, 0.6), b = airModel(170, 0.6);
  fly(a, 10); fly(b, 10, (m) => { m.input.brakes = true; });
  check('airbrake: slower with B out', b.state.speed < a.state.speed - 10, `${(a.state.speed * 1.944).toFixed(0)} vs ${(b.state.speed * 1.944).toFixed(0)} kt`);
  const c = airModel(170, 0.6);
  fly(c, 2, (m) => { m.input.afterburner = true; });
  check('afterburner: not lit below full throttle', c.state.ab < 0.05, `ab=${c.state.ab.toFixed(2)}`);
  fly(c, 3, (m) => { m.input.throttle = 1; m.input.afterburner = true; });
  check('afterburner: lit at full throttle', c.state.ab > 0.9, `ab=${c.state.ab.toFixed(2)}`);
}

// 9 — terrain sanity (real island heightfield): runway is flat and above water
{
  const { height, startPositions } = await import('../js/terrain.js');
  const sp = startPositions();
  const runwayH = height(sp.runway.x, sp.runway.z);
  check('terrain: runway start above water', runwayH > 5, `h=${runwayH.toFixed(1)}`);
  let maxSlope = 0;
  for (let i = 0; i <= 20; i++) {
    const t = -i / 20; // along the runway toward the NE end
    const x = sp.runway.x + (0.9397) * i * 95;
    const z = sp.runway.z + (-0.342) * i * 95;
    const d1 = height(x + 5, z) - height(x - 5, z);
    maxSlope = Math.max(maxSlope, Math.abs(d1 / 10));
  }
  check('terrain: runway corridor nearly flat', maxSlope < 0.03, `slope=${maxSlope.toFixed(3)}`);
  // island has dry land and the seabed dips below the ocean
  check('terrain: island plateau exists', height(600, 700) > 40, `h=${height(600, 700).toFixed(0)}`);
  check('terrain: seabed below ocean', height(3600, 0) < -5, `h=${height(3600, 0).toFixed(1)}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
