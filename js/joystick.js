// Joystick + throttle (browser Gamepad API), flown alongside the keyboard.
//
// Made for the Thrustmaster T.Flight Hotas X (USB 044f:b108) but any stick the browser does not call a "standard" game pad
// works: the menu's "Set up axes" learns which axis is which and remembers it for that device.
//
// Things to know about the Gamepad API:
//  - the browser hides the stick until a button on it is pressed;
//  - an axis reads exactly 0 until it first moves, wherever the lever really is. So the first real value is only noted, and
//    the throttle lever takes over from the keyboard when it is MOVED, not merely when it is there.
// Buttons are turned into the same key events the keyboard makes, so main.js needs no second mapping.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Button number as printed on the stick (1 = trigger) -> key code and what it does
export const BUTTONS = {
  1: ['Space', 'Brakes while held'],
  2: ['KeyV', 'Cockpit / chase view'],
  3: ['KeyP', 'Autopilot'],
  4: ['KeyF', 'ASSIST'],
  5: ['KeyG', 'Landing gear'],
  6: ['KeyB', 'Brakes / airbrake on / off'],
  7: ['KeyA', 'Afterburner'],
  8: ['KeyC', 'Next view'],
  9: ['KeyX', 'Zoom out'],
  10: ['KeyZ', 'Zoom in'],
  11: ['KeyD', 'HUD declutter'],
  12: ['Escape', 'Pause (after a crash: fly again)'],
};

// sign: +1 when the axis grows as the stick goes right / back, the lever goes forward, the twist goes right.
// Chromium (Chrome, the desktop app) numbers axes by their USB usage, so the Hotas X has gaps: X 0, Y 1, throttle 2, twist 5,
// rocker 6, hat 9. Firefox and Safari number them in order.
export function defaultLayout(axisCount) {
  const a = (axis, sign = 1) => (axis < axisCount ? { axis, sign } : null);
  return axisCount >= 10
    ? { roll: a(0), pitch: a(1), throttle: a(2, -1), twist: a(5), rocker: a(6), hat: 9 }
    : { roll: a(0), pitch: a(1), throttle: a(2, -1), twist: a(3), rocker: a(4), hat: null };
}

// no response near the centre, then smoothly up to full
export function deadzone(v, dz) {
  const m = Math.abs(v);
  return m <= dz ? 0 : Math.sign(v) * Math.min(1, (m - dz) / (0.98 - dz));
}

// the 8-way hat comes as one axis: -1 = up, then clockwise in steps of 2/7; anything else = released
export function readHat(v) {
  const i = Math.round((v + 1) * 3.5);
  if (!(i >= 0 && i <= 7) || Math.abs(v - (i / 3.5 - 1)) > 0.05) return { x: 0, y: 0 };
  const a = i * Math.PI / 4;
  return { x: Math.round(Math.sin(a)), y: Math.round(Math.cos(a)) };
}

const LEVER_MOVE = 0.03;            // of full travel: more than the lever's jitter
const STORE = 'bermudaSkies.joystick';

export class Joystick {
  constructor({ getPads = () => navigator.getGamepads?.() ?? [], storage = null } = {}) {
    this.getPads = getPads;
    this.storage = storage;
    this.saved = {};
    try { this.saved = JSON.parse(storage?.getItem(STORE) || '{}') || {}; } catch { /* defaults */ }
    this.held = new Set();          // key codes held by buttons
    this.events = [];               // this frame's presses, as input.js events
    this.setup = null;
    this.drop();
  }

  drop() {
    this.id = null; this.layout = null; this.axes = []; this.buttons = [];
    this.roll = this.pitch = this.rudder = this.trim = 0;
    this.lever = null;              // 0..1, null until the lever has reported
    this.leverRef = null;
    this.throttle = null;           // set only in a frame where the lever was moved
    this.hatX = 0;
    this.held.clear();
    this.setup = null;
  }

  get connected() { return this.id !== null; }
  get name() { return (this.id || '').replace(/\s*\(.*\)\s*$/, '').replace(/^[0-9a-f]+-[0-9a-f]+-/i, ''); }

  // call once per frame. Returns 'connected' / 'disconnected' when that changed, else null.
  poll() {
    this.events.length = 0;
    this.throttle = null;
    let pads = [];
    try { pads = [...this.getPads()].filter((p) => p && p.connected !== false && p.mapping !== 'standard' && p.axes.length >= 2); } catch { /* blocked */ }
    const pad = pads.find((p) => p.id === this.id) || pads[0];
    if (!pad) { const was = this.connected; this.drop(); return was ? 'disconnected' : null; }
    let change = null;
    if (pad.id !== this.id) {
      this.drop();
      this.id = pad.id;
      this.layout = { ...defaultLayout(pad.axes.length), ...this.saved[pad.id] };
      change = 'connected';
    }
    this.axes = [...pad.axes];
    const before = this.buttons;
    this.buttons = [...pad.buttons].map((b) => b.pressed);
    // the press that made the browser show us the stick is not a command
    const fresh = this.buttons.map((b, i) => b && !before[i] && !change);

    if (this.setup) { this.stepSetup(fresh.includes(true)); this.held.clear(); this.roll = this.pitch = this.rudder = this.trim = 0; return change; }

    const L = this.layout;
    const get = (m) => (m ? clamp((this.axes[m.axis] ?? 0) * m.sign, -1, 1) : 0);
    this.roll = deadzone(get(L.roll), 0.04);
    this.pitch = deadzone(get(L.pitch), 0.04);
    const twist = deadzone(get(L.twist), 0.1), rocker = deadzone(get(L.rocker), 0.06);
    this.rudder = Math.abs(twist) > Math.abs(rocker) ? twist : rocker;

    if (L.throttle && this.axes[L.throttle.axis]) {          // exactly 0 = not reported yet
      this.lever = clamp(((get(L.throttle) + 1) / 2 - 0.03) / 0.94, 0, 1);
      if (this.leverRef === null) this.leverRef = this.lever;
      const end = (this.lever === 0 || this.lever === 1) && this.lever !== this.leverRef;      // always reach idle and full
      if (end || Math.abs(this.lever - this.leverRef) > LEVER_MOVE) this.throttle = this.leverRef = this.lever;
    }

    const hat = L.hat === null ? { x: 0, y: 0 } : readHat(this.axes[L.hat] ?? 2);
    this.trim = -hat.y;                                       // paraglider trimmers: forward = fast, like [
    if (hat.x && hat.x !== this.hatX) this.press(hat.x > 0 ? 'KeyX' : 'KeyZ');
    this.hatX = hat.x;

    this.held.clear();
    this.buttons.forEach((b, i) => {
      const code = BUTTONS[i + 1]?.[0];
      if (!code || !b) return;
      if (fresh[i]) this.press(code);
      this.held.add(code);
    });
    return change;
  }

