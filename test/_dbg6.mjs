import { createFlightModel } from '../js/flightModel.js';
const model = createFlightModel({ groundHeight: () => 0.5 });
model.reset({ x: 0, y: 60, z: 0, vz: -80, vy: -4, yaw: 0, onGround: false, gearDown: false, throttle: 0.4 });
const dt = 1/120;
let lastT = -1;
for (let i = 0; i < 16/dt; i++) {
  const t = i*dt;
  model.step(dt);
  if (Math.floor(t) !== lastT && Math.floor(t) % 2 === 0) {
    lastT = Math.floor(t);
    const s = model.state;
    console.log(`t=${t.toFixed(0)} y=${s.pos.y.toFixed(1)} v=${s.speed.toFixed(1)} vy=${s.vel.y.toFixed(2)} aoa=${(s.aoa*57.3).toFixed(1)} crash=${s.crashed}`);
  }
  if (model.state.crashed) {
    console.log(`CRASH at t=${t.toFixed(2)} reason=${model.state.crashReason}`);
    break;
  }
}
