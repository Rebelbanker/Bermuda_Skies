// Scenery for the real-map Bermuda: sky, ocean (shaded from real bathymetry + coastline),
// clouds, the actual TXKF airfield layout, ~21k real building footprints (pastel walls, white
// roofs), woodland/garden trees, palms and landmarks. Everything is procedural from the baked
// world (js/world.js); no place names anywhere.

import * as THREE from 'three';
import { RUNWAY, height, getWorld } from './terrain.js';
import { buildRoads } from './roads.js';
import { CLS } from './world.js';
import { edt } from '../tools/bake-lib.mjs';

export const FOG_COLOR = 0xc2d8e6;
export const FOG_DENSITY = 0.00008;
const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.45).normalize();

// Add ?lowq to the URL (http://localhost:8123/?lowq) for a light mode: far fewer trees/palms.
// Handy on slow GPUs and for software-rendered test runs.
const LOWQ = typeof location !== 'undefined' && /[?&]lowq\b/.test(location.search);
export const QUALITY = {
  treeRange: LOWQ ? 700 : 4200,   // metres: 3D trees are drawn inside this radius of the camera
  treeCell: LOWQ ? 12.0 : 7.0,    // candidate spacing (m) — smaller = denser woods
  maxTrees: LOWQ ? 40000 : 450000,
  maxPalms: LOWQ ? 1500 : 40000,
};

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(ix, iz, s = 0) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- sky
export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(52000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR }, fogColor: { value: new THREE.Color(FOG_COLOR) } },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunDir; uniform vec3 fogColor; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 zenith = vec3(0.16, 0.38, 0.68);
        vec3 col = mix(fogColor, zenith, pow(h, 0.42));
        if (d.y < 0.0) col = mix(fogColor, vec3(0.55, 0.72, 0.8), clamp(-d.y * 3.0, 0.0, 1.0));
        float s = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.93, 0.78) * (smoothstep(0.9994, 0.99985, s) * 1.6 + pow(s, 350.0) * 0.55 + pow(s, 12.0) * 0.14);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = -2;          // sky first, then the sea, then everything else on top
  scene.add(sky);
  return sky;
}

// ---------------------------------------------------------------- water textures
const DEPTH_RAMP = [
  [0, 0.56, 0.82, 0.74], [1.5, 0.38, 0.80, 0.74], [5, 0.12, 0.70, 0.74], [10, 0.06, 0.58, 0.72],
  [20, 0.04, 0.45, 0.66], [40, 0.03, 0.32, 0.55], [80, 0.02, 0.22, 0.42], [200, 0.012, 0.15, 0.30],
];
function rampColor(d, out) {
  let i = 0;
  while (i < DEPTH_RAMP.length - 2 && d > DEPTH_RAMP[i + 1][0]) i++;
  const a = DEPTH_RAMP[i], b = DEPTH_RAMP[i + 1];
  const t = Math.min(1, Math.max(0, (d - a[0]) / (b[0] - a[0])));
  out[0] = a[1] + (b[1] - a[1]) * t; out[1] = a[2] + (b[2] - a[2]) * t; out[2] = a[3] + (b[3] - a[3]) * t;
}

function makeWaterTextures(w) {
  // colour map over the whole bathymetry box (50 m texels): real depth, but never deeper than
  // a coastal-shelf ramp near shore so every beach gets a turquoise rim.
  const B = w.B, res = 50;
  const W = Math.round(B.w * B.res / res), H = Math.round(B.h * B.res / res);
  const mask = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (w.classAt(B.xmin + (i + 0.5) * res, B.zmin + (j + 0.5) * res) !== CLS.SEA) mask[j * W + i] = 1;
  }
  const dist = edt(mask, W, H);
  const data = new Uint8Array(W * H * 4), c = [0, 0, 0];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    const x = B.xmin + (i + 0.5) * res, z = B.zmin + (j + 0.5) * res;
    let d = w.depthAt(x, z);
    d = Math.min(d, 1.2 + dist[k] * res * 0.075);
    rampColor(d, c);
    data[k * 4] = c[0] * 255; data[k * 4 + 1] = c[1] * 255; data[k * 4 + 2] = c[2] * 255; data[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  // shore-foam map over the land box (12 m texels)
  const L = w.L, fres = 12;
  const FW = Math.round(L.w * L.res / fres), FH = Math.round(L.h * L.res / fres);
  const fm = new Uint8Array(FW * FH);
  for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
    if (w.cls[Math.floor(j * fres / L.res) * L.w + Math.floor(i * fres / L.res)] !== CLS.SEA) fm[j * FW + i] = 1;
  }
  const fd = edt(fm, FW, FH);
  const foam = new Uint8Array(FW * FH);
  for (let k = 0; k < foam.length; k++) {
    const v = fm[k] ? 0 : Math.max(0, 1 - (fd[k] * fres) / 60);
    foam[k] = v * 255;
  }
  const ftex = new THREE.DataTexture(foam, FW, FH, THREE.RedFormat, THREE.UnsignedByteType);
  ftex.magFilter = ftex.minFilter = THREE.LinearFilter;
  ftex.generateMipmaps = false;
  ftex.needsUpdate = true;
  return {
    tex, ftex,
    wbox: new THREE.Vector4(B.xmin, B.zmin, 1 / (B.w * B.res), 1 / (B.h * B.res)),
    fbox: new THREE.Vector4(L.xmin, L.zmin, 1 / (L.w * L.res), 1 / (L.h * L.res)),
  };
}

