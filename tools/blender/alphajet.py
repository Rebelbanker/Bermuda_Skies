"""Dassault / Dornier Alpha Jet E.  Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/alphajet.py

Same frame as the flight model (js/airframes.js): nose tip z -4.85, tail z +6.85, wheels at y -1.6, span 9.11 m.
The engines sit along the fuselage sides, from the intakes ahead of the wing to nozzles ahead of the tail.
CAN is the canopy the cockpit view in js/jet.js frames from inside: change both together."""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from shapes import *

reset()
white = mat('white', 0xf3f5f8, 0.1, 0.5); wingm = mat('wing', 0xeef1f5, 0.1, 0.5); ctl = mat('ctl', 0xd3dae4, 0.1, 0.55); grey = mat('grey', 0xc9d2de, 0.1, 0.6)
blue = mat('blue', 0x2b62cc, 0.1, 0.5); navy = mat('navy', 0x1f3f8f, 0.1, 0.5); red = mat('red', 0xe8473a, 0.1, 0.5); line = mat('line', 0x8d97a6, kind='glass')
dark = mat('dark', 0x2a2f38, 0.3, 0.6); ink = mat('ink', 0x14171d, 0.0, 0.9); steel = mat('steel', 0x9aa2ae, 0.7, 0.35); burnt = mat('burnt', 0x7b736c, 0.5, 0.45)
tyre = mat('tyre', 0x1f2126, 0, 0.9); yellow = mat('yellow', 0xffc93c, 0, 0.5); canopy = mat('canopy', 0x9bd6ff, kind='canopy'); olive = mat('olive', 0x6f7d55, 0, 0.8); lamp = mat('lamp', 0xfff3c4, 0, 0.3)
frame = mat('frame', 0x333a46, 0.2, 0.55); redp = mat('redp', 0xe23a30, kind='glass'); bluep = mat('bluep', 0x2453ad, kind='glass'); whitep = mat('whitep', 0xf4f6fa, kind='glass')

root = node('model'); bodyn = node('body', parent=root); gear = node('gear', parent=root)
T = 2 * math.pi

# ------------------------------------------------------------------------------------------------ fuselage
F_ = Skin([(-4.85, 0.03, -0.03, -0.09, 2.0), (-4.72, 0.15, 0.08, -0.22, 2.05), (-4.35, 0.32, 0.25, -0.44, 2.1), (-3.90, 0.45, 0.38, -0.60, 2.2), (-3.40, 0.54, 0.45, -0.69, 2.3),
           (-2.70, 0.60, 0.50, -0.74, 2.5), (-1.90, 0.62, 0.52, -0.76, 2.6), (-1.00, 0.63, 0.53, -0.76, 2.7), (0.2, 0.62, 0.52, -0.73, 2.7), (1.6, 0.58, 0.50, -0.66, 2.6),
           (3.0, 0.52, 0.47, -0.55, 2.5), (4.2, 0.45, 0.44, -0.42, 2.4), (5.4, 0.34, 0.38, -0.28, 2.3), (6.35, 0.22, 0.29, -0.13, 2.1), (6.85, 0.10, 0.19, -0.01, 2.0)])
F_.build('fuselage', [white, blue], bodyn, n=44, band=lambda z, a: 1 if z < -4.02 else 0, extra=(-4.02,), step=0.15)
F_.joint('radome', -4.02, line, bodyn, w=0.02)
F_.paint('glare', -4.02, -3.5, T / 4 - 0.62, T / 4 + 0.62, ink, bodyn, nu=8, nv=10, off=0.010)
F_.paint('belly', -3.6, 6.3, T * 0.60, T * 0.90, grey, bodyn, nu=44, nv=12, off=0.006)
for i, z in enumerate((-3.1, -2.1, 2.55, 3.5, 4.55, 5.7)):
    F_.joint(f'j{i}', z, line, bodyn)
