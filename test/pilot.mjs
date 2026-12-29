// Scripted test pilot for the 6-DoF flight model: flies aerobatic manoeuvres headlessly through the same
// stick / rudder / throttle inputs a player has (never touching the aircraft's state directly), and reports
// what happened. Used by test/aerobatics.test.mjs; also handy for tuning:
//   node test/pilot.mjs jet loop
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { qRotate } from '../js/math3d.js';

export const D = 180 / Math.PI, KT = 1.94384, FPM = 196.85, FT = 3.28084;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export function mkModel(id, init, groundHeight = () => -200) {
  const m = createFlightModel({ groundHeight, airframe: AIRFRAMES[id] });
  m.reset(init);
  m.t = 0;
  return m;
}
// trimmed level flight heading north
export function airStart(id, V, alt = 1500, extra = {}) {
  return mkModel(id, { x: 0, y: alt, z: 0, vx: 0, vy: 0, vz: -V, yaw: 0, onGround: false, gearDown: false, ...extra });
}

// body axes in world
export function axes(s) {
  return { f: qRotate(s.q, { x: 0, y: 0, z: -1 }), u: qRotate(s.q, { x: 0, y: 1, z: 0 }), r: qRotate(s.q, { x: 1, y: 0, z: 0 }) };
}

// fly `secs` with a controller ctl(m, t, s) that sets m.input.*; `each` sees every frame
export function fly(m, secs, ctl, each, dt = 1 / 60) {
  const n = Math.round(secs / dt);
  for (let i = 0; i < n; i++) {
    if (ctl && ctl(m, m.t, m.state) === 'done') return true;
    m.step(dt); m.t += dt;
    if (each) each(m, m.t, m.state);
    if (m.state.crashed) return false;
  }
  return false;
}

// Roll so that the right wing points along the world vector n (projected into the plane perpendicular to the
// nose). Works in any attitude: upright, vertical or inverted. Returns aileron command (+ = right).
export function rollErr(s, n) {
  const { r, u } = axes(s);
  const nr = n.x * r.x + n.y * r.y + n.z * r.z, nu = n.x * u.x + n.y * u.y + n.z * u.z;
  return Math.atan2(-nu, nr);                      // + = need to roll right
}
export function rollTo(s, n, k = 2.0, kd = 0.3) {
  const p = -s.omega.z;                            // roll rate, + = right
  return clamp(k * rollErr(s, n) - kd * p, -1, 1);
}
// right-wing vector of the current attitude, flattened (the normal of a vertical manoeuvre plane)
export function planeNormal(s) {
  const { r } = axes(s);
  const l = Math.hypot(r.x, r.z) || 1;
  return { x: r.x / l, y: 0, z: r.z / l };
}
const neg = (n) => ({ x: -n.x, y: -n.y, z: -n.z });

// PI controller: track load factor nCmd, but never pull past aoaMax (a pilot easing off at the buffet)
export function gTracker(m, { kp = 0.10, ki = 0.35, kq = 0.12, aoaMax } = {}) {
  let i = null;
  const aMax = aoaMax ?? m.AF.pilotAoA ?? 0.22;
  return (nCmd) => {
    const s = m.state;
    if (i === null) i = m.input.pitch;
    const err = Math.min(nCmd - s.gLoad, (aMax - s.aoa) * 18);
    i = clamp(i + err * ki / 60, -0.6, 1);
    return clamp(kp * err + i - kq * s.omega.x, -1, 1);
  };
}
// flight-path holder: wings to `bank`, flight path to gammaCmd, via a g command (AoA-limited like a pilot would);
// while more than ~70° off upright it rolls first and only then pulls
export function pathHolder(m, { nMax, aoaMax } = {}) {
  const g = gTracker(m, { aoaMax });
  return (gammaCmd = 0, bank = 0) => {
    const s = m.state;
    const V = Math.max(s.speed, 10);
    const top = nMax ?? m.AF.pilotLoopG ?? 4;
    const be = wrap(bank - s.bank);
    m.input.roll = clamp(be * 2 - (-s.omega.z) * 0.35, -1, 1);
    let nCmd = Math.cos(s.gamma) / Math.max(Math.cos(s.bank), 0.5) + clamp((gammaCmd - s.gamma) * V * 0.5 / 9.81, -1.2, top);
    if (Math.abs(s.bank) > 1.2) nCmd = clamp(nCmd, -0.5, 0.8);
    m.input.pitch = g(clamp(nCmd, -1, top));
  };
}

