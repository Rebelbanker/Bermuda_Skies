// A calm test pilot for the flap studies: holds altitude. Outer loop: height error -> vertical-speed command -> pitch-attitude reference (slow
// integrator + proportional); inner loop: pitch attitude with rate damping (the same inner loop the seaplane take-off tests use).
const D = 180 / Math.PI;
export function makePilot(m, y0, { kp = 1.5, ki = 0.4, hGain = 0.1 } = {}) {
  const s = m.state; let ref = s.pitch * D;
  return function fly(dt) {
    const vyCmd = Math.max(-2.5, Math.min(2.5, hGain * (y0 - s.pos.y)));
    const ev = vyCmd - s.vel.y;
    ref = Math.max(-15, Math.min(25, ref + ki * ev * dt));
    const tgt = ref + kp * ev;
    m.input.pitch = Math.max(-0.6, Math.min(0.9, 0.25 * (tgt - s.pitch * D) - 0.5 * s.omega.x));
  };
}
