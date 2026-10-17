// Bermuda Skies — Dornier Alpha Jet class full 6-DoF rigid-body flight model.
// Pure JS (no three.js dependency) so it can be simulated headlessly in Node.
//
// World frame: Y up, X east, Z south (same as three.js).
// Attitude quaternion q maps body -> world with the three.js body convention:
//   +X body = right, +Y body = up, -Z body = forward.
// Body angular rates (right-hand rule about the body axes):
//   px: rotation about +X (right) = nose UP  (pitch rate)
//   py: rotation about +Y (up)    = nose LEFT (yaw rate)
//   pz: rotation about +Z (back)  = LEFT roll (roll rate)
// So "right" inputs (A/D roll, Q/E rudder) drive NEGATIVE pz / py.
//
// Aerodynamics are evaluated in a right-handed aero frame
//   xf = forward, yr = right, zd = down
// (speeds vf, vr, vv; aoa/beta defined from them), forces are mapped to the
// three.js body frame as Fb = (Fr, -Fd, -Ff), and moments are expressed
// directly in the body frame:
//   Mx = pitch moment (nose-up +), My = yaw moment (nose-left +), Mz = roll moment (left-roll +).
//
// This is a real rigid body: forces (thrust, lift, drag, side force, gravity)
// and moments (stability, damping, control surfaces, stall) are integrated
// through the full inertia tensor. The pilot input is handled by an
// auto-trim elevator (P + slow integrator) so neutral stick trims level at
// the current speed and bank — keeping the flight fun and recoverable while
// the airframe has genuine 6-DoF dynamics.

import {
  v3, scale, dot, len, norm, clamp,
  qIdentity, qMul, qNorm, qFromAxisAngle, qRotate, qRotateInv, qFromEulerYXZ, qToEulerYXZ,
} from './math3d.js';

export const G = 9.81;
export const SPEED_OF_SOUND = 340; // m/s, constant arcade atmosphere

