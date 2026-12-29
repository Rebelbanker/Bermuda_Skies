// Flat-roofed blocks: the airport, warehouses, towers and some of Hamilton's big offices. One box, stretched to each footprint, with a
// parapet; windows, plinth and cornice are painted in the fragment shader and dissolve into the wall colour as they shrink.
// Every other building is a Blender model (js/houses.js).
import * as THREE from 'three';

const SKIRT = 1.2;                 // walls reach this far below the ground height so slopes never show a gap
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

/** 1 far, 2 mid and near. Unit footprint (x, z in -0.5..0.5), unit height (walls 0..1, roof 0..1). */
export function blockGeometry(lod) {
  const s = new Soup();
  wallFace(s, 'pz', 0.5, -0.5, 0.5); wallFace(s, 'nz', -0.5, -0.5, 0.5); wallFace(s, 'px', 0.5, -0.5, 0.5); wallFace(s, 'nx', -0.5, -0.5, 0.5);
  flatRoof(s, lod);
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
        ym = max(ym, -instanceMatrix[3].y);                   // stop at the waterline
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

/** list: [{ x, y, z, rot, w, d, h, color (THREE.Color), airport }]; they never move, and there are few, so two instanced meshes do. */
export function buildBlocks(group, list) {
  if (!list.length) return { update() {}, tris: 0 };
  const mat = makeMaterial(), dm = new THREE.Object3D(), sets = [1, 2].map((lod) => {
    const geo = blockGeometry(lod), dims = new Float32Array(list.length * 4), mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((b, i) => {
      dm.position.set(b.x, b.y, b.z); dm.rotation.set(0, -b.rot, 0); dm.scale.set(b.w, 1, b.d); dm.updateMatrix();
      mesh.setMatrixAt(i, dm.matrix); mesh.setColorAt(i, b.color); dims.set([b.h, 1, 1, b.airport ? 1 : 0], i * 4);
    });
    geo.setAttribute('aDims', new THREE.InstancedBufferAttribute(dims, 4));
    mesh.frustumCulled = false; mesh.name = 'houses:block:' + lod; mesh.visible = lod === 1; group.add(mesh);
    return mesh;
  });
  return {
    count: list.length,
    /** the parapet is a few hundred triangles in all: shown for every block as soon as the camera is within reach of one */
    update(cam) { let near = false; for (const b of list) if (Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z) < 1500) { near = true; break; } sets[1].visible = near; sets[0].visible = !near; },
  };
}