// ---------------------------------------------------------------- ocean
export function buildOcean(scene, w) {
  const wt = makeWaterTextures(w);
  const geo = new THREE.PlaneGeometry(140000, 140000, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    fog: false,
    // The sea is drawn right after the sky and never writes depth, so land (only 0.6 m above
    // it) always draws over it — depth-buffer precision at range can no longer let water flicker through.
    depthWrite: false,
    uniforms: {
      time: { value: 0 }, sunDir: { value: SUN_DIR }, fogColor: { value: new THREE.Color(FOG_COLOR) },
      fogDensity: { value: FOG_DENSITY },
      waterTex: { value: wt.tex }, foamTex: { value: wt.ftex }, wbox: { value: wt.wbox }, fbox: { value: wt.fbox },
    },
    vertexShader: /* glsl */`
      varying vec3 vPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform float time; uniform vec3 sunDir; uniform vec3 fogColor; uniform float fogDensity;
      uniform sampler2D waterTex; uniform sampler2D foamTex; uniform vec4 wbox; uniform vec4 fbox;
      varying vec3 vPos;
      vec2 wv(vec2 p, vec2 k, float a, float s) { return a * k * cos(dot(p, k) + time * s); }
      void main() {
        vec3 toCam = cameraPosition - vPos;
        float dist = length(toCam);
        vec3 V = toCam / dist;
        vec2 p = vPos.xz;
        vec2 g = wv(p, vec2(0.013, 0.004), 0.55, 0.9) + wv(p, vec2(-0.006, 0.017), 0.45, -0.7) + wv(p, vec2(0.021, 0.021), 0.28, 1.25);
        float hf = 1.0 / (1.0 + dist * 0.00045);
        g += hf * (wv(p, vec2(0.05, -0.03), 0.12, 1.9) + wv(p, vec2(-0.09, 0.07), 0.06, 2.6));
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 base = texture2D(waterTex, (p - wbox.xy) * wbox.zw).rgb;
        base += vec3(0.02, 0.07, 0.09) * clamp((N.y - 0.985) * 20.0, 0.0, 1.0);
        vec3 R = reflect(-V, N);
        float spec = pow(max(dot(R, sunDir), 0.0), 260.0) * 1.6;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 col = base + vec3(1.0, 0.95, 0.8) * spec + fres * vec3(0.35, 0.5, 0.6) * 0.5;
        vec2 fuv = (p - fbox.xy) * fbox.zw;
        float inside = step(0.0, fuv.x) * step(fuv.x, 1.0) * step(0.0, fuv.y) * step(fuv.y, 1.0);
        float f = texture2D(foamTex, fuv).r * inside;
        float foam = smoothstep(0.62, 1.0, f) + 0.55 * smoothstep(0.15, 0.7, f) * (0.5 + 0.5 * sin(f * 34.0 - time * 1.5 + p.x * 0.03));
        col = mix(col, vec3(0.96, 0.98, 0.98), clamp(foam * 0.75, 0.0, 1.0));
        float fogF = 1.0 - exp(-(fogDensity * dist) * (fogDensity * dist));
        gl_FragColor = vec4(mix(col, fogColor, fogF), 1.0);
      }`,
  });
  const ocean = new THREE.Mesh(geo, mat);
  ocean.frustumCulled = false;
  ocean.renderOrder = -1;
  scene.add(ocean);
  return { mesh: ocean, set time(t) { mat.uniforms.time.value = t; } };
}

