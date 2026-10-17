// Procedural cartoon ULTRALIGHT: high strut-braced wing, bubble pod, tractor prop, tail boom,
// fixed tricycle gear, plus a small instrument panel for the cockpit view. All primitives.
//
// Body frame (three.js): +X right, +Y up, -Z forward. The origin sits 1.25 m above the ground when
// the aircraft is on its wheels; js/airframes.js describes the aerodynamics in the same coordinates
// (the centre of gravity is at (0, −0.12, −0.95)).

import * as THREE from 'three';

function mat(color, metalness = 0.15, roughness = 0.6, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

// unit-height cylinder stretched between two points (used for struts, tubes, wires)
function bar(p1, p2, r, material, seg = 8) {
  const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2);
  const d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

// Wing panel: an extruded cambered airfoil (flat-bottomed, Clark-Y-ish), span along X.
function wingPanel(span, chord, thick, material) {
  const s = new THREE.Shape();
  const N = 14;
  // shape space: x = -u * chord (so after rotateY(+90°) the trailing edge points aft), y = thickness
  const yt = (u) => thick * 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4);
  s.moveTo(0, 0);
  for (let i = 1; i <= N; i++) { const u = i / N; s.lineTo(-u * chord, yt(u) * chord + 0.02 * chord * u * (1 - u) * 4); }
  for (let i = N - 1; i >= 1; i--) { const u = i / N; s.lineTo(-u * chord, -0.012 * chord * Math.sin(Math.PI * u)); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false, curveSegments: 4 });
  g.rotateY(Math.PI / 2);          // extrusion -> +X (span), shape -x (chord) -> +Z (aft)
  g.translate(-span / 2, 0, 0);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

