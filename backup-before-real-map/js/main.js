// Bermuda Skies — main game loop.

import * as THREE from 'three';
import { createFlightModel } from './flightModel.js';
import { height as terrainHeight, startPositions, buildTerrainMesh, makeBlobShadow } from './terrain.js';
import { buildScenery } from './scenery.js';
import { createJet } from './jet.js';
import { HUD, GaugePanel } from './hud.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { qRotate, qRotateInv, clamp } from './math3d.js';

// ---------- renderer / scene ----------
const container = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.3, 24000);

scene.add(buildTerrainMesh());
const scenery = buildScenery(scene);
const blobShadow = makeBlobShadow(scene);

// ---------- jet ----------
const gaugeCanvas = document.createElement('canvas');
gaugeCanvas.width = 1024;
gaugeCanvas.height = 432;
const jet = createJet({ gaugeCanvas });
scene.add(jet.root);
const gaugePanel = new GaugePanel(gaugeCanvas);

// the dashboard material owns the gauge canvas texture
let gaugeTexture = null;
jet.cockpitGroup.traverse((o) => {
  if (o.isMesh && o.material && o.material.map && o.material.map.image === gaugeCanvas) {
    gaugeTexture = o.material.map;
  }
});

// ---------- flight model ----------
const model = createFlightModel({ groundHeight: terrainHeight });
const starts = startPositions();

// ---------- settings (per-browser convenience) ----------
const settings = { invertPitch: false };
try {
  const saved = JSON.parse(localStorage.getItem('bermudaSkies.settings') || '{}');
  if (typeof saved.invertPitch === 'boolean') settings.invertPitch = saved.invertPitch;
} catch { /* storage unavailable: defaults */ }
function saveSettings() {
  try { localStorage.setItem('bermudaSkies.settings', JSON.stringify(settings)); } catch { /* ignore */ }
}

// ---------- UI / HUD / audio / input ----------
const hudCanvas = document.getElementById('hud');
const hud = new HUD(hudCanvas);
const audio = new AudioSys();
const input = new Input(window);

let state = 'menu';           // menu | fly | paused | crashed
// views (F-15 Strike Eagle III numbering): F1 cockpit, F2 full HUD (no panel),
// F3 rear, F5 remote/chase, F6 side. V toggles cockpit <-> chase.
let view = 'chase';           // cockpit | hud | rear | chase | side
let lastMode = 'runway';
let gearAnim = 0;             // 0 down, 1 up
let crashTimer = 0;
let crashShown = false;
let menuT = 0;
let fpsAcc = 0, fpsTimer = 0;
let timeScale = 1;            // SHIFT+T accelerates 2x/4x/8x, T back to 1x
let zoom = 1;                 // Z / X
let hudBright = 0.9;          // H / SHIFT+H
let declutter = 0;            // D cycles 0..2
let autopilot = false;        // P
let brakesOn = false;         // B (toggle) — wheel brakes on ground, airbrake aloft
let throttleCmd = 0;
let abCmd = false;
let flashText = '', flashT = 0;

function flash(text, secs = 1.6) { flashText = text; flashT = secs; }

window.__bs = {
  get state() { return state; }, get view() { return view; },
  get timeScale() { return timeScale; }, get autopilot() { return autopilot; },
  settings, model, jet, scene, camera, renderer,
};

function hudResize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  hud.resize(window.innerWidth, window.innerHeight, dpr);
}
hudResize();

function goMenu() {
  state = 'menu';
  model.reset(starts.runway);
  gearAnim = 0;
  view = 'chase';
  timeScale = 1;
  ui.show('menu');
}

const ui = new UI({
  onStartRunway: () => startGame('runway'),
  onStartAir: () => startGame('air'),
  onAgain: () => startGame(lastMode),
  onMenu: goMenu,
  onResume: () => {
    state = 'fly';
    ui.show('none');
    audio.resume();
  },
  onInvertPitch: (v) => { settings.invertPitch = v; saveSettings(); },
});
ui.setInvertPitch(settings.invertPitch);
ui.show('menu');

