// Where the garden walls, hedges, gates, moongates and water tanks of the houses go. Pure (no THREE), tested in test/houses.test.mjs.
// A home gets a front line along its road, a gate or a moongate in the middle, and hedges back to the house. Every 4 m piece is
// checked by itself: it is left out if it would stand on a road, a beach, water, a quay, another house or a steep bank.
import { CLS } from './world.js';
import { h01 } from './houses-plan.js';

const SOFT = new Set([CLS.LAND, CLS.SCRUB, CLS.GRASS, CLS.FARM, CLS.URBAN, CLS.WOOD]);
export const KINDS = ['wall', 'gate', 'moongate', 'hedge', 'tank'];

/** tells whether a spot is inside a building (grown by m metres) */
export function footprints(w) {
  const G = 24, map = new Map(), b = w.buildings, key = (i, j) => i * 65536 + j;
  for (let i = 0; i < w.nBuildings; i++) {
    const r = Math.hypot(b[i * 7 + 2], b[i * 7 + 3]) / 2 + 2, x = b[i * 7], z = b[i * 7 + 1];
    for (let a = Math.floor((x - r) / G); a <= Math.floor((x + r) / G); a++) for (let c = Math.floor((z - r) / G); c <= Math.floor((z + r) / G); c++) { const k = key(a, c); map.has(k) ? map.get(k).push(i) : map.set(k, [i]); }
  }
  return (x, z, m) => (map.get(key(Math.floor(x / G), Math.floor(z / G))) || []).some((i) => {
    const dx = x - b[i * 7], dz = z - b[i * 7 + 1], c = Math.cos(b[i * 7 + 4]), s = Math.sin(b[i * 7 + 4]);
    return Math.abs(dx * c + dz * s) < b[i * 7 + 2] / 2 + m && Math.abs(-dx * s + dz * c) < b[i * 7 + 3] / 2 + m;
  });
}

/** tells whether a spot is on a road as drawn (its real line and width, grown by m metres); w.roadAt is only a 6 m grid */
export function roadLines(w) {
  const G = 24, map = new Map(), key = (i, j) => i * 65536 + j;
  w.forEachRoad((kind, width, flags, p) => {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const s = [p[i], p[i + 1], p[i + 2] - p[i], p[i + 3] - p[i + 1], width / 2], r = width / 2 + 2;
      for (let a = Math.floor((Math.min(p[i], p[i + 2]) - r) / G); a <= Math.floor((Math.max(p[i], p[i + 2]) + r) / G); a++) for (let b = Math.floor((Math.min(p[i + 1], p[i + 3]) - r) / G); b <= Math.floor((Math.max(p[i + 1], p[i + 3]) + r) / G); b++) { const k = key(a, b); map.has(k) ? map.get(k).push(s) : map.set(k, [s]); }
    }
  });
  return (x, z, m) => (map.get(key(Math.floor(x / G), Math.floor(z / G))) || []).some(([a, b, dx, dz, h]) => {
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a - dx * t, z - b - dz * t) < h + m;
  });
}

/** @returns [{ kind, x, y, z, dx, dz (unit direction along the piece), slope, stretch, home }] */
export function planGardens(w, height, homes) {
  const out = [], inside = footprints(w), onRoad = roadLines(w), taken = new Map(), ck = (x, z) => Math.floor(x / 3) * 65536 + Math.floor(z / 3);
  const clear = (x, z, home) => {
    if (!SOFT.has(w.classAt(x, z)) || w.roadAt(x, z) > 20 || (w.noVeg && w.noVeg(x, z)) || inside(x, z, 0.7) || onRoad(x, z, 1)) return false;
    for (const [a, b] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const c = w.classAt(x + a, z + b); if (c === CLS.SEA || c === CLS.BEACH || c === CLS.WATER || c === CLS.AIRFIELD) return false; }
    const o = taken.get(ck(x, z)); return o === undefined || o === home;
  };
  const put = (kind, x, z, dx, dz, len, home, dry = false) => {
    const h = len / 2, a = height(x - dx * h, z - dz * h), b = height(x + dx * h, z + dz * h), y = height(x, z), slope = (b - a) / len;
    if (Math.abs(slope) > 0.45 || Math.abs((a + b) / 2 - y) > 0.5) return false;
    const spots = [-1, -0.96, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.96, 1].map((t) => [x + dx * t * h, z + dz * t * h]);
    if (!spots.every(([p, q]) => clear(p, q, home))) return false;
    if (dry) return true;
    for (const [p, q] of spots) taken.set(ck(p, q), home);
    out.push({ kind, x, y: kind === 'tank' ? Math.min(a, b, y) + 0.2 : (a + b) / 2, z, dx, dz, slope: kind === 'wall' || kind === 'hedge' ? slope : 0, stretch: kind === 'gate' ? len / 3.2 : kind === 'tank' ? len / 5 : len / 4, home });
    return true;
  };
  for (const H of homes) {
    const i = H.i, r = H.rot + H.front * Math.PI / 2, c = Math.cos(r), s = Math.sin(r), long = H.front % 2 === 0, fw = long ? H.ww : H.dd, fd = long ? H.dd : H.ww;
    const at = (u, v) => [H.x + u * c - v * s, H.z + u * s + v * c];
    if (h01(i, 21) < 0.13 && H.zone === '') { const [x, z] = at((h01(i, 22) - 0.5) * fw * 0.5, -fd / 2 - 4); put('tank', x, z, c, s, 5, i); }
    if (h01(i, 23) > (H.zone ? 0.55 : 0.8)) continue;
    let g = H.room < 20 ? H.room - 3 : 6 + 3 * h01(i, 24); g = Math.min(g, 11);
    if (g < 3) continue;
    const half = fw / 2 + 2.5, k = Math.max(1, Math.round((half * 2 / 4 - 1) / 2)), len = half * 2 / (2 * k + 1), front = fd / 2 + g;
    const wall = h01(i, 25) < (H.room < 20 ? 0.72 : 0.3), moon = h01(i, 26) < 0.07;
    // a broken line of odd pieces looks wrong: most of the front has to fit, or this home has no garden wall
    let fits = 0; for (let a = -k; a <= k; a++) { const [x, z] = at(a * len, front); if (put('wall', x, z, c, s, len, i, true)) fits++; }
    if (fits < (2 * k + 1) * 0.8) continue;
    for (let a = -k; a <= k; a++) { if (a) { const [x, z] = at(a * len, front); put(wall ? 'wall' : 'hedge', x, z, c, s, len, i); } }
    { const [x, z] = at(0, front); put(moon ? 'moongate' : 'gate', x, z, c, s, len, i); }
    const back = Math.max(1, Math.round(g / 4)), bl = g / back;
    for (const e of [-1, 1]) for (let b = 0; b < back; b++) if (h01(i, 27) < 0.75) { const [x, z] = at(e * half, front - (b + 0.5) * bl); put(wall && h01(i, 28) < 0.5 ? 'wall' : 'hedge', x, z, -s, c, bl, i); }
  }
  return out;
}
