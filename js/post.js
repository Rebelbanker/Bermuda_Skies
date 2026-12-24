// Post-processing + quality control for Bermuda Skies.
//
// The scene is rendered (4x MSAA, half-float HDR) into an offscreen target, then one composite pass adds
// bloom (sun, glints, afterburner, lights), a light colour grade, a G-force / speed vignette and dithering and
// applies the same ACES tone-mapping the game always used. The offscreen target is resized by an adaptive
// render-scale so the game holds the display's refresh rate (120 Hz on a ProMotion laptop) by itself.
//
// Quality presets (K key in flight, or ?q=low|medium|high in the URL):
//   high   - full-resolution, 4x MSAA, 5-level bloom, 2048 shadow map, all scenery life
//   medium - 1.5x pixel-ratio cap, lighter bloom, 1024 shadow map
//   low    - 1x pixel ratio, no MSAA / bloom, blob shadow only, fewer clouds and birds
// Add ?nopost to the URL to skip this module entirely (the old direct-to-screen path).

import * as THREE from 'three';
import { createAdaptive } from './adaptive.js';

export const PRESETS = {
  high:   { dprCap: 2,   msaa: 4, bloomLevels: 5, bloom: 0.55, shadows: true,  shadowSize: 2048, clouds: 1.0, life: 1.0, particles: 1.0, glare: 1.0, detail: 1.0 },
  medium: { dprCap: 1.5, msaa: 4, bloomLevels: 4, bloom: 0.45, shadows: true,  shadowSize: 1024, clouds: 0.75, life: 0.7, particles: 0.7, glare: 1.0, detail: 0.8 },
  low:    { dprCap: 1,   msaa: 0, bloomLevels: 0, bloom: 0.0,  shadows: false, shadowSize: 512,  clouds: 0.45, life: 0.35, particles: 0.4, glare: 0.8, detail: 0 },
};
export const PRESET_ORDER = ['high', 'medium', 'low'];

