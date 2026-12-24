// The Royal Naval Dockyard, Ireland Island (the west end of Bermuda): King's Wharf with the cruise ship on its sea side,
// the Keep with the Commissioner's House, the Casemates, the cement silos and the Dockyard marina.
//
// Two halves:
//  * applyDockyardWorld(world)  — data fix-ups, run once when the world is loaded (before anything is built):
//      - the low waterfront (the wharves, the reclaimed Heritage Wharf platform) is levelled to quay height: the 24 m
//        elevation grid made it a 6-10 m cliff above the water, with the wharf apron sloping into the sea
//      - the OpenStreetMap boxes that stand for the Keep, the Commissioner's House, the Casemates and the cement tanks
//        are taken out (they are rebuilt below as real models)
//      - a "pier" mask (thin breakwater strips, the quays) that trees / grass / palms keep off: world.noVeg(x, z)
//  * buildDockyard(scene, world, height) — the models.
//
// All positions are read off the baked map (see the numbers below); change them here if something is a few metres off.

import * as THREE from 'three';
import { CLS } from './world.js';
import { toonifyAircraft } from './look.js';
import { loftRings } from './loft.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------------------------------------------
// layout (world metres: x east, z south)
export const QUAY_H = 2.7;                                  // top of the wharves above the sea
const BOX = { x0: -15700, x1: -14200, z0: 3700, z1: 5100 };  // the Dockyard area the data fix-ups work in

// King's Wharf: the seaward (south-east, Grassy Bay side) edge of the long apron along the Dockyard's shore
const EDGE_A = [-15094, 4777], EDGE_B = [-14733, 4524];
const EL = Math.hypot(EDGE_B[0] - EDGE_A[0], EDGE_B[1] - EDGE_A[1]);
export const QUAY = {
  ux: (EDGE_B[0] - EDGE_A[0]) / EL, uz: (EDGE_B[1] - EDGE_A[1]) / EL,    // along the quay, towards the north-east
  nx: 0, nz: 0,                                                          // seaward normal (set below)
  a: EDGE_A, b: EDGE_B, length: EL, depth: 58, extraSW: 70, extraNE: 25,
};
QUAY.nx = -QUAY.uz; QUAY.nz = QUAY.ux;                                   // (0.57, 0.82): towards the south-east, the sea
// frame of the quay: s along it (0 at the south-west end of the edge), v across (+ = seaward, − = inland)
export const quayFrame = (x, z) => {
  const dx = x - EDGE_A[0], dz = z - EDGE_A[1];
  return { s: dx * QUAY.ux + dz * QUAY.uz, v: dx * QUAY.nx + dz * QUAY.nz };
};
export const quayToWorld = (s, v) => [EDGE_A[0] + QUAY.ux * s + QUAY.nx * v, EDGE_A[1] + QUAY.uz * s + QUAY.nz * v];
const onQuay = (x, z, margin = 0) => {
  const { s, v } = quayFrame(x, z);
  return s > -QUAY.extraSW - margin && s < EL + QUAY.extraNE + margin && v > -QUAY.depth - margin && v < 3 + margin;
};

// the cruise ship: alongside King's Wharf, bow to the north-east, 4 m off the fenders
export const SHIP = { len: 293, beam: 32, gap: 5.5, s: 255 };
export function shipPose() {
  const [x, z] = quayToWorld(SHIP.s, SHIP.gap + SHIP.beam / 2);
  return { x, z, heading: Math.atan2(-QUAY.uz, QUAY.ux) };               // group.rotation.y: local +x (the bow) along the quay
}

// the landmarks (centres from the map; rot = the OSM footprint's rotation, radians)
const KEEP = { x: -14962, z: 4403, w: 129, d: 91, rot: 102 * Math.PI / 180 };
const HOUSE = { x: -14967, z: 4433 };
const CASEMATES = { x: -15125, z: 4746 };
const SILOS = [
  { x: -14885, z: 4498, r: 17.5, h: 30 }, { x: -14910, z: 4456, r: 17.5, h: 30 },
  { x: -14850, z: 4546, r: 7.6, h: 24 }, { x: -14865, z: 4556, r: 7.4, h: 24 },
];
const MARINA = { x: -14625, z: 4330 };

