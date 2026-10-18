// Aircraft registry: everything that differs between the flyable aircraft lives here —
// airframe (for the one 6-DoF flight model, js/flightModel.js + js/airframes.js), 3D model,
// start positions, camera placement, HUD / gauge scales, sound, guidance hints and crash
// messages. main.js only ever talks to the selected entry.

import { createFlightModel } from './flightModel.js';
import { AIRFRAMES } from './airframes.js';
import { createJet } from './jet.js';
import { createLightning } from './lightning.js';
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
    update(s) { j.setThrottleGlow(s.throttle); j.setSurfaces(s.surf); },
    applyView(view) {
      const inCockpit = view === 'cockpit' || view === 'hud';
      j.bodyGroup.visible = !inCockpit;
      j.cockpitGroup.visible = inCockpit;                 // canopy bracing, glare shield and consoles in both
      if (j.panelGroup) j.panelGroup.visible = view === 'cockpit';     // the instrument panel only in the cockpit view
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
    yaw: -hd, onGround: false, gearDown: true,          // throttle: trimmed for level flight
  };
}

const KT = 1.94384;
// how high the 3D model's origin sits above the ground when standing on its wheels / feet
const gearHeight = (af) => {
  const c = (af.pilot ? af.pilot.contacts : af.contacts).filter((k) => k.type === 'wheel' || k.type === 'feet');
  return -Math.min(...c.map((k) => k.pos[1]));
};