for sd in (1, -1):
    F_.seam(f'seam{sd}', 1.4, 6.2, 0.42, line, bodyn, sd=sd)
    # cheat lines: red and blue, starting as a point behind the nose and sweeping up into the fin
    lo = Curve([(-3.95, 0.02), (-3.0, 0.06), (0, 0.08), (3, 0.12), (5, 0.16), (6.5, 0.17)])
    w = Curve([(-3.95, 0.015), (-2.9, 0.13), (3, 0.13), (6.5, 0.05)])
    F_.stripe(f'blue{sd}', -3.95, 6.45, lambda z: lo(z), lambda z: lo(z) + w(z), blue, bodyn, sd=sd, off=0.012, nu=70)
    F_.stripe(f'red{sd}', -3.75, 6.35, lambda z: lo(z) - 0.03 - w(z) * 0.7, lambda z: lo(z) - 0.03, red, bodyn, sd=sd, off=0.012, nu=70)
    # rescue arrow
    slab(f'rescue{sd}', [(sd * (F_.x_at(z, y) + 0.012), y, z) for z, y in ((-2.55, 0.28), (-2.38, 0.35), (-2.38, 0.21))], (0.006, 0, 0), yellow, bodyn, flags=PAINT)
    text_mesh('BERMUDA', 0.20, lambda a, b, s=sd: (s * (F_.x_at(-2.95 - s * a, -0.28 + b) + 0.014), -0.28 + b, -2.95 - s * a), f'name{sd}', navy, bodyn, flags=PAINT)
# nose boom and the two little probes
tube((0, -0.06, -4.80), (0, -0.05, -5.55), 0.032, 0.022, name='boom', m=steel, parent=bodyn, n=10)
tube((0, -0.05, -5.55), (0, -0.05, -6.33), 0.016, 0.010, name='boom2', m=red, parent=bodyn, n=8)
for sd in (1, -1):
    tube((sd * 0.30, -0.20, -4.3), (sd * 0.42, -0.24, -4.36), 0.014, name=f'vane{sd}', m=steel, parent=bodyn, n=6, flags=FLAT)
slab('aerial1', [(0, 0.5, 0.95), (0, 0.72, 1.12), (0, 0.72, 1.28), (0, 0.49, 1.32)], (0.022, 0, 0), white, bodyn)
slab('aerial2', [(0, -0.72, -0.2), (0, -0.90, -0.02), (0, -0.90, 0.12), (0, -0.70, 0.16)], (0.022, 0, 0), dark, bodyn)

# ------------------------------------------------------------------------------------------------ engines along the sides
#            z, half-width, top, bottom, squareness, centre x
N_ = Skin([(-1.78, 0.185, 0.09, -0.57, 3.6, 0.845), (-1.5, 0.20, 0.12, -0.60, 3.6, 0.845), (-0.9, 0.25, 0.17, -0.66, 3.2, 0.80), (0.0, 0.32, 0.22, -0.72, 2.8, 0.72),
           (1.4, 0.35, 0.20, -0.74, 2.4, 0.66), (2.6, 0.345, 0.14, -0.68, 2.15, 0.63), (3.5, 0.31, 0.06, -0.59, 2.0, 0.61), (4.15, 0.265, 0.0, -0.53, 2.0, 0.60)])
