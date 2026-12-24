// Straight-and-level flap study (not part of npm test): trimmed AoA vs speed for each flap setting.
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
const KT = 1.94384, D = 180 / Math.PI;
for (const id of ['goose', 'clipper']) {
  const AF = AIRFRAMES[id];
  const m = createFlightModel({ groundHeight: () => -50, airframe: AF });
  m.reset({ x: 0, y: 300, z: 0, vz: -AF.vCruise, onGround: false, gearDown: false, throttle: 0.6 });
  console.log(`\n${id}: stall alpha of the wing section ${(AF.airfoils.wing.aStall * D).toFixed(1)} deg, flapStall ${AF.airfoils.wing.flapStall}, mass ${AF.mass}`);
  console.log('   kt |  flaps 1.0 (alpha / throttle) |  0.5  |  0.0  ');
  for (let kt = 45; kt <= 100; kt += 5) {
    const row = [];
    for (const f of [1, 0.5, 0]) {
      const t = m.solveTrim({ V: kt / KT, gamma: 0, gearDown: false, flapExt: f });
      row.push(`${(t.alpha * D).toFixed(1).padStart(5)}° / ${t.throttle.toFixed(2)}`);
    }
    console.log(`${String(kt).padStart(5)} | ${row.join(' | ')}`);
  }
}
