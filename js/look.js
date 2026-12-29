// Cartoon look for the three aircraft, plus the real sun shadow that follows them.
//
//  * toonifyAircraft(): swaps the aircraft's standard (PBR) materials for banded toon shading and adds a bold
//    inverted-hull outline whose thickness is a constant number of screen pixels at any distance.
//  * createShadowRig(): moves the sun's shadow map so it always covers the patch of ground under the aircraft
//    (snapped to shadow-map texels, so the shadow edges do not shimmer). Only the aircraft cast; the terrain,
//    runway, roads, buildings and trees receive. Over the sea (custom water shader) the blob shadow stays.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------------------------------------ toon
let rampTex = null;
function ramp() {
  if (rampTex) return rampTex;
  rampTex = new THREE.DataTexture(new Uint8Array([120, 205, 255]), 3, 1, THREE.RedFormat);
  rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter;
  rampTex.generateMipmaps = false;
  rampTex.needsUpdate = true;
  return rampTex;
}

export const outlineUniforms = {
  pxWorld: { value: 0.0012 },          // world units per pixel at 1 m distance (updated by main.js from the fov / canvas height)
  px: { value: 2.2 },                  // outline width in CSS pixels
  color: { value: new THREE.Color(0.035, 0.05, 0.09) },
};

