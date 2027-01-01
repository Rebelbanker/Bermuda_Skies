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
import { createGoose, createClipper } from './seaplanes.js';
import { startPositions, getWorld, height, meshHeight } from './terrain.js';
import { rocks } from './shore-solid.js';
import { INTO_WIND_DEG } from './wind.js';

// ---- the jet, wrapped to the common visual interface ----
function wrapJet(j, gaugeCanvas) {
  let gaugeTexture = null;
  j.cockpitGroup.traverse((o) => {
    if (o.isMesh && o.material && o.material.map && o.material.map.image === gaugeCanvas) gaugeTexture = o.material.map;
  });
  return {
    ...j,
    gaugeTexture,
    update(s, dt = 0) { j.setThrottleGlow(s.throttle); j.setSurfaces(s.surf); if (j.setAirbrake) j.setAirbrake(s.airbrake, dt); if (j.setControls) j.setControls(s); },
    applyView(view) {
      const inCockpit = view === 'cockpit' || view === 'hud';
      j.bodyGroup.visible = !inCockpit;
      j.cockpitGroup.visible = inCockpit;                 // canopy bracing, glare shield and consoles in both
      if (j.panelGroup) j.panelGroup.visible = view === 'cockpit';     // the instrument panel only in the cockpit view
      j.gearGroup.visible = true;
    },
  };
}

