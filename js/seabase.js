// The old flying-boat base on Darrell's Island, in the south of the Great Sound: Imperial Airways and Pan American flew the
// Bermuda–New York service from here in the 1930s. A levelled apron with two arched hangars, a slipway and a jetty,
// a windsock, and a Boeing 314 moored off the T-head.
//
//  * applySeabaseWorld(world) — run once when the world loads (after the Dockyard's): levels the apron, takes out the OSM
//    boxes it replaces, keeps trees off it.
//  * buildSeabase(scene, world) — the models.
//
// Positions are read off the baked map (the island's north shore runs along z ≈ 8570–8590 here); change them below if
// something is a few metres off. The island's identification is inferred from the map (no names are baked in).

import * as THREE from 'three';
import { toonifyAircraft } from './look.js';
import { createClipper } from './seaplanes.js';
import { M, std, box, cyl, bar, bake, smooth } from './dockyard.js';

export const BASE = {
  x0: -13590, x1: -13380, z0: 8574, z1: 8652,       // the levelled apron / hangar ground
  h: 2.6,                                            // its height above the sea
  hangarA: { x: -13520, z: 8622, len: 64, dep: 32, wall: 5.5, rise: 5.5 },
  hangarB: { x: -13428, z: 8630, len: 34, dep: 22, wall: 4.5, rise: 3.8 },
  slip: { x: -13555, z: 8576, w: 22, len: 40 },
  jetty: { x: -13455, z0: 8576, z1: 8482, w: 5 },
  moored: { x: -13492, z: 8452, headingDeg: 300 },
  mast: { x: -13384, z: 8588 },
};

export function applySeabaseWorld(w) {
  if (w.seabase) return w.seabase;
  const orig = w.landHeight.bind(w);
  const dIn = (x, z) => Math.max(BASE.x0 - x, x - BASE.x1, BASE.z0 - z, z - BASE.z1);      // metres outside the apron (<0 inside)
  w.landHeight = (x, z) => {
    const h = orig(x, z);
    if (x < BASE.x0 - 40 || x > BASE.x1 + 40 || z < BASE.z0 - 40 || z > BASE.z1 + 40) return h;
    const o = dIn(x, z);
    const wgt = o <= 0 ? 1 : 1 - smooth(0, 34, o);
    return h + (BASE.h - h) * wgt;
  };
  const prev = w.noVeg;
  w.noVeg = (x, z) => (prev && prev(x, z)) || dIn(x, z) < 8;
  // the OSM boxes that the hangars replace
  const B = w.buildings, keep = [];
  for (let i = 0; i < B.length / 7; i++) {
    if (B[i * 7] > BASE.x0 && B[i * 7] < BASE.x1 && B[i * 7 + 1] > BASE.z0 - 6 && B[i * 7 + 1] < BASE.z1) continue;
    keep.push(i);
  }
  const removed = B.length / 7 - keep.length;
  if (removed) {
    const nb = new Float32Array(keep.length * 7);
    keep.forEach((i, k) => nb.set(B.subarray(i * 7, i * 7 + 7), k * 7));
    w.buildings = nb; w.nBuildings = keep.length; w.occ = null;
  }
  w.seabase = { removed };
  return w.seabase;
}

// an arched hangar: straight walls, a half-ellipse roof, big door frame on the north face (−z)
function hangar(h, wallMat, roofMat) {
  const g = new THREE.Group();
  const sh = new THREE.Shape();
  const hw = h.dep / 2;
  sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, h.wall);
  const N = 14;
  for (let i = 1; i <= N; i++) { const a = (i / N) * Math.PI; sh.lineTo(hw * Math.cos(a), h.wall + h.rise * Math.sin(a)); }
  sh.lineTo(-hw, h.wall); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: h.len, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -h.len / 2); geo.rotateY(Math.PI / 2);                // the arch profile in z, the length along x
  const body = new THREE.Mesh(geo, roofMat);
  g.add(body);
  // end walls with the door: the big door is on the sea (north, −z) side, so rotate the arch: doors face the water
  const doorW = h.len * 0.78, doorH = h.wall + h.rise * 0.5;
  g.add(box(doorW, doorH, 0.3, M.glassDk, 0, 0, -hw - 0.05));
  for (let i = -3; i <= 3; i++) g.add(box(0.35, doorH, 0.4, M.concreteDk, i * doorW / 6, 0, -hw - 0.1));
  g.add(box(doorW + 0.8, 0.5, 0.5, M.concreteDk, 0, doorH, -hw - 0.1));
  // a plinth
  g.add(box(h.len + 1, 0.4, h.dep + 1, M.concrete, 0, -0.2, 0));
  void wallMat;
  return g;
}

