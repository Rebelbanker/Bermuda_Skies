// Bermuda map baker — pure, dependency-free library (Node 18+ and browsers).
//
// Turns raw OpenStreetMap (Overpass `out geom` JSON) + Terrarium elevation tiles
// into the compact world files the game reads from data/:
//   cls      Uint8   land-cover class per 6 m cell   (0 = sea)
//   road     Uint8   road coverage 0..255 per 6 m cell
//   hgt      Int16   land elevation, centimetres, per 24 m cell
//   bathy    Uint8   sea depth, metres, per 100 m cell (wide area around the island)
//   buildings Float32 x7 [cx, cz, w, d, rot, height, type] per building
//   roads    Float32 vector road network: per way [nPts, kind, width, flags, x0, z0, x1, z1, ...]
//            kind: ROAD_KIND (0 primary … 6 track); flags: bit0 bridge, bit1 one-way, bit2 unpaved
// plus a JSON with the projection, grid specs, TXKF airport layout and landmarks.
//
// Map data © OpenStreetMap contributors (ODbL). Elevation: Mapzen/AWS Terrain Tiles.

export const CLS = {
  SEA: 0, LAND: 1, BEACH: 2, ROCK: 3, WOOD: 4, SCRUB: 5, GRASS: 6, FARM: 7,
  WET: 8, URBAN: 9, PAVE: 10, WATER: 11, GOLF: 12, AIRFIELD: 13,
};

export const GRID = { landRes: 6, hgtRes: 24, bathyRes: 100, bathyMargin: 16000 };

// ------------------------------------------------------------------ projection
export function makeProjection(lat0, lon0) {
  const p0 = lat0 * Math.PI / 180;
  const mLat = 111132.92 - 559.82 * Math.cos(2 * p0) + 1.175 * Math.cos(4 * p0);
  const mLon = (lat) => {
    const p = lat * Math.PI / 180;
    return 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p);
  };
  return {
    lat0, lon0, mLat,
    // x = east, z = SOUTH (three.js convention used by the game: -z is north)
    toXZ(lat, lon) { return [(lon - lon0) * mLon(lat), -(lat - lat0) * mLat]; },
    toLatLon(x, z) { const lat = lat0 - z / mLat; return [lat, lon0 + x / mLon(lat)]; },
  };
}

// ------------------------------------------------------------------ geometry helpers
export function polyArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** Join way fragments ([[lat,lon],...]) end-to-end into closed rings. */
export function joinSegments(segs) {
  const key = (p) => p[0].toFixed(7) + ',' + p[1].toFixed(7);
  const byEnd = new Map();
  const used = new Uint8Array(segs.length);
  const add = (k, i) => { let a = byEnd.get(k); if (!a) byEnd.set(k, a = []); a.push(i); };
  segs.forEach((s, i) => {
    if (s.length < 2) { used[i] = 1; return; }
    add(key(s[0]), i); add(key(s[s.length - 1]), i);
  });
  const rings = [], open = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const chain = segs[i].slice();
    let reversed = false;
    for (;;) {
      const first = key(chain[0]), last = key(chain[chain.length - 1]);
      if (first === last && chain.length >= 4) break;
      let found = -1;
      for (const j of byEnd.get(last) || []) if (!used[j]) { found = j; break; }
      if (found < 0) {
        if (!reversed) { chain.reverse(); reversed = true; continue; }
        break;
      }
      used[found] = 1;
      const s = segs[found];
      if (key(s[0]) === last) for (let k = 1; k < s.length; k++) chain.push(s[k]);
      else for (let k = s.length - 2; k >= 0; k--) chain.push(s[k]);
    }
    const closed = key(chain[0]) === key(chain[chain.length - 1]) && chain.length >= 4;
    (closed ? rings : open).push(chain);
  }
  return { rings, open };
}

