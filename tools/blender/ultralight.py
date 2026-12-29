"""Strut-braced high-wing ultralight.  Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/ultralight.py

Same frame as the flight model (js/airframes.js): wheels at y -1.25, wing 10 m x 1.6 m with its leading edge at z -1.55.
`shell` (pod, windscreen, pilot) is hidden from the pilot's seat; everything in `body` can be seen from it."""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from shapes import *
from people import pilot_head

reset()
yel = mat('yellow', 0xffc93c, 0.02, 0.6); yel2 = mat('yellow2', 0xeeb02a, 0.02, 0.6); pale = mat('pale', 0xffe6a3, 0.02, 0.6); pale2 = mat('pale2', 0xf2cf7a, 0.02, 0.6)
red = mat('red', 0xe8483b, 0.02, 0.55); red2 = mat('red2', 0xc63a31, 0.02, 0.55); white = mat('white', 0xf6f3ec, 0.05, 0.5); alu = mat('alu', 0xd5dae2, 0.6, 0.35)
steel = mat('steel', 0x939ba7, 0.6, 0.4); dark = mat('dark', 0x333943, 0.3, 0.6); black = mat('black', 0x1c1f25, 0, 0.8); tyre = mat('tyre', 0x1e2024, 0, 0.9)
wood = mat('wood', 0xa8703d, 0.05, 0.5); canopy = mat('canopy', 0x9fd8ff, kind='canopy'); wire = mat('wire', 0x39404b, kind='glass'); navy = mat('navy', 0x23386e, 0, 0.6)
skin = mat('skin', 0xf0b98f, 0, 0.8); helmet = mat('helmet', 0x2f7de0, 0.1, 0.35); web = mat('web', 0x2b303a, 0, 0.8); lips = mat('lips', 0x7a4f33, 0, 0.8)
jacket = mat('jacket', 0x3f9a62, 0, 0.8); jacket2 = mat('jacket2', 0x2f7a4c, 0, 0.8); glove = mat('glove', 0x2b3039, 0, 0.8); leather = mat('leather', 0x8a5a38, 0, 0.8)

root = node('model'); shell = node('shell', parent=root); bodyn = node('body', parent=root); gear = node('gear', parent=root)
T = 2 * math.pi

# ------------------------------------------------------------------------------------------------ fabric surfaces
def fabric(name, spans, sec, u0, u1, colour, mats, parent, nu=14, stand=None, breaks=(), sag=0.12):
    """a covered surface through rib stations. Between two ribs the fabric sinks a little; a tape runs over each rib.
    sec(s) -> x, y, zle, c, t, camber.  colour(s, u, side, tape) -> material index.  stand: turn it upright (a fin)."""
    us = sorted(set([round(u0 + (u1 - u0) * (1 - math.cos(math.pi * k / nu)) / 2, 5) for k in range(nu + 1)] + [b for b in breaks if u0 < b < u1]))
    rows, tape = [], []
    for a, b in zip(spans, spans[1:]):
        w = 0.03 / abs(b - a)
        for f in (0.0, w, 0.25, 0.5, 0.75, 1 - w):
            rows.append((a + (b - a) * f, math.sin(math.pi * min(1, max(0, (f - w) / (1 - 2 * w))))))
            tape.append(f == 0.0 or f == 1 - w)
    rows.append((spans[-1], 0.0))
    rings = []
    for s, q in rows:
        k = sec(s); r = []
        for side in (0, 1):
            for u in (us if side == 0 else (list(reversed(us))[(1 if u1 == 1 else 0):(-1 if u0 == 0 else None)])):
                h = naca(u, k['t']) * (1 - sag * q * min(1, 4 * u * (1 - u) * 1.3))
                y = (h if side == 0 else -0.7 * h) + k.get('m', 0) * 4 * u * (1 - u)
                p = (k['x'], k['y'] + y * k['c'], k['zle'] + u * k['c'])
                r.append((stand[0] + p[1], stand[1] + p[0], p[2]) if stand else p)
        rings.append(r)
    nup = len(us); low = list(reversed(us))[(1 if u1 == 1 else 0):(-1 if u0 == 0 else None)]
    ring_u = [(u, 0) for u in us] + [(u, 1) for u in low]
    def bm_(i, j):
        i = min(i, len(rows) - 2); s = (rows[i][0] + rows[i + 1][0]) / 2
        a, b = ring_u[j], ring_u[(j + 1) % len(ring_u)]
        side = 0 if (a[1] == 0 and b[1] == 0) else 1
        return colour(s, (a[0] + b[0]) / 2, side, tape[i])
    V, F, FM = loft(rings, band_mat=bm_)
    return mesh(name, V, F, mats, parent, FM, sharp=45)

