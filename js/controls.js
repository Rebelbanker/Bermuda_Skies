// Keyboard "joystick": turns on/off arrow keys into a smoothly moving stick, the way the DOS sims
// did it. Holding a key moves the stick towards full deflection at a set rate (a tap = a small
// deflection, a held key = full); letting go recentres it, quickly. Reversing jumps through the
// centre first, so a quick opposite tap checks a roll instead of waiting for the stick to travel.
//
// The flight model then shapes the stick further (expo near the centre, actuator rates, trim), so
// the stick value here is the pilot's hand, not the control surface.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class KeyboardStick {
  // rate: deflection per second while held (1 = full in 1 s); centre: return rate when released
  // max: how far a held key takes the stick (the paraglider's toggles stop short of a spin)
  constructor({ rate = 2, centre = 4, reverse = 8, max = 1 } = {}) {
    this.rate = rate;
    this.centre = centre;
    this.reverse = reverse;
    this.max = max;
    this.value = 0;
  }

  reset() { this.value = 0; }

  // dir: −1, 0 or +1 (which key is held). fast: hold-SHIFT style quicker movement
  update(dir, dt, fast = false) {
    const v = this.value;
    if (dir === 0) {
      // spring back to the centre
      const step = this.centre * dt;
      this.value = Math.abs(v) <= step ? 0 : v - Math.sign(v) * step;
    } else if (v * dir < 0) {
      // reversing: snap through the centre first
      const step = this.reverse * dt;
      this.value = Math.abs(v) <= step ? 0 : v - Math.sign(v) * step;
    } else {
      const lim = this.max;
      this.value = Math.abs(v) > lim ? v : clamp(v + dir * this.rate * (fast ? 2 : 1) * dt, -lim, lim);
    }
    return this.value;
  }
}

// One set of sticks per aircraft kind. Rates chosen so a tap gives a few degrees of bank / a
// fraction of a g, and a held key reaches full deflection in about half a second (roll) to a second
// (pitch). The paraglider's "stick" is the pilot's hands on the brake toggles and the speed bar.
export function makeSticks(kind) {
  if (kind === 'ppg') {
    return {
      pitch: new KeyboardStick({ rate: 1.6, centre: 2.5, reverse: 4 }),     // brakes / speed bar
      // toggles: a held ← / → turns (about 2/3 toggle); a spin needs both ↓ and the toggle
      roll: new KeyboardStick({ rate: 1.5, centre: 2.5, reverse: 4, max: 0.65 }),
      rudder: new KeyboardStick({ rate: 2, centre: 2, reverse: 4 }),        // weight shift
    };
  }
  return {
    pitch: new KeyboardStick({ rate: kind === 'jet' ? 1.4 : 1.6, centre: 4, reverse: 8 }),
    roll: new KeyboardStick({ rate: 3, centre: 6, reverse: 10 }),
    rudder: new KeyboardStick({ rate: 3, centre: 5, reverse: 8 }),
  };
}

// The key -> control mapping shared by the game (main.js) and the headless tests:
// isDown(code) tells which keys are held. ↑ = stick FORWARD (nose down), ↓ = stick BACK (nose up);
// invertPitch swaps them. [ / ] trim nose down / up, and SHIFT + ↑ / ↓ trims instead of moving the
// stick. Q / E = rudder (paraglider: weight shift). Returns the inputs for the flight model plus
// which way the pitch / roll keys are pushing (for the autopilot disconnect).
export function mapKeys(isDown, sticks, dt, { invertPitch = false, autoTrim = false } = {}) {
  let up = isDown('ArrowUp'), down = isDown('ArrowDown');
  if (invertPitch) [up, down] = [down, up];
  let trimDir = (isDown('BracketRight') ? 1 : 0) - (isDown('BracketLeft') ? 1 : 0);
  if (autoTrim) trimDir = 0;                     // the aircraft trims itself: no trim keys, SHIFT + arrow = plain stick
  else if ((isDown('ShiftLeft') || isDown('ShiftRight')) && (up || down)) {
    trimDir += (down ? 1 : 0) - (up ? 1 : 0);
    up = down = false;
  }
  const pitchDir = (down ? 1 : 0) - (up ? 1 : 0);
  const rollDir = (isDown('ArrowRight') ? 1 : 0) - (isDown('ArrowLeft') ? 1 : 0);
  const rudderDir = (isDown('KeyE') ? 1 : 0) - (isDown('KeyQ') ? 1 : 0);
  return {
    pitch: sticks.pitch.update(pitchDir, dt),
    roll: sticks.roll.update(rollDir, dt),
    rudder: sticks.rudder.update(rudderDir, dt),
    trim: clamp(trimDir, -1, 1),
    pitchDir, rollDir,
  };
}