// --------------------------------------------------------------------------------------------
// manoeuvres. Each returns a result object: { ok, ...metrics }
// --------------------------------------------------------------------------------------------
const STATS = () => ({ maxG: -9, minG: 9, minKt: 9999, maxKt: 0, maxAoA: -9, minAlt: 1e9, maxAlt: -1e9, stalled: false, spun: false });
function track(st, s) {
  st.maxG = Math.max(st.maxG, s.gLoad); st.minG = Math.min(st.minG, s.gLoad);
  st.minKt = Math.min(st.minKt, s.speed * KT); st.maxKt = Math.max(st.maxKt, s.speed * KT);
  st.maxAoA = Math.max(st.maxAoA, s.aoa * D);
  st.minAlt = Math.min(st.minAlt, s.pos.y * FT); st.maxAlt = Math.max(st.maxAlt, s.pos.y * FT);
  if (s.stallFactor < 0.5) st.stalled = true;
  if (s.spinning) st.spun = true;
  st.maxCollapse = Math.max(st.maxCollapse || 0, s.collapse || 0);
}

// accelerate (diving a little if need be) to an entry speed, wings level
export function getSpeed(m, kt, thr = 1) {
  const s = m.state, hp = pathHolder(m);
  return fly(m, 150, (mm) => {
    mm.input.throttle = thr;
    if (s.speed * KT >= kt) return 'done';
    hp(mm.AF.kind === 'jet' ? (s.speed * KT < kt - 40 ? -0.05 : 0) : -0.2);
  });
}
const hdgDelta = (a, b) => ((a - b) * D + 540) % 360 - 180;

// level off from whatever the nose is doing (wings level first if inverted-ish)
function recoverLevel(m, st, thr, secs = 15) {
  const s = m.state, hp = pathHolder(m);
  return fly(m, secs, (mm) => {
    mm.input.throttle = thr;
    mm.input.rudder = 0;
    hp(0);
    if (Math.abs(s.gamma) < 0.04 && Math.abs(s.bank) < 0.08 && Math.abs(s.omega.x) < 0.05) return 'done';
  }, (mm, t, ss) => track(st, ss));
}

// pull through `turnRad` of nose angle in the vertical plane whose normal is n (the right wing)
function pullThrough(m, st, { n, turnRad, nCmd, thr, aoaMax, secs = 60 }) {
  const s = m.state, g = gTracker(m, { aoaMax });
  // the loop direction in the plane: forward at entry
  let ang = 0, last = null;
  const f0 = axes(s).f, u0 = axes(s).u;
  return fly(m, secs, (mm) => {
    mm.input.throttle = thr;
    const { f } = axes(s);
    const a = Math.atan2(f.x * u0.x + f.y * u0.y + f.z * u0.z, f.x * f0.x + f.y * f0.y + f.z * f0.z);
    if (last !== null) ang += wrap(a - last);
    last = a;
    if (ang > turnRad) return 'done';
    mm.input.pitch = g(nCmd);
    mm.input.roll = rollTo(s, n);
    mm.input.rudder = 0;
  }, (mm, t, ss) => track(st, ss));
}

// inside loop
export function loop(m, { entryKt, n, thr = 1, aoaMax } = {}) {
  const s = m.state, st = STATS();
  if (entryKt) getSpeed(m, entryKt, thr);
  n = n ?? m.AF.pilotLoopG ?? 4;
  const startAlt = s.pos.y * FT, startHdg = s.heading, entry = s.speed * KT, nrm = planeNormal(s);
  let topKt = null;
  const done = pullThrough(m, st, { n: nrm, turnRad: 2 * Math.PI - 0.25, nCmd: n, thr, aoaMax });
  // speed over the top = the minimum seen
  topKt = st.minKt;
  recoverLevel(m, st, thr);
  return { ok: done && !s.crashed && !st.spun, entryKt: entry, topKt, altChangeFt: s.pos.y * FT - startAlt, headingChange: hdgDelta(s.heading, startHdg), ...st, crashed: s.crashReason };
}

