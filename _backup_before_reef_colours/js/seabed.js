// Seabed + sea state for the water renderer (js/water.js).
//
// Pure JavaScript, no three.js: it runs in the browser at start-up (~1 s) and in Node for the tests.
//
// What is real and what is generated
//   REAL       the Bermuda platform's overall depth map (data/bathy.bin.gz: rim reef along the north and
//              west, 10-20 m lagoon, short south shelf, steep drop-off), and the baked coastline / beaches / rock.
//   GENERATED  everything finer than ~500 m (the source depth data cannot resolve it): shallow reef-flat
//              relief on the rim, the south-shore reef ridge and its breaking "boiler" reefs, lagoon patch
//              reefs, seagrass beds, sand, and the sea state itself (swell shadowing, wind fetch, surf zones).
//   A real survey layer can replace it later: if `world.seabed` is present it is used as is.
//
// Output grid: 50 m cells over the whole bathymetry box (x east, z south, same frame as everything else).

import { CLS } from './world.js';
import { edt } from '../tools/bake-lib.mjs';

export const SEABED_RES = 50;
export const SWELL_FROM = 168;     // deg (azimuth the Atlantic swell arrives FROM: south-south-east)
export const WIND_FROM = 235;      // deg (prevailing south-westerly wind sea)
export const SWELL_H0 = 1.7;       // m, significant swell height in open water (stylised)
export const DEPTH_MAX = 160;      // m, range of the 8-bit depth encoding (sqrt-encoded)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- deterministic noise
function hash(ix, iz, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const a = hash(ix, iz, s), b = hash(ix + 1, iz, s), c = hash(ix, iz + 1, s), d = hash(ix + 1, iz + 1, s);
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x, z, s) { return (vnoise(x, z, s) * 0.62 + vnoise(x * 2.03 + 11.7, z * 2.03 - 5.3, s + 31) * 0.38); }

function bilin(arr, bw, bh, fx, fz) {
  const i0 = Math.floor(fx), j0 = Math.floor(fz), tx = fx - i0, tz = fz - j0;
  const at = (i, j) => arr[clamp(j, 0, bh - 1) * bw + clamp(i, 0, bw - 1)];
  return (at(i0, j0) * (1 - tx) + at(i0 + 1, j0) * tx) * (1 - tz) + (at(i0, j0 + 1) * (1 - tx) + at(i0 + 1, j0 + 1) * tx) * tz;
}

/** 3x3 water-only box blur (land cells stay 0 and do not contribute). */
function blurWater(a, land, w, h, passes) {
  let src = a, dst = new Float32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (land[k]) { dst[k] = 0; continue; }
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= w || jj >= h) { s += src[k]; n++; continue; }
        const kk = jj * w + ii;
        if (!land[kk]) { s += src[kk]; n++; }
      }
      dst[k] = n ? s / n : src[k];
    }
    const t = src; src = dst; dst = (t === a ? new Float32Array(a.length) : t);
  }
  return src;
}