/** Even-odd scanline fill. rings: [[px,py],...][] in pixel coords. fn(y, x0, x1) inclusive. */
export function fillEvenOdd(rings, W, H, fn) {
  let ymin = Infinity, ymax = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < ymin) ymin = p[1]; if (p[1] > ymax) ymax = p[1]; }
  const y0 = Math.max(0, Math.floor(ymin)), y1 = Math.min(H - 1, Math.ceil(ymax));
  if (!(y1 >= y0)) return;
  const rows = new Array(y1 - y0 + 1);
  for (const r of rings) {
    for (let i = 0, n = r.length; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n];
      let ax = a[0], ay = a[1], bx = b[0], by = b[1];
      if (ay === by) continue;
      if (ay > by) { [ax, bx] = [bx, ax]; [ay, by] = [by, ay]; }
      const ys = Math.max(y0, Math.ceil(ay - 0.5)), ye = Math.min(y1, Math.ceil(by - 0.5) - 1);
      for (let y = ys; y <= ye; y++) {
        const x = ax + (((y + 0.5) - ay) / (by - ay)) * (bx - ax);
        (rows[y - y0] || (rows[y - y0] = [])).push(x);
      }
    }
  }
  for (let k = 0; k < rows.length; k++) {
    const xs = rows[k];
    if (!xs) continue;
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xa = Math.max(0, Math.ceil(xs[i] - 0.5)), xb = Math.min(W - 1, Math.ceil(xs[i + 1] - 0.5) - 1);
      if (xb >= xa) fn(y0 + k, xa, xb);
    }
  }
}

/** Squared-free Euclidean distance transform (Felzenszwalb). Returns distance in cells to nearest mask==1 cell. */
export function edt(mask, w, h) {
  const INF = 1e20;
  const f = new Float32Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = mask[i] ? 0 : INF;
  const n = Math.max(w, h);
  const v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n), col = new Float64Array(n);
  const pass = (len, get, set) => {
    for (let i = 0; i < len; i++) col[i] = get(i);
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s;
      for (;;) {
        const p = v[k];
        s = ((col[q] + q * q) - (col[p] + p * p)) / (2 * q - 2 * p);
        if (s <= z[k]) k--; else break;
        if (k < 0) { k = 0; break; }
      }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      d[q] = (q - p) * (q - p) + col[p];
    }
    for (let i = 0; i < len; i++) set(i, d[i]);
  };
  for (let x = 0; x < w; x++) pass(h, (y) => f[y * w + x], (y, val) => { f[y * w + x] = val; });
  for (let y = 0; y < h; y++) pass(w, (x) => f[y * w + x], (x, val) => { f[y * w + x] = val; });
  for (let i = 0; i < f.length; i++) f[i] = Math.sqrt(f[i]);
  return f;
}

// ------------------------------------------------------------------ PNG decode (8-bit, non-interlaced)
async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodePNG(input) {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let p = 8, w = 0, h = 0, bd = 0, ct = 0, il = 0, plte = null;
  const idat = [];
  while (p + 8 <= u8.length) {
    const len = dv.getUint32(p);
    const type = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); bd = u8[p + 16]; ct = u8[p + 17]; il = u8[p + 20]; }
    else if (type === 'IDAT') idat.push(u8.subarray(p + 8, p + 8 + len));
    else if (type === 'PLTE') plte = u8.subarray(p + 8, p + 8 + len);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || il !== 0) throw new Error(`unsupported PNG (bitDepth ${bd}, interlace ${il})`);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct];
  if (!ch) throw new Error('unsupported PNG colour type ' + ct);
  let total = 0; for (const c of idat) total += c.length;
  const z = new Uint8Array(total); let o = 0;
  for (const c of idat) { z.set(c, o); o += c.length; }
  const raw = await inflate(z);
  const stride = w * ch, out = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i];
      const a = i >= ch ? out[dst + i - ch] : 0;
      const b = y > 0 ? out[up + i] : 0;
      const c = (i >= ch && y > 0) ? out[up + i - ch] : 0;
      let v;
      switch (ft) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        default: { // Paeth
          const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
          v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
        }
      }
      out[dst + i] = v & 255;
    }
  }
  if (ct === 3 && plte) {
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) { const k = out[i] * 3; rgb[i * 3] = plte[k]; rgb[i * 3 + 1] = plte[k + 1]; rgb[i * 3 + 2] = plte[k + 2]; }
    return { width: w, height: h, channels: 3, data: rgb };
  }
  return { width: w, height: h, channels: ch, data: out };
}

/** Terrarium PNG -> Float32Array(256*256) of elevation in metres. */
export async function decodeTerrarium(bytes) {
  const img = await decodePNG(bytes);
  const n = img.width * img.height, e = new Float32Array(n), c = img.channels, d = img.data;
  for (let i = 0; i < n; i++) e[i] = d[i * c] * 256 + d[i * c + 1] + d[i * c + 2] / 256 - 32768;
  return { width: img.width, height: img.height, e };
}