// Immelmann: half loop, then half roll to upright at the top
export function immelmann(m, { entryKt, n, thr = 1, aoaMax } = {}) {
  const s = m.state, st = STATS();
  if (entryKt) getSpeed(m, entryKt, thr);
  n = n ?? m.AF.pilotLoopG ?? 4;
  const startAlt = s.pos.y * FT, startHdg = s.heading, entry = s.speed * KT, nrm = planeNormal(s);
  let ok = pullThrough(m, st, { n: nrm, turnRad: Math.PI - 0.08, nCmd: n, thr, aoaMax });
  const topKt = s.speed * KT;
  // half roll: right wing to point the other way (= upright on the reversed heading), nose held on the horizon
  ok = ok && fly(m, 10, (mm) => {
    mm.input.throttle = thr;
    const { u } = axes(s);
    if (Math.abs(rollErr(s, neg(nrm))) < 0.1 && Math.abs(s.omega.z) < 0.35) return 'done';
    mm.input.roll = rollTo(s, neg(nrm), 3, 0.25);
    mm.input.pitch = clamp(-s.gamma * 2 * Math.sign(u.y || 1) * 0.5, -0.3, 0.3);
  }, (mm, t, ss) => track(st, ss));
  recoverLevel(m, st, thr, 6);
  return { ok: ok && !s.crashed && !st.spun, entryKt: entry, topKt, altChangeFt: s.pos.y * FT - startAlt, headingChange: hdgDelta(s.heading, startHdg), finalBank: s.bank * D, ...st };
}

// aileron roll: nose up a little, full stick until the wings have gone round once, then stop
export function aileronRoll(m, { dir = 1, entryKt, thr = 1, raise = 0.12 } = {}) {
  const s = m.state, st = STATS();
  if (entryKt) getSpeed(m, entryKt, thr);
  const startAlt = s.pos.y * FT, startHdg = s.heading;
  const hp0 = pathHolder(m);
  fly(m, 4, (mm) => { mm.input.throttle = thr; hp0(raise); if (s.gamma > raise * 0.9) return 'done'; });
  let rolled = 0;
  const t0 = m.t;
  const ok = fly(m, 15, (mm) => {
    mm.input.throttle = thr;
    mm.input.pitch = 0;
    mm.input.roll = dir;
    if (Math.abs(rolled) > 2 * Math.PI - 0.5) return 'done';
  }, (mm, t, ss) => { rolled += -ss.omega.z / 60; track(st, ss); });
  const tRoll = m.t - t0;
  recoverLevel(m, st, thr, 6);
  return { ok: ok && !s.crashed, rollTime: tRoll, rollRate: 360 / tRoll, altChangeFt: s.pos.y * FT - startAlt, headingChange: hdgDelta(s.heading, startHdg), finalBank: s.bank * D, ...st };
}

// split-S: half roll to inverted, pull through to level flight on the reverse heading
export function splitS(m, { entryKt, n, thr = 0.2, aoaMax } = {}) {
  const s = m.state, st = STATS();
  if (entryKt) getSpeed(m, entryKt, 0.6);
  n = n ?? m.AF.pilotLoopG ?? 4;
  const startAlt = s.pos.y * FT, startHdg = s.heading, nrm = planeNormal(s);
  let ok = fly(m, 8, (mm) => {
    mm.input.throttle = thr;
    const { u } = axes(s);
    if (Math.abs(rollErr(s, neg(nrm))) < 0.1 && Math.abs(s.omega.z) < 0.35) return 'done';
    mm.input.roll = rollTo(s, neg(nrm), 3, 0.25);
    mm.input.pitch = u.y < 0 ? -0.1 : 0.05;
  }, (mm, t, ss) => track(st, ss));
  ok = ok && pullThrough(m, st, { n: neg(nrm), turnRad: Math.PI - 0.1, nCmd: n, thr, aoaMax });
  recoverLevel(m, st, thr, 6);
  return { ok: ok && !s.crashed && !st.spun, altChangeFt: s.pos.y * FT - startAlt, headingChange: hdgDelta(s.heading, startHdg), ...st };
}