for sd, S in ((1, 'R'), (-1, 'L')):
    N_.build(f'nacelle{S}', white, bodyn, n=30, sd=sd, cap0=False)
    lip = lambda off, z: [N_.pt(z, T * k / 30, off, sd) for k in range(30)]
    V, F, FM = loft([lip(0.012, -1.62), lip(0.014, -1.76), lip(-0.004, -1.80), lip(-0.028, -1.775), lip(-0.035, -1.5), lip(-0.05, -0.95)], False, True, band_mat=lambda i, j: 0 if i < 3 else 1)
    mesh(f'intake{S}', V, F, [red, ink], bodyn, FM, sharp=40)
    slab(f'splitter{S}', [(sd * 0.64, 0.12, -1.86), (sd * 0.64, 0.12, -1.3), (sd * 0.64, -0.60, -1.3), (sd * 0.64, -0.56, -1.70)], (0.022, 0, 0), white, bodyn)
    N_.paint(f'nbelly{S}', -1.2, 4.05, T * 0.60, T * 0.90, grey, bodyn, sd=sd, nu=30, nv=10, off=0.006)
    for i, z in enumerate((-0.35, 1.0, 2.5)):
        N_.joint(f'nj{S}{i}', z, line, bodyn, sd=sd, a0=-1.35, a1=1.35, nv=20)
    N_.stripe(f'nblue{S}', -1.55, 3.75, lambda z: 0.0 - 0.02 * z, lambda z: 0.085 - 0.03 * z, blue, bodyn, sd=sd, off=0.010)
    N_.stripe(f'nred{S}', -1.55, 3.6, lambda z: -0.105 - 0.02 * z, lambda z: -0.03 - 0.02 * z, red, bodyn, sd=sd, off=0.010)
    for k in range(4):                                  # cooling louvres
        N_.stripe(f'louvre{S}{k}', 2.75 + k * 0.10, 2.80 + k * 0.10, lambda z: -0.42, lambda z: -0.27, ink, bodyn, sd=sd, off=0.010, nu=1, nv=3)
    # nozzle: a burnt outer ring and a dark pipe (the glow disc in js/jet.js sits inside it)
    revolve([(-0.10, 0.268), (0.02, 0.262), (0.22, 0.228), (0.225, 0.205), (0.0, 0.20)], (sd * 0.60, -0.265, 4.15), name=f'nozzle{S}', m=[burnt, steel], fmat=[0, 0, 1, 1], parent=bodyn, n=28, sharp=40)
    revolve([(0.0, 0.205), (-0.02, 0.001)], (sd * 0.60, -0.265, 4.15), name=f'pipe{S}', m=ink, parent=bodyn, n=28, flags=FLAT)

# ------------------------------------------------------------------------------------------------ canopy, crew
CAN = [(-3.55, 0.45, 0.47, 0.42, 2.2), (-3.30, 0.50, 0.78, 0.45, 2.2), (-3.05, 0.52, 1.02, 0.48, 2.3), (-2.80, 0.535, 1.20, 0.50, 2.3), (-2.45, 0.54, 1.26, 0.50, 2.3), (-2.00, 0.54, 1.27, 0.51, 2.4),
       (-1.60, 0.53, 1.28, 0.52, 2.4), (-1.20, 0.50, 1.26, 0.52, 2.4), (-0.80, 0.46, 1.14, 0.52, 2.3), (-0.30, 0.34, 0.84, 0.50, 2.2), (0.05, 0.16, 0.60, 0.48, 2.2)]
G_ = Skin([(z, hw, top, 2 * sill - top, e) for z, hw, top, sill, e in CAN])
P2 = T / 2
G_.paint('glass', -3.55, -0.70, 0.0, P2, canopy, bodyn, nu=40, nv=20, off=0.0)
# solid fairing behind the rear seat, running back into the spine
sheet('fairing', lambda z, a: G_.pt(z, a, 0.004), -0.72, 0.05, -0.08, P2 + 0.08, white, bodyn, nu=10, nv=20, flags=(), out=G_._out(1))
def hoop(name, z, w, m=frame, off=0.014):
    G_.paint(name, z - w / 2, z + w / 2, 0.0, P2, m, bodyn, off=off, nu=2, nv=24)
for i, (z, w) in enumerate(((-3.535, 0.022), (-2.80, 0.075), (-1.62, 0.085), (-0.72, 0.07))):
    hoop(f'bow{i}', z, w)
for a in (0.05, P2 - 0.05):
    G_.paint(f'sill{a:.1f}', -3.54, -0.70, a - 0.06, a + 0.06, frame, bodyn, off=0.016, nu=30, nv=1)
