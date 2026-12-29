// Bermuda palmettos and cedars — run with: npm test (node test/natives.test.mjs). Where they stand and how heavy they are.
import * as THREE from 'three';
import { fileURLToPath } from 'node:url';
import { loadWorldNode, CLS } from '../js/world.js';
import { setWorld } from '../js/terrain.js';
import { buildTrees } from '../js/scenery.js';
let passed = 0, failed = 0;
function check(name, ok, info = '') { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('  FAIL ' + name + '  [' + info + ']'); } }

const w = await loadWorldNode(fileURLToPath(new URL('../data/', import.meta.url)));
setWorld(w);
const scene = new THREE.Scene(), t = buildTrees(scene, w), occ = w.occ || w.buildOccupancy(), L = w.L;
const nearSand = ([x, z], R) => { for (let a = 0; a < 6.28; a += 0.3) for (let r = 0; r <= R; r += 4) if (w.classAt(x + Math.cos(a) * r, z + Math.sin(a) * r) === CLS.BEACH) return true; return false; };
check('there are palmettos and cedars', t.palms > 10000 && t.cedars > 10000 && t.cedars < 50000, `${t.palms} ${t.cedars}`);
check('no palmetto within 28 m of a beach', !t.palmSpots.some((p) => nearSand(p, 28)));
const bad = t.cedarSpots.filter(([x, z]) => {
  const c = w.classAt(x, z), k = Math.floor((z - L.zmin) / L.res) * L.w + Math.floor((x - L.xmin) / L.res);
  return [CLS.BEACH, CLS.SEA, CLS.WATER, CLS.PAVE, CLS.AIRFIELD].includes(c) || occ[k] || w.road[k] > 30 || (w.noVeg && w.noVeg(x, z));
});
check('cedars keep off beaches, water, roads, houses and the airfield', bad.length === 0, bad.length);
const tris = {}, count = {};
let finite = true;
scene.traverse((o) => {
  if (!o.isInstancedMesh || !/palmetto|Cedar/.test(o.name)) return;
  const p = o.geometry.attributes.position; tris[o.name] = p.count / 3; count[o.name] = (count[o.name] || 0) + o.count;
  finite &&= p.array.every(Number.isFinite) && o.instanceMatrix.array.every(Number.isFinite);
});
console.log('     triangles', JSON.stringify(tris), 'count', JSON.stringify(count), 'other trees', t.total);
check('all numbers are finite', finite);
check('the distant models are light', tris.palmettoFar <= 60 && tris.youngCedarFar <= 30 && tris.oldCedarFar <= 30, JSON.stringify(tris));
check('every spot is drawn once per level', count.palmetto === t.palms && count.youngCedar + count.oldCedar === t.cedars && count.palmettoFar === t.palms);
const seen = () => { const s = {}; scene.traverse((o) => { if (o.visible && /palmetto|Cedar/.test(o.name)) s[o.name] = 1; }); return s; };
const [px, pz] = t.palmSpots[Math.floor(t.palmSpots.length / 2)];
t.update({ x: px, y: 5, z: pz }); const a = seen(); t.update({ x: px, y: 2000, z: pz }); const b = seen();
check('detailed close up, light from high up', a.palmetto && a.palmettoFar && !b.palmetto && b.palmettoFar, JSON.stringify([a, b]));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
