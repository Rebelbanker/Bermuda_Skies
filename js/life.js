// Ambient life for Bermuda: longtail birds wheeling along the coast, sailboats and motorboats with wakes in the
// sheltered water, and a cruise ship alongside at the Dockyard. Everything is instanced / a handful of draw calls and
// costs a few microseconds of CPU per frame.

import * as THREE from 'three';
import { getWorld } from './terrain.js';
import { CLS } from './world.js';
import { makeProjection } from '../tools/bake-lib.mjs';
import { seabedAt } from './seabed.js';
import { keepAlpha } from './post.js';
import { toonifyAircraft } from './look.js';
import { buildWhales } from './whales.js';

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------------------------- birds
function birdGeometry() {
  // forward = -z, wings along x. [x, y, z, weight(flap), r, g, b]
  const W = [0.98, 0.98, 0.96], K = [0.12, 0.12, 0.14], Y = [1.0, 0.62, 0.12];
  const v = [];
  const tri = (a, b, c) => v.push(a, b, c);
  // body
  tri([0, 0, -0.5, 0, ...Y], [-0.1, 0.02, -0.22, 0, ...W], [0.1, 0.02, -0.22, 0, ...W]);
  tri([-0.1, 0.02, -0.22, 0, ...W], [-0.1, 0, 0.18, 0, ...W], [0.1, 0.02, -0.22, 0, ...W]);
  tri([0.1, 0.02, -0.22, 0, ...W], [-0.1, 0, 0.18, 0, ...W], [0.1, 0, 0.18, 0, ...W]);
  tri([-0.1, 0, 0.18, 0, ...W], [0, 0, 0.32, 0, ...W], [0.1, 0, 0.18, 0, ...W]);
  // wings (white, black tips)
  for (const s of [-1, 1]) {
    tri([s * 0.08, 0.02, -0.2, 0, ...W], [s * 0.55, 0.0, -0.02, 0.55, ...W], [s * 0.08, 0.0, 0.18, 0, ...W]);
    tri([s * 0.55, 0.0, -0.02, 0.55, ...W], [s * 1.1, 0.0, 0.22, 1.0, ...K], [s * 0.08, 0.0, 0.18, 0, ...W]);
    tri([s * 0.55, 0.0, -0.02, 0.55, ...W], [s * 1.0, 0.0, -0.08, 1.0, ...K], [s * 1.1, 0.0, 0.22, 1.0, ...K]);
  }
  // the two long tail streamers
  tri([-0.02, 0, 0.3, 0, ...W], [0.0, 0, 1.45, 0, ...W], [0.02, 0, 0.3, 0, ...W]);
  tri([-0.05, 0, 0.3, 0, ...W], [-0.05, 0, 1.2, 0, ...W], [0.0, 0, 0.3, 0, ...W]);
  const n = v.length;
  const pos = new Float32Array(n * 3), w = new Float32Array(n), col = new Float32Array(n * 3);
  v.forEach((p, i) => { pos.set(p.slice(0, 3), i * 3); w[i] = p[3]; col.set(p.slice(4, 7), i * 3); });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aW', new THREE.BufferAttribute(w, 1));
  g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  return g;
}

