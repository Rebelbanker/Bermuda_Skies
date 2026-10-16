// Procedural scenery: sky, animated ocean, clouds, airport (runway/tower/hangars),
// Bermuda-style town (pastel walls, white roofs), palms, trees, lighthouse, islets.

import * as THREE from 'three';
import { height, slopeAt, runwayLocalToWorld, corridorDistance, RUNWAY } from './terrain.js';
import { clamp } from './math3d.js';

export const FOG_COLOR = 0xc2d8e6;
const SUN_DIR = new THREE.Vector3(0.55, 0.62, 0.45).normalize();

// deterministic RNG so the town layout is stable
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- sky ----------
export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(20000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      sunDir: { value: SUN_DIR },
      fogColor: { value: new THREE.Color(FOG_COLOR) },
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunDir; uniform vec3 fogColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 zenith = vec3(0.16, 0.38, 0.68);
        vec3 horizon = fogColor;
        vec3 col = mix(horizon, zenith, pow(h, 0.42));
        if (d.y < 0.0) col = mix(horizon, vec3(0.55, 0.72, 0.8), clamp(-d.y * 3.0, 0.0, 1.0));
        float s = max(dot(d, sunDir), 0.0);
        vec3 sunCol = vec3(1.0, 0.93, 0.78);
        col += sunCol * (smoothstep(0.9994, 0.99985, s) * 1.6 + pow(s, 350.0) * 0.55 + pow(s, 12.0) * 0.14);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  scene.add(sky);
}

