"""English Electric Lightning F6, traced from a three-view drawing. Run:  python tools/blender/lightning.py
Drawing scale 68.1 px per metre. Side view: z = (px - 666) / 68.1 - 5.4, y = (321 - py) / 68.1 - 0.21.
Plan view: x = (px - 391) / 68.1, z = (py - 188) / 68.1 - 5.4.  The intake lip is at z = -5.4."""
import os, sys, math
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from kit import *
from shapes import pipe, rbox, ball, body as lump, PAINT, FLAT

reset()
Z = lambda px: (px - 666) / 68.1 - 5.4
Y = lambda py: (321 - py) / 68.1 - 0.21
silver = mat('silver', 0xc6cbd3, 0.2, 0.45)
wingm = mat('wing', 0xcdd1d9, 0.2, 0.45)
ctl = mat('ctl', 0xb6bcc6, 0.2, 0.5)
line = mat('line', 0x6f7782, 0.0, 0.8)
dark = mat('dark', 0x23272e, 0.3, 0.6)
ink = mat('ink', 0x14161a, 0.0, 0.92)
red = mat('red', 0xd5342c, 0.0, 0.55)
blue = mat('blue', 0x23409a, 0.0, 0.55)
white = mat('white', 0xf3f5f8, 0.0, 0.5)
olive = mat('olive', 0x56653f, 0.1, 0.55)
steel = mat('steel', 0x8a909a, 0.7, 0.35)
burnt = mat('burnt', 0x6d6660, 0.5, 0.45)
tyre = mat('tyre', 0x1d1f22, 0.0, 0.9)
yellow = mat('yellow', 0xf2c21b, 0.0, 0.6)
suit = mat('suit', 0x5d6b45, 0.0, 0.7)
skinm = mat('skin', 0xe0ac86, 0.0, 0.7)
lamp = mat('lamp', 0xfff3c0, kind='glass')
canopy = mat('canopy', 0x9bd6ff, kind='canopy')

root = node('model')
body = node('body', parent=root)
gear = node('gear', parent=root)

# ------------------------------------------------------------------------------------------------ fuselage
#        side view px: (x, top, bottom)                                     plan view half width (m), squareness
prof = [(666, 284, 358, 0.53, 2.0), (700, 278, 363, 0.56, 2.05), (752, 267, 371, 0.60, 2.15), (800, 263, 375, 0.62, 2.3),
        (843, 259, 378, 0.64, 2.5), (905, 252, 380, 0.66, 2.6), (944, 237, 381, 0.67, 2.7), (1000, 238, 381, 0.67, 2.8),
        (1160, 243, 381, 0.66, 2.8), (1300, 246, 381, 0.65, 2.8), (1370, 248, 382, 0.64, 2.7), (1420, 261, 386, 0.62, 2.6),
        (1500, 263, 386, 0.58, 2.5), (1560, 264, 379, 0.52, 2.4), (1604, 265, 372, 0.43, 2.3)]
TOP = Curve([(Z(a), Y(b)) for a, b, *_ in prof]); BOT = Curve([(Z(p[0]), Y(p[2])) for p in prof])
HW = Curve([(Z(p[0]), p[3]) for p in prof]); EX = Curve([(Z(p[0]), p[4]) for p in prof])
Z0, Z1 = Z(666), Z(1604)

def fus(z, th, off=0.0):
    """point on the fuselage skin at angle th (0 = right side, pi/2 = top)."""
    c, s = math.cos(th), math.sin(th); e = EX(z)
    hw, top, bot = HW(z) + off, TOP(z) + off, BOT(z) - off
    px = math.copysign(abs(c) ** (2 / e), c); py = math.copysign(abs(s) ** (2 / e), s)
    return (hw * px, (top + bot) / 2 + (top - bot) / 2 * py, z)

def side_x(z, y):
    e, top, bot = EX(z), TOP(z), BOT(z)
    r = min(0.999, abs((y - (top + bot) / 2) / ((top - bot) / 2)))
    return HW(z) * (1 - r ** e) ** (1 / e)

def zs_between(a, b, step=0.2):
    n = max(2, int(math.ceil((b - a) / step)))
    return [a + (b - a) * i / n for i in range(n + 1)]

V, F, FM = loft([[fus(z, 2 * math.pi * k / 48) for k in range(48)] for z in zs_between(Z0, Z1)], cap0=False)
mesh('fuselage', V, F, silver, body, FM)

