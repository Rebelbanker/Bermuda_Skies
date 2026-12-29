// Cartoon POWERED PARAGLIDER: a ram-air wing, its lines, and a pilot in a harness with a caged pusher motor on his back.
// Everything solid is modelled in Blender (tools/blender/paraglider.py -> js/models/paraglider.js); this file moves it.
//
// The flight model (js/flightModel.js, airframe PPG in js/airframes.js) flies the canopy and the
// pilot as two bodies joined by the lines, so this visual just puts them where the physics has them:
// the root follows the pilot, the canopy group is placed from the canopy body's pose relative to the
// pilot, and the cloth is bent per frame for the brakes (trailing edge pulled down) and collapses
// (tips folding under, the leading edge tucking in a frontal).
//
// Body frame (three.js): +X right, +Y up, -Z forward. The origin is the pilot's seat, 0.95 m above
// the ground when standing. The canopy's own origin is the top of its arc.

import * as THREE from 'three';
import { displayReferred } from './post.js';
import { varioBrick } from './gauges.js';
import { PPG_R, PPG_ARC, PPG_CHORD, PPG_TIP_CHORD } from './airframes.js';
import { qRotateInv } from './math3d.js';
import { buildModel } from './meshkit.js';
import PARAGLIDER_MODEL from './models/paraglider.js';

function mat(color, metalness = 0.1, roughness = 0.6, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

const UP = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

// unit-height cylinder; stretch it between two points with setBar()
function makeBar(r, material, seg = 5) {
  return new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, seg), material);
}
function setBar(m, a, b) {
  _d.subVectors(b, a);
  const L = _d.length();
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.scale.set(1, Math.max(L, 1e-3), 1);
  m.quaternion.setFromUnitVectors(UP, _d.multiplyScalar(1 / Math.max(L, 1e-6)));
}

// ---- wing ---------------------------------------------------------------------------------------
// The same arc, chords and sweep as the physics canopy (airframes.js), with the tips rounded off. These three
// functions must match chord(), lead() and thick() in tools/blender/paraglider.py.
export const CANOPY = { R: PPG_R, arc: PPG_ARC, chord: PPG_CHORD, tipChord: PPG_TIP_CHORD };
const fullChord = (f) => CANOPY.tipChord + (CANOPY.chord - CANOPY.tipChord) * Math.sqrt(Math.max(0, 1 - f * f));
const chordAt = (f) => {
  const k = Math.max(0, (Math.min(1, Math.abs(f)) - 0.9) / 0.1);
  return fullChord(f) * (0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - k * k)));
};
const leAt = (f) => -0.32 * fullChord(f) + 0.12 * f * f + (fullChord(f) - chordAt(f)) * 0.55;
const thickAt = (u) => Math.max(0, 0.17 * (1.3 * Math.sqrt(u) - 0.3 * u - 0.95 * u * u));

// banded shading like the rest of the aircraft (js/look.js), kept here because the cloth also glows with the light behind it
function clothMaterial() {
  const ramp = new THREE.DataTexture(new Uint8Array([140, 215, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  const m = new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide, gradientMap: ramp });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * 0.40;');
  };
  return m;
}

// The Blender wing comes as one piece per colour: join them into one mesh with vertex colours, and work out where on the
// wing each vertex sits (span station f, chord fraction u, the arc's up direction) so the cloth can be bent.
function buildCanopy(node) {
  const pos = [], nor = [], col = [], idx = [], meta = [];
  node.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.getAttribute('position'), n = o.geometry.getAttribute('normal'), ix = o.geometry.index, c = o.material.color;
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      pos.push(x, y, z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b);
      const phi = Math.atan2(x, y + CANOPY.R), f = Math.max(-1, Math.min(1, phi / CANOPY.arc));
      meta.push({ f, u: Math.max(0, Math.min(1, (z - leAt(f)) / chordAt(f))), nx: Math.sin(phi), ny: Math.cos(phi) });
    }
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    o.geometry.dispose(); o.material.dispose();
  });
  // vertices doubled at a colour break share their normal, so only the ribs show as creases
  // (the outline's copy of the wing is smooth all over, or it would split open along the ribs)
  const weld = new Map(), all = new Map(), groups = [];
  for (let i = 0; i < pos.length / 3; i++) {
    const at = `${pos[i * 3].toFixed(3)},${pos[i * 3 + 1].toFixed(3)},${pos[i * 3 + 2].toFixed(3)}`;
    const key = `${at},${Math.round(nor[i * 3] * 6)},${Math.round(nor[i * 3 + 1] * 6)},${Math.round(nor[i * 3 + 2] * 6)}`;
    if (!weld.has(key)) weld.set(key, []);
    weld.get(key).push(i);
    if (!all.has(at)) all.set(at, []);
    all.get(at).push(i);
  }
  for (const g of weld.values()) if (g.length > 1) groups.push(g);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, clothMaterial());
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', g.getAttribute('position'));
  hull.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  hull.setIndex(g.index);
  mesh.userData.hullGeometry = hull;
  const spots = [...all.values()];
  mesh.frustumCulled = false;                 // the cloth moves away from its rest-pose bounds
  function refreshNormals() {
    g.computeVertexNormals();
    const a = g.getAttribute('normal').array, h = hull.getAttribute('normal');
    average(spots, a, h.array);
    h.needsUpdate = true;
    average(groups, a, a);
  }
  return { mesh, meta, base: Float32Array.from(pos), refreshNormals };
}

