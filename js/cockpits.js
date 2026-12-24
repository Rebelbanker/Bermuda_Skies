// Period cockpits (cartoon style) for the seaplanes and the ultralight: a windscreen you look out through, steam gauges on
// real-looking panels, yokes and levers that move with the controls. Everything is built in the airframe's model frame and
// added to its `cockpitGroup`, which the aircraft shows only in the F1 view.
//
// Each builder returns { gaugeTexture, update(s, dt), setVisible(v), ... }; the flight-instrument panel is the shared gauge
// canvas that main.js paints (js/hud.js GaugePanel, steam layout), the engine instruments are painted here (js/gauges.js).

import * as THREE from 'three';
import { displayReferred } from './post.js';
import { engineBank, EngineSim, lamp } from './gauges.js';

const std = (color, metalness = 0.15, roughness = 0.65, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
// interior paint: lit mostly by the sky through the glass, so give it a glow of its own or it goes pitch dark
const paint = (color, glow = 0.45, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0, roughness: 0.9, emissive: new THREE.Color(color).multiplyScalar(glow), ...extra });

function bar(p1, p2, r, material, seg = 8) {
  const a = new THREE.Vector3(...p1), b = new THREE.Vector3(...p2), d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
const box = (w, h, d, material, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); return m; };
function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// an instrument panel: a dark backing plate, a lip, and the live texture on the face. Positioned by its centre; `rx` leans
// the top away from the pilot (negative = face tipped up toward the eye), `ry` turns it toward the eye.
function framedPanel(parent, tex, { x, y, z, w, h, rx = -0.4, ry = 0, plate, lipMat, lip = true }) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.set(rx, ry, 0, 'YXZ');
  g.add(box(w + 0.05, h + 0.05, 0.05, plate, 0, 0, -0.012));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), displayReferred(new THREE.MeshBasicMaterial({ map: tex })));
  face.position.z = 0.016;
  g.add(face);
  if (lip) g.add(box(w + 0.06, 0.022, 0.05, lipMat, 0, h / 2 + 0.03, 0.01));   // top lip catches the light
  parent.add(g);
  return g;
}

// a control wheel (ring, hub, three spokes) on a column; wheel turns with the ailerons, the whole yoke pushes and pulls
function makeYoke(R, { ringMat, metalMat }) {
  const g = new THREE.Group();
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, R * 0.12, 8, 28), ringMat));
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.28, R * 0.28, R * 0.25, 14), metalMat);
  hub.rotation.x = Math.PI / 2; wheel.add(hub);
  for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) wheel.add(bar([0, 0, 0], [Math.cos(a) * R, Math.sin(a) * R, 0], R * 0.07, metalMat, 6));
  g.add(wheel);
  g.add(bar([0, -R * 0.2, 0.04], [0, -R * 4.5, R * 1.7], R * 0.16, metalMat, 8));       // the column, angled down and back
  return { group: g, wheel };
}

// the vertical posts, sill and header of a windscreen. posts: [{ x, zb, zt, yb, yt }]; returns nothing, adds to `parent`
function windscreen(parent, posts, mat, postR, railR) {
  for (const p of posts) parent.add(bar([p.x, p.yb, p.zb], [p.x * 0.97, p.yt, p.zt], p.r || postR, mat, 8));
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i], b = posts[i + 1];
    parent.add(bar([a.x, a.yb, a.zb], [b.x, b.yb, b.zb], railR, mat, 8));                  // sill
    parent.add(bar([a.x * 0.97, a.yt, a.zt], [b.x * 0.97, b.yt, b.zt], railR * 1.15, mat, 8));   // header
  }
}


