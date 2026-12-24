// Procedural cartoon POWERED PARAGLIDER: an arched, striped ram-air canopy, suspension lines,
// and a pilot in a harness with a caged pusher motor on his back.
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

function mat(color, metalness = 0.1, roughness = 0.6, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
}

const UP = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

// unit-height cylinder; stretch it between two points every frame with setBar()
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

// ---- canopy geometry --------------------------------------------------------------------------
// The same arc, chords and sweep as the physics canopy (airframes.js): span stations on a circular
// arc of radius PPG_R (tips hang down), elliptic-ish chord taper, an airfoil section with a thick
// nose, cells coloured in alternating stripes.
export const CANOPY = { R: PPG_R, arc: PPG_ARC, chord: PPG_CHORD, tipChord: PPG_TIP_CHORD };
const chordAt = (f) => CANOPY.tipChord + (CANOPY.chord - CANOPY.tipChord) * Math.sqrt(Math.max(0, 1 - f * f));
const leAt = (c, f) => -0.32 * c + 0.12 * f * f;

function buildCanopy() {
  // 22 cells, each its own strip of 3 spans, so the cell colours change at crisp ribs (the rows at a rib are doubled)
  // and every cell puffs out a little between its ribs, like inflated ram-air cloth.
  const CELLS = 22, SUB = 3;
  const NC = 14;                         // chord stations per surface
  const phiMax = CANOPY.arc;
  const R = CANOPY.R;
  const meta = [];                        // per vertex: span station f, chord fraction, arc normal
  const colA = new THREE.Color(0xff5a5f), colB = new THREE.Color(0xfff6e8), colTip = new THREE.Color(0x2ec4b6);
  const colMouth = new THREE.Color(0x2a2f3a), colRib = new THREE.Color(0xd9d4c8);
  const under = (c) => c.clone().lerp(new THREE.Color(0xffffff), 0.25);
  const pos = [], col = [], idx = [];
  const thick = (u) => 0.16 * (1.3 * Math.sqrt(u) - 0.3 * u - 1.0 * u * u * 0.95) ;  // fraction of chord
  // vertices: for each span row: upper surface u=0..1 (NC+1), then lower surface u=1..0
  const rowLen = 2 * (NC + 1);
  for (let cell = 0; cell < CELLS; cell++) {
    const tip = cell <= 1 || cell >= CELLS - 2;
    const top = tip ? colTip : (cell % 2 ? colA : colB);
    for (let j = 0; j <= SUB; j++) {
      const f = ((cell + j / SUB) / CELLS) * 2 - 1;     // -1 (left tip) .. +1 (right tip)
      const phi = f * phiMax;
      const px = R * Math.sin(phi), py = R * Math.cos(phi) - R;
      const nx = Math.sin(phi), ny = Math.cos(phi);       // "up" normal of the arc
      const c = chordAt(f);
      const zLE = leAt(c, f);                            // slight sweep at the tips
      const puff = Math.sin(Math.PI * j / SUB);          // 0 at the ribs, 1 mid-cell
      for (let sd = 0; sd < 2; sd++) {
        for (let k = 0; k <= NC; k++) {
          const u = sd === 0 ? k / NC : 1 - k / NC;
          const uu = u * u;                               // cluster points toward the nose
          const t = Math.max(0, thick(uu)) * c;
          const bulge = puff * 0.045 * c * Math.sin(Math.PI * Math.min(1, uu * 1.15)) * (sd === 0 ? 1 : 0.6);
          const yl = sd === 0 ? t * 0.75 + 0.03 * c * Math.sin(Math.PI * uu) + bulge : -t * 0.25 + (sd ? bulge * 0.0 : 0);
          const z = zLE + uu * c;
          pos.push(px + nx * yl, py + ny * yl, z);
          meta.push({ f, u: uu, nx, ny, yl, c });
          let cc = sd === 0 ? top : under(top);
          if (sd === 1 && uu < 0.035 && !tip) cc = colMouth;          // the air intakes on the underside of the nose
          if ((j === 0 || j === SUB) && sd === 0 && uu > 0.05) cc = cc.clone().lerp(colRib, 0.12);   // faint rib seam
          col.push(cc.r, cc.g, cc.b);
        }
      }
    }
  }
  const rowsPerCell = SUB + 1;
  for (let cell = 0; cell < CELLS; cell++) {
    for (let j = 0; j < SUB; j++) {
      const r0 = cell * rowsPerCell + j;
      for (let k = 0; k < rowLen - 1; k++) {
        const a = r0 * rowLen + k, b = a + 1, c2 = a + rowLen, d = c2 + 1;
        idx.push(a, c2, b, b, c2, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.75, metalness: 0.0, side: THREE.DoubleSide,
  });
  // ripstop nylon glows with the sunlight coming through it: add some of the cell colour as
  // emission so the canopy reads in its colours from below / behind too (cartoon-friendly)
  material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * 0.42;'
    );
  };
  const m = new THREE.Mesh(g, material);
  // attachment points on the lower surface (for the lines): fractions along span and chord
  const attach = [];
  for (const f of [-0.95, -0.7, -0.45, -0.18, 0.18, 0.45, 0.7, 0.95]) {
    const phi = f * phiMax;
    const c = chordAt(f);
    const zLE = leAt(c, f);
    for (const u of [0.18, 0.62]) {
      attach.push({
        side: Math.sign(f), f, u,
        base: new THREE.Vector3(R * Math.sin(phi), R * Math.cos(phi) - R, zLE + u * c),
        p: new THREE.Vector3(),
      });
    }
  }
  return { mesh: m, attach, meta, base: Float32Array.from(pos) };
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



export function createParaglider() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();       // (none — feet)
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  // ---- canopy (placed every frame from the canopy body's pose; starts overhead) ----
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, 7.0, -0.14);
  const { mesh: canopy, attach, meta, base } = buildCanopy();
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

  const suit = mat(0x2d4a7a, 0.05, 0.8);
  const skin = mat(0xe8b48c, 0, 0.8);
  const helmetMat = mat(0xffd23f, 0.2, 0.35);
  const harnessMat = mat(0x1f2328, 0.1, 0.7);
  const frameMat = mat(0xc9ced6, 0.8, 0.3);
  const engineMat = mat(0x3a3f47, 0.5, 0.5);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.5), harnessMat);
  seat.position.set(0, 0.0, 0.05);
  P.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.6, 0.1), harnessMat);
  back.position.set(0, 0.3, 0.3);
  back.rotation.x = -0.18;
  P.add(back);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.38, 4, 10), suit);
  torso.position.set(0, 0.38, 0.13);
  torso.rotation.x = -0.15;
  P.add(torso);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.84, 0.05);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), skin);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), helmetMat);
  helmet.position.y = 0.02;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.04), mat(0x111111, 0.3, 0.2));
  visor.position.set(0, 0.0, -0.12);
  headGroup.add(head, helmet, visor);
  P.add(headGroup);

  // harness details: reserve-parachute container on the chest, shoulder straps and a leg-loop band
  const reserve = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.08), mat(0xff8a1f, 0.05, 0.7));
  reserve.position.set(0, 0.43, -0.07);
  reserve.rotation.x = 0.12;
  P.add(reserve);
  for (const sx of [-1, 1]) {
    const strap = makeBar(0.02, harnessMat, 5);
    setBar(strap, new THREE.Vector3(sx * 0.17, 0.74, 0.0), new THREE.Vector3(sx * 0.2, 0.08, 0.1));
    P.add(strap);
    const biner = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 5, 10), frameMat);
    biner.position.set(sx * 0.24, 0.72, 0.05);
    biner.rotation.y = Math.PI / 2;
    P.add(biner);
  }
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.02), harnessMat);
  chest.position.set(0, 0.56, -0.08);
  P.add(chest);

  // arms up to the brake toggles
  const armL = makeBar(0.045, suit, 6), armR = makeBar(0.045, suit, 6);          // upper arms (shoulder to elbow)
  const foreL = makeBar(0.026, suit, 6), foreR = makeBar(0.026, suit, 6);          // forearms (elbow to fist)
  P.add(armL, armR, foreL, foreR);
  const gloveMat = mat(0x24282e, 0.05, 0.8), toggleMat = mat(0xff5a2a, 0.1, 0.5), cordMat = new THREE.MeshBasicMaterial({ color: 0x2c3036 });
  const fists = [], toggles = [], cords = [];
  for (let i = 0; i < 2; i++) {
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), gloveMat);
    const tog = makeBar(0.013, toggleMat, 6);                                     // the brake toggle hanging from the fist
    const cord = makeBar(0.006, cordMat, 3);                                      // the brake line up to the riser
    P.add(fist, tog, cord);
    fists.push(fist); toggles.push(tog); cords.push(cord);
  }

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
  // legs: thigh + shin per side (posed each frame: seated in flight, standing / running on the ground)
  const legs = [];
  for (const s of [-1, 1]) {
    const thigh = makeBar(0.075, suit, 6), shin = makeBar(0.065, suit, 6);
    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.14, 4, 8), mat(0x3b2f2a, 0.1, 0.8));
    boot.rotation.x = Math.PI / 2;
    P.add(thigh, shin, boot);
    legs.push({ s, thigh, shin, boot });
  }

  // paramotor: a two-ring guard (front and rear rings joined by spars), net spokes, a two-stroke engine with its
  // cylinder head and exhaust can, a fuel tank and a tapered wooden prop between engine and rear guard
  const ringMat = frameMat;
  const rearRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.024, 6, 40), ringMat);
  rearRing.position.set(0, 0.55, 0.74);
  const frontRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.02, 6, 40), ringMat);
  frontRing.position.set(0, 0.55, 0.5);
  P.add(rearRing, frontRing);
  const hub = new THREE.Vector3(0, 0.55, 0.74);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + 0.26;
    const spoke = makeBar(0.011, frameMat, 4);
    setBar(spoke, new THREE.Vector3(Math.cos(a) * 0.68, 0.55 + Math.sin(a) * 0.68, 0.74), hub);
    P.add(spoke);
    if (i % 2 === 0) {
      const spar = makeBar(0.016, frameMat, 4);
      setBar(spar, new THREE.Vector3(Math.cos(a) * 0.67, 0.55 + Math.sin(a) * 0.67, 0.5), new THREE.Vector3(Math.cos(a) * 0.68, 0.55 + Math.sin(a) * 0.68, 0.74));
      P.add(spar);
    }
  }
  for (const sx of [-1, 1]) {            // frame legs from the ring down to the harness back plate
    const leg = makeBar(0.02, frameMat, 5);
    setBar(leg, new THREE.Vector3(sx * 0.3, 0.2, 0.46), new THREE.Vector3(sx * 0.2, 0.08, 0.28));
    P.add(leg);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.62, 0.04), mat(0x2b3037, 0.3, 0.6));
  plate.position.set(0, 0.42, 0.34);
  P.add(plate);
  const crank = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.2, 14), engineMat);
  crank.rotation.x = Math.PI / 2;
  crank.position.set(0, 0.42, 0.45);
  P.add(crank);
  const cylHead = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.17), mat(0x4a5058, 0.5, 0.45));
  cylHead.position.set(0, 0.58, 0.45);
  const finsMat = mat(0x6a7078, 0.5, 0.4);
  const fins = [];
  for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.2), finsMat); f.position.set(0, 0.52 + i * 0.045, 0.45); fins.push(f); }
  P.add(cylHead, ...fins);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.045, 0.34, 10), mat(0x8b8f96, 0.7, 0.35));
  exhaust.rotation.z = Math.PI / 2;
  exhaust.position.set(0.32, 0.4, 0.5);
  P.add(exhaust);
  const pipe = makeBar(0.025, engineMat, 5);
  setBar(pipe, new THREE.Vector3(0.08, 0.5, 0.45), new THREE.Vector3(0.16, 0.42, 0.5));
  P.add(pipe);
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.2, 4, 8), mat(0xff8a1f, 0.1, 0.5));
  tank.rotation.z = Math.PI / 2;
  tank.position.set(0, 0.06, 0.38);
  P.add(tank);
  const prop = new THREE.Group();
  prop.position.set(0, 0.55, 0.6);
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.045, 0.06); bladeShape.lineTo(0.045, 0.06);
  bladeShape.quadraticCurveTo(0.06, 0.3, 0.038, 0.6);
  bladeShape.quadraticCurveTo(0, 0.63, -0.038, 0.6);
  bladeShape.quadraticCurveTo(-0.055, 0.3, -0.045, 0.06);
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.018, bevelEnabled: false, curveSegments: 5 });
  bladeGeo.translate(0, 0, -0.009);
  const bladeMat = mat(0x8a5c34, 0.1, 0.5);
  for (const k of [0, 1]) {
    const holder = new THREE.Group();
    holder.rotation.z = k * Math.PI;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.rotation.y = 0.32;
    holder.add(blade);
    prop.add(holder);
  }
  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), engineMat);
  hubCap.rotation.x = Math.PI / 2;
  prop.add(hubCap);
  P.add(prop);
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.63, 28), discMat);
  disc.position.copy(prop.position);
  P.add(disc);

  // hang points (risers start here, in harness coordinates) + hands
  const riserBase = [new THREE.Vector3(-0.24, 0.72, 0.05), new THREE.Vector3(0.24, 0.72, 0.05)];
  const riserTopLocal = [new THREE.Vector3(-0.3, 1.25, -0.02), new THREE.Vector3(0.3, 1.25, -0.02)];
  const shoulder = [new THREE.Vector3(-0.2, 0.62, 0.12), new THREE.Vector3(0.2, 0.62, 0.12)];

  // ---- lines + risers (world-to-body positions updated every frame) ----
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x404650 });
  const riserMat = mat(0x222428, 0.1, 0.7);
  const lines = attach.map((a) => {
    const m = makeBar(0.012, lineMat, 3);
    bodyGroup.add(m);
    return { m, a };
  });
  const risers = [makeBar(0.025, riserMat, 4), makeBar(0.025, riserMat, 4)];
  bodyGroup.add(...risers);

  // beacon (strobe on the motor cage top)
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), beaconMat);
  beacon.position.set(0, 1.26, 0.74);
  P.add(beacon);

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();
  let propAngle = 0, runPhase = 0, clock = 0;

  // harness coordinates -> bodyGroup coordinates (through the swing pivot)
  function toBody(v, out) {
    return out.copy(v).applyMatrix4(P.matrix).applyMatrix4(swing.matrix);
  }

  function poseLegs(onGround, speed, dt) {
    if (onGround && speed > 0.6) runPhase += dt * (3 + speed * 0.9);
    for (const L of legs) {
      const hip = tmpA.set(L.s * 0.12, 0.02, -0.02);
      let knee, foot;
      if (onGround) {
        const sw = speed > 0.6 ? Math.sin(runPhase + (L.s > 0 ? 0 : Math.PI)) : 0;
        knee = tmpB.set(L.s * 0.13, -0.45, -0.1 - sw * 0.28);
        foot = tmpC.set(L.s * 0.13, -0.9, 0.05 - sw * 0.45 + Math.max(0, sw) * 0.1);
        foot.y += Math.max(0, -sw) * 0.18;
      } else {
        knee = tmpB.set(L.s * 0.16, -0.08, -0.42);
        foot = tmpC.set(L.s * 0.14, -0.52, -0.55);
      }
      setBar(L.thigh, hip, knee);
      setBar(L.shin, knee, foot);
      L.boot.position.set(foot.x, foot.y - 0.02, foot.z - 0.06);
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
      canopy.geometry.computeVertexNormals();
      for (const a of attach) {
        const nx = Math.sin(a.f * CANOPY.arc), ny = Math.cos(a.f * CANOPY.arc);
        deform(a.p, a.base.x, a.base.y, a.base.z, { f: a.f, u: a.u, nx, ny }, w, clock);
      }
    }

    poseLegs(s.onGround, s.speed || 0, dt);

    // arms reach up to the risers; the hands come down with the brake toggles
    for (const [i, arm] of [armL, armR].entries()) {
      const brake = i === 0 ? w.brakeL : w.brakeR, sd = i === 0 ? -1 : 1;
      const hand = tmpB.set(sd * 0.26, 0.78 - brake * 0.3, -0.62 + brake * 0.25);          // hands up in front of the face; brakes pull them down and back
      const elbow = tmpA.set(sd * 0.3, 0.42, -0.06 + brake * 0.04);
      setBar(arm, shoulder[i], elbow);
      setBar(i === 0 ? foreL : foreR, elbow, hand);
      fists[i].position.copy(hand);
      const tp = tmpC.set(hand.x, hand.y - 0.1, hand.z + 0.02);
      setBar(toggles[i], hand, tp);
      setBar(cords[i], hand, riserTopLocal[i]);
    }
    if (inCockpit) {                                                       // vario: ~10 Hz, only when you can read it
      varioSince += dt;
      if (varioSince > 0.1) {
        varioSince = 0;
        varioBrick(varioCanvas.getContext('2d'), 384, 256, { altFt: (s.pos ? s.pos.y : 0) * 3.28084, speedKt: (s.speed || 0) * 1.94384, vsiFpm: (s.vsi || 0) * 196.85, throttle: s.throttle || 0 });
        varioTex.needsUpdate = true;
      }
    }

    // risers and lines (riser tops in harness coordinates -> body; line ends on the canopy -> body)
    for (let i = 0; i < 2; i++) {
      toBody(riserBase[i], tmpA);
      toBody(riserTopLocal[i], tmpB);
      setBar(risers[i], tmpA, tmpB);
    }
    toBody(riserTopLocal[0], tmpA);
    toBody(riserTopLocal[1], tmpC);
    for (const L of lines) {
      const top = tmpB.copy(L.a.p).applyMatrix4(canopyGroup.matrix);
      setBar(L.m, L.a.side < 0 ? tmpA : tmpC, top);
    }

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
