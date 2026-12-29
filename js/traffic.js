// Drawing the traffic: Bermuda's pink and blue buses, small cars, taxis, electric two-seaters, vans, trucks and scooters with riders,
// modelled in Blender (tools/blender/vehicles.py -> js/models/vehicles.js). Behaviour is in js/traffic-plan.js, the parked rows of
// Hamilton in js/parked-plan.js.
//
// Each model has three levels of detail, chosen by its size on screen, and every level is one instanced mesh that is refilled each frame
// with the vehicles in view. A corner carries a PART (paint, glass, tyre ...): the shader looks the colour up, so each vehicle has its own
// paint, each rider their own jacket and helmet, and the tail lights glow under braking.

import * as THREE from 'three';
import DATA from './models/vehicles.js';
import { buildNetwork, createTraffic, TYPES, TYPE_NAMES } from './traffic-plan.js';

export const MODEL_NAMES = Object.keys(DATA);
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** level: 0 close up, 1 middle distance, 2 far. +z is forward, wheels on y 0. */
export function vehicleGeometry(name, level = 0) {
  const d = DATA[name].lods[level], q = new Int16Array(bytes(d.pos).buffer), nr = new Int8Array(bytes(d.nrm).buffer), part = bytes(d.part), n = d.n * 3;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), pt = new Uint8Array(n);
  for (let i = 0; i < n * 3; i++) pos[i] = q[i] / 500;
  for (let i = 0; i < n; i++) { nor[i * 4] = nr[i * 3]; nor[i * 4 + 1] = nr[i * 3 + 1]; nor[i * 4 + 2] = nr[i * 3 + 2]; pt[i] = part[(i / 3) | 0]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('part', new THREE.BufferAttribute(pt, 1));
  g.userData.tris = d.n;
  return g;
}

// the colours of the parts, in the order of tools/blender/vehicles.py (0 and 1 are the vehicle's own two colours)
const PALETTE = [0xffffff, 0xffffff, 0x24384a, 0x17181c, 0x2c2f35, 0xb9bec5, 0xfff3c8, 0xa8241c, 0xf27fb0, 0x2b63bd, 0xf5f5f0, 0xb98260, 0x2a3350, 0xf4c62a, 0xf39a2b, 0xffffff];
let rampTex = null;
function ramp() {
  if (!rampTex) { rampTex = new THREE.DataTexture(new Uint8Array([150, 220, 255]), 3, 1, THREE.RedFormat); rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.generateMipmaps = false; rampTex.needsUpdate = true; }
  return rampTex;
}
function vehicleMaterial() {
  const m = new THREE.MeshToonMaterial({ gradientMap: ramp() });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPal = { value: PALETTE.map((h) => new THREE.Color(h)) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n attribute float part; attribute vec4 aSecond; uniform vec3 uPal[16]; varying vec3 vPaint; varying float vGlow;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        int pt = int(part + 0.5);
        vPaint = pt == 0 ? instanceColor.rgb : pt == 1 ? aSecond.rgb : uPal[pt];
        vGlow = pt == 7 ? aSecond.a * 0.9 : pt == 6 ? 0.25 : 0.0;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n varying vec3 vPaint; varying float vGlow;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = vPaint;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vPaint * (0.10 + vGlow);');
  };
  m.customProgramCacheKey = () => 'vehicle2';
  return m;
}
/** a soft dark patch on the road under each vehicle, so it stands on the ground */
function shadowMesh(cap) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x0a0e18, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position.xz * 2.0;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec2 vP;')
      .replace('#include <color_fragment>', 'vec2 e = smoothstep(vec2(1.0), vec2(0.6), abs(vP)); diffuseColor.a = 0.5 * e.x * e.y;');
  };
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.count = 0; mesh.name = 'traffic:shadows';
  return mesh;
}

