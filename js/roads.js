// Roads as real 3D scenery (instead of grey pixels in the ground texture).
//
// Every baked OpenStreetMap road way (data/roads.bin.gz, ~790 km) becomes a ribbon of geometry draped over the
// rendered terrain mesh:
//   · asphalt surface (colour by road class, slight per-road wear variation) or dirt for tracks / unpaved roads
//   · kerb / verge strips beside the paved roads
//   · painted lane markings: dashed centre line, solid edge lines on the main roads — left out near junctions
//   · bridges over water get a raised deck, white parapets, a concrete fascia and piers
//   · street lights along the main roads
// Roads inside the airport's pavement (runway, taxiways, aprons) are skipped: TXKF draws its own.
//
// Geometry is built once at load time and chunked in 1000 m tiles so far-away tiles can be hidden
// (flat ribbons far away would only shimmer against the terrain).

import * as THREE from 'three';
import { CLS } from './world.js';
import { meshHeight } from './terrain.js';
import { bridgeAt } from './bridges-plan.js';
import { inTown } from './traffic-plan.js';

// ---- style per road kind (see ROAD_KIND in tools/bake-lib.mjs) ------------------------------------------
//  0 primary · 1 secondary · 2 tertiary · 3 unclassified · 4 residential · 5 service · 6 track / unpaved
const STYLE = [
  { asphalt: 0x4a4d53, kerb: 0xbdbab1, kw: 1.0, centre: true, edge: true, lamp: true },
  { asphalt: 0x4e5157, kerb: 0xbdbab1, kw: 0.9, centre: true, edge: true, lamp: true },
  { asphalt: 0x53565b, kerb: 0xb8b5ac, kw: 0.7, centre: true, edge: false, lamp: false },
  { asphalt: 0x575a5f, kerb: 0xb3b0a7, kw: 0.55, centre: true, edge: false, lamp: false },
  { asphalt: 0x5b5e63, kerb: 0xaeaba3, kw: 0.4, centre: false, edge: false, lamp: false },
  { asphalt: 0x63666b, kerb: 0, kw: 0, centre: false, edge: false, lamp: false },
  { asphalt: 0xb4a07a, kerb: 0, kw: 0, centre: false, edge: false, lamp: false },
];
const DIRT = 0xb4a07a;
const WHITE = 0xf2f1ea;

// heights above the terrain mesh (the terrain is 25 m triangles, the roads are sampled every 6-9 m, so keep a margin)
const LIFT_KERB = 0.12, LIFT_ROAD = 0.16, LIFT_MARK = 0.20;
const DASH_ON = 3.2, DASH_PERIOD = 9.5, DASH_W = 0.18, EDGE_W = 0.14, EDGE_IN = 0.32;
const CHUNK = 1000;
export const ROAD_DRAW_RANGE = 6500;     // metres: road tiles beyond this are hidden

function hash1(i) {
  i = (i ^ 61) ^ (i >>> 16); i = Math.imul(i, 9); i ^= i >>> 4; i = Math.imul(i, 0x27d4eb2d); i ^= i >>> 15;
  return (i >>> 0) / 4294967296;
}

