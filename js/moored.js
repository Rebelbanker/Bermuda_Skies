// Boats on the moorings. The ~6,000 surveyed mooring buoys (seamarks.js) used to float on their own; here about
// half of them get a boat (js/moored-plan.js has the rules, calibrated on aerial photos): small white power boats
// (centre consoles with a T-top, cabin cruisers with a flybridge) and a few sailboats with their sails furled, each
// lying astern of its buoy with the bow on the pennant, swinging a few degrees and bobbing a little.
//
// Cost: about 2,700 boats in 2 km chunks. Within ~1.2 km of a chunk: the full model (~140 triangles, one instanced mesh per
// kind); out to RANGE: a ~30-triangle stand-in (one mesh per chunk); beyond that nothing (a 7 m boat is about a pixel at 6 km).
// Distance is 3-D, so from altitude nothing is drawn. Chunks are frustum-culled.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLS } from './world.js';
import { boatAtMooring, KINDS } from './moored-plan.js';

const CHUNK = 2000, RANGE = 6000;

// ---------------------------------------------------------------- models (unit length, bow +z, waterline y = 0)
const WHITE = [0.96, 0.97, 0.98], DECK = [0.82, 0.84, 0.86], GREY = [0.35, 0.37, 0.4], DARK = [0.1, 0.12, 0.16], GLASS = [0.16, 0.24, 0.32];

/** Hull plan outline (half-beam by station), mirrored, extruded to `h` with a rising sheer towards the bow. */
function hullShape(scale = 1) {
  const st = [[-0.5, 0.115], [-0.3, 0.147], [0.08, 0.145], [0.36, 0.08], [0.5, 0]];
  const s = new THREE.Shape();
  s.moveTo(-st[0][1] * scale, -st[0][0]);                // shape y = -station, so after rotateX the bow ends up at +z
  for (let i = 1; i < st.length; i++) s.lineTo(-st[i][1] * scale, -st[i][0]);
  for (let i = st.length - 1; i >= 0; i--) s.lineTo(st[i][1] * scale, -st[i][0]);
  s.closePath();
  return s;
}
function hullBody(h, y0, scale = 1, sheer = 0.035) {
  const g = new THREE.ExtrudeGeometry(hullShape(scale), { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);                    // extrusion -> up, shape y -> -z
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    if (p.getY(i) > h * 0.5) p.setY(i, p.getY(i) + sheer * Math.pow((z + 0.5), 2));   // bow rides higher than the stern
  }
  g.translate(0, y0, 0);
  return g;
}
function box(w, h, d, x, y, z, rgb, stripe = 0) { return part(new THREE.BoxGeometry(w, h, d).translate(x, y, z), rgb, stripe); }
function part(g, rgb, stripe = 0) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, col = new Float32Array(n * 3), st = new Float32Array(n);
  for (let i = 0; i < n; i++) { col[i * 3] = rgb[0]; col[i * 3 + 1] = rgb[1]; col[i * 3 + 2] = rgb[2]; st[i] = stripe; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aStripe', new THREE.BufferAttribute(st, 1));
  g.computeVertexNormals();
  return g;
}
function baseHull() {
  return [
    part(hullBody(0.12, -0.03), WHITE),                                         // topsides
    part(hullBody(0.02, 0.055, 1.012), [1, 1, 1], 1),                           // coloured sheer stripe (instance colour)
  ];
}
function consoleBoat() {
  return mergeGeometries([
    ...baseHull(),
    box(0.075, 0.11, 0.07, 0, 0.19, 0.0, WHITE),                                // console
    box(0.07, 0.04, 0.012, 0, 0.215, 0.036, GLASS),                             // windscreen
    box(0.17, 0.012, 0.15, 0, 0.375, -0.02, WHITE),                             // T-top
    box(0.012, 0.17, 0.012, -0.07, 0.29, 0.045, GREY), box(0.012, 0.17, 0.012, 0.07, 0.29, 0.045, GREY),
    box(0.06, 0.12, 0.06, 0, 0.12, -0.5, DARK),                                 // outboard
  ], false);
}
function cruiser() {
  return mergeGeometries([
    ...baseHull(),
    box(0.2, 0.1, 0.34, 0, 0.17, -0.07, WHITE),                                 // cabin
    box(0.205, 0.035, 0.28, 0, 0.18, -0.06, GLASS),                             // windows
    box(0.14, 0.075, 0.14, 0, 0.268, -0.12, WHITE),                             // flybridge
    box(0.145, 0.025, 0.145, 0, 0.275, -0.12, GLASS),
    box(0.012, 0.12, 0.012, 0, 0.375, -0.12, GREY),                             // mast
    box(0.08, 0.05, 0.03, 0, 0.1, -0.5, DARK),                                  // outboards
  ], false);
}
function sailboat() {
  return mergeGeometries([
    part(hullBody(0.1, -0.05, 0.85, 0.03), WHITE),
    part(hullBody(0.016, 0.03, 0.862, 0.03), [1, 1, 1], 1),
    box(0.11, 0.05, 0.26, 0, 0.14, -0.06, WHITE),                               // coachroof
    box(0.012, 1.1, 0.012, 0, 0.62, 0.08, GREY),                                // mast
    box(0.014, 0.014, 0.34, 0, 0.22, -0.1, GREY),                               // boom
  ], false);
}
const MODELS = { console: consoleBoat, cruiser, sail: sailboat };
/** Distant boats (more than ~1 km): a plain hull and one block, about 30 triangles. */
function farBoat() {
  const st = [[-0.5, 0.12], [0.0, 0.15], [0.5, 0]];
  const sh = new THREE.Shape(); sh.moveTo(-st[0][1], -st[0][0]); for (let i = 1; i < st.length; i++) sh.lineTo(-st[i][1], -st[i][0]); for (let i = st.length - 1; i >= 0; i--) sh.lineTo(st[i][1], -st[i][0]); sh.closePath();
  const hull = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 1 }); hull.rotateX(-Math.PI / 2); hull.translate(0, -0.03, 0);
  return mergeGeometries([part(hull, WHITE), box(0.14, 0.12, 0.3, 0, 0.18, -0.1, WHITE)], false);
}
const NEAR = 1200;