// power-off stall: hold altitude while the speed bleeds off until the wing lets go, then recover
export function stall(m, { thr = 0, recover = true, rate = 1 / 60 } = {}) {
  const s = m.state, st = STATS();
  const startAlt = s.pos.y;
  let stallKt = null, breakAlt = null, phase = 'slow', recKt = null;
  const hp = pathHolder(m), hold = pathHolder(m, { aoaMax: 1.5 });
  fly(m, 90, (mm) => {
    if (phase === 'slow') {
      mm.input.throttle = thr;
      mm.input.roll = clamp(-s.bank * 2 - (-s.omega.z) * 0.4, -1, 1);
      mm.input.rudder = 0;
      // hold the altitude: ever more back stick as the speed bleeds off, until the wing gives up
      hold(clamp((startAlt - s.pos.y) * 0.01, -0.05, 0.05));
      if (s.stallFactor < 0.3 || (s.gamma < -0.2 && s.omega.x < -0.05)) { stallKt = s.speed * KT; breakAlt = s.pos.y; phase = recover ? 'push' : 'end'; }
    } else if (phase === 'push') {
      // stick forward to unload, full power, wings level with aileron once flying again
      mm.input.throttle = 1;
      mm.input.pitch = -0.3;
      mm.input.rudder = clamp(-(-s.omega.y) * 1.5, -1, 1);
      mm.input.roll = s.stallFactor > 0.8 ? clamp(-s.bank * 2 - (-s.omega.z) * 0.4, -1, 1) : 0;
      if (s.stallFactor > 0.97 && s.aoa < (mm.AF.pilotAoA ?? 0.22) * 0.6) phase = 'pull';
    } else if (phase === 'pull') {
      mm.input.throttle = 1; mm.input.rudder = 0;
      hp(0);
      if (s.gamma > -0.03) { recKt = s.speed * KT; return 'done'; }
    } else return 'done';
  }, (mm, t, ss) => track(st, ss));
  return { ok: !s.crashed && stallKt !== null && (!recover || recKt !== null), stallKt, altLostFt: (startAlt - s.pos.y) * FT, lostAfterBreakFt: breakAlt !== null ? (breakAlt - s.pos.y) * FT : null, recovered: recKt !== null, ...st };
}

// spin: stall with full back stick + full rudder, hold `turns`, then recover (PARE: power idle, ailerons neutral,
// opposite rudder, stick forward), then pull out of the dive
export function spin(m, { dir = 1, turns = 3, maxSecs = 40, pro = 1 } = {}) {
  const s = m.state, st = STATS();
  const startAlt = s.pos.y;
  let yawTurned = 0, entered = false, phase = 'slow', recoveredAt = null, recoveryTurns = 0;
  let tRec = null, tSpin = null;
  const rates = [], aoas = [], dives = [];
  const hp = pathHolder(m);
  fly(m, maxSecs + 60, (mm, t) => {
    if (phase === 'slow') {
      mm.input.throttle = 0;
      mm.input.roll = clamp(-s.bank * 2 - (-s.omega.z) * 0.4, -1, 1);
      mm.input.pitch = clamp(mm.input.pitch + 0.5 / 60, 0, 1);
      if (s.stallFactor < 0.6 || mm.input.pitch >= 1) { phase = 'spin'; tSpin = t; }
    } else if (phase === 'spin') {
      mm.input.throttle = 0; mm.input.pitch = pro; mm.input.rudder = dir; mm.input.roll = 0;
      if (Math.abs(yawTurned) > 2 * Math.PI * turns || t - tSpin > maxSecs) { phase = 'recover'; tRec = t; yawTurned = 0; }
    } else if (phase === 'recover') {
      mm.input.throttle = 0; mm.input.roll = 0;
      mm.input.rudder = -dir; mm.input.pitch = mm.AF.spinRecoveryStick ?? -0.15;
      const wy = qRotate(s.q, s.omega).y;
      if (Math.abs(wy) < 0.3 && s.stallFactor > 0.9) { phase = 'pullout'; recoveredAt = t; recoveryTurns = Math.abs(yawTurned) / (2 * Math.PI); }
      if (t - tRec > 30) return 'done';
    } else {
      mm.input.rudder = 0; mm.input.throttle = 0.7;
      hp(0);
      if (Math.abs(s.gamma) < 0.05 && Math.abs(s.bank) < 0.15) return 'done';
    }
  }, (mm, t, ss) => {
    track(st, ss);
    const wy = qRotate(ss.q, ss.omega).y;         // yaw rate about the world vertical (spin turns)
    yawTurned += wy / 60;
    if (phase === 'spin' && Math.abs(yawTurned) > Math.PI) { entered = true; rates.push(Math.abs(wy) * D); aoas.push(ss.aoa * D); dives.push(-ss.vel.y * FPM); }
  });
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const k = 180;
  return {
    ok: !s.crashed && entered && recoveredAt !== null, entered, spinRate: avg(rates.slice(-k)), secsPerTurn: 360 / Math.max(1, avg(rates.slice(-k))),
    spinAoA: avg(aoas.slice(-k)), spinSinkFpm: avg(dives.slice(-k)),
    recoveryTurns, altLostFt: (startAlt - s.pos.y) * FT, recovered: recoveredAt !== null, ...st,
  };
}

