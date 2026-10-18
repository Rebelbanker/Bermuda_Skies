// Bermuda Skies — light-aircraft flight model: ULTRALIGHT and POWERED PARAGLIDER (PPG).
// Pure JS (no three.js) so it runs headlessly in Node. Same `state` / `input` / `step` / `reset`
// interface as flightModel.js (the jet), so main.js, the HUD and the audio work with either.
//
// "Realistic-lite": a point-mass in wind axes, not a full 6-DoF body. The states are
//   V   airspeed (m/s)          gam  flight-path angle (rad, + = climbing)
//   chi heading (rad, compass: 0 = north, + = clockwise / turning right)
//   mu  bank about the velocity vector (rad, + = right wing down)
//   alpha  angle of attack (rad)
// and the forces are the real ones: lift and drag from a CL(alpha) curve with a stall, a propeller
// thrust curve, and gravity. So the energy behaviour is genuine — power sets the climb rate, a bank
// needs more lift (so the aircraft sinks or slows if you do not give it more), a stall drops the
// nose and sinks, idle is a glide at the aircraft's own glide ratio — while the attitude is
// derived from the flight path (V, gam, chi), the bank and alpha. That keeps these slow, floaty
// aircraft stable and easy to fly with a keyboard.
//
// CONTROL LAWS (the "pilot's trim"):
//   Pitch stick   = airspeed. Hands-off the aircraft holds its trim speed (vTrim); stick back
//                   (DOS "↓") slows it towards vSlow, stick forward speeds it up towards vFast. The
//                   stick springs back to centre, like the jet.
//   Throttle      = climb rate. The commanded flight path is what the thrust can sustain at the
//                   target speed (so power = climb, idle = glide), plus a speed-error term.
//   Roll          ULTRALIGHT: arrow keys command a roll RATE, release HOLDS the bank (< 5° snaps
//                   level) — same feel as the jet. PPG: the key is a brake toggle / weight shift
//                   that commands a BANK ANGLE; release and the pendulum swings it level again.
//   Banked turns  the pitch law asks for 1/cos(bank) of lift, as a pilot would — until the wing
//                   runs out of lift (stall).
//
// World frame: Y up, X east, Z south (three.js). Body: +X right, +Y up, -Z forward.

import { v3, clamp, qNorm } from './math3d.js';

export const G = 9.81;
const RHO = 1.225;

// ------------------------------------------------------------------------------------------
// Aircraft profiles. Numbers are real-world-ish (a Quicksilver/Kitfox class ultralight; a
// 25 m² paraglider wing with a 25 hp pusher motor) and tuned so the performance feels right.
// ------------------------------------------------------------------------------------------
export const ULTRALIGHT = {
  id: 'ultralight',
  kind: 'ultralight',
  name: 'Ultralight',
  mass: 250,              // kg (aircraft + pilot + fuel)  -> W = 2.45 kN
  wingArea: 15,           // m²  (wing loading ~ 16.7 kg/m²)
  cd0: 0.075,             // draggy: open frame, struts, wires, fixed gear (glide ~ 6:1)
  kInd: 0.075,            // induced drag factor  1/(pi e AR)
  cl0: 0.30,
  clAlpha: 4.6,           // per rad
  aoaStall: 0.23,         // rad (13°)  -> CLmax = 1.36, power-off stall ~ 27 kt
  aoaMin: -0.14,
  clDrop: 5.0,            // CL lost per rad past the stall (gentle, mushy stall)
  stallBuffet: 0.025,     // rad below the stall point where the buffet / STALL warning starts
  // speeds (m/s): hands-off trim, full-back stick, full-forward stick
  vTrim: 22.5, vSlow: 16.5, vFast: 30,
  // engine / propeller: thrust = throttle * min(static, power/V)
  thrustStatic: 820, propPower: 24000,
  throttleRate: 1.6,
  // pitch / flight-path loop
  tauAlpha: 0.18, kGamma: 1.3, kSpeed: 0.03, gammaMax: 0.55, gamDotMax: 0.9,
  stickMove: 2.2, stickCenter: 2.2,
  // roll
  rollMode: 'hold', bankMax: 1.15, rollRateMax: 0.85, rollTau: 0.22, bankHoldGain: 2.4, bankSnap: 0.09,
  rollStickMove: 5.0, rollStickCenter: 20.0,
  rudderYawRate: 0.14,
  // autopilot (wings level + altitude hold + auto-throttle)
  apAltGain: 0.012, apGammaMax: 0.16,
  // ground handling (tricycle gear; centre of mass sits gearH above the ground)
  gearH: 1.25, rollFric: 0.45, brakeDecel: 3.6, idleDecel: 0, steerRate: 0.75,
  restPitch: 0.03, rotateRange: 0.24, pushRange: 0.0, rotateSpeed: 9, groundPitchTau: 0.35,
  pitchMaxGround: 0.2, pitchMinGround: 0.0, liftRatio: 1.0, liftPitchMin: 0.045,
  // crash limits
  hardLandVy: -4.5, maxTouchdownSpeed: 40, bankCrash: 0.42, slopeCrash: 0.33, slopeCrashSpeed: 8,
  hasGear: true, canBrake: true,
};

