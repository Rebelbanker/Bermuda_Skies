// The insides of the Goose, the Clipper and the ultralight. The shapes come from Blender (tools/blender/cockpits.py, modelled from
// period photographs); this file gives them their dial scales and engines and moves the wheels and levers with the controls.
//
// Each builder adds the cockpit to `cg` (shown only in the F1 view) and returns { gaugeTexture, paintGauges(s), update(s, dt),
// setVisible(v), setGear(t) }. main.js calls paintGauges about 30 times a second while the cockpit is in view.

import { buildCabin, tilt } from './cabin.js';
import { kit } from './dialset.js';
import { EngineSim } from './gauges.js';
import GOOSE from './models/cockpit_goose.js';
import CLIPPER from './models/cockpit_clipper.js';
import ULTRALIGHT from './models/cockpit_ultralight.js';

const { simple, vsi, altimeter, wrap, txt, engAt, ball, wings, bankRing, bankPointer, attKey, card, plane, slip, disc, tick, clamp, colors: C } = kit;

// ---- dials the propeller aircraft share; `n`: suffix in the dial names for engine 1, 2, ...
const asi = (o) => simple({ max: o.max, major: o.step, minor: o.step / 2, lab: o.step * 2, title: 'KNOTS', arcs: [[o.vs1, o.vno, C.GREEN], [o.vno, o.vne, C.YEL], [o.vne, o.max, C.RED]] }, (s) => s.speedKt);
const adi = { key: (s) => attKey(s), whole(c, R, s) { disc(c, R, C.FACE); ball(c, R, s, { span: 38 }); bankRing(c, R); bankPointer(c, R, s.rollDeg || 0); wings(c, R); } };
const dg = { key: (s) => Math.round(s.heading * 2), face: (c, R) => disc(c, R, C.FACE), live(c, R, s) { card(c, R, s.heading); plane(c, R); c.fillStyle = C.ORANGE; c.beginPath(); c.moveTo(0, -R * 0.74); c.lineTo(-R * 0.07, -R * 0.95); c.lineTo(R * 0.07, -R * 0.95); c.fill(); } };
const turn = {
  key: (s) => `${Math.round((s.turn || 0) * 400)}|${Math.round((s.slip || 0) * 25)}`,
  face(c, R) { disc(c, R, C.FACE); txt(c, 'L', -R * 0.62, -R * 0.42, R * 0.24); txt(c, 'R', R * 0.62, -R * 0.42, R * 0.24); for (const a of [-90, 90, -110, 110]) tick(c, R, a, 0.78, 0.95, Math.abs(a) === 90 ? 0.07 : 0.05); txt(c, 'TURN', 0, -R * 0.66, R * 0.17, C.DIM); },
  live(c, R, s) {                                            // the little aeroplane banks with the rate of turn: wing tip on the lower mark = 3 deg/s
    c.save(); c.rotate(-clamp((s.turn || 0) / 0.0524, -1.7, 1.7) * 20 * Math.PI / 180); c.fillStyle = C.WHITE;
    c.fillRect(-R * 0.68, -R * 0.045, R * 1.36, R * 0.09); c.beginPath(); c.arc(0, 0, R * 0.13, 0, 7); c.fill(); c.fillRect(-R * 0.04, -R * 0.34, R * 0.08, R * 0.3); c.fillRect(-R * 0.18, -R * 0.30, R * 0.36, R * 0.06); c.restore();
    slip(c, 0, R * 0.56, R * 0.95, R * 0.24, s.slip);
  },
};
const tach = (i, o) => simple({ max: o.max, major: o.step, minor: o.step / 2, lab: o.lab || o.step, div: 100, title: o.title || `RPM ${i + 1}`, arcs: [[o.g0, o.g1, C.GREEN], [o.red, o.max, C.RED]] }, engAt(i, 'rpm'));
const map = (i, o) => simple({ min: 10, max: 50, major: 10, minor: 5, title: `MAP ${i + 1}`, arcs: [[o.g0, o.g1, C.GREEN], [o.g1, 50, C.RED]] }, engAt(i, 'map'));
const cht = (i, hot = 232, title) => simple({ max: 300, major: 100, minor: 50, title: title || `CYL ${i + 1}`, arcs: [[100, hot, C.GREEN], [260, 300, C.RED]] }, engAt(i, 'cht'));
const oil = simple({ max: 150, major: 50, minor: 25, title: 'OIL', arcs: [[60, 100, C.GREEN], [0, 30, C.RED]] }, engAt(0, 'oilP'));
const fuelP = simple({ max: 30, major: 10, minor: 5, title: 'FUEL', arcs: [[12, 20, C.GREEN]] }, (s) => (s.dead ? 0 : 16));

const attach = (cg, cabin) => { for (const n of Object.values(cabin.nodes)) if (!n.parent || n.parent === cabin.root) cg.add(n); };
// both wheels turn with the ailerons and move fore and aft with the elevator
function wheels(N, f) {
  for (const s of ['L', 'R']) { tilt(N['yoke' + s], (f.e || 0) * 0.13); N['wheel' + s].rotation.z = -(f.a || 0) * 0.85; }
}

