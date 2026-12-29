// Humpback whales off the paraglider launch beach (behaviour in js/whales-plan.js).
//
// Each whale is one lofted body (slate back, white throat and belly, small dorsal hump, tubercles on the snout) whose tail end
// swings in the vertex shader, two long white flippers on pivots, and flukes with a white underside. Parts below the water
// are tinted towards the water colour and fade with depth in the fragment shader, so a whale 3 m down reads as a dark shape
// in the turquoise and one in 12 m is a faint shadow; the sea itself never writes depth, so this is what puts them "under" it.
// Blows (the bushy spout), splashes and foam are instanced billboards.

import * as THREE from 'three';
import { loftRings } from './loft.js';
import { keepAlpha } from './post.js';
import { createPod, POD, bodyProfile } from './whales-plan.js';

const DARK = [0.21, 0.26, 0.35], LIGHT = [0.93, 0.95, 0.97];
const hash = (i) => { let h = Math.imul(i + 1, 374761393); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Rings of lens-shaped sections along x (a flipper or the flukes). chordFn(a) -> {le, te, t, up, whiteBelow}, a = 0..1 along the span. */
function lensGeometry(xs, fn, colorFn, { capStart = false } = {}) {
  const rings = [], cols = [];
  const cs = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 0.8, 0.6, 0.4, 0.2];
  for (let i = 0; i < xs.length; i++) {
    const { x, a } = xs[i], f = fn(a, x), ring = [];
    cs.forEach((c, j) => {
      const top = j <= 5, edge = Math.sin(Math.PI * c);
      ring.push(new THREE.Vector3(x, f.up + (top ? 1 : -1) * f.t * Math.pow(edge, 0.7), f.le + (f.te - f.le) * c));
      cols.push(colorFn(a, c, top));
    });
    rings.push(ring);
  }
  const g = loftRings(rings, { capStart, capEnd: true });
  const n = g.getAttribute('position').count;
  while (cols.length < n) cols.push(cols[cols.length - 1]);
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols.flat(), 3));
  return g;
}

export function flipperGeometry() {
  const xs = []; for (let i = 0; i <= 12; i++) { const a = i / 12; xs.push({ x: a * 0.30, a }); }
  return lensGeometry(xs, (a) => {
    const chord = 0.016 + 0.078 * Math.pow(Math.sin(Math.PI * Math.min(1, a * 1.08 + 0.05)), 0.7) * (1 - 0.5 * a);
    const scallop = 0.004 * Math.sin(a * 36) * smooth(0.15, 0.4, a);
    const le = 0.012 - 0.02 * a * a + scallop;
    return { le, te: le - chord, t: 0.0095 * (1 - 0.65 * a), up: 0 };
  }, (a, c, top) => (top ? mix3([0.62, 0.68, 0.76], LIGHT, smooth(0.0, 0.5, a)) : LIGHT));
}

export function flukeGeometry() {
  const xs = []; for (let i = -8; i <= 8; i++) { const a = i / 8; xs.push({ x: a * 0.16, a: Math.abs(a), s: a }); }
  return lensGeometry(xs, (a) => {
    const chord = 0.014 + 0.05 * (1 - 0.8 * a * a * a) + 0.005 * Math.sin(a * 30) * smooth(0.12, 0.35, a);
    const le = -0.074 * a + 0.012;
    const notch = 0.012 * Math.max(0, 1 - a / 0.09);
    return { le, te: le - chord + notch, t: 0.0075 * (1 - 0.85 * a), up: 0.012 * a * a };
  }, (a, c, top) => (top ? DARK : mix3(LIGHT, [0.35, 0.4, 0.48], smooth(0.75, 1.0, c) * 0.7 + smooth(0.8, 1.0, a) * 0.3)), { capStart: true });
}

