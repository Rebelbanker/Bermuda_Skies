// Solid rocks: what the flight model can hit on the south shore (js/shore-plan.js places the pieces, js/shore.js draws them).
// Pure: no Three.js, unit-tested in test/rocks.test.mjs.
//
// Each Blender piece becomes a small relief map: the top and the underside of the real shape every 25 cm. A point is inside a
// rock when it is between the two. The scrub is soft and is left out; the parts of a reef under water are the sea's business.

const CELL = 0.25, TILE = 32, LOW = -4;

function bytes(b64) { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }

/** top and underside of one model, sampled on a grid */
export function relief(d) {
  const q = new Int16Array(bytes(d.lods[0].pos)), x0 = d.lo[0] - CELL, z0 = d.lo[2] - CELL;
  const w = Math.ceil((d.hi[0] - x0) / CELL) + 2, h = Math.ceil((d.hi[2] - z0) / CELL) + 2;
  const top = new Float32Array(w * h).fill(LOW), low = new Float32Array(w * h).fill(1e9);
  for (let t = 0; t + 8 < q.length; t += 9) {
    const v = [0, 1, 2].map((k) => [(q[t + k * 3] / 200 - x0) / CELL, q[t + k * 3 + 1] / 200, (q[t + k * 3 + 2] / 200 - z0) / CELL]), [a, b, c] = v;
    const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(det) < 1e-9) continue;
    const xs = v.map((p) => p[0]), zs = v.map((p) => p[2]);
    for (let j = Math.ceil(Math.min(...zs)); j <= Math.max(...zs); j++) for (let i = Math.ceil(Math.min(...xs)); i <= Math.max(...xs); i++) {
      const l = ((b[2] - c[2]) * (i - c[0]) + (c[0] - b[0]) * (j - c[2])) / det, m = ((c[2] - a[2]) * (i - c[0]) + (a[0] - c[0]) * (j - c[2])) / det, n = 1 - l - m;
      if (l < -1e-6 || m < -1e-6 || n < -1e-6) continue;
      const y = l * a[1] + m * b[1] + n * c[1], k = j * w + i;
      if (y > top[k]) top[k] = y;
      if (y < low[k]) low[k] = y;
    }
  }
  return { x0, z0, w, h, top, low, r: Math.hypot(Math.max(-d.lo[0], d.hi[0]), Math.max(-d.lo[2], d.hi[2])), hi: d.hi[1] };
}

export class Solids {
  constructor() { this.tiles = new Map(); this.count = 0; }

  load(plan, data) {
    this.tiles.clear(); this.count = 0;
    const shapes = {};
    for (const p of plan) {
      const d = data[p.k];
      if (d.kind === 'scrub') continue;
      const s = shapes[p.k] || (shapes[p.k] = relief(d)), r = s.r * Math.max(p.sx, p.sz);
      const o = { k: p.k, s, x: p.x, y: p.y, z: p.z, c: Math.cos(p.yaw), n: Math.sin(p.yaw), sx: p.sx, sy: p.sy, sz: p.sz, r, hi: p.y + s.hi * p.sy };
      this.count++;
      for (let b = Math.floor((p.z - r) / TILE); b <= Math.floor((p.z + r) / TILE); b++) for (let a = Math.floor((p.x - r) / TILE); a <= Math.floor((p.x + r) / TILE); a++) {
        const key = a * 65536 + b;
        if (!this.tiles.has(key)) this.tiles.set(key, []);
        this.tiles.get(key).push(o);
      }
    }
    return this;
  }

  /** every piece within `reach` metres of (x, z) */
  near(x, z, reach) {
    const out = new Set();
    if (!this.count) return [];
    for (let b = Math.floor((z - reach) / TILE); b <= Math.floor((z + reach) / TILE); b++) for (let a = Math.floor((x - reach) / TILE); a <= Math.floor((x + reach) / TILE); a++) {
      for (const o of this.tiles.get(a * 65536 + b) || []) if (Math.hypot(o.x - x, o.z - z) < o.r + reach) out.add(o);
    }
    return [...out];
  }

  /** height of the highest rock at (x, z), -Infinity where there is none */
  top(x, z) {
    let y = -Infinity;
    for (const o of this.tiles.get(Math.floor(x / TILE) * 65536 + Math.floor(z / TILE)) || []) { const t = sample(o, x, z); if (t) y = Math.max(y, t.top); }
    return y;
  }
}

const S = { top: 0, low: 0, gx: 0, gz: 0 };
/** top, underside and slope of piece o at (x, z), in world metres; null outside it */
function sample(o, x, z) {
  const dx = x - o.x, dz = z - o.z;
  if (dx * dx + dz * dz > o.r * o.r) return null;
  const s = o.s, u = ((o.c * dx - o.n * dz) / o.sx - s.x0) / CELL, v = ((o.n * dx + o.c * dz) / o.sz - s.z0) / CELL, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= s.w - 1 || j >= s.h - 1) return null;
  const k = j * s.w + i, a = s.top[k], b = s.top[k + 1], c = s.top[k + s.w], d = s.top[k + s.w + 1], fu = u - i, fv = v - j;
  if (a === LOW && b === LOW && c === LOW && d === LOW) return null;
  const gu = ((b - a) * (1 - fv) + (d - c) * fv) / CELL * o.sy / o.sx, gv = ((c - a) * (1 - fu) + (d - b) * fu) / CELL * o.sy / o.sz;
  S.top = o.y + o.sy * ((a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv);
  S.low = o.y + o.sy * Math.min(s.low[k], s.low[k + 1], s.low[k + s.w], s.low[k + s.w + 1]);
  S.gx = gu * o.c + gv * o.n; S.gz = -gu * o.n + gv * o.c;
  return S;
}

/** Is the point p inside one of these pieces (from near())? -> { depth, n } : how far in, and which way is out; or null. */
export function hitSolid(list, p) {
  let best = null;
  for (const o of list) {
    if (p.y > o.hi) continue;
    const t = sample(o, p.x, p.z);
    if (!t || t.top < 0 || p.y >= t.top || p.y < t.low) continue;
    const L = Math.hypot(1, t.gx, t.gz), depth = (t.top - p.y) / L;
    if (!best || depth > best.depth) best = { depth, n: { x: -t.gx / L, y: 1 / L, z: -t.gz / L }, k: o.k };
  }
  return best;
}

/** the rocks of the loaded world (empty until js/shore.js has built the shore) */
export const rocks = new Solids();