def patch(name, fn, u0, u1, v0, v1, m, nu=10, nv=8, parent=body, flags=PAINT, out=None):
    """a sheet lying on a surface; `out(point)` is the direction it must face (default: away from the fuselage axis)."""
    rings = [[fn(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv) for j in range(nv + 1)] for i in range(nu + 1)]
    V, F, FM = loft(rings, False, False, closed=False)
    out = out or (lambda p: (p[0], p[1], 0))
    score = 0.0
    for f in F:
        P = [np.array(V[i]) for i in f]
        normal = sum(np.cross(P[i], P[(i + 1) % len(P)]) for i in range(len(P)))     # Newell
        score += float(np.dot(normal, out(sum(P) / len(P))))
    if score < 0:
        F = [tuple(reversed(f)) for f in F]
    return mesh(name, V, F, m, parent, FM, fix=False, flags=flags)

def band(name, z, wdt=0.014):                          # a panel joint round the fuselage
    patch(name, lambda u, v: fus(u, v, 0.006), z - wdt / 2, z + wdt / 2, 0, 2 * math.pi, line, nu=1, nv=48)
for i, px in enumerate([690, 767, 843, 1000, 1163, 1253, 1370, 1493]):
    band(f'joint{i}', Z(px))
for i, th in enumerate([0.12, math.pi - 0.12]):
    patch(f'long{i}', lambda u, v: fus(u, v, 0.006), Z(843), Z(1370), th - 0.008, th + 0.008, line, nu=40, nv=1)
# matt anti-glare panel ahead of the windscreen
patch('glare', lambda u, v: fus(u, v, 0.008), Z(690), Z(775), math.pi / 2 - 0.62, math.pi / 2 + 0.62, ink, nu=8, nv=10)

# ---- airbrakes: a curved door high on each side of the rear fuselage, hinged along its front edge, opening 50 deg ----
# position and size from the side view in the BAC course notes (Airframe A, introduction p. 2; Airframe B, sec. 8, ch. 5)
AB_Z0, AB_Z1 = 4.89, 5.58
AB_HI = TOP(AB_Z1) - 0.13; AB_LO = AB_HI - 0.53      # just below the top line, 0.53 m high
def fus_th(z, y):                                      # angle on the right-hand skin at height y
    e, top, bot = EX(z), TOP(z), BOT(z)
    return math.asin(((y - (top + bot) / 2) / ((top - bot) / 2)) ** (e / 2))
for sd, S in ((-1, 'L'), (1, 'R')):
    def ab(z, v, off, sd=sd):                          # v: 0 = lower edge, 1 = upper edge
        a, b = fus_th(z, AB_LO), fus_th(z, AB_HI)
        x, y, z = fus(z, a + (b - a) * v, off)
        return (sd * x, y, z)
    patch(f'ab_bay{S}', lambda z, v: ab(z, v, 0.004), AB_Z0 + 0.02, AB_Z1 - 0.02, 0.03, 0.97, ink, nu=6, nv=10)
    lo, hi = ab(AB_Z0, 0, 0.0), ab(AB_Z0, 1, 0.0)
    axis = [sd * (hi[i] - lo[i]) for i in range(3)]    # + angle swings the rear edge outwards on both sides
    piv = node(f'airbrake{S}', tuple((lo[i] + hi[i]) / 2 for i in range(3)), body, axis=axis)
    vs = [k / 10 for k in range(11)]
    rings = [[ab(z, v, 0.020) for v in vs] + [ab(z, v, -0.025) for v in reversed(vs)] for z in zs_between(AB_Z0, AB_Z1, 0.12)]
    V, F, FM = loft(rings)
    mesh(f'airbrake{S}_door', V, F, silver, piv, FM, sharp=50)
    foot, eye = ab(AB_Z0 + 0.06, 0.5, -0.16), ab(AB_Z0 + 0.42, 0.5, -0.075)      # the hydraulic jack, inside the fuselage when shut
    tube(foot, eye, 0.032, 0.026, name=f'airbrake{S}_jack', m=steel, parent=piv)

# ---- intake: polished lip, dark duct, shock cone ----
IY = (TOP(Z0) + BOT(Z0)) / 2
R = HW(Z0)
revolve([(0.55, R * 0.80), (0.06, R * 0.83), (-0.015, R * 0.90), (-0.02, R * 0.96), (0.0, R * 1.005), (0.1, R * 1.015)],
        (0, IY, Z0), name='lip', m=white, parent=body, n=48, sharp=60)