FM_ = [yel, yel2, pale, pale2, red, red2, white]
Y, Y2, P_, P2_, R_, R2_, W_ = range(7)
WING_Y, LE, CH, HALF = 0.85, -1.55, 1.6, 5.0
def wsec(s):
    a = abs(s); k = min(1.0, max(0.0, (a - 4.1) / 0.9))
    c = CH * (0.26 + 0.74 * math.sqrt(max(0.0, 1 - k * k)))
    return dict(x=s, y=WING_Y + 0.12, zle=LE + (CH - c) * 0.42, c=c, t=0.115 * (0.55 + 0.45 * math.sqrt(max(0, 1 - k ** 3))), m=0.045)
def wcol(s, u, side, tape):
    a = abs(s)
    if a > 4.55:
        return W_
    if u < 0.14 and side == 0 or (side == 1 and u < 0.05):
        return R2_ if tape else R_
    if 3.9 < a < 4.55 and side == 0:
        return R2_ if tape else R_
    return (P2_ if tape else P_) if side else (Y2 if tape else Y)
AIL0, AIL1, HG = 2.05, 4.15, 0.76
RIB = lambda a, b, n: [a + (b - a) * k / n for k in range(n + 1)]
for sg, S in ((-1, 'L'), (1, 'R')):
    m = lambda xs: [sg * x for x in xs]
    fabric(f'wing_in{S}', m(RIB(0, AIL0 - 0.02, 5)), wsec, 0, 1, wcol, FM_, bodyn, breaks=(0.05, 0.14))
    fabric(f'wing_mid{S}', m(RIB(AIL0 - 0.02, AIL1 + 0.02, 5)), wsec, 0, HG, wcol, FM_, bodyn, nu=12, breaks=(0.05, 0.14))
    fabric(f'wing_tip{S}', m([AIL1 + 0.02, 4.55, 4.75, 4.88, 4.96, 5.0]), wsec, 0, 1, lambda s, u, side, tape: wcol(s, u, side, tape and abs(s) < 4.5), FM_, bodyn, breaks=(0.05, 0.14), sag=0.0)
    q = wsec(3.0); hy = q['y'] + 0.045 * 4 * HG * (1 - HG) * q['c']; hz = q['zle'] + HG * q['c']
    piv = node(f'aileron{S}', (0, hy, hz), bodyn)
    fabric(f'aileron{S}_f', m(RIB(AIL0, AIL1 - 0.0, 5)), wsec, HG + 0.012, 1, lambda s, u, side, tape: W_ if tape else R_, FM_, piv, nu=5)
    for x in (2.4, 3.8):                                      # aileron horns
        slab(f'horn{S}{x}', [(sg * x, hy - 0.02, hz + 0.02), (sg * x, hy - 0.17, hz - 0.02), (sg * x, hy - 0.02, hz + 0.12)], (0.015, 0, 0), alu, piv, flags=FLAT)
def under(x, z, off=0.008):
    q = wsec(x); u = min(1, max(0, (z - q['zle']) / q['c']))
    return (x, q['y'] + (-0.7 * naca(u, q['t']) + 0.045 * 4 * u * (1 - u)) * q['c'] - off, z)
text_mesh('VP-BUL', 0.62, lambda a, b: under(2.75 - a, -0.95 + 0.62 - b), 'reg', navy, bodyn, flags=FLAT)

# ------------------------------------------------------------------------------------------------ pod
P = Skin([(-2.02, 0.30, 0.17, -0.45, 2.3), (-1.75, 0.38, 0.20, -0.66, 2.3), (-1.40, 0.455, 0.18, -0.84, 2.3), (-1.05, 0.49, 0.08, -0.93, 2.3), (-0.65, 0.49, 0.04, -0.94, 2.3), (-0.25, 0.45, 0.10, -0.87, 2.2),
          (0.10, 0.36, 0.17, -0.70, 2.1), (0.50, 0.23, 0.18, -0.42, 2.0), (0.85, 0.13, 0.17, -0.12, 2.0), (1.05, 0.085, 0.16, 0.0, 2.0)])
