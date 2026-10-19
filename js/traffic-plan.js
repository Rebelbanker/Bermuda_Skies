// Traffic on Bermuda's main roads (South Road, Middle Road, North Shore Road ... the primary and secondary ways, not the side
// streets). Pure simulation (no THREE), unit-tested in test/traffic.test.mjs; the vehicle models are in traffic.js.
//
// Vehicles keep to the LEFT, follow the one ahead, slow for bends, turn at junctions between main roads and turn round at dead
// ends. Buses (the pink and blue ones) stop for a while every few hundred metres. Bermuda's limit is 35 km/h (21 mph), so
// everything is slow: cars 6.5-9.5 m/s, scooters a little quicker, buses 6.5-8.5.

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TYPES = {
  car: { len: 3.9, wid: 1.65, vmin: 6.3, vmax: 9.6, share: 0.58 },
  scooter: { len: 1.8, wid: 0.65, vmin: 7.0, vmax: 10.2, share: 0.34 },
  bus: { len: 10.5, wid: 2.4, vmin: 6.3, vmax: 8.6, share: 0.045 },
  van: { len: 4.6, wid: 1.75, vmin: 6.0, vmax: 9.0, share: 0.035 },
};
export const TYPE_NAMES = ['car', 'scooter', 'bus', 'van'];
export const FREE_LEN = 160;          // ways shorter than this (m) are links between main roads: vehicles pass through without queuing
const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

/** @param netWays the `net` array from buildRoads (resampled centre lines with heights). */
export function buildNetwork(netWays) {
  const ways = [], nodes = new Map();
  const key = (x, z) => x.toFixed(2) + ',' + z.toFixed(2);
  for (const nw of netWays) {
    const n = nw.n, tx = new Float32Array(n), tz = new Float32Array(n), vmax = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const dx = nw.X[b] - nw.X[a], dz = nw.Z[b] - nw.Z[a], l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
      const dth = Math.abs(wrapPi(Math.atan2(tx[b], tz[b]) - Math.atan2(tx[a], tz[a])));
      const ds = Math.max(1, nw.S[b] - nw.S[a]), kappa = dth / ds;
      vmax[i] = kappa < 1e-4 ? 99 : Math.max(3.2, Math.sqrt(2.2 / kappa));          // 2.2 m/s^2 of sideways acceleration
    }
    const w = { id: nw.id, kind: nw.kind, n, X: nw.X, Z: nw.Z, S: nw.S, H0: nw.H0, dH: nw.dH, tx, tz, vmax, hw: nw.width / 2, oneway: nw.oneway, len: nw.S[n - 1], junc: new Array(n).fill(null), vehicles: [[], []] };
    ways.push(w);
  }
  ways.forEach((w, wi) => {
    for (let i = 0; i < w.n; i++) {
      const k = key(w.X[i], w.Z[i]);
      let a = nodes.get(k); if (!a) nodes.set(k, a = []);
      a.push([wi, i]);
    }
  });
  let junctions = 0;
  for (const a of nodes.values()) {
    if (a.length < 2) continue;
    for (const [wi, i] of a) {
      const alts = a.filter(([wj, j]) => wj !== wi);
      if (alts.length) { ways[wi].junc[i] = alts; junctions++; }
    }
  }
  let km = 0; for (const w of ways) km += w.len / 1000;
  return { ways, nodes, stats: { ways: ways.length, km, junctions } };
}

/**
 * @param net from buildNetwork; @param opts { seed, count, rng }
 * @returns { vehicles, update(dt), stats }
 */
