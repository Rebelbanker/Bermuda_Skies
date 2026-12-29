// The baked real-Bermuda world: land cover, roads, elevation, bathymetry, buildings.
// Produced by `npm run bake` (tools/bake.mjs) from OpenStreetMap + Terrarium elevation.
// Works in the browser (fetch + DecompressionStream) and in Node (fs + zlib) for tests.

import { CLS, fillEvenOdd } from '../tools/bake-lib.mjs';
export { CLS };
import { INTO_WIND_DEG } from './wind.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Distance from the sea, in 6 m cells, for every land cell within `maxD` cells of it: 1 = touching the water, `maxD` = the
 * farthest band, `maxD + 1` = further inland, 0 on the sea. Pure (takes anything with .L and .cls); unit-tested.
 */
export function coastDistance(w, maxD = 6) {
  const L = w.L, W = L.w, H = L.h, N = W * H, cls = w.cls, out = new Uint8Array(N), cap = Math.min(maxD + 1, 255);
  // city-block distance to the nearest sea cell by a two-pass transform (exact for 4-connectivity, O(N) for any band width)
  for (let k = 0; k < N; k++) out[k] = cls[k] === CLS.SEA ? 0 : cap;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    if (out[k] === 0) continue;
    let v = out[k];
    if (i > 0 && out[k - 1] + 1 < v) v = out[k - 1] + 1;
    if (j > 0 && out[k - W] + 1 < v) v = out[k - W] + 1;
    out[k] = v;
  }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    const k = j * W + i;
    if (out[k] === 0) continue;
    let v = out[k];
    if (i < W - 1 && out[k + 1] + 1 < v) v = out[k + 1] + 1;
    if (j < H - 1 && out[k + W] + 1 < v) v = out[k + W] + 1;
    out[k] = v;
  }
  return out;
}
// Slope of the shore (metres of height per metre inland) by land cover: beaches shelve gently, everything else is a low bank
// or a rock shelf. Man-made waterfronts (urban, pavement, airfield: sea walls, quays, the Dockyard) keep their built height.
const SHORE_SLOPE = [];
SHORE_SLOPE[CLS.BEACH] = 0.085;
SHORE_SLOPE[CLS.ROCK] = 0.45;
for (const c of [CLS.LAND, CLS.WOOD, CLS.SCRUB, CLS.GRASS, CLS.FARM, CLS.WET, CLS.GOLF]) SHORE_SLOPE[c] = 0.30;
export const SHORE_BAND = 60;                 // cells (360 m): the shore profile reaches 108 m of height by then, above any hill, so it never clips the interior

export class World {
  constructor(meta, layers) {
    this.meta = meta;
    this.cls = layers.cls;
    this.road = layers.road;                // Uint8 road coverage grid (6 m)
    this.roads = layers.roads || null;      // Float32 vector road network (optional; see forEachRoad)
    this.hgt = layers.hgt;
    this.bathy = layers.bathy;
    this.buildings = layers.buildings;      // Float32Array x7: cx, cz, w, d, rot, h, type
    this.L = meta.land;
    this.Hg = meta.hgt;
    this.B = meta.bathy;
    this.nBuildings = this.buildings.length / 7;
    this.occ = null;
    // Real survey layers (optional, see tools/real/README.md): depth from the 5 m contours, reef / seagrass maps, satellite colour.
    this.nav = layers.navaids || null;      // real nav aids, wrecks, moorings, ferry routes (data/navaids.json)
    this.real = (meta.real && layers.sbDepth && layers.sbBenthic && layers.wcolor)
      ? { ...meta.real, depth: layers.sbDepth, benthic: layers.sbBenthic, color: layers.wcolor } : null;
  }

  // ---- land cover -------------------------------------------------------------
  classAt(x, z) {
    const L = this.L;
    const i = Math.floor((x - L.xmin) / L.res), j = Math.floor((z - L.zmin) / L.res);
    if (i < 0 || j < 0 || i >= L.w || j >= L.h) return CLS.SEA;
    return this.cls[j * L.w + i];
  }
  roadAt(x, z) {
    const L = this.L;
    const i = Math.floor((x - L.xmin) / L.res), j = Math.floor((z - L.zmin) / L.res);
    if (i < 0 || j < 0 || i >= L.w || j >= L.h) return 0;
    return this.road[j * L.w + i];
  }
  isLand(x, z) { return this.classAt(x, z) !== CLS.SEA; }

