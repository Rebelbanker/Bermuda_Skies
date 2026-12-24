// Particle effects for Bermuda Skies: afterburner flame, wingtip vapour trails at high G, transonic vapour,
// tyre smoke, sand / dust kicked up on take-off, spray over the sea, two-stroke exhaust puffs.
//
// One small CPU particle pool drawn as two instanced billboard batches (smoke = normal blending, fire = additive).
// Both blend only the colour channels and leave the target's alpha alone, so they cooperate with the composite
// pass in post.js (see keepAlpha there). Flame colours are HDR (> 1) so the bloom picks them up.

import * as THREE from 'three';
import { qRotate } from './math3d.js';
import { getWorld } from './terrain.js';
import { CLS } from './world.js';
import { keepAlpha } from './post.js';

const VERT = /* glsl */`
  attribute vec3 iPos; attribute float iSize; attribute vec4 iCol; attribute float iSeed;
  varying vec2 vUv; varying vec4 vCol; varying float vSeed; varying float vDepth;
  void main() {
    vec4 mv = viewMatrix * vec4(iPos, 1.0);
    vDepth = -mv.z;                                   // distance in front of the camera (for the near fade)
    // a little in-plane rotation per particle so the round sprites do not all look identical
    float c = cos(iSeed * 6.2831), s = sin(iSeed * 6.2831);
    vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
    mv.xy += p * iSize;
    gl_Position = projectionMatrix * mv;
    vUv = position.xy; vCol = iCol; vSeed = iSeed;
  }`;
const FRAG_SMOKE = /* glsl */`
  varying vec2 vUv; varying vec4 vCol; varying float vSeed; varying float vDepth;
  const float NEAR0 = 3.0, NEAR1 = 9.0;
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float r = length(vUv);
    if (r >= 1.0) discard;
    float n = h21(floor((vUv + vSeed * 13.0) * 3.5));
    float a = (1.0 - smoothstep(0.35 + 0.15 * n, 1.0, r));
    a *= a * vCol.a * smoothstep(NEAR0, NEAR1, vDepth);
    // toon-ish: a lighter upper-left lobe so the puffs read as little round clouds, not flat discs
    float lobe = 0.9 + 0.2 * smoothstep(0.6, -0.4, dot(vUv, vec2(0.6, -0.8)));
    gl_FragColor = vec4(vCol.rgb * lobe, a);
  }`;
const FRAG_FIRE = /* glsl */`
  varying vec2 vUv; varying vec4 vCol; varying float vSeed; varying float vDepth;
  const float NEAR0 = 1.5, NEAR1 = 5.0;
  void main() {
    float r = length(vUv);
    if (r >= 1.0) discard;
    float a = pow(1.0 - r, 1.6) * vCol.a * smoothstep(NEAR0, NEAR1, vDepth);
    gl_FragColor = vec4(vCol.rgb, a);
  }`;

function makeBatch(scene, max, frag, additive) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const pos = new Float32Array(max * 3), size = new Float32Array(max), col = new Float32Array(max * 4), seed = new Float32Array(max);
  const aPos = new THREE.InstancedBufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const aSize = new THREE.InstancedBufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
  const aCol = new THREE.InstancedBufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage);
  const aSeed = new THREE.InstancedBufferAttribute(seed, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', aPos); geo.setAttribute('iSize', aSize); geo.setAttribute('iCol', aCol); geo.setAttribute('iSeed', aSeed);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: frag, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
  });
  keepAlpha(mat);
  if (additive) { mat.blendDst = THREE.OneFactor; }      // (SRC_ALPHA, ONE): glowing, adds up
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  return { max, geo, mesh, pos, size, col, seed, aPos, aSize, aCol, aSeed, n: 0 };
}