export function createUltralight({ gaugeCanvas } = {}) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();     // exterior (most of it stays visible from the cockpit)
  const shellGroup = new THREE.Group();    // pod shell + pilot: hidden in the cockpit views
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);
  bodyGroup.add(shellGroup);

  const yellow = mat(0xffc93c, 0.05, 0.55, { emissive: 0x3a2800 });   // doped fabric: a little glow-through in shade
  const white = mat(0xf4f1ea, 0.05, 0.5);
  const red = mat(0xe0453a, 0.05, 0.5);
  const tube = mat(0xc9ced6, 0.75, 0.3);
  const dark = mat(0x2b2f36, 0.4, 0.6);
  const tire = mat(0x1b1d20, 0.1, 0.9);

  const ailerons = [];
  // ---- wing (span 10 m, chord 1.6 m), high on the cabane, leading edge at z = -1.55 ----
  const WING_Y = 0.85, WING_LE = -1.55, CHORD = 1.6, SPAN = 10;
  const wing = wingPanel(SPAN, CHORD, 0.13, yellow);
  wing.position.set(0, WING_Y, WING_LE);
  bodyGroup.add(wing);
  // red leading-edge stripe + white tips (cartoon trim)
  const le = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, SPAN - 0.1, 10), red);
  le.rotation.z = Math.PI / 2;
  le.position.set(0, WING_Y + 0.06, WING_LE + 0.07);
  bodyGroup.add(le);
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, CHORD), white);
    tip.position.set(s * SPAN / 2, WING_Y + 0.05, WING_LE + CHORD / 2);
    bodyGroup.add(tip);
    // aileron: hinged at 74 % chord on the outer wing, moves with the stick
    const ailPivot = new THREE.Group();
    ailPivot.position.set(s * 3.4, WING_Y + 0.02, WING_LE + CHORD - 0.42);
    const ail = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.03, 0.42), white);
    ail.position.z = 0.21;
    ailPivot.add(ail);
    bodyGroup.add(ailPivot);
    ailerons.push({ s, pivot: ailPivot });
  }

  // ---- pod (seat shell) + bubble windscreen ----
  const pod = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), white);
  pod.scale.set(0.55, 0.62, 1.3);
  pod.position.set(0, -0.32, -0.95);
  shellGroup.add(pod);
  const podStripe = new THREE.Mesh(new THREE.SphereGeometry(1.01, 24, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.12), red);
  podStripe.scale.copy(pod.scale);
  podStripe.position.copy(pod.position);
  shellGroup.add(podStripe);
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0x9fd8ff, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
  );
  bubble.scale.set(0.5, 0.62, 0.95);
  bubble.position.set(0, -0.05, -1.05);
  shellGroup.add(bubble);

  // pilot (head + shoulders, visible through the bubble)
  const skin = mat(0xe8b48c, 0, 0.8);
  const helmet = mat(0x2f6fd6, 0.2, 0.35);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.3, 4, 10), mat(0x3a6b4a, 0, 0.8));
  torso.position.set(0, 0.0, -0.62);
  shellGroup.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), skin);
  head.position.set(0, 0.38, -0.66);
  shellGroup.add(head);
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet);
  helm.position.copy(head.position);
  shellGroup.add(helm);

  // ---- engine cowl + tractor propeller ----
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.55, 14), red);
  cowl.rotation.x = Math.PI / 2;
  cowl.position.set(0, -0.12, -2.35);
  bodyGroup.add(cowl);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 12), white);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.set(0, -0.12, -2.78);
  bodyGroup.add(spinner);
  const prop = new THREE.Group();
  prop.position.set(0, -0.12, -2.66);
  const bladeMat = mat(0x6b4a2b, 0.1, 0.6);
  for (const s of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.78, 0.035), bladeMat);
    blade.position.y = s * 0.4;
    blade.rotation.y = s * 0.25;
    prop.add(blade);
  }
  bodyGroup.add(prop);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.8, 28), discMat);
  disc.position.copy(prop.position);
  bodyGroup.add(disc);

  // ---- struts: cabane (pod -> wing) and V lift struts (pod -> wing at 2.6 m span) ----
  for (const s of [-1, 1]) {
    // cabane struts sit wide, so from the seat they frame the view like A-pillars
    bodyGroup.add(bar([s * 0.42, -0.02, -1.55], [s * 0.5, WING_Y, WING_LE + 0.12], 0.025, tube));
    bodyGroup.add(bar([s * 0.42, 0.02, -0.3], [s * 0.5, WING_Y, WING_LE + 1.15], 0.025, tube));
    bodyGroup.add(bar([s * 0.42, -0.55, -0.95], [s * 2.7, WING_Y - 0.01, WING_LE + 0.25], 0.035, tube));
    bodyGroup.add(bar([s * 0.42, -0.55, -0.95], [s * 2.7, WING_Y - 0.01, WING_LE + 1.2], 0.035, tube));
  }

  // ---- tail boom + tail surfaces ----
  bodyGroup.add(bar([0, 0.05, 0.25], [0, 0.55, 4.6], 0.075, tube, 10));
  bodyGroup.add(bar([0, WING_Y - 0.02, WING_LE + CHORD], [0, 0.52, 4.2], 0.02, tube));   // top wire
  const stab = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.05, 0.55), yellow);
  stab.position.set(0, 0.55, 4.35);
  bodyGroup.add(stab);
  const elevator = new THREE.Group();
  elevator.position.set(0, 0.55, 4.62);
  const elevMesh = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.04, 0.4), red);
  elevMesh.position.z = 0.2;
  elevator.add(elevMesh);
  bodyGroup.add(elevator);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0); finShape.lineTo(0.75, 0); finShape.lineTo(0.62, 1.05); finShape.lineTo(0.25, 1.05);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.05, bevelEnabled: false });
  finGeo.translate(0, 0, -0.025);
  finGeo.rotateY(-Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, yellow);
  fin.position.set(0, 0.56, 3.95);
  bodyGroup.add(fin);
  const rudder = new THREE.Group();
  rudder.position.set(0, 0.56, 4.7);
  const rudMesh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 0.42), red);
  rudMesh.position.set(0, 0.52, 0.21);
  rudder.add(rudMesh);
  bodyGroup.add(rudder);

  // ---- lights ----
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff55 }));
  navR.position.set(SPAN / 2 + 0.04, WING_Y + 0.05, WING_LE + 0.3);
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
  navL.position.set(-SPAN / 2 - 0.04, WING_Y + 0.05, WING_LE + 0.3);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), beaconMat);
  beacon.position.set(0, 1.65, 4.4);
  bodyGroup.add(navR, navL, beacon);

  // ---- fixed tricycle gear (wheel bottoms at y = -1.25) ----
  function wheel(x, z, r, legTop) {
    const g = new THREE.Group();
    const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.12, 16), tire);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, -1.25 + r, z);
    g.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.13, 10), white);
    hub.rotation.z = Math.PI / 2;
    hub.position.copy(w.position);
    g.add(hub);
    g.add(bar(legTop, [x, -1.25 + r, z], 0.03, tube));
    gearGroup.add(g);
  }
  wheel(0, -1.95, 0.18, [0, -0.4, -2.05]);
  wheel(-0.9, -0.55, 0.22, [-0.3, -0.6, -0.75]);
  wheel(0.9, -0.55, 0.22, [0.3, -0.6, -0.75]);
  gearGroup.add(bar([-0.9, -1.03, -0.55], [0.9, -1.03, -0.55], 0.025, tube));

  // ---- cockpit (F1): small instrument panel with the gauge canvas, seen over the nose ----
  // (eye at y 0.36, z -0.62; the panel sits ~22° below the sight line, under the HUD glass)
  let gaugeTexture = null;
  if (gaugeCanvas) {
    gaugeTexture = new THREE.CanvasTexture(gaugeCanvas);
    gaugeTexture.colorSpace = THREE.SRGBColorSpace;
    const tilt = -0.42;
    const panelBack = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.27, 0.04), mat(0x24282f, 0.2, 0.8));
    panelBack.position.set(0, 0.13, -1.14);
    panelBack.rotation.x = tilt;
    cockpitGroup.add(panelBack);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.236),
      new THREE.MeshBasicMaterial({ map: gaugeTexture, toneMapped: false }));
    panel.position.set(0, 0.14, -1.115);
    panel.rotation.x = tilt;
    cockpitGroup.add(panel);
    // glare shield lip + the pod's white sills either side
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.025, 0.12), white);
    lip.position.set(0, 0.26, -1.2);
    cockpitGroup.add(lip);
    for (const s of [-1, 1]) {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 1.1), white);
      sill.position.set(s * 0.5, 0.02, -1.0);
      cockpitGroup.add(sill);
    }
  }

  let propAngle = 0;

  function update(s, dt) {
    // propeller: blades at low rpm, a blur disc at power
    const rpm = s.crashed ? 0 : 0.15 + s.throttle;                // revs per frame-ish scale
    propAngle += dt * rpm * 95;
    prop.rotation.z = propAngle;
    const blur = Math.min(1, Math.max(0, (s.throttle - 0.08) * 3));
    discMat.opacity = 0.32 * blur;
    prop.visible = blur < 0.95;
    // control surfaces follow the flight model's surface positions (stick + trim, after the actuators):
    // + elevator = trailing edge up, + aileron = right aileron up, + rudder = trailing edge right
    const surf = s.surf || { e: 0, a: 0, r: 0 };
    elevator.rotation.x = -surf.e * 0.4;
    rudder.rotation.y = surf.r * 0.45;
    for (const A of ailerons) A.pivot.rotation.x = -A.s * surf.a * 0.35;
  }

  function applyView(view) {
    const inCockpit = view === 'cockpit' || view === 'hud';
    bodyGroup.visible = true;
    shellGroup.visible = !inCockpit;
    cockpitGroup.visible = view === 'cockpit';
    gearGroup.visible = true;
  }

  return {
    root, bodyGroup, cockpitGroup, gearGroup, beaconMat, gaugeTexture,
    setGearT() {}, setThrottleGlow() {},
    update, applyView,
  };
}