// A closed interior: floor, two side walls up to the window line, a rear bulkhead and a solid dash block that runs from the
// floor up to the panel. The exterior shell is hidden in the cockpit view, so without this the ground shows through under and
// beside the panel. Real photos of both flight decks: solid dark walls, a floor, leather seats, a pedestal between them.
function closedInterior(cg, { floorY, zFront, zBack, halfW, wallTop, dashTop, dashZ, wallMat, floorMat, dashMat, carpetMat }) {
  const mid = (a, b) => (a + b) / 2;
  cg.add(box(halfW * 2 + 0.1, 0.06, zBack - zFront, floorMat, 0, floorY - 0.03, mid(zBack, zFront)));
  if (carpetMat) cg.add(box(halfW * 0.7, 0.012, zBack - zFront - 0.3, carpetMat, 0, floorY + 0.004, mid(zBack, zFront)));
  for (const sx of [-1, 1]) cg.add(box(0.06, wallTop - floorY, zBack - zFront, wallMat, sx * (halfW + 0.03), mid(wallTop, floorY), mid(zBack, zFront)));
  cg.add(box(halfW * 2 + 0.1, wallTop - floorY, 0.06, wallMat, 0, mid(wallTop, floorY), zBack + 0.03));
  // dash block: from the front wall back to the panel foot, floor to the panel's lower edge
  cg.add(box(halfW * 2 + 0.1, dashTop - floorY, dashZ - zFront, dashMat, 0, mid(dashTop, floorY), mid(dashZ, zFront)));
}

// a leather seat seen from the front: a cushion and a tilted back on chrome tubes
function seat(cg, x, floorY, z, leather, chrome, w = 0.5) {
  cg.add(box(w, 0.1, 0.5, leather, x, floorY + 0.36, z));
  const back = box(w, 0.62, 0.1, leather, x, floorY + 0.76, z + 0.3); back.rotation.x = -0.12; cg.add(back);
  for (const sx of [-1, 1]) cg.add(bar([x + sx * w * 0.42, floorY, z + 0.1], [x + sx * w * 0.42, floorY + 0.32, z + 0.1], 0.016, chrome, 6));
}