P.build('pod', [white, red], shell, n=36, step=0.10, band=lambda z, a: 1 if a > math.pi * 1.18 and a < math.pi * 1.82 else 0)
for sd in (1, -1):
    mid = Curve([(-2.0, -0.06), (-1.2, -0.14), (-0.3, -0.12), (0.5, -0.02), (1.0, 0.07)]); w = Curve([(-2.0, 0.16), (-1.0, 0.13), (1.0, 0.03)])
    P.stripe(f'cheat{sd}', -2.0, 1.0, lambda z: mid(z) - w(z) / 2, lambda z: mid(z) + w(z) / 2, yel, shell, sd=sd, off=0.012)
    P.stripe(f'pin{sd}', -2.0, 0.9, lambda z: mid(z) - w(z) / 2 - 0.045, lambda z: mid(z) - w(z) / 2 - 0.02, navy, shell, sd=sd, off=0.012)
P.joint('jt1', -1.62, wire, shell, a0=-0.3, a1=math.pi + 0.3); P.joint('jt2', 0.02, wire, shell, a0=-0.3, a1=math.pi + 0.3)
# cockpit opening: dark inside, padded rim, seat back
P.paint('open', -1.18, -0.22, math.pi / 2 - 0.92, math.pi / 2 + 0.92, black, shell, off=0.006, nu=14, nv=12)
rim = []
for k in range(40):
    t = T * k / 40; z = -0.70 + 0.50 * math.cos(t); a = math.pi / 2 + 0.95 * math.sin(t)
    rim.append(P.pt(z, a, 0.015))
pipe('rim', rim, 0.024, leather, shell, n=6, closed=False, sub=1, caps=False)
rbox('seatback', (0, 0.12, -0.34), (0.42, 0.42, 0.09), 0.04, leather, shell, rot=(0.18, 0, 0))
# windscreen: a raked bubble, framed, open behind
G = Skin([(-1.72, 0.30, 0.20, 0.10, 2.2), (-1.55, 0.41, 0.33, -0.10, 2.2), (-1.35, 0.46, 0.46, -0.24, 2.2), (-1.12, 0.48, 0.56, -0.34, 2.2)])
sheet('screen', lambda z, a: G.pt(z, a), -1.72, -1.12, 0.05, math.pi - 0.05, canopy, shell, nu=12, nv=22, flags=PAINT, out=G._out(1))
pipe('hoop', [G.pt(-1.12, 0.05 + (math.pi - 0.10) * k / 20) for k in range(21)], 0.017, red, shell, n=7, sub=1)
pipe('mullion', [G.pt(z, math.pi / 2, 0.004) for z in (-1.71, -1.55, -1.35, -1.12)], 0.011, red, shell, n=6, sub=3, flags=FLAT)
for sd in (1, -1):
    pipe(f'edge{sd}', [G.pt(z, 0.05, 0.004, sd) for z in (-1.71, -1.55, -1.35, -1.12)], 0.013, red, shell, n=6, sub=3, flags=FLAT)

# ---- pilot: scarf, helmet, both hands busy
D = (0, -0.50, -0.70)                                          # head position relative to the paraglider's pilot
body('torso', [(-0.35, 0, -0.58, 0.18, 0.13), (-0.1, 0, -0.58, 0.20, 0.13), (0.06, 0, -0.58, 0.205, 0.12), (0.15, 0, -0.59, 0.12, 0.085), (0.21, 0, -0.60, 0.07, 0.065)], jacket, shell, axis='y', n=20, sub=3)
body('scarf', [(0.15, 0, -0.60, 0.085, 0.08), (0.20, 0, -0.605, 0.088, 0.083), (0.25, 0, -0.61, 0.065, 0.062)], red, shell, axis='y', n=16, sub=2)
pipe('scarf_tail', [(0.05, 0.19, -0.53), (0.09, 0.22, -0.42), (0.07, 0.17, -0.30), (0.12, 0.21, -0.18), (0.10, 0.18, -0.08)], 0.024, red, shell, n=6, sub=4)
H = node('head', (0, 0.26, -0.62), shell)
pilot_head(H, dict(skin=skin, helmet=helmet, trim=yel, web=web, black=black, lips=lips), at=D)
for sx in (-1, 1):
    pipe(f'uarm{sx}', [(sx * 0.19, 0.07, -0.58, 0.066), (sx * 0.27, -0.07, -0.64, 0.060), (sx * 0.28, -0.18, -0.72, 0.052)], None, jacket, shell, n=12, sub=4)
    pipe(f'farm{sx}', [(sx * 0.28, -0.18, -0.71, 0.053), (sx * 0.20, -0.12, -0.86, 0.046), (sx * (0.02 if sx > 0 else 0.30), -0.03 if sx > 0 else -0.05, -0.98, 0.038)], None, jacket, shell, n=12, sub=4)
    ball(f'hand{sx}', (sx * (0.01 if sx > 0 else 0.30), -0.02 if sx > 0 else -0.04, -1.01), (0.045, 0.05, 0.045), glove, shell, n=12)
    slab(f'belt{sx}', [(sx * 0.12, 0.14, -0.655), (sx * 0.08, 0.14, -0.665), (sx * 0.05, -0.2, -0.715), (sx * 0.09, -0.2, -0.712)], (0, 0, 0.012), web, shell, flags=FLAT)