// ---------------------------------------------------------------------------------------------------------------
// world data fix-ups
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function applyDockyardWorld(w) {
  if (w.dockyard) return w.dockyard;
  const L = w.L, res = L.res;
  const gi0 = Math.floor((BOX.x0 - L.xmin) / res), gi1 = Math.ceil((BOX.x1 - L.xmin) / res);
  const gj0 = Math.floor((BOX.z0 - L.zmin) / res), gj1 = Math.ceil((BOX.z1 - L.zmin) / res);
  const W = gi1 - gi0 + 1, H = gj1 - gj0 + 1;
  const sea = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) sea[j * W + i] = w.cls[(gj0 + j) * L.w + gi0 + i] === CLS.SEA ? 1 : 0;
  // distance to the sea (m), chamfer 3-4 two-pass
  const INF = 1e9, dist = new Float32Array(W * H);
  for (let k = 0; k < W * H; k++) dist[k] = sea[k] ? 0 : INF;
  const a = res, b = res * 1.4142;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let d = dist[j * W + i];
    if (i > 0) d = Math.min(d, dist[j * W + i - 1] + a);
    if (j > 0) d = Math.min(d, dist[(j - 1) * W + i] + a);
    if (i > 0 && j > 0) d = Math.min(d, dist[(j - 1) * W + i - 1] + b);
    if (i < W - 1 && j > 0) d = Math.min(d, dist[(j - 1) * W + i + 1] + b);
    dist[j * W + i] = d;
  }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    let d = dist[j * W + i];
    if (i < W - 1) d = Math.min(d, dist[j * W + i + 1] + a);
    if (j < H - 1) d = Math.min(d, dist[(j + 1) * W + i] + a);
    if (i < W - 1 && j < H - 1) d = Math.min(d, dist[(j + 1) * W + i + 1] + b);
    if (i > 0 && j < H - 1) d = Math.min(d, dist[(j + 1) * W + i - 1] + b);
    dist[j * W + i] = d;
  }
  const at = (x, z) => {
    const i = Math.floor((x - L.xmin) / res) - gi0, j = Math.floor((z - L.zmin) / res) - gj0;
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
  };
  // pier mask: land that is a thin strip (breakwater, jetty): the shortest chord across it, over 4 directions, under 30 m
  const pier = new Uint8Array(W * H);
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const reach = (i, j, di, dj) => { let n = 0; while (n < 8) { const ii = i + di * (n + 1), jj = j + dj * (n + 1); if (ii < 0 || jj < 0 || ii >= W || jj >= H || sea[jj * W + ii]) break; n++; } return (n + 0.5) * res * Math.hypot(di, dj); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (sea[j * W + i]) continue;
    let chord = 1e9;
    for (const [di, dj] of dirs) chord = Math.min(chord, reach(i, j, di, dj) + reach(i, j, -di, -dj));
    if (chord < 30) pier[j * W + i] = 1;
  }
  w.noVeg = (x, z) => {
    if (onQuay(x, z, 6)) return true;
    const k = at(x, z);
    return k >= 0 && pier[k] === 1;
  };

  // level the waterfront: URBAN / PAVE land within reach of the sea in the southern half of the Dockyard goes to quay height
  const orig = w.landHeight.bind(w);
  w.landHeight = (x, z) => {
    const h = orig(x, z);
    if (x < BOX.x0 || x > BOX.x1 || z < 4330 || z > BOX.z1) return h;
    const k = at(x, z);
    if (k < 0) return h;
    const q = onQuay(x, z, 28);
    const c = w.cls[Math.floor((z - L.zmin) / res) * L.w + Math.floor((x - L.xmin) / res)];
    const herit = (c === CLS.URBAN || c === CLS.PAVE) && x > -15140 && x < -14690 && z > 4790 && z < 5010;   // Heritage Wharf: a reclaimed platform
    if (herit) return QUAY_H;
    if (!q && !((c === CLS.URBAN || c === CLS.PAVE) && dist[k] < 80)) return h;
    let wgt;
    if (q) {
      const f = quayFrame(x, z);
      const out = Math.max(-f.s - QUAY.extraSW, f.s - EL - QUAY.extraNE, -f.v - QUAY.depth, f.v - 3);   // metres outside the slab (<0 inside)
      wgt = out <= 0 ? 1 : 1 - smooth(0, 28, out);
    } else wgt = 1 - smooth(28, 80, dist[k]);
    return h + (QUAY_H - h) * wgt;
  };

  // take out the footprints that are rebuilt as models
  const B = w.buildings, keep = [];
  const near = (b, x, z, r) => Math.hypot(b[0] - x, b[1] - z) < r;
  let removed = 0;
  for (let i = 0; i < B.length / 7; i++) {
    const b = B.subarray(i * 7, i * 7 + 7);
    const drop =
      (near(b, KEEP.x, KEEP.z, 6) && b[2] > 100) ||                                  // the Keep outline
      (near(b, HOUSE.x, HOUSE.z, 8) && b[2] < 20) ||                                  // the Commissioner's House
      (near(b, CASEMATES.x, CASEMATES.z, 22) && b[2] > 25 && b[2] < 45) ||    // the Casemates pair
      (b[6] === 2 && SILOS.some((s) => near(b, s.x, s.z, 6)));                         // the cement tanks
    if (drop) { removed++; (w._dropLog ||= []).push(Array.from(b).map((v) => +v.toFixed(1))); continue; }
    keep.push(i);
  }
  if (removed) {
    const nb = new Float32Array(keep.length * 7);
    keep.forEach((i, k) => nb.set(B.subarray(i * 7, i * 7 + 7), k * 7));
    w.buildings = nb;
    w.nBuildings = keep.length;
    w.occ = null;
  }
  w.dockyard = { removed, pierCells: pier.reduce((s, v) => s + v, 0) };
  return w.dockyard;
}