  // ---- vector roads -----------------------------------------------------------
  /** Calls fn(kind, width, flags, pts) per road way; pts is a Float32Array view [x0, z0, x1, z1, …]. */
  forEachRoad(fn) {
    const a = this.roads;
    if (!a) return 0;
    let o = 0, n = 0;
    while (o < a.length) {
      const np = a[o], kind = a[o + 1], width = a[o + 2], flags = a[o + 3];
      fn(kind, width, flags, a.subarray(o + 4, o + 4 + np * 2));
      o += 4 + np * 2; n++;
    }
    return n;
  }

  // ---- elevation -------------------------------------------------------------
  landHeight(x, z) {
    const g = this.Hg;
    const fx = (x - g.xmin) / g.res - 0.5, fz = (z - g.zmin) / g.res - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fz), tx = fx - i0, tz = fz - j0;
    const at = (i, j) => this.hgt[clamp(j, 0, g.h - 1) * g.w + clamp(i, 0, g.w - 1)];
    const a = at(i0, j0), b = at(i0 + 1, j0), c = at(i0, j0 + 1), d = at(i0 + 1, j0 + 1);
    return ((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz) * g.unit;
  }
  depthAt(x, z) {
    const b = this.B;
    const fx = (x - b.xmin) / b.res - 0.5, fz = (z - b.zmin) / b.res - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fz), tx = fx - i0, tz = fz - j0;
    const at = (i, j) => this.bathy[clamp(j, 0, b.h - 1) * b.w + clamp(i, 0, b.w - 1)];
    const a = at(i0, j0), bb = at(i0 + 1, j0), c = at(i0, j0 + 1), d = at(i0 + 1, j0 + 1);
    return (a * (1 - tx) + bb * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }
  /**
   * Land height with a natural shore: within ~36 m of the sea the ground is capped by a profile that falls to exactly sea level
   * at the waterline (a pink-sand beach shelves at about 5 degrees, a rock shelf rises steeply), instead of standing 0.6 m
   * proud of the water as a ledge. Sea cells are 0. Built-up waterfronts keep their height.
   */
  shoreHeight(x, z) {
    const L = this.L, h = this.landHeight(x, z);
    const fx = (x - L.xmin) / L.res - 0.5, fz = (z - L.zmin) / L.res - 0.5;
    const i0 = Math.floor(fx), j0 = Math.floor(fz);
    const c = this.classAt(x, z);
    if (c === CLS.SEA) return 0;
    let slope = SHORE_SLOPE[c];
    if (slope === undefined) return Math.max(h, 0.6);                     // urban / pavement / airfield
    // the south shore (js/shore-plan.js): steeper behind the cliffs, and behind a beach the ground rises from the back of the sand
    const k0 = Math.floor((z - L.zmin) / L.res) * L.w + Math.floor((x - L.xmin) / L.res), south = this.south && this.south[k0] === 1 && c !== CLS.BEACH;
    if (south) slope = Math.max(slope, 0.5);
    const cd = this._coast || (this._coast = coastDistance(this, SHORE_BAND));
    const tx = fx - i0, tz = fz - j0, W = L.w;
    const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= L.h) ? SHORE_BAND + 1 : cd[j * W + i];
    const a = at(i0, j0), b = at(i0 + 1, j0), cc = at(i0, j0 + 1), d = at(i0 + 1, j0 + 1);
    const F = (a * (1 - tx) + b * tx) * (1 - tz) + (cc * (1 - tx) + d * tx) * tz;        // ~distance from the sea in cells (0 at the coast, rises inland)
    const s = Math.max(0, (F - 0.5) * L.res);
    let cap = slope * s;
    if (this.beachDist && c !== CLS.BEACH) {
      const bt = (i, j) => (i < 0 || j < 0 || i >= W || j >= L.h) ? 12 : this.beachDist[j * W + i];
      const B = (bt(i0, j0) * (1 - tx) + bt(i0 + 1, j0) * tx) * (1 - tz) + (bt(i0, j0 + 1) * (1 - tx) + bt(i0 + 1, j0 + 1) * tx) * tz;
      if (B < 11) cap = Math.min(cap, SHORE_SLOPE[CLS.BEACH] * s + 0.55 * B * L.res);
    }
    return Math.max(Math.min(h, cap), 0);
  }
  /** Surface height used by physics: land follows the shore profile (0 at the waterline), sea = -depth (<= -2 m). */
  height(x, z) {
    if (this.classAt(x, z) !== CLS.SEA) return Math.max(this.shoreHeight(x, z), 0);
    return -Math.max(this.depthAt(x, z), 2);
  }

  // ---- building occupancy (so trees keep clear of houses) -----------------------
  buildOccupancy() {
    const L = this.L, occ = new Uint8Array(L.w * L.h), bd = this.buildings;
    const m = 2.2;
    for (let i = 0; i < this.nBuildings; i++) {
      const cx = bd[i * 7], cz = bd[i * 7 + 1], w = bd[i * 7 + 2] / 2 + m, d = bd[i * 7 + 3] / 2 + m, r = bd[i * 7 + 4];
      const c = Math.cos(r), s = Math.sin(r);
      const ring = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [
        (cx + u * c - v * s - L.xmin) / L.res, (cz + u * s + v * c - L.zmin) / L.res]);
      fillEvenOdd([ring], L.w, L.h, (y, xa, xb) => { occ.fill(1, y * L.w + xa, y * L.w + xb + 1); });
    }
    this.occ = occ;
    return occ;
  }

  /** Airborne start: over the sea off the south-west tip, flying along the island's long axis. */
  computeAirStart() {
    const L = this.L, step = 8;
    let sx = 0, sz = 0, n = 0;
    for (let j = 0; j < L.h; j += step) for (let i = 0; i < L.w; i += step) if (this.cls[j * L.w + i]) { sx += i; sz += j; n++; }
    const mx = sx / n, mz = sz / n;
    let cxx = 0, cxz = 0, czz = 0;
    for (let j = 0; j < L.h; j += step) for (let i = 0; i < L.w; i += step) if (this.cls[j * L.w + i]) {
      const dx = i - mx, dz = j - mz; cxx += dx * dx; cxz += dx * dz; czz += dz * dz;
    }
    const th = 0.5 * Math.atan2(2 * cxz, cxx - czz);       // principal axis (pixel space: x east, z south)
    let ax = Math.cos(th), az = Math.sin(th);
    if (ax < 0) { ax = -ax; az = -az; }                     // point east-ish (towards the airport end)
    let tmin = Infinity;
    for (let j = 0; j < L.h; j += 4) for (let i = 0; i < L.w; i += 4) if (this.cls[j * L.w + i]) {
      const t = (i - mx) * ax + (j - mz) * az; if (t < tmin) tmin = t;
    }
    const wx = L.xmin + (mx + ax * tmin) * L.res, wz = L.zmin + (mz + az * tmin) * L.res;
    const start = { x: wx - ax * 2800, z: wz - az * 2800, dirX: ax, dirZ: az };
    start.headingDeg = (Math.atan2(ax, -az) * 180 / Math.PI + 360) % 360;
    return start;
  }

  /**
   * Foot-launch site for the powered paraglider: a straight, flat run along the biggest stretch
   * of beach (Bermuda's south shore), with the sea alongside so the climb-out follows the coast.
   * Deterministic search over the baked land cover; returns {x, z, headingDeg, clear}.
   */
  computeBeachStart() {
    const L = this.L, BEACH = CLS.BEACH, SEA = CLS.SEA;
    // 1) the 300 m cell with the most beach
    const bins = new Map();
    for (let j = 0; j < L.h; j += 2) for (let i = 0; i < L.w; i += 2) if (this.cls[j * L.w + i] === BEACH) {
      const k = Math.floor(i * L.res / 300) + ',' + Math.floor(j * L.res / 300);
      bins.set(k, (bins.get(k) || 0) + 1);
    }
    let bestK = null, bestN = 0;
    for (const [k, n] of bins) if (n > bestN) { bestN = n; bestK = k; }
    if (!bestK) return null;
    const [bi, bj] = bestK.split(',').map(Number);
    const x0 = L.xmin + bi * 300 - 150, z0 = L.zmin + bj * 300 - 150;
    const okGround = (x, z) => {
      const c = this.classAt(x, z);
      if (c === SEA || c === CLS.WATER || c === CLS.ROCK || c === CLS.WOOD) return false;
      return this.landHeight(x, z) < 9;
    };
    const flat = (x, z) => {
      const d = 4, h = (a, b) => Math.max(this.landHeight(a, b), 0.6);
      return Math.hypot(h(x + d, z) - h(x - d, z), h(x, z + d) - h(x, z - d)) / (2 * d) < 0.12;
    };
    let best = null;
    for (let z = z0; z < z0 + 600; z += 6) for (let x = x0; x < x0 + 600; x += 6) {
      if (this.classAt(x, z) !== BEACH || !flat(x, z)) continue;
      for (let a = 0; a < 360; a += 5) {
        const r = a * Math.PI / 180, dx = Math.sin(r), dz = -Math.cos(r);
        let clear = 0;
        for (let d = 3; d <= 60; d += 3) {
          const px = x + dx * d, pz = z + dz * d;
          if (!okGround(px, pz) || !flat(px, pz)) break;
          clear = d;
        }
        if (clear < 45) continue;
        // sea close alongside (either side) halfway along the run -> the climb-out follows the shore
        let sea = 0;
        for (const s of [-1, 1]) for (let o = 10; o <= 70; o += 10) {
          if (this.classAt(x + dx * 25 + s * -dz * o, z + dz * 25 + s * dx * o) === SEA) { sea = 1; break; }
        }
        // and no sea straight ahead for the first 120 m (don't launch out to sea on foot)
        let ahead = 0;
        for (let d = 63; d <= 120; d += 6) if (this.classAt(x + dx * d, z + dz * d) === SEA) { ahead = 1; break; }
        // launch and land into the wind: the run that points most nearly into it wins
        const score = clear + sea * 40 - ahead * 25 - this.landHeight(x, z) + 150 * Math.cos((a - INTO_WIND_DEG) * Math.PI / 180);
        if (!best || score > best.score) best = { x, z, headingDeg: a, clear, score };
      }
    }
    return best;
  }
}