// camera smoothing state
const chasePos = new THREE.Vector3();
const chaseLook = new THREE.Vector3();
const chaseUp = new THREE.Vector3(0, 1, 0);
let chaseInited = false;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function startGame(mode) {
  lastMode = mode;
  model.reset(mode === 'runway' ? starts.runway : starts.airborne);
  throttleCmd = model.state.throttle;
  model.input.throttle = throttleCmd;
  abCmd = false;
  autopilot = false;
  brakesOn = false;
  timeScale = 1;
  gearAnim = model.state.gearDown ? 0 : 1;
  view = 'chase';
  chaseInited = false;
  crashShown = false;
  crashTimer = 0;
  state = 'fly';
  ui.show('none');
  audio.init();
  audio.resume();
}

function crashMessage(reason) {
  ui.setCrash(reason);
}

// ---------- per-frame temps (keep separate! camera math aliases these) ----------
const tmpF = new THREE.Vector3(0, 0, -1);
const tmpU = new THREE.Vector3(0, 1, 0);
const tmpR = new THREE.Vector3(1, 0, 0);
const tmpPos = new THREE.Vector3();
const tmpOff = new THREE.Vector3();
const tmpDesired = new THREE.Vector3();
const tmpDesiredLook = new THREE.Vector3();
const tmpLook = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const qTurnAround = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

function qToWorld(q, v, out) {
  // rotate local vector by state quaternion into world
  const r = qRotate(q, v);
  out.set(r.x, r.y, r.z);
  return out;
}

// cheap fake jet shadow: radial sprite pinned to terrain (or sea surface)
function updateBlobShadow(x, y, z, hidden) {
  if (hidden) { blobShadow.visible = false; return; }
  const gH = terrainHeight(x, z);
  const overWater = gH < 0;
  const shadowY = overWater ? 0.35 : gH + 0.3;
  const hAbove = Math.max(0, y - shadowY);
  const altFade = clamp(1.15 - hAbove / 420, 0, 1);       // fades out by ~460 m AGL
  const waterFade = overWater ? clamp(1 + gH / 25, 0, 1) : 1; // fades out over deep water
  const o = 0.5 * altFade * waterFade;
  if (o < 0.02) { blobShadow.visible = false; return; }
  blobShadow.visible = true;
  blobShadow.position.set(x, shadowY, z);
  blobShadow.material.opacity = o;
  const sc = 13 + Math.min(24, hAbove * 0.03);            // grows with altitude
  blobShadow.scale.set(sc, sc, 1);
}

