// Puffy cartoon cumulus for Bermuda Skies.
//
// Each cloud is a cluster of "sphere impostor" puffs: one camera-facing quad per puff whose fragment shader
// shades it like a lit sphere (sun-lit tops, blue-grey flat undersides, a silver lining towards the sun) and
// writes the true sphere depth, so overlapping puffs intersect like real spheres - no sorting, no flat sprites,
// and you can fly around and through them. Clouds drift with the wind and wrap around the camera entirely in the
// vertex shader (zero CPU cost per frame). Edges are anti-aliased with alpha-to-coverage (MSAA target) and the
// puffs dissolve when you get close, so flying through a cloud never shows a clipped quad.

import * as THREE from 'three';
import { WIND } from './wind.js';

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VERT = /* glsl */`
  uniform vec3 camPos; uniform float time; uniform vec2 wind; uniform float wrapR; uniform float nearFade;
  attribute vec3 aCenter; attribute vec3 aOff; attribute float aRad; attribute float aSeed; attribute float aTone;
  varying vec2 vUv; varying vec3 vCenterV; varying float vRad; varying float vFade; varying float vSeed; varying float vTone; varying vec3 vWorldC;
  void main() {
    vec2 d = aCenter.xz + wind * time - camPos.xz;
    d = mod(d + wrapR, 2.0 * wrapR) - wrapR;
    vec3 cloud = vec3(camPos.x + d.x, aCenter.y, camPos.z + d.y);
    vec3 wc = cloud + aOff;
    vec4 mv = viewMatrix * vec4(wc, 1.0);
    vCenterV = mv.xyz; vRad = aRad; vSeed = aSeed; vTone = aTone; vWorldC = wc;
    float dist = length(mv.xyz);
    // dissolve: when the camera is inside / very near the puff, and far out near the wrap edge
    float nearF = smoothstep(aRad * 0.55, aRad * 0.55 + nearFade, dist - aRad * 0.0);
    float farF = 1.0 - smoothstep(wrapR * 0.72, wrapR * 0.97, length(d));
    vFade = nearF * farF;
    mv.xy += position.xy * aRad * 1.04;     // slightly oversized quad: the shader trims it to the sphere
    vUv = position.xy * 1.04;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */`
  uniform mat4 projectionMatrix;
  uniform vec3 sunV; uniform vec3 upV; uniform vec3 sunCol; uniform vec3 shadeCol; uniform vec3 fogColor; uniform float fogDensity;
  uniform float time;
  varying vec2 vUv; varying vec3 vCenterV; varying float vRad; varying float vFade; varying float vSeed; varying float vTone; varying vec3 vWorldC;
  float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    float r2 = dot(vUv, vUv);
    if (r2 >= 1.0) discard;
    float r = sqrt(r2);
    float z = sqrt(1.0 - r2);
    vec3 nrm = vec3(vUv, z);
    // lumpy: perturb the sphere normal with 3D noise anchored to the puff (stable as the camera moves)
    vec3 q = vWorldC * 0.004 + nrm * 1.7 + vSeed * 7.0;
    vec3 bump = vec3(n3(q), n3(q + 17.3), n3(q + 41.1)) - 0.5;
    bump += (vec3(n3(q * 2.7), n3(q * 2.7 + 9.1), n3(q * 2.7 + 23.7)) - 0.5) * 0.55;
    nrm = normalize(nrm + bump * 1.05);

    float ndl = dot(nrm, sunV);
    float lit = smoothstep(-0.15, 0.70, ndl);
    lit = floor(lit * 3.0 + 0.5) / 3.0 * 0.55 + lit * 0.45;          // soft toon steps
    float up = dot(nrm, upV);
    vec3 col = mix(shadeCol, sunCol, lit);
    col *= mix(0.60, 1.0, smoothstep(-0.95, 0.40, up));              // flat, darker undersides
    col *= vTone;

    // true sphere surface point (view space) -> fog, silver lining, depth
    vec3 P = vec3(vCenterV.xy + vUv * vRad, vCenterV.z + z * vRad);
    vec3 vdir = normalize(P);
    float fwd = pow(max(dot(vdir, sunV), 0.0), 7.0);                  // looking towards the sun
    col += sunCol * fwd * (1.0 - z) * 0.9;
    float dist = length(P);
    float fogF = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
    col = mix(col, fogColor, clamp(fogF, 0.0, 1.0));

    vec4 clip = projectionMatrix * vec4(P, 1.0);
    gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;

    float edge = 1.0 - smoothstep(0.90, 1.0, r);
    float a = edge * vFade;
    #ifdef DITHER_FADE
      if (a < fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)) discard;
    #endif
    gl_FragColor = vec4(col, a);
  }`;

export function buildCloudField(scene, { sunDir, fogColor, fogDensity, count = 88, seed = 90210 }) {
  const rng = mulberry32(seed);
  const R = 22000;
  const centers = [], offs = [], rads = [], seeds = [], tones = [];
  const cloudStart = [];                          // first puff of each cloud, so a quality level can use a prefix
  let total = 0;

  for (let c = 0; c < count; c++) {
    const kind = rng();
    // cloud centre: x/z across the wrap square, base height 800-1500 m
    const cx = (rng() * 2 - 1) * R, cz = (rng() * 2 - 1) * R;
    const base = 780 + rng() * 650;
    const wide = kind < 0.25 ? 1000 + rng() * 900 : 450 + rng() * 650;      // flat stratocumulus-ish vs fair-weather cumulus
    const tall = kind < 0.25 ? 90 + rng() * 110 : 190 + rng() * 420 + (kind > 0.9 ? 500 : 0);
    const nPuffs = kind < 0.25 ? 26 + Math.floor(rng() * 12) : 20 + Math.floor(rng() * 18);
    cloudStart.push(total);
    for (let p = 0; p < nPuffs; p++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng());
      const ox = Math.cos(a) * rr * wide, oz = Math.sin(a) * rr * wide * 0.7;
      const dome = Math.max(0, 1 - rr * rr);
      const oy = dome * tall * (0.35 + rng() * 0.65);
      const rad = (tall * 0.38 + wide * 0.12) * 0.62 * (0.5 + rng() * 0.75) * (0.55 + 0.55 * dome);
      centers.push(cx, base, cz);
      offs.push(ox, oy + rad * 0.35, oz);
      rads.push(Math.max(60, rad));
      seeds.push(rng());
      tones.push(0.94 + rng() * 0.1);
      total++;
    }
    // a few flat-bottomed base puffs so the cloud has the classic level base
    for (let p = 0; p < 5; p++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * 0.8;
      const rad = wide * (0.10 + rng() * 0.09);
      centers.push(cx, base, cz);
      offs.push(Math.cos(a) * rr * wide, rad * 0.25, Math.sin(a) * rr * wide * 0.7);
      rads.push(Math.max(70, rad)); seeds.push(rng()); tones.push(0.9);
      total++;
    }
  }
  cloudStart.push(total);

  const quad = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(centers), 3));
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(offs), 3));
  geo.setAttribute('aRad', new THREE.InstancedBufferAttribute(new Float32Array(rads), 1));
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1));
  geo.setAttribute('aTone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 1));
  geo.instanceCount = total;

  const uniforms = {
    camPos: { value: new THREE.Vector3() }, time: { value: 0 }, wind: { value: new THREE.Vector2(WIND.x * 2.2, WIND.z * 2.2) },
    wrapR: { value: R }, nearFade: { value: 120 },
    sunV: { value: new THREE.Vector3() }, upV: { value: new THREE.Vector3(0, 1, 0) },
    sunCol: { value: new THREE.Color(1.10, 1.05, 0.95) }, shadeCol: { value: new THREE.Color(0.40, 0.50, 0.70) },
    fogColor: { value: new THREE.Color(fogColor) }, fogDensity: { value: fogDensity },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: false, depthWrite: true, depthTest: true, alphaToCoverage: true, side: THREE.DoubleSide,
    defines: {},
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  const tmpSun = new THREE.Vector3(), tmpUp = new THREE.Vector3(), m3 = new THREE.Matrix3();
  let clock = 0;
  return {
    mesh, uniforms,
    count: total,
    update(dt, camPos, camera) {
      clock += dt;
      camera.updateMatrixWorld();
      uniforms.time.value = clock;
      uniforms.camPos.value.copy(camPos);
      // sun / up in view space (the billboards are shaded in view space)
      m3.setFromMatrix4(camera.matrixWorldInverse);
      uniforms.sunV.value.copy(tmpSun.copy(sunDir)).applyMatrix3(m3).normalize();
      uniforms.upV.value.copy(tmpUp.set(0, 1, 0)).applyMatrix3(m3).normalize();
    },
    // quality: 0..1 share of the clouds that are drawn; msaa tells whether alpha-to-coverage will smooth the edges
    setQuality(share, msaa) {
      const k = Math.max(1, Math.round(count * share));
      geo.instanceCount = cloudStart[Math.min(k, count)];
      const want = !msaa;
      if (!!mat.defines.DITHER_FADE !== want) {
        if (want) mat.defines.DITHER_FADE = ''; else delete mat.defines.DITHER_FADE;
        mat.needsUpdate = true;
      }
    },
  };
}