// hammerhead (stall turn): pull vertical, at low speed full rudder to cartwheel, dive back down
export function hammerhead(m, { entryKt, thr = 1, dir = 1, n } = {}) {
  const s = m.state, st = STATS();
  if (entryKt) getSpeed(m, entryKt, thr);
  n = n ?? m.AF.pilotLoopG ?? 4;
  const startHdg = s.heading, startAlt = s.pos.y * FT, nrm = planeNormal(s);
  const f0 = axes(s).f, h0l = Math.hypot(f0.x, f0.z), h0 = { x: f0.x / h0l, z: f0.z / h0l };
  let ok = pullThrough(m, st, { n: nrm, turnRad: Math.PI / 2 - 0.05, nCmd: n, thr });
  let phase = 'up', vertKt = null;
  const hp = pathHolder(m);
  const kick = m.AF.kind === 'jet' ? 110 : 38;
  ok = ok && fly(m, 50, (mm) => {
    mm.input.throttle = thr;
    const { f } = axes(s);
    if (phase === 'up') {
      // hold vertical (nose angle measured in the manoeuvre plane, so it is signed past the vertical)
      const th = Math.atan2(f.y, f.x * h0.x + f.z * h0.z);
      mm.input.pitch = clamp((Math.PI / 2 - 0.03 - th) * 2 - s.omega.x * 0.4, -0.5, 0.5);
      mm.input.roll = rollTo(s, nrm);
      if (s.speed * KT < kick) { phase = 'yaw'; vertKt = s.speed * KT; }
    } else if (phase === 'yaw') {
      mm.input.rudder = dir; mm.input.pitch = 0; mm.input.roll = -dir * 0.2;
      if (mm.AF.kind !== 'jet') mm.input.throttle = 1;
      if (f.y < -0.5) phase = 'down';
    } else {
      mm.input.rudder = 0; mm.input.throttle = 0.3;
      hp(0);
      if (s.gamma > -0.04 && Math.abs(s.bank) < 0.15) return 'done';
    }
  }, (mm, t, ss) => track(st, ss));
  return { ok: ok && !s.crashed, vertKt, headingChange: hdgDelta(s.heading, startHdg), altChangeFt: s.pos.y * FT - startAlt, ...st };
}

// ============================================================================================
// PARAGLIDER (pitch + = both brakes, − = speed bar; roll = brake toggles, + = right; rudder = weight shift)
// ============================================================================================
const PSTATS = () => ({ maxBank: 0, maxSinkFpm: 0, maxG: -9, minG: 9, maxCollapse: 0, minLineG: 9, maxKt: 0, minKt: 999 });
function ptrack(st, s) {
  st.maxBank = Math.max(st.maxBank, Math.abs(s.bank) * D);
  st.maxSinkFpm = Math.max(st.maxSinkFpm, -s.vel.y * FPM);
  st.maxG = Math.max(st.maxG, s.gLoad); st.minG = Math.min(st.minG, s.gLoad);
  st.maxCollapse = Math.max(st.maxCollapse, s.collapse);
  st.minLineG = Math.min(st.minLineG, s.lineG);
  st.maxKt = Math.max(st.maxKt, s.speed * KT); st.minKt = Math.min(st.minKt, s.speed * KT);
}
const ppgNeutral = (m, thr) => { m.input.pitch = 0; m.input.roll = 0; m.input.rudder = 0; m.input.throttle = thr; };
// fly hands-off until the wing has settled (bank and pitch swing calm, fully inflated)
function ppgSettle(m, st, thr, secs = 30) {
  const s = m.state;
  let calm = 0;
  return fly(m, secs, (mm) => {
    ppgNeutral(mm, thr);
    calm = Math.abs(s.bank) < 0.1 && Math.abs(s.omega.x) < 0.15 && Math.abs(s.omega.z) < 0.15 && s.collapse < 0.02 ? calm + 1 / 60 : 0;
    if (calm > 2) return 'done';
  }, (mm, t, ss) => ptrack(st, ss));
}