function makeOutlineMat(clip) {
  return new THREE.ShaderMaterial({
    uniforms: outlineUniforms,
    side: THREE.BackSide,
    defines: clip ? { WCLIP: '' } : {},
    vertexShader: /* glsl */`
      uniform float pxWorld; uniform float px;
      #ifdef WCLIP
      varying float vWY;
      #endif
      void main() {
        #ifdef WCLIP
        vWY = (modelMatrix * vec4(position, 1.0)).y;
        #endif
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = max(length(mv.xyz), 0.5);
        float thick = clamp(d * pxWorld * px, 0.006, 0.35);
        mv.xyz += normalize(normalMatrix * normal) * thick;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 color;
      #ifdef WCLIP
      varying float vWY;
      #endif
      void main() {
        #ifdef WCLIP
        if (vWY < 0.0) discard;
        #endif
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
}
const outlineMat = makeOutlineMat(false);
const outlineMatClip = makeOutlineMat(true);

// seaplanes sit IN the water; the ocean never writes depth, so the part of the hull below the sea level is simply
// not drawn (world y < 0): a clean waterline at any pitch and roll
function waterClip(mat) {
  if (!mat || mat.userData.wclip) return;
  mat.userData.wclip = true;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'varying float vWY;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n if (vWY < 0.0) discard;');
  };
  mat.customProgramCacheKey = () => 'wclip';
  mat.needsUpdate = true;
}

// smooth-normal copy of a geometry, so the hull does not split open at hard edges (extruded wings, boxes)
function hullGeometry(src) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.getAttribute('position').clone());
  if (src.index) g.setIndex(src.index.clone());
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  return merged;
}

/**
 * @param {THREE.Object3D} root   the aircraft root
 * @param {object} opts  { toon: bool (default true), outline: bool, keep: (mesh)=>bool  meshes to leave as they are,
 *                         shareHull: (mesh)=>bool  outline with the mesh's own (animated) geometry, or its userData.hullGeometry,
 *                         skip: (mesh)=>bool  leave the mesh completely alone (cockpit interior) }
 */
export function toonifyAircraft(root, opts = {}) {
  const { toon = true, outline = true, keep = () => false, shareHull = () => false, skip = () => false, waterClip: wclip = false } = opts;
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const hulls = [];
  for (const m of meshes) {
    if (m.userData.noToon || m.userData.isHull || skip(m)) continue;
    const mat = m.material;
    if (!mat || Array.isArray(mat)) continue;
    const visible = !(mat.transparent && mat.opacity < 0.99) && mat.opacity !== 0;
    if (toon && mat.isMeshStandardMaterial && !keep(m)) {
      const t = new THREE.MeshToonMaterial({
        color: mat.color, emissive: mat.emissive, emissiveIntensity: mat.emissiveIntensity,
        map: mat.map, vertexColors: mat.vertexColors, side: mat.side,
        transparent: mat.transparent, opacity: mat.opacity, alphaTest: mat.alphaTest, gradientMap: ramp(),
      });
      m.material = t;
      mat.dispose();
    }
    if (wclip) waterClip(m.material);
    m.castShadow = true;
    // outline only solid parts (not the canopy glass, the propeller blur disc, nav-light spheres or tiny details)
    const solid = visible && (m.material.isMeshToonMaterial || m.material.isMeshStandardMaterial);
    if (outline && solid && !m.userData.noOutline) {
      m.geometry.computeBoundingSphere();
      if (m.geometry.boundingSphere.radius * Math.max(m.scale.x, m.scale.y, m.scale.z) < 0.04) continue;
      const hull = new THREE.Mesh(shareHull(m) ? (m.userData.hullGeometry || m.geometry) : hullGeometry(m.geometry), wclip ? outlineMatClip : outlineMat);
      hull.userData.isHull = true;
      hull.castShadow = false;
      hull.renderOrder = m.renderOrder;
      hull.matrixAutoUpdate = false;                      // mirrors the mesh's own local transform (set once; the mesh's parent animates)
      hulls.push([m, hull]);
    }
  }
  // add the hulls next to their meshes (same parent, same local transform)
  for (const [m, hull] of hulls) {
    hull.position.copy(m.position); hull.quaternion.copy(m.quaternion); hull.scale.copy(m.scale);
    hull.matrixAutoUpdate = true;
    m.parent.add(hull);
  }
  return { hulls: hulls.length };
}

// ------------------------------------------------------------------------------------------------ shadows
const _L = new THREE.Vector3();
const _p = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

export function createShadowRig(renderer, scene, sun, sunDir, { halfSize = 40 } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = true;
  sun.castShadow = false;
  const cam = sun.shadow.camera;
  cam.near = 1; cam.far = 3000;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.08;
  sun.shadow.radius = 2.5;
  scene.add(sun.target);
  let size = 2048, half = halfSize, active = false;

  function setHalf(h) { half = h; cam.left = -h; cam.right = h; cam.top = h; cam.bottom = -h; cam.updateProjectionMatrix(); }
  setHalf(halfSize);

  function setSize(px) {
    if (px === size && sun.shadow.map) return;
    size = px;
    sun.shadow.mapSize.set(px, px);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  setSize(2048);

  // mark everything lit by the sun as a receiver (standard-material meshes only: the sea, sky and clouds have their own shaders)
  function markReceivers() {
    scene.traverse((o) => {
      if (o.isMesh && !o.userData.isHull && o.material && (o.material.isMeshStandardMaterial) && o.material.visible !== false) o.receiveShadow = true;
    });
  }

  return {
    markReceivers, setSize, setHalf,
    get active() { return active; },
    /**
     * @param p aircraft position {x,y,z}, @param groundY ground height under it, @param agl height above ground (m)
     * @param enable false: shadow map off (low quality, cockpit view, too high up)
     */
    update(p, groundY, agl, enable, maxAgl = 330) {
      const on = enable && agl < maxAgl;
      if (on !== active) { active = on; sun.castShadow = on; }
      if (!on) return;
      _L.copy(sunDir).normalize();
      // where the sun ray through the aircraft meets the ground
      let t = Math.max(0, agl) / Math.max(0.2, _L.y);
      _p.set(p.x - _L.x * t, groundY, p.z - _L.z * t);
      // snap to shadow-map texels (the light basis is fixed because the sun direction is constant)
      _right.set(_L.z, 0, -_L.x).normalize();               // perpendicular to the light, horizontal
      _up.crossVectors(_L, _right).normalize();
      const texel = (2 * half) / size;
      const a = Math.round(_p.dot(_right) / texel) * texel, b = Math.round(_p.dot(_up) / texel) * texel;
      const along = _p.dot(_L);
      _p.copy(_right).multiplyScalar(a).addScaledVector(_up, b).addScaledVector(_L, along);
      sun.target.position.copy(_p);
      sun.target.updateMatrixWorld();
      sun.position.copy(_p).addScaledVector(_L, Math.max(60, t + 80));
      cam.far = Math.max(60, t + 80) + 120;
      cam.updateProjectionMatrix();
    },
  };
}
