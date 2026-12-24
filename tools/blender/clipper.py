"""Boeing 314 flying boat. Run:  python tools/blender/clipper.py   (needs `pip install bpy`), or inside Blender:
   blender -b -P tools/blender/clipper.py"""
import os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from kit import *
from hull import *
from parts import engine

reset()
alu = mat('alu', 0xdbe2ea, 0.55, 0.35)
bottom = mat('bottom', 0x27364d, 0.2, 0.55)
blue = mat('blue', 0x1f4f96, 0.1, 0.5)
white = mat('white', 0xf4f2ea, 0.05, 0.5)
dark = mat('dark', 0x2a2e35, 0.4, 0.6)
metal = mat('metal', 0x8b939d, 0.7, 0.4)
glass = mat('glass', 0x1d3f66, kind='glass')
frame = mat('frame', 0x8d99a8, 0.0, 0.6)
door = mat('door', 0xdbe2ea, 0.0, 0.6)
black = mat('black', 0x15181d, 0.1, 0.8)
blade = mat('blade', 0x3a3f47, 0.5, 0.45)
yellow = mat('yellow', 0xf2c32b, 0.05, 0.5)

root = node('model')
shell = node('shell', parent=root)          # hidden from the cockpit seat
body = node('body', parent=root)

# ------------------------------------------------------------------------------------------------ hull
H = Hull(
    keel=[(-14.8, 2.75), (-14.4, 1.85), (-13.6, 1.1), (-12.2, 0.5), (-10, 0.12), (-6, -0.05), (0.6, -0.05), (0.62, 0.36), (3.5, 0.6), (7, 1.45), (11, 2.75), (14.5, 4.0), (17.2, 5.0)],
    chine=[(-14.8, 2.85), (-14.4, 2.45), (-13.6, 1.95), (-12.2, 1.45), (-10, 1.05), (-6, 0.82), (0.6, 0.76), (0.62, 0.86), (3.5, 1.05), (7, 1.85), (11, 3.05), (14.5, 4.2), (17.2, 5.12)],
    chw=[(-14.8, 0.04), (-14.4, 0.42), (-13.6, 0.82), (-12.2, 1.3), (-10, 1.68), (-6, 1.84), (0.6, 1.82), (3.5, 1.6), (7, 1.2), (11, 0.75), (14.5, 0.36), (17.2, 0.06)],
    hw=[(-14.8, 0.08), (-14.4, 0.66), (-13.6, 1.12), (-12.2, 1.55), (-10, 1.84), (-6, 1.96), (0.6, 1.94), (3.5, 1.76), (7, 1.42), (11, 0.98), (14.5, 0.55), (17.2, 0.13)],
    roof=[(-14.8, 3.05), (-14.4, 3.75), (-13.6, 4.3), (-12.2, 4.8), (-10, 5.1), (-6, 5.25), (0.6, 5.25), (3.5, 5.18), (7, 5.1), (11, 5.18), (14.5, 5.4), (17.2, 5.5)],
    hump=[(-14.8, 2.5), (-12.55, 4.6), (-12.15, 5.3), (-11.7, 6.05), (-11.3, 6.46), (-10.6, 6.68), (-9, 6.76), (-6.5, 6.72), (-4, 6.5), (-2, 6.0), (0, 5.45), (1.6, 5.0), (17.2, 4.0)],
    hump_w=[(-14.8, 1.0), (-12.2, 1.38), (-11, 1.55), (-6, 1.55), (0, 1.35), (17.2, 1.0)],
)
H.build(stations(-14.8, 17.2, 0.24, extra=[0.6, 0.62]), [alu, bottom], shell)

# ---- the bridge: wrap-round windscreen of flat-framed panes, then the side windows ----
def pane(x0, x1, za, zb, name, grow=0.0):
    off = 0.03 if grow == 0 else 0.018
    def surf(u, v):
        x = x0 - grow + (x1 - x0 + 2 * grow) * u
        z = za - grow + (zb - za + 2 * grow) * v + H.sweep * (x / H.sweep_w) ** 2
        return (x, H.y_top(z, x) + off, z)
    _, o = decal(surf, lambda v: (0, 1), name, glass if grow == 0 else dark, shell, nv=10, nu=6)
    face_out(o, (0, 4.0, -10.5))
for k, (x0, x1) in enumerate([(-1.22, -0.84), (-0.76, -0.40), (-0.33, -0.04), (0.04, 0.33), (0.40, 0.76), (0.84, 1.22)]):
    pane(x0, x1, -12.12, -11.42, f'wsframe{k}', grow=0.035)
    pane(x0, x1, -12.12, -11.42, f'ws{k}')
