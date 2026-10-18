// Real navigation marks for Bermuda's waters (data/navaids.json, baked by tools/real/bake_nav.py from the Bermuda
// Government / Marine & Ports layers): buoys, channel stakes, beacons, towers and mooring buoys, with their real colours,
// topmarks and light characteristics (flash groups and periods). Static marks are merged into ONE mesh; the lamps are a
// small instanced mesh that blinks on its real pattern; the ~6,000 surveyed moorings are one instanced mesh.
//
// Marks are drawn larger than life (about 1.6x) so that a buoy still reads from a few hundred metres up, and each lamp
// grows with distance so a flashing light can be picked out from several kilometres away.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLS } from './world.js';

const HEX = { R: 0xc8302b, G: 0x1f9a4d, W: 0xf4f2ea, Y: 0xf2c230, K: 0x23262b, O: 0xf08a24 };
const S = 1.6;                       // exaggeration of buoy / beacon bodies

/** Is a lamp with characteristic l = [colour, group, period s, kind] lit at time t (s)? kind 0 flash, 1 iso, 2 occulting, 3 quick, 4 revolving. */
export function lampOn(l, t, phase = 0) {
  const per = l[2], n = l[1], kind = l[3];
  const u = (((t + phase) % per) + per) % per;
  switch (kind) {
    case 1: return u < per / 2;
    case 2: return u > per * 0.2;
    case 3: return (u % 0.6) < 0.3;
    case 4: return u < 0.7;
    default: {                       // group of n flashes of 0.4 s, 0.8 s apart
      for (let i = 0; i < n; i++) { const s = i * 1.2; if (u >= s && u < s + 0.4) return true; }
      return false;
    }
  }
}

function part(geo, color, x = 0, y = 0, z = 0) {
  const g = geo.index ? geo : geo;
  g.translate(x, y, z);
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
/** A vertical column made of equal bands that alternate between the mark's colours (single colour: one band). */
function banded(parts, cols, r0, r1, y0, h, bands) {
  const nb = cols.length > 1 ? bands : 1;
  for (let i = 0; i < nb; i++) {
    const t0 = i / nb, t1 = (i + 1) / nb;
    parts.push(part(new THREE.CylinderGeometry(r0 + (r1 - r0) * t1, r0 + (r1 - r0) * t0, h / nb * 1.002, 10, 1), HEX[cols[i % cols.length]] ?? HEX.W, 0, y0 + h * (t0 + t1) / 2, 0));
  }
}

/** Builds one mark: pushes geometry parts, returns the lamp height (or 0 for no lamp spot). */
function buildMark(a, y0, parts) {
  const cols = a.c && a.c.length ? a.c : ['W'];
  let top = 0;
  if (a.k === 'can' || a.k === 'cone') {
    const r = 0.85 * S, h = 1.9 * S;
    if (a.k === 'cone') parts.push(part(new THREE.ConeGeometry(r, h, 12, 1), HEX[cols[0]], 0, y0 + h / 2 - 0.4, 0));
    else parts.push(part(new THREE.CylinderGeometry(r, r, h, 12, 1), HEX[cols[0]], 0, y0 + h / 2 - 0.4, 0));
    parts.push(part(new THREE.CylinderGeometry(0.07 * S, 0.07 * S, 1.6 * S, 5, 1), HEX.K, 0, y0 + h - 0.4 + 0.8 * S, 0));
    top = y0 + h - 0.4 + 1.6 * S;
  } else if (a.k === 'pillar') {
    const r = 0.6 * S, h = 3.0 * S;
    banded(parts, cols, r, r * 0.8, y0 - 0.4, h, 3);
    parts.push(part(new THREE.CylinderGeometry(0.06 * S, 0.06 * S, 1.4 * S, 5, 1), HEX.K, 0, y0 - 0.4 + h + 0.7 * S, 0));
    top = y0 - 0.4 + h + 1.4 * S;
    topmark(parts, a, top, S);
    if (a.card) top += 1.3 * S;
  } else if (a.k === 'mooring') {
    parts.push(part(new THREE.SphereGeometry(0.55 * S, 8, 6), HEX[cols[0]] ?? HEX.W, 0, y0 + 0.1, 0));
  } else if (a.k === 'tower') {
    const h = a.h || 14, r1 = 1.7, r0 = 2.1;
    banded(parts, cols.length > 1 ? cols : [cols[0], 'W'], r0, r1, y0, h, 6);
    parts.push(part(new THREE.CylinderGeometry(1.9, 1.9, 0.4, 12, 1), HEX.K, 0, y0 + h + 0.2, 0));
    parts.push(part(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 10, 1), 0xdfe8ee, 0, y0 + h + 1.1, 0));
    top = y0 + h + 1.8;
    topmark(parts, a, top + 0.4, 1.4);
    if (a.card) top += 1.8;
  } else {                            // beacon / stake: a slim pole, banded where the survey records colours
    const h = a.k === 'stake' ? 4.2 : 3.2, r = 0.2 * S;
    banded(parts, cols.length > 1 ? cols : [cols[0] === 'K' ? 'K' : cols[0]], r, r, y0 - 0.2, h, 4);
    top = y0 - 0.2 + h;
    topmark(parts, a, top, S);
  }
  return top;
}
function topmark(parts, a, y, s) {
  const col = HEX.K;
  if (a.card === 'E') { parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8), col, 0, y + 0.35 * s, 0)); parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8).rotateX(Math.PI), col, 0, y + 1.05 * s, 0)); }
  else if (a.card === 'W') { parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8).rotateX(Math.PI), col, 0, y + 0.35 * s, 0)); parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8), col, 0, y + 1.05 * s, 0)); }
  else if (a.card === 'S') { parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8).rotateX(Math.PI), col, 0, y + 0.35 * s, 0)); parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8).rotateX(Math.PI), col, 0, y + 1.05 * s, 0)); }
  else if (a.card === 'N') { parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8), col, 0, y + 0.35 * s, 0)); parts.push(part(new THREE.ConeGeometry(0.45 * s, 0.7 * s, 8), col, 0, y + 1.05 * s, 0)); }
  else if (a.top === 'arrow' || a.top === 'cone') parts.push(part(new THREE.ConeGeometry(0.4 * s, 0.9 * s, 6), HEX[(a.c && a.c[0]) || 'R'] ?? HEX.R, 0, y + 0.45 * s, 0));
  else if (a.top === 'square') parts.push(part(new THREE.BoxGeometry(0.7 * s, 0.7 * s, 0.7 * s), col, 0, y + 0.35 * s, 0));
  else if (a.top === 'cross') {
    parts.push(part(new THREE.BoxGeometry(0.9 * s, 0.14 * s, 0.14 * s), HEX.Y, 0, y + 0.45 * s, 0));
    parts.push(part(new THREE.BoxGeometry(0.14 * s, 0.9 * s, 0.14 * s), HEX.Y, 0, y + 0.45 * s, 0));
  }
}