// ---- the Lightning's radar scope: land echoes ahead, from the real terrain, sampled twice a second while the cockpit is in view
function withRadar(vis) {
  let echoes = [], next = 0;
  const paint = vis.paintGauges;
  return {
    ...vis,
    paintGauges(s) {
      if (s.t >= next || s.t < next - 1) {
        next = s.t + 0.5; echoes = [];
        for (let i = -5; i <= 5; i++) {                     // +-40 deg, out to 16 km
          const a = (s.trueHeading + i * 8) * Math.PI / 180;
          for (let r = 1; r <= 8; r++) if (height(s.x + Math.sin(a) * r * 2000, s.z - Math.cos(a) * r * 2000) > 1) echoes.push([i / 5, r / 8.5, 1]);
        }
      }
      paint({ ...s, echoes });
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
  return c.length ? -Math.min(...c.map((k) => k.pos[1])) : 0;      // a flying boat rides on its hull: the model origin is the keel
};


// ---- the seaplanes: starts on the water, shared hint logic ----
// the Great Sound, the big sheltered lagoon west of Hamilton: ~2 km of open water in every direction from here.
// take-offs run INTO the wind (js/wind.js: a 4 kt easterly), so they head east: 2 km of open water ahead of the Goose
const GREAT_SOUND = { x: -14700, z: 7000, headingDeg: INTO_WIND_DEG };
// the Clipper's old Pan Am base area: just west of Darrell's Island, in the south of the Sound; the run heads east into the wind, ~3.5 km of open water
const DARRELLS = { x: -13600, z: 8400, headingDeg: INTO_WIND_DEG };
function waterStart(p) {
  const hd = p.headingDeg * Math.PI / 180;
  return { x: p.x, y: 0, z: p.z, vx: 0, vy: 0, vz: 0, yaw: -hd, onGround: true, gearDown: false, throttle: 0 };
}
function seaAirStart(p, alt, speed, gearDown = false) {
  const hd = p.headingDeg * Math.PI / 180;
  return { x: p.x, y: alt, z: p.z, vx: Math.sin(hd) * speed, vy: 0, vz: -Math.cos(hd) * speed, yaw: -hd, onGround: false, gearDown };
}
function seaplaneHint(c, s, o) {
  let hint = '';
  const over = meshHeight(s.vpos.x, s.vpos.z) < 0.3;
  if (c.mode === 'ground' && s.afloat && !s.landed && s.speed < o.liftKt / 1.94384 - 3) {
    hint = s.speed < 3 ? `SHIFT = for full power · Q / E steer on the water · lift off at ~${o.liftKt} KTS`
      : s.speed < 15 ? 'Ploughing… keep the power on, Q / E keeps her straight'
        : s.speed < o.stepKt / 1.94384 ? `On the step soon · hold the nose with ↑ / ↓ · lift off at ~${o.liftKt} KTS`
          : `Rotate gently with ↓ · she flies at ~${o.liftKt} KTS`;
  } else if (o.amphibian && !s.onGround && s.gearDown && over && c.aglFt < 600 && c.vsiFpm < 0) {
    hint = 'WHEELS IN THE WATER FLIP A GOOSE · G for gear up before you land on the sea';
  } else if (!s.onGround && c.aglFt < 400 && c.vsiFpm < -100 && s.throttle < 0.5) {
    hint = c.aglFt < 15 ? 'HOLD THE NOSE UP · let her settle on the hull' : `Landing on the water: ${o.apprKt} KTS · a little power · nose just above the horizon`;
  } else if (!s.onGround && s.stallFactor < 0.5) {
    hint = 'STALLED — ease ↑ (stick forward), wings level, then power';
  }
  if (s.landed && s.afloat) hint = 'AFLOAT · Q / E taxi steer · SHIFT = for the next take-off';
  else if (s.landed) hint = 'LANDED · B to brake · SHIFT = to go again';
  return hint;
}

export const AIRCRAFT = {
  // ------------------------------------------------------------------------------------------
  jet: {
    id: 'jet', kind: 'jet', name: 'Alpha Jet', label: 'ALPHA JET',
    airframe: AIRFRAMES.jet, gearH: gearHeight(AIRFRAMES.jet),
    groundHeight: height,
    makeModel: () => createFlightModel({ groundHeight: height, solids: rocks, airframe: AIRFRAMES.jet }),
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
        hint = 'Positive climb · G for gear up · let go of the stick and it holds the climb';
      } else if (!s.onGround && s.gearDown && c.altFt < 2500 && c.vsiFpm < 0 && c.speedKt < 210) {
        hint = 'Line up with 12/30 · 140-160 KTS · gear down (G) · it trims itself as you slow';
      }
      if (s.landed) hint = 'LANDED · B to brake · SHIFT = then ↓ to go again';
      return hint;
    },
    crash: {
      rocks: ['CRASHED — ROCKS', 'The south shore is limestone, and it does not move for a jet.'],
      splashdown: ['SPLASHDOWN', 'The Atlantic claims another Alpha Jet. Bermuda is shallow for a reason.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'That was less of a landing and more of a recommendation.'],
      'gear-up': ['CRASHED — GEAR UP', 'The sky has its uses too.'],
      'wings-off': ['CRASHED — WINGS OFF', 'The grass does not forgive a banked touchdown.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'Real stick and rudder: the arrows move the stick, it springs back when you let go · pitch trim is automatic: let go and it holds its climb angle at 1 g · F = ASSIST (bank hold, level turns, g and stall protection) · SHIFT = full power, rotate with ↓ at ~125 kts · loops from ~380 kts pulling ~4 g · spin: full ↓ + rudder at the stall, recover with opposite rudder and ↑ · land on 12/30 at 140–160 kts, gear down (G) · Mac F-keys may need fn',
    blurb: 'Dornier Alpha Jet trainer · loops, rolls, spins · afterburner',
  },

  // ------------------------------------------------------------------------------------------
  lightning: {
    id: 'lightning', kind: 'jet', name: 'Lightning F6', label: 'LIGHTNING',
    airframe: AIRFRAMES.lightning, gearH: gearHeight(AIRFRAMES.lightning),
    groundHeight: height,
    makeModel: () => createFlightModel({ groundHeight: height, solids: rocks, airframe: AIRFRAMES.lightning }),
    makeVisual: ({ gaugeCanvas }) => withRadar(wrapJet(createLightning({ gaugeCanvas }), gaugeCanvas)),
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
      rocks: ['CRASHED — ROCKS', 'Those crags are solid limestone. Give the cliffs some room.'],
      splashdown: ['SPLASHDOWN', 'The Atlantic claims another Lightning. At that speed the water is very hard.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'The Lightning wants a firm, flat touchdown: not a drop, not a stall.'],
      'gear-up': ['CRASHED — GEAR UP', 'The belly tank is not a landing gear.'],
      'wings-off': ['CRASHED — WINGS OFF', 'Those narrow main wheels leave no room for a banked touchdown.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'The Lightning is fast, thirsty and hard to land · SHIFT = full power, A = reheat (burns fuel fast) · rotate with ↓ at ~150 kts, lift-off ~180 · G gear up, then climb at 450+ kts and zoom · Mach 1 at low level, nearly Mach 2 above 30,000 ft · roll is quick, pitch is sensitive, the trim is automatic · land at ~170 kts, nose well up (about 10°), a little power, gear down (G) · B = brakes (and airbrake in the air) · fuel is limited: watch FUEL in the top bar',
    blurb: 'English Electric Lightning F6 · Mach 2 · reheat · limited fuel · a real handful to land',
  },

  // ------------------------------------------------------------------------------------------
  ultralight: {
    id: 'ultralight', kind: 'ultralight', name: 'Ultralight', label: 'ULTRALIGHT',
    airframe: AIRFRAMES.ultralight, gearH: gearHeight(AIRFRAMES.ultralight),
    groundHeight: meshHeight,       // wheels on the rendered ground
    makeModel: () => createFlightModel({ groundHeight: meshHeight, solids: rocks, airframe: AIRFRAMES.ultralight }),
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
    hud: { speedSpan: 25, speedMinor: 5, speedMajor: 10, altSpan: 250, altMinor: 50, altMajor: 250, mach: false, gear: false, ab: false, classic: true },
    gaugeSize: [1024, 683],
    gauges: {
      asiMax: 80, asiStep: 10, asiRed: 65, altMax: 3000, altStep: 500, vsiMax: 1000, top: 'rpm',
      // steam gauges on the little instrument pod: airspeed, altimeter, climb, tach, cylinder-head temperature, slip ball
      steam: {
        asi: { max: 80, step: 10, vs0: 22, vs1: 26, vfe: 40, vno: 55, vne: 66 }, vsiMax: 1000, cols: 3, rows: 2, order: ['asi', 'alt', 'vsi', 'tach', 'cht', 'tc'],
        tach: { max: 7000, step: 1000, green0: 2600, green1: 6000, red: 6500 }, cht: { green1: 200 },
        engine: { idle: 1900, max: 6300, chtCold: 35, chtHot: 190 },
      },
    },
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
      rocks: ['CRASHED — ROCKS', 'Limestone beats aluminium tube. Keep clear of the crags.'],
      splashdown: ['SPLASHDOWN', 'Ultralights make poor boats. Keep some land within gliding distance.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'The gear is aluminium tube and good intentions. Flare with ↓ and carry a little power.'],
      'wings-off': ['CRASHED — WINGTIP STRIKE', 'Wings level before the wheels touch.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'SHIFT = for full power, ↓ to lift off at ~35 kts · real stick and rudder: pitch trim is automatic: let go and it holds its climb angle, the throttle sets the speed · F = ASSIST (bank hold, level turns) · Q / E rudder keeps turns coordinated · dive to ~70 kts for a loop · it spins if you hold full ↓ and rudder at the stall: opposite rudder and ↑ to recover · land at 35–45 kts and flare with ↓ · B = wheel brakes',
    blurb: 'Open-air high-wing · 45 kts · stalls, spins, gentle loops',
  },

  // ------------------------------------------------------------------------------------------
  ppg: {
    id: 'ppg', kind: 'ppg', name: 'Powered paraglider', label: 'PARAGLIDER',
    airframe: AIRFRAMES.ppg, gearH: gearHeight(AIRFRAMES.ppg),
    groundHeight: meshHeight,       // feet on the rendered ground
    makeModel: () => createFlightModel({ groundHeight: meshHeight, solids: rocks, airframe: AIRFRAMES.ppg }),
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
    hud: { speedSpan: 10, speedMinor: 1, speedMajor: 5, altSpan: 150, altMinor: 25, altMajor: 100, mach: false, gear: false, ab: false, wing: true, classic: true },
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
      rocks: ['CRASHED — ROCKS', 'The rocks are solid. Pick the open sand, and turn away from the crags early.'],
      splashdown: ['SPLASHDOWN', 'Wet wing, wet motor, wet pilot. Keep the beach within gliding reach.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'Feet first is the plan — but slow down first: flare with ↓ just before touching down.'],
      'wings-off': ['CRASHED — WING DOWN', 'Level the wing (release ← / →) before your feet touch.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'SHIFT = and run along the beach — the wing lifts you off at ~20 kts · you hang under the wing and swing like a pendulum · ← / → are the brake toggles: hold to turn, release and the wing levels itself · Q / E shift your weight · ↓ = both brakes (slower), ↑ = speed bar (faster), [ / ] trimmers · ~30% power holds level, idle glides 7–8:1 · wingovers: alternate ← / → with the swing · too much brake stalls or spins it, slack lines collapse it · P = cruise hold · flare with ↓ to land',
    blurb: 'Foot-launched · 24 kts · pendulum, wingovers, collapses',
  },
  // ------------------------------------------------------------------------------------------
  goose: {
    id: 'goose', kind: 'seaplane', name: 'Grumman Goose', label: 'GOOSE',
    airframe: AIRFRAMES.goose, gearH: 0,                        // the keel is the model origin: height above the water
    groundHeight: meshHeight,       // the hull rides on the sea (flat at 0) and on the sea bed
    makeModel: () => createFlightModel({ groundHeight: meshHeight, solids: rocks, airframe: AIRFRAMES.goose }),
    makeVisual: ({ gaugeCanvas }) => createGoose({ gaugeCanvas }),
    starts() {
      return {
        ground: waterStart(GREAT_SOUND),
        air: seaAirStart({ x: -13800, z: 6600, headingDeg: 70 }, 300, AIRFRAMES.goose.vCruise, false),    // 1,000 ft over the Great Sound
      };
    },
    startLabels: { ground: '⚓ Take off from the Great Sound', air: '☁ Start in flight · 1,000 ft' },
    groundTag: 'GREAT SOUND',
    camera: {
      eye: { up: 2.1, fwd: 4.1, right: -0.46 }, rear: { up: 2.6, fwd: -0.5 },
      chase: { up: 4.4, back: 19, right: 1.0, lookAhead: 24, lookUp: 1.2 },
      side: { dist: 26, up: 2.5, fwd: -1 }, fovPerMs: 0.06, minCamAgl: 1.8,
      menuOrbit: 1900,
    },
    shadow: { base: 11, max: 20 },
    hud: { speedSpan: 40, speedMinor: 5, speedMajor: 20, altSpan: 400, altMinor: 100, altMajor: 500, mach: false, gear: true, ab: false, classic: true },
    gaugeSize: [1024, 683],
    gauges: {
      asiMax: 200, asiStep: 20, asiRed: 150, altMax: 10000, altStep: 2000, vsiMax: 2000, top: 'rpm',
      steam: { asi: { max: 200, step: 20, vs0: 52, vs1: 58, vfe: 90, vno: 140, vne: 175 }, vsiMax: 2000, cols: 3, rows: 2, order: ['asi', 'adi', 'alt', 'tc', 'dg', 'vsi'] },
    },
    audio: 'radial',
    stall: true,
    hint: (s, c) => seaplaneHint(c, s, { liftKt: 56, stepKt: 40, apprKt: '65–75', amphibian: true }),
    crash: {
      rocks: ['CRASHED — ROCKS', 'Limestone and boiler reefs sink ships and flying boats alike.'],
      splashdown: ['SPLASHDOWN', 'A Goose lands on the hull, wheels UP (G). Come in flat, not in a dive.'],
      'gear-down': ['FLIPPED — WHEELS DOWN ON THE WATER', 'The wheels dig in and the Goose goes over. Gear UP (G) for the sea.'],
      'gear-up': ['CRASHED — GEAR UP', 'On land the Goose needs its wheels. Gear DOWN (G) for the runway.'],
      aground: ['AGROUND', 'The Sound is shallow in places. Keep to the open water, away from the reefs and the shore.'],
      swamped: ['SWAMPED', 'Too hard on the water: the hull took a wave and the Goose took on the sea. Ease the nose down and set her on the step gently.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'Land on the hull at ~65 kts with the nose up and a little power, then ease the throttle back.'],
      'wings-off': ['CRASHED — WINGTIP IN THE WATER', 'Wings level before the hull touches: a float or a tip in the sea turns her round.'],
      terrain: ['CRASHED — TERRAIN', 'Bermuda is mostly rock and salt water.'],
    },
    tips: 'SHIFT = for full power · Q / E steer on the water with the water rudders · hold ↓ a touch to get on the step, lift off at ~60 kts and climb at ~80, the flaps stay out for the run and come in by themselves once you are climbing · GEAR UP (G) for the sea, gear DOWN for a runway: wheels in the water flip her · land on the water at 65–75 kts with a little power and the nose just above the horizon, hold it up as she settles · the hull throws spray: the faster, the bigger · B = brakes (wheels, on land)',
    blurb: 'Grumman Goose amphibian · twin radials · off the Great Sound · wheels up for water, down for the runway',
  },

  // ------------------------------------------------------------------------------------------
  clipper: {
    id: 'clipper', kind: 'seaplane', name: 'Boeing 314 Clipper', label: 'CLIPPER',
    airframe: AIRFRAMES.clipper, gearH: 0,
    groundHeight: meshHeight,
    makeModel: () => createFlightModel({ groundHeight: meshHeight, solids: rocks, airframe: AIRFRAMES.clipper }),
    makeVisual: ({ gaugeCanvas }) => createClipper({ gaugeCanvas }),
    starts() {
      return {
        ground: waterStart(DARRELLS),
        air: seaAirStart({ x: -13800, z: 6600, headingDeg: 70 }, 366, AIRFRAMES.clipper.vCruise),   // 1,200 ft
      };
    },
    startLabels: { ground: '⚓ Take off from Darrell\'s Island · the old flying-boat base', air: '☁ Start in flight · 1,200 ft' },
    groundTag: 'DARRELL\'S IS.',
    camera: {
      eye: { up: 5.9, fwd: 10.4, right: -0.60 }, rear: { up: 6.6, fwd: -0.5 },
      chase: { up: 9.5, back: 46, right: 1.5, lookAhead: 50, lookUp: 2.5 },
      side: { dist: 62, up: 6, fwd: -2 }, fovPerMs: 0.035, minCamAgl: 3.5,
      menuOrbit: 4300,
    },
    shadow: { base: 26, max: 46 },
    hud: { speedSpan: 50, speedMinor: 10, speedMajor: 50, altSpan: 500, altMinor: 100, altMajor: 500, mach: false, gear: false, ab: false, classic: true },
    gaugeSize: [768, 864],
    gauges: {
      asiMax: 200, asiStep: 20, asiRed: 170, altMax: 20000, altStep: 5000, vsiMax: 2000, top: 'rpm',
      steam: { asi: { max: 200, step: 20, vs0: 58, vs1: 66, vfe: 95, vno: 150, vne: 185 }, vsiMax: 2000, cols: 2, rows: 3, order: ['adi', 'asi', 'dg', 'alt', 'tc', 'vsi'] },
    },
    audio: 'radial',
    stall: true,
    hint: (s, c) => seaplaneHint(c, s, { liftKt: 67, stepKt: 50, apprKt: '70–80', amphibian: false }),
    crash: {
      rocks: ['CRASHED — ROCKS', 'Boiler reefs are why Bermuda has so many wrecks. Look for clear water.'],
      splashdown: ['SPLASHDOWN', 'The Clipper is a boat with wings: flat, nose up and slow, never in a dive.'],
      aground: ['AGROUND', 'A Clipper draws over two metres. The Sound is shallow in places: keep to the open water.'],
      swamped: ['SWAMPED', 'Too hard on the water: the hull took the sea. Land flatter, with the nose up and a touch of power.'],
      'hard-landing': ['CRASHED — HARD LANDING', 'Even a flying boat has a limit. Nose up, a little power, ease her onto the water at ~70 kts.'],
      'wings-off': ['CRASHED — WINGTIP IN THE WATER', 'A tip in the sea at 60 kts takes a wing off. Wings level before touchdown.'],
      terrain: ['CRASHED — TERRAIN', 'A Clipper is a poor land animal: hull on sand does not end well.'],
    },
    tips: 'SHIFT = for full power · Q / E steer on the water · she needs about 1 km and 25-35 s: let her gather speed, then ease the nose to about 7-8° (watch the pitch ladder) and she lifts off at ~67 kts; pull harder and she hops and stalls · climb at ~80 · she is heavy: plan turns early, she trims herself · land on the water at 70–80 kts, nose just above the horizon, a little power, hold it up as the hull settles and throttle back · she cannot land on the runway: there is no gear · the Pan Am Clippers flew Bermuda to New York from Darrell\'s Island in the 1930s',
    blurb: 'Boeing 314 flying boat · four radials · Bermuda–New York in the 1930s · very heavy, very graceful',
  },
};

export const AIRCRAFT_ORDER = ['jet', 'lightning', 'ultralight', 'ppg', 'goose', 'clipper'];

export function knots(ms) { return ms * KT; }