for a in (0.55, P2 - 0.55):
    G_.paint(f'post{a:.1f}', -3.52, -2.80, a - 0.03, a + 0.03, frame, bodyn, off=0.013, nu=10, nv=1)
rbox('coaming', (0, 0.52, -2.95), (0.86, 0.12, 0.62), 0.05, ink, bodyn, flags=FLAT)
rbox('coaming2', (0, 0.66, -1.72), (0.80, 0.14, 0.22), 0.04, ink, bodyn, flags=FLAT)
slab('tub', [(-0.46, 0.50, -3.45), (0.46, 0.50, -3.45), (0.44, 0.50, -0.7), (-0.44, 0.50, -0.7)], (0, 0.03, 0), ink, bodyn, flags=FLAT)
for i, (z, y, hc) in enumerate(((-2.02, 0.80, blue), (-1.10, 0.97, red))):
    rbox(f'seat{i}', (0, y - 0.18, z + 0.24), (0.42, 0.62, 0.13), 0.04, dark, bodyn, rot=(0.15, 0, 0))
    rbox(f'headrest{i}', (0, y + 0.05, z + 0.235), (0.30, 0.18, 0.12), 0.04, olive, bodyn, rot=(0.15, 0, 0), flags=FLAT)
    for sx in (-1, 1):
        ring(f'pull{i}{sx}', (sx * 0.06, y + 0.17, z + 0.20), 0.034, 0.010, yellow, bodyn, n=14, nt=6, flags=FLAT)
    body(f'torso{i}', [(y - 0.36, 0, z + 0.06, 0.20, 0.12), (y - 0.22, 0, z + 0.05, 0.22, 0.12), (y - 0.13, 0, z + 0.05, 0.12, 0.09), (y - 0.08, 0, z + 0.03, 0.07, 0.07)], olive, bodyn, axis='y', n=16, sub=2)
    ball(f'helmet{i}', (0, y + 0.02, z), (0.142, 0.150, 0.160), white, bodyn, n=22)
    sheet(f'hstripe{i}', lambda a, x, y=y, z=z: (x, y + 0.02 + 0.155 * math.sin(a), z - 0.165 * math.cos(a)), 0.7, 2.6, -0.03, 0.03, hc, bodyn, nu=14, nv=1, flags=FLAT, out=lambda p, y=y, z=z: p - np.array((0, y, z)))
    ball(f'visor{i}', (0, y + 0.022, z - 0.035), (0.132, 0.080, 0.140), ink, bodyn, n=18, flags=FLAT)
    ball(f'mask{i}', (0, y - 0.075, z - 0.115), (0.062, 0.062, 0.062), dark, bodyn, n=12, flags=FLAT)

# ------------------------------------------------------------------------------------------------ wing
WX1 = 4.555; TAN5 = math.tan(math.radians(5)); UH = 0.73
def wsec(x):
    k = x / WX1
    le = -1.15 + x * math.tan(math.radians(32)); c = 2.75 + (1.1 - 2.75) * k
    ext = 0.10 * min(1.0, max(0.0, (x - 2.85) / 0.03))                    # sawtooth: the outer leading edge steps forward
    return dict(x=x, y=0.34 - x * TAN5, zle=le - ext, c=c + ext, t=0.11 - 0.035 * k)
hz_ = lambda x: -1.15 + x * math.tan(math.radians(32)) + UH * (2.75 + (1.1 - 2.75) * x / WX1)          # hinge line
uh = lambda s: (hz_(s['x']) - s['zle']) / s['c']
def wing_top(x, z, sd, off=0.010, side=1):
    s = wsec(x); u = min(1, max(0, (z - s['zle']) / s['c']))
    return (sd * x, s['y'] + side * (naca(u, s['t']) * (1 if side > 0 else 0.8) * s['c'] + off), z)
