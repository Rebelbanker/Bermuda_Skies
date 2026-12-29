// Procedural English Electric / BAC Lightning F.6 (cartoon style, traced proportions): exterior, landing gear, cockpit.
//
// Real aircraft: length 16.8 m, span 10.6 m, height 5.97 m, 60 deg cropped delta wing with a kinked leading edge,
// two Rolls-Royce Avons STACKED one above the other in the fuselage (so the fuselage is deep, not wide), a circular nose
// intake with a shock cone, a pilot who sits ABOVE the intake duct under a small canopy, a low, all-moving tailplane
// with 10 deg anhedral, a tall swept fin, a ventral fuel pack and a tricycle gear with very long main legs.
//
// The exterior and gear are built in Blender (tools/blender/lightning.py, traced from a three-view drawing) and
// exported to js/models/lightning.js. Model coordinates: +x right, +y up, -z forward; wheels 2.1 m below the origin.
// The tailplane (all-moving), ailerons, flaps and rudder are separate hinged pieces.
//
// The COCKPIT is built in Blender from photographs of the F.6 office (tools/blender/cockpits.py, js/models/cockpit_lightning.js):
// flat-topped windscreen arch, black coaming with the Light Fighter Sight on it, the strip speed display under the lip, height /
// climb / attitude / navigation below, the hooded AIRPASS radar scope on the right, blue-grey panels. js/cabin.js brings the
// instruments to life; the picture in the sight is drawn by js/hud.js.

import * as THREE from 'three';
import { buildModel } from './meshkit.js';
import { buildCabin, sightWindow, tilt } from './cabin.js';
import LIGHTNING_MODEL from './models/lightning.js';
import COCKPIT_MODEL from './models/cockpit_lightning.js';

const D2R = Math.PI / 180;

