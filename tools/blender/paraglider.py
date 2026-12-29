"""Powered paraglider: ram-air wing, pilot, harness and paramotor.
Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/paraglider.py

Two frames. The wing is built about the top of its arc, the pilot about the seat (feet 0.95 m below it).
js/paraglider.js bends the wing (brakes, collapses), poses the limbs and draws the lines, so:
  * the wing's arc, chords and sweep must match CANOPY in js/paraglider.js (and the physics in js/airframes.js);
  * the wing materials are named w_*; js turns them into one mesh with vertex colours;
  * limbs hang straight down (-y) from their joint; the bone lengths are ARM, FORE, THIGH, SHIN in the js file."""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from shapes import *
from people import pilot_head

reset()
root = node('model')

# ================================================================================================ wing
R, ARC, CHORD, TIP = 5.5, math.radians(52), 2.8, 1.4
CELLS = 30
def chord(f):
    a = min(1.0, abs(f))
    c = TIP + (CHORD - TIP) * math.sqrt(1 - a * a)
    k = max(0.0, (a - 0.9) / 0.1)
    return c * (0.5 + 0.5 * math.sqrt(max(0.0, 1 - k * k)))             # rounded wing tips
def lead(f):
    a = min(1.0, abs(f))
    c0 = TIP + (CHORD - TIP) * math.sqrt(1 - a * a)
    return -0.32 * c0 + 0.12 * f * f + (c0 - chord(f)) * 0.55
def thick(u):
    return max(0.0, 0.17 * (1.3 * math.sqrt(u) - 0.3 * u - 0.95 * u * u))

def cloth(f, u, side, off=0.0):
    """point on the wing: f = -1 (left tip) .. +1, u = chord fraction, side 0 = top, 1 = underside."""
    phi = f * ARC; nx, ny = math.sin(phi), math.cos(phi)
    c = chord(f)
    s = ((f + 1) / 2 * CELLS) % 1.0
    puff = math.sin(math.pi * s) ** 0.8 if 0 < s < 1 else 0.0
    swell = math.sin(math.pi * min(1, u ** 0.75))
    if side == 0:
        yl = thick(u) * c * 0.75 + 0.03 * c * math.sin(math.pi * u) + puff * (0.036 * swell + 0.012) * c + off
    else:
        yl = -thick(u) * c * 0.25 - puff * 0.020 * swell * c - off
    z = lead(f) + u * c + (0.035 * puff * u ** 6 if u > 0.8 else 0)       # scalloped trailing edge
    if u < 0.001:
        z -= 0.02 * puff
    return (R * math.sin(phi) + nx * yl, R * math.cos(phi) - R + ny * yl, z)

for nm, c in dict(w_front=0x178f8c, w_coral=0xff5d5f, w_coral2=0xf04c55, w_cream=0xfff2da, w_teal=0x2ec4b6, w_teal2=0x25b0a5,
                  w_mouth=0x263043, w_ink=0x2b3350, l_front=0x3fa5a2, l_coral=0xff7f80, l_coral2=0xf87077, l_cream=0xfff5e3,
                  l_teal=0x5cd2c7, l_teal2=0x4fc5ba).items():
    mat(nm, c, 0.0, 0.8)
WM = ['w_front', 'w_coral', 'w_coral2', 'w_cream', 'w_teal', 'w_teal2', 'w_mouth', 'l_front', 'l_coral', 'l_coral2', 'l_cream', 'l_teal', 'l_teal2']
W = {m: i for i, m in enumerate(WM)}
# colour breaks: a dark leading edge, coral, a cream swoosh that sweeps forward towards the tips, teal behind it
uA = lambda f: 0.085
uB = lambda f: 0.80 - 0.62 * abs(f) ** 1.7
uC = lambda f: uB(f) + 0.085
MOUTH = (0.006, 0.062)
def stations_u(f):
    a, b, c = uA(f), uB(f), uC(f)
    up = [(a * (k / 5) ** 1.8, 'front') for k in range(5)] + [(a + (b - a) * k / 6, 'coral') for k in range(6)] + \
         [(b + (c - b) * k / 2, 'cream') for k in range(2)] + [(c + (1 - c) * k / 5, 'teal') for k in range(6)]
    lo = [(c + (1 - c) * k / 4, 'teal') for k in range(4, 0, -1)] + [(c, 'cream'), (b, 'coral')] + \
         [(b + (a - b) * k / 4, 'coral') for k in range(1, 4)] + [(a, 'front'), (MOUTH[1], 'mouth'), ((MOUTH[0] + MOUTH[1]) * 0.42, 'mouth'), (MOUTH[0], 'front')]
    return up, lo
