// Procedural Dassault / Dornier Alpha Jet (cartoon style, real proportions): exterior body, landing gear, cockpit interior.
//
// Real aircraft (Alpha Jet E): length 11.75 m (13.2 m with the nose probe), span 9.11 m, height 4.19 m, wing area 17.5 m2.
// Shoulder-mounted swept wing with slight anhedral, twin Larzac turbofans with fixed rectangular side intakes under the
// wing root, tandem two-seat cockpit under one long canopy (rear seat raised), low-set swept tailplane, tall swept fin,
// two jet pipes side by side at the tail, tricycle gear with a 3.4 m track.
//
// Model coordinates (airframes.js): +x right, +y up, -z forward, origin near the centre of gravity. Fuselage nose tip at
// z = -4.85, tail end at z = +6.85, wheels 1.6 m below the origin. Everything is built from lofted sections, so it has
// smooth cross-sections and real wing / tail profiles; the flight surfaces are separate hinged pieces.

import * as THREE from 'three';
import { loftRings, sampleStations, fAtZ, ringAt, loftBody, ringPointsAt, nacaHalf } from './loft.js';
import { displayReferred } from './post.js';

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

// ------------------------------------------------------------------------------------------------ wing-like surfaces

// A piece of a swept, tapered, symmetric-section surface in its own frame: x = span (outward), y = thickness (up),
// z = chord (aft). plan = { zle0, zle1, c0, c1, t0, t1, x0, x1 } (linear between the root x0 and the tip x1).
// The piece covers span xa..xb and chord fractions u0..u1; it is a closed solid.
export function surfacePatch(plan, xa, xb, u0 = 0, u1 = 1, nU = 9, nS = 2) {
  const at = (x) => {
    const k = (x - plan.x0) / (plan.x1 - plan.x0);
    return { zle: plan.zle0 + (plan.zle1 - plan.zle0) * k, c: plan.c0 + (plan.c1 - plan.c0) * k, t: plan.t0 + (plan.t1 - plan.t0) * k };
  };
  const us = [];
  for (let j = 0; j <= nU; j++) us.push(u0 + (u1 - u0) * 0.5 * (1 - Math.cos(Math.PI * j / nU)));
  const rings = [];
  for (let i = 0; i <= nS; i++) {
    const x = xa + (xb - xa) * i / nS, { zle, c, t } = at(x);
    const ring = [];
    for (const u of us) ring.push(new THREE.Vector3(x, nacaHalf(u, t) * c, zle + u * c));              // upper surface, LE -> TE
    for (let j = us.length - 1; j >= (u0 === 0 ? 1 : 0); j--) ring.push(new THREE.Vector3(x, -nacaHalf(us[j], t) * c, zle + us[j] * c));   // lower surface, TE -> LE
    rings.push(ring);
  }
  return { geometry: loftRings(rings, { capStart: true, capEnd: true }), at };
}

// Hinged control surface: the patch u in [uh, 1] over xa..xb, rotating about the hinge line (u = uh at xa and xb).
export function hingedPatch(plan, xa, xb, uh, material) {
  const a = (x) => { const k = (x - plan.x0) / (plan.x1 - plan.x0); return { zle: plan.zle0 + (plan.zle1 - plan.zle0) * k, c: plan.c0 + (plan.c1 - plan.c0) * k }; };
  const pa = a(xa), pb = a(xb);
  const ha = new THREE.Vector3(xa, 0, pa.zle + uh * pa.c), hb = new THREE.Vector3(xb, 0, pb.zle + uh * pb.c);
  const { geometry } = surfacePatch(plan, xa, xb, uh, 1, 4, 2);
  geometry.translate(-ha.x, 0, -ha.z);
  const pivot = new THREE.Group();
  pivot.position.copy(ha);
  pivot.add(new THREE.Mesh(geometry, material));
  const axis = hb.clone().sub(ha).normalize();
  return { pivot, setAngle(rad) { pivot.quaternion.setFromAxisAngle(axis, rad); } };
}
export function fixedPatch(plan, xa, xb, u0, u1, material) {
  return new THREE.Mesh(surfacePatch(plan, xa, xb, u0, u1, 10, 3).geometry, material);
}

