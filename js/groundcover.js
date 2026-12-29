// Ground cover: the small things you only see when you are low and slow. Grass tufts, wild flowers, pebbles and rocks,
// shells, seaweed and driftwood on the beaches, and larger grass clumps for the middle distance.
//
// Everything is placed in a camera-centred grid of cells that wraps around (a toroidal buffer), the way the tree chunks
// are range-culled: only the row or column of cells that just came into range is generated when you move, so the cost is
// flat wherever you fly. Each object has its own cut-off distance (thinning with range, in the vertex shader; nothing ever scales, so
// nothing seems to grow as you approach, and no fog is needed) and sways in the wind. Each level of detail stops above its own height (70 / 170 m), and `?nocover` switches the whole thing off.

import * as THREE from 'three';
import { CLS } from './world.js';
import { WIND } from './detail.js';
import { meshHeight, getWorld } from './terrain.js';

// ---------------------------------------------------------------- pure placement rules (unit-tested in node)
/** Deterministic hash of a cell and a salt to [0, 1). */
export function hash2(i, j, s = 0) {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul((s | 0) + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Slot of cell (ci, cj) in an N x N wrapping buffer. */
export function cellSlot(ci, cj, N) { return (((cj % N) + N) % N) * N + (((ci % N) + N) % N); }

// grass tufts per land-cover class: probability per slot, height scale, base colour (sRGB hex)
export const TUFT = {
  [CLS.LAND]:    { p: 0.85, h: 1.0, col: 0x6a9a44 },
  [CLS.GRASS]:   { p: 1.0,  h: 1.0, col: 0x7fb04a },
  [CLS.FARM]:    { p: 1.0,  h: 1.25, col: 0x8fae52 },
  [CLS.GOLF]:    { p: 1.0,  h: 0.45, col: 0x7cbc4e },
  [CLS.AIRFIELD]:{ p: 0.7,  h: 0.5, col: 0x78ac48 },
  [CLS.SCRUB]:   { p: 0.8,  h: 1.3, col: 0x5f8f3e },
  [CLS.WET]:     { p: 0.9,  h: 1.7, col: 0x4f8a52 },
  [CLS.URBAN]:   { p: 0.3,  h: 0.8, col: 0x74a248 },
  [CLS.WOOD]:    { p: 0.3,  h: 0.9, col: 0x3d6f3a },
  [CLS.ROCK]:    { p: 0.1,  h: 0.7, col: 0x6f8a4a },
};
const FLOWER_P = { [CLS.GRASS]: 0.05, [CLS.LAND]: 0.045, [CLS.FARM]: 0.04, [CLS.URBAN]: 0.03, [CLS.SCRUB]: 0.03, [CLS.GOLF]: 0.01, [CLS.AIRFIELD]: 0.02 };

const nearSea = (ctx, x, z, d) => ctx.classAt(x + d, z) === CLS.SEA || ctx.classAt(x - d, z) === CLS.SEA || ctx.classAt(x, z + d) === CLS.SEA || ctx.classAt(x, z - d) === CLS.SEA;
const onRoad = (ctx, x, z) => ctx.roadAt(x, z) > 40;
/** Beach or open water within d metres: no grass there (the sand is often mapped as land a few metres inland). */
const nearShore = (ctx, x, z, d) => { for (const [dx, dz] of [[d, 0], [-d, 0], [0, d], [0, -d], [d * 0.7, d * 0.7], [-d * 0.7, d * 0.7], [d * 0.7, -d * 0.7], [-d * 0.7, -d * 0.7]]) { const c = ctx.classAt(x + dx, z + dz); if (c === CLS.SEA || c === CLS.BEACH) return true; } return false; };

// Each maker returns null (nothing in this slot) or { x, y, z, yaw, sx, sy, sz, col }.
function at(ctx, ci, cj, C, s) { const x = (ci + hash2(ci, cj, s * 7 + 1)) * C, z = (cj + hash2(ci, cj, s * 7 + 2)) * C; return [x, z]; }
function inst(ctx, x, z, yaw, sx, sy, sz, col, lift = 0) { return { x, y: ctx.heightAt(x, z) + lift, z, yaw, sx, sy, sz, col }; }


/** A grass tuft scaled up for a coarser level of detail: fewer, bigger tufts on a bigger grid, same cover. */
function bigTuft(ctx, ci, cj, s, C, salt, scale, pk, shore) {
  const [x, z] = at(ctx, ci, cj, C, s + salt), spec = TUFT[ctx.classAt(x, z)];
  if (!spec || hash2(ci, cj, s * 7 + 91 + salt) > spec.p * pk || onRoad(ctx, x, z) || nearShore(ctx, x, z, shore)) return null;
  const hs = scale * spec.h * (0.7 + 0.6 * hash2(ci, cj, s * 7 + 92 + salt)), v = 0.8 + 0.3 * hash2(ci, cj, s * 7 + 93 + salt);
  return inst(ctx, x, z, hash2(ci, cj, s * 7 + 94 + salt) * 6.283, hs, hs * 0.8, hs, [((spec.col >> 16) & 255) / 255 * v, ((spec.col >> 8) & 255) / 255 * v, (spec.col & 255) / 255 * v]);
}

export const MAKERS = {
  tuft(ctx, ci, cj, s) {
    const [x, z] = at(ctx, ci, cj, 2, s), spec = TUFT[ctx.classAt(x, z)];
    if (!spec || hash2(ci, cj, s * 7 + 3) > spec.p || onRoad(ctx, x, z) || nearShore(ctx, x, z, 7)) return null;
    const hs = spec.h * (0.7 + 0.6 * hash2(ci, cj, s * 7 + 4)), v = 0.82 + 0.34 * hash2(ci, cj, s * 7 + 5);
    return inst(ctx, x, z, hash2(ci, cj, s * 7 + 6) * 6.283, hs ** 0.5, hs, hs ** 0.5, [((spec.col >> 16) & 255) / 255 * v, ((spec.col >> 8) & 255) / 255 * v, (spec.col & 255) / 255 * v]);
  },
  flower(ctx, ci, cj, s, colour) {                    // colour 0 yellow (oxalis), 1 white, 2 pink; one of the three per cell
    const [x, z] = at(ctx, ci, cj, 2, 9), p = FLOWER_P[ctx.classAt(x, z)];
    if (!p || hash2(ci, cj, 31) > p * 3 || Math.floor(hash2(ci, cj, 32) * 3) !== colour || onRoad(ctx, x, z) || nearShore(ctx, x, z, 7)) return null;
    const k = 0.8 + 0.5 * hash2(ci, cj, 33);
    return inst(ctx, x, z, hash2(ci, cj, 34) * 6.283, k, k, k, null);
  },
  pebble(ctx, ci, cj) {
    const [x, z] = at(ctx, ci, cj, 2, 11), c = ctx.classAt(x, z);
    const p = c === CLS.ROCK ? 0.55 : c === CLS.BEACH ? 0.12 : (c === CLS.LAND || c === CLS.SCRUB) ? 0.04 : 0;
    if (!p || hash2(ci, cj, 41) > p || onRoad(ctx, x, z)) return null;
    const big = c === CLS.ROCK && hash2(ci, cj, 42) < 0.3, r = big ? 0.35 + 0.5 * hash2(ci, cj, 43) : 0.05 + 0.12 * hash2(ci, cj, 43);
    const g = 0.62 + 0.3 * hash2(ci, cj, 44), warm = hash2(ci, cj, 45) * 0.06;
    return inst(ctx, x, z, hash2(ci, cj, 46) * 6.283, r * 1.3, r * (0.5 + 0.4 * hash2(ci, cj, 47)), r, [g + warm, g, g - warm * 1.5], r * 0.12);
  },
  shell(ctx, ci, cj) {
    const [x, z] = at(ctx, ci, cj, 2, 13);
    if (ctx.classAt(x, z) !== CLS.BEACH || hash2(ci, cj, 51) > 0.32) return null;
    const k = 0.07 + 0.1 * hash2(ci, cj, 52), t = hash2(ci, cj, 53);
    const col = t < 0.3 ? [0.95, 0.80, 0.75] : t < 0.8 ? [0.97, 0.94, 0.88] : [0.93, 0.75, 0.5];     // pink (Bermuda's pink sand), white, tan
    return inst(ctx, x, z, hash2(ci, cj, 54) * 6.283, k, k * 0.45, k, col, 0.01);
  },
  weed(ctx, ci, cj) {                                   // sargassum and seaweed washed up near the water line
    const [x, z] = at(ctx, ci, cj, 2, 15);
    if (ctx.classAt(x, z) !== CLS.BEACH || !nearSea(ctx, x, z, 9) || hash2(ci, cj, 61) > 0.3) return null;
    const k = 0.22 + 0.4 * hash2(ci, cj, 62), g = 0.8 + 0.5 * hash2(ci, cj, 63);
    return inst(ctx, x, z, hash2(ci, cj, 64) * 6.283, k * 1.5, k * 0.2, k, [0.5 * g, 0.38 * g, 0.15 * g], 0.01);   // golden-brown sargassum
  },
  drift(ctx, ci, cj) {                                  // driftwood
    const [x, z] = at(ctx, ci, cj, 2, 17);
    if (ctx.classAt(x, z) !== CLS.BEACH || hash2(ci, cj, 71) > 0.018) return null;
    const len = 0.7 + 1.6 * hash2(ci, cj, 72), g = 0.55 + 0.25 * hash2(ci, cj, 73);
    return inst(ctx, x, z, hash2(ci, cj, 74) * 6.283, len, 0.07, 0.07, [g * 1.05, g * 0.95, g * 0.8], 0.03);
  },
  clump(ctx, ci, cj, s) { return bigTuft(ctx, ci, cj, s, 6, 20, 2.2, 0.9, 9); },    // ring B: tufts 2.2x bigger, read as grassy texture at 30 to 150 m
  patch(ctx, ci, cj, s) { return bigTuft(ctx, ci, cj, s, 18, 40, 5.0, 0.9, 14); },   // ring C: 5x bigger still, for 150 to 400 m
};

// ---------------------------------------------------------------- geometry
function bufferFrom(pos, col, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const up = new Float32Array(pos.length); for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));          // lit like the ground it grows from
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
/** A fan of curved blades, about 0.45 m high at scale 1. */
export function tuftGeometry(blades = 6) {
  const pos = [], col = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * 6.283 + 0.35 * Math.sin(b * 12.9), h = 0.3 + 0.2 * ((b * 0.618) % 1), w = 0.05, lean = 0.1 + 0.07 * ((b * 0.37) % 1);
    const cx = Math.cos(a), cz = Math.sin(a), tx = -cz, tz = cx, o = pos.length / 3;
    const v = (r, y, wd, sh) => { pos.push(cx * r + tx * wd, y, cz * r + tz * wd); col.push(sh, sh, sh); };
    v(0.03, 0, -w / 2, 0.55); v(0.03, 0, w / 2, 0.55);
    v(0.03 + lean * 0.5, h * 0.55, -w * 0.32, 0.85); v(0.03 + lean * 0.5, h * 0.55, w * 0.32, 0.85);
    v(0.03 + lean * 1.3, h, 0, 1.15);
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  return bufferFrom(pos, col, idx);
}
/** A stem and a five-petal head (about 0.22 m high), petals in the given colour. */
export function flowerGeometry(petal, centre = 0xe8a800) {
  const pos = [], col = [], idx = [], P = new THREE.Color(petal), Cc = new THREE.Color(centre), G = new THREE.Color(0x4f8f3a);
  const push = (x, y, z, c) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
  const s0 = push(-0.01, 0, 0, G), s1 = push(0.01, 0, 0, G), s2 = push(0, 0.22, 0, G);
  idx.push(s0, s1, s2);
  const c0 = push(0, 0.235, 0, Cc);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283, a2 = a + 0.5, a1 = a - 0.5;
    const p0 = push(Math.cos(a1) * 0.02, 0.232, Math.sin(a1) * 0.02, P), p1 = push(Math.cos(a) * 0.065, 0.228, Math.sin(a) * 0.065, P), p2 = push(Math.cos(a2) * 0.02, 0.232, Math.sin(a2) * 0.02, P);
    idx.push(c0, p0, p1, c0, p1, p2);
  }
  return bufferFrom(pos, col, idx);
}