// ---------- ocean ----------
export function buildOcean(scene) {
  const geo = new THREE.CircleGeometry(18000, 128);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      time: { value: 0 },
      sunDir: { value: SUN_DIR },
      fogColor: { value: new THREE.Color(FOG_COLOR) },
      fogDensity: { value: 0.00016 },
    },
    vertexShader: /* glsl */`
      uniform float time;
      varying vec3 vPos; varying vec3 vN;
      float waveH(vec2 p) {
        float h = 0.0;
        h += sin(p.x * 0.013 + time * 0.9) * 0.55;
        h += sin(p.y * 0.017 - time * 0.7 + sin(p.x * 0.011 + time * 0.5) * 1.1) * 0.45;
        h += sin((p.x + p.y) * 0.021 + time * 1.25) * 0.28;
        h += sin(p.x * 0.006 - p.y * 0.008 + time * 0.4) * 0.5;
        return h;
      }
      void main() {
        vec3 p = position;
        float h = waveH(p.xz);
        p.y = h;
        float e = 2.5;
        float hx = waveH(p.xz + vec2(e, 0.0));
        float hz = waveH(p.xz + vec2(0.0, e));
        vN = normalize(vec3(h - hx, e, h - hz));
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunDir; uniform vec3 fogColor; uniform float fogDensity;
      varying vec3 vPos; varying vec3 vN;
      void main() {
        vec3 V = normalize(cameraPosition - vPos);
        vec3 N = normalize(vN);
        vec3 deep = vec3(0.015, 0.16, 0.27);
        vec3 shallow = vec3(0.04, 0.52, 0.58);
        float r = length(vPos.xz);
        float sh = smoothstep(3100.0, 2150.0, r);
        vec3 base = mix(deep, shallow, sh);
        // swells brighten crests
        base += vec3(0.02, 0.08, 0.1) * clamp(N.y - 0.985, 0.0, 1.0) * 20.0;
        vec3 R = reflect(-V, N);
        float spec = pow(max(dot(R, sunDir), 0.0), 260.0) * 1.6;
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 col = base + vec3(1.0, 0.95, 0.8) * spec + fres * vec3(0.35, 0.5, 0.6) * 0.5;
        // subtle shore foam ring
        float foam = smoothstep(2470.0, 2350.0, r) * 0.25;
        col += vec3(foam) * (0.6 + 0.4 * sin(r * 0.35 + sunDir.x * 20.0));
        float dist = length(cameraPosition - vPos);
        float f = fogDensity * dist;
        float fogF = 1.0 - exp(-f * f);
        col = mix(col, fogColor, fogF);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const ocean = new THREE.Mesh(geo, mat);
  scene.add(ocean);
  return { mesh: ocean, set time(t) { mat.uniforms.time.value = t; } };
}

// ---------- clouds ----------
function cloudTexture(rng) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  const blobs = 10 + Math.floor(rng() * 8);
  for (let i = 0; i < blobs; i++) {
    const x = 40 + rng() * 176;
    const y = 45 + rng() * 50;
    const r = 18 + rng() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.25 + rng() * 0.3;
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildClouds(scene) {
  const rng = mulberry32(77);
  const texs = [cloudTexture(rng), cloudTexture(rng), cloudTexture(rng)];
  const clouds = [];
  for (let i = 0; i < 44; i++) {
    const m = new THREE.SpriteMaterial({
      map: texs[i % 3], transparent: true, depthWrite: false,
      opacity: 0.5 + rng() * 0.4, fog: true,
    });
    const s = new THREE.Sprite(m);
    const a = rng() * Math.PI * 2;
    const r = 500 + rng() * 11500;
    s.position.set(Math.cos(a) * r, 1300 + rng() * 1400, Math.sin(a) * r);
    const sx = 500 + rng() * 900;
    s.scale.set(sx, sx * 0.42, 1);
    s.userData.vx = 2 + rng() * 4;
    clouds.push(s);
    scene.add(s);
  }
  return {
    update(dt) {
      for (const s of clouds) {
        s.position.x += s.userData.vx * dt;
        if (s.position.x > 12000) s.position.x = -12000;
      }
    },
  };
}

// ---------- merge helper (small) ----------
function mergeGeometries(geos) {
  let vc = 0, ic = 0;
  for (const g of geos) { vc += g.attributes.position.count; ic += g.index.count; }
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
  const idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count; io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

// ---------- airport ----------
function runwayTexture() {
  const W = 512, L = 4096; // 2.156 px per meter along length
  const c = document.createElement('canvas');
  c.width = W; c.height = L;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#33363c';
  ctx.fillRect(0, 0, W, L);
  // speckle
  const rng = mulberry32(1234);
  for (let i = 0; i < 9000; i++) {
    const g = 40 + rng() * 35;
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 6},0.5)`;
    ctx.fillRect(rng() * W, rng() * L, 2, 2);
  }
  // tire marks near thresholds
  ctx.fillStyle = 'rgba(10,10,12,0.28)';
  for (const y0 of [0, L - 1200]) {
    for (const x of [120, 200, 300, 390]) {
      ctx.fillRect(x - 12, y0, 24, 1200);
    }
  }
  ctx.fillStyle = 'rgba(225,228,232,0.92)';
  // edge lines
  ctx.fillRect(14, 60, 8, L - 120);
  ctx.fillRect(W - 22, 60, 8, L - 120);
  // centerline dashes: 30 m dash / 30 m gap = 64.7 px / 64.7
  for (let y = 260; y < L - 260; y += 129) {
    ctx.fillRect(W / 2 - 5, y, 10, 64);
  }
  // thresholds: 8 bars
  function thresholdBars(yBase, dir) {
    ctx.save();
    ctx.translate(W / 2, yBase + dir * 60);
    ctx.scale(1, dir);
    for (let i = 0; i < 8; i++) {
      const x = 40 + i * 54;
      ctx.fillRect(x, 0, 26, 34);
    }
    ctx.restore();
  }
  thresholdBars(0, 1);      // SW end (top of texture) -> "25"
  thresholdBars(L, -1);     // NE end (bottom) -> "07"
  // runway numbers
  ctx.font = 'bold 190px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(W / 2, 320);
  ctx.rotate(Math.PI); // read by pilots arriving at the SW end
  ctx.fillText('25', 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(W / 2, L - 320);
  ctx.fillText('07', 0, 0);
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildAirport(scene) {
  const g = new THREE.Group();
  const y = RUNWAY.elevation;

  // runway strip (local: width x, length z; rotated to world axis)
  const rwGeo = new THREE.PlaneGeometry(RUNWAY.width, RUNWAY.halfLen * 2);
  rwGeo.rotateX(-Math.PI / 2);
  const rw = new THREE.Mesh(rwGeo, new THREE.MeshStandardMaterial({
    map: runwayTexture(), roughness: 0.95, metalness: 0,
  }));
  rw.rotation.y = 110 * Math.PI / 180;
  rw.position.set(0, y + 0.07, 0);
  g.add(rw);

  const tarmacMat = new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.95 });
  // taxiway
  const tw = new THREE.Mesh(new THREE.PlaneGeometry(14, 1100), tarmacMat);
  tw.geometry.rotateX(-Math.PI / 2);
  const twp = runwayLocalToWorld(0, 58);
  tw.position.set(twp.x, y + 0.05, twp.z);
  tw.rotation.y = 110 * Math.PI / 180;
  g.add(tw);
  // apron
  const ap = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), tarmacMat);
  ap.geometry.rotateX(-Math.PI / 2);
  const app = runwayLocalToWorld(-260, 130);
  apronFix(ap, app, y);
  g.add(ap);

  // terminal
  const term = new THREE.Mesh(
    new THREE.BoxGeometry(90, 13, 30),
    new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.8 })
  );
  const tp = runwayLocalToWorld(-300, 175);
  term.position.set(tp.x, height(tp.x, tp.z) + 6.5 - 0.3, tp.z);
  term.rotation.y = 110 * Math.PI / 180;
  g.add(term);
  const termRoof = new THREE.Mesh(
    new THREE.BoxGeometry(94, 1.2, 34),
    new THREE.MeshStandardMaterial({ color: 0xf5f3ef, roughness: 0.7 })
  );
  termRoof.position.set(tp.x, height(tp.x, tp.z) + 13.6 - 0.3, tp.z);
  termRoof.rotation.y = 110 * Math.PI / 180;
  g.add(termRoof);

  // ATC tower
  const tpp = runwayLocalToWorld(-900, 80);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(1.8, 2.4, 30, 12),
    new THREE.MeshStandardMaterial({ color: 0xd8d6cf, roughness: 0.8 })
  );
  pole.position.set(tpp.x, height(tpp.x, tpp.z) + 15, tpp.z);
  g.add(pole);
  const cab = new THREE.Mesh(
    new THREE.CylinderGeometry(5.5, 4.5, 5, 12),
    new THREE.MeshStandardMaterial({ color: 0x2e6f9e, roughness: 0.2, metalness: 0.6 })
  );
  cab.position.set(tpp.x, height(tpp.x, tpp.z) + 32.5, tpp.z);
  g.add(cab);
  const cabTop = new THREE.Mesh(
    new THREE.CylinderGeometry(6, 5.8, 1, 12),
    new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.7 })
  );
  cabTop.position.set(tpp.x, height(tpp.x, tpp.z) + 35.4, tpp.z);
  g.add(cabTop);

  // hangars
  for (const [v, u, rot] of [[-60, 110, 0], [80, 118, 0.3]]) {
    const hp = runwayLocalToWorld(v, u);
    const hang = new THREE.Mesh(
      new THREE.BoxGeometry(30, 9, 24),
      new THREE.MeshStandardMaterial({ color: 0xdcdcd4, roughness: 0.75 })
    );
    hang.position.set(hp.x, height(hp.x, hp.z) + 4.5 - 0.3, hp.z);
    hang.rotation.y = rot;
    g.add(hang);
    g.add(gableRoof(32, 26, 5, 0xe8e4d8, hp.x, height(hp.x, hp.z) + 9 - 0.3, hp.z, rot));
  }

  // floodlight masts
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x6a6f78, roughness: 0.6 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  for (const [v, u] of [[-700, -62], [-700, 62], [700, -62], [700, 62]]) {
    const mp = runwayLocalToWorld(v, u);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 24, 8), mastMat);
    m.position.set(mp.x, height(mp.x, mp.z) + 12, mp.z);
    g.add(m);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(6, 0.5, 0.5), mastMat);
    arm.position.set(mp.x, height(mp.x, mp.z) + 24, mp.z);
    g.add(arm);
    for (let i = -2; i <= 2; i++) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), lampMat);
      lamp.position.set(mp.x + i * 1.4, height(mp.x, mp.z) + 24.5, mp.z);
      g.add(lamp);
    }
  }

  // runway edge lights (instanced)
  const nEdge = 44;
  const edgeGeo = new THREE.SphereGeometry(0.35, 6, 5);
  const edgeMat = new THREE.MeshBasicMaterial({ color: 0xf4f7ff });
  const edges = new THREE.InstancedMesh(edgeGeo, edgeMat, nEdge);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < nEdge; i++) {
    const v = -900 + (i / (nEdge - 1)) * 1800;
    const u = (i % 2 === 0 ? -1 : 1) * (RUNWAY.width / 2 + 2);
    const p = runwayLocalToWorld(v, u);
    dummy.position.set(p.x, height(p.x, p.z) + 0.4, p.z);
    dummy.updateMatrix();
    edges.setMatrixAt(i, dummy.matrix);
  }
  g.add(edges);

  scene.add(g);
}

