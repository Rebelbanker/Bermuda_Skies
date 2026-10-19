// Blowing sand: low wind-driven streamers and tiny grains lifting off dry beach sand, in gusts, drifting downwind
// (the same wind that moves the clouds). Camera-centred wrapping grid of 3 m cells, like groundcover.js; only beach
// cells emit. Everything is animated in the vertex shader, so the per-frame cost is one small uniform write.

import * as THREE from 'three';
import { CLS } from './world.js';
import { WIND } from './detail.js';
import { keepAlpha } from './post.js';
import { meshHeight } from './terrain.js';
import { hash2, cellSlot } from './groundcover.js';

const COMMON = /* glsl */`
  uniform float uTime; uniform float uStrength; uniform vec2 uWind;
  attribute vec4 aAnchor;      // x, y, z of the cell's emitter, w = 1 on beach (0 = nothing here)
  attribute vec4 aSeed;        // four random numbers per instance
  float gust(vec2 p) { return clamp(0.45 + 0.9 * (0.5 + 0.5 * sin(uTime * 0.31 + p.x * 0.013 + p.y * 0.019)) * (0.6 + 0.4 * sin(uTime * 0.83 + p.x * 0.05)), 0.0, 1.0); }
`;
const STREAK_VS = /* glsl */`
  ${COMMON}
  varying vec2 vUv; varying float vA;
  void main() {
    vUv = uv;
    float speed = 0.05 + 0.04 * aSeed.x, ph = fract(uTime * speed + aSeed.y);
    float travel = ph * (8.0 + 10.0 * aSeed.z);
    vec3 base = aAnchor.xyz + vec3(uWind.x, 0.0, uWind.y) * travel + vec3(0.0, 0.05 + 0.25 * sin(ph * 3.14159), 0.0);
    float len = 1.3 + 2.4 * aSeed.w, hgt = 0.12 + 0.22 * aSeed.x, wid = 0.35 + 0.5 * aSeed.z;
    // axis along the wind; the vertical quad has z = 0, the flat one has y = 0 and spans z
    vec3 ax = vec3(uWind.x, 0.0, uWind.y), side = vec3(-uWind.y, 0.0, uWind.x);
    vec3 p = base + ax * position.x * len + vec3(0.0, 1.0, 0.0) * position.y * hgt + side * position.z * wid;
    float d = distance(p, cameraPosition);
    vA = aAnchor.w * uStrength * gust(aAnchor.xz) * sin(ph * 3.14159) * (1.0 - smoothstep(30.0, 55.0, d)) * smoothstep(0.5, 2.5, d);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const STREAK_FS = /* glsl */`
  varying vec2 vUv; varying float vA;
  void main() {
    float u = vUv.x, v = vUv.y;
    float edge = smoothstep(0.0, 0.35, u) * smoothstep(1.0, 0.55, u) * smoothstep(0.0, 0.5, v) * smoothstep(1.0, 0.5, v);
    float band = 0.65 + 0.35 * sin(u * 23.0 + v * 7.0);
    float a = edge * band * vA * 0.75;
    if (a < 0.004) discard;
    gl_FragColor = vec4(0.95, 0.86, 0.70, a);
  }`;
const GRAIN_VS = /* glsl */`
  ${COMMON}
  varying float vA; varying vec2 vUv;
  void main() {
    vUv = uv;
    float speed = 0.35 + 0.3 * aSeed.x, ph = fract(uTime * speed + aSeed.y);
    float travel = ph * (1.5 + 2.5 * aSeed.z);
    float hop = 4.0 * ph * (1.0 - ph) * (0.12 + 0.35 * aSeed.w);
    vec3 p = aAnchor.xyz + vec3(aSeed.z - 0.5, 0.0, aSeed.w - 0.5) * 3.0 + vec3(uWind.x, 0.0, uWind.y) * travel + vec3(0.0, 0.02 + hop, 0.0);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    p += (right * position.x + up * position.y) * (0.022 + 0.02 * aSeed.x);
    float d = distance(p, cameraPosition);
    vA = aAnchor.w * uStrength * gust(aAnchor.xz) * (1.0 - smoothstep(18.0, 38.0, d)) * smoothstep(1.0, 4.0, d);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const GRAIN_FS = /* glsl */`
  varying float vA; varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.5, 1.0, r)) * vA * 0.9;
    if (a < 0.01) discard;
    gl_FragColor = vec4(0.97, 0.9, 0.76, a);
  }`;

function streakGeometry(n, anchor, seed) {
  const g = new THREE.InstancedBufferGeometry();
  // a vertical quad (z = 0) and a flat quad (y = 0), each x in -0.5..0.5; uv.x runs along the wind
  const pos = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, -0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  g.setAttribute('aAnchor', anchor); g.setAttribute('aSeed', seed);
  g.instanceCount = n;
  return g;
}
function grainGeometry(n, anchor, seed) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aAnchor', anchor); g.setAttribute('aSeed', seed);
  g.instanceCount = n;
  return g;
}

