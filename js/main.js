// Bermuda Skies — main game loop.
//
// Three aircraft (js/aircraft.js) — the Alpha Jet, an ultralight and a powered paraglider — all
// flown by one 6-DoF flight model (js/flightModel.js) with their own airframes (js/airframes.js).
// The keyboard drives a "keyboard joystick" (js/controls.js) that moves smoothly and springs back;
// trim, ASSIST and the autopilot are separate keys. Each aircraft's model + 3D visual is built the
// first time it is picked on the menu; everything aircraft-specific (start positions, camera, HUD
// scales, hints, sound, crash text) comes from its registry entry.

import * as THREE from 'three';
import { height as terrainHeight, buildTerrainMesh, makeBlobShadow, setWorld } from './terrain.js';
import { loadWorldBrowser } from './world.js';
import { buildScenery } from './scenery.js';
import { HUD, GaugePanel } from './hud.js';
import { AudioSys } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { AIRCRAFT } from './aircraft.js';
import { makeSticks, mapKeys } from './controls.js';
import { qRotate, qRotateInv, clamp } from './math3d.js';
import { createPost, PRESET_ORDER } from './post.js';
import { createFx, createAircraftFx } from './fx.js';
import { toonifyAircraft, outlineUniforms, createShadowRig } from './look.js';
import { buildLife } from './life.js';
import { SUN_DIR } from './scenery.js';

const MAG_VAR_W = 14;   // magnetic variation at Bermuda, degrees west (magnetic = true + 14)

