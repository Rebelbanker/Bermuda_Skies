// Earliest safe retraction: at each speed, the smallest flap setting that keeps the trimmed level-flight angle of attack at or below LIMIT.
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
const KT = 1.94384, D = 180 / Math.PI;
const LIMIT = { goose: Number(process.env.GL || 8.5), clipper: Number(process.env.CL || 9.5) };
for (const id of ['goose', 'clipper']) {
  const AF = AIRFRAMES[id];
  const m = createFlightModel({ groundHeight: () => -60, airframe: AF });
  m.reset({ x: 0, y: 300, z: 0, vz: -AF.vCruise, onGround: false, gearDown: false, throttle: 0.6 });
  console.log(`\n${id}: alpha limit ${LIMIT[id]} deg   (now: flapSpeed ${JSON.stringify(AF.flapSpeed)} m/s = ${(AF.flapSpeed[0] * KT).toFixed(0)}..${(AF.flapSpeed[1] * KT).toFixed(0)} kt)`);
  const rows = [];
  for (let kt = 62; kt <= 100; kt += 2) {
    const V = kt / KT; let lo = 0, hi = 1;
    const alphaAt = (f) => m.solveTrim({ V, gamma: 0, gearDown: false, flapExt: f }).alpha * D;
    let fmin;
    if (alphaAt(0) <= LIMIT[id]) fmin = 0; else if (alphaAt(1) > LIMIT[id]) fmin = 1;
    else { for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (alphaAt(mid) > LIMIT[id]) lo = mid; else hi = mid; } fmin = hi; }
    rows.push([kt, fmin]);
  }
  console.log(rows.map(([k, f]) => `${k}kt:${f.toFixed(2)}`).join('  '));
  // the sstep schedule that sits just on or above that curve
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let best = null;
  for (let s0 = 50; s0 <= 90; s0 += 1) for (let s1 = s0 + 4; s1 <= 110; s1 += 1) {
    if (rows.every(([k, f]) => 1 - sstep(s0, s1, k) >= f - 1e-6)) { const cost = s0 + s1; if (!best || cost < best.cost) best = { s0, s1, cost }; }
  }
  console.log('earliest sstep schedule that stays on the safe side everywhere:', best ? `${best.s0}..${best.s1} kt = [${(best.s0 / KT).toFixed(1)}, ${(best.s1 / KT).toFixed(1)}] m/s` : 'none');
}