export const PPG = {
  id: 'ppg',
  kind: 'ppg',
  name: 'Powered paraglider',
  mass: 130,              // kg (pilot + wing + motor + fuel)  -> W = 1.27 kN
  wingArea: 25,           // m² projected
  cd0: 0.055,             // wing + lines + pilot + frame
  kInd: 0.061,            // glide ratio ~ 8:1 at trim
  cl0: 0.40,
  clAlpha: 3.9,
  aoaStall: 0.21,         // CLmax ~ 1.22 -> stall ~ 8 m/s (16 kt)
  aoaMin: -0.04,
  clDrop: 3.0,
  stallBuffet: 0.03,
  vTrim: 11.5, vSlow: 8.6, vFast: 17,    // trim ~ 22 kt, brakes ~ 17 kt, speed bar ~ 33 kt
  thrustStatic: 560, propPower: 9500,
  throttleRate: 1.0,
  tauAlpha: 0.35, kGamma: 1.0, kSpeed: 0.05, gammaMax: 0.5, gamDotMax: 0.7,
  stickMove: 2.0, stickCenter: 1.4,
  // the brake toggles / weight shift command a bank angle; the pendulum levels the wing again
  rollMode: 'center', bankMax: 0.62, rollTau: 0.95, bankHoldGain: 0, bankSnap: 0,
  rollStickMove: 1.8, rollStickCenter: 2.4,
  rudderYawRate: 0,
  cdBrake: 0.025,         // extra drag with deep brakes (stick back)
  apAltGain: 0.02, apGammaMax: 0.14,
  gearH: 0.95, rollFric: 0.15, brakeDecel: 5.0, idleDecel: 1.4, steerRate: 0.9,
  restPitch: 0.13, rotateRange: 0.10, pushRange: 0.06, rotateSpeed: 5, groundPitchTau: 0.5,
  pitchMaxGround: 0.25, pitchMinGround: 0.04, liftRatio: 1.0, liftPitchMin: 0.04,
  hardLandVy: -4.0, maxTouchdownSpeed: 15, bankCrash: 0.5, slopeCrash: 0.5, slopeCrashSpeed: 6,
  hasGear: false, canBrake: true,
};

export const PROFILES = { ultralight: ULTRALIGHT, ppg: PPG };

// ---- helpers ---------------------------------------------------------------------------------

function toward0(x, dx) {
  if (x > 0) return Math.max(0, x - dx);
  if (x < 0) return Math.min(0, x + dx);
  return 0;
}

// Rotation matrix with columns (right, up, back) -> unit quaternion (three.js body convention).
function qFromBasis(r, u, b) {
  const m00 = r.x, m01 = u.x, m02 = b.x;
  const m10 = r.y, m11 = u.y, m12 = b.y;
  const m20 = r.z, m21 = u.z, m22 = b.z;
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s;
  }
  return qNorm({ x, y, z, w });
}

/**
 * Attitude from the flight path: heading chi, flight-path angle gam, bank mu (about the velocity
 * vector), angle of attack alpha, and an optional yaw offset psi (rudder skid, + = nose right).
 */