revolve([(0.55, R * 0.80), (0.56, 0.001)], (0, IY, Z0), name='duct', m=ink, parent=body, n=48, flags=('noOutline',))
tip = Z(620)
revolve([(0.0, 0.002), (0.12, 0.055), (0.35, 0.16), (0.6, 0.27), (0.72, 0.30), (1.2, 0.30)], (0, IY, tip), name='cone', m=olive, parent=body, n=36, sharp=60)
# pitot boom under the chin
tube((0, BOT(Z0) + 0.04, Z0 + 0.12), (0, Y(358), Z(600)), 0.045, 0.03, name='boom_a', m=steel, parent=body)
tube((0, Y(358), Z(600)), (0, Y(358), Z(502)), 0.028, 0.012, name='boom_b', m=steel, parent=body)

# ---- canopy: windscreen + one-piece hood, with frames, seat and pilot ----
CT = Curve([(Z(a), Y(b)) for a, b in [(752, 266), (780, 254), (810, 241), (836, 229), (870, 224), (900, 228), (930, 237), (946, 238)]])
CW = Curve([(Z(752), 0.17), (Z(780), 0.29), (Z(836), 0.45), (Z(870), 0.46), (Z(905), 0.40), (Z(946), 0.27)])
def can(z, th, off=0.0):
    base = TOP(z) - 0.06
    top = max(CT(z), TOP(z) + 0.004)
    c, s = math.cos(th), math.sin(th)
    return ((CW(z) + off) * math.copysign(abs(c) ** (2 / 2.3), c), base + (top + off - base) * abs(s) ** (2 / 2.3), z)
patch('glass', can, Z(752), Z(940), 0, math.pi, canopy, nu=40, nv=20, flags=('noToon', 'noOutline'))
def frame_hoop(name, z, w=0.04, m=dark):
    patch(name, lambda u, v: can(u, v, 0.012), z - w / 2, z + w / 2, 0, math.pi, m, nu=1, nv=24)
frame_hoop('f_front', Z(756), 0.05); frame_hoop('f_arch', Z(838), 0.07); frame_hoop('f_rear', Z(938), 0.06)
for i, th in enumerate([0.16, math.pi - 0.16]):
    patch(f'sill{i}', lambda u, v: can(u, v, 0.014), Z(754), Z(942), th - 0.07, th + 0.07, dark, nu=30, nv=1)
for i, th in enumerate([1.12, math.pi - 1.12]):
    patch(f'pillar{i}', lambda u, v: can(u, v, 0.012), Z(754), Z(838), th - 0.035, th + 0.035, dark, nu=12, nv=1)
hz = Z(878)
hy = TOP(hz) + 0.1
# pilot: bone dome with a red band, dark visor, oxygen mask and hose, shoulders and straps
ball('helmet', (0, hy, hz), (0.142, 0.15, 0.155), white, body, n=22)
sheetf = lambda a, v: (math.sin(a) * 0.149 * math.cos(v), hy + 0.157 * math.sin(v), hz - math.cos(a) * 0.162 * math.cos(v))
patch('visor', sheetf, -1.05, 1.05, -0.12, 0.5, dark, nu=12, nv=5, out=lambda p: (p[0], p[1] - hy, p[2] - hz))
patch('hband', lambda a, v: (v, hy + 0.153 * math.sin(a), hz - 0.158 * math.cos(a)), 0.55, 2.7, -0.03, 0.03, red, nu=14, nv=2, out=lambda p: (0, p[1] - hy, p[2] - hz))
ball('mask', (0, hy - 0.07, hz - 0.125), (0.062, 0.062, 0.06), dark, body, n=12)
pipe('hose', [(0, hy - 0.1, hz - 0.15), (0.05, hy - 0.17, hz - 0.17), (0.09, hy - 0.26, hz - 0.12)], 0.02, dark, body, n=8, sub=3, flags=FLAT)
rbox('shoulders', (0, hy - 0.235, hz + 0.03), (0.44, 0.2, 0.24), 0.08, suit, body)
for sx in (-1, 1):
    rbox(f'strap{sx}', (sx * 0.09, hy - 0.215, hz + 0.02), (0.045, 0.2, 0.255), 0.01, dark, body, flags=FLAT)
# ejection seat: headbox, drogue container and the striped face-blind handles
rbox('headbox', (0, hy - 0.04, hz + 0.24), (0.3, 0.42, 0.14), 0.04, dark, body)
rbox('seatpad', (0, hy - 0.02, hz + 0.165), (0.2, 0.2, 0.04), 0.015, red, body, flags=FLAT)
for sx in (-1, 1):
    pipe(f'blind{sx}', [(sx * 0.03, hy + 0.17, hz + 0.2), (sx * 0.03, hy + 0.215, hz + 0.15), (sx * 0.1, hy + 0.215, hz + 0.15), (sx * 0.1, hy + 0.17, hz + 0.2)], 0.013, yellow, body, n=8, sub=3, flags=FLAT)