// growable geometry accumulator -------------------------------------------------------------------------
class Acc {
  constructor() { this.pos = []; this.col = []; this.idx = []; this.n = 0; }
  vert(x, y, z, c) { this.pos.push(x, y, z); this.col.push(c.r, c.g, c.b); return this.n++; }
  tri(a, b, c, up) {
    if (up) {                                   // make sure flat ribbons face upwards
      const p = this.pos;
      const ux = p[b * 3] - p[a * 3], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vz = p[c * 3 + 2] - p[a * 3 + 2];
      if (uz * vx - ux * vz < 0) { const t = b; b = c; c = t; }
    }
    this.idx.push(a, b, c);
  }
  quad(a, b, c, d, up) { this.tri(a, b, c, up); this.tri(a, c, d, up); }
  get empty() { return this.idx.length === 0; }
  toGeometry(flatNormals) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    if (flatNormals) {
      const nrm = new Float32Array(this.n * 3);
      for (let i = 0; i < this.n; i++) nrm[i * 3 + 1] = 1;
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    } else g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

const colorCache = new Map();
function C(hex, k = 1) {
  const key = hex + ':' + k.toFixed(3);
  let c = colorCache.get(key);
  if (!c) { c = new THREE.Color(hex); if (k !== 1) c.multiplyScalar(k); colorCache.set(key, c); }
  return c;
}

export function buildRoads(scene, w) {
  if (!w.roads) return { stats: { ways: 0 }, update() {}, active: false };

  const L = w.L;
  const ap = w.meta.airport || {};

  // ---- junction nodes (shared vertices where >= 3 arms meet) --------------------------------------------
  const deg = new Map();
  const key = (x, z) => x.toFixed(2) + ',' + z.toFixed(2);
  w.forEachRoad((kind, width, flags, p) => {
    const n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const k = key(p[i * 2], p[i * 2 + 1]);
      deg.set(k, (deg.get(k) || 0) + (i === 0 || i === n - 1 ? 1 : 2));
    }
  });
  const JC = 14, jgrid = new Map();
  for (const [k, d] of deg) {
    if (d < 3) continue;
    const [x, z] = k.split(',').map(Number);
    const cell = Math.floor(x / JC) + ',' + Math.floor(z / JC);
    (jgrid.get(cell) || jgrid.set(cell, []).get(cell)).push(x, z);
  }
  const nearJunction = (x, z, r) => {
    const cx = Math.floor(x / JC), cz = Math.floor(z / JC), r2 = r * r;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = jgrid.get((cx + i) + ',' + (cz + j));
      if (a) for (let q = 0; q < a.length; q += 2) { const dx = a[q] - x, dz = a[q + 1] - z; if (dx * dx + dz * dz < r2) return true; }
    }
    return false;
  };

  // ---- airport pavement (TXKF draws its own runway / taxiways / aprons) ----------------------------------
  const rw = ap.runway;
  const rwD = rw ? [(rw.b[0] - rw.a[0]) / rw.length, (rw.b[1] - rw.a[1]) / rw.length] : null;
  const segs = [];
  for (const t of [...(ap.taxiways || []), ...(ap.taxilanes || [])]) {
    for (let i = 0; i + 1 < t.pts.length; i++) segs.push([t.pts[i][0], t.pts[i][1], t.pts[i + 1][0], t.pts[i + 1][1]]);
  }
  const pip = (ring, x, z) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i], [xj, zj] = ring[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const airside = (x, z) => {
    if (x < -2700 || x > 1800 || z < -800 || z > 900) return false;
    if (rw) {
      const dx = x - rw.a[0], dz = z - rw.a[1];
      const t = dx * rwD[0] + dz * rwD[1], u = -dx * rwD[1] + dz * rwD[0];
      if (t > -90 && t < rw.length + 90 && Math.abs(u) < rw.width / 2 + 14) return true;
    }
    for (const a of ap.aprons || []) if (pip(a.ring, x, z)) return true;
    for (const s of segs) {
      const ex = s[2] - s[0], ez = s[3] - s[1], l2 = ex * ex + ez * ez;
      let t = l2 > 0 ? ((x - s[0]) * ex + (z - s[1]) * ez) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      if (Math.hypot(x - (s[0] + t * ex), z - (s[1] + t * ez)) < 13) return true;
    }
    return false;
  };

  // ---- per-chunk accumulators ----------------------------------------------------------------------------
  const chunks = new Map();
  const chunkOf = (x, z) => {
    const cx = Math.floor((x - L.xmin) / CHUNK), cz = Math.floor((z - L.zmin) / CHUNK), k = cx + ',' + cz;
    let c = chunks.get(k);
    if (!c) chunks.set(k, c = { surf: new Acc(), mark: new Acc(), cx: L.xmin + (cx + 0.5) * CHUNK, cz: L.zmin + (cz + 0.5) * CHUNK });
    return c;
  };
  const bridgeAcc = new Acc();            // fascia + parapets (normals computed, double sided)
  const piers = [];                       // [x, z, yTop, rotY, widthAcross]
  const lamps = [];                       // [x, y, z, faceRotY]
  const net = [];                         // centre lines for the traffic (kinds 0-1: primary and secondary, and Hamilton's streets), airside stretches cut out
  let stats = { ways: 0, km: 0, dashes: 0, bridges: 0, lamps: 0, skippedAirside: 0, net: 0 };

  let wayNo = 0;
  w.forEachRoad((kind, width, flags, p) => {
    wayNo++;
    const n0 = p.length / 2;
    if (n0 < 2) return;
    const unpaved = (flags & 4) !== 0 || kind === 6;
    const st = STYLE[kind] || STYLE[5];
    const bridgeFlag = (flags & 1) !== 0;
    const hw = width / 2;
    const paved = !unpaved;
    const kw = paved ? st.kw : 0;
    const wear = 0.9 + 0.2 * hash1(wayNo * 7919);
    const asphaltC = C(unpaved ? DIRT : st.asphalt, unpaved ? 0.92 + 0.16 * hash1(wayNo * 31) : wear);
    const kerbC = kw > 0 ? C(st.kerb, 0.94 + 0.1 * hash1(wayNo * 17)) : null;
    const lift = (6 - kind) * 0.02;       // higher classes sit clearly above the minor roads that join them (no z-fighting at junctions)

    // original vertices -> miter normals
    const px = new Float64Array(n0), pz = new Float64Array(n0);
    let n = 0;
    for (let i = 0; i < n0; i++) {
      const x = p[i * 2], z = p[i * 2 + 1];
      if (n && Math.abs(x - px[n - 1]) < 0.05 && Math.abs(z - pz[n - 1]) < 0.05) continue;
      px[n] = x; pz[n] = z; n++;
    }
    if (n < 2) return;
    const segN = [];                      // unit left normals per segment
    const segL = [];
    for (let i = 0; i + 1 < n; i++) {
      const dx = px[i + 1] - px[i], dz = pz[i + 1] - pz[i], l = Math.hypot(dx, dz) || 1e-6;
      segN.push([-dz / l, dx / l]); segL.push(l);
    }
    const mx = new Float64Array(n), mz = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = segN[Math.max(0, i - 1)], b = segN[Math.min(segN.length - 1, i)];
      let sx = a[0] + b[0], sz = a[1] + b[1];
      const sl = Math.hypot(sx, sz);
      if (sl < 1e-6) { sx = b[0]; sz = b[1]; } else { sx /= sl; sz /= sl; }
      const cosA = Math.max(0.45, sx * b[0] + sz * b[1]);
      mx[i] = sx / cosA; mz[i] = sz / cosA;
    }

    // resample every few metres
    const step = kind <= 2 ? 6 : 9;
    const X = [], Z = [], MX = [], MZ = [], S = [];
    let cum = 0;
    for (let i = 0; i + 1 < n; i++) {
      const k = Math.max(1, Math.ceil(segL[i] / step));
      for (let j = 0; j < k; j++) {
        const t = j / k;
        X.push(px[i] + (px[i + 1] - px[i]) * t); Z.push(pz[i] + (pz[i + 1] - pz[i]) * t);
        MX.push(mx[i] + (mx[i + 1] - mx[i]) * t); MZ.push(mz[i] + (mz[i + 1] - mz[i]) * t);
        S.push(cum + segL[i] * t);
      }
      cum += segL[i];
    }
    X.push(px[n - 1]); Z.push(pz[n - 1]); MX.push(mx[n - 1]); MZ.push(mz[n - 1]); S.push(cum);
    const m = X.length;
    const total = cum;

    // wet samples: wherever the centre line crosses water the road becomes a raised deck (bridge / causeway / jetty),
    // levelled between the dry ground at both ends (a gentle arch if the way is tagged as a bridge)
    const wet = new Uint8Array(m);
    let anyWet = false;
    for (let i = 0; i < m; i++) if (w.classAt(X[i], Z[i]) === CLS.SEA) { wet[i] = 1; anyWet = true; }
    const runs = [];                               // [first wet sample, last wet sample]
    let deck = null;
    if (anyWet) {
      deck = new Float64Array(m).fill(NaN);
      for (let i = 0; i < m;) {
        if (!wet[i]) { i++; continue; }
        let j = i; while (j + 1 < m && wet[j + 1]) j++;
        const ha0 = i > 0 ? meshHeight(X[i - 1], Z[i - 1]) : null, hb0 = j < m - 1 ? meshHeight(X[j + 1], Z[j + 1]) : null;
        // a way that lies entirely over water (a middle piece of a long bridge) has no dry neighbour: the elevation data
        // (SRTM sees bridge decks) gives a sensible level
        const ha = ha0 ?? hb0 ?? Math.max(w.landHeight(X[i], Z[i]), 1.2), hb = hb0 ?? ha0 ?? Math.max(w.landHeight(X[j], Z[j]), 1.2);
        const runLen = S[j] - S[i];
        const arch = bridgeFlag && runLen >= 12 ? 2.4 : 0;
        for (let k = i; k <= j; k++) {
          const f = (k - i + 1) / (j - i + 2);
          deck[k] = Math.max(ha + (hb - ha) * f + arch * Math.sin(Math.PI * f), 1.2);
          // a road that only clips the water's edge still has a bank on one side: the deck stands on it instead of cutting into it
          for (const e of [-hw - kw, -hw, hw, hw + kw]) {
            const ex = X[k] + MX[k] * e, ez = Z[k] + MZ[k] * e;
            if (w.classAt(ex, ez) !== CLS.SEA) deck[k] = Math.max(deck[k], meshHeight(ex, ez));
          }
        }
        runs.push([i, j]);
        i = j + 1;
      }
    }
    // the bridges modelled in Blender (js/landmarks.js): the road lies on their deck, and they bring their own walls and piers
    const modelled = new Uint8Array(m);
    for (let i = 0; i < m; i++) {
      const b = kind <= 2 && bridgeAt(X[i], Z[i], 0.6);
      if (!b) continue;
      const on = (k) => k >= 0 && k < m && bridgeAt(X[k], Z[k], 0.6);
      if (!on(i - 1) && !on(i + 1)) continue;                      // only touches the end of it
      deck ||= new Float64Array(m).fill(NaN);
      deck[i] = b.y; modelled[i] = 1;
    }
    const isDeck = (i) => deck !== null && !Number.isNaN(deck[i]);

    // skip airside pavement
    const skip = new Uint8Array(m);
    for (let i = 0; i < m; i++) if (airside(X[i], Z[i])) skip[i] = 1;

    // cross-section vertex heights (the road follows the rendered terrain; over water it rides on the deck)
    const yL = new Float64Array(m), yR = new Float64Array(m), yLk = new Float64Array(m), yRk = new Float64Array(m);
    const dk = new Float64Array(m);                // centre-line surface height (without lifts)
    const landAt = (x, z, fallback) => (w.classAt(x, z) === CLS.SEA ? fallback : meshHeight(x, z));
    for (let i = 0; i < m; i++) {
      if (isDeck(i)) {
        dk[i] = deck[i];
        yL[i] = yR[i] = deck[i] + LIFT_ROAD * 0.5; yLk[i] = yRk[i] = deck[i] + LIFT_KERB * 0.5;
      } else {
        const gc = meshHeight(X[i], Z[i]);
        dk[i] = gc;
        const lx = X[i] + MX[i] * hw, lz = Z[i] + MZ[i] * hw, rx = X[i] - MX[i] * hw, rz = Z[i] - MZ[i] * hw;
        yL[i] = landAt(lx, lz, gc) + LIFT_ROAD + lift; yR[i] = landAt(rx, rz, gc) + LIFT_ROAD + lift;
        if (kw > 0) {
          yLk[i] = landAt(X[i] + MX[i] * (hw + kw), Z[i] + MZ[i] * (hw + kw), gc) + LIFT_KERB + lift * 0.5;
          yRk[i] = landAt(X[i] - MX[i] * (hw + kw), Z[i] - MZ[i] * (hw + kw), gc) + LIFT_KERB + lift * 0.5;
        }
      }
    }

    // between two samples the road is straight but the ground may bulge: lift both ends until the bulge is covered (it used to
    // poke through the asphalt on steep banks)
    for (let i = 0; i + 1 < m; i++) {
      if (isDeck(i) || isDeck(i + 1) || (skip[i] && skip[i + 1])) continue;
      let up = 0;
      for (const f of [0.25, 0.5, 0.75]) for (const e of [-hw, 0, hw]) {
        const ex = X[i] + (X[i + 1] - X[i]) * f + (MX[i] + (MX[i + 1] - MX[i]) * f) * e, ez = Z[i] + (Z[i + 1] - Z[i]) * f + (MZ[i] + (MZ[i + 1] - MZ[i]) * f) * e;
        if (w.classAt(ex, ez) === CLS.SEA) continue;
        const u = 0.5 + e / (2 * hw), yr = yR[i] + (yR[i + 1] - yR[i]) * f, yl = yL[i] + (yL[i + 1] - yL[i]) * f;
        up = Math.max(up, meshHeight(ex, ez) + 0.03 - (yr + (yl - yr) * u));
      }
      if (up > 0) for (const k of [i, i + 1]) { yL[k] += up; yR[k] += up; yLk[k] += up; yRk[k] += up; dk[k] += up; }
    }

    // ---- traffic network: the main roads (South Road, Middle Road, North Shore Road ...), and in Hamilton the streets too ----
    if (paved && (kind <= 1 || (kind <= 4 && inTown(X[m >> 1], Z[m >> 1])))) {
      for (let i0 = 0; i0 < m;) {
        if (skip[i0]) { i0++; continue; }
        let i1 = i0; while (i1 + 1 < m && !skip[i1 + 1]) i1++;
        if (i1 > i0 && S[i1] - S[i0] > 25) {
          const cnt = i1 - i0 + 1, o = { id: wayNo, kind, width, oneway: (flags & 2) !== 0, bridge: bridgeFlag, n: cnt, X: new Float64Array(cnt), Z: new Float64Array(cnt), S: new Float64Array(cnt), H0: new Float32Array(cnt), dH: new Float32Array(cnt) };
          for (let q = 0; q < cnt; q++) {
            const i = i0 + q;
            o.X[q] = X[i]; o.Z[q] = Z[i]; o.S[q] = S[i] - S[i0];
            o.H0[q] = (yL[i] + yR[i]) / 2; o.dH[q] = (yL[i] - yR[i]) / 2;       // yL is the +M side of the centre line
          }
          net.push(o); stats.net++;
        }
        i0 = i1 + 1;
      }
    }

    // surface ribbons (shared cross-section vertices within a chunk)
    const cache = new Map();                       // acc -> Map(sample -> base index)
    const section = (acc, i) => {
      let mp = cache.get(acc);
      if (!mp) cache.set(acc, mp = new Map());
      let b = mp.get(i);
      if (b !== undefined) return b;
      const x = X[i], z = Z[i], mxx = MX[i], mzz = MZ[i];
      if (kw > 0) {
        b = acc.vert(x + mxx * (hw + kw), yLk[i], z + mzz * (hw + kw), kerbC);
        acc.vert(x + mxx * hw, yL[i] - (LIFT_ROAD - LIFT_KERB) - lift * 0.5, z + mzz * hw, kerbC);
        acc.vert(x + mxx * hw, yL[i], z + mzz * hw, asphaltC);
        acc.vert(x - mxx * hw, yR[i], z - mzz * hw, asphaltC);
        acc.vert(x - mxx * hw, yR[i] - (LIFT_ROAD - LIFT_KERB) - lift * 0.5, z - mzz * hw, kerbC);
        acc.vert(x - mxx * (hw + kw), yRk[i], z - mzz * (hw + kw), kerbC);
      } else {
        b = acc.vert(x + mxx * hw, yL[i], z + mzz * hw, asphaltC);
        acc.vert(x - mxx * hw, yR[i], z - mzz * hw, asphaltC);
      }
      mp.set(i, b);
      return b;
    };
    for (let i = 0; i + 1 < m; i++) {
      if (skip[i] && skip[i + 1]) { stats.skippedAirside++; continue; }
      const ch = chunkOf((X[i] + X[i + 1]) / 2, (Z[i] + Z[i + 1]) / 2);
      const a = section(ch.surf, i), b = section(ch.surf, i + 1);
      if (kw > 0) {
        ch.surf.quad(a, b, b + 1, a + 1, true);          // left kerb
        ch.surf.quad(a + 2, b + 2, b + 3, a + 3, true);  // asphalt
        ch.surf.quad(a + 4, b + 4, b + 5, a + 5, true);  // right kerb
      } else {
        ch.surf.quad(a, b, b + 1, a + 1, true);
      }
    }
    stats.ways++; stats.km += total / 1000;

    // ---- markings ------------------------------------------------------------------------------------------
    const sampleAt = (s) => {                     // interpolated centre point on the resampled line
      let lo = 0, hi = m - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (S[mid] <= s) lo = mid; else hi = mid; }
      const f = S[hi] > S[lo] ? (s - S[lo]) / (S[hi] - S[lo]) : 0;
      return {
        x: X[lo] + (X[hi] - X[lo]) * f, z: Z[lo] + (Z[hi] - Z[lo]) * f,
        mx: MX[lo] + (MX[hi] - MX[lo]) * f, mz: MZ[lo] + (MZ[hi] - MZ[lo]) * f,
        yl: yL[lo] + (yL[hi] - yL[lo]) * f, yr: yR[lo] + (yR[hi] - yR[lo]) * f, i: lo,
      };
    };
    const markable = paved && width >= 5 && !(flags & 2);
    if (markable && st.centre) {
      const whiteC = C(WHITE);
      for (let s0 = 1.5; s0 + DASH_ON < total - 1.5; s0 += DASH_PERIOD) {
        const a = sampleAt(s0), b = sampleAt(s0 + DASH_ON);
        const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
        if (skip[a.i] || nearJunction(cx, cz, 6.5)) continue;
        const ch = chunkOf(cx, cz);
        const ya = (a.yl + a.yr) / 2 + (LIFT_MARK - LIFT_ROAD), yb = (b.yl + b.yr) / 2 + (LIFT_MARK - LIFT_ROAD);
        const hwid = DASH_W / 2;
        const q = [
          ch.mark.vert(a.x + a.mx * hwid, ya, a.z + a.mz * hwid, whiteC), ch.mark.vert(b.x + b.mx * hwid, yb, b.z + b.mz * hwid, whiteC),
          ch.mark.vert(b.x - b.mx * hwid, yb, b.z - b.mz * hwid, whiteC), ch.mark.vert(a.x - a.mx * hwid, ya, a.z - a.mz * hwid, whiteC),
        ];
        ch.mark.quad(q[0], q[1], q[2], q[3], true);
        stats.dashes++;
      }
    }
    if (markable && st.edge) {
      const whiteC = C(WHITE);
      for (const side of [1, -1]) {
        for (let i = 0; i + 1 < m; i++) {
          if (skip[i] || skip[i + 1] || isDeck(i) || isDeck(i + 1)) continue;
          const cx = (X[i] + X[i + 1]) / 2, cz = (Z[i] + Z[i + 1]) / 2;
          if (nearJunction(cx, cz, 8.5)) continue;
          const ch = chunkOf(cx, cz);
          const o0 = hw - EDGE_IN - EDGE_W / 2, o1 = hw - EDGE_IN + EDGE_W / 2;
          const ya = (side > 0 ? yL[i] : yR[i]) + (LIFT_MARK - LIFT_ROAD), yb = (side > 0 ? yL[i + 1] : yR[i + 1]) + (LIFT_MARK - LIFT_ROAD);
          const q0 = ch.mark.vert(X[i] + side * MX[i] * o0, ya, Z[i] + side * MZ[i] * o0, whiteC);
          const q1 = ch.mark.vert(X[i] + side * MX[i] * o1, ya, Z[i] + side * MZ[i] * o1, whiteC);
          const q2 = ch.mark.vert(X[i + 1] + side * MX[i + 1] * o1, yb, Z[i + 1] + side * MZ[i + 1] * o1, whiteC);
          const q3 = ch.mark.vert(X[i + 1] + side * MX[i + 1] * o0, yb, Z[i + 1] + side * MZ[i + 1] * o0, whiteC);
          ch.mark.quad(q0, q1, q2, q3, true);
        }
      }
    }

    // ---- bridge fascia, parapets, piers (every stretch of road over water) ------------------------------------
    for (const [r0, r1] of runs) {
      if (S[r1] - S[r0] < 6) continue;
      stats.bridges++;
      if (modelled[(r0 + r1) >> 1]) continue;
      const fascia = C(0xa9aaa7), rail = C(0xe6e3dc);
      const lo = Math.max(0, r0 - 1), hi = Math.min(m - 1, r1 + 1);
      for (let i = lo; i < hi; i++) {
        const da = dk[i], db = dk[i + 1];
        for (const side of [1, -1]) {
          const e = hw + 0.25;
          const xa = X[i] + side * MX[i] * e, za = Z[i] + side * MZ[i] * e, xb = X[i + 1] + side * MX[i + 1] * e, zb = Z[i + 1] + side * MZ[i + 1] * e;
          const xia = X[i] + side * MX[i] * (e - 0.35), zia = Z[i] + side * MZ[i] * (e - 0.35);
          const xib = X[i + 1] + side * MX[i + 1] * (e - 0.35), zib = Z[i + 1] + side * MZ[i + 1] * (e - 0.35);
          // fascia under the deck edge
          let v = [bridgeAcc.vert(xa, da - 1.1, za, fascia), bridgeAcc.vert(xb, db - 1.1, zb, fascia), bridgeAcc.vert(xb, db, zb, fascia), bridgeAcc.vert(xa, da, za, fascia)];
          bridgeAcc.quad(v[0], v[1], v[2], v[3], false);
          // parapet: outer face, inner face, top
          v = [bridgeAcc.vert(xa, da, za, rail), bridgeAcc.vert(xb, db, zb, rail), bridgeAcc.vert(xb, db + 0.95, zb, rail), bridgeAcc.vert(xa, da + 0.95, za, rail)];
          bridgeAcc.quad(v[0], v[1], v[2], v[3], false);
          v = [bridgeAcc.vert(xia, da, zia, rail), bridgeAcc.vert(xib, db, zib, rail), bridgeAcc.vert(xib, db + 0.95, zib, rail), bridgeAcc.vert(xia, da + 0.95, zia, rail)];
          bridgeAcc.quad(v[0], v[1], v[2], v[3], false);
          v = [bridgeAcc.vert(xa, da + 0.95, za, rail), bridgeAcc.vert(xb, db + 0.95, zb, rail), bridgeAcc.vert(xib, db + 0.95, zib, rail), bridgeAcc.vert(xia, da + 0.95, zia, rail)];
          bridgeAcc.quad(v[0], v[1], v[2], v[3], false);
        }
        // underside slab so the deck reads as a solid structure from below
        const e = hw + 0.25;
        const v = [
          bridgeAcc.vert(X[i] + MX[i] * e, da - 1.1, Z[i] + MZ[i] * e, fascia), bridgeAcc.vert(X[i + 1] + MX[i + 1] * e, db - 1.1, Z[i + 1] + MZ[i + 1] * e, fascia),
          bridgeAcc.vert(X[i + 1] - MX[i + 1] * e, db - 1.1, Z[i + 1] - MZ[i + 1] * e, fascia), bridgeAcc.vert(X[i] - MX[i] * e, da - 1.1, Z[i] - MZ[i] * e, fascia),
        ];
        bridgeAcc.quad(v[0], v[1], v[2], v[3], false);
      }
      // piers every ~20 m over the water
      let nextPier = S[r0] + 8;
      for (let i = r0; i <= r1; i++) {
        if (S[i] < nextPier) continue;
        nextPier = S[i] + 20;
        const j = Math.min(m - 1, i + 1), jj = Math.max(0, i - 1);
        const rot = Math.atan2(Z[j] - Z[jj], X[j] - X[jj]);
        piers.push([X[i], Z[i], dk[i] - 1.1, -rot, width + 0.5]);
      }
    }

    // ---- street lights on the main roads ----------------------------------------------------------------------
    if (st.lamp && paved) {
      let side = hash1(wayNo * 101) < 0.5 ? 1 : -1;
      for (let s0 = 20; s0 < total - 8; s0 += 46) {
        const a = sampleAt(s0);
        side = -side;
        if (skip[a.i] || wet[a.i] || nearJunction(a.x, a.z, 9)) continue;
        const off = hw + kw + 0.9;
        const lx = a.x + side * a.mx * off, lz = a.z + side * a.mz * off;
        lamps.push([lx, landAt(lx, lz, dk[a.i]), lz, Math.atan2(-side * a.mz, side * a.mx)]);
      }
    }
  });

  // ---- materials + meshes ----------------------------------------------------------------------------------
  const surfMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.93, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  });
  const markMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.85, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10,
  });
  const group = new THREE.Group();
  group.name = 'roads';
  const tiles = [];
  for (const c of chunks.values()) {
    const tile = new THREE.Group();
    if (!c.surf.empty) { const m = new THREE.Mesh(c.surf.toGeometry(true), surfMat); m.renderOrder = 1; tile.add(m); }
    if (!c.mark.empty) { const m = new THREE.Mesh(c.mark.toGeometry(true), markMat); m.renderOrder = 2; tile.add(m); }
    tile.visible = false;
    group.add(tile);
    tiles.push({ tile, cx: c.cx, cz: c.cz });
  }
  if (!bridgeAcc.empty) {
    const bm = new THREE.Mesh(bridgeAcc.toGeometry(false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    group.add(bm);
  }
  const dm = new THREE.Object3D();
  if (piers.length) {
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, -0.5, 0);
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xb2b0a8, roughness: 0.9 }), piers.length);
    piers.forEach(([x, z, yTop, rot, across], i) => {
      const bottom = -4;
      dm.position.set(x, yTop, z); dm.rotation.set(0, rot, 0); dm.scale.set(1.5, Math.max(0.5, yTop - bottom), across); dm.updateMatrix();
      im.setMatrixAt(i, dm.matrix);
    });
    im.frustumCulled = false;
    group.add(im);
  }
  if (lamps.length) {
    const poleG = new THREE.CylinderGeometry(0.07, 0.11, 7.4, 5); poleG.translate(0, 3.7, 0);
    const headG = new THREE.BoxGeometry(1.5, 0.16, 0.42); headG.translate(0.55, 7.35, 0);
    const poles = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.7 }), lamps.length);
    const heads = new THREE.InstancedMesh(headG, new THREE.MeshBasicMaterial({ color: 0xfff1bf }), lamps.length);
    lamps.forEach(([x, y, z, rot], i) => {
      dm.position.set(x, y, z); dm.rotation.set(0, rot, 0); dm.scale.set(1, 1, 1); dm.updateMatrix();
      poles.setMatrixAt(i, dm.matrix); heads.setMatrixAt(i, dm.matrix);
    });
    poles.frustumCulled = heads.frustumCulled = false;
    group.add(poles, heads);
    stats.lamps = lamps.length;
  }
  scene.add(group);

  stats.km = +stats.km.toFixed(1);
  stats.tiles = tiles.length;
  return {
    active: true,
    stats,
    net, lamps,
    update(cam) {
      const r = ROAD_DRAW_RANGE + 710;
      for (const t of tiles) {
        const dx = t.cx - cam.x, dz = t.cz - cam.z;
        t.tile.visible = dx * dx + dz * dz < r * r;
      }
    },
  };
}
