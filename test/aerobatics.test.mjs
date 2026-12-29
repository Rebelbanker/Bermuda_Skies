// Aerobatics tests for all four aircraft — run with: npm test  (node test/aerobatics.test.mjs).
// The scripted test pilot (test/pilot.mjs) flies each manoeuvre through the player's own stick,
// rudder and throttle inputs only; then a few are flown again through the keyboard joystick
// (test/keys.mjs), the way a player with arrow keys would fly them.

import * as P from './pilot.mjs';
import { KeyPilot } from './keys.mjs';
import { qRotate } from '../js/math3d.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${extra}`); }
}
const f0 = (x) => (x == null ? '—' : x.toFixed(0));

console.log('aerobatics tests');

// ================================================== ALPHA JET
{
  const r = P.loop(P.airStart('jet', 150, 1500), { entryKt: 380 });
  check('jet loop: 380 kt / 4 g, all the way round without stalling', r.ok && !r.stalled, `top ${f0(r.topKt)} kt maxAoA ${f0(r.maxAoA)}°`);
  check('jet loop: comes out on the entry heading, near the entry height (±1,500 ft)', Math.abs(r.headingChange) < 10 && Math.abs(r.altChangeFt) < 1500, `${f0(r.headingChange)}° ${f0(r.altChangeFt)} ft`);
  check('jet loop: realistic speed over the top (200-300 kt)', r.topKt > 200 && r.topKt < 300, `${f0(r.topKt)} kt`);
}
{
  const r = P.immelmann(P.airStart('jet', 150, 1500), { entryKt: 430 });
  check('jet Immelmann: half loop + half roll, upright on the reverse heading', r.ok && Math.abs(Math.abs(r.headingChange) - 180) < 15 && Math.abs(r.finalBank) < 10,
    `${f0(r.headingChange)}° bank ${f0(r.finalBank)}°`);
  check('jet Immelmann: gains 4,000-7,000 ft', r.altChangeFt > 4000 && r.altChangeFt < 7000, `${f0(r.altChangeFt)} ft`);
}
{
  const r = P.aileronRoll(P.airStart('jet', 150, 1500), { entryKt: 300 });
  check('jet aileron roll: 360° in under 2.5 s, < 500 ft lost', r.ok && r.rollTime < 2.5 && r.altChangeFt > -500, `${r.rollTime.toFixed(2)} s ${f0(r.altChangeFt)} ft`);
  const l = P.aileronRoll(P.airStart('jet', 150, 1500), { entryKt: 300, dir: -1 });
  check('jet aileron roll: same to the left', l.ok && Math.abs(l.rollTime - r.rollTime) < 0.2, `${l.rollTime.toFixed(2)} s`);
}
{
  const r = P.splitS(P.airStart('jet', 150, 3000), { entryKt: 250 });
  check('jet split-S: rolls inverted, pulls through to the reverse heading', r.ok && Math.abs(Math.abs(r.headingChange) - 180) < 15, `${f0(r.headingChange)}°`);
  check('jet split-S: costs 3,000-7,000 ft', r.altChangeFt < -3000 && r.altChangeFt > -7000, `${f0(r.altChangeFt)} ft`);
}
{
  const r = P.stall(P.airStart('jet', 75, 1500));
  check('jet stall: power-off clean stall at 100-125 kt', r.stallKt > 100 && r.stallKt < 125, `${f0(r.stallKt)} kt`);
  check('jet stall: recovers (stick forward, power) losing < 1,000 ft', r.recovered && r.lostAfterBreakFt < 1000, `${f0(r.lostAfterBreakFt)} ft`);
}
{
  const r = P.spin(P.airStart('jet', 75, 3000), { dir: 1 });
  check('jet spin: full back stick + right rudder at the stall autorotates', r.entered && r.spinRate > 60, `${f0(r.spinRate)}°/s`);
  check('jet spin: high-AoA spin (35-60°), 2.5-5 s a turn', r.spinAoA > 35 && r.spinAoA < 60 && r.secsPerTurn > 2.5 && r.secsPerTurn < 5,
    `${f0(r.spinAoA)}° ${r.secsPerTurn.toFixed(1)} s/turn`);
  check('jet spin: opposite rudder + stick forward recovers within 2.5 turns', r.recovered && r.recoveryTurns < 2.5, `${r.recoveryTurns.toFixed(1)} turns`);
  const l = P.spin(P.airStart('jet', 75, 3000), { dir: -1 });
  check('jet spin: left spin recovers the same way', l.recovered && Math.abs(l.spinRate - r.spinRate) < 15, `${f0(l.spinRate)}°/s`);
}