# ---- ventral fuel tank and its strake ----
vt = [(Z(a), Y(b), w) for a, b, w in [(940, 376, 0.10), (980, 388, 0.42), (1060, 402, 0.55), (1160, 412, 0.60), (1300, 411, 0.60), (1390, 400, 0.48), (1450, 386, 0.22)]]
VB = Curve([(z, y) for z, y, _ in vt]); VW = Curve([(z, w) for z, _, w in vt])
def belly(z, th):
    hi = BOT(z) + 0.22; lo = VB(z); c, s = math.cos(th), math.sin(th)
    return (VW(z) * math.copysign(abs(c) ** (2 / 2.4), c), (hi + lo) / 2 + (hi - lo) / 2 * math.copysign(abs(s) ** (2 / 2.4), s), z)
V, F, FM = loft([[belly(z, 2 * math.pi * k / 28) for k in range(28)] for z in zs_between(vt[0][0], vt[-1][0])])
mesh('ventral', V, F, silver, body, FM)

def plate(name, pts, thick, m, parent=body, flags=()):
    """a thin slab: pts = outline in 3D, thick = offset vector."""
    n = len(pts)
    a = [tuple(p[i] - thick[i] / 2 for i in range(3)) for p in pts]
    b = [tuple(p[i] + thick[i] / 2 for i in range(3)) for p in pts]
    V = a + b
    F = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh(name, V, F, m, parent, flags=flags)
for sd in (-1, 1):                                     # the two splayed strakes under the tank
    k = [(Z(1310), 390), (Z(1420), 385), (Z(1452), 405), (Z(1335), 418)]
    plate(f'strake{sd}', [(sd * (0.34 + max(0, (py - 390) / 68.1) * 0.5), Y(py), z) for z, py in k], (0.035, 0, 0), silver)

# ------------------------------------------------------------------------------------------------ wing
def pl(pts):
    xs, vs = zip(*pts)
    return lambda x: float(np.interp(x, xs, vs))
LE = pl([(0.45, -2.2), (3.28, 2.37), (3.46, 2.74), (5.12, 4.88), (5.31, 5.3)])
TE = pl([(0.45, 3.25), (0.63, 3.45), (2.84, 5.98), (5.31, 5.92)])
wy = lambda x: 0.14 - max(0, x - 0.6) * 0.115
TC = lambda x: 0.052 - 0.012 * x / 5.31

def section(x, sd, ua, ub, nu=12, off=0.0):
    le, c = LE(x), TE(x) - LE(x)
    us = [ua + (ub - ua) * (1 - math.cos(math.pi * k / nu)) / 2 for k in range(nu + 1)]
    ring = [(sd * x, wy(x) + naca(u, TC(x)) * c + off, le + u * c) for u in us]
    ring += [(sd * x, wy(x) - naca(u, TC(x)) * c - off, le + u * c) for u in reversed(us)]
    return ring

def wtop(x, sd, z, off=0.012):
    le, c = LE(x), TE(x) - LE(x)
    u = min(1, max(0, (z - le) / c))
    return (sd * x, wy(x) + naca(u, TC(x)) * c + off, z)

