"""Bermuda landmarks: Gibbs Hill and St David's lighthouses, the Hamilton Princess, the Southampton Princess, City Hall,
the Sessions House, the Cathedral and Fort St Catherine.
Plans follow the OpenStreetMap footprints (metres from the footprint centre, x east, z south); the elevations are read off photographs.
Each building stands on y = 0; js/landmarks.js puts it on the island (positions and ground levels are there).

    blender -b -P tools/blender/landmarks.py      (or: python tools/blender/landmarks.py with the bpy module)"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from arch import Site, Wall, walls, frame, sides, offset, ccw

kit.reset()
for n, c in dict(white=0xffffff, offwhite=0xe2e2e0, pink=0xeda9a8, pinkdk=0xd98e8e, pinklt=0xf3bfbc, red=0xa93a40, stone=0xc3c1bb, stonedk=0x9d9b95,
                 cream=0xeae4d8, terra=0xb06a56, roofbrown=0x93807a, metal=0x6b7076, bronze=0x4d7565, grass=0x6f9a45, concrete=0xb9b7b0,
                 wood=0x7a4a2c).items():
    kit.mat(n, c, 0.0, 0.8)
kit.mat('glass', 0x2b3f52, kind='glass'); kit.mat('dark', 0x1c232b, kind='glass'); kit.mat('dial', 0xf4f1e6, kind='glass')
kit.mat('lens', 0xfff0b0, kind='glass'); kit.mat('lantern', 0x7fa3b5, kind='glass')
F0 = frame()

def ring_rail(s, c, r, y, mat, h=1.05, n=32, posts=True):
    s.turned(c, [(r - .05, y + h - .1), (r + .05, y + h - .1), (r + .05, y + h), (r - .05, y + h)], mat, n, lid=False)
    s.turned(c, [(r + .02, y + h * .5), (r + .02, y + h * .5 + .05)], mat, n, lid=False, layer='fine')
    for k in range(n * 2 if posts else 0):
        a = 2 * math.pi * k / (n * 2)
        x, z = c[0] + r * math.cos(a), c[1] + r * math.sin(a)
        s.rod((x, y, z), (x, y + h, z), .03, mat, 4)

def lantern(s, r, y, h, n, dome, mat='white', rise=1.3):
    """glazed lantern room: lens inside, astragals, dome and vent ball."""
    s.turned((0, 0), [(r + .1, y - .7), (r + .1, y)], mat, n)
    s.turned((0, 0), [(r - .12, y), (r - .12, y + h)], 'lantern', n, lid=False, layer='glass')
    for k in range(n):
        a = 2 * math.pi * k / n
        x, z = r * math.cos(a), r * math.sin(a)
        s.rod((x, y, z), (x, y + h, z), .055, mat, 4, layer='solid')
    s.turned((0, 0), [(r + .03, y + h * .5 - .04), (r + .03, y + h * .5 + .04)], mat, n, lid=False, layer='fine')
    s.turned((0, 0), [(r + .3, y + h), (r + .3, y + h + .2), (r * .93, y + h + rise * .42), (r * .62, y + h + rise * .78), (r * .22, y + h + rise), (.22, y + h + rise), (.3, y + h + rise + .3), (.05, y + h + rise + .6)], dome, n)

# ============================================================================================ Gibbs Hill (1846, cast iron, 36 m)
s = Site('gibbs')
R = lambda y: 2.05 + 1.7 * (1 - y / 28.5) ** 1.25
ys = [28.5 * k / 9 for k in range(10)]
s.turned((0, 0), [(4.1, -4), (4.1, .35), (R(0), .35)] + [(R(y), y) for y in ys[1:]], 'white', 32, lid=False)
for y in ys[1:]:                                                             # the flanged joints between the courses of iron plates
    s.turned((0, 0), [(R(y) + .005, y - .05), (R(y) + .05, y - .05), (R(y) + .05, y + .05), (R(y) + .005, y + .05)], 'offwhite', 32, lid=False, layer='fine')
for c in range(9):
    for k in range(8):
        a = 2 * math.pi * (k + .5 * (c % 2)) / 8
        y0, y1 = ys[c] + .05, ys[c + 1] - .05
        V = []
        for y, da in ((y0, -.008), (y0, .008), (y1, .008), (y1, -.008)):
            r = R(y) + .03; V.append((r * math.cos(a - da), y, r * math.sin(a - da)))
        s.add('fine', 'offwhite', V, [(0, 1, 2, 3)])
s.turned((0, 0), [(R(28.5), 28.5), (2.25, 29.0), (2.75, 29.8), (3.3, 30.5), (3.3, 30.75)], 'white', 32)                 # flared gallery
ring_rail(s, (0, 0), 3.2, 30.75, 'white', 1.1, 32)
lantern(s, 1.95, 31.8, 2.3, 12, 'white', rise=1.0)
s.turned((0, 0), [(2.0, 30.7), (2.0, 31.2)], 'white', 24)
s.rod((0, 35.5, 0), (0, 36.3, 0), .18, 'white', 8, 'solid')                 # the radar scanner on top
f = frame(28)
s.box(f, -2.0, 2.0, 36.25, 36.65, -.18, .18, 'white', bottom=True)
s.rod((1.2, 35.0, -.8), (1.2, 38.2, -.8), .035, 'white')
for c in range(8):                                                           # small square windows spiralling up
    for k in range(4):
        y = ys[c] + 2.1; a = math.pi / 2 * k + (math.pi / 4 if c % 2 else 0)
        n = (math.cos(a), math.sin(a)); r = R(y) + .02
        w = Wall((n[0] * r + n[1] * .5, n[1] * r - n[0] * .5), (n[0] * r - n[1] * .5, n[1] * r + n[0] * .5))
        s.window(w, .5, y, .5, .55, sill=False, glass='dark', surround=.1)
w = Wall((-.8, R(1) + .1), (.8, R(1) + .1))
s.bar(w, .1, 1.5, 0, 2.6, -.6, .12, 'white'); s.window(w, .8, .1, .9, 1.6, glass='dark', arch=True, sill=False, out=.16)
# the keepers' cottage, the flat-roofed store and the link between them
def cottage(s, f, u0, u1, v0, v1, h, shutter, gable=False, rise=1.9, floors=1):
    s.box(f, u0, u1, -4, h, v0, v1, 'white')
    s.hip(f, u0, u1, v0, v1, h + .3, rise, 'white', over=.45)
    for w in sides(f, u0, u1, v0, v1):
        s.windows(w, .9, floors, 3.0, 2.9, .95, 1.35, margin=1.6, shutter=shutter)
f = frame(-15.4, 17.2, -.5)
cottage(s, f, -5.6, 5.6, -11.4, 1.0, 6.0, None, floors=2)
cottage(s, f, -4.6, 5.6, 1.0, 11.4, 3.4, None)
s.box(f, -3.2, -2.0, 3, 9.6, -6, -4.8, 'white'); s.box(f, -3.4, -1.8, 9.4, 9.7, -6.2, -4.6, 'white', bottom=True)
f = frame(-78, -8.2, -1.5)
s.box(f, -3.7, 3.7, -4, 3.5, -2.1, 2.1, 'white'); s.box(f, -3.9, 3.9, 3.3, 3.6, -2.3, 2.3, 'white', bottom=True); s.box(f, -3.6, 3.6, 3.6, 3.95, -2, 2, 'white')
for w in sides(f, -3.7, 3.7, -2.1, 2.1):
    s.windows(w, 1.5, 1, 3, 1.6, .7, .9, margin=1.0)
s.flush()

# ============================================================================================ St David's (1879, limestone, octagonal, red band)
s = Site('stdavid')
R = lambda y: 3.25 - 1.2 * y / 13.4
P8 = math.pi / 8
s.turned((0, 0), [(3.7, -4), (3.7, .5), (R(.5), .5), (R(6.0), 6.0)], 'white', 8, lid=False, phase=P8)
s.turned((0, 0), [(R(6.0) + .02, 6.0), (R(10.6) + .02, 10.6)], 'red', 8, lid=False, phase=P8)
s.turned((0, 0), [(R(10.6) + .02, 10.6), (2.75, 11.1), (2.75, 11.3), (R(11.3), 11.3)], 'red', 8, lid=False, phase=P8)
s.turned((0, 0), [(R(11.3), 11.3), (R(12.9), 12.9), (2.5, 13.2), (2.95, 13.6), (2.95, 13.9)], 'white', 8, phase=P8)
ring_rail(s, (0, 0), 2.8, 13.9, 'white', 1.0, 16)
s.turned((0, 0), [(1.6, 13.9), (1.6, 14.3)], 'white', 16)
lantern(s, 1.5, 14.9, 1.75, 10, 'offwhite', rise=.95)
s.rod((0, 18, 0), (0, 19.2, 0), .04, 'metal')
for k in range(4):
    a = math.pi / 2 * k
    for y in (2.6, 7.4, 11.75):
        n = (math.cos(a), math.sin(a)); r = R(y) * math.cos(P8) + .03
        # the wall leans in: sit the window on the lower edge
        w = Wall((n[0] * r + n[1] * .5, n[1] * r - n[0] * .5), (n[0] * r - n[1] * .5, n[1] * r + n[0] * .5))
        s.window(w, .5, y, .55, .8 if y < 11 else .5, sill=False, glass='dark')
w = Wall((-.8, 3.1), (.8, 3.1))
s.bar(w, .05, 1.55, -1, 2.7, -.8, .15, 'white'); s.window(w, .8, .1, .95, 1.7, glass='red', arch=True, sill=False, out=.18, frame='offwhite')
f = frame(-24, 1.8, 9.1)                                                     # flat-roofed entrance range beside the tower
s.box(f, -3.6, 3.6, -4, 3.6, -6.5, 3.4, 'white'); s.box(f, -3.8, 3.8, 3.4, 3.75, -6.7, 3.6, 'white', bottom=True)
for w in sides(f, -3.6, 3.6, -6.5, 3.4):
    s.windows(w, 1.1, 1, 3, 2.3, .85, 1.25, margin=1.2, shutter='red')
f = frame(-25.8, -14.2, 6)                                                   # the keeper's house: white with red shutters
cottage(s, f, -5, 5, -4.7, 4.7, 6.2, 'red', floors=2, rise=1.8)
s.box(f, 2.6, 3.5, 5, 9.2, -3, -2.1, 'white')
s.flush()

# ============================================================================================ Hamilton Princess ("the Pink Palace")
s = Site('hamprincess')
f = frame(1.4)
def pediment_wing(u0, u1, v0, v1, h, rise, floors, front='v1', skirt=8):
    s.box(f, u0, u1, -skirt, h, v0, v1, 'pink')
    s.gable(f, u0, u1, v0, v1, h, rise, 'white', 'pink', along='v', over=.7, thick=.45)
    S, E, N, W = sides(f, u0, u1, v0, v1)
    for w in (S, E, N, W):
        s.windows(w, 1.2, floors, 3.25, 3.5, 1.15, 1.75, margin=2.0)
        s.bar(w, 0, w.len, 3.95, 4.2, 0, .14, 'white')
    for w in (S, N):                                                         # cornice across the foot of the pediment, round window in it
        s.bar(w, -.5, w.len + .5, h - .1, h + .25, 0, .45, 'white')
        c, y = w.len / 2, h + rise * .42
        for r, m, o in ((1.05, 'white', .05), (.72, 'glass', .09)):
            s.add('glass', m, [w(c + r * math.cos(2 * math.pi * k / 16), y + r * math.sin(2 * math.pi * k / 16), o) for k in range(16)], [tuple(range(16))])
pediment_wing(-60, -37, 3, 26.4, 16.8, 5.2, 5)                               # the harbour front
pediment_wing(-63.5, -43, -26, 3, 15.6, 4.6, 4)
for u in (-50.5, -46.5):                                                     # its pair of big chimneys
    s.box(f, u - 1, u + 1, 15, 24.4, 1.5, 3.8, 'pinkdk'); s.box(f, u - 1.25, u + 1.25, 24.2, 24.7, 1.25, 4.05, 'white', bottom=True)
s.box(f, -44, 9, -8, 14.6, -42, -23, 'pink')                                 # the long link behind the garden
s.gable(f, -44, 9, -42, -23, 14.6, 4.6, 'white', 'pink', along='u', over=.7, thick=.45)
S, E, N, W = sides(f, -44, 9, -42, -23)
for w in (S, N):
    s.windows(w, 1.2, 4, 3.3, 3.45, 1.15, 1.75, margin=2.2)
    s.bar(w, 0, w.len, 3.95, 4.2, 0, .14, 'white')
pediment_wing(-41, -25, -24, -14, 14.6, 4.0, 4)                              # second, smaller pediment facing the garden
s.box(f, -18, -16.4, 14, 21.6, -33.5, -31.9, 'pinkdk'); s.box(f, -18.2, -16.2, 21.4, 21.8, -33.7, -31.7, 'white', bottom=True)
D = [(-6.5, -21), (8.2, 24.5), (25.6, 18.9), (10.9, -26.6)]                  # the balcony wing: seven levels, arches along the top
y = s.balconies(D, 0, 6, 3.15, 'pink', 'pinkdk', 'white', 8, solid_under=15, bay=4.1)
s.slab_roof(D, y + .45, 'white', over=.7, rise=1.0, inset=3.5)
g = frame(-17.9 + 90, 9.5, -1)
s.box(g, -21, -15.5, y, y + 4.2, -3.5, 3.5, 'pink'); s.box(g, 6, 16, y, y + 3.4, -4, 4, 'pink')
s.box(g, -21.2, -15.3, y + 4.1, y + 4.4, -3.7, 3.7, 'white', bottom=True); s.box(g, 5.8, 16.2, y + 3.3, y + 3.6, -4.2, 4.2, 'white', bottom=True)
c = (17, 38.5); n = 20; r = 13.6                                             # the round harbour restaurant: tall arched windows, conical roof
s.turned(c, [(r, -9), (r, 5.4)], 'pinklt', n, lid=False)
s.turned(c, [(r + 1.5, 5.2), (r + 1.5, 5.7), (r * .62, 7.6), (r * .12, 9.4), (.4, 9.7), (.2, 10.8)], 'white', n)
s.turned(c, [(r, 5.2), (r + 1.5, 5.2)], 'white', n, lid=False)
for k in range(n):
    p = [(c[0] + r * math.cos(2 * math.pi * (k + i) / n), c[1] + r * math.sin(2 * math.pi * (k + i) / n)) for i in (1, 0)]
    w = Wall(*p)
    s.window(w, w.len / 2, .5, 2.5, 2.4, arch=True, sill=False, surround=.18)
for P, h, fl in (([(27, -20), (37.5, -25), (45, -15.7), (37, -9), (41, -3), (47, -1), (55, -5.6), (67, 9.8), (61.5, 13), (51.5, 9.5), (44, 12.5), (28, 19), (15, -13)], 6.2, 1),
                 ([(44.7, 13.7), (57.2, 12.6), (66, 21), (67.5, 34), (59.5, 42.6), (33, 45), (30, 30)], 5.4, 1),
                 ([(-111.6, -21.5), (-65, -20.7), (-65, -1), (-99, -2), (-108.9, 17.9), (-127, 9.2)], 9.6, 3)):
    s.prism(P, -9, h, 'pinklt' if fl == 1 else 'pink')
    s.slab_roof(P, h + .4, 'white', over=.8, rise=1.7, inset=3.6)
    for w in walls(P):
        if fl == 1: s.windows(w, .5, 1, 3, 3.6, 1.7, 2.3, margin=1.9, arch=True, sill=False)
        else: s.windows(w, 1.0, 3, 3.1, 3.4, 1.15, 1.6, margin=1.8)
T = [(-65, 26.4), (2.5, 26.4), (3.5, 46), (-63, 46)]                         # harbour terrace, balustrade, quay
s.prism(T, -9, .3, 'pinkdk', top='offwhite')
for w in walls(T):
    if w.len > 30 and w.n[1] > .5:
        s.balustrade(w, .3, w.len - .3, .3, 'white')
        s.windows(w, -3.9, 1, 3, 5.2, 2.6, 2.6, margin=3, sill=False)
s.prism([(-68, 45), (5, 45), (5, 58), (-68, 53)], -9, -3.2, 'concrete')
for u, v, r in ((-28, 37, 4.2), (-20, 38.5, 3.6), (-12, 36.5, 3.2)):          # marquees on the terrace
    s.turned((u, v), [(r, 2.6), (r, 3.1), (r * .5, 3.9), (r * .16, 5.4), (.05, 6.1)], 'white', 8, phase=P8)
    for k in range(4):
        a = math.pi / 2 * k + P8
        s.rod((u + r * .92 * math.cos(a), .3, v + r * .92 * math.sin(a)), (u + r * .92 * math.cos(a), 2.7, v + r * .92 * math.sin(a)), .06, 'white', 5)
for u in (-36, -5): s.rod((u, .3, 44.5), (u, 13, 44.5), .07, 'white', 6, 'solid')
s.flush()

# ============================================================================================ Southampton Princess (1972, on the hilltop)
s = Site('southampton')
M = [(-40.5, 58.8), (-14.2, 64.6), (-6.5, 34.4), (15.7, 11.2), (40.8, -6.8), (50.8, -18.3), (75.2, -25.7), (68.2, -51.4), (36.6, -41.4), (14.8, -18.2),
     (2.4, -30.2), (-21.7, -52.1), (-83.7, -66.7), (-91.0, -39.5), (-34.6, -23.6), (-12.4, -2.1), (-33.5, 21.4)]
y = s.balconies(M, 0, 6, 3.2, 'pink', 'pinkdk', 'white', 12, bay=4.3)
s.slab_roof(M, y + .55, 'white', over=.9, rise=1.6, inset=4.5, fascia=.7)
for u, v, a, b in ((3, -9, 7, 5), (-26, 46, 5, 4), (-72, -52, 5, 4), (58, -36, 5, 4)):   # lift and plant rooms
    f = frame(40 if u == 3 else 15, u, v)
    s.box(f, -a, a, y + 1, y + 6.2, -b, b, 'pink'); s.box(f, -a - .3, a + .3, y + 6, y + 6.5, -b - .3, b + .3, 'white', bottom=True)
for P, h in (([(18, 9.6), (36, 11.5), (54, 28), (67.2, 14.4), (41.5, -7.2)], 7.4), ([(15.6, 11.5), (15.6, 30.9), (25.4, 39.2), (35.3, 30.3), (35.8, 12)], 5.4),
             ([(-101.7, -13.4), (-85, -30.2), (-66.9, -12.9), (-58.4, -21.4), (-46.1, -10.5), (-34.6, -23.2), (-13, -2), (-33.5, 21.8), (-37.6, 37.1), (-62.7, 13.4), (-79.2, -2), (-84, 3.3)], 6.6)):
    s.prism(P, -12, h, 'pinklt'); s.slab_roof(P, h + .4, 'white', over=.8, rise=1.2, inset=3)
    for w in walls(P):
        s.windows(w, .5, 1, 3, 4.0, 2.2, 2.6, margin=2.2, arch=True, sill=False)
f = frame(40, 40, 31)                                                        # entrance canopy
s.box(f, -9, 9, 4.6, 5.4, -6, 6, 'white', bottom=True)
for u in (-8, 8):
    for v in (-5, 5): s.box(f, u - .5, u + .5, -8, 4.6, v - .5, v + .5, 'pink')
s.flush()

# ============================================================================================ City Hall (Wil Onions, 1960)
s = Site('cityhall')
f = frame(-2.1)
s.box(f, -20.3, -4.2, -4, 9.4, -15.5, 22.9, 'white'); s.hip(f, -20.3, -4.2, -15.5, 22.9, 9.8, 3.6, 'white', over=.6)
s.box(f, 18.3, 32, -4, 9.4, -15.5, 18.9, 'white'); s.hip(f, 18.3, 32, -15.5, 18.9, 9.8, 3.4, 'white', over=.6)
s.box(f, -4.2, 18.3, -4, 8.7, 0, 12.4, 'white'); s.gable(f, -4.2, 18.3, 0, 14, 9.6, 2.6, 'white', 'white', along='u', over=.1)
s.box(f, 31, 36, -4, 6.6, -14.5, 7.5, 'white'); s.hip(f, 32, 36, -14.5, 7.5, 6.8, 1.5, 'white', over=.4)
s.box(f, -24.3, -20, -4, 6.6, 4.8, 15.3, 'white'); s.hip(f, -24.3, -20, 4.8, 15.3, 6.8, 1.5, 'white', over=.4)
s.box(f, 1.5, 18.3, 7.8, 9.6, 12.2, 16, 'white', bottom=True); s.box(f, 1.3, 18.5, 9.5, 9.9, 12, 16.4, 'white', bottom=True)   # portico
for k in range(6): s.box(f, 2.2 + k * 3.03, 2.9 + k * 3.03, 0, 7.9, 15.1, 15.8, 'white')
for k in range(5): s.box(f, 1.2 - .25 * k, 18.4 - .1 * k, -4, .75 - .15 * k, 12, 16.4 + .45 * k, 'offwhite')                # steps
w = Wall(f(1.5, 12.4), f(18.3, 12.4))
for k in range(5):
    s.window(w, 2.55 + k * 3.03, .8, 1.3, 3.4, glass='wood' if k == 2 else 'glass', sill=False)
    s.window(w, 2.55 + k * 3.03, 5.6, 1.2, 1.2)
w = Wall(f(1.5, 16), f(18.3, 16))
kit_len = w.len
s.panel(w, 3.4, 13.4, 8.55, 8.85, 'dark', .04, 'fine')
S, E, N, W = sides(f, -20.3, -4.2, -15.5, 22.9)
for k in range(4): s.window(S, 4.6 + k * 2.1, 2.2, 1.0, 3.8)
s.panel(S, 7.2, 8.6, 7.1, 8.6, 'lantern', .05)
s.windows(W, 1.6, 2, 3.8, 4.2, 1.1, 1.7, margin=8); s.windows(N, 1.6, 2, 3.8, 3.6, 1.1, 1.7)
S2, E2, N2, W2 = sides(f, 18.3, 32, -15.5, 18.9)
for k in range(3):
    s.window(S2, 4.2 + k * 2.65, 1.7, 1.25, 3.0)
    s.face('fine', 'white', [S2(3.3 + k * 2.65, 5.1, .16), S2(5.1 + k * 2.65, 5.1, .16), S2(4.2 + k * 2.65, 6.2, .16)], S2(5, 5, 9))
s.windows(E2, 1.6, 2, 3.8, 4.2, 1.1, 1.7, margin=9); s.windows(N2, 1.6, 2, 3.8, 3.6, 1.1, 1.7)
for w in (S, S2):                                                            # quoins
    for k in range(11):
        l = .95 if k % 2 else .6
        for a0, a1 in ((0, l), (w.len - l, w.len)): s.bar(w, a0, a1, .2 + k * .84, .2 + k * .84 + .62, 0, .1, 'offwhite', 'fine')
tw = (-4.3, 1.5, 13.7, 19.5)                                                 # the tower, 27 m to the top of the vane
s.box(f, *tw[:2], -4, 20.2, *tw[2:], 'white')
s.box(f, tw[0] - .35, tw[1] + .35, 20.0, 20.5, tw[2] - .35, tw[3] + .35, 'white', bottom=True)
s.box(f, tw[0] - .7, tw[1] + .7, 20.5, 21.0, tw[2] - .7, tw[3] + .7, 'white', bottom=True)
s.box(f, tw[0] + .7, tw[1] - .7, 21, 21.9, tw[2] + .7, tw[3] - .7, 'white')
c = f((tw[0] + tw[1]) / 2, (tw[2] + tw[3]) / 2)
s.turned(c, [(1.5, 21.9), (1.5, 22.3), (1.05, 22.5), (1.05, 24.0), (1.45, 24.1), (.9, 24.9), (.25, 25.5), (.1, 26.6)], 'bronze', 8, phase=P8)
s.turned(c, [(1.08, 22.7), (1.08, 23.8)], 'dark', 8, lid=False, layer='glass', phase=P8)
s.rod((c[0], 26, c[1]), (c[0], 28.6, c[1]), .07, 'bronze', 6, 'solid')
g = frame(20, *c)                                                            # the Sea Venture weather vane
s.prism([g(-1.3, -.06), g(1.4, -.06), g(1.4, .06), g(-1.3, .06)], 27.7, 28.0, 'bronze', bottom=True)
for u, hh in ((-.7, 1.0), (.1, 1.3), (.8, .8)): s.prism([g(u - .3, -.04), g(u + .3, -.04), g(u + .3, .04), g(u - .3, .04)], 28.0, 28.0 + hh, 'bronze', layer='fine')
def dial(s, w, a, y, r, ring='dark', face='dial', n=24, out=.05):
    disc = lambda rr, o, m: s.add('glass', m, [w(a + rr * math.cos(2 * math.pi * k / n), y + rr * math.sin(2 * math.pi * k / n), o) for k in range(n)], [tuple(range(n))])
    disc(r, out, ring); disc(r * .87, out + .04, face)
    for k in range(12):
        t = math.pi / 6 * k; q = lambda rr, d: w(a + rr * math.sin(t) + d * math.cos(t), y + rr * math.cos(t) - d * math.sin(t), out + .08)
        s.add('fine', 'metal', [q(r * .62, -.05 * r), q(r * .62, .05 * r), q(r * .8, .05 * r), q(r * .8, -.05 * r)], [(3, 2, 1, 0), (0, 1, 2, 3)])
    for t, l in ((math.radians(60), .72), (math.radians(-54), .5)):          # ten past ten
        q = lambda rr, d: w(a + rr * math.sin(t) + d * math.cos(t), y + rr * math.cos(t) - d * math.sin(t), out + .1)
        s.add('glass', 'dark', [q(-.1 * r, -.05 * r), q(-.1 * r, .05 * r), q(l * r, .04 * r), q(l * r, -.04 * r)], [(3, 2, 1, 0), (0, 1, 2, 3)])
TS, TE, TN, TW = sides(f, *tw)
dial(s, TS, TS.len / 2, 16.9, 1.6)
for w in (TW, TE, TN):
    for y in (11, 14.2, 17.4): s.window(w, w.len / 2, y, .5, 1.5, glass='dark', sill=False)
s.flush()

# ============================================================================================ Sessions House (clock tower 1887)
s = Site('sessions')
f = frame(-4.2)
s.box(f, -15.8, 13.5, -5, 10.2, -17, 6.5, 'cream')
s.hip(f, -15.2, 12.9, -16.4, 4.5, 10.4, 3.0, 'white', over=0)
S, E, N, W = sides(f, -15.8, 13.5, -17, 6.5)
for w in (E, N, W):
    s.windows(w, 1.1, 2, 5.0, 3.6, 1.2, 2.2, margin=2.2, arch=True, frame='terra')
    for y in (4.95, 9.5): s.bar(w, 0, w.len, y, y + .4, 0, .22, 'terra')
    s.bar(w, 0, w.len, 9.9, 10.9, -.35, 0, 'cream')
s.box(f, -11.4, 12, -5, .1, 6, 9.9, 'cream'); s.box(f, -11.4, 12, 4.6, 5.0, 6, 9.9, 'cream', bottom=True); s.box(f, -11.4, 12, 9.4, 10.3, 6, 10.0, 'cream', bottom=True)
w = Wall(f(-11.3, 9.9), f(12, 9.9)); wi = Wall(f(-11.3, 6.5), f(12, 6.5)); L = w.len
s.arcade(w, 0, L, 7, .1, 2.9, 4.8, .5, 'cream', trim='terra', pier=.32)      # two tiers of seven arches
s.arcade(w, 0, L, 7, 5.0, 7.75, 9.5, .5, 'cream', trim='terra', pier=.32)
for y, m in ((4.75, .35), (9.35, .5)): s.bar(w, 0, L, y, y + m, 0, .3, 'terra')
s.balustrade(w, .2, L - .2, 5.05, 'terra', h=.95, pitch=.4, out=-.25, post=L / 7)
s.balustrade(w, .1, L - .1, 10.3, 'terra', h=.95, pitch=.4, out=-.1, post=L / 7)
for k in range(7):
    for y in (.6, 5.5): s.window(wi, L * (k + .5) / 7, y, 1.2, 2.5, frame='terra')
def italian_tower(u0, u1, v0, v1, stages, top, clock=None):
    """stages: (y0, y1, windows across, window height). Terracotta string courses, deep eaves, low white pyramid."""
    s.box(f, u0, u1, -5, top, v0, v1, 'cream')
    s.box(f, u0 - .3, u1 + .3, top - .9, top - .35, v0 - .3, v1 + .3, 'terra', bottom=True); s.box(f, u0 - .7, u1 + .7, top - .35, top + .1, v0 - .7, v1 + .7, 'terra', bottom=True)
    s.hip(f, u0, u1, v0, v1, top + .45, 1.9, 'white', over=.9, steps=3)
    for w in sides(f, u0, u1, v0, v1):
        for y0, y1, nw, wh in stages:
            s.bar(w, -.12, w.len + .12, y0 - .25, y0 + .1, -.05, .14, 'terra')
            p = min(1.45, (w.len - 1.2) / nw)
            for k in range(nw):
                s.window(w, w.len / 2 + (k - (nw - 1) / 2) * p, y0 + .6, p * .6, wh, glass='dark' if nw > 1 else 'glass', arch=True, frame='terra', sill=False, surround=.13)
        if clock: dial(s, w, w.len / 2, clock, 1.45, ring='terra')
italian_tower(-17.1, -11.2, 5.4, 11.4, [(5, 10, 1, 2.4), (10.4, 14.4, 3, 2.3), (14.8, 19, 3, 2.7), (22.6, 25, 4, 1.1)], 26.2, 20.8)
italian_tower(12, 19, 4.2, 11.4, [(5, 10, 2, 2.2), (10.4, 13.6, 1, 1.6), (14, 17, 5, 1.2)], 17.4)
s.rod((*[f(0, 14)[0]], 0, f(0, 14)[1]), (f(0, 14)[0], 16, f(0, 14)[1]), .08, 'white', 6, 'solid')
s.flush()

# ============================================================================================ Cathedral of the Most Holy Trinity
s = Site('cathedral')
f = frame(-4.2)
def buttress(w, a, h, d=1.3):
    s.bar(w, a - .45, a + .45, -4, h * .6, 0, d, 'stone'); s.bar(w, a - .45, a + .45, h * .6, h, 0, d * .55, 'stone')
    s.add('solid', 'cream', [w(a - .5, h * .6, d + .05), w(a + .5, h * .6, d + .05), w(a + .5, h * .6 + .9, d * .5), w(a - .5, h * .6 + .9, d * .5)], [(0, 1, 2, 3)])
def lancets(w, y, hh, n, pitch, ww=.8, a=None):
    a = w.len / 2 if a is None else a
    for k in range(n): s.window(w, a + (k - (n - 1) / 2) * pitch, y, ww, hh, arch=True, frame='cream', glass='dark')
s.box(f, -31.4, 21.8, -4, 14, -5.2, 5.2, 'stone')                            # nave and choir
s.gable(f, -31.4, 21.8, -5.2, 5.2, 14, 6.4, 'roofbrown', 'stone', along='u', over=.35)
for sgn in (-1, 1):                                                          # aisles with lean-to roofs, buttresses, clerestory
    v0, v1 = sorted((sgn * 5.2, sgn * 10.6))
    s.box(f, -31.4, 19, -4, 7.2, v0, v1, 'stone')
    q = [f(-31.8, sgn * 11), f(19.4, sgn * 11), f(19.4, sgn * 5.2), f(-31.8, sgn * 5.2)]
    s.face('solid', 'roofbrown', [(q[0][0], 7.2, q[0][1]), (q[1][0], 7.2, q[1][1]), (q[2][0], 10.0, q[2][1]), (q[3][0], 10.0, q[3][1])], (0, 99, sgn * 40))
    for u, t in ((-31.4, -1), (19, 1)):
        a, b = f(u, sgn * 10.6), f(u, sgn * 5.2)
        s.face('solid', 'stone', [(a[0], 7.2, a[1]), (b[0], 7.2, b[1]), (b[0], 9.9, b[1])], (t * 99, 8, 0))
    w = Wall(f(-31.4, 10.6), f(19, 10.6)) if sgn > 0 else Wall(f(19, -10.6), f(-31.4, -10.6))
    wc = Wall(f(-31.4, 5.2), f(21.8, 5.2)) if sgn > 0 else Wall(f(21.8, -5.2), f(-31.4, -5.2))
    for k in range(12):
        u = -29.3 + k * 4.4
        if -1.5 < u < 13: continue
        a = u + 31.4 if sgn > 0 else 19 - u; ac = u + 31.4 if sgn > 0 else 21.8 - u
        s.window(w, a, 1.8, .9, 2.7, arch=True, frame='cream', glass='dark')
        for d in (-.75, .75): s.window(wc, ac + d, 10.9, .6, 1.5, arch=True, frame='cream', glass='dark', sill=False)
        if u < 14: buttress(w, a + 2.2, 7.0)
s.box(f, .6, 11.6, -4, 13.4, -14.4, 13, 'stone')                             # transepts
s.gable(f, .6, 11.6, -14.4, 13, 13.4, 6.2, 'roofbrown', 'stone', along='v', over=.35)
TS, TE, TN, TW = sides(f, .6, 11.6, -14.4, 13)
for w in (TS, TN):
    lancets(w, 5.5, 5.4, 3, 1.9, 1.1); lancets(w, 14.6, 1.4, 1, 1)
    for a in (.45, w.len - .45): buttress(w, a, 13)
s.box(f, -17.9, -11.4, -4, 5.4, -14, 14.3, 'stone'); s.gable(f, -17.9, -11.4, -14, 14.3, 5.4, 3.6, 'roofbrown', 'stone', along='v', over=.3)     # porches
for w in sides(f, -17.9, -11.4, -14, 14.3)[::2]: s.window(w, w.len / 2, .1, 2.2, 2.6, arch=True, frame='cream', glass='wood', sill=False, surround=.3)
WW = Wall(f(-31.4, -5.2), f(-31.4, 5.2)); EW = Wall(f(21.8, 5.2), f(21.8, -5.2))
lancets(WW, 5.5, 6.4, 3, 2.1, 1.2); lancets(EW, 4.5, 7.4, 3, 2.1, 1.3); s.window(WW, 5.2, .1, 2.0, 2.4, arch=True, frame='cream', glass='wood', sill=False)
for w in (WW, EW):
    for a in (.4, w.len - .4): buttress(w, a, 14)
T = (1.4, 10.8, -4.7, 4.7); H = 35                                           # the crossing tower
s.box(f, T[0], T[1], 10, H, T[2], T[3], 'stone')
for y in (20.4, 24.4, 33.4): s.box(f, T[0] - .25, T[1] + .25, y, y + .4, T[2] - .25, T[3] + .25, 'cream', bottom=True)
s.box(f, T[0] - .4, T[1] + .4, H - .3, H + .3, T[2] - .4, T[3] + .4, 'stone', bottom=True)
for w in sides(f, *T):
    for c in (-1, 1):
        a = w.len / 2 + c * 1.9
        s.window(w, a, 25.6, 2.0, 4.8, arch=True, frame='cream', glass='dark', surround=.32)
        for d in (-.33, .33): s.bar(w, a + d - .1, a + d + .1, 25.6, 30.9, 0, .12, 'cream')
        for y in (26.6, 27.6, 28.6, 29.6): s.panel(w, a - 1, a + 1, y, y + .22, 'stonedk', .08, 'fine')
    for k in range(6): s.window(w, w.len / 2 + (k - 2.5) * 1.15, 21.4, .62, 1.7, arch=True, frame='cream', glass='dark', sill=False, surround=.12)
    for k in range(7): s.bar(w, 1.25 + k * 1.08, 1.8 + k * 1.08, H + .3, H + 1.5, -.25, .4, 'stone')
    s.bar(w, .2, w.len - .2, H + .3, H + .7, -.25, .4, 'stone')
for u in (T[0], T[1]):                                                       # octagonal corner turrets with stone spirelets
    for v in (T[2], T[3]):
        c = f(u, v)
        s.turned(c, [(1.45, 8), (1.45, 20.4), (1.25, 21), (1.25, 33.6), (1.1, 34), (1.1, 38.2), (1.35, 38.4), (1.35, 38.7), (.08, 42.6)], 'stone', 8, phase=P8)
        s.turned(c, [(1.12, 36), (1.12, 37.8)], 'stonedk', 8, lid=False, layer='fine', phase=P8)
s.flush()

# ============================================================================================ Fort St Catherine
s = Site('stcatherine')
O = [(-48.1, -24.3), (-43.8, -28), (-25.3, -16.6), (1.3, -12.9), (11.9, -18.9), (14.3, -28.9), (36.5, -32), (47.4, -21.5), (67.1, -14.3), (71.3, -9.4), (70.6, -4.9),
     (27.4, 11.7), (32, 21.6), (21.5, 36.3), (-8.2, 24.3), (-18, 27.6), (-31.2, 15.3), (-32.5, 7.9), (-52.2, -17.7), (-60, -28.3)]
s.frustum(offset(O, .9), -12, O, 10.4, 'stone')                              # battered sea walls, parapet, gun terrace
s.prism(offset(O, .25), 9.3, 9.8, 'stonedk', bottom=True)
s.prism(O, 10.4, 11.6, 'stone'); I = offset(O, -2.4)
s.prism(I, 11.0, 11.65, 'stonedk', top='grass')
for w in walls(O):                                                           # embrasures cut in the parapet line, masonry courses
    n = int(w.len / 7)
    for k in range(n): s.panel(w, (k + .5) * w.len / n - .7, (k + .5) * w.len / n + .7, 10.5, 11.6, 'dark', .04)
    for y in (3, 6): s.bar(w, 0, w.len, y, y + .12, 0, .9 * (10.4 - y) / 22.4 + .05, 'stonedk', 'fine')
K = [(-30, -9), (-4, -4), (12, -8), (22, -18), (38, -20), (44, -11), (22, 2), (20, 12), (12, 24), (-6, 14), (-20, 16), (-26, 6)]          # the upper fort
s.prism(K, 11, 15.4, 'stone', top='concrete'); s.prism(offset(K, .25), 15.0, 15.4, 'stonedk', bottom=True)
s.prism(K, 15.4, 16.4, 'stone'); s.prism(offset(K, -1.2), 15.9, 16.45, 'stonedk', top='concrete')
for w in walls(K): s.windows(w, 12.4, 1, 3, 4.5, .9, 1.3, margin=2, arch=True, frame='cream', glass='dark')
c = (-25, 6)                                                                 # the round keep on the landward side
s.turned(c, [(9.6, -4), (9.0, 11), (9.0, 17.2), (9.35, 17.4), (9.35, 18.0), (9.0, 18.0), (9.0, 19.0), (8.0, 19.0), (8.0, 18.2)], ['stone'] * 2 + ['cream'] * 3 + ['stone'] * 3, 28)
s.turned(c, [(8.0, 18.2), (3, 18.9)], 'white', 28)
for k in range(10):
    p = [(c[0] + 9.02 * math.cos(2 * math.pi * k / 10 + d), c[1] + 9.02 * math.sin(2 * math.pi * k / 10 + d)) for d in (.07, -.07)]
    w = Wall(*p); s.window(w, w.len / 2, 13.2, .8, 1.5, arch=True, frame='cream', glass='dark')
for x, z, a in ((56, -8, -20), (40, -24, -60), (8, 27, 80), (-46, -20, -130)):      # the big rifled guns, looking out to sea
    d = (math.cos(math.radians(a)), math.sin(math.radians(a)))
    s.turned((x, z), [(2.6, 11.6), (2.6, 11.85)], 'concrete', 20)
    s.box(frame(a, x, z), -1.8, 1.0, 11.8, 12.7, -.7, .7, 'metal')
    s.rod((x - d[0] * 2, 13.0, z - d[1] * 2), (x + d[0] * .6, 13.05, z + d[1] * .6), .55, 'metal', 12, 'solid')
    s.rod((x + d[0] * .5, 13.05, z + d[1] * .5), (x + d[0] * 3.4, 13.15, z + d[1] * 3.4), .33, 'metal', 12, 'solid')
s.rod((c[0], 18.5, c[1]), (c[0], 28, c[1]), .1, 'white', 6, 'solid')
s.box(frame(15, c[0], c[1]), .1, 3.0, 26.2, 27.8, -.04, .04, 'red', bottom=True)
s.flush()

here = os.path.dirname(os.path.abspath(__file__))
kit.export(os.path.join(here, '..', '..', 'js', 'models', 'landmarks.js'), os.path.join(here, 'landmarks.blend'), 'tools/blender/landmarks.py')
