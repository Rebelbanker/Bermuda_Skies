// Dassault / Dornier Alpha Jet (cartoon style, real proportions). The exterior and landing gear are modelled in Blender
// (tools/blender/alphajet.py -> js/models/alphajet.js); this file hangs them on the flight model and builds the cockpit.
//
// Real aircraft (Alpha Jet E): length 11.75 m (13.2 m with the nose probe), span 9.11 m, height 4.19 m, wing area 17.5 m2.
//
// Model coordinates (airframes.js): +x right, +y up, -z forward, origin near the centre of gravity. Fuselage nose tip at
// z = -4.85, tail end at z = +6.85, wheels 1.6 m below the origin. The flight surfaces are separate hinged pieces.

import * as THREE from 'three';
import { buildModel } from './meshkit.js';
import { buildCabin, tilt } from './cabin.js';
import { kit } from './dialset.js';
import ALPHAJET_MODEL from './models/alphajet.js';
import COCKPIT_MODEL from './models/cockpit_jet.js';

// dials only the Alpha Jet has
const { simple, altimeter, vsi, wrap, txt, colors: C } = kit;
const PAINTERS = {
  ajasi: simple({ max: 600, major: 100, minor: 20, lab: 100, div: 100, title: 'KT x100', a0: -150, a1: 150, arcs: [[540, 600, C.RED]] }, (s) => s.speedKt),
  ajalt: altimeter(false), vsi: vsi(6000, 1000),
  ajgear: wrap({                                           // the undercarriage and flap picture: a little aeroplane with green arrows
    key: (s) => `${s.gear < 0.03 ? 0 : s.gear > 0.97 ? 2 : 1}|${Math.round((s.flap || 0) * 10)}|${!!s.airbrake}`,
    whole(c, w, h, s) {
      c.fillStyle = '#0d1115'; c.fillRect(-w / 2, -h / 2, w, h);
      c.fillStyle = C.WHITE; c.beginPath(); c.ellipse(-w * 0.02, -h * 0.20, w * 0.33, h * 0.10, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(w * 0.18, -h * 0.22); c.lineTo(w * 0.33, -h * 0.44); c.lineTo(w * 0.36, -h * 0.20); c.fill();
      const col = s.gear < 0.03 ? C.GREEN : s.gear > 0.97 ? '#2b323a' : C.RED;
      for (const x of [-0.24, 0.02, 0.16]) { c.fillStyle = col; c.beginPath(); c.moveTo((x - 0.05) * w, h * 0.06); c.lineTo((x + 0.05) * w, h * 0.06); c.lineTo(x * w, h * 0.36); c.fill(); }
      c.strokeStyle = C.YEL; c.lineWidth = h * 0.07; c.beginPath(); c.moveTo(w * 0.28, 0); c.lineTo(w * 0.42, (s.flap || 0) * h * 0.30); c.stroke();
    } }),
};

export function mat(color, metalness = 0.1, roughness = 0.5, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

export function barBetween(p1, p2, r, material) {
  const a = new THREE.Vector3(...p1);
  const b = new THREE.Vector3(...p2);
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 8);
  const m = new THREE.Mesh(g, material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return m;
}

export function createJet({ gaugeCanvas }) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  // ---- exterior and landing gear, from Blender
  const { nodes: N } = buildModel(ALPHAJET_MODEL);
  bodyGroup.add(N.body);
  gearGroup.add(N.gear);

  // ---- moving surfaces (hinge lines come from the model)
  const hinge = (node) => ({ setAngle: (a) => { node.quaternion.setFromAxisAngle(node.userData.axis, a); } });
  const surfaces = {
    ailL: hinge(N.aileronL), ailR: hinge(N.aileronR), flapL: hinge(N.flapL), flapR: hinge(N.flapR),
    elevL: hinge(N.elevatorL), elevR: hinge(N.elevatorR), rudder: hinge(N.rudder),
  };

  // ---- the glow inside the two jet pipes (the flames in fx.js start at the same place)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  const glows = [-1, 1].map((side) => {
    const g = new THREE.Mesh(new THREE.CircleGeometry(0.17, 18), glowMat);
    g.position.set(side * 0.60, -0.265, 4.24);
    bodyGroup.add(g);
    return g;
  });

  // ---- lights
  for (const side of [1, -1]) {
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: side > 0 ? 0x2aff55 : 0xff3333 }));
    nav.position.set(side * 4.63, -0.06, 2.1);
    bodyGroup.add(nav);
  }
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), beaconMat);
  beacon.position.set(0, 2.70, 6.0);
  bodyGroup.add(beacon);

  const gearUnits = [{ group: N.gearN, kind: 'nose', side: 0 }, { group: N.gearL, kind: 'main', side: -1 }, { group: N.gearR, kind: 'main', side: 1 }];

  // ---- cockpit interior: modelled in Blender from photographs (tools/blender/cockpits.py). The cockpit view hides bodyGroup, so
  // everything the pilot can see is in here. Front seat; aircraft.js camera.eye puts the camera on EYE. Node `frame` = canopy arch,
  // windscreen, sills and hood (F1 and F2); the rest = instruments, sight unit and controls (F1 only).
  const EYE = new THREE.Vector3(0, 0.86, -2.12);
  const cabin = buildCabin(COCKPIT_MODEL, { painters: PAINTERS });
  const panelGroup = new THREE.Group();
  panelGroup.add(cabin.nodes.panel, cabin.nodes.stick, cabin.nodes.throttle);
  cockpitGroup.add(cabin.nodes.frame, panelGroup);
  function setControls(s) {
    const f = s.surf || {};
    tilt(cabin.nodes.stick, (f.e || 0) * 0.16, -(f.a || 0) * 0.16);
    tilt(cabin.nodes.throttle, (0.5 - (s.throttle || 0)) * 0.55);
  }

  function setGearT(t) {
    // t: 0 = down, 1 = up. Mains swing inwards into the fuselage, the nose wheel folds aft.
    for (const u of gearUnits) {
      if (u.kind === 'nose') u.group.rotation.set(-t * 1.45, 0, 0);
      else u.group.rotation.set(0, 0, -u.side * t * 1.35);
      u.group.visible = t < 0.97;
    }
  }

  // control surfaces from the flight model's surface positions (−1..1): + elevator = trailing edge
  // up (nose up), + aileron = roll right (right aileron up), + rudder = trailing edge right
  const DEF = { e: 0.35, a: 0.3, r: 0.4, flap: 0.45 };
  function setSurfaces(surf) {
    if (!surf) return;
    const e = surf.e || 0, a = surf.a || 0, r = surf.r || 0, f = surf.flap || 0;
    surfaces.elevR.setAngle(-e * DEF.e); surfaces.elevL.setAngle(-e * DEF.e);
    surfaces.ailR.setAngle(-a * DEF.a); surfaces.ailL.setAngle(a * DEF.a);
    surfaces.flapR.setAngle(f * DEF.flap); surfaces.flapL.setAngle(f * DEF.flap);
    surfaces.rudder.setAngle(r * DEF.r);
  }

  function setThrottleGlow(throttle) {
    glowMat.color.setHSL(0.05 + throttle * 0.05, 1, 0.35 + throttle * 0.3);
    for (const g of glows) g.visible = throttle > 0.02;
  }

  return {
    root, bodyGroup, cockpitGroup, gearGroup, panelGroup, eye: EYE,
    setGearT, setThrottleGlow, setSurfaces, setControls,
    paintGauges: cabin.paint,
    beaconMat,
    gearTarget: 0,
  };
}