// ---------------------------------------------------------------------------------------------------------------
// models
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.02, ...extra });
const M = {
  concrete: std(0xb9b7b0), concreteDk: std(0x8c8a85), fender: std(0x23262b), stone: std(0xd8cdb0), stoneDk: std(0xb8ac8c),
  cream: std(0xefe6cf), white: std(0xf6f4ee), slate: std(0x59606b), roofRed: std(0xb0503c), grey: std(0xa3a8ae), dark: std(0x2a2e35),
  navy: std(0x1f3f77), blue: std(0x2d6fd0), red: std(0xe0463a), orange: std(0xf0922d), wood: std(0x9b7a52), green: std(0x4d7a3e),
  glass: new THREE.MeshBasicMaterial({ color: 0x2c4f72 }), glassDk: new THREE.MeshBasicMaterial({ color: 0x1d3550 }),
  silo: std(0xf2f0ea), siloBand: std(0x5d8fb5), rope: new THREE.MeshBasicMaterial({ color: 0x2a2a2a }),
};
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); return m; };
const cyl = (r0, r1, h, mat, x = 0, y = 0, z = 0, seg = 20) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), mat); m.position.set(x, y + h / 2, z); return m; };
function bar(p1, p2, r, material, seg = 6) {
  const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2), d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
// merge a group's plain meshes (same material -> one mesh) so the cartoon outlines cost a handful of draws, not hundreds
function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), old = [];
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.noToon) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(geo);
    old.push(o);
  });
  for (const o of old) o.parent.remove(o);
  for (const [mat, list] of buckets) group.add(new THREE.Mesh(mergeGeometries(list, false), mat));
  return group;
}
// a gable roof along x: ridge height rise over the half-depth, with overhang
function gableRoof(len, depth, rise, mat, overhang = 0.6) {
  const sh = new THREE.Shape();
  sh.moveTo(-depth / 2 - overhang, 0); sh.lineTo(depth / 2 + overhang, 0); sh.lineTo(0, rise); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: len + overhang * 2, bevelEnabled: false });
  g.translate(0, 0, -(len + overhang * 2) / 2);
  g.rotateY(Math.PI / 2);                                        // extrusion axis z -> x
  return new THREE.Mesh(g, mat);
}
// a row of dark windows on one face: InstancedMesh of boxes
function windowRow(count, spacing, w, h, mat, face, x0, y, zFace, dir = 1) {
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, 0.12), mat, count);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < count; i++) { m4.makeTranslation(x0 + i * spacing, y, zFace + dir * 0.06); im.setMatrixAt(i, m4); }
  im.userData.noToon = true;
  void face;
  return im;
}

// ---- King's Wharf: the quay slab with fenders, bollards and lamp posts -------------------------------------------
function buildQuay(group) {
  const len = EL + QUAY.extraSW + QUAY.extraNE, dep = QUAY.depth + 3;
  const slab = new THREE.Group();
  // body of the wharf: from well under the water up to the deck, so the quay face is clean at any water level
  slab.add(box(len, QUAY_H + 4, dep, M.concrete, 0, -4, 0));
  slab.add(box(len, 0.12, 0.8, M.concreteDk, 0, QUAY_H, dep / 2 - 0.4));              // edge kerb
  // expansion joints across the deck
  for (let s = -len / 2 + 22; s < len / 2 - 10; s += 22) slab.add(box(0.12, 0.05, dep - 2, M.concreteDk, s, QUAY_H + 0.05, -0.5));
  // fenders (dark rubber blocks) along the face
  for (let s = -len / 2 + 14; s < len / 2 - 6; s += 14) slab.add(box(1.6, 1.4, 0.7, M.fender, s, 0.2, dep / 2 + 0.3));
  // bollards
  for (let s = -len / 2 + 20; s < len / 2 - 10; s += 40) slab.add(cyl(0.45, 0.35, 0.9, M.dark, s, QUAY_H, dep / 2 - 1.6, 10));
  // lamp posts
  for (let s = -len / 2 + 30; s < len / 2 - 10; s += 36) {
    slab.add(cyl(0.12, 0.09, 8, M.grey, s, QUAY_H, dep / 2 - 4.5, 8));
    slab.add(box(1.6, 0.25, 0.5, M.white, s, QUAY_H + 8, dep / 2 - 4.9));
  }
  // the slab is built about its own centre: x along the quay, z across (+ = seaward); y = 0 is the sea
  const sMid = (EL + QUAY.extraNE - QUAY.extraSW) / 2, vMid = (-QUAY.depth + 3) / 2;
  const [cx, cz] = quayToWorld(sMid, vMid);
  slab.position.set(cx, 0, cz);
  slab.rotation.y = Math.atan2(-QUAY.uz, QUAY.ux);
  group.add(bake(slab));
  // a low shed / terminal canopy each end, a gangway tower beside the ship
  return slab;
}