// ------------------------------------------------------------------ loading
const FILES = ['cls', 'road', 'hgt', 'bathy', 'buildings'];
const OPTIONAL = ['roads', 'sbDepth', 'sbBenthic', 'wcolor'];            // older data/ folders without the vector road layer still load (roads then stay painted)

function typed(name, ab) {
  if (name === 'hgt') return new Int16Array(ab);
  if (name === 'sbDepth') return new Uint16Array(ab);
  if (name === 'buildings' || name === 'roads') return new Float32Array(ab);
  return new Uint8Array(ab);
}

export async function loadWorldBrowser(base = './data/') {
  const metaRes = await fetch(base + 'bermuda.json', { cache: 'no-cache' });
  if (!metaRes.ok) throw new Error('data/bermuda.json not found — run "npm run bake" once (see README).');
  const meta = await metaRes.json();
  const layers = {};
  await Promise.all(FILES.map(async (name) => {
    const r = await fetch(`${base}${name}.bin.gz`);
    if (!r.ok) throw new Error(`${name}.bin.gz missing — run "npm run bake".`);
    const ab = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    layers[name] = typed(name, ab);
  }));
  for (const name of OPTIONAL) {
    try {
      const r = await fetch(`${base}${name}.bin.gz`);
      if (r.ok) layers[name] = typed(name, await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    } catch { /* optional layer missing */ }
  }
  try {
    const r = await fetch(base + 'navaids.json');
    if (r.ok) layers.navaids = await r.json();
  } catch { /* optional layer missing */ }
  return new World(meta, layers);
}

export async function loadWorldNode(dir) {
  const fs = await import('node:fs/promises');
  const zlib = await import('node:zlib');
  const path = await import('node:path');
  const meta = JSON.parse(await fs.readFile(path.join(dir, 'bermuda.json'), 'utf8'));
  const layers = {};
  for (const name of FILES) {
    const buf = zlib.gunzipSync(await fs.readFile(path.join(dir, `${name}.bin.gz`)));
    layers[name] = typed(name, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  }
  for (const name of OPTIONAL) {
    try {
      const buf = zlib.gunzipSync(await fs.readFile(path.join(dir, `${name}.bin.gz`)));
      layers[name] = typed(name, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    } catch { /* optional layer missing */ }
  }
  try { layers.navaids = JSON.parse(await fs.readFile(path.join(dir, 'navaids.json'), 'utf8')); } catch { /* optional layer missing */ }
  return new World(meta, layers);
}
