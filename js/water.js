// The sea: see-through, depth-aware, cartoon-styled water over the Bermuda reef platform.
//
//  * js/seabed.js supplies, per 50 m cell: seabed depth, bottom type (reef / seagrass / sand), sea state
//    (swell + wind chop: rough on the south shore, calm in the north lagoon) and a surf-zone map.
//  * The surface is a polar mesh centred on the camera (fine near, coarse far). Its vertices are displaced by
//    real swell (3 wave trains from the south-south-east) whose height comes from the sea-state map and is capped
//    by the local depth, so waves roll in 1-1.5 m on the south shore and are almost flat in the lagoon.
//  * Each pixel refracts the view ray, finds the seabed under it (a short fixed-point march against the depth map),
//    and shades it with Beer-Lambert absorption (red dies first), turquoise-to-cobalt in-scatter, caustics, and soft
//    "toon" depth bands. Reefs, seagrass and sand therefore show through the water with the right thickness.
//  * Foam: wide, noisy surf lines marching shoreward over the breaking zones, white caps on rough water, and a
//    shoreline wash whose width follows the local sea state.
//
// The water never writes depth and is drawn right after the sky; land is always drawn over it (see the render-order
// notes in js/scenery.js).

import * as THREE from 'three';
import { CLS } from './world.js';
import { edt } from '../tools/bake-lib.mjs';
import { DISPLAY_A } from './post.js';
import { buildSeabed, DEPTH_MAX, SWELL_H0 } from './seabed.js';
import { WIND_DIR, downwindRotated } from './wind.js';
import { OceanWake } from './wake.js';

const v4 = (d, wl, a) => `vec4(${d.x.toFixed(4)}, ${d.z.toFixed(4)}, ${wl.toFixed(1)}, ${a.toFixed(2)})`;

const SWELL_MAX = 2.4;     // m: swell byte 255 = this significant height
const CHOP_MAX = 0.9;      // m: chop byte 255
const SD_MAX = 3000;       // m: distance-to-land clamp stored in the half-float map