export function createFx(scene) {
  const MAXS = 3000, MAXF = 700;
  const smoke = makeBatch(scene, MAXS, FRAG_SMOKE, false);
  const fire = makeBatch(scene, MAXF, FRAG_FIRE, true);

  // particle state (struct of arrays), one pool per batch
  function pool(max) {
    return { x: new Float32Array(max), y: new Float32Array(max), z: new Float32Array(max),
      vx: new Float32Array(max), vy: new Float32Array(max), vz: new Float32Array(max),
      age: new Float32Array(max), life: new Float32Array(max), s0: new Float32Array(max), s1: new Float32Array(max),
      r: new Float32Array(max), g: new Float32Array(max), b: new Float32Array(max), a: new Float32Array(max),
      drag: new Float32Array(max), grav: new Float32Array(max), seed: new Float32Array(max), n: 0 };
  }
  const ps = pool(MAXS), pf = pool(MAXF);
  let share = 1;                                   // quality: scales emission

  function emit(P, o) {
    let i;
    if (P.n < P.x.length) i = P.n++;
    else i = Math.floor(Math.random() * P.x.length);   // pool full: recycle a random one
    P.x[i] = o.x; P.y[i] = o.y; P.z[i] = o.z; P.vx[i] = o.vx || 0; P.vy[i] = o.vy || 0; P.vz[i] = o.vz || 0;
    P.age[i] = 0; P.life[i] = o.life; P.s0[i] = o.s0; P.s1[i] = o.s1;
    P.r[i] = o.r; P.g[i] = o.g; P.b[i] = o.b; P.a[i] = o.a;
    P.drag[i] = o.drag ?? 0; P.grav[i] = o.grav ?? 0; P.seed[i] = Math.random();
  }

  function step(P, B, dt) {
    let n = P.n;
    for (let i = 0; i < n; i++) {
      P.age[i] += dt;
      if (P.age[i] >= P.life[i]) {                 // swap-remove
        n--;
        for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'r', 'g', 'b', 'a', 'drag', 'grav', 'seed']) P[k][i] = P[k][n];
        i--; continue;
      }
      const d = Math.max(0, 1 - P.drag[i] * dt);
      P.vx[i] *= d; P.vy[i] = P.vy[i] * d - P.grav[i] * dt; P.vz[i] *= d;
      P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt;
    }
    P.n = n;
    // write the instance buffers
    for (let i = 0; i < n; i++) {
      const t = P.age[i] / P.life[i];
      B.pos[i * 3] = P.x[i]; B.pos[i * 3 + 1] = P.y[i]; B.pos[i * 3 + 2] = P.z[i];
      B.size[i] = P.s0[i] + (P.s1[i] - P.s0[i]) * Math.sqrt(t);
      const fadeIn = Math.min(1, t * 8), fadeOut = 1 - t;
      B.col[i * 4] = P.r[i]; B.col[i * 4 + 1] = P.g[i]; B.col[i * 4 + 2] = P.b[i];
      B.col[i * 4 + 3] = P.a[i] * fadeIn * fadeOut * fadeOut;
      B.seed[i] = P.seed[i];
    }
    B.geo.instanceCount = n;
    B.aPos.needsUpdate = B.aSize.needsUpdate = B.aCol.needsUpdate = B.aSeed.needsUpdate = true;
  }

  return {
    smoke, fire,
    get count() { return ps.n + pf.n; },
    setQuality(Q) { share = Q.particles ?? 1; },
    get share() { return share; },
    puff(o) { emit(ps, o); },
    flame(o) { emit(pf, o); },
    update(dt) { step(ps, smoke, dt); step(pf, fire, dt); },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Per-aircraft effects driven by the flight state.
const R = Math.random;
const rnd = (a) => (R() * 2 - 1) * a;

// where each aircraft's effects come from, in the aircraft's body frame (-z forward, +x right, +y up)
const SPEC = {
  jet: {
    nozzles: [[0.35, -0.03, 7.35], [-0.35, -0.03, 7.35]], tips: [[4.58, -0.08, 2.6], [-4.58, -0.08, 2.6]], sprayH: 18, sprayW: 1.4, dustSize: 1.6,
    mains: [[1.7, -1.6, 1.3], [-1.7, -1.6, 1.3]],
  },
  // the Lightning: two Avons one above the other, a big delta wing, tall mains
  lightning: {
    nozzles: [[0, 0.22, 8.6], [0, -0.58, 8.6]], tips: [[5.3, -0.4, 5.9], [-5.3, -0.4, 5.9]], sprayH: 24, sprayW: 1.8, dustSize: 2.2,
    mains: [[1.85, -2.1, 2.5], [-1.85, -2.1, 2.5]], flame: 1.45, puff: { w: 3.4, z0: 1.5, z1: 5.0 },
  },
  ultralight: { exhaust: [0.28, -0.42, -2.0], sprayH: 7, sprayW: 0.9, dustSize: 0.7, mains: [[0.55, -1.0, -0.6], [-0.55, -1.0, -0.6]] },
  ppg: { exhaust: [0.12, 0.15, 0.95], sprayH: 3.6, sprayW: 0.5, dustSize: 0.45, mains: [[0.0, -1.6, 0.0]] },
  // the seaplanes: radial exhausts, a bow wave and chine spray on the water, a rooster tail aft (body frame; origin on the keel)
  goose: {
    exhausts: [[2.55, 1.85, -3.4], [-2.55, 1.85, -3.4]], sprayH: 9, sprayW: 1.4, dustSize: 1.0, mains: [[1.85, -0.5, -1.45], [-1.85, -0.5, -1.45]],
    bow: [[0.35, 0.1, -5.7], [-0.35, 0.1, -5.7]], chine: [[1.0, 0.1, -3.2], [-1.0, 0.1, -3.2], [1.0, 0.1, -0.8], [-1.0, 0.1, -0.8]], tail: [[0, 0.2, 2.8]], scale: 1,
  },
  clipper: {
    exhausts: [[6.0, 5.2, -4.4], [-6.0, 5.2, -4.4], [12.6, 5.6, -4.2], [-12.6, 5.6, -4.2]], sprayH: 22, sprayW: 3.5, dustSize: 2.0, mains: [[1.8, 0, -1.5], [-1.8, 0, -1.5]],
    bow: [[0.7, 0.1, -13.4], [-0.7, 0.1, -13.4]], chine: [[2.0, 0.1, -9.0], [-2.0, 0.1, -9.0], [2.0, 0.1, -3.0], [-2.0, 0.1, -3.0], [4.8, 0.1, -3.2], [-4.8, 0.1, -3.2]], tail: [[0, 0.3, 7.0]], scale: 2.1,
  },
};

export function createAircraftFx(fx, craft) {
  const kind = craft.def.kind;
  const spec = SPEC[craft.def.id] || SPEC[kind] || SPEC.jet;
  const acc = { ab: 0, dry: 0, tip: 0, trans: 0, spray: 0, dust: 0, exh: 0, tire: 0 };
  const world = () => getWorld();
  const tmp = { x: 0, y: 0, z: 0 };
  const toWorld = (q, p, l) => {                       // body -> world, offset from the aircraft origin
    const r = qRotate(q, { x: l[0], y: l[1], z: l[2] });
    tmp.x = p.x + r.x; tmp.y = p.y + r.y; tmp.z = p.z + r.z;
    return tmp;
  };
  let exhaustTurn = 0;                                   // which engine the next exhaust puff comes from
  const count = (key, rate, dt) => {                    // fractional emission counter
    acc[key] += rate * dt * fx.share;
    const n = Math.floor(acc[key]); acc[key] -= n; return n;
  };

  return {
    update(dt, s, events) {
      if (dt <= 0 || s.crashed) return;
      const q = s.q, p = s.vpos, v = s.vel;
      const speed = s.speed;
      const fwd = qRotate(q, { x: 0, y: 0, z: -1 });
      const w = world();
      const gH = craft.def.groundHeight(p.x, p.z);
      const overWater = gH < 0.3;
      const agl = p.y - Math.max(gH, 0) - craft.def.gearH;

      // ---- JET: afterburner flame + hot exhaust glow
      if (kind === 'jet') {
        const ab = s.ab || 0, thr = s.throttle || 0;
        const nb = count('ab', ab * 140, dt);
        for (let i = 0; i < nb; i++) {
          const o = toWorld(q, p, spec.nozzles[i & 1]);
          const j = R() * dt;
          const base = { x: o.x - v.x * j + rnd(0.05), y: o.y - v.y * j + rnd(0.05), z: o.z - v.z * j + rnd(0.05) };
          // bright blue-white core
          const fl = spec.flame || 1;
          fx.flame({ ...base, vx: v.x - fwd.x * 28 * fl + rnd(1.5), vy: v.y - fwd.y * 28 * fl + rnd(1.5), vz: v.z - fwd.z * 28 * fl + rnd(1.5),
            life: 0.07 + R() * 0.03, s0: 0.50 * fl, s1: 0.28 * fl, r: 2.6, g: 2.4, b: 3.2, a: 0.95, drag: 1.0 });
          // orange outer flame, longer
          fx.flame({ ...base, vx: v.x - fwd.x * 40 * fl + rnd(2), vy: v.y - fwd.y * 40 * fl + rnd(2), vz: v.z - fwd.z * 40 * fl + rnd(2),
            life: 0.16 + R() * 0.07, s0: 0.62 * fl, s1: 0.22 * fl, r: 3.0, g: 1.15, b: 0.25, a: 0.8, drag: 1.2 });
        }
        // dry thrust at high power: a faint hot-air shimmer glow
        const nd = count('dry', (thr > 0.7 && ab < 0.2 ? (thr - 0.7) * 120 : 0), dt);
        for (let i = 0; i < nd; i++) {
          const o = toWorld(q, p, spec.nozzles[i & 1]);
          fx.flame({ x: o.x, y: o.y, z: o.z, vx: v.x - fwd.x * 14, vy: v.y - fwd.y * 14, vz: v.z - fwd.z * 14,
            life: 0.08, s0: 0.36, s1: 0.2, r: 0.9, g: 0.75, b: 0.6, a: 0.25, drag: 1 });
        }
        // wingtip vortices: visible condensation when pulling G (humid Bermuda air)
        const g = s.gLoad || 1;
        const tipRate = Math.max(0, g - 2.6) * 70;
        const nt = count('tip', tipRate, dt);
        for (let i = 0; i < nt; i++) {
          for (const tip of spec.tips) {
            const o = toWorld(q, p, tip);
            const j = R() * dt;
            fx.puff({ x: o.x - v.x * j, y: o.y - v.y * j, z: o.z - v.z * j, vx: v.x * 0.985 + rnd(0.4), vy: v.y * 0.985 + rnd(0.4), vz: v.z * 0.985 + rnd(0.4),
              life: 1.8 + R() * 0.8, s0: 0.22, s1: 1.6 + Math.min(2, g * 0.25), r: 0.96, g: 0.98, b: 1.0, a: Math.min(0.55, 0.2 + (g - 2.6) * 0.1), drag: 0.15 });
          }
        }
        // transonic condensation (Prandtl-Glauert) puffs near Mach 1 at low altitude
        const m = s.mach || 0;
        const trRate = (m > 0.93 && m < 1.12 && p.y < 3000) ? 90 * (1 - Math.abs(m - 1.02) / 0.1) : 0;
        const ntr = count('trans', Math.max(0, trRate), dt);
        for (let i = 0; i < ntr; i++) {
          const pf = spec.puff || { w: 1.8, z0: 1.5, z1: 3.0 };
          const o = toWorld(q, p, [rnd(pf.w), 0.3, pf.z0 + R() * (pf.z1 - pf.z0)]);
          // the condensate is left behind in the air mass (it does not travel with the aircraft: at 0.97 v it ran ahead of the
          // jet as soon as the speed dropped through Mach 1 and filled the cockpit view)
          fx.puff({ x: o.x, y: o.y, z: o.z, vx: v.x * 0.35 + rnd(1), vy: v.y * 0.35 + rnd(1), vz: v.z * 0.35 + rnd(1),
            life: 0.7 + R() * 0.4, s0: 0.5, s1: 2.6, r: 1, g: 1, b: 1, a: 0.3, drag: 3.0 });
        }
      }

      // ---- PISTON / TWO-STROKE exhaust puffs (ultralight, paraglider)
      if (kind !== 'jet' && !s.crashed) {
        const thr = s.throttle || 0;
        const nEng = spec.exhausts ? spec.exhausts.length : 1;
        const ne = count('exh', thr * (kind === 'ppg' ? 22 : kind === 'seaplane' ? 12 * nEng : 16), dt);   // 12 puffs/s per engine
        for (let i = 0; i < ne; i++) {
          // a rotating engine index: with one or two puffs a frame, i % n always restarted at engine 0, so only ONE engine smoked
          const o = toWorld(q, p, spec.exhausts ? spec.exhausts[(exhaustTurn++) % nEng] : spec.exhaust);
          fx.puff({ x: o.x, y: o.y, z: o.z, vx: v.x * 0.55 - fwd.x * 3 + rnd(0.4), vy: v.y * 0.55 - fwd.y * 3 + 0.2 + rnd(0.4), vz: v.z * 0.55 - fwd.z * 3 + rnd(0.4),
            life: 1.0 + R() * 0.6, s0: 0.1, s1: kind === 'ppg' ? 0.55 : 0.75, r: 0.74, g: 0.76, b: 0.82, a: 0.2 + thr * 0.1, drag: 1.6, grav: -0.4 });
        }
      }

      // ---- SEAPLANE on the water: bow wave, chine spray along the hull, a rooster tail and a foam wake
      if (kind === 'seaplane' && s.afloat && speed > 1.2) {
        const sc = spec.scale || 1;
        const hl = Math.hypot(fwd.x, fwd.z) || 1;
        const hx = fwd.x / hl, hz = fwd.z / hl, sx = hz, sz = -hx;                // heading and right-hand vectors on the water
        const u = Math.min(1, speed / 11);                                         // the hump: most spray while ploughing through it
        const plough = Math.min(1, speed / 9) * (speed > 22 ? Math.max(0.35, 1 - (speed - 22) / 30) : 1);
        const nb = count('spray', plough * 150 * sc * 0.6, dt);
        for (let i = 0; i < nb; i++) {
          const src = spec.bow[i % spec.bow.length], sd = Math.sign(src[0]) || 1;
          const o = toWorld(q, p, src);
          fx.puff({ x: o.x, y: 0.15, z: o.z, vx: v.x * 0.35 + sx * sd * (2.5 + R() * 3) * sc * 0.6 + rnd(0.5), vy: (2.5 + R() * 3.5) * Math.sqrt(sc), vz: v.z * 0.35 + sz * sd * (2.5 + R() * 3) * sc * 0.6 + rnd(0.5),
            life: 0.7 + R() * 0.6, s0: 0.25 * sc, s1: 1.2 * sc, r: 0.95, g: 0.99, b: 1.0, a: 0.55, drag: 1.1, grav: 7 });
        }
        const nc = count('chine', u * (speed > 20 ? 0.6 : 1) * 70 * sc * 0.6, dt);
        for (let i = 0; i < nc; i++) {
          const src = spec.chine[i % spec.chine.length], sd = Math.sign(src[0]) || 1;
          const o = toWorld(q, p, src);
          fx.puff({ x: o.x, y: 0.12, z: o.z, vx: v.x * 0.5 + sx * sd * (1.5 + R() * 2.5) * sc * 0.5, vy: 1.2 + R() * 2.2, vz: v.z * 0.5 + sz * sd * (1.5 + R() * 2.5) * sc * 0.5,
            life: 0.6 + R() * 0.5, s0: 0.2 * sc, s1: 0.9 * sc, r: 0.94, g: 0.98, b: 1.0, a: 0.4, drag: 1.3, grav: 6 });
        }
        const nt = count('tire', u * 40 * sc * 0.6, dt);
        for (let i = 0; i < nt; i++) {
          const o = toWorld(q, p, spec.tail[0]);
          fx.puff({ x: o.x + rnd(0.6 * sc), y: 0.2, z: o.z + rnd(0.6 * sc), vx: v.x * 0.55 + rnd(1.2), vy: 1.5 + R() * 3, vz: v.z * 0.55 + rnd(1.2),
            life: 0.9 + R() * 0.7, s0: 0.3 * sc, s1: 1.4 * sc, r: 0.93, g: 0.98, b: 1.0, a: 0.35, drag: 1.0, grav: 5 });
        }
        // low foam wake along the track
        const nw = count('dust', Math.min(1, speed / 6) * 26 * sc * 0.6, dt);
        for (let i = 0; i < nw; i++) {
          const back = (spec.tail[0][2] + R() * 4 * sc), side = rnd(0.8 * sc);
          fx.puff({ x: p.x - hx * back + sx * side, y: 0.07, z: p.z - hz * back + sz * side, vx: rnd(0.3), vy: 0.1, vz: rnd(0.3),
            life: 2.4 + R() * 1.5, s0: 0.5 * sc, s1: 1.8 * sc, r: 0.9, g: 0.97, b: 1.0, a: 0.2, drag: 1, grav: 0 });
        }
      }

      // ---- spray over the sea when flying low (a rooster tail behind the jet, a wake behind the light aircraft)
      if (overWater && agl < spec.sprayH && speed > (kind === 'ppg' ? 5 : 14) && !s.onGround) {
        const k = 1 - Math.max(0, agl) / spec.sprayH;
        const rate = k * k * Math.min(1, speed / 40) * (kind === 'jet' ? 260 : 120);
        const nsp = count('spray', rate, dt);
        const sideX = fwd.z, sideZ = -fwd.x;                        // horizontal right-hand vector
        const hl = Math.hypot(fwd.x, fwd.z) || 1;
        const hx = fwd.x / hl, hz = fwd.z / hl;
        for (let i = 0; i < nsp; i++) {
          const back = 2 + R() * (kind === 'jet' ? 10 : 5);
          const side = (R() < 0.5 ? -1 : 1) * (0.4 + R()) * spec.sprayW;
          const j = R() * dt;
          fx.puff({ x: p.x - hx * back + sideX / hl * side - v.x * j, y: 0.25 + R() * 0.3, z: p.z - hz * back + sideZ / hl * side - v.z * j,
            vx: v.x * 0.25 + sideX / hl * side * 1.2 + rnd(1.2), vy: 2 + R() * (kind === 'jet' ? 9 : 4) * k, vz: v.z * 0.25 + sideZ / hl * side * 1.2 + rnd(1.2),
            life: 0.9 + R() * 0.7, s0: 0.35 * (kind === 'jet' ? 1.6 : 1), s1: 1.6 * (kind === 'jet' ? 2 : 1), r: 0.93, g: 0.98, b: 1.0, a: 0.5 * k + 0.1, drag: 1.2, grav: 7 });
        }
      }

      // ---- ground effects: dust / sand while rolling on soft ground, tyre smoke on touchdown
      let surf = CLS.GRASS;
      if (w && s.onGround) surf = w.classAt(p.x, p.z);
      const hard = surf === CLS.PAVE || surf === CLS.AIRFIELD || surf === CLS.URBAN;
      if (s.onGround && speed > 3 && !hard && !overWater) {
        const sand = surf === CLS.BEACH;
        const rate = Math.min(1, speed / 25) * (kind === 'jet' ? 90 : 50) * (sand ? 1.4 : 0.8);
        const nd = count('dust', rate, dt);
        for (let i = 0; i < nd; i++) {
          const m = spec.mains[Math.floor(R() * spec.mains.length)];
          const o = toWorld(q, p, [m[0], m[1] + 0.1, m[2]]);
          fx.puff({ x: o.x, y: Math.max(o.y, gH + 0.1), z: o.z, vx: v.x * 0.3 + rnd(1.5), vy: 0.8 + R() * 2.2, vz: v.z * 0.3 + rnd(1.5),
            life: 0.9 + R() * 0.8, s0: 0.15 * spec.dustSize, s1: 1.4 * spec.dustSize,
            r: sand ? 0.88 : 0.62, g: sand ? 0.8 : 0.62, b: sand ? 0.6 : 0.42, a: sand ? 0.45 : 0.32, drag: 1.5, grav: -0.3 });
        }
      }
      if (events) {
        for (const ev of events) {
          if (ev.type !== 'touchdown') continue;
          const strength = Math.min(1, 0.3 + (ev.vy || 0) / 4);
          const n = Math.round((kind === 'jet' ? 30 : 16) * strength * fx.share);
          for (let i = 0; i < n; i++) {
            const m = spec.mains[Math.floor(R() * spec.mains.length)];
            const o = toWorld(q, p, [m[0], m[1] + 0.1, m[2]]);
            fx.puff({ x: o.x, y: Math.max(o.y, gH + 0.1), z: o.z, vx: v.x * 0.35 + rnd(1.5), vy: 0.4 + R() * 1.2, vz: v.z * 0.35 + rnd(1.5),
              life: 1.0 + R() * 0.9, s0: 0.35 * spec.dustSize, s1: 2.2 * spec.dustSize,
              r: hard ? 0.9 : 0.74, g: hard ? 0.9 : 0.7, b: hard ? 0.92 : 0.5, a: hard ? 0.5 : 0.4, drag: 1.4, grav: -0.2 });
          }
        }
      }
    },
  };
}