export const CFG = {
  // ---- airframe (Dornier Alpha Jet class, game-tuned) ----
  mass: 9200,             // kg (W ≈ 90.3 kN)
  wingArea: 44.5,         // m²
  cd0: 0.021,
  kDrag: 0.115,           // 1/(π·e·AR), AR ≈ 3.55
  cl0: 0.30,
  clAlpha: 4.8,           // per rad
  clMaxClean: 1.8,
  clMaxFlap: 2.3,
  aoaStallClean: 0.34,    // rad (~19.5°)
  aoaStallFlap: 0.40,     // rad
  clDrop: 9.0,            // CL loss per rad past stall (gentle, game-friendly)
  cdFlap: 0.035,
  cdGear: 0.018,
  flapCl0: 0.15,          // CL offset with flaps
  tDry: 60000,            // N (2× MTR-390 dry thrust)
  tABFactor: 1.6,         // afterburner multiplier (→ 96 kN total)
  rho: 1.225,
  // ---- inertia (kg·m²), THREE.JS BODY AXES: X = right (pitch), Y = up (yaw), Z = back (roll) ----
  ixx: 62000,             // pitch
  iyy: 132000,            // yaw
  izz: 16000,             // roll. Was 150000 (aero-axis value pasted onto the three.js roll
                          //   axis): ~10x too much roll inertia made the roll sluggish and,
                          //   with the old bank limiter, unrecoverable after takeoff.
  macRef: 1.4,            // m, pitch-moment reference length
  spanRef: 5.0,           // m, roll/yaw reference length
  // ---- aerodynamic derivatives (three.js body frame, signs per frame notes above) ----
  cmAlpha: -0.22,         // static stability (nose-down with AoA); margin ~ Cm/Ca = 0.046
  cmDelE: 0.38,           // elevator pull -> nose-up. Stability limit: trimP < |cmAlpha/cmDelE| ≈ 0.579
  cmQ: -0.30,             // pitch damping (strong: damps rotation overshoot quickly)
  clDelA: -0.16,          // δa = +stickR = right roll -> right-roll moment (Mz < 0)
  clBeta: 0.020,          // dihedral effect (slip right -> left-roll moment, stable)
  clP: -0.050,            // roll damping
  clR: -0.006,            // roll-yaw coupling
  cnDelR: -0.038,         // rudder right -> nose-right (My < 0)
  cnBeta: -0.060,         // weathervane (V-stability)
  cnR: -0.045,            // yaw damping
  cnP: -0.008,            // adverse yaw
  cyBeta: -1.10,          // side force per rad of sideslip (opposes slip)
  cyDelR: 0.45,           // side force from rudder
  // ---- control law ----
  stickMove: 2.2,         // virtual stick travel rate while key held (1/s)
  stickCenter: 2.0,       // pitch stick returns to center (1/s)
  stickAoA: 0.32,         // full-stick AoA offset (rad)
  trimP: 0.45,            // pitch P gain (MUST stay < |cmAlpha/cmDelE| ≈ 0.579 for stability)
  trimI: 1.2,             // trim integrator (1/s)
  stickEl: 0.25,          // direct stick->elevator authority (small: full pull must
                          //   stay within elevator reach so a held stick can't hold
                          //   the jet in a deep stall; stall nose-down can break it)
  minControlSpeed: 55,    // m/s, control authority scaling
  gammaLevel: 0.40,       // level-restore gain on flight-path angle (fun weathervane)
  gammaDead: 0.02,        // rad, small hysteresis dead zone around level flight
  biasAltLo: 80,          // m AGL-ish: level-restore bias fades in from this height
  biasAltHi: 300,         // ...and is fully active above this (low altitude is left
                          //   alone so landing approaches and water dives keep sinking)
  stickPullThresh: 0.5,   // stick magnitude that counts as a deliberate pull
  trimBankMin: 0.35,      // |cos(bank)| below which the auto-trim stops asking for more g
  // ---- roll control law (DOS-sim style: rate command, attitude hold) ----
  // Holding a roll key commands a roll RATE (full 360° rolls allowed, no bank
  // limit). Releasing the key stops the roll and HOLDS that bank exactly;
  // small banks (< bankSnap) snap back to wings level.
  rollStickMove: 5.0,     // virtual roll stick travel while key held (1/s)
  rollStickCenter: 20.0,  // roll stick return / reversal rate (1/s)
  rollRateMax: 1.75,      // rad/s (~100°/s) full-stick roll rate at speed
  rollFullSpeed: 75,      // m/s, full roll rate available above this
  rollTau: 0.10,          // s, roll-rate tracking time constant
  rollStopTau: 0.035,     // s, arrest time constant when the key is released (crisp stop)
  aileronMax: 0.6,        // rad, aileron travel
  bankHoldGain: 2.5,      // 1/s, bank-hold loop gain
  bankHoldRateMax: 0.8,   // rad/s, max roll rate the bank-hold / autopilot uses
  bankSnap: 0.09,         // rad (~5°): released below this bank -> roll wings level
  cdAirbrake: 0.045,      // airbrake drag (B in flight)
  apAltGain: 0.0015,      // autopilot: rad of climb angle per m of altitude error
  apGammaGain: 0.60,      // autopilot: AoA bias per rad of flight-path error (at apRefSpeed)
  apRefSpeed: 120,        // m/s, speed the autopilot gains are quoted at
  // ---- ground handling ----
  gearHDown: 1.6,
  gearHUp: 0.9,
  takeoffLiftRatio: 1.03,
  hardLandVy: -7,         // m/s sink rate that kills a touchdown
  bankCrash: 1.0,         // rad, wings-off touchdown
  slopeCrash: 0.55,       // terrain slope (dy/dx) that kills a landing
  rollFriction: 0.45,     // m/s²
  brakeDecel: 13,         // m/s²
  waterLevel: 0,
};