UPV = (0, 1, 0); DN = (0, -1, 0)
def panel(name, xs, fa, fb, m, sd, parent, nu=12):
    rings = []
    for x in xs:
        s = wsec(x); r = airfoil_ring(s, fa(s), fb(s), nu); rings.append([(sd * p[0], p[1], p[2]) for p in r])
    V, F, FM = loft(rings); mesh(name, V, F, m, parent, FM, sharp=45)
zero, one = (lambda s: 0.0), (lambda s: 1.0)
def tip_secs(name, sd):                                  # rounded tip cap
    s = wsec(WX1); rings = []
    for k in range(6):
        a = k / 5 * math.pi / 2 * 0.98; q = math.cos(a)
        r = airfoil_ring(dict(x=WX1 + 0.09 * math.sin(a), y=s['y'], zle=s['zle'] + s['c'] * (1 - q) * 0.25, c=s['c'] * (0.72 + 0.28 * q), t=s['t'] * (0.15 + 0.85 * q)), 0, 1, 10)
        rings.append([(sd * p[0], p[1], p[2]) for p in r])
    V, F, FM = loft(rings); mesh(name, V, F, blue, bodyn, FM, sharp=45)
for sd, S in ((1, 'R'), (-1, 'L')):
    panel(f'wing_in{S}', (0.3, 1.2, 2.0, 2.84), zero, uh, wingm, sd, bodyn)
    panel(f'wing_out{S}', (2.88, 3.7, WX1), zero, uh, wingm, sd, bodyn)
    panel(f'wing_saw{S}', (2.84, 2.88), zero, uh, wingm, sd, bodyn)
    panel(f'wing_root{S}', (0.3, 0.93), uh, one, wingm, sd, bodyn, nu=5)
    tip_secs(f'tip{S}', sd)
    for nm, xa, xb, m in (('flap', 0.95, 2.54, ctl), ('aileron', 2.56, 4.54, ctl)):
        a, b = wsec(xa), wsec(xb)
        A, B_ = (sd * xa, a['y'], hz_(xa)), (sd * xb, b['y'], hz_(xb))
        ax = [(B_[i] - A[i]) * sd for i in range(3)]
        piv = node(f'{nm}{S}', tuple((A[i] + B_[i]) / 2 for i in range(3)), bodyn, axis=ax)
        panel(f'{nm}{S}_skin', (xa, (xa + xb) / 2, xb), lambda s: uh(s) + 0.006, one, m, sd, piv, nu=5)
    # coloured outer panel on the aileron, panel lines, spar line, walkway
    for i, x in enumerate((0.95, 1.75, 2.56, 3.5)):
        s = wsec(x)
        sheet(f'rib{S}{i}', lambda z, d, x=x: wing_top(x + d, z, sd), s['zle'] + 0.10, hz_(x) - 0.01, -0.006, 0.006, line, bodyn, nu=12, nv=1, out=UPV)
    sheet(f'spar{S}', lambda x, d: wing_top(x, wsec(x)['zle'] + 0.30 + d, sd), 0.7, 4.5, -0.006, 0.006, line, bodyn, nu=40, nv=1, out=UPV)
    sheet(f'spar2{S}', lambda x, d: wing_top(x, hz_(x) - 0.22 + d, sd), 0.7, 4.5, -0.006, 0.006, line, bodyn, nu=40, nv=1, out=UPV)
    for side, nm, o in ((1, 'top', UPV), (-1, 'low', DN)):       # red and blue sunburst bands across the outer wing
        for i, (x0, m) in enumerate(((3.12, red), (3.46, blue))):
            sheet(f'band{S}{nm}{i}', lambda x, u, x0=x0, side=side: wing_top(x0 + x, wsec(x0 + x)['zle'] + 0.012 + u * (hz_(x0 + x) - wsec(x0 + x)['zle'] - 0.03), sd, 0.009, side), 0, 0.26, 0, 1, m, bodyn, nu=4, nv=14, out=o)
    slab(f'fence{S}', [wing_top(2.05, z, sd, h) for z, h in ((0.20, 0.0), (0.42, 0.10), (1.35, 0.09), (1.60, 0.0))], (0.02, 0, 0), wingm, bodyn)
    for i, x in enumerate((1.4, 2.35)):                          # flap track fairings
        s = wsec(x); zc = hz_(x)
        body(f'track{S}{i}', [(zc - 0.45, sd * x, s['y'] - 0.07, 0.008, 0.01), (zc - 0.2, sd * x, s['y'] - 0.09, 0.035, 0.06), (zc + 0.15, sd * x, s['y'] - 0.07, 0.03, 0.05), (zc + 0.42, sd * x, s['y'] - 0.03, 0.006, 0.01)], wingm, bodyn, n=10, sub=3)
    # pylon and training store: a slim smoke pod
    x = 2.15; s = wsec(x); y0 = s['y'] - 0.08
    slab(f'pylon{S}', [(sd * x, y0, 0.45), (sd * x, y0 - 0.22, 0.60), (sd * x, y0 - 0.22, 1.55), (sd * x, y0, 1.70)], (0.06, 0, 0), white, bodyn)
    revolve([(0, 0.004), (0.10, 0.06), (0.35, 0.115), (0.7, 0.13), (1.6, 0.13), (2.1, 0.09), (2.35, 0.045), (2.36, 0.001)], (sd * x, y0 - 0.33, 0.0), name=f'pod{S}', m=[red, white, blue], fmat=[0, 0, 1, 1, 1, 2, 2], parent=bodyn, n=20)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2; d = (math.cos(a), math.sin(a)); c = (sd * x, y0 - 0.33)
        slab(f'podfin{S}{k}', [(c[0] + d[0] * r, c[1] + d[1] * r, z) for r, z in ((0.10, 1.85), (0.22, 2.08), (0.22, 2.28), (0.05, 2.28))], (-d[1] * 0.014, d[0] * 0.014, 0), white, bodyn)

