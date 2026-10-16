// Procedural jet: exterior body, landing gear, cockpit interior. All from primitives.

import * as THREE from 'three';

function mat(color, metalness = 0.5, roughness = 0.5, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

function barBetween(p1, p2, r, material) {
  const a = new THREE.Vector3(...p1);
  const b = new THREE.Vector3(...p2);
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 8);
  const m = new THREE.Mesh(g, material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  return m;
}

function sweptWing(points, thickness, color, doubleSide = true) {
  // points: [xSpan, yChord] in shape space; after +90 deg X rotation:
  // span -> world X, chord -> world +Z (aft), thickness -> world Y.
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false });
  g.translate(0, 0, -thickness / 2);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Mesh(g, mat(color, 0.5, 0.5, { side: doubleSide ? THREE.DoubleSide : THREE.FrontSide }));
  return m;
}

export function createJet({ gaugeCanvas }) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  const fuselageMat = mat(0xb9bec7, 0.55, 0.42);
  const wingMat = mat(0x8d939c, 0.5, 0.5);
  const darkMat = mat(0x2f333a, 0.7, 0.4);
  const bellyMat = mat(0xcfd4da, 0.4, 0.55);

  // ---- fuselage
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.52, 2.5, 18), fuselageMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -6.25);
  bodyGroup.add(nose);

  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.56, 10.8, 18), fuselageMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 0, 0.2);
  bodyGroup.add(tube);

  const tailTaper = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.44, 2.0, 18), fuselageMat);
  tailTaper.rotation.x = Math.PI / 2;
  tailTaper.position.set(0, 0.05, 6.6);
  bodyGroup.add(tailTaper);

  const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 5.5, 6, 12), bellyMat);
  belly.rotation.x = Math.PI / 2;
  belly.position.set(0, -0.32, -0.4);
  belly.scale.set(0.85, 1, 0.55);
  bodyGroup.add(belly);

  // canopy
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 20, 14),
    new THREE.MeshStandardMaterial({
      color: 0x8fd0ff, metalness: 0.1, roughness: 0.12,
      transparent: true, opacity: 0.45,
    })
  );
  canopy.scale.set(1.05, 0.8, 1.9);
  canopy.position.set(0, 0.42, -2.7);
  bodyGroup.add(canopy);

  // intakes
  for (const s of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.7), darkMat);
    intake.position.set(s * 0.6, -0.18, -3.7);
    bodyGroup.add(intake);
  }

  // wings (swept, low mid)
  const wingPts = [[0.42, 0], [5.45, 1.9], [5.45, 3.0], [0.42, 2.35]];
  const wingR = sweptWing(wingPts, 0.16, 0x8d939c);
  wingR.position.set(0, 0.12, -0.7);
  bodyGroup.add(wingR);
  const wingL = sweptWing(wingPts, 0.16, 0x8d939c);
  wingL.scale.x = -1;
  wingL.position.set(0, 0.12, -0.7);
  bodyGroup.add(wingL);

  // wingtip fuel tanks
  for (const s of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.1, 4, 10), wingMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(s * 5.5, 0.12, 2.7);
    bodyGroup.add(tank);
  }

  // horizontal stabilizers
  const stabPts = [[0.35, 0], [2.7, 1.05], [2.7, 1.95], [0.35, 1.45]];
  const stabR = sweptWing(stabPts, 0.12, 0x878d96);
  stabR.position.set(0, 0.12, 4.55);
  bodyGroup.add(stabR);
  const stabL = sweptWing(stabPts, 0.12, 0x878d96);
  stabL.scale.x = -1;
  stabL.position.set(0, 0.12, 4.55);
  bodyGroup.add(stabL);

  // vertical fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.55, 2.25);
  finShape.lineTo(2.15, 2.25);
  finShape.lineTo(2.65, 0);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: false });
  finGeo.translate(0, 0, -0.06);
  finGeo.rotateY(-Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, mat(0x9aa0a9, 0.5, 0.5, { side: THREE.DoubleSide }));
  fin.position.set(0, 0.28, 4.75);
  bodyGroup.add(fin);

  // nozzle + glow
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.6, 16), darkMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.set(0, 0.05, 7.7);
  bodyGroup.add(nozzle);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), glowMat);
  glow.position.set(0, 0.05, 8.02);
  bodyGroup.add(glow);

  // nav lights
  const navMats = {};
  const mkLight = (c, name) => {
    const m = new THREE.MeshBasicMaterial({ color: c });
    navMats[name] = m;
    return m;
  };
  const lightR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mkLight(0x2aff55, 'right'));
  lightR.position.set(5.5, 0.12, 3.45);
  bodyGroup.add(lightR);
  const lightL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mkLight(0xff3333, 'left'));
  lightL.position.set(-5.5, 0.12, 3.45);
  bodyGroup.add(lightL);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), beaconMat);
  beacon.position.set(0, 2.6, 6.4);
  bodyGroup.add(beacon);

  // ---- landing gear
  const tireMat = mat(0x1d1f22, 0.2, 0.9);
  const strutMat = mat(0x7d838c, 0.8, 0.3);
  const hubMat = mat(0xb9bec7, 0.8, 0.3);
  const gearUnits = [];

  function makeGear(x, z, wheelR, strutLen) {
    const g = new THREE.Group();
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, strutLen, 8), strutMat);
    strut.position.y = -strutLen / 2;
    g.add(strut);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.24, 14), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.y = -strutLen;
    g.add(wheel);
    for (const s of [-1, 1]) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.45, wheelR * 0.45, 0.25, 10), hubMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(s * 0.125, -strutLen, 0);
      g.add(hub);
    }
    g.position.set(x, -0.55, z);
    gearGroup.add(g);
    gearUnits.push({ group: g, baseY: -0.55 });
  }
  makeGear(0, -4.1, 0.34, 0.72);   // nose
  makeGear(-0.95, 0.95, 0.46, 0.85); // mains
  makeGear(0.95, 0.95, 0.46, 0.85);

  // ---- cockpit interior (visible in cockpit view)
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.8 });
  const dashBack = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.72, 0.14), dashMat);
  dashBack.position.set(0, 0.42, -1.22);
  dashBack.rotation.x = -0.3;
  cockpitGroup.add(dashBack);

  const gaugeTex = new THREE.CanvasTexture(gaugeCanvas);
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const dash = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 0.56),
    new THREE.MeshBasicMaterial({ map: gaugeTex, toneMapped: false })
  );
  dash.position.set(0, 0.45, -1.14);
  dash.rotation.x = -0.3;
  cockpitGroup.add(dash);

  // side sticks
  for (const s of [-1, 1]) {
    const stick = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.07), dashMat);
    stick.position.set(s * 0.68, 0.5, -0.85);
    stick.rotation.x = -0.4;
    cockpitGroup.add(stick);
  }

  // windshield frame
  const frameMat = mat(0x2a2e35, 0.6, 0.4);
  // windscreen bow sits high (~32° above the eye line) so it frames the HUD
  // instead of cutting through the pitch ladder
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.08, 0.08), frameMat);
  topBar.position.set(0, 1.80, -1.55);
  cockpitGroup.add(topBar);
  for (const s of [-1, 1]) {
    const pillar = barBetween([s * 0.74, 0.52, -1.05], [s * 0.98, 1.80, -1.58], 0.045, frameMat);
    cockpitGroup.add(pillar);
    const side = barBetween([s * 0.98, 1.80, -1.58], [s * 0.55, 1.95, 0.9], 0.04, frameMat);
    cockpitGroup.add(side);
  }
  const roofEdge = barBetween([-0.55, 1.95, 0.9], [0.55, 1.95, 0.9], 0.04, frameMat);
  cockpitGroup.add(roofEdge);

  function setGearT(t) {
    // t: 0 = down, 1 = up
    for (const u of gearUnits) {
      u.group.position.y = u.baseY + t * 1.05;
      u.group.rotation.x = t * 0.5;
      u.group.visible = t < 0.97;
    }
  }

  function setThrottleGlow(throttle) {
    glowMat.color.setHSL(0.05 + throttle * 0.05, 1, 0.35 + throttle * 0.3);
    glow.visible = throttle > 0.02;
  }

  return {
    root, bodyGroup, cockpitGroup, gearGroup,
    setGearT, setThrottleGlow,
    beaconMat,
    gearTarget: 0,
  };
}
