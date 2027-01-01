// Bermuda Skies — airframe descriptions for the unified 6-DoF flight model (js/flightModel.js).
//
// Everything is in the 3D model's own coordinates (metres; +X right, +Y up, −Z forward), so the aerodynamic
// surfaces, wheels and wing tips line up with what you see. `cg` is the centre of gravity in the same
// coordinates; the engine rotates the aircraft about it.
//
// Surfaces are strips of a wing / tail / fin / paraglider canopy:
//   pos       aerodynamic centre (¼ chord) of the strip      area, chord   m², m
//   side      +1 right, −1 left (mirrors sweep / dihedral)    incidence     rad, nose-up rigging angle
//   sweep     rad (¼-chord sweep back)                        dihedral      rad (negative = anhedral / arc)
//   vertical  true for a fin (normal points right)            airfoil       key into `airfoils`
//   controls  [{ ctl, gain (rad of effective AoA per unit input), drag, cm }]
//             ctl: e (elevator), a (aileron), r (rudder), flap, brakeL / brakeR / bar / trimmer (paraglider)
//   downwash  the tail sits in the wing's downwash            blank         { a1, a2, depth }: tail / fin
//             lose up to `depth` of their dynamic pressure as the fuselage AoA goes from a1 to a2 (the
//             stalled wing's wake in a spin)                 slip          share of the propeller slipstream
// Airfoils (per-strip, already 3-D: lift slope `a` includes the wing's aspect ratio):
//   a (/rad)  a0 zero-lift AoA  aStall / aStallNeg  stallWidth  cn90 (flat-plate normal force)  cd0  e  ar
//   cm0  clCap  tauSep / tauAtt (flow separation / re-attachment lag, in chord lengths travelled)
//   cpShift (post-stall centre-of-pressure shift -> nose-down moment)  flapStall (share of a control
//   deflection the stall angle "sees": lower = flaps raise CLmax more)

const D = Math.PI / 180;

// trapezoid wing helper: splits a semi-span into strips, mirrored left / right
function wingStrips({ name, y, x0, x1, cRoot, cTip, zLERoot, zLETip, n, airfoil, dihedral = 0, incRoot = 0, incTip = 0, sweep = 0, controls = () => [], kind = 'wing' }) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const xa = x0 + (x1 - x0) * i / n, xb = x0 + (x1 - x0) * (i + 1) / n, xm = (xa + xb) / 2;
    const t = (xm - x0) / (x1 - x0);
    const c = cRoot + (cTip - cRoot) * t;
    const zle = zLERoot + (zLETip - zLERoot) * t;
    for (const side of [1, -1]) {
      out.push({
        name: `${name}${side > 0 ? 'R' : 'L'}${i}`, kind, side,
        pos: [side * xm, y + Math.abs(xm) * Math.tan(dihedral), zle + 0.25 * c],
        area: (xb - xa) * c, chord: c, ar: undefined,
        incidence: incRoot + (incTip - incRoot) * t, sweep, dihedral,
        airfoil, controls: controls(i, side, n),
      });
    }
  }
  return out;
}