// paint: mostly white and silver, some bright ones
const CAR_PAINT = [[0xf2f2f0, 22], [0xc9ccd1, 15], [0x2b2d33, 9], [0x2f6fc0, 11], [0xc8322b, 10], [0x7d8289, 6], [0x2f8a62, 5], [0xf0c83c, 5], [0xe6dcc6, 5], [0x7a2c3a, 3], [0x62bfe0, 6], [0xf08a3c, 3]];
const SCOOTER_PAINT = [[0xd8382d, 20], [0x2f6fd0, 18], [0xf2f2f0, 18], [0x24262c, 18], [0xf2c230, 9], [0x3fb0a0, 8], [0xf27fb0, 5], [0xb9bec5, 6]];
const WORK_PAINT = [[0xf5f5f0, 60], [0x2f6fc0, 10], [0xf0c83c, 10], [0x2f8a62, 10], [0xc8322b, 10]];
const MICRO_PAINT = [[0xf5f5f0, 30], [0xf08a3c, 20], [0x62bfe0, 25], [0x9ccc4a, 25]];
const TAXI_PAINT = [[0xf5f5f0, 45], [0xc9ccd1, 25], [0x2b2d33, 12], [0x2f6fc0, 10], [0xe6dcc6, 8]];
const RIDER = [0xd8382d, 0xf2c230, 0x2f6fd0, 0xf2f2f0, 0x33363f, 0x2f9a54, 0xee7f2a, 0xf27fb0];
const pickWeighted = (list, u) => { const tot = list.reduce((a, b) => a + b[1], 0); let a = 0; for (const [c, w] of list) { a += w; if (u * tot < a) return c; } return list[0][0]; };
const PAINT = { car: CAR_PAINT, scooter: SCOOTER_PAINT, van: WORK_PAINT, truck: WORK_PAINT, micro: MICRO_PAINT, taxi: TAXI_PAINT, bus: [[0xffffff, 1]] };
const modelOf = (type, u) => (type === 'car' ? (u < 0.58 ? 'hatch' : 'suv') : type === 'scooter' ? (u < 0.84 ? 'scooter' : 'scooter2') : type);

export const CLOSE_PX = 130, MID_PX = 26, MIN_PX = 1.3, SHADOW_PX = 14;      // length on screen, in pixels, for each level of detail
const CAP = 256;