// ===============================================================================================================
// BOEING 314 CLIPPER flight deck (eye 5.9 m up, 10.4 m forward of the keel origin)
// ===============================================================================================================
export function buildClipperDeck(cg, { gaugeCanvas }) {
  const bronze = paint(0x2f3438, 0.5), black = paint(0x1b1c22, 0.6), ceiling = paint(0xd9d1b6, 0.55, { side: THREE.DoubleSide });
  const plate = paint(0x2b3138, 0.6), chrome = std(0xbac0c8, 0.85, 0.3), grey = paint(0x6a717b, 0.5);
  const sillY = 5.72, headY = 6.8, lean = 0.38;
  const zb = (x) => -12.15 + 0.32 * (x / 1.45) ** 2;                                  // the nose curves back to the sides

  // windscreen: five panes between six painted posts (the glass itself is clear)
  const posts = [-1.45, -0.9, -0.3, 0.3, 0.9, 1.45].map((x) => ({ x, zb: zb(x), zt: zb(x) + lean, yb: sillY, yt: headY, r: Math.abs(x) > 1.4 ? 0.05 : 0.035 }));
  windscreen(cg, posts, bronze, 0.035, 0.042);
  // glareshield: a thin padded black cowl along the sill, with a bubble compass on top
  cg.add(box(2.98, 0.04, 0.16, black, 0, 5.715, -11.93));
  const compass = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.06, 14), black); compass.position.set(0, 5.77, -11.9); cg.add(compass);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.047, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffd978, 0.1, 0.3, { emissive: 0x403000 }));
  dome.position.set(0, 5.8, -11.9); cg.add(dome);
  // wipers parked at the foot of the windscreen
  for (const sx of [-1, 1]) {
    cg.add(bar([sx * 0.5, sillY + 0.03, zb(0.5) + 0.02], [sx * 0.95, sillY + 0.42, zb(0.9) + 0.18], 0.011, black, 5));
    cg.add(bar([sx * 0.5, sillY + 0.03, zb(0.5) + 0.02], [sx * 0.5, sillY + 0.03, zb(0.5) + 0.02], 0.03, chrome, 8));
  }
  // ceiling above the header, and a pillar at each corner of the deck
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.0), ceiling);
  roof.position.set(0, 6.97, -11.15); roof.rotation.x = Math.PI / 2 - 0.1; cg.add(roof);
  for (const sx of [-1, 1]) cg.add(bar([sx * 1.52, 5.0, -11.5], [sx * 1.5, 6.9, -11.4], 0.05, bronze, 6));
  cg.add(box(3.1, 0.3, 0.05, bronze, 0, 6.88, zb(0) + lean - 0.02));                  // header fairing

  // the solid interior (Foynes museum replica / period photos): gunmetal-green walls and dash, grey floor, tan leather seats
  const wallMat = paint(0x474f4c, 0.5), dashMat = paint(0x3d4542, 0.5), floorMat = paint(0x30343a, 0.45), carpet = paint(0x5a5348, 0.4);
  const leather = paint(0xc98a2b, 0.4), cream = paint(0xd8cfb4, 0.45);
  closedInterior(cg, { floorY: 4.7, zFront: -12.3, zBack: -9.1, halfW: 1.55, wallTop: 5.5, dashTop: 4.9, dashZ: -11.62, wallMat, floorMat, dashMat, carpetMat: carpet });
  cg.add(box(3.1, 0.9, 0.12, dashMat, 0, 5.3, -12.12));                              // the dash board behind the three panels, side to side
  cg.add(box(3.1, 0.06, 0.2, black, 0, 5.78, -11.92));                                // padded top of the dash
  for (const sx of [-1, 1]) { seat(cg, sx * 0.95, 4.7, -10.55, leather, chrome, 0.56); cg.add(box(0.08, 0.5, 1.3, wallMat, sx * 1.46, 5.2, -11.2)); }   // seats, console on each side
  // the pedestal between the seats: four throttle levers with coloured knobs
  const ped = box(0.5, 0.42, 0.7, dashMat, 0, 4.91, -11.25); cg.add(ped);
  const clipLevers = [];
  [0x1b1b1f, 0x1b1b1f, 0x1b1b1f, 0x1b1b1f].forEach((c, i) => {
    const g = new THREE.Group(); g.position.set(-0.17 + i * 0.115, 5.12, -11.05);
    g.add(bar([0, 0, 0], [0, 0.2, 0], 0.01, chrome, 5));
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), std(i % 2 ? 0xd23a2c : 0x2f6bd3, 0.2, 0.45)); k.position.y = 0.22; g.add(k);
    cg.add(g); clipLevers.push(g);
  });

  // the three panels: captain's flight instruments, the engine bank in the middle, first officer's flight instruments
  const gaugeTexture = canvasTexture(gaugeCanvas);                                     // 768 x 864, painted by main.js (steam six-pack)
  const engCanvas = makeCanvas(1024, 800);
  const engTex = canvasTexture(engCanvas);
  const PY = 5.27, PZ = -11.85, W = 0.62, H = 0.7;
  framedPanel(cg, gaugeTexture, { x: -0.8, y: PY, z: PZ, w: W, h: H, plate, lipMat: black });
  framedPanel(cg, gaugeTexture, { x: 0.8, y: PY, z: PZ, w: W, h: H, plate, lipMat: black });
  framedPanel(cg, engTex, { x: 0, y: PY, z: PZ, w: 0.9, h: H, plate, lipMat: black, ry: 0 });
  // panel frame between them
  for (const sx of [-1, 1]) cg.add(box(0.04, H + 0.06, 0.06, plate, sx * 0.475, PY, PZ - 0.02));

  // two yokes
  const yokes = [];
  for (const sx of [-1, 1]) {
    const y = makeYoke(0.22, { ringMat: cream, metalMat: chrome });
    y.group.position.set(sx * 0.78, 5.22, -11.1);
    cg.add(y.group); yokes.push(y);
  }

  const eng = new EngineSim(4, { idle: 650, max: 2300, mapIdle: 14, mapMax: 38, chtHot: 225 });
  const cfg = { tach: { max: 3000, step: 500, green0: 1200, green1: 2200, red: 2400 }, map: { max: 50, green0: 20, green1: 40 }, cht: { green1: 232 } };
  let visible = false, since = 1;
  const drawEngines = () => { engineBank(engCanvas.getContext('2d'), 1024, 800, eng, cfg); engTex.needsUpdate = true; };
  drawEngines();

  return {
    gaugeTexture,
    setVisible(v) { visible = v; },
    update(s, dt) {
      eng.step(s.throttle || 0, dt, s.speed || 0, !!s.crashed);
      const surf = s.surf || { e: 0, a: 0, r: 0 };
      for (const y of yokes) { y.group.rotation.x = (surf.e || 0) * 0.25; y.wheel.rotation.z = -(surf.a || 0) * 0.8; }
      for (const L of clipLevers) L.rotation.x = (0.5 - (s.throttle || 0)) * 0.7;              // forward = more power
      since += dt;
      if (visible && since > 0.066) { since = 0; drawEngines(); }                       // ~15 Hz, only while you can see it
    },
  };
}

