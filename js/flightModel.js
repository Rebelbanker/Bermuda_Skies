// Bermuda Skies — unified 6-DoF flight model for every aircraft (Alpha Jet, ultralight, powered paraglider).
// Pure JS (no three.js) so it runs headlessly in Node for the tests and the scripted test pilot.
//
// ONE rigid-body engine, parameterised by an AIRFRAME description (js/airframes.js):
//   * Lifting surfaces are split into strips ("panels"): left / right wing strips, horizontal tail, fin, and
//     the paraglider's canopy cells. Every panel sees its OWN local airflow — the body's velocity plus the
//     rotation (ω × r) — so a rolling wing has more angle of attack on the down-going side, a yawing aircraft
//     more airspeed on the outside wing, and a pitching tail its own AoA. That is where the damping, the
//     roll / yaw coupling, the wing drop at the stall and the autorotation of a spin come from.
//   * Each panel has a full 0–360° lift / drag / moment curve: linear (attached flow) up to its stall angle,
//     then a flat-plate curve, blended by a flow-separation state with a time lag (dynamic stall: pulling
//     quickly past the stall gives a brief lift overshoot; the flow re-attaches more slowly than it separates).
//   * Sweep (crossflow), dihedral, incidence, wing-to-tail downwash, tail / fin blanking in the stalled wing's
//     wake, ground effect, propeller slipstream over the tail, fuselage cross-flow drag, gear / flap / airbrake
//     drag; thrust (jet spool or propeller power curve) along its own line of action.
//   * Forces and moments are integrated through the inertia tensor (Euler's equations incl. ω × Iω) with a
//     quaternion attitude, in fixed 400 Hz sub-steps.
//   * Ground contact = spring-damper points: wheels (rolling friction, brakes, nose-wheel steering, tyre side
//     force), the paraglider pilot's feet, skids, and "hard points" (wing tips, belly, nose, prop) that crash
//     the aircraft when they touch.
//   * The POWERED PARAGLIDER is two bodies — the canopy (light, big apparent mass) and the pilot + paramotor
//     (heavy) — joined by four tension-only line springs (A and rear lines, left and right risers). So the
//     pilot really swings under the wing, the canopy weathervanes on its lines, power swings the pilot
//     forward, and when the lines go slack (negative g, the top of a loop attempt) the wing collapses.
//
// Nothing here forces the attitude. The controls only move control surfaces (or brake lines, speed bar and
// weight shift on the paraglider); manoeuvres, stalls, spins and recoveries are all emergent.
//
// Optional helpers, all OFF unless asked for:
//   * ASSIST (input.assist): auto-trim + bank hold + turn coordination + AoA / g protection for keyboard flying.
//   * AUTOPILOT (input.autopilot): wings level + altitude hold (+ auto-throttle on the light aircraft).
//   * The Alpha Jet has a limited-authority yaw damper (standard on jet trainers).
//
// Frames (three.js):  world Y up, X east, Z south.  Body +X right, +Y up, −Z forward.
// Body rates ω = (ωx, ωy, ωz): ωx > 0 nose UP, ωy > 0 nose LEFT, ωz > 0 roll LEFT (right wing up).
// Geometry is given in each 3D model's own coordinates; the engine rotates every body about its centre of
// gravity `cg` (same coordinates). state.pos is the CG; state.vpos is the 3D model's origin.

import { v3, add, sub, scale, dot, cross, len, norm, clamp, qNorm, qMul, qConj, qRotate, qRotateInv, qFromEulerYXZ, qToEulerYXZ } from './math3d.js';
import { hitSolid } from './shore-solid.js';

export const G = 9.81;
export const RHO = 1.225;               // sea level, ISA (no altitude effects yet)
export const SPEED_OF_SOUND = 340;      // m/s (no compressibility yet — Mach is display only)
export const H_STEP = 1 / 400;          // integration sub-step (s)
export const RHO_W = 1025;              // sea water (kg/m³)

// International Standard Atmosphere (troposphere + lower stratosphere): density and speed of sound at altitude h (m).
// Only airframes that ask for it (`atmosphere: true`, the Lightning) use it; the others keep sea-level air, which is
// all a low-and-slow Bermuda flight needs and what their tuning was done in.
export function isa(h) {
  const hh = Math.max(0, h);
  let T, rho;
  if (hh < 11000) { T = 288.15 - 0.0065 * hh; rho = RHO * Math.pow(T / 288.15, 4.2559); }
  else { T = 216.65; rho = 0.36392 * Math.exp(-(hh - 11000) / 6341.6); }
  return { rho, a: Math.sqrt(1.4 * 287.05 * T), sigma: rho / RHO };
}
const ATM0 = { rho: RHO, a: SPEED_OF_SOUND, sigma: 1 };
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------------------------
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const RAD2DEG = 180 / Math.PI;
// piecewise-linear lookup in [[x, y], ...] (sorted by x), clamped at the ends
function interpTable(t, x) {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    if (x <= t[i][0]) { const [x0, y0] = t[i - 1], [x1, y1] = t[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  }
  return t[t.length - 1][1];
}
function wrapPi(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
// rotate v about unit axis k by angle a (Rodrigues)
function rotAxis(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = dot(k, v);
  return v3(v.x * c + kv.x * s + k.x * kd * (1 - c), v.y * c + kv.y * s + k.y * kd * (1 - c), v.z * c + kv.z * s + k.z * kd * (1 - c));
}
function towards(x, target, rate, h) { return x + clamp(target - x, -rate * h, rate * h); }
function qFromAxisAngle(axis, angle) { const s = Math.sin(angle / 2); return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) }; }
const V0 = () => v3(0, 0, 0);

/**
 * Orientation of a lifting panel. Starts as a flat, forward-facing surface (chord f = −Z, normal n = +Y,
 * span s = +X) and applies, in order: incidence (nose-up, about the span axis), sweep (about the normal, so
 * f becomes the direction perpendicular to a swept-back leading edge), dihedral (tip-up rotation about the
 * fore-aft axis; negative = anhedral / the paraglider's arc) and, for fins, a 90° roll (normal = +X).
 */
export function panelFrame({ incidence = 0, sweep = 0, dihedral = 0, side = 1, vertical = false }) {
  let f = v3(0, 0, -1), n = v3(0, 1, 0);
  const X = v3(1, 0, 0), Z = v3(0, 0, 1);
  f = rotAxis(f, X, incidence); n = rotAxis(n, X, incidence);
  if (sweep) f = rotAxis(f, n, -side * sweep);
  if (dihedral) { f = rotAxis(f, Z, side * dihedral); n = rotAxis(n, Z, side * dihedral); }
  if (vertical) { f = rotAxis(f, Z, -Math.PI / 2); n = rotAxis(n, Z, -Math.PI / 2); }
  return { f: norm(f), n: norm(n), s: norm(cross(f, n)) };
}

// ---------------------------------------------------------------------------------------------
// body preparation: model coordinates -> CG-relative body coordinates, inverse inertia, etc.
// ---------------------------------------------------------------------------------------------
function prepBody(def, airfoils) {
  const cg = v3(...def.cg);
  const rel = (p) => sub(Array.isArray(p) ? v3(...p) : p, cg);
  const panels = (def.surfaces || []).map((p, i) => {
    const fr = panelFrame(p);
    const foil = { ...airfoils[p.airfoil] };
    // swept strip: the section works on the flow normal to the leading edge (crossflow principle).
    // Re-scaled so the airfoil numbers keep their free-stream meaning at zero sideslip; in a sideslip the
    // windward swept wing then gets more lift (the dihedral effect of sweep) all by itself.
    if (p.sweep) {
      const cL = Math.cos(p.sweep);
      foil.aStallNeg = foil.aStallNeg ?? foil.aStall;
      foil.a /= cL; foil.a0 /= cL; foil.aStall /= cL; foil.aStallNeg /= cL;
      foil.cd0 /= cL * cL; foil.clCap /= cL * cL;
      foil.kScale = cL * cL;
    }
    return {
      i, name: p.name, kind: p.kind, side: p.side || 0,
      r: rel(p.pos), pos: v3(...p.pos), area: p.area, chord: p.chord, ...fr,
      foil, a: foil.a,
      aStall: foil.aStall, aStallNeg: foil.aStallNeg ?? foil.aStall,
      k: (foil.kScale ?? 1) / (Math.PI * (foil.e ?? 0.8) * (p.ar ?? foil.ar ?? 6)),   // induced drag factor
      controls: p.controls || [],
      downwash: !!p.downwash, blank: p.blank || null, slip: p.slip || 0, eta: p.eta ?? 1,
      groundEffect: p.groundEffect ?? (p.kind === 'wing' || p.kind === 'canopy'),
      sep: 0,          // flow separation 0 (attached) .. 1 (fully separated)
      infl: 1,         // canopy cell inflation (paraglider) 1 = inflated
      alpha: 0, cl: 0, q: 0, fs: 0,          // last-step diagnostics
    };
  });
  // wings / canopy first: the tail's downwash is computed from this step's wing lift
  const rank = (k) => (k === 'wing' || k === 'canopy' ? 0 : 1);
  panels.sort((a, b) => rank(a.kind) - rank(b.kind));
  const I = def.inertia;                   // { x: pitch, y: yaw, z: roll, yz: roll-yaw product (optional) }
  const Iyz = I.yz || 0, det = I.y * I.z - Iyz * Iyz;
  const invI = { xx: 1 / I.x, yy: I.z / det, zz: I.y / det, yz: Iyz / det };
  const mi = def.inertialMass || [def.mass, def.mass, def.mass];   // per body axis (apparent mass)
  // wing-to-tail distance: the downwash reaches the tail this much later (gives the α̇ pitch damping)
  const wingP = panels.filter((p) => p.kind === 'wing'), dwP = panels.filter((p) => p.downwash);
  const meanZ = (a) => a.reduce((t, p) => t + p.r.z * p.area, 0) / Math.max(1e-9, a.reduce((t, p) => t + p.area, 0));
  const tailArm = wingP.length && dwP.length ? Math.max(0.5, meanZ(dwP) - meanZ(wingP)) : 0;
  return {
    name: def.name || 'body', mass: def.mass, mInert: v3(...mi), cg, I, invI, panels,
    contacts: (def.contacts || []).map((c) => ({ ...c, r: rel(c.pos), load: 0, pen: 0 })),
    hullA: (def.contacts || []).filter((c) => c.type === 'hull').reduce((t, c) => t + c.A, 0),
    bodyNodes: (def.body || []).map((b) => ({ ...b, r: rel(b.pos) })),
    extras: (def.extraDrag || []).map((b) => ({ ...b, r: rel(b.pos) })),
    engine: def.engine ? { ...def.engine, r: rel(def.engine.pos), dir: norm(v3(...(def.engine.dir || [0, 0, -1]))) } : null,
    span: def.span || 10, downwash: def.downwash || 0, tailArm, epsLag: null, spinModel: def.spinModel || null,
    compress: def.compress || null,
    rel,
  };
}