// ---------- controls (classic DOS flight-sim layout) ----------
function readControls(s2, inp) {
  // STICK — arrow keys act like a joystick: ↑ = stick FORWARD = nose DOWN,
  // ↓ = stick BACK = nose UP (the old W/↑ = climb mapping was the inverted one).
  // "Invert pitch" in the menu (or I in flight) swaps it for ↑ = climb.
  let pitch = (input.isDown('ArrowDown') ? 1 : 0) - (input.isDown('ArrowUp') ? 1 : 0);
  if (settings.invertPitch) pitch = -pitch;
  const roll = (input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('ArrowLeft') ? 1 : 0);
  inp.pitch = pitch;
  inp.roll = roll;
  inp.rudder = (input.isDown('KeyE') ? 1 : 0) - (input.isDown('KeyQ') ? 1 : 0); // E = right rudder

  // AUTOPILOT (P): wings level + altitude hold; any stick input disconnects it
  if (input.pressed('KeyP', { alt: false })) {
    if (autopilot) { autopilot = false; flash('AUTOPILOT OFF'); }
    else if (!s2.onGround) { autopilot = true; flash('AUTOPILOT ON · ALT HOLD'); }
  }
  if (autopilot && (pitch !== 0 || roll !== 0)) { autopilot = false; flash('AUTOPILOT OFF'); }
  if (s2.onGround) autopilot = false;
  inp.autopilot = autopilot;

  // THROTTLE: = / - step (hold to keep moving), SHIFT = max, SHIFT - min
  for (const ev of input.presses(['Equal', 'NumpadAdd'])) {
    if (ev.shift) throttleCmd = 1;
    else throttleCmd = Math.min(1, throttleCmd + (ev.repeat ? 0.02 : 0.1));
  }
  for (const ev of input.presses(['Minus', 'NumpadSubtract'])) {
    if (ev.shift) throttleCmd = 0;
    else throttleCmd = Math.max(0, throttleCmd - (ev.repeat ? 0.02 : 0.1));
  }
  throttleCmd = Math.round(throttleCmd * 100) / 100;
  // AFTERBURNER (A): toggles; lighting it slams the throttle to MIL power
  if (input.pressed('KeyA', { alt: false })) {
    abCmd = !abCmd;
    if (abCmd) throttleCmd = 1;
    flash(abCmd ? 'AFTERBURNER' : 'AFTERBURNER OFF', 1.0);
  }
  if (throttleCmd < 0.99) abCmd = false;
  inp.throttle = throttleCmd;
  inp.afterburner = abCmd;

  // GEAR (G), BRAKES (B toggle; SPACE held also brakes)
  if (input.pressed('KeyG')) {
    if (s2.onGround && s2.gearDown) flash('GEAR LOCKED · WEIGHT ON WHEELS', 1.2);
    else s2.gearDown = !s2.gearDown;
  }
  if (input.pressed('KeyB')) {
    brakesOn = !brakesOn;
    flash(brakesOn ? (s2.onGround ? 'WHEEL BRAKES' : 'AIRBRAKE OUT') : (s2.onGround ? 'BRAKES OFF' : 'AIRBRAKE IN'), 1.0);
  }
  // advancing to takeoff power on the ground releases the parking brake
  if (s2.onGround && brakesOn && throttleCmd >= 0.85 && s2.speed < 3) {
    brakesOn = false; flash('BRAKES OFF', 1.0);
  }
  inp.brakes = brakesOn || input.isDown('Space');

  // PITCH INVERT (I)
  if (input.pressed('KeyI')) {
    settings.invertPitch = !settings.invertPitch;
    saveSettings();
    ui.setInvertPitch(settings.invertPitch);
    flash(settings.invertPitch ? 'PITCH: ↑ = CLIMB' : 'PITCH: ↑ = DIVE (STICK)');
  }

  // TIME: SHIFT+T accelerate (2x .. 8x), T normal
  if (input.pressed('KeyT', { shift: true })) { timeScale = Math.min(8, timeScale * 2); flash(`TIME x${timeScale}`, 1.0); }
  else if (input.pressed('KeyT', { shift: false })) { timeScale = 1; flash('TIME x1', 1.0); }

  // VIEWS
  if (input.pressed('F1')) view = 'cockpit';
  if (input.pressed('F2')) view = 'hud';
  if (input.pressed('F3')) view = 'rear';
  if (input.pressed('F5')) { view = 'chase'; chaseInited = false; }
  if (input.pressed('F6')) { view = 'side'; chaseInited = false; }
  if (input.pressed('KeyV')) {
    view = (view === 'cockpit' || view === 'hud') ? 'chase' : 'cockpit';
    chaseInited = false;
  }
  if (input.pressed('KeyZ')) zoom = Math.max(0.45, zoom / 1.2);
  if (input.pressed('KeyX')) zoom = Math.min(1.5, zoom * 1.2);

  // HUD: H brighter, SHIFT+H dimmer, D declutter
  if (input.pressed('KeyH', { shift: false })) hudBright = Math.min(1, hudBright + 0.15);
  if (input.pressed('KeyH', { shift: true })) hudBright = Math.max(0.25, hudBright - 0.15);
  if (input.pressed('KeyD')) { declutter = (declutter + 1) % 3; flash(['HUD FULL', 'HUD DECLUTTER', 'HUD MINIMAL'][declutter], 1.0); }

  if (input.pressed('KeyM')) audio.setMuted(!audio.muted);
  if (input.pressed('Slash')) ui.toggleHelp();
  if (input.pressed('KeyR')) startGame(lastMode);
}

let gameTime = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000;
  const rawDt = (t - (frame.last ?? t)) || 0.016;
  frame.last = t;

  // fps meter — real elapsed time (the capped dt made it read >= 20 fps forever)
  fpsAcc += 1; fpsTimer += rawDt;
  if (fpsTimer >= 0.5) {
    ui.setFps(Math.round(fpsAcc / fpsTimer));
    fpsAcc = 0; fpsTimer = 0;
  }

  update(Math.min(0.05, rawDt));   // physics/camera step (capped: slow frames slow the sim)
  renderer.render(scene, camera);
}

