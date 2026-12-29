// Procedural cartoon SEAPLANES: the Grumman Goose (twin-radial amphibian) and the Boeing 314-style "Clipper" flying boat.
// Both are built in the airframe's own model frame (js/airframes.js): origin on the hull keel at the main step,
// +X right, +Y up, −Z forward. The hull parts below world y = 0 are not drawn (look.js `waterClip`), so the boats
// sit IN the sea with a clean waterline.
//
// Visual interface (see js/aircraft.js): root, bodyGroup, cockpitGroup, gearGroup, beaconMat, gaugeTexture, paintGauges: deck.paintGauges,
// setGearT(t), setThrottleGlow(), update(s, dt), applyView(view).

import * as THREE from 'three';
import { buildGooseDeck, buildClipperDeck } from './cockpits.js';
import { buildModel } from './meshkit.js';
import CLIPPER_MODEL from './models/clipper.js';
import GOOSE_MODEL from './models/goose.js';

// ===============================================================================================================
// GRUMMAN GOOSE
// ===============================================================================================================
export function createGoose({ gaugeCanvas } = {}) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const shellGroup = new THREE.Group();     // the hull skin: hidden from the cockpit seat
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);
  bodyGroup.add(shellGroup);

  // the airframe itself is modelled in Blender: tools/blender/goose.py -> js/models/goose.js
  const { nodes } = buildModel(GOOSE_MODEL);
  shellGroup.add(nodes.shell);
  bodyGroup.add(nodes.body);
  gearGroup.add(nodes.gear);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const props = [0, 1].map((i) => {
    const prop = nodes[`prop${i}`];
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.32, 36), discMat);
    disc.position.copy(prop.position);
    nodes.body.add(disc);
    return { prop, disc };
  });
  const flaps = [{ pivot: nodes.flapL }, { pivot: nodes.flapR }];
  const ailerons = [{ s: -1, pivot: nodes.aileronL }, { s: 1, pivot: nodes.aileronR }];
  const elevators = [nodes.elevatorL, nodes.elevatorR];
  const rudder = nodes.rudder;

  // ---- lights ----
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff55 }));
  navR.position.set(7.55, 2.96, -2.3);
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
  navL.position.set(-7.55, 2.96, -2.3);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), beaconMat);
  beacon.position.set(0, 4.58, 5.55);
  bodyGroup.add(navR, navL, beacon);

  // ---- retractable landing gear: main wheels fold up into the hull sides, tail wheel into the stern ----
  const legs = [{ g: nodes.gearL, sd: -1 }, { g: nodes.gearR, sd: 1 }];
  const tailLeg = nodes.tailwheel;

  // ---- cockpit (eye at z −4.1, y 2.1): see js/cockpits.js ----
  const deck = buildGooseDeck(cockpitGroup, { gaugeCanvas });
  const gaugeTexture = deck.gaugeTexture;

  let propAngle = 0;
  function update(s, dt = 0.016) {
    const thr = s.throttle || 0;
    const rpm = s.crashed ? 0 : 0.15 + thr;
    propAngle += dt * rpm * 80;
    const blur = Math.min(1, Math.max(0, (thr - 0.08) * 3));
    for (const [i, e] of props.entries()) {
      e.prop.rotation.z = propAngle * (i ? 1.04 : 1);
      e.disc.material.opacity = 0.3 * blur;
      e.prop.visible = blur < 0.95;
    }
    const surf = s.surf || { e: 0, a: 0, r: 0 };
    for (const p of elevators) p.rotation.x = -surf.e * 0.4;
    rudder.rotation.y = surf.r * 0.45;
    for (const A of ailerons) A.pivot.rotation.x = -A.s * surf.a * 0.35 + 0.0;
    const fl = (s.flapExt || 0) * 0.55;
    for (const F of flaps) F.pivot.rotation.x = fl;
    deck.update(s, dt);
  }
  function setGearT(t) {                // 0 = down, 1 = up
    deck.setGear(t);
    for (const { g, sd } of legs) {
      g.rotation.z = -sd * t * 1.85;
      g.visible = t < 0.97;
    }
    tailLeg.scale.y = Math.max(0.001, 1 - t);
    tailLeg.visible = t < 0.97;
  }
  function applyView(view) {
    const inCockpit = view === 'cockpit' || view === 'hud';
    bodyGroup.visible = true;
    shellGroup.visible = !inCockpit;
    cockpitGroup.visible = view === 'cockpit';
    deck.setVisible(view === 'cockpit');
    gearGroup.visible = true;
  }
  setGearT(1);
  return {
    root, bodyGroup, cockpitGroup, gearGroup, beaconMat, gaugeTexture, paintGauges: deck.paintGauges,
    setGearT, setThrottleGlow() {}, update, applyView,
  };
}