for sd in (-1, 1):
    for k, z in enumerate([-10.95, -10.3, -9.65]):
        H.window(sd, z, 5.92 + 0.04 * k, 0.5, 0.38, 0.08, glass, shell, f'bridge{sd}{k}', frame=dark)
    for k, z in enumerate([-7.9, -6.4]):                                                   # crew rest / cargo hold
        H.window(sd, z, 5.82, 0.34, 0.34, 0.17, glass, shell, f'upper{sd}{k}', frame=frame)
    # passenger deck: the row of compartments
    for k, z in enumerate([-9.6, -8.35, -7.1, -5.85, -4.6, -3.35, -2.1, -0.85, 0.4, 1.65, 2.9, 4.15, 5.4, 6.65, 7.9]):
        y = 3.55 + max(0, z - 3) * 0.09
        H.window(sd, z, y, 0.5, 0.46, 0.14, glass, shell, f'pax{sd}{k}', frame=frame)
    for k, z in enumerate([-13.0, -11.6]):                                                 # bow portholes
        H.window(sd, z, 3.35, 0.3, 0.3, 0.15, glass, shell, f'bow{sd}{k}', frame=frame)
    # cheat line, sweeping up into the tail
    line = Curve([(-14.3, 2.9), (-12, 2.75), (-6, 2.62), (2, 2.68), (7, 3.25), (11, 4.15), (15, 4.82), (16.6, 5.1)])
    wid = Curve([(-14.3, 0.08), (-12, 0.38), (2, 0.42), (11, 0.3), (16.6, 0.05)])
    H.stripe(sd, -14.3, 16.6, lambda z: line(z) - wid(z) / 2, lambda z: line(z) + wid(z) / 2, blue, shell, f'cheat{sd}')
    H.stripe(sd, -14.2, 16.4, lambda z: line(z) - wid(z) / 2 - 0.16, lambda z: line(z) - wid(z) / 2 - 0.09, blue, shell, f'pin{sd}')
    text_mesh('DIXIE CLIPPER', 0.36, lambda a, b, s=sd: H.side(s, -11.0 - s * a, 3.95 + b, 0.03), f'name{sd}', black, shell)
    # boarding door above the sea wing
    H.window(sd, -0.22, 2.3, 0.66, 1.05, 0.16, door, shell, f'door{sd}', frame=frame)
# mooring hatch on the nose deck: a flush round hatch
for rr, mm, off in ((0.33, frame, 0.02), (0.27, alu, 0.03)):
    V = [(rr * math.cos(t), H.y_top(-13.15 + rr * math.sin(t), rr * math.cos(t)) + off, -13.15 + rr * math.sin(t)) for t in [k * math.pi / 12 for k in range(24)]]
    mesh(f'hatch{int(off * 100)}', V + [(0, H.y_top(-13.15, 0) + off, -13.15)], [(k, 24, (k + 1) % 24) for k in range(24)], mm, shell, flags=('noToon',))

# ------------------------------------------------------------------------------------------------ sea wings (sponsons)
for sd in (-1, 1):
    def ss(a):
        f = (a - 1.5) / 4.6
        return dict(x=sd * a, y=1.2 + f * 0.16, zle=-5.3 + f * 0.75, c=5.9 - f * 1.7, t=0.2 - f * 0.05)
    secs = [ss(a) for a in (1.45, 2.6, 3.8, 5.0, 5.6)]
    foil(secs + rounded_tip(secs[-1], sd, 0.75), name=f'sponson{sd}', m=[alu, bottom], parent=body, nu=18,
         band=lambda i, j: 1 if 19 <= j else 0)

# ------------------------------------------------------------------------------------------------ wing
WY, TAN3, UH = 5.3, math.tan(math.radians(3)), 0.74
def sec(x):
    a = abs(x); f = max(0, (a - 1.4) / 21.7)
    return dict(x=x, y=WY + max(0, a - 1.4) * TAN3, zle=-5.15 + 1.05 * f, c=7.8 + (3.7 - 7.8) * f, t=0.165 - 0.05 * f)
