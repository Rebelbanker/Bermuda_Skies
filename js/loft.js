import * as THREE from 'three';

// ------------------------------------------------------------------------------------------------ loft helpers
// Build an indexed mesh from a list of rings (arrays of Vector3 with the same length), closed round each ring.
// Triangle winding is chosen automatically so the normals point away from the shape's centre.
export function loftRings(rings, { capStart = false, capEnd = false, closedRing = true, centers = null } = {}) {
  const n = rings[0].length, m = rings.length;
  const pos = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  const idx = [];
  const jn = closedRing ? n : n - 1;
  for (let i = 0; i < m - 1; i++) {
    for (let j = 0; j < jn; j++) {
      const j2 = (j + 1) % n;
      const A = i * n + j, C = i * n + j2, B = (i + 1) * n + j, D = (i + 1) * n + j2;
      idx.push(A, C, B, C, D, B);
    }
  }
  const addCap = (ring, base, toward) => {
    let cx = 0, cy = 0, cz = 0;
    for (const p of ring) { cx += p.x; cy += p.y; cz += p.z; }
    const ci = pos.length / 3;
    pos.push(cx / n, cy / n, cz / n);
    for (let j = 0; j < n; j++) {
      const j2 = (j + 1) % n;
      if (toward > 0) idx.push(ci, base + j, base + j2); else idx.push(ci, base + j2, base + j);
    }
  };
  if (capStart) addCap(rings[0], 0, -1);
  if (capEnd) addCap(rings[m - 1], (m - 1) * n, +1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // orient: the normals should point away from the shape's centre
  const P = g.getAttribute('position');
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < P.count; i++) { cx += P.getX(i); cy += P.getY(i); cz += P.getZ(i); }
  cx /= P.count; cy /= P.count; cz /= P.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3(), ref = new THREE.Vector3(), mid = new THREE.Vector3();
  const lateral = (m - 1) * jn * 2;
  let score = 0;
  for (let t = 0; t < idx.length; t += 3) {
    a.fromBufferAttribute(P, idx[t]); b.fromBufferAttribute(P, idx[t + 1]); c.fromBufferAttribute(P, idx[t + 2]);
    nrm.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const tri = t / 3;
    if (centers && tri < lateral) ref.copy(centers[Math.floor(tri / (2 * jn))]); else ref.set(cx, cy, cz);
    mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(ref);
    score += nrm.dot(mid);
  }
  if (score < 0) for (let t = 0; t < idx.length; t += 3) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Catmull-Rom blend of the station rows (z, hw, top, bot, e[, cx]) so the fuselage silhouette is smooth.
const cr = (p0, p1, p2, p3, t) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
export function sampleStations(st, f) {
  const i = Math.max(0, Math.min(st.length - 2, Math.floor(f)));
  const t = f - i;
  const a = st[Math.max(0, i - 1)], b = st[i], c = st[i + 1], d = st[Math.min(st.length - 1, i + 2)];
  return b.map((_, k) => cr(a[k], b[k], c[k], d[k], t));
}
export function fAtZ(st, z) {                                   // fractional station index of a z position
  let lo = 0, hi = st.length - 1;
  for (let it = 0; it < 30; it++) {
    const mid = (lo + hi) / 2;
    if (sampleStations(st, mid)[0] < z) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
export function ringAt(s, th, grow, n) {                          // one super-elliptic cross-section point
  const [z, hw, top, bot, e, cx = 0] = s;
  const c = Math.cos(th), sn = Math.sin(th);
  const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / e), py = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / e);
  const yc = (top + bot) / 2, hh = (top - bot) / 2;
  return new THREE.Vector3(cx + (hw + grow) * px, yc + (hh + grow) * py, z);
}
// Loft a body through the stations. th0..th1 = part of the section (full circle by default); zA..zB = part of the length;
// grow = offset outward (m) for livery bands that sit on the skin.
export function loftBody(stations, { zA, zB, th0 = 0, th1 = Math.PI * 2, n = 32, sub = 4, grow = 0, capStart = false, capEnd = false } = {}) {
  const f0 = zA === undefined ? 0 : fAtZ(stations, zA), f1 = zB === undefined ? stations.length - 1 : fAtZ(stations, zB);
  const steps = Math.max(2, Math.ceil((f1 - f0) * sub));
  const full = Math.abs(th1 - th0 - Math.PI * 2) < 1e-6;
  const rings = [], centers = [];
  for (let k = 0; k <= steps; k++) {
    const s = sampleStations(stations, f0 + (f1 - f0) * k / steps);
    centers.push(new THREE.Vector3(s[5] || 0, (s[2] + s[3]) / 2, s[0]));
    const ring = [];
    const cnt = full ? n : n + 1;
    for (let j = 0; j < cnt; j++) ring.push(ringAt(s, th0 + (th1 - th0) * j / n, grow));
    rings.push(ring);
  }
  return loftRings(rings, { capStart: capStart && full, capEnd: capEnd && full, closedRing: full, centers });
}
// the ring curve (for frames) at a z position
export function ringPointsAt(stations, z, th0, th1, n, grow = 0) {
  const s = sampleStations(stations, fAtZ(stations, z));
  const pts = [];
  for (let j = 0; j <= n; j++) pts.push(ringAt(s, th0 + (th1 - th0) * j / n, grow));
  return pts;
}

export const nacaHalf = (u, t) => 5 * t * (0.2969 * Math.sqrt(u) - 0.1260 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
