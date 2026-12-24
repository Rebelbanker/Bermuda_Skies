"""Grumman G-21 Goose amphibian. Run:  python tools/blender/goose.py  (or blender -b -P tools/blender/goose.py)"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from kit import *
from hull import *
from parts import engine

reset()
cream = mat('cream', 0xf3ecd9, 0.05, 0.5)
teal = mat('teal', 0x1d7f93, 0.1, 0.5)
red = mat('red', 0xdc4a36, 0.05, 0.5)
silver = mat('silver', 0xd9dfe6, 0.55, 0.35)
orange = mat('orange', 0xf0922d, 0.05, 0.5)
dark = mat('dark', 0x2a2e35, 0.4, 0.6)
metal = mat('metal', 0x8b939d, 0.7, 0.4)
glass = mat('glass', 0x1d3f66, kind='glass')
frame = mat('frame', 0x8d99a8, 0.0, 0.6)
black = mat('black', 0x15181d, 0.0, 0.8)
tyre = mat('tyre', 0x1b1d20, 0.0, 0.9)
blade = mat('blade', 0x3a3f47, 0.5, 0.45)
yellow = mat('yellow', 0xf2c32b, 0.05, 0.5)

root = node('model')
shell = node('shell', parent=root)
body = node('body', parent=root)
gear = node('gear', parent=root)

# ------------------------------------------------------------------------------------------------ hull
H = Hull(
    keel=[(-6.35, 0.98), (-6.1, 0.66), (-5.6, 0.4), (-4.7, 0.14), (-3.4, 0.0), (-1.2, -0.05), (-0.42, -0.05), (-0.4, 0.2), (1.0, 0.36), (2.6, 0.78), (4.2, 1.4), (5.55, 1.98)],
    chine=[(-6.35, 1.02), (-6.1, 0.9), (-5.6, 0.76), (-4.7, 0.56), (-3.4, 0.42), (-1.2, 0.38), (-0.42, 0.38), (-0.4, 0.5), (1.0, 0.68), (2.6, 1.08), (4.2, 1.62), (5.55, 2.05)],
    chw=[(-6.35, 0.02), (-6.1, 0.24), (-5.6, 0.47), (-4.7, 0.72), (-3.4, 0.83), (-1.2, 0.85), (1.0, 0.76), (2.6, 0.54), (4.2, 0.28), (5.55, 0.03)],
    hw=[(-6.35, 0.05), (-6.1, 0.32), (-5.6, 0.57), (-4.7, 0.81), (-3.4, 0.92), (-1.2, 0.93), (1.0, 0.83), (2.6, 0.6), (4.2, 0.34), (5.55, 0.08)],
    roof=[(-6.35, 1.14), (-6.1, 1.42), (-5.6, 1.7), (-4.7, 2.0), (-3.4, 2.2), (-1.2, 2.3), (1.0, 2.27), (2.6, 2.2), (4.2, 2.18), (5.55, 2.3)],
    hump=[(-6.35, 1.0), (-5.35, 1.82), (-5.05, 2.15), (-4.65, 2.56), (-4.3, 2.68), (-3.4, 2.7), (-2.0, 2.66), (-0.6, 2.45), (0.4, 2.2), (5.55, 1.5)],
    hump_w=[(-6.35, 0.5), (-5.1, 0.66), (-4.4, 0.76), (-2, 0.76), (0.4, 0.6), (5.55, 0.4)],
    sweep=0.22, sweep_w=0.72, e=2.4,
)
# teal planing bottom and sides below the cheat line, cream above
H.build(stations(-6.35, 5.55, 0.11, extra=[-0.42, -0.4]), [cream, teal], shell)
for sd in (-1, 1):
    top = Curve([(-6.2, 1.22), (-5, 1.24), (-2, 1.2), (1, 1.28), (3, 1.62), (5.4, 2.14)])
    lo = lambda z: max(H.chine(z) - 0.01, H.keel(z))
    H.stripe(sd, -6.22, 5.45, lo, lambda z: max(lo(z) + 0.01, top(z) - 0.17), teal, shell, f'lower{sd}', off=0.012)
    H.stripe(sd, -6.2, 5.45, lambda z: max(lo(z), top(z) - 0.17), lambda z: max(lo(z) + 0.02, top(z)), red, shell, f'cheat{sd}', off=0.022)
    H.stripe(sd, -6.0, 5.3, lambda z: top(z) + 0.05, lambda z: top(z) + 0.09, red, shell, f'pin{sd}', off=0.018)
# wrap-round stepped windscreen
def pane(x0, x1, za, zb, name, grow=0.0):
    off = 0.032 if grow == 0 else 0.018
    def surf(u, v):
        x = x0 - grow + (x1 - x0 + 2 * grow) * u
        z = za - grow + (zb - za + 2 * grow) * v + H.sweep * (x / H.sweep_w) ** 2
        return (x, H.y_top(z, x) + off, z)
    _, o = decal(surf, lambda v: (0, 1), name, glass if grow == 0 else dark, shell, nv=10, nu=6)
    face_out(o, (0, 1.4, -4.4))
for k, (x0, x1) in enumerate([(-0.56, -0.31), (-0.27, -0.02), (0.02, 0.27), (0.31, 0.56)]):
    pane(x0, x1, -5.12, -4.62, f'wsframe{k}', grow=0.022)
    pane(x0, x1, -5.12, -4.62, f'ws{k}')
for sd in (-1, 1):
    for k, z in enumerate([-4.36, -3.86, -3.36]):                       # flight-deck side windows
        H.window(sd, z, 2.27, 0.4, 0.3, 0.07, glass, shell, f'side{sd}{k}', frame=dark)
    for k, z in enumerate([-2.3, -1.4, -0.5, 0.55, 1.45]):              # cabin windows
        H.window(sd, z, 1.68, 0.4, 0.34, 0.12, glass, shell, f'cab{sd}{k}', frame=frame)
    H.window(sd, -5.3, 1.45, 0.2, 0.2, 0.1, glass, shell, f'bowport{sd}', frame=frame)
    H.window(sd, 2.35, 1.5, 0.52, 0.66, 0.14, cream, shell, f'door{sd}', frame=frame)
    H.window(sd, -2.05, 0.84, 0.95, 0.74, 0.34, black, shell, f'well{sd}')          # main-wheel well
    text_mesh('VP-BGS', 0.3, lambda a, b, s=sd: H.side(s, 3.6 - s * a, 1.74 + b, 0.03), f'reg{sd}', black, shell)
# bow mooring hatch
V = [(0.2 * math.cos(t), H.y_top(-5.75 + 0.2 * math.sin(t), 0.2 * math.cos(t)) + 0.022, -5.75 + 0.2 * math.sin(t)) for t in [k * math.pi / 10 for k in range(20)]]
mesh('hatch', V + [(0, H.y_top(-5.75, 0) + 0.022, -5.75)], [(k, 20, (k + 1) % 20) for k in range(20)], frame, shell, flags=('noToon',))

# ------------------------------------------------------------------------------------------------ wing
WY, TAN3, UH = 2.62, math.tan(math.radians(3)), 0.72
def sec(x):
    a = abs(x); f = max(0, (a - 0.9) / 6.55)
    return dict(x=x, y=WY + max(0, a - 0.9) * TAN3, zle=-3.0 + 0.3 * f, c=2.95 + (1.75 - 2.95) * f, t=0.14 - 0.03 * f)
foil([sec(-0.9), sec(0), sec(0.9)], name='wing_centre', m=silver, parent=body)
for sd, S in ((-1, 'L'), (1, 'R')):
    foil([sec(sd * a) for a in (0.9, 2.0, 3.1, 4.18)], u1=UH, name=f'wing_in{S}', m=silver, parent=body)
    outer = [sec(sd * a) for a in (4.18, 5.3, 6.4, 7.05)]
    foil(outer + rounded_tip(outer[-1], sd, 0.5), u1=UH, name=f'wing_out{S}', m=orange, parent=body)
    for nm, span, mt, tip in (('flap', (0.93, 2.0, 3.1, 4.14), cream, False), ('aileron', (4.22, 5.3, 6.4, 7.05), orange, True)):
        sm = sec(sd * (span[0] + span[-1]) / 2)
        piv = node(f'{nm}{S}', (0, sm['y'], sm['zle'] + UH * sm['c']), body)
        secs = [sec(sd * a) for a in span]
        if tip:
            secs += rounded_tip(secs[-1], sd, 0.5)
        foil(secs, u0=UH + 0.008, u1=1, nu=5, name=f'{nm}{S}_skin', m=mt, parent=piv)

em = dict(cowl=silver, ring=red, dark=dark, metal=metal, blade=blade, tip=yellow)
for i, x in enumerate([-2.55, 2.55]):
    s = sec(x)
    engine(i, x, s['y'] + 0.02, s['zle'] - 1.3, 0.57, 2.1, body, 1.32, em)

# ------------------------------------------------------------------------------------------------ wing-tip floats
def under(x, u):
    s = sec(x)
    return s['y'] - 0.8 * naca(u, s['t']) * s['c'] + 0.02
for sd, S in ((-1, 'L'), (1, 'R')):
    cx = sd * 6.05
    hwid = Curve([(-3.75, 0.02), (-3.45, 0.19), (-2.8, 0.3), (-2.0, 0.27), (-1.2, 0.12), (-0.85, 0.02)])
    kl = Curve([(-3.75, 1.24), (-3.4, 0.96), (-2.7, 0.82), (-2.0, 0.86), (-1.2, 1.06), (-0.85, 1.22)])
    dk = Curve([(-3.75, 1.3), (-3.4, 1.42), (-2.7, 1.48), (-2.0, 1.45), (-1.2, 1.36), (-0.85, 1.28)])
    rings = []
    for z in stations(-3.75, -0.85, 0.16):
        w, k, d = hwid(z), kl(z), dk(z)
        ch = k + (d - k) * 0.28
        half = [(0, k), (w * 0.55, k + (ch - k) * 0.5), (w, ch), (w, ch + (d - ch) * 0.45), (w * 0.82, ch + (d - ch) * 0.82), (w * 0.45, d), (0, d + 0.01)]
        rings.append([(cx + x, y, z) for x, y in half] + [(cx - x, y, z) for x, y in reversed(half[1:-1])])
    V, F, FM = loft(rings, band_mat=lambda i, j: 0)
    mesh(f'float{S}', V, F, orange, body, FM, sharp=40)
    for k, (zf, zw, u) in enumerate([(-2.9, -2.65, 0.12), (-1.85, -1.55, 0.55)]):
        tube((cx, 1.42, zf), (sd * 5.6, under(5.6, u), zw), 0.05, name=f'strut{S}{k}', m=silver, parent=body)
    tube((cx, 1.42, -2.9), (sd * 5.6, under(5.6, 0.55), -1.55), 0.028, name=f'brace{S}', m=silver, parent=body)
    tube((cx, 1.45, -2.3), (sd * 4.6, under(4.6, 0.3), -2.15), 0.028, name=f'wire{S}', m=silver, parent=body)

# ------------------------------------------------------------------------------------------------ tail
TY = 3.0
def ts(x):
    a = abs(x)
    return dict(x=x, y=TY, zle=4.15 + 0.14 * a, c=1.45 - 0.17 * a, t=0.1)
for sd, S in ((-1, 'L'), (1, 'R')):
    fixed = [ts(sd * a) for a in (0.05, 1.0, 2.0, 2.7)]
    foil(fixed + rounded_tip(fixed[-1], sd, 0.36), u1=0.62, name=f'tailplane{S}', m=silver, parent=body)
    sm = ts(1.6)
    piv = node(f'elevator{S}', (0, TY, sm['zle'] + 0.62 * sm['c']), body)
    el = [ts(sd * a) for a in (0.12, 1.0, 2.0, 2.7)]
    foil(el + rounded_tip(el[-1], sd, 0.36), u0=0.628, u1=1, nu=5, name=f'elevator{S}_skin', m=orange, parent=piv)
    tube((sd * 0.22, 2.1, 4.75), (sd * 1.55, TY - 0.04, 4.85), 0.035, name=f'tailstrut{S}', m=silver, parent=body)

def fs(h):                                                  # fin section at height h above y = 2.0
    k = h / 2.55
    q = math.sqrt(max(0.02, 1 - (max(0, k - 0.6) / 0.41) ** 2))
    c = (2.25 - 1.05 * k) * q
    return dict(x=h, y=0, zle=3.65 + 1.2 * k + (2.25 - 1.05 * k) * (1 - q) * 0.55, c=c, t=0.09)
secs = [fs(h) for h in (0, 0.4, 0.9, 1.4, 1.75, 2.05, 2.3, 2.46, 2.54)]
foil(secs, u1=0.60, name='fin', m=silver, parent=body, vertical=(0, 2.0))
hz = 4.2 + 0.6 * 1.75 + 0.15
piv = node('rudder', (0, 2.0, hz), body)
foil(secs, u0=0.608, u1=1, nu=5, name='rudder_skin', m=red, parent=piv, vertical=(0, 2.0))
tube((0, 2.68, -2.6), (0, 3.45, -2.4), 0.028, 0.012, name='mast', m=dark, parent=body)
tube((0, 3.42, -2.4), (0, 4.5, 5.6), 0.008, name='aerial', m=dark, parent=body, flags=('noOutline',))

# ------------------------------------------------------------------------------------------------ landing gear
def wheel(name, c, rt, rr, parent):
    revolve([(-rt, rr * 0.55), (-rt, rr * 0.82), (-rt * 0.65, rr * 0.97), (0, rr), (rt * 0.65, rr * 0.97), (rt, rr * 0.82), (rt, rr * 0.55)],
            c, axis='x', name=name + '_tyre', m=tyre, parent=parent, n=24)
    revolve([(-rt * 0.75, 0.001), (-rt * 1.05, rr * 0.2), (-rt * 0.8, rr * 0.56), (rt * 0.8, rr * 0.56), (rt * 1.05, rr * 0.2), (rt * 0.75, 0.001)],
            c, axis='x', name=name + '_hub', m=cream, parent=parent, n=24)
for sd, S in ((-1, 'L'), (1, 'R')):
    g = node(f'gear{S}', (sd * 0.86, 0.85, -1.85), gear)
    P = lambda dx, dy, dz: (sd * (0.86 + dx), 0.85 + dy, -1.85 + dz)
    tube(P(0, 0, 0), P(0.92, -1.3, -0.1), 0.085, 0.065, name=f'leg{S}', m=silver, parent=g)
    tube(P(-0.02, 0.3, 0.3), P(0.82, -1.15, 0.0), 0.04, name=f'drag{S}', m=silver, parent=g)
    tube(P(-0.02, -0.25, -0.2), P(0.85, -1.25, -0.12), 0.035, name=f'link{S}', m=metal, parent=g)
    wheel(f'wheel{S}', P(1.06, -1.3, -0.1), 0.14, 0.45, g)
t = node('tailwheel', (0, 1.2, 3.6), gear)
tube((0, 1.2, 3.6), (0, 0.02, 3.72), 0.055, name='tailleg', m=silver, parent=t)
wheel('tailwhl', (0, -0.1, 3.72), 0.07, 0.19, t)

out = os.path.join(HERE, '..', '..')
export(os.path.join(out, 'js', 'models', 'goose.js'), os.path.join(HERE, 'goose.blend'), 'tools/blender/goose.py')
