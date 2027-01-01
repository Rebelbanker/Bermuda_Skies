// Headless "keyboard pilot": flies the flight model through the same key mapping and keyboard
// joystick the game uses (js/controls.js), stepping like window.__bs.advance (1/30 s). Lets the tests
// check that what a player can do with the keys — taps, holds, trim, ASSIST — flies properly.
import { createFlightModel } from '../js/flightModel.js';
import { AIRFRAMES } from '../js/airframes.js';
import { makeSticks, mapKeys } from '../js/controls.js';

export const KT = 1.94384, FT = 3.28084, FPM = 196.85, D = 180 / Math.PI;

export class KeyPilot {
  constructor(id, init, { groundHeight = () => -200, waterLevel = 0, assist = false } = {}) {
    this.id = id;
    this.model = createFlightModel({ groundHeight, airframe: AIRFRAMES[id], waterLevel });
    this.model.reset(init);
    this.s = this.model.state;
    this.jetLike = AIRFRAMES[id].kind === 'jet';
    this.sticks = makeSticks(AIRFRAMES[id].kind);
    this.held = new Set();
    this.throttle = this.s.throttle;
    this.assist = assist;
    this.autopilot = false;
    this.t = 0;
    this.log = null;            // optional (pilot, t) => void after every step
  }
  get input() { return this.model.input; }
  // one game tick (main.js readControls + model.step)
  tick(dt = 1 / 30) {
    const k = mapKeys((c) => this.held.has(c), this.sticks, dt, { autoTrim: this.id !== 'ppg' });
    const inp = this.model.input;
    inp.pitch = k.pitch; inp.roll = k.roll; inp.rudder = k.rudder; inp.trim = k.trim; inp.autoTrim = this.id !== 'ppg';
    if (this.autopilot && (k.pitchDir || k.rollDir)) this.autopilot = false;
    if (this.s.onGround) this.autopilot = false;
    const apWas = inp.autopilot;
    inp.autopilot = this.autopilot;
    if (apWas && !this.autopilot && !this.jetLike) this.throttle = Math.round(this.s.throttle * 100) / 100;
    if (!this.autopilot || this.jetLike) inp.throttle = this.throttle;
    inp.assist = this.assist;
    this.model.step(dt);
    this.t += dt;
    if (this.log) this.log(this, this.t);
  }
  advance(secs, dt = 1 / 30) {
    const n = Math.max(1, Math.round(secs / dt));
    for (let i = 0; i < n && !this.s.crashed; i++) this.tick(dt);
    return this;
  }
  // hold keys for `secs` (then release them)
  hold(keys, secs) {
    const ks = Array.isArray(keys) ? keys : [keys];
    for (const k of ks) this.held.add(k);
    this.advance(secs);
    for (const k of ks) this.held.delete(k);
    return this;
  }
  down(...keys) { for (const k of keys) this.held.add(k); return this; }
  up(...keys) { for (const k of keys) this.held.delete(k); return this; }
  // hold keys until cond() (or `max` seconds); returns true if cond was met
  holdUntil(keys, cond, max = 30) {
    const ks = Array.isArray(keys) ? keys : [keys];
    for (const k of ks) this.held.add(k);
    let ok = false;
    for (let t = 0; t < max && !this.s.crashed; t += 1 / 30) { this.tick(); if (cond(this)) { ok = true; break; } }
    for (const k of ks) this.held.delete(k);
    return ok;
  }
  until(cond, max = 30) {
    for (let t = 0; t < max && !this.s.crashed; t += 1 / 30) { this.tick(); if (cond(this)) return true; }
    return false;
  }
  fullPower() { this.throttle = 1; return this; }
  idle() { this.throttle = 0; return this; }
  setThrottle(x) { this.throttle = x; return this; }
  gear() { if (!(this.s.onGround && this.s.gearDown)) this.s.gearDown = !this.s.gearDown; return this; }
  ap() { if (this.autopilot) this.autopilot = false; else if (!this.s.onGround) this.autopilot = true; return this; }
  get kt() { return this.s.speed * KT; }
  get ft() { return this.s.pos.y * FT; }
  get fpm() { return this.s.vel.y * FPM; }
  get bank() { return this.s.bank * D; }
  get pitch() { return this.s.pitch * D; }
  get gamma() { return this.s.gamma * D; }
  get hdg() { return ((this.s.heading * D) % 360 + 360) % 360; }
}
