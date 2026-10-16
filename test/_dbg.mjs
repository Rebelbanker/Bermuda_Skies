import { createFlightModel } from '../js/flightModel.js';
const model = createFlightModel({ groundHeight: () => 0.5 });
model.reset({ x: 0, y: 500, z: 0, vz: -280, yaw: 0, onGround: false, gearDown: false, throttle: 0.35 });
const dt = 1/120;
for (let i = 0; i < 120*20; i++) {
  const t = i*dt;
  model.input.throttle = 0.35;
  model.input.pitch = (t > 8 && t < 8.3) ? 1 : 0;
  model.step(dt);
  if (i % 12 === 0) {
    const s = model.state;
    console.log(t.toFixed(1),
      'V', s.speed.toFixed(1),
      'aoa', s.aoa.toFixed(3),
      'vy', s.vel.y.toFixed(1),
      'y', s.pos.y.toFixed(0),
      'pitch', (Math.asin(s.q.x*2*s.q.w)*180/Math.PI).toFixed(1),
      'crashed', s.crashed, s.crashReason);
  }
}