function buildBirds(scene, max) {
  const geo = birdGeometry();
  const phase = new Float32Array(max), amp = new Float32Array(max);
  const aPhase = new THREE.InstancedBufferAttribute(phase, 1), aAmp = new THREE.InstancedBufferAttribute(amp, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPhase', aPhase); geo.setAttribute('aAmp', aAmp);
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float time; attribute float aW; attribute vec3 aCol; attribute float aPhase; attribute float aAmp;
      varying vec3 vCol;
      void main() {
        vec3 p = position;
        p.y += sin(time * 9.0 + aPhase) * aW * 0.42 * aAmp + aW * 0.12 * (1.0 - aAmp);   // flapping, or wings held up gliding
        vCol = aCol;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol;
      void main() { gl_FragColor = vec4(vCol, 1.0); }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  return { mesh, mat, aAmp, amp, phase, aPhase };
}

// ---------------------------------------------------------------------------------------------- boats
function hullGeometry() {
  // top-view outline, bow towards +z, deck about 0.34 above the waterline (unit length 1)
  const s = new THREE.Shape();
  s.moveTo(-0.15, 0.5); s.lineTo(0.15, 0.5); s.lineTo(0.17, -0.12); s.lineTo(0, -0.5); s.lineTo(-0.17, -0.12); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);           // shape y -> world -z (so the bow at shape y = -0.5 ends up at +z), extrusion -> up
  g.translate(0, -0.05, 0);
  return g;
}
function sailGeometry() {
  const g = new THREE.BufferGeometry();
  // mainsail in the centre plane: mast at z = 0.04, boom running aft; a jib forward of the mast
  const p = [0, 0.08, 0.04, 0, 1.15, 0.04, 0, 0.08, -0.36,       0, 0.1, 0.1, 0, 1.0, 0.06, 0, 0.1, 0.4];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}
function cabinGeometry() {
  const g = new THREE.BoxGeometry(0.14, 0.16, 0.26);
  g.translate(0, 0.58, -0.08);
  return g;
}
function wakeGeometry() {
  const g = new THREE.BufferGeometry();
  const p = [0, 0, -0.45, -0.55, 0, -4.2, 0.55, 0, -4.2,     0, 0, -0.45, -0.12, 0, -4.2, 0.12, 0, -4.2];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('aA', new THREE.Float32BufferAttribute([0.85, 0.0, 0.0, 1.0, 0.45, 0.45], 1));
  return g;
}

function buildBoats(scene, world, sb, count) {
  const rng = mulberry32(777);
  const L = world.L;
  const boats = [];
  const seaOK = (x, z) => world.classAt(x, z) === CLS.SEA;
  let tries = 0;
  while (boats.length < count && tries++ < 40000) {
    const x = L.xmin - 1500 + rng() * (L.w * L.res + 3000), z = L.zmin - 1500 + rng() * (L.h * L.res + 3000);
    if (!seaOK(x, z)) continue;
    const s = seabedAt(sb, x, z);
    if (!s.inside || s.depth < 2.6 || s.depth > 45 || s.swell > 0.55 || s.reef > 0.6) continue;
    // clear of the shore: no land within 70 m, and some land within 2.2 km (harbours, sounds and the lagoon rim)
    let clear = true, near = false;
    for (let a = 0; a < 8 && clear; a++) { const c = Math.cos(a * 0.785), sn = Math.sin(a * 0.785); if (!seaOK(x + c * 70, z + sn * 70)) clear = false; }
    if (!clear) continue;
    for (let a = 0; a < 8 && !near; a++) for (let d = 300; d <= 2200; d += 500) if (!seaOK(x + Math.cos(a * 0.785) * d, z + Math.sin(a * 0.785) * d)) { near = true; break; }
    if (!near) continue;
    const sail = rng() < 0.62;
    boats.push({
      x, z, h: rng() * Math.PI * 2, sail, len: sail ? 7 + rng() * 9 : 6 + rng() * 8,
      v: rng() < 0.35 ? 0 : (sail ? 1.5 + rng() * 3.5 : 3 + rng() * 6), turn: 0, t: rng() * 100, wander: rng() * 6,
      hullCol: sail ? 0xf4f6f8 : [0xf4f6f8, 0xffffff, 0xd9e4ef, 0xf6e7c3][Math.floor(rng() * 4)],
      sailCol: [0xffffff, 0xfff2cf, 0xff6a5c, 0x4aa3ff, 0xffd13a, 0xffffff][Math.floor(rng() * 6)],
      stripe: [0x2457b8, 0xe0463a, 0x1d8f6e, 0x2b2f3a][Math.floor(rng() * 4)],
    });
  }
  const sails = boats.filter((b) => b.sail), motors = boats.filter((b) => !b.sail);
  const toon = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: (() => { const t = new THREE.DataTexture(new Uint8Array([140, 215, 255]), 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })() });
  const hull = new THREE.InstancedMesh(hullGeometry(), toon, boats.length);
  const sailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const sailMesh = new THREE.InstancedMesh(sailGeometry(), sailMat, Math.max(1, sails.length));
  const cabin = new THREE.InstancedMesh(cabinGeometry(), toon, Math.max(1, motors.length));
  const wakeMat = keepAlpha(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(1.0, 1.0, 1.0, vA * 0.55); }',
  }));
  const wake = new THREE.InstancedMesh(wakeGeometry(), wakeMat, boats.length);
  wake.renderOrder = 4;
  for (const m of [hull, sailMesh, cabin, wake]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
  const c = new THREE.Color();
  boats.forEach((b, i) => hull.setColorAt(i, c.set(b.hullCol)));
  sails.forEach((b, i) => sailMesh.setColorAt(i, c.set(b.sailCol)));
  motors.forEach((b, i) => cabin.setColorAt(i, c.set(b.stripe)));
  hull.instanceColor.needsUpdate = sailMesh.instanceColor.needsUpdate = cabin.instanceColor.needsUpdate = true;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
  const qLean = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
  let clock = 0;
  function update(dt, active) {
    clock += dt;
    let si = 0, mi = 0;
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      b.t += dt;
      if (b.v > 0) {
        b.wander -= dt;
        if (b.wander <= 0) { b.turn = (Math.random() - 0.5) * 0.12; b.wander = 4 + Math.random() * 8; }
        // keep to open water: look 120 m ahead and turn away from land / shallows
        const fx = Math.sin(b.h), fz = Math.cos(b.h);
        const ax = b.x + fx * 120, az = b.z + fz * 120;
        if (!seaOK(ax, az) || seabedAt(sb, ax, az).depth < 2.4) b.turn = 0.55;
        b.h += b.turn * dt;
        b.x += Math.sin(b.h) * b.v * dt; b.z += Math.cos(b.h) * b.v * dt;
      }
      const L = b.len;
      const bob = Math.sin(b.t * 1.3 + i) * 0.05 * (L / 8);
      pos.set(b.x, bob, b.z);
      q.setFromAxisAngle(yAxis, b.h);
      if (b.sail && b.v > 0) { qLean.setFromAxisAngle(zAxis, 0.16 * Math.sin(b.t * 0.4 + i) - 0.14); q.multiply(qLean); }   // heel a little under sail
      scl.set(L, L, L);
      m4.compose(pos, q, scl); hull.setMatrixAt(i, m4);
      if (b.sail) { scl.set(L, L * 1.05, L); m4.compose(pos, q, scl); sailMesh.setMatrixAt(si++, m4); }
      else { m4.compose(pos, q, scl); cabin.setMatrixAt(mi++, m4); }
      // wake: only while moving, longer and brighter the faster it goes
      const wl = b.v > 0 ? Math.min(1.6, b.v / 5) : 0;
      q.setFromAxisAngle(yAxis, b.h);
      pos.set(b.x, 0.12, b.z);
      scl.set(L * 0.5 * wl, 1, L * 0.5 * wl + 0.001);
      m4.compose(pos, q, scl); wake.setMatrixAt(i, m4);
    }
    sailMesh.count = sails.length; cabin.count = motors.length;
    hull.instanceMatrix.needsUpdate = sailMesh.instanceMatrix.needsUpdate = cabin.instanceMatrix.needsUpdate = wake.instanceMatrix.needsUpdate = true;
  }
  return { update, count: boats.length, meshes: [hull, sailMesh, cabin, wake], boats };
}