// wingover: alternate brake toggles in time with the pendulum, building the bank each swing
export function ppgWingover(m, { swings = 6, brake = 0.75, thr = 0.35 } = {}) {
  const s = m.state, st = PSTATS();
  let side = 1, n = 0, t0 = m.t;
  const ok = fly(m, 40, (mm) => {
    mm.input.throttle = thr; mm.input.pitch = 0;
    // switch toggles as the swing passes its peak (roll rate reverses), and shift weight with it
    const p = -s.omega.z;                              // + = rolling right
    if (n < swings && m.t - t0 > 0.8 && ((side > 0 && p < -0.05 && s.bank > 0.3) || (side < 0 && p > 0.05 && s.bank < -0.3) || m.t - t0 > 4)) { side = -side; n++; t0 = m.t; }
    if (n >= swings) { ppgNeutral(mm, thr); if (Math.abs(s.bank) < 0.15 && m.t - t0 > 6) return 'done'; return; }
    mm.input.roll = side * brake; mm.input.rudder = side;
  }, (mm, t, ss) => ptrack(st, ss));
  ppgSettle(m, st, thr, 30);
  return { ok: !s.crashed && st.maxBank > 60, ...st, finalCollapse: s.collapse };
}

// spiral dive: one toggle + weight shift held, then let go and see that it comes out by itself
export function ppgSpiral(m, { brake = 0.7, secs = 25, thr = 0.3 } = {}) {
  const s = m.state, st = PSTATS();
  let sinks = [];
  fly(m, secs, (mm) => { mm.input.throttle = thr; mm.input.pitch = 0; mm.input.roll = brake; mm.input.rudder = 1; },
    (mm, t, ss) => { ptrack(st, ss); sinks.push(-ss.vel.y * FPM); });
  const spiralSink = sinks.slice(-240).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(240, sinks.length));
  const spiralG = s.gLoad, spiralBank = Math.abs(s.bank) * D;
  const t0 = m.t;
  const exited = ppgSettle(m, st, thr, 40);
  return { ok: !s.crashed && exited, spiralSinkFpm: spiralSink, spiralG, spiralBank, exitSecs: m.t - t0, ...st };
}

// full stall: both brakes all the way down and held, then released
export function ppgFullStall(m, { hold = 5, thr = 0.2, release = 'fast' } = {}) {
  const s = m.state, st = PSTATS();
  let ramp = 0;
  fly(m, 3 + hold, (mm, t) => { mm.input.throttle = thr; ramp = Math.min(1, ramp + 0.4 / 60); mm.input.pitch = ramp; mm.input.roll = 0; mm.input.rudder = 0; },
    (mm, t, ss) => ptrack(st, ss));
  const stallSink = -s.vel.y * FPM, stallKt = s.speed * KT, stallCollapse = s.collapse;
  const t0 = m.t;
  let rel = 1;
  const ok = fly(m, 40, (mm) => {
    rel = release === 'fast' ? 0 : Math.max(0, rel - 0.5 / 60);
    mm.input.throttle = thr; mm.input.pitch = rel; mm.input.roll = 0; mm.input.rudder = 0;
    if (m.t - t0 > 3 && Math.abs(s.omega.x) < 0.1 && s.collapse < 0.02 && Math.abs(s.vel.y * FPM) < 500) return 'done';
  }, (mm, t, ss) => ptrack(st, ss));
  return { ok: ok && !s.crashed, stallSinkFpm: stallSink, stallKt, stallCollapse, recoverSecs: m.t - t0, ...st };
}

// spin: one toggle pulled hard (the other wing flies backwards), then released
export function ppgSpin(m, { brake = 1, hold = 6, thr = 0.2 } = {}) {
  const s = m.state, st = PSTATS();
  let yaw = 0, rates = [];
  fly(m, hold, (mm) => { mm.input.throttle = thr; mm.input.pitch = 0; mm.input.roll = brake; mm.input.rudder = 0; },
    (mm, t, ss) => { ptrack(st, ss); const wy = qRotate(ss.canopy.q, ss.canopy.omega).y; yaw += wy / 60; rates.push(Math.abs(wy) * D); });
  const spinRate = rates.slice(-120).reduce((a, b) => a + b, 0) / 120;
  const t0 = m.t;
  const ok = ppgSettle(m, st, thr, 40);
  return { ok: ok && !s.crashed, spinRate, turnsHeld: Math.abs(yaw) / (2 * Math.PI), recoverSecs: m.t - t0, ...st };
}