function apronFix(mesh, p, y) {
  mesh.position.set(p.x, y + 0.05, p.z);
  mesh.rotation.y = 110 * Math.PI / 180;
}

function gableRoof(w, d, h, color, x, y, z, rotY = 0) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(0, h);
  s.lineTo(w / 2, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  return m;
}

// ---------- town ----------
const PASTELS = [
  0xf5f1e8, 0xf4b8c4, 0xf9e9d6, 0xf4a7b9, 0xbcd8e8, 0xf4b8c4, 0xefe7c2, 0xe8d0e8, 0xf5f1e8,
]; // Bermuda: pink houses are iconic — weight the palette toward pink
// White roofs (the user's Bermuda — not the historical red ones): warm off-whites
const ROOFS = [0xf5f3ef, 0xeceae3, 0xe4e0d5, 0xeeebe2];

function placeBuildings(rng) {
  const clusters = [
    { x: 780, z: -260, R: 480, n: 34, tall: 20 },   // "Hamilton" on the east coast
    { x: -560, z: 560, R: 360, n: 14, tall: 12 },   // west of the airport
    { x: 260, z: 1380, R: 330, n: 12, tall: 12 },   // south shore village
  ];
  const placed = [];
  const list = [];
  for (const cl of clusters) {
    let tries = 0;
    while (list.length < cl.n + placed.length && tries < cl.n * 24) {
      tries++;
      const a = rng() * Math.PI * 2;
      const r = cl.R * Math.sqrt(rng());
      const x = cl.x + Math.cos(a) * r;
      const z = cl.z + Math.sin(a) * r;
      const h = height(x, z);
      if (h < 2.5 || h > 78) continue;
      if (slopeAt(x, z, 8) > 0.12) continue;
      // keep clear of the runway corridor
      const fr = (function () {
        const dx = x, dz = z;
        const u = dx * 0.342 + dz * 0.9397;
        const v = dx * 0.9397 + dz * -0.342;
        return { u, v };
      })();
      if (Math.abs(fr.u) < 150 && Math.abs(fr.v) < 1100) continue;
      let ok = true;
      for (const p of placed) {
        if (Math.hypot(p.x - x, p.z - z) < 30) { ok = false; break; }
      }
      if (!ok) continue;
      const w = 8 + rng() * 18;
      const d = 8 + rng() * 18;
      const hh = 4 + rng() * 10 + (rng() < 0.25 ? rng() * cl.tall : 0);
      const b = {
        x, z, h, w, d, hh,
        color: PASTELS[Math.floor(rng() * PASTELS.length)],
        roof: rng() < 0.8 ? ROOFS[Math.floor(rng() * ROOFS.length)] : 0x9aa5b1,
        gable: rng() < 0.7,
        yaw: rng() * Math.PI,
      };
      placed.push({ x, z });
      list.push(b);
    }
  }
  return list;
}