// ---------------------------------------------------------------------------------------------- ferries
// Bermuda's public ferries run on their real routes (data/navaids.json, from the Government's ferry-route layer):
// Hamilton - Paget - Warwick, Hamilton - Rockaway and Hamilton - Dockyard. Each hull shuttles end to end and dwells at the dock.
function buildFerries(scene, world) {
  const routes = [];
  for (const r of (world.nav && world.nav.ferries) || []) {
    const p = r.p, n = p.length / 2, cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    if (cum[n - 1] > 1500) routes.push({ p, n, cum, len: cum[n - 1], name: r.n });
  }
  const toon = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: (() => { const t = new THREE.DataTexture(new Uint8Array([140, 215, 255]), 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })() });
  const stripes = [0xe65a9a, 0x2d6fd0, 0x1d8f6e, 0xe0463a, 0xf2a21e, 0x7a4fc1];
  const wakeMat = keepAlpha(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(1.0, 1.0, 1.0, vA * 0.6); }',
  }));
  const ferries = [];
  routes.slice(0, 6).forEach((rt, i) => {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(hullGeometry(), toon.clone()); hull.material.color.set(0xf4f6f8); hull.scale.set(24, 9, 28); g.add(hull);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(7.4, 3.0, 13), toon.clone()); cab.material.color.set(0xffffff); cab.position.set(0, 4.6, -2); g.add(cab);
    const band = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.9, 13.2), toon.clone()); band.material.color.set(stripes[i % stripes.length]); band.position.set(0, 3.3, -2); g.add(band);
    const wake = new THREE.Mesh(wakeGeometry(), wakeMat); wake.scale.set(8, 1, 8); wake.position.y = 0.15; g.add(wake);
    g.frustumCulled = false; scene.add(g);
    ferries.push({ g, rt, s: (rt.len * ((i * 0.37) % 1)), dir: i % 2 ? -1 : 1, dwell: 0, v: 0 });
  });
  const at = (rt, s) => {
    let k = 1; while (k < rt.n - 1 && rt.cum[k] < s) k++;
    const t = (s - rt.cum[k - 1]) / Math.max(1e-6, rt.cum[k] - rt.cum[k - 1]);
    const x0 = rt.p[k * 2 - 2], z0 = rt.p[k * 2 - 1], x1 = rt.p[k * 2], z1 = rt.p[k * 2 + 1];
    return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, Math.atan2(x1 - x0, z1 - z0)];
  };
  function update(dt) {
    for (const f of ferries) {
      if (f.dwell > 0) { f.dwell -= dt; f.v = 0; }
      else {
        const target = 9;                                     // ~17 knots
        f.v += (target - f.v) * Math.min(1, dt * 0.5);
        f.s += f.dir * f.v * dt;
        if (f.s > f.rt.len) { f.s = f.rt.len; f.dir = -1; f.dwell = 30; } else if (f.s < 0) { f.s = 0; f.dir = 1; f.dwell = 30; }
      }
      const [x, z, h] = at(f.rt, f.s);
      f.g.position.set(x, 0.05, z);
      f.g.rotation.y = f.dir > 0 ? h : h + Math.PI;
    }
  }
  update(0);
  return { update, count: ferries.length, ferries };
}

