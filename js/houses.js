// Bermuda's everyday buildings: 21,000 footprints from the map, each given one of 20 houses, shops and cottages modelled in Blender
// (tools/blender/houses.py) by its size, the street, the slope and the part of the island (js/houses-plan.js).
// Each model has four levels of detail, chosen by how big a screen pixel is on the house: real blinds, shutters, eyebrows and
// balusters close up; plain white roofs and coloured walls from far away. Walls and shutters get their own colours here.
import * as THREE from 'three';
import { NAMES, MODELS, planHouse, isBlock, zoneAt, floorLevel, lodFor, h01 } from './houses-plan.js';
import { modelGeometry, houseMaterial, instanced } from './house-models.js';
import { buildBlocks } from './blocks.js';

// [colour, how common]
const WALLS = {
  '': [[0xf4a9b4, 3], [0xf2bcc0, 3], [0xf7efe0, 3], [0xf8e6a6, 2], [0xf3cf86, 1.5], [0xf6c39c, 2], [0xef9f86, 1.5], [0xa9d2e4, 2], [0xc4dfe9, 1], [0xbfe0c4, 1.5], [0xd3e3b0, 1], [0xfaf8f2, 3], [0xe7cfe2, 0.7], [0xe5887f, 0.8]],
  george: [[0xec9185, 2], [0xdf7d6c, 1.3], [0xf4b877, 1.2], [0xeec15c, 2], [0xf3aab0, 2.5], [0xf6eeda, 3], [0xfaf8f2, 3], [0x8fc1d8, 1.5], [0xe8d29a, 1.5], [0xa8cfa8, 0.8]],
  hamilton: [[0xf7de7c, 2.5], [0xf39a8c, 2.5], [0x9fd0ea, 2.5], [0xf6b0bf, 2.5], [0xf8c890, 2], [0xb6e0c8, 1.5], [0xfaf3e2, 2], [0xd9c4e6, 0.8]],
};
const SHUTTERS = [[0x14532f, 4], [0x1d3f6e, 2], [0xf4f2ea, 0.6], [0x23262a, 1.5], [0x2f7f86, 1], [0x7a2f27, 0.7], [0x5aa39a, 0.8]];
const pickOf = (list, r) => { let t = 0; for (const c of list) t += c[1]; r *= t; for (const c of list) { r -= c[1]; if (r <= 0) return c[0]; } return list[0][0]; };

/** where the front of building i is: the side that meets a road soonest, or else the downhill side. Returns { front, room, road } */
export function frontOf(w, height, x, z, rot, ww, dd, zone) {
  const c = Math.cos(rot), s = Math.sin(rot), dirs = [[-s, c, dd], [-c, -s, ww], [s, -c, dd], [c, s, ww]];
  let front = 0, best = 1e9, room = 99;
  dirs.forEach(([dx, dz, len], k) => {
    let r = 99; for (let t = 2; t < 34; t += 2) if (w.roadAt(x + dx * (len / 2 + t), z + dz * (len / 2 + t)) > 60) { r = t; break; }
    const fall = height(x, z) - height(x + dx * (len / 2 + 6), z + dz * (len / 2 + 6));
    const score = (r < 99 ? r : 40) - Math.max(-3, Math.min(3, fall)) * 2 + (k % 2 && ww > dd * 1.25 ? (zone ? 5 : 12) : 0);
    if (score < best) { best = score; front = k; room = r; }
  });
  return { front, room };
}