# ------------------------------------------------------------------------------------------------ tail
def ssec(x):
    k = x / 2.0
    return dict(x=x, y=-0.02 + 0.10, zle=4.75 + x * math.tan(math.radians(34)), c=1.65 - 0.90 * k, t=0.08 - 0.02 * k)
UE = 0.68
for sd, S in ((1, 'R'), (-1, 'L')):
    def spiece(name, xs, a, b, m, parent, nu=10, tipr=False):
        rings = [[(sd * p[0], p[1], p[2]) for p in airfoil_ring(ssec(x), a, b, nu)] for x in xs]
        V, F, FM = loft(rings); mesh(name, V, F, m, parent, FM, sharp=45)
    spiece(f'stab{S}', (0.12, 0.8, 1.4, 2.0), 0, UE, wingm, bodyn)
    a, b = ssec(0.36), ssec(2.0)
    A, B_ = (sd * 0.36, a['y'], a['zle'] + UE * a['c']), (sd * 2.0, b['y'], b['zle'] + UE * b['c'])
    piv = node(f'elevator{S}', tuple((A[i] + B_[i]) / 2 for i in range(3)), bodyn, axis=[(B_[i] - A[i]) * sd for i in range(3)])
    spiece(f'elev{S}_skin', (0.36, 1.2, 2.0), UE + 0.006, 1, blue, piv, nu=5)
    s = ssec(2.0)
    ball(f'stabtip{S}', (sd * 2.0, s['y'], s['zle'] + 0.26), (0.05, 0.03, 0.26), blue, bodyn, n=12)
    for i, x in enumerate((0.9, 1.5)):
        q = ssec(x)
        sheet(f'srib{S}{i}', lambda u, d, q=q: (sd * (q['x'] + d), q['y'] + naca(u, q['t']) * q['c'] + 0.008, q['zle'] + u * q['c']), 0.06, UE - 0.01, -0.006, 0.006, line, bodyn, nu=8, nv=1, out=UPV)