COLS = (0.0, 0.14, 0.38, 0.62, 0.86)
canopy = node('canopy', parent=root)
rows = [(-1 + 2 * (cell + s) / CELLS) for cell in range(CELLS) for s in COLS] + [1.0]
rings = []
for f in rows:
    up, lo = stations_u(f)
    rings.append([cloth(f, u, 0) for u, _ in up] + [cloth(f, u, 1) for u, _ in lo])
up0, lo0 = stations_u(0)
names = [n for _, n in up0[:-1]] + ['te'] + [n for _, n in lo0]
def wing_mat(i, j):
    cell, col = divmod(i, len(COLS)); alt = '2' if cell % 2 else ''
    n = names[j]; pre = 'w_' if j < len(up0) else 'l_'
    if n == 'mouth':
        return W['w_mouth'] if (1 <= col <= 3 and 1 < cell < CELLS - 2) else W['l_front']
    if n == 'te':
        return W['l_teal' + alt]
    return W[pre + n + (alt if n in ('coral', 'teal') else '')]
V, F, FM = loft(rings, band_mat=wing_mat)
mesh('wing', V, F, WM, canopy, FM, sharp=24)

# a Bermuda longtail (white-tailed tropicbird) on both faces of the wing, flying forwards
def on_wing(name, outline, m, side, off, s=0.88, zc=0.42):
    bm = bmesh.new()
    vs = [bm.verts.new((x * s, y * s, 0)) for x, y in outline]
    bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(4):
        long = [e for e in bm.edges if e.calc_length() > 0.10]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    def place(x, y):
        f = x / (R * ARC); return cloth(f, (zc - y - lead(f)) / chord(f), side, off)
    V = [place(v.co.x, v.co.y) for v in bm.verts]
    F = [tuple(v.index for v in fc.verts) for fc in bm.faces]
    bm.free()
    want = 1 if side == 0 else -1
    a, b, c = (np.array(V[i]) for i in F[0])
    if np.cross(b - a, c - a)[1] * want < 0:
        F = [tuple(reversed(f)) for f in F]
    mesh(name, V, F, m, canopy, fix=False, sharp=60)
def mirror(half):
    return half + [(-x, y) for x, y in reversed(half) if x > 1e-6]
BIRD = mirror([(0, 1.0), (0.05, 0.9), (0.095, 0.8), (0.11, 0.66), (0.2, 0.58), (0.45, 0.68), (0.75, 0.74), (1.02, 0.66), (1.35, 0.42), (1.72, 0.06),
               (1.3, 0.28), (0.95, 0.38), (0.6, 0.28), (0.3, 0.2), (0.17, 0.08), (0.12, -0.12), (0.1, -0.5), (0.05, -1.05), (0.03, -0.5), (0.0, -0.18)])
BAR = [(0.32, 0.50), (0.62, 0.58), (0.98, 0.54), (1.3, 0.36), (0.98, 0.46), (0.62, 0.48)]
for side in (0, 1):
    on_wing(f'bird{side}', BIRD, 'w_cream', side, 0.022)
    for sx in (1, -1):
        on_wing(f'bar{side}{sx}', [(sx * x, y) for x, y in BAR], 'w_ink', side, 0.034)
        on_wing(f'eye{side}{sx}', [(sx * x, y) for x, y in [(0.02, 0.86), (0.055, 0.86), (0.075, 0.76), (0.04, 0.76)]], 'w_ink', side, 0.034)

