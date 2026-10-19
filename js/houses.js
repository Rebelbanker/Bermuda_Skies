// Bermuda houses. Replaces the old "coloured box plus low roof" with:
//   - roofs built the Bermuda way: a hipped roof in low white steps (each course set in from the one below), a flat top,
//     an eave fascia; some houses are L-shaped with a lower second wing; hotels, offices and big sheds get a flat roof with a parapet;
//   - walls with windows, shutters, doors, eyebrow arches, a plinth and a cornice, all painted in the fragment shader (no textures
//     to download) and dissolving into the plain wall colour as they get smaller than a couple of pixels;
//   - chimneys on most roofs and plant rooms on some flat roofs.
// Every building is one instance of one of six shapes. The shape is built at three levels of detail and each building is shown at
// the level its size ON SCREEN calls for (js/houses-plan.js): full steps and chimney close up, two steps at mid range, a plain
// hip far off, and nothing once it is smaller than about a pixel (so from 60,000 ft only the large buildings are drawn).
// Wall height, roof height and the building's footprint are per-instance, so one geometry serves every size of house.

import * as THREE from 'three';
import { VARIANTS, planHouse, lodFor, h01, isFlat } from './houses-plan.js';

const OVER = 0.06;               // eave overhang, in unit footprint (so about 0.9 m on a 15 m house)
const SKIRT = 1.2;               // walls reach this far below the ground height so slopes never show a gap
const D = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];   // outward direction of ring side j (from corner j to j+1)

// ---------------------------------------------------------------- geometry
class Soup {
  constructor() { this.pos = []; this.part = []; this.span = []; this.tris = 0; }
  tri(a, b, c, part, s0, s1) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) { this.part.push(part); this.span.push(s0, s1); }
    this.tris++;
  }
  /** A planar quad, wound so that it faces the `out` direction. */
  quad(p0, p1, p2, p3, out, part = 0, s0 = 0, s1 = 0) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) { const t = p1; p1 = p3; p3 = t; }
    this.tri(p0, p1, p2, part, s0, s1); this.tri(p0, p2, p3, part, s0, s1);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('aSpan', new THREE.Float32BufferAttribute(this.span, 2));
    g.computeVertexNormals();                     // non-indexed, so every face is flat; unit-space normals (the shader fixes the roof's)
    return g;
  }
}
const rect = (x0, x1, z0, z1) => ({ x0, x1, z0, z1 });
const lerpRect = (a, b, t) => rect(a.x0 + (b.x0 - a.x0) * t, a.x1 + (b.x1 - a.x1) * t, a.z0 + (b.z0 - a.z0) * t, a.z1 + (b.z1 - a.z1) * t);
const corners = (r, y) => [[r.x0, y, r.z0], [r.x1, y, r.z0], [r.x1, y, r.z1], [r.x0, y, r.z1]];

/** One wall face, unit height. side: pz / nz (plane z = c, spans x a0..a1) or px / nx (plane x = c, spans z a0..a1). */
function wallFace(s, side, c, a0, a1) {
  const zFace = side === 'pz' || side === 'nz';
  const P = (a, y) => (zFace ? [a, y, c] : [c, y, a]);
  const out = side === 'pz' ? [0, 0, 1] : side === 'nz' ? [0, 0, -1] : side === 'px' ? [1, 0, 0] : [-1, 0, 0];
  s.quad(P(a0, 0), P(a1, 0), P(a1, 1), P(a0, 1), out, 0, a0, a1);
}
/** Faces between two rings (ra at ya, rb at yb): a slope (up > 0), a riser (up = 0, same ring) or an inward face (sign -1). */
function band(s, ra, ya, rb, yb, up, sign = 1) {
  const A = corners(ra, ya), B = corners(rb, yb);
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4;
    s.quad(A[j], A[k], B[k], B[j], [D[j][0] * sign, up, D[j][2] * sign], 1);
  }
}
function flatBand(s, ra, rb, y, up = 1) {
  const A = corners(ra, y), B = corners(rb, y);
  for (let j = 0; j < 4; j++) { const k = (j + 1) % 4; s.quad(A[j], A[k], B[k], B[j], [0, up, 0], 1); }
}
const cap = (s, r, y) => { const c = corners(r, y); s.quad(c[0], c[1], c[2], c[3], [0, 1, 0], 1); };