export function attitudeQuat(chi, gam, mu, alpha, psi = 0) {
  const sc = Math.sin(chi), cc = Math.cos(chi), sg = Math.sin(gam), cg = Math.cos(gam);
  const w = v3(sc * cg, sg, -cc * cg);                 // velocity direction
  const rH = v3(cc, 0, sc);                            // horizontal right
  const uP = v3(-sc * sg, cg, cc * sg);                // up, perpendicular to the velocity, in the vertical plane
  const cm = Math.cos(mu), sm = Math.sin(mu);
  const right = v3(rH.x * cm - uP.x * sm, rH.y * cm - uP.y * sm, rH.z * cm - uP.z * sm);
  const up1 = v3(uP.x * cm + rH.x * sm, uP.y * cm + rH.y * sm, uP.z * cm + rH.z * sm);
  const ca = Math.cos(alpha), sa = Math.sin(alpha);
  let fwd = v3(w.x * ca + up1.x * sa, w.y * ca + up1.y * sa, w.z * ca + up1.z * sa);
  const up = v3(up1.x * ca - w.x * sa, up1.y * ca - w.y * sa, up1.z * ca - w.z * sa);
  let rt = right;
  if (psi !== 0) {
    const cp = Math.cos(psi), sp = Math.sin(psi);
    const f2 = v3(fwd.x * cp + rt.x * sp, fwd.y * cp + rt.y * sp, fwd.z * cp + rt.z * sp);
    rt = v3(rt.x * cp - fwd.x * sp, rt.y * cp - fwd.y * sp, rt.z * cp - fwd.z * sp);
    fwd = f2;
  }
  return qFromBasis(rt, up, v3(-fwd.x, -fwd.y, -fwd.z));
}

export function terrainSlope(groundHeight, x, z, d = 6) {
  const gx = (groundHeight(x + d, z) - groundHeight(x - d, z)) / (2 * d);
  const gz = (groundHeight(x, z + d) - groundHeight(x, z - d)) / (2 * d);
  return Math.hypot(gx, gz);
}

// ---- the model -------------------------------------------------------------------------------

