// Procedural English Electric / BAC Lightning F.6 (cartoon style, real proportions): exterior, landing gear, cockpit.
//
// Real aircraft: length 16.8 m, span 10.6 m, height 5.97 m, 60 deg cropped delta wing with a kinked leading edge,
// two Rolls-Royce Avons STACKED one above the other in the fuselage (so the fuselage is deep, not wide), a circular nose
// intake with a shock cone, a pilot who sits ABOVE the intake duct under a small canopy, a low, all-moving tailplane
// with 10 deg anhedral, a tall swept fin, a ventral fuel pack and a tricycle gear with very long main legs.
//
// Model coordinates (airframes.js): +x right, +y up, -z forward. Intake lip at z = -6.3, shock cone tip at z = -7.6,
// nozzles at z = +9.0, wheels 2.1 m below the origin. Everything is built from lofted sections and real wing profiles;
// the tailplane (all-moving), ailerons, flaps and rudder are separate hinged pieces.
//
// The COCKPIT is modelled from reference photographs of the Lightning F.6 office: a matt-black instrument panel with the
// hooded radar scope at top centre (under the glare shield), the large flight-instrument block below it (this is the live
// gauge canvas), a 3x3 cluster of small round dials, a lamp matrix, left and right side panels, a heavy windscreen frame
// with a flat front panel, a thick canopy rim with a yellow-and-black stripe, the throttle box on the left console
// (two levers) and a slatted white vent grille with a toggle-switch panel on the right, and mirrors on the windscreen arch.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loftBody, ringPointsAt, sampleStations, fAtZ, nacaHalf } from './loft.js';
import { displayReferred } from './post.js';
import { mat, barBetween, surfacePatch, hingedPatch, fixedPatch } from './jet.js';

const D2R = Math.PI / 180;