// ================================================== LIGHTNING F6 (heavy, fast, thin air at the top)
{
  const r = P.loop(P.airStart('lightning', 230, 3000), { entryKt: 550 });
  check('lightning loop: 550 kt, round without stalling, back on heading (±10°) and near height (±1,500 ft)', r.ok && !r.stalled && Math.abs(r.headingChange) < 10 && Math.abs(r.altChangeFt) < 1500, `top ${f0(r.topKt)} kt ${f0(r.headingChange)}° ${f0(r.altChangeFt)} ft`);
  check('lightning loop: carries speed over the top (> 250 kt, it is a heavy delta)', r.topKt > 250, `${f0(r.topKt)} kt`);
  const s = P.loop(P.airStart('lightning', 230, 3000), { entryKt: 450 });
  check('lightning loop: from 450 kt with a gentle 4 g pull she runs out of speed over the top (the challenge)', !s.ok || s.stalled || s.altChangeFt < -1500, `ok ${s.ok} stalled ${s.stalled} ${f0(s.altChangeFt)} ft`);
}
{
  const r = P.immelmann(P.airStart('lightning', 230, 3000), { entryKt: 500 });
  check('lightning Immelmann: upright on the reverse heading, gaining thousands of feet', r.ok && Math.abs(Math.abs(r.headingChange) - 180) < 15 && Math.abs(r.finalBank) < 10 && r.altChangeFt > 4000, `${f0(r.headingChange)}° bank ${f0(r.finalBank)}° ${f0(r.altChangeFt)} ft`);
}
{
  const r = P.aileronRoll(P.airStart('lightning', 230, 3000), { entryKt: 350 });
  check('lightning aileron roll: 360° in 1.2-2.4 s', r.ok && r.rollTime > 1.2 && r.rollTime < 2.4, `${r.rollTime.toFixed(2)} s`);
  const l = P.aileronRoll(P.airStart('lightning', 230, 3000), { entryKt: 350, dir: -1 });
  check('lightning aileron roll: same to the left', l.ok && Math.abs(l.rollTime - r.rollTime) < 0.2, `${l.rollTime.toFixed(2)} s`);
}
{
  const r = P.stall(P.airStart('lightning', 90, 3000));
  check('lightning stall: power-off clean stall at 120-150 kt', r.stallKt > 120 && r.stallKt < 150, `${f0(r.stallKt)} kt`);
  check('lightning stall: recovers, but it costs height (1,000-4,000 ft)', r.recovered && r.lostAfterBreakFt > 1000 && r.lostAfterBreakFt < 4000, `${f0(r.lostAfterBreakFt)} ft`);
}
{
  const r = P.spin(P.airStart('lightning', 90, 15000), { dir: 1 });
  check('lightning spin: full back stick + rudder at the stall autorotates (slow, > 4.5 s a turn)', r.entered && r.spinRate > 40 && r.secsPerTurn > 4.5, `${f0(r.spinRate)}°/s ${r.secsPerTurn.toFixed(1)} s/turn`);
  check('lightning spin: opposite rudder + stick forward recovers within 3.5 turns', r.recovered && r.recoveryTurns < 3.5, `${r.recoveryTurns.toFixed(1)} turns`);
}