FY0, FY1 = 0.2, 2.6; UR = 0.66
def fsec(y):
    k = (y - FY0) / (FY1 - FY0)
    return dict(zle=3.45 + (y - FY0) * math.tan(math.radians(40)), c=3.05 - 2.05 * k, t=0.09 - 0.03 * k)
def fring(y, a, b, nu=12):
    s = fsec(y); us = [a + (b - a) * (1 - math.cos(math.pi * k / nu)) / 2 for k in range(nu + 1)]
    return [(naca(u, s['t']) * s['c'], y, s['zle'] + u * s['c']) for u in us] + [(-naca(u, s['t']) * s['c'], y, s['zle'] + u * s['c']) for u in reversed(us)]
V, F, FM = loft([fring(y, 0, UR) for y in (FY0, 0.8, 1.4, 1.46, 1.62, 1.68, 1.84, 2.2, FY1)], band_mat=lambda i, j: {3: 1, 5: 1}.get(i, 0))
mesh('fin', V, F, [blue, white], bodyn, FM, sharp=45)
a, b = fsec(0.45), fsec(FY1 - 0.02)
A, B_ = (0, 0.45, a['zle'] + UR * a['c']), (0, FY1 - 0.02, b['zle'] + UR * b['c'])
piv = node('rudder', tuple((A[i] + B_[i]) / 2 for i in range(3)), bodyn, axis=[B_[i] - A[i] for i in range(3)])
V, F, FM = loft([fring(y, UR + 0.005, 1, 5) for y in (0.45, 1.4, 1.46, 1.62, 1.68, 1.84, FY1 - 0.02)], band_mat=lambda i, j: {1: 1, 3: 1}.get(i, 0))
mesh('rudder_skin', V, F, [red, white], piv, FM, sharp=45)
s = fsec(FY1)
body('fincap', [(s['zle'] - 0.05, 0, FY1 + 0.02, 0.01, 0.02), (s['zle'] + 0.15, 0, FY1 + 0.03, 0.05, 0.05), (s['zle'] + 0.8, 0, FY1 + 0.03, 0.045, 0.05), (s['zle'] + 1.08, 0, FY1 + 0.02, 0.01, 0.02)], white, bodyn, n=12, sub=3)
body('dorsal', [(2.35, 0, 0.44, 0.012, 0.01), (3.0, 0, 0.46, 0.07, 0.08), (3.7, 0, 0.44, 0.12, 0.20), (4.6, 0, 0.40, 0.13, 0.20), (5.9, 0, 0.30, 0.10, 0.12), (6.5, 0, 0.26, 0.03, 0.04)], white, bodyn, n=16, sub=4)
for sd in (1, -1):                                       # longtail emblem on the fin
    fx = lambda y, z, o=0.012: (sd * (naca(min(1, max(0, (z - fsec(y)['zle']) / fsec(y)['c'])), fsec(y)['t']) * fsec(y)['c'] + o), y, z)
    sheet(f'disc{sd}', lambda a, r: fx(1.08 + r * math.sin(a), 5.02 + r * math.cos(a)), 0, T, 0.01, 0.24, white, bodyn, nu=28, nv=2, out=(sd, 0, 0))
    bird = [(0, 0.17), (0.03, 0.10), (0.18, 0.07), (0.09, 0.03), (0.03, 0.0), (0.012, -0.19), (-0.012, -0.19), (-0.03, 0.0), (-0.09, 0.03), (-0.18, 0.07), (-0.03, 0.10)]
    V = [fx(1.08 + 0.8 * p + 0.6 * q, 5.02 - 0.8 * q + 0.6 * p, 0.016) for p, q in bird]
    mesh(f'bird{sd}', V, [tuple(range(len(V))) if sd > 0 else tuple(reversed(range(len(V))))], navy, bodyn, fix=False, flags=PAINT)