// ---------------------------------------------------------------- the build
export function buildSeabed(w, { res = SEABED_RES } = {}) {
  if (w.seabed) return w.seabed;                       // a real survey layer wins
  const B = w.B;
  const K = Math.round(B.res / res);
  const W = B.w * K, H = B.h * K, N = W * H;
  const x0 = B.xmin, z0 = B.zmin;

  // ---- 1. masks from the baked land cover (6 m) sampled at 50 m
  const land = new Uint8Array(N), beach = new Uint8Array(N), rock = new Uint8Array(N);
  for (let j = 0; j < H; j++) {
    const z = z0 + (j + 0.5) * res;
    for (let i = 0; i < W; i++) {
      const c = w.classAt(x0 + (i + 0.5) * res, z);
      const k = j * W + i;
      if (c !== CLS.SEA) land[k] = 1;
      if (c === CLS.BEACH) beach[k] = 1;
      else if (c === CLS.ROCK) rock[k] = 1;
    }
  }
  const dLandC = edt(land, W, H), dBeachC = edt(beach, W, H), dRockC = edt(rock, W, H);

  // ---- 2. base depth: real platform depths, bilinear from the 100 m grid.
  // The source DEM stores the shallow rim reef as 0 (>= sea level); keep that as a "reef flat" membership.
  const bw = B.w, bh = B.h, raw = w.bathy;
  const dv = new Float32Array(bw * bh), zf = new Float32Array(bw * bh);
  for (let k = 0; k < raw.length; k++) {
    const v = raw[k];
    zf[k] = v === 0 ? 1 : 0;
    dv[k] = v === 0 ? 2.5 : v === 255 ? 400 : v;
  }
  const depth = new Float32Array(N), flat = new Float32Array(N);
  for (let j = 0; j < H; j++) {
    const fz = (z0 + (j + 0.5) * res - B.zmin) / B.res - 0.5;
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (land[k]) { depth[k] = 0.3; continue; }
      const fx = (x0 + (i + 0.5) * res - B.xmin) / B.res - 0.5;
      let d = bilin(dv, bw, bh, fx, fz);
      const f = bilin(zf, bw, bh, fx, fz);
      const x = x0 + (i + 0.5) * res, z = z0 + (j + 0.5) * res;
      const dl = Math.max(0, dLandC[k] * res - 25);
      if (d < 60) {
        // The DEM stores both the rim reef AND everything near the island's own coast as "0 m". Far from land that
        // is reef flat (shallow, sand-pocketed relief); near land it is sound / harbour floor (5-10 m).
        const n = fbm2(x / 210, z / 210, 3);
        const farF = sstep(500, 1500, dl);
        const m = sstep(0.28, 0.7, f);
        const target = lerp(5 + 5 * n, 0.8 + 6.0 * n * n, farF);
        d = lerp(d, target, m);
        flat[k] = m * farF;
        // small-scale bed relief
        d += (fbm2(x / 75, z / 75, 5) - 0.5) * 2.6 * clamp(d / 7, 0.15, 1);
      }
      // coastal shelf: the blurry DEM must never be deeper than a believable shore profile
      d = Math.min(d, 0.45 + dl * 0.03);
      depth[k] = Math.max(0.25, d);
    }
  }

  // ---- 3. sea state on a 250 m grid: swell shadowing + wind fetch
  const C = 5, cw = Math.ceil(W / C), ch = Math.ceil(H / C), cres = res * C;
  const cLand = new Uint8Array(cw * ch), cDepth = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
    const fi = Math.min(W - 1, i * C + 2), fj = Math.min(H - 1, j * C + 2);
    cLand[j * cw + i] = land[fj * W + fi];
    cDepth[j * cw + i] = depth[fj * W + fi];
  }
  const swT = new Float32Array(cw * ch), swO = new Float32Array(cw * ch), chopC = new Float32Array(cw * ch), chopOpen = new Float32Array(cw * ch);
  const FAN = []; for (let a = -75; a <= 75; a += 15) FAN.push({ a, wt: Math.cos(a / 75 * Math.PI / 2) ** 2 });
  const MAXS = Math.round(24000 / cres), MAXW = Math.round(14000 / cres);
  const dirOf = (deg) => { const r = deg * Math.PI / 180; return [Math.sin(r), -Math.cos(r)]; };   // x east, z south
  const wdir = dirOf(WIND_FROM);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const k = j * cw + i;
      if (cLand[k]) continue;
      let sO = 0, sT = 0, sW = 0;
      for (const f of FAN) {
        const [dx, dz] = dirOf(SWELL_FROM + f.a);
        let o = 1, t = 1;
        for (let s = 1; s <= MAXS; s++) {
          const ii = Math.round(i + dx * s), jj = Math.round(j + dz * s);
          if (ii < 0 || jj < 0 || ii >= cw || jj >= ch) break;               // left the box: open sea
          const kk = jj * cw + ii;
          if (cLand[kk]) { o = 0; t = 0; break; }
          const d = cDepth[kk];
          if (d < 4) t *= 0.87;                                              // swell breaks / loses energy over reef flats
          else if (d < 14) t *= 0.996;
        }
        sO += o * f.wt; sT += t * f.wt; sW += f.wt;
      }
      swO[k] = sO / sW; swT[k] = sT / sW;
      // wind-sea fetch upwind (stops at land and at very shallow flats)
      let fetch = 0;
      for (let s = 1; s <= MAXW; s++) {
        const ii = Math.round(i + wdir[0] * s), jj = Math.round(j + wdir[1] * s);
        if (ii < 0 || jj < 0 || ii >= cw || jj >= ch) { fetch = MAXW * cres; break; }
        const kk = jj * cw + ii;
        if (cLand[kk] || cDepth[kk] < 1.2) break;
        fetch = s * cres;
      }
      fetch = Math.max(fetch, cres * 0.6);
      chopC[k] = 0.7 * Math.pow(Math.min(fetch, 14000) / 14000, 0.8);
      chopOpen[k] = swO[k];
    }
  }
  // open deep ocean is never flat (long-period swell wraps round the platform)
  for (let k = 0; k < swT.length; k++) if (!cLand[k]) swT[k] = Math.max(swT[k], 0.22 * sstep(30, 120, cDepth[k]));
  const swTb = blurWater(swT, cLand, cw, ch, 3), swOb = blurWater(swO, cLand, cw, ch, 3);
  // wind chop is also damped where the water lies in the island / platform lee (the calm north atoll)
  const shelter = blurWater(swO, cLand, cw, ch, 6);
  for (let k = 0; k < chopC.length; k++) chopC[k] *= 0.3 + 0.7 * sstep(0.1, 0.7, shelter[k]);
  const chopB = blurWater(chopC, cLand, cw, ch, 2);

  // ---- 4. fine pass: shelf features, benthic classes, surf
  const reef = new Uint8Array(N), grass = new Uint8Array(N), swell = new Uint8Array(N), chop = new Uint8Array(N), surf = new Uint8Array(N);
  const sd = new Float32Array(N);
  let nBoil = 0;
  for (let j = 0; j < H; j++) {
    const z = z0 + (j + 0.5) * res;
    const cfj = (j + 0.5) / C - 0.5;
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const dL = dLandC[k] * res;
      sd[k] = land[k] ? 0 : dL;
      if (land[k]) continue;
      const x = x0 + (i + 0.5) * res;
      const cfi = (i + 0.5) / C - 0.5;
      const sT = bilin(swTb, cw, ch, cfi, cfj), sO = bilin(swOb, cw, ch, cfi, cfj), cp = bilin(chopB, cw, ch, cfi, cfj);
      let d = depth[k];

      // -- generated exposed-shelf reefs (south shore): a broken reef ridge ~0.8 km out, plus "boiler" reefs
      let ridgeW = 0, boil = 0;
      if (sO > 0.35 && d > 5.5 && d < 70 && dL > 300 && dL < 2600) {
        const sc = 780 + 420 * (vnoise(x / 900, z / 900, 5) - 0.5) * 2;
        ridgeW = Math.exp(-(((dL - sc) / 115) ** 2)) * sstep(0.30, 0.46, vnoise(x / 340, z / 340, 6)) * sstep(0.35, 0.6, sO);
      }
      if (sO > 0.4 && d > 7 && d < 60 && dL > 450 && dL < 2800) {
        const gi = Math.floor(x / 420), gj = Math.floor(z / 420);
        if (hash(gi, gj, 7) < 0.24) {
          const cx = (gi + 0.34 + 0.32 * hash(gi, gj, 8)) * 420, cz = (gj + 0.34 + 0.32 * hash(gi, gj, 9)) * 420;
          const rad = 55 + 85 * hash(gi, gj, 10);
          boil = sstep(1, 0.3, Math.hypot(x - cx, z - cz) / rad);
        }
      }
      const shelf = Math.max(ridgeW, boil);
      if (shelf > 0) {
        const crest = 2.2 + 1.6 * vnoise(x / 120, z / 120, 12);
        d = lerp(d, Math.min(d, crest), Math.min(1, shelf * 1.15));
        if (boil > 0.5) nBoil++;
      }
      depth[k] = d;

      // -- benthic classes (sand is "the rest")
      const nPatch = fbm2(x / 230, z / 230, 11);
      let r = flat[k] * (0.3 + 0.7 * sstep(0.35, 0.6, fbm2(x / 260, z / 260, 17)));
      r = Math.max(r, shelf * 0.95);
      r = Math.max(r, sstep(0.64, 0.75, nPatch) * sstep(2, 4, d) * (1 - sstep(16, 26, d)) * (1 - 0.55 * sO));
      r = Math.max(r, sstep(230, 20, dRockC[k] * res) * 0.75 * (1 - sstep(10, 18, d)));
      r *= 1 - sstep(26, 48, d);
      let g = sstep(0.5, 0.62, fbm2(x / 380, z / 380, 13)) * sstep(1.2, 3, d) * (1 - sstep(13, 22, d)) * (1 - sstep(0.22, 0.6, sT));
      g *= (1 - r) * sstep(50, 250, dBeachC[k] * res) * (1 - flat[k] * 0.6);
      reef[k] = Math.round(clamp(r, 0, 1) * 255);
      grass[k] = Math.round(clamp(g, 0, 1) * 255);

      // -- sea state + surf
      swell[k] = Math.round(clamp(sT * SWELL_H0 / 2.4, 0, 1) * 255);
      chop[k] = Math.round(clamp(cp / 0.9, 0, 1) * 255);
      surf[k] = Math.round(clamp(sT * 1.15 * sstep(7.5, 2.6, d), 0, 1) * 255);   // energy that survives to here, where it is shallow
    }
  }

  const stats = { W, H, res, cells: N, boilers: nBoil };
  return { box: { xmin: x0, zmin: z0, res, w: W, h: H }, depth, reef, grass, swell, chop, surf, sd, stats };
}

// ---------------------------------------------------------------- lookups (tests, debugging)
export function seabedAt(sb, x, z) {
  const b = sb.box;
  const i = Math.floor((x - b.xmin) / b.res), j = Math.floor((z - b.zmin) / b.res);
  if (i < 0 || j < 0 || i >= b.w || j >= b.h) return { depth: 400, reef: 0, grass: 0, swell: 0.22 * SWELL_H0, chop: 0.6, surf: 0, inside: false };
  const k = j * b.w + i;
  return {
    depth: sb.depth[k], reef: sb.reef[k] / 255, grass: sb.grass[k] / 255,
    swell: sb.swell[k] / 255 * 2.4,            // m (significant height)
    chop: sb.chop[k] / 255 * 0.9,              // m
    surf: sb.surf[k] / 255, inside: true,
  };
}