export function buildTown(scene) {
  const rng = mulberry32(20261006);
  const buildings = placeBuildings(rng);

  const wallGeo = new THREE.BoxGeometry(1, 1, 1);
  wallGeo.translate(0, 0.5, 0);
  const walls = new THREE.InstancedMesh(wallGeo, new THREE.MeshStandardMaterial({ roughness: 0.85 }), buildings.length);
  const gableUnit = new THREE.Shape();
  gableUnit.moveTo(-0.5, 0); gableUnit.lineTo(0, 0.5); gableUnit.lineTo(0.5, 0); gableUnit.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableUnit, { depth: 1, bevelEnabled: false });
  gableGeo.translate(0, 0, -0.5);
  const nGable = buildings.filter(b => b.gable).length;
  const gables = new THREE.InstancedMesh(gableGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), nGable);
  const flatGeo = new THREE.BoxGeometry(1, 0.25, 1);
  flatGeo.translate(0, 0.125, 0);
  const nFlat = buildings.length - nGable;
  const flats = new THREE.InstancedMesh(flatGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), nFlat);

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let gi = 0, fi = 0;
  buildings.forEach((b, i) => {
    dummy.position.set(b.x, b.h - 0.3, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(b.w, b.hh, b.d);
    dummy.updateMatrix();
    walls.setMatrixAt(i, dummy.matrix);
    walls.setColorAt(i, col.set(b.color));
    dummy.position.set(b.x, b.h - 0.3 + b.hh, b.z);
    if (b.gable) {
      dummy.scale.set(b.w * 1.1, 0.9 + b.w * 0.03, b.d * 1.1);
      dummy.updateMatrix();
      gables.setMatrixAt(gi, dummy.matrix);
      gables.setColorAt(gi, col.set(b.roof));
      gi++;
    } else {
      dummy.scale.set(b.w * 1.06, 1, b.d * 1.06);
      dummy.updateMatrix();
      flats.setMatrixAt(fi, dummy.matrix);
      flats.setColorAt(fi, col.set(b.roof));
      fi++;
    }
  });
  // ensure instance colors are uploaded (some three builds skip a fresh buffer otherwise)
  if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
  if (gables.instanceColor) gables.instanceColor.needsUpdate = true;
  if (flats.instanceColor) flats.instanceColor.needsUpdate = true;
  scene.add(walls, gables, flats);

  // landmarks
  const lm = new THREE.Group();
  // the famous pink house
  const ph = height(1010, 380);
  const pink = new THREE.Mesh(new THREE.BoxGeometry(16, 11, 12),
    new THREE.MeshStandardMaterial({ color: 0xf4a7b9, roughness: 0.8 }));
  pink.position.set(1010, ph + 5.5 - 0.3, 380);
  lm.add(pink);
  lm.add(gableRoof(18, 14, 4, 0xf5f3ef, 1010, ph + 11 - 0.3, 380, 0.2));
  // tall white hotel near town A
  const hx = height(700, -420);
  const hotel = new THREE.Mesh(new THREE.BoxGeometry(26, 34, 20),
    new THREE.MeshStandardMaterial({ color: 0xf2efe7, roughness: 0.75 }));
  hotel.position.set(700, hx + 17 - 0.3, -420);
  lm.add(hotel);
  lm.add(gableRoof(28, 22, 4, 0xeeebe2, 700, hx + 34 - 0.3, -420, 0));
  // obelisk on a little plaza
  const ox = 620, oz = 540, oh = height(ox, oz);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 0.5, 24),
    new THREE.MeshStandardMaterial({ color: 0xcfc9b8, roughness: 0.9 }));
  plaza.position.set(ox, oh + 0.25, oz);
  lm.add(plaza);
  const obel = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.0, 26, 4),
    new THREE.MeshStandardMaterial({ color: 0xefece4, roughness: 0.7 }));
  obel.rotation.y = Math.PI / 4;
  obel.position.set(ox, oh + 13, oz);
  lm.add(obel);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3, 4),
    new THREE.MeshStandardMaterial({ color: 0xefece4, roughness: 0.7 }));
  tip.rotation.y = Math.PI / 4;
  tip.position.set(ox, oh + 27.5, oz);
  lm.add(tip);
  // lighthouse on the SE beach
  const lx = 1860, lz = 1580, lh = height(lx, lz);
  const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.8 }));
  lhBase.position.set(lx, lh + 7, lz);
  lm.add(lhBase);
  const lhTop = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 2.4, 10),
    new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.7 }));
  lhTop.position.set(lx, lh + 15.2, lz);
  lm.add(lhTop);

  scene.add(lm);
  return buildings;
}

