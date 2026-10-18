// Dev tool: headless calibration runs for the Lightning (or any jet): node test/_cal_lightning.mjs [id]
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
const ROT = +(process.env.ROT || 150);
const id = process.argv[2] || 'lightning', what = process.argv[3] || 'all';
const KT = 1.94384, FT = 3.28084, D = 180 / Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const AF = AIRFRAMES[id];
const mk = (init, gh = () => -500) => { const m = createFlightModel({ groundHeight: gh, airframe: AF }); m.reset(init); return m; };
const air = (V, alt, extra = {}) => mk({ x: 0, y: alt, z: 0, vx: 0, vy: 0, vz: -V, yaw: 0, onGround: false, gearDown: false, ...extra });
const run = (m, secs, ctl, dt = 1 / 60) => { for (let i = 0; i < secs / dt; i++) { if (ctl && ctl(m, i * dt) === 'done') return i * dt; m.step(dt); if (m.state.crashed) return -1; } return secs; };
const f = (x, n = 1) => x.toFixed(n);

if (what === 'all' || what === 'trim') {
  console.log('--- trim (clean unless noted): V kt, alt ft -> pitch°, alpha°, elevator, throttle');
  for (const [kt, altft, gear] of [[170, 1500, true], [200, 3000, false], [300, 5000, false], [450, 5000, false], [600, 20000, false], [900, 36000, false]]) {
    const m = air(kt / KT, altft / FT, { gearDown: gear });
    const t = m.solveTrim({ V: kt / KT, gamma: 0, gearDown: gear, flapExt: gear ? 1 : 0 });
    console.log(`  ${kt} kt ${altft} ft gear ${gear ? 'dn' : 'up'}: pitch ${f(t.theta * D)} alpha ${f(t.alpha * D)} elev ${f(t.elevator, 3)} thr ${f(t.throttle, 2)} thrust ${f(t.thrust / 1000)} kN`);
  }
}
if (what === 'all' || what === 'stab') {
  // static margin: dCm/dCL about the CG with the elevator fixed
  const m = air(150, 1500);
  const S = (alpha) => {
    const q = { x: 0, y: 0, z: 0, w: 1 };
    const th = alpha;
    const st = { pos: { x: 0, y: 1500, z: 0 }, vel: { x: 0, y: 0, z: 0 }, q: { x: Math.sin(th / 2), y: 0, z: 0, w: Math.cos(th / 2) }, omega: { x: 0, y: 0, z: 0 } };
    st.vel = { x: 0, y: 0, z: -150 };            // flying level; the body is pitched by alpha -> alpha of attack
    const fm = m._forces(st, { e: 0, a: 0, r: 0, flap: 0, gearDown: false, airbrake: false });
    return fm;
  };
  const a1 = 2 / D, a2 = 6 / D;
  const f1 = S(a1), f2 = S(a2);
  const q = 0.5 * 1.04 * 150 * 150, Sref = 44.08, cbar = 4.15;
  // body axes: lift ~ F.y (body up) when nose pitched; use normal force along body y
  const CL1 = f1.F.y / (q * Sref), CL2 = f2.F.y / (q * Sref);
  const Cm1 = f1.M.x / (q * Sref * cbar), Cm2 = f2.M.x / (q * Sref * cbar);
  console.log(`--- stability: dCm/dalpha ${f((Cm2 - Cm1) / (a2 - a1), 3)} per rad, CLalpha ${f((CL2 - CL1) / (a2 - a1), 2)} per rad  (Cm positive = nose up)`);
}
if (what === 'all' || what === 'tko') {
  const m = mk({ x: 0, y: 5, z: 0, yaw: 0, onGround: true, gearDown: true }, () => 5);
  m.input.throttle = 1; m.input.afterburner = true;
  let t = 0, z0 = m.state.pos.z, rot = null, lift = null;
  for (let i = 0; i < 90 * 60 && !m.state.crashed; i++) {
    const s = m.state, kt = s.speed * KT;
    m.input.afterburner = true;
    const tgt = kt > ROT ? 10 : 0;
    if (kt > ROT && rot === null) rot = { t, kt, d: z0 - s.pos.z };
    m.input.pitch = clamp((tgt - s.pitch * D) * 0.1 - s.omega.x * 2, -0.3, 0.6) * (kt > ROT ? 1 : 0);
    if (lift && !s.onGround) { m.input.pitch = clamp((8 - s.pitch * D) * 0.08 - s.omega.x * 1.5, -0.3, 0.5); if (t - lift.t > 3 && s.gearDown) m.input.gearDown = false; }
    m.step(1 / 60); t += 1 / 60;
    if (lift === null && !s.onGround) lift = { t, kt, d: z0 - s.pos.z, pitch: s.pitch * D };
    if (lift && t - lift.t > 25) break;
  }
  const s = m.state;
  console.log(`--- take-off (reheat): rotate at ${rot ? f(rot.kt) + ' kt after ' + f(rot.d) + ' m' : 'never'}, lift-off ${lift ? f(lift.kt) + ' kt, ' + f(lift.d) + ' m, pitch ' + f(lift.pitch) + '°, t ' + f(lift.t) + ' s' : 'never'}; after: ${s.crashed ? 'CRASHED ' + s.crashReason : 'flying'} alt ${f(s.pos.y * FT, 0)} ft ${f(s.speed * KT)} kt pitch ${f(s.pitch * D)}`);
}
if (what === 'all' || what === 'vmax') {
  for (const altft of [0, 10000, 20000, 36000, 50000]) {
    const m = air(250, Math.max(altft, 300) / FT, { fuel: 1e6 });
    m.input.throttle = 1; m.input.afterburner = true; m.input.autopilot = true;
    let mx = 0, tM1 = null;
    run(m, 400, (mm, t) => { mm.input.afterburner = true; mm.input.throttle = 1; if (tM1 === null && mm.state.mach > 1) tM1 = t; });
    const s = m.state;
    console.log(`--- Vmax @ ${altft} ft: M ${f(s.mach, 2)} TAS ${f(s.speed * KT, 0)} kt EAS ${f(s.eas * KT, 0)} kt alt ${f(s.pos.y * FT, 0)} ft fuel ${f(s.fuelFrac * 100, 0)}% ${s.crashed ? 'CRASHED' : ''} M1 at ${tM1 ? f(tM1, 0) + ' s' : '-'}`);
  }
}
if (what === 'all' || what === 'g') {
  for (const [kt, altft] of [[250, 5000], [350, 5000], [500, 5000], [700, 15000]]) {
    const m = air(kt / KT, altft / FT);
    m.input.throttle = 1; m.input.afterburner = true;
    let gmax = 0, amax = 0;
    run(m, 4, (mm, t) => { mm.input.pitch = 1; mm.input.afterburner = true; mm.input.throttle = 1; gmax = Math.max(gmax, mm.state.gLoad); amax = Math.max(amax, mm.state.aoa * D); if (mm.state.gLoad > 12) return 'done'; });
    console.log(`--- full back stick at ${kt} kt ${altft} ft: peak ${f(gmax)} g, alpha ${f(amax)}°, speed after ${f(m.state.speed * KT, 0)} kt`);
  }
}
if (what === 'all' || what === 'roll') {
  for (const kt of [250, 400, 600]) {
    const m = air(kt / KT, 3000);
    let pmax = 0;
    run(m, 2.0, (mm, t) => { mm.input.roll = 1; mm.input.throttle = 1; pmax = Math.max(pmax, Math.abs(mm.state.omega.z) * D); });
    console.log(`--- full roll at ${kt} kt: peak roll rate ${f(pmax, 0)} °/s`);
  }
}
if (what === 'all' || what === 'stall') {
  const m = air(110, 3000, { gearDown: true });
  m.input.throttle = 0.5;
  let minKt = 999, aAt = 0, t0 = 0;
  const trim = m.solveTrim({ V: 110, gearDown: true, flapExt: 1 });
  run(m, 60, (mm, t) => { mm.input.throttle = 0.3; mm.input.pitch = clamp(0.1 + t * 0.02, 0, 1); const s = mm.state; if (s.speed * KT < minKt) { minKt = s.speed * KT; aAt = s.aoa * D; } if (s.stallFactor < 0.6) { t0 = t; return 'done'; } });
  const s = m.state;
  console.log(`--- slow flight, gear down: stall warn at ${f(s.speed * KT)} kt (alpha ${f(s.aoa * D)}°, pitch ${f(s.pitch * D)}°), t ${f(t0, 0)} s; min speed seen ${f(minKt)} kt`);
  // steady approach: what power holds 170 kt, 3 deg
  const a = air(170 / KT, 1000, { gearDown: true });
  const t = a.solveTrim({ V: 170 / KT, gamma: -3 / D, gearDown: true, flapExt: 1 });
  console.log(`--- approach 170 kt, 3° glide, gear down: alpha ${f(t.alpha * D)}° pitch ${f(t.theta * D)}° throttle ${f(t.throttle, 2)} thrust ${f(t.thrust / 1000)} kN`);
  for (const kt of [150, 160, 180]) { const tt = a.solveTrim({ V: kt / KT, gamma: -3 / D, gearDown: true, flapExt: 1 }); console.log(`    ${kt} kt: alpha ${f(tt.alpha * D)}° throttle ${f(tt.throttle, 2)}`); }
}
if (what === 'all' || what === 'climb') {
  const m = air(450 / KT, 300);
  m.input.throttle = 1;
  const alts = [];
  run(m, 120, (mm, t) => {
    mm.input.afterburner = true; mm.input.throttle = 1;
    const s = mm.state; const targetM = 0.95; // climb at a speed schedule: 450 kt then Mach 0.95 above 30000 ft
    const want = clamp(s.speed / 120, 0.2, 1) * (s.speed * KT > 520 ? 0.5 : 0.28);
    mm.input.pitch = clamp(0.6 * ((s.speed * KT > 450 ? 0.35 : 0.0) - s.gamma) + (-s.omega.x * 0.12), -0.5, 0.8) * 0 + clamp((0.5 - s.gamma) * 1.2 - s.omega.x * 0.15 + 0.1, -0.3, 0.7) * (s.speed * KT > 430 ? 1 : 0.3);
    if (Math.floor(t) % 15 === 0 && alts.length < Math.floor(t / 15) + 1) alts.push([Math.floor(t), s.pos.y * FT, s.speed * KT, s.mach, s.vsi * 196.85]);
  });
  for (const a of alts) console.log(`    t ${a[0]} s: ${f(a[1], 0)} ft ${f(a[2], 0)} kt M${f(a[3], 2)} vsi ${f(a[4], 0)} fpm`);
}