UP = lambda p: (0, 1, 0)
FLAP_H = pl([(0.72, 2.45), (2.7, 4.86)]); AIL_H = pl([(2.95, 5.42), (5.0, 5.42)])
def uh(x, H): return (H(x) - LE(x)) / (TE(x) - LE(x))
for sd, S in ((-1, 'L'), (1, 'R')):
    def piece(name, xs, fa, fb, m, parent=body):
        V, F, FM = loft([section(x, sd, fa(x), fb(x)) for x in xs])
        mesh(name, V, F, m, parent, FM, sharp=50)
    one, zero = (lambda x: 1.0), (lambda x: 0.0)
    piece(f'w_root{S}', [0.45, 0.72], zero, one, wingm)
    piece(f'w_flap{S}', [0.72, 1.3, 2.0, 2.7], zero, lambda x: uh(x, FLAP_H), wingm)
    piece(f'w_mid{S}', [2.7, 2.84, 2.95], zero, one, wingm)
    piece(f'w_ail{S}', [2.95, 3.28, 3.46, 4.2, 5.0], zero, lambda x: uh(x, AIL_H), wingm)
    piece(f'w_tip{S}', [5.0, 5.12, 5.22, 5.31], zero, one, wingm)
    for nm, H, xa, xb in (('flap', FLAP_H, 0.73, 2.69), ('aileron', AIL_H, 2.96, 4.99)):
        a, b = (sd * xa, wy(xa), H(xa)), (sd * xb, wy(xb), H(xb))
        axis = [b[i] - a[i] for i in range(3)]
        if axis[0] < 0:
            axis = [-v for v in axis]
        piv = node(f'{nm}{S}', tuple((a[i] + b[i]) / 2 for i in range(3)), body, axis=axis)
        piece(f'{nm}{S}_skin', [xa, (xa + xb) / 2, xb], lambda x, H=H: uh(x, H) + 0.004, one, ctl, piv)
    # leading-edge panel joint, roundel, coloured tip, the small fence at the notch
    patch(f'le{S}', lambda x, v: wtop(x, sd, LE(x) + 0.42 + v), 0.75, 5.0, -0.008, 0.008, line, nu=30, nv=1, out=UP)
    patch(f'spar{S}', lambda x, v: wtop(x, sd, (LE(x) + TE(x)) * 0.5 + 0.35 + v), 0.75, 4.9, -0.008, 0.008, line, nu=30, nv=1, out=UP)
    for rr, mm, off in ((0.56, blue, 0.012), (0.37, white, 0.017), (0.19, red, 0.022)):
        patch(f'wr{S}{int(rr * 100)}', lambda a, r, o=off: wtop(3.55 + r * math.cos(a) * sd, sd, 4.15 + r * math.sin(a), o),
              0, 2 * math.pi, 0.0, rr, mm, nu=32, nv=3, out=UP)
    patch(f'tipc{S}', lambda x, u: wtop(x, sd, LE(x) + (TE(x) - LE(x)) * u, 0.012), 5.06, 5.29, 0, 1, red, nu=4, nv=10, out=UP)
    plate(f'fence{S}', [(sd * 3.37, wy(3.37) - 0.02, 2.42), (sd * 3.37, wy(3.37) + 0.12, 2.62), (sd * 3.37, wy(3.37) + 0.12, 2.95), (sd * 3.37, wy(3.37) + 0.02, 3.05)], (0.025, 0, 0), wingm)

# ------------------------------------------------------------------------------------------------ tailplane (all-moving)
SY = -0.66
STAB_HINGE = 5.8 + 0.5 * 1.95      # half way along the exposed root chord, as sketched in the BAC course notes (Airframe B, sec. 8, ch. 4, p. 9)
for sd, S in ((-1, 'L'), (1, 'R')):
    le = pl([(0.45, 5.8), (2.12, 8.4), (2.2, 8.66)]); te = pl([(0.45, 7.75), (1.1, 8.56), (1.8, 8.74), (2.2, 8.68)])
    rings = []
    for x in [0.45, 0.8, 1.1, 1.45, 1.8, 2.0, 2.12, 2.2]:
        c = max(0.03, te(x) - le(x))
        us = [(1 - math.cos(math.pi * k / 10)) / 2 for k in range(11)]
        rings.append([(sd * x, SY + naca(u, 0.05) * c, le(x) + u * c) for u in us] + [(sd * x, SY - naca(u, 0.05) * c, le(x) + u * c) for u in reversed(us)])
    piv = node(f'stab{S}', (0, SY, STAB_HINGE), body)
    V, F, FM = loft(rings)
    mesh(f'stab{S}_skin', V, F, wingm, piv, FM, sharp=50)

# ------------------------------------------------------------------------------------------------ fin + rudder
fle = pl([(0.55, 4.55), (Y(246), Z(1376)), (Y(96), Z(1528)), (Y(79), Z(1545))])
fte = pl([(Y(262), Z(1590)), (Y(80), Z(1620))])
hinge = pl([(Y(259), Z(1569)), (Y(134), Z(1590))])
def fsec(y, ua, ub, nu=12):
    le, c = fle(y), fte(y) - fle(y)
    us = [ua + (ub - ua) * (1 - math.cos(math.pi * k / nu)) / 2 for k in range(nu + 1)]
    t = 0.05
    return [(naca(u, t) * c, y, le + u * c) for u in us] + [(-naca(u, t) * c, y, le + u * c) for u in reversed(us)]
def fpiece(name, ys, fa, fb, m, parent=body):
    V, F, FM = loft([fsec(y, fa(y), fb(y)) for y in ys])
    mesh(name, V, F, m, parent, FM, sharp=50)
