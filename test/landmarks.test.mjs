// Landmarks: the Blender models load, stand on the ground, replace the map's boxes, and the layers switch with distance.
import * as THREE from 'three';
import { fileURLToPath } from 'node:url';
import { loadWorldNode } from '../js/world.js';
import { setWorld, height, meshHeight } from '../js/terrain.js';
import { planShore } from '../js/shore-plan.js';
import { BRIDGES, bridgeAt } from '../js/bridges-plan.js';
import { SITES, buildLandmarks, outside } from '../js/landmarks.js';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + (info ? '  [' + info + ']' : '')); } }

const w = await loadWorldNode(fileURLToPath(new URL('../data', import.meta.url)));
const before = w.nBuildings;
setWorld(w);
const names = Object.keys(SITES), hit = w.landmarkSites.hit;
check('every map box a model replaces was found, exactly once', names.every((n) => SITES[n].inside ? hit[n] > 10 : (hit[n] || 0) === SITES[n].drop.length), JSON.stringify(hit));
check('only a handful of map buildings are taken out', w.landmarkSites.removed <= 72 && before - w.nBuildings < 95, String(w.landmarkSites.removed));

const lm = buildLandmarks(new THREE.Scene(), height);
check('every landmark is in the model files', lm.list.length === names.length && names.length >= 27 && lm.list.every((l) => l.g && l.g.children.length));
let tris = 0, bad = 0, down = [];
const v = new THREE.Vector3();
for (const l of lm.list) {
  const box = new THREE.Box3();
  l.g.traverse((o) => {
    if (!o.isMesh || o.userData.isHull) return;
    const p = o.geometry.attributes.position; tris += o.geometry.index.count / 3;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (!Number.isFinite(v.x + v.y + v.z)) bad++; box.expandByPoint(v); }
  });
  l.box = box;
  const top = SITES[l.name].top;                                                // the height the distance layers go by
  if (Math.abs(box.max.y - top) > Math.max(4, top * 0.12) || box.min.y > -1.99) down.push(l.name + ' ' + box.min.y.toFixed(1) + '..' + box.max.y.toFixed(1));
}
check('no NaN in the geometry', bad === 0);
check('heights are plausible and foundations reach below ground', !down.length, down.join(', '));
check('triangle budget: under 290k for all of them', tris < 290000, String(tris));
const H = Object.fromEntries(lm.list.map((l) => [l.name, l.box.max.y]));
check('Gibbs Hill is about 36 m, St David\'s about half that', H.gibbs > 35 && H.gibbs < 39 && H.stdavid > 16 && H.stdavid < 20.5, JSON.stringify(H));
// no terrain above the ground floor inside a levelled plan, and no foundation left hanging
const poke = [];
for (const [n, s] of Object.entries(SITES)) {
  if (!s.pad || s.cap || s.ground || s.y === undefined) continue;
  for (let x = -s.r; x <= s.r; x += 6) for (let z = -s.r; z <= s.r; z += 6) {
    if (outside(s.pad, x, z) > 0) continue;
    const h = height(s.x + x, s.z + z);
    if (h > s.y + 0.3) poke.push(n + ' ' + h.toFixed(1));
  }
}
check('the ground stays below floor level on every levelled plot', !poke.length, poke.slice(0, 4).join(', '));
check('trees and grass keep off the plots', w.noVeg(SITES.cityhall.x, SITES.cityhall.z) && w.noVeg(SITES.southampton.x, SITES.southampton.z) && !w.noVeg(-9000, 9500));
// the wharf's ground stays under its deck, the Keep's under its ramparts, no crags on either
const W = SITES.wharf, K = SITES.keep, up = [];
for (let x = -200; x <= 180; x += 4) for (let z = -315; z <= 300; z += 4) if (outside(W.pad, x, z) < -2 && height(W.x + x, W.z + z) > 2.4) up.push('wharf ' + x + ',' + z);
for (let x = -140; x <= 120; x += 4) for (let z = -156; z <= 156; z += 4) { const o = outside(K.pad, x, z); if (o < 0 && o > -5 && height(K.x + x, K.z + z) > 9.6) up.push('keep ' + x + ',' + z + ' ' + height(K.x + x, K.z + z).toFixed(1)); }
check('no ground through the wharf deck or the ramparts', !up.length, up.length + ': ' + up.slice(0, 3).join(' '));
check('no crags on the wharf or the bridges', planShore(w).every((p) => !w.noRocks(p.x, p.z)) && w.noRocks(-14508, 4420));
// the bridges: on the map's own roads, level with the ground at both ends
const ends = Object.entries(BRIDGES).flatMap(([n, b]) => [b.line[0], b.line.at(-1)].map((p) => [n, p[2] - meshHeight(p[0], p[1])]));
check('the bridges meet the ground at both ends', ends.every((e) => Math.abs(e[1]) < 0.4), ends.map((e) => e[0] + ' ' + e[1].toFixed(2)).join(', '));
const on = {};
w.forEachRoad((kind, width, flags, p) => { if (kind > 1) return; for (let i = 0; i < p.length; i += 2) { const b = bridgeAt(p[i], p[i + 1], 0.6); if (b) on[b.name] = (on[b.name] || 0) + 1; } });
check('the main road runs along the centre of each bridge', on.causeway >= 20 && on.somersetbridge >= 6 && on.swingbridge >= 3, JSON.stringify(on));
// layers by distance
const px = 0.0008, G = lm.list.find((l) => l.name === 'gibbs'), at = (d) => { lm.update({ x: G.x + d, y: G.y, z: G.z }, px); return [G.g.visible, G.hulls[0].visible, G.fine[0].visible].map(Number).join(''); };
check('close: all layers; 1 km: outline only; 5 km: plain; 60 km: gone', at(200) === '111' && at(1000) === '110' && at(5000) === '100' && at(60000) === '000', [200, 1000, 5000, 60000].map(at).join(' '));
console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