/** Body of unit length: snout at z = +0.40, root of the tail at z = -0.40, y up. Returns the geometry with vertex colours. */
export function bodyGeometry() {
  const N = 44, M = 16, rings = [], cols = [];
  for (let i = 0; i <= N; i++) {
    const u = Math.pow(i / N, 1.0), p = bodyProfile(u), z = 0.40 - 0.8 * u;
    const cy = 0.012 * Math.sin(Math.PI * Math.min(1, u * 1.1));
    const ring = [];
    for (let j = 0; j < M; j++) {
      const th = j / M * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const e = 2 / 2.5;
      let x = p.hw * Math.sign(c) * Math.pow(Math.abs(c), e), y = p.hh * Math.sign(s) * Math.pow(Math.abs(s), e);
      if (s < 0 && u < 0.35) y *= 1.12;                                              // the deep lower jaw and throat
      if (s > 0) y += 0.030 * Math.exp(-Math.pow((u - 0.70) / 0.045, 2)) * s;       // the dorsal hump
      if (u < 0.1 && s > 0) y *= 0.8;                                                // flat top to the rostrum
      ring.push(new THREE.Vector3(x, cy + y, z));
      // colour: dark back and flanks, white belly and throat, a little white on the tail underside
      const belly = smooth(-0.1, -0.6, s) * (0.25 + 0.75 * smooth(0.62, 0.42, u)) * (0.75 + 0.25 * hash(i * 31 + j));
      const flank = smooth(0.5, 0.9, u) * smooth(-0.2, -0.5, s) * 0.4;
      cols.push(mix3(DARK, LIGHT, Math.min(1, belly + flank)));
    }
    rings.push(ring);
  }
  const g = loftRings(rings, { capEnd: true });
  const pos = g.getAttribute('position');
  while (cols.length < pos.count) cols.push(DARK);
  const col = cols.flat();
  // the extras: dorsal fin, snout tubercles, eyes (merged in as plain geometry with a colour)
  const extra = [];
  const addPart = (geo, x, y, z, rx, color) => { geo.rotateX(rx); geo.translate(x, y, z); extra.push([geo.index ? geo.toNonIndexed() : geo, color]); };
  addPart(new THREE.ConeGeometry(0.014, 0.036, 5), 0, 0.118, 0.40 - 0.8 * 0.715, -0.5, DARK);
  for (let k = 0; k < 9; k++) {
    const u = 0.025 + 0.012 * k, p = bodyProfile(u), side = (k % 3) - 1;
    addPart(new THREE.IcosahedronGeometry(0.0052, 0), side * p.hw * 0.5, 0.012 + p.hh * 0.62, 0.40 - 0.8 * u, 0, [0.3, 0.33, 0.4]);
  }
  for (const sd of [-1, 1]) addPart(new THREE.IcosahedronGeometry(0.0085, 0), sd * 0.083, -0.012, 0.40 - 0.8 * 0.14, 0, [0.02, 0.03, 0.04]);
  const bodyNon = g.toNonIndexed(), bp = bodyNon.getAttribute('position'), bn = bodyNon.getAttribute('normal');
  // body colours are per original vertex: re-expand with the index
  const idx = g.index.array, bc = new Float32Array(idx.length * 3);
  for (let t = 0; t < idx.length; t++) { bc[t * 3] = col[idx[t] * 3]; bc[t * 3 + 1] = col[idx[t] * 3 + 1]; bc[t * 3 + 2] = col[idx[t] * 3 + 2]; }
  const P = [Array.from(bp.array)], Nn = [Array.from(bn.array)], C = [Array.from(bc)];
  for (const [geo, color] of extra) {
    geo.computeVertexNormals();
    P.push(Array.from(geo.getAttribute('position').array)); Nn.push(Array.from(geo.getAttribute('normal').array));
    const cc = []; for (let i = 0; i < geo.getAttribute('position').count; i++) cc.push(...color);
    C.push(cc);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(Nn.flat(), 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C.flat(), 3));
  return out;
}

/** body + flukes merged into one non-indexed geometry (so the tail bends with the body in the shader) */
function bodyWithFlukes() {
  const a = bodyGeometry(), fl = flukeGeometry();
  fl.translate(0, 0.0, -0.40);
  const f = fl.toNonIndexed();
  const arrs = (g) => ['position', 'normal', 'color'].map((k) => Array.from(g.getAttribute(k).array));
  const A = arrs(a), B = arrs(f), out = new THREE.BufferGeometry();
  ['position', 'normal', 'color'].forEach((k, i) => out.setAttribute(k, new THREE.Float32BufferAttribute(A[i].concat(B[i]), 3)));
  out.computeBoundingSphere();
  return out;
}

