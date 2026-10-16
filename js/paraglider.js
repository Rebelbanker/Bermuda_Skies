// Procedural cartoon POWERED PARAGLIDER: an arched, striped ram-air canopy, suspension lines,
// and a pilot in a harness with a caged pusher motor on his back. The pilot swings a little
// under the wing (power torque, weight shift) and runs on the ground for the foot launch.
//
// Body frame (three.js): +X right, +Y up, -Z forward. The origin is the pilot's seat / centre of
// mass, PPG.gearH (0.95 m) above the ground when standing. The canopy flies ~7 m overhead.

import * as THREE from 'three';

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
// Arched planform: span stations on a circular arc (tips hang down), elliptic-ish chord taper,
// an airfoil section with a thick nose, cells coloured in alternating stripes.
export const CANOPY = { halfSpan: 5.4, arcDeg: 52, chord: 2.6, tipChord: 1.3, y: 7.0, z: -0.55 };

function buildCanopy() {
  const NS = 48;                         // span stations
  const NC = 12;                         // chord stations per surface
  const phiMax = CANOPY.arcDeg * Math.PI / 180;
  const R = CANOPY.halfSpan / Math.sin(phiMax);
  const colA = new THREE.Color(0xff5a5f), colB = new THREE.Color(0xfff6e8), colTip = new THREE.Color(0x2ec4b6);
  const under = (c) => c.clone().lerp(new THREE.Color(0xffffff), 0.25);
  const pos = [], col = [], idx = [];
  const thick = (u) => 0.16 * (1.3 * Math.sqrt(u) - 0.3 * u - 1.0 * u * u * 0.95) ;  // fraction of chord
  // vertices: for each span station i: upper surface u=0..1 (NC+1), then lower surface u=1..0
  const rowLen = 2 * (NC + 1);
  for (let i = 0; i <= NS; i++) {
    const f = i / NS * 2 - 1;            // -1 (left tip) .. +1 (right tip)
    const phi = f * phiMax;
    const px = R * Math.sin(phi), py = R * Math.cos(phi) - R;
    const nx = Math.sin(phi), ny = Math.cos(phi);       // "up" normal of the arc
    const c = CANOPY.tipChord + (CANOPY.chord - CANOPY.tipChord) * Math.sqrt(Math.max(0, 1 - f * f));
    const zLE = -0.32 * c + 0.12 * f * f;              // slight sweep at the tips
    const cell = Math.floor((f + 1) / 2 * 22);
    const tip = Math.abs(f) > 0.86;
    const top = tip ? colTip : (cell % 2 ? colA : colB);
    for (let s = 0; s < 2; s++) {
      for (let k = 0; k <= NC; k++) {
        const u = s === 0 ? k / NC : 1 - k / NC;
        const uu = u * u;                               // cluster points toward the nose
        const t = Math.max(0, thick(uu)) * c;
        const yl = s === 0 ? t * 0.75 + 0.03 * c * Math.sin(Math.PI * uu) : -t * 0.25;
        const z = zLE + uu * c;
        pos.push(px + nx * yl, py + ny * yl, z);
        const cc = s === 0 ? top : under(top);
        col.push(cc.r, cc.g, cc.b);
      }
    }
  }
  for (let i = 0; i < NS; i++) {
    for (let k = 0; k < rowLen - 1; k++) {
      const a = i * rowLen + k, b = a + 1, c2 = a + rowLen, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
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
    const c = CANOPY.tipChord + (CANOPY.chord - CANOPY.tipChord) * Math.sqrt(Math.max(0, 1 - f * f));
    const zLE = -0.32 * c + 0.12 * f * f;
    for (const u of [0.18, 0.62]) {
      attach.push({
        side: Math.sign(f),
        p: new THREE.Vector3(R * Math.sin(phi), R * Math.cos(phi) - R, zLE + u * c),
      });
    }
  }
  return { mesh: m, attach };
}

export function createParaglider() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const gearGroup = new THREE.Group();       // (none — feet)
  const cockpitGroup = new THREE.Group();
  cockpitGroup.visible = false;
  root.add(bodyGroup, gearGroup, cockpitGroup);

  // ---- canopy ----
  const canopyGroup = new THREE.Group();
  canopyGroup.position.set(0, CANOPY.y, CANOPY.z);
  const { mesh: canopy, attach } = buildCanopy();
  canopyGroup.add(canopy);
  bodyGroup.add(canopyGroup);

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

  // arms up to the brake toggles
  const armL = makeBar(0.045, suit, 6), armR = makeBar(0.045, suit, 6);
  P.add(armL, armR);
  // legs: thigh + shin per side (posed each frame: seated in flight, standing / running on the ground)
  const legs = [];
  for (const s of [-1, 1]) {
    const thigh = makeBar(0.075, suit, 6), shin = makeBar(0.065, suit, 6);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.24), harnessMat);
    P.add(thigh, shin, boot);
    legs.push({ s, thigh, shin, boot });
  }

  // paramotor: frame cage, engine, fuel tank, propeller
  const cage = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.022, 6, 40), frameMat);
  cage.position.set(0, 0.55, 0.62);
  P.add(cage);
  const hub = new THREE.Vector3(0, 0.55, 0.5);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const spoke = makeBar(0.012, frameMat, 4);
    setBar(spoke, new THREE.Vector3(Math.cos(a) * 0.68, 0.55 + Math.sin(a) * 0.68, 0.62), hub);
    P.add(spoke);
  }
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.26), engineMat);
  engine.position.set(0, 0.45, 0.4);
  P.add(engine);
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 4, 8), mat(0xf4f1ea, 0.1, 0.5));
  tank.rotation.z = Math.PI / 2;
  tank.position.set(0, 0.08, 0.42);
  P.add(tank);
  const prop = new THREE.Group();
  prop.position.set(0, 0.55, 0.58);
  for (const s of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.025), mat(0x5a3b22, 0.1, 0.6));
    blade.position.y = s * 0.31;
    blade.rotation.y = s * 0.3;
    prop.add(blade);
  }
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
  beacon.position.set(0, 1.25, 0.62);
  P.add(beacon);

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
  let propAngle = 0, runPhase = 0, swingX = 0, swingZ = 0;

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
    // swing: power torque leans the pilot back, weight shift leans him into the turn
    const wantX = (s.throttle || 0) * 0.16 - Math.max(0, s.stickP || 0) * 0.06;
    const wantZ = -(s.stickR || 0) * 0.16;
    const k = 1 - Math.exp(-dt * 3);
    swingX += (wantX - swingX) * k;
    swingZ += (wantZ - swingZ) * k;
    swing.rotation.set(s.onGround ? 0 : swingX, 0, s.onGround ? 0 : swingZ);
    swing.updateMatrix();
    P.updateMatrix();

    poseLegs(s.onGround, s.speed || 0, dt);

    // arms reach up to the risers; the toggles go down with the brake input
    for (const [i, arm] of [armL, armR].entries()) {
      const sgn = i === 0 ? -1 : 1;
      const brake = Math.max(0, s.stickP || 0) * 0.25 + Math.max(0, sgn * (s.stickR || 0)) * 0.3;
      const hand = tmpB.set(sgn * 0.32, 1.08 - brake, -0.08);
      setBar(arm, shoulder[i], hand);
    }

    // risers and lines
    for (let i = 0; i < 2; i++) {
      toBody(riserBase[i], tmpA);
      toBody(riserTopLocal[i], tmpB);
      setBar(risers[i], tmpA, tmpB);
    }
    toBody(riserTopLocal[0], tmpA);
    toBody(riserTopLocal[1], tmpC);
    for (const L of lines) {
      const top = tmpB.copy(L.a.p).add(canopyGroup.position);
      setBar(L.m, L.a.side < 0 ? tmpA : tmpC, top);
    }

    // propeller
    propAngle += dt * (s.crashed ? 0 : 0.2 + (s.throttle || 0)) * 110;
    prop.rotation.z = propAngle;
    const blur = Math.min(1, Math.max(0, ((s.throttle || 0) - 0.06) * 3));
    discMat.opacity = 0.3 * blur;
    prop.visible = blur < 0.95;

    // the canopy flexes a little with the bank (outer tip lifts)
    canopyGroup.rotation.z = -(s.bank || 0) * 0.08;
  }

  let hideHead = false;
  function applyView(view) {
    hideHead = view === 'cockpit' || view === 'hud';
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