// ---------------------------------------------------------------- textures
function makeSeaTextures(w, sb) {
  const b = sb.box, N = b.w * b.h;
  const d0 = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) {
    d0[k * 4] = Math.round(255 * Math.sqrt(Math.min(1, sb.depth[k] / DEPTH_MAX)));
    d0[k * 4 + 1] = sb.reef[k];
    d0[k * 4 + 2] = sb.grass[k];
    d0[k * 4 + 3] = sb.swell[k];
  }
  const tex0 = new THREE.DataTexture(d0, b.w, b.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex0.magFilter = THREE.LinearFilter;
  tex0.minFilter = THREE.LinearMipmapLinearFilter;
  tex0.generateMipmaps = true;
  tex0.wrapS = tex0.wrapT = THREE.ClampToEdgeWrapping;
  tex0.needsUpdate = true;

  const toH = THREE.DataUtils.toHalfFloat;
  const d1 = new Uint16Array(N * 4);
  for (let k = 0; k < N; k++) {
    d1[k * 4] = toH(Math.min(SD_MAX, sb.sd[k]));
    d1[k * 4 + 1] = toH(sb.chop[k] / 255);
    d1[k * 4 + 2] = toH(sb.surf[k] / 255);
    d1[k * 4 + 3] = toH(1);
  }
  const tex1 = new THREE.DataTexture(d1, b.w, b.h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex1.magFilter = tex1.minFilter = THREE.LinearFilter;
  tex1.generateMipmaps = false;
  tex1.wrapS = tex1.wrapT = THREE.ClampToEdgeWrapping;
  tex1.needsUpdate = true;

  // tex3: R = water clarity (0 crystal clear .. 1 enclosed harbour / sound water), G = pink-sand bottom,
  //       B = metres in from the platform's outer edge (0..1500), A = rim-reef crest weight (breaking-wave zone)
  const d3 = new Uint8Array(N * 4);
  for (let k = 0; k < N; k++) { d3[k * 4] = sb.turb[k]; d3[k * 4 + 1] = sb.pink[k]; d3[k * 4 + 2] = sb.rimEdge[k]; d3[k * 4 + 3] = sb.rimCrest[k]; }
  const tex3 = new THREE.DataTexture(d3, b.w, b.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex3.magFilter = THREE.LinearFilter;
  tex3.minFilter = THREE.LinearMipmapLinearFilter;
  tex3.generateMipmaps = true;
  tex3.wrapS = tex3.wrapT = THREE.ClampToEdgeWrapping;
  tex3.needsUpdate = true;

  // tex4: satellite water colour (Sentinel-2, calibrated), RGB at 25 m over the same box; a 1x1 stand-in when the real layers are absent
  let tex4, satMix = 0;
  if (w.real) {
    const R = w.real, n = R.colorW * R.colorH, d4 = new Uint8Array(n * 4);
    for (let k = 0; k < n; k++) { d4[k * 4] = R.color[k * 3]; d4[k * 4 + 1] = R.color[k * 3 + 1]; d4[k * 4 + 2] = R.color[k * 3 + 2]; d4[k * 4 + 3] = 255; }
    tex4 = new THREE.DataTexture(d4, R.colorW, R.colorH, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex4.minFilter = THREE.LinearMipmapLinearFilter; tex4.generateMipmaps = true; satMix = 1;
  } else {
    tex4 = new THREE.DataTexture(new Uint8Array([20, 80, 120, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex4.minFilter = THREE.LinearFilter;
  }
  tex4.magFilter = THREE.LinearFilter;
  tex4.wrapS = tex4.wrapT = THREE.ClampToEdgeWrapping;
  tex4.needsUpdate = true;

  // shoreline distance over the land box (12 m texels): distance to the nearest land in metres, 0..120 m -> 0..255
  const L = w.L, fres = 12;
  const FW = Math.round(L.w * L.res / fres), FH = Math.round(L.h * L.res / fres);
  const fm = new Uint8Array(FW * FH);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
    if (w.cls[Math.floor(j * fres / L.res) * L.w + Math.floor(i * fres / L.res)] !== CLS.SEA) fm[j * FW + i] = 1;
  }
  const fd = edt(fm, FW, FH);
  const shore = new Uint8Array(FW * FH);
  for (let k = 0; k < shore.length; k++) shore[k] = fm[k] ? 0 : Math.min(255, Math.round((fd[k] * fres) / 120 * 255));
  const tex2 = new THREE.DataTexture(shore, FW, FH, THREE.RedFormat, THREE.UnsignedByteType);
  tex2.magFilter = tex2.minFilter = THREE.LinearFilter;
  tex2.generateMipmaps = false;
  tex2.wrapS = tex2.wrapT = THREE.ClampToEdgeWrapping;
  tex2.needsUpdate = true;

  return {
    tex0, tex1, tex2, tex3, tex4, satMix,
    sbox: new THREE.Vector4(b.xmin, b.zmin, 1 / (b.w * b.res), 1 / (b.h * b.res)),
    fbox: new THREE.Vector4(L.xmin, L.zmin, 1 / (L.w * L.res), 1 / (L.h * L.res)),
  };
}

// ---------------------------------------------------------------- geometry: polar mesh, dense near the camera
function seaGeometry(nr, nt, rMin, R) {
  const verts = (nr + 1) * nt;
  const pos = new Float32Array(verts * 3);
  for (let i = 0; i <= nr; i++) {
    const r = i === 0 ? 0 : rMin * Math.pow(R / rMin, (i - 1) / (nr - 1));
    for (let j = 0; j < nt; j++) {
      const a = (j / nt) * Math.PI * 2, k = (i * nt + j) * 3;
      pos[k] = r * Math.cos(a); pos[k + 1] = 0; pos[k + 2] = r * Math.sin(a);
    }
  }
  const idx = new Uint32Array(nr * nt * 6);
  let o = 0;
  for (let i = 0; i < nr; i++) for (let j = 0; j < nt; j++) {
    const a = i * nt + j, b = i * nt + (j + 1) % nt, c = (i + 1) * nt + j, d = (i + 1) * nt + (j + 1) % nt;
    idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.01);
  return g;
}

// ---------------------------------------------------------------- shaders
const GLSL_COMMON = /* glsl */`
  const float DMAX = ${DEPTH_MAX.toFixed(1)};
  const float SWMAX = ${SWELL_MAX.toFixed(2)};
  const float CHMAX = ${CHOP_MAX.toFixed(2)};
  // swell trains (travel direction xz, wavelength m, share of the height) — from S-SE, like the real south-shore swell
  const vec4 SW0 = vec4(-0.2079, -0.9781, 96.0, 0.52);
  const vec4 SW1 = vec4(-0.5000, -0.8660, 61.0, 0.30);
  const vec4 SW2 = vec4( 0.1736, -0.9848, 43.0, 0.18);
  // wind chop — travels downwind (js/wind.js), a few degrees either side of it
  const vec4 CH0 = ${v4(downwindRotated(-8), 13.0, 0.50)};
  const vec4 CH1 = ${v4(downwindRotated(14), 7.4, 0.30)};
  const vec4 CH2 = ${v4(downwindRotated(-22), 4.3, 0.20)};
  const vec4 RP0 = vec4(0.3420, 0.9397, 1.9, 0.6);
  const vec4 RP1 = vec4(-0.8660, 0.5000, 1.2, 0.4);

  float waveTrain(vec4 w, vec2 p, float t, float amp, inout vec2 g) {
    float k = 6.2831853 / w.z;
    float th = k * dot(w.xy, p) - sqrt(9.81 * k) * t * 0.85;
    float c1 = cos(th), s1 = sin(th), c2 = cos(2.0 * th), s2 = sin(2.0 * th);
    float a = amp * w.w;
    g += a * k * w.xy * (-s1 - 0.5 * s2);
    return a * (c1 + 0.25 * c2);
  }
  // wave train that fades out when one pixel covers a good part of its wavelength (kills moire / sparkle aliasing)
  float waveTrainLod(vec4 w, vec2 p, float t, float amp, float fp, inout vec2 g) {
    return waveTrain(w, p, t, amp * (1.0 - smoothstep(0.12 * w.z, 0.45 * w.z, fp)), g);
  }
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float depthOf(float r) { return DMAX * r * r; }
`;

const VERT = /* glsl */`
  uniform float time; uniform sampler2D seaTex0; uniform vec4 sbox;
  varying vec3 vWorld; varying float vR;
  ${GLSL_COMMON}
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vec2 p = wp.xz;
    vR = length(position.xz);
    vec4 a0 = texture2D(seaTex0, (p - sbox.xy) * sbox.zw);
    float d = depthOf(a0.r);
    float swH = a0.a * SWMAX;
    // waves shoal a little on the way in, but can never be taller than the water is deep
    swH = min(swH * (1.0 + 0.5 * (1.0 - smoothstep(2.0, 14.0, d))), 0.55 * d + 0.12);
    float fade = 1.0 - smoothstep(700.0, 2400.0, vR);
    vec2 g = vec2(0.0);
    float h = waveTrain(SW0, p, time, swH * 0.5, g) + waveTrain(SW1, p, time, swH * 0.5, g) + waveTrain(SW2, p, time, swH * 0.5, g);
    wp.y += h * fade;
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */`
  uniform float time; uniform vec3 sunDir; uniform vec3 fogColor; uniform float fogDensity;
  uniform sampler2D seaTex0; uniform sampler2D seaTex1; uniform sampler2D shoreTex; uniform sampler2D seaTex3; uniform sampler2D seaTex4; uniform float satMix; uniform vec4 wreck[WRN];
  uniform vec4 sbox; uniform vec4 fbox; uniform int bedIters; uniform float quality; uniform float foamGain;
  uniform sampler2D wakeTex; uniform vec4 wakeInfo; uniform vec2 wakeCenter;   // interactive wake field (js/wake.js): R height, G foam
  varying vec3 vWorld; varying float vR;
  ${GLSL_COMMON}

  float caustic(vec2 p, float t) {
    vec2 q = p + vec2(sin(p.y * 0.35 + t * 0.8), cos(p.x * 0.31 - t * 0.7)) * 1.4;
    float a = sin(q.x * 0.9 + t * 1.1) * sin(q.y * 0.8 - t * 0.9);
    float b = sin((q.x + q.y) * 0.55 - t * 1.3) * sin((q.x - q.y) * 0.62 + t * 0.8);
    return pow(max(1.0 - abs(a + b) * 0.5, 0.0), 6.0);
  }
  float toon(float x, float n, float w) { float s = x * n; return (floor(s) + smoothstep(0.5 - w, 0.5 + w, fract(s))) / n; }
  vec3 skyCol(vec3 d) {
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(fogColor, vec3(0.16, 0.38, 0.68), pow(h, 0.42));
    float s = max(dot(d, sunDir), 0.0);
    return c + vec3(1.0, 0.93, 0.78) * (pow(s, 12.0) * 0.14 + pow(s, 350.0) * 0.5);
  }

  void main() {
    vec3 P = vWorld;
    vec3 toCam = cameraPosition - P;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    vec2 p = P.xz;

    vec2 suv = (p - sbox.xy) * sbox.zw;
    vec4 a0 = texture2D(seaTex0, suv);
    vec4 a1 = texture2D(seaTex1, suv);
    float D0 = depthOf(a0.r);
    float swell01 = a0.a;
    float swH = swell01 * SWMAX;
    float chH = a1.g * CHMAX;
    float surf = a1.b;
    float sdL = a1.r;

    // ---- surface normal from the same swell as the mesh + chop + fine ripples (each faded by pixel footprint)
    float swEff = min(swH * (1.0 + 0.5 * (1.0 - smoothstep(2.0, 14.0, D0))), 0.55 * D0 + 0.12);
    float chN = chH / CHMAX;
    float chEff = min(CHMAX * pow(chN, 1.5) + surf * 0.35, 0.45 * D0 + 0.05);       // calm water stays glassy, open water gets choppy fast
    float fp = max(length(dFdx(p)), length(dFdy(p)));
    // domain warp so the wave trains never look like ruled lines
    vec2 pw = p + (vec2(vn(p * 0.011 + time * 0.01), vn(p * 0.011 + 41.0)) - 0.5) * 22.0;
    // (a warp of a few metres at a slow scale: bends the chop crests gently; a bigger one scrambles the phases into fingerprint swirls)
    vec2 pc = p + (vec2(vn(p * 0.018 + time * 0.01), vn(p * 0.018 + 17.0)) - 0.5) * 4.5;
    vec2 g = vec2(0.0);
    float hS = waveTrainLod(SW0, pw, time, swEff * 0.5, fp, g) + waveTrainLod(SW1, pw, time, swEff * 0.5, fp, g) + waveTrainLod(SW2, pw, time, swEff * 0.5, fp, g);
    g *= 3.4;                            // artistic: real swell slopes are only ~3 degrees, far too subtle to read from the air
    vec2 gc = vec2(0.0);
    float hC = waveTrainLod(CH0, pc, time, chEff * 0.30, fp, gc) + waveTrainLod(CH1, pc, time, chEff * 0.30, fp, gc) + waveTrainLod(CH2, pc, time, chEff * 0.30, fp, gc);
    g += gc * 1.6;
    vec2 gr = vec2(0.0);
    waveTrainLod(RP0, p, time * 1.3, 0.010, fp, gr); waveTrainLod(RP1, p, time * 1.1, 0.008, fp, gr);
    g += gr;
    // ---- interactive wake: ripples, bow wave and prop wash around the aircraft (world-fixed wrap-around field)
    float wkW = 0.0, wkF = 0.0, wkS = 0.0;
    if (wakeInfo.z > 0.5) {
      vec2 wuv = p * wakeInfo.x;
      wkW = 1.0 - smoothstep(0.62, 0.95, max(abs(p.x - wakeCenter.x), abs(p.y - wakeCenter.y)) * wakeInfo.x * 2.0);
      if (wkW > 0.002) {
        float e = wakeInfo.y * wakeInfo.x;
        vec4 wc = texture2D(wakeTex, wuv);
        float hl = texture2D(wakeTex, wuv - vec2(e, 0.0)).r, hr = texture2D(wakeTex, wuv + vec2(e, 0.0)).r;
        float hd = texture2D(wakeTex, wuv - vec2(0.0, e)).r, hu = texture2D(wakeTex, wuv + vec2(0.0, e)).r;
        vec2 wg = vec2(hr - hl, hu - hd) / (2.0 * wakeInfo.y);
        g += wg * 3.2 * wkW;
        wkS = length(wg) * wkW;
        wkF = wc.g * wkW;
      }
    }
    vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(3000.0, 14000.0, dist)));

    // ---- refract into the water and find the seabed under this pixel
    vec3 I = -V;
    vec3 T = refract(I, N, 0.7519);
    float ty = max(-T.y, 0.14);
    float D = D0;
    vec2 q = p;
    vec4 b0 = a0;
    if (dist < 12000.0) {
      for (int i = 0; i < 4; i++) {
        if (i >= bedIters) break;
        q = p + T.xz * (D / ty);
        b0 = texture2D(seaTex0, (q - sbox.xy) * sbox.zw);
        D = depthOf(b0.r);
      }
    }
    float pathLen = D / ty;

    // ---- seabed colour (cartoon: flat, blotchy palettes; detail noise fades with distance)
    float detail = 1.0 - smoothstep(1500.0, 9000.0, dist);
    float n1 = 0.5, n2 = 0.5;
    if (detail > 0.002) { n1 = mix(0.5, vn(q * 0.33), detail); n2 = mix(0.5, vn(q * 0.07 + 17.0), detail); }
    float reef = smoothstep(0.30, 0.62, b0.g + (n1 - 0.5) * 0.55 * detail);
    float grass = smoothstep(0.30, 0.62, b0.b + (n2 - 0.5) * 0.5 * detail) * (1.0 - reef);
    vec4 c3q = texture2D(seaTex3, (q - sbox.xy) * sbox.zw);
    vec4 c3p = texture2D(seaTex3, suv);
    float turb = 0.5 * (c3q.r + c3p.r);               // harbour / sound water: greener, less clear
    float pinkW = c3q.g;                                // south-shore pink-sand bottom
    vec3 sand = mix(vec3(0.93, 0.89, 0.76), vec3(0.98, 0.79, 0.74), pinkW * 0.85) * (0.92 + 0.14 * n1);
    sand *= 1.0 - 0.05 * smoothstep(0.55, 0.9, sin(dot(q, vec2(0.7, 0.35)) * 1.4 + n2 * 9.0)) * detail;
    vec3 grassC = vec3(0.10, 0.30, 0.17) * (0.85 + 0.35 * n1);
    vec3 reefC = mix(vec3(0.24, 0.22, 0.12), vec3(0.36, 0.27, 0.17), n2) * (0.82 + 0.34 * n1);   // brown-olive coral and algae
    reefC = mix(reefC, vec3(0.42, 0.30, 0.34), smoothstep(0.84, 0.97, n1) * 0.5);   // the odd pinkish coral head
    vec3 bed = mix(sand, grassC, grass);
    bed = mix(bed, reefC, reef);
    // surveyed shipwrecks (data/navaids.json): a dark hull-shaped shadow on the bottom, seen through the water
    float wr = 0.0;
    if (D < 45.0 && dist < 7000.0) {
      for (int i = 0; i < WRN; i++) {
        vec4 wv = wreck[i];
        vec2 dd = q - wv.xy;
        if (abs(dd.x) > 45.0 || abs(dd.y) > 45.0) continue;
        float ch = cos(wv.z), sh = sin(wv.z);
        vec2 u = vec2(ch * dd.x + sh * dd.y, -sh * dd.x + ch * dd.y) / vec2(wv.w * 0.5, wv.w * 0.14);
        wr = max(wr, 1.0 - smoothstep(0.7, 1.0, length(u)));
      }
    }
    bed = mix(bed, vec3(0.10, 0.075, 0.06), wr * 0.85);

    // caustics on shallow sunlit bottoms
    float cz = quality * (1.0 - smoothstep(2.0, 16.0, D)) * detail;
    if (cz > 0.01) bed += vec3(1.0, 0.96, 0.8) * caustic(q, time) * cz * 0.42 * exp(-D * 0.07);

    // ---- Beer-Lambert absorption + in-scatter, with soft toon bands
    // Bermuda water is clear (Sargasso Sea): red dies first but not as fast as a pure-water textbook, so shallow sand reads
    // pale aqua rather than neon cyan. Enclosed harbour / sound water loses blue faster and turns green.
    vec3 absorb = vec3(0.15, 0.042, 0.020) + turb * vec3(0.04, 0.012, 0.030);
    vec3 bedSeen = bed * 1.38 * exp(-absorb * (pathLen + D * 0.9));   // x1.38: sunlit bottoms read brighter than a plain albedo
    // colour of the water itself by depth, from satellite true-colour: pale turquoise over the shallows, clear azure on
    // the platform slope (20-30 m), deep Sargasso indigo beyond the drop-off
    vec3 turq = vec3(0.10, 0.66, 0.64), azure = vec3(0.04, 0.38, 0.62), cobalt = vec3(0.016, 0.10, 0.29);
    vec3 waterCol = mix(turq, azure, smoothstep(4.0, 24.0, D));
    waterCol = mix(waterCol, cobalt, smoothstep(22.0, 90.0, D));
    waterCol = mix(waterCol, vec3(0.10, 0.50, 0.42), turb * 0.6 * (1.0 - smoothstep(10.0, 30.0, D)));
    float k = 1.0 - exp(-0.048 * pathLen);
    float kb = toon(k, 7.0, 0.16 + 0.5 * (1.0 - detail));
    float diffuse = clamp(0.88 + 2.2 * (dot(N, sunDir) - sunDir.y), 0.55, 1.4);   // wave faces towards the sun are brighter
    vec3 col = bedSeen * (1.0 - kb) + waterCol * kb * diffuse;

    // ---- real colour: the calibrated Sentinel-2 map is what the lagoon, reefs and shoals actually look like from above.
    // It replaces the optical model's flat palette; the model keeps the sun-angle lighting, caustics and bed texture.
    if (satMix > 0.001) {
      // domain-warp the lookup a little so the 25 m texels never show as a square grid when seen close up
      vec2 qs = q + (vec2(vn(q * 0.045), vn(q * 0.045 + 31.0)) - 0.5) * 26.0 * detail;
      vec3 satC = texture2D(seaTex4, (qs - sbox.xy) * sbox.zw).rgb;
      satC *= mix(1.0, 0.91 + 0.17 * n2, detail * 0.8);
      satC *= 1.0 - 0.12 * b0.g * detail;
      satC += vec3(1.0, 0.96, 0.8) * caustic(q, time) * cz * 0.10 * exp(-D * 0.07);
      // the satellite's open-ocean navy is darker than the eye sees over a deep sea: keep a touch of the model's cobalt
      satC = mix(satC, cobalt * 1.05, 0.2 * smoothstep(60.0, 160.0, D));
      // the open Atlantic seen from 100 ft is a saturated deep blue, not the near-black of the satellite's atmospheric correction
      satC = mix(satC, vec3(0.03, 0.20, 0.44), 0.6 * smoothstep(14.0, 80.0, D));
      satC = mix(satC, vec3(0.03, 0.07, 0.09), wr * 0.8 * exp(-D * 0.02));
      col = mix(col, satC * diffuse, satMix * (0.92 + 0.06 * smoothstep(400.0, 4000.0, dist)));
    }

    // ---- enclosed harbour / sound water: the Sentinel colour is very dark over the turbid, grassy bottom; real aerial photos
    // show a clear green-teal over the shallows, deepening to blue in the channels
    float harbT = turb * (1.0 - smoothstep(9.0, 26.0, D)) * (1.0 - smoothstep(1500.0, 9000.0, dist) * 0.5);
    col = mix(col, vec3(0.06, 0.40, 0.42) * diffuse, harbT * 0.38);

    // ---- Sargasso Sea: golden-brown sargassum weed in wind-aligned streaks on the deep water off the platform
    vec2 wq = vec2(dot(p, vec2(${(-WIND_DIR.z).toFixed(4)}, ${WIND_DIR.x.toFixed(4)})), dot(p, vec2(${WIND_DIR.x.toFixed(4)}, ${WIND_DIR.z.toFixed(4)})));      // along / across the wind
    float weedW = smoothstep(45.0, 130.0, D) * (1.0 - smoothstep(3000.0, 9000.0, dist)) * (1.0 - smoothstep(2.0, 7.0, fp)) * quality;
    if (weedW > 0.01) {
      float lane = vn(vec2(wq.x * 0.0030, wq.y * 0.016) + 7.0);
      float fleck = vn(vec2(wq.x * 0.20, wq.y * 0.12) + vec2(time * 0.03, 3.0)) * 0.65 + vn(vec2(wq.x * 0.55, wq.y * 0.33)) * 0.35;
      float weed = smoothstep(0.60, 0.78, lane) * smoothstep(0.56, 0.74, fleck) * weedW;
      col = mix(col, vec3(0.52, 0.38, 0.10) * (0.7 + 0.3 * diffuse), weed * 0.6);
    }

    // ---- reflection: sky + sun glitter (crisp, cartoon sparkles)
    vec3 R = reflect(-V, N);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    col = mix(col, skyCol(R), clamp(fres * 0.8, 0.0, 1.0));
    float sdot = max(dot(R, sunDir), 0.0);
    col += vec3(1.0, 0.95, 0.8) * (smoothstep(0.9965, 0.9985, sdot) * 1.1 + pow(sdot, 120.0) * 0.18);

    // ---- foam
    float foam = 0.0;
    float sSea = clamp(max(swell01 * 1.25, surf), 0.0, 1.0);
    // shoreline wash: wide and heavy where it is rough, a thin lapping line where it is calm
    vec2 fuv = (p - fbox.xy) * fbox.zw;
    float inBox = step(0.0, fuv.x) * step(fuv.x, 1.0) * step(0.0, fuv.y) * step(fuv.y, 1.0);
    float dShore = texture2D(shoreTex, fuv).r * 120.0;
    // Exposure: calm, sheltered water (Hamilton Harbour, the Great Sound, Castle Harbour, the north lagoon) has NO breaking
    // foam at all; the whitewash only builds up as swell / surf reaches the shore (south shore, outer reefs).
    float expo = smoothstep(0.10, 0.42, sSea);
    float wash = mix(3.0, 62.0, sSea * sSea);
    float f = (1.0 - clamp(dShore / wash, 0.0, 1.0)) * inBox;
    float lap = 0.5 + 0.5 * sin(dShore * mix(0.55, 0.22, sSea) - time * mix(0.9, 2.6, sSea) + vn(p * 0.05) * 6.0);
    foam = max(foam, (smoothstep(0.55, 0.95, f) + 0.6 * smoothstep(0.08, 0.7, f) * lap) * mix(0.4, 1.0, sSea) * expo);
    // calm shores: only a faint, translucent lighter rim where the water laps the rock (never white)
    float calmRim = (1.0 - smoothstep(0.0, 1.8, dShore)) * inBox * (1.0 - expo) * (0.55 + 0.45 * lap);
    // surf: breaking lines marching shoreward across the surf zone, plus boiling whitewater
    float nz = vn(p * 0.045 + vec2(time * 0.05, -time * 0.03));
    // each wave has its own spacing, strength and break-up so the lines never look like a comb
    float lam = 70.0 + 70.0 * vn(p * 0.0021 + 5.0);
    float ph = sdL / lam + time * 0.075 + 0.45 * vn(p * 0.006) + 0.12 * vn(p * 0.03);
    float saw = fract(ph);
    float front = smoothstep(0.0, 0.035, saw) * (1.0 - smoothstep(0.035, 0.17, saw));     // a breaker, not a 40 m wide white sheet
    // how strongly each wave breaks along its length: smooth along the crest, so a breaker tapers off and never stops at a cut edge
    float wvStrength = smoothstep(0.48, 0.74, vn(p * 0.013 + floor(ph) * vec2(17.3, 9.1)) + 0.20 * surf + 0.35 * (vn(p * 0.11) - 0.5));
    float lines = front * wvStrength * smoothstep(0.42, 0.70, vn(p * 0.016 + vec2(time * 0.02, 0.0)) * 0.75 + nz * 0.4 + 0.12 * surf);
    float boil = smoothstep(0.62, 1.0, surf) * smoothstep(0.55, 0.82, vn(p * 0.11 - vec2(time * 0.15, 0.0))) * 0.75;      // patches of white water, not a sheet: the turquoise has to show
    foam = max(foam, surf * (lines * 1.25 + boil));
    // rim reef: the breaking waves run parallel to the outer edge of the platform - a broken white band on the crest,
    // then lines rolling in across the fore-reef terrace behind it
    float crestW = c3p.a;
    if (crestW > 0.02) {
      float eD = c3p.b * 1500.0;
      float sC = smoothstep(0.18, 0.75, surf);
      float nzc = vn(p * 0.045 + vec2(time * 0.04, 0.0)) * 0.65 + vn(p * 0.17) * 0.35;
      float band = smoothstep(70.0, 150.0, eD) * (1.0 - smoothstep(300.0, 520.0, eD)) * smoothstep(0.34, 0.62, nzc);
      float lamC = 55.0 + 45.0 * vn(p * 0.0035 + 11.0);
      float phC = eD / lamC - time * 0.09 + 0.5 * vn(p * 0.008) + 0.12 * vn(p * 0.04);
      float sawC = fract(phC);
      float frontC = smoothstep(0.0, 0.05, sawC) * (1.0 - smoothstep(0.05, 0.30, sawC));
      float strC = smoothstep(0.35, 0.7, h21(vec2(floor(phC), floor(lamC))) + 0.2 * sC);
      float rolls = frontC * strC * smoothstep(300.0, 520.0, eD) * (1.0 - smoothstep(700.0, 1100.0, eD)) * smoothstep(0.40, 0.66, nzc);
      foam = max(foam, crestW * sC * (band * 1.15 + rolls * 0.85));
    }
    // white caps on rough open water
    float crest = hS / (swEff * 0.69 + 0.001);
    float caps = smoothstep(0.62 - 0.2 * swell01, 0.95, crest) * smoothstep(0.42, 0.7, swell01) * smoothstep(0.46, 0.74, vn(p * 0.07 + time * 0.1));
    float streak = vn(vec2(wq.x * 0.028 + time * 0.12, wq.y * 0.11));
    float chopCaps = smoothstep(0.74, 0.88, streak) * smoothstep(0.45, 0.85, chN) * smoothstep(0.0, 0.5, hC / (chEff * 0.3 + 0.001) + 0.3) * (1.0 - smoothstep(400.0, 3500.0, dist));
    foam = max(foam, max(caps * 0.8, chopCaps * 0.45));
    foam *= 1.0 - smoothstep(9000.0, 24000.0, dist);
    if (wkW > 0.002) {
      // aerated water: the wake is paler and greener than the sea around it, with white foam that breaks up into cells
      float fb = wkF * (0.62 + 0.75 * vn(p * 0.9 + vec2(time * 0.2, -time * 0.15)) * (0.6 + 0.4 * vn(p * 2.3)));
      float crestF = smoothstep(0.14, 0.30, wkS) * 0.9;                // steep, bunched crests of the V wake / bow wave
      foam = max(foam, max(smoothstep(0.26, 0.62, fb) * 0.85, crestF));
      col = mix(col, col * 1.12 + vec3(0.02, 0.07, 0.06), clamp(wkF * 1.4, 0.0, 1.0) * 0.5);
    }
    float foamT = smoothstep(0.30, 0.52, foam) * foamGain;
    vec3 foamCol = mix(vec3(0.78, 0.92, 0.95), vec3(0.99, 1.0, 1.0), smoothstep(0.25, 0.75, vn(p * 0.3 + vec2(time * 0.2, 0.0)) * 0.6 + foam * 0.5));
    col = mix(col, foamCol * (0.92 + 0.08 * diffuse), foamT * 0.95);
    col = mix(col, col * 0.7 + vec3(0.10, 0.20, 0.19), calmRim * 0.35);

    float fogF = 1.0 - exp(-(fogDensity * dist) * (fogDensity * dist));
    gl_FragColor = vec4(mix(col, fogColor, fogF), ${DISPLAY_A});   // alpha 0 = display-referred (post.js composite passes it through)
  }
`;

// ---------------------------------------------------------------- ocean
export function buildOcean(scene, w, opts = {}) {
  const { sunDir, fogColor, fogDensity, lowq = false } = opts;
  const sb = buildSeabed(w);
  const tx = makeSeaTextures(w, sb);
  const wake = new OceanWake();
  const geo = lowq ? seaGeometry(96, 128, 3.0, 70000) : seaGeometry(144, 224, 2.5, 70000);
  // surveyed wrecks: (x, z, heading, length m). Heading and length are not surveyed, so they are made up per wreck from its name.
  const wl = (w.nav && w.nav.wrecks) ? w.nav.wrecks : [];
  const wreck = wl.map((r) => {
    let h = 0; for (let i = 0; i < r.n.length; i++) h = (h * 31 + r.n.charCodeAt(i)) >>> 0;
    const ballast = /ballast/i.test(r.n);
    return new THREE.Vector4(r.x, r.z, (h % 628) / 100, ballast ? 18 : 38 + (h >>> 8) % 40);
  });
  if (!wreck.length) wreck.push(new THREE.Vector4(1e9, 1e9, 0, 1));
  const mat = new THREE.ShaderMaterial({
    fog: false,
    defines: { WRN: wreck.length },
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 }, sunDir: { value: sunDir }, fogColor: { value: new THREE.Color(fogColor) }, fogDensity: { value: fogDensity },
      seaTex0: { value: tx.tex0 }, seaTex1: { value: tx.tex1 }, shoreTex: { value: tx.tex2 }, seaTex3: { value: tx.tex3 }, seaTex4: { value: tx.tex4 }, satMix: { value: tx.satMix }, wreck: { value: wreck },
      sbox: { value: tx.sbox }, fbox: { value: tx.fbox },
      bedIters: { value: lowq ? 2 : 4 }, quality: { value: lowq ? 0.0 : 1.0 },
      wakeTex: wake.uniforms.wakeTex, wakeInfo: wake.uniforms.wakeInfo, wakeCenter: wake.uniforms.wakeCenter,
      foamGain: { value: typeof location !== 'undefined' && /[?&]nofoam\b/.test(location.search) ? 0 : 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const ocean = new THREE.Mesh(geo, mat);
  ocean.frustumCulled = false;
  ocean.renderOrder = -1;
  scene.add(ocean);
  return { mesh: ocean, wake, seabed: sb, material: mat, stats: sb.stats, set time(t) { mat.uniforms.time.value = t; } };
}