  press(code) { this.events.push({ code, shift: false, alt: false, repeat: false }); }

  // a new flight: wait for the lever to move again before it takes over
  newFlight() { this.leverRef = this.lever; this.throttle = null; }

  // ---------- "Set up axes" ----------
  startSetup() { if (this.connected) this.setup = { step: 0, base: this.axes.slice(), found: {} }; }
  get setupStep() { return this.setup ? SETUP[this.setup.step] : null; }
  skipSetup() {
    const step = this.setupStep;
    if (!step) return;
    this.nextSetup(step.id === 'idle' ? 2 : 1);              // no lever: skip both of its steps
  }
  cancelSetup() { this.setup = null; }
  nextSetup(n = 1) {
    const s = this.setup;
    s.step += n;
    s.base = this.axes.slice();
    if (s.step < SETUP.length) return;
    // an axis that was learned for one control must not still drive another by default
    const used = new Set(Object.values(s.found).map((m) => m.axis));
    for (const k of ['roll', 'pitch', 'throttle', 'twist', 'rocker']) {
      if (!s.found[k] && this.layout[k] && used.has(this.layout[k].axis)) this.layout[k] = null;
    }
    Object.assign(this.layout, s.found);
    this.saved[this.id] = this.layout;
    this.save();
    this.setup = null;
    this.lever = this.leverRef = null;
  }
  stepSetup(buttonPressed) {
    const s = this.setup, step = SETUP[s.step];
    if (step.button) { if (buttonPressed) this.nextSetup(); return; }
    const used = new Set(Object.values(s.found).map((m) => m.axis));
    let best = null;
    this.axes.forEach((v, i) => {
      if (i === this.layout.hat || used.has(i)) return;
      if (!s.base[i]) { s.base[i] = v; return; }              // first real value: a starting point, not a movement
      // stick, twist and rocker spring back: only a push away from the centre counts, never the way back to it
      const spring = step.id !== 'throttle';
      if (spring && Math.abs(v) < 0.15) s.base[i] = v || 0.001;
      const d = v - s.base[i];
      if (spring && v * d <= 0) return;
      if (Math.abs(d) > step.travel && (!best || Math.abs(d) > Math.abs(best.d))) best = { i, d };
    });
    if (best) { s.found[step.id] = { axis: best.i, sign: Math.sign(best.d) }; this.nextSetup(); }
  }
  // the panel's "Reverse" buttons: which = 'twist' or 'rocker'
  reverse(which) {
    const m = this.layout?.[which];
    if (!m) return;
    this.layout[which] = { ...m, sign: -m.sign };
    this.saved[this.id] = this.layout;
    this.save();
  }
  resetLayout() {
    if (!this.connected) return;
    delete this.saved[this.id];
    this.save();
    this.layout = defaultLayout(this.axes.length);
    this.lever = this.leverRef = null;
  }
  save() { try { this.storage?.setItem(STORE, JSON.stringify(this.saved)); } catch { /* ignore */ } }
}

export const SETUP = [
  { id: 'roll', travel: 0.6, text: 'Push the stick all the way RIGHT' },
  { id: 'pitch', travel: 0.6, text: 'Pull the stick all the way BACK, towards you' },
  { id: 'idle', button: true, text: 'Pull the throttle all the way BACK, then press any button' },
  { id: 'throttle', travel: 1.2, text: 'Push the throttle all the way FORWARD' },
  { id: 'twist', travel: 0.5, text: 'TWIST the stick to the right (Skip if it is locked)' },
  { id: 'rocker', travel: 0.5, text: 'Press the RIGHT side of the rocker on the throttle (Skip if there is none)' },
];

// Put the joystick on top of what the keys gave (mapKeys): whichever is deflected further wins. Changes and returns k.
// The real stick ignores "Invert pitch", which is about the arrow keys. Roll keeps the aircraft's own limit (paraglider toggles).
export function addJoystick(k, joy, sticks) {
  const more = (a, b) => (Math.abs(b) > Math.abs(a) ? b : a);
  k.pitch = more(k.pitch, joy.pitch * sticks.pitch.max);
  k.roll = more(k.roll, joy.roll * sticks.roll.max);
  k.rudder = more(k.rudder, joy.rudder * sticks.rudder.max);
  k.trim = k.trim || joy.trim;
  // a firm push also disconnects the autopilot, a hand resting on the stick does not
  if (Math.abs(joy.pitch) > 0.2) k.pitchDir = k.pitchDir || Math.sign(joy.pitch);
  if (Math.abs(joy.roll) > 0.2) k.rollDir = k.rollDir || Math.sign(joy.roll);
  return k;
}