// ------------------------------------------------------------------ Web-Mercator tile sampler
export function makeTileSampler(tiles, z) {
  const map = new Map();
  for (const t of tiles) map.set(`${t.x},${t.y}`, t);
  const N = 256 * 2 ** z;
  const px = (lon) => (lon + 180) / 360 * N;
  const py = (lat) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N; };
  const get = (gx, gy) => {
    const t = map.get(`${Math.floor(gx / 256)},${Math.floor(gy / 256)}`);
    return t ? t.e[(gy - Math.floor(gy / 256) * 256) * 256 + (gx - Math.floor(gx / 256) * 256)] : NaN;
  };
  return {
    sample(lat, lon) {
      const x = px(lon) - 0.5, y = py(lat) - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const a = get(x0, y0), b = get(x0 + 1, y0), c = get(x0, y0 + 1), d = get(x0 + 1, y0 + 1);
      if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(c) || Number.isNaN(d)) return NaN;
      return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    },
  };
}

export function tileRange(z, s, w, n, e) {
  const N = 2 ** z;
  const tx = (lon) => Math.floor((lon + 180) / 360 * N);
  const ty = (lat) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * N);
  const out = [];
  for (let x = tx(w); x <= tx(e); x++) for (let y = ty(n); y <= ty(s); y++) out.push({ z, x, y });
  return out;
}

// ------------------------------------------------------------------ OSM parsing
const pts = (geom, proj) => geom.map((p) => proj.toXZ(p.lat, p.lon));
const ll = (geom) => geom.map((p) => [p.lat, p.lon]);

function classifyLand(t) {
  const n = t.natural, lu = t.landuse, le = t.leisure;
  if (n === 'wood' || lu === 'forest') return { c: CLS.WOOD, rank: 5 };
  if (n === 'scrub' || n === 'heath') return { c: CLS.SCRUB, rank: 3 };
  if (n === 'wetland' || n === 'mangrove') return { c: CLS.WET, rank: 6 };
  if (n === 'beach' || n === 'sand') return { c: CLS.BEACH, rank: 8 };
  if (n === 'bare_rock' || n === 'rock' || n === 'cliff' || n === 'scree' || lu === 'quarry') return { c: CLS.ROCK, rank: 9 };
  if (n === 'water' || lu === 'reservoir' || lu === 'basin') return { c: CLS.WATER, rank: 10 };
  if (le === 'golf_course') return { c: CLS.GOLF, rank: 7 };
  if (n === 'grassland' || n === 'fell' || lu === 'meadow' || lu === 'grass' || lu === 'village_green' ||
      lu === 'recreation_ground' || lu === 'flowerbed' || lu === 'greenfield' || lu === 'cemetery' ||
      le === 'park' || le === 'garden' || le === 'common' || le === 'pitch' || le === 'playground' ||
      le === 'recreation_ground') return { c: CLS.GRASS, rank: 2 };
  if (lu === 'farmland' || lu === 'orchard' || lu === 'vineyard' || lu === 'allotments' ||
      lu === 'plant_nursery' || lu === 'greenhouse_horticulture' || lu === 'farmyard') return { c: CLS.FARM, rank: 1 };
  if (lu === 'residential' || lu === 'commercial' || lu === 'industrial' || lu === 'retail' ||
      lu === 'institutional' || lu === 'construction' || lu === 'brownfield' || lu === 'port' ||
      lu === 'railway' || lu === 'garages' || lu === 'military' || lu === 'civic_admin') return { c: CLS.URBAN, rank: 4 };
  if (t.amenity === 'parking') return { c: CLS.PAVE, rank: 11 };
  if (t.aeroway === 'aerodrome') return { c: CLS.AIRFIELD, rank: 2.5 };
  return null;
}