// ---------------------------------------------------------------- the system
function mkMaterial(opts, U, fade, sway, hgt = 0.45) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: !!opts.vertexColors, flatShading: !!opts.flat, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uFade = { value: new THREE.Vector4(...fade) }; sh.uniforms.uSway = { value: sway }; sh.uniforms.uScale = U.uScale; sh.uniforms.uPx = U.uPx; sh.uniforms.uHgt = { value: hgt };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec4 uFade; uniform float uSway; uniform float uScale; uniform float uPx; uniform float uHgt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 iO = vec3(instanceMatrix[3]);
        float dC = distance(iO, cameraPosition) / uScale;
        // each instance has its own cut-off distance, so the cover thins out with range; nothing scales, so nothing "grows" as you approach
        float hh = fract(sin(dot(iO.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float tIn = mix(uFade.x, uFade.y, hh), tOut = mix(uFade.z, uFade.w, hh);
        // soft edges: an instance fades over a band (about 12 % of its distance) instead of switching in one frame; the fragment shader dithers it
        float fd = smoothstep(tIn - (1.0 + 0.12 * abs(tIn)), tIn, dC) * (1.0 - smoothstep(tOut - (1.0 + 0.12 * tOut), tOut, dC));
        // size on screen: fade an instance out as its height drops under a few pixels (each has its own threshold, 1 to 3 px)
        float hh2 = fract(hh * 7.31 + 0.17);
        float apparent = uHgt * length(vec3(instanceMatrix[1])) / (max(dC * uScale, 0.01) * uPx);
        float thr = mix(1.0, 3.0, hh2);
        fd *= smoothstep(0.5 * thr, thr, apparent);
        vFade = fd;
        float on = step(0.004, fd);
        transformed *= on;
        float swv = sin(uTime * 1.7 + iO.x * 0.9 + iO.z * 0.6) * 0.6 + sin(uTime * 3.1 + iO.x * 2.3 + iO.z * 1.1) * 0.25;
        transformed.x += swv * uSway * position.y * position.y * on;`);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFade;');
    // screen-door dither (interleaved gradient noise): vFade 1 draws every pixel, 0 none, in between a fine stipple that thins smoothly
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vFade < 0.999) { float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (vFade <= dn) discard; }`);
    // blades are seen from both sides: light them like the ground (normal up) instead of flipping the normal on back faces
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - 1\.0/, '1.0'));
  };
  return m;
}