// ---------------------------------------------------------------- clouds
function cloudTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const blobs = 10 + Math.floor(rng() * 8);
  for (let i = 0; i < blobs; i++) {
    const x = 40 + rng() * 176, y = 45 + rng() * 50, r = 18 + rng() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.25 + rng() * 0.3})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildClouds(scene) {
  const rng = mulberry32(77);
  const texs = [cloudTexture(rng), cloudTexture(rng), cloudTexture(rng)];
  const clouds = [];
  const R = 22000;
  for (let i = 0; i < 70; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texs[i % 3], transparent: true, depthWrite: false, opacity: 0.5 + rng() * 0.4, fog: true,
    }));
    s.userData.ox = (rng() * 2 - 1) * R; s.userData.oz = (rng() * 2 - 1) * R;
    s.userData.y = 1300 + rng() * 1500;
    s.userData.vx = 2 + rng() * 4;
    const sx = 500 + rng() * 1100;
    s.scale.set(sx, sx * 0.42, 1);
    clouds.push(s);
    scene.add(s);
  }
  let drift = 0;
  return {
    update(dt, cam) {
      drift += dt;
      for (const s of clouds) {
        // drifting field that wraps around the camera, so clouds are everywhere you fly
        let ox = s.userData.ox + s.userData.vx * drift;
        ox = ((ox + R) % (2 * R) + 2 * R) % (2 * R) - R;
        s.position.set(cam.x + ox, s.userData.y, cam.z + s.userData.oz);
      }
    },
  };
}