foil([sec(-1.4), sec(0), sec(1.4)], name='wing_centre', m=alu, parent=body)
for sd, S in ((-1, 'L'), (1, 'R')):
    foil([sec(sd * a) for a in (1.4, 4.4, 7.4, 10.4, 13.5)], u1=UH, name=f'wing_in{S}', m=alu, parent=body)
    outer = [sec(sd * a) for a in (13.5, 16.5, 19.5, 22.0)]
    foil(outer + rounded_tip(outer[-1], sd, 1.2), u1=UH, name=f'wing_out{S}', m=alu, parent=body)
    for nm, span, mt, tip in (('flap', (1.45, 4.4, 7.4, 10.4, 13.4), alu, False), ('aileron', (13.6, 16.5, 19.5, 22.0), blue, True)):
        sm = sec(sd * (span[0] + span[-1]) / 2)
        piv = node(f'{nm}{S}', (0, sm['y'], sm['zle'] + UH * sm['c']), body)
        secs = [sec(sd * a) for a in span]
        if tip:
            secs += rounded_tip(secs[-1], sd, 1.2)
        foil(secs, u0=UH + 0.008, u1=1, nu=5, name=f'{nm}{S}_skin', m=mt, parent=piv)
    # walkway and fuel-cap panels on top of the wing
    def wing_top(x, u, off=0.02):
        s = sec(x)
        return (x, s['y'] + naca(u, s['t']) * s['c'] + off, s['zle'] + u * s['c'])
    text_mesh('NC 18605', 1.25, lambda a, b: wing_top(sd * 17.0 + a * 1.0, (0.55 - b / sec(sd * 17)['c']) if True else 0), f'reg{S}', black, body) if sd < 0 else None

# ------------------------------------------------------------------------------------------------ four Wright Twin Cyclones
em = dict(cowl=alu, ring=blue, dark=dark, metal=metal, blade=blade, tip=yellow)
for i, x in enumerate([-12.6, -6.2, 6.2, 12.6]):
    s = sec(x)
    zf = s['zle'] - 2.35
    engine(i, x, s['y'] + 0.12, zf, 0.86, 3.4, body, 2.1, em)

# ------------------------------------------------------------------------------------------------ triple tail
TY = 5.62
def ts(x):
    a = abs(x); f = a / 6.4
    return dict(x=x, y=TY + a * 0.035, zle=13.1 + 0.55 * f ** 1.5, c=4.2 - 1.6 * f ** 1.3, t=0.11)
for sd, S in ((-1, 'L'), (1, 'R')):
    span = (0.35, 1.8, 3.4, 5.0, 6.4)
    foil([ts(sd * a) for a in span], u1=0.62, name=f'tailplane{S}', m=alu, parent=body)
    sm = ts(sd * 3.2)
    piv = node(f'elevator{S}', (0, sm['y'], sm['zle'] + 0.62 * sm['c']), body)
    foil([ts(sd * a) for a in (0.45, 1.8, 3.4, 5.0, 6.15)], u0=0.628, u1=1, nu=5, name=f'elevator{S}_skin', m=white, parent=piv)

def fin(xpos, y_lo, y_hi, zmid, chord, name, rudder):
    """oval-topped fin; heights relative to y_lo. rudder: hinge at 62 % chord."""
    hh = y_hi - y_lo
    ks = [0, 0.04, 0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.9, 0.96, 0.99]
    def fs(k):
        q = math.sqrt(max(0, 1 - (max(0, k - 0.45) / 0.555) ** 2.4)) * (1 if k > 0.12 else 0.72 + 0.28 * k / 0.12)
        c = chord * q
        return dict(x=k * hh, y=0, zle=zmid - chord * 0.5 + (chord - c) * 0.62 + k * 0.45, c=c, t=0.09)
    secs = [fs(k) for k in ks]
    if not rudder:
        foil(secs, name=name, m=alu, parent=body, vertical=(xpos, y_lo))
        return
    foil(secs, u1=0.60, name=name, m=alu, parent=body, vertical=(xpos, y_lo))
    hz = fs(0.45)['zle'] + 0.6 * fs(0.45)['c']
    piv = node(rudder, (xpos, y_lo, hz), body)
    foil(secs, u0=0.608, u1=1, nu=5, name=rudder + '_skin', m=blue, parent=piv, vertical=(xpos, y_lo))
fin(0, 5.2, 9.05, 14.9, 3.9, 'fin_c', None)
for sd, S in ((-1, 'L'), (1, 'R')):
    fin(sd * 6.48, TY - 1.05, TY + 2.7, 15.25, 2.9, f'fin{S}', f'rudder{S}')

# aerial mast and wire
tube((0, 6.7, -7.0), (0, 7.75, -6.7), 0.045, 0.02, name='mast', m=dark, parent=body)
tube((0, 7.7, -6.7), (0, 9.0, 15.3), 0.012, name='aerial', m=dark, parent=body, flags=('noOutline',))

out = os.path.join(HERE, '..', '..')
export(os.path.join(out, 'js', 'models', 'clipper.js'), os.path.join(HERE, 'clipper.blend'), 'tools/blender/clipper.py')