// ---------- trees ----------
// Inland broadleaf trees: instanced trunks + faceted icosahedron canopies.
export function buildTrees(scene, buildings = []) {
  const rng = mulberry32(555001);
  const target = 340;
  const spots = [];
  let tries = 0;
  while (spots.length < target && tries < target * 60) {
    tries++;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 2300;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = height(x, z);
    if (h < 3.5 || h > 52) continue;              // grassland/plateau only
    if (slopeAt(x, z, 6) > 0.4) continue;          // not on steep ground
    if (corridorDistance(x, z, 70) < 0) continue;  // keep the runway corridor clear
    let blocked = false;
    for (const b of buildings) {
      if (Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) / 2 + 6) { blocked = true; break; }
    }
    if (blocked) continue;
    let ok = true;
    for (const p of spots) {
      if (Math.hypot(p.x - x, p.z - z) < 9) { ok = false; break; }
    }
    if (!ok) continue;
    spots.push({ x, z, h, s: 0.75 + rng() * 0.9 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.22, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x6b4f30, roughness: 1 }), spots.length);
  const canopyGeo = new THREE.IcosahedronGeometry(1, 0);
  const canopies = new THREE.InstancedMesh(canopyGeo,
    new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), spots.length);

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  spots.forEach((s, i) => {
    const th = (2.6 + rng() * 2.2) * s.s;
    dummy.position.set(s.x, s.h - 0.15, s.z);
    dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.1);
    dummy.scale.set(1, th, 1);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    const cs = (1.9 + rng() * 1.5) * s.s;
    dummy.position.set(s.x + (rng() - 0.5) * 0.8, s.h - 0.15 + th + cs * 0.55, s.z + (rng() - 0.5) * 0.8);
    dummy.rotation.set(rng() * Math.PI, rng() * Math.PI * 2, 0);
    dummy.scale.set(cs, cs * (0.85 + rng() * 0.4), cs);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
    // varied greens (Bermuda's deep island green)
    col.setHSL(0.30 + rng() * 0.07, 0.42 + rng() * 0.2, 0.26 + rng() * 0.14);
    canopies.setColorAt(i, col);
  });
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  scene.add(trunks, canopies);
}