export function buildHouses(scene, w, { height }) {
  const n = w.nBuildings, bd = w.buildings, col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const mat = [], cols = [], shut = [], at = [], size = [], kind = [], blocks = [], homes = [], counts = Object.fromEntries(NAMES.map((k) => [k, 0]));
  for (let i = 0; i < n; i++) {
    const x = bd[i * 7], z = bd[i * 7 + 1], h = bd[i * 7 + 5], type = bd[i * 7 + 6];
    let ww = bd[i * 7 + 2], dd = bd[i * 7 + 3], rot = bd[i * 7 + 4];
    if (dd > ww) { [ww, dd] = [dd, ww]; rot += Math.PI / 2; }
    const c = Math.cos(rot), s = Math.sin(rot), zone = zoneAt(x, z), P = (u, v) => height(x + u * c - v * s, z + u * s + v * c);
    const g = [P(0, 0), P(ww / 2, dd / 2), P(-ww / 2, dd / 2), P(ww / 2, -dd / 2), P(-ww / 2, -dd / 2)], drop = Math.max(...g) - Math.min(...g);
    const wall = new THREE.Color(type === 4 ? 0xdedcd6 : type === 2 ? 0xd9d6cc : pickOf(WALLS[zone], h01(i, 12)));
    if (isBlock(i, ww, dd, h, type, zone)) { blocks.push({ x, y: Math.max(Math.min(...g), 0.3), z, rot, w: ww, d: dd, h, color: wall, airport: type === 4 }); continue; }
    const f = frontOf(w, height, x, z, rot, ww, dd, zone), parts = planHouse(i, ww, dd, h, type, { zone, front: f.front, drop, room: f.room });
    const white = h01(i, 14) < (wall.r + wall.g + wall.b > 2.6 ? 0.03 : 0.14); col.set(white ? 0xf4f2ea : pickOf(SHUTTERS, h01(i, 13)));
    for (const p of parts) {
      const px = x + p.u * c - p.v * s, pz = z + p.u * s + p.v * c, r = rot + p.turn * Math.PI / 2, cc = Math.cos(r), ss = Math.sin(r);
      const Q = (a, b) => height(px + a * cc - b * ss, pz + a * ss + b * cc), hw = p.w / 2, hd = p.d / 2, e = [Q(0, 0), Q(hw, hd), Q(-hw, hd), Q(hw, -hd), Q(-hw, -hd), Q(hw, 0), Q(-hw, 0), Q(0, -hd)], fr = Q(0, hd + 0.5);
      const y = floorLevel(Math.min(...e, fr), Math.max(...e), e.reduce((a, b) => a + b, 0) / e.length, fr, MODELS[p.model].storeys);
      m4.compose(pos.set(px, y, pz), q.setFromAxisAngle(up, -r), scl.set(p.sx, p.sy, p.sz));
      for (let j = 0; j < 16; j++) mat.push(m4.elements[j]);
      cols.push(wall.r, wall.g, wall.b); shut.push(col.r, col.g, col.b, Math.ceil(Math.max(0.6, y - Math.min(...e, fr) + 0.6) * 10) + 0.01 + 0.98 * h01(i, 15));
      at.push(px, y + 2, pz); size.push(Math.max(p.w, p.d)); kind.push(NAMES.indexOf(p.model)); counts[p.model]++;
    }
    if (type === 0 && zone !== 'hamilton' && ww * dd >= 60 && ww < 34) homes.push({ i, x, z, rot, ww, dd, front: f.front, room: f.room, zone });
  }
  const N = kind.length, M = new Float32Array(mat), C = new Float32Array(cols), S = new Float32Array(shut), A = new Float32Array(at), LOD = new Uint8Array(N);
  const group = new THREE.Group(); group.name = 'houses';
  const uMpp = { value: 0.0008 }, material = houseMaterial(uMpp);
  const sets = NAMES.map((name) => [0, 1, 2, 3].map((l) => { const st = instanced(modelGeometry(name, l), material, counts[name], 'houses:' + name + ':' + l); group.add(st.mesh); return st; }));
  const flat = buildBlocks(group, blocks);
  scene.add(group);
  const stats = { count: n, parts: N, blocks: blocks.length, homes: homes.length, far: 0, mid: 0, near: 0, close: 0, tris: 0, repacks: 0, variants: counts };
  let dirty = true, lastPack = -1e9, first = true, frame = 0, lx = 0, ly = 0, lz = 0;

  function repack() {
    for (const per of sets) for (const st of per) st.n = 0;
    const c = [0, 0, 0, 0, 0]; let tris = 0;
    for (let i = 0; i < N; i++) if (LOD[i]) { const st = sets[kind[i]][4 - LOD[i]]; st.push(M, i, C, S); c[LOD[i]]++; tris += st.tris; }
    for (const per of sets) for (const st of per) st.done();
    [, stats.far, stats.mid, stats.near, stats.close] = c; stats.tris = tris; stats.repacks++;
  }
  return {
    group, stats, count: n, homes, uMpp,
    /** uPx is the angle of one screen pixel (radians). An eighth of the houses are checked each frame; all of them after a jump. */
    update(t, cam, uPx = 0.0008) {
      const cx = cam.x, cy = cam.y, cz = cam.z, all = first || Math.abs(cx - lx) + Math.abs(cy - ly) + Math.abs(cz - lz) > 150;
      lx = cx; ly = cy; lz = cz; first = false; uMpp.value = uPx;
      for (let i = all ? 0 : frame++ & 7; i < N; i += all ? 1 : 8) {
        const dx = A[i * 3] - cx, dy = A[i * 3 + 1] - cy, dz = A[i * 3 + 2] - cz, d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz) - size[i] * 0.5), l = lodFor(d * uPx, size[i], LOD[i]);
        if (l !== LOD[i]) { LOD[i] = l; dirty = true; }
      }
      if (all) flat.update(cam); else if ((frame & 31) === 0) flat.update(cam);
      if (dirty && (all || t - lastPack >= 0.08)) { repack(); dirty = false; lastPack = t; }
    },
    get dirty() { return dirty; },
    forceUpdate(cam, uPx) { first = true; this.update(0, cam, uPx); },
  };
}