function signTexture(text) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#143b66'; x.fillRect(0, 0, 1024, 128);
  x.strokeStyle = '#f4efe2'; x.lineWidth = 6; x.strokeRect(6, 6, 1012, 116);
  x.fillStyle = '#f4efe2'; x.font = 'bold 62px "Avenir Next","Segoe UI",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 512, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function buildSeabase(scene, world) {
  void world;
  const root = new THREE.Group();
  const g = new THREE.Group();
  const roofA = std(0xcfd3d6), roofB = std(0xc9b99a);
  // apron: a concrete slab over the levelled ground, from the shore back to the hangars
  const ax = (BASE.x0 + BASE.x1) / 2, az = BASE.z0 + 15;
  g.add(box(BASE.x1 - BASE.x0 - 10, 0.25, 34, M.concrete, ax, BASE.h - 0.15, az));
  // hangars (long axis east–west, doors to the north)
  for (const [hc, roof] of [[BASE.hangarA, roofA], [BASE.hangarB, roofB]]) {
    const h = hangar(hc, M.cream, roof);
    h.position.set(hc.x, BASE.h, hc.z);
    g.add(h);
  }
  // the sign over the big hangar's doors
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.25), new THREE.MeshBasicMaterial({ map: signTexture('DARRELL\'S ISLAND · FLYING BOAT BASE'), side: THREE.DoubleSide }));
  sign.userData.noToon = true;
  const A = BASE.hangarA;
  sign.position.set(A.x, BASE.h + A.wall + A.rise * 0.62 + 2.2, A.z - A.dep / 2 - 0.5);
  sign.rotation.y = Math.PI;                                               // the plane faces +z by default: turn it to face the sea (north)
  root.add(sign);
  // slipway: a concrete ramp from the apron down under the water
  const S = BASE.slip;
  const drop = BASE.h + 1.6, rise = Math.atan2(drop, S.len - 4);
  const ramp = new THREE.Group();
  const slab = box(S.w, 0.5, Math.hypot(S.len - 4, drop), M.concrete, 0, -0.25, 0);
  slab.rotation.x = -rise;                                                // − about x drops the −z (sea) end
  ramp.add(slab);
  ramp.position.set(S.x, BASE.h - drop / 2, S.z - (S.len - 4) / 2);
  g.add(ramp);
  for (const sd of [-1, 1]) g.add(box(0.5, 0.8, S.len * 0.7, M.concreteDk, S.x + sd * (S.w / 2 + 0.3), BASE.h - 0.1, S.z - S.len * 0.35));
  // jetty: timber deck on piles out to a T-head, with bollards and lamp posts
  const J = BASE.jetty, jl = J.z0 - J.z1, deckY = 1.5;
  g.add(box(J.w, 0.35, jl, M.wood, J.x, deckY, (J.z0 + J.z1) / 2));
  g.add(box(26, 0.35, 5.5, M.wood, J.x, deckY, J.z1 - 1));
  for (let i = 0; i <= 12; i++) {
    const z = J.z0 - i * (jl / 12);
    for (const sd of [-1, 1]) g.add(cyl(0.2, 0.2, deckY + 3, M.wood, J.x + sd * (J.w / 2 - 0.3), -3, z, 6));
  }
  for (const dx of [-12, -6, 6, 12]) { g.add(cyl(0.3, 0.3, 0.7, M.dark, J.x + dx, deckY + 0.35, J.z1 - 1, 8)); }
  for (const z of [J.z0 - 20, J.z0 - 55, J.z1 + 3]) {
    g.add(cyl(0.07, 0.07, 3.2, M.grey, J.x + 2.2, deckY + 0.35, z, 6));
    g.add(box(0.5, 0.3, 0.5, M.white, J.x + 2.2, deckY + 3.5, z));
  }
  // windsock mast and a flagpole
  const W = BASE.mast;
  g.add(cyl(0.12, 0.2, 9, M.white, W.x, BASE.h, W.z, 8));
  const sock = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3.4, 10, 1, true), std(0xf0792d, { side: THREE.DoubleSide }));
  sock.rotation.z = -Math.PI / 2; sock.position.set(W.x + 1.9, BASE.h + 8.6, W.z);
  g.add(sock);
  g.add(cyl(0.08, 0.1, 11, M.white, W.x - 8, BASE.h, W.z + 3, 6), box(2.2, 1.3, 0.05, M.red, W.x - 6.9, BASE.h + 9.3, W.z + 3));
  // a few oil drums / sheds on the apron for scale
  for (let i = 0; i < 5; i++) g.add(cyl(0.4, 0.4, 0.9, i % 2 ? M.blue : M.red, BASE.x0 + 22 + i * 1.1, BASE.h + 0.1, BASE.z0 + 12 + (i % 2) * 1.1, 8));
  g.add(box(6, 3.2, 4.5, M.cream, BASE.x1 - 28, BASE.h, BASE.z0 + 26), box(6.4, 0.3, 4.9, M.roofRed, BASE.x1 - 28, BASE.h + 3.2, BASE.z0 + 26));
  root.add(bake(g));
  // the moored flying boat, tied up off the T-head
  const clip = createClipper({});
  clip.root.position.set(BASE.moored.x, 0.2, BASE.moored.z);
  clip.root.rotation.y = -BASE.moored.headingDeg * Math.PI / 180;
  clip.applyView('chase');
  clip.setGearT(1);
  clip.root.userData.moored = true;
  root.add(clip.root);
  scene.add(root);
  toonifyAircraft(root, { outline: true, waterClip: true });
  return { root, moored: clip };
}
