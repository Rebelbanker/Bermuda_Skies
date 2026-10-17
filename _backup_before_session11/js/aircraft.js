// Aircraft registry: everything that differs between the flyable aircraft lives here —
// flight model, 3D model, start positions, camera placement, HUD / gauge scales, sound,
// guidance hints and crash messages. main.js only ever talks to the selected entry.

import { createFlightModel } from './flightModel.js';
import { createLightModel, ULTRALIGHT, PPG } from './lightModel.js';
import { createJet } from './jet.js';
import { createUltralight } from './ultralight.js';
import { createParaglider } from './paraglider.js';
import { startPositions, getWorld, height, meshHeight } from './terrain.js';

// ---- the jet, wrapped to the common visual interface ----
function wrapJet(j, gaugeCanvas) {
  let gaugeTexture = null;
  j.cockpitGroup.traverse((o) => {
    if (o.isMesh && o.material && o.material.map && o.material.map.image === gaugeCanvas) gaugeTexture = o.material.map;
  });
  return {
    ...j,
    gaugeTexture,
    update(s) { j.setThrottleGlow(s.throttle); },
    applyView(view) {
      const inCockpit = view === 'cockpit' || view === 'hud';
      j.bodyGroup.visible = !inCockpit;
      j.cockpitGroup.visible = view === 'cockpit';
      j.gearGroup.visible = true;
    },
  };
}

// ---- start positions for the light aircraft ----
let beachCache;
function beachStart() {
  if (beachCache !== undefined) return beachCache;
  const w = getWorld();
  beachCache = w && w.computeBeachStart ? w.computeBeachStart() : null;
  return beachCache;
}
// over the sea just off the island's south-west tip, flying up the island (slow aircraft get there fast)
function lightAirStart(alt, speed) {
  const w = getWorld();
  const a = w ? w.airStart : { x: -9000, z: 3000, dirX: 0.8, dirZ: -0.6, headingDeg: 53 };
  const x = a.x + a.dirX * 2400, z = a.z + a.dirZ * 2400;      // ~400 m before the tip
  const hd = a.headingDeg * Math.PI / 180;
  return {
    x, y: alt, z, vx: Math.sin(hd) * speed, vy: 0, vz: -Math.cos(hd) * speed,
    yaw: -hd, onGround: false, gearDown: true, throttle: 0.5,
  };
}

const KT = 1.94384;