// ---------------------------------------------------------------- shared geometry helpers
function mergeGeometries(geos) {
  let vc = 0, ic = 0;
  for (const g of geos) { vc += g.attributes.position.count; ic += g.index.count; }
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3); nor.set(g.attributes.normal.array, vo * 3); uv.set(g.attributes.uv.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count; io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** flat ribbon (quads per segment) following a polyline in world XZ at height y */
function ribbonGeometry(lines, widthOf, y) {
  const pos = [], idx = [];
  for (const line of lines) {
    const wd = widthOf(line) / 2;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1];
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
      if (l < 0.01) continue;
      const nx = -dz / l * wd, nz = dx / l * wd, ex = dx / l * wd * 0.6, ez = dz / l * wd * 0.6;
      const b = pos.length / 3;
      pos.push(ax - ex + nx, y, az - ez + nz, bx + ex + nx, y, bz + ez + nz, bx + ex - nx, y, bz + ez - nz, ax - ex - nx, y, az - ez - nz);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function decalMaterial(color, units, extra = {}) {
  return new THREE.MeshStandardMaterial({
    color, roughness: 0.95, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: units, ...extra,
  });
}

// ---------------------------------------------------------------- runway textures (pilot-frame drawing)
function asphalt(ctx, W, H, seed) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#3b3e44';
  ctx.fillRect(0, 0, W, H);
  const rng = mulberry32(seed);
  for (let i = 0; i < W * H / 120; i++) {
    const g = 46 + rng() * 34;
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 7},0.5)`;
    ctx.fillRect(rng() * W, rng() * H, 2, 2);
  }
}

function endTexture(width, lenM, flip, thrOff, label) {
  const W = 1024, H = 4096;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  asphalt(ctx, W, H, flip ? 99 : 7);
  const sx = W / width, sy = H / lenM;
  if (flip) ctx.setTransform(-sx, 0, 0, -sy, W, H); else ctx.setTransform(sx, 0, 0, sy, 0, 0);
  const cx = width / 2;
  const white = 'rgba(238,238,234,0.94)';
  ctx.fillStyle = 'rgba(12,12,14,0.22)';                               // rubber in the touchdown zone
  for (const dx of [-8.2, -4.2, 4.2, 8.2]) ctx.fillRect(cx + dx - 0.8, thrOff + 260, 1.6, 300);
  ctx.fillStyle = white;
  ctx.fillRect(1.2, 0, 0.9, lenM); ctx.fillRect(width - 2.1, 0, 0.9, lenM);   // edge lines
  // displaced-threshold arrows + bar
  if (thrOff > 40) {
    ctx.fillRect(0, thrOff - 3.2, width, 3.2);
    for (let y = 18; y < thrOff - 40; y += 36) {
      ctx.fillRect(cx - 0.9, y, 1.8, 22);
      ctx.beginPath(); ctx.moveTo(cx - 4.5, y + 22); ctx.lineTo(cx + 4.5, y + 22); ctx.lineTo(cx, y + 31); ctx.closePath(); ctx.fill();
    }
  }
  // threshold stripes
  for (let k = 0; k < 6; k++) for (const s of [-1, 1]) ctx.fillRect(cx + s * (2.4 + 3.3 * k) - 0.9, thrOff + 1.5, 1.8, 30);
  // designation (read by the pilot on approach → rotated in the pilot frame)
  ctx.save();
  ctx.translate(cx, thrOff + 24);
  ctx.rotate(Math.PI);
  ctx.font = 'bold 12px Arial';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();
  // centre-line dashes
  for (let y = thrOff + 45; y + 30 < lenM; y += 50) ctx.fillRect(cx - 0.45, y, 0.9, 30);
  // touchdown-zone bars and aiming-point marks
  const tdz = [[150, 3], [450, 2], [600, 2], [750, 1], [900, 1]];
  for (const [d, n] of tdz) for (let k = 0; k < n; k++) for (const s of [-1, 1]) ctx.fillRect(cx + s * (6.5 + 3.0 * k) - 0.9, thrOff + d, 1.8, 22.5);
  for (const s of [-1, 1]) ctx.fillRect(cx + s * 14 - 5, thrOff + 300, 10, 45);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function midTexture(width, periodM) {
  const W = 512, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  asphalt(ctx, W, H, 31);
  const sx = W / width, sy = H / periodM;
  ctx.setTransform(sx, 0, 0, sy, 0, 0);
  ctx.fillStyle = 'rgba(238,238,234,0.94)';
  ctx.fillRect(1.2, 0, 0.9, periodM); ctx.fillRect(width - 2.1, 0, 0.9, periodM);
  ctx.fillRect(width / 2 - 0.45, 6, 0.9, 30);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

function stopwayTexture() {
  const W = 256, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  asphalt(ctx, W, H, 5);
  ctx.fillStyle = 'rgba(230,190,40,0.9)';
  for (let y = 40; y < H - 60; y += 110) {
    ctx.beginPath(); ctx.moveTo(30, y + 60); ctx.lineTo(W / 2, y); ctx.lineTo(W - 30, y + 60); ctx.lineTo(W - 30, y + 80); ctx.lineTo(W / 2, y + 20); ctx.lineTo(30, y + 80); ctx.closePath(); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** quad along a runway-axis segment [s0,s1] with the given texture */
function runwayQuad(a, d, r, width, s0, s1, y, tex, vRepeat = 1, matExtra = {}) {
  const half = width / 2;
  const P = (s, u) => [a[0] + d[0] * s + r[0] * u, y, a[1] + d[1] * s + r[1] * u];
  const p = [...P(s0, -half), ...P(s0, half), ...P(s1, half), ...P(s1, -half)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, vRepeat, 0, vRepeat], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  g.computeVertexNormals();
  if (g.attributes.normal.array[1] < 0) g.setIndex([0, 1, 2, 0, 2, 3]), g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, ...matExtra,
  }));
  return m;
}

// ---------------------------------------------------------------- airport (TXKF, from OSM geometry)
export function buildAirport(scene, w) {
  const ap = w.meta.airport, g = new THREE.Group();
  g.name = 'airport';
  const y0 = RUNWAY.elevation;
  const rw = ap.runway;
  if (!rw) { scene.add(g); return; }

  const a = rw.a, b = rw.b, L = rw.length;
  const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  const r = [-d[1], d[0]];                      // pilot's right while rolling along +d
  const width = rw.width;
  const thr12 = Math.hypot(rw.thr12[0] - a[0], rw.thr12[1] - a[1]);
  const thr30 = Math.hypot(b[0] - rw.thr30[0], b[1] - rw.thr30[1]);
  const END = Math.min(1100, L / 2 - 50);

  // taxiways / lanes / aprons (below the runway in draw order)
  const tarmac = decalMaterial(0x4f5359, -2);
  const twGeo = ribbonGeometry([...ap.taxiways.map((t) => t.pts), ...ap.taxilanes.map((t) => t.pts)],
    (line) => 23, y0 + 0.05);
  const tw = new THREE.Mesh(twGeo, tarmac); tw.renderOrder = 1; g.add(tw);
  const lanesGeo = ribbonGeometry(ap.taxilanes.map((t) => t.pts), () => 15, y0 + 0.06);
  const lanes = new THREE.Mesh(lanesGeo, tarmac); lanes.renderOrder = 1; g.add(lanes);
  for (const apr of ap.aprons) {
    const shape = new THREE.Shape(apr.ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y0 + 0.07, 0);
    const m = new THREE.Mesh(geo, decalMaterial(0x8b8e91, -3));   // concrete ramps read lighter than asphalt taxiways
    m.renderOrder = 1; g.add(m);
  }
  // yellow taxi centre-lines
  const yellow = new THREE.MeshBasicMaterial({ color: 0xd9b72a, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  const cl = new THREE.Mesh(ribbonGeometry([...ap.taxiways.map((t) => t.pts), ...ap.taxilanes.map((t) => t.pts)], () => 0.35, y0 + 0.09), yellow);
  cl.renderOrder = 2; g.add(cl);

  // stopways beyond the pavement ends
  const swTex = stopwayTexture();
  for (const s of ap.stopways) {
    const p0 = s.pts[0], p1 = s.pts[s.pts.length - 1];
    const sl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (sl < 5) continue;
    const sd = [(p1[0] - p0[0]) / sl, (p1[1] - p0[1]) / sl], sr = [-sd[1], sd[0]];
    const q = runwayQuad(p0, sd, sr, width, 0, sl, y0 + 0.09, swTex, Math.max(1, sl / 60));
    q.material.map.wrapT = THREE.RepeatWrapping;
    q.renderOrder = 3; g.add(q);
  }

  // runway: end sections carry the full markings, the middle repeats centreline dashes
  const texA = endTexture(width, END, false, thr12, '12');
  const texB = endTexture(width, END, true, thr30, '30');
  const period = 60, texM = midTexture(width, period);
  const yR = y0 + 0.12;
  const qa = runwayQuad(a, d, r, width, 0, END, yR, texA);
  const qm = runwayQuad(a, d, r, width, END, L - END, yR, texM, (L - 2 * END) / period);
  const qb = runwayQuad(a, d, r, width, L - END, L, yR, texB);
  for (const q of [qa, qm, qb]) { q.renderOrder = 4; g.add(q); }

  // runway edge lights + approach lights (30-end) on piles
  const lampGeo = new THREE.SphereGeometry(0.32, 6, 4);
  const edge = [];
  for (let s = 30; s < L; s += 60) for (const u of [-1, 1]) edge.push([a[0] + d[0] * s + r[0] * u * (width / 2 + 1.6), a[1] + d[1] * s + r[1] * u * (width / 2 + 1.6)]);
  const edges = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xf6f8ff }), edge.length);
  const dm = new THREE.Object3D();
  edge.forEach((p, i) => { dm.position.set(p[0], y0 + 0.4, p[1]); dm.updateMatrix(); edges.setMatrixAt(i, dm.matrix); });
  g.add(edges);
  const barMat = new THREE.MeshBasicMaterial({ color: 0xfffbe8 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.8 });
  const barGeo = new THREE.BoxGeometry(14, 0.35, 0.35);
  const alsPts = ap.als.slice();
  const bars = new THREE.InstancedMesh(barGeo, barMat, alsPts.length);
  const rot = Math.atan2(r[0], r[1]) ;
  alsPts.forEach((p, i) => {
    dm.position.set(p[0], y0 + 1.1, p[1]);
    dm.rotation.set(0, Math.atan2(-r[1], r[0]), 0);
    dm.updateMatrix(); bars.setMatrixAt(i, dm.matrix);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, y0 + 1.1 + 4, 5), poleMat);
    pole.position.set(p[0], (y0 + 1.1 - 4) / 2, p[1]); g.add(pole);
  });
  dm.rotation.set(0, 0, 0);
  g.add(bars);

  // control tower
  if (ap.tower) {
    const [tx, tz] = ap.tower, th = Math.max(height(tx, tz), y0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 28, 12), new THREE.MeshStandardMaterial({ color: 0xe2e0d9, roughness: 0.8 }));
    shaft.position.set(tx, th + 14, tz); g.add(shaft);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6, 4.6, 5, 12), new THREE.MeshStandardMaterial({ color: 0x2e6f9e, roughness: 0.2, metalness: 0.6 }));
    cab.position.set(tx, th + 30.5, tz); g.add(cab);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.2, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.7 }));
    top.position.set(tx, th + 33.4, tz); g.add(top);
  }
  // jet bridges
  const jb = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.7 });
  for (const j of ap.jetBridges) {
    const p0 = j.pts[0], p1 = j.pts[j.pts.length - 1], l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (l < 3) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(l, 2.8, 3), jb);
    m.position.set((p0[0] + p1[0]) / 2, y0 + 4.5, (p0[1] + p1[1]) / 2);
    m.rotation.y = -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    g.add(m);
  }
  scene.add(g);
}

// ---------------------------------------------------------------- buildings
const PASTEL_WALLS = [
  0xf4b8c4, 0xf4a7b9, 0xf3c4cd, 0xf5f1e8, 0xf6efd9, 0xf9e9a8, 0xf8d9a0, 0xbcd8e8, 0xa9d3e6, 0xbfe3cf,
  0xcfe8b8, 0xf8cfb0, 0xe8d0e8, 0xf4b8a8, 0xf2f0ea, 0xe9c9d3,
];
const PASTEL_W = [3, 2, 2, 2, 1, 2, 1, 2, 1, 1, 1, 1, 1, 1, 2, 1];
const WALL_PICK = PASTEL_WALLS.flatMap((c, i) => Array(PASTEL_W[i]).fill(c));
const ROOF_WHITES = [0xf6f5f1, 0xefede6, 0xe9e6dd, 0xf2f0ea, 0xfafaf7];

function hipRoofGeometry() {
  const tx = 0.30, tz = 0.18;                       // ridge half-extents (unit footprint is +-0.5)
  const B = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]];
  const T = [[-tx, 1, -tz], [tx, 1, -tz], [tx, 1, tz], [-tx, 1, tz]];
  const v = [];
  const tri = (p, q, r) => v.push(...p, ...q, ...r);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tri(B[i], T[i], T[j]); tri(B[i], T[j], B[j]);   // counter-clockwise seen from outside (faces point up/out)
  }
  tri(T[0], T[2], T[1]); tri(T[0], T[3], T[2]);      // flat ridge cap, facing up
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

export function buildBuildings(scene, w) {
  const n = w.nBuildings, bd = w.buildings;
  const wallGeo = new THREE.BoxGeometry(1, 1, 1);
  wallGeo.translate(0, 0.5, 0);
  const walls = new THREE.InstancedMesh(wallGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), n);
  const hip = [], flat = [];
  for (let i = 0; i < n; i++) {
    const ww = bd[i * 7 + 2], dd = bd[i * 7 + 3], type = bd[i * 7 + 6];
    const area = ww * dd;
    (area >= 380 || type === 4 || (area >= 240 && type !== 0 && type !== 5) ? flat : hip).push(i);
  }
  // small emissive lift keeps the shaded roof slopes reading as whitewash rather than grey
  const hipMesh = new THREE.InstancedMesh(hipRoofGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.8, emissive: 0x2c2c2a }), Math.max(1, hip.length));
  const slabGeo = new THREE.BoxGeometry(1, 1, 1); slabGeo.translate(0, 0.5, 0);
  const flatMesh = new THREE.InstancedMesh(slabGeo, new THREE.MeshStandardMaterial({ roughness: 0.75, emissive: 0x2c2c2a }), Math.max(1, flat.length));
  hipMesh.count = hip.length; flatMesh.count = flat.length;
  const isHip = new Uint8Array(n); hip.forEach((i) => { isHip[i] = 1; });
  const dm = new THREE.Object3D(), col = new THREE.Color();
  let hi = 0, fi = 0;
  for (let i = 0; i < n; i++) {
    let cx = bd[i * 7], cz = bd[i * 7 + 1], ww = bd[i * 7 + 2], dd = bd[i * 7 + 3], rot = bd[i * 7 + 4];
    const h = bd[i * 7 + 5], type = bd[i * 7 + 6];
    if (dd > ww) { [ww, dd] = [dd, ww]; rot += Math.PI / 2; }
    const c = Math.cos(rot), s = Math.sin(rot);
    let gy = Infinity;
    for (const [u, v] of [[0, 0], [ww / 2, dd / 2], [-ww / 2, dd / 2], [ww / 2, -dd / 2], [-ww / 2, -dd / 2]]) {
      gy = Math.min(gy, height(cx + u * c - v * s, cz + u * s + v * c));
    }
    gy = Math.max(gy, 0.3);
    const skirt = 1.2;
    dm.position.set(cx, gy - skirt, cz);
    dm.rotation.set(0, -rot, 0);
    dm.scale.set(ww, h + skirt, dd);
    dm.updateMatrix();
    walls.setMatrixAt(i, dm.matrix);
    const r1 = hash2(i, 11, 3);
    walls.setColorAt(i, col.set(type === 4 ? 0xdedcd6 : type === 2 ? 0xd9d6cc : WALL_PICK[Math.floor(r1 * WALL_PICK.length)]));
    dm.position.set(cx, gy + h, cz);
    const roofWhite = ROOF_WHITES[Math.floor(hash2(i, 5, 9) * ROOF_WHITES.length)];
    if (isHip[i]) {
      dm.scale.set(ww * 1.12, 0.9 + dd * 0.10, dd * 1.12);
      dm.updateMatrix(); hipMesh.setMatrixAt(hi, dm.matrix); hipMesh.setColorAt(hi, col.set(roofWhite)); hi++;
    } else {
      dm.scale.set(ww * 1.03, 0.55, dd * 1.03);
      dm.updateMatrix(); flatMesh.setMatrixAt(fi, dm.matrix);
      flatMesh.setColorAt(fi, col.set(type === 4 ? 0xcdd3d8 : roofWhite)); fi++;
    }
  }
  for (const m of [walls, hipMesh, flatMesh]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
    m.name = 'buildings';
  }
  scene.add(walls, hipMesh, flatMesh);
  return { count: n, hip: hip.length, flat: flat.length };
}

// ---------------------------------------------------------------- trees (per-chunk instancing)
const TREE_CLASS = [];                   // [probability, rMin, rMax, heightMul, h, s, l ranges]
TREE_CLASS[CLS.WOOD] = { p: 0.97, r0: 3.4, r1: 5.8, hm: 1.25, hue: [0.30, 0.37], sat: [0.45, 0.62], lit: [0.13, 0.23] };
TREE_CLASS[CLS.WET] = { p: 0.62, r0: 2.2, r1: 3.8, hm: 1.0, hue: [0.28, 0.36], sat: [0.40, 0.55], lit: [0.17, 0.27] };
TREE_CLASS[CLS.SCRUB] = { p: 0.55, r0: 1.6, r1: 2.8, hm: 0.9, hue: [0.25, 0.33], sat: [0.40, 0.55], lit: [0.20, 0.30] };
TREE_CLASS[CLS.LAND] = { p: 0.33, r0: 2.4, r1: 4.4, hm: 1.1, hue: [0.26, 0.35], sat: [0.38, 0.58], lit: [0.17, 0.30] };
TREE_CLASS[CLS.URBAN] = { p: 0.20, r0: 2.2, r1: 4.0, hm: 1.05, hue: [0.26, 0.34], sat: [0.36, 0.52], lit: [0.20, 0.31] };
TREE_CLASS[CLS.FARM] = { p: 0.05, r0: 2.0, r1: 3.5, hm: 1.0, hue: [0.24, 0.33], sat: [0.40, 0.55], lit: [0.22, 0.32] };
TREE_CLASS[CLS.GRASS] = { p: 0.045, r0: 2.6, r1: 4.6, hm: 1.1, hue: [0.25, 0.34], sat: [0.40, 0.55], lit: [0.20, 0.30] };
TREE_CLASS[CLS.GOLF] = { p: 0.04, r0: 2.8, r1: 4.8, hm: 1.1, hue: [0.25, 0.34], sat: [0.40, 0.55], lit: [0.20, 0.30] };
TREE_CLASS[CLS.ROCK] = { p: 0.03, r0: 1.5, r1: 2.6, hm: 0.9, hue: [0.22, 0.30], sat: [0.35, 0.5], lit: [0.22, 0.32] };

export function buildTrees(scene, w) {
  const occ = w.occ || w.buildOccupancy();
  const L = w.L, CH = 1000, cell = QUALITY.treeCell;
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
  const chunks = [];
  const col = new THREE.Color(), dm = new THREE.Object3D();
  const palmSpots = [];
  let total = 0;
  const nx = Math.ceil(L.w * L.res / CH), nz = Math.ceil(L.h * L.res / CH);
  for (let cz = 0; cz < nz; cz++) {
    for (let cx = 0; cx < nx; cx++) {
      const x0 = L.xmin + cx * CH, z0 = L.zmin + cz * CH;
      const items = [];
      const n = Math.round(CH / cell);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const gi = cx * n + i, gj = cz * n + j;
          const x = x0 + (i + hash2(gi, gj, 1)) * cell, z = z0 + (j + hash2(gi, gj, 2)) * cell;
          const pi = Math.floor((x - L.xmin) / L.res), pj = Math.floor((z - L.zmin) / L.res);
          if (pi < 1 || pj < 1 || pi >= L.w - 1 || pj >= L.h - 1) continue;
          const k = pj * L.w + pi, c = w.cls[k];
          if (c === CLS.SEA) continue;
          if (occ[k] || w.road[k] > 30) continue;
          if (c === CLS.BEACH) { if (hash2(gi, gj, 3) < 0.10) palmSpots.push([x, z]); continue; }
          const tc = TREE_CLASS[c];
          if (!tc) continue;
          let p = tc.p;
          if (c === CLS.LAND || c === CLS.URBAN) {            // gardens: a few palms among the cedars
            if (hash2(gi, gj, 4) < 0.05) { palmSpots.push([x, z]); continue; }
          }
          if (hash2(gi, gj, 5) > p) continue;
          const rr = hash2(gi, gj, 6);
          const r = tc.r0 + (tc.r1 - tc.r0) * rr * rr * 0.5 + (tc.r1 - tc.r0) * 0.5 * rr;
          items.push([x, z, r, tc, hash2(gi, gj, 7), hash2(gi, gj, 8), hash2(gi, gj, 9)]);
        }
      }
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach(([x, z, r, tc, a, b, c3], idx) => {
        const gy = Math.max(height(x, z), 0.4);
        const hh = r * tc.hm;
        dm.position.set(x, gy + hh * 0.8, z);
        dm.rotation.set(a * 3, b * 6.28, 0);
        dm.scale.set(r, hh * (0.85 + 0.3 * c3), r);
        dm.updateMatrix();
        mesh.setMatrixAt(idx, dm.matrix);
        col.setHSL(tc.hue[0] + (tc.hue[1] - tc.hue[0]) * a, tc.sat[0] + (tc.sat[1] - tc.sat[0]) * b, tc.lit[0] + (tc.lit[1] - tc.lit[0]) * c3);
        mesh.setColorAt(idx, col);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.visible = false;
      scene.add(mesh);
      chunks.push({ mesh, cx: x0 + CH / 2, cz: z0 + CH / 2 });
      total += items.length;
    }
  }
  const palms = buildPalms(scene, palmSpots.slice(0, QUALITY.maxPalms));
  const range = () => QUALITY.treeRange;
  return {
    total, palms: palmSpots.length,
    update(cam) {
      const r = range() + 710;
      for (const c of chunks) {
        const dx = c.cx - cam.x, dz = c.cz - cam.z;
        c.mesh.visible = dx * dx + dz * dz < r * r;
      }
    },
  };
}

// ---------------------------------------------------------------- palms
function palmTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const rng = mulberry32(9);
  for (let i = 0; i < 7; i++) {
    ctx.save();
    ctx.translate(128, 128);
    ctx.rotate((i / 7) * Math.PI * 2 + rng() * 0.3);
    const L = 105 + rng() * 30;
    const grad = ctx.createLinearGradient(0, 0, L, 0);
    grad.addColorStop(0, '#2e6b2f'); grad.addColorStop(1, '#57a04a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(L * 0.5, -16, L, -4);
    ctx.quadraticCurveTo(L * 0.55, 2, L * 0.3, 5);
    ctx.lineTo(L * 0.3, 8);
    ctx.quadraticCurveTo(L * 0.6, 10, L * 0.9, 6);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function buildPalms(scene, spots) {
  if (!spots.length) return null;
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7a5b3a, roughness: 1 }), spots.length);
  const crownGeo = mergeGeometries([0, 1, 2].map((i) => {
    const p = new THREE.PlaneGeometry(2.7, 2.7);
    p.rotateX(-Math.PI / 2.4); p.rotateY((i / 3) * Math.PI * 2);
    return p;
  }));
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({
    map: palmTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1,
  }), spots.length);
  const dm = new THREE.Object3D();
  spots.forEach(([x, z], i) => {
    const gy = Math.max(height(x, z), 0.4);
    const th = 4.2 + hash2(i, 1, 4) * 3.2, tilt = (hash2(i, 2, 4) - 0.5) * 0.24, yaw = hash2(i, 3, 4) * 6.28;
    dm.position.set(x, gy - 0.1, z); dm.rotation.set(0, yaw, tilt); dm.scale.set(1, th, 1); dm.updateMatrix();
    trunks.setMatrixAt(i, dm.matrix);
    dm.position.set(x, gy - 0.1 + th * Math.cos(tilt), z); dm.rotation.set(0, yaw + hash2(i, 4, 4) * 3, tilt);
    dm.scale.setScalar(0.9 + hash2(i, 5, 4) * 0.6); dm.updateMatrix();
    crowns.setMatrixAt(i, dm.matrix);
  });
  trunks.computeBoundingSphere(); crowns.computeBoundingSphere();
  scene.add(trunks, crowns);
  return { trunks, crowns };
}

// ---------------------------------------------------------------- landmarks (lighthouses, masts, chimneys)
export function buildLandmarks(scene, w) {
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.8 });
  const grey = new THREE.MeshStandardMaterial({ color: 0xa8acb2, roughness: 0.7 });
  const red = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.7 });
  const g = new THREE.Group();
  for (const lm of w.meta.landmarks) {
    const gy = Math.max(height(lm.x, lm.z), 0.3);
    if (lm.kind === 'lighthouse') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 3.2, lm.h, 12), white);
      body.position.set(lm.x, gy + lm.h / 2, lm.z); g.add(body);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 3, 12), red);
      lamp.position.set(lm.x, gy + lm.h + 1.5, lm.z); g.add(lamp);
    } else {
      const rad = lm.kind === 'chimney' ? 1.4 : lm.kind === 'water_tower' ? 3.0 : 0.5;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.7, rad, lm.h, 8), lm.kind === 'mast' ? grey : white);
      m.position.set(lm.x, gy + lm.h / 2, lm.z); g.add(m);
    }
  }
  scene.add(g);
}

// ---------------------------------------------------------------- lights
export function buildLights(scene) {
  scene.add(new THREE.HemisphereLight(0xbfd9f0, 0x8b7d5f, 0.95));
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
  sun.position.copy(SUN_DIR).multiplyScalar(3000);
  scene.add(sun);
}

export function buildScenery(scene) {
  const w = getWorld();
  scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
  scene.background = new THREE.Color(FOG_COLOR);
  const sky = buildSky(scene);
  const ocean = buildOcean(scene, w);
  const clouds = buildClouds(scene);
  buildAirport(scene, w);
  const roads = buildRoads(scene, w);
  const bstats = buildBuildings(scene, w);
  const trees = buildTrees(scene, w);
  buildLandmarks(scene, w);
  buildLights(scene);
  return {
    ocean, clouds, trees, roads, stats: { buildings: bstats, trees: trees.total, palms: trees.palms, roads: roads.stats },
    update(t, dt, camPos) {
      ocean.time = t;
      ocean.mesh.position.set(camPos.x, 0, camPos.z);
      sky.position.copy(camPos);
      clouds.update(dt, camPos);
      trees.update(camPos);
      roads.update(camPos);
    },
  };
}
