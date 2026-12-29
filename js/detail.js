// Close-range ground detail, painted in code when the sim starts (no downloads).
//
// Seen from a paraglider at 5 m the 6 m-per-texel land colour map is a blur. This adds tiling "detail" textures (grass
// blades, rippled sand, limestone with cracks, asphalt grain) that the terrain shader multiplies onto the land colour
// within a few hundred metres of the camera, chosen per land-cover class by a small weight map. The land colour stays
// the real survey/satellite-derived colour; the detail only adds grain, so the cartoon look and the real map both stay.
//
// Cost: one RGBA8 weight texture (the land grid, ~44 MB of GPU memory), four 512 px tiles, about six texture reads per
// ground pixel inside the fade distance and none beyond it.

import * as THREE from 'three';
import { CLS, coastDistance, SHORE_BAND } from './world.js';

/** Blowing direction of the sand and the drift of the clouds (m/s east, m/s south on the map). Shared with groundcover.js. */
import { WIND } from './wind.js';
export { WIND };

// ---------------------------------------------------------------- weights (pure; unit-tested in node)
/** Which detail layer a land-cover class uses: 0 grass-like, 1 sand, 2 rock, 3 pavement, -1 none (sea, open water). */
export function layerOfClass(c) {
  switch (c) {
    case CLS.BEACH: return 1;
    case CLS.ROCK: return 2;
    case CLS.PAVE: return 3;
    case CLS.SEA: case CLS.WATER: return -1;
    default: return 0;                                 // land, wood, scrub, grass, farm, wet, urban, golf, airfield
  }
}

/**
 * Rocky-shore band: for every land cell within `maxD` cells (6 m each) of open sea, the distance in cells (1 = touching the
 * water); 0 elsewhere and on sea. Beaches stay sand, so the band is only produced for non-beach land. Pure, unit-tested.
 */
export function coastBand(w, maxD = 3) {
  const real = !!(w.shoreHeight && w.L && w.cls);               // the loaded world shares one cached distance map (js/world.js)
  const src = real ? (w._coast || (w._coast = coastDistance(w, SHORE_BAND))) : coastDistance(w, maxD);
  const out = new Uint8Array(src.length), top = Math.min(maxD, real ? SHORE_BAND : maxD);
  for (let k = 0; k < src.length; k++) { const v = src[k]; if (v >= 1 && v <= top) out[k] = v; }
  return out;
}

/** RGBA8 weights (R grass, G sand, B rock, A pavement) for the land grid, same size and orientation as the land texture. */
export function buildDetailWeights(w) {
  const L = w.L, N = L.w * L.h, out = new Uint8Array(N * 4), band = coastBand(w, 2);
  for (let k = 0; k < N; k++) {
    let l = layerOfClass(w.cls[k]);
    if (l === 0 && band[k] && w.cls[k] !== CLS.AIRFIELD) l = 2;       // the rocky shore band takes the limestone grain
    if (l >= 0) out[k * 4 + l] = 255;
  }
  return out;
}

// ---------------------------------------------------------------- tile painters (browser only)
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function canvas(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }
const wrapOffsets = [-1, 0, 1];
function eachWrapped(S, x, y, r, fn) {
  for (const ox of wrapOffsets) for (const oy of wrapOffsets) {
    const X = x + ox * S, Y = y + oy * S;
    if (X < -r || X > S + r || Y < -r || Y > S + r) continue;
    fn(X, Y);
  }
}
function blotches(ctx, S, R, n, cols, rmin, rmax, a) {
  for (let i = 0; i < n; i++) {
    const x = R() * S, y = R() * S, r = rmin + R() * (rmax - rmin), c = cols[(R() * cols.length) | 0];
    eachWrapped(S, x, y, r, (X, Y) => { const g = ctx.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, c + a); g.addColorStop(1, c + '00'); ctx.fillStyle = g; ctx.fillRect(X - r, Y - r, r * 2, r * 2); });
  }
}
function strokes(ctx, S, R, n, cols, len, wid, ang, spread) {
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = R() * S, y = R() * S, a = ang + (R() - 0.5) * spread, l = len * (0.5 + R());
    ctx.strokeStyle = cols[(R() * cols.length) | 0]; ctx.lineWidth = wid * (0.6 + R() * 0.8);
    eachWrapped(S, x, y, l, (X, Y) => { ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); ctx.stroke(); });
  }
}
function dots(ctx, S, R, n, cols, rmin, rmax) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = cols[(R() * cols.length) | 0]; const r = rmin + R() * (rmax - rmin), x = R() * S, y = R() * S;
    eachWrapped(S, x, y, r, (X, Y) => ctx.fillRect(X, Y, r, r));
  }
}