fu = lambda y: (hinge(y) - fle(y)) / (fte(y) - fle(y))
ya, yb, ytip = Y(259), Y(134), Y(79)
fpiece('fin_low', [0.55, ya], lambda y: 0, lambda y: 1, silver)
fpiece('fin', [ya, Y(246), 1.6, yb], lambda y: 0, fu, silver)
fpiece('fin_top', [yb, Y(96)], lambda y: 0, lambda y: 1, silver)
fpiece('fin_cap', [Y(96), ytip], lambda y: 0, lambda y: 1, red)
a, b = (0, ya, hinge(ya)), (0, yb, hinge(yb))
piv = node('rudder', (0, (ya + yb) / 2, (a[2] + b[2]) / 2), body, axis=[0, b[1] - a[1], b[2] - a[2]])
fpiece('rudder_skin', [ya + 0.01, 1.6, yb - 0.01], lambda y: fu(y) + 0.006, lambda y: 1, ctl, piv)
def finskin(sd, y, z, off=0.008):
    c = fte(y) - fle(y); u = min(1, max(0, (z - fle(y)) / c))
    return (sd * (naca(u, 0.05) * c + off), y, z)
for sd in (-1, 1):
    for i, (mm, zz) in enumerate([(blue, 6.85), (white, 7.13), (red, 7.41)]):     # fin flash, blue leading
        patch(f'flash{sd}{i}', lambda y, z, s=sd: finskin(s, y, z), 1.45, 2.4, zz, zz + 0.28, mm, nu=6, nv=4, out=lambda p, s=sd: (s, 0, 0))
plate('beacon_base', [(0, TOP(Z(1175)) - 0.02, Z(1165)), (0, TOP(Z(1175)) + 0.09, Z(1185)), (0, TOP(Z(1175)) + 0.07, Z(1215)), (0, TOP(Z(1175)) - 0.02, Z(1235))], (0.07, 0, 0), dark)

# ------------------------------------------------------------------------------------------------ two Avon jet pipes
NZ = Z(1618)
for i, y in enumerate([Y(292), Y(346)]):
    revolve([(-0.25, 0.33), (0.1, 0.305), (0.1, 0.27), (-0.2, 0.25)], (0, y, NZ - 0.06), name=f'nozzle{i}', m=[burnt, steel], fmat=[0, 1, 0], parent=body, n=28, sharp=40)
    revolve([(-0.125, 0.262), (-0.135, 0.001)], (0, y, NZ - 0.06), name=f'pipeback{i}', m=ink, parent=body, n=28, flags=('noOutline',))
V, F, FM = loft([[fus(Z1, 2 * math.pi * k / 48) for k in range(48)], [fus(Z1, 2 * math.pi * k / 48, -0.03) for k in range(48)]], False, True)
mesh('tail_cap', V, F, burnt, body, FM, fix=False)

# ------------------------------------------------------------------------------------------------ Red Top missiles
for sd, S in ((-1, 'L'), (1, 'R')):
    x, y, za, zb = sd * 0.93, -0.8, Z(832), Z(1032)
    L = zb - za
    revolve([(0, 0.001), (0.03, 0.055), (0.12, 0.095), (0.28, 0.11), (L - 0.05, 0.11), (L, 0.07), (L, 0.001)], (x, y, za), name=f'msl{S}', m=white, parent=body, n=14)
    revolve([(0.0, 0.002), (0.03, 0.057), (0.12, 0.097), (0.27, 0.112)], (x, y, za - 0.004), name=f'seeker{S}', m=dark, parent=body, n=14)
    revolve([(0.55, 0.113), (0.68, 0.113)], (x, y, za), name=f'mband{S}', m=red, parent=body, n=14)
    for k in range(4):
        t = math.pi / 4 + k * math.pi / 2; d = (math.cos(t), math.sin(t))
        P = lambda r, z: (x + d[0] * r, y + d[1] * r, z)
        for j, pts in enumerate([[P(0.1, za + 1.35), P(0.36, za + 1.85), P(0.36, za + 2.05), P(0.1, za + 2.05)],      # wings
                                 [P(0.1, zb - 0.32), P(0.22, zb - 0.1), P(0.22, zb + 0.02), P(0.1, zb - 0.02)]]):   # tail fins
            plate(f'mfin{S}{k}{j}', pts, (-d[1] * 0.016, d[0] * 0.016, 0), white if j == 0 else dark)
    plate(f'pylon{S}', [(sd * 0.55, y + 0.02, Z(865)), (sd * 0.87, y + 0.02, Z(875)), (sd * 0.87, y + 0.02, Z(995)), (sd * 0.55, y + 0.02, Z(1015))], (0, 0.07, 0), silver)