export function createLightModel({ groundHeight, profile = ULTRALIGHT }) {
  const C = { ...profile };
  const W = C.mass * G;
  const clMax = C.cl0 + C.clAlpha * C.aoaStall;
  const WATER = 0;

  const S = {
    kind: C.kind,
    pos: v3(0, 0, 0),
    vel: v3(0, 0, 0),
    q: { x: 0, y: 0, z: 0, w: 1 },
    omega: v3(0, 0, 0),
    stickP: 0,
    stickR: 0,
    throttle: 0,
    ab: 0,
    gearDown: true,
    flapExt: 0,
    brakes: false,
    airbrake: false,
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
    autopilot: false,
    // extras for the HUD / visuals
    bank: 0,             // rad, + = right wing down
    heading: 0,          // rad, compass
    gamma: 0,            // rad
    targetSpeed: C.vTrim,
    events: [],
  };
  const input = {
    pitch: 0,            // +1 = stick BACK (slower / nose up)
    roll: 0,             // +1 = right
    rudder: 0,
    throttle: 0,
    afterburner: false,
    brakes: false,
    gearDown: true,
    autopilot: false,
  };

  let V = 0, gam = 0, chi = 0, mu = 0, alpha = 0, pR = 0;
  let theta = C.restPitch;     // on the ground: pitch (ultralight) / wing angle of attack (PPG)
  let rollMode = 'hold', rollStopT = 0, bankHold = 0;
  let apWas = false, apAlt = 0;
  let settleT = 0;             // after a touchdown: wheels / feet stay down unless power is added

  const thrustAvail = (v) => Math.min(C.thrustStatic, C.propPower / Math.max(v, 4));
  const liftCoeff = (a) => {
    let cl;
    if (a < C.aoaStall) cl = C.cl0 + C.clAlpha * a;
    else cl = clMax - C.clDrop * (a - C.aoaStall);
    return clamp(cl, -0.5, clMax);
  };

  function crash(reason) {
    if (S.crashed) return;
    S.crashed = true;
    S.crashReason = reason;
  }

  function step(dt) {
    if (S.crashed) return;
    S.events.length = 0;
    const n = Math.max(1, Math.ceil(dt / 0.006));
    const h = dt / n;
    for (let i = 0; i < n && !S.crashed; i++) substep(h);
  }

  function updateAttitude() {
    const psi = S.onGround ? 0 : clamp(input.rudder, -1, 1) * 0.1;   // rudder skid: nose yaws off the path
    S.q = attitudeQuat(chi, S.onGround ? 0 : gam, S.onGround ? 0 : mu, S.onGround ? theta : alpha, psi);
    S.sideSlip = -psi;
    const cg = Math.cos(S.onGround ? 0 : gam);
    const gg = S.onGround ? 0 : gam;
    S.vel = v3(V * Math.sin(chi) * cg, V * Math.sin(gg), -V * Math.cos(chi) * cg);
    S.speed = V;
    S.vsi = S.vel.y;
    S.bank = S.onGround ? 0 : mu;
    S.heading = chi;
    S.gamma = gg;
  }

  function substep(h) {
    // ---- engine spool, brakes ----
    S.throttle += clamp(input.throttle - S.throttle, -h * C.throttleRate, h * C.throttleRate);
    S.brakes = input.brakes && C.canBrake;
    S.airbrake = false;

    // ---- virtual pitch stick ----
    if (input.pitch !== 0) S.stickP = clamp(S.stickP + input.pitch * C.stickMove * h, -1, 1);
    else S.stickP = toward0(S.stickP, C.stickCenter * h);

    // ---- virtual roll stick ----
    const reversing = input.roll * S.stickR < 0;
    if (input.roll !== 0 && !reversing) S.stickR = clamp(S.stickR + input.roll * C.rollStickMove * h, -1, 1);
    else S.stickR = toward0(S.stickR, C.rollStickCenter * h);

    const ap = input.autopilot && !S.onGround;
    if (ap && !apWas) apAlt = S.pos.y;
    apWas = ap;
    S.autopilot = ap;

    if (S.onGround) groundStep(h);
    else airStep(h, ap);

    S.mach = V / 340;
    updateAttitude();
    // LANDED stays up after a touchdown until the pilot adds power to go again
    if (S.onGround && S.landed && S.throttle > 0.35) S.landed = false;
  }

  // -------------------------------------------------------------------------------------------
  function groundStep(h) {
    const T = S.throttle * thrustAvail(V);
    const qS = 0.5 * RHO * V * V * C.wingArea;
    const th = clamp(theta, 0, C.aoaStall + 0.05);
    const CL = liftCoeff(th);
    const lift = qS * CL;
    const drag = qS * (C.cd0 + C.kInd * CL * CL);

    // rotation: stick back lifts the nose (ultralight) / loads the wing with brake (PPG)
    const rotFade = clamp(V / C.rotateSpeed, 0, 1);
    const target = C.restPitch + (S.stickP > 0 ? S.stickP * C.rotateRange * rotFade : S.stickP * C.pushRange);
    theta += (target - theta) * (1 - Math.exp(-h / C.groundPitchTau));
    theta = clamp(theta, C.pitchMinGround, C.pitchMaxGround);

    // longitudinal: thrust - drag - rolling friction - brakes
    let fric = C.rollFric + (S.brakes ? C.brakeDecel : 0);
    if (C.idleDecel && S.throttle < 0.08) fric += C.idleDecel;   // PPG pilot slows down on foot
    const a = (T * 1.0 - drag) / C.mass;
    if (V > 0) V = Math.max(0, V + (a - fric) * h);
    else if (a > fric) V += (a - fric) * h;
    // steering: nosewheel / feet
    const steer = clamp(input.rudder + input.roll * 0.6, -1, 1);
    const steerGain = C.kind === 'ppg' ? 0.35 + 0.65 * clamp(V / 3, 0, 1) : clamp(V / 6, 0, 1) * (1 - 0.5 * clamp((V - 15) / 15, 0, 1));
    chi += steer * C.steerRate * steerGain * h;

    S.pos.x += V * Math.sin(chi) * h;
    S.pos.z += -V * Math.cos(chi) * h;
    const gH = groundHeight(S.pos.x, S.pos.z);
    S.pos.y = gH + C.gearH;
    gam = 0; mu = 0; pR = 0; alpha = th;

    if (gH < WATER + 0.3 && V > (C.kind === 'ppg' ? 4 : 2)) { crash('splashdown'); return; }
    if (V > C.slopeCrashSpeed && terrainSlope(groundHeight, S.pos.x, S.pos.z) > C.slopeCrash) { crash('terrain'); return; }

    // lift-off: enough lift at the current pitch / wing angle (no bounce straight after a touchdown)
    settleT = Math.max(0, settleT - h);
    if (lift >= W * C.liftRatio && theta > C.liftPitchMin && (settleT <= 0 || S.throttle > 0.5)) {
      S.onGround = false;
      S.landed = false;
      gam = 0.02;
      alpha = th;
      mu = 0;
      rollMode = 'hold'; bankHold = 0;
      S.pos.y += 0.05;
    }
  }

  // -------------------------------------------------------------------------------------------
  function airStep(h, ap) {
    const Vs = Math.max(V, 3);
    const qS = 0.5 * RHO * Vs * Vs * C.wingArea;
    const CLnow = liftCoeff(alpha);
    const brakeDrag = C.cdBrake ? C.cdBrake * Math.max(0, S.stickP) : 0;
    const Dnow = qS * (C.cd0 + brakeDrag + C.kInd * CLnow * CLnow);
    const Tmax = thrustAvail(V);

    // ---- target speed from the pitch stick ----
    let Vt = S.stickP >= 0 ? C.vTrim + (C.vSlow - C.vTrim) * S.stickP : C.vTrim + (C.vFast - C.vTrim) * -S.stickP;
    S.targetSpeed = Vt;

    // ---- commanded flight path ----
    let gamCmd;
    if (ap) {
      // autopilot: altitude hold through the flight path, speed hold through the throttle
      Vt = C.vTrim; S.targetSpeed = Vt;
      gamCmd = clamp((apAlt - S.pos.y) * C.apAltGain, -C.apGammaMax, C.apGammaMax);
      const thrWant = (Dnow + W * Math.sin(gamCmd) + C.mass * 0.3 * (C.vTrim - V)) / Math.max(Tmax, 1);
      input.throttle = clamp(thrWant, 0, 1);       // the autothrottle moves the lever
    } else {
      const ff = Math.asin(clamp((S.throttle * Tmax * Math.cos(alpha) - Dnow) / W, -0.9, 0.9));
      gamCmd = clamp(ff + C.kSpeed * (V - Vt), -C.gammaMax, C.gammaMax);
    }
    const gamDotCmd = clamp(C.kGamma * (gamCmd - gam), -C.gamDotMax, C.gamDotMax);

    // ---- lift needed for that (a bank costs lift: 1/cos(bank)) -> angle of attack ----
    const cosMu = Math.max(Math.cos(mu), 0.35);
    const Lreq = C.mass * (Vs * gamDotCmd + G * Math.cos(gam)) / cosMu;
    const CLreq = Lreq / Math.max(qS, 1);
    const aoaReq = CLreq <= clMax ? (CLreq - C.cl0) / C.clAlpha : C.aoaStall + 0.07;
    const alphaCmd = clamp(aoaReq, C.aoaMin, C.aoaStall + 0.07);
    alpha += (alphaCmd - alpha) * (1 - Math.exp(-h / C.tauAlpha));

    // ---- roll / bank ----
    if (C.rollMode === 'hold') {
      const speedFactor = clamp(V / C.vTrim, 0.5, 1.15);
      let pRcmd = 0;
      if (ap) {
        rollMode = 'hold'; bankHold = 0;
        pRcmd = clamp(C.bankHoldGain * (bankHold - mu), -0.45, 0.45);
      } else if (Math.abs(S.stickR) > 0.02) {
        rollMode = 'stick';
        pRcmd = S.stickR * C.rollRateMax * speedFactor;
      } else {
        if (rollMode === 'stick') { rollMode = 'stop'; rollStopT = 0; }
        if (rollMode === 'stop') {
          rollStopT += h;
          if (Math.abs(pR) < 0.05 || rollStopT > 0.5) { rollMode = 'hold'; bankHold = Math.abs(mu) < C.bankSnap ? 0 : mu; }
        }
        if (rollMode === 'hold') pRcmd = clamp(C.bankHoldGain * (bankHold - mu), -0.45, 0.45);
      }
      const tau = rollMode === 'stop' ? 0.08 : C.rollTau;
      pR += (pRcmd - pR) * (1 - Math.exp(-h / tau));
      mu += pR * h;
      if (Math.abs(mu) > C.bankMax) { mu = Math.sign(mu) * C.bankMax; pR = 0; }
    } else {
      // 'center' (paraglider): the key is a brake toggle -> commanded bank, pendulum levels it again
      const muT = (ap ? 0 : S.stickR) * C.bankMax;
      const dMu = (muT - mu) * (1 - Math.exp(-h / C.rollTau));
      mu += dMu;
      pR = dMu / h;
    }

    // ---- point-mass dynamics in wind axes ----
    const CL = liftCoeff(alpha);
    const L = qS * CL;
    const D = qS * (C.cd0 + brakeDrag + C.kInd * CL * CL);
    const T = S.throttle * Tmax;
    const rud = clamp(input.rudder, -1, 1);
    const Vdot = (T * Math.cos(alpha) - D) / C.mass - G * Math.sin(gam);
    const gamDot = L * Math.cos(mu) / (C.mass * Vs) - G * Math.cos(gam) / Vs;
    const chiDot = L * Math.sin(mu) / (C.mass * Vs * Math.max(Math.cos(gam), 0.25)) + rud * C.rudderYawRate;
    V = Math.max(1, V + Vdot * h);
    gam = clamp(gam + gamDot * h, -1.35, 1.35);
    chi += chiDot * h;

    const cg = Math.cos(gam);
    const vx = V * Math.sin(chi) * cg, vy = V * Math.sin(gam), vz = -V * Math.cos(chi) * cg;
    S.pos.x += vx * h; S.pos.y += vy * h; S.pos.z += vz * h;

    // ---- stall indication ----
    const aoaWarn = C.aoaStall - C.stallBuffet;
    S.stallFactor = clamp(1 - Math.max(0, alpha - aoaWarn) * 12, 0.2, 1);
    S.aoa = alpha;
    S.gLoad = L / W;

    // ---- ground contact ----
    const gH = groundHeight(S.pos.x, S.pos.z);
    const surface = gH + C.gearH;
    if (!S.crashed && S.pos.y <= surface && vy <= 0.01) {
      const overWater = gH < WATER + 0.2;
      const hSpeed = V * cg;
      const sl = terrainSlope(groundHeight, S.pos.x, S.pos.z);
      if (overWater) { crash('splashdown'); S.events.push({ type: 'splash', vy }); return; }
      if (vy < C.hardLandVy || hSpeed > C.maxTouchdownSpeed) { crash('hard-landing'); return; }
      if (Math.abs(mu) > C.bankCrash) { crash('wings-off'); return; }
      if (sl > C.slopeCrash) { crash('terrain'); return; }
      S.onGround = true;
      S.landed = true;
      V = hSpeed;
      theta = clamp(C.kind === 'ppg' ? alpha : gam + alpha, C.pitchMinGround, C.pitchMaxGround);
      mu = 0; pR = 0; gam = 0;
      S.pos.y = surface;
      settleT = 2.0;
      S.events.push({ type: 'touchdown', vy });
    } else if (!S.crashed && S.pos.y < WATER + 0.8 && gH < WATER + 0.2) {
      crash('splashdown');
      S.events.push({ type: 'splash', vy });
    }
  }

  // -------------------------------------------------------------------------------------------
  function reset(init) {
    const vx = init.vx ?? 0, vy = init.vy ?? 0, vz = init.vz ?? 0;
    const hs = Math.hypot(vx, vz);
    V = Math.hypot(vx, vy, vz);
    chi = init.yaw != null ? -init.yaw : (hs > 0.1 ? Math.atan2(vx, -vz) : 0);
    gam = V > 0.1 ? Math.atan2(vy, hs) : 0;
    mu = init.roll != null ? init.roll : 0;
    pR = 0;
    const onGround = init.onGround ?? true;
    const cl1g = V > 3 ? (2 * W) / (RHO * V * V * C.wingArea) : clMax;
    alpha = onGround ? C.restPitch : clamp((cl1g - C.cl0) / C.clAlpha, C.aoaMin, C.aoaStall - 0.02);
    theta = C.restPitch;
    rollMode = 'hold'; rollStopT = 0; bankHold = 0; apWas = false; settleT = 0;
    Object.assign(S, {
      pos: v3(init.x, init.y, init.z),
      omega: v3(0, 0, 0),
      stickP: 0, stickR: 0,
      throttle: init.throttle ?? 0,
      gearDown: true, flapExt: 0, brakes: false, airbrake: false,
      onGround, landed: false, crashed: false, crashReason: '',
      aoa: alpha, sideSlip: 0, stallFactor: 1, gLoad: 1, autopilot: false, targetSpeed: C.vTrim,
    });
    apAlt = S.pos.y;
    S.events.length = 0;
    updateAttitude();
  }

  return { state: S, input, step, reset, CFG: C, thrustAvail, liftCoeff };
}