/** ways + relations (Overpass `out geom`) -> [{c, rank, area, rings:[[x,z]...][]}] */
export function parseLandcover(ways, rels, proj) {
  const out = [];
  for (const e of ways) {
    if (e.type !== 'way' || !e.geometry || e.geometry.length < 4) continue;
    const k = classifyLand(e.tags || {});
    if (!k) continue;
    const g = e.geometry;
    if (g[0].lat !== g[g.length - 1].lat || g[0].lon !== g[g.length - 1].lon) continue; // not an area
    const ring = pts(g, proj);
    out.push({ ...k, area: polyArea(ring), rings: [ring] });
  }
  for (const e of rels) {
    if (e.type !== 'relation' || !e.members) continue;
    const k = classifyLand(e.tags || {});
    if (!k) continue;
    const outer = [], inner = [];
    for (const m of e.members) {
      if (m.type !== 'way' || !m.geometry) continue;
      (m.role === 'inner' ? inner : outer).push(ll(m.geometry));
    }
    const rings = [...joinSegments(outer).rings, ...joinSegments(inner).rings]
      .map((r) => r.map((p) => proj.toXZ(p[0], p[1])));
    if (!rings.length) continue;
    out.push({ ...k, area: Math.max(...rings.map(polyArea)), rings });
  }
  out.sort((a, b) => a.rank - b.rank || b.area - a.area);
  return out;
}

const HW_WIDTH = {
  motorway: 9, trunk: 9, primary: 8, secondary: 7, tertiary: 6.2, unclassified: 5.5, residential: 5,
  living_street: 4.5, road: 5, service: 3.2, track: 2.6,
  motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 5.6, tertiary_link: 5.2,
};
// 0 primary · 1 secondary · 2 tertiary · 3 unclassified · 4 residential · 5 service · 6 track / unpaved
export const ROAD_KIND = {
  motorway: 0, trunk: 0, primary: 0, motorway_link: 0, trunk_link: 0, primary_link: 0,
  secondary: 1, secondary_link: 1, tertiary: 2, tertiary_link: 2, unclassified: 3, road: 3,
  residential: 4, living_street: 4, service: 5, track: 6,
};
const UNPAVED = new Set(['unpaved', 'dirt', 'ground', 'gravel', 'fine_gravel', 'grass', 'grass_paver', 'sand', 'earth', 'mud']);

export function parseRoads(ways, proj) {
  const seen = new Set(), out = [];
  for (const e of ways) {
    if (e.type !== 'way' || !e.geometry || seen.has(e.id)) continue;
    seen.add(e.id);
    const t = e.tags || {};
    let w = HW_WIDTH[t.highway];
    if (!w) continue;
    if (t.tunnel === 'yes' || t.tunnel === 'building_passage' || t.covered === 'yes') continue;   // not visible from the air
    const oneway = t.oneway === 'yes' || t.oneway === '-1' || t.junction === 'roundabout';
    if (oneway && w > 4) w *= 0.88;
    const unpaved = UNPAVED.has(t.surface) || (t.highway === 'track' && !t.surface) ? 1 : 0;
    const bridge = t.bridge && t.bridge !== 'no' ? 1 : 0;
    const kind = unpaved && ROAD_KIND[t.highway] === 5 ? 6 : ROAD_KIND[t.highway];
    out.push({ w, kind, flags: bridge | (oneway ? 2 : 0) | (unpaved ? 4 : 0), pts: pts(e.geometry, proj) });
  }
  return out;
}

/** Pack parsed roads into one Float32Array: [nPts, kind, width, flags, x, z, x, z, …] per way. */
export function packRoads(roads) {
  let n = 0;
  for (const r of roads) n += 4 + r.pts.length * 2;
  const a = new Float32Array(n);
  let o = 0;
  for (const r of roads) {
    a[o++] = r.pts.length; a[o++] = r.kind; a[o++] = r.w; a[o++] = r.flags;
    for (const [x, z] of r.pts) { a[o++] = x; a[o++] = z; }
  }
  return a;
}

// building type codes
export const BT = { HOUSE: 0, COMMERCIAL: 1, INDUSTRIAL: 2, CIVIC: 3, AIRPORT: 4, SHED: 5 };

