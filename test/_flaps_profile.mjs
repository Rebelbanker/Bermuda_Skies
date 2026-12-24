// AoA in trimmed level flight along a flap schedule, against the stall warning angle.
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
const KT = 1.94384, D = 180 / Math.PI;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const WARN = { goose: 10.5, clipper: 12.0 }, STALL = { goose: 12.5, clipper: 13.8 };
export function profile(id, s0kt, s1kt, from = 56, to = 100) {
  const AF = AIRFRAMES[id], m = createFlightModel({ groundHeight: () => -60, airframe: AF });
  m.reset({ x: 0, y: 300, z: 0, vz: -AF.vCruise, onGround: false, gearDown: false, throttle: 0.6 });
  const out = []; let worst = -99;
  for (let kt = from; kt <= to; kt += 2) {
    const f = 1 - sstep(s0kt, s1kt, kt), a = m.solveTrim({ V: kt / KT, gamma: 0, gearDown: false, flapExt: f }).alpha * D;
    out.push({ kt, f, a }); if (kt >= 64) worst = Math.max(worst, a);
  }
  return { out, worst };
}
if ((process.argv[1] || '').endsWith('_flaps_profile.mjs')) {
  const cases = process.argv.slice(2).length ? [process.argv.slice(2)] : [['goose', 60, 74], ['goose', 56, 80], ['clipper', 82, 121], ['clipper', 56, 82], ['clipper', 60, 84]];
  for (const [id, a, b] of cases) {
    const { out, worst } = profile(id, +a, +b);
    console.log(`\n${id} schedule ${a}..${b} kt   (stall warning at ${WARN[id]} deg, stall ${STALL[id]} deg)  worst alpha at >=64 kt: ${worst.toFixed(1)}`);
    console.log(out.filter((_, i) => i % 2 === 0).map(o => `${o.kt}kt f${o.f.toFixed(2)} ${o.a.toFixed(1)}°`).join('  '));
  }
}