export function buildMoored(scene, world) {
  const mo = world.nav && world.nav.moorings;
  if (!mo || !mo.length) return { update() {}, count: 0, group: null };
  const isSea = (x, z) => world.classAt(x, z) === CLS.SEA;
  const chunks = new Map();
  let count = 0;
  for (let i = 0; i < mo.length / 2; i++) {
    const b = boatAtMooring(mo[i * 2], mo[i * 2 + 1], isSea);
    if (!b) continue;
    const key = Math.floor(b.x / CHUNK) + ',' + Math.floor(b.z / CHUNK);
    let c = chunks.get(key); if (!c) chunks.set(key, c = []);
    c.push(b); count++;
  }

  const gradient = new THREE.DataTexture(new Uint8Array([150, 215, 255]), 3, 1, THREE.RedFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter; gradient.needsUpdate = true;
  const uTime = { value: 0 };
  // vertex colour for the fixed parts, per-instance aTrim for the sheer stripe (aStripe = 1); heave and a few degrees of yaw
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient, vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute float aStripe; attribute vec3 aTrim;')
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = mix( vColor.rgb, aTrim, aStripe );`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 iO = vec3(instanceMatrix[3]);
        float ph = iO.x * 0.37 + iO.z * 0.21;
        float yaw = 0.05 * sin(uTime * 0.23 + ph);
        transformed.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * transformed.xz;
        transformed.y += 0.005 * sin(uTime * 1.2 + ph * 2.0);`);
  };
  const geos = {}; for (const k of KINDS) geos[k] = MODELS[k]();
  const farGeo = farBoat();

  const group = new THREE.Group(); group.name = 'moored';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const list = [];
  for (const [, boats] of chunks) {
    const meshes = [];
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const k of KINDS) {
      const of = boats.filter((b) => b.kind === k);
      if (!of.length) continue;
      const mesh = new THREE.InstancedMesh(geos[k], mat, of.length);
      const trim = new THREE.InstancedBufferAttribute(new Float32Array(of.length * 3), 3); mesh.geometry = geos[k].clone(); mesh.geometry.setAttribute('aTrim', trim);
      of.forEach((b, i) => {
        q.setFromAxisAngle(up, b.heading); pos.set(b.x, 0.02, b.z); scl.set(b.len, b.len, b.len);
        m4.compose(pos, q, scl); mesh.setMatrixAt(i, m4); col.set(b.trim); trim.setXYZ(i, col.r, col.g, col.b);
        x0 = Math.min(x0, b.x); x1 = Math.max(x1, b.x); z0 = Math.min(z0, b.z); z1 = Math.max(z1, b.z);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); mesh.frustumCulled = true; mesh.name = 'moored:' + k;
      group.add(mesh); meshes.push(mesh);
    }
    const far = new THREE.InstancedMesh(farGeo.clone(), mat, boats.length);
    const farTrim = new THREE.InstancedBufferAttribute(new Float32Array(boats.length * 3).fill(1), 3); far.geometry.setAttribute('aTrim', farTrim);
    boats.forEach((b, i) => { q.setFromAxisAngle(up, b.heading); pos.set(b.x, 0.02, b.z); scl.set(b.len, b.len, b.len); m4.compose(pos, q, scl); far.setMatrixAt(i, m4); });
    far.instanceMatrix.needsUpdate = true; far.computeBoundingSphere(); far.frustumCulled = true; far.name = 'moored:far'; group.add(far);
    list.push({ meshes, far, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2 + 20 });
  }
  scene.add(group);

  const api = {
    group, count, chunks: list.length, shown: 0,
    update(t, camPos) {
      uTime.value = t;
      let shown = 0;
      for (const c of list) {
        const d = Math.hypot(c.cx - camPos.x, camPos.y, c.cz - camPos.z) - c.r;       // 3-D distance, so nothing is drawn from altitude
        const near = d < NEAR, far = !near && d < RANGE;                                // size on screen: a 7 m boat is about a pixel at 6 km
        for (const m of c.meshes) m.visible = near;
        c.far.visible = far;
        if (near || far) shown++;
      }
      api.shown = shown;
    },
  };
  return api;
}
