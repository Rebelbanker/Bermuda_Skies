// Bermuda's own trees: the Bermuda palmetto (Sabal bermudana) and the Bermuda cedar (Juniperus bermudiana).
// js/scenery.js decides where they stand; this file has their shapes and draws them.
//  * palmetto: stout grey trunk, round crown of stiff, pleated fan leaves on long stalks (not a coconut's feathers)
//  * cedar: dark blue-green; narrow and conical when young, a broad, uneven, layered crown when old
// Each shape has a detailed model and a light one for the distance; instances are grouped in 500 m cells.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height } from './terrain.js';

const CELL = 500, NEAR = 350;            // m: cell size; cells closer than NEAR use the detailed model

function hash(a, b, s) {
  let h = Math.imul(Math.round(a * 8), 374761393) ^ Math.imul(Math.round(b * 8), 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- shapes (metres, foot of the trunk at 0)
/** non-indexed, position + colour only, so that any parts can be merged; normals are added at the end */
function part(g, hex, shade = 0) {
  const p = g.index ? g.toNonIndexed() : g, n = p.attributes.position.count, c = new THREE.Color(hex), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = 1 + shade * (hash(Math.floor(i / 3), n, 3) - 0.5);
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  for (const name of Object.keys(p.attributes)) if (name !== 'position') p.deleteAttribute(name);
  p.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return p;
}
function finish(parts) { const g = mergeGeometries(parts, false); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }

/** a trunk or limb from a to b */
function limb(a, b, r0, r1, sides, hex) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true); g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate(A.x, A.y, A.z);
  return part(g, hex);
}

const LEAF = 0x4a7a3c, LEAF_OLD = 0x7f8445, TRUNK = 0x8f8d86, BOOTS = 0x7d705a;
/** one fan leaf: a stalk, then a pleated half-round blade, folded along the middle and drooping at the tip */
function fanLeaf(yaw, rise, stalk, blade, tips, y0, hex) {
  const v = [], tri = (...p) => p.forEach((q) => v.push(...q));
  const at = (s, side, up) => [side, y0 + s * Math.sin(rise) + up * Math.cos(rise), s * Math.cos(rise) - up * Math.sin(rise)];
  tri(at(0, -0.045, 0), at(0, 0.045, 0), at(stalk, 0, 0));
  const hub = at(stalk * 0.92, 0, 0), span = 2.25;                  // radians either side of the stalk's line
  const rim = (a, r, pleat) => { const f = Math.cos(a) * r, s = Math.sin(a) * r; return at(stalk + f, s, pleat - 0.28 * Math.abs(s) - 0.20 * Math.max(f, 0) ** 2); };
  for (let i = 0; i < tips; i++) {
    const a0 = -span + (2 * span * i) / tips, a1 = -span + (2 * span * (i + 1)) / tips, m = (a0 + a1) / 2, r = blade * (0.72 + 0.28 * Math.cos(m));
    if (tips < 4) { tri(hub, rim(a0, r, 0), rim(a1, r, 0)); continue; }
    tri(hub, rim(a0, r * 0.72, -0.05), rim(m, r, 0.05)); tri(hub, rim(m, r, 0.05), rim(a1, r * 0.72, -0.05));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  g.rotateY(yaw);
  return part(g, hex, 0.22);
}
function palmettoGeometry(far) {
  const H = 4, parts = [limb([0, -0.3, 0], [0, H, 0], 0.21, 0.17, far ? 3 : 7, TRUNK)];
  if (!far) parts.push(limb([0, H - 0.8, 0], [0, H + 0.15, 0], 0.18, 0.27, 7, BOOTS));      // old leaf bases under the crown
  // rings of leaves from the drooping old ones to the upright new ones
  const rings = far ? [[5, -0.35, 1], [5, 0.6, 1]] : [[6, -0.7, 0.95], [6, -0.2, 1.05], [6, 0.25, 1.05], [5, 0.7, 1.0], [3, 1.2, 0.9]];
  rings.forEach(([n, rise, size], k) => {
    for (let i = 0; i < n; i++) {
      const j = hash(i, k, 11) - 0.5;
      parts.push(fanLeaf((i + k * 0.5 + j * 0.35) / n * Math.PI * 2, rise + j * 0.22, 1.05 * size, (far ? 1.05 : 0.95) * size, far ? 2 : 8, H, !far && k === 0 && i % 3 === 0 ? LEAF_OLD : LEAF));
    }
  });
  return finish(parts);
}

const CEDAR = 0x3f7159, CEDAR_LIGHT = 0x4d8262, BARK = 0x8a7565;
/** move the corners of a shape about (shared corners move together, so it stays closed) */
function rough(g, amt, seed) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amt * (hash(x * 9 + y * 5, z * 9 - y * 3, seed) - 0.5);
    p.setXYZ(i, x * k, y * (1 + amt * 0.5 * (hash(z * 7, x * 7 + y, seed + 1) - 0.5)), z * k);
  }
  return g;
}
function clump(x, y, z, r, h, seed, hex, far) {
  const g = rough(far ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0), 0.45, seed);
  g.rotateY(seed); g.scale(r, h, r); g.translate(x, y, z);
  return part(g, hex, 0.18);
}
/** young cedar: a narrow, slightly ragged cone, about 8 m */
function youngCedar(far) {
  const parts = [limb([0, -0.3, 0], [0, 1.6, 0], 0.22, 0.17, far ? 3 : 6, BARK)];
  const tiers = far ? [[1.0, 8.0, 1.75]] : [[0.7, 4.6, 1.75], [1.9, 6.1, 1.65], [3.3, 7.2, 1.35], [4.8, 8.2, 0.95]];
  tiers.forEach(([y0, y1, r], k) => {
    const g = rough(new THREE.ConeGeometry(r, y1 - y0, far ? 6 : 8), far ? 0.3 : 0.5, 20 + k);
    g.rotateY(k * 1.3); g.translate((hash(k, 1, 5) - 0.5) * 0.3, (y0 + y1) / 2, (hash(k, 2, 5) - 0.5) * 0.3);
    parts.push(part(g, k % 2 ? CEDAR_LIGHT : CEDAR, 0.18));
  });
  return finish(parts);
}
/** old cedar: a leaning trunk that forks low, under uneven, flattened layers of foliage, about 9 m */
function oldCedar(far) {
  const C = [[-1.8, 4.3, 0.5, 2.1, 1.35], [1.9, 5.0, -0.7, 2.3, 1.4], [0.2, 4.7, 1.8, 2.0, 1.25], [-0.6, 6.4, -0.8, 2.3, 1.5], [0.8, 7.6, 0.3, 1.7, 1.3]];
  const parts = [limb([0, -0.3, 0], [0.25, 2.6, 0.1], 0.38, 0.27, far ? 3 : 6, BARK)];
  if (far) {
    parts.push(clump(0, 5.0, 0.2, 3.7, 1.7, 31, CEDAR, true), clump(0.2, 7.0, -0.2, 2.4, 1.8, 34, CEDAR_LIGHT, true));
  } else {
    C.forEach(([x, y, z, r, h], k) => {
      parts.push(limb([0.25, 2.5, 0.1], [x * 0.8, y - 0.2, z * 0.8], 0.17, 0.07, 4, BARK));
      parts.push(clump(x, y, z, r, h, 31 + k, k % 2 ? CEDAR_LIGHT : CEDAR, false));
    });
  }
  return finish(parts);
}

