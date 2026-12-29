// Cartoon ULTRALIGHT: a strut-braced high-wing two-stroke tractor, fabric covered. Modelled in Blender
// (tools/blender/ultralight.py -> js/models/ultralight.js); this file moves its parts and adds the lights and the cockpit pod.
//
// Body frame (three.js): +X right, +Y up, -Z forward. The origin sits 1.25 m above the ground when the aircraft is on
// its wheels; js/airframes.js describes the aerodynamics in the same coordinates (the centre of gravity is at
// (0, −0.12, −0.95)). Wing span 10 m, chord 1.6 m, leading edge at z = −1.55; the contact points live in airframes.js.

import * as THREE from 'three';
import { buildUltralightPod } from './cockpits.js';
import { buildModel } from './meshkit.js';
import ULTRALIGHT_MODEL from './models/ultralight.js';

export function createUltralight({ gaugeCanvas } = {}) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();     // exterior (most of it stays visible from the cockpit)
  const shellGroup = new THREE.Group();    // pod shell + pilot: hidden in the cockpit views
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);
  bodyGroup.add(shellGroup);

  const { nodes: N } = buildModel(ULTRALIGHT_MODEL);
  shellGroup.add(N.shell);
  bodyGroup.add(N.body);
  gearGroup.add(N.gear);
  const { prop, elevator, rudder } = N;
  const ailerons = [{ s: -1, pivot: N.aileronL }, { s: 1, pivot: N.aileronR }];

  // propeller blur disc
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.82, 32), discMat);
  disc.position.copy(prop.position);
  bodyGroup.add(disc);

  // lights
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff55 }));
  navR.position.set(4.98, 0.98, -0.78);
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
  navL.position.set(-4.98, 0.98, -0.78);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), beaconMat);
  beacon.position.set(0, 1.69, 4.55);
  bodyGroup.add(navR, navL, beacon);

  // ================================================================ cockpit (F1): the instrument pod with steam gauges (js/cockpits.js)
  const instPod = gaugeCanvas ? buildUltralightPod(cockpitGroup, { gaugeCanvas }) : null;
  const gaugeTexture = instPod ? instPod.gaugeTexture : null;

  let propAngle = 0;

  function update(s, dt = 0.016) {
    // propeller: blades at low rpm, a blur disc at power
    const rpm = s.crashed ? 0 : 0.15 + (s.throttle || 0);         // revs per frame-ish scale
    propAngle += dt * rpm * 95;
    prop.rotation.z = propAngle;
    const blur = Math.min(1, Math.max(0, ((s.throttle || 0) - 0.08) * 3));
    discMat.opacity = 0.32 * blur;
    prop.visible = blur < 0.95;
    // control surfaces follow the flight model's surface positions (stick + trim, after the actuators):
    // + elevator = trailing edge up, + aileron = right aileron up, + rudder = trailing edge right
    const surf = s.surf || { e: 0, a: 0, r: 0 };
    elevator.rotation.x = -surf.e * 0.4;
    rudder.rotation.y = surf.r * 0.45;
    for (const A of ailerons) A.pivot.rotation.x = -A.s * surf.a * 0.35;
    if (instPod) instPod.update(s, dt);
  }

  function applyView(view) {
    const inCockpit = view === 'cockpit' || view === 'hud';
    bodyGroup.visible = true;
    shellGroup.visible = !inCockpit;
    cockpitGroup.visible = view === 'cockpit';
    gearGroup.visible = true;
  }

  return {
    root, bodyGroup, cockpitGroup, gearGroup, beaconMat, gaugeTexture, paintGauges: instPod ? instPod.paintGauges : null,
    setGearT() {}, setThrottleGlow() {},
    update, applyView,
  };
}