function obb(points) {
  // minimum-area oriented bounding rectangle (rotating-edge search)
  let best = null;
  const n = points.length - 1; // closed ring: last == first
  for (let i = 0; i < n; i++) {
    const dx = points[i + 1][0] - points[i][0], dz = points[i + 1][1] - points[i][1];
    const len = Math.hypot(dx, dz);
    if (len < 0.3) continue;
    const ux = dx / len, uz = dz / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const u = points[k][0] * ux + points[k][1] * uz, v = -points[k][0] * uz + points[k][1] * ux;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const cu = (best.u0 + best.u1) / 2, cv = (best.v0 + best.v1) / 2;
  return {
    cx: cu * best.ux - cv * best.uz, cz: cu * best.uz + cv * best.ux,
    w: best.u1 - best.u0, d: best.v1 - best.v0, rot: Math.atan2(best.uz, best.ux),
  };
}

export function parseBuildings(ways, proj) {
  const seen = new Set(), out = [];
  for (const e of ways) {
    if (e.type !== 'way' || !e.geometry || e.geometry.length < 4 || seen.has(e.id)) continue;
    seen.add(e.id);
    const t = e.tags || {};
    const ring = pts(e.geometry, proj);
    const o = obb(ring);
    if (!o) continue;
    const area = polyArea(ring);
    if (area < 7) continue;
    const b = t.building || 'yes';
    let type = BT.HOUSE;
    if (t.aeroway === 'terminal' || t.aeroway === 'hangar' || b === 'hangar' || b === 'transportation') type = BT.AIRPORT;
    else if (/^(commercial|retail|office|hotel|supermarket|apartments|dormitory|kiosk)$/.test(b)) type = BT.COMMERCIAL;
    else if (/^(industrial|warehouse|factory|service|storage_tank|silo)$/.test(b)) type = BT.INDUSTRIAL;
    else if (/^(church|cathedral|chapel|school|university|hospital|civic|public|government|fort|castle|stadium|religious|mosque|synagogue|temple)$/.test(b)) type = BT.CIVIC;
    else if (/^(garage|garages|shed|roof|carport|hut|greenhouse|cabin|barn|stable|boathouse)$/.test(b) || area < 28) type = BT.SHED;
    else if (b === 'yes' && area > 350) type = BT.COMMERCIAL;
    let h = parseFloat(t.height);
    if (!(h > 0)) {
      const lv = parseFloat(t['building:levels']);
      if (lv > 0) h = lv * 3.1 + 0.6;
    }
    if (!(h > 0)) {
      if (type === BT.SHED) h = 2.8;
      else if (area < 70) h = 4.2;
      else if (area < 180) h = 5.4;
      else if (area < 400) h = 6.5;
      else h = type === BT.COMMERCIAL ? 11 : type === BT.INDUSTRIAL ? 8 : 7;
      if (type === BT.AIRPORT) h = Math.max(h, 9);
    }
    out.push([o.cx, o.cz, o.w, o.d, o.rot, Math.min(h, 80), type]);
  }
  return out;
}

export function parseCoast(ways, proj) {
  const segs = ways.filter((e) => e.type === 'way' && e.geometry).map((e) => ll(e.geometry));
  const { rings, open } = joinSegments(segs);
  return { rings: rings.map((r) => r.map((p) => proj.toXZ(p[0], p[1]))), open: open.length };
}

/** TXKF extraction. Everything returned in game metres. */
export function parseAirport(els, proj) {
  const P = (g) => proj.toXZ(g.lat, g.lon);
  const out = {
    ele: 3.7, runway: null, displaced: [], stopways: [], taxiways: [], taxilanes: [], aprons: [],
    parking: [], gates: [], hold: [], als: [], tower: null, navaids: [], jetBridges: [], boundary: [],
  };
  for (const e of els) {
    const t = e.tags || {};
    if (e.type === 'node') {
      const p = proj.toXZ(e.lat, e.lon);
      if (t.navigationaid === 'als') out.als.push(p);
      else if (t.aeroway === 'holding_position') out.hold.push([p[0], p[1], t.direction || '']);
      else if (t.aeroway === 'gate') out.gates.push(p);
      else if (t.aeroway === 'tower' || t['tower:type'] === 'air_traffic_control') out.tower = p;
      else if (t.navigationaid || t['beacon:frequency']) out.navaids.push(p);
      continue;
    }
    if (e.type === 'way' && e.geometry) {
      const line = e.geometry.map(P);
      const w = parseFloat(t.width);
      if (t.aeroway === 'runway' && t.runway === 'displaced_threshold') out.displaced.push({ pts: line });
      else if (t.aeroway === 'runway') out.runway = { pts: line, width: w || 46, ref: t.ref || '12/30', length: parseFloat(t.length) || 0 };
      else if (t.aeroway === 'stopway') out.stopways.push({ pts: line });
      else if (t.aeroway === 'taxiway') out.taxiways.push({ pts: line, ref: t.ref || '' });
      else if (t.aeroway === 'taxilane') out.taxilanes.push({ pts: line });
      else if (t.aeroway === 'apron') out.aprons.push({ ring: line });
      else if (t.aeroway === 'parking_position') out.parking.push({ pts: line });
      else if (t.aeroway === 'jet_bridge') out.jetBridges.push({ pts: line });
    }
    if (e.type === 'relation' && t.aeroway === 'aerodrome' && e.members) {
      const outer = e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => ll(m.geometry));
      const inner = e.members.filter((m) => m.role === 'inner' && m.geometry).map((m) => ll(m.geometry));
      for (const r of [...joinSegments(outer).rings, ...joinSegments(inner).rings]) out.boundary.push(r.map((p) => proj.toXZ(p[0], p[1])));
      const ele = parseFloat(t.ele);
      if (ele > 0) out.eleOSM = ele;
    }
  }
  return out;
}

