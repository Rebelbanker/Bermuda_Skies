"""St Peter's Church, King's Square (the Town Hall, the waterfront) and Ordnance Island in St George's, Fort Hamilton, and the
Aquarium at Flatts. Plans follow the OpenStreetMap footprints, looks are read off photographs. Not from a source: the fort's
guns' mounts, everything behind the Aquarium's front. The Deliverance replica on Ordnance Island was demolished, so it is not here.
Coordinates in the tables are the game's world metres (x east, z south); each site subtracts its own origin.

    blender -b -P tools/blender/town.py"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from arch import Site, Wall, walls, frame, sides, offset, ccw, area

kit.reset()
for n, c in dict(white=0xffffff, offwhite=0xe2e2e0, stone=0xb7b1a2, stonedk=0x8d887b, brick=0xb4694c, brickdk=0x96533b, tan=0xc48f78, green=0x2f6b52, wood=0x9b5f36, timber=0x8b7355,
                 grass=0x5f8f36, moat=0x507f38, bush=0x41763a, bushlt=0x5c8c40, leaf=0x4f8f47, trunk=0x9b8468, concrete=0xb9b7b0, paving=0xcbbfae, path=0xd8cdb8, asphalt=0x4b4c4f, metal=0x3f444a,
                 bronze=0x4d7565, teal=0x5fb5ae, tealdk=0x3f8f8a, orange=0xc8713a, pool=0x49b9d6, flamingo=0xf58a86, flower=0xd9568f, red=0xc23b3b, net=0x9aa3a0, rock=0xa39a86, skin=0x7a5a3c).items():
    kit.mat(n, c, 0.0, 0.8)
kit.mat('glass', 0x2b3f52, kind='glass'); kit.mat('dark', 0x1c232b, kind='glass'); kit.mat('clock', 0x58bcd2, kind='glass'); kit.mat('dial', 0xf4f1e6, kind='glass')

L = lambda O, pts: [(x - O[0], z - O[1]) for x, z in pts]
def palm(s, x, z, y, h=7.0):
    s.rod((x, y - .3, z), (x + .3, y + h, z), .17, 'trunk', 5, 'solid')
    for k in range(9):
        a = 2 * math.pi * k / 9; c, d = math.cos(a), math.sin(a)
        pts = [(0, 0, 0), (1.3, .7, .5), (2.7, -.1, .32), (3.5, -1.5, 0), (2.7, -.1, -.32), (1.3, .7, -.5)]
        V = [(x + .3 + r * c - t * d, y + h + e, z + r * d + t * c) for r, e, t in pts]
        s.add('solid', 'leaf', V, [(0, 1, 2, 3, 4, 5)]); s.add('solid', 'leaf', V, [(5, 4, 3, 2, 1, 0)])
def bush(s, x, z, y, r, mat='bush'):
    s.turned((x, z), [(r * .75, y - .3), (r, y + r * .5), (r * .72, y + r * 1.15), (r * .25, y + r * 1.4)], mat, 7, phase=x * 3 + z)
def disc(s, w, a, y, r, mat, out, layer='glass', n=20):
    s.add(layer, mat, [w(a + r * math.cos(2 * math.pi * k / n), y + r * math.sin(2 * math.pi * k / n), out) for k in range(n)], [tuple(range(n))])
def lamp(s, x, z, y, h=3.6):
    s.rod((x, y, z), (x, y + h, z), .06, 'metal', 6, 'solid'); s.turned((x, z), [(.12, y + h), (.24, y + h + .45), (.3, y + h + .5), (.03, y + h + .8)], ['dial', 'metal', 'metal'], 6)
def flag(s, x, z, y, h, field='red', cross=False, a=20):
    s.rod((x, y, z), (x, y + h, z), .07, 'white', 6, 'solid'); g = frame(a, x, z)
    s.box(g, .08, 2.6, y + h - 1.7, y + h - .1, -.03, .03, field, bottom=True)
    if cross: s.box(g, .08, 2.6, y + h - 1.02, y + h - .78, -.05, .05, 'red', 'fine', True); s.box(g, 1.2, 1.45, y + h - 1.7, y + h - .1, -.05, .05, 'red', 'fine', True)
def cannon(s, x, z, y, a, k=1.0):
    d = (math.cos(math.radians(a)), math.sin(math.radians(a))); g = frame(a, x, z); p = lambda u, h: (x + d[0] * u * k, y + h * k, z + d[1] * u * k)
    s.box(g, -1.1 * k, .5 * k, y + .15 * k, y + .6 * k, -.4 * k, .4 * k, 'wood')
    for u in (-.8, .25): s.rod((*g(u * k, -.52 * k)[:1], y + .25 * k, g(u * k, -.52 * k)[1]), (g(u * k, .52 * k)[0], y + .25 * k, g(u * k, .52 * k)[1]), .25 * k, 'metal', 10, 'solid')
    s.rod(p(-1.3, .8), p(.2, .86), .25 * k, 'metal', 10, 'solid'); s.rod(p(.15, .86), p(1.7, .92), .17 * k, 'metal', 10, 'solid'); s.rod(p(1.6, .92), p(1.8, .93), .22 * k, 'metal', 10, 'solid')
def quoins(s, w, y0, y1, mat='white'):
    n = int((y1 - y0) / .5)
    for k in range(n):
        l = .7 if k % 2 else .45
        for a, b in ((0, l), (w.len - l, w.len)): s.bar(w, a, b, y0 + k * .5, y0 + k * .5 + .42, 0, .08, mat, 'fine')
def lancet(s, w, a, y, ww, hh, glass='glass', trim='white', out=.04, louvre=None):
    """a pointed opening: hh to the springing."""
    r = ww * 1.05; arc = [(-ww / 2 + ww / 2 * k / 5, math.sqrt(max(0, r * r - (r - ww / 2 * k / 5) ** 2))) for k in range(6)]
    P = [(ww / 2, 0)] + [(-p, hh + q) for p, q in arc] + [(p, hh + q) for p, q in arc[-2::-1]] + [(-ww / 2, 0)]
    s.add('glass', glass, [w(a + p, y + q, out) for p, q in P], [tuple(range(len(P)))])
    Q = [(p * (1 + .3 / ww), q + (.14 if q > hh else 0)) for p, q in P]; n = len(P)
    s.add('fine', trim, [w(a + p, y + q, out + .06) for p, q in P + Q], [(i, n + i, n + i + 1, i + 1) for i in range(n - 1)])
    if louvre:                                          # half-open green blinds with a white glazed gap at the foot
        P2 = [(p, max(q, hh * .45)) for p, q in P]; s.add('glass', louvre, [w(a + p, y + q, out + .05) for p, q in P2], [tuple(range(n))])
        for k in range(5): s.panel(w, a - ww / 2, a + ww / 2, y + hh * .5 + k * .2, y + hh * .5 + k * .2 + .05, 'dark', out + .08, 'fine')
    s.bar(w, a - ww / 2 - .2, a + ww / 2 + .2, y - .16, y, 0, .2, trim, 'fine')

# ============================================================================================ St Peter's Church
s = Site('stpeters'); f = frame(-10.4); F = 2.6
Y = [(-19, -14.5), (15.5, -14.5), (15.5, 13.6), (5.6, 13.6), (5.6, 14.2), (-3.8, 14.2), (-3.8, 13.6), (-19, 13.6)]   # the churchyard on its terrace above the street
s.prism([f(*p) for p in Y], -3, F - .15, 'white', top='grass')
for w in walls([f(*p) for p in Y]):
    if w.len > 4 and not (8 < w.len < 9.6 and w.n[1] > 0): s.bar(w, 0, w.len, F - .2, F + .75, -.35, .04, 'white'); s.bar(w, -.05, w.len + .05, F + .75, F + .88, -.45, .14, 'offwhite')
n = 15                                                                       # the brick stairway, spreading a little towards York Street
for k in range(n):
    v = 13.6 + (n - 1 - k) * .62; e = (n - k) * .05; s.box(f, -3.3 - e, 5.1 + e, -1, F - (n - 1 - k) * F / n, 13.6 if k == n - 1 else v - .1, v + .62, 'brick'); s.box(f, -3.35 - e, 5.15 + e, F - (n - 1 - k) * F / n - .05, F - (n - 1 - k) * F / n + .015, v + .5, v + .66, 'brickdk', 'fine', True)
for u in (-4.0, 5.8):
    for k in range(5): v = 14.2 + k * 1.86; s.box(f, u - .25, u + .25, -1, F + .75 - k * .52, v, v + 1.86, 'white'); s.box(f, u - .33, u + .33, F + .75 - k * .52, F + .88 - k * .52, v, v + 1.9, 'offwhite', bottom=True)
    s.box(f, u - .45, u + .45, -1, 1.7, 23.3, 24.2, 'white'); s.turned(f(u, 23.75), [(.7, 1.7), (.7, 1.85), (.05, 2.5)], 'white', 4, phase=math.radians(45 - 10.4))
    lamp(s, *f(u, 14.4), F + .8, 1.6)
def bay(u0, u1, v0, v1, h, rise):
    s.box(f, u0, u1, -2, F + h, v0, v1, 'white'); s.gable(f, u0, u1, v0, v1, F + h, rise, 'offwhite', 'white', along='v', over=.25, thick=.3); return sides(f, u0, u1, v0, v1)
SW = bay(-9, -3.2, -8, 7.4, 3.9, 2.7); SE = bay(5, 11, -8, 7.4, 3.9, 2.7); M = bay(-3.2, 5, -12.6, 13.6, 4.4, 4.1)     # three gables side by side
s.box(f, 11, 13.1, -2, F + 3.4, -5.5, -2.2, 'white'); s.hip(f, 11, 13.1, -5.5, -2.2, F + 3.6, .8, 'white', over=.15, steps=2)
w = M[0]                                                                     # the front: door, two blinds, the wheel window
lancet(s, w, 4.1, 0 + F, 1.7, 2.1, 'dark'); lancet(s, w, 1.75, F + .9, 1.15, 1.5, 'glass', louvre='green'); lancet(s, w, 6.45, F + .9, 1.15, 1.5, 'glass', louvre='green')
for e in (-1, 1): s.bar(w, *sorted((4.1 + e * .9, 4.1 + e * 1.65)), F, F + 2.5, .05, .16, 'wood'); s.bar(w, *sorted((4.1 + e * 1.0, 4.1 + e * 1.55)), F + .3, F + 1.1, .16, .2, 'brick', 'fine')
def wheel(w, a, y, r):
    disc(s, w, a, y, r + .16, 'white', .05); disc(s, w, a, y, r, 'dark', .09)
    for k in range(6): t = math.pi * k / 6; s.rod(w(a - r * math.cos(t), y - r * math.sin(t), .13), w(a + r * math.cos(t), y + r * math.sin(t), .13), .035, 'white', 4)
    disc(s, w, a, y, r * .28, 'white', .16, 'fine', 12)
wheel(w, 4.1, F + 5.15, .85)
for S_ in (SW, SE): wheel(S_[0], S_[0].len / 2, F + 3.7, .6)
lancet(s, SW[0], 1.6, F + .9, 1.0, 1.4, louvre='green'); lancet(s, SE[0], 4.4, F + .9, 1.0, 1.4, louvre='green')
for a in (3.2, 7.4, 11.6): lancet(s, SW[3], a + .6, F + 1, 1.1, 1.5, louvre='green'); lancet(s, SE[1], a - .9, F + 1, 1.1, 1.5, louvre='green')
lancet(s, M[2], 4.1, F + 1.2, 1.8, 2.2); lancet(s, SW[2], 2.9, F + 1, 1, 1.4); lancet(s, SE[2], 3, F + 1, 1, 1.4)
for u, v, h in ((-3.0, 13.4, 5.0), (4.8, 13.4, 5.0), (-8.8, 7.2, 4.3), (10.8, 7.2, 4.3)):          # corner pinnacles
    c = f(u, v); s.box(f, u - .42, u + .42, -1, F + h, v - .42, v + .42, 'white'); s.turned(c, [(.72, F + h), (.72, F + h + .16), (.5, F + h + .2), (.03, F + h + 2.2)], 'white', 4, phase=math.radians(45 - 10.4))
c = f(.9, 13.5); s.turned(c, [(.5, F + 8.3), (.5, F + 9.1), (.62, F + 9.15), (.03, F + 10.7)], 'white', 4, phase=math.radians(45 - 10.4))
T = (-12.6, -8.2, -6.9, -2.5); m = ((T[0] + T[1]) / 2, (T[2] + T[3]) / 2)     # the white tower with its green gallery and blue clock
s.box(f, T[0], T[1], -2, F + 8.8, T[2], T[3], 'white'); s.box(f, T[0] + .25, T[1] - .25, F + 8.8, F + 14.2, T[2] + .25, T[3] - .25, 'white')
s.box(f, T[0] + .1, T[1] - .1, F + 14.0, F + 14.35, T[2] + .1, T[3] - .1, 'white', bottom=True); s.hip(f, T[0] + .5, T[1] - .5, T[2] + .5, T[3] - .5, F + 14.6, .7, 'white', over=.1, steps=2, fascia=.3)
G = [T[0] - .9, T[1] + .9, T[2] - .9, T[3] + .9]; s.box(f, G[0], G[1], F + 8.55, F + 8.8, G[2], G[3], 'green', bottom=True)
for w in sides(f, *G):
    s.bar(w, 0, w.len, F + 9.65, F + 9.75, -.1, 0, 'green'); s.bar(w, 0, w.len, F + 9.2, F + 9.24, -.07, -.03, 'green', 'fine')
    for k in range(15): a = .05 + (w.len - .1) * k / 14; s.bar(w, a - .025, a + .025, F + 8.8, F + 9.7, -.08, -.02, 'green', 'solid' if k in (0, 7, 14) else 'fine')
for w in sides(f, *T):
    for y in (2.2, 5.4): s.window(w, w.len / 2, F + y, .6, .9, glass='dark', sill=False)
    for a in (.8, w.len - .8): b = w(a, 0, 0); q = w(a, 0, .8); s.rod((b[0], F + 7.7, b[2]), (q[0], F + 8.55, q[2]), .07, 'green', 4)
for w in sides(f, T[0] + .25, T[1] - .25, T[2] + .25, T[3] - .25):
    c = w.len / 2; disc(s, w, c, F + 11.1, 1.0, 'white', .05); disc(s, w, c, F + 11.1, .88, 'clock', .09)
    for t, l in ((60, .7), (-54, .5)): t = math.radians(t); s.rod(w(c, F + 11.1, .13), w(c + l * math.sin(t), F + 11.1 + l * math.cos(t), .13), .035, 'dial', 4)
    s.window(w, c, F + 12.7, .55, .7, glass='dark', sill=False)
c = f(*m); s.rod((c[0], F + 15, c[1]), (c[0], F + 17.6, c[1]), .05, 'metal', 6); s.box(frame(35, *c), -.7, .6, F + 16.5, F + 16.8, -.04, .04, 'metal', 'fine', True)
for k in range(34):                                                          # whitewashed tombs
    u, v = -17.6 + (k % 9) * 4.05 + .8 * math.sin(k * 5), (-13.3, -10.6, 9.6, 11.9)[k // 9]
    if -4.6 < u < 6.4 and v > -13.9 or u > 14 or (u < -7.5 and u > -13.5 and -8 < v < -1): continue
    a = f(u, v); g = frame(-10.4 + 5 * math.sin(k), *a); s.box(g, -.45, .45, F - .3, F + .45, -.95, .95, 'white' if k % 3 else 'stone'); s.box(g, -.4, .4, F, F + 1.1, -1.1, -.95, 'offwhite', 'fine')
flag(s, *f(-14.5, 11), F, 8, 'white', True, 15); palm(s, *f(-16.5, 3), F, 5); palm(s, *f(13.6, 11.4), F, 5.5)
s.flush()

# ============================================================================================ King's Square
O = (195, -1885); s = Site('kingsquare'); f = frame(-15, 203 - O[0], -1891 - O[1])
SQ = L(O, [(166.8, -1880), (160.8, -1896.6), (182, -1904.2), (194.6, -1903.4), (196.6, -1898.5), (194.6, -1893), (197, -1886), (200, -1879.8), (189, -1877), (187, -1869), (190.5, -1857.5), (190.4, -1853.4), (175.6, -1849.6)])
s.prism(SQ, -5, .1, 'concrete', top='paving')
w = [w for w in walls(SQ) if w.len > 15 and w.n[1] > .8][0]; s.bar(w, 0, w.len, .05, .35, -.6, .06, 'offwhite'); s.bar(w, 0, w.len, -7, -3.0, 0, 2.6, 'stonedk')                     # harbour edge, bollards
for a in (3, 8, 12.5): s.turned(w(a, 0, -1.1)[::2], [(.28, .1), (.2, .7), (.32, .8), (.1, .95)], 'metal', 8, layer='solid')
QY = L(O, [(190.4, -1853.4), (190.4, -1866.5), (218, -1873.5), (257, -1884), (257.6, -1871.2)]); s.prism(QY, -6, .08, 'concrete', top='paving')
for w in walls(QY):
    if w.len > 50 and w.n[1] > .8: s.bar(w, 0, w.len, .02, .3, -.5, .06, 'offwhite'); s.bar(w, -1, w.len, -7, -3.0, 0, 2.6, 'stonedk')
for k in range(9):                                                           # joints and a border in the paving
    a = L(O, [(168.2 + k * 2.1, -1877 + k * .68)])[0]; b = (a[0] - 6.1, a[1] - 17.2); g = Wall(a, b); s.add('fine', 'stone', [g(0, .115, -.07), g(0, .115, .07), g(g.len, .115, .07), g(g.len, .115, -.07)], [(0, 1, 2, 3)]); s.add('fine', 'stone', [g(0, .115, -.07), g(0, .115, .07), g(g.len, .115, .07), g(g.len, .115, -.07)], [(3, 2, 1, 0)])
B = (-5.2, 4.8, -8.8, 10.7); H = 7.5                                         # the Town Hall: two floors, white quoins, hipped roof
s.box(f, B[0], B[1], -6, H, B[2], B[3], 'tan'); s.hip(f, *B, H + .3, 3.0, 'white', over=.6)
s.box(f, -.6, 1.7, -6, 6.4, -11.4, -8.8, 'tan'); s.hip(f, -.6, 1.7, -11.4, -8.8, 6.6, .8, 'white', over=.3, steps=2)
P = (-7.6, -5.2, -4.0, 3.2); s.box(f, *P[:2], -6, H + .3, *P[2:], 'tan'); s.gable(f, P[0], 0, P[2], P[3], H + .2, 2.2, 'white', 'tan', along='u', over=.35, thick=.35)
SS, SE, SN, SW = sides(f, *B)
for w in (SS, SE, SN, SW):
    quoins(s, w, 0, H - .2); s.bar(w, -.05, w.len + .05, H - .35, H, 0, .25, 'white')
    if w is not SW: s.windows(w, 1.0, 2, 3.7, 3.4, 1.15, 1.7, margin=1.8, shutter='green'); s.bar(w, 0, w.len, 3.7, 3.9, 0, .1, 'white')
for v in (-6.7, 5.6, 8.7): s.window(SW, v - B[2], 4.7, 1.15, 1.7, shutter='green')
FR = Wall(f(P[0], P[2]), f(P[0], P[3])); c = FR.len / 2; quoins(s, FR, 0, H)
s.bar(FR, 0, FR.len, H - .15, H + .15, 0, .22, 'white')
s.bar(FR, c - 1.15, c + 1.15, 0, 2.9, 0, .16, 'white'); s.window(FR, c, .1, 1.35, 2.3, glass='dark', sill=False, out=.18)
s.panel(FR, c - 1.0, c + 1.0, 3.35, 3.95, 'green', .05)                                      # sign, the arms in their oval, the round window
s.add('glass', 'white', [FR(c + .75 * math.cos(math.pi * k / 10), 5.5 + 1.05 * math.sin(math.pi * k / 10), .05) for k in range(20)], [tuple(range(20))])
s.add('glass', 'red', [FR(c + .32 * math.cos(math.pi * k / 10), 5.5 + .55 * math.sin(math.pi * k / 10), .1) for k in range(20)], [tuple(range(20))]); disc(s, FR, c, H + .95, .5, 'white', .05); disc(s, FR, c, H + .95, .36, 'dark', .09)
for e in (-1, 1):                                                            # the double stair up to the main floor
    v0 = P[3] if e > 0 else P[2]; at = lambda t: v0 + e * t; n = 12
    s.box(f, -6.9, -5.2, -5, 3.7, *sorted((at(0), at(1.1))), 'tan')
    for k in range(n): a = 1.1 + k * .42; s.box(f, -6.9, -5.2, -5, 3.7 - (k + 1) * .29, *sorted((at(a), at(a + .43))), 'tan', top='offwhite')
    q = [f(-6.9, at(t)) for t in (0, 1.1, 1.1 + n * .42)]; ys = (3.7, 3.7, 3.7 - n * .29)
    for (a, b), (y0, y1) in zip(zip(q, q[1:]), zip(ys, ys[1:])):
        s.rod((a[0], y0 + .95, a[1]), (b[0], y1 + .95, b[1]), .1, 'white', 6, 'solid'); m = max(2, int(math.hypot(b[0] - a[0], b[1] - a[1]) / .3))
        for k in range(m + 1): t = k / m; x, z, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, y0 + (y1 - y0) * t; s.rod((x, y - .1, z), (x, y + .95, z), .05, 'white', 5)
    x, z = q[2]; s.box(frame(-15, x, z), -.2, .2, -1, 1.35, -.2, .2, 'white')
    s.window(Wall(f(P[0] + 2.4, at(0)), f(P[0], at(0))) if e < 0 else Wall(f(P[0], at(0)), f(P[0] + 2.4, at(0))), 1.5, 3.75, .9, 2.0, glass='dark', sill=False)
    x, z = f(-9.6, e * 2.6 - .4); cannon(s, x, z, .1, 165); palm(s, *f(-8.8, e * 7.5 - .4), .1, 5.0); flag(s, *f(-7.9, e * 3.3 - .4), 2.6, 4.2, 'red' if e > 0 else 'white', e < 0, 165)
    s.box(f, -9.8, -7.7, -.5, .5, *sorted((e * 5.6 - .4, e * 9.4 - .4)), 'offwhite', top='grass'); 
    for k in range(3): bush(s, *f(-8.8, e * (6 + k * 1.4) - .4), .5, .5, 'bushlt')
def stocks(x, z, a):                                                         # the stocks and the pillory on their step
    g = frame(a, x, z); s.box(g, -2.6, 2.6, 0, .35, -1.0, 1.0, 'stone'); s.box(g, -2.3, -.3, .5, 1.05, .2, .32, 'timber', bottom=True); s.box(g, -2.3, -.3, .55, .7, -.7, -.35, 'timber', bottom=True)
    for u in (-2.35, -.35, .55, 2.0): s.box(g, u, u + .16, .3, 1.15 if u < 0 else 2.1, .16, .36, 'timber')
    s.box(g, .4, 2.3, 1.45, 1.95, .2, .32, 'timber', bottom=True)
    for u, y, r in ((-1.8, .78, .08), (-1.3, .78, .08), (-.9, .78, .08), (1.35, 1.7, .13), (.95, 1.7, .07), (1.75, 1.7, .07)): p = Wall(g(-2.6, .33), g(2.6, .33)); disc(s, p, u + 2.6, y, r, 'dark', .02, n=10)
stocks(*L(O, [(180.5, -1893)])[0], 165); 
for x, z in ((164.4, -1892), (170.2, -1875.5), (177, -1856.5), (186.8, -1859), (184, -1900.5)): lamp(s, *L(O, [(x, z)])[0], .1)
for x, z, a in ((176, -1874, 70), (181, -1861, -15), (173, -1898.5, 20)):       # benches
    g = frame(a, *L(O, [(x, z)])[0]); s.box(g, -.9, .9, .45, .55, -.25, .25, 'timber', bottom=True); s.box(g, -.9, .9, .6, 1.0, .22, .3, 'timber', bottom=True)
    for u in (-.75, .75): s.box(g, u - .06, u + .06, .05, .5, -.22, .22, 'metal')
for x, z in ((185, -1865), (174.6, -1868)): palm(s, *L(O, [(x, z)])[0], .1, 6)
g = frame(75, *L(O, [(184.6, -1853.6)])[0])                                  # the ducking stool at the water's edge
s.box(g, -.6, .6, .1, 1.0, -.35, .35, 'timber'); a, b = g(-3.2, 0), g(4.6, 0); s.rod((a[0], .8, a[1]), (b[0], 1.9, b[1]), .12, 'timber', 6, 'solid'); s.box(g, 4.2, 4.9, 1.0, 1.15, -.35, .35, 'timber', bottom=True); s.box(g, 4.85, 4.93, 1.15, 1.9, -.35, .35, 'timber', bottom=True)
s.flush()

# ============================================================================================ Ordnance Island
O = (220, -1800); s = Site('ordnance'); T0 = 3.82                               # world heights: this site stands at sea level
I = L(O, [(215.3, -1825.8), (192, -1820.2), (170.1, -1814.5), (158.1, -1809.2), (140.6, -1800), (146.7, -1781.5), (150.6, -1779.1), (169.8, -1777.6), (176.8, -1768.5), (181.9, -1767.2), (185.4, -1756), (236.3, -1771.8), (232.6, -1783),
          (249, -1789.8), (258.9, -1791), (285.6, -1791.3), (293.5, -1797.1), (302.8, -1807.8), (304.1, -1816.8), (299.3, -1824.4), (291.4, -1826.4), (283.2, -1833.7), (270, -1834.3), (248.2, -1831)])
s.prism(I, -4, T0, 'concrete', top='paving'); s.frustum(offset(I, 3.4), -4, offset(I, 2.0), .7, 'stonedk', True)     # the rubble footing
for w in walls(I):
    s.bar(w, 0, w.len, T0 - .1, T0 + .22, -.7, .1, 'offwhite'); s.bar(w, 0, w.len, 1.9, 2.05, 0, .06, 'stonedk', 'fine')
    for k in range(int(w.len / 9)): s.turned(w(4 + k * 9, 0, -1.2)[::2], [(.25, T0), (.18, T0 + .6), (.3, T0 + .7), (.1, T0 + .85)], 'metal', 8); s.bar(w, 3.8 + k * 9, 4.1 + k * 9, .3, 3.4, 0, .22, 'metal', 'fine')
c = L(O, [(189.7, -1799.4)])[0]; ring = lambda r, y, n=32: [(c[0] + r * math.cos(2 * math.pi * k / n), y, c[1] + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
def flat(P, y, mat): s.add('solid', mat, [(x, y, z) for x, z in ccw(P)], [tuple(range(len(P)))])
def strip(a, b, h, y, mat): w = Wall(*L(O, [a, b])); flat([w(0, 0, -h)[::2], w(0, 0, h)[::2], w(w.len, 0, h)[::2], w(w.len, 0, -h)[::2]], y, mat)
strip((185.4, -1811), (182.6, -1820.4), 3.4, 4.02, 'asphalt'); strip((200, -1796), (212, -1794.4), 3, 4.0, 'asphalt'); strip((210, -1794.3), (257, -1805), 3, 4.01, 'asphalt')
s.turned(c, [(17.2, T0), (17.2, 4.0), (15.2, 4.0)], 'paving', 32, lid=False); s.turned(c, [(15.2, 4.03), (8.9, 4.03), (8.9, 4.2), (8.4, 4.2)], ['asphalt', 'offwhite', 'offwhite'], 32, lid=False); s.turned(c, [(8.6, 4.1), (8.4, 4.16)], 'grass', 32)
for P in ([(158.6, -1807), (143.5, -1799.4), (148.6, -1783.6), (151.6, -1781.4), (169, -1780), (170.2, -1781.4), (166.4, -1796), (168.6, -1801.4), (166.8, -1804.6)], [(218, -1808.5), (243.5, -1811.5), (242.2, -1820.5), (215.5, -1816.6)],
          [(228, -1778), (229.6, -1787), (247, -1793.2), (283, -1794), (278, -1798.5), (246, -1797.4), (223, -1793)], [(204, -1808), (214, -1809), (211.5, -1816), (203, -1815.8)]):          # lawns
    q = L(O, P); s.prism(q, T0, T0 + .16, 'offwhite'); flat(offset(q, -.25), T0 + .18, 'grass')
flat(L(O, [(221, -1803.2), (222, -1796.2), (244.6, -1800.6), (243.6, -1806.4)]), 3.98, 'asphalt')                # car park
for k in range(8): a = L(O, [(223.5 + k * 2.6, -1805.2 + k * -.1)])[0]; s.box(frame(8, *a), -.06, .06, 3.95, 4.0, -2.2, 2.2, 'white', 'fine')
for k in range(5): a = 2 * math.pi * k / 5; bush(s, c[0] + 3 * math.cos(a), c[1] + 3 * math.sin(a), 4.1, .8, 'flower' if k % 2 else 'bushlt')
palm(s, *c, 4.1, 7)
# Sir George Somers, arms wide, on his rock by the water
x, z = L(O, [(172, -1808)])[0]; s.turned((x, z), [(2.3, T0 - .1), (2.0, T0 + .7), (1.2, T0 + 1.3), (.8, T0 + 1.6)], 'rock', 7); y = T0 + 1.6; g = frame(-110, x, z)
for u in (-.2, .2): p = g(u, 0); s.rod((p[0], y, p[1]), (p[0], y + 1.1, p[1]), .15, 'bronze', 7, 'solid')
s.turned((x, z), [(.42, y + .9), (.34, y + 1.3), (.42, y + 1.85), (.16, y + 2.05), (.14, y + 2.15), (.2, y + 2.3), (.18, y + 2.5), (.36, y + 2.52), (.05, y + 2.75)], 'bronze', 10)
for u, h in ((-1.15, 2.75), (1.15, 2.6)): p, q = g(u * .3, 0), g(u, 0); s.rod((p[0], y + 1.75, p[1]), (q[0], y + h, q[1]), .1, 'bronze', 6, 'solid')
for x, z, h in ((149, -1786, 7), (156, -1797, 8), (163, -1786, 6), (150, -1799, 6.5), (207, -1812, 7), (226, -1812, 6), (239, -1794, 7), (262, -1796, 6.5), (296, -1812, 6), (182, -1775, 6)): palm(s, *L(O, [(x, z)])[0], T0, h)
for x, z in ((160, -1802), (153, -1791), (212, -1818), (230, -1822), (252, -1797), (175, -1784)): lamp(s, *L(O, [(x, z)])[0], T0)
for x, z, r in ((166, -1800, 1.2), (158, -1782, 1.5), (145, -1791, 1.3), (176, -1777, 1.2), (222, -1819, 1.3), (232, -1812, 1), (247, -1823, 1.2)): bush(s, *L(O, [(x, z)])[0], T0, r, 'bushlt' if r < 1.25 else 'bush')
s.flush()

# ============================================================================================ Fort Hamilton (1870s): a dry moat, now a garden; ramparts, gun pits, lawns
O = (-9270, 7668); s = Site('forthamilton'); D = -4.1; R = 2.7                    # the lawn is y 0; moat floor, rampart top
E = L(O, [(-9306.1, 7650.1), (-9314.3, 7642.7), (-9327.4, 7645.7), (-9323.2, 7658.9), (-9306.5, 7713.8), (-9242.1, 7716.3), (-9218.8, 7667.1), (-9262.7, 7612.9), (-9266.6, 7616.1), (-9274.5, 7622.8), (-9272.7, 7631.8), (-9289.6, 7641)])
s.prism(E, D - 4, 0, 'stone', top='grass')
RP = L(O, [(-9266.6, 7616.1), (-9255.4, 7629.7), (-9253.5, 7629.7), (-9252.2, 7630.7), (-9251.8, 7632.1), (-9252.2, 7633.6), (-9253.6, 7634.8), (-9252.9, 7636.3), (-9254.3, 7636.5), (-9256.2, 7636.0), (-9258.3, 7633.8), (-9260.8, 7635.4), (-9256.2, 7642.3), (-9248.7, 7637.6),
           (-9239.6, 7649.1), (-9237.6, 7648.9), (-9236.4, 7650.2), (-9236.0, 7651.6), (-9236.4, 7652.9), (-9235.7, 7653.7), (-9236.8, 7654.9), (-9238.7, 7655.5), (-9240.5, 7655.1), (-9242.3, 7653.4), (-9244.9, 7650.2), (-9247.8, 7652.5), (-9239.9, 7660.8), (-9232.6, 7657.4), (-9226.7, 7665.2),
           (-9232.2, 7679.2), (-9231.6, 7681.7), (-9232.3, 7683.2), (-9234.3, 7683.8), (-9234.9, 7685.3), (-9236.6, 7684.8), (-9237.5, 7683.4), (-9238.0, 7681.7), (-9237.2, 7677.1), (-9239.4, 7675.1), (-9244.0, 7685.2), (-9239.0, 7689.2), (-9240.6, 7693.2), (-9245.6, 7692.6), (-9248.9, 7701.1),
           (-9243.1, 7705.6), (-9245.3, 7707.0), (-9245.6, 7708.2), (-9246.3, 7709.9), (-9248.1, 7710.5), (-9249.1, 7710.1), (-9251.0, 7711.3), (-9253.7, 7704.0), (-9256.9, 7703.7), (-9258.2, 7708.7), (-9269.8, 7706.4), (-9271.2, 7701.4), (-9280.7, 7701.0), (-9281.4, 7704.6), (-9299.0, 7705.4),
           (-9301.9, 7696.2), (-9297.3, 7693.2), (-9301.4, 7682.0), (-9304.8, 7683.1), (-9302.5, 7690.5), (-9303.8, 7692.4), (-9306.2, 7693.5), (-9306.7, 7692.2), (-9308.6, 7691.6), (-9309.4, 7689.8), (-9309.1, 7688.6), (-9308.3, 7687.7), (-9312.8, 7672.5), (-9306.4, 7668.3), (-9309.6, 7657.9),
           (-9312.5, 7658.9), (-9311.5, 7661.6), (-9311.0, 7663.5), (-9311.2, 7665.6), (-9312.0, 7667.5), (-9314.8, 7669.0), (-9315.4, 7667.0), (-9317.0, 7666.5), (-9317.9, 7665.2), (-9318.0, 7663.4), (-9316.7, 7662.4), (-9323.1, 7644.7), (-9327.4, 7645.7), (-9323.2, 7658.9), (-9306.5, 7713.8),
           (-9242.1, 7716.3), (-9218.8, 7667.1), (-9262.7, 7612.9)])
s.prism(RP, -.2, R, 'stone', top='grass')                                      # the ramparts, cut by the gun pits
for w in walls(RP):
    s.bar(w, 0, w.len, R - .08, R + .14, -.45, .1, 'stonedk')
    if w.len > 3: [s.bar(w, 0, w.len, y, y + .06, 0, .04, 'stonedk', 'fine') for y in (.8, 1.7)]
for w in walls(E):                                                             # the scarp down into the moat: courses, buttress strips, loopholes
    s.bar(w, 0, w.len, -.25, .05, -.1, .16, 'stonedk')
    for y in (-3, -2, -1): s.bar(w, 0, w.len, y, y + .07, 0, .05, 'stonedk', 'fine')
    for k in range(int(w.len / 6)): s.panel(w, 3 + k * 6 - .12, 3 + k * 6 + .12, -2.4, -1.5, 'dark', .06)
low = [w for w in walls(E) if w.n[1] < -.5 or (w.n[1] < 0 and w.len < 21 and w.p[1] < -20 and w.q[1] < -20)]
A, Bq = L(O, [(-9290, 7640.4)])[0], L(O, [(-9297.6, 7626.4)])[0]; bw = Wall(A, Bq)   # the bridge, from the gate to the road
S3 = [[-9313,7631],[-9324.5,7633.5],[-9336,7636],[-9334.5,7648.5],[-9333,7661],[-9330,7671.3],[-9327,7681.5],[-9324,7691.8],[-9321,7702],[-9318,7712.3],[-9315,7722.5],[-9303.7,7722.9],[-9292.4,7723.2],[-9281.1,7723.6],[-9269.9,7723.9],[-9258.6,7724.3],[-9247.3,7724.6],[-9236,7725],[-9231.6,7715.3],[-9227.2,7705.7],[-9222.8,7696],[-9218.3,7686.3],[-9213.9,7676.7],[-9209.5,7667],[-9216.1,7659],[-9222.6,7651],[-9229.2,7643],[-9235.8,7635],[-9242.3,7627],[-9248.9,7619],[-9255.4,7611],[-9262,7603],[-9272.5,7611],[-9283,7619],[-9290,7628],[-9301.5,7629.5]]
H8 = [40.7,40.1,37.9,36.2,34.6,34.2,34.1,34.4,34.6,34.4,32.7,34.2,35,35.7,36.2,36.9,37.3,36.6,38.8,39.4,39.5,39.6,39.7,39.6,41,41.4,41.7,41.9,41.7,41.5,41.1,40.6,41.1,41.1,41,40.9]
H14 = [40.9,40.3,37.5,35,33.2,32.6,32.3,32.8,33.3,33.2,31.1,33,33.7,34.5,34.8,35.7,36,34.8,37.6,38.5,38.6,38.9,38.9,38.7,41,41.3,41.5,41.6,41.5,41.2,40.8,40.1,41,41,41,41]
G0 = 41.6; C0 = L(O, S3); C1, C8, C14 = offset(C0, 1.0), offset(C0, 7.5), offset(C0, 13.5); n = len(C0)     # heights of the hill round about, from js/terrain.js
top = [max(h - G0, -2.6) + .55 for h in H8]
s.prism(C0, D - 3, D, 'moat')
for i in range(n):                                                             # the moat's outer wall and the grass bank behind it
    j = (i + 1) % n; q = lambda R_, k, y: (R_[k][0], y, R_[k][1]); m = ((C0[i][0] + C0[j][0]) / 2, (C0[i][1] + C0[j][1]) / 2)
    s.face('solid', 'stone', [q(C0, i, D - 1), q(C0, j, D - 1), q(C0, j, top[j]), q(C0, i, top[i])], (0, 0, 0)); up = (m[0], 999, m[1])
    s.face('solid', 'stonedk', [q(C0, i, top[i]), q(C0, j, top[j]), q(C1, j, top[j]), q(C1, i, top[i])], up)
    for a, b, ya, yb in ((C1, C8, top, [h - G0 + .3 for h in H8]), (C8, C14, [h - G0 + .3 for h in H8], [h - G0 - 1.3 for h in H14])):
        for t in ((q(a, i, ya[i]), q(a, j, ya[j]), q(b, i, yb[i])), (q(a, j, ya[j]), q(b, j, yb[j]), q(b, i, yb[i]))): s.face('solid', 'grass', list(t), up)
mid = offset(E, 5.2)                                                           # the garden down there: a path, shrubs, palms
for a, b in zip(mid, mid[1:] + mid[:1]):
    w = Wall(a, b)
    if w.len < 9: continue
    for q0, q1 in ((w(-1, D + .04, -.8), w(w.len + 1, D + .04, .8)),): V = [w(-1, D + .04, -.8), w(-1, D + .04, .8), w(w.len + 1, D + .04, .8), w(w.len + 1, D + .04, -.8)]; s.face('solid', 'path', V, (V[0][0], 99, V[0][2]))
    for k in range(int(w.len / 3.4)):
        for e in (-1, 1):
            p = w(1.7 + k * 3.4 + e, 0, e * 2.6)
            if abs((p[0] - A[0]) * bw.n[0] + (p[2] - A[1]) * bw.n[1]) < 3 and p[2] < -20: continue
            if (k * 7 + e) % 9 == 0: palm(s, p[0], p[2], D, 4.2 + k % 3)
            else: m = ('bush', 'bushlt', 'moat', 'bush', 'flower', 'bushlt')[(k * 5 + (e > 0) * 2) % 6]; bush(s, p[0], p[2], D, .45 if m == 'flower' else .85 + .35 * math.sin(k * 2.1 + e), m)
for a, b, ya, yb in (((-9297.4, 7626.8), (-9298.6, 7620.4), .1, -.1), ((-9298.6, 7620.4), (-9297.6, 7611), -.1, -.45)):      # the drive over the bank to the bridge
    w = Wall(*L(O, [a, b])); V = [w(-.3, ya, -1.7), w(-.3, ya, 1.7), w(w.len + .3, yb, 1.7), w(w.len + .3, yb, -1.7)]; s.face('solid', 'asphalt', V, (V[0][0], 99, V[0][2]))
def deck(a0, a1, o0, o1, y0, y1, mat, layer='solid'): s.bar(bw, a0, a1, y0, y1, o0, o1, mat, layer); 
deck(-.5, bw.len + .6, -1.9, 1.9, -.12, .1, 'timber')
for o in (-1.5, 1.5): deck(0, bw.len, o - .15, o + .15, -.6, -.12, 'timber')
for k in range(int(bw.len / .4)): deck(k * .4, k * .4 + .04, -1.9, 1.9, .1, .115, 'trunk', 'fine')
for a in (4.5, 10): deck(a - .4, a + .4, -1.7, 1.7, D - 1, -.6, 'stone')
for o in (-1.85, 1.85):
    for y in (.55, 1.1): deck(0, bw.len, o - .05, o + .05, y, y + .08, 'metal')
    for k in range(9): a = bw.len * k / 8; deck(a - .05, a + .05, o - .06, o + .06, 0, 1.18, 'metal')
    deck(-1.6, -.1, o * 1.45 - .8, o * 1.45 + .8, -1, 3.3, 'stone'); deck(-1.75, .05, o * 1.45 - .95, o * 1.45 + .95, 3.3, 3.6, 'stonedk')      # gate piers
g1 = L(O, [(-9289.6, 7641)])[0]
for a, b in ((E[0], g1), (g1, E[10])):                                         # the low parapet either side of the gate
    w = Wall(a, b); w = w if w.n[1] < 0 else Wall(b, a); near = lambda p: math.hypot(p[0] - g1[0], p[1] - g1[1]) < .5
    s.bar(w, 3.2 if near(w.p) else 0, w.len - (3.2 if near(w.q) else 0), -.1, 1.9, -.9, 0, 'stone'); s.bar(w, 3.2 if near(w.p) else 0, w.len - (3.2 if near(w.q) else 0), 1.9, 2.05, -1, .1, 'stonedk')
for P in ([(-9292.5, 7687.4), (-9289.7, 7694.4), (-9266.8, 7695.4), (-9256.6, 7695.1), (-9243.7, 7667.7), (-9249.2, 7661.6), (-9260.9, 7687.3)], [(-9273.1, 7653.3), (-9259.2, 7645.4), (-9263.5, 7637.7), (-9267.9, 7640.2), (-9272.7, 7631.8), (-9282.1, 7636.9)]):
    q = L(O, P); s.prism(q, -.2, 1.7, 'stone'); s.frustum(offset(q, -.4), 1.7, offset(q, -2.2), 2.6, 'grass', True); w = max(walls(q), key=lambda w: w.len)      # the earth-covered magazines
    [s.bar(v, 0, v.len, 1.6, 1.82, -.4, .08, 'stonedk') for v in walls(q)]
    s.window(w, w.len / 2, 0, 1.3, .8, glass='dark', arch=True, sill=False, frame='stonedk', surround=.25)
for x, z in ((-9254.6, 7633), (-9238.8, 7652.3), (-9234.6, 7681), (-9248, 7707.6), (-9306, 7690), (-9314.6, 7665)):       # the big rifled guns in their pits
    p = L(O, [(x, z)])[0]; a = math.degrees(math.atan2(p[1], p[0])); d = (math.cos(math.radians(a)), math.sin(math.radians(a))); P = lambda u, y: (p[0] + d[0] * u, y, p[1] + d[1] * u)
    s.turned(p, [(1.9, .02), (1.9, .25)], 'concrete', 18); g = frame(a, *p); s.box(g, -1.4, .9, .25, 2.0, -.55, .55, 'metal')
    s.rod(P(-1.9, 2.5), P(.5, 2.7), .5, 'metal', 12, 'solid'); s.rod(P(.4, 2.7), P(3.3, 2.95), .3, 'metal', 12, 'solid')
for a, b in (((-9289.6, 7642), (-9284.5, 7650)), ((-9284.5, 7650), (-9279.4, 7659.5)), ((-9279.4, 7659.5), (-9262, 7660)), ((-9279.4, 7659.5), (-9296, 7678))):
    w = Wall(*L(O, [a, b])); V = [w(-.6, .05, -1.3), w(-.6, .05, 1.3), w(w.len + .6, .05, 1.3), w(w.len + .6, .05, -1.3)]; s.face('solid', 'path', V, (V[0][0], 99, V[0][2]))
def lodge(x, z, a, hu, hv, h, col='white', rise=1.5):
    g = frame(a, *L(O, [(x, z)])[0]); s.box(g, -hu, hu, -.2, h, -hv, hv, col); s.hip(g, -hu, hu, -hv, hv, h + .25, rise, 'white', over=.45, steps=3)
    for w in sides(g, -hu, hu, -hv, hv): s.windows(w, 1.0, 1, 3, 2.6, .9, 1.2, margin=1.0, shutter='green')
    return g
lodge(-9291.3, 7648.5, 29, 4.1, 2.8, 3.0); lodge(-9287.6, 7659.6, -61, 4.6, 2.4, 2.9); lodge(-9271.7, 7684.6, 0, 5.1, 2.1, 2.8)
g = frame(66, *L(O, [(-9257.8, 7673.2)])[0]); s.box(g, -3.2, 3.2, -.2, 2.6, -1.4, 1.4, 'offwhite'); s.box(g, -5, 5, 2.75, 3.0, -2.6, 2.6, 'white', bottom=True); s.box(g, -5, 5, -.1, .1, -2.6, 2.6, 'concrete')
for u in (-4.7, 0, 4.7):
    for v in (-2.3, 2.3): s.box(g, u - .12, u + .12, 0, 2.8, v - .12, v + .12, 'white')
for x, z in ((-9270, 7666), (-9281, 7672), (-9252, 7650), (-9284, 7698.4), (-9298, 7667)):                    # picnic tables
    g = frame(x * 7 % 90, *L(O, [(x, z)])[0]); s.box(g, -.9, .9, .72, .8, -.4, .4, 'timber', bottom=True); [s.box(g, -.9, .9, .42, .48, v - .14, v + .14, 'timber', bottom=True) for v in (-.75, .75)]; s.box(g, -.7, -.6, 0, .72, -.7, .7, 'timber'); s.box(g, .6, .7, 0, .72, -.7, .7, 'timber')
p = L(O, [(-9296, 7709.5)])[0]; flag(s, *p, R, 11, 'red', a=25)
p = L(O, [(-9266.5, 7624)])[0]                                               # the Norfolk pine by the wall
s.rod((p[0], -.2, p[1]), (p[0], 13.5, p[1]), .2, 'trunk', 6, 'solid')
for k in range(8): y = 2.4 + k * 1.4; r = 2.7 * (1 - k / 9.5); s.turned(p, [(r, y), (r * .55, y + .55), (.1, y + 1.2)], 'bush', 8, phase=k); s.turned(p, [(.1, y - .05), (r, y)], 'bush', 8, lid=False, phase=k)
for x, z in ((-9301, 7656), (-9278, 7690.5), (-9246, 7658), (-9250, 7690)): bush(s, *L(O, [(x, z)])[0], 0, 1.3, 'bush'); palm(s, *L(O, [(x + 2.5, z - 1)])[0], 0, 5.5)
s.flush()

# ============================================================================================ the Bermuda Aquarium, Museum and Zoo at Flatts
O = (-5500, 4486); s = Site('aquarium'); A0 = 14.5; f = frame(A0, *L(O, [(-5489, 4493.2)])[0])      # u along the road, v towards it
P0 = L(O, [(-5561, 4470), (-5538, 4458), (-5516, 4456.5), (-5503, 4465), (-5449, 4466.6), (-5449, 4498), (-5465, 4510), (-5490, 4511), (-5507, 4507), (-5540, 4505.5), (-5558, 4495)])
s.prism(P0, -9, .12, 'stonedk', top='paving')
for w in walls(P0):
    if w.n[1] < .3: s.bar(w, 0, w.len, .1, .9, -.4, .05, 'white'); s.bar(w, 0, w.len, .9, 1.0, -.5, .15, 'offwhite')
def hall(u0, u1, v0, v1, h, rise, col='teal', win=True, ff=None):
    ff = ff or f; s.box(ff, u0, u1, -2, h, v0, v1, col); s.hip(ff, u0, u1, v0, v1, h + .3, rise, 'white', over=.55)
    if win:
        for w in sides(ff, u0, u1, v0, v1): s.windows(w, 1.1, 1, 3, 3.3, 1.1, 1.7, margin=1.5, shutter='green', frame='white')
hall(-24.5, 23.5, -6.4, 7.2, 4.6, 3.0)                                         # the long front range
FW = Wall(f(-7.2, 8.4), f(5.6, 8.4)); s.box(f, -7.2, 5.6, -2, 4.9, 6, 8.1, 'teal')      # the curved Dutch gable with the name on it
prof = [(0, 0), (12.8, 0), (12.8, 5.1), (12.2, 5.35), (11.0, 5.5), (10.1, 6.1), (9.5, 7.0), (8.9, 7.6), (7.9, 7.9), (7.2, 8.35), (6.4, 8.55), (5.6, 8.35), (4.9, 7.9), (3.9, 7.6), (3.3, 7.0), (2.7, 6.1), (1.8, 5.5), (.6, 5.35), (0, 5.1)]
for o, t in ((0, 1), (-.5, -1)): s.face('solid', 'teal', [FW(a, y, o) for a, y in prof], FW(6.4, 3, t * 50))
for (a, y), (b, z) in zip(prof[2:], prof[3:]):
    s.face('solid', 'white', [FW(a, y, .12), FW(b, z, .12), FW(b, z, -.6), FW(a, y, -.6)], FW(6.4, 99, 0)); s.face('solid', 'white', [FW(a, y, .12), FW(b, z, .12), FW(b, z - .22, .12), FW(a, y - .22, .12)], FW(6.4, 4, 90))
for a, o in ((0, -90), (12.8, 90)): s.face('solid', 'teal', [FW(a, -1, 0), FW(a, 5.1, 0), FW(a, 5.1, -.5), FW(a, -1, -.5)], FW(a + o, 3, 0))
GL = {'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], 'Q': ['01110', '10001', '10001', '10001', '10101', '10010', '01101'], 'U': ['10001'] * 6 + ['01110'], 'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
      'I': ['111', '010', '010', '010', '010', '010', '111'], 'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], '1': ['010', '110', '010', '010', '010', '010', '111'], '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
      '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'], '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110']}
def text(w, t, a, y, px, mat):
    n = sum(len(GL[c][0]) + 1 for c in t) - 1; x = a - n * px / 2
    for c in t:
        for r, row in enumerate(GL[c]):
            k = 0
            while k < len(row):
                if row[k] == '1':
                    e = k
                    while e < len(row) and row[e] == '1': e += 1
                    s.panel(w, x + k * px, x + e * px, y - (r + 1) * px, y - r * px, mat, .05); k = e
                else: k += 1
        x += (len(GL[c][0]) + 1) * px
text(FW, 'AQUARIUM', 6.4, 6.55, .135, 'white'); text(FW, '1926', 6.4, 5.35, .085, 'white'); disc(s, FW, 6.4, 7.45, .5, 'white', .05); disc(s, FW, 6.4, 7.45, .38, 'tealdk', .09)
s.face('solid', 'white', [FW(-.3, 3.9, .02), FW(13.1, 3.9, .02), FW(13.1, 3.2, 2.5), FW(-.3, 3.2, 2.5)], FW(6, 99, 0)); s.face('solid', 'orange', [FW(-.3, 3.8, .02), FW(13.1, 3.8, .02), FW(13.1, 3.05, 2.5), FW(-.3, 3.05, 2.5)], FW(6, -99, 0))
s.bar(FW, -.3, 13.1, 2.95, 3.25, 2.4, 2.55, 'orange')
for a in (0, 4.2, 8.6, 12.8): s.bar(FW, a - .12, a + .12, 0, 3.1, 2.2, 2.44, 'orange')
for a in (1.8, 6.4, 11): s.window(FW, a, .3 if a == 6.4 else 1.0, 1.9 if a == 6.4 else 1.3, 2.3 if a == 6.4 else 1.5, glass='dark', sill=a != 6.4)
s.box(f, 8.5, 12, 6.5, 8.3, -2, 1.5, 'white'); s.hip(f, 8.5, 12, -2, 1.5, 8.5, .8, 'white', over=.3, steps=2)      # roof lantern
PL = Wall(f(-23, 9.7), f(-9, 9.7))                                              # planters along the road, flowers and palms
for a, b in ((0, 14), (30.5, 42)): s.bar(PL, a, b, -1, .75, -1.6, 0, 'white'); s.bar(PL, a + .2, b - .2, .75, .85, -1.4, -.2, 'moat'); [bush(s, *PL(a + 1 + k * 1.5, 0, -.8)[::2], .6, .5, ('flower', 'bushlt', 'white')[k % 3]) for k in range(int((b - a - 1) / 1.5))]
for a in (3, 11, 33, 40): palm(s, *PL(a, 0, -.8)[::2], .7, 4.6)
# behind it, on the harbour: the natural history museum, zoo houses, the netted aviary, the flamingo and seal pools
g = frame(-13.5, *L(O, [(-5486.5, 4477)])[0]); hall(-9.6, 9.6, -4.2, 4.2, 6.6, 2.4, 'offwhite', ff=g)
g = frame(-13.5, *L(O, [(-5537, 4470)])[0]); hall(-6.5, 6.5, -4.2, 4.2, 3.4, 2.0, 'offwhite', ff=g)
g = frame(76, *L(O, [(-5546, 4490)])[0]); hall(-10, 9, -5, 5, 3.6, 2.2, 'teal', ff=g)
g = frame(-8, *L(O, [(-5461.5, 4472)])[0]); hall(-8, 8, -3.2, 3.2, 3.4, 1.8, 'tealdk', ff=g)
c = L(O, [(-5514.8, 4465.7)])[0]; r = 8                                       # aviary: poles, ribs and rings under a pale net
s.turned(c, [(r + .4, -8), (r + .4, .5)], 'white', 12)
for k in range(12):
    a = 2 * math.pi * k / 12; q = lambda t: (c[0] + r * math.cos(t * math.pi / 2) * math.cos(a), .5 + 7.5 * math.sin(t * math.pi / 2), c[1] + r * math.cos(t * math.pi / 2) * math.sin(a))
    for i in range(4): s.rod(q(i / 4), q((i + 1) / 4), .07, 'net', 4, 'solid')
for t in (.25, .5, .75): R_ = r * math.cos(t * math.pi / 2); y = .5 + 7.5 * math.sin(t * math.pi / 2); s.turned(c, [(R_ - .05, y - .05), (R_ + .05, y - .05), (R_ + .05, y + .05), (R_ - .05, y + .05)], 'net', 12, lid=False)
for k in range(6): bush(s, c[0] + 4.5 * math.cos(k * 1.05), c[1] + 4.5 * math.sin(k * 1.05), .5, 1.2, 'bush' if k % 2 else 'bushlt')
palm(s, *c, .5, 4.2)
def pond(x, z, a, b, rim='rock'):
    c = L(O, [(x, z)])[0]; el = lambda k: [(c[0] + (a + k) * math.cos(2 * math.pi * i / 18) * (1 + .1 * math.sin(i * 2.2)), c[1] + (b + k) * math.sin(2 * math.pi * i / 18) * (1 + .1 * math.sin(i * 1.7))) for i in range(18)]
    s.prism(el(.6), 0, .35, rim); s.prism(el(0), .3, .4, 'pool'); return c
c = pond(-5522, 4487.5, 7, 4.6)
for k in range(18):                                                           # flamingos
    a = k * 2.4; r = 2 + (k % 5) * 1.05; x, z = c[0] + r * math.cos(a), c[1] + r * .62 * math.sin(a); d = (math.cos(k * 1.9), math.sin(k * 1.9))
    s.rod((x, .3, z), (x, 1.05, z), .025, 'flamingo', 4); s.turned((x, z), [(.08, .95), (.26, 1.12), (.22, 1.32), (.05, 1.42)], 'flamingo', 7)
    s.rod((x + d[0] * .15, 1.25, z + d[1] * .15), (x + d[0] * .34, 1.75, z + d[1] * .34), .045, 'flamingo', 5); s.rod((x + d[0] * .3, 1.75, z + d[1] * .3), (x + d[0] * .52, 1.64, z + d[1] * .52), .06, 'flamingo', 5)
c = L(O, [(-5503.5, 4477.5)])[0]; s.turned(c, [(4.6, -.5), (4.6, 1.0), (4.1, 1.0), (4.1, .7)], ['white', 'offwhite', 'white'], 20, lid=False); s.turned(c, [(4.2, .7), (4.15, .72)], 'pool', 20)            # the seal pool
s.turned((c[0] + 1, c[1] - .5), [(1.2, .6), (1.0, 1.1), (.3, 1.4)], 'rock', 7); [s.turned((c[0] + dx, c[1] + dz), [(.2, 1.1), (.24, 1.35), (.05, 1.75)], 'metal', 7) for dx, dz in ((.8, -.3), (1.5, -.9))]
x, z = f(15.5, 9.6)                                                            # the bronze fish out in front
g = Wall((x - 2.2, z), (x + 2.2, z))                                          # nose to the right, leaping
fish = [(4.1, 3.1), (3.6, 3.45), (2.8, 3.55), (2.3, 3.95), (1.7, 3.35), (1.0, 2.75), (.1, 3.0), (.45, 2.3), (.3, 1.5), (1.0, 1.95), (1.9, 1.75), (2.4, 1.35), (2.7, 1.8), (3.5, 2.3), (3.9, 2.75)]
for o, e in ((.32, 9), (-.32, -9)): s.face('solid', 'bronze', [g(a, y, o) for a, y in fish], g(2, 2, e))
for (a, y), (b, h) in zip(fish, fish[1:] + fish[:1]): s.add('solid', 'bronze', [g(a, y, .32), g(b, h, .32), g(b, h, -.32), g(a, y, -.32)], [(0, 1, 2, 3), (3, 2, 1, 0)])
for o in (.36, -.36): s.turned(g(3.4, 0, o)[::2], [(.09, 2.9), (.09, 3.06)], 'dial', 8, layer='fine')
s.turned((x, z), [(1.3, 0), (1.0, .8), (.5, 1.4)], 'rock', 7)
for x, z, r in ((-5527, 4497, 1.4), (-5517, 4497.5, 1.2), (-5532, 4490, 1.5), (-5512, 4484, 1.1), (-5530, 4481, 1.3), (-5473, 4486, 1.1), (-5455, 4482, 1.3), (-5510, 4492, 1.2)): bush(s, *L(O, [(x, z)])[0], .1, r, 'bush' if r > 1.2 else 'bushlt')
for x, z, h in ((-5529, 4494, 6), (-5514, 4495.5, 5), (-5530, 4484, 6.5), (-5470, 4483, 5.5), (-5454, 4490, 6), (-5552, 4476, 5)): palm(s, *L(O, [(x, z)])[0], .1, h)
s.flush()
here = os.path.dirname(os.path.abspath(__file__))
kit.export(os.path.join(here, '..', '..', 'js', 'models', 'town.js'), os.path.join(here, 'town.blend'), 'tools/blender/town.py')