export const AIRCRAFT = {
  // ------------------------------------------------------------------------------------------
  jet: {
    id: 'jet', kind: 'jet', name: 'Alpha Jet', label: 'ALPHA JET',
    groundHeight: height,
    makeModel: () => createFlightModel({ groundHeight: height }),
    makeVisual: ({ gaugeCanvas }) => wrapJet(createJet({ gaugeCanvas }), gaugeCanvas),
    starts() { const s = startPositions(); return { ground: s.runway, air: s.airborne }; },
    startLabels: { ground: '✈ Take off from TXKF · runway 12', air: '☁ Start in flight · 2,000 ft' },
    groundTag: 'TXKF',
    camera: {
      eye: { up: 1.05, fwd: 0.35 }, rear: { up: 1.3, fwd: -0.6 },
      chase: { up: 4.6, back: 20, right: 1.2, lookAhead: 32, lookUp: 1.6 },
      side: { dist: 24, up: 3, fwd: 2 }, fovPerMs: 0.035, minCamAgl: 2.2,
      menuOrbit: 2100,
    },
    shadow: { base: 13, max: 24 },
    hud: { speedSpan: 60, speedMinor: 10, speedMajor: 50, altSpan: 600, altMinor: 100, altMajor: 500, mach: true, gear: true, ab: true, speedBug: false },
    gauges: null,               // default (jet) gauge panel
    audio: 'jet',
    stall: true,
    hint(s, c) {
      let hint = '';
      if (c.mode === 'ground' && s.onGround && s.speed < 55 && !s.landed) {
        hint = s.speed < 5
          ? 'SHIFT = for full power · ↓ (stick back) to rotate at 110–125 KTS'
          : s.speed < 52 ? 'Accelerating… rotate gently with ↓ at 110–125 KTS' : 'NOW! Pull back (↓) and climb';
      } else if (!s.onGround && s.gearDown && c.altFt < 2500 && c.vsiFpm < 0 && c.speedKt < 210) {
        hint = 'Line up with 12/30 · 145-170 KTS · gear down (G)';
      }
      if (s.landed) hint = 'LANDED · B to brake · SHIFT = then ↓ to go again';
      return hint;
    },
    crash: {
      splashdown: ['SPLASHDOWN', 'The Atlantic claims another Alpha Jet. Bermuda is shallow for a reason.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'That was less of a landing and more of a recommendation.'],
      'gear-up': ['CRASHED — GEAR UP', 'The sky has its uses too.'],
      'wings-off': ['CRASHED — WINGS OFF', 'The grass does not forgive a banked touchdown.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'SHIFT = for full power, rotate with ↓ at ~110-125 kts · tap ← / → to bank, release to hold the turn · the jet auto-trims, so hands-off holds level · Mac F-keys may need fn · land on 12/30 with gear down (G)',
    blurb: 'Dornier Alpha Jet trainer · 6-DoF · afterburner',
  },

  // ------------------------------------------------------------------------------------------
  ultralight: {
    id: 'ultralight', kind: 'ultralight', name: 'Ultralight', label: 'ULTRALIGHT',
    profile: ULTRALIGHT,
    groundHeight: meshHeight,       // wheels on the rendered ground
    makeModel: () => createLightModel({ groundHeight: meshHeight, profile: ULTRALIGHT }),
    makeVisual: ({ gaugeCanvas }) => createUltralight({ gaugeCanvas }),
    starts() {
      const s = startPositions();
      return {
        ground: { ...s.runway, y: s.runway.y - 1.6 + ULTRALIGHT.gearH, throttle: 0 },
        air: lightAirStart(366, ULTRALIGHT.vTrim),            // 1,200 ft
      };
    },
    startLabels: { ground: '✈ Take off from TXKF · runway 12', air: '☁ Start in flight · 1,200 ft' },
    groundTag: 'TXKF',
    camera: {
      eye: { up: 0.36, fwd: 0.62 }, rear: { up: 0.5, fwd: -0.35 },
      chase: { up: 2.6, back: 11.5, right: 0.6, lookAhead: 14, lookUp: -1.0 },
      side: { dist: 15, up: 1.5, fwd: 0.5 }, fovPerMs: 0.12, minCamAgl: 1.5,
      menuOrbit: 1400,
    },
    shadow: { base: 7.5, max: 14 },
    hud: { speedSpan: 25, speedMinor: 5, speedMajor: 10, altSpan: 250, altMinor: 50, altMajor: 250, mach: false, gear: false, ab: false, speedBug: true },
    gauges: { asiMax: 80, asiStep: 10, asiRed: 65, altMax: 3000, altStep: 500, vsiMax: 1000, top: 'rpm' },
    audio: 'twostroke',
    stall: true,
    hint(s, c) {
      let hint = '';
      if (c.mode === 'ground' && s.onGround && !s.landed && s.speed < 19) {
        hint = s.speed < 2 ? 'SHIFT = for full power · ↓ to raise the nose at ~35 KTS'
          : s.speed < 16.5 ? 'Accelerating… ↓ to raise the nose at ~35 KTS' : 'NOW! ↓ and she flies';
      } else if (!s.onGround && c.aglFt < 300 && c.vsiFpm < -100 && s.throttle < 0.55) {
        hint = c.aglFt < 25 ? 'FLARE — ↓ to float it on' : 'Landing: 35–45 KTS · a little power · flare with ↓ just above the ground';
      }
      if (s.landed) hint = 'LANDED · B to brake · SHIFT = to go again';
      return hint;
    },
    crash: {
      splashdown: ['SPLASHDOWN', 'Ultralights make poor boats. Keep some land within gliding distance.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'The gear is aluminium tube and good intentions. Flare with ↓ and carry a little power.'],
      'wings-off': ['CRASHED — WINGTIP STRIKE', 'Wings level before the wheels touch.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'SHIFT = for full power, ↓ to lift off at ~35 kts · hands-off it trims to ~44 kts: the stick sets your speed, the throttle sets climb or descent · tap ← / → to bank, release to hold · land at 35–45 kts with a little power and flare with ↓ · fixed gear · B = wheel brakes',
    blurb: 'Open-air high-wing · 45 kts · 600 fpm',
  },

  // ------------------------------------------------------------------------------------------
  ppg: {
    id: 'ppg', kind: 'ppg', name: 'Powered paraglider', label: 'PARAGLIDER',
    profile: PPG,
    groundHeight: meshHeight,       // feet on the rendered ground
    makeModel: () => createLightModel({ groundHeight: meshHeight, profile: PPG }),
    makeVisual: () => createParaglider(),
    starts() {
      const b = beachStart();
      let ground;
      if (b) {
        const hd = b.headingDeg * Math.PI / 180;
        ground = { x: b.x, y: meshHeight(b.x, b.z) + PPG.gearH, z: b.z, yaw: -hd, onGround: true, throttle: 0 };
      } else {
        const s = startPositions();
        ground = { ...s.runway, y: s.runway.y - 1.6 + PPG.gearH, throttle: 0 };
      }
      return { ground, air: lightAirStart(245, PPG.vTrim) };   // 800 ft
    },
    startLabels: { ground: '🪂 Launch from the beach · south shore', air: '☁ Start in flight · 800 ft' },
    groundTag: 'BEACH',
    camera: {
      eye: { up: 0.92, fwd: 0.14 }, rear: { up: 1.5, fwd: -0.1 },
      chase: { up: 2.8, back: 11, right: 0.4, lookAhead: 10, lookUp: 2.0 },
      side: { dist: 17, up: 3.2, fwd: 0 }, fovPerMs: 0.25, minCamAgl: 1.3,
      menuOrbit: 1000,
    },
    shadow: { base: 4.5, max: 10 },
    hud: { speedSpan: 10, speedMinor: 1, speedMajor: 5, altSpan: 150, altMinor: 25, altMajor: 100, mach: false, gear: false, ab: false, speedBug: true },
    gauges: null,
    audio: 'ppg',
    stall: true,
    hint(s, c) {
      let hint = '';
      if (c.mode === 'ground' && s.onGround && !s.landed) {
        hint = s.speed < 1 ? 'SHIFT = full power and run · the wing lifts you at ~18 KTS · a touch of ↓ (brakes) helps'
          : 'Running… keep the power on · ↓ for a touch of brake';
      } else if (!s.onGround && c.vsiFpm < -50) {
        if (c.aglFt < 18) hint = 'FLARE! ↓ (brakes) now';
        else if (c.aglFt < 300 && s.throttle < 0.25) hint = 'Gliding in · land along the beach · flare with ↓ at ~10 ft';
      }
      if (s.landed) hint = 'LANDED · SHIFT = and run to launch again';
      return hint;
    },
    crash: {
      splashdown: ['SPLASHDOWN', 'Wet wing, wet motor, wet pilot. Keep the beach within gliding reach.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'Feet first is the plan — but slow down first: flare with ↓ just before touching down.'],
      'wings-off': ['CRASHED — WING DOWN', 'Level the wing (release ← / →) before your feet touch.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'SHIFT = and run along the beach — the wing lifts you off at ~18 kts · ← / → are the brake toggles: hold to turn, release and the wing levels itself · ↓ = brakes (slower), ↑ = speed bar (faster) · ~30% power holds level, idle glides 8:1 · P = cruise hold · flare with ↓ to land',
    blurb: 'Foot-launched sightseeing · 22 kts · low & slow',
  },
};

export const AIRCRAFT_ORDER = ['jet', 'ultralight', 'ppg'];

export function knots(ms) { return ms * KT; }
