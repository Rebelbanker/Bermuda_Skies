// Level-flight deceleration (idle power, altitude held with the elevator) at a fixed flap setting: where does it stall?
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { makePilot } from './_pilot.mjs';
const KT = 1.94384, D = 180 / Math.PI, DT = 1 / 60;
export function stallRun(id, flap, rate = 0.012) {
  // flaps held by the airframe's own 'auto' logic: a schedule that is always fully out (flap 1) or fully in (flap 0)
  const AF = { ...AIRFRAMES[id], flapSpeed: flap ? [300, 301] : [0, 1] };
  const m = createFlightModel({ groundHeight: () => -60, airframe: AF });
  m.reset({ x: 0, y: 400, z: 0, vz: -105 / KT, onGround: false, gearDown: false, throttle: 0.5, trimThrottle: true });
  const s = m.state;
  const out = { warn: null, depart: null, rows: [] };
  const u0 = s.trim;                                               // trimmed hands-off; now idle power and a slowly increasing back-pressure
  for (let i = 0; i < 60 * 240; i++) {
    m.input.throttle = 0;
    m.input.pitch = Math.min(0.9, rate * i * DT);
    m.step(DT);
    const V = s.speed * KT, a = s.aoa * D;
    if (i % 240 === 0) out.rows.push(`${(i * DT).toFixed(0)}s V ${V.toFixed(0)} aoa ${a.toFixed(1)} vy ${s.vel.y.toFixed(1)} pitch ${(s.pitch * D).toFixed(1)} warn ${(s.stallWarn || 0).toFixed(2)} sf ${(s.stallFactor ?? 1).toFixed(2)} flap ${s.flapExt.toFixed(2)}`);
    if (out.warn === null && (s.stallWarn || 0) > 0.3) out.warn = { V, a };
    if (out.depart === null && (s.stallFactor ?? 1) < 0.7) { out.depart = { V, a }; break; }
  }
  return out;
}
if ((process.argv[1] || '').endsWith('_flaps_stall.mjs')) {
  for (const id of ['goose', 'clipper']) for (const f of [1, 0]) {
    const r = stallRun(id, f);
    console.log(`${id} flaps ${f}: warning at ${r.warn ? r.warn.V.toFixed(0) + ' kt / ' + r.warn.a.toFixed(1) + ' deg' : 'never'}; stalled (stallFactor<0.7) at ${r.depart ? r.depart.V.toFixed(0) + ' kt / ' + r.depart.a.toFixed(1) + ' deg' : 'never'}`);
    if (process.env.V) console.log(r.rows.join('\n'));
  }
}