function average(groups, from, to) {
  for (const grp of groups) {
    let x = 0, y = 0, z = 0;
    for (const i of grp) { x += from[i * 3]; y += from[i * 3 + 1]; z += from[i * 3 + 2]; }
    const L = Math.hypot(x, y, z) || 1;
    for (const i of grp) { to[i * 3] = x / L; to[i * 3 + 1] = y / L; to[i * 3 + 2] = z / L; }
  }
}

// a point of the wing where a line is tied on
function tie(f, u) {
  const phi = f * CANOPY.arc, nx = Math.sin(phi), ny = Math.cos(phi), c = chordAt(f), yl = -thickAt(u) * c * 0.25;
  return { f, u, nx, ny, base: new THREE.Vector3(CANOPY.R * nx + nx * yl, CANOPY.R * ny - CANOPY.R + ny * yl, leAt(f) + u * c), p: new THREE.Vector3() };
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Bend the cloth: brakes pull the trailing edge down (outer cells most); a collapsed side folds its
// tip down and under, flapping; a frontal tucks the leading edge in. Returns the offset of a point
// at span station f / chord fraction u (used for the line attachment points too).
function deform(out, x, y, z, m, w, t) {
  const side = m.f >= 0 ? 1 : -1;
  const af = Math.abs(m.f);
  const brake = side > 0 ? w.brakeR : w.brakeL;
  const col = side > 0 ? w.collapseR : w.collapseL;
  // brakes: trailing edge down along the arc normal
  const bw = brake * Math.pow(af, 0.6) * sstep(0.5, 1, m.u) * 0.75;
  x -= m.nx * bw; y -= m.ny * bw;
  if (col > 0.01) {
    // the outer part of the wing (more of it, the bigger the collapse) folds down and inwards
    const fold = 1 - 0.85 * col;
    const g = sstep(fold, Math.min(1, fold + 0.25), af) * col;
    if (g > 0) {
      const xf = side * CANOPY.R * Math.sin(fold * CANOPY.arc);
      x = xf + (x - xf) * (1 - 0.55 * g);
      y -= g * (1.6 + 0.4 * Math.sin(t * 9 + af * 7));
      z += g * 0.3 * Math.sin(t * 7 + m.u * 4);
    }
  }
  const frontal = Math.min(w.collapseL, w.collapseR);
  if (frontal > 0.05) {
    const g = (1 - sstep(0, 0.5, m.u)) * frontal;
    y -= g * 1.1; z += g * 0.9;
  }
  return out.set(x, y, z);
}

// ---- poses ----------------------------------------------------------------------------------------
const ARM = 0.33, FORE = 0.29, GRIP = 0.03, THIGH = 0.43, SHIN = 0.43;       // bone lengths, as in tools/blender/paraglider.py
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
const _k = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();

// point a limb (modelled hanging down, -y, with its front towards -z) from a to b, its front turned towards `front`
function aim(node, a, b, front) {
  _y.subVectors(a, b).normalize();
  _z.copy(front).addScaledVector(_y, -front.dot(_y)).negate().normalize();
  _x.crossVectors(_y, _z);
  node.position.copy(a);
  node.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
// two-bone reach from a towards b: writes the middle joint into `mid`, bent towards `bend`; b is pulled in if out of reach
function reach(a, b, l1, l2, bend, mid) {
  _u.subVectors(b, a);
  let d = _u.length();
  _u.multiplyScalar(1 / Math.max(d, 1e-5));
  const dMax = (l1 + l2) * 0.998;
  if (d > dMax) { d = dMax; b.copy(a).addScaledVector(_u, d); }
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  _w.copy(bend).addScaledVector(_u, -bend.dot(_u)).normalize();
  return mid.copy(a).addScaledVector(_u, along).addScaledVector(_w, Math.sqrt(Math.max(0, l1 * l1 - along * along)));
}

export function createParaglider() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();       // (none: feet)
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);
  const { nodes: N } = buildModel(PARAGLIDER_MODEL);

  // ---- canopy (placed every frame from the canopy body's pose; starts overhead) ----
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 7.0, -0.14);
  const { mesh: canopy, meta, base, refreshNormals } = buildCanopy(N.canopy);
  canopyGroup.add(canopy);
  bodyGroup.add(canopyGroup);
  const posAttr = canopy.geometry.getAttribute('position');
  let lastWing = '';

  // ---- pilot + paramotor (they swing about the hang points) ----
  const swing = new THREE.Group();
  swing.position.set(0, 0.85, 0);           // pivot: carabiners
  bodyGroup.add(swing);
  const P = new THREE.Group();              // pilot in harness coordinates (relative to the pivot)
  P.position.set(0, -0.85, 0);
  swing.add(P);
  P.add(N.pilot);
  const headGroup = N.head, prop = N.prop;
  const frameMat = mat(0xc9ced6, 0.8, 0.3);

  // chest vario / GPS on a short stalk off the reserve container: ALT, SPEED, VS (js/gauges.js)
  const varioCanvas = document.createElement('canvas');
  varioCanvas.width = 384; varioCanvas.height = 256;
  const varioTex = new THREE.CanvasTexture(varioCanvas);
  varioTex.colorSpace = THREE.SRGBColorSpace;
  const vario = new THREE.Group();
  vario.position.set(0, 0.73, -0.5);
  vario.rotation.x = -0.4;
  vario.scale.setScalar(0.88);
  vario.add(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.115, 0.03), mat(0x23272d, 0.3, 0.6)));
  const varioFace = new THREE.Mesh(new THREE.PlaneGeometry(0.155, 0.103), displayReferred(new THREE.MeshBasicMaterial({ map: varioTex })));
  varioFace.position.z = 0.0165;
  vario.add(varioFace);
  P.add(vario);
  const stalk = makeBar(0.011, frameMat, 5);
  setBar(stalk, new THREE.Vector3(0, 0.47, -0.1), new THREE.Vector3(0, 0.7, -0.49));
  P.add(stalk);
  let varioSince = 1, inCockpit = false;
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.63, 36), discMat);
  disc.position.copy(prop.position);
  P.add(disc);

  // beacon (strobe on top of the hoop)
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), beaconMat);
  beacon.position.set(0, 1.27, 0.62);
  P.add(beacon);

  // ---- limbs: joints in harness coordinates ----
  const arms = [-1, 1].map((sd) => ({
    sd, upper: N[sd < 0 ? 'upperL' : 'upperR'], fore: N[sd < 0 ? 'foreL' : 'foreR'],
    shoulder: new THREE.Vector3(sd * 0.2, 0.60, 0.10), hand: new THREE.Vector3(), elbow: new THREE.Vector3(),
    bend: new THREE.Vector3(sd * 0.75, -1, 0.35), inward: new THREE.Vector3(-sd * 0.15, 0.35, -1),
    pulley: new THREE.Vector3(sd * 0.292, 1.08, 0.055),
  }));
  const legs = [-1, 1].map((sd) => ({
    sd, thigh: N[sd < 0 ? 'thighL' : 'thighR'], shin: N[sd < 0 ? 'shinL' : 'shinR'], boot: N[sd < 0 ? 'bootL' : 'bootR'],
    hip: new THREE.Vector3(sd * 0.10, 0.0, 0.0), knee: new THREE.Vector3(), foot: new THREE.Vector3(),
  }));

  // ---- lines: every segment is one instance of a thin bar (a single draw call) ----
  // each side has A, B and C lines from their own riser; each main line forks in two under the wing. The brake line runs
  // from the toggle through a pulley on the rear riser and fans out along the trailing edge.
  const ROWS = [{ u: 0.10, z: -0.075, c: 0xb8323e }, { u: 0.34, z: -0.02, c: 0x404650 }, { u: 0.60, z: 0.04, c: 0x27518f }];
  const FORKS = [[0.07, 0.24], [0.41, 0.58], [0.75, 0.92]];
  const FAN = [0.34, 0.54, 0.74, 0.91];
  const mains = [], ties = [];
  const addTie = (f, u) => { const t = tie(f, u); ties.push(t); return t; };
  for (const sd of [-1, 1]) for (const r of ROWS) for (const [fa, fb] of FORKS) {
    mains.push({ from: new THREE.Vector3(sd * 0.302, 1.27, r.z), a: addTie(sd * fa, r.u), b: addTie(sd * fb, r.u), color: r.c });
  }
  const brakeFans = arms.map((A) => ({ arm: A, ties: FAN.map((f) => addTie(A.sd * f, 0.995)) }));
  const nLines = mains.length * 3 + brakeFans.length * (2 + FAN.length);
  const lineMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff }), nLines);
  lineMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  lineMesh.frustumCulled = false;
  {
    let i = 0;
    const c = new THREE.Color();
    for (const m of mains) for (let k = 0; k < 3; k++) lineMesh.setColorAt(i++, c.setHex(m.color));
    while (i < nLines) lineMesh.setColorAt(i++, c.setHex(0xe86a1c));
  }
  bodyGroup.add(lineMesh);
  const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Vector3();
  function setLine(i, a, b, r) {
    _d.subVectors(b, a);
    const L = Math.max(_d.length(), 1e-4);
    _q.setFromUnitVectors(UP, _d.multiplyScalar(1 / L));
    lineMesh.setMatrixAt(i, _m.compose(_c.addVectors(a, b).multiplyScalar(0.5), _q, _s.set(r, L, r)));
  }

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), joint = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();
  const FRONT = new THREE.Vector3(0, 0, -1), KNEE = new THREE.Vector3(0, 0.25, -1);
  let propAngle = 0, runPhase = 0, clock = 0;

  // harness coordinates -> bodyGroup coordinates (through the swing pivot)
  function toBody(v, out) {
    return out.copy(v).applyMatrix4(P.matrix).applyMatrix4(swing.matrix);
  }

  function poseLegs(onGround, speed, dt) {
    if (onGround && speed > 0.6) runPhase += dt * (3 + speed * 0.9);
    for (const L of legs) {
      let toe = 0.35;                                       // boot pitch, toes down
      if (onGround) {
        const run = speed > 0.6 ? 1 : 0;
        const sw = run * Math.sin(runPhase + (L.sd > 0 ? 0 : Math.PI));
        const lift = run * Math.max(0, Math.cos(runPhase + (L.sd > 0 ? 0 : Math.PI)));
        L.foot.set(L.sd * 0.115, -0.86 + lift * 0.2 + Math.abs(sw) * run * 0.03, 0.02 - sw * 0.42);
        toe = run * (0.55 * Math.max(0, -sw) - 0.3 * Math.max(0, sw));
      } else {
        L.foot.set(L.sd * 0.145, -0.33, -0.56);
      }
      reach(L.hip, L.foot, THIGH, SHIN, KNEE, L.knee);
      aim(L.thigh, L.hip, L.knee, FRONT);
      aim(L.shin, L.knee, L.foot, FRONT);
      L.boot.position.copy(L.foot);
      L.boot.rotation.set(-toe, -L.sd * 0.12, 0);
    }
  }

  function update(s, dt) {
    clock += dt;
    // the pilot's own attitude is the root's (the physics swings him); weight shift leans him a little
    swing.rotation.set(0, 0, s.onGround ? 0 : -(s.weightShift || 0) * 0.12);
    swing.updateMatrix();
    P.updateMatrix();

    // canopy: its pose relative to the pilot, straight from the two-body physics
    if (s.canopy && s.canopyVpos && s.vpos) {
      const rel = qRotateInv(s.q, { x: s.canopyVpos.x - s.vpos.x, y: s.canopyVpos.y - s.vpos.y, z: s.canopyVpos.z - s.vpos.z });
      canopyGroup.position.set(rel.x, rel.y, rel.z);
      // q_rel = q_pilot⁻¹ · q_canopy
      tmpQ.set(-s.q.x, -s.q.y, -s.q.z, s.q.w).multiply(tmpQ2.set(s.canopy.q.x, s.canopy.q.y, s.canopy.q.z, s.canopy.q.w));
      canopyGroup.quaternion.copy(tmpQ);
    }
    canopyGroup.updateMatrix();

    // cloth: brakes and collapses (only rebuilt when something changed, or while it flaps)
    const w = { brakeL: s.brakeL || 0, brakeR: s.brakeR || 0, collapseL: s.collapseL || 0, collapseR: s.collapseR || 0 };
    const key = `${w.brakeL.toFixed(2)}${w.brakeR.toFixed(2)}${w.collapseL.toFixed(2)}${w.collapseR.toFixed(2)}`;
    const flapping = w.collapseL > 0.01 || w.collapseR > 0.01;
    if (key !== lastWing || flapping) {
      lastWing = key;
      for (let i = 0; i < meta.length; i++) {
        deform(tmpA, base[i * 3], base[i * 3 + 1], base[i * 3 + 2], meta[i], w, clock);
        posAttr.setXYZ(i, tmpA.x, tmpA.y, tmpA.z);
      }
      posAttr.needsUpdate = true;
      refreshNormals();
      for (const t of ties) deform(t.p, t.base.x, t.base.y, t.base.z, t, w, clock);
    }

    poseLegs(s.onGround, s.speed || 0, dt);

    // arms: hands up in front at the toggles; the brakes pull them down and back
    for (const A of arms) {
      const brake = A.sd < 0 ? w.brakeL : w.brakeR;
      A.upper.visible = !inCockpit;
      if (inCockpit) {   // from the pilot's own eyes: further out and forearms upright, clear of the camera's near plane
        A.hand.set(A.sd * 0.33, 0.84 - brake * 0.28, -0.68 + brake * 0.06);
        A.elbow.set(A.sd * 0.42, A.hand.y - 0.30, -0.64);
      } else {
        A.hand.set(A.sd * 0.27, 0.82 - brake * 0.42, -0.46 + brake * 0.22);
        reach(A.shoulder, A.hand, ARM, FORE + GRIP, A.bend, A.elbow);
        aim(A.upper, A.shoulder, A.elbow, A.inward);
      }
      aim(A.fore, A.elbow, A.hand, A.inward);
    }
    if (inCockpit) {                                                       // vario: ~10 Hz, only when you can read it
      varioSince += dt;
      if (varioSince > 0.1) {
        varioSince = 0;
        varioBrick(varioCanvas.getContext('2d'), 384, 256, { altFt: (s.pos ? s.pos.y : 0) * 3.28084, speedKt: (s.speed || 0) * 1.94384, vsiFpm: (s.vsi || 0) * 196.85, throttle: s.throttle || 0 });
        varioTex.needsUpdate = true;
      }
    }

    // lines: riser top -> fork -> wing; toggle -> pulley -> fan -> trailing edge
    let li = 0;
    const onWing = (t, out) => out.copy(t.p).applyMatrix4(canopyGroup.matrix);
    for (const m of mains) {
      toBody(m.from, tmpA); onWing(m.a, tmpB); onWing(m.b, tmpC);
      joint.addVectors(tmpB, tmpC).multiplyScalar(0.5).lerp(tmpA, 0.3);
      setLine(li++, tmpA, joint, 0.012);
      setLine(li++, joint, tmpB, 0.009);
      setLine(li++, joint, tmpC, 0.009);
    }
    for (const F of brakeFans) {
      toBody(F.arm.hand, tmpA); toBody(F.arm.pulley, tmpB);
      if (inCockpit) { setLine(li++, tmpA, tmpC.set(tmpA.x * 1.05, tmpA.y + 0.8, tmpA.z + 0.05), 0.006); }     // straight up, out of sight
      else setLine(li++, tmpA, tmpB, 0.007);
      joint.set(0, 0, 0);
      for (const t of F.ties) joint.add(onWing(t, tmpC));
      joint.multiplyScalar(1 / F.ties.length).lerp(tmpB, 0.28);
      setLine(li++, tmpB, joint, 0.010);
      for (const t of F.ties) setLine(li++, joint, onWing(t, tmpC), 0.008);
    }
    lineMesh.instanceMatrix.needsUpdate = true;

    // propeller
    propAngle += dt * (s.crashed ? 0 : 0.2 + (s.throttle || 0)) * 110;
    prop.rotation.z = propAngle;
    const blur = Math.min(1, Math.max(0, ((s.throttle || 0) - 0.06) * 3));
    discMat.opacity = 0.3 * blur;
    prop.visible = blur < 0.95;
  }

  let hideHead = false;
  function applyView(view) {
    hideHead = view === 'cockpit' || view === 'hud';
    inCockpit = view === 'cockpit';
    headGroup.visible = !hideHead;
    bodyGroup.visible = true;
    cockpitGroup.visible = false;
    gearGroup.visible = true;
  }

  return {
    root, bodyGroup, cockpitGroup, gearGroup, beaconMat, gaugeTexture: null,
    setGearT() {}, setThrottleGlow() {},
    update, applyView,
  };
}