export function buildSand(scene, world) {
  const N = 24, C = 3, STREAKS = 3, GRAINS = 7;
  const classAt = (x, z) => world.classAt(x, z);
  const own = new Int32Array(N * N * 2).fill(-2147483648);
  const nS = N * N * STREAKS, nG = N * N * GRAINS;
  const anS = new THREE.InstancedBufferAttribute(new Float32Array(nS * 4), 4), sdS = new THREE.InstancedBufferAttribute(new Float32Array(nS * 4), 4);
  const anG = new THREE.InstancedBufferAttribute(new Float32Array(nG * 4), 4), sdG = new THREE.InstancedBufferAttribute(new Float32Array(nG * 4), 4);
  anS.setUsage(THREE.DynamicDrawUsage); anG.setUsage(THREE.DynamicDrawUsage);
  const wl = Math.hypot(WIND.x, WIND.z);
  const U = { uTime: { value: 0 }, uStrength: { value: 1 }, uWind: { value: new THREE.Vector2(WIND.x / wl, WIND.z / wl) } };
  const mk = (vs, fs) => keepAlpha(new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  const streaks = new THREE.Mesh(streakGeometry(nS, anS, sdS), mk(STREAK_VS, STREAK_FS));
  const grains = new THREE.Mesh(grainGeometry(nG, anG, sdG), mk(GRAIN_VS, GRAIN_FS));
  for (const m of [streaks, grains]) { m.frustumCulled = false; m.renderOrder = 3; m.name = 'sand'; }
  const group = new THREE.Group(); group.name = 'blowingSand'; group.add(streaks, grains); scene.add(group);

  function fill(ci, cj) {
    const slot = cellSlot(ci, cj, N), cx = (ci + 0.5) * C, cz = (cj + 0.5) * C, beach = classAt(cx, cz) === CLS.BEACH;
    const y = beach ? meshHeight(cx, cz) : 0;
    for (const [an, sd, count, salt] of [[anS, sdS, STREAKS, 0], [anG, sdG, GRAINS, 50]]) {
      for (let s = 0; s < count; s++) {
        const o = (slot * count + s) * 4, jx = (hash2(ci, cj, salt + s * 5 + 1) - 0.5) * C, jz = (hash2(ci, cj, salt + s * 5 + 2) - 0.5) * C;
        an.array[o] = cx + jx; an.array[o + 1] = y; an.array[o + 2] = cz + jz; an.array[o + 3] = beach ? 1 : 0;
        sd.array[o] = hash2(ci, cj, salt + s * 5 + 3); sd.array[o + 1] = hash2(ci, cj, salt + s * 5 + 4); sd.array[o + 2] = hash2(ci, cj, salt + s * 5 + 5); sd.array[o + 3] = hash2(ci, cj, salt + s * 5 + 6);
      }
    }
  }
  let enabled = true, strength = 1, filled = false;
  const api = {
    group,
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; group.visible = enabled && strength > 0; },
    setQuality(Q) { strength = Q && Q.detail !== undefined ? Math.min(1, Q.detail) : 1; U.uStrength.value = strength; group.visible = enabled && strength > 0; },
    update(t, dt, cam) {
      U.uTime.value = t;
      if (!enabled || strength <= 0) { group.visible = false; return; }
      const agl = cam.y - meshHeight(cam.x, cam.z);
      if (agl > 90) { group.visible = false; return; }
      group.visible = true;
      const ci0 = Math.floor(cam.x / C), cj0 = Math.floor(cam.z / C), half = N >> 1;
      let n = 0, any = false;
      for (let dj = -half; dj < half; dj++) for (let di = -half; di < half; di++) {
        const ci = ci0 + di, cj = cj0 + dj, slot = cellSlot(ci, cj, N);
        if (own[slot * 2] === ci && own[slot * 2 + 1] === cj) continue;
        if (filled && n >= 120) continue;
        fill(ci, cj); own[slot * 2] = ci; own[slot * 2 + 1] = cj; n++; any = true;
      }
      filled = true;
      if (any) { anS.needsUpdate = true; sdS.needsUpdate = true; anG.needsUpdate = true; sdG.needsUpdate = true; }
    },
  };
  api.setQuality(null);
  return api;
}