export const AIRCRAFT = {
  // ------------------------------------------------------------------------------------------
  jet: {
    id: 'jet', kind: 'jet', name: 'Alpha Jet', label: 'ALPHA JET',
    airframe: AIRFRAMES.jet, gearH: gearHeight(AIRFRAMES.jet),
    groundHeight: height,
    makeModel: () => createFlightModel({ groundHeight: height, airframe: AIRFRAMES.jet }),
    makeVisual: ({ gaugeCanvas }) => wrapJet(createJet({ gaugeCanvas }), gaugeCanvas),
    starts() { const s = startPositions(); return { ground: s.runway, air: { ...s.airborne, trimThrottle: true } }; },
    startLabels: { ground: '✈ Take off from TXKF · runway 12', air: '☁ Start in flight · 2,000 ft' },
    groundTag: 'TXKF',
    camera: {
      eye: { up: 0.86, fwd: 2.12 }, rear: { up: 1.3, fwd: -0.6 },
      chase: { up: 4.6, back: 20, right: 1.2, lookAhead: 32, lookUp: 1.6 },
      side: { dist: 24, up: 3, fwd: 2 }, fovPerMs: 0.035, minCamAgl: 2.2,
      menuOrbit: 2100,
    },
    shadow: { base: 13, max: 24 },
    hud: { speedSpan: 60, speedMinor: 10, speedMajor: 50, altSpan: 600, altMinor: 100, altMajor: 500, mach: true, gear: true, ab: true },
    gauges: null,               // default (jet) gauge panel
    audio: 'jet',
    stall: true,
    hint(s, c) {
      let hint = '';
      if (c.mode === 'ground' && s.onGround && s.speed < 55 && !s.landed) {
        hint = s.speed < 5
          ? 'SHIFT = for full power · ↓ (stick back) to rotate at 120–130 KTS'
          : s.speed < 60 ? 'Accelerating… rotate gently with ↓ at 120–130 KTS' : 'NOW! Ease back (↓) and climb';
      } else if (c.mode === 'ground' && !s.onGround && s.gearDown && c.aglFt < 400 && c.vsiFpm > 0 && c.speedKt > 150) {
        hint = 'Positive climb · G for gear up · trim with [ / ] so it holds the climb hands-off';
      } else if (!s.onGround && s.gearDown && c.altFt < 2500 && c.vsiFpm < 0 && c.speedKt < 210) {
        hint = 'Line up with 12/30 · 140-160 KTS · gear down (G) · trim nose-up with ] as you slow';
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
    tips: 'Real stick and rudder: the arrows move the stick, it springs back when you let go · trim with [ / ] (or SHIFT ↑ / ↓) until it flies hands-off · F = ASSIST (auto-trim, bank hold, g and stall protection) · SHIFT = full power, rotate with ↓ at ~125 kts · loops from ~380 kts pulling ~4 g · spin: full ↓ + rudder at the stall, recover with opposite rudder and ↑ · land on 12/30 at 140–160 kts, gear down (G) · Mac F-keys may need fn',
    blurb: 'Dornier Alpha Jet trainer · loops, rolls, spins · afterburner',
  },

  // ------------------------------------------------------------------------------------------
  lightning: {
    id: 'lightning', kind: 'jet', name: 'Lightning F6', label: 'LIGHTNING',
    airframe: AIRFRAMES.lightning, gearH: gearHeight(AIRFRAMES.lightning),
    groundHeight: height,
    makeModel: () => createFlightModel({ groundHeight: height, airframe: AIRFRAMES.lightning }),
    makeVisual: ({ gaugeCanvas }) => wrapJet(createLightning({ gaugeCanvas }), gaugeCanvas),
    starts() {
      const s = startPositions();
      const hd = -s.airborne.yaw, V = 190;                    // ~370 kt: the Lightning is fast
      return { ground: s.runway, air: { ...s.airborne, vx: Math.sin(hd) * V, vz: -Math.cos(hd) * V, trimThrottle: true } };
    },
    startLabels: { ground: '✈ Take off from TXKF · runway 12 · reheat', air: '☁ Start in flight · 2,000 ft · 370 kt' },
    groundTag: 'TXKF',
    camera: {
      eye: { up: 1.42, fwd: 2.45 }, rear: { up: 1.9, fwd: -1.2 },
      chase: { up: 6.0, back: 30, right: 1.5, lookAhead: 45, lookUp: 2.0 },
      side: { dist: 34, up: 4, fwd: 2 }, fovPerMs: 0.03, minCamAgl: 2.6,
      menuOrbit: 2100,
    },
    shadow: { base: 17, max: 32 },
    hud: { speedSpan: 80, speedMinor: 10, speedMajor: 50, altSpan: 800, altMinor: 100, altMajor: 500, mach: true, gear: true, ab: true, fuel: true },
    gauges: { asiMax: 800, asiStep: 100, asiRed: 650, altMax: 50000, altStep: 10000, vsiMax: 6000, top: 'mach' },
    audio: 'jet',
    stall: true,
    hint(s, c) {
      let hint = '';
      if (c.mode === 'ground' && s.onGround && s.speed < 80 && !s.landed) {
        hint = s.speed < 5
          ? 'SHIFT = for full power · A = reheat · hold ↓ to rotate at ~150 KTS'
          : s.speed < 70 ? 'Accelerating… A for reheat · rotate with ↓ at ~150 KTS' : 'NOW! Ease back (↓) · she flies at ~180 KTS';
      } else if (c.mode === 'ground' && !s.onGround && s.gearDown && c.aglFt < 500 && c.vsiFpm > 0 && c.speedKt > 175) {
        hint = 'Positive climb · G for gear up · then let her accelerate';
      } else if (!s.onGround && s.gearDown && c.altFt < 2500 && c.vsiFpm < 0 && c.speedKt < 200) {
        hint = 'Approach: ~170 KTS, nose well up, a little power · hold the speed · flare gently, do not chop the throttle';
      }
      if (s.fuelFrac < 0.12 && !s.onGround && s.fuel > 0) hint = 'LOW FUEL · RETURN TO TXKF · NO REHEAT';
      if (s.fuel !== undefined && s.fuel <= 0 && !s.onGround) hint = 'FLAME-OUT · NO FUEL · GLIDE FOR THE RUNWAY';
      if (s.landed) hint = 'LANDED · B to brake · SHIFT = then ↓ to go again';
      return hint;
    },
    crash: {
      splashdown: ['SPLASHDOWN', 'The Atlantic claims another Lightning. At that speed the water is very hard.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'The Lightning wants a firm, flat touchdown: not a drop, not a stall.'],
      'gear-up': ['CRASHED — GEAR UP', 'The belly tank is not a landing gear.'],
      'wings-off': ['CRASHED — WINGS OFF', 'Those narrow main wheels leave no room for a banked touchdown.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'The Lightning is fast, thirsty and hard to land · SHIFT = full power, A = reheat (burns fuel fast) · rotate with ↓ at ~150 kts, lift-off ~180 · G gear up, then climb at 450+ kts and zoom · Mach 1 at low level, nearly Mach 2 above 30,000 ft · roll is quick, pitch is sensitive: trim with [ / ] · land at ~170 kts, nose well up (about 10°), a little power, gear down (G) · B = brakes (and airbrake in the air) · fuel is limited: watch FUEL in the top bar',
    blurb: 'English Electric Lightning F6 · Mach 2 · reheat · limited fuel · a real handful to land',
  },

  // ------------------------------------------------------------------------------------------
  ultralight: {
    id: 'ultralight', kind: 'ultralight', name: 'Ultralight', label: 'ULTRALIGHT',
    airframe: AIRFRAMES.ultralight, gearH: gearHeight(AIRFRAMES.ultralight),
    groundHeight: meshHeight,       // wheels on the rendered ground
    makeModel: () => createFlightModel({ groundHeight: meshHeight, airframe: AIRFRAMES.ultralight }),
    makeVisual: ({ gaugeCanvas }) => createUltralight({ gaugeCanvas }),
    starts() {
      const s = startPositions();
      return {
        ground: { ...s.runway, throttle: 0 },
        air: lightAirStart(366, AIRFRAMES.ultralight.vCruise),   // 1,200 ft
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
    hud: { speedSpan: 25, speedMinor: 5, speedMajor: 10, altSpan: 250, altMinor: 50, altMajor: 250, mach: false, gear: false, ab: false },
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
      } else if (!s.onGround && s.stallFactor < 0.5) {
        hint = 'STALLED — ease ↑ (stick forward), wings level, then power';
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
    tips: 'SHIFT = for full power, ↓ to lift off at ~35 kts · real stick and rudder: trim with [ / ] for the speed you want, the throttle sets climb or descent · F = ASSIST (auto-trim + bank hold) · Q / E rudder keeps turns coordinated · dive to ~70 kts for a loop · it spins if you hold full ↓ and rudder at the stall: opposite rudder and ↑ to recover · land at 35–45 kts and flare with ↓ · B = wheel brakes',
    blurb: 'Open-air high-wing · 45 kts · stalls, spins, gentle loops',
  },

  // ------------------------------------------------------------------------------------------
  ppg: {
    id: 'ppg', kind: 'ppg', name: 'Powered paraglider', label: 'PARAGLIDER',
    airframe: AIRFRAMES.ppg, gearH: gearHeight(AIRFRAMES.ppg),
    groundHeight: meshHeight,       // feet on the rendered ground
    makeModel: () => createFlightModel({ groundHeight: meshHeight, airframe: AIRFRAMES.ppg }),
    makeVisual: () => createParaglider(),
    starts() {
      const b = beachStart();
      let ground;
      if (b) {
        const hd = b.headingDeg * Math.PI / 180;
        ground = { x: b.x, y: meshHeight(b.x, b.z), z: b.z, yaw: -hd, onGround: true, throttle: 0 };
      } else {
        const s = startPositions();
        ground = { ...s.runway, throttle: 0 };
      }
      return { ground, air: lightAirStart(245, AIRFRAMES.ppg.vCruise) };   // 800 ft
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
    hud: { speedSpan: 10, speedMinor: 1, speedMajor: 5, altSpan: 150, altMinor: 25, altMajor: 100, mach: false, gear: false, ab: false, wing: true },
    gauges: null,
    audio: 'ppg',
    stall: true,
    hint(s, c) {
      let hint = '';
      if (c.mode === 'ground' && s.onGround && !s.landed) {
        hint = s.speed < 1 ? 'SHIFT = full power and run · the wing lifts you at ~20 KTS'
          : 'Running… keep the power on · keep the wing straight with ← / →';
      } else if (!s.onGround && s.collapse > 0.3) {
        hint = 'COLLAPSE — keep it straight with the other toggle (← / →), it re-inflates by itself';
      } else if (!s.onGround && c.vsiFpm < -50) {
        if (c.aglFt < 18) hint = 'FLARE! ↓ (both brakes) now';
        else if (c.aglFt < 300 && s.throttle < 0.25) hint = 'Gliding in · land along the beach · flare with ↓ at ~8 ft';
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
    tips: 'SHIFT = and run along the beach — the wing lifts you off at ~20 kts · you hang under the wing and swing like a pendulum · ← / → are the brake toggles: hold to turn, release and the wing levels itself · Q / E shift your weight · ↓ = both brakes (slower), ↑ = speed bar (faster), [ / ] trimmers · ~30% power holds level, idle glides 7–8:1 · wingovers: alternate ← / → with the swing · too much brake stalls or spins it, slack lines collapse it · P = cruise hold · flare with ↓ to land',
    blurb: 'Foot-launched · 24 kts · pendulum, wingovers, collapses',
  },
};

export const AIRCRAFT_ORDER = ['jet', 'lightning', 'ultralight', 'ppg'];

export function knots(ms) { return ms * KT; }
