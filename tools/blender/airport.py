"""L.F. Wade International Airport: the 2020 passenger terminal, the old pastel terminal and the big 1990s hangar
("the NATO hangar") on the north side. Plans follow the OpenStreetMap footprints (metres from the footprint centre,
x east, z south). The terminals' looks are read off aerial photographs; no close photo of the hangar was found, so its
walls and doors are a guess from its plan and white roof. y = 0 is the apron; js/landmarks.js places them.

    blender -b -P tools/blender/airport.py"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from arch import Site, Wall, walls, frame, sides, offset, ccw

kit.reset()
for n, c in dict(white=0xffffff, offwhite=0xe2e2e0, roof=0xdfe3e6, cream=0xe9dfc6, coral=0xe8ab94, blue=0xa9cbdc, yellow=0xecd9a4,
                 panel=0xc9d2d8, door=0x9fb2c0, steel=0x8d959c, band=0x5d8fb5, concrete=0xb9b7b0, tyre=0x3a3d42).items():
    kit.mat(n, c, 0.0, 0.8)
kit.mat('glass', 0x2f5468, kind='glass'); kit.mat('dark', 0x1c232b, kind='glass'); kit.mat('sky', 0x5f93a8, kind='glass')
kit.mat('logo', 0xffffff, kind='glass')

def quad(s, layer, mat, pts, toward): s.face(layer, mat, pts, toward)

# ============================================================================================ the new terminal
s = Site('terminal')
f = frame(67.3)                                     # u: along the building (north-north-west to south-south-east), v: towards the car park
def P(u, v, y): x, z = f(u, v); return (x, y, z)
PIER, HALL = (-124, 139, -37, -11.5), (-98, 117, -11.5, 54.5)
# cream ground floors, set back under the upper floor
s.box(f, -120, 135, -3, 4.6, -31, -11.5, 'cream')
s.box(f, -95, 114, -3, 5.6, -11.5, 50, 'cream')
for w in sides(f, -95, 114, -11.5, 50)[1:]:
    s.windows(w, 1.4, 1, 3, 7.0, 2.6, 1.8, margin=4, frame='white')
# glazed upper floors leaning outward under the roof
def ring(b, g): u0, u1, v0, v1 = b; return [f(u0 - g, v0 - g), f(u1 + g, v0 - g), f(u1 + g, v1 + g * .6), f(u0 - g, v1 + g * .6)]
def band(box, y0, ys, g0, g1, skip=()):
    """glass band; ys = roof height at the v0 and v1 edges."""
    A, Bq = ring(box, g0), ring(box, g1); c = f((box[0] + box[1]) / 2, (box[2] + box[3]) / 2)
    top = [ys[0], ys[0], ys[1], ys[1]]
    for i in range(4):
        j = (i + 1) % 4
        if i in skip: continue
        a, b, d, e = A[i], A[j], Bq[j], Bq[i]
        out = ((a[0] + b[0]) - c[0], 8, (a[1] + b[1]) - c[1])
        q = [(a[0], y0, a[1]), (b[0], y0, b[1]), (d[0], top[j], d[1]), (e[0], top[i], e[1])]
        quad(s, 'glass', 'glass', q, out)
        L = math.hypot(b[0] - a[0], b[1] - a[1]); n = max(2, int(L / 4.5))
        lerp = lambda p, r, t: [p[k] + (r[k] - p[k]) * t for k in range(3)]
        nx, nz = (b[1] - a[1]) / L, -(b[0] - a[0]) / L
        if nx * (out[0] - a[0]) + nz * (out[2] - a[1]) < 0: nx, nz = -nx, -nz
        sh = lambda p, o: (p[0] + nx * o, p[1], p[2] + nz * o)
        for k in range(n + 1):                           # mullions
            t = k / n; lo, hi = lerp(q[0], q[1], t), lerp(q[3], q[2], t)
            s.rod(sh(lo, .12), sh(hi, .12), .07, 'white', 4)
        for t in (.36, .7):                              # the white fins that run round the building
            lo0, lo1 = lerp(q[0], q[3], t), lerp(q[1], q[2], t)
            s.rod(sh(lo0, .25), sh(lo1, .25), .16, 'white', 4, 'solid')
band(PIER, 4.6, (12.4, 10.2), -3.0, 0.4, skip=(2,))
band(HALL, 5.6, (10.4, 14.2), -2.5, 0.6, skip=(0,))
for box, y in ((PIER, 4.6), (HALL, 5.6)):                # floor edge
    s.prism(ring(box, -2.6), y - .3, y + .35, 'white', bottom=True)
def roof(u0, u1, v0, v1, h0, h1, t0=.7):
    """one flat roof plane with a deep fascia; h0, h1 = heights at v0 and v1."""
    q = [P(u0, v0, h0), P(u1, v0, h0), P(u1, v1, h1), P(u0, v1, h1)]
    s.face('solid', 'roof', q, P((u0 + u1) / 2, (v0 + v1) / 2, 99))
    s.face('solid', 'offwhite', [(a, y - t0, z) for a, y, z in q], P((u0 + u1) / 2, (v0 + v1) / 2, -99))
    c = P((u0 + u1) / 2, (v0 + v1) / 2, 0)
    for i in range(4):
        a, b = q[i], q[(i + 1) % 4]; m = [(a[k] + b[k]) / 2 for k in range(3)]
        s.face('solid', 'white', [(a[0], a[1] - t0, a[2]), (b[0], b[1] - t0, b[2]), b, a], (m[0] * 3 - c[0] * 2, m[1], m[2] * 3 - c[2] * 2))
roof(-129, 144, -43, -10.5, 13.4, 10.6)
roof(-104, 124, -12.5, 62, 10.9, 15.0)
seam = lambda u, v0, v1, h0, h1: s.rod(P(u, v0, h0 + .03), P(u, v1, h1 + .03), .09, 'panel', 4)
for k in range(28): seam(-124 + k * 9.75, -42.5, -11, 13.36, 10.64)
for k in range(24): seam(-99 + k * 9.5, -12, 61.5, 10.93, 14.97)
rf = lambda v: 10.9 + (v + 12.5) / 74.5 * 4.1            # height of the hall roof
for k in range(4):                                       # the skylight ribs and the plant box
    v = 4 + k * 6.5; s.box(f, 10, 62, rf(v) - .5, rf(v) + 1.3, v, v + 2.6, 'white'); s.box(f, 11, 61, rf(v), rf(v) + 1.34, v + .5, v + 2.1, 'glass', 'glass')
s.box(f, -48, -14, rf(4), rf(20) + 2.2, 4, 20, 'offwhite')
for k in range(5): s.box(f, -84 + k * 5, -81 + k * 5, rf(24), rf(24) + 1.4, 22, 26, 'panel')
# round clock-like emblem on the north end of the pier (plain rings)
w = Wall(f(-126.8, -37), f(-126.8, -11.5)); w = w if (w.n[0] * -(f(1, 0)[0]) + w.n[1] * -(f(1, 0)[1])) > 0 else Wall(w.q, w.p)
def disc(w, a, y, r, mat, out): s.add('glass', mat, [w(a + r * math.cos(k * math.pi / 12), y + r * math.sin(k * math.pi / 12), out) for k in range(24)], [tuple(range(24))])
for r, m, o in ((2.7, 'logo', .3), (2.2, 'dark', .36), (1.5, 'logo', .42), (1.0, 'glass', .48)): disc(w, w.len / 2, 8.0, r, m, o)
# landside: entrance canopy on slim columns, white kerb wall
s.box(f, -60, 70, 5.0, 5.7, 50, 66, 'white', bottom=True)
for k in range(12): a = f(-57 + k * 11.3, 64); s.turned(a, [(.35, 0), (.35, 5)], 'white', 10, lid=False)
for k in range(9): a = P(-90 + k * 25, 60, 0); s.rod((a[0], 5.6 if -60 < -90 + k * 25 < 70 else 0, a[2]), (a[0], rf(60) - .6, a[2]), .3, 'white', 8, 'solid')
# six boarding bridges (map positions): rotunda, two telescoping tubes, wheels
C = (-2395.2, 162.6)
for b in ([(-2313.8, 255.3), (-2294.0, 247.1), (-2274.1, 232.8)], [(-2325.2, 228.0), (-2313.1, 222.9), (-2283.4, 218.0)], [(-2343.2, 185.0), (-2330.7, 180.3), (-2315.6, 166.7)],
          [(-2355.7, 154.8), (-2344.1, 149.3), (-2332.8, 135.3)], [(-2371.3, 117.5), (-2359.5, 112.5), (-2350.8, 92.1)], [(-2390.6, 71.3), (-2380.0, 66.3), (-2364.5, 51.1)]):
    p = [(x - C[0], z - C[1]) for x, z in b]
    s.turned(p[1], [(2.6, 0), (2.6, .3), (.8, .3), (.8, 3.8), (2.6, 3.8), (2.6, 7.4), (2.9, 7.4), (2.9, 7.8)], 'white', 12)
    for (a, q, r, y0) in ((p[0], p[1], 1.5, 4.4), (p[1], p[2], 1.7, 4.0)):
        d = Wall(a, q); g = lambda u, v, d=d: (d(u, 0, v)[0], d(u, 0, v)[2])
        s.box(g, 0, d.len * (.62 if r > 1.6 else 1), y0 - .1, y0 + 2.9, -r, r, 'white', bottom=True)
        if r > 1.6:
            s.box(g, d.len * .5, d.len, y0 - .35, y0 + 2.6, -r + .25, r - .25, 'offwhite', bottom=True)
            s.box(g, d.len - 3.2, d.len, y0 - .5, y0 + 3.0, -2.1, 2.1, 'white', bottom=True)
            for v in (-1.3, 1.3): s.box(g, d.len * .72, d.len * .72 + .4, 0, y0, v - .2, v + .2, 'steel')
            s.box(g, d.len * .72 - .8, d.len * .72 + 1.2, 0, 1.0, -2.0, 2.0, 'tyre')
        for sw in (Wall(g(0, r), g(d.len * .6, r)), Wall(g(d.len * .6, -r), g(0, -r))):
            sw = sw if sum(sw.n[k] * (sw.p[k] - (a[k] + q[k]) / 2) for k in (0, 1)) > 0 else Wall(sw.q, sw.p)
            s.panel(sw, .6, sw.len - .4, y0 + 1.1, y0 + 2.2, 'glass')
s.flush()

# ============================================================================================ the old terminal
s = Site('oldterminal')
FP = [(-124.9, 18.8), (-127.9, 27.3), (-112.0, 32.2), (-116.7, 48.0), (-106.8, 65.9), (-96.7, 83.3), (-56.1, 96.3), (-35.2, 84.9), (10.6, 59.9), (16.5, 42.5),
      (-6.3, 2.8), (58.9, -31.4), (71.7, -6.2), (84.7, -12.8), (87.4, -7.8), (91.9, 0.3), (109.3, -9.0), (101.1, -23.8), (99.1, -27.9), (110.1, -32.5), (103.8, -43.4),
      (127.8, -55.4), (106.3, -96.3), (75.6, -81.7), (72.5, -87.7), (58.7, -80.9), (-69.9, -11.1)]
s.prism(FP, -4, 5.6, 'cream', top='white')
E_ = offset(FP, .9)
s.prism(E_, 5.6, 6.3, 'white', bottom=True)
hues = ['cream', 'coral', 'blue', 'yellow', 'blue', 'coral']
for i, w in enumerate(walls(FP)):
    if w.len < 8: continue
    n = max(1, round(w.len / 34)); L = w.len / n
    for k in range(n):                                   # painted fronts, a different pastel every stretch
        s.panel(w, k * L, (k + 1) * L, -1, 5.55, hues[(i + k) % 6], .02, 'solid')
    s.windows(w, 1.5, 1, 3, 4.6, 2.2, 1.9, margin=2.2, frame='white', out=.05)
g = frame(-28.3)                                          # the long air-side wing
def blk(u0, u1, v0, v1, y0, y1, m, rows=1, fr=g):
    s.box(fr, u0, u1, y0, y1, v0, v1, m)
    s.prism(offset([fr(u0, v0), fr(u1, v0), fr(u1, v1), fr(u0, v1)], .6), y1, y1 + .5, 'white', bottom=True)
    for w in sides(fr, u0, u1, v0, v1): s.windows(w, y0 + 1.2, rows, 3.2, 3.6, 2.2, 1.5, margin=1.5, frame='white')
# upper floors along the wing, in the pastel colours of the photo
at = lambda x, z: (x * math.cos(math.radians(-28.3)) + z * math.sin(math.radians(-28.3)), -x * math.sin(math.radians(-28.3)) + z * math.cos(math.radians(-28.3)))
u0, v0 = at(-50, -8)
blk(u0, u0 + 34, v0, v0 + 20, 6.3, 10.2, 'blue'); blk(u0 + 40, u0 + 72, v0 + 2, v0 + 24, 6.3, 11.0, 'coral'); blk(u0 + 78, u0 + 118, v0 + 3, v0 + 22, 6.3, 10.0, 'blue')
u1, v1 = at(82, -52)
s.gable(g, u1 - 20, u1 + 20, v1 - 13, v1 + 13, 6.3, 4.0, 'white', 'yellow')
# the departures hall: stepped white roofs with a clerestory
H = [(-108, 34), (-108, 47), (-91, 77), (-56, 88), (4, 55), (8, 43), (-12, 9), (-66, -2)]
s.slab_roof(H, 7.4, 'white', over=.2, rise=1.2, inset=5, fascia=1.2)
h = frame(-28.3, -52, 42)
blk(-24, 24, -15, 15, 8.4, 11.8, 'cream', fr=h); s.hip(h, -24, 24, -15, 15, 12.3, 3.0, 'white', steps=1)
# the little control tower on the roof
c = (-2276.8 + 2224.9, 485.7 - 495.2); t = frame(-28.3, *c)
s.box(t, -3, 3, 5, 17, -3, 3, 'cream')
for w in sides(t, -3, 3, -3, 3): s.windows(w, 8, 3, 3.1, 3, 1.1, 1.4, margin=1.5, frame='white')
s.box(t, -4.4, 4.4, 17, 17.5, -4.4, 4.4, 'white', bottom=True)
s.frustum([t(*q) for q in ((-3, -3), (3, -3), (3, 3), (-3, 3))], 17.5, [t(*q) for q in ((-3.7, -3.7), (3.7, -3.7), (3.7, 3.7), (-3.7, 3.7))], 20.6, 'sky', layer='glass')
for a, b in ((-3, -3), (3, -3), (3, 3), (-3, 3), (0, -3), (0, 3), (3, 0), (-3, 0)):
    p, q = t(a, b), t(a * 1.235, b * 1.235); s.rod((p[0], 17.5, p[1]), (q[0], 20.6, q[1]), .13, 'white', 4, 'solid')
s.box(t, -4.5, 4.5, 20.6, 21.3, -4.5, 4.5, 'white', bottom=True)
for a in (-1.5, 1.8): p = t(a, 0); s.rod((p[0], 21.3, p[1]), (p[0], 25.5, p[1]), .08, 'steel', 5)
s.balustrade(sides(t, -4.4, 4.4, -4.4, 4.4)[0], 0, 8.8, 17.5, 'white', h=.9)
s.flush()

# ============================================================================================ the hangar
s = Site('hangar')
f = frame(11.35)                                          # v: towards the apron (south)
U0, U1, V0, V1, EV, RD = -70, 69.4, -26, 33.5, 17.0, 5.0
s.box(f, U0, U1, -3, EV, V0, V1, 'offwhite')
m = (U0 + U1) / 2
s.gable(f, U0, U1, V0, V1, EV, RD, 'white', 'offwhite', along='u', over=1.0, thick=.6)
for w, half in zip(sides(f, U0, U1, V0, V1), (0, 1, 0, 1)):                      # ribbed cladding, blue band under the eaves
    s.panel(w, .2, w.len - .2, EV - 2.2, EV - 1.1, 'band', .05, 'solid')
    if w is not None and half:
        for k in range(int(w.len / 3)): s.bar(w, 1.5 + k * 3, 1.7 + k * 3, 0, EV - 2.4, 0, .12, 'panel', 'fine')
front, east, back, west = sides(f, U0, U1, V0, V1)
n = 12; L = (front.len - 10) / n
s.panel(front, 4.6, front.len - 4.6, 0, 13.6, 'dark', .04)
for k in range(n):                                        # sliding door leaves; two bays stand open
    if k in (4, 5): continue
    a = 5 + k * L; o = .35 if k % 2 else .7
    s.bar(front, a, a + L, .1, 13.4, .1, o, 'door')
    s.panel(front, a + .8, a + L - .8, 8.4, 10.4, 'glass', o + .04)
    for j in range(1, 5): s.bar(front, a + j * L / 5 - .06, a + j * L / 5 + .06, .3, 13.2, o, o + .1, 'panel', 'fine')
s.bar(front, 3.5, front.len - 3.5, 13.4, 14.3, .1, 1.1, 'steel')
for a in (0, front.len): s.bar(front, a - 1.6 if a else 0, a if a else 1.6, 0, EV, 0, 1.0, 'offwhite')
# offices and workshops along the back and the ends
for u0, u1, v0, v1, y in ((-78.4, -70, -23.6, 34, 7.0), (69.4, 77, -43.5, 30.8, 7.0), (-30, 69.4, -43.5, -26, 7.6), (-45, -30, -35.2, -26, 5.0)):
    s.box(f, u0, u1, -3, y, v0, v1, 'offwhite'); s.prism(offset([f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)], .5), y, y + .5, 'white', bottom=True)
    for w in sides(f, u0, u1, v0, v1): s.windows(w, 1.3, 2 if y > 6 else 1, 3.1, 4.5, 2.2, 1.3, margin=2.5, frame='white')
for k in range(9): s.box(f, U0 + 10 + k * 15, U0 + 12 + k * 15, EV + RD, EV + RD + 1.6, 2.7, 4.7, 'panel')          # ridge vents
s.flush()
here = os.path.dirname(os.path.abspath(__file__))
kit.export(os.path.join(here, '..', '..', 'js', 'models', 'airport.js'), os.path.join(here, 'airport.blend'), 'tools/blender/airport.py')