// ---------------------------------------------------------------------------------------------- cruise ship
// Find a berth: open water alongside the nearest straight bit of shore to the target, with room for the whole ship
// (270 x 44 m footprint all sea) and the shoreline running along its length.
export function findBerth(world, sb, tx, tz) {
  const sea = (x, z) => world.classAt(x, z) === CLS.SEA;
  let best = null;
  for (let r = 0; r <= 1800 && !best; r += 60) {
    let bestD = Infinity;
    for (let a = 0; a < 360; a += 15) {
      const cx = tx + Math.cos(a * Math.PI / 180) * r, cz = tz + Math.sin(a * Math.PI / 180) * r;
      if (!sea(cx, cz)) continue;
      // direction to the nearest land (16 rays out to 120 m)
      let nx = 0, nz = 0, found = 0, dMin = 1e9;
      for (let k = 0; k < 16; k++) {
        const dx = Math.cos(k * Math.PI / 8), dz = Math.sin(k * Math.PI / 8);
        for (let d = 14; d <= 120; d += 8) if (!sea(cx + dx * d, cz + dz * d)) { nx += dx / d; nz += dz / d; found++; dMin = Math.min(dMin, d); break; }
      }
      if (found < 3 || dMin > 60 || dMin < 22) continue;
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const tx2 = -nz, tz2 = nx;                                   // shoreline tangent
      // footprint check on the ship's axis (parallel to the shore, 24 m off the quay line)
      let ok = true;
      for (let u = -140; u <= 160 && ok; u += 20) for (let v = -22; v <= 22 && ok; v += 22) {
        const px = cx + tx2 * u - nx * v, pz = cz + tz2 * u - nz * v;     // (-n = away from the land)
        if (!sea(px, pz)) ok = false;
      }
      // also the land must hug that side for most of the length (a quay, not a headland tip)
      let hug = 0;
      for (let u = -140; u <= 140; u += 20) if (!sea(cx + tx2 * u + nx * 45, cz + tz2 * u + nz * 45)) hug++;
      if (!ok || hug < 8) continue;
      const d = Math.hypot(cx - tx, cz - tz);
      if (d < bestD) { bestD = d; best = { x: cx - nx * 20, z: cz - nz * 20, tx: tx2, tz: tz2 }; }
    }
  }
  return best;
}

