// Traffic on Bermuda's main roads (South Road, Middle Road, North Shore Road ... the primary and secondary ways, not the side
// streets) and on all the streets of Hamilton, busiest on Front Street (see WANT). Pure simulation (no THREE), unit-tested in test/traffic.test.mjs; the vehicle models are in traffic.js.
//
// Vehicles keep to the LEFT, follow the one ahead, slow for bends, turn at junctions between main roads and turn round at dead
// ends. Buses (the pink and blue ones) stop for a while every few hundred metres. Bermuda's limit is 35 km/h (21 mph), so
// everything is slow: cars 6.5-9.5 m/s, scooters a little quicker, buses 6.5-8.5. Every vehicle also brakes for whatever is in its
// path at a junction. Drivers choose the road that is emptiest for its size, which keeps the town busy as they wander.

export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// share: of the traffic on the island's roads; town: of the traffic that starts in Hamilton
export const TYPES = {
  car: { len: 3.95, wid: 1.74, vmin: 6.3, vmax: 9.6, share: 0.51, town: 0.46 },
  scooter: { len: 1.88, wid: 0.68, vmin: 7.0, vmax: 10.2, share: 0.33, town: 0.31 },
  bus: { len: 10.6, wid: 2.4, vmin: 6.3, vmax: 8.6, share: 0.035, town: 0.035 },
  van: { len: 4.65, wid: 1.78, vmin: 6.0, vmax: 9.0, share: 0.04, town: 0.045 },
  taxi: { len: 4.55, wid: 1.8, vmin: 6.8, vmax: 9.6, share: 0.04, town: 0.09 },
  micro: { len: 2.25, wid: 1.25, vmin: 6.0, vmax: 8.6, share: 0.025, town: 0.035 },
  truck: { len: 5.75, wid: 1.95, vmin: 5.8, vmax: 8.2, share: 0.02, town: 0.025 },
};
export const TYPE_NAMES = Object.keys(TYPES);
/** the streets of Hamilton, and Front Street along the harbour (map metres) */
export const inTown = (x, z) => x > -10560 && x < -9230 && z > 7300 && z < 8110;
export const onFront = (x, z, kind) => kind <= 1 && x > -10260 && x < -9230 && z > 7812 && z < 8060;
/** vehicles per km wanted on a way */
export const WANT = { front: 150, townMain: 95, townStreet: 60, townLane: 24, near: 46, road: 25 };
function wantOf(kind, x, z) {
  if (onFront(x, z, kind)) return WANT.front;
  if (inTown(x, z)) return kind <= 1 ? WANT.townMain : kind === 2 ? WANT.townStreet : WANT.townLane;
  return Math.hypot(x + 9850, z - 7700) < 2600 ? WANT.near : WANT.road;
}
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
    const w = { id: nw.id, kind: nw.kind, n, X: nw.X, Z: nw.Z, S: nw.S, H0: nw.H0, dH: nw.dH, tx, tz, vmax, hw: nw.width / 2, oneway: nw.oneway, ring: nw.oneway && Math.hypot(nw.X[0] - nw.X[n - 1], nw.Z[0] - nw.Z[n - 1]) < 1, len: nw.S[n - 1], town: inTown(nw.X[n >> 1], nw.Z[n >> 1]), want: wantOf(nw.kind, nw.X[n >> 1], nw.Z[n >> 1]), junc: new Array(n).fill(null), vehicles: [[], []] };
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
  let km = 0, want = 0; for (const w of ways) { km += w.len / 1000; want += w.len / 1000 * w.want; }
  return { ways, nodes, stats: { ways: ways.length, km, junctions, want: Math.round(want) } };
}

/**
 * @param net from buildNetwork; @param opts { seed, count, rng }
 * @returns { vehicles, update(dt), stats }
 */