// All tiles are "multipliers": mid-grey (128) leaves the land colour unchanged, lighter brightens, darker darkens.
export function paintGrassTile(S = 512) {
  const c = canvas(S), x = c.getContext('2d'), R = rng(11), k = S / 256;
  x.fillStyle = '#808080'; x.fillRect(0, 0, S, S);
  blotches(x, S, R, 22, ['#9a9d86', '#6b6f62', '#8f9a76', '#74806a'], 28 * k, 90 * k, '66');
  strokes(x, S, R, 3400 * k * k, ['#5d6a50', '#6d7a5c', '#98a572', '#a8b87c', '#b9c88c', '#566348'], 12 * k, 1.8 * k, -Math.PI / 2, 0.9);
  dots(x, S, R, 160 * k * k, ['#c9cf9c', '#d8d49a', '#4e5646'], 1.2 * k, 2.6 * k);     // clover and seed heads
  return c;
}
export function paintSandTile(S = 512) {
  const c = canvas(S), x = c.getContext('2d'), R = rng(23), k = S / 256;
  x.fillStyle = '#808080'; x.fillRect(0, 0, S, S);
  blotches(x, S, R, 18, ['#908a88', '#716d6c', '#9a9390'], 30 * k, 90 * k, '55');
  // wind ripples: lines along the tile's x axis (the shader turns them across the wind); a pale crest and a dark trough each
  const rows = 11;
  for (let i = 0; i < rows; i++) {
    const y0 = (i + 0.5 + (R() - 0.5) * 0.3) * S / rows, amp = (2.5 + R() * 2.5) * k, ph = R() * 6.28, f = 2 + ((R() * 3) | 0);
    for (const [dy, col, w] of [[0, '#a8a19e', 2.6 * k], [3.4 * k, '#5f5b5a', 2.2 * k]]) {
      x.strokeStyle = col; x.lineWidth = w; x.beginPath();
      for (let u = 0; u <= S; u += 6) { const y = y0 + dy + Math.sin(u / S * 6.2832 * f + ph) * amp; u ? x.lineTo(u, y) : x.moveTo(u, y); }
      x.stroke();
    }
  }
  dots(x, S, R, 7000 * k * k, ['#6c6867', '#a69f9d', '#8a8584', '#b4adab'], 0.8 * k, 1.8 * k);   // grains
  return c;
}
export function paintRockTile(S = 512) {
  const c = canvas(S), x = c.getContext('2d'), R = rng(37), k = S / 256;
  x.fillStyle = '#808080'; x.fillRect(0, 0, S, S);
  blotches(x, S, R, 40, ['#9a968c', '#6a665e', '#8c8a80', '#767268'], 18 * k, 70 * k, '66');
  dots(x, S, R, 3200 * k * k, ['#5a574f', '#a7a398', '#6b685f'], 1 * k, 2.8 * k);               // pits and flecks
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (let i = 0; i < 14; i++) {                                                                    // dark cracks, pale lips
    let px = R() * S, py = R() * S, a = R() * 6.28;
    const pts = [[px, py]];
    for (let j = 0; j < 9; j++) { a += (R() - 0.5) * 1.1; px += Math.cos(a) * 12 * k; py += Math.sin(a) * 12 * k; pts.push([px, py]); }
    for (const [dx, dy, col, w] of [[0, 0, '#3f3c36', 2.1 * k], [1.6 * k, 1.6 * k, '#b5b1a5', 1.2 * k]]) {
      eachWrapped(S, 0, 0, 1e9, (X, Y) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); pts.forEach(([u, v], n) => (n ? x.lineTo(u + dx + X, v + dy + Y) : x.moveTo(u + dx + X, v + dy + Y))); x.stroke(); });
    }
  }
  return c;
}
export function paintPaveTile(S = 256) {
  const c = canvas(S), x = c.getContext('2d'), R = rng(51), k = S / 256;
  x.fillStyle = '#808080'; x.fillRect(0, 0, S, S);
  blotches(x, S, R, 14, ['#8b8b8b', '#707070'], 30 * k, 80 * k, '55');
  dots(x, S, R, 4200 * k * k, ['#5d5d5d', '#a2a2a2', '#6f6f6f', '#939393'], 0.8 * k, 1.8 * k);
  return c;
}

function tileTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ---------------------------------------------------------------- terrain shader hook
const PARS = /* glsl */`
  uniform sampler2D tDetW, tDetG, tDetS, tDetR, tDetP;
  uniform vec4 uDet;          // x strength 0..1, y fade start (m), z fade end (m), w unused
  uniform vec2 uWind;         // unit wind direction on the map
  vec3 detailOf(vec2 wp, vec4 W) {
    vec3 d = vec3(0.0);
    float ws = W.r + W.g + W.b + W.a;
    if (W.r > 0.01) { vec3 a = texture2D(tDetG, wp / 3.4).rgb, b = texture2D(tDetG, wp.yx / 14.3 + 0.37).rgb; d += W.r * 2.0 * a * (0.72 + 0.56 * b.g); }
    if (W.g > 0.01) {
      vec2 q = vec2(dot(wp, vec2(-uWind.y, uWind.x)), dot(wp, uWind));
      vec3 a = texture2D(tDetS, q / 3.0).rgb, b = texture2D(tDetS, wp.yx / 16.7 + 0.11).rgb; d += W.g * 2.0 * a * (0.8 + 0.4 * b.g);
    }
    if (W.b > 0.01) { vec3 a = texture2D(tDetR, wp / 5.2).rgb, b = texture2D(tDetR, wp.yx / 21.9 + 0.53).rgb; d += W.b * 2.0 * a * (0.75 + 0.5 * b.g); }
    if (W.a > 0.01) { vec3 a = texture2D(tDetP, wp / 2.6).rgb; d += W.a * 2.0 * a; }
    return d + max(0.0, 1.0 - ws);
  }`;

/**
 * Builds the detail textures and returns { patch(shader), uniforms, setStrength(0..1) }. `patch` is called from the
 * terrain material's onBeforeCompile with the fragment shader that already defines `wp` (metres) after map_fragment.
 */
export function createGroundDetail(world) {
  const L = world.L;
  const wt = new THREE.DataTexture(buildDetailWeights(world), L.w, L.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  wt.colorSpace = THREE.NoColorSpace; wt.magFilter = THREE.LinearFilter; wt.minFilter = THREE.LinearFilter; wt.generateMipmaps = false;
  wt.wrapS = wt.wrapT = THREE.ClampToEdgeWrapping; wt.needsUpdate = true;
  const wl = Math.hypot(WIND.x, WIND.z);
  const uniforms = {
    tDetW: { value: wt }, tDetG: { value: tileTexture(paintGrassTile(512)) }, tDetS: { value: tileTexture(paintSandTile(512)) },
    tDetR: { value: tileTexture(paintRockTile(512)) }, tDetP: { value: tileTexture(paintPaveTile(256)) },
    uDet: { value: new THREE.Vector4(1, 100, 650, 0) }, uWind: { value: new THREE.Vector2(WIND.x / wl, WIND.z / wl) },
  };
  return {
    uniforms,
    setStrength(s) { uniforms.uDet.value.x = s; },
    patch(sh) {
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('diffuseColor.rgb *= dn;', `
          float dDist = length(vViewPosition);
          float dFade = (1.0 - smoothstep(uDet.y, uDet.z, dDist)) * uDet.x;
          if (dFade > 0.003) {
            vec4 dW = texture2D(tDetW, vMapUv);
            // the class map says "grass" but the real colour underneath may be sand (narrow beaches, dry ground): follow the colour
            float sandy = 1.0 - smoothstep(0.0, 0.03, diffuseColor.g - diffuseColor.r);
            dW.g += dW.r * sandy; dW.r *= 1.0 - sandy;
            vec3 det = detailOf(wp, dW);
            diffuseColor.rgb *= mix(vec3(1.0), det, dFade);
            dn = mix(dn, 1.0, 0.7 * dFade);
          }
          diffuseColor.rgb *= dn;`);
    },
  };
}