export function buildGroundCover(scene, world) {
  const ctx = { classAt: (x, z) => (world.noVeg && world.noVeg(x, z) ? CLS.PAVE : world.classAt(x, z)), roadAt: (x, z) => world.roadAt(x, z), heightAt: (x, z) => meshHeight(x, z) };
  const U = { uTime: { value: 0 }, uScale: { value: 1 }, uPx: { value: 0.0008 } };   // uPx: angle of one screen pixel in radians
  const NA = 44, CA = 2, NS = 26, NB = 52, CB = 6, NC = 44, CC = 18;                // ring A (tufts): 88 m across, S (small items): 52 m, B (clumps): 312 m, C (patches): 792 m
  const wl = Math.hypot(WIND.x, WIND.z); void wl;
  const ico0 = new THREE.IcosahedronGeometry(0.5, 0);
  const drift = new THREE.CylinderGeometry(0.5, 0.5, 1, 5, 1).rotateZ(Math.PI / 2);
  const tuft = tuftGeometry(5), tuft4 = tuftGeometry(4);
  // kind: ring, slots per cell, geometry, material, maker, fade [inStart, inEnd, outStart, outEnd] in metres
  const defs = [
    { name: 'tuft', ring: 'A', slots: 4, geo: tuft, mat: mkMaterial({ vertexColors: 1 }, U, [-1, 0, 20, 40], 1), make: (c, i, j, s) => MAKERS.tuft(c, i, j, s), colour: true },
    { name: 'flowerY', ring: 'S', slots: 1, geo: flowerGeometry(0xf6d12e), mat: mkMaterial({ vertexColors: 1 }, U, [-1, 0, 10, 20], 1), make: (c, i, j) => MAKERS.flower(c, i, j, 0, 0) },
    { name: 'flowerW', ring: 'S', slots: 1, geo: flowerGeometry(0xfaf7ee), mat: mkMaterial({ vertexColors: 1 }, U, [-1, 0, 10, 20], 1), make: (c, i, j) => MAKERS.flower(c, i, j, 0, 1) },
    { name: 'flowerP', ring: 'S', slots: 1, geo: flowerGeometry(0xf08ab8), mat: mkMaterial({ vertexColors: 1 }, U, [-1, 0, 10, 20], 1), make: (c, i, j) => MAKERS.flower(c, i, j, 0, 2) },
    { name: 'pebble', ring: 'S', slots: 1, geo: ico0, mat: mkMaterial({ flat: 1 }, U, [-1, 0, 15, 24], 0), make: (c, i, j) => MAKERS.pebble(c, i, j), colour: true },
    { name: 'shell', ring: 'S', slots: 1, geo: ico0, mat: mkMaterial({ flat: 1 }, U, [-1, 0, 10, 20], 0), make: (c, i, j) => MAKERS.shell(c, i, j), colour: true },
    { name: 'weed', ring: 'S', slots: 1, geo: ico0, mat: mkMaterial({ flat: 1 }, U, [-1, 0, 14, 24], 0), make: (c, i, j) => MAKERS.weed(c, i, j), colour: true },
    { name: 'drift', ring: 'S', slots: 1, geo: drift, mat: mkMaterial({ flat: 1 }, U, [-1, 0, 18, 24], 0), make: (c, i, j) => MAKERS.drift(c, i, j), colour: true },
    { name: 'clump', ring: 'B', slots: 2, geo: tuft4, mat: mkMaterial({ vertexColors: 1 }, U, [14, 30, 66, 150], 0.8, 0.45), make: (c, i, j, s) => MAKERS.clump(c, i, j, s), colour: true },
    { name: 'patch', ring: 'C', slots: 2, geo: tuft4, mat: mkMaterial({ vertexColors: 1 }, U, [60, 120, 190, 378], 0.5, 0.45), make: (c, i, j, s) => MAKERS.patch(c, i, j, s), colour: true },
  ];
  const rings = { A: { N: NA, C: CA, own: new Int32Array(NA * NA * 2).fill(-2147483648) }, S: { N: NS, C: CA, own: new Int32Array(NS * NS * 2).fill(-2147483648) }, B: { N: NB, C: CB, own: new Int32Array(NB * NB * 2).fill(-2147483648) }, C: { N: NC, C: CC, own: new Int32Array(NC * NC * 2).fill(-2147483648) } };
  const group = new THREE.Group(); group.name = 'groundcover';
  for (const d of defs) {
    const n = rings[d.ring].N ** 2 * d.slots;
    d.mesh = new THREE.InstancedMesh(d.geo, d.mat, n);
    d.mesh.frustumCulled = false; d.mesh.name = 'cover:' + d.name;
    d.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    d.mesh.receiveShadow = true;
    if (d.colour) { d.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); d.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    d.arr = d.mesh.instanceMatrix.array; d.arr.fill(0);
    for (let i = 0; i < n; i++) d.arr[i * 16 + 15] = 1;
    group.add(d.mesh);
  }
  scene.add(group);

  const colorTmp = new THREE.Color();
  function writeCell(d, ci, cj, ring) {
    const base = cellSlot(ci, cj, ring.N) * d.slots;
    for (let s = 0; s < d.slots; s++) {
      const o = (base + s) * 16, a = d.arr, it = d.make(ctx, ci, cj, s);
      if (!it) { for (let k = 0; k < 15; k++) a[o + k] = 0; a[o + 15] = 1; continue; }
      const cy = Math.cos(it.yaw), sy = Math.sin(it.yaw);
      a[o] = cy * it.sx; a[o + 1] = 0; a[o + 2] = -sy * it.sx; a[o + 3] = 0;
      a[o + 4] = 0; a[o + 5] = it.sy; a[o + 6] = 0; a[o + 7] = 0;
      a[o + 8] = sy * it.sz; a[o + 9] = 0; a[o + 10] = cy * it.sz; a[o + 11] = 0;
      a[o + 12] = it.x; a[o + 13] = it.y; a[o + 14] = it.z; a[o + 15] = 1;
      if (d.colour && it.col) { colorTmp.setRGB(it.col[0], it.col[1], it.col[2], THREE.SRGBColorSpace); const ca = d.mesh.instanceColor.array, q = (base + s) * 3; ca[q] = colorTmp.r; ca[q + 1] = colorTmp.g; ca[q + 2] = colorTmp.b; }
    }
  }
  let enabled = true, strength = 1, rebuilt = 0;
  const stats = { instances: 0, cellsPerFrame: 0 };
  function refill(ringKey, cx, cz, budget) {
    const ring = rings[ringKey], N = ring.N, half = N >> 1, ci0 = Math.floor(cx / ring.C), cj0 = Math.floor(cz / ring.C);
    let done = 0;
    for (let dj = -half; dj < half; dj++) for (let di = -half; di < half; di++) {
      const ci = ci0 + di, cj = cj0 + dj, slot = cellSlot(ci, cj, N);
      if (ring.own[slot * 2] === ci && ring.own[slot * 2 + 1] === cj) continue;
      if (done >= budget) return done;
      for (const d of defs) if (d.ring === ringKey) writeCell(d, ci, cj, ring);
      ring.own[slot * 2] = ci; ring.own[slot * 2 + 1] = cj; done++; rebuilt++;
      for (const d of defs) if (d.ring === ringKey) { d.mesh.instanceMatrix.needsUpdate = true; if (d.mesh.instanceColor) d.mesh.instanceColor.needsUpdate = true; }
    }
    return done;
  }
  const api = {
    group, stats,
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; group.visible = enabled && strength > 0; },
    setQuality(Q) { strength = Q && Q.detail !== undefined ? Q.detail : 1; U.uScale.value = strength > 0 ? 0.55 + 0.45 * Math.min(1, strength) : 1; group.visible = enabled && strength > 0; },
    update(t, dt, cam, camera) {
      U.uTime.value = t;
      if (!enabled || strength <= 0) { group.visible = false; return; }
      const agl = cam.y - ctx.heightAt(cam.x, cam.z);
      if (camera && typeof window !== 'undefined') U.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(200, window.innerHeight * (window.devicePixelRatio || 1));
      // a level draws nothing once the camera is further above the ground than its fade distance, so skip it there
      const maxAgl = { A: 40, S: 24, B: 150, C: 378 };   // = the end of each level's fade (and inside its ring), so switching the mesh off is never seen
      let any = false;
      for (const d of defs) { const on = agl <= maxAgl[d.ring]; d.mesh.visible = on; any = any || on; }
      if (!any) { group.visible = false; return; }
      group.visible = true;
      const budget = rebuilt === 0 ? 1e9 : 260;
      stats.cellsPerFrame = refill('A', cam.x, cam.z, budget) + refill('S', cam.x, cam.z, budget) + refill('B', cam.x, cam.z, budget) + refill('C', cam.x, cam.z, budget);
    },
  };
  api.setQuality(null);
  return api;
}

export { getWorld };