// ===============================================================================================================
// GRUMMAN GOOSE cockpit (eye 2.1 m up, 4.1 m forward of the keel origin): small, close, with the engine controls
// in a console in the roof, which is the Goose's trademark
// ===============================================================================================================
export function buildGooseDeck(cg, { gaugeCanvas }) {
  const bronze = paint(0x2f3438, 0.5), black = paint(0x1b1c22, 0.6), ceiling = paint(0xd9d1b6, 0.55, { side: THREE.DoubleSide });
  const plate = paint(0x2b3138, 0.6), chrome = std(0xbac0c8, 0.85, 0.3), grey = paint(0x6a717b, 0.5);
  const sillY = 1.93, headY = 2.5, lean = 0.3;
  const zb = (x) => -5.0 + 0.2 * Math.abs(x) / 0.9;                                   // a very shallow V: the centre post leads

  windscreen(cg, [-0.95, 0, 0.95].map((x) => ({ x, zb: zb(x), zt: zb(x) + lean, yb: sillY, yt: headY, r: x === 0 ? 0.03 : 0.022 })), bronze, 0.022, 0.022);
  cg.add(box(2.0, 0.025, 0.08, black, 0, 2.02, -4.9));                               // glareshield, above the top row of dials
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.2), ceiling);
  roof.position.set(0, 2.62, -4.55); roof.rotation.x = Math.PI / 2 - 0.12; cg.add(roof);
  for (const sx of [-1, 1]) cg.add(bar([sx * 0.98, 1.6, -4.7], [sx * 0.97, 2.5, -4.55], 0.025, bronze, 6));

  const gaugeTexture = canvasTexture(gaugeCanvas);                                     // 1024 x 683, steam six-pack
  const engCanvas = makeCanvas(512, 540), engTex = canvasTexture(engCanvas);
  framedPanel(cg, gaugeTexture, { x: -0.12, y: 1.77, z: -4.86, w: 0.47, h: 0.31, rx: -0.5, plate, lipMat: black, lip: false });
  framedPanel(cg, engTex, { x: 0.5, y: 1.77, z: -4.8, w: 0.3, h: 0.31, rx: -0.5, ry: -0.5, plate, lipMat: black, lip: false });

  // the roof console: two throttles (black), two props (blue), two mixtures (red), hanging down toward the pilot
  const console_ = box(0.5, 0.06, 0.3, plate, 0, 2.6, -4.7); cg.add(console_);
  const levers = [];
  const knob = (color) => std(color, 0.2, 0.45);
  const defs = [[-0.17, 0x1b1b1f, 'thr'], [-0.1, 0x1b1b1f, 'thr'], [-0.02, 0x2f6bd3, 'prop'], [0.05, 0x2f6bd3, 'prop'], [0.13, 0xd23a2c, 'mix'], [0.2, 0xd23a2c, 'mix']];
  for (const [x, color, kind] of defs) {
    const g = new THREE.Group();
    g.position.set(x, 2.57, -4.7);
    g.add(bar([0, 0, 0], [0, -0.15, 0], 0.007, chrome, 5));
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), knob(color)); k.position.y = -0.16; g.add(k);
    g.rotation.x = kind === 'prop' ? -0.25 : kind === 'mix' ? -0.35 : 0;
    cg.add(g); levers.push({ g, kind });
  }
  // the solid interior (period photos): olive-green walls and floor, a pale silver-grey instrument board, blue seat cushions
  const wallMat = paint(0x5a5f3e, 0.5), floorMat = paint(0x3b3f2c, 0.45), dashMat = paint(0x4d5236, 0.5), seatBlue = paint(0x34496e, 0.4);
  closedInterior(cg, { floorY: 1.0, zFront: -5.25, zBack: -3.2, halfW: 0.98, wallTop: 1.78, dashTop: 1.5, dashZ: -4.78, wallMat, floorMat, dashMat });
  // the wide pale instrument board with its own dials, a radio stack in the middle and switches (painted once)
  const bc = makeCanvas(1024, 260), bx = bc.getContext('2d');
  bx.fillStyle = '#9aa0a5'; bx.fillRect(0, 0, 1024, 260);
  bx.fillStyle = '#8a9095'; bx.fillRect(0, 0, 1024, 14);
  const dial = (cx, cy, r) => { bx.fillStyle = '#16171a'; bx.beginPath(); bx.arc(cx, cy, r, 0, 7); bx.fill(); bx.fillStyle = '#e9e6dc'; bx.beginPath(); bx.arc(cx, cy, r * 0.82, 0, 7); bx.fill();
    bx.strokeStyle = '#16171a'; bx.lineWidth = 3; const a = Math.random() * 6; bx.beginPath(); bx.moveTo(cx, cy); bx.lineTo(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6); bx.stroke(); };
  for (const [cx, cy, r] of [[60, 105, 30], [140, 105, 30], [60, 200, 30], [140, 200, 30], [225, 150, 32], [880, 105, 30], [960, 105, 30], [880, 200, 30], [960, 200, 30], [800, 150, 28]]) dial(cx, cy, r);
  bx.fillStyle = '#1b1c20'; for (const y of [70, 130, 190]) bx.fillRect(432, y, 160, 50);      // the radio stack in the middle
  bx.fillStyle = '#7fcf6b'; bx.fillRect(445, 82, 70, 20);
  bx.fillStyle = '#d9d6c8'; for (let i = 0; i < 9; i++) bx.fillRect(448 + i * 16, 146, 8, 20);   // switch row
  const boardTex = canvasTexture(bc);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 0.49), displayReferred(new THREE.MeshBasicMaterial({ map: boardTex })));
  board.position.set(0, 1.78, -5.0); board.rotation.x = -0.5; cg.add(board);
  cg.add(box(1.96, 0.5, 0.05, plate, 0, 1.78, -5.06).rotateX(-0.5));
  // two black ram's-horn control wheels at the seats, a silver pedestal between them
  const yokes = [];
  for (const sx of [-1, 1]) {
    const y = makeYoke(0.17, { ringMat: black, metalMat: grey });
    y.group.position.set(sx * 0.42, 1.55, -4.5);
    cg.add(y.group); yokes.push(y);
    cg.add(box(0.46, 0.1, 0.46, seatBlue, sx * 0.42, 1.32, -3.7));                      // seat cushion
    const sb = box(0.46, 0.55, 0.09, seatBlue, sx * 0.42, 1.62, -3.45); sb.rotation.x = -0.12; cg.add(sb);
  }
  cg.add(box(0.26, 0.5, 0.5, chrome, 0, 1.25, -4.4));                                   // pedestal
  for (const sx of [-1, 1]) { cg.add(bar([sx * 0.07, 1.5, -4.4], [sx * 0.07, 1.68, -4.46], 0.012, chrome, 5)); }

  const eng = new EngineSim(2, { idle: 650, max: 2300, mapIdle: 14, mapMax: 34, chtHot: 205 });
  const cfg = { tach: { max: 3000, step: 500, green0: 1200, green1: 2100, red: 2300 }, map: { max: 50, green0: 18, green1: 34 }, cht: { green1: 232 } };
  let visible = false, since = 1, gearT = 1, flap = 0;
  const draw = () => {
    const ctx = engCanvas.getContext('2d');
    engineBank(ctx, 512, 540, eng, cfg, { footer: 0.18, rows: 3 });
    const down = gearT < 0.05, moving = gearT >= 0.05 && gearT <= 0.95;
    lamp(ctx, 90, 500, 16, down, '#3fd35a', 'WHEELS DN');
    lamp(ctx, 190, 500, 16, moving, '#f0c33c', 'IN TRANSIT');
    lamp(ctx, 290, 500, 16, gearT > 0.95, '#d6d9de', 'WHEELS UP');
    lamp(ctx, 410, 500, 16, flap > 0.1, '#f0c33c', 'FLAPS');
    engTex.needsUpdate = true;
  };
  draw();

  return {
    gaugeTexture,
    setVisible(v) { visible = v; },
    setGear(t) { gearT = t; },
    update(s, dt) {
      const thr = s.throttle || 0;
      eng.step(thr, dt, s.speed || 0, !!s.crashed);
      flap = s.flapExt || 0;
      const surf = s.surf || { e: 0, a: 0, r: 0 };
      for (const y of yokes) { y.group.rotation.x = (surf.e || 0) * 0.25; y.wheel.rotation.z = -(surf.a || 0) * 0.8; }
      for (const L of levers) if (L.kind === 'thr') L.g.rotation.x = (0.5 - thr) * 0.9;     // forward = more power
      since += dt;
      if (visible && since > 0.066) { since = 0; draw(); }
    },
  };
}