// ---------- palms ----------
function palmTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  const cx = 128, cy = 128;
  const rng = mulberry32(9);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rng() * 0.3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    const L = 105 + rng() * 30;
    const grad = ctx.createLinearGradient(0, 0, L, 0);
    grad.addColorStop(0, '#2e6b2f');
    grad.addColorStop(1, '#57a04a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(L * 0.5, -16, L, -4);
    ctx.quadraticCurveTo(L * 0.55, 2, L * 0.3, 5);
    ctx.lineTo(L * 0.3, 8);
    ctx.quadraticCurveTo(L * 0.6, 10, L * 0.9, 6);
    ctx.closePath();
    ctx.fill();
    // leaflets
    ctx.strokeStyle = 'rgba(20,60,25,0.5)';
    ctx.lineWidth = 2;
    for (let k = 0.25; k < 1; k += 0.12) {
      const x = L * k;
      ctx.beginPath();
      ctx.moveTo(x, -2 + k * 4);
      ctx.lineTo(x + 8, -12 - k * 8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, 4 + k * 3);
      ctx.lineTo(x + 8, 12 + k * 6);
      ctx.stroke();
    }
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildPalms(scene) {
  const rng = mulberry32(4242);
  const target = 240;
  const spots = [];
  let tries = 0;
  while (spots.length < target && tries < target * 40) {
    tries++;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 2400;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = height(x, z);
    if (h < 0.4 || h > 4.5) continue;
    if (slopeAt(x, z, 6) > 0.35) continue;
    const u = x * 0.342 + z * 0.9397;
    const v = x * 0.9397 + z * -0.342;
    if (Math.abs(u) < 70 && Math.abs(v) < 1050) continue; // keep runway clear
    spots.push({ x, z, h });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.24, 1, 6);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x7a5b3a, roughness: 1 }), spots.length);
  // crown: three crossed planes with the frond texture
  const tex = palmTexture();
  const crownGeo = mergeGeometries([0, 1, 2].map(i => {
    const p = new THREE.PlaneGeometry(2.7, 2.7);
    p.rotateX(-Math.PI / 2.4);
    p.rotateY((i / 3) * Math.PI * 2);
    return p;
  }));
  const crowns = new THREE.InstancedMesh(crownGeo,
    new THREE.MeshStandardMaterial({
      map: tex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1,
    }), spots.length);

  const dummy = new THREE.Object3D();
  spots.forEach((s, i) => {
    const th = 4.2 + rng() * 3.2;
    const tilt = (rng() - 0.5) * 0.24;
    const yaw = rng() * Math.PI * 2;
    dummy.position.set(s.x, s.h - 0.15, s.z);
    dummy.rotation.set(0, yaw, tilt);
    dummy.scale.set(1, th, 1);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(s.x, s.h - 0.15 + th * Math.cos(tilt), s.z);
    dummy.rotation.set(0, yaw + rng() * Math.PI, tilt);
    dummy.scale.setScalar(0.9 + rng() * 0.6);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
  });
  scene.add(trunks, crowns);
}

// ---------- islets ----------
export function buildIslets(scene) {
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6f6a5f, roughness: 1 });
  const spots = [[3300, 1900, 160], [-3500, -1200, 120]];
  for (const [x, z, s] of spots) {
    const y = height(x, z);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(s, s * 0.45, 9), rockMat);
    cone.position.set(x, y + s * 0.22, z);
    cone.rotation.y = x * 0.01;
    scene.add(cone);
  }
}

// ---------- lights ----------
export function buildLights(scene) {
  const hemi = new THREE.HemisphereLight(0xbfd9f0, 0x8b7d5f, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.9);
  sun.position.copy(SUN_DIR).multiplyScalar(3000);
  scene.add(sun);
}

export function buildScenery(scene) {
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.00016);
  scene.background = new THREE.Color(FOG_COLOR);
  buildSky(scene);
  const ocean = buildOcean(scene);
  const clouds = buildClouds(scene);
  buildAirport(scene);
  const buildings = buildTown(scene);
  buildTrees(scene, buildings);
  buildPalms(scene);
  buildIslets(scene);
  buildLights(scene);
  return { ocean, clouds };
}