export function buildGooseDeck(cg) {
  const eng = new EngineSim(2, { idle: 650, max: 2300, mapIdle: 14, mapMax: 34, chtHot: 205 });
  const rpm = { max: 3000, step: 500, lab: 1000, g0: 1200, g1: 2100, red: 2300 }, mp = { g0: 18, g1: 34 };
  const painters = {
    asi: asi({ max: 200, step: 20, vs1: 58, vno: 140, vne: 175 }), oadi: adi, oalt: altimeter(), ovsi: vsi(2000, 1000), tc: turn, dg,
    tach1: tach(0, rpm), tach2: tach(1, rpm), map1: map(0, mp), map2: map(1, mp), cht1: cht(0), cht2: cht(1), oilp: oil, fuelp: fuelP,
    wheels: wrap({                                           // the wheels indicator: the lamp that matters most in an amphibian
      key: (s) => `${s.gear < 0.03 ? 0 : s.gear > 0.97 ? 2 : 1}|${s.flap > 0.1}`,
      whole(c, w, h, s) {
        c.fillStyle = '#0d1115'; c.fillRect(-w / 2, -h / 2, w, h);
        const st = s.gear < 0.03 ? 0 : s.gear > 0.97 ? 2 : 1, T = ['DOWN', 'MOVING', 'UP'];
        [C.GREEN, C.YEL, '#7fc4f0'].forEach((col, i) => { const x = (-0.34 + i * 0.225) * w; c.fillStyle = i === st ? col : '#2b323a'; c.beginPath(); c.arc(x, -h * 0.16, h * 0.17, 0, 7); c.fill(); });
        txt(c, 'WHEELS ' + T[st], -w * 0.115, h * 0.26, h * 0.24);
        c.fillStyle = s.flap > 0.1 ? C.ORANGE : '#2b323a'; c.beginPath(); c.arc(w * 0.35, -h * 0.16, h * 0.17, 0, 7); c.fill(); txt(c, 'FLAP', w * 0.35, h * 0.26, h * 0.24);
      } }),
  };
  const cabin = buildCabin(GOOSE, { painters, px: 1900, glow: 0.4 });
  attach(cg, cabin);
  return {
    gaugeTexture: null,
    paintGauges: (s) => cabin.paint({ ...s, eng }),
    setVisible() {}, setGear() {},
    update(s, dt) {
      eng.step(s.throttle || 0, dt, s.speed || 0, !!s.crashed);
      wheels(cabin.nodes, s.surf || {});
      tilt(cabin.nodes.throttle, ((s.throttle || 0) - 0.5) * 0.9);       // they hang from the roof: knob forward = more power
      tilt(cabin.nodes.props, 0.3);
    },
  };
}

export function buildClipperDeck(cg) {
  const eng = new EngineSim(4, { idle: 650, max: 2300, mapIdle: 14, mapMax: 38, chtHot: 225 });
  const rpm = { max: 3000, step: 500, lab: 1000, g0: 1200, g1: 2200, red: 2400 }, mp = { g0: 20, g1: 40 };
  const painters = { asi: asi({ max: 200, step: 20, vs1: 66, vno: 150, vne: 185 }), oadi: adi, oalt: altimeter(), ovsi: vsi(2000, 1000), tc: turn, dg, oilp: oil, fuelp: fuelP };
  for (let i = 0; i < 4; i++) Object.assign(painters, { [`tach${i + 1}`]: tach(i, rpm), [`map${i + 1}`]: map(i, mp), [`cht${i + 1}`]: cht(i) });
  const cabin = buildCabin(CLIPPER, { painters, px: 950, glow: 0.4 });
  attach(cg, cabin);
  return {
    gaugeTexture: null,
    paintGauges: (s) => cabin.paint({ ...s, eng }),
    setVisible() {},
    update(s, dt) {
      eng.step(s.throttle || 0, dt, s.speed || 0, !!s.crashed);
      wheels(cabin.nodes, s.surf || {});
      tilt(cabin.nodes.throttle, (0.5 - (s.throttle || 0)) * 0.7);
    },
  };
}

export function buildUltralightPod(cg) {
  const painters = {
    uasi: asi({ max: 80, step: 10, vs1: 26, vno: 55, vne: 66 }), ualt: altimeter(), uvsi: vsi(1000, 100), tc: turn,
    utach: tach(0, { max: 7000, step: 1000, g0: 2600, g1: 6000, red: 6500, title: 'RPM' }), ucht: cht(0, 200, 'CYL'),
  };
  const cabin = buildCabin(ULTRALIGHT, { painters, px: 2300 });
  attach(cg, cabin);
  let t = 0;
  return {
    gaugeTexture: null,
    paintGauges: cabin.paint,                                // the engine readings come from main.js (GaugePanel's EngineSim)
    setVisible() {},
    update(s, dt) {
      t += dt;
      tilt(cabin.nodes.throttle, (0.5 - (s.throttle || 0)) * 0.9);
      if (cabin.nodes.string) { cabin.nodes.string.rotation.y = Math.sin(t * 9) * 0.08; cabin.nodes.string.rotation.x = Math.sin(t * 6.3) * 0.04; }
    },
  };
}