// a flat-ish livery patch lying ON the skin of a wing-like surface (plan as in jet.js `surfacePatch`): chord fractions
// ua..ub, span xa..xb, side = +1 upper / -1 lower surface; for fin flashes, tip colours and stripes
function skinDecal(plan, xa, xb, ua, ub, side, material, nU = 6, nS = 2, lift = 0.006) {
  const at = (x) => {
    const k = (x - plan.x0) / (plan.x1 - plan.x0);
    return { zle: plan.zle0 + (plan.zle1 - plan.zle0) * k, c: plan.c0 + (plan.c1 - plan.c0) * k, t: plan.t0 + (plan.t1 - plan.t0) * k };
  };
  const pos = [], idx = [];
  for (let i = 0; i <= nS; i++) {
    const x = xa + (xb - xa) * i / nS, { zle, c, t } = at(x);
    for (let j = 0; j <= nU; j++) {
      const u = ua + (ub - ua) * j / nU;
      pos.push(x, side * (nacaHalf(u, t) * c + lift), zle + u * c);
    }
  }
  for (let i = 0; i < nS; i++) for (let j = 0; j < nU; j++) {
    const a = i * (nU + 1) + j, b = a + 1, c = a + nU + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}
const topY = (plan, x, z) => {                    // height of the upper skin at (x, z)
  const k = (x - plan.x0) / (plan.x1 - plan.x0);
  const zle = plan.zle0 + (plan.zle1 - plan.zle0) * k, c = plan.c0 + (plan.c1 - plan.c0) * k, t = plan.t0 + (plan.t1 - plan.t0) * k;
  return nacaHalf(Math.min(1, Math.max(0, (z - zle) / c)), t) * c;
};
const decalMat = (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

export function createLightning({ gaugeCanvas }) {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  // ---- materials: bare polished metal with RAF markings
  const metalMat = mat(0xc6cbd3, 0.2, 0.45);
  const wingMat = mat(0xcdd1d9, 0.2, 0.45);
  const ctlMat = mat(0xb6bcc6, 0.2, 0.5);
  const bellyMat = mat(0xb2b8c2, 0.2, 0.5);
  const darkMat = mat(0x23272e, 0.5, 0.5);
  const inkMat = mat(0x14161a, 0.1, 0.92);
  const redMat = mat(0xd5342c, 0.1, 0.5);
  const blueMat = mat(0x1f4aa8, 0.1, 0.5);
  const whiteMat = mat(0xf3f5f8, 0.1, 0.45);
  const oliveMat = mat(0x56653f, 0.1, 0.55);
  const steelMat = mat(0x8a909a, 0.85, 0.3);
  const burntMat = mat(0x6d6660, 0.6, 0.45, { side: THREE.DoubleSide });
  const yellowMat = mat(0xf2c21b, 0.1, 0.5);

  // ---- fuselage (z, half-width, top, bottom, squareness): circular intake, deep body for the stacked engines
  const FUS = [
    [-6.30, 0.68, 0.52, -0.80, 2.0],
    [-6.00, 0.70, 0.56, -0.84, 2.0],
    [-5.40, 0.78, 0.66, -0.92, 2.0],
    [-4.60, 0.88, 0.80, -1.05, 2.1],
    [-3.90, 0.94, 1.00, -1.15, 2.4],
    [-3.00, 0.96, 1.20, -1.18, 2.8],
    [-1.50, 0.98, 1.29, -1.20, 3.0],
    [0.00, 0.98, 1.29, -1.20, 3.0],
    [2.00, 0.95, 1.22, -1.18, 3.0],
    [4.00, 0.88, 1.10, -1.10, 2.8],
    [6.00, 0.78, 0.98, -0.98, 2.6],
    [7.50, 0.68, 0.80, -0.85, 2.4],
    [8.40, 0.60, 0.62, -0.70, 2.2],
    [8.80, 0.56, 0.50, -0.62, 2.1],
  ];
  bodyGroup.add(new THREE.Mesh(loftBody(FUS, { n: 36, sub: 4, capEnd: true }), metalMat));
  // matt black anti-glare panel on the nose in front of the windscreen
  bodyGroup.add(new THREE.Mesh(loftBody(FUS, { zA: -5.7, zB: -3.9, th0: Math.PI / 2 - 0.85, th1: Math.PI / 2 + 0.85, n: 10, grow: 0.008 }), inkMat));
  // the intake: a dark duct with a back wall (seen from inside, so back-face material), a polished lip ring and the shock cone
  const ductMat = new THREE.MeshBasicMaterial({ color: 0x0b0d11, side: THREE.BackSide });
  bodyGroup.add(new THREE.Mesh(loftBody(FUS, { zA: -6.31, zB: -4.7, grow: -0.03, n: 36, capEnd: true }), ductMat));
  const IY = -0.14;                                          // intake centre height
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.675, 0.042, 8, 40), mat(0xe2e6ec, 0.9, 0.25));
  lip.position.set(0, IY, -6.3);
  bodyGroup.add(lip);
  {
    // shock cone: a cylindrical centre-body inside the duct and a slender ogive nose; lathe profile along +y, laid along -z
    const Rc = 0.40, Lc = 1.1, Lo = 1.5;                    // radius, centre-body length, ogive length (tip at z = -7.6)
    const pts = [new THREE.Vector2(Rc, 0), new THREE.Vector2(Rc, Lc)];
    for (let i = 1; i <= 14; i++) { const q = i / 14; pts.push(new THREE.Vector2(Math.max(0.002, Rc * Math.pow(1 - q, 0.9)), Lc + Lo * q)); }
    const cone = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), oliveMat);
    cone.rotation.x = -Math.PI / 2;                         // +y -> -z
    cone.position.set(0, IY, -7.6 + Lc + Lo);               // base (y = 0) at z = -5.0
    bodyGroup.add(cone);
    const pitot = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.4, 6), steelMat);
    pitot.rotation.x = Math.PI / 2; pitot.position.set(0, IY, -7.78);
    bodyGroup.add(pitot);
    const band = new THREE.Mesh(new THREE.TorusGeometry(Rc * 0.995, 0.012, 6, 28), redMat);   // red band round the cone
    band.position.set(0, IY, -6.62);
    bodyGroup.add(band);
  }
  // ventral fuel pack
  const BELLY = [
    [-1.6, 0.14, -0.95, -1.12, 2.2],
    [-1.0, 0.46, -0.80, -1.38, 2.3],
    [0.0, 0.60, -0.80, -1.46, 2.4],
    [3.0, 0.60, -0.80, -1.46, 2.4],
    [5.0, 0.50, -0.80, -1.40, 2.3],
    [5.9, 0.22, -0.85, -1.20, 2.2],
  ];
  bodyGroup.add(new THREE.Mesh(loftBody(BELLY, { n: 20, sub: 4, capStart: true, capEnd: true }), bellyMat));
  // dorsal spine blending into the fin
  bodyGroup.add(new THREE.Mesh(loftBody([[1.5, 0.03, 1.30, 1.10, 2.2], [2.6, 0.09, 1.40, 1.10, 2.3], [3.6, 0.11, 1.52, 1.10, 2.3], [4.6, 0.09, 1.64, 1.10, 2.3], [5.3, 0.03, 1.58, 1.10, 2.2]], { n: 14, sub: 4, capStart: true, capEnd: true }), metalMat));

  // ---- canopy: one bubble, a heavy flat-fronted windscreen. Stations: z, half-width, top, sill, squareness
  const SILL = 1.12;
  const CAN = [
    [-3.95, 0.50, 1.14], [-3.70, 0.51, 1.40], [-3.45, 0.52, 1.62], [-3.20, 0.52, 1.76], [-2.85, 0.52, 1.84],
    [-2.40, 0.52, 1.86], [-1.95, 0.50, 1.82], [-1.45, 0.46, 1.70], [-1.00, 0.38, 1.50], [-0.65, 0.26, 1.30], [-0.45, 0.10, 1.20],
  ].map(([z, hw, top]) => [z, hw, top, 2 * SILL - top, 2.3]);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9bd6ff, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  bodyGroup.add(new THREE.Mesh(loftBody(CAN, { th0: 0, th1: Math.PI, n: 18, sub: 4 }), glassMat));
  // bracing, the SAME members seen from the seat (thicker, inside the glass): windscreen base, windscreen arch, mid and rear bows,
  // the sill rails and the two windscreen pillars at the edges of the flat front panel
  const frameMat = mat(0x20242b, 0.4, 0.5);
  const CAN_BOWS = [[-3.93, 0.04], [-3.20, 0.044], [-1.95, 0.028], [-0.90, 0.028]];
  const PILLAR_TH = 0.95, PILLAR_Z0 = -3.93, PILLAR_Z1 = -3.2;
  const bowTube = (z, r, grow, m = frameMat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPointsAt(CAN, z, 0, Math.PI, 14, grow)), 24, r, 8, false), m);
  const railTube = (th, z0, z1, r, grow, step = 0.4, m = frameMat) => {
    const pts = [];
    for (let z = z0; z < z1 - 1e-6; z += step) pts.push(ringPointsAt(CAN, z, th, th + 0.0001, 1, grow)[0]);
    pts.push(ringPointsAt(CAN, z1, th, th + 0.0001, 1, grow)[0]);
    return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 8, false), m);
  };
  for (const [z, r] of CAN_BOWS) bodyGroup.add(bowTube(z, r, 0.012));
  for (const th of [0.04, Math.PI - 0.04]) bodyGroup.add(railTube(th, -3.9, -0.5, 0.032, 0.01, 0.4, yellowMat));
  for (const th of [PILLAR_TH, Math.PI - PILLAR_TH]) bodyGroup.add(railTube(th, PILLAR_Z0, PILLAR_Z1, 0.028, 0.012, 0.15));
  // the pilot's helmet, mask and the Martin-Baker seat head box show through the glass
  {
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 10), whiteMat); helmet.position.set(0, 1.40, -2.36); bodyGroup.add(helmet);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat(0x1d2a3a, 0.5, 0.25)); visor.position.set(0, 1.39, -2.47); visor.scale.set(1.15, 0.55, 0.8); bodyGroup.add(visor);
    const headbox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.16), darkMat); headbox.position.set(0, 1.36, -1.96); bodyGroup.add(headbox);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.1), darkMat); seatBack.position.set(0, 0.95, -1.9); bodyGroup.add(seatBack);
    const blind = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.05), yellowMat); blind.position.set(0, 1.68, -1.96); bodyGroup.add(blind);
  }

  // ---- wing: 60 deg cropped delta with a kinked leading edge, 2.5 deg anhedral. Span 10.6 m, area ~44 m2
  const WIN = { x0: 0, x1: 3.2, zle0: -2.2, zle1: 1.35, c0: 7.25, c1: 4.27, t0: 0.05, t1: 0.046 };
  const WOUT = { x0: 3.2, x1: 5.31, zle0: 1.35, zle1: 5.0, c0: 4.27, c1: 1.0, t0: 0.046, t1: 0.04 };
  const UHI = 0.76, UHO = 0.72;
  const WY = -0.3, ANH = 2.5 * D2R;
  const surfaces = {};
  const roundelBlue = decalMat(0x23409a), roundelWhite = decalMat(0xf2f4f7), roundelRed = decalMat(0xd5342c);
  const roundel = (r) => {
    const g = new THREE.Group();
    for (const [rad, m, o] of [[r, roundelBlue, 0], [r * 0.66, roundelWhite, 0.004], [r * 0.33, roundelRed, 0.008]]) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(rad, 28), m); d.position.y = o; d.rotation.x = -Math.PI / 2; g.add(d);
    }
    return g;
  };
  const navMats = {};
  const mkLight = (c, name) => { const m = new THREE.MeshBasicMaterial({ color: c }); navMats[name] = m; return m; };
  for (const side of [1, -1]) {
    const wing = new THREE.Group();
    wing.position.set(0, WY, 0);
    wing.rotation.z = -side * ANH;
    if (side < 0) wing.scale.x = -1;
    wing.add(fixedPatch(WIN, 0.4, 3.2, 0, UHI, wingMat));
    wing.add(fixedPatch(WIN, 0.4, 0.95, UHI, 1, wingMat));
    const flap = hingedPatch(WIN, 0.95, 2.95, UHI, ctlMat);
    wing.add(flap.pivot);
    wing.add(fixedPatch(WIN, 2.95, 3.2, UHI, 1, wingMat));
    wing.add(fixedPatch(WOUT, 3.2, 5.31, 0, UHO, wingMat));
    wing.add(fixedPatch(WOUT, 3.2, 3.4, UHO, 1, wingMat));
    const ail = hingedPatch(WOUT, 3.4, 5.15, UHO, ctlMat);
    wing.add(ail.pivot);
    wing.add(fixedPatch(WOUT, 5.15, 5.31, UHO, 1, wingMat));
    // roundel on the upper surface, a fence at the leading-edge kink, a coloured tip
    const rz = 3.95, rx = 4.0, ry = topY(WOUT, rx, rz) + 0.012;
    const r = roundel(0.52); r.position.set(rx, ry, rz); wing.add(r);
    const fence = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.2, 2.5), wingMat); fence.position.set(3.2, 0.085, 2.95); wing.add(fence);
    wing.add(skinDecal(WOUT, 5.0, 5.31, 0, 1, 1, decalMat(0xd5342c), 5, 1));
    wing.add(skinDecal(WOUT, 5.0, 5.31, 0, 1, -1, decalMat(0xd5342c), 5, 1));
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mkLight(side > 0 ? 0x2aff55 : 0xff3333, side > 0 ? 'right' : 'left'));
    nav.position.set(5.3, -0.01, 5.65); wing.add(nav);
    bodyGroup.add(wing);
    if (side > 0) { surfaces.ailR = ail; surfaces.flapR = flap; } else { surfaces.ailL = ail; surfaces.flapL = flap; }
  }

  // ---- tailplane: low, 10 deg anhedral, ALL-MOVING (the whole surface pivots)
  const STAB = { x0: 0.55, x1: 2.9, zle0: 6.15, zle1: 6.15 + 2.35 * Math.tan(48 * D2R), c0: 2.9, c1: 1.0, t0: 0.06, t1: 0.05 };
  const ZP = 6.9;                                                 // pivot line (chord station at the root ~ 26 %)
  for (const side of [1, -1]) {
    const arm = new THREE.Group();
    arm.position.set(0, -0.45, 0);
    arm.rotation.z = -side * 10 * D2R;
    if (side < 0) arm.scale.x = -1;
    const pivot = new THREE.Group(); pivot.position.set(0, 0, ZP);
    const m = fixedPatch(STAB, 0.55, 2.9, 0, 1, wingMat); m.position.z = -ZP;
    pivot.add(m);
    const tipc = skinDecal(STAB, 2.62, 2.9, 0, 1, 1, decalMat(0xd5342c), 5, 1); tipc.position.z = -ZP; pivot.add(tipc);
    arm.add(pivot);
    bodyGroup.add(arm);
    surfaces[side > 0 ? 'stabR' : 'stabL'] = { setAngle: (a) => { pivot.rotation.x = a; } };
  }

  // ---- fin + rudder: tall, 55 deg leading edge. Built like a wing, then stood up (local x -> world y)
  const FIN_H = 3.55;
  const FIN = { x0: 0, x1: FIN_H, zle0: 2.70, zle1: 7.77, c0: 5.6, c1: 0.78, t0: 0.07, t1: 0.055 };   // leading edge swept 55 deg; tip trailing edge at z 8.55
  const UR = 0.70;
  const finGroup = new THREE.Group();
  finGroup.position.set(0, 0.3, 0);
  finGroup.rotation.z = Math.PI / 2;
  bodyGroup.add(finGroup);
  finGroup.add(fixedPatch(FIN, 0, 3.15, 0, UR, metalMat));
  finGroup.add(fixedPatch(FIN, 3.15, FIN_H, 0, UR, redMat));
  finGroup.add(fixedPatch(FIN, 0, 1.0, UR, 1, metalMat));
  const rud1 = hingedPatch(FIN, 1.0, 3.15, UR, ctlMat), rud2 = hingedPatch(FIN, 3.15, FIN_H, UR, redMat);
  finGroup.add(rud1.pivot, rud2.pivot);
  surfaces.rudder = { setAngle: (a) => { rud1.setAngle(a); rud2.setAngle(a); } };
  // tricolour fin flash on both sides (blue forward, white, red aft)
  for (const side of [1, -1]) {
    [[0x23409a, 0.0], [0xf2f4f7, 0.34], [0xd5342c, 0.68]].forEach(([c, o]) => {
      const x0 = 1.15, x1 = 2.35, kz = (x) => (x - FIN.x0) / (FIN.x1 - FIN.x0);
      const cAt = (x) => FIN.c0 + (FIN.c1 - FIN.c0) * kz(x), zAt = (x) => FIN.zle0 + (FIN.zle1 - FIN.zle0) * kz(x);
      // the stripe is vertical in the world (constant z), so build it with its own x-dependent chord fraction
      const pos = [], idx = [];
      const nS = 3, nU = 3;
      for (let i = 0; i <= nS; i++) {
        const x = x0 + (x1 - x0) * i / nS;
        const k = kz(x), t = FIN.t0 + (FIN.t1 - FIN.t0) * k;
        for (let j = 0; j <= nU; j++) {
          const z = 6.55 + o + 0.34 * j / nU;
          const u = Math.min(1, Math.max(0, (z - zAt(x)) / cAt(x)));
          pos.push(x, side * (nacaHalf(u, t) * cAt(x) + 0.006), z);
        }
      }
      for (let i = 0; i < nS; i++) for (let j = 0; j < nU; j++) { const a = i * (nU + 1) + j, b = a + 1, cc = a + nU + 1, d = cc + 1; idx.push(a, b, cc, b, d, cc); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      finGroup.add(new THREE.Mesh(g, decalMat(c)));
    });
  }

  // ---- two Avon jet pipes, one above the other (same positions as the exhaust flames in fx.js)
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  const glowDisc = new THREE.CircleGeometry(0.235, 18);
  const glows = [];
  for (const y of [0.30, -0.38]) {
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.31, 0.56, 20, 1, true), burntMat);
    noz.rotation.x = Math.PI / 2; noz.position.set(0, y, 8.8);
    bodyGroup.add(noz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.268, 0.022, 6, 20), steelMat);
    rim.position.set(0, y, 9.08); bodyGroup.add(rim);
    const g = new THREE.Mesh(glowDisc, glowMat);
    g.position.set(0, y, 9.02); bodyGroup.add(g);
    glows.push(g);
  }
  // pipe fairing round the pair
  bodyGroup.add(new THREE.Mesh(loftBody([[8.5, 0.55, 0.55, -0.68, 2.2], [8.85, 0.45, 0.5, -0.62, 2.2], [9.0, 0.34, 0.42, -0.55, 2.2]], { n: 20, sub: 3 }), metalMat));

  // ---- two Red Top missiles on the lower fuselage sides
  for (const side of [1, -1]) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.7, 12), whiteMat); body.rotation.x = Math.PI / 2; g.add(body);
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.11, 0.62, 12), redMat); nose.rotation.x = -Math.PI / 2; nose.position.z = -1.66; g.add(nose);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.113, 0.113, 0.12, 12), blueMat); band.rotation.x = Math.PI / 2; band.position.z = -0.7; g.add(band);
    for (const a of [0, Math.PI / 2]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(a ? 0.5 : 0.015, a ? 0.015 : 0.5, 0.4), darkMat); f.position.z = 1.05; g.add(f);
      const f2 = new THREE.Mesh(new THREE.BoxGeometry(a ? 0.36 : 0.015, a ? 0.015 : 0.36, 0.3), darkMat); f2.position.z = -0.35; g.add(f2);
    }
    const pyl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 1.2), metalMat); pyl.position.set(-side * 0.08, 0.1, 0.0); g.add(pyl);
    g.position.set(side * 1.1, -0.82, -2.6);
    bodyGroup.add(g);
  }

  // fuselage roundels (rear fuselage sides) and a thin red stripe on the intake lip
  for (const side of [1, -1]) {
    const hw = sampleStations(FUS, fAtZ(FUS, 6.5))[1];
    const r = roundel(0.36); r.rotation.z = -side * Math.PI / 2; r.position.set(side * (hw + 0.006), 0.12, 6.5);
    bodyGroup.add(r);
  }

  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), beaconMat);
  beacon.position.set(0, 3.95, 8.2);
  bodyGroup.add(beacon);

  // ---- landing gear: nose leg with twin wheels, two long single-wheel mains that fold inwards
  const tireMat = mat(0x1d1f22, 0.2, 0.9);
  const strutMat = mat(0x8a909a, 0.8, 0.3);
  const hubMat = mat(0xc4c9d1, 0.8, 0.3);
  const gearUnits = [];
  function makeGear({ x, y, z, wheelR, wheelW, len, kind }) {
    const g = new THREE.Group();
    const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, len * 0.55, 10), mat(0xdfe3e8, 0.4, 0.4));
    oleo.position.y = -len * 0.275; g.add(oleo);
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len * 0.55, 8), strutMat);
    piston.position.y = -len * 0.7; g.add(piston);
    const wheels = kind === 'nose' ? [-0.12, 0.12] : [0];
    for (const wx of wheels) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 18), tireMat);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, -len, 0); g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.5, wheelR * 0.5, wheelW + 0.02, 12), hubMat);
      hub.rotation.z = Math.PI / 2; hub.position.set(wx, -len, 0); g.add(hub);
    }
    if (kind === 'main') {
      g.add(barBetween([0, -len * 0.5, 0], [0, -len * 0.5, 0.3], 0.03, strutMat));
      g.add(barBetween([0, -len * 0.25, 0], [-Math.sign(x) * 0.45, -len * 0.05, 0.25], 0.03, strutMat));     // side brace up to the wing
    } else {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), mat(0xfff3c4, 0.1, 0.3)); lamp.position.set(0, -len * 0.4, -0.15); g.add(lamp);
    }
    g.position.set(x, y, z);
    gearGroup.add(g);
    gearUnits.push({ group: g, kind, side: Math.sign(x) });
  }
  makeGear({ x: 0, y: -0.9, z: -4.3, wheelR: 0.25, wheelW: 0.12, len: 0.95, kind: 'nose' });
  makeGear({ x: 1.85, y: -0.5, z: 2.5, wheelR: 0.33, wheelW: 0.17, len: 1.27, kind: 'main' });
  makeGear({ x: -1.85, y: -0.5, z: 2.5, wheelR: 0.33, wheelW: 0.17, len: 1.27, kind: 'main' });

  // ==================================================================================================================
  // ---- cockpit interior (the cockpit view hides bodyGroup, so everything the pilot can see lives here) ---------------
  // The eye sits 24 deg below the windscreen arch (z -3.2) and 3.9 m behind the intake lip, behind a deep black coaming.
  const EYE = new THREE.Vector3(0, 1.42, -2.45);
  const slateMat = mat(0x2a2f37, 0.3, 0.7);
  const frameInMat = mat(0x1d2127, 0.25, 0.6);
  const frameGroup = new THREE.Group();                   // always shown in the cockpit and HUD views
  const panelGroup = new THREE.Group();                   // the instruments: cockpit view only
  cockpitGroup.add(frameGroup, panelGroup);

  for (const [z, r] of CAN_BOWS) frameGroup.add(bowTube(z, r * 1.08, -0.012, frameInMat));
  for (const th of [PILLAR_TH, Math.PI - PILLAR_TH]) frameGroup.add(railTube(th, PILLAR_Z0, PILLAR_Z1, 0.032, -0.014, 0.15, frameInMat));
  frameGroup.add(new THREE.Mesh(loftBody(CAN, { th0: 0, th1: Math.PI, n: 18, sub: 4, grow: -0.01 }), new THREE.MeshStandardMaterial({ color: 0x9bd6ff, metalness: 0, roughness: 0.15, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })));
  // thick canopy rim: a yellow-and-black hazard stripe running along both sills
  {
    const stripe = (side) => {                           // a continuous yellow band with black bars across it
      const yel = [], blk = [];
      const th = side > 0 ? 0.03 : Math.PI - 0.03;
      let i = 0;
      for (let z = -3.9; z < -3.0; z += 0.06, i++) {
        const p = ringPointsAt(CAN, z + 0.03, th, th + 0.0001, 1, -0.045)[0];
        const y = new THREE.BoxGeometry(0.055, 0.012, 0.062);
        y.translate(p.x - Math.sign(p.x) * 0.02, p.y + 0.012, p.z);
        yel.push(y);
        if (i % 2) {
          const k = new THREE.BoxGeometry(0.057, 0.014, 0.03);
          k.translate(p.x - Math.sign(p.x) * 0.02, p.y + 0.0125, p.z);
          blk.push(k);
        }
      }
      return [new THREE.Mesh(mergeGeometries(yel), yellowMat), new THREE.Mesh(mergeGeometries(blk), inkMat)];
    };
    for (const side of [1, -1]) frameGroup.add(...stripe(side));
    for (const th of [0.04, Math.PI - 0.04]) frameGroup.add(railTube(th, -3.9, -0.5, 0.034, -0.012, 0.4, frameInMat));
    for (const s of [-1, 1]) {            // the cockpit side wall under the rim, so the ground does not show through the sill
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 2.6), inkMat);
      wall.position.set(s * 0.52, 0.93, -1.9);
      frameGroup.add(wall);
    }
  }
  // two rear-view mirrors on the windscreen arch
  for (const th of [1.05, Math.PI - 1.05]) {
    const top = ringPointsAt(CAN, -3.2, th, th + 0.0001, 1, -0.03)[0];
    frameGroup.add(barBetween([top.x, top.y, top.z], [top.x * 0.97, top.y - 0.07, top.z + 0.05], 0.011, steelMat));
    const head = new THREE.Group();
    head.position.set(top.x * 0.97, top.y - 0.095, top.z + 0.06);
    head.rotation.set(0.7, 0, 0);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.036, 0.014), inkMat));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.026), displayReferred(new THREE.MeshBasicMaterial({ color: 0x8fa5b6 })));
    face.position.z = 0.0082;
    head.add(face);
    frameGroup.add(head);
  }

  // instrument panel placement (faces the eye); the glare shield is set from its top edge
  const PANEL_A = 26 * D2R, PANEL_D = 0.78;
  const panel = new THREE.Group();
  panel.position.set(0, EYE.y - Math.sin(PANEL_A) * PANEL_D, EYE.z - Math.cos(PANEL_A) * PANEL_D);
  panel.rotation.x = -PANEL_A;
  panelGroup.add(panel);
  const PTOP = 0.185;                                     // top edge of the main plate (panel-local y)
  const panelTopWorld = new THREE.Vector3(0, PTOP, 0).applyMatrix4(new THREE.Matrix4().compose(panel.position, new THREE.Quaternion().setFromEuler(panel.rotation), new THREE.Vector3(1, 1, 1)));

  // padded glare shield / anti-glare deck: a wedge over the top of the panel running forward to the windscreen base
  {
    const x0 = -EYE.z + 0.58, x1 = 3.93;                  // forward distance of the lip and of the windscreen base
    const yl = 1.305;                                      // lip top: 11 deg below the eye line, the panel tucks under it
    const sh = new THREE.Shape();
    sh.moveTo(x0, yl); sh.lineTo((x0 + x1) / 2, yl - 0.03); sh.lineTo(x1, yl - 0.1);
    sh.lineTo(x1, yl - 0.15); sh.lineTo((x0 + x1) / 2, yl - 0.085); sh.lineTo(x0, yl - 0.028); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.0, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-0.5, 0, 0);
    frameGroup.add(new THREE.Mesh(g, inkMat));
    const lipBar = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.016, 0.03), slateMat);
    lipBar.position.set(0, yl, -x0 + 0.005);
    frameGroup.add(lipBar);
  }

  // consoles: LEFT = throttle box with two levers, RIGHT = white slatted vent grille, a round dial and the toggle-switch panel
  {
    const cL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 1.0), inkMat); cL.position.set(-0.36, 0.86, -2.3); frameGroup.add(cL);
    const cR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 1.0), inkMat); cR.position.set(0.36, 0.86, -2.3); frameGroup.add(cR);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.012, 0.34), steelMat); plate.position.set(-0.36, 0.915, -2.32); frameGroup.add(plate);
    for (const dx of [-0.028, 0.028]) {
      frameGroup.add(barBetween([-0.36 + dx, 0.92, -2.2], [-0.36 + dx, 1.08, -2.36], 0.014, steelMat));
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mat(0x2b2f36, 0.3, 0.6)); knob.position.set(-0.36 + dx, 1.095, -2.375); frameGroup.add(knob);
    }
    const grille = new THREE.Group();
    grille.position.set(0.36, 0.93, -2.62);
    grille.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.2), whiteMat));
    for (let i = 0; i < 5; i++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.012, 0.014), mat(0x8a929c, 0.3, 0.7)); sl.position.set(0, 0.014, -0.08 + i * 0.04); grille.add(sl); }
    frameGroup.add(grille);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 18), mat(0x1b1e24, 0.3, 0.6)); dial.position.set(0.36, 0.925, -2.3); frameGroup.add(dial);
    for (let i = 0; i < 8; i++) {
      const sw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), steelMat);
      sw.position.set(0.3 + (i % 4) * 0.04, 0.935, -2.05 + Math.floor(i / 4) * 0.06); sw.rotation.x = -0.35; frameGroup.add(sw);
    }
  }
  // control column (stick) between the knees and the seat / floor
  frameGroup.add(barBetween([0, 0.35, -2.25], [0, 0.95, -2.6], 0.022, inkMat));
  {
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.1, 4, 8), inkMat); grip.position.set(0, 1.0, -2.62); grip.rotation.x = -0.3; frameGroup.add(grip);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.02, 1.4), mat(0x9a8660, 0.05, 0.9)); floor.position.set(0, 0.5, -2.7); frameGroup.add(floor);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.5), inkMat); seat.position.set(0, 0.66, -2.0); frameGroup.add(seat);
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.44), mat(0xa38e63, 0.05, 0.9)); cushion.position.set(0, 0.73, -2.0); frameGroup.add(cushion);
  }

  // ---- the instrument panel (panel-local: x right, y up, z toward the eye) ----
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.37, 0.03), inkMat);
  back.position.set(0, 0.0, -0.018);
  panel.add(back);
  // the main flight-instrument block: the live gauge canvas (1024 x 432)
  const GW = 0.45, GH = 0.19, GY = -0.05;
  const gaugeTex = new THREE.CanvasTexture(gaugeCanvas);
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const dash = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), displayReferred(new THREE.MeshBasicMaterial({ map: gaugeTex })));
  dash.position.set(0, GY, 0.001);
  panel.add(dash);
  for (const [w, h, x, y] of [[GW + 0.02, 0.012, 0, GY + GH / 2 + 0.004], [GW + 0.02, 0.012, 0, GY - GH / 2 - 0.004], [0.012, GH, -GW / 2 - 0.004, GY], [0.012, GH, GW / 2 + 0.004, GY]]) {
    const bz = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), slateMat);
    bz.position.set(x, y, 0.004);
    panel.add(bz);
  }

  const mkCanvas = (w, h) => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  };
  const toTex = (c) => { if (!c) return null; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const dialAt = (x, cx, cy, R, label, frac, ptr = '#f3f5f8') => {
    x.fillStyle = '#10131a'; x.beginPath(); x.arc(cx, cy, R + 4, 0, 6.283); x.fill();
    x.strokeStyle = '#4a5260'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R, 0, 6.283); x.stroke();
    x.strokeStyle = '#8b94a3'; x.lineWidth = 1.5;
    for (let k = 0; k <= 10; k++) { const a = (k / 10 * 270 - 135) * D2R; x.beginPath(); x.moveTo(cx + Math.sin(a) * R * 0.8, cy - Math.cos(a) * R * 0.8); x.lineTo(cx + Math.sin(a) * R * 0.94, cy - Math.cos(a) * R * 0.94); x.stroke(); }
    const a = (frac * 270 - 135) * D2R;
    x.strokeStyle = ptr; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.sin(a) * R * 0.76, cy - Math.cos(a) * R * 0.76); x.stroke();
    x.fillStyle = '#9aa7b8'; x.font = `bold ${Math.max(9, Math.round(R * 0.36))}px monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, cx, cy + R * 0.5);
  };
  // the 3x3 cluster of small round dials (left of the scope): two engines' rpm / jet-pipe temp / fuel flow + oil, hydraulics, oxygen
  const clusterTex = (() => {
    const c = mkCanvas(216, 216); if (!c) return null;
    const x = c.getContext('2d'); x.fillStyle = '#0d1016'; x.fillRect(0, 0, 216, 216);
    const L = [['RPM1', 0.86], ['RPM2', 0.85], ['OIL', 0.6], ['JPT1', 0.58], ['JPT2', 0.6], ['HYD', 0.8], ['FF1', 0.45], ['FF2', 0.47], ['OXY', 0.7]];
    L.forEach(([lab, f], i) => dialAt(x, 36 + (i % 3) * 72, 36 + Math.floor(i / 3) * 72, 29, lab, f));
    return toTex(c);
  })();
  // the lamp matrix (right of the scope): warnings and cautions
  const lampTex = (() => {
    const c = mkCanvas(216, 216); if (!c) return null;
    const x = c.getContext('2d'); x.fillStyle = '#0d1016'; x.fillRect(0, 0, 216, 216);
    const L = [['FIRE', '#e0463a', 0.5], ['FUEL', '#ffb020', 0.5], ['HYD', '#ffb020', 0.4], ['GEN', '#ffb020', 0.4], ['OIL', '#ffb020', 0.4], ['PFC', '#4cd964', 0.9], ['GEAR', '#4cd964', 0.9], ['FLAP', '#4cd964', 0.7], ['AB', '#4cc3ff', 0.7]];
    L.forEach(([lab, col, a], i) => {
      const bx = 8 + (i % 3) * 68, by = 8 + Math.floor(i / 3) * 68;
      x.fillStyle = '#161a22'; x.fillRect(bx, by, 60, 60);
      x.globalAlpha = a * 0.7; x.fillStyle = col; x.fillRect(bx + 5, by + 5, 50, 50); x.globalAlpha = 1;
      x.fillStyle = '#0b0d11'; x.font = 'bold 15px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(lab, bx + 30, by + 30);
    });
    return toTex(c);
  })();
  // the hooded radar scope: round green tube with range rings, a sweep line and a few contacts
  const scopeTex = (() => {
    const c = mkCanvas(128, 128); if (!c) return null;
    const x = c.getContext('2d');
    x.fillStyle = '#04120a'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = '#1f7a3a'; x.lineWidth = 1.5;
    for (const r of [18, 34, 50, 62]) { x.beginPath(); x.arc(64, 64, r, 0, 6.283); x.stroke(); }
    x.beginPath(); x.moveTo(64, 2); x.lineTo(64, 126); x.moveTo(2, 64); x.lineTo(126, 64); x.stroke();
    x.strokeStyle = '#5dff8a'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + 55 * Math.sin(0.7), 64 - 55 * Math.cos(0.7)); x.stroke();
    x.fillStyle = '#9dffb8';
    for (const [px, py] of [[88, 38], [40, 52], [74, 84]]) { x.beginPath(); x.arc(px, py, 3, 0, 6.283); x.fill(); }
    return toTex(c);
  })();
  const sideTex = (kind) => {
    const c = mkCanvas(200, 270); if (!c) return null;
    const x = c.getContext('2d');
    x.fillStyle = '#0d1016'; x.fillRect(0, 0, 200, 270);
    if (kind === 'eng') {
      dialAt(x, 56, 60, 40, 'RPM L', 0.88); dialAt(x, 144, 60, 40, 'RPM R', 0.87);
      dialAt(x, 56, 150, 40, 'JPT L', 0.6); dialAt(x, 144, 150, 40, 'JPT R', 0.62);
      dialAt(x, 56, 232, 28, 'NOZ L', 0.5); dialAt(x, 144, 232, 28, 'NOZ R', 0.5);
    } else {
      const bar = (cx, label, frac, col) => {
        x.fillStyle = '#141821'; x.fillRect(cx - 17, 18, 34, 150);
        x.fillStyle = col; x.fillRect(cx - 13, 22 + 142 * (1 - frac), 26, 142 * frac);
        x.fillStyle = '#9aa7b8'; x.font = 'bold 14px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, cx, 184);
      };
      bar(36, 'FWD', 0.75, '#4cc3ff'); bar(84, 'AFT', 0.6, '#4cc3ff'); bar(132, 'HYD', 0.9, '#4cd964'); bar(172, 'LOX', 0.8, '#4cd964');
      x.fillStyle = '#9aa7b8'; x.font = 'bold 14px monospace'; x.fillText('FLAPS   GEAR   BRAKE', 100, 212);
      x.fillStyle = '#4cd964'; x.fillRect(22, 226, 40, 12); x.fillRect(80, 226, 40, 12); x.fillRect(138, 226, 40, 12);
    }
    return toTex(c);
  };
  const flat = (w, h, x, y, tex, z = 0.002) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), displayReferred(new THREE.MeshBasicMaterial(tex ? { map: tex } : { color: 0x101319 })));
    m.position.set(x, y, z); panel.add(m); return m;
  };
  const clusterBack = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.108, 0.012), slateMat); clusterBack.position.set(-0.205, 0.123, 0.0); panel.add(clusterBack);
  flat(0.105, 0.105, -0.205, 0.123, clusterTex, 0.0075);
  const lampBack = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.108, 0.012), slateMat); lampBack.position.set(0.205, 0.123, 0.0); panel.add(lampBack);
  flat(0.105, 0.105, 0.205, 0.123, lampTex, 0.0075);
  const placed = (m, x, y, z) => { m.position.set(x, y, z); return m; };
  // the radar scope: a rubber hood standing proud of the panel, the green tube deep inside
  {
    const hood = new THREE.Group(); hood.position.set(0, 0.115, 0);
    const HW = 0.15, HH = 0.10, HD = 0.07, T = 0.014;
    const rubber = mat(0x1a1c20, 0.05, 0.95);
    hood.add(placed(new THREE.Mesh(new THREE.BoxGeometry(HW, T, HD), rubber), 0, HH / 2 - T / 2, HD / 2));
    hood.add(placed(new THREE.Mesh(new THREE.BoxGeometry(HW, T, HD), rubber), 0, -HH / 2 + T / 2, HD / 2));
    hood.add(placed(new THREE.Mesh(new THREE.BoxGeometry(T, HH, HD), rubber), HW / 2 - T / 2, 0, HD / 2));
    hood.add(placed(new THREE.Mesh(new THREE.BoxGeometry(T, HH, HD), rubber), -HW / 2 + T / 2, 0, HD / 2));
    const rimFrame = new THREE.Mesh(new THREE.BoxGeometry(HW + 0.014, HH + 0.014, 0.01), slateMat); rimFrame.position.z = 0.003; hood.add(rimFrame);
    const scope = new THREE.Mesh(new THREE.CircleGeometry(0.047, 28), displayReferred(new THREE.MeshBasicMaterial(scopeTex ? { map: scopeTex } : { color: 0x06210f })));
    scope.position.z = 0.0085; hood.add(scope);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.005, 6, 28), steelMat); bezel.position.z = 0.0085; hood.add(bezel);
    panel.add(hood);
  }
  // left and right side panels (engine instruments / fuel and systems), angled in towards the pilot
  for (const [s, kind] of [[-1, 'eng'], [1, 'sys']]) {
    const g = new THREE.Group();
    g.position.set(s * 0.405, 0.0, 0.02);
    g.rotation.y = -s * 0.34;
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.37, 0.03), slateMat); bk.position.z = -0.018; g.add(bk);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.168, 0.226), displayReferred(new THREE.MeshBasicMaterial(sideTex(kind) ? { map: sideTex(kind) } : { color: 0x101319 })));
    face.position.set(0, 0.02, 0.001); g.add(face);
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

  // control surfaces from the flight model's surface positions (-1..1): + elevator = trailing edge up (nose up),
  // + aileron = roll right, + rudder = trailing edge right. The tailplane moves as one piece.
  const DEF = { e: 0.16, a: 0.3, r: 0.4, flap: 0.5 };
  function setSurfaces(surf) {
    if (!surf) return;
    const e = surf.e || 0, a = surf.a || 0, r = surf.r || 0, f = surf.flap || 0;
    surfaces.stabR.setAngle(-e * DEF.e); surfaces.stabL.setAngle(-e * DEF.e);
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