export function buildSeamarks(scene, world, opts = {}) {
  const nav = world.nav;
  if (!nav) return { update() {}, count: 0, lamps: 0 };
  const parts = [], lamps = [];
  for (const a of nav.aids) {
    const land = world.classAt(a.x, a.z) !== CLS.SEA;
    const base = land ? Math.max(world.height(a.x, a.z), 0) : (a.k === 'tower' || a.k === 'beacon' || a.k === 'stake' ? -1.5 : 0);
    const first = parts.length;
    const top = buildMark(a, 0, parts);
    for (let i = first; i < parts.length; i++) parts[i].translate(a.x, base, a.z);
    if (a.l) lamps.push({ x: a.x, y: base + (top || 3) + 0.35, z: a.z, l: a.l, phase: ((a.x * 7.31 + a.z * 3.17) % 9 + 9) % 9, col: new THREE.Color(HEX[a.l[0]] ?? HEX.W) });
  }
  const geo = mergeGeometries(parts, false);
  const body = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  body.frustumCulled = true; body.renderOrder = 1;
  scene.add(body);

  // lamps: always-lit spheres whose colour blinks on the real characteristic, growing with distance so they carry
  const lampGeo = new THREE.SphereGeometry(0.6, 8, 6);
  const lampMesh = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), Math.max(1, lamps.length));
  lampMesh.frustumCulled = false; lampMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  lampMesh.count = lamps.length;
  lampMesh.setColorAt(0, new THREE.Color(0));
  scene.add(lampMesh);
  const m4 = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();

  // moorings: one instanced low-poly buoy each (white; orange is the odd club mooring)
  let moor = null;
  const mo = nav.moorings;
  if (mo && mo.length) {
    const n = mo.length / 2;
    moor = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.75, 0), new THREE.MeshLambertMaterial({ color: 0xf6f4ee }), n);
    for (let i = 0; i < n; i++) { m4.compose(pos.set(mo[i * 2], 0.1, mo[i * 2 + 1]), q.identity(), scl.set(1.2, 0.9, 1.2)); moor.setMatrixAt(i, m4); }
    moor.computeBoundingSphere(); moor.frustumCulled = true;
    scene.add(moor);
  }

  return {
    body, lampMesh, moor, count: nav.aids.length, lamps: lamps.length,
    update(t, camPos) {
      for (let i = 0; i < lamps.length; i++) {
        const L = lamps[i];
        const dist = Math.hypot(L.x - camPos.x, L.z - camPos.z, L.y - camPos.y);
        const on = lampOn(L.l, t, L.phase);
        const s = Math.min(14, Math.max(1, dist / 700)) * (on ? 1.5 : 0.5);
        m4.compose(pos.set(L.x, L.y, L.z), q.identity(), scl.setScalar(s));
        lampMesh.setMatrixAt(i, m4);
        lampMesh.setColorAt(i, on ? c.copy(L.col) : c.setRGB(0.18, 0.2, 0.22));
      }
      lampMesh.instanceMatrix.needsUpdate = true;
      if (lampMesh.instanceColor) lampMesh.instanceColor.needsUpdate = true;
    },
  };
}
