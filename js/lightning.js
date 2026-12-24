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
// The COCKPIT is modelled from reference photographs of the Lightning F.6 office: a matt-black instrument panel with the
// hooded radar scope at top centre (under the glare shield), the large flight-instrument block below it (this is the live
// gauge canvas), a 3x3 cluster of small round dials, a lamp matrix, left and right side panels, a heavy windscreen frame
// with a flat front panel, a thick canopy rim with a yellow-and-black stripe, the throttle box on the left console
// (two levers) and a slatted white vent grille with a toggle-switch panel on the right, and mirrors on the windscreen arch.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loftBody, ringPointsAt } from './loft.js';
import { displayReferred } from './post.js';
import { mat, barBetween } from './jet.js';
import { buildModel } from './meshkit.js';
import LIGHTNING_MODEL from './models/lightning.js';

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

  const whiteMat = mat(0xf3f5f8, 0.1, 0.45);
  const darkMat = mat(0x23272e, 0.5, 0.5);
  const inkMat = mat(0x14161a, 0.1, 0.92);
  const steelMat = mat(0x8a909a, 0.85, 0.3);
  const yellowMat = mat(0xf2c21b, 0.1, 0.5);

  // canopy frame as the pilot sees it. Stations: z, half-width, top, sill, squareness
  const SILL = 1.12;
  const CAN = [
    [-3.95, 0.50, 1.14], [-3.70, 0.51, 1.40], [-3.45, 0.52, 1.62], [-3.20, 0.52, 1.76], [-2.85, 0.52, 1.84],
    [-2.40, 0.52, 1.86], [-1.95, 0.50, 1.82], [-1.45, 0.46, 1.70], [-1.00, 0.38, 1.50], [-0.65, 0.26, 1.30], [-0.45, 0.10, 1.20],
  ].map(([z, hw, top]) => [z, hw, top, 2 * SILL - top, 2.3]);
  const CAN_BOWS = [[-3.93, 0.04], [-3.20, 0.044], [-1.95, 0.028], [-0.90, 0.028]];
  const PILLAR_TH = 0.95, PILLAR_Z0 = -3.93, PILLAR_Z1 = -3.2;
  const frameMat = mat(0x20242b, 0.4, 0.5);
  const bowTube = (z, r, grow, m = frameMat) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ringPointsAt(CAN, z, 0, Math.PI, 14, grow)), 24, r, 8, false), m);
  const railTube = (th, z0, z1, r, grow, step = 0.4, m = frameMat) => {
    const pts = [];
    for (let z = z0; z < z1 - 1e-6; z += step) pts.push(ringPointsAt(CAN, z, th, th + 0.0001, 1, grow)[0]);
    pts.push(ringPointsAt(CAN, z1, th, th + 0.0001, 1, grow)[0]);
    return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 8, false), m);
  };

  // ---- moving surfaces (hinge lines come from the model); the tailplane moves as one piece
  const hinge = (node) => ({ setAngle: (a) => { node.quaternion.setFromAxisAngle(node.userData.axis, a); } });
  const surfaces = {
    ailL: hinge(N.aileronL), ailR: hinge(N.aileronR), flapL: hinge(N.flapL), flapR: hinge(N.flapR), rudder: hinge(N.rudder),
    stabL: { setAngle: (a) => { N.stabL.rotation.x = a; } }, stabR: { setAngle: (a) => { N.stabR.rotation.x = a; } },
  };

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
    // t: 0 = down, 1 = up. Mains swing outwards to lie flat in the wing, the nose wheel folds aft.
    for (const u of gearUnits) {
      if (u.kind === 'nose') u.group.rotation.set(-t * 1.45, 0, 0);
      else u.group.rotation.set(0, 0, u.side * t * 1.52);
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
