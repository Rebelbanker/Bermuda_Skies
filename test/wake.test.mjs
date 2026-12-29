// Interactive-water tests — run with: npm test (node test/wake.test.mjs). The wake field (js/wake.js) is pure simulation:
// ripples spread and fade, a hull leaves a V wake and a foam trail, the window slides with the aircraft without leaving
// stale water behind, and a quiet sea costs nothing.
import { WakeField, OceanWake } from '../js/wake.js';

let passed = 0, failed = 0;
function check(name, cond, extra = '') { if (cond) { passed++; console.log(`  ok  ${name}`); } else { failed++; console.log(`FAIL  ${name} ${extra}`); } }
console.log('interactive water tests');

const run = (f, secs, each) => { for (let k = 0; k < secs * 60; k++) { if (each) each(k / 60); f.step(1 / 60); } };

// ---- a quiet sea is free
{
  const f = new WakeField(); f.recenter(0, 0); run(f, 5);
  const s = f.stats();
  check('quiet: nothing is added, nothing is simulated (inactive, all zero)', !f.active && s.h === 0 && s.f === 0 && s.v === 0);
}
// ---- a splash rings outwards at the wave speed and dies away
{
  const f = new WakeField(); f.recenter(0, 0); f.impulse(0, 0, 4, -3);
  run(f, 2.0);
  let best = 0, bestR = 0;
  for (let r = 2; r < 60; r += 1.25) { const a = Math.abs(f.heightAt(r, 0)); if (a > best) { best = a; bestR = r; } }
  check('ring: a splash spreads out as a ring about c * t from the centre (2 s -> 8-18 m)', bestR > 8 && bestR < 18 && best > 0.01, `r=${bestR} h=${best.toFixed(3)}`);
  check('ring: it is round (same strength east, west, north, south)', [[-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => Math.abs(Math.abs(f.heightAt(dx * bestR, dz * bestR)) - best) < 0.35 * best + 1e-3));
  run(f, 40);
  const s = f.stats();
  check('ring: it fades to nothing and the field switches itself off', s.h < 0.002 && !f.active, JSON.stringify(s));
}
// ---- a hull moving east leaves a V and a foam trail, and nothing ahead of it
{
  const f = new WakeField(); let x = 0; const v = 22;
  f.recenter(x, 0);
  run(f, 10, () => { x += v / 60; f.recenter(x, 0); f.hull(x, 0, 1, 0, { len: 8.5, beam: 1.9, draft: 0.32 }, 1 / 60); f.foam(x - 3, 0, 1.2, 0.7); });
  const h = (dx, dz) => f.heightAt(x + dx, dz), fo = (dx, dz) => f.foamAt(x + dx, dz);
  let ripple = 0; for (let b = -20; b <= 20; b += 1.25) ripple = Math.max(ripple, Math.abs(h(-30, b)));
  let lat = 0; for (let b = 8; b <= 20; b += 1.25) lat = Math.max(lat, Math.abs(h(-30, b)), Math.abs(h(-30, -b)));
  let ahead = 0; for (let a = 25; a <= 100; a += 5) for (let b = -30; b <= 30; b += 2.5) ahead = Math.max(ahead, Math.abs(h(a, b)));
  check('hull: a V of ripples spreads out behind (waves 8-20 m off the track, 30 m astern)', lat > 0.01 && ripple > 0.02, `lat=${lat.toFixed(3)} ripple=${ripple.toFixed(3)}`);
  check('hull: the V is narrower than a circle (Mach cone: nothing 50 m abeam at the stem)', Math.abs(h(0, 50)) < 0.01 && Math.abs(h(0, -50)) < 0.01);
  check('hull: nothing is disturbed well ahead of the bow', ahead < 0.02, ahead.toFixed(3));
  check('hull: a solid foam trail 5, 25 and 60 m astern, fading with distance', fo(-5, 0) > 0.4 && fo(-25, 0) > 0.25 && fo(-60, 0) < fo(-25, 0) + 1e-6, `${fo(-5, 0).toFixed(2)} ${fo(-25, 0).toFixed(2)} ${fo(-60, 0).toFixed(2)}`);
  check('hull: the trail is a line, not a blanket (no foam 25 m off the track)', fo(-25, 25) < 0.02);
  const s = f.stats();
  check('hull: stays stable (heights bounded, no NaN)', s.h < 1 && Number.isFinite(s.h) && Number.isFinite(s.v), JSON.stringify(s));
  run(f, 45);
  check('hull: once the boat has gone the wake dies away', f.stats().h < 0.003 && f.stats().f < 0.011, JSON.stringify(f.stats()));
}
// ---- the window slides and leaves nothing stale behind
{
  const f = new WakeField(); f.recenter(0, 0); f.impulse(-100, 0, 8, -3); f.foam(-100, 0, 6, 1);
  for (let k = 0; k < 400; k++) { f.recenter(k * 1.0, 0); f.step(1 / 60); }
  let n = 0; for (let a = 40; a < 90; a += 1.25) for (let b = -60; b < 60; b += 1.25) if (Math.abs(f.heightAt(400 + a, b)) > 1e-4 || f.foamAt(400 + a, b) > 1e-4) n++;
  check('window: after sliding 400 m nothing from behind wraps round to the front (up to 90 m ahead)', n === 0, `n=${n}`);
  f.recenter(5000, -3000);
  const s = f.stats();
  check('window: a teleport clears the field', s.h === 0 && s.f === 0);
}

// ---- the aircraft glue
const yawQ = (deg) => { const a = -deg * Math.PI / 360; return { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }; };   // heading `deg` (flight convention)
const state = (o) => ({ q: yawQ(90), vpos: { x: 0, y: 0.1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, afloat: true, throttle: 0, ...o });
const craftOf = (id) => ({ def: { id, groundHeight: () => -5, gearH: 0 } });
{
  const wk = new OceanWake(), c = craftOf('goose'); let x = -14700;
  for (let k = 0; k < 60 * 8; k++) { const v = Math.min(20, k / 60 * 3); x += v / 60; wk.aircraft(1 / 60, state({ vpos: { x, y: 0.1, z: 7000 }, vel: { x: v, y: 0, z: 0 }, speed: v, throttle: 1 }), c); }
  const f = wk.field;
  check('goose: taking off leaves a foam trail and a ripple V astern', f.foamAt(x - 20, 7000) > 0.2 && f.stats().h > 0.05);
  check('goose: the shader is told the field is live and where it is', wk.uniforms.wakeInfo.value.z === 1 && Math.abs(wk.uniforms.wakeCenter.value.x - x) < 2);
}
{
  const wk = new OceanWake(), c = craftOf('goose');
  for (let k = 0; k < 60 * 3; k++) wk.aircraft(1 / 60, state({ throttle: 1, speed: 0.2 }), c);
  const f = wk.field; let m = 0; for (let a = 3; a < 25; a += 1.25) for (let b = -6; b <= 6; b += 1.25) m = Math.max(m, Math.abs(f.heightAt(-a, b)));
  check('goose: at full throttle on the spot the propellers stir ripples astern', m > 0.004, m.toFixed(4));
}
{
  const wk = new OceanWake(), c = craftOf('ultralight');
  for (let k = 0; k < 60 * 2; k++) wk.aircraft(1 / 60, state({ afloat: false, vpos: { x: k * 0.4, y: 4, z: 0 }, vel: { x: 24, y: 0, z: 0 }, speed: 24, throttle: 0.6 }), c);
  check('low flying: the slipstream dimples the sea under a light aircraft at 4 m', wk.field.stats().h > 0.003 || wk.field.stats().f > 0.05);
}
{
  const wk = new OceanWake(), c = craftOf('goose');
  for (let k = 0; k < 60 * 2; k++) wk.aircraft(1 / 60, state({ afloat: false, vpos: { x: k * 0.6, y: 300, z: 0 }, vel: { x: 36, y: 0, z: 0 }, speed: 36, throttle: 0.7 }), c);
  check('cruising at 1,000 ft: the water is left alone and the field is off', wk.field.stats().h === 0 && wk.field.stats().f === 0 && wk.uniforms.wakeInfo.value.z === 0);
}
{
  const wk = new OceanWake(), c = craftOf('clipper');
  wk.aircraft(1 / 60, state({ throttle: 0 }), c);
  wk.splash(10, 0, 3); wk.splash(5000, 5000, 3);
  check('splash: a ring inside the window is added, one far outside is ignored', wk.field.stats().v > 0.1 && wk.field.foamAt(10, 0) > 0.3 && wk.field.foamAt(5000, 5000) === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