// ---------------------------------------------------------------- materials
let rampTex = null;
function ramp() {
  if (!rampTex) { rampTex = new THREE.DataTexture(new Uint8Array([140, 215, 255]), 3, 1, THREE.RedFormat); rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.generateMipmaps = false; rampTex.needsUpdate = true; }
  return rampTex;
}
const WATER = new THREE.Color(0.012, 0.22, 0.32);

function whaleMaterial(bend, uniforms) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp(), transparent: true, depthWrite: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uAmp = uniforms.uAmp; sh.uniforms.uPhase = uniforms.uPhase; sh.uniforms.uWater = { value: WATER };
    sh.vertexShader = 'uniform float uAmp; uniform float uPhase; varying float vWY;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${bend ? `float bnd = clamp((0.15 - position.z) / 0.6, 0.0, 1.0); bnd *= bnd;
        transformed.y += uAmp * sin(uPhase + position.z * 8.0) * bnd;
        transformed.x += uAmp * 0.22 * sin(uPhase * 0.5 + position.z * 5.0) * bnd;` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWY = (modelMatrix * vec4(transformed, 1.0)).y;`);
    sh.fragmentShader = 'uniform vec3 uWater; varying float vWY;\n' + sh.fragmentShader
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        float dep = max(0.0, -vWY);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uWater, (1.0 - exp(-dep * 0.17)) * 0.78);
        gl_FragColor.a = exp(-dep * 0.055);`);
  };
  m.customProgramCacheKey = () => 'whale' + (bend ? 'B' : 'F');
  return keepAlpha(m);
}

// ---------------------------------------------------------------- spray (blows, splashes, foam): instanced billboards
function buildSpray(scene, max) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
  const aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3), aSA = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  aPos.setUsage(THREE.DynamicDrawUsage); aSA.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aPos', aPos); g.setAttribute('aSA', aSA);
  g.instanceCount = max;
  const mat = keepAlpha(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aPos; attribute vec2 aSA; varying vec2 vUv; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(aPos, 1.0); mv.xy += position.xy * aSA.x; gl_Position = projectionMatrix * mv; vUv = position.xy * 2.0; vA = aSA.y; }`,
    fragmentShader: `varying vec2 vUv; varying float vA;
      void main(){ float d = length(vUv); if (d > 1.0 || vA < 0.01) discard; float a = (1.0 - smoothstep(0.35, 1.0, d)) * vA; gl_FragColor = vec4(0.96, 0.99, 1.0, a); }`,
  }));
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 6;
  scene.add(mesh);
  const P = Array.from({ length: max }, () => ({ live: false }));
  let cursor = 0;
  const rnd = Math.random;
  function spawn(p) { const q = P[cursor]; cursor = (cursor + 1) % max; Object.assign(q, p, { live: true, age: -(p.delay || 0) }); }
  return {
    mesh, P,
    blow(x, y, z, s) {
      for (let i = 0; i < 16; i++) {
        spawn({ x, y, z, vx: (rnd() - 0.5) * 1.6 * s, vy: (5.2 + rnd() * 2.6) * Math.sqrt(s), vz: (rnd() - 0.5) * 1.6 * s, drag: 1.3, g: 1.5, s0: 0.4 * s, s1: (1.3 + rnd() * 0.7) * s, life: 1.5 + rnd() * 0.8, a0: 0.7, delay: rnd() * 0.3 });
      }
    },
    splash(x, z, s) {
      const n = Math.round(10 + 22 * Math.min(1.6, s));
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.28, sp = (1.2 + rnd() * 3.2) * Math.sqrt(s);
        spawn({ x, y: 0.2, z, vx: Math.cos(a) * sp, vy: (3.5 + rnd() * 5) * Math.sqrt(s), vz: Math.sin(a) * sp, drag: 0.5, g: 9.8, s0: (0.3 + rnd() * 0.4) * Math.sqrt(s), s1: (0.5 + rnd() * 0.6) * Math.sqrt(s), life: 1.0 + rnd() * 0.7, a0: 0.8 });
      }
      for (let i = 0; i < 8; i++) {
        const a = rnd() * 6.28, sp = (0.4 + rnd() * 1.2) * s;
        spawn({ x: x + Math.cos(a) * s, y: 0.08, z: z + Math.sin(a) * s, vx: Math.cos(a) * sp, vy: 0, vz: Math.sin(a) * sp, drag: 0.6, g: 0, s0: 1.4 * s, s1: 4.2 * s, life: 3.2 + rnd() * 1.2, a0: 0.3 });
      }
    },
    update(dt) {
      for (let i = 0; i < max; i++) {
        const p = P[i];
        if (!p.live) { aSA.setXY(i, 0, 0); continue; }
        p.age += dt;
        if (p.age < 0) { aSA.setXY(i, 0, 0); continue; }
        if (p.age >= p.life) { p.live = false; aSA.setXY(i, 0, 0); continue; }
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y < 0.05 && p.g > 5) p.y = 0.05;
        const t = p.age / p.life;
        aPos.setXYZ(i, p.x, p.y, p.z);
        aSA.setXY(i, p.s0 + (p.s1 - p.s0) * Math.sqrt(t), p.a0 * (1 - t) * Math.min(1, p.age * 6));
      }
      aPos.needsUpdate = true; aSA.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- the pod in the scene