/** A hipped roof of `tiers` steps over the eave rectangle, rising to a flat top (the ridge rectangle) at height `peak`. */
function hipRoof(s, eave, ridge, peak, tiers, rf, fascia) {
  const ring = (p) => lerpRect(eave, ridge, p);
  if (fascia) band(s, eave, -0.08, eave, 0, 0);
  for (let t = 0; t < tiers; t++) {
    const p0 = t / tiers, p1 = (t + 1) / tiers, y0 = p0 * peak, ys = y0 + ((1 - rf) / tiers) * peak, y1 = p1 * peak;
    band(s, ring(p0), y0, ring(p1), ys, 0.5);
    if (rf > 0) band(s, ring(p1), ys, ring(p1), y1, 0);
  }
  cap(s, ridge, peak);
}
/** Flat roof: a slab, and at mid and near range a parapet around it. */
function flatRoof(s, lod) {
  const E = rect(-0.5 - 0.015, 0.5 + 0.015, -0.5 - 0.015, 0.5 + 0.015), ys = 0.45;
  band(s, E, 0, E, ys, 0);
  if (lod >= 2) {
    const I = rect(E.x0 + 0.012, E.x1 - 0.012, E.z0 + 0.012, E.z1 - 0.012);
    band(s, E, ys, E, 1.0, 0);                    // parapet outside face
    flatBand(s, E, I, 1.0);                       // parapet top
    band(s, I, 1.0, I, ys, 0, -1);                // parapet inside face
    cap(s, I, ys);                                // roof floor
  } else cap(s, E, ys);
}

const HIP_RIDGE = { hipA: [0.15, 0.15], hipB: [0.28, 0.15], hipC: [0.35, 0.13], shed: [0.17, 0.17] };

/** Geometry for a shape at a level of detail (1 far, 2 mid, 3 near). Unit footprint (x, z in -0.5..0.5), unit height (walls 0..1, roof 0..1). */
export function buildHouseGeometry(name, lod) {
  const s = new Soup();
  const tiers = name === 'shed' ? 1 : lod >= 3 ? 4 : lod === 2 ? 2 : 1, rf = tiers > 1 ? 0.30 : 0, fascia = lod >= 2 && name !== 'shed';
  if (name === 'ell') {
    // main block along x, a lower wing at the front-left; their roofs meet in a valley along z = 0.08
    wallFace(s, 'nz', -0.5, -0.5, 0.5); wallFace(s, 'px', 0.5, -0.5, 0.08); wallFace(s, 'nx', -0.5, -0.5, 0.08); wallFace(s, 'pz', 0.08, -0.04, 0.5);
    wallFace(s, 'pz', 0.5, -0.5, -0.04); wallFace(s, 'nx', -0.5, 0.08, 0.5); wallFace(s, 'px', -0.04, 0.08, 0.5);
    hipRoof(s, rect(-0.5 - OVER, 0.5 + OVER, -0.5 - OVER, 0.08), rect(-0.30, 0.30, -0.30, -0.12), 1.0, tiers, rf, fascia);
    hipRoof(s, rect(-0.5 - OVER, -0.04 + OVER, 0.08, 0.5 + OVER), rect(-0.36, -0.18, 0.205, 0.375), 0.8, tiers, rf, fascia);
  } else {
    wallFace(s, 'pz', 0.5, -0.5, 0.5); wallFace(s, 'nz', -0.5, -0.5, 0.5); wallFace(s, 'px', 0.5, -0.5, 0.5); wallFace(s, 'nx', -0.5, -0.5, 0.5);
    if (name === 'flat') flatRoof(s, lod);
    else {
      const [fx, fz] = HIP_RIDGE[name];
      hipRoof(s, rect(-0.5 - OVER, 0.5 + OVER, -0.5 - OVER, 0.5 + OVER), rect(-fx, fx, -fz, fz), 1.0, tiers, rf, fascia);
    }
  }
  const g = s.geometry(); g.userData.tris = s.tris;
  return g;
}
// ---------------------------------------------------------------- material (windows, shutters, doors painted in the shader)
const VERT_DECL = `
  attribute float aPart; attribute vec2 aSpan; attribute vec4 aDims;
  varying vec3 vLoc; varying vec3 vFaceN; varying vec2 vSpanM; varying vec4 vDims; varying float vPartF; varying float vHB; varying vec3 vRoofCol;`;