tube((0, -0.5, -1.03), (0, 0.04, -1.01), 0.016, name='stick', m=dark, parent=shell, n=8)

# ------------------------------------------------------------------------------------------------ engine: cowl, finned cylinders, exhaust
C = Skin([(-2.66, 0.125, 0.02, -0.26, 2.0), (-2.62, 0.20, 0.09, -0.33, 2.1), (-2.50, 0.265, 0.145, -0.395, 2.3), (-2.28, 0.315, 0.185, -0.44, 2.4), (-1.98, 0.325, 0.195, -0.455, 2.4)])
C.build('cowl', red, bodyn, n=30, step=0.06)
C.joint('cj', -2.30, wire, bodyn, w=0.01)
for sd in (1, -1):
    C.paint(f'cheek{sd}', -2.655, -2.56, -0.55, 0.45, black, bodyn, sd=sd, off=0.006, nu=3, nv=8)        # cooling inlets either side of the spinner
    prof = [(0.0, 0.07)]
    for k in range(5):
        x = 0.01 + k * 0.024
        prof += [(x, 0.066), (x + 0.001, 0.098), (x + 0.010, 0.098), (x + 0.011, 0.066)]
    prof += [(0.128, 0.085), (0.150, 0.080), (0.158, 0.001)]
    revolve([(sd * a, r) for a, r in prof], (sd * 0.27, -0.06, -2.28), axis='x', name=f'cyl{sd}', m=[alu, dark], fmat=[0] * (len(prof) - 4) + [1] * 3, parent=bodyn, n=16, sharp=30)
    pipe(f'lead{sd}', [(sd * 0.42, -0.06, -2.28), (sd * 0.47, -0.05, -2.26), (sd * 0.44, 0.02, -2.18), (sd * 0.30, 0.06, -2.10)], 0.010, yel, bodyn, n=6, sub=4, flags=FLAT)
    pipe(f'header{sd}', [(sd * 0.33, -0.14, -2.26), (sd * 0.34, -0.26, -2.24), (sd * 0.24 + 0.02, -0.42, -2.18), (0.14, -0.50, -2.10)], 0.026, steel, bodyn, n=9, sub=4)
body('muffler', [(-2.24, 0.10, -0.50, 0.02, 0.02), (-2.20, 0.10, -0.50, 0.07, 0.065), (-1.92, 0.13, -0.51, 0.07, 0.065), (-1.88, 0.13, -0.51, 0.03, 0.03)], steel, bodyn, n=16, sub=2)
pipe('tail', [(0.14, -0.50, -2.0), (0.24, -0.46, -1.98), (0.29, -0.43, -1.93)], 0.026, dark, bodyn, n=9, sub=4)
prop = node('prop', (0, -0.12, -2.68), bodyn)
revolve([(0.03, 0.001), (0.03, 0.095), (-0.05, 0.095), (-0.13, 0.078), (-0.20, 0.045), (-0.235, 0.001)], (0, -0.12, -2.68), name='spinner', m=yel, parent=prop, n=20, sharp=60)
for b in (0, 1):
    sg = 1 if b == 0 else -1; rings = []
    for s, cw in zip([0.05, 0.12, 0.22, 0.36, 0.50, 0.62, 0.70, 0.705, 0.76, 0.795, 0.81], [0.07, 0.09, 0.125, 0.135, 0.122, 0.105, 0.09, 0.09, 0.075, 0.05, 0.015]):
        tw = math.radians(56 - 48 * s); th = 0.045 * (1 - s / 0.9) + 0.007; rr = []
        for u, h in [(-0.5, 0), (-0.3, 0.8), (0, 1), (0.3, 0.6), (0.5, 0), (0.3, -0.25), (0, -0.4), (-0.3, -0.35)]:
            a_, t_ = u * cw, h * th * 0.6
            lx, lz = a_ * math.cos(tw) - t_ * math.sin(tw), a_ * math.sin(tw) + t_ * math.cos(tw)
            rr.append((sg * lx, -0.12 + sg * s, -2.70 - lz))
        rings.append(rr)
    V, F, FM = loft(rings, band_mat=lambda i, j: 1 if i >= 7 else 0)
    mesh(f'blade{b}', V, F, [wood, white], prop, FM, sharp=50)

