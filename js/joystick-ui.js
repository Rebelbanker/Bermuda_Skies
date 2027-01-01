// The menu's joystick panel: is it seen, does every axis and button do the right thing, and "Set up axes".
import { BUTTONS } from './joystick.js';

const byId = (id) => document.getElementById(id);

export class JoystickPanel {
  constructor(joy) {
    this.joy = joy;
    this.el = Object.fromEntries(['joyStatus', 'joyLive', 'joyRoll', 'joyPitch', 'joyThrottle', 'joyRudder', 'joyButton', 'joyAsk', 'joySetup', 'joySkip', 'joyReset', 'joyRevTwist', 'joyRevRocker'].map((k) => [k, byId(k)]));
    byId('joyButtons').innerHTML = Object.entries(BUTTONS).map(([n, [, what]]) => `<span><b>${n}</b></span><span>${what}</span>`).join('');
    const click = (k, f) => this.el[k].addEventListener('click', () => { f(); this.el[k].blur(); });
    click('joySetup', () => (joy.setup ? joy.cancelSetup() : joy.startSetup()));
    click('joySkip', () => joy.skipSetup());
    click('joyReset', () => joy.resetLayout());
    click('joyRevTwist', () => joy.reverse('twist'));
    click('joyRevRocker', () => joy.reverse('rocker'));
    this.lastButton = '';
  }

  update() {
    const { joy, el } = this;
    const text = (n, t) => { if (n.textContent !== t) n.textContent = t; };
    text(el.joyStatus, joy.connected ? `${joy.name} connected` : 'None seen yet. Plug it in, click this window, then press any button on the stick.');
    el.joyLive.classList.toggle('hidden', !joy.connected);
    if (!joy.connected) { this.lastButton = ''; return; }
    const bar = (n, v) => { n.style.left = `${Math.min(0.5, 0.5 + v / 2) * 100}%`; n.style.width = `${Math.abs(v) * 50}%`; };
    bar(el.joyRoll, joy.roll); bar(el.joyPitch, joy.pitch); bar(el.joyRudder, joy.rudder);
    el.joyThrottle.style.left = '0'; el.joyThrottle.style.width = `${(joy.lever ?? 0) * 100}%`;
    const i = joy.buttons.lastIndexOf(true);
    if (i >= 0) this.lastButton = `Button ${i + 1}: ${BUTTONS[i + 1]?.[1] ?? 'not used'}`;
    text(el.joyButton, this.lastButton || 'Press a button to see what it does');
    const step = joy.setupStep;
    text(el.joyAsk, step ? step.text : '');
    el.joyAsk.classList.toggle('hidden', !step);
    el.joySkip.classList.toggle('hidden', !step);
    for (const k of ['joyReset', 'joyRevTwist', 'joyRevRocker']) el[k].classList.toggle('hidden', !!step);
    text(el.joySetup, step ? 'Cancel' : 'Set up axes');
  }
}
