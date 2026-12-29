// Draws the garden walls, hedges, gates, moongates and water tanks (js/gardens-plan.js) around the camera.
import * as THREE from 'three';
import { KINDS, planGardens } from './gardens-plan.js';
import { modelGeometry, houseMaterial, instanced } from './house-models.js';
import { h01 } from './houses-plan.js';

const CELL = 150, FLOWERS = [0xf0396b, 0xff7fa8, 0xfff2f4, 0xff6a3c, 0xffc93d, 0xd64fb0];      // hibiscus, oleander, bougainvillea
export function buildGardens(scene, w, { height, homes, uMpp }) {
  const list = planGardens(w, height, homes), n = list.length, M = new Float32Array(n * 16), C = new Float32Array(n * 3).fill(1), S = new Float32Array(n * 4), cells = new Map(), col = new THREE.Color(), counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
  list.forEach((p, i) => {
    // X along the piece (following the slope), Y upright, Z across it
    M.set([p.dx * p.stretch, p.slope * p.stretch * (p.kind === 'gate' ? 3.2 : 4) / 4, p.dz * p.stretch, 0, 0, 1, 0, 0, -p.dz, 0, p.dx, 0, p.x, p.y, p.z, 1], i * 16);
    if (p.kind === 'hedge') { const t = 0.85 + 0.45 * h01(i, 31); M[i * 16 + 5] = t; }
    col.set(FLOWERS[Math.floor(h01(p.home, 32) * FLOWERS.length)]); S.set([col.r, col.g, col.b, 16.1 + 0.85 * h01(p.home, 33)], i * 4); counts[p.kind]++;
    const k = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL); cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]);
  });
  const far = { value: 800 }, mat = houseMaterial(uMpp, far), group = new THREE.Group(); group.name = 'gardens';
  const sets = KINDS.map((k) => [0, 1, 2, 3].map((l) => { const st = instanced(modelGeometry(k, l), mat, Math.max(16, counts[k]), 'gardens:' + k + ':' + l); group.add(st.mesh); return st; }));
  scene.add(group);
  const kind = list.map((p) => KINDS.indexOf(p.kind)), stats = { count: n, counts, drawn: 0 };
  let last = null, lp = 0;
  return {
    group, stats, list,
    update(cam, px) {
      if (last && last.distanceToSquared(cam) < 100 && Math.abs(px / lp - 1) < 0.05) return;
      last = (last || new THREE.Vector3()).copy(cam); lp = px; far.value = Math.min(1200, 0.5 / px);
      for (const per of sets) for (const st of per) st.n = 0;
      const R = far.value + 15, a = Math.ceil(R / CELL), ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL); stats.drawn = 0;
      if (cam.y < R + 80) for (let i = ci - a; i <= ci + a; i++) for (let j = cj - a; j <= cj + a; j++) for (const k of cells.get(i + ',' + j) || []) {
        const d = Math.hypot(M[k * 16 + 12] - cam.x, M[k * 16 + 13] - cam.y, M[k * 16 + 14] - cam.z); if (d > R) continue;
        const m = d * px; sets[kind[k]][m < 0.05 ? 0 : m < 0.13 ? 1 : m < 0.3 ? 2 : 3].push(M, k, C, S); stats.drawn++;
      }
      for (const per of sets) for (const st of per) st.done();
    },
  };
}