// ===============================================================================================================
// BOEING 314 "CLIPPER" flying boat
// ===============================================================================================================
export function createClipper({ gaugeCanvas } = {}) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const shellGroup = new THREE.Group();
  const gearGroup = new THREE.Group();      // (no wheels; kept empty for the common interface)
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);
  bodyGroup.add(shellGroup);

  // the airframe itself is modelled in Blender: tools/blender/clipper.py -> js/models/clipper.js
  const { nodes } = buildModel(CLIPPER_MODEL);
  shellGroup.add(nodes.shell);
  bodyGroup.add(nodes.body);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const props = [0, 1, 2, 3].map((i) => {
    const prop = nodes[`prop${i}`];
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2.1, 36), discMat);
    disc.position.copy(prop.position);
    nodes.body.add(disc);
    return { prop, disc };
  });
  const flaps = [{ pivot: nodes.flapL }, { pivot: nodes.flapR }];
  const ailerons = [{ s: -1, pivot: nodes.aileronL }, { s: 1, pivot: nodes.aileronR }];
  const elevators = [nodes.elevatorL, nodes.elevatorR];
  const rudders = [nodes.rudderL, nodes.rudderR];

  // ---- lights ----
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff55 }));
  navR.position.set(23.25, 6.45, -2.4);
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
  navL.position.set(-23.25, 6.45, -2.4);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), beaconMat);
  beacon.position.set(0, 9.12, 15.3);
  bodyGroup.add(navR, navL, beacon);

  // ---- cockpit: the flight deck (eye at z −10.4, y 5.9): see js/cockpits.js ----
  const deck = buildClipperDeck(cockpitGroup, { gaugeCanvas });
  const gaugeTexture = deck.gaugeTexture;

  let propAngle = 0;
  function update(s, dt = 0.016) {
    const thr = s.throttle || 0;
    const rpm = s.crashed ? 0 : 0.12 + thr * 0.9;
    propAngle += dt * rpm * 60;
    const blur = Math.min(1, Math.max(0, (thr - 0.08) * 3));
    for (const [i, e] of props.entries()) {
      e.prop.rotation.z = propAngle * (1 + i * 0.03);
      e.disc.material.opacity = 0.28 * blur;
      e.prop.visible = blur < 0.95;
    }
    const surf = s.surf || { e: 0, a: 0, r: 0 };
    for (const p of elevators) p.rotation.x = -surf.e * 0.4;
    for (const p of rudders) p.rotation.y = surf.r * 0.45;
    for (const A of ailerons) A.pivot.rotation.x = -A.s * surf.a * 0.3;
    const fl = (s.flapExt || 0) * 0.5;
    for (const F of flaps) F.pivot.rotation.x = fl;
    deck.update(s, dt);
  }
  function applyView(view) {
    const inCockpit = view === 'cockpit' || view === 'hud';
    bodyGroup.visible = true;
    shellGroup.visible = !inCockpit;
    cockpitGroup.visible = view === 'cockpit';
    deck.setVisible(view === 'cockpit');
    gearGroup.visible = true;
  }
  return {
    root, bodyGroup, cockpitGroup, gearGroup, beaconMat, gaugeTexture, paintGauges: deck.paintGauges,
    setGearT() {}, setThrottleGlow() {}, update, applyView,
  };
}