# ================================================================================================ pilot and harness
suit = mat('suit', 0x3f7fd0, 0, 0.8); suit2 = mat('suit2', 0x2a5596, 0, 0.8); skin = mat('skin', 0xf0b98f, 0, 0.8)
helmet = mat('helmet', 0xffd23f, 0.1, 0.35); coral = mat('coral', 0xff5a4f, 0, 0.6); harness = mat('harness', 0x3d4552, 0, 0.8)
web = mat('web', 0x252b36, 0, 0.8); pad = mat('pad', 0x5a6475, 0, 0.8); alu = mat('alu', 0xe4e8ee, 0.6, 0.35); steel = mat('steel', 0x9aa3b0, 0.6, 0.4)
engine = mat('engine', 0x59616e, 0.4, 0.5); black = mat('black', 0x1d2129, 0, 0.7); glove = mat('glove', 0x2b3039, 0, 0.8)
boot = mat('boot', 0x7a4f33, 0, 0.8); sole = mat('sole', 0x2b2522, 0, 0.9); tank = mat('tank', 0xfff0cf, 0, 0.5); fuel = mat('fuel', 0xffa63d, 0, 0.5)
carbon = mat('carbon', 0x2c3038, 0.1, 0.4); tipm = mat('tip', 0xffd23f, 0, 0.5); chrome = mat('chrome', 0xb9b2a6, 0.7, 0.3); white = mat('white', 0xf7f5ef, 0, 0.6)
netm = mat('net', 0x8d97a6, kind='glass')

P = node('pilot', parent=root)
body('torso', [(-0.04, 0, 0.05, 0.15, 0.12), (0.10, 0, 0.07, 0.175, 0.13), (0.30, 0, 0.095, 0.18, 0.125), (0.48, 0, 0.10, 0.205, 0.125),
               (0.60, 0, 0.10, 0.19, 0.105), (0.67, 0, 0.09, 0.115, 0.08), (0.72, 0, 0.08, 0.07, 0.065)], suit, P, axis='y', n=20, sub=3)
body('collar', [(0.66, 0, 0.088, 0.10, 0.085), (0.72, 0, 0.08, 0.085, 0.08), (0.735, 0, 0.08, 0.07, 0.065)], suit2, P, axis='y', n=20, sub=2)
for sx in (-1, 1):
    ball(f'shoulder{sx}', (sx * 0.2, 0.60, 0.10), 0.082, suit, P, n=16)
# harness: moulded back, seat with side wings, under-seat bag
rbox('seat', (0, -0.055, 0.0), (0.42, 0.07, 0.46), 0.03, harness, P)
rbox('bag', (0, -0.13, 0.1), (0.36, 0.11, 0.30), 0.045, coral, P)
rbox('backpad', (0, 0.32, 0.265), (0.40, 0.66, 0.10), 0.045, harness, P, rot=(-0.05, 0, 0))
rbox('neckpad', (0, 0.68, 0.255), (0.24, 0.12, 0.09), 0.04, pad, P)
for sx in (-1, 1):
    slab(f'wing{sx}', [(sx * 0.215, -0.07, -0.2), (sx * 0.215, 0.03, -0.17), (sx * 0.22, 0.12, 0.0), (sx * 0.22, 0.24, 0.2), (sx * 0.22, 0.24, 0.27), (sx * 0.215, -0.08, 0.25)], (0.025, 0, 0), harness, P)
    pipe(f'strap{sx}', [(sx * 0.17, 0.05, -0.07), (sx * 0.155, 0.25, -0.045), (sx * 0.145, 0.47, -0.035), (sx * 0.145, 0.62, 0.005), (sx * 0.14, 0.685, 0.10), (sx * 0.13, 0.62, 0.23)], 0.021, web, P, n=8, sub=4)
    # comfort bar: from the motor frame, over the hip, to the carabiner
    pipe(f'arm{sx}', [(sx * 0.17, 0.50, 0.36), (sx * 0.25, 0.60, 0.29), (sx * 0.265, 0.67, 0.17), (sx * 0.245, 0.69, 0.07)], 0.018, alu, P, n=8, sub=4)
    ring(f'biner{sx}', (sx * 0.24, 0.725, 0.05), 0.034, 0.010, coral, P, n=16, nt=6, axis='x', sy=1.35)
    # A, B and C risers with coloured tabs and quick links; the brake pulley sits on the rear one
    for k, (dz, c) in enumerate([(-0.075, coral), (-0.02, helmet), (0.04, suit)]):
        a, b = np.array((sx * 0.24, 0.765, 0.05)), np.array((sx * 0.30, 1.25, dz))
        at = lambda t: tuple(a + (b - a) * t)
        w = np.array((0, 0, 0.017))
        slab(f'riser{sx}{k}', [tuple(a - w * 0.6), tuple(a + w * 0.6), tuple(b + w), tuple(b - w)], (0.012, 0, 0), web, P)
        slab(f'tab{sx}{k}', [tuple(np.array(at(0.80)) - w * 1.15), tuple(np.array(at(0.80)) + w * 1.15), tuple(np.array(at(0.95)) + w * 1.15), tuple(np.array(at(0.95)) - w * 1.15)], (0.02, 0, 0), c, P, flags=FLAT)
        ring(f'link{sx}{k}', (sx * 0.302, 1.262, dz), 0.014, 0.005, steel, P, n=10, nt=5, axis='x', flags=FLAT)
    ring(f'pulley{sx}', (sx * 0.292, 1.08, 0.055), 0.018, 0.007, steel, P, n=12, nt=5, axis='x', flags=FLAT)