const FULLSCREEN_VS = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export function createPost(renderer, scene, camera, { quality = 'high', sunDir = new THREE.Vector3(0, 0.74, 0.67) } = {}) {
  const Q = { ...PRESETS[quality] };          // live settings object other modules read
  let presetName = quality;
  const listeners = [];

  // ---- fullscreen triangle + helper to run a pass
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new THREE.Mesh(tri, null);
  quad.frustumCulled = false;
  const passScene = new THREE.Scene();
  passScene.add(quad);
  const passCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const run = (mat, target) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(passScene, passCam);
  };

  // ---- targets
  const rtOpts = (samples) => ({ type: THREE.HalfFloatType, samples, depthBuffer: true, colorSpace: THREE.LinearSRGBColorSpace });
  const bloomOpts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace };
  let sceneRT = new THREE.WebGLRenderTarget(4, 4, rtOpts(Q.msaa));
  // 1x1 visibility of the sun (ping-pong so the value can be smoothed over time)
  const glareOpts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.LinearSRGBColorSpace };
  let glareA = new THREE.WebGLRenderTarget(1, 1, glareOpts), glareB = new THREE.WebGLRenderTarget(1, 1, glareOpts);
  let down = [], up = [];
  const MAXL = 6;
  for (let i = 0; i < MAXL; i++) { down.push(new THREE.WebGLRenderTarget(4, 4, bloomOpts)); up.push(new THREE.WebGLRenderTarget(4, 4, bloomOpts)); }

  // ---- materials
  const prefilter = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 1.0 }, knee: { value: 0.6 } },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */`
      uniform sampler2D tSrc; uniform vec2 texel; uniform float threshold; uniform float knee; varying vec2 vUv;
      vec3 prefilterColor(vec3 c) {
        float br = max(c.r, max(c.g, c.b));
        float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
        soft = soft * soft / (4.0 * knee + 1e-4);
        float k = max(soft, br - threshold) / max(br, 1e-4);
        return c * k;
      }
      void main() {
        // 13-tap downsample (Karis-style weights) of the HDR scene, thresholded
        vec3 a = texture2D(tSrc, vUv + texel * vec2(-2.0, -2.0)).rgb, b = texture2D(tSrc, vUv + texel * vec2(0.0, -2.0)).rgb, c = texture2D(tSrc, vUv + texel * vec2(2.0, -2.0)).rgb;
        vec3 d = texture2D(tSrc, vUv + texel * vec2(-2.0, 0.0)).rgb,  e = texture2D(tSrc, vUv).rgb,                            f = texture2D(tSrc, vUv + texel * vec2(2.0, 0.0)).rgb;
        vec3 g = texture2D(tSrc, vUv + texel * vec2(-2.0, 2.0)).rgb,  h = texture2D(tSrc, vUv + texel * vec2(0.0, 2.0)).rgb,  i = texture2D(tSrc, vUv + texel * vec2(2.0, 2.0)).rgb;
        vec3 j = texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb, k = texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb;
        vec3 l = texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb,  m = texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
        vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
        // clamp fireflies from single hot pixels (sun glints on the water)
        col = min(col, vec3(24.0));
        gl_FragColor = vec4(prefilterColor(col), 1.0);
      }`,
  });
  const downMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tSrc: { value: null }, texel: { value: new THREE.Vector2() } },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */`
      uniform sampler2D tSrc; uniform vec2 texel; varying vec2 vUv;
      void main() {
        vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
        s += texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb;
        s += texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
        gl_FragColor = vec4(s / 8.0, 1.0);
      }`,
  });
  const upMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tLow: { value: null }, tHigh: { value: null }, texel: { value: new THREE.Vector2() }, mixAmt: { value: 0.6 } },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */`
      uniform sampler2D tLow; uniform sampler2D tHigh; uniform vec2 texel; uniform float mixAmt; varying vec2 vUv;
      void main() {
        // tent upsample of the smaller mip + this level
        vec3 s = texture2D(tLow, vUv + texel * vec2(-1.0, 0.0)).rgb + texture2D(tLow, vUv + texel * vec2(1.0, 0.0)).rgb
               + texture2D(tLow, vUv + texel * vec2(0.0, -1.0)).rgb + texture2D(tLow, vUv + texel * vec2(0.0, 1.0)).rgb;
        s += (texture2D(tLow, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tLow, vUv + texel * vec2(1.0, -1.0)).rgb
            + texture2D(tLow, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tLow, vUv + texel * vec2(1.0, 1.0)).rgb) * 0.5;
        s += texture2D(tLow, vUv).rgb * 2.0;
        s /= 10.0;
        gl_FragColor = vec4(texture2D(tHigh, vUv).rgb * (1.0 - mixAmt * 0.35) + s * mixAmt, 1.0);
      }`,
  });

  // How much of the sun can be seen? The scene target's alpha is 0 for sky / sea and 1 for anything solid (terrain, aircraft,
  // wings, cloud puffs), so the share of non-sky taps around the sun's screen position is its occlusion.
  const sunVisMat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tScene: { value: null }, tPrev: { value: null }, sunUV: { value: new THREE.Vector2() }, aspect: { value: 1 }, k: { value: 0.3 }, front: { value: 1 } },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */`
      uniform sampler2D tScene; uniform sampler2D tPrev; uniform vec2 sunUV; uniform float aspect; uniform float k; uniform float front;
      varying vec2 vUv;
      float occ(vec2 uv) {
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;      // off-screen: nothing known to block it
        return clamp(texture2D(tScene, uv).a, 0.0, 1.0);
      }
      void main() {
        float s = 0.0;
        for (int i = 0; i < 24; i++) {
          float a = float(i) * 2.39996;
          float rad = sqrt((float(i) + 0.5) / 24.0) * 0.03;
          s += occ(sunUV + vec2(cos(a) / aspect, sin(a)) * rad);
        }
        float vis = (1.0 - s / 24.0) * front;
        float prev = texture2D(tPrev, vec2(0.5)).r;
        gl_FragColor = vec4(mix(prev, vis, k), 0.0, 0.0, 1.0);
      }`,
  });

  const composite = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,       // toneMapped stays true: the renderer applies ACES + sRGB via the chunks below
    uniforms: {
      tScene: { value: null }, tBloom: { value: null }, bloomAmt: { value: 0.5 },
      vig: { value: 0.12 }, redOut: { value: 0 }, blackOut: { value: 0 },
      sat: { value: 1.08 }, warm: { value: 0.035 }, time: { value: 0 }, texel: { value: new THREE.Vector2() },
      tGlare: { value: null }, sunUV: { value: new THREE.Vector2(0.5, 0.5) }, aspect: { value: 1 }, glareAmt: { value: 0 }, sunFacing: { value: 0 }, sunRoll: { value: 0 },
    },
    vertexShader: FULLSCREEN_VS,
    fragmentShader: /* glsl */`
      uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloomAmt;
      uniform float vig; uniform float redOut; uniform float blackOut; uniform float sat; uniform float warm; uniform float time;
      uniform sampler2D tGlare; uniform vec2 sunUV; uniform float aspect; uniform float glareAmt; uniform float sunFacing; uniform float sunRoll;
      varying vec2 vUv;
      // a soft-edged ring / disc used for the lens-flare ghosts (cartoon: flat colours, crisp edges)
      float ghost(vec2 uv, vec2 c, float rad, float ring) {
        vec2 d = (uv - c) * vec2(aspect, 1.0);
        float r = length(d) / rad;
        float disc = 1.0 - smoothstep(0.92, 1.0, r);
        float hole = 1.0 - smoothstep(0.55, 0.75, r);
        return disc * mix(0.5, 1.0 - hole, ring);
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
      void main() {
        // alpha of the HDR scene target is a mask: 1 = scene-referred linear colour (standard materials: tone-mapped
        // here exactly like the renderer used to), 0 = display-referred colour written by the sky / water shaders
        // and the cockpit gauges (already final, passed through untouched - keeps the look they were tuned for)
        vec4 sc = texture2D(tScene, vUv);
        vec3 bl = texture2D(tBloom, vUv).rgb * bloomAmt;
        // vignette (grows with G-force): darkens to black on a hard pull, tints red on negative G
        vec2 p = vUv * 2.0 - 1.0;
        float r2 = dot(p * vec2(0.9, 1.0), p * vec2(0.9, 1.0));
        float v = smoothstep(0.35, 1.9, r2);
        float vf = 1.0 - v * (vig + blackOut * 0.95);
        float red = clamp(redOut * v * 2.0, 0.0, 1.0);

        // scene-referred path: bloom, a light grade (saturation + warm highlights), vignette, ACES, sRGB
        vec3 col = sc.rgb + bl;
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum), col, sat);
        col *= vec3(1.0 + warm, 1.0 + warm * 0.35, 1.0 - warm * 0.9);
        col *= vf;
        col = mix(col, col * vec3(1.0, 0.25, 0.2) + vec3(0.12, 0.0, 0.0) * v, red);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 T = gl_FragColor.rgb;

        // display-referred path: bloom is added in display space, same vignette
        vec3 D = sc.rgb + sqrt(max(bl, 0.0)) * 0.8;
        D *= vf;
        D = mix(D, D * vec3(1.0, 0.25, 0.2) + vec3(0.12, 0.0, 0.0) * v, red);

        gl_FragColor = vec4(mix(D, T, clamp(sc.a, 0.0, 1.0)), 1.0);

        // ---- sun glare (display space, added last): core, halo, 8-point star, lens-flare ghosts, and a washed-out veil
        if (glareAmt > 0.001) {
          float vis = texture2D(tGlare, vec2(0.5)).r * glareAmt;
          if (vis > 0.002) {
            vec2 dd = (vUv - sunUV) * vec2(aspect, 1.0);
            float r = length(dd);
            float ang = atan(dd.y, dd.x) + sunRoll;
            vec3 warmW = vec3(1.0, 0.93, 0.78);
            float core = 1.0 - smoothstep(0.012, 0.030, r);
            float halo = exp(-r * 8.0) * 0.45 + exp(-r * 2.6) * 0.15 + exp(-r * 1.1) * 0.05;
            float star = pow(abs(cos(ang * 4.0)), 28.0) * exp(-r * 7.5) * 0.42 + pow(abs(cos(ang * 2.0 + 0.4)), 60.0) * exp(-r * 4.5) * 0.14;
            vec3 g = warmW * (core * 1.25 + halo + star);
            // ghosts along the line through the screen centre, fading as the sun leaves the frame
            vec2 cen = vec2(0.5);
            vec2 axis = cen - sunUV;
            float offC = length((sunUV - cen) * vec2(aspect, 1.0));
            float gk = 1.0 - smoothstep(0.55, 1.35, offC);
            g += gk * (
                vec3(0.45, 0.75, 1.00) * ghost(vUv, sunUV + axis * 0.55, 0.045, 1.0) * 0.16
              + vec3(1.00, 0.62, 0.30) * ghost(vUv, sunUV + axis * 0.85, 0.090, 0.0) * 0.07
              + vec3(0.55, 1.00, 0.65) * ghost(vUv, sunUV + axis * 1.25, 0.030, 1.0) * 0.14
              + vec3(1.00, 0.55, 0.85) * ghost(vUv, sunUV + axis * 1.70, 0.120, 1.0) * 0.07
              + vec3(0.70, 0.85, 1.00) * ghost(vUv, sunUV + axis * 2.20, 0.055, 0.0) * 0.08);
            // veil: looking close to the sun lifts and warms the whole picture
            float veil = smoothstep(0.55, 1.0, sunFacing);
            veil = veil * veil;
            vec3 base = gl_FragColor.rgb;
            base = mix(base, base + (vec3(1.0) - base) * warmW * 0.5, veil * 0.22);
            gl_FragColor.rgb = base + g * 1.0;
            // fade the whole effect with how much of the sun is visible
            gl_FragColor.rgb = mix(mix(D, T, clamp(sc.a, 0.0, 1.0)), gl_FragColor.rgb, vis);
          }
        }
        gl_FragColor.rgb += (hash(vUv * 1313.7) - 0.5) / 255.0;     // dither: no banding in the sky gradient
      }`,
  });

  // ---- sizing
  const sz0 = renderer.getSize(new THREE.Vector2());
  let cssW = Math.max(2, sz0.x), cssH = Math.max(2, sz0.y), dyn = 1;     // dyn = adaptive render scale (0.55 .. 1)
  const target = new THREE.Vector2();
  let sizedW = 0, sizedH = 0, sizedDpr = 0;
  function applySize() {
    const dpr = Math.min(window.devicePixelRatio || 1, Q.dprCap);
    // renderer.setSize() rewrites canvas.width/height, which resets the drawing buffer (a swapchain rebuild on D3D11) even
    // for the same value. A render-scale change only needs the offscreen targets resized, so leave the canvas alone then.
    if (dpr !== sizedDpr || cssW !== sizedW || cssH !== sizedH) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(cssW, cssH);
      sizedDpr = dpr; sizedW = cssW; sizedH = cssH;
    }
    renderer.getDrawingBufferSize(target);
    const w = Math.max(2, Math.round(target.x * dyn)), h = Math.max(2, Math.round(target.y * dyn));
    if (sceneRT.samples !== Q.msaa) { sceneRT.dispose(); sceneRT = new THREE.WebGLRenderTarget(w, h, rtOpts(Q.msaa)); }
    sceneRT.setSize(w, h);
    const levels = Math.max(1, Q.bloomLevels);
    let bw = Math.max(2, w >> 1), bh = Math.max(2, h >> 1);
    for (let i = 0; i < MAXL; i++) {
      down[i].setSize(bw, bh); up[i].setSize(bw, bh);
      bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
    }
    composite.uniforms.texel.value.set(1 / w, 1 / h);
  }
  function setSize(w, h) { cssW = w; cssH = h; applySize(); }
  applySize();

  // ---- adaptive resolution (the logic lives in adaptive.js so it can be tested; see the notes there)
  let refresh = 1 / 60, adaptive = true, calibrated = false, floorFrames = 0, autoSteps = 0;
  const ctl = createAdaptive(refresh), dtSamples = [];
  function snapRefresh(dt) {
    const rates = [240, 165, 144, 120, 90, 75, 60, 50, 48, 30];
    const hz = 1 / dt;
    let best = rates[0];
    for (const r of rates) if (Math.abs(r - hz) < Math.abs(best - hz)) best = r;
    return 1 / best;
  }
  function adapt(rawDt, active) {
    if (!adaptive || !active || rawDt > 0.2 || rawDt <= 0) return;
    if (!calibrated) {                         // learn the display refresh interval from the first second or so
      dtSamples.push(rawDt);
      if (dtSamples.length >= 90) {
        dtSamples.sort((x, y) => x - y);
        // a machine that cannot keep up would otherwise "measure" its own slow frames as the display rate (30-48 Hz) and
        // never lower the resolution: no display we target is slower than 60 Hz, so that is the slowest refresh assumed
        refresh = Math.min(1 / 60, snapRefresh(dtSamples[Math.floor(dtSamples.length * 0.25)]));
        ctl.reset(refresh);
        calibrated = true;
      }
      return;
    }
    if (ctl.update(rawDt)) { dyn = ctl.dyn; applySize(); }
    // still too slow at the lowest render scale for ~4 s: drop one quality preset (high -> medium -> low), never back up
    // by itself (K still cycles them by hand). For modest PCs and integrated graphics.
    if (dyn <= 0.551 && ctl.avgDt > refresh * 1.28) floorFrames++; else floorFrames = 0;
    if (floorFrames > 240 && autoSteps < 2 && PRESET_ORDER.indexOf(presetName) < PRESET_ORDER.length - 1) {
      floorFrames = 0; autoSteps++;
      setQuality(PRESET_ORDER[PRESET_ORDER.indexOf(presetName) + 1], true);
    }
  }

  // ---- quality
  function setQuality(name, auto = false) {
    if (!PRESETS[name]) return;
    presetName = name;
    Object.assign(Q, PRESETS[name]);
    dyn = 1; floorFrames = 0; ctl.reset(refresh);
    applySize();
    for (const f of listeners) f(Q, name, auto);
  }

  // ---- per-frame
  const fx = { vig: 0.12, redOut: 0, blackOut: 0 };      // set by main.js each frame (G-force, speed)
  let clock = 0;
  const _sv = new THREE.Vector4(), _fwd = new THREE.Vector3();
  function render(dt = 0.016) {
    clock += dt;
    renderer.setRenderTarget(sceneRT);
    renderer.render(scene, camera);

    let bloomTex = null;
    const levels = Q.bloomLevels;
    if (levels > 0 && Q.bloom > 0) {
      prefilter.uniforms.tSrc.value = sceneRT.texture;
      prefilter.uniforms.texel.value.set(1 / sceneRT.width, 1 / sceneRT.height);
      run(prefilter, down[0]);
      for (let i = 1; i < levels; i++) {
        downMat.uniforms.tSrc.value = down[i - 1].texture;
        downMat.uniforms.texel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
        run(downMat, down[i]);
      }
      let cur = down[levels - 1];
      for (let i = levels - 2; i >= 0; i--) {
        upMat.uniforms.tLow.value = cur.texture;
        upMat.uniforms.tHigh.value = down[i].texture;
        upMat.uniforms.texel.value.set(1 / cur.width, 1 / cur.height);
        run(upMat, up[i]);
        cur = up[i];
      }
      bloomTex = cur.texture;
    }
    // sun glare: where is the sun on screen, and how much of it can be seen?
    {
      const u = composite.uniforms;
      camera.updateMatrixWorld();
      _sv.set(sunDir.x, sunDir.y, sunDir.z, 0).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      const front = _sv.w > 0.0001 ? 1 : 0;
      const ndcX = front ? _sv.x / _sv.w : 0, ndcY = front ? _sv.y / _sv.w : 0;
      camera.getWorldDirection(_fwd);
      const facing = Math.max(0, _fwd.dot(sunDir));
      const e = camera.matrixWorld.elements;                       // column 0 = right, column 1 = up
      u.sunUV.value.set(ndcX * 0.5 + 0.5, ndcY * 0.5 + 0.5);
      u.aspect.value = camera.aspect;
      u.sunFacing.value = front ? facing : 0;
      u.sunRoll.value = Math.atan2(e[1], e[5]);
      u.glareAmt.value = Q.glare;
      sunVisMat.uniforms.tScene.value = sceneRT.texture;
      sunVisMat.uniforms.tPrev.value = glareA.texture;
      sunVisMat.uniforms.sunUV.value.copy(u.sunUV.value);
      sunVisMat.uniforms.aspect.value = camera.aspect;
      sunVisMat.uniforms.front.value = front;
      sunVisMat.uniforms.k.value = 1 - Math.exp(-Math.min(dt, 0.1) * 14);
      run(sunVisMat, glareB);
      const t = glareA; glareA = glareB; glareB = t;
      u.tGlare.value = glareA.texture;
    }
    const u = composite.uniforms;
    u.tScene.value = sceneRT.texture;
    u.tBloom.value = bloomTex || sceneRT.texture;
    u.bloomAmt.value = bloomTex ? Q.bloom : 0;
    u.vig.value = fx.vig; u.redOut.value = fx.redOut; u.blackOut.value = fx.blackOut;
    u.time.value = clock % 7.0;
    run(composite, null);
  }

  return {
    Q, fx, render, setSize, setQuality, adapt,
    get preset() { return presetName; },
    get scale() { return dyn; },
    get refresh() { return calibrated ? 1 / refresh : 0; },
    get width() { return sceneRT.width; }, get height() { return sceneRT.height; },
    set adaptive(v) { adaptive = !!v; if (!adaptive) { dyn = 1; ctl.reset(); applySize(); } },
    onQuality(f) { listeners.push(f); },
  };
}

