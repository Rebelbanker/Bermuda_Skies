// Full water take-off and climb-out on the real airframes: when do the flaps come in, and what does the angle of attack do?
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
const KT = 1.94384, D = 180 / Math.PI, DT = 1 / 60;
export function takeoff(id, patch = null, rot = id === 'goose' ? 28 : 31) {
  const AF = { ...AIRFRAMES[id] }; if (patch) patch(AF);
  const m = createFlightModel({ groundHeight: () => -35, airframe: AF });
  m.reset({ x: 0, y: 0, z: 0, yaw: 0, onGround: true, gearDown: false, throttle: 0 });
  const s = m.state; m.input.throttle = 1;
  const r = { lift: null, fStart: null, fIn: null, peakA: -99, minVy: 0, y30: null, reExt: 0, rows: [] };
  let last = 1;
  for (let i = 0; i < 60 * 150; i++) {
    const tgt = s.speed < 8 ? 0 : s.speed < rot ? 5 : (r.lift ? 10 : 9);
    m.input.pitch = Math.max(-0.5, Math.min(0.8, 0.25 * (tgt - s.pitch * D) - 0.5 * s.omega.x));
    m.step(DT);
    const t = i * DT, V = s.speed * KT;
    if (!r.lift && !s.onGround) r.lift = { t, V, d: Math.hypot(s.pos.x, s.pos.z) };
    if (r.lift) {
      const tt = t - r.lift.t;
      r.peakA = Math.max(r.peakA, s.aoa * D);
      if (tt > 1) r.minVy = Math.min(r.minVy, s.vel.y);
      if (r.fStart === null && s.flapExt < 0.98) r.fStart = tt;
      if (r.fIn === null && s.flapExt < 0.02) r.fIn = tt;
      if (s.flapExt > last + 1e-4 && r.fStart !== null) r.reExt++;
      if (r.y30 === null && s.pos.y > 30) r.y30 = { tt, V };
      if (i % 120 === 0 && tt < 40) r.rows.push(`${tt.toFixed(0).padStart(3)}s V ${V.toFixed(0)} flap ${s.flapExt.toFixed(2)} aoa ${(s.aoa * D).toFixed(1)} vy ${s.vel.y.toFixed(1)} h ${s.pos.y.toFixed(0)}`);
      if (tt > 45) break;
    }
    last = s.flapExt;
    if (s.crashed) { r.crash = s.crashReason; break; }
  }
  r.endH = s.pos.y; r.endV = s.speed * KT;
  return r;
}
if ((process.argv[1] || '').endsWith('_flaps_takeoff.mjs')) {
  const f = (r) => `lift-off ${r.lift ? r.lift.V.toFixed(0) + ' kt at ' + r.lift.t.toFixed(0) + ' s' : 'NO'}; flaps start in ${r.fStart === null ? '-' : r.fStart.toFixed(1) + ' s'} after lift-off, all in ${r.fIn === null ? 'NOT within 45 s' : r.fIn.toFixed(1) + ' s'}; peak AoA ${r.peakA.toFixed(1)}°; worst sink after 1 s ${r.minVy.toFixed(1)} m/s; re-extended ${r.reExt}x; reaches 30 m ${r.y30 ? 'after ' + r.y30.tt.toFixed(1) + ' s at ' + r.y30.V.toFixed(0) + ' kt' : 'not within 45 s'}; at 45 s: ${r.endH.toFixed(0)} m, ${r.endV.toFixed(0)} kt ${r.crash ? 'CRASH ' + r.crash : ''}`;
  for (const id of ['goose', 'clipper']) {
    console.log(`\n${id}  NOW (flapSpeed ${JSON.stringify(AIRFRAMES[id].flapSpeed)})\n  ${f(takeoff(id))}`);
    const old = id === 'goose' ? [31, 38] : [42, 62];
    console.log(`${id}  OLD schedule ${JSON.stringify(old)} with the new logic\n  ${f(takeoff(id, (AF) => { AF.flapSpeed = old; if (id === 'clipper') AF.flapRate = undefined; }))}`);
    if (process.env.V) console.log(takeoff(id).rows.join('\n'));
  }
}