pipe('chest', [(-0.15, 0.53, -0.04), (0, 0.525, -0.058), (0.15, 0.53, -0.04)], 0.014, web, P, n=6, sub=4)
rbox('buckle', (0, 0.525, -0.07), (0.05, 0.035, 0.02), 0.006, alu, P, flags=FLAT)
# reserve parachute in its front container, with the red handle (the vario stalk in js starts on top of it)
rbox('reserve', (0, 0.385, -0.095), (0.27, 0.17, 0.10), 0.035, coral, P, rot=(0.10, 0, 0))
rbox('flap', (0, 0.44, -0.10), (0.275, 0.06, 0.108), 0.025, harness, P, rot=(0.10, 0, 0), flags=FLAT)
pipe('handle', [(0.06, 0.40, -0.15), (0.065, 0.385, -0.175), (0.10, 0.37, -0.175), (0.115, 0.36, -0.145)], 0.009, helmet, P, n=6, sub=3, flags=FLAT)

# ---------------------------------------------------------------------------------------------- head
H = node('head', (0, 0.76, 0.08), P)
pilot_head(H, dict(skin=skin, helmet=helmet, trim=coral, web=web, black=black, lips='boot'))

# ---------------------------------------------------------------------------------------------- limbs
ARM, FORE, THIGH, SHIN = 0.33, 0.29, 0.43, 0.43
def limb(name, at, L, st, m):
    """a bone hanging from its joint: st = (distance down, radius x, radius z[, z offset])."""
    n = node(name, at, P)
    body(name + '_b', sorted([(at[1] - s[0], at[0], at[2] + (s[3] if len(s) > 3 else 0), s[1], s[2]) for s in st]), m, n, axis='y', n=14, sub=2, e=2.1)
    return n