const newBodyState = () => ({ pos: V0(), vel: V0(), q: { x: 0, y: 0, z: 0, w: 1 }, omega: V0() });
// world position / velocity of a body-relative point r
const pointW = (st, r) => add(st.pos, qRotate(st.q, r));
const pointV = (st, r) => add(st.vel, qRotate(st.q, cross(st.omega, r)));

// ---------------------------------------------------------------------------------------------
// the model
// ---------------------------------------------------------------------------------------------
export function createFlightModel({ groundHeight, airframe, waterLevel = 0, solids = null }) {
  if (!airframe) throw new Error('createFlightModel: airframe required');
  const AF = airframe;
  const ppg = AF.kind === 'ppg';
  const twoBody = !!AF.canopy;
  // main body = the aeroplane, or the paraglider PILOT (+ paramotor); second body = the paraglider canopy
  const B = prepBody(twoBody ? { ...AF.pilot, name: 'pilot' } : AF, AF.airfoils || {});
  const C = twoBody ? prepBody({ ...AF.canopy, name: 'canopy' }, AF.airfoils) : null;
  const allPanels = C ? C.panels : B.panels;
  // seaplane hull points: buoyancy stiffness, the share of the mass each carries (for the damping), seabed stiffness
  for (const c of B.contacts) {
    if (c.type !== 'hull') continue;
    c.hk = RHO_W * G * c.A;
    c.hm = AF.mass * c.A / Math.max(B.hullA, 1e-6);
    c.hc = Math.sqrt(c.hk * c.hm);
  }
  const W = AF.mass * G;                                   // total weight
  const ctlCfg = AF.control;

  // paraglider lines: tension-only springs from canopy points to the pilot's hang points
  let ropes = [];
  if (twoBody) {
    const rest = v3(...AF.canopy.rest);                    // canopy-model origin in pilot-model coordinates (rest pose)
    ropes = AF.lines.map((L) => {
      const cp = v3(...L.canopy), hp = v3(...L.pilot);
      const restLen = len(sub(add(rest, cp), hp));
      return { ...L, rc: C.rel(L.canopy), rp: B.rel(L.pilot), restLen, len0: restLen + (L.adjust || 0), T: 0 };
    });
  }

  // ---- public state (read by main.js, the HUD, audio, visuals and the tests) ----
  const S = {
    kind: AF.kind,
    pos: V0(), vpos: V0(), vel: V0(), q: { x: 0, y: 0, z: 0, w: 1 }, omega: V0(),
    canopy: twoBody ? newBodyState() : null,      // paraglider canopy (pos = its CG)
    canopyVpos: V0(),                             // canopy-model origin (world) for the visual
    // pilot controls as the surfaces see them (after assist / autopilot), −1..1
    stickP: 0, stickR: 0, rudder: 0, trim: 0,
    surf: { e: 0, a: 0, r: 0, flap: 0 },          // actual surface positions (normalised)
    throttle: 0, engine: 0, ab: 0,
    gearDown: true, flapExt: 1, brakes: false, airbrake: false,
    onGround: true, landed: false, crashed: false, crashReason: '',
    aoa: 0, sideSlip: 0, stallFactor: 1, stallWarn: 0, spinning: false,
    speed: 0, mach: 0, eas: 0, rho: RHO, gLoad: 1, vsi: 0,
    fuel: AF.fuel ? (AF.fuel.start ?? AF.fuel.capacity) : undefined,      // kg (airframes with a `fuel` block only)
    fuelFrac: 1,
    bank: 0, pitch: 0, heading: 0, gamma: 0,
    autopilot: false, assist: false, overG: false,
    // paraglider
    collapse: 0, collapseL: 0, collapseR: 0, lineG: 1, brakeL: 0, brakeR: 0, speedBar: 0, weightShift: 0,
    targetSpeed: null,
    events: [],
  };
  const input = {
    pitch: 0,          // stick, +1 = BACK (nose up)       (paraglider: + = both brakes, − = speed bar)
    roll: 0,           // stick, +1 = RIGHT                 (paraglider: brake toggles, + = right brake)
    rudder: 0,         // pedals, +1 = RIGHT (nose right)   (paraglider: weight shift, + = right)
    throttle: 0,
    afterburner: false,
    brakes: false,     // wheel brakes on the ground, airbrake in the air (jet)
    trim: 0,           // trim key held: +1 = nose-up trim, −1 = nose-down (paraglider: trimmers slow / fast)
    assist: false,
    autoTrim: false,   // trim by itself: stick centred = hold the flight path, 1 g in level flight (the game always sets this)
    autopilot: false,
    gearDown: true,
  };

  // ---- internal control-system / bookkeeping state ----
  let apWas = false, apAlt = 0, apSpeed = 0, apThrI = 0;
  let bankHold = null;
  let freeT = 0;                               // time the pitch stick has been centred (automatic trim)
  let pathRef = null;                          // climb angle the automatic trim is holding
  let groundTrim = null;                       // take-off trim, worked out once per flight
  let airTime = 0, maxSinkContact = 0, touchdownArmed = false;
  const lowLoadT = [0, 0];                     // paraglider: time each riser has been (nearly) slack
  let noCollapse = false;                      // (while an air start settles)

  // ===========================================================================================
  // aerodynamics + engine + gravity of one body: forces & moments in BODY axes about its CG
  // ===========================================================================================
  // st: { pos, vel, q, omega }   ctl: control positions   opts: { steady, h, groundY, engine, ab }
  function bodyForces(body, st, ctl, opts = {}) {
    const vb = qRotateInv(st.q, st.vel);
    let F = V0(), M = V0();
    const addF = (f, r) => { F = add(F, f); M = add(M, cross(r, f)); };
    const steady = !!opts.steady;
    const h = opts.h || 0;
    const atm = AF.atmosphere ? isa(st.pos.y) : ATM0;
    const rho = atm.rho;

    // ---- engine ----
    let thrust = 0, slipQ = 0;
    const E = body.engine;
    if (E) {
      const V = len(vb), eng = opts.engine ?? S.engine, ab = opts.ab ?? S.ab;
      if (E.type === 'jet') {
        thrust = E.thrust * (E.idle + (1 - E.idle) * eng) * (1 + (E.abFactor - 1) * ab);
        // thinner air, less thrust; ram pressure at speed gives some of it back (altitude airframes only)
        if (AF.atmosphere) thrust *= Math.pow(atm.sigma, E.lapse ?? 0.8) * (1 + (E.ramK ?? 0.3) * Math.min(3, V / atm.a));
        if (S.fuel !== undefined && S.fuel <= 0) thrust = 0;                       // flame-out
      }
      else thrust = eng * E.power / Math.sqrt(V * V + (E.power / E.staticThrust) ** 2);   // static thrust .. power / V
      addF(scale(E.dir, thrust), E.r);
      if (E.diskArea) slipQ = Math.max(0, thrust) / E.diskArea;                            // propeller slipstream
    }

    // ---- lifting panels ----
    const aoaBody = Math.atan2(-vb.y, -vb.z);
    let eps = null, clSum = 0, areaSum = 0, maxF = 0, maxWarn = 0, minInfl = 1, sepSum = 0;
    for (const p of body.panels) {
      const vl = add(vb, cross(st.omega, p.r));             // the panel's own airflow (incl. rotation)
      const vf = dot(vl, p.f), vn = dot(vl, p.n);
      const Vp2 = vf * vf + vn * vn;
      if (Vp2 < 0.0025) continue;
      const Vp = Math.sqrt(Vp2);
      let alpha = Math.atan2(-vn, vf);                       // + = air coming from below the panel
      if (p.downwash) {
        if (eps === null) {
          eps = body.downwash * (areaSum > 0 ? clSum / areaSum : 0);
          // the downwash the tail feels left the wing tailArm / V ago
          if (!steady && h > 0) {
            if (body.epsLag === null) body.epsLag = eps;
            const tau = body.tailArm / Math.max(len(vb), 5);
            body.epsLag += (eps - body.epsLag) * (1 - Math.exp(-h / Math.max(tau, 1e-3)));
            eps = body.epsLag;
          } else if (!steady && body.epsLag !== null) eps = body.epsLag;
        }
        alpha -= eps;
      }
      // control deflections -> effective angle-of-attack change of the panel (+ = trailing edge down)
      let dA = 0, cdCtl = 0, cmCtl = 0;
      for (const c of p.controls) {
        const d = ctl[c.ctl] || 0;
        if (!d) continue;
        dA += c.gain * d;
        cdCtl += (c.drag ?? 0.02) * d * d;
        cmCtl += (c.cm || 0) * d;
      }
      const foil = p.foil;
      const aE = wrapPi(alpha + dA);
      const aS = wrapPi(alpha + (foil.flapStall ?? 0.55) * dA);   // what the stall "sees" (flaps raise CLmax)
      // ---- flow separation: target 0 (attached) .. 1 (separated), with a lag ----
      const w = foil.stallWidth ?? 2.5 * DEG;
      let fT = aS >= 0 ? sstep(p.aStall - w, p.aStall + w, aS) : sstep(p.aStallNeg - w, p.aStallNeg + w, -aS);
      if (Math.abs(aS) > Math.PI / 2) fT = 1;
      let fs = fT;
      if (!steady) {
        const tau = (fT > p.sep ? (foil.tauSep ?? 0.6) : (foil.tauAtt ?? 3.0)) * p.chord / Math.max(Vp, 3);
        p.sep += (fT - p.sep) * (1 - Math.exp(-h / Math.max(tau, 0.004)));
        fs = p.sep;
      }
      // ---- ground effect (wings / canopy) ----
      let ge = 1;
      if (p.groundEffect && opts.groundY !== undefined) {
        const hAG = Math.max(0.1, st.pos.y + qRotate(st.q, p.r).y - opts.groundY);
        const x = 16 * (hAG / body.span) ** 2;
        ge = x / (1 + x);
      }
      // ---- coefficients ----
      const clAtt = clamp(p.a * (aE - foil.a0) * (1 + 0.12 * (1 - ge)), -foil.clCap, foil.clCap);
      const sA = Math.sin(aE), cA = Math.cos(aE);
      // separated-flow normal force: flat plate, cn90·sinα, or with the knee real wings show (Lindenburg:
      // most of cn90 is already there by 30–45°): cn90·sinα / (K + (1−K)|sinα|), K = foil.cnK (0.222 typical)
      // or a table of measured-style values (deg -> cn, 0..90°) for wings whose normal force plateaus after
      // the stall (that plateau is what lets a stalled wing autorotate into a spin)
      let cn;
      if (foil.cnTable) {
        let ad = Math.abs(aE) * RAD2DEG;
        if (ad > 90) ad = 180 - ad;
        cn = Math.sign(sA) * interpTable(foil.cnTable, ad);
      } else {
        const K = foil.cnK ?? 1;
        cn = foil.cn90 * sA / (K + (1 - K) * Math.abs(sA));
      }
      let cl = (1 - fs) * clAtt + fs * cn * cA;
      let cd = foil.cd0 + cdCtl + (1 - fs) * clAtt * clAtt * p.k * ge + fs * Math.abs(cn * sA);
      let cm = (1 - fs) * ((foil.cm0 || 0) + cmCtl) - fs * (foil.cpShift ?? 0.18) * cn;
      // paraglider cells: a collapsed cell loses its lift and flaps about
      if (p.kind === 'canopy' && !steady) {
        cl *= p.infl;
        cd = cd * (0.4 + 0.6 * p.infl) + (1 - p.infl) * 0.45;
        cm *= p.infl;
        minInfl = Math.min(minInfl, p.infl);
      }
      // ---- dynamic pressure: local airspeed, tail efficiency, slipstream, wake blanking ----
      let qd = 0.5 * rho * Vp2 * p.eta;
      if (p.slip) qd += p.slip * slipQ;
      if (p.blank) qd *= 1 - p.blank.depth * sstep(p.blank.a1, p.blank.a2, Math.abs(aoaBody));
      // ---- forces along the lift / drag directions in the panel plane ----
      const ux = vf / Vp, un = vn / Vp;                       // direction of motion in the panel plane
      const L = qd * p.area * cl, Dg = qd * p.area * cd;
      const fp = v3(
        (p.n.x * ux - p.f.x * un) * L - (p.f.x * ux + p.n.x * un) * Dg,
        (p.n.y * ux - p.f.y * un) * L - (p.f.y * ux + p.n.y * un) * Dg,
        (p.n.z * ux - p.f.z * un) * L - (p.f.z * ux + p.n.z * un) * Dg);
      addF(fp, p.r);
      M = add(M, scale(p.s, qd * p.area * p.chord * cm));     // the strip's own pitching moment
      if (!steady) { p.alpha = aE; p.cl = cl; p.q = qd; p.fs = fs; }
      if (p.kind === 'wing' || p.kind === 'canopy') {
        clSum += cl * p.area; areaSum += p.area;
        maxF = Math.max(maxF, fs);
        sepSum += fs * p.area;
        if (aS >= 0) maxWarn = Math.max(maxWarn, sstep(p.aStall - 4 * DEG, p.aStall - 0.5 * DEG, aS));
      }
    }

    // ---- stalled-wing autorotation ----
    // Strips with quasi-steady post-stall data can't reproduce the pro-spin moments a stalled wing really
    // makes when it rotates about the flight path (rotary-balance tests show them, from the separated flow
    // over the wing and fuselage). This adds that moment about the velocity vector, scaled by how much of
    // the wing is separated: it feeds a rotation up to the spin rate ω̄eq = Ω·b / 2V, and damps beyond it.
    const SM = body.spinModel;
    if (SM && areaSum > 0) {
      const V = len(vb);
      const sepMean = sepSum / areaSum;
      if (V > 5 && sepMean > 0.02) {
        const vh = scale(vb, 1 / V);
        const wbar = dot(st.omega, vh) * body.span / (2 * V);
        const aD = Math.abs(aoaBody) * RAD2DEG;
        const kA = SM.k * interpTable(SM.alpha, aD > 90 ? 180 - aD : aD) * sepMean;
        const C = kA * wbar * (1 - Math.abs(wbar) / SM.wEq);
        M = add(M, scale(vh, C * 0.5 * rho * V * V * areaSum * body.span));
      }
    }
    // ---- fuselage / pilot / lines: cross-flow drag at a few nodes (also damps rotation) ----
    for (const b of body.bodyNodes) {
      const vl = add(vb, cross(st.omega, b.r));
      const k = 0.5 * rho;
      addF(v3(-k * b.cda[0] * Math.abs(vl.x) * vl.x, -k * b.cda[1] * Math.abs(vl.y) * vl.y, -k * b.cda[2] * Math.abs(vl.z) * vl.z), b.r);
    }
    // ---- gear / airbrake / struts ----
    for (const x of body.extras) {
      const amt = x.when === 'gear' ? (ctl.gearDown ? 1 : 0) : x.when === 'airbrake' ? (ctl.airbrake ? 1 : 0) : 1;
      if (!amt) continue;
      const vl = add(vb, cross(st.omega, x.r));
      addF(scale(vl, -0.5 * rho * x.cda * amt * len(vl)), x.r);
    }
    // ---- compressibility: the transonic drag rise (airframes with a `compress` table) ----
    // cdw is the extra zero-lift drag coefficient (on `area`) as a function of Mach; it acts along the airflow
    // through the CG. Together with the thinner air and the engine's thrust lapse this is what sets the speed
    // the Lightning really reaches: about Mach 1.1 low down, and nearly Mach 2 up at 36,000 ft.
    if (body.compress) {
      const V = len(vb);
      if (V > 1) {
        const cdw = interpTable(body.compress.cdw, V / atm.a);
        if (cdw > 0) F = add(F, scale(vb, -0.5 * rho * V * cdw * body.compress.area));
      }
    }
    const aeroF = F;                                            // aero + thrust: what the g-meter feels
    // ---- gravity (at the CG; the paraglider pilot's weight shift moves it sideways) ----
    const gB = qRotateInv(st.q, v3(0, -body.mass * G, 0));
    F = add(F, gB);
    if (ctl.cgShift && body === B) M = add(M, cross(ctl.cgShift, gB));
    return { F, M, aeroF, thrust, info: { maxF, maxWarn, minInfl, clW: areaSum > 0 ? clSum / areaSum : 0, aoaBody } };
  }

  // ===========================================================================================
  // ground contact (spring-damper points on the main body) -> body-axis forces / moments
  // ===========================================================================================
  // Solid rocks (js/shore-solid.js): the contact points, plus points along the wing and the fuselage so nothing slips between them.
  const probes = [];
  if (solids) {
    const at = (re) => B.contacts.find((c) => re.test(c.name)), line = (a, b, step = 1.5) => {
      if (!a || !b) return;
      const d = sub(b, a), n = Math.ceil(len(d) / step);
      for (let i = 1; i < n; i++) probes.push({ name: 'probe', type: 'probe', r: add(a, scale(d, i / n)) });
    };
    probes.push({ name: 'probe', type: 'probe', r: V0() });
    const tR = at(/^tipR/), tL = at(/^tipL/), nose = at(/^(noseCone|spinner)/), tail = at(/^tail/);
    if (tR && tL) { const mid = v3(0, (tR.r.y + tL.r.y) / 2, 0); line(tR.r, mid); line(mid, tL.r); }
    if (nose) { line(nose.r, V0()); }
    if (tail) line(V0(), tail.r);
    const foot = at(/^footR/), head = at(/^head/);
    if (foot && head) line(v3(0, foot.r.y, foot.r.z), head.r, 0.3);          // the paraglider pilot, boots to helmet
  }
  const reach = !solids ? 0 : Math.max(...B.contacts.map((c) => len(c.r))) + (twoBody ? 14 : 0);
  let nearRocks = [], nearAt = null, nearTop = 0;
  /** the rocks worth testing around here (looked up again every 8 m) */
  function rocksNear(p) {
    if (noCollapse) return false;                       // the hidden settling flight before an air start flies through everything
    if (!nearAt || Math.hypot(p.x - nearAt.x, p.z - nearAt.z) > 8) {
      nearAt = { x: p.x, z: p.z }; nearRocks = solids.near(p.x, p.z, reach + 10);
      nearTop = nearRocks.reduce((m, o) => Math.max(m, o.hi), 0);
    }
    return nearRocks.length > 0 && p.y - reach < nearTop;
  }
  /** One point of the main body against the rocks: a hard knock is a crash, a gentle one pushes back along the rock face. */
  function rockContact(st, c, pw, ctl) {
    const hit = hitSolid(nearRocks, pw);
    if (!hit) return null;
    const soft = c.type === 'feet' || c.type === 'wheel' || c.type === 'skid', vw = pointV(st, c.r), vn = -dot(vw, hit.n), v = len(vw);
    if (vn > (soft ? AF.limits.hardLandVy : 2) || (hit.depth > 0.5 && v > 2)) return { crash: /^(umbrella|stairs|deck)/.test(hit.k) ? 'beach' : 'rocks' };
    const k = soft ? c.k : B.mass * G / 0.15, d = soft ? c.c : B.mass * 5;
    const Fn = clamp(k * hit.depth + d * vn, 0, B.mass * G * 6);
    const vt = add(vw, scale(hit.n, vn)), vtl = len(vt), mu = c.type === 'feet' ? (ctl.brakes ? 0.9 : 0.3) : 0.6;
    const f = add(scale(hit.n, Fn), scale(vt, -Fn * mu * Math.tanh(vtl / 0.2) / Math.max(vtl, 1e-6)));
    return { f: qRotateInv(st.q, f), load: soft && c.type !== 'skid' ? Fn * hit.n.y : 0, vn };
  }

  function contactForces(st, ctl) {
    let F = V0(), M = V0();
    let gearLoad = 0, crashWhy = '', afloat = false;
    const fwdW = qRotate(st.q, v3(0, 0, -1));
    const rocky = solids !== null && rocksNear(st.pos);
    if (rocky) for (const c of [...B.contacts, ...probes]) {
      if (c.retract && !ctl.gearDown) continue;
      const r = rockContact(st, c, pointW(st, c.r), ctl);
      if (!r) continue;
      if (r.crash) { crashWhy = r.crash; break; }
      F = add(F, r.f); M = add(M, cross(c.r, r.f));
      if (r.load > 0) { gearLoad += r.load; maxSinkContact = Math.max(maxSinkContact, r.vn); }
    }
    for (const c of B.contacts) {
      c.load = 0; c.pen = 0;
      if (c.retract && !ctl.gearDown) continue;
      const pw = pointW(st, c.r);
      const gH = groundHeight(pw.x, pw.z);
      const pen = Math.max(gH, waterLevel) - pw.y;
      // seaplane hull / float point: buoyancy, planing lift and water drag at sea; a hard point on land
      if (c.type === 'hull') {
        if (gH >= waterLevel + 0.05) { if (pen > (c.tol ?? 0.03)) { c.pen = pen; crashWhy = c.crash || 'gear-up'; } continue; }
        const r = hullForces(st, c, pw, gH, ctl, fwdW);
        if (r.crash) crashWhy = r.crash;
        if (r.load > 0) { F = add(F, r.F); M = add(M, r.M); gearLoad += r.load; afloat = true; }
        continue;
      }
      if (pen <= 0) continue;
      c.pen = pen;
      if (gH < waterLevel + 0.05) { crashWhy = AF.amphibian && c.type === 'wheel' ? 'gear-down' : 'splashdown'; continue; }      // anything touching the sea
      if (c.type === 'hard') { if (pen > (c.tol ?? 0.03)) crashWhy = c.crash || 'terrain'; continue; }
      const vw = pointV(st, c.r);
      if (c.type === 'skid' && -vw.y > (c.crashVy ?? 3)) crashWhy = c.crash || 'terrain';
      if (pen > (c.travel ?? 0.4)) crashWhy = c.crashBottom || 'hard-landing';  // bottomed the gear
      let Fn = c.k * pen - c.c * vw.y;
      if (Fn <= 0) continue;
      Fn = Math.min(Fn, c.k * (c.travel ?? 0.4) * 3);
      c.load = Fn;
      if (c.type !== 'skid') gearLoad += Fn;
      // rolling direction: body forward projected on the ground, turned by nose-wheel steering
      let tx = fwdW.x, tz = fwdW.z;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (c.steer) {
        const a = (ctl.steer || 0) * c.steer * (c.r.z < 0 ? 1 : -1);      // + steer = nose right: a nose wheel turns right, a tail wheel left
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = tx * ca - tz * sa, nz = tx * sa + tz * ca; tx = nx; tz = nz;
      }
      const lx = -tz, lz = tx;
      const vLong = vw.x * tx + vw.z * tz, vLat = vw.x * lx + vw.z * lz;
      let mu = c.roll ?? 0.02;
      if (c.brake && ctl.brakes) mu += c.brake;
      if (c.run !== undefined) mu = ctl.brakes ? (c.brake ?? 0.8) : c.run;   // paraglider pilot: running / heels in
      const fLong = -Fn * mu * Math.tanh(vLong / 0.25);
      const fLat = -Fn * (c.side ?? 0.8) * Math.tanh(vLat / 0.2);
      const fb = qRotateInv(st.q, v3(tx * fLong + lx * fLat, Fn, tz * fLong + lz * fLat));
      F = add(F, fb);
      M = add(M, cross(c.r, fb));
      if (c.type !== 'skid') maxSinkContact = Math.max(maxSinkContact, -vw.y);
    }
    // water rudder / differential-thrust steering: yaw torque while the hull is carried by the water
    if (afloat && AF.water && AF.water.rudder) {
      const U = Math.hypot(st.vel.x, st.vel.z);
      const frac = Math.min(1, gearLoad / (AF.mass * G));
      const k = AF.water.rudder * frac * (0.25 + Math.min(1, U / 6)) * (0.4 + 0.6 * S.engine) * Math.max(0.15, 1 - U / (AF.water.rudderFade ?? 30));
      M = add(M, v3(0, -(ctl.steer || 0) * k, 0));
    }
    return { F, M, gearLoad, crashWhy, afloat };
  }

  // ---------------------------------------------------------------------------------------------
  // SEAPLANE hull / float point (contact type 'hull'). One point stands for a share of the hull's waterplane
  // (area c.A): it floats on a spring ρ·g·A·depth (stiffer once the hull's flare is under), gets dynamic planing
  // lift that grows with the square of the speed through the water (so the hull rises onto the step), a slam
  // when it drops in, and water drag worked out as a fraction of the point's own support (R/Δ against speed:
  // the take-off "hump", then the planing plateau) plus a strong keel / side resistance and an optional water
  // rudder. Nothing here moves the aircraft by itself: the take-off, the hump, the unstick and the landing
  // all come out of the sums of these point forces and the wing's lift.
  // ---------------------------------------------------------------------------------------------
  function hullForces(st, c, pw, gH, ctl, fwdW) {
    const Wt = AF.water;
    c.load = 0; c.pen = 0;
    const out = { F: V0(), M: V0(), load: 0, crash: '' };
    const depth = waterLevel - pw.y;                    // how far the point is under the surface
    if (depth <= 0) return out;
    c.pen = depth;
    const vw = pointV(st, c.r);
    // the point is below the sea bed: aground (a keel on the reef)
    if (pw.y < gH) {
      const hs = Math.hypot(vw.x, vw.z);
      if (hs > (Wt.aground ?? 4) || -vw.y > (Wt.agroundVy ?? 2.5)) out.crash = 'aground';
      const pen = gH - pw.y;
      let Fn = 6 * c.hk * pen - c.hc * vw.y;
      Fn = Math.max(0, Math.min(Fn, 8 * c.hk));
      const mu = 0.9 * Math.tanh(hs / 0.5);
      const hd = hs > 1e-3 ? { x: vw.x / hs, z: vw.z / hs } : { x: 0, z: 0 };
      const fb = qRotateInv(st.q, v3(-hd.x * Fn * mu, Fn, -hd.z * Fn * mu));
      out.F = fb; out.M = cross(c.r, fb); out.load = Fn; c.load = Fn;
      return out;
    }
    const vh = Math.hypot(vw.x, vw.z);
    // buoyancy: spring in depth, much stiffer once the flare / sponson is immersed; planing lift stiffens it with speed
    const dSat = c.dMax ?? 0.6;
    const pl = 1 + (c.cp ?? Wt.cp) * (vh / Wt.uRef) * (vh / Wt.uRef);
    const kEff = c.hk * pl;
    let Fn = kEff * (Math.min(depth, dSat) + 3 * Math.max(0, depth - dSat)) - 2 * Math.sqrt(kEff * c.hm) * Wt.zeta * vw.y;
    // slam: dropping in at speed pushes a lot of water aside
    if (vw.y < 0 && depth < 1.0) Fn += 0.5 * RHO_W * (Wt.slam ?? 1.0) * c.A * vw.y * vw.y * (1 - depth);
    Fn = clamp(Fn, 0, c.hk * 12);
    if (Fn <= 0) return out;
    // swamped: the hull's bottom is far under (a nose-dive, a wave over the bow)
    if (depth > (c.sink ?? 1.6)) out.crash = 'swamped';
    // directions in the water plane (a water rudder turns the direction the keel resists)
    let tx = fwdW.x, tz = fwdW.z;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    if (c.steer) {
      const a = -(ctl.steer || 0) * c.steer;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = tx * ca - tz * sa, nz = tx * sa + tz * ca; tx = nx; tz = nz;
    }
    const lx = -tz, lz = tx;
    const vLong = vw.x * tx + vw.z * tz, vLat = vw.x * lx + vw.z * lz;
    let mu = interpTable(Wt.mu, vh) * (c.drag ?? 1);
    if (c.brake && ctl.brakes) mu += c.brake;
    const fLong = -Fn * mu * Math.tanh(vLong / 0.4);
    const fLat = -Fn * (c.side ?? Wt.side) * Math.tanh(vLat / 0.6);
    const fb = qRotateInv(st.q, v3(tx * fLong + lx * fLat, Fn, tz * fLong + lz * fLat));
    out.F = fb; out.M = cross(c.r, fb); out.load = Fn; c.load = Fn;
    maxSinkContact = Math.max(maxSinkContact, -vw.y);
    return out;
  }

  // ===========================================================================================
  // control system: pilot -> (assist / autopilot) -> surfaces
  // ===========================================================================================
  const expo = (x, lin) => x * (lin + (1 - lin) * x * x);

  function controlLaw(h) {
    const s = S;
    const air = !s.onGround;
    const ap = input.autopilot && air;
    if (ap && !apWas) { apAlt = s.pos.y; apSpeed = AF.vCruise || s.speed; apThrI = 0; }
    apWas = ap;
    s.autopilot = ap;
    s.assist = !!input.assist;
    s.autoTrim = !!input.autoTrim && !ppg;
    if (!s.autoTrim) s.trim = clamp(s.trim + input.trim * (ctlCfg.trimRate || 0.25) * h, -1, 1);
    if (ppg) return ppgControls(h, ap);

    const CS = ctlCfg;
    const bankR = s.bank, pitchA = s.pitch, nz = s.gLoad;
    const qRate = s.omega.x, pR = -s.omega.z, rR = -s.omega.y;
    let e = input.pitch, a = input.roll, r = input.rudder;
    // (not in the first seconds off the ground: the take-off trim flies the rotation and the first climb, then this takes over)
    freeT = air && airTime > 3 && !ap && Math.abs(e) < 0.03 ? freeT + h : 0;
    if (freeT === 0) pathRef = null;

    if (ap) {
      // ---------------- autopilot: wings level + altitude hold ----------------
      const pCmd = clamp(-2.0 * bankR * (Math.abs(bankR) > 1.2 ? 0.4 : 1), -0.6, 0.6);
      a = clamp((pCmd - pR) * CS.apRollGain, -0.6, 0.6);
      const V = Math.max(s.speed, 20);
      const gCmd = clamp((apAlt - s.pos.y) * 0.9 / V, -0.12, 0.12);
      const nCmd = Math.cos(s.gamma) / Math.max(Math.cos(bankR), 0.5) + clamp((gCmd - s.gamma) * V * 0.35 / G, -0.6, 0.6);
      const ePid = CS.apPitchGain * (nCmd - nz) - CS.apPitchDamp * qRate;
      s.trim = clamp(s.trim + ePid * CS.apTrimRate * h, -1, 1);
      e = clamp(ePid, -0.5, 0.5);
      r = clamp(CS.assistYawGain * s.sideSlip, -0.5, 0.5);
    } else if (input.assist && air) {
      // ---------------- ASSIST: auto-trim, bank hold, coordination, AoA / g protection ----------------
      const stickFree = Math.abs(e) < 0.03;
      const upright = Math.abs(bankR) < 1.25 && Math.abs(pitchA) < 1.0;
      if (stickFree && upright) {
        const V = Math.max(s.speed, 15);
        const gRef = Math.abs(s.gamma) < 0.26 ? 0 : s.gamma;   // near level: level off; else hold the climb / dive
        const nCmd = Math.cos(s.gamma) / Math.max(Math.cos(bankR), 0.45) + clamp((gRef - s.gamma) * V * 0.25 / G, -0.4, 0.4);
        const err = nCmd - nz;
        s.trim = clamp(s.trim + err * CS.assistTrimRate * h, -1, 1);
        e = clamp(err * CS.assistPitchGain - qRate * CS.assistPitchDamp, -0.35, 0.35);
      } else if (stickFree && s.autoTrim) e = autoTrim(h);
      else e -= qRate * CS.assistPitchDamp * 0.5;
      // protection: back stick is limited near the stall AoA and at the g limit
      const aoaMargin = (AF.assistAoA ?? 0.25) - s.aoa;
      if (e > 0 && aoaMargin < 0.05) e *= clamp(aoaMargin / 0.05, 0, 1);
      if (e > 0 && nz > AF.limits.gMax * 0.9) e *= clamp((AF.limits.gMax - nz) / (AF.limits.gMax * 0.1), 0, 1);
      if (Math.abs(a) < 0.03 && Math.abs(pitchA) < 1.05) {
        // stick released: stop the roll, then hold the bank it settled at (near level -> level)
        if (bankHold === null && Math.abs(pR) < 0.06) bankHold = Math.abs(bankR) < 6 * DEG ? 0 : bankR;
        if (bankHold === null) a = clamp(-pR * CS.assistRollGain * 0.8, -0.5, 0.5);
        else {
          const pCmd = clamp(2.2 * wrapPi(bankHold - bankR), -0.8, 0.8);
          a = clamp((pCmd - pR) * CS.assistRollGain, -0.5, 0.5);
        }
      } else {
        bankHold = null;
        if (Math.abs(a) < 0.03) a = clamp(-pR * CS.assistRollGain * 0.6, -0.4, 0.4);
      }
      r = clamp(r + CS.assistYawGain * s.sideSlip, -1, 1);    // β > 0 = air from the right -> right rudder
    } else {
      bankHold = null;
      if (s.autoTrim) { if (freeT > 0) e = autoTrim(h); else if (!air) retrimForTakeoff(h); }
    }

    // ---------------- yaw damper (jet; limited authority, washed out in turns) ----------------
    if (CS.yawDamper && air) {
      const turnRate = s.speed > 30 ? G * Math.sin(clamp(bankR, -1.3, 1.3)) / s.speed : 0;
      r = clamp(r - clamp(CS.yawDamper * (rR - turnRate), -CS.yawDamperMax, CS.yawDamperMax), -1, 1);
    }

    s.stickP = clamp(e, -1, 1);
    s.stickR = clamp(a, -1, 1);
    s.rudder = clamp(r, -1, 1);
    // ---------------- surfaces: expo, artificial feel, trim, actuator rates ----------------
    // Artificial feel: above the "feel" dynamic pressure the stick forces a pilot can hold limit the
    // elevator a full-stick input gets, so full back stick is about the airframe's g limit instead of
    // far beyond it (below it full stick still stalls the wing). Keyboard players need this most.
    let eStick = expo(s.stickP, CS.expoPitch);
    if (CS.feel) {
      const qd = 0.5 * (AF.atmosphere ? isa(s.pos.y).rho : RHO) * s.speed * s.speed;
      eStick *= Math.min(1, (eStick >= 0 ? CS.feel.q0 : CS.feel.q0 * CS.feel.push) / Math.max(qd, 1));
    }
    s.feel = CS.feel ? Math.min(1, CS.feel.q0 / Math.max(0.5 * (AF.atmosphere ? isa(s.pos.y).rho : RHO) * s.speed * s.speed, 1)) : 1;
    const eCmd = clamp(eStick + s.trim * CS.trimRange, -1, 1);
    s.surf.e = towards(s.surf.e, eCmd, CS.rate, h);
    // (a roll-control gearing too: at high dynamic pressure the ailerons are geared down so the roll rate stays flyable)
    let aFeel = 1;
    if (CS.rollFeel) aFeel = Math.min(1, CS.rollFeel.q0 / Math.max(0.5 * (AF.atmosphere ? isa(s.pos.y).rho : RHO) * s.speed * s.speed, 1));
    s.surf.a = towards(s.surf.a, expo(s.stickR, CS.expoRoll) * aFeel, CS.rate, h);
    s.surf.r = towards(s.surf.r, expo(s.rudder, CS.expoYaw), CS.rate, h);
    s.surf.flap = s.flapExt;
    // ---------------- throttle / autothrottle ----------------
    let thr = input.throttle;
    if (ap && CS.autothrottle) {
      const err = apSpeed - s.speed;
      // (gentle: the speed loop must be slower than the altitude loop it shares the aircraft with,
      // and a climb already costs speed, so the vertical speed is fed in too)
      apThrI = clamp(apThrI + err * 0.015 * h, -0.5, 0.8);
      thr = clamp(CS.autothrottleBase + apThrI + err * 0.05 + s.vsi * 0.03, 0, 1);
      input.throttle = thr;                    // the lever moves (main.js picks it up when AP drops)
    }
    s.throttle = towards(s.throttle, thr, AF.leverRate || 2.5, h);
    // nose-wheel steering: rudder pedals, plus the roll keys at taxi speed (DOS-style); fades with speed
    const steerFade = 1 - sstep(AF.steerFade?.[0] ?? 15, AF.steerFade?.[1] ?? 40, s.speed);
    return {
      e: s.surf.e, a: s.surf.a, r: s.surf.r, flap: s.flapExt,
      steer: clamp(input.rudder + input.roll * (AF.steerWithRoll ?? 0.5), -1, 1) * (0.25 + 0.75 * steerFade),
      brakes: s.brakes, gearDown: s.gearDown, airbrake: s.airbrake,
    };
  }

  // AUTOMATIC TRIM (aeroplanes; always on in the game): with the stick centred the elevator and the trim hold the load factor
  // that keeps the flight path straight: 1 g in level flight, a little less in a climb or dive, whatever the speed, power or
  // flaps. The stick works as before on top of it. It does not add lift in a turn: that is still the pilot's pull (or ASSIST).
  // Near the stall it stops asking for more and lets the nose down; once stalled or spinning it leaves the controls alone.
  function autoTrim(h) {
    const s = S, CS = ctlCfg;
    const over = s.aoa - (AF.autoTrimAoA ?? 0.2);            // rad past the steepest angle of attack it will hold
    if (s.spinning || over > 0.14 || s.speed < 8) return 0;
    const k = Math.min(1, freeT / 0.3);                      // ease in after the stick is let go
    // wings near level: keep the climb angle the stick left it in (within a degree of level = level)
    const level = Math.abs(s.bank) < 0.35 && Math.abs(s.pitch) < 1;
    if (level && pathRef === null && freeT > 0.5) pathRef = Math.abs(s.gamma) < DEG ? 0 : s.gamma;
    const hold = pathRef === null || !level ? 0 : clamp((pathRef - s.gamma) * s.speed * 0.25 / G, -0.3, 0.3);
    const err = Math.min(Math.cos(s.gamma) + hold - s.gLoad, -over * 12);
    // (s.feel: the faster, the less elevator a g takes)
    s.trim = clamp(s.trim + clamp(err, -0.6, 0.6) * k * (CS.autoTrimRate ?? CS.assistTrimRate) * s.feel * h, -1, 1);
    return k * clamp(err * CS.assistPitchGain - s.omega.x * CS.assistPitchDamp, -0.35, 0.35);
  }
  // slow on the ground again: back to the take-off setting
  function retrimForTakeoff(h) {
    if (S.speed > 20) return;
    groundTrim ??= clamp(solveTrim({ V: AF.vTakeoffTrim || 30, gamma: 0, gearDown: true, flapExt: S.flapExt }).elevator / ctlCfg.trimRange, -1, 1);
    S.trim = towards(S.trim, groundTrim, 0.2, h);
  }

  // paraglider: ↓ both brakes, ↑ speed bar, ← / → brake toggles, rudder keys = weight shift, trim = trimmers
  function ppgControls(h, ap) {
    const s = S;
    const e = input.pitch, a = input.roll;
    let bL = Math.max(0, e) + Math.max(0, -a);
    let bR = Math.max(0, e) + Math.max(0, a);
    let bar = Math.max(0, -e);
    let ws = input.rudder;
    if (ap) {
      // cruise hold: wing level with gentle toggles, altitude with the throttle
      const turn = clamp(-s.bank * 1.0 - (-s.omega.y) * 0.8, -0.35, 0.35);
      bL = Math.max(0, -turn); bR = Math.max(0, turn); bar = 0; ws = 0;
      const err = apAlt - s.pos.y;
      apThrI = clamp(apThrI + err * 0.004 * h, -0.4, 0.6);
      input.throttle = clamp(0.35 + apThrI + err * 0.02 - s.vsi * 0.08, 0, 1);
    } else if (input.assist && !s.onGround && Math.abs(a) < 0.03) {
      // assist: counter-steer gently to stop the turn when the toggles are released
      const turn = clamp(-s.bank * 0.6 - (-s.omega.y) * 0.5, -0.25, 0.25);
      bL += Math.max(0, -turn); bR += Math.max(0, turn);
    }
    const rate = ctlCfg.rate;
    s.brakeL = towards(s.brakeL, clamp(bL, 0, 1), rate, h);
    s.brakeR = towards(s.brakeR, clamp(bR, 0, 1), rate, h);
    s.speedBar = towards(s.speedBar, clamp(bar, 0, 1), rate * 0.6, h);
    s.weightShift = towards(s.weightShift, clamp(ws, -1, 1), 1.5, h);
    s.stickP = clamp(e, -1, 1); s.stickR = clamp(a, -1, 1); s.rudder = clamp(ws, -1, 1);
    s.throttle = towards(s.throttle, input.throttle, AF.leverRate || 2, h);
    s.surf.e = (s.brakeL + s.brakeR) / 2; s.surf.a = (s.brakeR - s.brakeL) / 2; s.surf.r = s.weightShift;
    return {
      brakeL: s.brakeL, brakeR: s.brakeR, bar: s.speedBar, trimmer: s.trim,
      cgShift: v3(s.weightShift * ctlCfg.weightShift, 0, 0),
      steer: clamp(input.roll + input.rudder, -1, 1), brakes: s.brakes, gearDown: true,
    };
  }

  // ===========================================================================================
  // rigid-body integration of one body (semi-implicit Euler; per-axis inertial mass)
  // ===========================================================================================
  function integrate(body, st, F, M, h) {
    const I = body.I, inv = body.invI, w = st.omega;
    const Iw = v3(I.x * w.x, I.y * w.y - (I.yz || 0) * w.z, I.z * w.z - (I.yz || 0) * w.y);
    const rhs = sub(M, cross(w, Iw));
    const wd = v3(inv.xx * rhs.x, inv.yy * rhs.y + inv.yz * rhs.z, inv.zz * rhs.z + inv.yz * rhs.y);
    st.omega = v3(clamp(w.x + wd.x * h, -15, 15), clamp(w.y + wd.y * h, -15, 15), clamp(w.z + wd.z * h, -15, 15));
    const mi = body.mInert;
    const aB = v3(F.x / mi.x, F.y / mi.y, F.z / mi.z);
    const aW = qRotate(st.q, aB);
    st.vel = v3(st.vel.x + aW.x * h, st.vel.y + aW.y * h, st.vel.z + aW.z * h);
    const wm = len(st.omega);
    if (wm * h > 1e-9) st.q = qNorm(qMul(st.q, qFromAxisAngle(scale(st.omega, 1 / wm), wm * h)));
    st.pos = v3(st.pos.x + st.vel.x * h, st.pos.y + st.vel.y * h, st.pos.z + st.vel.z * h);
  }

  // ===========================================================================================
  // one integration sub-step
  // ===========================================================================================
  function substep(h) {
    const s = S;
    // ---- systems: engine spool, afterburner, flaps, brakes ----
    const E = B.engine;
    if (E.type === 'jet') {
      const up = s.throttle > s.engine;
      s.engine = towards(s.engine, s.throttle, up ? (0.25 + 0.6 * s.engine) / E.spoolUp : 1 / E.spoolDown, h);
      const abOn = input.afterburner && s.engine > 0.95 && s.throttle > 0.95;
      s.ab = towards(s.ab, abOn ? 1 : 0, abOn ? 2.5 : 3, h);
    } else {
      s.engine = towards(s.engine, s.throttle, 1 / (E.spool || 0.3), h);
      s.ab = 0;
    }
    if (AF.fuel && s.fuel > 0) {
      // kg/s: idle .. military power, plus the reheat's extra (thin air burns less, as it makes less thrust)
      const f = AF.fuel, k = AF.atmosphere ? Math.pow(isa(s.pos.y).sigma, 0.7) : 1;
      s.fuel = Math.max(0, s.fuel - (f.idle + (f.mil - f.idle) * s.engine + f.ab * s.ab) * k * h);
      if (s.fuel <= 0) { s.events.push({ type: 'flameout' }); }
    }
    if (AF.flaps === 'gear') s.flapExt = towards(s.flapExt, s.gearDown ? 1 : 0, 0.4, h);
    else if (AF.flaps === 'auto') {
      // seaplanes (no flap lever): out for the water run and the lift-off, then in again by a speed schedule (AF.flapSpeed = [starts coming in, all in], m/s),
      // chosen so the angle of attack with the flaps in stays a few degrees under the stall (test/_flaps_*.mjs).
      // Two things hold them out (the first below the schedule's top speed + 12 m/s): the last 9 m above the surface (a lift-off or the flare: retracting there
      // sinks her into the water) and an APPROACH. An approach is a power-off-ish descent in the slow part of the schedule, and it is latched:
      // sinking alone must not count, because taking the flaps in at level-flight speed makes her sink a little, and that used to push them
      // straight back out (they cycled and stayed down). Power or a climb ends the approach (go-around, take-off).
      s.airT = s.onGround ? 0 : (s.airT || 0) + h;
      const agl = s.pos.y - Math.max(groundHeight(s.pos.x, s.pos.z), waterLevel);
      const vTop = AF.flapSpeed[1];
      if (s.flapApproach) { if (s.throttle > 0.65 || s.vel.y > 1.0 || agl > 250 || s.speed > vTop + 2) s.flapApproach = false; }
      else if (!s.onGround && s.vel.y < -1.0 && s.throttle < 0.45 && agl < 200 && s.speed < vTop) s.flapApproach = true;
      const hold = ((s.airT < 1.0 || agl < 9) && s.speed < vTop + 12) || s.flapApproach;     // (+12 m/s: a hands-off climb-out can run past the schedule's top speed while still within 9 m of the water; a real low pass at 100 kt+ does not get flaps thrown out)
      const flap0 = s.flapExt;
      s.flapExt = towards(s.flapExt, hold ? 1 : 1 - sstep(AF.flapSpeed[0], AF.flapSpeed[1], s.speed), AF.flapRate ?? 0.35, h);
      // Flap-elevator interconnect. The flaps' lift is strong, so bringing them in moves the level-flight trim by about a third of the elevator range:
      // with no compensation a hands-off climb-out drops its nose ~10 deg and dives at the water as they retract (extending them would pitch her up
      // the same way). The trim follows the flaps by the elevator that keeps the same speed in level flight (AF.flapTrim, from solveTrim).
      if (AF.flapTrim) s.trim = clamp(s.trim - (s.flapExt - flap0) * AF.flapTrim / ctlCfg.trimRange, -1, 1);
    }
    else s.flapExt = 0;
    s.brakes = !!input.brakes && s.onGround;
    s.airbrake = !!input.brakes && !s.onGround && !!AF.airbrake;

    const ctl = controlLaw(h);
    const gY = Math.max(groundHeight(s.pos.x, s.pos.z), waterLevel);
    const main = { pos: s.pos, vel: s.vel, q: s.q, omega: s.omega };
    const fb = bodyForces(B, main, ctl, { h, groundY: gY });
    const gc = contactForces(main, ctl);
    let F = add(fb.F, gc.F), M = add(fb.M, gc.M);
    let info = fb.info;

    if (twoBody) {
      // ---- canopy aero + the lines between canopy and pilot ----
      const cs = s.canopy;
      const fc = bodyForces(C, cs, ctl, { h, groundY: gY });
      info = fc.info;
      let Fc = fc.F, Mc = fc.M;
      let ropeOnPilot = V0();
      const Tside = [0, 0];
      for (const r of ropes) {
        const pc = pointW(cs, r.rc), pp = pointW(main, r.rp);
        const d = sub(pp, pc);
        const L = len(d);
        const u = scale(d, 1 / Math.max(L, 1e-6));          // canopy -> pilot
        let L0 = r.len0;
        if (r.group === 'A') L0 -= s.speedBar * AF.speedBarTravel;   // speed bar pulls the A lines down
        else L0 -= s.trim * AF.trimmerTravel;                        // trim + = rear lines shorter = slower
        const ext = L - L0;
        let T = 0;
        if (ext > 0) {
          const vrel = dot(sub(pointV(main, r.rp), pointV(cs, r.rc)), u);
          T = Math.max(0, r.k * ext + r.c * vrel);
        }
        r.T = T;
        Tside[r.side > 0 ? 0 : 1] += T;
        if (!T) continue;
        const fW = scale(u, T);                                // pulls the canopy towards the pilot
        const fcB = qRotateInv(cs.q, fW);
        Fc = add(Fc, fcB); Mc = add(Mc, cross(r.rc, fcB));
        const fpB = qRotateInv(main.q, scale(fW, -1));
        ropeOnPilot = add(ropeOnPilot, fpB);
        F = add(F, fpB); M = add(M, cross(r.rp, fpB));
      }
      s.lineG = ropeOnPilot.y / (B.mass * G);                  // harness load in g (what the pilot feels)
      // friction at the hang points / riser twist: damps the pilot swinging relative to the wing
      if (AF.hangDamping) {
        const wRelW = sub(qRotate(main.q, main.omega), qRotate(cs.q, cs.omega));   // world frame
        const mW = v3(-wRelW.x * AF.hangDamping.pitchRoll, -wRelW.y * AF.hangDamping.yaw, -wRelW.z * AF.hangDamping.pitchRoll);
        M = add(M, qRotateInv(main.q, mW));
        Mc = sub(Mc, qRotateInv(cs.q, mW));
      }
      // ---- on the ground: the pilot keeps the wing overhead while standing / running, and balances ----
      if (gc.gearLoad > 0) {
        const share = clamp(gc.gearLoad / (B.mass * G), 0, 1);
        const hold = share * (1 - sstep(AF.groundHold.vFade[0], AF.groundHold.vFade[1], s.speed));
        if (hold > 0) {
          // canopy target: its rest pose relative to the pilot
          // canopy target: its rest pose over the pilot, in the pilot's heading frame (the pilot leaning
          // into the thrust as he runs must not drag the wing forward), pitched to fly at its trim AoA
          const eH = qToEulerYXZ(main.q);
          const qH = qFromEulerYXZ(eH.yaw, 0, 0), qT = qFromEulerYXZ(eH.yaw, AF.groundHold.pitch ?? 0, 0);
          const tgtPos = add(main.pos, qRotate(qH, B.rel(add(v3(...AF.canopy.rest), C.cg))));
          const tgtVel = main.vel;
          const kP = AF.groundHold.k * hold, kD = AF.groundHold.c * hold;
          const fW = add(scale(sub(tgtPos, cs.pos), kP), scale(sub(tgtVel, cs.vel), kD));
          fW.y += C.mass * G * hold;                                     // carry the canopy's weight
          const fcB = qRotateInv(cs.q, fW);
          Fc = add(Fc, fcB);
          F = add(F, qRotateInv(main.q, scale(fW, -1)));
          // orientation: level, on the pilot's heading, at the flying pitch (small-angle PD)
          const qe = qMul(qConj(cs.q), qT);
          const sg = qe.w < 0 ? -1 : 1;
          const rotErr = v3(2 * qe.x * sg, 2 * qe.y * sg, 2 * qe.z * sg);
          const yawRateW = v3(0, qRotate(main.q, main.omega).y, 0);
          Mc = add(Mc, sub(scale(rotErr, AF.groundHold.kr * hold), scale(sub(cs.omega, qRotateInv(cs.q, yawRateW)), AF.groundHold.cr * hold)));
        }
        const e = qToEulerYXZ(main.q);
        const kb = AF.balance.k * B.mass * G * share, cb = AF.balance.c * B.mass * G * share;
        M = add(M, v3(-kb * (e.pitch - AF.balance.pitch) - cb * main.omega.x,
          (-(ctl.steer || 0) * 0.9 - main.omega.y) * AF.balance.turn * share,
          -kb * e.roll - cb * main.omega.z));
      }
      // ---- the wing against the rocks: cells that hit fold up, and the rest is held off the rock face ----
      if (solids && rocksNear(main.pos)) for (const p of C.panels) {
        const hit = hitSolid(nearRocks, pointW(cs, p.r));
        if (!hit) continue;
        const vn = -dot(pointV(cs, p.r), hit.n), fcB = qRotateInv(cs.q, scale(hit.n, clamp(900 * hit.depth + 40 * vn, 0, 1500)));
        Fc = add(Fc, fcB); Mc = add(Mc, cross(p.r, fcB));
        if (!s.onGround && p.kind === 'canopy') p.infl = Math.max(0, p.infl - h / 0.03);
      }
      integrate(C, cs, Fc, Mc, h);
      // ---- cells collapse when their riser goes slack or the air hits them from above / behind ----
      for (let k = 0; k < 2; k++) lowLoadT[k] = Tside[k] < AF.collapse.tension ? lowLoadT[k] + h : 0;
      const vbC = qRotateInv(cs.q, cs.vel);
      for (const p of C.panels) {
        const vl = add(vbC, cross(cs.omega, p.r));
        const vf = dot(vl, p.f);
        const aG = Math.atan2(-dot(vl, p.n), vf);
        const slack = lowLoadT[p.side > 0 ? 0 : 1] > AF.collapse.time;
        // deflate: riser slack, air hitting the top of the cell (front collapse), or flying backwards
        // (the stabilos are fins: side-slip, not a collapse, puts air on their "top" — only slack lines fold them)
        const cell = p.kind === 'canopy';
        const bad = !s.onGround && !noCollapse && (slack || (cell && ((aG < AF.collapse.alpha && aG > -2.5) || vf < -1)));
        if (bad) p.infl = Math.max(0, p.infl - h / AF.collapse.tauDeflate);
        else if (s.onGround || Tside[p.side > 0 ? 0 : 1] > AF.collapse.tension * 2) {
          // re-inflate once loaded again; the cell inlets need air coming from the front / below
          const air = Math.max(0, Math.hypot(vf, dot(vl, p.n)) - 3) / 6;
          p.infl = Math.min(1, p.infl + h / AF.collapse.tauInflate * (0.25 + 0.75 * clamp(air, 0, 1)));
        }
      }
      let cl = 1, cr = 1;
      for (const p of C.panels) { if (p.kind !== 'canopy') continue; if (p.side > 0) cr = Math.min(cr, p.infl); else cl = Math.min(cl, p.infl); }
      s.collapseL = 1 - cl; s.collapseR = 1 - cr; s.collapse = Math.max(s.collapseL, s.collapseR);
    }

    integrate(B, main, F, M, h);
    s.pos = main.pos; s.vel = main.vel; s.q = main.q; s.omega = main.omega;

    // ---- derived flight data ----
    derive(info, twoBody ? s.lineG : fb.aeroF.y / W);

    // ---- ground state, touchdown, crash rules ----
    if (gc.crashWhy) { crash(gc.crashWhy); return; }
    s.afloat = !!gc.afloat;
    const wasGround = s.onGround;
    s.onGround = gc.gearLoad > 0;
    if (s.onGround) airTime = 0; else airTime += h;
    if (!wasGround && s.onGround) {
      if (touchdownArmed) {
        const sink = maxSinkContact;
        s.events.push({ type: 'touchdown', vy: -sink });
        if (sink > AF.limits.hardLandVy) { crash('hard-landing'); return; }
        if (Math.abs(s.bank) > AF.limits.bankCrash) { crash('wings-off'); return; }
        if (AF.limits.maxTouchdownSpeed && Math.hypot(s.vel.x, s.vel.z) > AF.limits.maxTouchdownSpeed) { crash('hard-landing'); return; }
        s.landed = true;
      }
      touchdownArmed = false;
    }
    if (!s.onGround && airTime > 0.25) { touchdownArmed = true; maxSinkContact = 0; }
    if (s.onGround) maxSinkContact = Math.max(0, maxSinkContact - h * 2);
    if (s.onGround && s.landed && s.throttle > 0.35) s.landed = false;
    if (!s.onGround && airTime > 1) s.landed = false;
    // the paraglider pilot falling over on the ground
    if (ppg && s.onGround && Math.abs(s.bank) > AF.limits.bankCrash) { crash('wings-off'); return; }
    // rough ground at speed
    if (s.onGround && !s.afloat && s.speed > AF.limits.slopeCrashSpeed && slopeAt(s.pos.x, s.pos.z) > AF.limits.slopeCrash) { crash('terrain'); return; }
    // the CG itself in the sea / under the ground (a dive straight in); a flying boat's CG rides above the water line
    const gH = groundHeight(s.pos.x, s.pos.z);
    if (s.pos.y < waterLevel + (AF.water ? (AF.water.cgMin ?? 0.2) : 0.3) && gH < waterLevel) { crash('splashdown'); return; }
    if (s.pos.y < gH - 0.2) crash('terrain');
  }

  function slopeAt(x, z, d = 6) {
    const gx = (groundHeight(x + d, z) - groundHeight(x - d, z)) / (2 * d);
    const gz = (groundHeight(x, z + d) - groundHeight(x, z - d)) / (2 * d);
    return Math.hypot(gx, gz);
  }

  function derive(info, nz) {
    const s = S;
    const vb = qRotateInv(s.q, s.vel);
    const V = len(s.vel);
    s.speed = V;
    const atm = AF.atmosphere ? isa(s.pos.y) : ATM0;
    s.mach = V / atm.a;
    s.eas = V * Math.sqrt(atm.sigma);               // equivalent airspeed: what the airspeed indicator shows (= V at sea level)
    s.rho = atm.rho;
    if (AF.fuel) s.fuelFrac = s.fuel / AF.fuel.capacity;
    s.vsi = s.vel.y;
    s.aoa = Math.atan2(-vb.y, -vb.z);
    s.sideSlip = V > 1 ? Math.asin(clamp(vb.x / V, -1, 1)) : 0;
    s.gamma = V > 1 ? Math.asin(clamp(s.vel.y / V, -1, 1)) : 0;
    const up = qRotateInv(s.q, v3(0, 1, 0));
    s.pitch = -Math.asin(clamp(up.z, -1, 1));
    s.bank = -Math.atan2(up.x, up.y);
    const fw = qRotate(s.q, v3(0, 0, -1));
    s.heading = Math.atan2(fw.x, -fw.z);
    if (nz !== undefined) s.gLoad = nz;
    if (twoBody) {
      // the wing's angle of attack (what the HUD shows for the paraglider)
      const vc = qRotateInv(s.canopy.q, s.canopy.vel);
      s.aoa = Math.atan2(-vc.y, -vc.z);
    }
    if (info) {
      s.stallWarn = info.maxWarn;
      s.stallFactor = clamp(1 - Math.max(info.maxF * 1.2, info.maxWarn * 0.22), 0, 1);
      s.spinning = !s.onGround && info.maxF > 0.6 && Math.abs(s.omega.y) > 0.8 && V < (AF.vSpinMax || 80);
    }
    s.overG = s.gLoad > AF.limits.gMax || s.gLoad < AF.limits.gMin;
    const vo = qRotate(s.q, B.cg);
    s.vpos = v3(s.pos.x - vo.x, s.pos.y - vo.y, s.pos.z - vo.z);
    if (twoBody) {
      const co = qRotate(s.canopy.q, C.cg);
      s.canopyVpos = v3(s.canopy.pos.x - co.x, s.canopy.pos.y - co.y, s.canopy.pos.z - co.z);
    }
  }

  function crash(reason) {
    if (S.crashed) return;
    S.crashed = true;
    S.crashReason = reason;
    if (reason === 'splashdown') S.events.push({ type: 'splash', vy: S.vel.y });
  }

  // ===========================================================================================
  // public step: fixed sub-steps
  // ===========================================================================================
  let acc = 0;
  function step(dt) {
    if (S.crashed) return;
    S.events.length = 0;
    acc += dt;
    let n = 0;
    while (acc >= H_STEP && !S.crashed && n < 4000) { substep(H_STEP); acc -= H_STEP; n++; }
  }

  // ===========================================================================================
  // trim solver (aeroplanes): steady straight flight at airspeed V and flight-path angle gamma ->
  // body pitch, elevator and throttle. Thrust is solved from the along-path balance, the pitch and
  // elevator from the normal-force and pitching-moment balance (Newton iteration).
  // ===========================================================================================
  function solveTrim({ V, gamma = 0, gearDown = S.gearDown, flapExt = S.flapExt }) {
    let theta = gamma + 0.06, elev = 0, eng = 0.5, T = 0;
    const E = B.engine;
    const throttleFor = (Tn, Vs) => {
      if (E.type === 'jet') return clamp((Tn / E.thrust - E.idle) / (1 - E.idle), 0, 1);
      return clamp(Tn * Math.sqrt(Vs * Vs + (E.power / E.staticThrust) ** 2) / E.power, 0, 1);
    };
    const resid = (th, el) => {
      const st = { q: qFromEulerYXZ(0, th, 0), vel: v3(0, V * Math.sin(gamma), -V * Math.cos(gamma)), omega: V0(), pos: v3(0, AF.atmosphere ? Math.max(S.pos.y, 1) : 5000, 0) };
      const fm = bodyForces(B, st, { e: el, a: 0, r: 0, flap: flapExt, gearDown, airbrake: false }, { steady: true, engine: eng, ab: 0 });
      const tB = scale(E.dir, fm.thrust);
      const Fa = sub(fm.F, tB), Ma = sub(fm.M, cross(E.r, tB));
      const u = norm(qRotateInv(st.q, st.vel));
      const perp = norm(cross(cross(u, v3(0, 1, 0)), u));
      const tPath = dot(E.dir, u), tPerp = dot(E.dir, perp);
      const Tn = Math.max(0, -dot(Fa, u) / Math.max(tPath, 0.3));
      return { Tn, r: [dot(Fa, perp) + Tn * tPerp, Ma.x + cross(E.r, scale(E.dir, Tn)).x] };
    };
    for (let outer = 0; outer < 6; outer++) {           // engine setting (slipstream) follows the thrust
      for (let it = 0; it < 60; it++) {
        const g0 = resid(theta, elev);
        T = g0.Tn;
        if (Math.abs(g0.r[0]) < 0.05 && Math.abs(g0.r[1]) < 0.05 && it > 1) break;
        const ga = resid(theta + 1e-4, elev).r, gb = resid(theta, elev + 1e-4).r;
        const J00 = (ga[0] - g0.r[0]) / 1e-4, J01 = (gb[0] - g0.r[0]) / 1e-4;
        const J10 = (ga[1] - g0.r[1]) / 1e-4, J11 = (gb[1] - g0.r[1]) / 1e-4;
        const det = J00 * J11 - J01 * J10;
        if (Math.abs(det) < 1e-12) break;
        theta -= clamp((g0.r[0] * J11 - g0.r[1] * J01) / det, -0.03, 0.03);
        elev = clamp(elev - clamp((J00 * g0.r[1] - J10 * g0.r[0]) / det, -0.05, 0.05), -1.5, 1.5);
      }
      const e2 = throttleFor(T, V);
      if (Math.abs(e2 - eng) < 0.002) break;
      eng = e2;
    }
    return { theta, alpha: theta - gamma, elevator: elev, thrust: T, throttle: throttleFor(T, V), V };
  }

  // ===========================================================================================
  // reset
  // ===========================================================================================
  function resetPanels() { for (const p of allPanels) { p.sep = 0; p.infl = 1; p.alpha = 0; p.cl = 0; p.q = 0; p.fs = 0; } B.epsLag = null; if (C) C.epsLag = null; }

  // put the paraglider canopy over the pilot: swung back by `swing` about the hang points, and pitched
  // relative to the pilot so the A and rear lines both sit at their (slightly stretched) lengths
  function placeCanopy(swing = 0) {
    const main = { pos: S.pos, vel: S.vel, q: S.q, omega: S.omega };
    const rest = v3(...AF.canopy.rest);
    const hang = v3(0, AF.pilot.hangY, AF.pilot.hangZ);
    const X = v3(1, 0, 0);
    // canopy pose in pilot-model coordinates: rotate the rest pose by `pc` about the line-attachment midpoint,
    // then the whole canopy + lines by `swing` about the hang line, then pull it out radially by `dr`
    const ropeR = ropes.filter((r) => r.side > 0);
    const mid = scale(add(v3(...ropeR[0].canopy), v3(...ropeR[1].canopy)), 0.5);
    const pose = (pc, dr) => {
      const xf = (pCanopy) => {
        let p = add(rest, rotAxis(sub(v3(...pCanopy), mid), X, pc));
        p = add(p, mid);
        const rad = norm(sub(add(rest, mid), hang));
        p = add(p, scale(rad, dr));
        return add(hang, rotAxis(sub(p, hang), X, swing));
      };
      return xf;
    };
    const stretch = (W * 0.6) / (ropes.reduce((a, r) => a + r.k, 0));   // static line stretch (approx.)
    let pc = 0, dr = 0;
    for (let it = 0; it < 40; it++) {
      const xf = pose(pc, dr);
      const e = ropeR.map((r) => len(sub(xf(r.canopy), v3(...r.pilot))) - (r.len0 + stretch));
      if (Math.abs(e[0]) < 1e-4 && Math.abs(e[1]) < 1e-4) break;
      const d = 1e-4;
      const xa = pose(pc + d, dr), xb = pose(pc, dr + d);
      const ea = ropeR.map((r) => len(sub(xa(r.canopy), v3(...r.pilot))) - (r.len0 + stretch));
      const eb = ropeR.map((r) => len(sub(xb(r.canopy), v3(...r.pilot))) - (r.len0 + stretch));
      const J = [[(ea[0] - e[0]) / d, (eb[0] - e[0]) / d], [(ea[1] - e[1]) / d, (eb[1] - e[1]) / d]];
      const det = J[0][0] * J[1][1] - J[0][1] * J[1][0];
      if (Math.abs(det) < 1e-12) break;
      pc -= (e[0] * J[1][1] - e[1] * J[0][1]) / det;
      dr -= (J[0][0] * e[1] - J[1][0] * e[0]) / det;
    }
    const xf = pose(pc, dr);
    const cgModel = xf(AF.canopy.cg);
    S.canopy.pos = pointW(main, B.rel(cgModel));
    S.canopy.vel = { ...S.vel };
    S.canopy.q = qNorm(qMul(S.q, qFromAxisAngle(X, swing + pc)));
    S.canopy.omega = V0();
  }

  function reset(init) {
    const vx = init.vx ?? 0, vy = init.vy ?? 0, vz = init.vz ?? 0;
    const V = Math.hypot(vx, vy, vz);
    const yaw = init.yaw ?? (Math.hypot(vx, vz) > 0.1 ? -Math.atan2(vx, -vz) : 0);
    const onGround = init.onGround ?? true;
    resetPanels();
    for (const c of B.contacts) { c.load = 0; c.pen = 0; }
    Object.assign(S, {
      vel: v3(vx, vy, vz), omega: V0(),
      stickP: 0, stickR: 0, rudder: 0,
      surf: { e: 0, a: 0, r: 0, flap: 0 },
      ab: 0, gearDown: init.gearDown ?? true, brakes: false, airbrake: false,
      onGround, landed: false, crashed: false, crashReason: '',
      aoa: 0, sideSlip: 0, stallFactor: 1, stallWarn: 0, spinning: false, flapApproach: false,
      autopilot: false, assist: false, overG: false,
      collapse: 0, collapseL: 0, collapseR: 0, lineG: 1, brakeL: 0, brakeR: 0, speedBar: 0, weightShift: 0,
    });
    S.flapExt = AF.flaps === 'gear' && S.gearDown ? 1 : AF.flaps === 'auto' ? 1 - sstep(AF.flapSpeed[0], AF.flapSpeed[1], V) : 0;
    apWas = false; bankHold = null; freeT = 0; pathRef = null; groundTrim = null; S.feel = 1; airTime = onGround ? 0 : 9; lowLoadT[0] = lowLoadT[1] = 0; acc = 0;
    touchdownArmed = !onGround; maxSinkContact = 0;
    S.trim = 0;
    let theta = init.pitch ?? 0, throttle = init.throttle ?? 0;
    S.pos = v3(init.x, init.y, init.z);                   // (altitude-dependent trim needs the start height)
    if (AF.fuel) S.fuel = init.fuel ?? AF.fuel.start ?? AF.fuel.capacity;
    const inSave = { ...input };
    Object.assign(input, { pitch: 0, roll: 0, rudder: 0, trim: 0, assist: false, autoTrim: false, autopilot: false, brakes: false, afterburner: false });

    if (!onGround && V > 1 && !twoBody) {
      const gamma = Math.atan2(vy, Math.hypot(vx, vz));
      const t = solveTrim({ V, gamma, gearDown: S.gearDown, flapExt: S.flapExt });
      theta = t.theta;
      S.trim = clamp(t.elevator / ctlCfg.trimRange, -1, 1);
      if (init.throttle == null || init.trimThrottle) throttle = t.throttle;
    } else if (onGround && !twoBody) {
      // take-off trim: trimmed for the take-off speed in the take-off configuration
      const t = solveTrim({ V: AF.vTakeoffTrim || 30, gamma: 0, gearDown: true, flapExt: S.flapExt });
      S.trim = clamp(t.elevator / ctlCfg.trimRange, -1, 1);
    }
    S.throttle = throttle; S.engine = throttle;
    input.throttle = throttle;

    if (onGround) {
      S.q = qFromEulerYXZ(yaw, AF.groundPitch || 0, 0);
      settleOnGround(init);
      if (twoBody) placeCanopy(0);
      // let the gear settle (brakes on, engine idle), then start from rest
      input.throttle = 0; input.brakes = true; S.throttle = 0; S.engine = 0; S.onGround = true;
      for (let i = 0, n = AF.water ? 4000 : 400; i < n && !S.crashed; i++) substep(H_STEP);
      S.vel = V0(); S.omega = V0();
      if (twoBody) { S.canopy.vel = V0(); S.canopy.omega = V0(); }
      S.crashed = false; S.crashReason = ''; S.landed = false;
      airTime = 0; touchdownArmed = false;
    } else if (twoBody) {
      // paraglider air start: let the pendulum find its own trim (the wing flies at its rigged speed)
      S.q = qFromEulerYXZ(yaw, 0, 0);
      S.pos = v3(init.x, init.y, init.z);
      placeCanopy(AF.canopy.trimPitchBack || 0);
      S.canopy.vel = { ...S.vel };
      input.throttle = throttle;
      S.onGround = false;
      const hold = v3(init.x, init.y, init.z);
      if (init.throttle == null) throttle = AF.startThrottle ?? 0.35;
      input.throttle = throttle; S.throttle = throttle; S.engine = throttle;
      noCollapse = true;
      for (let i = 0; i < 400 * 25 && !S.crashed; i++) {
        substep(H_STEP);
        // keep it at the start height while it settles (shift both bodies together)
        const dy = hold.y - S.pos.y;
        S.pos = v3(S.pos.x, S.pos.y + dy, S.pos.z);
        S.canopy.pos = v3(S.canopy.pos.x, S.canopy.pos.y + dy, S.canopy.pos.z);
      }
      noCollapse = false;
      for (const p of C.panels) { p.infl = 1; }
      // put it back where it was asked to start, heading as asked
      const dx = init.x - S.pos.x, dz = init.z - S.pos.z;
      S.pos = v3(init.x, init.y, init.z);
      S.canopy.pos = v3(S.canopy.pos.x + dx, S.canopy.pos.y, S.canopy.pos.z + dz);
      S.crashed = false; S.crashReason = '';
      airTime = 1; touchdownArmed = true;
    } else {
      S.q = qFromEulerYXZ(yaw, theta, init.roll ?? 0);
      S.pos = v3(init.x, init.y, init.z);
    }
    Object.assign(input, inSave, { throttle: S.throttle });
    S.throttle = input.throttle;
    derive(null);
    S.onGround = onGround;
    S.events.length = 0;
  }

  // place the aircraft so its gear rests on the ground (approximate static deflection)
  function settleOnGround(init) {
    let best = null;
    for (const c of B.contacts) {
      if (c.type === 'hard' || c.type === 'skid') continue;
      if (c.retract && !S.gearDown) continue;
      const rw = qRotate(S.q, c.r);
      // CG height for this contact to touch (a hull point rides about a third of a metre into the water)
      const need = c.type === 'hull' ? Math.max(groundHeight(init.x + rw.x, init.z + rw.z), waterLevel - 0.35) - rw.y
        : groundHeight(init.x + rw.x, init.z + rw.z) - rw.y;
      if (best === null || need > best) best = need;
    }
    const gear = B.contacts.filter((c) => c.type !== 'hard' && c.type !== 'skid' && !(c.retract && !S.gearDown));
    const kSum = gear.reduce((a, c) => a + (c.k ?? c.hk), 0) || 1;
    S.pos = v3(init.x, (best ?? init.y) - (gear.some((c) => c.type === 'hull') ? 0 : W / kSum), init.z);
    S.vel = V0();
  }

  return {
    state: S, input, step, reset, AF, CFG: AF, solveTrim,
    panels: allPanels, contacts: B.contacts, ropes,
    bodies: { main: B, canopy: C },
    // for tests / tools: aero forces on the main body at a given state with given controls
    _forces: (st, ctl) => bodyForces(B, st, ctl, { steady: true, engine: st.engine ?? 0, ab: 0 }),
  };
}