export function createTraffic(net, { seed = 3, count = 700, perKm = 7 } = {}) {
  const rng = mulberry32(seed);
  const ways = net.ways;
  const total = ways.reduce((a, w) => a + w.len, 0);
  const N = count > 0 ? count : Math.round(total / 1000 * perKm);
  const cum = []; let acc = 0; for (const w of ways) { acc += w.len; cum.push(acc); }
  const pickWay = () => { const r = rng() * acc; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return lo; };
  const vehicles = [];
  for (const w of ways) w.vehicles = [[], []];
  const laneOf = (v) => net.ways[v.way].vehicles[v.dir > 0 ? 0 : 1];
  const typePick = (u) => { let a = 0; for (const t of TYPE_NAMES) { a += TYPES[t].share; if (u < a) return t; } return 'car'; };

  const laneOffset = (w, v) => Math.min(w.hw - v.wid * 0.5 - 0.35, Math.max(1.0, w.hw * 0.5)) * (v.type === 'scooter' ? 1.12 : 1);
  function place(v) { const w = ways[v.way]; v.idx = Math.min(w.n - 2, Math.max(0, indexAt(w, v.s))); }
  function indexAt(w, s) { let lo = 0, hi = w.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (w.S[m] <= s) lo = m; else hi = m; } return lo; }

  // the seed order is shuffled by type already, so a prefix of the fleet has the same mix as the whole
  for (let i = 0; i < N; i++) {
    const type = typePick(rng()), T = TYPES[type];
    const v = { id: i, type, len: T.len * (type === 'car' ? 0.94 + rng() * 0.12 : 1), wid: T.wid, vd: T.vmin + (T.vmax - T.vmin) * rng(), v: 0, way: 0, dir: 1, s: 0, idx: 0, lat: 0, latT: 0, toStop: 250 + rng() * 500, dwell: 0, hue: rng(), hue2: rng(), hold: null, waitT: 0, ox: 0, oz: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, heading: 0, turned: 0 };
    let ok = false;
    for (let k = 0; k < 12 && !ok; k++) {
      v.way = pickWay(); const w = ways[v.way];
      v.dir = w.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
      v.s = 6 + rng() * Math.max(1, w.len - 12);
      ok = !w.vehicles[v.dir > 0 ? 0 : 1].some((o) => Math.abs(o.s - v.s) < (o.len + v.len) * 0.5 + 6);
    }
    place(v); v.v = v.vd * 0.8;
    const w = ways[v.way]; v.lat = v.latT = -v.dir * laneOffset(w, v);
    laneOf(v).push(v);
    vehicles.push(v);
  }
  const stats = { turns: 0, uturns: 0, stops: 0, N };

  function enter(v, wi, si, dirWanted) {          // move onto way wi at sample si
    const from = ways[v.way];
    from.vehicles[v.dir > 0 ? 0 : 1].splice(from.vehicles[v.dir > 0 ? 0 : 1].indexOf(v), 1);
    v.way = wi; const w = ways[wi];
    v.dir = dirWanted; v.s = w.S[si] + dirWanted * 0.05;         // a hair past the junction, so it is not crossed again at once
    place(v);
    w.vehicles[v.dir > 0 ? 0 : 1].push(v);
    // take up the new lane at once, and carry the difference in position as an offset that melts away (a cut through the junction)
    const ox0 = v.x, oz0 = v.z;
    v.lat = -v.dir * laneOffset(w, v); v.ox = 0; v.oz = 0;
    sample(w, v);
    v.ox = ox0 - v.x; v.oz = oz0 - v.z;
    if (Math.hypot(v.ox, v.oz) > 12) { v.ox = 0; v.oz = 0; }       // (a one-way start-over or a long jump is just a jump)
    v.x += v.ox; v.z += v.oz;
  }

  function sample(w, v) {                          // position and heading on the way at v.s with lateral offset v.lat
    const i = v.idx, a = w.S[i], b = w.S[i + 1], f = b > a ? Math.min(1, Math.max(0, (v.s - a) / (b - a))) : 0;
    const x = w.X[i] + (w.X[i + 1] - w.X[i]) * f, z = w.Z[i] + (w.Z[i + 1] - w.Z[i]) * f;
    let tx = w.tx[i] + (w.tx[i + 1] - w.tx[i]) * f, tz = w.tz[i] + (w.tz[i + 1] - w.tz[i]) * f;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;                       // +M side of the centre line (the right of the way's direction in the map)
    const h0 = w.H0[i] + (w.H0[i + 1] - w.H0[i]) * f, dh = w.dH[i] + (w.dH[i + 1] - w.dH[i]) * f;
    v.x = x + nx * v.lat + v.ox; v.z = z + nz * v.lat + v.oz;
    v.y = h0 + dh * (v.lat / w.hw) + 0.03;
    const sl = (w.H0[i + 1] - w.H0[i]) / Math.max(0.5, b - a);
    const dx = tx * v.dir, dz = tz * v.dir;
    v.heading = Math.atan2(dx, dz);
    v.pitch = Math.atan(sl * v.dir);
    return { tx: dx, tz: dz };
  }

  function step(v, dt) {
    if (v.hold !== null) { v.waitT += dt; v.v = 0; turnOrEnd(v, ways[v.way], v.hold); if (v.hold !== null) return; }
    const w = ways[v.way], p = v.dir;
    // ---- speed: desired, bends ahead, the vehicle in front, bus stops
    let vt = v.vd;
    const ia = Math.min(w.n - 1, Math.max(0, v.idx + (p > 0 ? 3 : -2)));
    vt = Math.min(vt, w.vmax[ia] * (v.type === 'bus' ? 0.85 : 1));
    const lane = w.vehicles[p > 0 ? 0 : 1];
    let gap = 1e9, lv = 0;
    for (const o of (w.len < FREE_LEN ? [] : lane)) {          // short links (slip roads, roundabout arms) are free-flowing: no queues form on them
      if (o === v) continue;
      const dc = (o.s - v.s) * p;                                   // centre to centre, positive when o is ahead (also when they overlap)
      if (dc < 0 || (dc === 0 && o.id > v.id)) continue;
      const g = dc - (o.len + v.len) * 0.5;
      if (g < gap) { gap = g; lv = o.v; }
    }
    if (gap < 40) vt = Math.min(vt, Math.max(0, lv + (gap - 3.5 - v.v * 0.9) * 0.5));
    if (v.type === 'bus') {
      // stops only on a proper stretch of road (not on a short link or at a junction), so one dwelling bus does not back up a junction
      const stopOK = w.len >= 220 && v.s > 45 && v.s < w.len - 45;
      if (v.dwell > 0) { v.dwell -= dt; vt = 0; }
      else if (stopOK) {
        if (v.toStop < 14) vt = Math.min(vt, Math.sqrt(2 * 1.6 * Math.max(0, v.toStop)) + 0.3);
        if (v.toStop <= 0.4) { v.dwell = 9 + rng() * 9; v.toStop = 350 + rng() * 550; stats.stops++; }
      } else if (v.toStop < 14) v.toStop = 14;              // keep going until the next proper stretch
    }
    // ---- at a way's end or a junction ahead: slow a little
    v.v += Math.max(-5.5 * dt, Math.min(2.0 * dt, vt - v.v));
    if (v.v < 0) v.v = 0;
    const ds = v.v * dt;
    if (v.type === 'bus') v.toStop -= ds;
    v.s += p * ds;
    // ---- crossing sample points: junction choices, the ends
    for (let guard = 0; guard < 4; guard++) {
      const cur = ways[v.way];
      if (v.dir > 0 && v.s >= cur.S[v.idx + 1] && v.idx + 1 <= cur.n - 1) {
        const si = v.idx + 1;
        if (si >= cur.n - 1) { if (turnOrEnd(v, cur, si)) break; }
        else { v.idx = si; if (cur.junc[si]) maybeTurn(v, cur, si); }
      } else if (v.dir < 0 && v.s <= cur.S[v.idx]) {
        const si = v.idx;
        if (si <= 0) { if (turnOrEnd(v, cur, 0)) break; }
        else { v.idx = si - 1; if (cur.junc[si]) maybeTurn(v, cur, si); }
      } else break;
    }
  }

  function options(w, si) {                          // ways this vehicle could go onto from sample si of w: [wayIdx, sampleIdx, dir]
    const out = [];
    for (const [wj, j] of w.junc[si] || []) {
      const o = ways[wj];
      if (j < o.n - 1) out.push([wj, j, 1]);                                      // leaving along the way
      if (j > 0 && !o.oneway) out.push([wj, j, -1]);
    }
    return out;
  }
  function room(wi, si, d, v) {                      // is there space to pull out onto way wi at sample si going direction d?
    const o = ways[wi], lane = o.vehicles[d > 0 ? 0 : 1], at = o.S[si];
    if (o.len < FREE_LEN) return true;
    for (const u of lane) {
      if (u === v) continue;
      if (Math.abs(u.s - at) < (u.len + v.len) * 0.5 + 7) return false;
    }
    return true;
  }
  function maybeTurn(v, w, si) {                      // mid-way junction: now and then turn onto the other main road (if there is room)
    if (rng() > 0.35) return;
    const opts = options(w, si).filter(([wj, j, d]) => room(wj, j, d, v));
    if (!opts.length) return;
    const [wj, j, d] = opts[Math.floor(rng() * opts.length)];
    enter(v, wj, j, d); v.turned++; stats.turns++;
  }
  // The end of a way: carry on onto another main road if there is one and there is room, else wait (up to 12 s), else turn round.
  function turnOrEnd(v, w, si) {
    const alive = options(w, si).filter(([wj]) => wj !== v.way);
    const free = alive.filter(([wj, j, d]) => room(wj, j, d, v));
    const hold = () => {                               // stop at the end of the way and try again next step
      v.hold = si; v.v = 0;
      v.s = si > 0 ? w.S[si] - 0.02 : w.S[0] + 0.02; v.idx = Math.min(w.n - 2, Math.max(0, si > 0 ? si - 1 : 0));
      return true;
    };
    if (free.length) { const [wj, j, d] = free[Math.floor(rng() * free.length)]; v.hold = null; v.waitT = 0; enter(v, wj, j, d); stats.turns++; return true; }
    if (alive.length) {
      if (v.waitT < 30) return hold();
      const [wj, j, d] = alive[Math.floor(rng() * alive.length)]; v.hold = null; v.waitT = 0; enter(v, wj, j, d); stats.turns++; return true;
    }
    // dead end: turn round (a one-way just starts again from its beginning)
    if (w.oneway) { v.hold = null; v.s = w.S[0] + 0.5; v.idx = 0; return true; }
    const nd = -v.dir, entry = si > 0 ? w.n - 1 : 0;
    const blocked = w.len >= FREE_LEN && w.vehicles[nd > 0 ? 0 : 1].some((u) => u !== v && Math.abs(u.s - w.S[entry]) < (u.len + v.len) * 0.5 + 7);
    if (blocked && v.waitT < 12) return hold();
    v.hold = null; v.waitT = 0;
    const lane = w.vehicles[v.dir > 0 ? 0 : 1]; lane.splice(lane.indexOf(v), 1);
    v.dir = nd; w.vehicles[v.dir > 0 ? 0 : 1].push(v);
    v.s = v.dir > 0 ? w.S[0] + 0.5 : w.S[w.n - 1] - 0.5; v.idx = Math.min(w.n - 2, Math.max(0, indexAt(w, v.s)));
    v.v = 0; stats.uturns++;
    return true;
  }

  const sim = {
    vehicles, stats, net, perKm,
    update(dt) {
      dt = Math.min(dt, 0.1);
      if (dt <= 0) return;
      for (const v of vehicles) {
        step(v, dt);
        const w = ways[v.way];
        v.idx = Math.min(w.n - 2, Math.max(0, v.idx));
        v.latT = -v.dir * laneOffset(w, v);
        v.lat += Math.max(-2.2 * dt, Math.min(2.2 * dt, v.latT - v.lat));
        if (v.ox !== 0 || v.oz !== 0) { const l = Math.hypot(v.ox, v.oz), k = Math.max(0, l - (1.5 + v.v * 0.7) * dt) / l; v.ox *= k; v.oz *= k; if (l < 0.02) { v.ox = 0; v.oz = 0; } }
        sample(w, v);
        // lean into bends (scooters), from how fast the heading is changing
        const prev = v.yaw, dyaw = wrapPi(v.heading - prev);
        v.yaw = prev + Math.max(-2.2 * dt, Math.min(2.2 * dt, dyaw));              // a turn-round swings through a second or so instead of snapping
        const dh = wrapPi(v.yaw - prev) / dt;
        v.roll += ((v.type === 'scooter' ? Math.max(-0.5, Math.min(0.5, -dh * v.v * 0.05)) : 0) - v.roll) * Math.min(1, dt * 4);
      }
    },
  };
  for (const v of vehicles) { const w = ways[v.way]; sample(w, v); v.yaw = v.heading; }
  return sim;
}