export function buildTraffic(scene, roadsNet, opts = {}) {
  if (!roadsNet || !roadsNet.length) return { stats: { vehicles: 0 }, parkedAt: [], update() {}, setQuality() {}, count: 0 };
  const net = buildNetwork(roadsNet), sim = createTraffic(net, { seed: 7, ...opts }), parked = opts.parked || [];
  const group = new THREE.Group(); group.name = 'traffic'; scene.add(group);
  const mat = vehicleMaterial(), tmp = new THREE.Color(), sets = {};
  for (const name of MODEL_NAMES) sets[name] = [0, 1, 2].map((l) => {
    const geo = vehicleGeometry(name, l), st = { mesh: new THREE.InstancedMesh(geo, mat, 1), n: 0, cap: 0, geo };
    st.mesh.frustumCulled = false; st.mesh.name = `traffic:${name}:${l}`; group.add(st.mesh);
    st.room = (n) => {
      if (n <= st.cap) return;
      const c = Math.max(CAP, n * 2), grow = (old, k) => { const b = new Float32Array(c * k); if (old && st.cap) b.set(old.array.subarray(0, st.cap * k)); return new THREE.InstancedBufferAttribute(b, k).setUsage(THREE.DynamicDrawUsage); };
      const old = [st.mesh.instanceMatrix, st.mesh.instanceColor, geo.getAttribute('aSecond')]; st.mesh.dispose(); geo.dispose();
      st.mesh.instanceMatrix = grow(old[0], 16); st.mesh.instanceColor = grow(old[1], 3); geo.setAttribute('aSecond', grow(old[2], 4)); st.cap = c;
    };
    st.room(1); st.mesh.count = 0;
    return st;
  });
  const shadows = shadowMesh(1024); group.add(shadows);

  // everything that can be drawn: the moving vehicles, then the parked ones
  const items = [];
  const add = (o, type, model, u, u2) => {
    tmp.set(pickWeighted(PAINT[type], u)); const it = { o, model, sets: sets[model], len: TYPES[type].len, wid: TYPES[type].wid, r: tmp.r, g: tmp.g, b: tmp.b };
    tmp.set(RIDER[Math.floor(u2 * RIDER.length) % RIDER.length]); it.r2 = tmp.r; it.g2 = tmp.g; it.b2 = tmp.b; items.push(it);
  };
  for (const v of sim.vehicles) add(v, v.type, modelOf(v.type, v.hue2), v.hue, (v.hue2 * 7.3) % 1);
  const nMoving = items.length;
  // the parked ones never move: their matrices are made once, and whole blocks of 80 m are skipped when out of view
  const blocks = new Map();
  for (const p of parked) {
    add({ ...p, roll: p.kind === 'scooter' ? 0.12 : 0, brake: 0, id: -1 }, p.kind, p.kind === 'scooter' ? 'parked' : modelOf('car', p.u2), p.u, p.u2);
    const it = items.pop(), key = Math.floor(p.x / 80) + ',' + Math.floor(p.z / 80); let b = blocks.get(key);
    if (!b) blocks.set(key, b = { x: (Math.floor(p.x / 80) + 0.5) * 80, y: p.y, z: (Math.floor(p.z / 80) + 0.5) * 80, list: [] });
    b.list.push(it);
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), flat = new THREE.Vector3();
  const proj = new THREE.Matrix4(), frustum = new THREE.Frustum(), ball = new THREE.Sphere(), eye = new THREE.Vector3();
  let frac = 1, haveCam = false;
  const stats = { vehicles: nMoving, parked: parked.length, km: net.stats.km, junctions: net.stats.junctions, byType: Object.fromEntries(TYPE_NAMES.map((t) => [t, sim.vehicles.filter((v) => v.type === t).length])), drawn: 0, tris: 0, levels: [0, 0, 0], simMs: 0 };
  // near enough to notice a vehicle appear or vanish?
  sim.seen = (x, y, z) => { const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z); if (d < 60) return true; if (d > 1800) return false; ball.center.set(x, y, z); ball.radius = 8; return !haveCam || frustum.intersectsSphere(ball); };

  function update(dt, cam, px, camera = null) {
    const t0 = performance.now();
    eye.set(cam.x, cam.y, cam.z);
    sim.update(dt);
    stats.simMs += (performance.now() - t0 - stats.simMs) * 0.05;
    haveCam = !!camera;
    if (camera) { camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); }
    const pxl = px > 0 ? px : 0.0008, active = Math.round(nMoving * frac);
    for (const name of MODEL_NAMES) for (const st of sets[name]) st.n = 0;
    let shade = 0, drawn = 0, tris = 0; const lv = [0, 0, 0];
    const draw = (it, size) => {
      const v = it.o, l = size >= CLOSE_PX ? 0 : size >= MID_PX ? 1 : 2, st = it.sets[l], k = st.n++;
      if (k >= st.cap) st.room(k + 1);
      const c = st.mesh.instanceColor.array, s = st.geo.attributes.aSecond.array, M = st.mesh.instanceMatrix.array;
      if (it.m) M.set(it.m, k * 16);
      else { e.set(-v.pitch, v.yaw, v.roll); q.setFromEuler(e); p.set(v.x, v.y, v.z); m4.compose(p, q, one); m4.toArray(M, k * 16); if (v.id < 0) it.m = Float32Array.from(m4.elements); }
      c[k * 3] = it.r; c[k * 3 + 1] = it.g; c[k * 3 + 2] = it.b; s[k * 4] = it.r2; s[k * 4 + 1] = it.g2; s[k * 4 + 2] = it.b2; s[k * 4 + 3] = v.brake;
      if (size >= SHADOW_PX && shade < 1024) { e.set(-v.pitch, v.yaw, 0); q.setFromEuler(e); p.set(v.x, v.y + 0.02, v.z); flat.set(it.wid * 1.3, 1, it.len * 1.12); m4.compose(p, q, flat); m4.toArray(shadows.instanceMatrix.array, shade++ * 16); }
      drawn++; lv[l]++; tris += st.geo.userData.tris;
    };
    for (let i = 0; i < active; i++) {
      const it = items[i], v = it.o, dx = v.x - cam.x, dy = v.y - cam.y, dz = v.z - cam.z, d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz)), size = it.len / (d * pxl);
      let on = size >= MIN_PX;
      if (on && camera) { ball.center.set(v.x, v.y + 1, v.z); ball.radius = it.len * 0.6 + 0.5; on = frustum.intersectsSphere(ball); }
      v.far = d > 700 || (!on && d > 150);
      if (on) draw(it, size);
    }
    for (const b of blocks.values()) {
      const d0 = Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z) - 60;
      if (4.1 / (Math.max(1, d0) * pxl) < MIN_PX) continue;
      if (camera) { ball.center.set(b.x, b.y, b.z); ball.radius = 64; if (!frustum.intersectsSphere(ball)) continue; }
      for (const it of b.list) { const v = it.o, size = it.len / (Math.max(1, Math.hypot(v.x - cam.x, v.y - cam.y, v.z - cam.z)) * pxl); if (size >= MIN_PX) draw(it, size); }
    }
    for (const name of MODEL_NAMES) for (const st of sets[name]) {
      st.mesh.count = st.n; st.mesh.visible = st.n > 0; if (!st.n) continue;
      for (const a of [st.mesh.instanceMatrix, st.mesh.instanceColor, st.geo.attributes.aSecond]) { a.clearUpdateRanges(); a.addUpdateRange(0, st.n * a.itemSize); a.needsUpdate = true; }
    }
    shadows.count = shade; shadows.visible = shade > 0;
    if (shade) { shadows.instanceMatrix.clearUpdateRanges(); shadows.instanceMatrix.addUpdateRange(0, shade * 16); shadows.instanceMatrix.needsUpdate = true; }
    stats.drawn = drawn; stats.tris = tris; stats.levels = lv;
  }
  return {
    sim, group, count: nMoving, update, stats, parkedAt: parked.map((o) => [o.x, o.z]),
    get drawn() { return stats.drawn; },
    setQuality(Q) { frac = Math.min(1, Math.max(0.15, Q.life ?? 1)); sim.active = Math.round(nMoving * frac); },
  };
}