export function createTraffic(net, { seed = 3, count = 0 } = {}) {
  const rng = mulberry32(seed);
  const ways = net.ways;
  const N = count > 0 ? count : net.stats.want, busy = N / net.stats.want;
  const cum = []; let acc = 0; for (const w of ways) { acc += w.len * w.want; cum.push(acc); }
  const pickWay = () => { const r = rng() * acc; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return lo; };
  const vehicles = [];
  for (const w of ways) w.vehicles = [[], []];
  const laneOf = (v) => net.ways[v.way].vehicles[v.dir > 0 ? 0 : 1];
  const typePick = (u, town) => { let a = 0; for (const t of TYPE_NAMES) { a += TYPES[t][town ? 'town' : 'share']; if (u < a) return t; } return 'car'; };

  // one-way streets: one lane down the middle, or two where they are wide enough
  const laneOffset = (w, v) => w.oneway ? (w.hw >= 3 ? v.side * w.hw * 0.48 : 0) : Math.min(w.hw - v.wid * 0.5 - 0.35, Math.max(1.0, w.hw * 0.5)) * (v.type === 'scooter' ? 1.12 : 1);
  const laneLat = (w, v) => (w.oneway ? 1 : -v.dir) * laneOffset(w, v);
  const fits = (w, v) => v.wid < 1.9 || w.hw >= (w.oneway ? 2.4 : 3);              // buses and trucks keep off the lanes
  function place(v) { const w = ways[v.way]; v.idx = Math.min(w.n - 2, Math.max(0, indexAt(w, v.s))); }
  function indexAt(w, s) { let lo = 0, hi = w.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (w.S[m] <= s) lo = m; else hi = m; } return lo; }

  // the order is random, so a prefix of the fleet has the same mix as the whole
  for (let i = 0; i < N; i++) {
    const w0 = pickWay(), type = typePick(rng(), ways[w0].town), T = TYPES[type];
    const v = { id: i, type, len: T.len, wid: T.wid, vd: T.vmin + (T.vmax - T.vmin) * rng(), v: 0, way: w0, dir: 1, side: rng() < 0.5 ? 1 : -1, s: 0, idx: 0, lat: 0, latT: 0, toStop: 250 + rng() * 500, dwell: 0, hue: rng(), hue2: rng(), hold: null, waitT: 0, stuck: 0, push: 0, clear: 99, crossing: false, far: false, still: 0, acc: 0, moved: 0, brake: 0, ox: 0, oz: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, heading: 0, turned: 0 };
    let ok = false;
    for (let k = 0; k < 40 && !ok; k++) {
      if (k > 5 || !fits(ways[v.way], v)) v.way = pickWay();
      const w = ways[v.way]; if (!fits(w, v) && k < 39) continue;
      v.dir = w.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
      v.s = 6 + rng() * Math.max(1, w.len - 12);
      ok = !w.vehicles[v.dir > 0 ? 0 : 1].some((o) => Math.abs(o.s - v.s) < (o.len + v.len) * 0.5 + 3);
    }
    place(v); v.v = v.vd * 0.8;
    const w = ways[v.way]; v.lat = v.latT = laneLat(w, v);
    laneOf(v).push(v);
    vehicles.push(v);
  }
  let tick = 0, every = 2;
  const stats = { turns: 0, uturns: 0, stops: 0, moved: 0, N };

  function enter(v, wi, si, dirWanted) {          // move onto way wi at sample si
    const from = ways[v.way];
    from.vehicles[v.dir > 0 ? 0 : 1].splice(from.vehicles[v.dir > 0 ? 0 : 1].indexOf(v), 1);
    v.way = wi; const w = ways[wi];
    v.dir = dirWanted; v.s = w.S[si] + dirWanted * 0.05;         // a hair past the junction, so it is not crossed again at once
    place(v);
    w.vehicles[v.dir > 0 ? 0 : 1].push(v);
    // take up the new lane at once, and carry the difference in position as an offset that melts away (a cut through the junction)
    const ox0 = v.x, oz0 = v.z;
    v.lat = laneLat(w, v); v.ox = 0; v.oz = 0;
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

  // ---- what is in the way: a grid of all the vehicles, looked up in front of each one
  const CELL = 16, HN = 8192, head = new Int32Array(HN), next = new Int32Array(N);
  const hash = (i, j) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & (HN - 1);
  function regrid() { head.fill(-1); for (let i = 0; i < Math.min(N, sim.active); i++) { const v = vehicles[i], h = hash(Math.floor(v.x / CELL), Math.floor(v.z / CELL)); next[i] = head[h]; head[h] = i; } }
  /** the speed that keeps v clear of the nearest vehicle across its path */
  function clearSpeed(v) {
    const look = 3 + v.v * 1.4 + v.len * 0.5, fx = v.sn, fz = v.cs, mx = v.x + fx * look * 0.5, mz = v.z + fz * look * 0.5, r = look * 0.5 + 5.5;
    let best = 99, crossing = false;
    for (let i = Math.floor((mx - r) / CELL); i <= Math.floor((mx + r) / CELL); i++) for (let j = Math.floor((mz - r) / CELL); j <= Math.floor((mz + r) / CELL); j++) {
      for (let k = head[hash(i, j)]; k >= 0; k = next[k]) {
        const o = vehicles[k]; if (o === v) continue;
        const dx = o.x - v.x, dz = o.z - v.z, ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > look + 6 || Math.abs(o.y - v.y) > 3) continue;
        const cs = o.sn * fx + o.cs * fz; if (cs < -0.6) continue;                       // oncoming: it has its own side of the road
        const sn = Math.sqrt(Math.max(0, 1 - cs * cs)), ac = Math.abs(cs), across = Math.abs(dx * fz - dz * fx);
        if (across > (v.wid + ac * o.wid + sn * o.len) * 0.5 + 0.1) continue;
        const cross = cs < 0.75 || o.way !== v.way || o.dir !== v.dir;                     // not simply the next in the same queue
        if (cross) {
          if (v.push > 0) continue;
          // each is in front of the other: the one with the lower number goes first
          if (-(dx * o.sn + dz * o.cs) > 0 && Math.abs(dx * o.cs - dz * o.sn) < (o.wid + ac * v.wid + sn * v.len) * 0.5 + 0.1 && v.id < o.id) continue;
        }
        const gap = ahead - (v.len + ac * o.len + sn * o.wid) * 0.5, t = Math.max(0, (gap - 1.3) * 0.7 + Math.max(0, cs > 0.75 ? o.v * cs : 0));
        if (t < best) { best = t; crossing = cross; }
      }
    }
    v.crossing = crossing;
    return best;
  }

  function aim(v) { v.yaw = v.heading; v.sn = Math.sin(v.yaw); v.cs = Math.cos(v.yaw); }
  function step(v, dt) {
    if (v.hold !== null) { v.waitT += dt; v.v = 0; v.brake = 1; turnOrEnd(v, ways[v.way], v.hold); if (v.hold !== null) return; }
    const w = ways[v.way], p = v.dir;
    // ---- speed: desired, bends ahead, the vehicle in front, bus stops
    let vt = v.vd;
    const ia = Math.min(w.n - 1, Math.max(0, v.idx + (p > 0 ? 3 : -2)));
    vt = Math.min(vt, w.vmax[ia] * (v.type === 'bus' ? 0.85 : 1));
    if (v.far || (tick + v.id) % every === 0) {                  // looked at about 15 times a second
      let gap = 1e9, lv = 0;
      for (const o of w.vehicles[p > 0 ? 0 : 1]) {
        const dc = (o.s - v.s) * p;                                   // centre to centre, positive when o is ahead (also when they overlap)
        if (o === v || o.id >= sim.active || dc < 0 || dc > 50 || (dc === 0 && o.id > v.id) || (w.oneway && Math.abs(o.lat - v.lat) > (o.wid + v.wid) * 0.5 + 0.1)) continue;
        const g = dc - (o.len + v.len) * 0.5;
        if (g < gap) { gap = g; lv = o.v; }
      }
      v.clear = Math.min(clearSpeed(v), gap < 40 ? Math.max(0, lv + (gap - 2.2 - v.v * 0.7) * 0.5) : 99);
    }
    vt = Math.min(vt, v.clear);
    if (v.push > 0) v.push -= dt;
    if (v.crossing && v.v < 0.4) { v.stuck += dt; if (v.stuck > 3) { v.push = 2.5; v.stuck = 0; } } else v.stuck = 0;      // nobody waits for ever
    // someone is waiting to pull out just ahead: let them in (merge in turn)
    if (w.give && w.give.dir === p && w.give.until > tick) { const d = (w.give.s - v.s) * p - (v.len + w.give.len) * 0.5; if (d > -1 && d < 14) vt = Math.min(vt, Math.max(0, (d - 1.5) * 0.7)); }
    if (v.type === 'bus') {
      // stops only on a proper stretch of road (not on a short link or at a junction), so one dwelling bus does not back up a junction
      const stopOK = w.len >= 220 && v.s > 45 && v.s < w.len - 45;
      if (v.dwell > 0) { v.dwell -= dt; vt = 0; }
      else if (stopOK) {
        if (v.toStop < 14) vt = Math.min(vt, Math.sqrt(2 * 1.6 * Math.max(0, v.toStop)) + 0.3);
        if (v.toStop <= 0.4) { v.dwell = 9 + rng() * 9; v.toStop = 350 + rng() * 550; stats.stops++; }
      } else if (v.toStop < 14) v.toStop = 14;              // keep going until the next proper stretch
    }
    v.brake = vt < v.v - 0.4 || v.v < 0.3 ? 1 : 0;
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

  /** picks one of the roads, more often one that has fewer vehicles than it should */
  function choose(opts) {
    const f = opts.map(([wj]) => { const o = ways[wj], n = o.vehicles[0].length + o.vehicles[1].length; return Math.min(6, Math.max(0.03, (o.want * busy * o.len / 1000 + 0.3) / (n + 0.3)) ** 2); });
    let u = rng() * f.reduce((a, b) => a + b, 0);
    for (let i = 0; i < f.length; i++) { u -= f[i]; if (u <= 0) return opts[i]; }
    return opts[opts.length - 1];
  }
  function options(w, si, v) {                       // ways this vehicle could go onto from sample si of w: [wayIdx, sampleIdx, dir]
    const out = [];
    for (const [wj, j] of w.junc[si] || []) {
      const o = ways[wj]; if (!fits(o, v)) continue;
      if (j < o.n - 1) out.push([wj, j, 1]);                                      // leaving along the way
      if (j > 0 && !o.oneway) out.push([wj, j, -1]);
    }
    return out;
  }
  function room(wi, si, d, v) {                      // is there space to pull out onto way wi at sample si going direction d?
    const o = ways[wi], lane = o.vehicles[d > 0 ? 0 : 1], at = o.S[si];
    if (o.oneway && o.len < 90 && lane.length >= Math.max(1, Math.floor(o.len / 11))) return false;           // a full roundabout never empties: wait outside
    for (const u of lane) {
      if (u === v || u.id >= sim.active) continue;
      if (Math.abs(u.s - at) < (u.len + v.len) * 0.5 + 1) return false;
    }
    return true;
  }
  /** Moves v to a road that has too few vehicles, if nobody is looking at either place (sim.seen). Keeps the town busy and undoes jams. */
  function relocate(v) {
    if (sim.seen && sim.seen(v.x, v.y, v.z)) return false;
    let best = -1, bf = 0;
    for (let k = 0; k < 6; k++) {
      const wi = pickWay(), w = ways[wi], f = w.want * busy * w.len / 1000 / (w.vehicles[0].length + w.vehicles[1].length + 0.5);
      if (f > bf && w.len > 40 && fits(w, v)) { bf = f; best = wi; }
    }
    if (best < 0) return false;
    const w = ways[best], dir = w.oneway || rng() < 0.5 ? 1 : -1, s = 6 + rng() * (w.len - 12), i = indexAt(w, s);
    if (sim.seen && sim.seen(w.X[i], w.H0[i], w.Z[i])) return false;
    if (w.vehicles[dir > 0 ? 0 : 1].some((o) => Math.abs(o.s - s) < (o.len + v.len) * 0.5 + 4)) return false;
    const lane = laneOf(v); lane.splice(lane.indexOf(v), 1);
    Object.assign(v, { way: best, dir, s, idx: Math.min(w.n - 2, i), hold: null, waitT: 0, still: 0, dwell: 0, ox: 0, oz: 0, roll: 0, v: v.vd * 0.6, moved: v.moved + 1 });
    v.lat = laneLat(w, v); laneOf(v).push(v); sample(w, v); aim(v); stats.moved++;
    return true;
  }
  function maybeTurn(v, w, si) {                      // mid-way junction: now and then turn onto the other main road (if there is room)
    if (rng() > (w.ring ? 0.55 : 0.35)) return;
    const opts = options(w, si, v).filter(([wj, j, d]) => room(wj, j, d, v));
    if (!opts.length) return;
    const [wj, j, d] = choose(opts);
    enter(v, wj, j, d); v.turned++; stats.turns++;
  }
  // The end of a way: carry on onto another main road if there is one and there is room, else wait (up to 12 s), else turn round.
  function turnOrEnd(v, w, si) {
    const alive = options(w, si, v).filter(([wj]) => wj !== v.way);
    const free = alive.filter(([wj, j, d]) => room(wj, j, d, v));
    const hold = () => {                               // stop at the end of the way and try again next step
      v.hold = si; v.v = 0;
      v.s = si > 0 ? w.S[si] - 0.02 : w.S[0] + 0.02; v.idx = Math.min(w.n - 2, Math.max(0, si > 0 ? si - 1 : 0));
      return true;
    };
    if (free.length) { const [wj, j, d] = choose(free); v.hold = null; v.waitT = 0; enter(v, wj, j, d); stats.turns++; return true; }
    if (alive.length) {
      if (v.waitT < 20) {
        if (v.waitT > 2) { const [wj, j, d] = alive[v.id % alive.length], o = ways[wj]; if (!o.give || o.give.until <= tick || o.give.id === v.id) o.give = { id: v.id, s: o.S[j], dir: d, len: v.len, until: tick + 4 }; }
        return hold();
      }
      if (relocate(v)) return true;
      if (w.oneway || v.waitT < 40) return hold();                      // else turn round
    }
    // dead end: turn round (a one-way just starts again from its beginning)
    if (w.oneway) {
      if (!w.ring) { if (relocate(v)) return true; return hold(); }                 // (a ring just goes round)
      v.hold = null; v.waitT = 0; v.s = w.S[0] + 0.5; v.idx = 0; return true;
    }
    const nd = -v.dir, entry = si > 0 ? w.n - 1 : 0;
    const blocked = w.vehicles[nd > 0 ? 0 : 1].some((u) => u !== v && Math.abs(u.s - w.S[entry]) < (u.len + v.len) * 0.5 + 7);
    if (blocked && v.waitT < 12) return hold();
    v.hold = null; v.waitT = 0;
    const lane = w.vehicles[v.dir > 0 ? 0 : 1]; lane.splice(lane.indexOf(v), 1);
    v.dir = nd; w.vehicles[v.dir > 0 ? 0 : 1].push(v);
    v.s = v.dir > 0 ? w.S[0] + 0.5 : w.S[w.n - 1] - 0.5; v.idx = Math.min(w.n - 2, Math.max(0, indexAt(w, v.s)));
    v.v = 0; stats.uturns++;
    return true;
  }

  const sim = {
    vehicles, stats, net,
    active: N,                                     // only the first `active` vehicles drive (lower picture quality has fewer)
    seen: null,                                    // seen(x, y, z): set by js/traffic.js; vehicles are only moved elsewhere where it says no
    update(dt) {
      dt = Math.min(dt, 0.1);
      if (dt <= 0) return;
      tick++; if (tick & 1) regrid();                  // (positions a sixtieth of a second old are good enough)
      // a few vehicles a second leave the roads that have too many
      for (let k = 0; k < 2; k++) {
        const v = vehicles[Math.floor(rng() * N)], w = ways[v.way], n = w.vehicles[0].length + w.vehicles[1].length;
        if (v.dwell <= 0 && n > 2 && n > w.want * busy * w.len / 1000 * 1.15) relocate(v);
      }
      const dt0 = dt, skip = dt > 0.03 ? 4 : 8; every = dt > 0.03 ? 2 : 4;
      for (const v of vehicles) {
        // far from the camera only every eighth step is worked out (every fourth on a slow machine), and it is that much longer
        if (v.id >= sim.active) continue;
        v.acc += dt0; if (v.far && (tick + v.id) % skip !== 0) continue;
        dt = Math.min(v.acc, 0.2); v.acc = 0;
        step(v, dt);
        if (v.v < 0.3 && v.dwell <= 0) { v.still += dt; if (v.still > 40 && relocate(v)) continue; } else v.still = 0;
        const w = ways[v.way];
        v.idx = Math.min(w.n - 2, Math.max(0, v.idx));
        v.latT = laneLat(w, v);
        v.lat += Math.max(-2.2 * dt, Math.min(2.2 * dt, v.latT - v.lat));
        if (v.ox !== 0 || v.oz !== 0) { const l = Math.hypot(v.ox, v.oz), k = Math.max(0, l - (1.5 + v.v * 0.7) * dt) / l; v.ox *= k; v.oz *= k; if (l < 0.02) { v.ox = 0; v.oz = 0; } }
        sample(w, v);
        // lean into bends (scooters), from how fast the heading is changing
        const prev = v.yaw, dyaw = wrapPi(v.heading - prev);
        v.yaw = prev + Math.max(-2.2 * dt, Math.min(2.2 * dt, dyaw)); v.sn = Math.sin(v.yaw); v.cs = Math.cos(v.yaw);              // a turn-round swings through a second or so instead of snapping
        const dh = wrapPi(v.yaw - prev) / dt;
        v.roll += ((v.type === 'scooter' ? Math.max(-0.5, Math.min(0.5, -dh * v.v * 0.05)) : 0) - v.roll) * Math.min(1, dt * 4);
      }
    },
  };
  for (const v of vehicles) { const w = ways[v.way]; sample(w, v); aim(v); }
  return sim;
}