function buildCruiseShip(scene, world, sb) {
  const proj = makeProjection(world.meta.origin.lat, world.meta.origin.lon);
  const [tx, tz] = proj.toXZ(32.3238, -64.8312);        // King's Wharf, at the Dockyard
  const berth = findBerth(world, sb, tx, tz);
  const x = berth ? berth.x : tx, z = berth ? berth.z : tz;
  const g = new THREE.Group();
  const mat = (c, extra) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.05, ...extra });
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-135, -16); hullShape.lineTo(118, -16); hullShape.quadraticCurveTo(150, -10, 158, 0); hullShape.quadraticCurveTo(150, 10, 118, 16);
  hullShape.lineTo(-135, 16); hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 9, bevelEnabled: false });
  hullGeo.rotateX(-Math.PI / 2);
  hullGeo.translate(0, -1, 0);
  g.add(new THREE.Mesh(hullGeo, mat(0x1f3f77)));                                                  // dark blue hull
  const white = mat(0xf6f7fa), blue = mat(0x2d6fd0), red = mat(0xe0463a, { emissive: 0x330a06 });
  const deck = (len, w, y, h, dx = 0, m = white) => { const b = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), m); b.position.set(dx, y + h / 2, 0); g.add(b); return b; };
  deck(262, 31, 8, 6, -2);                        // white topsides
  for (let i = 0; i < 7; i++) deck(232 - i * 22, 27 - i * 1.5, 18 + i * 4.4, 4.4, -8 - i * 3.5);   // stepped decks
  deck(26, 22, 49, 6, 85);                        // bridge wing / front block
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 20, 20), red); funnel.position.set(-48, 62, 0); g.add(funnel);
  const funnelTop = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.2, 4, 20), mat(0x20242b)); funnelTop.position.set(-48, 73, 0); g.add(funnelTop);
  const lifeboats = deck(150, 3, 22, 3, 0, red);
  lifeboats.scale.z = 1; lifeboats.position.z = 15.5;
  const lb2 = lifeboats.clone(); lb2.position.z = -15.5; g.add(lb2);
  g.position.set(x, 0, z);
  g.rotation.y = berth ? Math.atan2(-berth.tz, berth.tx) : -0.5;       // long axis along the quay
  scene.add(g);
  toonifyAircraft(g, { outline: true });
  return { group: g, x, z, berthFound: !!berth };
}