// ---- the cruise ship ---------------------------------------------------------------------------------------------
function buildShip() {
  const g = new THREE.Group();
  const hullShape = new THREE.Shape();
  const S = 0.5 * SHIP.beam / 16;                               // beam scale relative to the 32 m reference
  hullShape.moveTo(-135, -16 * S); hullShape.lineTo(112, -16 * S);
  hullShape.quadraticCurveTo(142, -12 * S, 158, 0); hullShape.quadraticCurveTo(142, 12 * S, 112, 16 * S);
  hullShape.lineTo(-135, 16 * S); hullShape.quadraticCurveTo(-142, 0, -135, -16 * S);
  const ext = (depth, y, mat, scale = 1) => {
    const geo = new THREE.ExtrudeGeometry(hullShape, { depth, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2); geo.translate(0, y, 0);
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(1, 1, scale);
    g.add(m);
    return m;
  };
  ext(4.2, 0, M.navy);                                         // dark blue to the waterline band
  const top = ext(9.8, 4.2, M.white, 0.985);                   // white topsides
  void top;
  g.add(box(250, 0.5, 31.4, M.blue, -4, 4.2, 0));              // (deck lip under the topsides)
  // decks: stepped, each with a dark window band
  const decks = [[232, 29, 14.0, 3.6, -9], [218, 28, 17.6, 3.6, -12], [204, 27, 21.2, 3.6, -14], [188, 26, 24.8, 3.6, -16], [168, 24, 28.4, 3.6, -20], [140, 22, 32.0, 3.6, -26]];
  for (const [len, wid, y, h, dx] of decks) {
    g.add(box(len, h, wid, M.white, dx, y, 0));
    g.add(box(len - 4, 1.3, wid + 0.12, M.glass, dx, y + 1.4, 0));             // window / balcony band
    g.add(box(len, 0.28, wid + 0.4, M.grey, dx, y + h, 0));                     // deck edge
  }
  // bridge block forward, wings out to the sides
  g.add(box(26, 5, 24, M.white, 92, 14.0, 0));
  g.add(box(22, 4.2, 22, M.white, 94, 19, 0));
  g.add(box(8, 3.6, 34, M.white, 96, 23.2, 0));
  g.add(box(6.4, 1.6, 33, M.glassDk, 98, 24.3, 0));
  g.add(box(4, 3.2, 20, M.glassDk, 102, 19.6, 0));
  // funnel + radar mast
  g.add(cyl(8.4, 6.6, 20, M.white, -42, 36, 0, 24));
  g.add(cyl(6.7, 6.7, 6, M.blue, -42, 45, 0, 24));
  g.add(cyl(7.0, 7.0, 3, M.dark, -42, 53, 0, 24));
  g.add(cyl(0.5, 0.3, 24, M.grey, 90, 31.4, 0, 8));
  g.add(box(6, 0.4, 0.4, M.grey, 90, 52, 0));
  // lifeboats (orange) in two rows on the second deck, pool deck with a slide on the top deck
  for (const sd of [-1, 1]) for (let k = 0; k < 8; k++) g.add(box(10, 3.4, 3.2, M.orange, -64 + k * 15, 15.4, sd * 15.2));
  g.add(box(18, 0.4, 9, M.blue, -64, 40.0, 0)); g.add(cyl(1.2, 1.2, 8, M.red, -70, 40.2, 4, 10));
  for (let k = 0; k < 6; k++) g.add(box(2, 0.2, 5, M.red, -90 + k * 4, 39.9, -8));
  // bow detail and a stripe of the line's colour along the hull
  g.add(box(266, 1.2, 32.4 * 0.985, M.blue, -4, 8.0, 0));
  g.add(box(2, 3, 2, M.dark, 140, 11, 0));
  return bake(g);
}

// ---- Keep + Commissioner's House ---------------------------------------------------------------------------------
function buildKeep(height) {
  const g = new THREE.Group();
  // the fort: limestone curtain walls round the old footprint, round bastions on the corners, a gate on the quay side
  const c = Math.cos(KEEP.rot), s = Math.sin(KEEP.rot);
  const loc = (lx, lz) => [KEEP.x + lx * c - lz * s, KEEP.z + lx * s + lz * c];
  const hw = KEEP.w / 2 - 3, hd = KEEP.d / 2 - 3;
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => loc(a, b));
  const wallRun = (p, q, gap) => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.ceil(len / 5));
    const rings = [];
    const ux = (q[0] - p[0]) / len, uz = (q[1] - p[1]) / len, nx = -uz, nz = ux;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
      if (gap && Math.abs(t - 0.5) < gap / len) { if (rings.length > 1) { g.add(new THREE.Mesh(loftRings(rings.slice()), M.stone)); } rings.length = 0; continue; }
      const gy = Math.max(height(x, z), 0.6);
      const th = 1.6, yb = gy - 2.5, yt = gy + 5.8;
      const ring = [[-th, yb], [-th, yt], [th, yt], [th, yb]].map(([o, y]) => new THREE.Vector3(x + nx * o, y, z + nz * o));
      rings.push(ring);
    }
    if (rings.length > 1) g.add(new THREE.Mesh(loftRings(rings, { capStart: true, capEnd: true }), M.stone));
    // crenellation line: a thin darker cap
    return len;
  };
  // gate on the side facing the quay (+local z side if it points south-east)
  const gateSide = (loc(0, hd)[0] - loc(0, -hd)[0]) * QUAY.nx + (loc(0, hd)[1] - loc(0, -hd)[1]) * QUAY.nz > 0 ? 2 : 0;
  for (let k = 0; k < 4; k++) wallRun(corners[k], corners[(k + 1) % 4], k === gateSide ? 9 : 0);
  for (const [x, z] of corners) {
    const gy = Math.max(height(x, z), 0.6);
    const t = cyl(6.6, 6.2, gy + 9.5, M.stoneDk, x, -2.5, z, 16); t.scale.y = 1; g.add(t);
    g.add(cyl(7.2, 7.2, 0.8, M.stone, x, gy + 6.8, z, 16));
    g.add(cyl(5.2, 0.4, 3, M.slate, x, gy + 7.6, z, 12));
  }
  // gate towers
  {
    const [gx, gz] = loc(0, gateSide === 2 ? hd : -hd);
    const gy = Math.max(height(gx, gz), 0.6);
    for (const o of [-6.5, 6.5]) {
      const ox = gx + c * o, oz = gz + s * o;
      g.add(box(5, gy + 9, 5, M.stoneDk, ox, -2.5, oz));
      g.add(cyl(0.4, 3.6, 3, M.slate, ox, gy + 6.5, oz, 4));
    }
  }
  // the Commissioner's House inside
  const gy = Math.max(height(HOUSE.x, HOUSE.z), 0.6);
  const h = new THREE.Group();
  const LEN = 46, DEP = 15;
  h.add(box(LEN, 4.4, DEP, M.stone, 0, -2, 0));                      // stone ground floor / plinth
  h.add(box(LEN - 1.5, 4.0, DEP - 1.4, M.cream, 0, 2.4, 0));        // first floor
  h.add(box(LEN - 3, 3.8, DEP - 2.8, M.cream, 0, 6.4, 0));          // second floor
  // two tiers of iron verandas, all round
  for (const [y, inset] of [[2.3, 0.0], [6.3, 0.7]]) {
    const L2 = LEN + 1.6 - inset * 2, D2 = DEP + 1.6 - inset * 2;
    h.add(box(L2, 0.22, D2, M.white, 0, y, 0));
    for (const sz of [-1, 1]) {
      h.add(box(L2, 0.9, 0.1, M.white, 0, y + 0.22, sz * (D2 / 2 - 0.05)));
      for (let k = -Math.floor(L2 / 5); k <= Math.floor(L2 / 5); k++) h.add(box(0.22, 3.9, 0.22, M.white, k * 4.6, y + 0.22, sz * (D2 / 2 - 0.15)));
    }
    for (const sx of [-1, 1]) h.add(box(0.1, 0.9, D2, M.white, sx * (L2 / 2 - 0.05), y + 0.22, 0));
  }
  h.add(gableRoof(LEN - 4, DEP - 4, 4.4, M.slate, 1.2).translateY(10.2));
  for (const cx of [-12, 12]) h.add(box(1.6, 3.6, 1.6, M.stoneDk, cx, 12.5, 0));
  // windows, three rows front and back
  for (const sz of [-1, 1]) {
    const zFace = sz * (DEP / 2 + 0.1);
    for (const [y, nwin] of [[0.8, 9], [4.6, 9], [8.2, 8]]) {
      const wr = windowRow(nwin, 4.6, 1.5, 2.2, M.glassDk, 0, -((nwin - 1) * 4.6) / 2, y + 1.1, sz * (DEP / 2 - (y > 6 ? 1.4 : 0.7)), sz);
      void zFace;
      h.add(wr);
    }
  }
  h.position.set(HOUSE.x, gy + 2.0, HOUSE.z);
  h.rotation.y = -KEEP.rot;                                         // long side along the fort's long axis
  g.add(bake(h));
  return bake(g);
}

