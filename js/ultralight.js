// Procedural cartoon ULTRALIGHT (a Challenger / Kolb-style strut-braced high-wing two-stroke tractor): fabric-covered
// wing with ribs and rounded tips, a lofted pod with a bubble windscreen, V lift struts and cabane struts, a boom
// carrying a kingpost-braced tail, a two-blade wooden prop, fixed tricycle gear on tyres, plus a small instrument
// panel for the cockpit view.
//
// Body frame (three.js): +X right, +Y up, -Z forward. The origin sits 1.25 m above the ground when the aircraft is on
// its wheels; js/airframes.js describes the aerodynamics in the same coordinates (the centre of gravity is at
// (0, −0.12, −0.95)). Wing span 10 m, chord 1.6 m, leading edge at z = −1.55; the contact points live in airframes.js.

import * as THREE from 'three';
import { displayReferred } from './post.js';
import { loftBody, nacaHalf } from './loft.js';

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

const C3 = (hex) => new THREE.Color(hex);

// ---- fabric surface builder -----------------------------------------------------------------------------------
// A piece of a wing-like surface in its own frame: x = span (outward), y = up, z = chord (aft). The planform is given
// by chord(s) and zle(s); the section is a NACA thickness over a parabolic camber line. Vertex colours come from
// colorFn(s, u, side, bias) with side 0 = upper / 1 = lower and bias = -1/+1 telling which side of a colour break the
// vertex belongs to, so the ribs, the leading-edge band and the tip panels come out crisp (hard colour edges are
// made by doubling the vertices at the break).
function fabricSurface({ strips, chord, zle, yoff = () => 0, thick, camber = 0.04, u0 = 0, u1 = 1, uBreaks = [], nU = 14, color, origin = [0, 0, 0] }) {
  // chordwise stations (cosine spacing), doubled at the colour breaks
  const us = [];
  for (let k = 0; k <= nU; k++) {
    const t = k / nU;
    us.push({ u: u0 + (u1 - u0) * (1 - Math.cos(Math.PI * t)) / 2, bias: 0 });
  }
  for (const b of uBreaks) {
    if (b <= u0 || b >= u1) continue;
    // replace the nearest station by a doubled one exactly at the break
    let best = 0;
    for (let k = 1; k < us.length; k++) if (Math.abs(us[k].u - b) < Math.abs(us[best].u - b)) best = k;
    us.splice(best, 1, { u: b, bias: -1 }, { u: b, bias: +1 });
  }
  const ringDef = [];
  for (const q of us) ringDef.push({ u: q.u, side: 0, bias: q.bias });
  for (let k = us.length - 1; k >= 0; k--) ringDef.push({ u: us[k].u, side: 1, bias: -us[k].bias });
  const n = ringDef.length;
  const pos = [], col = [], idx = [];
  const point = (s, d) => {
    const c = chord(s), t = thick(s);
    const half = nacaHalf(d.u, t);
    const cam = camber * 4 * d.u * (1 - d.u);
    const h = (d.side === 0 ? half : -half * 0.7) + cam;
    return [s - origin[0], yoff(s) + h * c - origin[1], zle(s) + d.u * c - origin[2]];
  };
  for (const st of strips) {
    const rows = [st.s0, st.s1];
    const base = pos.length / 3;
    for (const s of rows) {
      for (const d of ringDef) {
        const p = point(s, d);
        pos.push(p[0], p[1], p[2]);
        const cc = color(s === st.s0 ? st.s0 + 1e-4 * Math.sign(st.s1 - st.s0) : st.s1 - 1e-4 * Math.sign(st.s1 - st.s0), d.u, d.side, d.bias, st);
        col.push(cc.r, cc.g, cc.b);
      }
    }
    const flip = st.s1 < st.s0;           // rows run inboard when the strip is listed tip-to-root
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      const A = base + j, Cc = base + j2, B = base + n + j, D = base + n + j2;
      if (flip) idx.push(A, B, Cc, Cc, B, D); else idx.push(A, Cc, B, Cc, D, B);
    }
    // end caps (flat, own vertices so they shade flat)
    for (let e = 0; e < 2; e++) {
      const s = rows[e];
      const ci = pos.length / 3;
      let cx = 0, cy = 0, cz = 0, cr = 0, cg = 0, cb = 0;
      const rb = base + e * n;
      for (let j = 0; j < n; j++) { cx += pos[(rb + j) * 3]; cy += pos[(rb + j) * 3 + 1]; cz += pos[(rb + j) * 3 + 2]; cr += col[(rb + j) * 3]; cg += col[(rb + j) * 3 + 1]; cb += col[(rb + j) * 3 + 2]; }
      pos.push(cx / n, cy / n, cz / n); col.push(cr / n, cg / n, cb / n);
      const first = pos.length / 3;
      for (let j = 0; j < n; j++) { pos.push(pos[(rb + j) * 3], pos[(rb + j) * 3 + 1], pos[(rb + j) * 3 + 2]); col.push(col[(rb + j) * 3], col[(rb + j) * 3 + 1], col[(rb + j) * 3 + 2]); }
      // the outward direction of the cap is along +span at the larger-s end
      const outward = (e === 1) === (st.s1 > st.s0) ? 1 : -1;
      for (let j = 0; j < n; j++) {
        const j2 = (j + 1) % n;
        // ring order is upper LE→TE then lower TE→LE; seen from +x that is clockwise
        if (outward > 0) idx.push(ci, first + j2, first + j); else idx.push(ci, first + j, first + j2);
      }
      void s;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// strip boundaries along the span: ribs every `pitch` metres (a narrow tape strip each), inside [a, b]
function ribStrips(a, b, pitch, tape = 0.022) {
  const out = [];
  const lo = Math.min(a, b), hi = Math.max(a, b);
  let cur = lo;
  for (let r = Math.ceil(lo / pitch) * pitch; r <= hi + 1e-6; r += pitch) {
    if (r - tape > cur + 1e-4) out.push({ s0: cur, s1: Math.min(r - tape, hi), rib: false });
    const t0 = Math.max(r - tape, lo), t1 = Math.min(r + tape, hi);
    if (t1 > t0 + 1e-4) out.push({ s0: t0, s1: t1, rib: true });
    cur = Math.max(cur, r + tape);
  }
  if (cur < hi - 1e-4) out.push({ s0: cur, s1: hi, rib: false });
  return out;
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

  const white = mat(0xf4f1ea, 0.05, 0.5);
  const red = mat(0xe0453a, 0.05, 0.5);
  const tube = mat(0xc9ced6, 0.75, 0.3);
  const dark = mat(0x2b2f36, 0.4, 0.6);
  const tire = mat(0x1b1d20, 0.1, 0.9);
  const wire = new THREE.MeshBasicMaterial({ color: 0x2f333a });
  // doped polyester fabric: vertex colours, with a little glow-through so the shaded side does not go muddy
  const fabric = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.02, roughness: 0.62, emissive: 0x2a1a00 });

  const FAB = {
    yellow: C3(0xffc93c), yellowLow: C3(0xf6dfa0), tape: C3(0xd99a1c), red: C3(0xe0453a), redTape: C3(0xa82f28),
    white: C3(0xf4f1ea), whiteLow: C3(0xe3dfd5), grey: C3(0xdedad0),
  };

  // ================================================================ wing (span 10 m, chord 1.6 m, round tips)
  const WING_Y = 0.85, WING_LE = -1.55, CHORD = 1.6, SPAN = 10, HALF = SPAN / 2;
  const TIP0 = 4.1;                                                   // the planform starts rounding off here
  const wingChord = (s) => {
    const a = Math.abs(s);
    if (a <= TIP0) return CHORD;
    const x = Math.min(1, (a - TIP0) / (HALF - TIP0));
    return CHORD * (0.28 + 0.72 * Math.sqrt(Math.max(0, 1 - x * x)));
  };
  const wingZle = (s) => WING_LE + (CHORD - wingChord(s)) * 0.45;       // rounded tip: trailing edge stays nearly straight
  const wingThick = () => 0.085;
  const AIL0 = 2.05, AIL1 = 4.15, HINGE = 0.76;                         // aileron span and hinge position (fraction of chord)
  const wingBase = WING_Y + 0.075 * CHORD;                              // underside of the wing sits at WING_Y
  function wingColor(s, u, side, bias, st) {
    const a = Math.abs(s);
    if (a > 4.78) return side ? FAB.whiteLow : FAB.white;               // white tip panels
    if (side === 1) return st && st.rib ? FAB.tape.clone().lerp(FAB.white, 0.5) : FAB.yellowLow;
    const redLE = u < 0.15 || (u === 0.15 && bias < 0);
    if (redLE) return st && st.rib ? FAB.redTape : FAB.red;
    return st && st.rib ? FAB.tape : FAB.yellow;
  }
  const wingArgs = { chord: wingChord, zle: wingZle, yoff: () => wingBase, thick: wingThick, camber: 0.045, uBreaks: [0.15], color: wingColor };
  const wingMeshes = [];
  const ailerons = [];
  for (const sgn of [-1, 1]) {
    const flipS = (st) => (sgn > 0 ? st : { s0: -st.s1, s1: -st.s0, rib: st.rib });
    const mk = (a, b, uMax, nUc) => {
      const strips = ribStrips(a, b, 0.45).map((st) => (sgn > 0 ? st : { s0: -st.s0, s1: -st.s1, rib: st.rib }));
      return new THREE.Mesh(fabricSurface({ ...wingArgs, strips, u1: uMax, nU: nUc }), fabric);
    };
    void flipS;
    // root to aileron start: whole chord; aileron span: wing only up to the hinge; tip: whole chord
    wingMeshes.push(mk(0, AIL0 - 0.02, 1, 16), mk(AIL0 - 0.02, AIL1 + 0.02, HINGE, 12), mk(AIL1 + 0.02, HALF, 1, 16));
    // the aileron: hinged at 76 % chord, from its own origin so the pivot rotates about the hinge line
    const sc = (AIL0 + AIL1) / 2 * sgn;
    const hingeY = wingBase + 0.002;
    const hingeZ = WING_LE + HINGE * CHORD;
    const ailGeo = fabricSurface({
      chord: () => CHORD * (1 - HINGE), zle: () => WING_LE + HINGE * CHORD, yoff: () => wingBase, thick: wingThick, camber: 0.0,
      u0: 0, u1: 1, nU: 6, uBreaks: [],
      strips: ribStrips(AIL0, AIL1, 0.45).map((st) => (sgn > 0 ? st : { s0: -st.s0, s1: -st.s1, rib: st.rib })),
      color: (s, u, side, bias, st) => (side ? FAB.whiteLow : (st && st.rib ? FAB.redTape : FAB.red)),
      origin: [0, hingeY, hingeZ],
    });
    // the aileron piece is a trailing-edge slice: remap the chord so that u = 0 is the hinge line (see fabricSurface:
    // it measures u along chord() from zle()), so the section is a thin tapered flap
    const ail = new THREE.Mesh(ailGeo, fabric);
    const pivot = new THREE.Group();
    pivot.position.set(0, hingeY, hingeZ);
    pivot.add(ail);
    bodyGroup.add(pivot);
    ailerons.push({ s: sgn, pivot });
    void sc;
  }
  for (const m of wingMeshes) bodyGroup.add(m);
  // wing-tip bows (rounded white caps already come from the tip panel) + leading-edge tape is in the vertex colours

  // ================================================================ pod (seat shell) + nose cowl
  const podSt = [
    // z, half-width, top, bottom, squareness
    [-2.05, 0.30, 0.16, -0.46, 2.3],
    [-1.70, 0.40, 0.12, -0.72, 2.2],
    [-1.40, 0.48, 0.06, -0.88, 2.2],
    [-1.05, 0.52, -0.02, -0.96, 2.2],
    [-0.65, 0.52, -0.05, -0.96, 2.2],
    [-0.30, 0.47, -0.04, -0.90, 2.2],
    [0.10, 0.35, 0.00, -0.72, 2.1],
    [0.50, 0.20, 0.03, -0.42, 2.0],
    [0.80, 0.09, 0.06, -0.20, 2.0],
  ];
  const pod = new THREE.Mesh(loftBody(podSt, { n: 28, sub: 5, capEnd: true }), white);
  shellGroup.add(pod);
  for (const side of [0, 1]) {
    const th0 = side ? Math.PI - 0.16 : -0.16, th1 = side ? Math.PI + 0.16 : 0.16;
    const stripe = new THREE.Mesh(loftBody(podSt, { zA: -1.5, zB: 0.45, th0, th1, n: 4, sub: 5, grow: 0.01 }), red);
    shellGroup.add(stripe);
  }
  const cowlSt = [
    [-2.64, 0.17, 0.05, -0.29, 2.2],
    [-2.52, 0.25, 0.13, -0.37, 2.3],
    [-2.28, 0.31, 0.19, -0.43, 2.4],
    [-2.00, 0.33, 0.20, -0.45, 2.4],
  ];
  const cowl = new THREE.Mesh(loftBody(cowlSt, { n: 24, sub: 4, capEnd: true }), red);
  bodyGroup.add(cowl);
  // cooling-air inlet slot + the stack of the exhaust the particle effects come out of
  const inlet = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.02), dark);
  inlet.position.set(0, -0.09, -2.655);
  bodyGroup.add(inlet);
  bodyGroup.add(bar([0.20, -0.30, -2.3], [0.28, -0.42, -2.0], 0.05, dark, 8));
  const exhaustTip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.12, 8), dark);
  exhaustTip.position.set(0.30, -0.44, -1.93);
  exhaustTip.rotation.x = Math.PI / 2 - 0.35;
  bodyGroup.add(exhaustTip);

  // windscreen bubble over the pilot
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
    new THREE.MeshStandardMaterial({ color: 0x9fd8ff, metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.38, side: THREE.DoubleSide })
  );
  bubble.scale.set(0.5, 0.62, 0.95);
  bubble.position.set(0, -0.05, -1.05);
  shellGroup.add(bubble);

  // pilot (head + shoulders, visible through the bubble) with a control stick between the knees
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
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.04), mat(0x15181c, 0.3, 0.2));
  goggles.position.set(0, 0.4, -0.8);
  shellGroup.add(goggles);
  shellGroup.add(bar([0, -0.55, -1.05], [0, -0.05, -1.0], 0.02, dark, 6));

  // ================================================================ engine + propeller (tractor, 2-blade wood)
  const spinnerPts = [[0.001, 0], [0.04, 0.05], [0.085, 0.14], [0.12, 0.24], [0.125, 0.3]].map(([r, y]) => new THREE.Vector2(r, y));
  const spinner = new THREE.Mesh(new THREE.LatheGeometry(spinnerPts, 14), white);
  spinner.rotation.x = -Math.PI / 2;                 // tip towards -z
  spinner.position.set(0, -0.12, -2.64);
  bodyGroup.add(spinner);
  const prop = new THREE.Group();
  prop.position.set(0, -0.12, -2.68);
  const bladeMat = mat(0x8a5c34, 0.1, 0.5);
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.06, 0.1); bladeShape.lineTo(0.06, 0.1);
  bladeShape.quadraticCurveTo(0.075, 0.45, 0.05, 0.8);
  bladeShape.quadraticCurveTo(0, 0.84, -0.05, 0.8);
  bladeShape.quadraticCurveTo(-0.07, 0.45, -0.06, 0.1);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.022, bevelEnabled: false, curveSegments: 5 });
  bladeGeo.translate(0, 0, -0.011);
  for (const k of [0, 1]) {
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.rotation.set(0, 0.32, k * Math.PI);          // pitch (about the blade axis) and the opposite blade
    const holder = new THREE.Group();
    holder.rotation.z = k * Math.PI;
    blade.rotation.set(0, 0.32, 0);
    holder.add(blade);
    prop.add(holder);
  }
  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12), dark);
  hubCap.rotation.x = Math.PI / 2;
  prop.add(hubCap);
  bodyGroup.add(prop);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.82, 28), discMat);
  disc.position.copy(prop.position);
  bodyGroup.add(disc);

  // ================================================================ struts and wires
  for (const s of [-1, 1]) {
    // cabane struts sit wide, so from the seat they frame the view like A-pillars
    bodyGroup.add(bar([s * 0.42, -0.10, -1.55], [s * 0.5, WING_Y, WING_LE + 0.12], 0.025, tube));
    bodyGroup.add(bar([s * 0.42, -0.04, -0.3], [s * 0.5, WING_Y, WING_LE + 1.15], 0.025, tube));
    // V lift struts (front and rear) from the pod's lower rail to the wing at 2.7 m span, with a jury strut between
    bodyGroup.add(bar([s * 0.45, -0.55, -0.95], [s * 2.7, WING_Y - 0.01, WING_LE + 0.25], 0.035, tube));
    bodyGroup.add(bar([s * 0.45, -0.55, -0.95], [s * 2.7, WING_Y - 0.01, WING_LE + 1.2], 0.035, tube));
    bodyGroup.add(bar([s * 1.5, 0.12, WING_LE + 0.32], [s * 1.62, 0.12, WING_LE + 0.82], 0.014, tube, 6));
    // fixed flying / landing wires from the tail boom up to the fin top and out to the stab
    bodyGroup.add(bar([s * 0.02, 1.58, 4.42], [s * 1.25, 0.56, 4.28], 0.008, wire, 4));
  }

  // ================================================================ tail boom + tail surfaces
  const BOOM_A = [0, 0.05, 0.25], BOOM_B = [0, 0.55, 4.6];
  bodyGroup.add(bar(BOOM_A, BOOM_B, 0.075, tube, 10));
  bodyGroup.add(bar([0, WING_Y - 0.02, WING_LE + CHORD], [0, 1.55, 4.38], 0.012, wire, 4));   // wing-to-fin-top wire
  bodyGroup.add(bar([0, 1.58, 4.42], [0, 0.55, 3.95], 0.012, wire, 4));                       // fin brace

  const tailColor = (s, u, side, bias, st) => (side ? FAB.yellowLow : (st && st.rib ? FAB.tape : FAB.yellow));
  const redColor = (s, u, side, bias, st) => (side ? FAB.redTape : (st && st.rib ? FAB.redTape : FAB.red));
  // the fin and rudder are stood on edge, so both of their faces are 'upper' as far as the colours go
  const finColor = (s, u, side, bias, st) => (st && st.rib ? FAB.tape : FAB.yellow);
  const rudColor = (s, u, side, bias, st) => (st && st.rib ? FAB.redTape : FAB.red);
  // stabiliser: fixed 0.55 m, elevator hinged behind it (0.4 m); rounded tips
  const stabHalf = 1.4;
  const stabChord = (s) => 0.55 * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, Math.abs(s) - 0.9) / (stabHalf - 0.9), 2))));
  const stab = new THREE.Mesh(fabricSurface({
    chord: stabChord, zle: (s) => 4.625 - stabChord(s), yoff: () => 0.55, thick: () => 0.07, camber: 0, uBreaks: [], nU: 8, color: tailColor,
    strips: ribStrips(-stabHalf, stabHalf, 0.4),
  }), fabric);
  bodyGroup.add(stab);
  const elevator = new THREE.Group();
  elevator.position.set(0, 0.55, 4.64);
  const elevHalf = 1.32;
  const elevChord = (s) => 0.4 * (0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(s) / elevHalf, 6))));
  elevator.add(new THREE.Mesh(fabricSurface({
    chord: elevChord, zle: () => 0, yoff: () => 0, thick: () => 0.06, camber: 0, uBreaks: [], nU: 6, color: redColor,
    strips: ribStrips(-elevHalf, elevHalf, 0.4),
  }), fabric));
  bodyGroup.add(elevator);
  // fin (fixed) + rudder (hinged), built as spans along local x then stood up
  const FIN_H = 1.05, FIN_Y = 0.56, HINGE_Z = 4.7;
  const finGeo = fabricSurface({
    chord: (s) => { const x = s / FIN_H; return (HINGE_Z - (3.95 + 0.32 * x)) * (x > 0.85 ? Math.sqrt(Math.max(0.05, 1 - Math.pow((x - 0.85) / 0.15, 2))) * 0.6 + 0.4 : 1); },
    zle: (s) => { const x = s / FIN_H; const c = (HINGE_Z - (3.95 + 0.32 * x)) * (x > 0.85 ? Math.sqrt(Math.max(0.05, 1 - Math.pow((x - 0.85) / 0.15, 2))) * 0.6 + 0.4 : 1); return HINGE_Z - c; },
    yoff: () => 0, thick: () => 0.07, camber: 0, uBreaks: [], nU: 8, color: finColor,
    strips: ribStrips(0, FIN_H, 0.35),
  });
  finGeo.rotateZ(Math.PI / 2);                       // span -> up
  const fin = new THREE.Mesh(finGeo, fabric);
  fin.position.set(0, FIN_Y, 0);
  bodyGroup.add(fin);
  const rudder = new THREE.Group();
  rudder.position.set(0, FIN_Y, HINGE_Z + 0.015);
  const rudGeo = fabricSurface({
    chord: (s) => 0.42 * (0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - Math.pow(s / (FIN_H + 0.04), 6)))), zle: () => 0, yoff: () => 0, thick: () => 0.06, camber: 0, uBreaks: [], nU: 6,
    color: rudColor, strips: ribStrips(0, FIN_H, 0.35),
  });
  rudGeo.rotateZ(Math.PI / 2);
  rudder.add(new THREE.Mesh(rudGeo, fabric));
  bodyGroup.add(rudder);

  // ================================================================ lights
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2aff55 }));
  navR.position.set(HALF - 0.02, WING_Y + 0.12, WING_LE + 0.72);
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 }));
  navL.position.set(-HALF + 0.02, WING_Y + 0.12, WING_LE + 0.72);
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), beaconMat);
  beacon.position.set(0, 1.64, 4.4);
  bodyGroup.add(navR, navL, beacon);

  // ================================================================ fixed tricycle gear (wheel bottoms at y = -1.25)
  function wheel(x, z, r, legTop, { fork = false } = {}) {
    const g = new THREE.Group();
    const cy = -1.25 + r;
    const tyre = new THREE.Mesh(new THREE.TorusGeometry(r - 0.045, 0.058, 10, 20), tire);
    tyre.rotation.y = Math.PI / 2;
    tyre.position.set(x, cy, z);
    g.add(tyre);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.1, 12), white);
    hub.rotation.z = Math.PI / 2;
    hub.position.copy(tyre.position);
    g.add(hub);
    if (fork) {
      for (const d of [-1, 1]) g.add(bar([legTop[0], legTop[1] - 0.5, legTop[2]], [x + d * 0.06, cy, z], 0.02, tube, 6));
      g.add(bar(legTop, [legTop[0], legTop[1] - 0.5, legTop[2]], 0.035, tube));
    } else {
      // sprung leg angled out to the axle, with a short brace
      g.add(bar(legTop, [x, cy, z], 0.035, tube));
      g.add(bar([legTop[0] * 0.2, legTop[1] + 0.12, legTop[2] - 0.05], [x * 0.95, cy + 0.12, z], 0.018, tube, 6));
    }
    gearGroup.add(g);
  }
  wheel(0, -1.95, 0.18, [0, -0.45, -2.05], { fork: true });
  wheel(-0.9, -0.55, 0.22, [-0.3, -0.62, -0.75]);
  wheel(0.9, -0.55, 0.22, [0.3, -0.62, -0.75]);
  gearGroup.add(bar([-0.9, -1.03, -0.55], [0.9, -1.03, -0.55], 0.025, tube));

  // ================================================================ cockpit (F1): small instrument panel with the gauge canvas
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
      displayReferred(new THREE.MeshBasicMaterial({ map: gaugeTexture })));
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
