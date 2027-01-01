// The joystick reader (js/joystick.js) against a pretend T.Flight Hotas X, numbered the way Chromium numbers it.
import { Joystick, addJoystick, readHat } from '../js/joystick.js';
import { makeSticks, mapKeys } from '../js/controls.js';

let bad = 0, n = 0;
const ok = (c, what) => { n++; if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
const near = (a, b, e = 0.03) => Math.abs(a - b) <= e;

const REST = 0.004, HAT_OFF = 23 / 7;
function rig(store = {}) {
  const pad = { id: 'T.Flight Hotas X (Vendor: 044f Product: b108)', mapping: '', connected: true, axes: Array(10).fill(0), buttons: Array.from({ length: 12 }, () => ({ pressed: false })) };
  const storage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  const box = { pad };
  const joy = new Joystick({ getPads: () => [null, box.pad], storage });
  return { pad, joy, store, box };
}
const press = (r, b) => { r.pad.buttons[b - 1].pressed = true; r.joy.poll(); };
const release = (r, b) => { r.pad.buttons[b - 1].pressed = false; r.joy.poll(); };

{
  const r = rig(), { pad, joy } = r;
  pad.buttons[0].pressed = true;
  ok(joy.poll() === 'connected' && joy.name === 'T.Flight Hotas X', 'seen on the first button press');
  ok(joy.events.length === 0, 'the press that woke it is not a command');
  release(r, 1);
  ok(joy.roll === 0 && joy.pitch === 0 && joy.rudder === 0 && joy.trim === 0 && joy.throttle === null, 'silent axes do nothing');
  pad.axes = [REST, REST, 0.96, 0, 0, REST, REST, 0, 0, HAT_OFF]; joy.poll();
  ok(joy.roll === 0 && joy.pitch === 0 && joy.rudder === 0 && joy.trim === 0, 'centred stick gives exactly 0');
  ok(joy.throttle === null && joy.lever === 0, 'lever noted at idle but does not take over by being there');
  pad.axes[2] = 0.5; joy.poll(); ok(near(joy.throttle, 0.23), 'lever moved: takes over');
  joy.poll(); ok(joy.throttle === null, 'lever still: the keyboard may change the throttle');
  pad.axes[2] = -1; joy.poll(); ok(joy.throttle === 1, 'lever forward = full power');
  pad.axes[2] = -0.95; joy.poll(); pad.axes[2] = 0.96; joy.poll(); ok(joy.throttle === 0, 'lever back = idle');
  joy.newFlight(); joy.poll(); ok(joy.throttle === null, 'new flight: lever waits to be moved');

  const S = makeSticks('jet'), none = () => false;
  pad.axes[0] = 1; pad.axes[1] = 1; pad.axes[5] = -1; joy.poll();
  let k = addJoystick(mapKeys(none, S, 1 / 30, { invertPitch: true }), joy, S);
  ok(k.roll === 1 && k.pitch === 1 && k.rudder === -1, 'right = roll right, back = nose up (also with Invert pitch), twist left = left rudder');
  ok(k.pitchDir === 1 && k.rollDir === 1, 'a firm pull disconnects the autopilot');
  pad.axes[0] = 0.15; pad.axes[1] = REST; joy.poll(); k = addJoystick(mapKeys(none, S, 1, {}), joy, S);
  ok(k.roll > 0.05 && k.rollDir === 0, 'a light touch flies but keeps the autopilot');
  for (let i = 0; i < 30; i++) k = addJoystick(mapKeys((c) => c === 'ArrowLeft', S, 1 / 30), joy, S);
  ok(k.roll === -1, 'the arrow keys still work with the stick near the centre');
  const P = makeSticks('ppg'); pad.axes[0] = 1; joy.poll();
  ok(addJoystick(mapKeys(none, P, 1 / 30), joy, P).roll === 0.65, 'paraglider keeps its toggle limit');
  pad.axes[5] = REST; pad.axes[6] = 1; joy.poll(); ok(joy.rudder === 1, 'the rocker is a rudder too');

  press(r, 5); ok(joy.events.map((e) => e.code).join() === 'KeyG', 'button 5 = gear, once');
  joy.poll(); ok(joy.events.length === 0 && joy.held.has('KeyG'), 'held button does not repeat');
  release(r, 5); ok(!joy.held.size, 'released');
  press(r, 1); ok(joy.held.has('Space'), 'trigger holds the brakes');
  pad.axes[9] = -1; joy.poll(); ok(joy.trim === -1, 'hat forward trims nose down');
  pad.axes[9] = 1 / 7; joy.poll(); ok(joy.trim === 1, 'hat back trims nose up');
  ok(readHat(-3 / 7).x === 1 && readHat(5 / 7).x === -1 && readHat(0).x === 0, 'hat left / right, and not yet reported');
  r.box.pad = null;
  ok(joy.poll() === 'disconnected' && joy.roll === 0 && !joy.held.size && joy.trim === 0, 'unplugged: everything lets go');
}
{
  // set up a stick whose axes are all in other places
  const r = rig(), { pad, joy } = r;
  joy.poll(); joy.startSetup();
  const move = (i, ...vs) => { for (const v of vs) { pad.axes[i] = v; joy.poll(); } };
  move(3, 0.01, 0.4, -0.9); ok(joy.setupStep.id === 'pitch', 'setup: roll found');
  move(3, 0.01); move(4, 0.01, 0.9); ok(joy.setupStep.id === 'idle', 'setup: pitch found');
  move(4, 0.01); move(7, 0.9, -0.97); ok(joy.setupStep.id === 'idle', 'setup: waits for a button at idle');
  press(r, 3); ok(joy.setupStep.id === 'throttle' && !joy.events.length, 'setup: button steps on and is not a command');
  release(r, 3); move(7, 0, 0.97); ok(joy.setupStep.id === 'twist', 'setup: throttle found');
  move(0, 0.01, 0.9); joy.skipSetup();
  ok(!joy.setup, 'setup: finished');
  move(0, 0.01); move(3, -1); ok(joy.roll === 1, 'learned roll, reversed');
  move(7, 0.5, 0.97); ok(joy.throttle === 1, 'learned throttle');
  const again = rig(r.store); again.joy.poll();
  ok(again.joy.layout.roll.axis === 3 && again.joy.layout.twist.axis === 0, 'remembered next time');
  again.joy.resetLayout(); ok(again.joy.layout.roll.axis === 0 && again.store['bermudaSkies.joystick'] === '{}', 'reset');
}
{
  // set-up: a quick press that is first seen half way, then springs back, must not be learned backwards
  const r = rig(), { pad, joy } = r;
  joy.poll(); joy.startSetup();
  const move = (i, ...vs) => { for (const v of vs) { pad.axes[i] = v; joy.poll(); } };
  move(0, 0.7, 1, 0.5, 0.004); ok(joy.setupStep.id === 'roll', 'setup: the way back to the centre is not a movement');
  move(0, 0.5, 1); ok(joy.setup.found.roll.sign === 1, 'setup: the next push is, the right way round');
  joy.cancelSetup();
  pad.axes[0] = 0.004; pad.axes[5] = 1; joy.poll(); const was = joy.rudder;
  joy.reverse('twist'); joy.poll(); ok(was === 1 && joy.rudder === -1, 'Reverse twist');
  const again = rig(r.store); again.pad.axes[5] = 1; again.joy.poll(); ok(again.joy.rudder === -1, 'and it is remembered');
}
console.log(`${n - bad}/${n} joystick checks passed`);
if (bad) process.exit(1);