// One game tick: input -> physics -> camera -> HUD. (No rendering, so the
// headless test hook below can run it at a fixed step.)
function update(dt) {
  gameTime += dt;
  const t = gameTime;
  const s = model.state;

  if (state === 'menu') {
    menuT += dt;
    const a = menuT * 0.05;
    camera.up.copy(WORLD_UP);
    camera.position.set(Math.cos(a) * 2100, 750 + Math.sin(menuT * 0.13) * 120, Math.sin(a) * 2100);
    camera.lookAt(0, 60, 0);
    jet.root.position.set(starts.runway.x, starts.runway.y, starts.runway.z);
    jet.root.quaternion.setFromAxisAngle(tmpU.set(0, 1, 0), -70 * Math.PI / 180);
    jet.bodyGroup.visible = true;
    jet.cockpitGroup.visible = false;
    updateBlobShadow(starts.runway.x, starts.runway.y, starts.runway.z, false);
    hud.clear();
  }

  if (state === 'fly') {
    // ----- read input
    const s2 = model.state;
    readControls(s2, model.input);

    // ----- physics (time compression: the model substeps internally at <= 4 ms)
    model.step(dt * timeScale);

    // events -> audio
    for (const ev of s2.events) {
      if (ev.type === 'touchdown') audio.touchdown(ev.vy);
      else if (ev.type === 'splash') audio.splash();
    }

    if (s2.crashed) {
      state = 'crashed';
      crashTimer = 0;
      timeScale = 1;
      autopilot = false;
      if (s2.crashReason === 'splashdown') audio.splash();
      audio.crash();
    } else {
      // ----- jet visual
      jet.root.position.set(s2.pos.x, s2.pos.y, s2.pos.z);
      jet.root.quaternion.set(s2.q.x, s2.q.y, s2.q.z, s2.q.w);
      const gt = s2.gearDown ? 0 : 1;
      gearAnim += clamp(gt - gearAnim, -dt * 1.4, dt * 1.4);
      jet.setGearT(gearAnim);
      jet.setThrottleGlow(s2.throttle);
      jet.beaconMat.color.setHSL(0, 0.95, (Math.sin(t * 6) > 0 ? 0.85 : 0.12));
    }

    // ----- blob shadow
    updateBlobShadow(s2.pos.x, s2.pos.y, s2.pos.z, s2.crashed);

    // ----- camera
    qToWorld(s2.q, { x: 0, y: 0, z: -1 }, tmpF);
    qToWorld(s2.q, { x: 0, y: 1, z: 0 }, tmpU);
    qToWorld(s2.q, { x: 1, y: 0, z: 0 }, tmpR);
    tmpPos.set(s2.pos.x, s2.pos.y, s2.pos.z);

    const inCockpit = view === 'cockpit' || view === 'hud';
    jet.bodyGroup.visible = !inCockpit;
    jet.cockpitGroup.visible = view === 'cockpit';
    jet.gearGroup.visible = true;

    if (inCockpit || view === 'rear') {
      // Camera is rigidly attached to the airframe: it pitches AND ROLLS with the
      // jet. (Old bug: lookAt() with world-up kept the view level while the HUD
      // horizon and canopy rolled — the HUD looked reversed in cockpit view.)
      if (view === 'rear') {
        camera.position.copy(tmpPos).addScaledVector(tmpU, 1.3).addScaledVector(tmpF, -0.6);
        tmpQ.set(s2.q.x, s2.q.y, s2.q.z, s2.q.w).multiply(qTurnAround);
      } else {
        camera.position.copy(tmpPos).addScaledVector(tmpU, 1.05).addScaledVector(tmpF, 0.35);
        tmpQ.set(s2.q.x, s2.q.y, s2.q.z, s2.q.w);
      }
      camera.quaternion.copy(tmpQ);
      if (s2.stallFactor < 0.8) {
        camera.position.addScaledVector(tmpR, (Math.random() - 0.5) * 0.05 * (1 - s2.stallFactor));
        camera.position.addScaledVector(tmpU, (Math.random() - 0.5) * 0.05 * (1 - s2.stallFactor));
      }
    } else {
      // chase (F5) / side (F6): smoothed follow camera. Its "up" follows the
      // jet's up (smoothed) so loops and rolls don't flip the view.
      if (view === 'side') {
        tmpOff.copy(tmpR).multiplyScalar(24).addScaledVector(tmpU, 3).addScaledVector(tmpF, 2);
        tmpDesiredLook.copy(tmpPos);
      } else {
        tmpOff.copy(tmpU).multiplyScalar(4.6).addScaledVector(tmpF, -20).addScaledVector(tmpR, 1.2);
        tmpDesiredLook.copy(tmpPos).addScaledVector(tmpF, 32).addScaledVector(tmpU, 1.6);
      }
      // Smooth the camera's OFFSET from the jet (not its world position):
      // world-space smoothing lagged ~V/5.5 m behind at speed, so the jet shrank
      // into the distance in chase view and slid off-screen in the side view.
      tmpDesiredLook.sub(tmpPos);                 // look target, relative to the jet
      if (!chaseInited) {
        chasePos.copy(tmpOff);
        chaseLook.copy(tmpDesiredLook);
        chaseUp.copy(tmpU);
        chaseInited = true;
      }
      const k = 1 - Math.exp(-dt * 5.5);
      chasePos.lerp(tmpOff, k);
      chaseLook.lerp(tmpDesiredLook, k);
      chaseUp.lerp(tmpU, 1 - Math.exp(-dt * 3)).normalize();
      camera.position.copy(tmpPos).add(chasePos);
      // keep camera above terrain
      const th = terrainHeight(camera.position.x, camera.position.z);
      if (camera.position.y < th + 2.2) camera.position.y = th + 2.2;
      camera.up.copy(chaseUp);
      camera.lookAt(tmpLook.copy(tmpPos).add(chaseLook));
    }

    // FOV: speed-based in the follow views, fixed in the cockpit (so the HUD
    // pitch ladder stays conformal), times the Z/X zoom
    const baseFov = inCockpit || view === 'rear' ? 72 : 68 + Math.min(16, s2.speed * 0.035);
    const wantFov = baseFov * zoom;
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 8);
      camera.updateProjectionMatrix();
    }

    // ----- HUD + gauges
    // uB = world up vector in the body frame. With nose-up pitch θ it is
    // (0, cosθ, −sinθ), so asin(uB.z) = −θ. Negate for the AI convention:
    // positive pitchDeg = nose up (all HUD/gauge consumers assume that).
    // rollDeg: + = LEFT bank (== the canvas rotation that keeps a drawn horizon
    // parallel to the real one, since the camera rolls with the jet).
    const uB = qRotateInv(s2.q, { x: 0, y: 1, z: 0 });
    const pitchDeg = -Math.asin(clamp(uB.z, -1, 1)) * 180 / Math.PI;
    const rollDeg = Math.atan2(uB.x, uB.y) * 180 / Math.PI;
    let heading = Math.atan2(tmpF.x, -tmpF.z) * 180 / Math.PI;
    heading = (heading + 360) % 360;
    const velB = qRotateInv(s2.q, s2.vel);
    const speedKt = s2.speed * 1.94384;
    const altFt = s2.pos.y * 3.28084;
    const gH = terrainHeight(s2.pos.x, s2.pos.z);
    const aglFt = (s2.pos.y - Math.max(gH, 0)) * 3.28084;
    const vsiFpm = s2.vsi * 196.85;
    const overWater = gH < 0.3 && s2.pos.y < 400;
    // ground-proximity: < ~7 s to impact, or very low and sinking, gear up
    const pullUp = !s2.onGround && !s2.crashed && s2.vsi < -3 &&
      ((aglFt / 3.28084) / -s2.vsi < 7) && !(s2.gearDown && s2.vsi > -8 && aglFt < 400);

    let hint = '';
    if (lastMode === 'runway' && s2.onGround && s2.speed < 55 && !s2.landed) {
      hint = s2.speed < 5
        ? 'SHIFT = for full power · ↓ (stick back) to rotate at 110–125 KTS'
        : s2.speed < 52 ? 'Accelerating… rotate gently with ↓ at 110–125 KTS' : 'NOW! Pull back (↓) and climb';
      if (settings.invertPitch) hint = hint.replace(/↓/g, '↑');
    } else if (!s2.onGround && s2.gearDown && altFt < 2500 && vsiFpm < 0 && speedKt < 210) {
      hint = 'Line up with 07/25 · 145-170 KTS · gear down (G)';
    }
    if (s2.landed) hint = 'LANDED · B to brake · SHIFT = then ↓ to go again';

    if (flashT > 0) flashT -= dt;

    hud.draw({
      view, speedKt, altFt, aglFt, heading, pitchDeg, rollDeg, vsiFpm,
      throttle: s2.throttle, throttleCmd, gearDown: s2.gearDown, onGround: s2.onGround,
      stalled: s2.stallFactor < 0.8, overWater, landed: s2.landed, pullUp,
      hint, brakeOn: s2.brakes, airbrake: s2.airbrake, mach: s2.mach, ab: s2.ab,
      gLoad: s2.gLoad, aoaDeg: s2.aoa * 180 / Math.PI,
      velR: velB.x, velU: velB.y, velF: -velB.z,
      fov: camera.fov, autopilot, timeScale, brightness: hudBright, declutter,
      flash: flashT > 0 ? flashText : '',
    }, dt);

    if (view === 'cockpit') {
      gaugePanel.update({ speedKt, altFt, heading, pitchDeg, rollDeg, vsiFpm, mach: s2.mach, ab: s2.ab });
      if (gaugeTexture) gaugeTexture.needsUpdate = true;
    }

    const viewName = { cockpit: 'COCKPIT', hud: 'HUD', rear: 'REAR', chase: 'CHASE', side: 'SIDE' }[view];
    ui.setTopRight(`${viewName} · GEAR ${s2.gearDown ? 'DN' : 'UP'}${timeScale > 1 ? ` · TIME x${timeScale}` : ''} · ${lastMode === 'runway' ? 'KBIJ' : 'EN ROUTE'}`);
  }

  if (state === 'crashed') {
    crashTimer += dt;
    // gentle camera drift away from the wreckage
    if (crashTimer > 0.5) {
      const s2 = model.state;
      tmpPos.set(s2.pos.x, s2.pos.y, s2.pos.z);
      const a = crashTimer * 0.25;
      tmpDesired.set(
        tmpPos.x + Math.cos(a) * 40,
        Math.max(tmpPos.y + 12, terrainHeight(tmpPos.x, tmpPos.z) + 10),
        tmpPos.z + Math.sin(a) * 40
      );
      const k = 1 - Math.exp(-dt * 2);
      camera.position.lerp(tmpDesired, k);
      camera.up.lerp(WORLD_UP, k).normalize();
      camera.lookAt(tmpPos);
    }
    if (crashTimer > 1.0 && !crashShown) {
      crashShown = true;
      crashMessage(model.state.crashReason);
      ui.show('crash');
    }
    hud.clear();
    if (input.pressed('KeyR')) startGame(lastMode);
  }

  // pause / resume: ESC or ALT+P (works from any in-flight state)
  if (input.pressed('Escape') || input.pressed('KeyP', { alt: true })) {
    if (state === 'fly') {
      state = 'paused';
      ui.show('pause');
    } else if (state === 'paused') {
      state = 'fly';
      ui.show('none');
      audio.resume();
    }
  }
  // ALT+Q: quit to the menu
  if (input.pressed('KeyQ', { alt: true }) && state !== 'menu') goMenu();

  if (state === 'paused') {
    audio.update({ throttle: 0, speed: 0, onGround: true, airborne: false });
  } else if (state === 'fly') {
    audio.update({
      throttle: s.throttle, speed: s.speed,
      onGround: s.onGround, airborne: !s.onGround, ab: s.ab,
    });
  }

  // scenery animation
  scenery.ocean.time = t;
  scenery.clouds.update(dt);

  input.endFrame();
}
requestAnimationFrame(frame);

// Headless / automated-test hook: advance the game by `seconds` of game time
// at a fixed step through the REAL input -> physics -> camera -> HUD path, then
// render once. Lets a slow headless browser (software WebGL at a few fps) fly
// the jet in real-time-equivalent steps: hold a key, advance(0.5), release.
window.__bs.advance = (seconds, step = 1 / 30) => {
  const n = Math.max(1, Math.round(seconds / step));
  for (let i = 0; i < n; i++) update(step);
  renderer.render(scene, camera);
};

// ---------- resize ----------
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  hudResize();
});