// ---- the Casemates: a long two-storey limestone barracks with arched openings ------------------------------------
function buildCasemates(height) {
  const g = new THREE.Group();
  const LEN = 74, DEP = 17;
  const gy = Math.max(height(CASEMATES.x, CASEMATES.z), 0.6);
  g.add(box(LEN, 9.4, DEP, M.stone, 0, -2, 0));
  g.add(box(LEN + 0.6, 0.5, DEP + 0.6, M.stoneDk, 0, 3.6, 0));       // string course
  g.add(gableRoof(LEN, DEP, 3.6, M.roofRed, 0.9).translateY(7.4));
  for (const cx of [-24, 0, 24]) g.add(box(1.8, 4.5, 1.8, M.stoneDk, cx, 10, 0));
  // arches: dark arched openings in two rows, front and back
  const arch = new THREE.Shape();
  arch.moveTo(-1.1, 0); arch.lineTo(1.1, 0); arch.lineTo(1.1, 2.2); arch.absarc(0, 2.2, 1.1, 0, Math.PI, false); arch.lineTo(-1.1, 0);
  const archGeo = new THREE.ShapeGeometry(arch, 8);
  const N = 12;
  const im = new THREE.InstancedMesh(archGeo, M.glassDk, N * 2 * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
  let k = 0;
  for (const sz of [-1, 1]) for (const [y, scl] of [[-0.8, 1.25], [3.9, 0.85]]) for (let i = 0; i < N; i++) {
    q.setFromEuler(new THREE.Euler(0, sz > 0 ? 0 : Math.PI, 0));
    pos.set(-LEN / 2 + 4 + i * ((LEN - 8) / (N - 1)), y, sz * (DEP / 2 + 0.06));
    sc.set(scl * 0.9, scl, 1);
    m4.compose(pos, q, sc);
    im.setMatrixAt(k++, m4);
  }
  im.userData.noToon = true;
  g.add(im);
  g.position.set(CASEMATES.x, gy + 2.0, CASEMATES.z);
  g.rotation.y = Math.atan2(-QUAY.uz, QUAY.ux);                         // long side along the quay
  return bake(g);
}

// ---- cement silos -------------------------------------------------------------------------------------------------
function buildSilos(height) {
  const g = new THREE.Group();
  for (const sl of SILOS) {
    const gy = Math.max(height(sl.x, sl.z), 0.6);
    g.add(cyl(sl.r, sl.r, sl.h + 3, M.silo, sl.x, gy - 3, sl.z, 28));
    for (const by of [0.28, 0.62]) g.add(cyl(sl.r + 0.18, sl.r + 0.18, 1.4, M.siloBand, sl.x, gy + sl.h * by, sl.z, 28));
    g.add(cyl(sl.r + 0.3, 1.2, sl.r * 0.28, M.grey, sl.x, gy + sl.h, sl.z, 28));        // shallow cone roof
    g.add(cyl(1.2, 1.2, 3, M.dark, sl.x, gy + sl.h + sl.r * 0.28, sl.z, 8));
    // ladder cage
    g.add(box(0.8, sl.h, 0.8, M.grey, sl.x + sl.r + 0.35, gy, sl.z, 0));
  }
  // loading gantry between the two big tanks and down towards the wharf
  const [a, b] = SILOS;
  const ya = Math.max(height(a.x, a.z), 0.6) + a.h + 3, yb = Math.max(height(b.x, b.z), 0.6) + b.h + 3;
  g.add(bar([a.x, ya, a.z], [b.x, yb, b.z], 0.9, M.grey, 6));
  const [qx, qz] = quayToWorld(quayFrame(a.x, a.z).s + 5, -22);
  g.add(bar([a.x, ya - 1, a.z], [qx, QUAY_H + 7, qz], 0.8, M.grey, 6));
  g.add(box(3, 8, 3, M.grey, qx, QUAY_H, qz));
  return bake(g);
}

// ---- marina: floating pontoons with boats --------------------------------------------------------------------------
function buildMarina(world) {
  const g = new THREE.Group();
  const isSea = (x, z) => world.classAt(x, z) === CLS.SEA;
  const ang = 0.2;                                                    // the spine runs a little east of north-south
  const ux = Math.sin(ang), uz = Math.cos(ang), px = Math.cos(ang), pz = -Math.sin(ang);
  const P = (s, v) => [MARINA.x + ux * s + px * v, MARINA.z + uz * s + pz * v];
  const pont = (len, wid, s, v, rot) => {
    const [x, z] = P(s, v);
    const m = box(len, 0.5, wid, M.wood, 0, 0.0, 0);
    const holder = new THREE.Group();
    holder.add(m, box(len, 0.12, 0.25, M.white, 0, 0.5, wid / 2 - 0.12), box(len, 0.12, 0.25, M.white, 0, 0.5, -wid / 2 + 0.12));
    holder.position.set(x, 0.15, z);
    holder.rotation.y = rot;
    g.add(holder);
  };
  const rotAlong = Math.atan2(-uz, ux) + Math.PI / 2 * 0;
  // spine (along u) and finger piers (along p)
  const spineS0 = -85, spineS1 = 95;
  let okSpine = true;
  for (let s = spineS0; s <= spineS1; s += 10) { const [x, z] = P(s, 0); if (!isSea(x, z)) okSpine = false; }
  if (!okSpine) { /* the basin is a little narrower than the plan: still build what floats */ }
  pont(spineS1 - spineS0, 2.4, (spineS0 + spineS1) / 2, 0, Math.atan2(-uz, ux));
  // ramp to the shore
  const fingers = [];
  for (let s = spineS0 + 8; s <= spineS1 - 6; s += 15) for (const sd of [-1, 1]) fingers.push([s, sd]);
  const boats = [];
  for (const [s, sd] of fingers) {
    const [ex, ez] = P(s, sd * 15);
    if (!isSea(ex, ez)) continue;
    const [mx, mz] = P(s, sd * 8.2);
    pont(16, 1.4, s, sd * 8.2, Math.atan2(-pz * 0 - uz * 0 - uz, ux) + Math.PI / 2 - 0);
    void mx; void mz;
    // two boats, one each side of the finger (berthed bow-out, away from the spine)
    for (const o of [-3.4, 3.4]) {
      const [bx, bz] = P(s + o, sd * 12.6);
      if (isSea(bx, bz) && isSea(...P(s + o, sd * 17))) boats.push([bx, bz, sd]);
    }
  }
  // the boats: instanced hull + cabin + stripe, white with a few colours
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.5, -4.4); hullShape.lineTo(1.5, -4.4); hullShape.quadraticCurveTo(1.6, 1.5, 0, 4.4); hullShape.quadraticCurveTo(-1.6, 1.5, -1.5, -4.4);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.5, bevelEnabled: false, curveSegments: 4 });
  hullGeo.rotateX(-Math.PI / 2); hullGeo.translate(0, -0.45, 0);
  const cabinGeo = new THREE.BoxGeometry(2.0, 1.2, 2.6);
  const stripeGeo = new THREE.BoxGeometry(3.2, 0.25, 7.6);
  const mk = (geo, color) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshToonMaterial({ color: 0xffffff }), Math.max(1, boats.length)); m.count = boats.length; m.userData.noToon = true; void color; return m; };
  const hullM = mk(hullGeo), cabM = mk(cabinGeo), strM = mk(stripeGeo);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), col = new THREE.Color();
  const palette = [0x2d6fd0, 0xe0463a, 0x1f3f77, 0x2f8f6f, 0xf0922d, 0x23262b];
  boats.forEach(([x, z, sd], i) => {
    const r = ((i * 2654435761) >>> 0) / 4294967296;
    const yaw = Math.atan2(-pz * sd, px * sd) + (r - 0.5) * 0.08;
    q.setFromEuler(new THREE.Euler(0, yaw, 0));
    const k = 0.8 + r * 0.5;
    sc.set(k, k, k);
    pos.set(x, 0.05, z); m4.compose(pos, q, sc); hullM.setMatrixAt(i, m4);
    hullM.setColorAt(i, col.setHex(0xf6f4ee));
    pos.set(x, 1.5 * k, z + 0); m4.compose(pos, q, sc); cabM.setMatrixAt(i, m4);
    cabM.setColorAt(i, col.setHex(0xf6f4ee));
    pos.set(x, 1.0 * k, z); m4.compose(pos, q, sc); strM.setMatrixAt(i, m4);
    strM.setColorAt(i, col.setHex(palette[i % palette.length]));
  });
  for (const m of [hullM, cabM, strM]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.frustumCulled = false; g.add(m); }
  // shore link: find the nearest land to the spine (marching sideways and along it), then run a gangway ramp to it
  // and put the harbour office on the shore behind it
  let best = null;
  const tryDir = (s0, dv, du) => {
    for (let d = 2; d <= 160; d += 2) {
      const [x, z] = P(s0 + du * d, dv * d);
      if (!isSea(x, z)) { if (!best || d < best.d) best = { d, s0, dv, du }; return; }
    }
  };
  for (let s = spineS0; s <= spineS1; s += 10) { tryDir(s, 1, 0); tryDir(s, -1, 0); }
  tryDir(spineS0, 0, -1); tryDir(spineS1, 0, 1);
  let office = null;
  if (best) {
    const [ax, az] = P(best.s0, 0);
    const [bx, bz] = P(best.s0 + best.du * (best.d + 3), best.dv * (best.d + 3));
    const hl = Math.max(world.landHeight ? world.landHeight(bx, bz) : 1.5, 0.8);
    const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(-(bz - az), bx - ax);
    const holder = new THREE.Group();
    holder.position.set((ax + bx) / 2, 0.4, (az + bz) / 2); holder.rotation.y = yaw;
    const slab = box(len + 1, 0.3, 2.2, M.wood, 0, 0, 0);
    slab.rotation.z = Math.atan2(hl - 0.5, len) * 0.9;
    holder.add(slab);
    for (const sd of [-1, 1]) { const rail = box(len, 0.9, 0.1, M.white, 0, 0.2, sd * 1.05); rail.rotation.z = slab.rotation.z; holder.add(rail); }
    g.add(holder);
    // harbour office: a small cream building with a gable roof facing the basin, and a fuel dock sign pole
    const dirx = (bx - ax) / len, dirz = (bz - az) / len;
    const ox = bx + dirx * 9, oz = bz + dirz * 9, oy = Math.max(world.landHeight ? world.landHeight(ox, oz) : hl, 0.8);
    const off = new THREE.Group();
    off.position.set(ox, oy, oz); off.rotation.y = yaw - Math.PI / 2;
    off.add(box(9, 3.4, 6, M.cream, 0, 0, 0), box(9.2, 0.25, 1.6, M.white, 0, 2.6, 3.4));            // walls + awning
    const roof = gableRoof(9, 6, 1.6, M.roofRed, 0.5); roof.position.y = 3.4; off.add(roof);
    off.add(box(1.0, 2.0, 0.15, M.blue, -2.5, 0, 3.05), box(3.2, 1.2, 0.12, M.glass, 1.5, 1.0, 3.05));  // door + shop window
    off.add(cyl(0.12, 0.12, 5, M.grey, 6, 0, 3.5, 6), box(1.8, 0.9, 0.12, M.orange, 6, 3.6, 3.5));        // sign
    g.add(off);
    office = [ox, oz];
  }
  g.userData.boats = boats.length;
  g.userData.office = office;
  g.userData.link = best;
  return bake(g);
}