export function parseLandmarks(els, proj) {
  const out = [];
  for (const e of els) {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null) continue;
    const [x, z] = proj.toXZ(lat, lon);
    const kind = t.man_made === 'lighthouse' ? 'lighthouse' : t.man_made;
    let h = parseFloat(t.height);
    if (!(h > 0)) h = kind === 'lighthouse' ? 30 : kind === 'chimney' ? 30 : kind === 'water_tower' ? 20 : 25;
    out.push({ kind, x, z, h });
  }
  return out;
}

// ------------------------------------------------------------------ rasteriser helpers
function paintRoad(road, W, H, line, hw) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - hw - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + hw + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - hw - 1)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + hw + 1));
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        let t = l2 > 0 ? (px * dx + py * dy) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - t * dx, ey = py - t * dy;
        const d = Math.sqrt(ex * ex + ey * ey);
        const cov = Math.max(0, Math.min(1, hw + 0.5 - d));
        if (cov > 0) {
          const v = Math.round(cov * 255), idx = y * W + x;
          if (v > road[idx]) road[idx] = v;
        }
      }
    }
  }
}

function lineStrip(line, halfW) {
  // polygon (one ring) around a polyline, mitre-free: union of per-segment quads painted separately
  const quads = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * halfW, nz = dx / l * halfW;
    quads.push([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]]);
  }
  return quads;
}

// ------------------------------------------------------------------ the bake
/**
 * raw: { coast, landWays, landRels, buildings: [...], roads: [...], airport, landmarks }  (Overpass element arrays)
 * dem: { z13: [{x,y,e}], z10: [{x,y,e}] } decoded Terrarium tiles
 */