// asymmetric collapse: big wingover swings unload one side; or `push` a hard frontal: full speed bar + a
// sudden brake release from deep brake (the canopy surges ahead of the pilot)
export function ppgFrontal(m, { thr = 0.2 } = {}) {
  const s = m.state, st = PSTATS();
  // deep brake, then let go suddenly and stamp on the speed bar as the wing surges forward
  fly(m, 4, (mm) => { mm.input.throttle = thr; mm.input.pitch = 0.85; }, (mm, t, ss) => ptrack(st, ss));
  fly(m, 3, (mm) => { mm.input.throttle = thr; mm.input.pitch = -1; }, (mm, t, ss) => ptrack(st, ss));
  const peakCollapse = st.maxCollapse;
  const t0 = m.t;
  const ok = ppgSettle(m, st, thr, 40);
  return { ok: ok && !s.crashed, peakCollapse, reinflateSecs: m.t - t0, ...st };
}

// foot launch: wing overhead, full power, run until airborne, climb out
export function ppgLaunch(m, { thr = 1 } = {}) {
  const s = m.state;
  const x0 = s.pos.x, z0 = s.pos.z, h0 = s.pos.y;
  let liftoff = null, liftKt = null;
  fly(m, 40, (mm) => {
    mm.input.throttle = thr; mm.input.pitch = s.onGround ? 0.1 : 0; mm.input.roll = 0;
    if (!s.onGround && liftoff === null) { liftoff = Math.hypot(s.pos.x - x0, s.pos.z - z0); liftKt = s.speed * KT; }
    if (liftoff !== null && s.pos.y - h0 > 60) return 'done';
  });
  return { ok: !s.crashed && liftoff !== null && s.pos.y - h0 > 60, liftoffRunM: liftoff, liftoffKt: liftKt, climbFpm: s.vel.y * FPM, secs: m.t, crashed: s.crashReason };
}

// glide in power-off and flare with both brakes just before touch down
export function ppgLanding(m, { flareAt = 2.5 } = {}) {
  const s = m.state;
  let touch = null, flare = 0;
  fly(m, 200, (mm) => {
    mm.input.throttle = 0; mm.input.roll = 0;
    const agl = s.pos.y - 2;                           // ground at y = 2 in this test
    if (agl < flareAt) flare = Math.min(1, flare + 2.0 / 60);
    mm.input.pitch = flare;
    if (s.onGround && touch === null) touch = { vy: s.vel.y * FPM, kt: s.speed * KT };
    if (touch && s.speed < 1) return 'done';
  }, (mm, t, ss) => { if (ss.crashed) return; });
  return { ok: !s.crashed && touch !== null, touchFpm: touch?.vy, touchKt: touch?.kt, landed: s.landed, crashed: s.crashReason };
}

// ------------------------------------------------------------------ CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  const id = process.argv[2] || 'jet', what = process.argv[3] || 'loop';
  const slow = what === 'stall' || what === 'spin';
  const V = { jet: slow ? 75 : 150, ultralight: 22.5, ppg: 12 }[id];
  const m = airStart(id, V, ['splitS', 'spin', 'hammerhead'].includes(what) ? 3000 : 1500);
  const fns = { loop, immelmann, roll: aileronRoll, splitS, stall, spin, hammerhead,
    wingover: ppgWingover, spiral: ppgSpiral, fullstall: ppgFullStall, ppgspin: ppgSpin, frontal: ppgFrontal };
  const entry = { jet: { loop: 380, immelmann: 430, roll: 300, splitS: 250, hammerhead: 380 }, ultralight: { loop: 68, immelmann: 72, roll: 60, splitS: 50, hammerhead: 70 } }[id] || {};
  const opts = JSON.parse(process.argv[4] || '{}');
  const r = fns[what](m, { entryKt: entry[what], ...opts });
  for (const [k, v] of Object.entries(r)) console.log(k.padEnd(16), typeof v === 'number' ? v.toFixed(1) : v);
}