export function createLightning({ gaugeCanvas }) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  // ---- exterior and landing gear: modelled in Blender from a three-view drawing (tools/blender/lightning.py),
  // lip of the intake at z = -5.4, shock cone tip at z = -6.1, nozzles at z = +8.6
  const model = buildModel(LIGHTNING_MODEL);
  const N = model.nodes;
  bodyGroup.add(N.body);
  gearGroup.add(N.gear);

  // ---- moving surfaces (hinge lines come from the model); the tailplane moves as one piece
  const hinge = (node) => ({ setAngle: (a) => { node.quaternion.setFromAxisAngle(node.userData.axis, a); } });
  const surfaces = {
    ailL: hinge(N.aileronL), ailR: hinge(N.aileronR), flapL: hinge(N.flapL), flapR: hinge(N.flapR), rudder: hinge(N.rudder),
    stabL: { setAngle: (a) => { N.stabL.rotation.x = a; } }, stabR: { setAngle: (a) => { N.stabR.rotation.x = a; } },
  };

  const airbrakes = [hinge(N.airbrakeL), hinge(N.airbrakeR)];
  let airbrakeT = 0;                                      // 0 = shut, 1 = open

  // ---- exhaust glow in the two jet pipes (same positions as the flames in fx.js), lights
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  const glowDisc = new THREE.CircleGeometry(0.235, 18);
  const glows = [0.216, -0.577].map((y) => {
    const g = new THREE.Mesh(glowDisc, glowMat);
    g.position.set(0, y, 8.4); bodyGroup.add(g);
    return g;
  });
  for (const side of [1, -1]) {
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: side > 0 ? 0x2aff55 : 0xff3333 }));
    nav.position.set(side * 5.32, -0.4, 5.55); bodyGroup.add(nav);
  }
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), beaconMat);
  beacon.position.set(0, 3.37, 7.9);
  bodyGroup.add(beacon);

  const gearUnits = [{ group: N.gearN, kind: 'nose', side: 0 }, { group: N.gearL, kind: 'main', side: -1 }, { group: N.gearR, kind: 'main', side: 1 }];

  // ---- cockpit interior: modelled in Blender from photographs of the F.6 (tools/blender/cockpits.py). The cockpit view hides
  // bodyGroup, so everything the pilot can see is in here. Node `frame` = windscreen, sills and coaming (F1 and F2);
  // the rest = instruments, gunsight and controls (F1 only).
  const EYE = new THREE.Vector3(0, 1.42, -2.45);
  const cabin = buildCabin(COCKPIT_MODEL, {});
  const panelGroup = new THREE.Group();
  panelGroup.add(cabin.nodes.panel, cabin.nodes.stick, cabin.nodes.throttle, cabin.nodes.gearLever);
  cockpitGroup.add(cabin.nodes.frame, panelGroup);
  const sight = sightWindow(cabin.glass, EYE);              // the reflector glass as the pilot sees it, for js/hud.js

  // the stick, throttles and undercarriage lever follow the controls
  function setControls(s) {
    const f = s.surf || {};
    tilt(cabin.nodes.stick, (f.e || 0) * 0.16, -(f.a || 0) * 0.16);
    tilt(cabin.nodes.throttle, (0.5 - (s.throttle || 0)) * 0.55);
    tilt(cabin.nodes.gearLever, s.gearDown ? 0.35 : -0.35);
  }

  function setGearT(t) {
    // t: 0 = down, 1 = up. Mains swing outwards to lie flat in the wing, the nose wheel folds aft.
    for (const u of gearUnits) {
      if (u.kind === 'nose') u.group.rotation.set(-t * 1.45, 0, 0);
      else u.group.rotation.set(0, 0, u.side * t * 1.52);
      u.group.visible = t < 0.97;
    }
  }

  // control surfaces from the flight model's surface positions (-1..1): + elevator = trailing edge up (nose up),
  // + aileron = roll right, + rudder = trailing edge right. Visual only: the flight model has its own gains.
  // Travel is the real aircraft's, from the BAC "Lightning Airframe (B)" course notes, section 8, "Control surface ranges
  // of movement, Mk. 3 - 6": ailerons 19 deg each way, rudder 21.5 deg each way, flaps 50 deg, all-moving tailplane from
  // +3 deg 15' (stick forward) through -8 deg 56' (rigging position, taken as stick central) to -22 deg 22' (stick back).
  const DEF = { a: 19 * D2R, r: 21.5 * D2R, flap: 50 * D2R };
  const STAB = { fwd: 3.25 * D2R, mid: -8.93 * D2R, aft: -22.37 * D2R };      // incidence: + = leading edge up
  function setSurfaces(surf) {
    if (!surf) return;
    const e = surf.e || 0, a = surf.a || 0, r = surf.r || 0, f = surf.flap || 0;
    const inc = STAB.mid + (e > 0 ? e * (STAB.aft - STAB.mid) : -e * (STAB.fwd - STAB.mid));
    surfaces.stabR.setAngle(inc); surfaces.stabL.setAngle(inc);
    surfaces.ailR.setAngle(-a * DEF.a); surfaces.ailL.setAngle(a * DEF.a);
    surfaces.flapR.setAngle(f * DEF.flap); surfaces.flapL.setAngle(f * DEF.flap);
    surfaces.rudder.setAngle(r * DEF.r);
  }

  // the two airbrake doors: 50 deg (same table), just under a second to open or shut. The flight model's drag is separate.
  function setAirbrake(out, dt) {
    const step = Math.max(0, dt) / 0.9;
    airbrakeT = out ? Math.min(1, airbrakeT + step) : Math.max(0, airbrakeT - step);
    const a = 50 * D2R * airbrakeT * airbrakeT * (3 - 2 * airbrakeT);
    for (const d of airbrakes) d.setAngle(a);
  }

  function setThrottleGlow(throttle) {
    glowMat.color.setHSL(0.05 + throttle * 0.05, 1, 0.35 + throttle * 0.3);
    for (const g of glows) g.visible = throttle > 0.02;
  }

  return {
    root, bodyGroup, cockpitGroup, gearGroup, panelGroup, eye: EYE,
    setGearT, setThrottleGlow, setSurfaces, setAirbrake, setControls,
    paintGauges: cabin.paint, sight,
    beaconMat,
    gearTarget: 0,
  };
}