// ================================================== ULTRALIGHT
{
  const r = P.loop(P.airStart('ultralight', 22.5, 1500), { entryKt: 68 });
  check('ultralight loop: from a dive to ~68 kt it goes all the way round', r.ok && Math.abs(r.headingChange) < 10, `top ${f0(r.topKt)} kt`);
}
{
  const r = P.immelmann(P.airStart('ultralight', 22.5, 1500), { entryKt: 72 });
  check('ultralight Immelmann: reverses heading, upright', r.ok && Math.abs(Math.abs(r.headingChange) - 180) < 20 && Math.abs(r.finalBank) < 10, `${f0(r.headingChange)}°`);
}
{
  const r = P.aileronRoll(P.airStart('ultralight', 22.5, 1500), { entryKt: 60 });
  check('ultralight roll: a (slow) full aileron roll, 3-7 s', r.ok && r.rollTime > 3 && r.rollTime < 7, `${r.rollTime.toFixed(1)} s`);
}
{
  const r = P.hammerhead(P.airStart('ultralight', 22.5, 3000), { entryKt: 70 });
  check('ultralight hammerhead: up, cartwheel on the rudder, down the other way', r.ok && Math.abs(Math.abs(r.headingChange) - 180) < 25, `${f0(r.headingChange)}°`);
}
{
  const r = P.stall(P.airStart('ultralight', 22.5, 1500));
  check('ultralight stall: power-off stall at 24-30 kt, recovers in < 300 ft', r.stallKt > 24 && r.stallKt < 30 && r.recovered && r.lostAfterBreakFt < 300,
    `${f0(r.stallKt)} kt ${f0(r.lostAfterBreakFt)} ft`);
}
{
  const r = P.spin(P.airStart('ultralight', 20, 3000), { dir: 1 });
  check('ultralight spin: autorotates (> 80°/s) at a stalled AoA', r.entered && r.spinRate > 80 && r.spinAoA > 20, `${f0(r.spinRate)}°/s ${f0(r.spinAoA)}°`);
  check('ultralight spin: recovers within a turn', r.recovered && r.recoveryTurns < 1, `${r.recoveryTurns.toFixed(1)}`);
}

// ================================================== PARAGLIDER
{
  const r = P.ppgWingover(P.airStart('ppg', 12, 1500), { brake: 0.6, swings: 4 });
  check('paraglider wingovers: timed toggles build the swing past 60° bank', r.ok && r.maxBank > 60, `${f0(r.maxBank)}°`);
  check('paraglider wingovers: done well, the wing stays open', r.maxCollapse < 0.05, `collapse ${r.maxCollapse.toFixed(2)}`);
}
{
  const r = P.ppgSpiral(P.airStart('ppg', 12, 1500), { brake: 0.7, secs: 15 });
  check('paraglider spiral dive: 1,200-3,500 fpm at 2-3.5 g', r.spiralSinkFpm > 1200 && r.spiralSinkFpm < 3500 && r.spiralG > 2 && r.spiralG < 3.5,
    `${f0(r.spiralSinkFpm)} fpm ${r.spiralG.toFixed(1)} g`);
  check('paraglider spiral dive: let go and it comes out by itself', r.ok, `${f0(r.exitSecs)} s`);
}
{
  const r = P.ppgFullStall(P.airStart('ppg', 12, 1500));
  check('paraglider full stall: both brakes down — near-vertical sink 1,200-2,500 fpm', r.stallSinkFpm > 1200 && r.stallSinkFpm < 2500 && r.stallKt < 22,
    `${f0(r.stallSinkFpm)} fpm ${f0(r.stallKt)} kt`);
  check('paraglider full stall: released, it surges and flies again', r.ok, `${f0(r.recoverSecs)} s`);
}
{
  const r = P.ppgSpin(P.airStart('ppg', 12, 1500));
  check('paraglider spin: one toggle all the way down spins it (> 60°/s)', r.spinRate > 60, `${f0(r.spinRate)}°/s`);
  check('paraglider spin: let go and it recovers', r.ok, `${f0(r.recoverSecs)} s`);
}
{
  const r = P.loop(P.airStart('ppg', 12, 1500), { entryKt: 40, n: 3 });
  check('paraglider: no loops — slack lines collapse the wing on the way up', !r.ok || r.maxCollapse > 0.3 || r.minG < 0.3, `ok ${r.ok}`);
}