for sx, S in ((-1, 'L'), (1, 'R')):
    a = (sx * 0.2, 0.60, 0.10)
    limb(f'upper{S}', a, ARM, [(-0.03, 0.035, 0.035), (0.03, 0.068, 0.066), (0.14, 0.063, 0.062), (0.26, 0.053, 0.053), (0.35, 0.046, 0.046), (0.375, 0.02, 0.02)], suit)
    e = (a[0], a[1] - ARM, a[2])
    n = limb(f'fore{S}', e, FORE, [(-0.03, 0.03, 0.03), (0.02, 0.051, 0.051), (0.10, 0.052, 0.050), (0.22, 0.040, 0.038), (0.245, 0.037, 0.035)], suit)
    tube((e[0], e[1] - 0.225, e[2]), (e[0], e[1] - 0.262, e[2]), 0.043, 0.041, n=16, name=f'cuff{S}', m=suit2, parent=n)
    palm = (e[0], e[1] - FORE - 0.02, e[2])
    ball(f'palm{S}', palm, (0.030, 0.052, 0.045), glove, n, n=14)
    for k in range(4):                                 # fingers closed round the toggle
        z = palm[2] - 0.034 + k * 0.022
        pipe(f'finger{S}{k}', [(palm[0] - sx * 0.018, palm[1] - 0.040, z), (palm[0] - sx * 0.052, palm[1] - 0.046, z), (palm[0] - sx * 0.056, palm[1] - 0.012, z), (palm[0] - sx * 0.030, palm[1] - 0.005, z)], 0.0125, glove, n, n=6, sub=3, flags=FLAT)
    pipe(f'thumb{S}', [(palm[0], palm[1] + 0.02, palm[2] - 0.04), (palm[0] - sx * 0.035, palm[1] - 0.005, palm[2] - 0.055), (palm[0] - sx * 0.05, palm[1] - 0.03, palm[2] - 0.045)], 0.014, glove, n, n=6, sub=3, flags=FLAT)
    tube((palm[0] - sx * 0.034, palm[1] - 0.025, palm[2] - 0.068), (palm[0] - sx * 0.034, palm[1] - 0.025, palm[2] + 0.068), 0.015, n=8, name=f'toggle{S}', m=coral, parent=n)
    h = (sx * 0.10, 0.0, 0.0)
    n = limb(f'thigh{S}', h, THIGH, [(-0.06, 0.05, 0.05), (0.02, 0.092, 0.094), (0.16, 0.090, 0.090), (0.32, 0.071, 0.071), (0.43, 0.064, 0.064), (0.475, 0.03, 0.03)], suit)
    ring(f'legstrap{S}', (h[0], h[1] - 0.10, h[2]), 0.094, 0.013, web, n, n=20, nt=6, axis='y')
    k = (h[0], h[1] - THIGH, h[2])
    n = limb(f'shin{S}', k, SHIN, [(-0.04, 0.035, 0.035), (0.02, 0.066, 0.068), (0.14, 0.068, 0.070, 0.012), (0.30, 0.055, 0.056, 0.004), (0.40, 0.050, 0.050)], suit)
    ball(f'knee{S}', (k[0], k[1] - 0.01, k[2] - 0.035), (0.052, 0.068, 0.044), suit2, n, n=14)
    f = (k[0], k[1] - SHIN, k[2])
    n = node(f'boot{S}', f, P)
    body(f'ankle{S}', [(f[1] - 0.045, f[0], f[2] + 0.005, 0.054, 0.062), (f[1] + 0.05, f[0], f[2], 0.056, 0.060), (f[1] + 0.115, f[0], f[2], 0.062, 0.064)], boot, n, axis='y', n=16, sub=3)
    body(f'foot{S}', [(f[2] - 0.215, f[0], f[1] - 0.052, 0.020, 0.014), (f[2] - 0.19, f[0], f[1] - 0.046, 0.044, 0.028), (f[2] - 0.12, f[0], f[1] - 0.036, 0.055, 0.042), (f[2] - 0.03, f[0], f[1] - 0.022, 0.053, 0.056), (f[2] + 0.06, f[0], f[1] - 0.028, 0.048, 0.048), (f[2] + 0.075, f[0], f[1] - 0.034, 0.034, 0.034)], boot, n, n=16, sub=3)
    body(f'sole{S}', [(f[2] - 0.225, f[0], f[1] - 0.074, 0.024, 0.012), (f[2] - 0.19, f[0], f[1] - 0.077, 0.050, 0.013), (f[2] - 0.11, f[0], f[1] - 0.077, 0.060, 0.013), (f[2] + 0.0, f[0], f[1] - 0.077, 0.050, 0.013), (f[2] + 0.085, f[0], f[1] - 0.077, 0.042, 0.013)], sole, n, n=14, sub=3, e=4)
    ring(f'bootcuff{S}', (f[0], f[1] + 0.112, f[2]), 0.062, 0.010, sole, n, n=16, nt=6, axis='y', flags=FLAT)

# ================================================================================================ paramotor
C = (0, 0.55)                                           # propeller axis
for sx in (-1, 1):
    pipe(f'chassis{sx}', [(sx * 0.14, -0.17, 0.44), (sx * 0.14, -0.15, 0.345), (sx * 0.14, 0.1, 0.335), (sx * 0.14, 0.6, 0.335), (sx * 0.12, 0.86, 0.35)], 0.017, alu, P, n=8, sub=5)