# fuselage roundels and the rescue triangle aft of the cockpit
for sd in (-1, 1):
    for rr, mm, off in ((0.40, blue, 0.012), (0.27, white, 0.017), (0.135, red, 0.022)):
        def disc(a, r, o=off, s=sd):
            z, y = Z(1440) + r * math.cos(a), -0.12 + r * math.sin(a)
            return (s * (side_x(z, y) + o), y, z)
        patch(f'fr{sd}{int(rr * 100)}', disc, 0, 2 * math.pi, 0.0, rr, mm, nu=32, nv=3)
    z0, y0 = Z(815), 0.28
    plate(f'tri{sd}', [(sd * (side_x(z, y) + 0.015), y, z) for z, y in [(z0, y0), (z0 + 0.34, y0 + 0.12), (z0 + 0.34, y0 - 0.12)]], (0.006, 0, 0), yellow, flags=PAINT)

# ---- cable ducts along both sides, spine air scoops, blade aerials, gun ports in the ventral pack, refuelling probe ----
for sd in (-1, 1):
    dz = [Z(815), Z(850), Z(1000), Z(1200), Z(1360), Z(1420)]
    lump(f'duct{sd}', [(z, sd * (side_x(z, -0.42) - 0.02), -0.42, w, h) for z, w, h in zip(dz, (0.01, 0.06, 0.075, 0.075, 0.06, 0.01), (0.02, 0.10, 0.12, 0.12, 0.10, 0.02))], silver, body, n=14, sub=6)
    for i, px in enumerate((905, 1163, 1300)):               # duct straps
        z = Z(px)
        lump(f'dstrap{sd}{i}', [(z - 0.012, sd * (side_x(z, -0.42) - 0.02), -0.42, 0.080, 0.125), (z + 0.012, sd * (side_x(z, -0.42) - 0.02), -0.42, 0.080, 0.125)], line, body, n=14, sub=1, flags=FLAT)
    z = Z(985)
    tube((sd * (VW(z) * 0.80), -1.02, z - 0.02), (sd * (VW(z) * 0.80), -1.02, z + 0.4), 0.05, name=f'gun{sd}', m=steel, parent=body)
    tube((sd * (VW(z) * 0.80), -1.02, z - 0.03), (sd * (VW(z) * 0.80), -1.02, z - 0.018), 0.034, name=f'gunbore{sd}', m=ink, parent=body, flags=FLAT)
    for i, (za, ya, w, h) in enumerate(((-4.7, -0.1, 0.42, 0.26), (-0.4, 0.2, 0.5, 0.3), (0.9, 0.24, 0.34, 0.24), (2.2, 0.26, 0.4, 0.24), (3.35, 0.3, 0.3, 0.22))):   # access panels, drawn as outlines
        q = lambda a, b: (sd * (side_x(za + a, ya + b) + 0.007), ya + b, za + a)
        t = 0.009; o = lambda p: (sd, 0, 0)
        for j, (a0, a1, b0, b1) in enumerate(((0, w, 0, t), (0, w, h - t, h), (0, t, 0, h), (w - t, w, 0, h))):
            patch(f'hatch{sd}{i}{j}', q, a0, a1, b0, b1, line, nu=4, nv=3, out=o)
    # serial number on the rear fuselage
    text_mesh('XS903', 0.26, lambda a, b, s=sd: (s * (side_x(4.86 - s * a, -0.22 + b) + 0.014), -0.22 + b, 4.86 - s * a), f'serial{sd}', ink, body, flags=PAINT)
    # red and white bars on the nose, just behind the intake lip
    for i, (a, b, m_) in enumerate(((0.16, 0.40, red), (0.40, 0.48, white), (0.48, 0.56, red))):
        patch(f'nosebar{sd}{i}', lambda z, t_: (lambda p: (sd * p[0], p[1], p[2]))(fus(z, t_, 0.008)), Z0 + a, Z0 + b, -0.9, 0.95, m_, nu=2, nv=16, out=lambda p: (sd, 0, 0))
for i, (px, h) in enumerate(((1010, 0.26), (1290, 0.2))):
    z = Z(px); t_ = TOP(z)
    plate(f'aerial{i}', [(0, t_ - 0.02, z), (0, t_ + h, z + 0.12), (0, t_ + h, z + 0.22), (0, t_ - 0.02, z + 0.26)], (0.03, 0, 0), white)