export function bakeWorld(raw, dem, opts = {}) {
  const log = opts.log || (() => {});

  // --- origin = middle of the TXKF runway ---------------------------------
  const rwEl = raw.airport.find((e) => e.type === 'way' && e.tags && e.tags.aeroway === 'runway' && e.tags.runway !== 'displaced_threshold');
  const dtEl = raw.airport.find((e) => e.type === 'way' && e.tags && e.tags.runway === 'displaced_threshold');
  if (!rwEl) throw new Error('TXKF runway not found in OSM data');
  const gA = (dtEl ? dtEl.geometry[0] : rwEl.geometry[0]);
  const gB = rwEl.geometry[rwEl.geometry.length - 1];
  const lat0 = (gA.lat + gB.lat) / 2, lon0 = (gA.lon + gB.lon) / 2;
  const proj = makeProjection(lat0, lon0);

  // --- coast -> land mask ---------------------------------------------------
  const coast = parseCoast(raw.coast, proj);
  log(`coast rings: ${coast.rings.length} (open fragments: ${coast.open})`);
  let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
  for (const r of coast.rings) for (const [x, z] of r) {
    if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (z < zmin) zmin = z; if (z > zmax) zmax = z;
  }
  const M = 300, res = GRID.landRes;
  xmin = Math.floor((xmin - M) / 24) * 24; zmin = Math.floor((zmin - M) / 24) * 24;
  xmax = Math.ceil((xmax + M) / 24) * 24; zmax = Math.ceil((zmax + M) / 24) * 24;
  const W = Math.round((xmax - xmin) / res), H = Math.round((zmax - zmin) / res);
  const toPx = (r) => r.map(([x, z]) => [(x - xmin) / res, (z - zmin) / res]);
  const land = new Uint8Array(W * H);
  fillEvenOdd(coast.rings.map(toPx), W, H, (y, xa, xb) => { land.fill(1, y * W + xa, y * W + xb + 1); });
  let landPx = 0; for (let i = 0; i < land.length; i++) landPx += land[i];
  log(`raster ${W}x${H} @${res} m; land ${(landPx * res * res / 1e6).toFixed(1)} km²`);

  // --- land cover ----------------------------------------------------------
  const cls = new Uint8Array(W * H);
  for (let i = 0; i < cls.length; i++) cls[i] = land[i] ? CLS.LAND : CLS.SEA;
  const lc = parseLandcover(raw.landWays, raw.landRels, proj);
  const paint = (rings, c, always) => {
    fillEvenOdd(rings.map(toPx), W, H, (y, xa, xb) => {
      const base = y * W;
      for (let x = xa; x <= xb; x++) if (always || land[base + x]) cls[base + x] = c;
    });
  };
  for (const item of lc) paint(item.rings, item.c, false);
  // --- airport -------------------------------------------------------------
  const ap = parseAirport(raw.airport, proj);
  const pave = (rings) => paint(rings, CLS.PAVE, true);
  for (const a of ap.aprons) pave([a.ring]);
  const stripPave = (line, w) => { for (const q of lineStrip(line, w / 2)) pave([q]); };
  if (ap.runway) {
    const rw = [...(ap.displaced[0] ? ap.displaced[0].pts : []), ...ap.runway.pts];
    stripPave(rw, ap.runway.width);
  }
  for (const s of ap.stopways) stripPave(s.pts, 46);
  for (const tw of ap.taxiways) stripPave(tw.pts, 23);
  for (const tl of ap.taxilanes) stripPave(tl.pts, 15);

  // --- roads ---------------------------------------------------------------
  const road = new Uint8Array(W * H);
  const roads = parseRoads(raw.roads, proj);
  for (const r of roads) paintRoad(road, W, H, toPx(r.pts), Math.max(0.5, r.w / res / 2));
  const roadVec = packRoads(roads);
  log(`roads: ${roads.length} ways, ${(roadVec.length * 4 / 1024).toFixed(0)} KB vector layer`);

  // --- buildings -----------------------------------------------------------
  const bl = parseBuildings(raw.buildings, proj);
  const buildings = new Float32Array(bl.length * 7);
  bl.forEach((b, i) => buildings.set(b, i * 7));
  log(`buildings: ${bl.length}`);

  // --- landmarks -----------------------------------------------------------
  const landmarks = parseLandmarks(raw.landmarks, proj);

  // --- height grid ---------------------------------------------------------
  const hres = GRID.hgtRes, HW = Math.round((xmax - xmin) / hres), HH = Math.round((zmax - zmin) / hres);
  const hgt = new Int16Array(HW * HH);
  const s13 = makeTileSampler(dem.z13, 13);
  const hmask = new Uint8Array(HW * HH);
  for (let j = 0; j < HH; j++) {
    for (let i = 0; i < HW; i++) {
      const x = xmin + (i + 0.5) * hres, z = zmin + (j + 0.5) * hres;
      // land fraction in this cell from the 6 m mask (4x4 block)
      const px0 = Math.floor((x - xmin) / res - 2), py0 = Math.floor((z - zmin) / res - 2);
      let n = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) {
        const xx = px0 + dx, yy = py0 + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && land[yy * W + xx]) n++;
      }
      hmask[j * HW + i] = n >= 8 ? 1 : 0;
      const [lat, lon] = proj.toLatLon(x, z);
      let h = s13.sample(lat, lon);
      if (!Number.isFinite(h)) h = 0;
      hgt[j * HW + i] = Math.round(Math.max(h, 0) * 100);
    }
  }
  // fill land cells whose DEM says <=0 with the mean of their land neighbours (avoid pits at the shore)
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 1; j < HH - 1; j++) for (let i = 1; i < HW - 1; i++) {
      const k = j * HW + i;
      if (hmask[k] && hgt[k] < 30) {
        let s = 0, n = 0;
        for (const o of [-1, 1, -HW, HW]) if (hmask[k + o] && hgt[k + o] >= 30) { s += hgt[k + o]; n++; }
        if (n) hgt[k] = Math.round(s / n);
      }
    }
  }
  // flatten the airport: blend to field elevation within ~120 m of the pavement
  {
    const pm = new Uint8Array(HW * HH);
    for (let j = 0; j < HH; j++) for (let i = 0; i < HW; i++) {
      let hit = 0;
      const cx = Math.floor(((i + 0.5) * hres) / res), cy = Math.floor(((j + 0.5) * hres) / res);
      for (let dy = 0; dy < 4 && !hit; dy++) for (let dx = 0; dx < 4; dx++) {
        const xx = cx - 2 + dx, yy = cy - 2 + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && cls[yy * W + xx] === CLS.PAVE) { hit = 1; break; }
      }
      pm[j * HW + i] = hit;
    }
    // only pavement near the runway counts (parking lots elsewhere must not flatten the island)
    const cxc = Math.round((0 - xmin) / hres), czc = Math.round((0 - zmin) / hres);
    const lim = Math.round(3600 / hres);
    for (let j = 0; j < HH; j++) for (let i = 0; i < HW; i++) {
      if (Math.abs(i - cxc) > lim || Math.abs(j - czc) > lim * 0.6) pm[j * HW + i] = 0;
    }
    const dist = edt(pm, HW, HH);
    const e = Math.round(ap.ele * 100);
    for (let k = 0; k < hgt.length; k++) {
      const d = dist[k] * hres;
      if (d < 170) {
        const t = d < 70 ? 1 : 1 - (d - 70) / 100;
        const s = t * t * (3 - 2 * t);
        hgt[k] = Math.round(hgt[k] * (1 - s) + e * s);
        if (s > 0.99) hmask[k] = hmask[k] || 0;
      }
    }
  }

  // --- bathymetry ------------------------------------------------------------
  const bres = GRID.bathyRes, bm = GRID.bathyMargin;
  const bx0 = Math.floor((xmin - bm) / bres) * bres, bz0 = Math.floor((zmin - bm) / bres) * bres;
  const BW = Math.ceil((xmax + bm - bx0) / bres), BH = Math.ceil((zmax + bm - bz0) / bres);
  const bathy = new Uint8Array(BW * BH);
  const s10 = makeTileSampler(dem.z10, 10);
  for (let j = 0; j < BH; j++) for (let i = 0; i < BW; i++) {
    const [lat, lon] = proj.toLatLon(bx0 + (i + 0.5) * bres, bz0 + (j + 0.5) * bres);
    const e = s10.sample(lat, lon);
    bathy[j * BW + i] = Number.isFinite(e) && e < 0 ? Math.min(255, Math.round(-e)) : (Number.isFinite(e) ? 0 : 255);
  }

  // --- stats ---------------------------------------------------------------
  const counts = new Array(14).fill(0);
  for (let i = 0; i < cls.length; i++) counts[cls[i]]++;
  const names = Object.keys(CLS);
  const stats = {};
  names.forEach((n) => { stats[n] = +(counts[CLS[n]] * res * res / 1e6).toFixed(2); });

  // --- runway frame ------------------------------------------------------------
  let runway = null;
  if (ap.runway) {
    const full = [...(ap.displaced[0] ? ap.displaced[0].pts : []), ...ap.runway.pts];
    const a = full[0], b = full[full.length - 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const hdg = (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI + 360) % 360;
    const thr12 = ap.runway.pts[0], thr30 = ap.runway.pts[ap.runway.pts.length - 1];
    runway = { a, b, length: len, headingDeg: hdg, width: ap.runway.width, ref: ap.runway.ref, thr12, thr30 };
  }

  const meta = {
    version: 1,
    origin: { lat: lat0, lon: lon0 }, projection: { mLat: proj.mLat },
    land: { xmin, zmin, res, w: W, h: H },
    hgt: { xmin, zmin, res: hres, w: HW, h: HH, unit: 0.01 },
    bathy: { xmin: bx0, zmin: bz0, res: bres, w: BW, h: BH },
    buildings: bl.length,
    airport: { ...ap, runway: runway ? { ...runway, rawPts: ap.runway.pts } : null, boundary: ap.boundary },
    landmarks,
    stats: { landKm2: +(landPx * res * res / 1e6).toFixed(2), classKm2: stats, roads: roads.length, roadKm: +(roads.reduce((a, r) => a + r.pts.reduce((l, p, i) => i ? l + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0, 0), 0) / 1000).toFixed(1), buildings: bl.length },
  };
  return { meta, layers: { cls, road, roads: roadVec, hgt, bathy, buildings } };
}