// ---- helpers for materials that need to cooperate with the composite pass ----------------------------------

// Mark a standard material's colour as DISPLAY-referred (final sRGB, e.g. the cockpit gauge panel, which used to
// be drawn with toneMapped:false): it is sRGB-encoded here and the composite passes it through untouched.
const NOPOST = typeof location !== 'undefined' && /[?&]nopost\b/.test(location.search);
// alpha value for display-referred shader output (sky, sea): 0 in the post pipeline (mask), 1 on the direct-to-screen path
// (the canvas has an alpha channel, so alpha 0 there would show the page background instead of the sky)
export const DISPLAY_A = NOPOST ? '1.0' : '0.0';
export function displayReferred(material) {
  material.toneMapped = false;
  if (NOPOST) return material;                 // direct-to-screen path: the renderer already outputs final sRGB
  material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>',
      'gl_FragColor = sRGBTransferOETF(gl_FragColor); gl_FragColor.a = 0.0;\n#include <dithering_fragment>');
  };
  return material;
}

// Transparent things (shadow blob, vapour, spray...) must not change the scene/display mask in the target's alpha
// channel: blend colour normally, leave alpha alone.
export function keepAlpha(material) {
  if (NOPOST) return material;
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = THREE.OneMinusSrcAlphaFactor;
  material.blendEquationAlpha = THREE.AddEquation;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  return material;
}