z = Z(1090); t_ = TOP(z)                                     # spine cooling scoop
lump('scoop', [(z, 0, t_ + 0.03, 0.12, 0.07), (z + 0.3, 0, t_ + 0.03, 0.12, 0.07), (z + 0.75, 0, t_ - 0.02, 0.03, 0.03)], silver, body, n=16, sub=4)
rbox('scoop_in', (0, t_ + 0.045, z - 0.004), (0.17, 0.07, 0.012), 0.005, ink, body, flags=FLAT)
# in-flight refuelling probe, fixed under the left wing
pipe('probe', [(-1.55, wy(1.55) - 0.10, 1.3), (-1.55, wy(1.55) - 0.30, 0.7), (-1.55, wy(1.55) - 0.32, -0.6), (-1.55, wy(1.55) - 0.30, -2.7)], 0.055, silver, body, n=12, sub=6)
tube((-1.55, wy(1.55) - 0.30, -2.7), (-1.55, wy(1.55) - 0.30, -2.86), 0.05, 0.02, name='probe_tip', m=red, parent=body)
# ------------------------------------------------------------------------------------------------ landing gear
def wheel(name, c, rr, rt, parent):
    revolve([(-rt, rr * 0.55), (-rt, rr * 0.83), (-rt * 0.6, rr * 0.98), (0, rr), (rt * 0.6, rr * 0.98), (rt, rr * 0.83), (rt, rr * 0.55)],
            c, axis='x', name=name + '_tyre', m=tyre, parent=parent, n=28)
    revolve([(-rt * 0.7, 0.001), (-rt * 1.06, rr * 0.18), (-rt * 0.75, rr * 0.56), (rt * 0.75, rr * 0.56), (rt * 1.06, rr * 0.18), (rt * 0.7, 0.001)],
            c, axis='x', name=name + '_hub', m=white, parent=parent, n=28)
GROUND = -2.1                                          # must match the flight model's wheel contacts
np_ = (0, Y(378), Z(812))
g = node('gearN', np_, gear)
wy_ = GROUND + 0.3
tube(np_, (0, -1.6, Z(820)), 0.085, name='n_oleo', m=white, parent=g)
tube((0, -1.55, Z(820)), (0, wy_ + 0.04, Z(838)), 0.05, name='n_fork', m=steel, parent=g)
tube((0, Y(384), Z(845)), (0, -1.62, Z(822)), 0.032, name='n_drag', m=steel, parent=g)
tube((-0.16, wy_, Z(838)), (0.16, wy_, Z(838)), 0.04, name='n_axle', m=steel, parent=g)
for k, wx in enumerate([0.14]):
    wheel('n_wheel', (wx, wy_, Z(838)), 0.3, 0.085, g)
revolve([(-0.05, 0.001), (-0.045, 0.075), (0.05, 0.05), (0.055, 0.001)], (0, -1.15, Z(816) - 0.1), name='n_lamp', m=[lamp, dark], fmat=[0, 1, 1], parent=g, n=14)
plate('n_door', [(-0.3, BOT(Z(825)), Z(785)), (-0.34, BOT(Z(825)) - 0.55, Z(790)), (-0.34, BOT(Z(825)) - 0.55, Z(820)), (-0.3, BOT(Z(825)), Z(830))], (0.025, 0, 0), silver, parent=g)
for sd, S in ((-1, 'L'), (1, 'R')):
    top = (sd * 1.85, wy(1.85) - 0.05, 2.5)
    g = node(f'gear{S}', top, gear)
    wc = (sd * 1.85, GROUND + 0.42, Z(1189))
    mid = (sd * 1.85, -1.0, 2.4)
    tube(top, mid, 0.1, name=f'm_leg{S}', m=white, parent=g)
    tube(mid, (sd * 1.74, wc[1], wc[2]), 0.062, name=f'm_oleo{S}', m=steel, parent=g)
    tube((sd * 1.66, wc[1], wc[2]), (sd * 1.86, wc[1], wc[2]), 0.045, name=f'm_axle{S}', m=steel, parent=g)
    tube((sd * 1.2, wy(1.2) - 0.06, 2.45), (sd * 1.85, -0.85, 2.42), 0.038, name=f'm_brace{S}', m=steel, parent=g)
    wheel(f'm_wheel{S}', (sd * 1.87, wc[1], wc[2]), 0.42, 0.11, g)
    plate(f'm_door{S}', [(sd * 2.05, wy(2.05) - 0.06, 2.05), (sd * 2.18, -1.15, 2.15), (sd * 2.18, -1.15, 2.75), (sd * 2.05, wy(2.05) - 0.06, 2.95)], (0.025, 0, 0), silver, parent=g)

out = os.path.join(HERE, '..', '..')
export(os.path.join(out, 'js', 'models', 'lightning.js'), os.path.join(HERE, 'lightning.blend'), 'tools/blender/lightning.py')