// ---------------------------------------------------------------------------------------------- the module
export function buildLife(scene, ocean) {
  const world = getWorld();
  const sb = ocean.seabed;
  const MAXB = 90;
  const birds = buildBirds(scene, MAXB);
  const boats = buildBoats(scene, world, sb, 70);
  const ship = buildCruiseShip(scene, world, sb);
  const ferries = buildFerries(scene, world);
  // humpbacks off the paraglider launch beach (?nowhales switches them off)
  const noWhales = typeof document !== 'undefined' && /[?&]nowhales\b/.test(location.search);
  const whales = noWhales || !world.computeBeachStart ? null : buildWhales(scene, world, sb, (x, z) => (world.classAt(x, z) === CLS.SEA ? seabedAt(sb, x, z).depth : 0), world.computeBeachStart());

  const bs = [];
  const rng = mulberry32(31);
  for (let i = 0; i < MAXB; i++) {
    birds.phase[i] = rng() * 6.28;
    bs.push({ x: 1e9, y: 0, z: 0, h: rng() * 6.28, v: 9 + rng() * 6, turn: 0, flapT: rng() * 5, flap: 1, t: 0 });
  }
  birds.aPhase.needsUpdate = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0), roll = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1);
  const seaOK = (x, z) => world.classAt(x, z) === CLS.SEA;
  const RANGE = 2600;
  let n = 60, clock = 0, boatAcc = 0;

  function respawn(b, cam) {
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * 6.28, d = 500 + Math.random() * (RANGE - 700);
      const x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d;
      // along the coast: over water with land close by
      let near = false;
      for (let j = 0; j < 4 && !near; j++) if (!seaOK(x + Math.cos(j * 1.57) * 350, z + Math.sin(j * 1.57) * 350)) near = true;
      if (k < 13 && (!seaOK(x, z) || !near) && !(world.classAt(x, z) !== CLS.SEA && k > 6)) continue;
      const ground = Math.max(world.height(x, z), 0);
      b.x = x; b.z = z; b.y = ground + 22 + Math.random() * 110; b.h = Math.random() * 6.28; return;
    }
  }

  return {
    boats, ship, birds, ferries, whales,
    setQuality(Q) { n = Math.round(MAXB * (Q.life ?? 1)); },
    update(dt, cam) {
      clock += dt;
      birds.mat.uniforms.time.value = clock;
      for (let i = 0; i < n; i++) {
        const b = bs[i];
        if (Math.hypot(b.x - cam.x, b.z - cam.z) > RANGE) respawn(b, cam);
        b.t += dt; b.flapT -= dt;
        if (b.flapT <= 0) { b.flap = b.flap > 0.5 ? 0 : 1; b.flapT = b.flap ? 1.5 + Math.random() * 2 : 2 + Math.random() * 4; }
        b.turn += ((Math.sin(b.t * 0.21 + i * 1.7) * 0.28) - b.turn) * Math.min(1, dt * 0.6);
        b.h += b.turn * dt;
        b.x += Math.sin(b.h) * b.v * dt; b.z -= Math.cos(b.h) * b.v * dt;       // heading 0 = -z (north)
        b.y += Math.sin(b.t * 0.7 + i) * 0.4 * dt;
        const floor = Math.max(world.height(b.x, b.z), 0) + 6;
        if (b.y < floor) b.y += (floor - b.y) * Math.min(1, dt * 2);
        pos.set(b.x, b.y, b.z);
        q.setFromAxisAngle(yAxis, -b.h);
        roll.setFromAxisAngle(zAxis, -b.turn * 1.8);
        q.multiply(roll);
        scl.setScalar(2.3);
        m4.compose(pos, q, scl);
        birds.mesh.setMatrixAt(i, m4);
        birds.amp[i] += (b.flap - birds.amp[i]) * Math.min(1, dt * 3);
      }
      birds.mesh.count = n;
      birds.mesh.instanceMatrix.needsUpdate = true; birds.aAmp.needsUpdate = true;
      // boats: step at 30 Hz is plenty
      boatAcc += dt;
      if (boatAcc > 1 / 30) { boats.update(boatAcc); ferries.update(boatAcc); boatAcc = 0; }
      if (whales) whales.update(dt, cam);
    },
  };
}