// ================================================== through the keyboard
function keyLoop(id, kt, { assist = false } = {}) {
  const p = new KeyPilot(id, { x: 0, y: 2000, z: 0, vx: 0, vy: 0, vz: -kt / 1.94384, onGround: false, gearDown: false, trimThrottle: true }, { assist });
  p.fullPower();
  let ang = 0, last, gmax = 0;
  for (let t = 0; t < 60 && !p.s.crashed; t += 1 / 30) {
    const f = qRotate(p.s.q, { x: 0, y: 0, z: -1 });
    const a = Math.atan2(f.y, -f.z);
    if (last !== undefined) { let d = a - last; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; ang += d; }
    last = a;
    if (ang > 2 * Math.PI - 0.3) break;
    // ↓ held all the way round (ASSIST), or held but eased off whenever the stall warning shows (raw stick)
    if (assist || p.s.stallWarn < 0.15) p.down('ArrowDown'); else p.up('ArrowDown');
    // keep the wings square with taps of ← / →
    p.up('ArrowLeft', 'ArrowRight');
    const r = qRotate(p.s.q, { x: 1, y: 0, z: 0 }), u = qRotate(p.s.q, { x: 0, y: 1, z: 0 });
    const err = Math.atan2(u.x, r.x);
    if (err > 0.15) p.down('ArrowRight'); else if (err < -0.15) p.down('ArrowLeft');
    p.tick();
    gmax = Math.max(gmax, p.s.gLoad);
  }
  return { done: ang > 2 * Math.PI - 0.3 && !p.s.crashed, gmax };
}
{
  const a = keyLoop('jet', 380, { assist: true });
  check('keys: jet loop with ASSIST — just hold ↓ (g-limited, stays under 8.3 g)', a.done && a.gmax < 8.3, `max ${a.gmax.toFixed(1)} g`);
  const b = keyLoop('jet', 380);
  check('keys: jet loop on raw stick — hold ↓, ease off at the stall warning (< 9.5 g)', b.done && b.gmax < 9.5, `max ${b.gmax.toFixed(1)} g`);
  const c = keyLoop('ultralight', 72);
  check('keys: ultralight loop on raw stick from 72 kt', c.done, `max ${c.gmax.toFixed(1)} g`);
}
{
  // spin and recover with the keys: ↓ + E held at the stall, then Q + ↑
  const p = new KeyPilot('jet', { x: 0, y: 3000, z: 0, vx: 0, vy: 0, vz: -70, onGround: false, gearDown: false });
  p.idle();
  p.holdUntil('ArrowDown', (q) => q.s.stallFactor < 0.5, 20);
  let maxRate = 0;
  p.down('ArrowDown', 'KeyE');
  for (let i = 0; i < 30 * 12; i++) { p.tick(); maxRate = Math.max(maxRate, Math.abs(qRotate(p.s.q, p.s.omega).y) * 57.3); }
  p.up('ArrowDown', 'KeyE');
  // recovery: full opposite rudder (Q held), a short push of ↑ to unstall, hold Q until the rotation stops
  p.hold(['KeyQ', 'ArrowUp'], 0.3);
  const rec = p.holdUntil('KeyQ', (q) => Math.abs(qRotate(q.s.q, q.s.omega).y) < 0.3 && q.s.stallFactor > 0.9, 15);
  check('keys: jet spin entered with ↓ + E (> 60°/s), recovered with Q and a dab of ↑', maxRate > 60 && rec && !p.s.crashed, `${maxRate.toFixed(0)}°/s rec ${rec}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