// ---------- renderer / scene ----------
const container = document.getElementById('game');
// Post-processing (post.js: HDR + MSAA offscreen render, bloom, grade, vignette, adaptive resolution) is on by
// default; ?nopost renders straight to the screen like before. ?q=low|medium|high picks a quality preset.
const URLQ = new URLSearchParams(location.search);
const USE_POST = !URLQ.has('nopost');
const renderer = new THREE.WebGLRenderer({ antialias: !USE_POST, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

// ---------- real Bermuda (baked from OpenStreetMap + elevation by `npm run bake`) ----------
const loadMsg = document.createElement('div');
loadMsg.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#10202c;color:#cfe6f2;font:16px/1.5 system-ui,sans-serif;z-index:50;text-align:center;padding:24px';
loadMsg.textContent = 'Loading Bermuda…';
document.body.appendChild(loadMsg);
try {
  setWorld(await loadWorldBrowser('./data/'));
} catch (err) {
  loadMsg.innerHTML = '<div><b>Bermuda map data not found.</b><br>Run <code>npm run bake</code> once in this folder (needs internet), then reload.<br><small>' +
    String(err.message || err) + '</small></div>';
  throw err;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.3, 60000);

const post = USE_POST ? createPost(renderer, scene, camera, { sunDir: SUN_DIR, quality: ['high', 'medium', 'low'].includes(URLQ.get('q')) ? URLQ.get('q') : (/[?&]lowq\b/.test(location.search) ? 'low' : 'high') }) : null;
renderer.info.autoReset = false;               // the post pipeline renders several passes a frame: count them all (perf overlay, ` key)
function renderFrame(dt) { renderer.info.reset(); if (post) post.render(dt); else renderer.render(scene, camera); }

const terrainGroup = buildTerrainMesh();
scene.add(terrainGroup);
const scenery = buildScenery(scene);
loadMsg.remove();
const blobShadow = makeBlobShadow(scene);
// quality presets drive the scenery too (cloud count, MSAA-dependent edge fading, ...)
const life = buildLife(scene, scenery.ocean);  // birds, boats, cruise ship (js/life.js)
const fx = createFx(scene);                    // particles: afterburner, vapour, spray, dust (js/fx.js)
const shadows = createShadowRig(renderer, scene, scenery.sun, SUN_DIR);   // real sun shadow under the aircraft (js/look.js)
shadows.markReceivers();
if (post) {
  post.onQuality((Q) => { terrainGroup.userData.detail?.setStrength(Q.detail ?? 1); scenery.setQuality(Q, Q.msaa > 0); fx.setQuality(Q); life.setQuality(Q); shadows.setSize(Q.shadowSize); });
  terrainGroup.userData.detail?.setStrength(post.Q.detail ?? 1); scenery.setQuality(post.Q, post.Q.msaa > 0); fx.setQuality(post.Q); life.setQuality(post.Q); shadows.setSize(post.Q.shadowSize);
} else scenery.setQuality({ clouds: 1 }, true);
const shadowsOn = () => (post ? post.Q.shadows : true);

// ---------- settings (per-browser convenience) ----------
const settings = { invertPitch: false, aircraft: 'jet', assist: false };
try {
  const saved = JSON.parse(localStorage.getItem('bermudaSkies.settings') || '{}');
  if (typeof saved.invertPitch === 'boolean') settings.invertPitch = saved.invertPitch;
  if (typeof saved.assist === 'boolean') settings.assist = saved.assist;
  if (AIRCRAFT[saved.aircraft]) settings.aircraft = saved.aircraft;
} catch { /* storage unavailable: defaults */ }
// ?aircraft=ppg in the URL overrides (handy for testing / bookmarks)
try {
  const qa = new URLSearchParams(location.search).get('aircraft');
  if (AIRCRAFT[qa]) settings.aircraft = qa;
} catch { /* ignore */ }
function saveSettings() {
  try { localStorage.setItem('bermudaSkies.settings', JSON.stringify(settings)); } catch { /* ignore */ }
}

// ---------- aircraft instances (built lazily) ----------
const crafts = {};
function getCraft(id) {
  if (crafts[id]) return crafts[id];
  const def = AIRCRAFT[id];
  const gaugeCanvas = document.createElement('canvas');
  gaugeCanvas.width = 1024;
  gaugeCanvas.height = 432;
  const visual = def.makeVisual({ gaugeCanvas });
  // cartoon look: banded toon shading + a bold outline on the exterior (the cockpit interior and the paraglider's
  // animated, vertex-coloured canopy keep their own materials; the canopy still gets an outline)
  const inCockpit = (m) => { for (let o = m.parent; o; o = o.parent) if (o === visual.cockpitGroup) return true; return false; };
  toonifyAircraft(visual.root, {
    skip: inCockpit,
    keep: (m) => !!m.geometry.attributes.color,
    shareHull: (m) => !!m.geometry.attributes.color,
  });
  visual.root.visible = false;
  scene.add(visual.root);
  const c = {
    id, def, visual,
    model: def.makeModel(),
    sticks: makeSticks(def.kind),
    starts: def.starts(),
    gaugePanel: new GaugePanel(gaugeCanvas, def.gauges),
  };
  c.fx = createAircraftFx(fx, c);
  crafts[id] = c;
  return c;
}
let craft = null;
let model = null;
function selectAircraft(id) {
  if (!AIRCRAFT[id]) return;
  if (craft) craft.visual.root.visible = false;
  craft = getCraft(id);
  model = craft.model;
  craft.visual.root.visible = true;
  settings.aircraft = id;
  saveSettings();
  ui.setAircraft(craft.def);
  model.reset(craft.starts.ground);
  menuT = 0;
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
let lastMode = 'ground';      // ground | air
let gearAnim = 0;             // 0 down, 1 up
let lowFuelWarned = false;
let crashTimer = 0;
let crashShown = false;
let menuT = 0;
let fpsAcc = 0, fpsTimer = 0, perfOn = false, perfCpu = 0, perfMax = 0, detailOn = true;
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
  get model() { return model; }, get jet() { return craft.visual; }, get aircraft() { return craft.id; },
  get craft() { return craft; },
  selectAircraft: (id) => selectAircraft(id),
  settings, scene, camera, renderer, scenery, post, life,
};

function hudResize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  hud.resize(window.innerWidth, window.innerHeight, dpr);
}
hudResize();

function goMenu() {
  state = 'menu';
  model.reset(craft.starts.ground);
  gearAnim = 0;
  view = 'chase';
  timeScale = 1;
  ui.show('menu');
}

const ui = new UI({
  onStartRunway: () => startGame('ground'),
  onStartAir: () => startGame('air'),
  onAgain: () => startGame(lastMode),
  onMenu: goMenu,
  onResume: () => {
    state = 'fly';
    ui.show('none');
    audio.resume();
  },
  onInvertPitch: (v) => { settings.invertPitch = v; saveSettings(); },
  onSelectAircraft: (id) => { if (state === 'menu') selectAircraft(id); },
});
ui.setInvertPitch(settings.invertPitch);
selectAircraft(settings.aircraft);
ui.show('menu');

// camera smoothing state
const chasePos = new THREE.Vector3();
const chaseLook = new THREE.Vector3();
const chaseUp = new THREE.Vector3(0, 1, 0);
let chaseInited = false;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

function startGame(mode) {
  lastMode = mode;
  model.reset(mode === 'ground' ? craft.starts.ground : craft.starts.air);
  throttleCmd = model.state.throttle;
  model.input.throttle = throttleCmd;
  model.input.pitch = 0; model.input.roll = 0; model.input.rudder = 0; model.input.trim = 0;
  for (const k of Object.values(craft.sticks)) k.reset();
  model.input.autopilot = false;
  model.input.assist = settings.assist;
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

// real sun shadow under the aircraft (js/look.js); fades out between 220 m and 330 m AGL where the blob shadow takes over
let realShadowK = 0;
function updateSunShadow(x, y, z) {
  const gH = craft.def.groundHeight(x, z);
  const agl = y - Math.max(gH, 0) - craft.def.gearH;
  const cockpit = view === 'cockpit' || view === 'hud';
  shadows.setHalf(craft.def.kind === 'jet' ? 26 : 15);
  shadows.update({ x, y, z }, Math.max(gH, 0), agl, shadowsOn() && !cockpit && state !== 'crashed', 330);
  realShadowK = Math.min(1, Math.max(0, (330 - agl) / 110));
  if ('intensity' in scenery.sun.shadow) scenery.sun.shadow.intensity = realShadowK;
}

// cheap fake shadow: radial sprite pinned to terrain (or sea surface)
function updateBlobShadow(x, y, z, hidden) {
  if (hidden) { blobShadow.visible = false; return; }
  const sh = craft.def.shadow;
  const gH = craft.def.groundHeight(x, z);
  const overWater = gH < 0;
  const shadowY = overWater ? 0.35 : gH + 0.3;
  const hAbove = Math.max(0, y - shadowY);
  const altFade = clamp(1.15 - hAbove / 420, 0, 1);       // fades out by ~460 m AGL
  const waterFade = overWater ? clamp(1 + gH / 25, 0, 1) : 1; // fades out over deep water
  const real = shadows.active && !overWater ? realShadowK : 0;       // the real sun shadow takes over on land
  const o = 0.5 * altFade * waterFade * (1 - real);
  if (o < 0.02) { blobShadow.visible = false; return; }
  blobShadow.visible = true;
  blobShadow.position.set(x, shadowY, z);
  blobShadow.material.opacity = o;
  const sc = sh.base + Math.min(sh.max, hAbove * 0.03);   // grows with altitude
  blobShadow.scale.set(sc, sc, 1);
}

// ---------- controls (classic DOS flight-sim layout) ----------
function readControls(s2, inp, dt) {
  const kind = craft.def.kind;
  const jet = kind === 'jet', ppg = kind === 'ppg';
  // STICK — the arrow keys are a keyboard joystick (js/controls.js): holding a key moves the stick
  // towards full deflection, letting go springs it back to the centre (= the trim). ↑ = stick
  // FORWARD = nose DOWN, ↓ = stick BACK = nose UP; "Invert pitch" (menu or I) swaps them.
  // Paraglider: ↓ = both brakes, ↑ = speed bar, ← / → = brake toggles, Q / E = weight shift.
  // TRIM: [ = nose down, ] = nose up (paraglider: trimmers fast / slow); SHIFT + ↑ / ↓ trims too.
  const k = mapKeys((code) => input.isDown(code), craft.sticks, dt, { invertPitch: settings.invertPitch });
  const { pitchDir, rollDir } = k;
  inp.pitch = k.pitch; inp.roll = k.roll; inp.rudder = k.rudder; inp.trim = k.trim;

  // ASSIST (F): auto-trim, bank hold, turn coordination and stall / g protection (paraglider:
  // counter-steers when the toggles are released). Off = raw stick and rudder.
  if (input.pressed('KeyF')) {
    settings.assist = !settings.assist;
    saveSettings();
    flash(settings.assist
      ? (ppg ? 'ASSIST ON · WING LEVELLER' : 'ASSIST ON · AUTO-TRIM · BANK HOLD · PROTECTION')
      : 'ASSIST OFF · STICK & RUDDER', 1.6);
  }
  inp.assist = settings.assist;

  // AUTOPILOT (P): wings level + altitude hold (light aircraft: + auto-throttle);
  // any stick input disconnects it
  const apWas = autopilot;
  const apName = kind === 'ppg' ? 'CRUISE HOLD' : 'AUTOPILOT';
  if (input.pressed('KeyP', { alt: false })) {
    if (autopilot) { autopilot = false; flash(`${apName} OFF`); }
    else if (!s2.onGround) { autopilot = true; flash(jet ? 'AUTOPILOT ON · ALT HOLD' : `${apName} ON · ALT + SPEED`); }
  }
  if (autopilot && (pitchDir !== 0 || rollDir !== 0)) { autopilot = false; flash(`${apName} OFF`); }
  if (s2.onGround) autopilot = false;
  inp.autopilot = autopilot;
  // the light aircraft's autothrottle moved the lever: pick it up where it left it
  if (!jet && apWas && !autopilot) throttleCmd = Math.round(s2.throttle * 100) / 100;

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
    if (jet) {
      abCmd = !abCmd;
      if (abCmd) throttleCmd = 1;
      flash(abCmd ? 'AFTERBURNER' : 'AFTERBURNER OFF', 1.0);
    } else {
      flash(kind === 'ppg' ? 'NO AFTERBURNER · IT IS A LAWNMOWER ENGINE' : 'NO AFTERBURNER ON A 50 HP TWO-STROKE', 1.4);
    }
  }
  if (throttleCmd < 0.99) abCmd = false;
  if (!autopilot || jet) inp.throttle = throttleCmd;
  inp.afterburner = jet && abCmd;

  // GEAR (G), BRAKES (B toggle; SPACE held also brakes)
  if (input.pressed('KeyG')) {
    if (!jet) flash(kind === 'ppg' ? 'NO GEAR · YOUR FEET ARE THE GEAR' : 'FIXED GEAR', 1.2);
    else if (s2.onGround && s2.gearDown) flash('GEAR LOCKED · WEIGHT ON WHEELS', 1.2);
    else s2.gearDown = !s2.gearDown;
  }
  if (input.pressed('KeyB')) {
    brakesOn = !brakesOn;
    if (jet) flash(brakesOn ? (s2.onGround ? 'WHEEL BRAKES' : 'AIRBRAKE OUT') : (s2.onGround ? 'BRAKES OFF' : 'AIRBRAKE IN'), 1.0);
    else flash(brakesOn ? (kind === 'ppg' ? 'STOP · DIG IN YOUR HEELS' : (s2.onGround ? 'WHEEL BRAKES' : 'WHEEL BRAKES (ON TOUCHDOWN)')) : 'BRAKES OFF', 1.0);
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

  // QUALITY (K): high -> medium -> low (post.js presets: resolution cap, MSAA, bloom, shadows, clouds, scenery life)
  if (post && input.pressed('KeyK')) {
    const next = PRESET_ORDER[(PRESET_ORDER.indexOf(post.preset) + 1) % PRESET_ORDER.length];
    post.setQuality(next);
    flash(`GRAPHICS: ${next.toUpperCase()}`, 1.4);
  }
  // PERFORMANCE OVERLAY (`): fps, frame time (avg / worst), CPU time per frame, draw calls, triangles. SHIFT+`: ground detail on / off to compare.
  if (input.pressed('Backquote', { shift: false })) { perfOn = !perfOn; flash(perfOn ? 'PERFORMANCE READOUT ON (top right)' : 'PERFORMANCE READOUT OFF', 1.2); }
  if (input.pressed('Backquote', { shift: true })) {
    detailOn = !detailOn;
    terrainGroup.userData.detail?.setStrength(detailOn ? (post ? post.Q.detail ?? 1 : 1) : 0);
    if (scenery.cover) scenery.cover.enabled = detailOn;
    if (scenery.sand) scenery.sand.enabled = detailOn;
    flash(detailOn ? 'GROUND DETAIL ON · grain, grass, flowers, shells, blowing sand' : 'GROUND DETAIL OFF', 1.6);
  }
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
    const base = post ? `${post.preset}${post.scale < 0.995 ? ' ' + Math.round(post.scale * 100) + '%' : ''}` : 'no post';
    const ri = renderer.info.render;
    ui.setFps(Math.round(fpsAcc / fpsTimer), perfOn ? `${base} · ${(1000 * fpsTimer / fpsAcc).toFixed(1)} ms (worst ${(1000 * perfMax).toFixed(0)}) · cpu ${(perfCpu / fpsAcc).toFixed(1)} ms · ${ri.calls} calls · ${(ri.triangles / 1000).toFixed(0)}k tris` : base);
    fpsAcc = 0; fpsTimer = 0; perfCpu = 0; perfMax = 0;
  }

  const cpu0 = performance.now();
  update(Math.min(0.05, rawDt));   // physics/camera step (capped: slow frames slow the sim)
  if (post) post.adapt(rawDt, state === 'fly' || state === 'menu');
  renderFrame(rawDt);
  perfCpu += performance.now() - cpu0; if (rawDt > perfMax) perfMax = rawDt;
}

// One game tick: input -> physics -> camera -> HUD. (No rendering, so the
// headless test hook below can run it at a fixed step.)
function update(dt) {
  gameTime += dt;
  const t = gameTime;
  const s = model.state;
  const def = craft.def;
  const vis = craft.visual;
  const cam = def.camera;

  if (state === 'menu') {
    // slow orbit around the selected aircraft's ground start (the runway / the beach)
    menuT += dt;
    const g = craft.starts.ground;
    const a = menuT * 0.05;
    const R = cam.menuOrbit;
    camera.up.copy(WORLD_UP);
    camera.position.set(g.x + Math.cos(a) * R, R * 0.36 + Math.sin(menuT * 0.13) * R * 0.06, g.z + Math.sin(a) * R);
    camera.lookAt(g.x, 60 * R / 2100, g.z);
    vis.root.position.set(s.vpos.x, s.vpos.y, s.vpos.z);
    vis.root.quaternion.set(s.q.x, s.q.y, s.q.z, s.q.w);
    vis.applyView('chase');
    vis.update(s, dt, t);
    updateSunShadow(s.vpos.x, s.vpos.y, s.vpos.z);
    updateBlobShadow(s.vpos.x, s.vpos.y, s.vpos.z, false);
    outlineUniforms.pxWorld.value = 2 * Math.tan(camera.fov * Math.PI / 360) / window.innerHeight;
    hud.clear();
  }

  if (state === 'fly') {
    // ----- read input
    const s2 = model.state;
    readControls(s2, model.input, dt);

    // ----- physics (time compression: the model substeps internally)
    model.step(dt * timeScale);

    if (timeScale === 1) craft.fx.update(dt, s2, s2.events);

    // events -> audio
    for (const ev of s2.events) {
      if (ev.type === 'touchdown') audio.touchdown(ev.vy);
      else if (ev.type === 'splash') audio.splash();
      else if (ev.type === 'flameout') flash('FLAME-OUT · NO FUEL · GLIDE FOR THE RUNWAY', 4);
    }
    if (s2.fuel !== undefined && !s2.crashed) {                   // fuel warning (airframes with a fuel load)
      if (s2.fuelFrac < 0.15 && s2.fuel > 0 && !lowFuelWarned) { lowFuelWarned = true; flash('LOW FUEL · BINGO · RETURN TO BASE', 3); }
      else if (s2.fuelFrac > 0.2) lowFuelWarned = false;
    }

    if (s2.crashed) {
      state = 'crashed';
      crashTimer = 0;
      timeScale = 1;
      autopilot = false;
      if (s2.crashReason === 'splashdown') audio.splash();
      audio.crash();
    } else {
      // ----- aircraft visual
      // the 3D model's origin (the physics works about the centre of gravity)
      vis.root.position.set(s2.vpos.x, s2.vpos.y, s2.vpos.z);
      vis.root.quaternion.set(s2.q.x, s2.q.y, s2.q.z, s2.q.w);
      const gt = s2.gearDown ? 0 : 1;
      gearAnim += clamp(gt - gearAnim, -dt * 1.4, dt * 1.4);
      vis.setGearT(gearAnim);
      vis.update(s2, dt * timeScale, t);
      vis.beaconMat.color.setHSL(0, 0.95, (Math.sin(t * 6) > 0 ? 0.85 : 0.12));
    }

    // ----- shadows: the real sun shadow (low, over land) and the blob (high, or over the sea)
    updateSunShadow(s2.vpos.x, s2.vpos.y, s2.vpos.z);
    updateBlobShadow(s2.vpos.x, s2.vpos.y, s2.vpos.z, s2.crashed);

    // ----- camera
    qToWorld(s2.q, { x: 0, y: 0, z: -1 }, tmpF);
    qToWorld(s2.q, { x: 0, y: 1, z: 0 }, tmpU);
    qToWorld(s2.q, { x: 1, y: 0, z: 0 }, tmpR);
    tmpPos.set(s2.vpos.x, s2.vpos.y, s2.vpos.z);

    const inCockpit = view === 'cockpit' || view === 'hud';
    vis.applyView(view);

    if (inCockpit || view === 'rear') {
      // Camera is rigidly attached to the airframe: it pitches AND ROLLS with the
      // aircraft. (Old bug: lookAt() with world-up kept the view level while the HUD
      // horizon and canopy rolled — the HUD looked reversed in cockpit view.)
      if (view === 'rear') {
        camera.position.copy(tmpPos).addScaledVector(tmpU, cam.rear.up).addScaledVector(tmpF, cam.rear.fwd);
        tmpQ.set(s2.q.x, s2.q.y, s2.q.z, s2.q.w).multiply(qTurnAround);
      } else {
        camera.position.copy(tmpPos).addScaledVector(tmpU, cam.eye.up).addScaledVector(tmpF, cam.eye.fwd);
        tmpQ.set(s2.q.x, s2.q.y, s2.q.z, s2.q.w);
      }
      camera.quaternion.copy(tmpQ);
      if (s2.stallFactor < 0.8) {
        camera.position.addScaledVector(tmpR, (Math.random() - 0.5) * 0.05 * (1 - s2.stallFactor));
        camera.position.addScaledVector(tmpU, (Math.random() - 0.5) * 0.05 * (1 - s2.stallFactor));
      }
    } else {
      // chase (F5) / side (F6): smoothed follow camera. Its "up" follows the
      // aircraft's up (smoothed) so loops and rolls don't flip the view.
      if (view === 'side') {
        tmpOff.copy(tmpR).multiplyScalar(cam.side.dist).addScaledVector(tmpU, cam.side.up).addScaledVector(tmpF, cam.side.fwd);
        tmpDesiredLook.copy(tmpPos).addScaledVector(tmpU, cam.chase.lookUp * 0.6);
      } else {
        const c = cam.chase;
        tmpOff.copy(tmpU).multiplyScalar(c.up).addScaledVector(tmpF, -c.back).addScaledVector(tmpR, c.right);
        tmpDesiredLook.copy(tmpPos).addScaledVector(tmpF, c.lookAhead).addScaledVector(tmpU, c.lookUp);
      }
      // Smooth the camera's OFFSET from the aircraft (not its world position):
      // world-space smoothing lagged ~V/5.5 m behind at speed, so the jet shrank
      // into the distance in chase view and slid off-screen in the side view.
      tmpDesiredLook.sub(tmpPos);                 // look target, relative to the aircraft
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
      const th = def.groundHeight(camera.position.x, camera.position.z);
      if (camera.position.y < Math.max(th, 0) + cam.minCamAgl) camera.position.y = Math.max(th, 0) + cam.minCamAgl;
      camera.up.copy(chaseUp);
      camera.lookAt(tmpLook.copy(tmpPos).add(chaseLook));
    }

    // FOV: speed-based in the follow views, fixed in the cockpit (so the HUD
    // pitch ladder stays conformal), times the Z/X zoom
    const baseFov = inCockpit || view === 'rear' ? 72 : 68 + Math.min(16, s2.speed * cam.fovPerMs);
    const wantFov = baseFov * zoom;
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 8);
      camera.updateProjectionMatrix();
    }

    outlineUniforms.pxWorld.value = 2 * Math.tan(camera.fov * Math.PI / 360) / window.innerHeight;

    // ----- HUD + gauges
    // uB = world up vector in the body frame. With nose-up pitch θ it is
    // (0, cosθ, −sinθ), so asin(uB.z) = −θ. Negate for the AI convention:
    // positive pitchDeg = nose up (all HUD/gauge consumers assume that).
    // rollDeg: + = LEFT bank (== the canvas rotation that keeps a drawn horizon
    // parallel to the real one, since the camera rolls with the aircraft).
    const uB = qRotateInv(s2.q, { x: 0, y: 1, z: 0 });
    const pitchDeg = -Math.asin(clamp(uB.z, -1, 1)) * 180 / Math.PI;
    const rollDeg = Math.atan2(uB.x, uB.y) * 180 / Math.PI;
    let heading = Math.atan2(tmpF.x, -tmpF.z) * 180 / Math.PI;
    heading = (heading + 360) % 360;
    heading = (heading + MAG_VAR_W + 360) % 360;      // HUD shows magnetic heading (Bermuda ~14°W) so TXKF reads 12/30
    const velB = qRotateInv(s2.q, s2.vel);
    const speedKt = (def.airframe.atmosphere ? s2.eas : s2.speed) * 1.94384;      // indicated (equivalent) airspeed on the altitude airframes
    const altFt = s2.pos.y * 3.28084;
    const gH = def.groundHeight(s2.vpos.x, s2.vpos.z);
    const aglFt = (s2.vpos.y - def.gearH - Math.max(gH, 0)) * 3.28084;
    const vsiFpm = s2.vsi * 196.85;
    const overWater = gH < 0.3 && s2.vpos.y < (def.kind === 'jet' ? 400 : 150);
    // ground-proximity: < ~7 s to impact, or very low and sinking, gear up
    let pullUp;
    if (def.kind === 'jet') {
      pullUp = !s2.onGround && !s2.crashed && s2.vsi < -3 &&
        ((aglFt / 3.28084) / -s2.vsi < 7) && !(s2.gearDown && s2.vsi > -8 && aglFt < 400);
    } else {
      // light aircraft: only a steep, fast descent close to the ground (landings are normal)
      pullUp = !s2.onGround && !s2.crashed && s2.vsi < -4.5 && (aglFt / 3.28084) / -s2.vsi < 5;
    }

    let hint = def.hint(s2, { mode: lastMode, speedKt, altFt, aglFt, vsiFpm });
    if (settings.invertPitch) hint = hint.replace(/↓/g, '\u0000').replace(/↑/g, '↓').replace(/\u0000/g, '↑');

    if (flashT > 0) flashT -= dt;

    hud.draw({
      view, speedKt, altFt, aglFt, heading, pitchDeg, rollDeg, vsiFpm,
      throttle: s2.throttle, throttleCmd, gearDown: s2.gearDown, onGround: s2.onGround,
      stalled: s2.stallFactor < 0.8 && !s2.onGround, spinning: s2.spinning, overG: s2.overG,
      overWater, landed: s2.landed, pullUp,
      hint, brakeOn: s2.brakes, airbrake: s2.airbrake, mach: s2.mach, ab: s2.ab,
      gLoad: s2.gLoad, aoaDeg: s2.aoa * 180 / Math.PI,
      velR: velB.x, velU: velB.y, velF: -velB.z,
      fov: camera.fov, autopilot, timeScale, brightness: hudBright, declutter,
      flash: flashT > 0 ? flashText : '',
      hudCfg: { ...def.hud, apLabel: def.kind === 'jet' ? 'AP ALT' : (def.kind === 'ppg' ? 'CRUISE HOLD' : 'AP ALT+SPD') },
      trim: s2.trim, assist: s2.assist && !autopilot,
      wing: def.kind === 'ppg' ? { brakeL: s2.brakeL, brakeR: s2.brakeR, bar: s2.speedBar, collapse: s2.collapse, collapseL: s2.collapseL, collapseR: s2.collapseR, lineG: s2.lineG } : null,
      label: def.label,
    }, dt);

    if (view === 'cockpit' && vis.gaugeTexture) {
      craft.gaugePanel.update({ speedKt, altFt, heading, pitchDeg, rollDeg, vsiFpm, mach: s2.mach, ab: s2.ab, throttle: s2.throttle });
      vis.gaugeTexture.needsUpdate = true;
    }

    const viewName = { cockpit: def.kind === 'ppg' ? 'PILOT' : 'COCKPIT', hud: 'HUD', rear: 'REAR', chase: 'CHASE', side: 'SIDE' }[view];
    const gearTag = def.kind === 'jet' ? ` · GEAR ${s2.gearDown ? 'DN' : 'UP'}` : ` · ${def.label}`;
    const fuelTag = s2.fuel !== undefined ? ` · FUEL ${Math.round(Math.max(0, s2.fuelFrac) * 100)}%` : '';
    ui.setTopRight(`${viewName}${gearTag}${fuelTag}${timeScale > 1 ? ` · TIME x${timeScale}` : ''} · ${lastMode === 'ground' ? def.groundTag : 'EN ROUTE'}`);
  }

  if (state === 'crashed') {
    crashTimer += dt;
    // gentle camera drift away from the wreckage
    if (crashTimer > 0.5) {
      const s2 = model.state;
      tmpPos.set(s2.pos.x, s2.pos.y, s2.pos.z);
      const a = crashTimer * 0.25;
      const r = def.kind === 'jet' ? 40 : 22;
      tmpDesired.set(
        tmpPos.x + Math.cos(a) * r,
        Math.max(tmpPos.y + r * 0.3, terrainHeight(tmpPos.x, tmpPos.z) + 10),
        tmpPos.z + Math.sin(a) * r
      );
      const k = 1 - Math.exp(-dt * 2);
      camera.position.lerp(tmpDesired, k);
      camera.up.lerp(WORLD_UP, k).normalize();
      camera.lookAt(tmpPos);
    }
    if (crashTimer > 1.0 && !crashShown) {
      crashShown = true;
      ui.setCrash(model.state.crashReason);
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
    audio.update({ throttle: 0, speed: 0, onGround: true, airborne: false, engine: def.audio });
  } else if (state === 'fly') {
    audio.update({
      throttle: s.throttle, speed: s.speed,
      onGround: s.onGround, airborne: !s.onGround, ab: s.ab, engine: def.audio,
    });
  }

  // post-processing look: G-force vignette (blackout on a hard pull, red tint on negative G)
  if (post) {
    const f = post.fx;
    let vigT = 0.12, blackT = 0, redT = 0;
    if (state === 'fly' || state === 'paused') {
      const g = model.state.gLoad;
      vigT = 0.12 + clamp((g - 1.5) / 6, 0, 1) * 0.3;
      blackT = Math.pow(clamp((g - 5) / 4, 0, 1), 1.5) * 0.8;
      redT = clamp((-g - 0.3) / 2.5, 0, 1);
    }
    const k = Math.min(1, dt * 2.5);
    f.vig += (vigT - f.vig) * k; f.blackOut += (blackT - f.blackOut) * k; f.redOut += (redT - f.redOut) * k;
  }

  // scenery animation
  fx.update(state === 'paused' ? 0 : dt);
  life.update(state === 'paused' ? 0 : dt, camera.position);
  scenery.update(t, dt, camera.position, camera);

  input.endFrame();
}
requestAnimationFrame(frame);

// Headless / automated-test hook: advance the game by `seconds` of game time
// at a fixed step through the REAL input -> physics -> camera -> HUD path, then
// render once. Lets a slow headless browser (software WebGL at a few fps) fly
// the aircraft in real-time-equivalent steps: hold a key, advance(0.5), release.
window.__bs.advance = (seconds, step = 1 / 30) => {
  const n = Math.max(1, Math.round(seconds / step));
  for (let i = 0; i < n; i++) update(step);
  renderFrame(step);
};

// ---------- resize ----------
window.addEventListener('resize', () => {
  if (post) post.setSize(window.innerWidth, window.innerHeight); else renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  hudResize();
});