const FRAG_DECL = `
  varying vec3 vLoc; varying vec3 vFaceN; varying vec2 vSpanM; varying vec4 vDims; varying float vPartF; varying float vHB; varying vec3 vRoofCol;
  float cov(float d, float px) { return clamp(0.5 - d / max(px, 1e-4), 0.0, 1.0); }
  float box2(vec2 p, vec2 b) { vec2 q = abs(p) - b; return max(q.x, q.y); }
  vec3 shutterCol(float r) {
    if (r < 0.28) return vec3(0.78, 0.78, 0.75);
    if (r < 0.56) return vec3(0.012, 0.11, 0.055);
    if (r < 0.76) return vec3(0.018, 0.05, 0.19);
    if (r < 0.88) return vec3(0.008, 0.008, 0.01);
    return vec3(0.12, 0.30, 0.42);
  }`;

function makeMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + VERT_DECL)
      // the roof's unit-space normals need its real rise: (n.x / w, n.y / rise, n.z / d); three already divides x and z by the instance scale
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  if (aPart > 0.5) objectNormal.y /= max(aDims.y, 0.05);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float sx = length(instanceMatrix[0].xyz), sz = length(instanceMatrix[2].xyz);
        bool isRoof = aPart > 0.5;
        float ym = isRoof ? aDims.x + position.y * aDims.y : position.y * (aDims.x + ${SKIRT.toFixed(1)}) - ${SKIRT.toFixed(1)};
        transformed = vec3(position.x, ym, position.z);
        vLoc = vec3(position.x * sx, ym, position.z * sz);
        vFaceN = normal; vSpanM = aSpan * (abs(normal.x) > 0.5 ? sz : sx);
        vDims = aDims; vPartF = aPart;
        vec3 iO = instanceMatrix[3].xyz;
        vHB = fract(sin(dot(iO.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float rr = fract(vHB * 13.7 + 0.3), rt = fract(rr * 31.1);
        vRoofCol = rr < 0.90 ? mix(vec3(0.86, 0.86, 0.84), vec3(1.0, 1.0, 0.98), rt) : mix(vec3(0.42, 0.42, 0.43), vec3(0.62, 0.62, 0.64), rt);
        if (aDims.w > 0.5) vRoofCol = vec3(0.55, 0.57, 0.60);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG_DECL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gGlass = 0.0;
        if (vPartF > 0.5) {
          diffuseColor.rgb = vRoofCol;
        } else {
          vec3 col = diffuseColor.rgb;
          float a = abs(vFaceN.x) > 0.5 ? vLoc.z : vLoc.x;      // metres along this wall
          float yg = vLoc.y;                                    // metres above the ground
          float H = vDims.x, com = vDims.z;
          float pxm = fwidth(a) + fwidth(yg);                   // metres per screen pixel here
          float feat = 1.0 - smoothstep(0.35, 0.8, pxm);        // windows and shutters dissolve into the wall as they shrink
          float feat2 = 1.0 - smoothstep(0.12, 0.45, pxm);      // thin trim dissolves sooner
          // plinth and cornice
          col = mix(col, vec3(0.70), cov(yg - 0.5, pxm) * feat2 * (1.0 - com));
          col = mix(col, vec3(0.72), cov(-(yg - (H - 0.24)), pxm) * feat2);
          float len = vSpanM.y - vSpanM.x;
          float P = com > 0.5 ? 3.6 : 3.3;
          float nC = floor((len - 1.2) / P);
          if (nC >= 1.0 && len > 2.2 && feat > 0.002) {
            float flo = com > 0.5 ? 3.4 : 3.0;
            float nF = max(1.0, floor(H / flo + 0.5)), rowH = H / nF;
            float stp = len / nC, rel = (a - vSpanM.x) / stp, k = floor(rel), da = (rel - k - 0.5) * stp;
            float row = clamp(floor(yg / rowH), 0.0, nF - 1.0), yr = yg - row * rowH, yc = rowH * 0.55;
            vec2 wh = com > 0.5 ? vec2(1.0, 0.85) : vec2(0.46, 0.66);
            vec3 sc = shutterCol(fract(vHB * 9.31 + 0.17));
            bool door = row < 0.5 && vFaceN.z > 0.5 && k == floor(nC * 0.5) && com < 0.5 && fract(vHB * 3.7) < 0.9;
            float eye = step(0.55, fract(vHB * 5.77 + 0.3)) * (1.0 - com) * step(row, 0.5);
            if (door) {
              float cd = cov(box2(vec2(da, yr - 1.05), vec2(0.5, 1.05)), pxm) * feat;
              col = mix(col, sc * 0.9 + 0.02, cd);
              // eyebrow arch over the door
              vec2 q = vec2(da, yr - 2.1); float rq = length(q);
              col = mix(col, vec3(0.75), eye * cov(max(abs(rq - 0.62) - 0.06, -q.y - 0.02), pxm) * feat2);
            } else {
              float showShut = step(fract(vHB * 9.31 + 0.17), 0.72) * (1.0 - com);
              float side = abs(da) - (wh.x + 0.07 + 0.21);
              float louvre = mix(1.0, 0.78 + 0.22 * step(0.5, fract(yr * 6.0)), 1.0 - smoothstep(0.03, 0.09, pxm));
              col = mix(col, sc * louvre, cov(box2(vec2(side, yr - yc), vec2(0.21, wh.y + 0.04)), pxm) * feat * showShut);
              col = mix(col, vec3(0.80), cov(box2(vec2(da, yr - yc), wh + 0.07), pxm) * feat);            // frame
              float cg = cov(box2(vec2(da, yr - yc), wh), pxm) * feat;
              vec3 glass = mix(vec3(0.012, 0.022, 0.04), vec3(0.10, 0.17, 0.25), smoothstep(-wh.y, wh.y, yr - yc) * 0.8);
              col = mix(col, glass, cg);
              float bars = max(cov(abs(da) - 0.03, pxm), cov(abs(yr - yc) - 0.03, pxm)) * (1.0 - smoothstep(0.03, 0.09, pxm)) * cg;
              col = mix(col, vec3(0.80), bars);
              gGlass = cg * (1.0 - bars);
              vec2 q = vec2(da, yr - (yc + wh.y + 0.02)); float rq = length(q);
              col = mix(col, vec3(0.75), eye * cov(max(abs(rq - (wh.x + 0.22)) - 0.06, -q.y - 0.02), pxm) * feat2);
            }
          }
          diffuseColor.rgb = col;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.62, gGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  if (vPartF > 0.5) totalEmissiveRadiance += vec3(0.17);');   // a little lift so shaded roof slopes still read as whitewash
  };
  return m;
}

// ---------------------------------------------------------------- the buildings
const PASTEL_WALLS = [
  0xf4b8c4, 0xf4a7b9, 0xf3c4cd, 0xf5f1e8, 0xf6efd9, 0xf9e9a8, 0xf8d9a0, 0xbcd8e8, 0xa9d3e6, 0xbfe3cf,
  0xcfe8b8, 0xf8cfb0, 0xe8d0e8, 0xf4b8a8, 0xf2f0ea, 0xe9c9d3,
];
const PASTEL_W = [3, 2, 2, 2, 1, 2, 1, 2, 1, 1, 1, 1, 1, 1, 2, 1];
const WALL_PICK = PASTEL_WALLS.flatMap((c, i) => Array(PASTEL_W[i]).fill(c));

export function buildHouses(scene, w, { height }) {
  const n = w.nBuildings, bd = w.buildings;
  const M = new Float32Array(n * 16), COL = new Float32Array(n * 3), DIM = new Float32Array(n * 4);
  const P = new Float32Array(n * 3), WW = new Float32Array(n), V = new Uint8Array(n), LOD = new Uint8Array(n);
  const chim = new Int32Array(n).fill(-1), plantI = new Int32Array(n).fill(-1), chimM = [], plantM = [];
  const counts = new Int32Array(VARIANTS.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), eul = new THREE.Euler(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < n; i++) {
    let cx = bd[i * 7], cz = bd[i * 7 + 1], ww = bd[i * 7 + 2], dd = bd[i * 7 + 3], rot = bd[i * 7 + 4];
    const h = bd[i * 7 + 5], type = bd[i * 7 + 6];
    if (dd > ww) { [ww, dd] = [dd, ww]; rot += Math.PI / 2; }
    const c = Math.cos(rot), s = Math.sin(rot);
    let gy = Infinity;
    for (const [u, v] of [[0, 0], [ww / 2, dd / 2], [-ww / 2, dd / 2], [ww / 2, -dd / 2], [-ww / 2, -dd / 2]]) gy = Math.min(gy, height(cx + u * c - v * s, cz + u * s + v * c));
    gy = Math.max(gy, 0.3);
    const plan = planHouse(i, ww, dd, h, type);
    V[i] = plan.variant; counts[plan.variant]++;
    q.setFromAxisAngle(up, -rot);
    m4.compose(pos.set(cx, gy, cz), q, scl.set(ww, 1, dd)); m4.toArray(M, i * 16);
    col.set(type === 4 ? 0xdedcd6 : type === 2 ? 0xd9d6cc : WALL_PICK[Math.floor(h01(i, 12) * WALL_PICK.length)]);
    COL[i * 3] = col.r; COL[i * 3 + 1] = col.g; COL[i * 3 + 2] = col.b;
    DIM[i * 4] = h; DIM[i * 4 + 1] = plan.roofH; DIM[i * 4 + 2] = plan.style; DIM[i * 4 + 3] = type === 4 ? 1 : 0;
    P[i * 3] = cx; P[i * 3 + 1] = gy + h * 0.5; P[i * 3 + 2] = cz; WW[i] = ww;
    // chimney / plant room: separate uniformly scaled instances (the house shapes are scaled to the footprint, a chimney must stay square)
    const place = (lx, lz, y) => { q.setFromAxisAngle(up, -rot); pos.set(cx + lx * c - lz * s, y, cz + lx * s + lz * c); m4.compose(pos, q, scl.set(1, 1, 1)); return m4.toArray([]); };
    if (plan.chimney) { chim[i] = chimM.length; chimM.push(place(plan.chimney.x * ww, plan.chimney.z * dd, gy + h + plan.roofH * 0.62)); }
    if (plan.plant) { plantI[i] = plantM.length; plantM.push(place(plan.plant.x * ww, plan.plant.z * dd, gy + h + plan.roofH * 0.4)); }
  }

  const mat = makeMaterial();
  const sets = VARIANTS.map(() => [null, null, null, null]);
  const group = new THREE.Group(); group.name = 'houses';
  VARIANTS.forEach((name, v) => {
    if (!counts[v]) return;
    for (let lod = 1; lod <= 3; lod++) {
      const geo = buildHouseGeometry(name, lod), tris = geo.userData.tris;
      const aDims = new THREE.InstancedBufferAttribute(new Float32Array(counts[v] * 4), 4); aDims.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aDims', aDims);
      const mesh = new THREE.InstancedMesh(geo, mat, counts[v]);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(counts[v] * 3), 3); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'houses:' + name + ':' + lod;
      group.add(mesh);
      sets[v][lod] = { mesh, aDims, tris, n: 0 };
    }
  });
  // chimneys and plant rooms: one small instanced mesh each, shown at mid and near range
  const white = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const chGeo = new THREE.BoxGeometry(0.7, 1.7, 0.7).translate(0, 0.85, 0);
  const chimMesh = new THREE.InstancedMesh(chGeo, white, Math.max(1, chimM.length)); chimMesh.name = 'houses:chimneys';
  const capGeo = new THREE.BoxGeometry(1.0, 0.14, 1.0).translate(0, 1.77, 0);
  const capMesh = new THREE.InstancedMesh(capGeo, white, Math.max(1, chimM.length)); capMesh.name = 'houses:chimney-caps';
  const plantMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 1.9, 2.3).translate(0, 0.95, 0), new THREE.MeshStandardMaterial({ roughness: 0.8, color: 0xc9ced2 }), Math.max(1, plantM.length)); plantMesh.name = 'houses:plant';
  for (const m of [chimMesh, capMesh, plantMesh]) { m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  scene.add(group);

  const stats = { count: n, far: 0, mid: 0, near: 0, tris: 0, chimneys: 0, repacks: 0, variants: Object.fromEntries(VARIANTS.map((v, i) => [v, counts[i]])) };
  let dirty = true, lastPack = -1e9, firstCall = true, frame = 0, lx = 0, ly = 0, lz = 0;
  const tmp = new Float32Array(16);

  function repack() {
    for (const per of sets) for (const st of per) if (st) st.n = 0;
    let nc = 0, np = 0, far = 0, mid = 0, near = 0, tris = 0;
    for (let i = 0; i < n; i++) {
      const lod = LOD[i];
      if (!lod) continue;
      const st = sets[V[i]][lod], k = st.n++;
      const am = st.mesh.instanceMatrix.array, ac = st.mesh.instanceColor.array, ad = st.aDims.array;
      for (let j = 0; j < 16; j++) am[k * 16 + j] = M[i * 16 + j];
      ac[k * 3] = COL[i * 3]; ac[k * 3 + 1] = COL[i * 3 + 1]; ac[k * 3 + 2] = COL[i * 3 + 2];
      ad[k * 4] = DIM[i * 4]; ad[k * 4 + 1] = DIM[i * 4 + 1]; ad[k * 4 + 2] = DIM[i * 4 + 2]; ad[k * 4 + 3] = DIM[i * 4 + 3];
      tris += st.tris; if (lod === 1) far++; else if (lod === 2) mid++; else near++;
      if (lod >= 2) {
        if (chim[i] >= 0) { tmp.set(chimM[chim[i]]); chimMesh.instanceMatrix.array.set(tmp, nc * 16); capMesh.instanceMatrix.array.set(tmp, nc * 16); nc++; }
        if (plantI[i] >= 0) { tmp.set(plantM[plantI[i]]); plantMesh.instanceMatrix.array.set(tmp, np * 16); np++; }
      }
    }
    for (const per of sets) for (const st of per) {
      if (!st) continue;
      st.mesh.count = st.n;
      if (!st.n) continue;
      for (const a of [st.mesh.instanceMatrix, st.mesh.instanceColor, st.aDims]) { a.clearUpdateRanges(); a.addUpdateRange(0, st.n * a.itemSize); a.needsUpdate = true; }   // upload only what is in use
    }
    chimMesh.count = capMesh.count = nc; plantMesh.count = np;
    for (const m of [chimMesh, capMesh, plantMesh]) m.instanceMatrix.needsUpdate = true;
    stats.far = far; stats.mid = mid; stats.near = near; stats.tris = tris + nc * 24 + np * 12; stats.chimneys = nc; stats.repacks++;
  }

  return {
    group, stats, count: n,
    /** Each building is shown at the level of detail its size on screen calls for; `uPx` is the angle of one screen pixel (radians). */
    update(t, cam, uPx = 0.0008) {
      const cx = cam.x, cy = cam.y, cz = cam.z;
      // an eighth of the buildings are checked each frame (every building every 8 frames: a plane at 250 m/s moves 30 m in that time; a jump of more than 150 m checks them all,
      // far less than the distance at which a building changes level); the first call checks them all
      const jumped = Math.abs(cx - lx) + Math.abs(cy - ly) + Math.abs(cz - lz) > 150;       // a respawn, restart or aircraft change: check everything now
      lx = cx; ly = cy; lz = cz;
      const first = firstCall || jumped; firstCall = false;
      const step = first ? 1 : 8, start = first ? 0 : (frame++ & 7);
      for (let i = start; i < n; i += step) {
        const dx = P[i * 3] - cx, dy = P[i * 3 + 1] - cy, dz = P[i * 3 + 2] - cz;
        let d = Math.sqrt(dx * dx + dy * dy + dz * dz) - WW[i] * 0.5; if (d < 1) d = 1;
        const l = lodFor(WW[i] / (d * uPx), LOD[i]);
        if (l !== LOD[i]) { LOD[i] = l; dirty = true; }
      }
      if (dirty && t - lastPack >= 0.08) { repack(); dirty = false; lastPack = t; }
    },
    get dirty() { return dirty; },
    forceUpdate(cam, uPx) { lastPack = -1e9; firstCall = true; this.update(0, cam, uPx); },
  };
}
export { isFlat };