for y in (-0.15, 0.16, 0.62, 0.86):
    tube((-0.14, y, 0.342), (0.14, y, 0.342), 0.013, n=8, name=f'cross{int(y * 100)}', m=alu, parent=P)
# safety hoop round the propeller, spars and net on the pilot's side of it
ring('hoop', (C[0], C[1], 0.62), 0.69, 0.021, white, P, n=60, nt=6)
ring('hoop2', (C[0], C[1], 0.475), 0.42, 0.010, alu, P, n=48, nt=6)
rad = lambda r, a, z: (C[0] + r * math.cos(a), C[1] + r * math.sin(a), z)
bow = Curve([(0.10, 0.425), (0.25, 0.445), (0.42, 0.475), (0.58, 0.515), (0.69, 0.60)])
for k in range(8):
    a = 2 * math.pi * (k + 0.5) / 8
    pipe(f'spar{k}', [rad(r, a, bow(r)) for r in (0.13, 0.28, 0.42, 0.56, 0.65, 0.69)], 0.0115, alu, P, n=7, sub=3)
    pipe(f'sleeve{k}', [rad(0.69, a + d, 0.62) for d in (-0.055, -0.02, 0.02, 0.055)], 0.029, coral, P, n=8, sub=2)
for k in range(40):
    if (k - 2) % 5:
        a = 2 * math.pi * k / 40
        pipe(f'net{k}', [rad(r, a, bow(r)) for r in (0.24, 0.42, 0.56, 0.685)], 0.0026, netm, P, n=3, sub=1, flags=PAINT, caps=False)
for r in (0.24, 0.33, 0.50, 0.57, 0.635):
    ring(f'netring{int(r * 1000)}', (C[0], C[1], bow(r)), r, 0.0026, netm, P, n=40, nt=3, flags=PAINT)
# engine: crankcase, finned cylinder, head with spark plug, belt reduction up to the propeller shaft
revolve([(-0.075, 0.03), (-0.07, 0.085), (0.04, 0.09), (0.06, 0.06), (0.062, 0.001)], (0, 0.36, 0.43), name='crank', m=engine, parent=P, n=22)
prof = [(0.0, 0.055)]
for k in range(7):
    y = 0.012 + k * 0.019
    prof += [(y, 0.052), (y + 0.001, 0.086), (y + 0.009, 0.086), (y + 0.010, 0.052)]