// =============================================================================================
// DORNIER ALPHA JET (game version: + afterburner). 5,200 kg trainer weight, 17.4 m² wing,
// 2 × Larzac 04 = 26.5 kN. Clean stall ~125 kt, gear + flaps ~105 kt; ~210°/s roll at 300 kt.
// =============================================================================================
export const ALPHA_JET = {
  id: 'jet', kind: 'jet', name: 'Alpha Jet',
  mass: 5200,
  inertia: { x: 28000, y: 30000, z: 12000 },         // pitch, yaw, roll (kg·m²; tip tanks + wing fuel)
  cg: [0, 0, 0.85],
  span: 10.9,
  downwash: 0.10,
  flaps: 'gear',                                      // flaps follow the gear lever
  airbrake: true,
  vTakeoffTrim: 72,                                   // take-off trim speed (m/s, ~140 kt)
  vSpinMax: 90,
  groundPitch: 0,
  steerFade: [12, 35], steerWithRoll: 0.5,
  airfoils: {
    wing: { a: 4.0, a0: -1.2 * D, aStall: 18 * D, aStallNeg: 13 * D, stallWidth: 2.2 * D, cn90: 1.7, cd0: 0.0075, e: 0.8, ar: 4.75,
      cm0: -0.02, clCap: 2.6, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, flapStall: 0.1,
      // separated-flow normal force (deg -> cn): a post-stall plateau / dip, as wind-tunnel wings show
      cnTable: [[0, 0], [10, 0.55], [18, 1.15], [25, 1.1], [32, 1.1], [40, 1.15], [50, 1.25], [60, 1.35], [75, 1.5], [90, 1.55]] },
    tail: { a: 3.3, a0: 0, aStall: 17 * D, stallWidth: 3 * D, cn90: 1.6, cd0: 0.008, e: 0.8, ar: 3.5, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
    fin: { a: 2.6, a0: 0, aStall: 20 * D, stallWidth: 4 * D, cn90: 1.5, cd0: 0.008, e: 0.8, ar: 1.8, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
  },
  surfaces: [
    ...wingStrips({
      name: 'wing', y: 0.12, x0: 0.42, x1: 5.45, cRoot: 2.35, cTip: 1.1, zLERoot: -0.7, zLETip: 1.2, n: 3,
      // physics dihedral +1.5°: the real wing has ~6° anhedral, but it is shoulder-mounted, and the high wing's
      // fuselage interference (not modelled by strips) more than makes up for it
      airfoil: 'wing', sweep: 17.5 * D, dihedral: 1.5 * D, incRoot: 1.5 * D, incTip: 0.5 * D,
      controls: (i, side) => [
        ...(i >= 1 ? [{ ctl: 'a', gain: -side * 0.115, drag: 0.02 }] : []),
        ...(i <= 1 ? [{ ctl: 'flap', gain: 0.15, drag: 0.06, cm: -0.27 }] : []),
      ],
    }),
    ...['R', 'L'].map((s, k) => ({
      name: `htail${s}`, kind: 'tail', side: k ? -1 : 1, pos: [(k ? -1 : 1) * 1.45, 0.12, 5.37], area: 2.1, chord: 1.18,
      sweep: 22 * D, airfoil: 'tail', downwash: true, eta: 0.92, blank: { a1: 0.45, a2: 0.9, depth: 0.15 },
      controls: [{ ctl: 'e', gain: -0.34, drag: 0.02 }],
    })),
    { name: 'fin', kind: 'fin', side: 1, vertical: true, pos: [0, 1.25, 5.85], area: 2.8, chord: 1.8, airfoil: 'fin', eta: 0.92,
      blank: { a1: 0.3, a2: 0.75, depth: 0.45 }, controls: [{ ctl: 'r', gain: -0.18, drag: 0.02 }] },
  ],
  body: [
    { name: 'noseFuselage', pos: [0, 0, -3.4], cda: [4.2, 4.0, 0.2] },
    { name: 'aftFuselage', pos: [0, 0.1, 4.0], cda: [4.0, 3.0, 0.12] },
    { name: 'tipTanks', pos: [0, 0.12, 2.7], cda: [0.6, 0.6, 0.06] },
  ],
  extraDrag: [
    { when: 'gear', pos: [0, -1.2, -1.0], cda: 0.38 },
    { when: 'airbrake', pos: [0, -0.2, 1.2], cda: 0.95 },
  ],
  // stalled-wing autorotation (see flightModel.js): strength vs AoA (deg), spin rate it settles to
  spinModel: { k: 0.25, wEq: 0.25, alpha: [[16, 0], [22, 0.5], [28, 1], [45, 1], [60, 0.3], [75, 0]] },
  engine: { type: 'jet', thrust: 26500, idle: 0.06, spoolUp: 3.2, spoolDown: 1.6, abFactor: 1.5, pos: [0, 0.05, 7.0], dir: [0, 0, -1] },
  leverRate: 2.5,
  contacts: [
    { name: 'nose', type: 'wheel', pos: [0, -1.6, -3.6], k: 70000, c: 7000, travel: 0.3, roll: 0.02, side: 0.7, steer: 0.55, retract: true },
    { name: 'mainR', type: 'wheel', pos: [1.7, -1.6, 1.3], k: 170000, c: 20000, travel: 0.35, roll: 0.02, side: 0.8, brake: 0.55, retract: true },
    { name: 'mainL', type: 'wheel', pos: [-1.7, -1.6, 1.3], k: 170000, c: 20000, travel: 0.35, roll: 0.02, side: 0.8, brake: 0.55, retract: true },
    { name: 'tail', type: 'skid', pos: [0, -0.35, 6.85], k: 60000, c: 9000, travel: 0.3, roll: 0.5, side: 0.5, crashVy: 4.5, crash: 'terrain' },
    { name: 'tipR', type: 'hard', pos: [4.55, -0.06, 2.3], crash: 'wings-off' },
    { name: 'tipL', type: 'hard', pos: [-4.55, -0.06, 2.3], crash: 'wings-off' },
    { name: 'noseCone', type: 'hard', pos: [0, -0.05, -4.85], crash: 'terrain' },
    { name: 'bellyF', type: 'hard', pos: [0, -0.72, -2.0], crash: 'gear-up' },
    { name: 'bellyA', type: 'hard', pos: [0, -0.62, 2.0], crash: 'gear-up' },
  ],
  control: {
    rate: 4.0, expoPitch: 0.45, expoRoll: 0.55, expoYaw: 0.6,
    trimRange: 0.5, trimRate: 0.2,
    feel: { q0: 5000, push: 0.55 },                  // full stick ≈ 8 g above ~175 kt (push ≈ −3 g)
    yawDamper: 0.9, yawDamperMax: 0.15,
    apRollGain: 2.0, apPitchGain: 0.22, apPitchDamp: 0.45, apTrimRate: 0.5,
    assistTrimRate: 0.35, assistPitchGain: 0.22, assistPitchDamp: 0.4, assistRollGain: 0.7, assistYawGain: 2.5,
    autothrottle: false,
  },
  limits: { hardLandVy: 3.8, bankCrash: 0.4, gMax: 8, gMin: -4, slopeCrash: 0.25, slopeCrashSpeed: 25 },
};

// =============================================================================================
// ENGLISH ELECTRIC / BAC LIGHTNING F.6 — the challenge aircraft. 44.1 m² cropped delta (60° LE sweep, 10.6 m span),
// two Rolls-Royce Avon 301R stacked in the fuselage: 2 × 56.4 kN dry, 2 × 72.8 kN with reheat. Loaded ~18.6 t;
// the game flies it at a mid-sortie 16.5 t. Mach 2 at altitude, 20,000 ft/min climb, ~10 minutes on reheat.
// It takes the sea-level air of the other aircraft PLUS the real atmosphere (density, speed of sound, thrust lapse)
// and a transonic drag rise, because Mach 2 means nothing without them (see `atmosphere` / `compress`).
// Landing is the hard part: ~170 kt on the approach, the nose well up, the engine still on, a narrow-track gear.
// =============================================================================================
export const LIGHTNING = {
  id: 'lightning', kind: 'jet', name: 'English Electric Lightning F6',
  mass: 16500,
  inertia: { x: 190000, y: 205000, z: 32000 },        // pitch, yaw, roll (kg·m²)
  cg: [0, 0, 1.7],
  span: 10.6,
  downwash: 0.12,
  atmosphere: true,
  compress: { area: 44.08, cdw: [[0.8, 0], [0.88, 0.002], [0.92, 0.006], [0.97, 0.014], [1.03, 0.028], [1.10, 0.036], [1.25, 0.037], [1.5, 0.024], [2.0, 0.015], [2.6, 0.013]] },
  flaps: 'gear',                                        // flaps follow the gear lever
  airbrake: true,
  vTakeoffTrim: 85,                                     // take-off trim speed (m/s, ~165 kt)
  vSpinMax: 110,
  groundPitch: 0,
  steerFade: [15, 45], steerWithRoll: 0.5,
  airfoils: {
    // low-aspect-ratio swept delta: shallow lift slope, late soft stall (leading-edge vortex lift)
    wing: { a: 2.55, a0: -1.6 * D, aStall: 26 * D, aStallNeg: 14 * D, stallWidth: 5 * D, cn90: 1.55, cd0: 0.0085, e: 0.38, ar: 2.56,
      cm0: -0.012, clCap: 1.5, tauSep: 1.0, tauAtt: 5, cpShift: 0.1, flapStall: 0.15,
      cnTable: [[0, 0], [10, 0.45], [20, 0.95], [28, 1.25], [36, 1.25], [45, 1.3], [60, 1.4], [75, 1.5], [90, 1.55]] },
    tail: { a: 2.6, a0: 0, aStall: 22 * D, stallWidth: 4 * D, cn90: 1.5, cd0: 0.008, e: 0.7, ar: 2.2, cm0: 0, clCap: 1.8, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
    fin: { a: 2.2, a0: 0, aStall: 24 * D, stallWidth: 5 * D, cn90: 1.4, cd0: 0.008, e: 0.7, ar: 1.3, cm0: 0, clCap: 1.8, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
  },
  surfaces: [
    ...wingStrips({
      name: 'wing', y: -0.3, x0: 0.0, x1: 5.31, cRoot: 7.25, cTip: 1.0, zLERoot: -2.2, zLETip: 5.0, n: 4,
      airfoil: 'wing', sweep: 55 * D, dihedral: -2.5 * D, incRoot: 3.0 * D, incTip: 3.0 * D,
      controls: (i, side) => [
        ...(i >= 2 ? [{ ctl: 'a', gain: -side * 0.30, drag: 0.02 }] : []),
        ...(i <= 1 ? [{ ctl: 'flap', gain: 0.12, drag: 0.07, cm: -0.2 }] : []),
      ],
    }),
    ...['R', 'L'].map((s, k) => ({
      name: `htail${s}`, kind: 'tail', side: k ? -1 : 1, pos: [(k ? -1 : 1) * 1.6, -0.45, 7.25], area: 4.1, chord: 2.0,
      sweep: 45 * D, dihedral: -10 * D, airfoil: 'tail', downwash: true, eta: 0.95, blank: { a1: 0.5, a2: 0.95, depth: 0.2 },
      controls: [{ ctl: 'e', gain: -0.38, drag: 0.02 }],
    })),
    { name: 'fin', kind: 'fin', side: 1, vertical: true, sweep: 50 * D, pos: [0, 2.45, 6.6], area: 6.5, chord: 2.85, airfoil: 'fin', eta: 0.95,
      blank: { a1: 0.3, a2: 0.8, depth: 0.45 }, controls: [{ ctl: 'r', gain: -0.16, drag: 0.02 }] },
  ],
  body: [
    { name: 'noseFuselage', pos: [0, 0, -3.8], cda: [8.0, 8.0, 0.30] },
    { name: 'aftFuselage', pos: [0, 0, 5.2], cda: [8.0, 6.0, 0.15] },
  ],
  extraDrag: [
    { when: 'gear', pos: [0, -1.4, 0.5], cda: 1.7 },
    { when: 'airbrake', pos: [0, -0.9, 4.0], cda: 1.7 },
  ],
  spinModel: { k: 0.2, wEq: 0.22, alpha: [[20, 0], [28, 0.5], [36, 1], [55, 1], [68, 0.3], [80, 0]] },
  engine: { type: 'jet', thrust: 112800, idle: 0.07, spoolUp: 4.5, spoolDown: 2.2, abFactor: 1.29, lapse: 0.8, ramK: 0.34, pos: [0, -0.1, 8.8], dir: [0, 0, -1] },
  // internal fuel: ~4,550 kg (the "fifteen minutes of reheat" Lightning), flame-out at zero
  fuel: { capacity: 4550, start: 3600, idle: 0.35, mil: 2.9, ab: 8.7 },
  leverRate: 2.0,
  contacts: [
    { name: 'nose', type: 'wheel', pos: [0, -2.1, -4.3], k: 260000, c: 22000, travel: 0.32, roll: 0.02, side: 0.7, steer: 0.5, retract: true },
    { name: 'mainR', type: 'wheel', pos: [1.85, -2.1, 2.5], k: 620000, c: 55000, travel: 0.4, roll: 0.02, side: 0.8, brake: 0.55, retract: true },
    { name: 'mainL', type: 'wheel', pos: [-1.85, -2.1, 2.5], k: 620000, c: 55000, travel: 0.4, roll: 0.02, side: 0.8, brake: 0.55, retract: true },
    { name: 'tail', type: 'skid', pos: [0, -1.0, 8.3], k: 220000, c: 30000, travel: 0.3, roll: 0.5, side: 0.5, crashVy: 4.0, crash: 'terrain' },
    { name: 'tipR', type: 'hard', pos: [5.3, -0.55, 5.4], crash: 'wings-off' },
    { name: 'tipL', type: 'hard', pos: [-5.3, -0.55, 5.4], crash: 'wings-off' },
    { name: 'noseCone', type: 'hard', pos: [0, -0.15, -7.5], crash: 'terrain' },
    { name: 'bellyF', type: 'hard', pos: [0, -1.4, -1.0], crash: 'gear-up' },
    { name: 'bellyA', type: 'hard', pos: [0, -1.4, 4.6], crash: 'gear-up' },
  ],
  control: {
    rate: 3.0, expoPitch: 0.45, expoRoll: 0.55, expoYaw: 0.6,
    trimRange: 0.5, trimRate: 0.2,
    feel: { q0: 9500, push: 0.5 },
    rollFeel: { q0: 16000 },
    yawDamper: 0.9, yawDamperMax: 0.15,
    apRollGain: 2.0, apPitchGain: 0.22, apPitchDamp: 0.45, apTrimRate: 0.5,
    assistTrimRate: 0.35, assistPitchGain: 0.22, assistPitchDamp: 0.4, assistRollGain: 0.7, assistYawGain: 2.5,
    autothrottle: false,
  },
  limits: { hardLandVy: 3.8, bankCrash: 0.38, gMax: 7.3, gMin: -3, slopeCrash: 0.25, slopeCrashSpeed: 30 },
};

// =============================================================================================
// ULTRALIGHT — strut-braced high wing, 250 kg with pilot, 14.6 m², 50 hp two-stroke tractor.
// Stall ~27 kt, cruise ~45 kt, Vmax ~62 kt level. Benign stall (washout), spins and recovers.
// =============================================================================================
export const ULTRALIGHT = {
  id: 'ultralight', kind: 'ultralight', name: 'Ultralight',
  mass: 250,
  inertia: { x: 420, y: 760, z: 480 },
  cg: [0, -0.12, -0.95],
  span: 10,
  downwash: 0.075,
  flaps: 'none',
  airbrake: false,
  vTakeoffTrim: 20,
  vCruise: 22.5,
  vSpinMax: 30,
  groundPitch: 0,
  steerFade: [6, 16], steerWithRoll: 0.6,   autoTrimAoA: 0.17,
  airfoils: {
    wing: { a: 4.7, a0: -3.5 * D, aStall: 14 * D, aStallNeg: 11 * D, stallWidth: 2.5 * D, cn90: 1.75, cd0: 0.012, e: 0.75, ar: 6.8,
      cm0: -0.06, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.06, flapStall: 0.55,
      cnTable: [[0, 0], [8, 0.75], [14, 1.3], [18, 1.15], [25, 1.1], [32, 1.12], [40, 1.2], [50, 1.3], [60, 1.4], [75, 1.55], [90, 1.6]] },
    tail: { a: 3.2, a0: 0, aStall: 16 * D, stallWidth: 3 * D, cn90: 1.6, cd0: 0.012, e: 0.8, ar: 2.8, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
    fin: { a: 2.4, a0: 0, aStall: 20 * D, stallWidth: 4 * D, cn90: 1.5, cd0: 0.012, e: 0.8, ar: 1.5, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
  },
  surfaces: [
    ...wingStrips({
      name: 'wing', y: 0.85, x0: 0.25, x1: 5.0, cRoot: 1.55, cTip: 1.55, zLERoot: -1.55, zLETip: -1.55, n: 3,
      airfoil: 'wing', dihedral: 2.5 * D, incRoot: 2.5 * D, incTip: 0.5 * D,
      controls: (i, side) => (i >= 1 ? [{ ctl: 'a', gain: -side * 0.15, drag: 0.03 }] : []),
    }),
    ...['R', 'L'].map((s, k) => ({
      name: `htail${s}`, kind: 'tail', side: k ? -1 : 1, pos: [(k ? -1 : 1) * 0.68, 0.55, 4.31], area: 1.28, chord: 0.95,
      airfoil: 'tail', downwash: true, eta: 0.9, slip: 0.35, blank: { a1: 0.3, a2: 0.7, depth: 0.5 },
      controls: [{ ctl: 'e', gain: -0.45, drag: 0.03 }],
    })),
    { name: 'fin', kind: 'fin', side: 1, vertical: true, pos: [0, 1.05, 4.42], area: 1.25, chord: 0.85, airfoil: 'fin', eta: 0.9, slip: 0.3,
      blank: { a1: 0.35, a2: 0.8, depth: 0.5 }, controls: [{ ctl: 'r', gain: -0.22, drag: 0.03 }] },
  ],
  body: [
    { name: 'pod', pos: [0, -0.3, -1.0], cda: [1.3, 1.3, 0.34] },
    { name: 'boom', pos: [0, 0.45, 3.4], cda: [0.55, 0.45, 0.04] },
  ],
  extraDrag: [
    { when: 'always', pos: [0, -0.4, -0.9], cda: 0.36 },        // struts, wires, fixed gear
  ],
  spinModel: { k: 0.6, wEq: 0.55, alpha: [[12, 0], [18, 0.5], [24, 1], [45, 1], [60, 0.3], [75, 0]] },
  engine: { type: 'prop', power: 24000, staticThrust: 830, spool: 0.35, pos: [0, -0.12, -2.66], dir: [0, 0, -1], diskArea: 2.0 },
  leverRate: 2.5,
  contacts: [
    { name: 'nose', type: 'wheel', pos: [0, -1.25, -1.95], k: 9000, c: 650, travel: 0.2, roll: 0.03, side: 0.7, steer: 0.5 },
    { name: 'mainR', type: 'wheel', pos: [0.9, -1.25, -0.55], k: 20000, c: 1400, travel: 0.22, roll: 0.03, side: 0.8, brake: 0.5 },
    { name: 'mainL', type: 'wheel', pos: [-0.9, -1.25, -0.55], k: 20000, c: 1400, travel: 0.22, roll: 0.03, side: 0.8, brake: 0.5 },
    { name: 'tail', type: 'skid', pos: [0, 0.4, 4.9], k: 6000, c: 500, travel: 0.25, roll: 0.5, side: 0.5, crashVy: 4.5, crash: 'terrain' },
    { name: 'tipR', type: 'hard', pos: [5.0, 0.95, -0.75], crash: 'wings-off' },
    { name: 'tipL', type: 'hard', pos: [-5.0, 0.95, -0.75], crash: 'wings-off' },
    { name: 'prop', type: 'hard', pos: [0, -0.95, -2.66], crash: 'terrain' },
    { name: 'spinner', type: 'hard', pos: [0, -0.12, -2.9], crash: 'terrain' },
  ],
  control: {
    rate: 3.0, expoPitch: 0.5, expoRoll: 0.55, expoYaw: 0.6,
    trimRange: 0.45, trimRate: 0.18,
    feel: { q0: 460, push: 0.6 },                    // full stick ≈ 5 g above ~53 kt
    yawDamper: 0, yawDamperMax: 0,
    apRollGain: 0.9, apPitchGain: 0.3, apPitchDamp: 0.5, apTrimRate: 0.6,
    autoTrimRate: 0.7, assistTrimRate: 0.4, assistPitchGain: 0.3, assistPitchDamp: 0.45, assistRollGain: 0.8, assistYawGain: 2.5,
    autothrottle: true, autothrottleBase: 0.55,
  },
  limits: { hardLandVy: 3.4, bankCrash: 0.45, gMax: 4.4, gMin: -2, slopeCrash: 0.33, slopeCrashSpeed: 8 },
};

// =============================================================================================
// GRUMMAN G-21A GOOSE — the twin-radial amphibian. 3,400 kg, 35 m² high wing, two 450 hp Wasp Juniors, a boat hull
// with retractable wheels and fixed wing-tip floats. Stall ~55 kt (flaps out), lifts off the water near 65 kt,
// cruises ~135 kt, tops out ~165 kt. Gear UP for the water, gear DOWN for the runway: wheels in the water flip it.
// Model frame: origin on the hull keel at the main step, +X right, +Y up, −Z forward (bow at z −6.3).
// =============================================================================================
export const GOOSE = {
  id: 'goose', kind: 'seaplane', name: 'Grumman Goose',
  mass: 3400,
  inertia: { x: 24000, y: 42000, z: 32000 },          // pitch, yaw, roll (kg·m²)
  cg: [0, 1.45, -1.9],
  span: 14.9,
  downwash: 0.11,
  flaps: 'auto', flapSpeed: [30, 40], flapRate: 0.5, flapTrim: 0.10,    // flaps stay out for the water run and the lift-off, then come in with speed: starting at ~58 kt, all in by ~78 kt (no flap lever). Level-flight tests: AoA stays under ~9.5 deg (stall warning 10.5, stall 12.5)
  airbrake: false,
  amphibian: true,
  vTakeoffTrim: 27,
  vCruise: 68,
  vSpinMax: 50,
  groundPitch: 0.03,
  steerFade: [5, 16], steerWithRoll: 0.5,   autoTrimAoA: 0.17,
  airfoils: {
    wing: { a: 4.6, a0: -2.4 * D, aStall: 15.5 * D, aStallNeg: 11 * D, stallWidth: 2.4 * D, cn90: 1.75, cd0: 0.012, e: 0.78, ar: 6.35,
      cm0: -0.07, clCap: 2.6, tauSep: 0.8, tauAtt: 4, cpShift: 0.07, flapStall: 0.2,
      cnTable: [[0, 0], [8, 0.75], [15, 1.3], [19, 1.15], [25, 1.1], [32, 1.12], [40, 1.2], [50, 1.3], [60, 1.4], [75, 1.55], [90, 1.6]] },
    tail: { a: 3.3, a0: 0, aStall: 16 * D, stallWidth: 3 * D, cn90: 1.6, cd0: 0.010, e: 0.8, ar: 3.6, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
    fin: { a: 2.5, a0: 0, aStall: 20 * D, stallWidth: 4 * D, cn90: 1.5, cd0: 0.010, e: 0.8, ar: 1.7, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
  },
  surfaces: [
    ...wingStrips({
      name: 'wing', y: 2.5, x0: 0.9, x1: 7.45, cRoot: 2.95, cTip: 1.75, zLERoot: -3.0, zLETip: -3.0, n: 4,
      airfoil: 'wing', dihedral: 3 * D, incRoot: 2.5 * D, incTip: 1.0 * D,
      controls: (i, side) => [
        ...(i >= 2 ? [{ ctl: 'a', gain: -side * 0.15, drag: 0.03 }] : []),
        ...(i <= 1 ? [{ ctl: 'flap', gain: 0.30, drag: 0.05, cm: -0.25 }] : []),
      ],
    }),
    ...['R', 'L'].map((sd, k) => ({
      name: `htail${sd}`, kind: 'tail', side: k ? -1 : 1, pos: [(k ? -1 : 1) * 1.7, 2.35, 4.45], area: 3.5, chord: 1.35,
      airfoil: 'tail', downwash: true, eta: 0.92, slip: 0.3, blank: { a1: 0.3, a2: 0.7, depth: 0.5 },
      controls: [{ ctl: 'e', gain: -0.42, drag: 0.03 }],
    })),
    { name: 'fin', kind: 'fin', side: 1, vertical: true, pos: [0, 3.1, 4.85], area: 5.0, chord: 2.1, airfoil: 'fin', eta: 0.92, slip: 0.3,
      blank: { a1: 0.35, a2: 0.8, depth: 0.5 }, controls: [{ ctl: 'r', gain: -0.22, drag: 0.03 }] },
  ],
  body: [
    { name: 'hull', pos: [0, 1.0, -1.6], cda: [5.5, 6.5, 0.42] },
    { name: 'tail cone', pos: [0, 1.6, 3.4], cda: [3.0, 2.5, 0.06] },
  ],
  extraDrag: [
    { when: 'always', pos: [0, 2.0, -3.4], cda: 0.30 },        // two radial engines, cowls, nacelles
    { when: 'always', pos: [0, 1.2, -2.0], cda: 0.18 },        // wing-tip floats, struts, bits
    { when: 'gear', pos: [0, 0.2, -1.5], cda: 0.38 },          // wheels down
  ],
  spinModel: { k: 0.6, wEq: 0.5, alpha: [[13, 0], [19, 0.5], [26, 1], [45, 1], [60, 0.3], [75, 0]] },
  engine: { type: 'prop', power: 480000, staticThrust: 17500, spool: 0.4, pos: [0, 2.45, -3.7], dir: [0, 0, -1], diskArea: 4.2 },
  leverRate: 2.0,
  contacts: [
    // ---- retractable wheels (gear DOWN for the runway only) ----
    { name: 'mainR', type: 'wheel', pos: [1.85, -0.9, -1.45], k: 90000, c: 6500, travel: 0.3, roll: 0.025, side: 0.8, brake: 0.5, retract: true },
    { name: 'mainL', type: 'wheel', pos: [-1.85, -0.9, -1.45], k: 90000, c: 6500, travel: 0.3, roll: 0.025, side: 0.8, brake: 0.5, retract: true },
    { name: 'tailwheel', type: 'wheel', pos: [0, -0.45, 3.9], k: 50000, c: 3500, travel: 0.25, roll: 0.03, side: 0.6, steer: 0.6, retract: true },
    // ---- the hull on the water (waterplane areas per point, m²) ----
    { name: 'bow', type: 'hull', pos: [0, 0.55, -6.0], A: 1.0, dMax: 0.5, drag: 0.8, side: 0.7 },
    { name: 'fwdR', type: 'hull', pos: [0.8, 0.12, -4.0], A: 1.6, dMax: 0.7, cp: 2.2 },
    { name: 'fwdL', type: 'hull', pos: [-0.8, 0.12, -4.0], A: 1.6, dMax: 0.7, cp: 2.2 },
    { name: 'midR', type: 'hull', pos: [0.85, 0.0, -2.1], A: 1.5, dMax: 0.8 },
    { name: 'midL', type: 'hull', pos: [-0.85, 0.0, -2.1], A: 1.5, dMax: 0.8 },
    { name: 'stepR', type: 'hull', pos: [0.85, 0.0, -0.4], A: 1.4, dMax: 0.8, cp: 4.5 },
    { name: 'stepL', type: 'hull', pos: [-0.85, 0.0, -0.4], A: 1.4, dMax: 0.8, cp: 4.5 },
    { name: 'aft', type: 'hull', pos: [0, 0.65, 2.0], A: 1.0, dMax: 0.6, cp: 4.0, steer: 0.55, side: 1.1 },
    { name: 'stern', type: 'hull', pos: [0, 1.55, 4.2], A: 0.5, dMax: 0.4, cp: 3.0 },
    { name: 'floatR', type: 'hull', pos: [7.0, 1.05, -2.4], A: 0.9, dMax: 0.3, side: 0.4, drag: 1.3, crash: 'wings-off', sink: 0.7 },
    { name: 'floatL', type: 'hull', pos: [-7.0, 1.05, -2.4], A: 0.9, dMax: 0.3, side: 0.4, drag: 1.3, crash: 'wings-off', sink: 0.7 },
    // ---- hard points ----
    { name: 'tipR', type: 'hard', pos: [7.45, 2.9, -2.4], crash: 'wings-off' },
    { name: 'tipL', type: 'hard', pos: [-7.45, 2.9, -2.4], crash: 'wings-off' },
    { name: 'propR', type: 'hard', pos: [2.55, 0.95, -4.2], crash: 'splashdown' },
    { name: 'propL', type: 'hard', pos: [-2.55, 0.95, -4.2], crash: 'splashdown' },
    { name: 'noseCone', type: 'hard', pos: [0, 1.0, -6.3], crash: 'terrain' },
  ],
  water: { rudder: 52000, rudderFade: 28,
    uRef: 14, cp: 3.0, zeta: 0.35, slam: 0.9, side: 0.95, cgMin: 0.35,
    // resistance as a share of what the hull carries, against speed through the water (m/s): the hump, then the planing plateau
    mu: [[0, 0], [1, 0.03], [3, 0.10], [6, 0.19], [9, 0.28], [12, 0.25], [16, 0.17], [22, 0.12], [34, 0.10]],
  },
  control: {
    rate: 3.0, expoPitch: 0.5, expoRoll: 0.55, expoYaw: 0.6,
    trimRange: 0.4, trimRate: 0.2,
    feel: { q0: 1500, push: 0.6 },
    yawDamper: 0, yawDamperMax: 0,
    apRollGain: 1.2, apPitchGain: 0.28, apPitchDamp: 0.5, apTrimRate: 0.5,
    autoTrimRate: 0.7, assistTrimRate: 0.35, assistPitchGain: 0.28, assistPitchDamp: 0.45, assistRollGain: 0.8, assistYawGain: 2.5,
    autothrottle: true, autothrottleBase: 0.5,
  },
  limits: { hardLandVy: 3.4, bankCrash: 0.3, gMax: 4.0, gMin: -1.5, slopeCrash: 0.3, slopeCrashSpeed: 22 },
};

// =============================================================================================
// POWERED PARAGLIDER — two bodies: the CANOPY (≈26 m² flat, 6 kg of fabric plus the air it carries) and
// the PILOT + paramotor (124 kg, 25 hp pusher), joined by four tension-only line springs (A and rear
// line groups to each riser). The pilot swings under the wing; slack lines collapse cells (no loops!).
// ↓ = both brakes, ↑ = speed bar, ← / → = brake toggles, Q / E = weight shift, [ / ] = trimmers.
// Canopy-model coordinates = the visual canopy group (origin at the top of the arc, chord along −Z).
// =============================================================================================
// Arc radius 5.5 m on ~6 m lines: the arc's centre (where every cell's lift points through) sits ~1 m above
// the point the canopy rolls about relative to the pilot. That is what makes a paraglider laterally stable
// (a sideslip pushes the canopy back over the pilot) and lets the brakes bank it into the turn.
export const PPG_R = 5.5, PPG_ARC = 52 * D, PPG_CELLS = 4, PPG_CHORD = 2.8, PPG_TIP_CHORD = 1.4;
const canopyChord = (f) => PPG_TIP_CHORD + (PPG_CHORD - PPG_TIP_CHORD) * Math.sqrt(Math.max(0, 1 - f * f));
const canopyLE = (c, f) => -0.32 * c + 0.12 * f * f;
function canopyCells() {
  const out = [];
  const dphi = PPG_ARC / PPG_CELLS;
  const segLen = PPG_R * dphi;
  // inner .. outer cell: the toggles pull the outer trailing edge most. A paraglider brake is mostly DRAG
  // (the soft trailing edge bags down) with some camber: the drag yaws the wing into the turn, the arc
  // turns that yaw into roll, and the pendulum follows.
  const brakeGain = [0.02, 0.04, 0.06, 0.085], brakeDrag = [0.05, 0.09, 0.14, 0.2];
  for (let i = 0; i < PPG_CELLS; i++) {
    const phi = (i + 0.5) * dphi, f = phi / PPG_ARC, c = canopyChord(f);
    for (const side of [1, -1]) {
      out.push({
        name: `cell${side > 0 ? 'R' : 'L'}${i}`, kind: 'canopy', side,
        // aerodynamic centre of a ram-air cell sits further back than a thin wing's (~38 % chord); with the
        // slightly reflexed profile (cm0 > 0) the centre of pressure moves FORWARD as the angle of attack
        // drops, loading the A lines more — which is what stops a paraglider tucking on the speed bar
        pos: [side * PPG_R * Math.sin(phi), PPG_R * Math.cos(phi) - PPG_R, canopyLE(c, f) + 0.38 * c],
        area: segLen * c * 0.9, chord: c, dihedral: -phi, airfoil: 'canopy',
        controls: [{ ctl: side > 0 ? 'brakeR' : 'brakeL', gain: brakeGain[i], drag: brakeDrag[i], cm: -0.04 }],
      });
    }
  }
  return out;
}
// line attachment (centre of each line group) on the canopy, and the pilot's hang points (carabiners)
const LINE_PHI = 35 * D, LINE_F = LINE_PHI / PPG_ARC, LINE_C = canopyChord(LINE_F), LINE_LE = canopyLE(LINE_C, LINE_F);
const lineX = PPG_R * Math.sin(LINE_PHI), lineY = PPG_R * Math.cos(LINE_PHI) - PPG_R;
const HANG = { x: 0.24, y: 0.75, z: 0.05 };

export const PPG = {
  id: 'ppg', kind: 'ppg', name: 'Powered paraglider',
  mass: 130,                                         // total (pilot body + canopy)
  vCruise: 11.8,
  vSpinMax: 20,
  groundPitch: 0.0,
  steerFade: [3, 8], steerWithRoll: 1,
  leverRate: 1.6,
  airfoils: {
    canopy: { a: 4.3, a0: -2 * D, aStall: 15 * D, aStallNeg: 10 * D, stallWidth: 2 * D, cn90: 1.5, cd0: 0.012, e: 0.72, ar: 5.2,
      cm0: 0.02, clCap: 2.2, tauSep: 1.0, tauAtt: 6, cpShift: 0.12, flapStall: 0.45 },
    stabilo: { a: 2.2, a0: 0, aStall: 22 * D, stallWidth: 4 * D, cn90: 1.3, cd0: 0.02, e: 0.7, ar: 1.2, cm0: 0, clCap: 1.6, tauSep: 1, tauAtt: 4, cpShift: 0.1 },
  },
  pilot: {
    mass: 124,
    inertia: { x: 16, y: 11, z: 14 },
    cg: [0, 0.12, 0.15],
    hangY: HANG.y, hangZ: HANG.z,
    body: [{ name: 'pilot', pos: [0, 0.2, 0.15], cda: [0.5, 0.45, 0.42] }],
    engine: { type: 'prop', power: 9500, staticThrust: 560, spool: 0.4, pos: [0, 0.55, 0.58], dir: [0, 0, -1], diskArea: 1.2 },
    contacts: [
      { name: 'footR', type: 'feet', pos: [0.13, -0.95, 0], k: 30000, c: 1800, travel: 0.25, run: 0.1, brake: 0.9, side: 1.2 },
      { name: 'footL', type: 'feet', pos: [-0.13, -0.95, 0], k: 30000, c: 1800, travel: 0.25, run: 0.1, brake: 0.9, side: 1.2 },
      { name: 'head', type: 'hard', pos: [0, 1.05, 0.0], crash: 'terrain' },
      { name: 'cage', type: 'hard', pos: [0, 1.23, 0.62], crash: 'terrain' },
    ],
  },
  canopy: {
    mass: 6,
    inertialMass: [14, 45, 16],                      // + the air inside and around it (span, normal, chord axes)
    inertia: { x: 30, y: 140, z: 220 },
    cg: [0, -0.8, 0.45],
    rest: [0, 7.0, -0.14],                           // canopy origin in pilot-model coordinates, at rest
    trimPitchBack: 0.05,
    span: 10.8,
    get surfaces() {
      const tipPhi = PPG_ARC * 0.98, tc = canopyChord(0.98);
      return [...canopyCells(), ...[1, -1].map((side) => ({
        name: `stabilo${side > 0 ? 'R' : 'L'}`, kind: 'fin', side, vertical: true,
        pos: [side * PPG_R * Math.sin(tipPhi), PPG_R * Math.cos(tipPhi) - PPG_R, canopyLE(tc, 0.98) + 0.9 * tc],
        area: 0.9, chord: 1.0, airfoil: 'stabilo', groundEffect: false,
      }))];
    },
    body: [{ name: 'lines', pos: [0, -3.6, 0.3], cda: [0.22, 0.08, 0.24] }],
  },
  // four line groups: A (front) and rear, to each riser. `adjust` sets the rigging (shorter A = faster wing)
  lines: [1, -1].flatMap((side) => [
    { group: 'A', side, canopy: [side * lineX, lineY, LINE_LE + 0.2 * LINE_C], pilot: [side * HANG.x, HANG.y, HANG.z], k: 12000, c: 120, adjust: 0 },
    { group: 'R', side, canopy: [side * lineX, lineY, LINE_LE + 0.72 * LINE_C], pilot: [side * HANG.x, HANG.y, HANG.z], k: 12000, c: 120, adjust: 0 },
  ]),
  speedBarTravel: 0.11,                              // m the speed bar shortens the A lines
  trimmerTravel: 0.05,                               // m the trimmers move the rear lines
  groundHold: { k: 900, c: 250, kr: 1500, cr: 300, vFade: [6, 10], pitch: 8 * D },   // pilot keeping the wing overhead on the ground
  balance: { k: 2.2, c: 0.9, pitch: 0.0, turn: 260 },                  // pilot standing / running / turning on foot
  hangDamping: { pitchRoll: 220, yaw: 120 },                            // N·m·s/rad between pilot and wing
  startThrottle: 0.33,
  collapse: { tension: 45, time: 0.12, alpha: -6 * D, tauDeflate: 0.2, tauInflate: 1.0 },
  control: { rate: 2.2, weightShift: 0.13, trimRate: 0.25 },
  limits: { hardLandVy: 3.6, bankCrash: 0.5, gMax: 5, gMin: -1, slopeCrash: 0.5, slopeCrashSpeed: 6, maxTouchdownSpeed: 15 },
};

// =============================================================================================
// BOEING 314 "CLIPPER" — Pan Am's transoceanic flying boat. ~34 t, 46 m wing (266 m²), four 1,500 hp Double Cyclones,
// sponsons (the stub wings that keep the hull level on the water), a very long hull. Stall ~63 kt with flaps out,
// lifts off after ~35 s on the water, cruises ~140 kt. Water only: any landing on land wrecks it.
// Model frame: origin on the hull keel at the main step, +X right, +Y up, −Z forward (bow at z −14.6).
// =============================================================================================
export const CLIPPER = {
  id: 'clipper', kind: 'seaplane', name: 'Boeing 314 Clipper',
  mass: 29000,
  inertia: { x: 1.45e6, y: 3.25e6, z: 2.45e6 },
  cg: [0, 2.6, -2.8],
  span: 46.3,
  downwash: 0.11,
  flaps: 'auto', flapSpeed: [30, 42], flapRate: 0.4, flapTrim: 0.10,    // starting at ~58 kt, all in by ~82 kt (was 82-121 kt, so they stayed down for most of the climb). Level-flight tests: AoA stays under ~8.7 deg (stall warning 12, stall 13.8)
  airbrake: false,
  amphibian: false,
  vTakeoffTrim: 31,
  vCruise: 70,
  vSpinMax: 55,
  groundPitch: 0.03,
  steerFade: [5, 18], steerWithRoll: 0.5,   autoTrimAoA: 0.17,
  airfoils: {
    wing: { a: 4.7, a0: -2.4 * D, aStall: 18 * D, aStallNeg: 11 * D, stallWidth: 2.8 * D, cn90: 1.75, cd0: 0.012, e: 0.8, ar: 8.06,
      cm0: -0.07, clCap: 2.6, tauSep: 0.9, tauAtt: 4, cpShift: 0.07, flapStall: 0.2,
      cnTable: [[0, 0], [8, 0.75], [15, 1.3], [19, 1.15], [25, 1.1], [32, 1.12], [40, 1.2], [50, 1.3], [60, 1.4], [75, 1.55], [90, 1.6]] },
    tail: { a: 3.4, a0: 0, aStall: 16 * D, stallWidth: 3 * D, cn90: 1.6, cd0: 0.010, e: 0.8, ar: 4.2, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
    fin: { a: 2.6, a0: 0, aStall: 20 * D, stallWidth: 4 * D, cn90: 1.5, cd0: 0.010, e: 0.8, ar: 1.9, cm0: 0, clCap: 2.4, tauSep: 0.8, tauAtt: 4, cpShift: 0.1, cnK: 0.3 },
  },
  surfaces: [
    ...wingStrips({
      name: 'wing', y: 5.2, x0: 1.4, x1: 23.1, cRoot: 7.8, cTip: 3.7, zLERoot: -5.15, zLETip: -4.1, n: 6,
      airfoil: 'wing', dihedral: 3 * D, incRoot: 3.5 * D, incTip: 1.5 * D,
      controls: (i, side) => [
        ...(i >= 4 ? [{ ctl: 'a', gain: -side * 0.17, drag: 0.03 }] : []),
        ...(i <= 2 ? [{ ctl: 'flap', gain: 0.30, drag: 0.07, cm: -0.25 }] : []),
      ],
    }),
    ...['R', 'L'].map((sd, k) => ({
      name: `htail${sd}`, kind: 'tail', side: k ? -1 : 1, pos: [(k ? -1 : 1) * 4.6, 5.6, 15.6], area: 22, chord: 3.2,
      airfoil: 'tail', downwash: true, eta: 0.92, slip: 0.3, blank: { a1: 0.3, a2: 0.7, depth: 0.5 },
      controls: [{ ctl: 'e', gain: -0.42, drag: 0.03 }],
    })),
    { name: 'fin', kind: 'fin', side: 1, vertical: true, pos: [0, 9.0, 15.8], area: 34, chord: 4.6, airfoil: 'fin', eta: 0.92, slip: 0.3,
      blank: { a1: 0.35, a2: 0.8, depth: 0.5 }, controls: [{ ctl: 'r', gain: -0.22, drag: 0.03 }] },
  ],
  body: [
    { name: 'hull', pos: [0, 2.5, -2.0], cda: [28, 24, 1.8] },
    { name: 'tail cone', pos: [0, 4.0, 12.0], cda: [8, 4, 0.2] },
  ],
  extraDrag: [
    { when: 'always', pos: [0, 5.0, -8.0], cda: 2.2 },        // four radial engines, cowls, nacelles
    { when: 'always', pos: [0, 0.8, -2.0], cda: 1.2 },        // sponsons, struts, bits
  ],
  spinModel: { k: 0.6, wEq: 0.4, alpha: [[13, 0], [19, 0.5], [26, 1], [45, 1], [60, 0.3], [75, 0]] },
  engine: { type: 'prop', power: 3.5e6, staticThrust: 95000, spool: 0.6, pos: [0, 5.4, -7.7], dir: [0, 0, -1], diskArea: 14 },
  leverRate: 1.6,
  contacts: [
    // ---- the hull on the water (waterplane areas per point, m²) ----
    { name: 'bow', type: 'hull', pos: [0, 0.8, -14.2], A: 3.0, dMax: 0.7, drag: 0.8, side: 0.7 },
    { name: 'fwdR', type: 'hull', pos: [1.1, 0.15, -10.0], A: 5.0, dMax: 0.9, cp: 2.2 },
    { name: 'fwdL', type: 'hull', pos: [-1.1, 0.15, -10.0], A: 5.0, dMax: 0.9, cp: 2.2 },
    { name: 'midR', type: 'hull', pos: [1.2, 0.0, -5.0], A: 7.0, dMax: 1.0 },
    { name: 'midL', type: 'hull', pos: [-1.2, 0.0, -5.0], A: 7.0, dMax: 1.0 },
    { name: 'stepR', type: 'hull', pos: [1.2, 0.0, 0.0], A: 7.0, dMax: 1.0, cp: 4.5 },
    { name: 'stepL', type: 'hull', pos: [-1.2, 0.0, 0.0], A: 7.0, dMax: 1.0, cp: 4.5 },
    { name: 'aft', type: 'hull', pos: [0, 1.8, 6.5], A: 4.0, dMax: 0.8, cp: 4.0, steer: 0.55, side: 1.1 },
    { name: 'stern', type: 'hull', pos: [0, 3.3, 13.5], A: 2.0, dMax: 0.6, cp: 3.0 },
    // sponsons: the stubby stabilising wings low on the hull
    { name: 'sponR1', type: 'hull', pos: [4.6, 0.9, -4.5], A: 2.5, dMax: 0.5, side: 0.5, drag: 1.1 },
    { name: 'sponL1', type: 'hull', pos: [-4.6, 0.9, -4.5], A: 2.5, dMax: 0.5, side: 0.5, drag: 1.1 },
    { name: 'sponR2', type: 'hull', pos: [4.6, 0.9, -0.5], A: 2.5, dMax: 0.5, side: 0.5, drag: 1.1 },
    { name: 'sponL2', type: 'hull', pos: [-4.6, 0.9, -0.5], A: 2.5, dMax: 0.5, side: 0.5, drag: 1.1 },
    // ---- hard points ----
    { name: 'tipR', type: 'hard', pos: [23.1, 6.3, -3.5], crash: 'wings-off' },
    { name: 'tipL', type: 'hard', pos: [-23.1, 6.3, -3.5], crash: 'wings-off' },
    { name: 'prop1R', type: 'hard', pos: [6.0, 3.3, -7.5], crash: 'splashdown' },
    { name: 'prop1L', type: 'hard', pos: [-6.0, 3.3, -7.5], crash: 'splashdown' },
    { name: 'prop2R', type: 'hard', pos: [12.6, 3.7, -7.5], crash: 'splashdown' },
    { name: 'prop2L', type: 'hard', pos: [-12.6, 3.7, -7.5], crash: 'splashdown' },
    { name: 'noseCone', type: 'hard', pos: [0, 2.4, -14.6], crash: 'terrain' },
  ],
  water: { rudder: 1400000, rudderFade: 30,
    uRef: 18, cp: 3.0, zeta: 0.35, slam: 0.9, side: 0.95, cgMin: 0.5,
    mu: [[0, 0], [1, 0.03], [3, 0.08], [6, 0.14], [9, 0.19], [12, 0.17], [16, 0.12], [22, 0.09], [34, 0.07]],
  },
  control: {
    rate: 2.2, expoPitch: 0.5, expoRoll: 0.55, expoYaw: 0.6,
    trimRange: 0.4, trimRate: 0.2,
    feel: { q0: 2000, push: 0.6 },
    yawDamper: 0, yawDamperMax: 0,
    apRollGain: 1.0, apPitchGain: 0.28, apPitchDamp: 0.5, apTrimRate: 0.5,
    autoTrimRate: 0.7, assistTrimRate: 0.35, assistPitchGain: 0.28, assistPitchDamp: 0.45, assistRollGain: 0.8, assistYawGain: 2.5,
    autothrottle: true, autothrottleBase: 0.5,
  },
  limits: { hardLandVy: 4.2, bankCrash: 0.25, gMax: 3.0, gMin: -1.0, slopeCrash: 0.3, slopeCrashSpeed: 22 },
};

export const AIRFRAMES = { jet: ALPHA_JET, lightning: LIGHTNING, ultralight: ULTRALIGHT, ppg: PPG, goose: GOOSE, clipper: CLIPPER };