// ---------------------------------------------------------------- instances
/** @param {number[][]} palmettos, cedars  lists of [x, z]
 *  @param {() => number} range  how far away the trees are drawn (m) */
export function buildNatives(scene, palmettos, cedars, range) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide });
  const kinds = [
    { name: 'palmetto', spots: palmettos, mat: leafMat, geo: [palmettoGeometry(false), palmettoGeometry(true)], s0: 0.72, s1: 1.2, lean: 0.10 },
    { name: 'youngCedar', spots: cedars.filter(([x, z]) => hash(x, z, 1) < 0.4), mat, geo: [youngCedar(false), youngCedar(true)], s0: 0.6, s1: 1.15, lean: 0.06 },
    { name: 'oldCedar', spots: cedars.filter(([x, z]) => hash(x, z, 1) >= 0.4), mat, geo: [oldCedar(false), oldCedar(true)], s0: 0.75, s1: 1.25, lean: 0.12 },
  ];
  const cells = [], dm = new THREE.Object3D(), col = new THREE.Color();
  for (const k of kinds) {
    const by = new Map();
    for (const s of k.spots) {
      const id = Math.floor(s[0] / CELL) + ',' + Math.floor(s[1] / CELL);
      if (by.has(id)) by.get(id).push(s); else by.set(id, [s]);
    }
    for (const [id, list] of by) {
      const near = new THREE.InstancedMesh(k.geo[0], k.mat, list.length), far = new THREE.InstancedMesh(k.geo[1], k.mat, list.length);
      list.forEach(([x, z], i) => {
        const s = k.s0 + (k.s1 - k.s0) * hash(x, z, 2);
        dm.position.set(x, Math.max(height(x, z), 0.4), z);
        dm.rotation.set((hash(x, z, 3) - 0.5) * k.lean, hash(x, z, 4) * 6.283, (hash(x, z, 5) - 0.5) * k.lean);
        dm.scale.set(s, s * (0.85 + 0.35 * hash(x, z, 6)), s);
        dm.updateMatrix(); near.setMatrixAt(i, dm.matrix);
        const l = 0.84 + 0.32 * hash(x, z, 7), warm = (hash(x, z, 8) - 0.5) * 0.12;
        near.setColorAt(i, col.setRGB(l * (1 + warm), l, l * (1 - warm)));
      });
      far.instanceMatrix = near.instanceMatrix; far.instanceColor = near.instanceColor;       // one copy of the data for both
      near.computeBoundingSphere(); far.boundingSphere = near.boundingSphere.clone();
      near.name = k.name; far.name = k.name + 'Far'; near.visible = far.visible = false;
      scene.add(near, far);
      const [cx, cz] = id.split(',').map(Number);
      cells.push({ near, far, x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL });
    }
  }
  return {
    palmettos: palmettos.length, cedars: cedars.length, kinds,
    update(cam) {
      const r = range();
      for (const c of cells) {
        const d = Math.hypot(Math.max(Math.abs(c.x - cam.x) - CELL / 2, 0), cam.y, Math.max(Math.abs(c.z - cam.z) - CELL / 2, 0));
        c.near.visible = d < NEAR; c.far.visible = d >= NEAR && d < r;
      }
    },
  };
}