prof += [(0.150, 0.075), (0.165, 0.078), (0.19, 0.055), (0.195, 0.001)]
revolve(prof, (0, 0.44, 0.405), axis='y', name='cylinder', m=[steel, engine], fmat=[0] * (len(prof) - 5) + [1] * 4, parent=P, n=14, sharp=30)
tube((0, 0.63, 0.405), (0, 0.68, 0.405), 0.014, n=8, name='plug', m=white, parent=P, flags=FLAT)
pipe('plugcap', [(0, 0.665, 0.405), (0, 0.70, 0.405), (-0.05, 0.705, 0.41), (-0.13, 0.62, 0.41), (-0.12, 0.45, 0.41)], 0.010, coral, P, n=6, sub=4, flags=FLAT)
revolve([(-0.02, 0.001), (-0.02, 0.078), (0.02, 0.078), (0.02, 0.001)], (C[0], C[1], 0.525), name='pulley', m=alu, parent=P, n=28)
revolve([(-0.02, 0.001), (-0.02, 0.036), (0.02, 0.036), (0.02, 0.001)], (0, 0.36, 0.525), name='pulley2', m=alu, parent=P, n=16)
al = math.acos((0.081 - 0.039) / (C[1] - 0.36))
arc = lambda cy, r, a0, a1, n: [(r * math.sin(a0 + (a1 - a0) * k / n), cy + r * math.cos(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
loop = arc(C[1], 0.082, -(math.pi - al), math.pi - al, 18) + arc(0.36, 0.040, math.pi - al, math.pi + al, 10)
V, F, FM = loft([[(x, y, z) for x, y in loop] for z in (0.509, 0.541)], False, False)
mesh('belt', V, F, black, P, FM, sharp=60)
tube((0, C[1], 0.44), (0, C[1], 0.60), 0.026, n=12, name='shaft', m=steel, parent=P)
# tuned exhaust: header, expansion chamber curling down the side, silencer
pipe('exhaust', [(0.05, 0.55, 0.405, 0.022), (0.13, 0.60, 0.405, 0.024), (0.23, 0.57, 0.40, 0.034), (0.295, 0.45, 0.395, 0.055), (0.30, 0.31, 0.395, 0.060), (0.255, 0.19, 0.395, 0.042), (0.17, 0.135, 0.40, 0.024), (0.10, 0.13, 0.41, 0.022)], None, chrome, P, n=12, sub=3)
revolve([(0.0, 0.001), (0.004, 0.036), (0.02, 0.044), (0.21, 0.044), (0.226, 0.034), (0.23, 0.001)], (-0.115, 0.135, 0.415), axis='x', name='silencer', m=carbon, parent=P, n=18)
tube((-0.10, 0.135, 0.43), (-0.12, 0.125, 0.50), 0.014, n=8, name='tailpipe', m=chrome, parent=P)
# carburettor and air box on the other side
rbox('airbox', (-0.225, 0.43, 0.405), (0.15, 0.18, 0.11), 0.03, black, P)
tube((-0.16, 0.47, 0.405), (-0.05, 0.50, 0.405), 0.024, n=10, name='carb', m=steel, parent=P)
# fuel tank, see-through white with the petrol showing
rbox('tank', (0, 0.005, 0.425), (0.34, 0.17, 0.15), 0.045, tank, P)
rbox('petrol', (0, -0.030, 0.425), (0.346, 0.095, 0.156), 0.04, fuel, P, flags=FLAT)
tube((0.10, 0.08, 0.425), (0.10, 0.115, 0.425), 0.028, n=14, name='cap', m=coral, parent=P)
pipe('hose', [(-0.10, 0.085, 0.42), (-0.15, 0.20, 0.45), (-0.19, 0.33, 0.45), (-0.21, 0.36, 0.42)], 0.007, coral, P, n=5, sub=5, flags=FLAT)

# ---- propeller: two carbon blades with yellow tips
prop = node('prop', (C[0], C[1], 0.61), P)
for b in (0, 1):
    rings_, sg = [], 1 if b == 0 else -1
    S_ = [0.03, 0.08, 0.15, 0.25, 0.36, 0.46, 0.535, 0.54, 0.585, 0.612, 0.625]
    Cw = [0.045, 0.050, 0.082, 0.104, 0.098, 0.084, 0.071, 0.070, 0.060, 0.042, 0.012]
    for s, cw in zip(S_, Cw):
        tw = math.radians(58 - 62 * s); th = 0.034 * (1 - s / 0.7) + 0.006
        rr = []
        for u, h in [(-0.5, 0), (-0.3, 0.8), (0, 1), (0.3, 0.6), (0.5, 0), (0.3, -0.25), (0, -0.4), (-0.3, -0.35)]:
            a_, t_ = u * cw, h * th * 0.6
            lx, lz = a_ * math.cos(tw) - t_ * math.sin(tw), a_ * math.sin(tw) + t_ * math.cos(tw)
            rr.append((C[0] + sg * lx, C[1] + sg * s, 0.61 + lz))
        rings_.append(rr)
    V, F, FM = loft(rings_, band_mat=lambda i, j: 1 if i >= 7 else 0)
    mesh(f'blade{b}', V, F, [carbon, tipm], prop, FM, sharp=50)
revolve([(-0.03, 0.001), (-0.03, 0.045), (0.022, 0.045), (0.03, 0.035), (0.034, 0.001)], (C[0], C[1], 0.61), name='hub', m=alu, parent=prop, n=18)
for k in range(6):
    a = math.pi * k / 3
    tube((C[0] + 0.028 * math.cos(a), C[1] + 0.028 * math.sin(a), 0.63), (C[0] + 0.028 * math.cos(a), C[1] + 0.028 * math.sin(a), 0.65), 0.006, n=6, name=f'bolt{k}', m=black, parent=prop, flags=FLAT)

export(out_path('js', 'models', 'paraglider.js'), os.path.join(HERE, 'paraglider.blend'), 'tools/blender/paraglider.py')