export function buildWhales(scene, world, sb, depthAt, home, onSplash) {
  // start in the nearest open water deep enough for them that the paraglider will fly towards (the launch heading), so the pod is in view from the beach
  const hd = (home.headingDeg ?? 80) * Math.PI / 180;
  const pod = createPod({ seed: 11, depthAt, home, prefer: Math.atan2(-Math.cos(hd), Math.sin(hd)) });
  const group = new THREE.Group();
  group.name = 'whales';
  scene.add(group);
  const bodyG = bodyWithFlukes(), flipG = flipperGeometry();
  const whales = pod.whales.map((w, i) => {
    const uni = { uAmp: { value: 0.03 }, uPhase: { value: 0 } };
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    root.scale.setScalar(w.len);
    const body = new THREE.Mesh(bodyG, whaleMaterial(true, uni));
    body.frustumCulled = false;
    root.add(body);
    const mkFlip = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.092, -0.046, 0.40 - 0.8 * 0.27);
      pivot.scale.x = side;
      const mesh = new THREE.Mesh(flipG, whaleMaterial(false, uni));
      mesh.frustumCulled = false;
      pivot.add(mesh); root.add(pivot);
      return pivot;
    };
    const fl = mkFlip(-1), fr = mkFlip(1);
    group.add(root);
    return { w, root, uni, fl, fr, body };
  });
  const spray = buildSpray(scene, 384);
  let far = false;

  function update(dt, cam) {
    const d = Math.hypot(cam.x - pod.x, cam.z - pod.z);
    pod.update(dt);
    for (const e of pod.drain()) {
      if (e.type === 'blow') spray.blow(e.x, e.y, e.z, e.s);
      else if (e.type === 'splash') { spray.splash(e.x, e.z, e.s); if (onSplash) onSplash(e.x, e.z, e.s); }
    }
    far = d > 9000;
    group.visible = !far;
    if (far) return;
    for (const o of whales) {
      const w = o.w, r = o.root;
      r.position.set(w.x, w.y, w.z);
      r.rotation.set(-w.pitch, w.h, w.roll);
      o.uni.uAmp.value = w.amp; o.uni.uPhase.value = w.phase;
      // the left pivot is mirrored (scale.x = -1), so its sweep and droop angles have the opposite sign
      o.fr.rotation.set(0, 0.62, -(0.42 - w.flipR * 0.5));
      o.fl.rotation.set(0, -0.62, 0.42 - w.flipL * 0.5);
    }
    spray.update(dt);
  }
  return { pod, update, group, spray, whales, count: whales.length };
}