export function createFlightModel({ groundHeight }) {
  // groundHeight(x, z) -> terrain elevation (negative = seabed)
  const S = {
    pos: v3(0, 0, 0),
    vel: v3(0, 0, 0),
    q: qIdentity(),
    omega: v3(0, 0, 0),    // body rates (px pitch-up, py yaw-left, pz roll-left)
    stickP: 0,
    stickR: 0,
    throttle: 0,
    ab: 0,                // afterburner state 0..1
    gearDown: true,
    flapExt: 1,           // flaps follow the gear (0..1)
    brakes: false,
    onGround: true,
    landed: false,
    crashed: false,
    crashReason: '',
    aoa: 0,
    sideSlip: 0,
    stallFactor: 1,
    speed: 0,
    mach: 0,
    gLoad: 1,
    vsi: 0,
    events: [],           // {type:'touchdown'|'splash', vy} for audio
  };
  const input = {
    pitch: 0,             // +1 = stick BACK (nose up), -1 = stick forward. Key mapping lives in main.js.
    roll: 0,              // +1 = roll right
    rudder: 0,            // +1 = right rudder
    throttle: 0,
    afterburner: false, brakes: false, gearDown: true,
    autopilot: false,     // wings level + altitude hold (any stick input should clear it)
  };

  // internal control-surface / trim state
  let rates = v3(0, 0, 0);   // px, py, pz (three.js body frame)
  let trimInt = 0;
  let deltaE = 0, deltaA = 0, deltaR = 0;
  // roll control law state: 'stick' (key held) -> 'stop' (arresting the roll) -> 'hold'
  let rollMode = 'hold';
  let rollStopT = 0;
  let bankHold = 0;          // rad (Euler roll, + = LEFT bank); null = capture on next step
  let apWas = false;
  let apAlt = 0;
  // lightweight per-substep diagnostics (for headless debugging; tiny)
  S._dbg = { deltaE: 0, deltaA: 0, deltaR: 0, trimInt: 0, eNeutral: 0, aoaNeutral: 0, Mx: 0, Mz: 0, stickP: 0 };

  function toward0(x, dx) {
    if (x > 0) return Math.max(0, x - dx);
    if (x < 0) return Math.min(0, x + dx);
    return 0;
  }

  function crash(reason) {
    if (S.crashed) return;
    S.crashed = true;
    S.crashReason = reason;
    S.omega = v3(0, 0, 0);
    rates = v3(0, 0, 0);
  }

  // public step: substep so the integration stays stable at high speed
  function step(dt) {
    if (S.crashed) return;
    S.events.length = 0;
    const n = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / n;
    for (let i = 0; i < n; i++) substep(h);
  }

  function substep(h) {
    // ---- system spool-ups ----
    S.throttle += clamp(input.throttle - S.throttle, -h * 0.9, h * 0.9);
    // afterburner only lights at (near) full military power
    const abOn = input.afterburner && S.throttle > 0.95;
    S.ab += clamp((abOn ? 1 : 0) - S.ab, -h * 3.0, h * 2.5);
    S.flapExt += clamp((S.gearDown ? 1 : 0) - S.flapExt, -h * 1.3, h * 1.3);
    S.brakes = input.brakes;
    S.airbrake = input.brakes && !S.onGround;   // B: wheel brakes on the ground, airbrake aloft
    // autopilot: capture the altitude on engagement, never on the ground
    const ap = input.autopilot && !S.onGround;
    if (ap && !apWas) apAlt = S.pos.y;
    apWas = ap;
    S.autopilot = ap;

    const v = S.vel;
    const V = len(v);
    S.speed = V;
    S.mach = V / SPEED_OF_SOUND;

    // ---- velocities in body / aero frame ----
    const velB = qRotateInv(S.q, v);
    const vf = -velB.z;             // forward speed
    const vr = velB.x;              // right side-slip component
    // AoA: positive when the nose is ABOVE the flight path (wind from below).
    // velB.y is the velocity's up component, so the wind's up component is -velB.y.
    const aoa = V > 1e-6 ? Math.atan2(-velB.y, vf) : 0;
    const beta = V > 1e-6 ? Math.atan2(vr, vf) : 0;
    S.aoa = aoa;
    S.sideSlip = beta;

    // ---- lift curve (flaps shift CL0, stall point, CLmax) ----
    const fe = S.flapExt;
    const cl0e = CFG.cl0 + CFG.flapCl0 * fe;
    const aoaS = CFG.aoaStallClean + (CFG.aoaStallFlap - CFG.aoaStallClean) * fe;
    const clMax = CFG.clMaxClean + (CFG.clMaxFlap - CFG.clMaxClean) * fe;
    let cl;
    if (aoa < aoaS) cl = cl0e + CFG.clAlpha * aoa;
    else cl = clMax - CFG.clDrop * (aoa - aoaS);
    cl = clamp(cl, -0.6, clMax);
    S.stallFactor = clamp(1 - Math.max(0, aoa - aoaS) * 4, 0.2, 1);

    const qS = 0.5 * CFG.rho * V * V * CFG.wingArea;

    // ---- drag ----
    const M = S.mach;
    let cdWave = 0;
    if (M > 0.8 && M <= 1.0) cdWave = 0.004 * ((M - 0.8) / 0.2) ** 2;
    else if (M > 1.0 && M <= 1.2) cdWave = 0.004 + 0.012 * ((M - 1.0) / 0.2) ** 2;
    else if (M > 1.2) cdWave = 0.016 + 0.12 * ((M - 1.2) / 0.1) ** 1.5;
    const cd = CFG.cd0 + CFG.kDrag * cl * cl
      + CFG.cdFlap * fe + (S.gearDown ? CFG.cdGear : 0) + (S.airbrake ? CFG.cdAirbrake : 0)
      + 0.012 * deltaE * deltaE + 0.008 * deltaA * deltaA + 0.006 * deltaR * deltaR
      + cdWave;
    const lift = qS * cl;
    const drag = qS * cd;
    const thrust = CFG.tDry * S.throttle * (1 + (CFG.tABFactor - 1) * S.ab);

    // ---- virtual pitch stick (keyboard-friendly) ----
    if (input.pitch !== 0) S.stickP = clamp(S.stickP + input.pitch * CFG.stickMove * h, -1, 1);
    else S.stickP = toward0(S.stickP, CFG.stickCenter * h);

    // ---- trim target AoA (auto-trim: level at current speed, coordinated in bank) ----
    const eul = qToEulerYXZ(S.q);
    const bankRoll = eul.roll;
    const gamma = V > 1e-6 ? Math.asin(clamp(v.y / V, -1, 1)) : 0;
    // Load factor the auto-trim asks for: 1/cos(bank) for a level coordinated
    // turn, NEGATIVE when inverted (push to hold inverted level flight), and
    // blended smoothly through zero around knife-edge (|cos| < trimBankMin).
    const cb = Math.cos(bankRoll);
    const cbm = CFG.trimBankMin;
    const nTrim = Math.abs(cb) >= cbm ? 1 / cb : cb / (cbm * cbm);
    const clW = (CFG.mass * G * Math.cos(gamma) * nTrim) / Math.max(qS, 1);
    const aoaNeutral = clamp((clW - cl0e) / CFG.clAlpha, -0.2, aoaS - 0.02);
    // Level-restore bias (fun weathervane): climb (gamma > 0) -> level it,
    // EXCEPT a clean full-stick pull (let the AoA rise to a real stall — a
    // deliberate maneuver); descent (gamma < -dead) -> level it (stall
    // recovery, high-speed sink). The bias fades out below ~80-300 m so a
    // slowing landing approach or a dive into the sea keeps its sink.
    const altFactor = clamp((S.pos.y - CFG.biasAltLo) / (CFG.biasAltHi - CFG.biasAltLo), 0, 1);
    let levelBias = 0;
    if (gamma > 0) {
      const stickPull = Math.abs(S.stickP) > CFG.stickPullThresh && !S.gearDown;
      levelBias = stickPull ? 0 : CFG.gammaLevel * gamma * altFactor;
    } else if (gamma < -CFG.gammaDead) {
      levelBias = CFG.gammaLevel * gamma * altFactor; // negative -> nose-up, levels the dive
    }
    if (ap) {
      // autopilot: altitude hold through the flight-path angle, at any height
      // gains scale with speed: lift per rad of AoA grows with V², climb rate per
      // rad of flight path with V, so fixed gains oscillate at high speed
      const vr = CFG.apRefSpeed / Math.max(V, 40);
      const gammaCmd = clamp((apAlt - S.pos.y) * CFG.apAltGain * clamp(vr, 0.4, 1.5), -0.08, 0.08);
      levelBias = CFG.apGammaGain * clamp(vr * vr, 0.15, 1.5) * (gamma - gammaCmd);
    }
    // AoA only moves the flight path vertically in proportion to cos(bank):
    // zero at knife-edge, and reversed when inverted.
    levelBias *= cb;
    // AoA target clamped at the CLEAN stall minus margin, so the flapped
    // takeoff (higher stall AoA) has headroom and doesn't deep-stall.
    const aoaTarget = clamp(aoaNeutral + S.stickP * CFG.stickAoA - levelBias, -0.22, CFG.aoaStallClean - 0.03);
    const effAir = clamp(V / CFG.minControlSpeed, 0, 1) * (0.35 + 0.65 * S.stallFactor);

    // ---- control surfaces (first-order lag) ----
    // Elevator = direct stick linkage (like a real stick-elevator cable) + an
    // auto-trim PI that holds the trim AoA. The trim only integrates in the AIR:
    // winding it up on the ground would dump full elevator at rotation and
    // deep-stall the jet on liftoff.
    const eNeutral = aoaTarget - aoa;
    if (S.onGround) {
      trimInt = 0;
      deltaE += (0 - deltaE) * (1 - Math.exp(-h / 0.10));
    } else {
      // Freeze the trim integrator while the stick is deflected: integrating a
      // commanded AoA offset winds the elevator deep into the stall during a
      // pull. The integrator only remembers the NEUTRAL trim (hands-off state),
      // so a full-stick pull settles at a mild stall and breaks on release.
      if (Math.abs(S.stickP) < 0.15) trimInt += CFG.trimI * eNeutral * effAir * h;
      trimInt = clamp(trimInt, -0.5, 0.5);
      const stickEff = S.stickP * (0.3 + 0.7 * S.stallFactor); // deep stall sheds stick authority
      const dETarget = clamp(stickEff * CFG.stickEl + (CFG.trimP * eNeutral + trimInt) * effAir, -0.6, 0.6);
      deltaE += (dETarget - deltaE) * (1 - Math.exp(-h / 0.10));
    }

    // aerodynamic moment authority falls off at low speed / in stall
    const mEff = 0.25 + 0.75 * effAir;

    // ---- roll: rate command / attitude hold (classic DOS-sim keyboard feel) ----
    // OLD BUG: the aileron was eased to ZERO past ~57° bank in BOTH directions,
    // so once the bank crept past the limit (it did, hands-off, right after
    // takeoff) the opposite key could no longer roll the wings back: "roll
    // stops working". Now the keys command a roll rate in either direction at
    // any bank, and releasing them holds the bank exactly (no spiral creep).
    const reversing = input.roll * S.stickR < 0;
    if (input.roll !== 0 && !reversing) S.stickR = clamp(S.stickR + input.roll * CFG.rollStickMove * h, -1, 1);
    else S.stickR = toward0(S.stickR, CFG.rollStickCenter * h);
    const pR = -rates.z;                                   // right-roll rate (rad/s)
    const rollRateMax = CFG.rollRateMax * clamp((V - 25) / (CFG.rollFullSpeed - 25), 0.3, 1);
    let pRcmd = 0;
    if (Math.abs(S.stickR) > 0.02 && !S.onGround) {
      rollMode = 'stick';
      pRcmd = S.stickR * rollRateMax;
    } else {
      if (rollMode === 'stick') { rollMode = 'stop'; rollStopT = 0; }
      if (rollMode === 'stop') {
        rollStopT += h;
        if (Math.abs(pR) < 0.06 || rollStopT > 0.6) { rollMode = 'hold'; bankHold = null; }
      }
      if (ap) { rollMode = 'hold'; bankHold = 0; }
      if (rollMode === 'hold') {
        if (Math.abs(eul.pitch) > 1.15) {
          bankHold = null;                                 // near vertical: bank is undefined, hold rate 0
        } else {
          if (bankHold === null) bankHold = Math.abs(bankRoll) < CFG.bankSnap ? 0 : bankRoll;
          let err = bankRoll - bankHold;                   // + = too far LEFT -> roll right
          if (err > Math.PI) err -= 2 * Math.PI;
          if (err < -Math.PI) err += 2 * Math.PI;
          pRcmd = clamp(CFG.bankHoldGain * err, -CFG.bankHoldRateMax, CFG.bankHoldRateMax);
        }
      }
    }
    // dynamic inversion: aileron that produces the wanted roll acceleration
    // given the current damping / dihedral / coupling moments
    const aRoll = (pRcmd - pR) / (rollMode === 'stop' ? CFG.rollStopTau : CFG.rollTau); // wanted right-roll accel
    const gyroZ = rates.x * rates.y * (CFG.ixx - CFG.iyy);
    const mzNeed = (-aRoll * CFG.izz - gyroZ) / mEff;      // Mz (+ = left roll) needed
    const qSb = Math.max(qS * CFG.spanRef, 1);
    const dANeed = (mzNeed / qSb - CFG.clBeta * beta - CFG.clP * rates.z - CFG.clR * rates.y) / CFG.clDelA;
    const dATarget = S.onGround ? S.stickR * CFG.aileronMax : clamp(dANeed, -CFG.aileronMax, CFG.aileronMax);
    deltaA += (dATarget - deltaA) * (1 - Math.exp(-h / 0.03));

    const dRTarget = clamp(input.rudder, -1, 1) * 0.32;
    deltaR += (dRTarget - deltaR) * (1 - Math.exp(-h / 0.08));

    // ---- moments (three.js body frame: Mx nose-up+, My nose-left+, Mz left-roll+) ----
    let Mx = qS * CFG.macRef * (
      CFG.cmAlpha * aoa + CFG.cmDelE * deltaE + CFG.cmQ * rates.x
    );
    if (aoa > aoaS) Mx -= qS * CFG.macRef * 0.20 * (aoa - aoaS);   // stall nose-down
    const My = qS * CFG.spanRef * (
      CFG.cnDelR * deltaR + CFG.cnBeta * beta + CFG.cnR * rates.y + CFG.cnP * rates.z
    );
    const Mz = qS * CFG.spanRef * (
      CFG.clDelA * deltaA + CFG.clBeta * beta + CFG.clP * rates.z + CFG.clR * rates.y
    );

    // ---- angular rates (full Euler equations, diagonal inertia tensor) ----
    const pDot = (Mx * mEff + rates.y * rates.z * (CFG.iyy - CFG.izz)) / CFG.ixx;
    const qDot = (My * mEff + rates.z * rates.x * (CFG.izz - CFG.ixx)) / CFG.iyy;
    const rDot = (Mz * mEff + rates.x * rates.y * (CFG.ixx - CFG.iyy)) / CFG.izz;

    if (S.onGround) {
      // ground roll: the gear holds the airframe, rotation is driven directly
      // (gentle, like a real jet — too fast a rotation deep-stalls on liftoff)
      const vFrac = clamp(V / 60, 0, 1);
      rates.x = input.pitch * 0.15 * vFrac * (0.35 + 0.65 * clamp(V / 40, 0, 1));
      rates.z = 0;
      // nosewheel steering: rudder, plus the roll keys at taxi speeds (as in
      // the DOS sims, left/right steer on the ground), fading out by ~70 m/s
      const steer = clamp(input.rudder + input.roll * 0.5 * (1 - clamp((V - 30) / 40, 0, 1)), -1, 1);
      let rYaw = -steer * 1.6 * clamp(V / 35, 0, 1);
      if (V > 1.5) {
        // auto-align nose to direction of travel when slow
        const fwd = qRotate(S.q, v3(0, 0, -1));
        const vHeading = Math.atan2(v.x, -v.z);
        const fHeading = Math.atan2(fwd.x, -fwd.z);
        let d = vHeading - fHeading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        rYaw -= d * 1.2 * (1 - clamp(V / 90, 0, 1));
      }
      rates.y = rYaw;
    } else {
      rates.x = clamp(rates.x + pDot * h, -6, 6);
      rates.y = clamp(rates.y + qDot * h, -6, 6);
      rates.z = clamp(rates.z + rDot * h, -6, 6);
    }
    S.omega = rates;
    S._dbg.deltaE = deltaE; S._dbg.deltaA = deltaA; S._dbg.deltaR = deltaR;
    S._dbg.trimInt = trimInt; S._dbg.eNeutral = eNeutral; S._dbg.aoaNeutral = aoaNeutral;
    S._dbg.Mx = Mx; S._dbg.Mz = Mz; S._dbg.stickP = S.stickP;
    S._dbg.rollMode = rollMode; S._dbg.bankHold = bankHold; S._dbg.pRcmd = pRcmd;

    // ---- integrate attitude ----
    const wmag = len(rates);
    if (wmag * h > 1e-9) {
      S.q = qNorm(qMul(S.q, qFromAxisAngle(norm(rates), wmag * h)));
    }

    // ---- ground attitude clamp (jet stays on its gear) ----
    if (S.onGround) {
      const e = qToEulerYXZ(S.q);
      S.q = qFromEulerYXZ(
        e.yaw,
        clamp(e.pitch, -0.10, 0.24),
        clamp(e.roll, -0.06, 0.06)
      );
    }

    // ---- forces & velocity ----
    const fwd = qRotate(S.q, v3(0, 0, -1));
    const groundH = groundHeight(S.pos.x, S.pos.z);
    const gearH = S.gearDown ? CFG.gearHDown : CFG.gearHUp;
    const pitch = qToEulerYXZ(S.q).pitch;
    const roll = qToEulerYXZ(S.q).roll;

    if (S.onGround) {
      // rolling friction / brakes (horizontal)
      const vs = Math.hypot(v.x, v.z);
      if (vs > 1e-4) {
        const decel = (CFG.rollFriction + (S.brakes ? CFG.brakeDecel : 0)) * h;
        const cut = Math.min(decel, vs);
        v.x -= (v.x / vs) * cut;
        v.z -= (v.z / vs) * cut;
      }
      v.y = 0;
      // thrust along (horizontal) nose, drag along -velocity (horizontal)
      const fHl = Math.hypot(fwd.x, fwd.z);
      if (fHl > 1e-6 && thrust > 0) {
        v.x += (fwd.x / fHl) * (thrust * h) / CFG.mass;
        v.z += (fwd.z / fHl) * (thrust * h) / CFG.mass;
      }
      const vHl = Math.hypot(v.x, v.z);
      if (vHl > 1e-6) {
        v.x -= (v.x / vHl) * (drag * h) / CFG.mass;
        v.z -= (v.z / vHl) * (drag * h) / CFG.mass;
      }
      // rotate / lift-off
      if (lift > CFG.mass * G * CFG.takeoffLiftRatio && pitch > 0.03) {
        S.onGround = false;
        S.landed = false;
        v.y = Math.max(v.y, 1.2);
      }
      // rolling into the sea or up a cliff
      if (groundH < CFG.waterLevel + 0.3 && V > 5) crash('splashdown');
      else if (terrainSlope(groundHeight, S.pos.x, S.pos.z) > CFG.slopeCrash && V > 30) crash('terrain');
    } else {
      // airborne: forces in aero frame -> three.js body frame -> world frame
      const side = qS * (CFG.cyBeta * beta + CFG.cyDelR * deltaR);
      const windU = V > 1e-6 ? v3(vf / V, vr / V, velB.y / V) : v3(1, 0, 0); // unit velocity (fwd, right, up)
      const Ff = thrust - drag * windU.x;      // forward
      const Fr = side - drag * windU.y;        // right
      const Fd = -lift - drag * windU.z;       // down
      const Fb = v3(Fr, -Fd, -Ff);             // three.js body (right, up, back)
      // Body force -> world; gravity is a WORLD-frame vector (0, -G, 0).
      const Fw = qRotate(S.q, Fb);
      v.x += (Fw.x / CFG.mass) * h;
      v.y += (Fw.y / CFG.mass - G) * h;
      v.z += (Fw.z / CFG.mass) * h;

      // ground contact
      const surface = groundH + gearH;
      if (S.pos.y <= surface && v.y <= 0.01) {
        const overWater = groundH < CFG.waterLevel + 0.2;
        const sl = terrainSlope(groundHeight, S.pos.x, S.pos.z);
        if (overWater || (!S.gearDown && V > 20) || v.y < CFG.hardLandVy ||
            Math.abs(roll) > CFG.bankCrash || sl > CFG.slopeCrash) {
          if (overWater) crash('splashdown');
          else if (!S.gearDown) crash('gear-up');
          else if (Math.abs(roll) > CFG.bankCrash) crash('wings-off');
          else if (v.y < CFG.hardLandVy) crash('hard-landing');
          else crash('terrain');
        } else {
          S.onGround = true;
          S.landed = true;
          const vy = v.y;
          S.pos.y = surface;
          v.y = 0;
          rates.z = 0;
          rates.y *= 0.2;
          S.events.push({ type: 'touchdown', vy });
        }
      }
      // water (over the ocean)
      if (!S.crashed && S.pos.y < CFG.waterLevel + 0.8 &&
          groundH < CFG.waterLevel + 0.2) {
        crash('splashdown');
        S.events.push({ type: 'splash', vy: v.y });
      }
    }

    // ---- position ----
    if (!S.crashed) {
      S.pos.x += v.x * h;
      S.pos.y += v.y * h;
      S.pos.z += v.z * h;
      if (S.onGround) {
        S.pos.y = groundHeight(S.pos.x, S.pos.z) + gearH;
        if (S.pos.y < CFG.waterLevel + 0.3) crash('splashdown');
      }
    }

    // derived
    S.vsi = v.y;
    S.gLoad = V > 20 ? lift / (CFG.mass * G) : 1;
    if (S.onGround) S.landed = S.landed && V < 2 && S.throttle < 0.3;
  }

  function reset(init) {
    Object.assign(S, {
      pos: v3(init.x, init.y, init.z),
      vel: v3(init.vx ?? 0, init.vy ?? 0, init.vz ?? 0),
      q: init.yaw != null ? qFromEulerYXZ(init.yaw, init.pitch ?? 0, init.roll ?? 0) : qIdentity(),
      omega: v3(0, 0, 0),
      stickP: 0,
      stickR: 0,
      throttle: init.throttle ?? 0,
      ab: 0,
      gearDown: init.gearDown ?? true,
      flapExt: (init.gearDown ?? true) ? 1 : 0,
      brakes: false,
      onGround: init.onGround ?? true,
      landed: false,
      crashed: false,
      crashReason: '',
      aoa: 0,
      sideSlip: 0,
      stallFactor: 1,
      speed: 0,
      mach: 0,
      gLoad: 1,
      vsi: 0,
    });
    rates = v3(0, 0, 0);
    trimInt = 0;
    deltaE = 0; deltaA = 0; deltaR = 0;
    rollMode = 'hold'; rollStopT = 0; bankHold = null; apWas = false; apAlt = S.pos.y;
    S.airbrake = false;
    S.autopilot = false;
    S.events.length = 0;
  }

  return { state: S, input, step, reset, CFG };
}

// Terrain slope magnitude via finite differences.
export function terrainSlope(groundHeight, x, z, d = 6) {
  const gx = (groundHeight(x + d, z) - groundHeight(x - d, z)) / (2 * d);
  const gz = (groundHeight(x, z + d) - groundHeight(x, z - d)) / (2 * d);
  return Math.hypot(gx, gz);
}