# ------------------------------------------------------------------------------------------------ struts, boom, wires
def strut(name, a, b, r, m=alu, cuffs=True):
    tube(a, b, r, name=name, m=m, parent=bodyn, n=10)
    if cuffs:
        A, B_ = np.array(a, float), np.array(b, float)
        for i, (p, q) in enumerate(((0.0, 0.05), (0.95, 1.0))):
            tube(tuple(A + (B_ - A) * p), tuple(A + (B_ - A) * q), r * 1.45, name=f'{name}c{i}', m=red, parent=bodyn, n=10)
for s in (-1, 1):
    strut(f'cab_f{s}', (s * 0.40, 0.02, -1.55), (s * 0.50, WING_Y + 0.02, LE + 0.12), 0.024)
    strut(f'cab_r{s}', (s * 0.40, 0.02, -0.22), (s * 0.50, WING_Y + 0.02, LE + 1.15), 0.024)
    strut(f'lift_f{s}', (s * 0.45, -0.55, -1.0), (s * 2.7, WING_Y + 0.02, LE + 0.25), 0.033)
    strut(f'lift_r{s}', (s * 0.45, -0.55, -0.85), (s * 2.7, WING_Y + 0.03, LE + 1.2), 0.033)
    strut(f'jury{s}', (s * 1.62, 0.18, LE + 0.38), (s * 1.62, WING_Y + 0.04, LE + 0.34), 0.012, cuffs=False)
    strut(f'jury2{s}', (s * 1.62, 0.18, LE + 0.38), (s * 1.62, 0.18, LE + 1.02), 0.012, cuffs=False)
    tube((s * 0.02, 1.58, 4.42), (s * 1.25, 0.57, 4.28), 0.007, name=f'wt{s}', m=wire, parent=bodyn, n=4, flags=FLAT)
    tube((s * 0.03, 0.40, 4.1), (s * 1.0, 0.54, 4.3), 0.014, name=f'st{s}', m=alu, parent=bodyn, n=8)
A, B_ = np.array((0, 0.05, 0.25)), np.array((0, 0.55, 4.6))
tube(tuple(A), tuple(B_), 0.085, 0.055, name='boom', m=yel, parent=bodyn, n=16)
for i, t in enumerate((0.12, 0.17, 0.80)):
    p, q = A + (B_ - A) * t, A + (B_ - A) * (t + 0.022)
    tube(tuple(p), tuple(q), 0.0885 - 0.03 * t, name=f'ring{i}', m=red, parent=bodyn, n=16, flags=FLAT)
tube((0, WING_Y + 0.06, LE + CH), (0, 1.55, 4.38), 0.009, name='wire_t', m=wire, parent=bodyn, n=4, flags=FLAT)

# ------------------------------------------------------------------------------------------------ tail
def tcol(s, u, side, tape): return (P2_ if tape else P_) if side else (Y2 if tape else Y)
def ssec(s):
    k = max(0.0, (abs(s) - 0.85) / 0.55); c = 0.62 * (0.42 + 0.58 * math.sqrt(max(0.0, 1 - k * k)))
    return dict(x=s, y=0.56, zle=4.625 - c, c=c, t=0.09)
fabric('stab', [-1.4, -1.34, -1.22, -0.85, -0.43, 0, 0.43, 0.85, 1.22, 1.34, 1.4], ssec, 0, 1, lambda s, u, side, tape: tcol(s, u, side, tape and abs(s) < 1.0), FM_, bodyn, nu=8)
elev = node('elevator', (0, 0.56, 4.64), bodyn)
def esec(s): return dict(x=s, y=0.56, zle=4.642, c=0.42 * (0.45 + 0.55 * math.sqrt(max(0, 1 - (abs(s) / 1.36) ** 5))), t=0.10)
fabric('elev_f', [-1.36, -1.30, -1.15, -0.8, -0.4, 0, 0.4, 0.8, 1.15, 1.30, 1.36], esec, 0, 1, lambda s, u, side, tape: W_ if (tape and abs(s) < 1.2) else R_, FM_, elev, nu=6)
FH = 1.08
def fsec(s):
    k = s / FH; lead = 3.88 + 0.36 * k + 0.32 * max(0, (k - 0.72) / 0.28) ** 2
    return dict(x=s, y=0, zle=lead, c=4.70 - lead, t=0.075)
