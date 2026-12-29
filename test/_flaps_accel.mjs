// Straight-and-level acceleration through the flap schedule: level at kt0 with the flaps out, take-off power, altitude held by a calm pilot.
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { makePilot } from './_pilot.mjs';
const KT = 1.94384, D = 180 / Math.PI, DT = 1 / 60;
export function accel(id, s0kt, s1kt, { kt0 = 60, thr = 1.0, seconds = 70, patch = null, verbose = false } = {}) {
  const AF = { ...AIRFRAMES[id], flapSpeed: [s0kt / KT, s1kt / KT] };
  if (patch) patch(AF);
  const m = createFlightModel({ groundHeight: () => -60, airframe: AF });
  m.reset({ x: 0, y: 400, z: 0, vz: -kt0 / KT, onGround: false, gearDown: false, throttle: 0.6, trimThrottle: true });
  const s = m.state, fly = makePilot(m, 400);
  const r = { peakA: -99, peakAafter: -99, minY: 0, maxY: 0, tIn: null, tStart: null, reExt: 0, minV: 999, rows: [], warn: 0 };
  let lastF = s.flapExt;
  for (let i = 0; i < 60 * seconds; i++) {
    const th0 = m.__th0 ??= s.throttle;
    m.input.throttle = i < 120 ? th0 : Math.min(thr, th0 + (thr - th0) * (i - 120) / (60 * 6));   // settle 2 s trimmed, then ramp the power up over 6 s
    fly(DT); m.step(DT);
    const t = i * DT, V = s.speed * KT, a = s.aoa * D, dy = s.pos.y - 400;
    if (t > 3) { r.peakA = Math.max(r.peakA, a); r.minY = Math.min(r.minY, dy); r.maxY = Math.max(r.maxY, dy); r.minV = Math.min(r.minV, V); r.warn = Math.max(r.warn, s.stallWarn || 0); }
    if (r.tStart === null && s.flapExt < 0.98) r.tStart = t;
    if (r.tIn === null && s.flapExt < 0.02) r.tIn = t;
    if (s.flapExt > lastF + 1e-4 && t > 3 && V > s0kt) r.reExt++;      // flaps going back OUT while above the schedule's start speed
    lastF = s.flapExt;
    if (verbose && i % 60 === 0) r.rows.push(`${t.toFixed(0).padStart(3)}s V ${V.toFixed(0)} flap ${s.flapExt.toFixed(2)} aoa ${a.toFixed(1)} vy ${s.vel.y.toFixed(1)} dy ${dy.toFixed(1)} pitch ${(s.pitch * D).toFixed(1)}`);
    if (s.crashed) { r.crashed = true; break; }
  }
  r.endV = s.speed * KT; r.endF = s.flapExt;
  return r;
}
if ((process.argv[1] || '').endsWith('_flaps_accel.mjs')) {
  const cases = [['goose', 60, 74], ['goose', 56, 80], ['goose', 58, 78], ['clipper', 82, 121], ['clipper', 58, 82], ['clipper', 60, 84]];
  for (const [id, a, b] of cases) {
    const r = accel(id, a, b, { kt0: id === 'goose' ? 66 : 66 });
    console.log(`${id} ${a}..${b} kt: peak AoA ${r.peakA.toFixed(1)}°  stallWarn ${r.warn.toFixed(2)}  height ${r.minY.toFixed(1)}..${r.maxY.toFixed(1)} m  min V ${r.minV.toFixed(0)} kt  flaps start in ${r.tStart === null ? '-' : r.tStart.toFixed(0) + ' s'}, all in ${r.tIn === null ? 'NEVER (end ' + r.endF.toFixed(2) + ')' : r.tIn.toFixed(0) + ' s'}  re-extended ${r.reExt}x  end ${r.endV.toFixed(0)} kt ${r.crashed ? 'CRASH' : ''}`);
  }
}