# ------------------------------------------------------------------------------------------------ landing gear
def wheel(name, c, rr, rt, parent):
    revolve([(-rt, rr * 0.58), (-rt, rr * 0.83), (-rt * 0.62, rr * 0.975), (0, rr), (rt * 0.62, rr * 0.975), (rt, rr * 0.83), (rt, rr * 0.58)], c, axis='x', name=name + 't', m=tyre, parent=parent, n=26)
    revolve([(-rt * 0.7, 0.001), (-rt * 1.05, rr * 0.18), (-rt * 0.72, rr * 0.4), (-rt * 0.9, rr * 0.6), (rt * 0.9, rr * 0.6), (rt * 0.72, rr * 0.4), (rt * 1.05, rr * 0.18), (rt * 0.7, 0.001)], c, axis='x', name=name + 'h', m=white, parent=parent, n=22)
g = node('gearN', (0, -0.6, -3.6), gear); wy = -1.6 + 0.28
tube((0, -0.55, -3.6), (0, -1.02, -3.6), 0.062, name='n_leg', m=white, parent=g, n=14)
tube((0, -0.98, -3.6), (0, wy + 0.14, -3.6), 0.040, name='n_ram', m=steel, parent=g, n=12)
for sx in (-1, 1):
    slab(f'n_fork{sx}', [(sx * 0.115, wy + 0.17, -3.65), (sx * 0.115, wy + 0.17, -3.55), (sx * 0.115, wy - 0.04, -3.565), (sx * 0.115, wy - 0.04, -3.635)], (0.022, 0, 0), white, g)
rbox('n_crown', (0, wy + 0.18, -3.6), (0.26, 0.05, 0.11), 0.015, white, g)
tube((0, -0.62, -3.15), (0, -0.98, -3.58), 0.026, name='n_drag', m=steel, parent=g)
revolve([(-0.05, 0.001), (-0.048, 0.062), (0.05, 0.05), (0.055, 0.001)], (0, -0.86, -3.70), name='n_lamp', m=[lamp, dark], fmat=[0, 1, 1], parent=g, n=14)
wheel('n_wheel', (0, wy, -3.6), 0.28, 0.085, g)
for sd, S in ((1, 'R'), (-1, 'L')):
    top = (sd * 1.7, 0.08, 1.3); g = node(f'gear{S}', top, gear); wy = -1.6 + 0.36
    tube((sd * 1.55, 0.10, 1.3), (sd * 1.62, -0.62, 1.3), 0.085, 0.075, name=f'm_leg{S}', m=white, parent=g, n=14)
    tube((sd * 1.615, -0.55, 1.3), (sd * 1.655, wy, 1.3), 0.050, name=f'm_ram{S}', m=steel, parent=g, n=12)
    tube((sd * 0.98, -0.30, 1.3), (sd * 1.60, -0.55, 1.3), 0.040, name=f'm_brace{S}', m=steel, parent=g)
    for k, (p, q) in enumerate((((1.62, -0.60, 1.38), (1.63, -0.84, 1.56)), ((1.63, -0.84, 1.56), (1.65, -1.12, 1.37)))):
        tube((sd * p[0], p[1], p[2]), (sd * q[0], q[1], q[2]), 0.022, name=f'm_link{S}{k}', m=steel, parent=g, n=8)
    tube((sd * 1.60, wy, 1.3), (sd * 1.80, wy, 1.3), 0.045, name=f'm_axle{S}', m=steel, parent=g)
    wheel(f'm_wheel{S}', (sd * 1.76, wy, 1.3), 0.36, 0.11, g)
    slab(f'm_door{S}', [(sd * 1.50, 0.02, 0.98), (sd * 1.53, -0.72, 1.06), (sd * 1.53, -0.72, 1.56), (sd * 1.50, 0.02, 1.66)], (0.022, 0, 0), white, g)

export(out_path('js', 'models', 'alphajet.js'), os.path.join(HERE, 'alphajet.blend'), 'tools/blender/alphajet.py')