fabric('fin', [0, 0.27, 0.54, 0.78, 0.92, 1.02, FH], fsec, 0, 1, lambda s, u, side, tape: Y2 if tape and s < 0.85 else Y, FM_, bodyn, nu=8, stand=(0, 0.56))
rud = node('rudder', (0, 0.56, 4.715), bodyn)
def rsec(s): return dict(x=s, y=0, zle=4.717, c=0.46 * (0.5 + 0.5 * math.sqrt(max(0, 1 - (abs(s - 0.42) / 0.70) ** 4))), t=0.10)
fabric('rud_f', [-0.06, 0.03, 0.27, 0.54, 0.78, 0.95, FH], rsec, 0, 1, lambda s, u, side, tape: W_ if 0.54 < s < 0.78 else (R2_ if tape and 0 < s < 0.9 else R_), FM_, rud, nu=6, stand=(0, 0.56))

# ------------------------------------------------------------------------------------------------ gear
def wheel(name, c, rr, rt):
    revolve([(-rt * 0.6, rr * 0.5), (-rt, rr * 0.66), (-rt * 0.95, rr * 0.85), (-rt * 0.5, rr * 0.98), (0, rr), (rt * 0.5, rr * 0.98), (rt * 0.95, rr * 0.85), (rt, rr * 0.66), (rt * 0.6, rr * 0.5)], c, axis='x', name=name + 't', m=tyre, parent=gear, n=26)
    revolve([(-rt * 0.7, 0.001), (-rt * 1.1, rr * 0.15), (-rt * 0.55, rr * 0.3), (-rt * 0.75, rr * 0.55), (rt * 0.75, rr * 0.55), (rt * 0.55, rr * 0.3), (rt * 1.1, rr * 0.15), (rt * 0.7, 0.001)], c, axis='x', name=name + 'h', m=yel, parent=gear, n=18)
def gt(name, a, b, r, m=alu): tube(a, b, r, name=name, m=m, parent=gear, n=10)
cy = -1.25 + 0.18
wheel('nose', (0, cy, -1.95), 0.18, 0.06)
gt('n_leg', (0, -0.42, -2.06), (0, -0.84, -2.0), 0.034)
for d in (-1, 1):
    pipe(f'n_fork{d}', [(0, -0.82, -2.0), (d * 0.085, -0.88, -1.99), (d * 0.088, cy, -1.95)], 0.018, alu, gear, n=8, sub=4)
body('fender', [(-2.12, 0, -0.97, 0.01, 0.01), (-2.05, 0, -0.885, 0.075, 0.018), (-1.93, 0, -0.855, 0.08, 0.018), (-1.80, 0, -0.90, 0.07, 0.016), (-1.74, 0, -0.96, 0.02, 0.01)], red, gear, n=12, sub=4)
cy = -1.25 + 0.22
for s in (-1, 1):
    wheel(f'main{s}', (s * 0.9, cy, -0.55), 0.22, 0.072)
    pipe(f'm_leg{s}', [(s * 0.28, -0.78, -0.72), (s * 0.55, -0.88, -0.65), (s * 0.90, cy, -0.55)], 0.036, alu, gear, n=10, sub=5)
    gt(f'm_brace{s}', (s * 0.30, -0.72, -0.20), (s * 0.82, cy + 0.02, -0.53), 0.020)
    gt(f'm_shock{s}', (s * 0.42, -0.45, -0.62), (s * 0.74, -0.95, -0.60), 0.018, steel); gt(f'm_spring{s}', (s * 0.49, -0.56, -0.615), (s * 0.67, -0.84, -0.603), 0.036, yel)
    tube((s * 0.80, cy, -0.55), (s * 0.99, cy, -0.55), 0.022, name=f'm_ax{s}', m=steel, parent=gear, n=8)

export(out_path('js', 'models', 'ultralight.js'), os.path.join(HERE, 'ultralight.blend'), 'tools/blender/ultralight.py')