export function createJet({ gaugeCanvas }) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  const WHITE = 0xf3f5f8, BLUE = 0x2457b8, RED = 0xe0463a;
  const fuselageMat = mat(WHITE, 0.1, 0.5);
  const wingMat = mat(0xeef1f5, 0.1, 0.5);
  const redMat = mat(RED, 0.1, 0.5);
  const blueMat = mat(BLUE, 0.1, 0.5);
  const darkMat = mat(0x23272e, 0.5, 0.5);
  const bellyMat = mat(0xcfd7e1, 0.1, 0.6);
  const flapMat = mat(0xd6dce5, 0.1, 0.55);
  const ailMat = mat(0xc9d0db, 0.1, 0.55);

  // ---- fuselage (z, half-width, top, bottom, squareness)
  const FUS = [
    [-4.85, 0.05, 0.00, -0.10, 2.2],
    [-4.70, 0.20, 0.13, -0.30, 2.2],
    [-4.35, 0.36, 0.28, -0.52, 2.2],
    [-3.90, 0.48, 0.38, -0.66, 2.3],
    [-3.40, 0.56, 0.44, -0.72, 2.4],
    [-2.70, 0.62, 0.50, -0.74, 2.6],
    [-1.90, 0.66, 0.52, -0.76, 2.7],
    [-1.20, 0.78, 0.52, -0.76, 3.0],
    [-0.40, 0.88, 0.50, -0.74, 3.0],
    [0.80, 0.90, 0.46, -0.70, 3.0],
    [2.00, 0.86, 0.43, -0.62, 3.0],
    [3.40, 0.76, 0.42, -0.52, 2.8],
    [4.80, 0.64, 0.40, -0.42, 2.6],
    [6.00, 0.56, 0.30, -0.34, 2.5],
    [6.55, 0.54, 0.22, -0.28, 2.4],
    [6.85, 0.48, 0.14, -0.22, 2.3],
  ];
  const fuselage = new THREE.Mesh(loftBody(FUS, { n: 32, sub: 4, capStart: true, capEnd: true }), fuselageMat);
  bodyGroup.add(fuselage);
  // livery on the skin: blue nose cone, grey belly, a red and a blue cheat line along each side
  const zNose = -4.05;
  bodyGroup.add(new THREE.Mesh(loftBody(FUS, { zA: -4.85, zB: zNose, grow: 0.012, capStart: true }), blueMat));
  bodyGroup.add(new THREE.Mesh(loftBody(FUS, { zA: -3.3, zB: 6.4, th0: Math.PI * 1.17, th1: Math.PI * 1.83, n: 14, grow: 0.006 }), bellyMat));
  for (const side of [1, -1]) {
    const ang = (a0, a1) => side > 0 ? [a0, a1] : [Math.PI - a1, Math.PI - a0];
    const [b0, b1] = ang(0.07, 0.24), [r0, r1] = ang(-0.20, -0.03);
    bodyGroup.add(new THREE.Mesh(loftBody(FUS, { zA: -3.2, zB: 6.2, th0: b0, th1: b1, n: 3, grow: 0.01 }), blueMat));
    bodyGroup.add(new THREE.Mesh(loftBody(FUS, { zA: -3.2, zB: 6.2, th0: r0, th1: r1, n: 3, grow: 0.01 }), redMat));
  }

  // ---- canopy: tandem, rear seat raised. Stations: z, half-width, top, sill, squareness
  const CAN = [
    [-3.55, 0.45, 0.47, 0.42, 2.2],
    [-3.30, 0.50, 0.78, 0.45, 2.2],
    [-3.05, 0.52, 1.02, 0.48, 2.3],
    [-2.80, 0.535, 1.20, 0.50, 2.3],
    [-2.45, 0.54, 1.26, 0.50, 2.3],
    [-2.00, 0.54, 1.27, 0.51, 2.4],
    [-1.60, 0.53, 1.28, 0.52, 2.4],
    [-1.20, 0.50, 1.26, 0.52, 2.4],
    [-0.80, 0.46, 1.14, 0.52, 2.3],
    [-0.30, 0.34, 0.84, 0.50, 2.2],
    [0.05, 0.16, 0.60, 0.48, 2.2],
  ].map(([z, hw, top, sill, e]) => [z, hw, top, 2 * sill - top, e]);      // half-ring: the sill is the ring centre
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9bd6ff, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  const canopy = new THREE.Mesh(loftBody(CAN, { th0: 0, th1: Math.PI, n: 18, sub: 4 }), glassMat);
  bodyGroup.add(canopy);
  // canopy frame: bows at the windscreen base, the windscreen / canopy arch, between the seats and at the rear, the
  // sill rails and the two windscreen quarter-pillars. The cockpit view (below) builds the SAME members from the same
  // loft, a little thicker and inside the glass, so the bracing seen from the seat is the bracing seen from outside.
  const frameMat = mat(0x20242b, 0.4, 0.5);
  const CAN_BOWS = [[-3.50, 0.03], [-2.80, 0.034], [-1.60, 0.03], [-0.72, 0.03]];     // [z, tube radius]
  const PILLAR_TH = 0.55, PILLAR_Z0 = -3.52, PILLAR_Z1 = -2.80;                       // windscreen quarter pillars (ring angle)
  const bowTube = (z, r, grow, m = frameMat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPointsAt(CAN, z, 0, Math.PI, 14, grow)), 24, r, 8, false), m);
  const railTube = (th, z0, z1, r, grow, step = 0.4, m = frameMat) => {
    const pts = [];
    for (let z = z0; z < z1 - 1e-6; z += step) pts.push(ringPointsAt(CAN, z, th, th + 0.0001, 1, grow)[0]);
    pts.push(ringPointsAt(CAN, z1, th, th + 0.0001, 1, grow)[0]);
    return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 8, false), m);
  };
  for (const [z, r] of CAN_BOWS) bodyGroup.add(bowTube(z, r, 0.012));
  for (const th of [0.04, Math.PI - 0.04]) bodyGroup.add(railTube(th, -3.5, 0.0, 0.03, 0.01));
  for (const th of [PILLAR_TH, Math.PI - PILLAR_TH]) bodyGroup.add(railTube(th, PILLAR_Z0, PILLAR_Z1, 0.026, 0.012, 0.15));
  // the crew: helmets and head rests show through the glass
  const helmetMat = mat(0xf2f4f7, 0.1, 0.4);
  const visorMat = mat(0x1d2a3a, 0.5, 0.25);
  for (const [z, y] of [[-2.02, 0.80], [-1.15, 0.97]]) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), helmetMat); h.position.set(0, y, z); bodyGroup.add(h);
    const v = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), visorMat); v.position.set(0, y - 0.01, z - 0.08); v.scale.set(1.15, 0.55, 0.8); bodyGroup.add(v);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.14), darkMat); seat.position.set(0, y - 0.26, z + 0.17); bodyGroup.add(seat);
  }

  // ---- intakes: rectangular cheek intakes under the wing root; the dark mouth gives them depth
  const INT = [
    [-1.75, 0.20, 0.08, -0.56, 4.0, 0.84],
    [-1.55, 0.22, 0.10, -0.60, 4.0, 0.84],
    [-1.00, 0.26, 0.14, -0.66, 3.6, 0.80],
    [-0.30, 0.30, 0.18, -0.70, 3.2, 0.72],
    [0.50, 0.28, 0.20, -0.66, 3.0, 0.62],
  ];
  const intakeGeo = loftBody(INT, { n: 20, sub: 3 });
  const mouthGeo = new THREE.PlaneGeometry(0.34, 0.56);
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(intakeGeo, fuselageMat);
    if (side < 0) m.scale.x = -1;
    bodyGroup.add(m);
    const mouth = new THREE.Mesh(mouthGeo, darkMat);
    mouth.position.set(side * 0.84, -0.24, -1.62);
    mouth.rotation.y = Math.PI;                          // faces forward (-z)
    bodyGroup.add(mouth);
    const lip = new THREE.Mesh(loftBody(INT, { zA: -1.75, zB: -1.66, n: 20, grow: 0.015 }), redMat);
    if (side < 0) lip.scale.x = -1;
    bodyGroup.add(lip);
  }

  // ---- wings: shoulder mounted, 32 deg leading-edge sweep, 5 deg anhedral. Span 9.11 m, area ~17.5 m2
  const WING = { x0: 0.0, x1: 4.555, zle0: -1.15, zle1: -1.15 + 4.555 * Math.tan(32 * Math.PI / 180), c0: 2.75, c1: 1.1, t0: 0.11, t1: 0.075 };
  const UH = 0.73;                                        // hinge line (chord fraction) of flaps and ailerons
  const surfaces = { ailR: null, ailL: null, flapR: null, flapL: null, elevR: null, elevL: null, rudder: null };
  const ANHEDRAL = 5 * Math.PI / 180;
  for (const side of [1, -1]) {
    const wing = new THREE.Group();
    wing.position.set(0, 0.34, 0);
    wing.rotation.z = -side * ANHEDRAL;                   // tips droop
    if (side < 0) wing.scale.x = -1;
    wing.add(fixedPatch(WING, 0.3, 4.555, 0, UH, wingMat));
    wing.add(fixedPatch(WING, 0.3, 0.95, UH, 1, wingMat));              // root filler behind the flap
    const flap = hingedPatch(WING, 0.95, 2.55, UH, flapMat);
    const ail = hingedPatch(WING, 2.55, 4.555, UH, ailMat);
    wing.add(flap.pivot, ail.pivot);
    bodyGroup.add(wing);
    if (side > 0) { surfaces.flapR = flap; surfaces.ailR = ail; } else { surfaces.flapL = flap; surfaces.ailL = ail; }
    // pylon stubs under the wing (two per side) for the look; wing tip cap
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), blueMat);
    tip.scale.set(1.3, 0.8, 3.2);
    tip.position.set(4.54, 0, WING.zle1 + 0.55);
    wing.add(tip);
  }

  // ---- tailplane: low set, 36 deg sweep, elevators on the rear 32 % of the chord
  const STAB = { x0: 0.0, x1: 2.0, zle0: 4.75, zle1: 4.75 + 2.0 * Math.tan(34 * Math.PI / 180), c0: 1.65, c1: 0.75, t0: 0.08, t1: 0.06 };
  const UE = 0.68;
  for (const side of [1, -1]) {
    const stab = new THREE.Group();
    stab.position.set(0, -0.04, 0);
    if (side < 0) stab.scale.x = -1;
    stab.add(fixedPatch(STAB, 0.3, 2.0, 0, UE, wingMat));
    const elev = hingedPatch(STAB, 0.3, 2.0, UE, ailMat);
    stab.add(elev.pivot);
    bodyGroup.add(stab);
    if (side > 0) surfaces.elevR = elev; else surfaces.elevL = elev;
  }

  // ---- fin + rudder: 40 deg sweep, 2.4 m above the spine. Built like a wing, then stood up (local x -> world y)
  const FIN = { x0: 0.0, x1: 2.4, zle0: 3.45, zle1: 3.45 + 2.4 * Math.tan(40 * Math.PI / 180), c0: 3.05, c1: 1.0, t0: 0.09, t1: 0.06 };
  const UR = 0.66;
  const finGroup = new THREE.Group();
  finGroup.position.set(0, 0.2, 0);
  finGroup.rotation.z = Math.PI / 2;
  finGroup.add(fixedPatch(FIN, 0.0, 2.4, 0, UR, blueMat));
  const rudder = hingedPatch(FIN, 0.0, 2.4, UR, redMat);
  finGroup.add(rudder.pivot);
  bodyGroup.add(finGroup);
  surfaces.rudder = rudder;
  const finCap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xf6f7fa, 0.1, 0.4));
  finCap.scale.set(0.8, 1.2, 2.4); finCap.position.set(0, 2.62, 5.9); bodyGroup.add(finCap);
  // dorsal fillet blending the spine into the fin
  const fillet = new THREE.Mesh(loftBody([[2.6, 0.02, 0.42, 0.38, 2.2], [3.3, 0.16, 0.50, 0.38, 2.4], [4.2, 0.17, 0.55, 0.38, 2.4], [4.9, 0.1, 0.5, 0.38, 2.2]], { n: 14, sub: 4, capStart: true, capEnd: true }), fuselageMat);
  bodyGroup.add(fillet);

  // ---- two jet pipes side by side, with their glow
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  const glowDisc = new THREE.CircleGeometry(0.19, 16);
  const glows = [];
  for (const side of [-1, 1]) {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.29, 0.62, 18, 1, true), darkMat);
    noz.rotation.x = Math.PI / 2;
    noz.position.set(side * 0.35, -0.03, 7.0);
    noz.material = new THREE.MeshStandardMaterial({ color: 0x6a717c, metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide });
    bodyGroup.add(noz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 6, 18), darkMat);
    rim.position.set(side * 0.35, -0.03, 7.31); bodyGroup.add(rim);
    const g = new THREE.Mesh(glowDisc, glowMat);
    g.position.set(side * 0.35, -0.03, 7.18);
    bodyGroup.add(g);
    glows.push(g);
  }

  // ---- nose probe (pitot boom)
  const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.012, 1.5, 8), mat(0xaeb4bd, 0.8, 0.3));
  probe.rotation.x = Math.PI / 2;
  probe.position.set(0, -0.05, -5.58);
  bodyGroup.add(probe);

  // ---- nav lights
  const navMats = {};
  const mkLight = (c, name) => { const m = new THREE.MeshBasicMaterial({ color: c }); navMats[name] = m; return m; };
  const lightR = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mkLight(0x2aff55, 'right'));
  lightR.position.set(4.58, -0.08, 2.3);
  bodyGroup.add(lightR);
  const lightL = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mkLight(0xff3333, 'left'));
  lightL.position.set(-4.58, -0.08, 2.3);
  bodyGroup.add(lightL);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), beaconMat);
  beacon.position.set(0, 2.72, 5.75);
  bodyGroup.add(beacon);

  // ---- landing gear: tricycle, mains 1.7 m either side (3.4 m track) at z = +1.3, nose wheel at z = -3.6
  const tireMat = mat(0x1d1f22, 0.2, 0.9);
  const strutMat = mat(0x8a909a, 0.8, 0.3);
  const hubMat = mat(0xc4c9d1, 0.8, 0.3);
  const gearUnits = [];
  function makeGear({ x, y, z, wheelR, wheelW, len, kind }) {
    const g = new THREE.Group();
    const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, len * 0.55, 10), mat(0xdfe3e8, 0.4, 0.4));
    oleo.position.y = -len * 0.275; g.add(oleo);
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, len * 0.6, 8), strutMat);
    piston.position.y = -len * 0.7; g.add(piston);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18), tireMat);
    wheel.rotation.z = Math.PI / 2; wheel.position.y = -len; g.add(wheel);
    for (const s of [-1, 1]) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.5, wheelR * 0.5, wheelW + 0.02, 12), hubMat);
      hub.rotation.z = Math.PI / 2; hub.position.set(s * 0.005, -len, 0); g.add(hub);
    }
    if (kind === 'main') {                                  // scissor link
      const link = barBetween([0, -len * 0.5, 0], [0.0, -len * 0.5, -0.22], 0.025, strutMat); g.add(link);
    } else {                                                // nose: little landing-light housing + drag brace
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), mat(0xfff3c4, 0.1, 0.3)); lamp.position.set(0, -len * 0.4, -0.14); g.add(lamp);
    }
    g.position.set(x, y, z);
    gearGroup.add(g);
    gearUnits.push({ group: g, kind, side: Math.sign(x) });
  }
  makeGear({ x: 0, y: -0.6, z: -3.6, wheelR: 0.28, wheelW: 0.17, len: 0.72, kind: 'nose' });
  makeGear({ x: 1.7, y: 0.08, z: 1.3, wheelR: 0.36, wheelW: 0.22, len: 1.32, kind: 'main' });
  makeGear({ x: -1.7, y: 0.08, z: 1.3, wheelR: 0.36, wheelW: 0.22, len: 1.32, kind: 'main' });

  // ---- cockpit interior (the cockpit view hides bodyGroup, so everything the pilot can see lives here) ------------------
  // The pilot sits in the FRONT seat: helmet centre (0, 0.80, -2.02) in the exterior model, eyes a little forward and up.
  // EYE below is that design eye point; aircraft.js camera.eye = { up: EYE.y, fwd: -EYE.z } puts the camera on it.
  // From there the view is: the windscreen top bow ~30 deg above the eye line (so it frames the HUD), the quarter
  // pillars and sill rails at the edges, the padded glare shield, then the instrument panel with its side panels.
  const EYE = new THREE.Vector3(0, 0.86, -2.12);
  const inkMat = mat(0x13161b, 0.1, 0.92);                // matte black (glare shield, coaming)
  const slateMat = mat(0x2a2f37, 0.3, 0.7);
  const steelMat = mat(0x8a909a, 0.85, 0.3);
  const frameInMat = mat(0x1d2127, 0.25, 0.6);
  const frameGroup = new THREE.Group();                   // always shown in the cockpit and HUD views
  const panelGroup = new THREE.Group();                   // the instruments: cockpit view only (the HUD view has none)
  cockpitGroup.add(frameGroup, panelGroup);

  // canopy bracing: the same bows, sill rails and quarter pillars as outside, a little heavier and inside the glass
  for (const [z, r] of CAN_BOWS) frameGroup.add(bowTube(z, r * 1.05, -0.012, frameInMat));
  for (const th of [0.04, Math.PI - 0.04]) frameGroup.add(railTube(th, -3.5, 0.0, 0.036, -0.008, 0.4, frameInMat));
  for (const th of [PILLAR_TH, Math.PI - PILLAR_TH]) frameGroup.add(railTube(th, PILLAR_Z0, PILLAR_Z1, 0.03, -0.012, 0.15, frameInMat));
  // the glass itself: almost clear from inside, just enough tint to read as a canopy
  frameGroup.add(new THREE.Mesh(loftBody(CAN, { th0: 0, th1: Math.PI, n: 18, sub: 4, grow: -0.01 }), new THREE.MeshStandardMaterial({ color: 0x9bd6ff, metalness: 0.0, roughness: 0.15, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })));
  // rear-view mirrors on the windscreen bow (a stalk down from the bow, a small mirror head tilted at the eye)
  for (const th of [1.15, Math.PI - 1.15]) {
    const top = ringPointsAt(CAN, -2.80, th, th + 0.0001, 1, -0.02)[0];
    frameGroup.add(barBetween([top.x, top.y, top.z], [top.x * 0.97, top.y - 0.07, top.z + 0.05], 0.011, steelMat));
    const head = new THREE.Group();
    head.position.set(top.x * 0.97, top.y - 0.095, top.z + 0.06);
    head.rotation.set(0.7, 0, 0);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.014), inkMat));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.036), displayReferred(new THREE.MeshBasicMaterial({ color: 0x8fa5b6 })));
    face.position.z = 0.0082;
    head.add(face);
    frameGroup.add(head);
  }

  // padded glare shield: a thin wedge over the top of the panel, its lip 15 deg below the eye line, rising to the windscreen base
  {
    const x0 = -EYE.z + 0.60, yl = EYE.y - 0.60 * Math.tan(15.5 * Math.PI / 180), x1 = 3.5;          // x = distance forward (-z)
    const sh = new THREE.Shape();
    sh.moveTo(x0, yl); sh.lineTo((x0 + x1) / 2, yl - 0.03); sh.lineTo(x1, yl - 0.085);
    sh.lineTo(x1, yl - 0.13); sh.lineTo((x0 + x1) / 2, yl - 0.075); sh.lineTo(x0, yl - 0.04); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.98, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-0.49, 0, 0);
    frameGroup.add(new THREE.Mesh(g, inkMat));
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.014, 0.026), slateMat);       // piped edge
    lip.position.set(0, yl, -x0 + 0.005);
    frameGroup.add(lip);
  }
  // coaming along both sills and the two side consoles (throttle quadrant left, switch panel right)
  for (const s of [-1, 1]) {
    const coam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 1.9), slateMat);
    coam.position.set(s * 0.47, 0.46, -2.5);
    frameGroup.add(coam);
    const cons = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.95), inkMat);
    cons.position.set(s * 0.33, 0.43, -2.28);
    cons.rotation.x = 0.04;
    frameGroup.add(cons);
  }
  // throttle quadrant: two levers with ball tops, gate plate
  {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.3), steelMat);
    plate.position.set(-0.33, 0.472, -2.32);
    frameGroup.add(plate);
    for (const [dx, col] of [[-0.025, 0x2b2f36], [0.025, 0x2b2f36]]) {
      frameGroup.add(barBetween([-0.33 + dx, 0.48, -2.26], [-0.33 + dx, 0.62, -2.38], 0.014, steelMat));
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat(col, 0.3, 0.6));
      knob.position.set(-0.33 + dx, 0.635, -2.395);
      frameGroup.add(knob);
    }
    // right console: a row of toggle switches and a few coloured caps
    for (let i = 0; i < 6; i++) {
      const sw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.045, 6), steelMat);
      sw.position.set(0.28 + (i % 3) * 0.045, 0.485, -2.6 + Math.floor(i / 3) * 0.08);
      sw.rotation.x = -0.35;
      frameGroup.add(sw);
    }
    for (const [x, z, c] of [[0.38, -2.6, 0xe0463a], [0.38, -2.52, 0xffc93c], [0.38, -2.44, 0x4cd964]]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 8), displayReferred(new THREE.MeshBasicMaterial({ color: c })));
      cap.position.set(x, 0.471, z);
      frameGroup.add(cap);
    }
  }
  // centre stick between the knees and rudder pedals (below the panel line, but they show if the nose is high)
  frameGroup.add(barBetween([0, 0.15, -2.15], [0, 0.46, -2.42], 0.02, inkMat));
  {
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.09, 4, 8), inkMat);
    grip.position.set(0, 0.52, -2.44);
    grip.rotation.x = -0.25;
    frameGroup.add(grip);
  }

  // instrument panel: faces the eye, 0.7 m away, centred 28 deg below the line of sight
  const PANEL_A = 28 * Math.PI / 180, PANEL_D = 0.70;
  const panel = new THREE.Group();
  panel.position.set(0, EYE.y - Math.sin(PANEL_A) * PANEL_D, EYE.z - Math.cos(PANEL_A) * PANEL_D);
  panel.rotation.x = -PANEL_A;
  panelGroup.add(panel);
  const PW = 0.557, PH = 0.235;                          // the gauge canvas is 1024 x 432 (2.37 : 1)
  const back = new THREE.Mesh(new THREE.BoxGeometry(PW + 0.07, PH + 0.075, 0.03), slateMat);
  back.position.set(0, 0.02, -0.018);
  panel.add(back);

  const gaugeTex = new THREE.CanvasTexture(gaugeCanvas);
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), displayReferred(new THREE.MeshBasicMaterial({ map: gaugeTex })));
  dash.position.z = 0.001;
  panel.add(dash);
  for (const [w, h, x, y] of [[PW + 0.02, 0.012, 0, PH / 2 + 0.004], [PW + 0.02, 0.012, 0, -PH / 2 - 0.004], [0.012, PH, -PW / 2 - 0.004, 0], [0.012, PH, PW / 2 + 0.004, 0]]) {
    const bz = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), inkMat);      // bezel
    bz.position.set(x, y, 0.004);
    panel.add(bz);
  }
  // caution / warning lamp strip along the top of the panel
  const lampCols = [0xe0463a, 0xffb020, 0xffb020, 0x4cd964, 0x4cd964, 0xffb020, 0xe0463a, 0x4cc3ff, 0x4cd964];
  lampCols.forEach((c, i) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.016, 0.01), displayReferred(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(0.55) })));
    lamp.position.set(-0.24 + i * 0.06, PH / 2 + 0.036, 0.004);
    panel.add(lamp);
  });
  // left / right sub-panels (static engine and systems instruments), angled in towards the pilot
  const subTex = (kind) => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 200; c.height = 270;
    const x = c.getContext('2d');
    x.fillStyle = '#0d1016'; x.fillRect(0, 0, c.width, c.height);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const dial = (cx, cy, R, label, frac) => {
      x.fillStyle = '#141821'; x.beginPath(); x.arc(cx, cy, R + 6, 0, 6.283); x.fill();
      x.strokeStyle = '#3a4250'; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, R, 0, 6.283); x.stroke();
      x.strokeStyle = '#8b94a3'; x.lineWidth = 2;
      for (let k = 0; k <= 10; k++) { const a = (k / 10 * 270 - 135) * Math.PI / 180; x.beginPath(); x.moveTo(cx + Math.sin(a) * R * 0.82, cy - Math.cos(a) * R * 0.82); x.lineTo(cx + Math.sin(a) * R * 0.95, cy - Math.cos(a) * R * 0.95); x.stroke(); }
      const a = (frac * 270 - 135) * Math.PI / 180;
      x.strokeStyle = '#f3f5f8'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(a) * R * 0.78, cy - Math.cos(a) * R * 0.78); x.stroke();
      x.fillStyle = '#9aa7b8'; x.font = 'bold 15px monospace'; x.fillText(label, cx, cy + R + 22);
    };
    const bar = (cx, label, frac, col) => {
      x.fillStyle = '#141821'; x.fillRect(cx - 17, 28, 34, 150);
      x.fillStyle = col; x.fillRect(cx - 13, 28 + 146 * (1 - frac), 26, 146 * frac);
      x.fillStyle = '#9aa7b8'; x.font = 'bold 15px monospace'; x.fillText(label, cx, 200);
    };
    if (kind === 'eng') { dial(100, 70, 52, 'RPM %', 0.86); dial(100, 190, 52, 'TGT °C', 0.58); }
    else { bar(46, 'FUEL', 0.7, '#4cc3ff'); bar(100, 'HYD', 0.9, '#4cd964'); bar(154, 'OXY', 0.8, '#4cd964'); x.fillStyle = '#9aa7b8'; x.font = 'bold 15px monospace'; x.fillText('FLAPS  GEAR', 100, 232); x.fillStyle = '#4cd964'; x.fillRect(48, 244, 40, 10); x.fillRect(112, 244, 40, 10); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  for (const [s, kind] of [[-1, 'eng'], [1, 'sys']]) {
    const g = new THREE.Group();
    g.position.set(s * 0.385, 0.02, 0.02);
    g.rotation.y = -s * 0.32;
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.19, PH + 0.075, 0.03), slateMat);
    bk.position.z = -0.018;
    g.add(bk);
    const tex = subTex(kind);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.225), displayReferred(new THREE.MeshBasicMaterial(tex ? { map: tex } : { color: 0x101319 })));
    face.position.z = 0.001;
    g.add(face);
    panel.add(g);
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
    setGearT, setThrottleGlow, setSurfaces,
    beaconMat,
    gearTarget: 0,
  };
}