// ---------------------------------------------------------------------------------------------------------------
export function buildDockyard(scene, world, height) {
  const root = new THREE.Group();
  const quay = new THREE.Group();
  buildQuay(quay);
  root.add(quay);
  // the cruise ship, port side to the fenders, with mooring lines
  const ship = buildShip();
  const sp = shipPose();
  ship.position.set(sp.x, 0, sp.z);
  ship.rotation.y = sp.heading;
  root.add(ship);
  const lines = new THREE.Group();
  for (const sOff of [-118, -92, 72, 100, 124]) {
    const sShip = SHIP.s + sOff;
    const [lx, lz] = quayToWorld(sShip, SHIP.gap + 0.4);
    const [bx, bz] = quayToWorld(sShip + (sOff < 0 ? -9 : 9), -0.3);
    lines.add(bar([lx, 8.5, lz], [bx, QUAY_H + 0.5, bz], 0.07, M.rope, 4));
  }
  root.add(lines);
  // gangways
  for (const sOff of [-30, 40]) {
    const [ax, az] = quayToWorld(SHIP.s + sOff, -2);
    const [bx, bz] = quayToWorld(SHIP.s + sOff, SHIP.gap + 0.5);
    lines.add(bar([ax, QUAY_H + 0.3, az], [bx, 6.2, bz], 0.6, M.grey, 4));
  }
  const keep = buildKeep(height);
  const cas = buildCasemates(height);
  const silos = buildSilos(height);
  const marina = buildMarina(world);
  root.add(keep, cas, silos, marina);
  scene.add(root);
  // the cartoon look: banded toon shading + outlines; everything near the water is cut at the sea level
  toonifyAircraft(root, { outline: true, waterClip: true });
  return { root, ship, quay, keep, cas, silos, marina, boats: marina.userData.boats, shipPose: sp };
}

// shared building helpers (js/seabase.js uses the same materials and the mesh merger)
export { M, std, box, cyl, bar, bake, gableRoof, smooth };
