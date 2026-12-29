// Cockpit interiors built in Blender (tools/blender/cockpits.py -> js/models/cockpit_*.js): one mesh per moving part with the
// paint and soft shading baked into the vertex colours, plus one mesh for every live instrument face, all painted into a single
// canvas (js/dialset.js). A whole cockpit is a handful of draw calls.
import * as THREE from 'three';
import { displayReferred } from './post.js';
import { paintDial } from './dialset.js';

function bytes(b64) {
  const s = atob(b64), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a.buffer;
}

let ramp = null;
function cabinMaterial(glow) {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([70, 150, 215, 255]), 4, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.LinearFilter; ramp.needsUpdate = true;
  }
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  m.onBeforeCompile = (sh) => {                             // the glow of a room lit through its windows, whatever the sun does
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => 'cabin' + glow.toFixed(3);
  return m;
}

const SHADE = new THREE.Color(0x3a3550);                    // shaded corners go cool, not black
const PX = 2300;                                            // canvas pixels per metre of dial (about one per screen pixel on a Retina display)

/**
 * @param {object} data   a generated model
 * @param {object} cfg    dial scales, passed to the painters; cfg.px: texture pixels per metre; cfg.glow
 * @returns {{ root, nodes, dials, atlas, paint(s, force) }} paint() repaints only the dials whose reading has changed
 */
export function buildCabin(data, cfg = {}) {
  const root = new THREE.Group(), nodes = {}, bins = {};
  for (const rec of data.nodes) {
    const g = new THREE.Group(); g.position.fromArray(rec.pos); g.name = rec.name;
    nodes[rec.name] = g; (rec.parent ? nodes[rec.parent] : root).add(g);
  }
  const mat = cabinMaterial(cfg.glow ?? 0.34);
  for (const p of data.parts) {
    const kind = data.materials[p.mat].kind;
    (bins[p.node + (kind === 'std' ? '' : '|' + p.mat)] ||= []).push(p);
  }
  const c = new THREE.Color();
  for (const [key, parts] of Object.entries(bins)) {
    let nv = 0, ni = 0;
    const raw = parts.map((p) => {
      const r = { p, pos: new Uint16Array(bytes(p.pos)), nrm: new Int8Array(bytes(p.nrm)), ao: new Uint8Array(bytes(p.ao)), idx: p.big ? new Uint32Array(bytes(p.idx)) : new Uint16Array(bytes(p.idx)) };
      nv += r.ao.length; ni += r.idx.length; return r;
    });
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), C = new Uint8Array(nv * 3), I = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const { p, pos, nrm, ao, idx } of raw) {
      N.set(nrm, v * 3); c.set(data.materials[p.mat].color);
      const rgb = [c.r, c.g, c.b], sh = [SHADE.r, SHADE.g, SHADE.b];
      for (let k = 0; k < ao.length; k++) {
        const a = ao[k] / 255;
        for (let j = 0; j < 3; j++) {
          P[(v + k) * 3 + j] = p.lo[j] + pos[k * 3 + j] / 65535 * p.sc[j];
          // stored with a square-root curve: 8 linear bits band badly in dark paint
          C[(v + k) * 3 + j] = Math.round(255 * Math.sqrt(rgb[j] * (a + (1 - a) * sh[j] * 0.9)));
        }
      }
      for (let k = 0; k < idx.length; k++) I[i + k] = idx[k] + v;
      v += ao.length; i += idx.length;
    }
    const lin = new Float32Array(nv * 3); for (let k = 0; k < lin.length; k++) lin[k] = (C[k] / 255) ** 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(lin, 3)); g.setIndex(new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(I) : I, 1));
    const glass = key.includes('|');
    const m = new THREE.Mesh(g, glass ? new THREE.MeshBasicMaterial({ color: data.materials[parts[0].mat].color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }) : mat);
    nodes[parts[0].node].add(m);
  }

  // ---- the instrument faces: shelf-packed into one canvas
  const dials = data.dials.filter((d) => !d.poly).map((d) => {
    const w = d.R ? d.R * 2 : d.W, h = d.R ? d.R * 2 : d.H, px = cfg.px || PX;
    return { ...d, pw: Math.ceil(w * px), ph: Math.ceil(h * px), last: null };
  });
  const W = cfg.atlasW || 1024;
  let x = 2, y = 2, row = 0;
  for (const d of [...dials].sort((a, b) => b.ph - a.ph)) {
    if (x + d.pw + 2 > W) { x = 2; y += row + 4; row = 0; }
    d.x = x; d.y = y; x += d.pw + 4; row = Math.max(row, d.ph);
  }
  const H = Math.ceil((y + row + 2) / 4) * 4;
  let canvas = null, ctx = null, tex = null;
  if (typeof document !== 'undefined' && dials.length) {
    canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0c0f13'; ctx.fillRect(0, 0, W, H);
    tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  }
  const byNode = {};
  for (const d of dials) (byNode[d.node] ||= []).push(d);
  const faceMat = displayReferred(new THREE.MeshBasicMaterial(tex ? { map: tex } : { color: 0x101319 }));
  for (const [name, list] of Object.entries(byNode)) {
    const pos = [], uv = [], idx = [];
    for (const d of list) {
      const b = pos.length / 3;
      const put = (u, v) => {                               // u, v: -1..1 over the face
        const a = (d.R || d.W / 2) * u, q = (d.R || d.H / 2) * v;
        for (let j = 0; j < 3; j++) pos.push(d.c[j] + a * d.r[j] + q * d.u[j]);
        uv.push((d.x + (u * 0.5 + 0.5) * d.pw) / W, 1 - (d.y + (0.5 - v * 0.5) * d.ph) / H);
      };
      if (d.R) {
        const n = 32; put(0, 0);
        for (let k = 0; k < n; k++) put(Math.cos(2 * Math.PI * k / n), Math.sin(2 * Math.PI * k / n));
        for (let k = 0; k < n; k++) idx.push(b, b + 1 + k, b + 1 + (k + 1) % n);
      } else { put(-1, -1); put(1, -1); put(1, 1); put(-1, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    nodes[name].add(new THREE.Mesh(g, faceMat));
  }

  const faces = {};                                         // the printed part of each dial, painted once
  function paint(s) {
    if (!ctx) return;
    let any = false;
    for (const d of dials) any = paintDial(ctx, d, s, cfg, faces) || any;
    if (any) tex.needsUpdate = true;
  }
  return { root, nodes, dials, atlas: canvas, texture: tex, paint, glass: data.dials.find((d) => d.poly) || null };
}

/** the turn of a lever or stick about its pivot, as a small helper: rotation (x = fore and aft, z = side to side) */
export function tilt(node, x = 0, z = 0) { if (node) { node.rotation.x = x; node.rotation.z = z; } }

/** a flat glass (outline in its own plane) as seen from the pilot's eye: points as tangents right / up of straight ahead */
export function sightWindow(glass, eye) {
  if (!glass) return null;
  return glass.poly.map(([a, b]) => {
    const p = [0, 1, 2].map((j) => glass.c[j] + a * glass.r[j] + b * glass.u[j]);
    const d = eye.z - p[2];
    return [(p[0] - eye.x) / d, (p[1] - eye.y) / d];
  });
}