// ===============================================================================================================
// ULTRALIGHT: a little white instrument pod with five steam gauges in front of the open seat
// ===============================================================================================================
export function buildUltralightPod(cg, { gaugeCanvas }) {
  const white = std(0xf4f1ea, 0.05, 0.5), plate = std(0x23282d, 0.3, 0.6), black = std(0x14151a, 0.05, 0.85), tube = std(0xc9ced6, 0.75, 0.3);
  const red = std(0xe0453a, 0.05, 0.5);
  const gaugeTexture = canvasTexture(gaugeCanvas);                                    // 1024 x 683
  // the pod: a fibreglass shell round the panel, a coaming on top, a bubble compass
  framedPanel(cg, gaugeTexture, { x: 0, y: 0.13, z: -1.15, w: 0.42, h: 0.28, rx: -0.5, plate, lipMat: white });
  cg.add(box(0.5, 0.025, 0.16, white, 0, 0.3, -1.26));
  const shellL = box(0.04, 0.3, 0.3, white, -0.26, 0.1, -1.08), shellR = box(0.04, 0.3, 0.3, white, 0.26, 0.1, -1.08);
  cg.add(shellL, shellR);
  const compass = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffd978, 0.1, 0.3, { emissive: 0x302000 }));
  compass.position.set(0, 0.315, -1.28); cg.add(compass);
  // the seat belt buckle, side sills and a bit of frame tube
  for (const sx of [-1, 1]) {
    cg.add(box(0.07, 0.06, 1.1, white, sx * 0.5, 0.02, -0.95));
    cg.add(bar([sx * 0.42, 0.28, -0.85], [sx * 0.46, 0.75, -1.3], 0.016, tube, 6));
  }
  // yaw string on the nose: a red wool tell-tale on a little stalk, streaming straight back
  const stalk = bar([0, 0.2, -2.06], [0, 0.4, -2.1], 0.006, tube, 5); cg.add(stalk);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 4), red);
  string.rotation.x = Math.PI / 2; string.position.set(0, 0.4, -2.0); cg.add(string);
  let t = 0;
  return {
    gaugeTexture,
    setVisible() {},
    update(s, dt) { t += dt; string.rotation.z = Math.sin(t * 9) * 0.08; },
  };
}
