"""Bermuda's road traffic: the pink and blue bus, small cars, taxi, two-seat electric rental, van, truck and scooters with riders.
Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/vehicles.py
Writes js/models/vehicles.js (read by js/traffic.js) and vehicles.blend (to look at; edit this script, not the .blend).

Axes: +Z is FORWARD, +Y up, +X the vehicle's LEFT (the kerb side: Bermuda drives on the left, so bus doors are at +X and drivers
sit at -X), metres, wheels on y 0. Every model is built three times: 0 close up, 1 middle distance, 2 far. A face carries a PART,
not a colour: the game gives each vehicle its own paint (PAINT) and each rider their own jacket and helmet (SECOND)."""
import bpy, bmesh, math, os, json, base64
import numpy as np
here = os.path.dirname(os.path.abspath(__file__))
PAINT, SECOND, GLASS, TYRE, TRIM, CHROME, LAMP, TAIL, PINK, BLUE, WHITE, SKIN, JEANS, SIGN, ORANGE, SHINE = range(16)
MODELS = {}

class M:
    def __init__(m, lod): m.l, m.V, m.F, m.P = lod, [], [], []
    def add(m, V, F, part):
        o = len(m.V); m.V += [tuple(map(float, v)) for v in V]
        for i, f in enumerate(F):
            m.F.append([o + k for k in f]); m.P.append(part[i] if isinstance(part, list) else part)
    def n(m, a, b, c): return (a, b, c)[m.l]
    def loft(m, rings, part, cap0=True, cap1=True):
        n = len(rings[0]); F, P = [], []; fn = part if callable(part) else (lambda i, j: part)
        for i in range(len(rings) - 1):
            for j in range(n): F.append([i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j]); P.append(fn(i, j))
        if cap0: F.append(list(range(n))[::-1]); P.append(fn(0, -1))
        if cap1: F.append([(len(rings) - 1) * n + j for j in range(n)]); P.append(fn(len(rings) - 2, -2))
        m.add([p for r in rings for p in r], F, P)
    def shell(m, levels, part, side=(), corner=None, lift=None):
        """a body of level rings: rounded rectangles (y, half width, rear z, front z, corner radius) from the bottom up.
        `side`: z positions along the flanks where a panel ends (window pillars). part(level, where, k): where is 'L', 'R', 'front',
        'rear', 'corner', 'top' or 'bottom'; k is the panel number counted from the rear. lift(z, y) moves points up or down."""
        c = corner or m.n(4, 2, 1); side = sorted(side) if m.l < 2 else []; rings, tags = [], []
        for li, (y, hw, z0, z1, r) in enumerate(levels):
            q = []; r = min(r, hw * .9); c2 = [math.pi / 2 * k / c for k in range(c + 1)]
            cl = lambda z: min(max(z, z0 + r), z1 - r)
            def put(x, z, t):
                q.append((x, y + (lift(z, y) if lift else 0), z))
                if li == 0: tags.append(t)
            # seen from above, starting at the rear end of the left flank (+X)
            for k in range(len(side) + 2):
                z = [z0 + r, *side, z1 - r][k]; put(hw, cl(z), ('L', k) if k <= len(side) else ('corner', 0))
            for a in c2[1:]: put(hw - r + r * math.cos(a), z1 - r + r * math.sin(a), ('corner', 0) if a < c2[-1] else ('front', 0))
            for i, a in enumerate(c2): put(-hw + r - r * math.sin(a), z1 - r + r * math.cos(a), ('corner', 0) if i < c else ('R', len(side)))
            for k in range(len(side) + 1): put(-hw, cl([z0 + r, *side][len(side) - k]), ('R', len(side) - k - 1) if k < len(side) else ('corner', 0))
            for a in c2[1:]: put(-hw + r - r * math.cos(a), z0 + r - r * math.sin(a), ('corner', 0) if a < c2[-1] else ('rear', 0))
            for i, a in enumerate(c2[:-1]): put(hw - r + r * math.sin(a), z0 + r - r * math.cos(a), ('corner', 0))
            rings.append(q)
        n = len(tags)                                       # turned round, so the faces look outward
        def fn(i, j):
            if j == -1: return part(0, 'bottom', 0)
            if j == -2: return part(len(levels) - 2, 'top', 0)
            return part(i, *tags[(n - 2 - j) % n])
        m.loft([q[::-1] for q in rings], fn)
    def box(m, c, s, part, rot=0.0, taper=(1, 1)):
        """a box (centre, size), tilted by rot about X; taper scales the top in x and z"""
        V = []
        for y in (-.5, .5):
            for x, z in ((.5, -.5), (.5, .5), (-.5, .5), (-.5, -.5)):
                tx, tz = taper if y > 0 else (1, 1); a, b, d = x * s[0] * tx, y * s[1], z * s[2] * tz
                V.append((c[0] + a, c[1] + b * math.cos(rot) - d * math.sin(rot), c[2] + b * math.sin(rot) + d * math.cos(rot)))
        m.add(V, [[0, 1, 2, 3], [7, 6, 5, 4], [4, 5, 1, 0], [5, 6, 2, 1], [6, 7, 3, 2], [7, 4, 0, 3]], part)
    def tube(m, a, b, r0, r1, part, n=None):
        n = n or m.n(8, 5, 3); a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a)
        u = np.cross(d, [1, 0, 0] if abs(d[0]) < .9 else [0, 1, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        m.loft([[p + r * (math.cos(2 * math.pi * k / n) * u + math.sin(2 * math.pi * k / n) * v) for k in range(n)] for p, r in ((a, r0), (b, r1))], part)
    def ball(m, c, r, part, n=None, y0=-1, y1=1):
        n = n or m.n(12, 7, 4); k = max(2, n // 2); a0, a1 = math.asin(max(y0, -.98)), math.asin(min(y1, .98)); r = r if hasattr(r, '__len__') else (r, r, r)
        m.loft([[(c[0] + r[0] * math.cos(a) * math.cos(t), c[1] + r[1] * math.sin(a), c[2] - r[2] * math.cos(a) * math.sin(t)) for t in [2 * math.pi * j / n for j in range(n)]] for a in [a0 + (a1 - a0) * i / k for i in range(k + 1)]], part)
    def disc(m, x, y, z, r, part, a0=0, a1=2 * math.pi, n=None):
        """a flat disc on the flank at x, facing outward"""
        n = n or m.n(16, 8, 5); s = 1 if x > 0 else -1; p = [(x, y + r * math.sin(a0 + (a1 - a0) * k / n), z + r * math.cos(a0 + (a1 - a0) * k / n)) for k in range(n + 1)]
        if a1 - a0 > 6.28: p.pop()
        m.add(p, [list(range(len(p)))[:: -s]], part)
    def wheel(m, x, z, r, w, hub=True):
        """a road wheel on the flank: x is its outer face"""
        s = 1 if x > 0 else -1; n = m.n(18, 9, 5)
        m.tube((x - s * w, r, z), (x, r, z), r, r, TYRE, n)
        if m.l < 2 and hub: m.disc(x + s * .012, r, z, r * .62, CHROME)
        if m.l == 0 and hub:
            for k in range(5): a = 2 * math.pi * k / 5; m.disc(x + s * .022, r + r * .36 * math.sin(a), z + r * .36 * math.cos(a), r * .13, TRIM, n=6)
    def panel(m, z, x0, x1, y0, y1, part, rear=False):
        """a flat patch on the nose (or tail)"""
        q = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]; m.add(q, [[3, 2, 1, 0] if rear else [0, 1, 2, 3]], part)
    def flank(m, x, z0, z1, y0, y1, part):
        s = x > 0; q = [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)]; m.add(q, [[3, 2, 1, 0] if s else [0, 1, 2, 3]], part)

def model(name):
    def deco(fn):
        lods = []
        for l in range(3): m = M(l); fn(m); lods.append(m)
        MODELS[name] = lods; return fn
    return deco

def car(m, L, W, belt, top, cab, bonnet=.1, wr=.3, axle=(-1.2, 1.22), rake=(.32, .55), pillars=(), arch=.07, low=.2, cargo=False):
    """a small car: L half length, W half width, belt / top heights, cab (rear z, front z) at the belt, rake: how far the roof is pulled in"""
    lift = lambda z, y: -bonnet * max(0, (z - cab[1] + .1) / (L - cab[1])) ** 1.5 * (1 if y > belt - .2 else 0)
    lv = [(low, W - .07, -L + .08, L - .08, .24), (low + .12, W, -L + .01, L, .3), (belt - .16, W, -L, L - .02, .3), (belt - .03, W - .03, -L + .06, L - .12, .3), (belt, W - .09, -L + .12, L - .22, .3)]
    if m.l == 2: lv = [lv[1], lv[2], lv[4]]
    m.shell(lv, lambda i, t, k: TRIM if t == 'bottom' or (i == 0 and m.l < 2) else PAINT, lift=lift)
    z0, z1 = cab; w = W - .1; gt = top - .1
    cuts = []                                         # the flank is split at the pillars: thin painted panels between the windows
    for p in pillars: cuts += [p - .045, p + .045]
    cut = [cuts, cuts, []][m.l]
    def lvl(t, y): return (y, w - .13 * t, z0 + rake[0] * t, z1 - rake[1] * t, .16)
    g = [lvl(0, belt - .02), lvl(.1, belt + .05), lvl(.92, gt), (top - .03, w - .16, z0 + rake[0] + .02, z1 - rake[1] - .05, .16), (top, w - .27, z0 + rake[0] + .14, z1 - rake[1] - .2, .14)]
    if m.l == 2: g = [g[0], g[2], g[4]]
    glass = 0 if m.l == 2 else 1
    def part(i, t, k):
        if t in ('top', 'bottom') or i != glass: return PAINT
        if t == 'corner': return PAINT if m.l < 2 else GLASS
        if t in 'LR': return PAINT if k % 2 or (cargo and k == 0) else GLASS
        return GLASS
    m.shell(g, part, side=cut)
    for s in (-1, 1):
        for z in axle:
            if m.l < 2: m.disc(s * (W + .004), wr, z, wr + arch, TRIM, 0, math.pi)
            m.wheel(s * (W + .012), z, wr, .2)
    if m.l == 2:
        m.panel(L + .004, -W * .8, W * .8, .55, .68, LAMP); m.panel(-L - .004, -W * .8, W * .8, .6, .72, TAIL, True); return
    y = belt - bonnet - .13
    for s in (-1, 1):
        x = s * (W - .27)
        m.ball((x, y, L - .09), (.17, .1, .12), LAMP, m.n(10, 6, 4))
        m.box((s * (W - .25), belt - .2, -L + .06), (.2, .2, .15), TAIL)
        if m.l == 0:
            m.box((s * (W - .06), y - .02, L - .2), (.1, .07, .14), ORANGE)
            m.box((s * (W + .06), belt + .06, z1 - .3), (.2, .13, .1), PAINT, taper=(.8, .8))             # mirrors
            for k, p in enumerate((z0 + .5, *pillars)[1:]): m.box((s * (W + .005), belt - .13, p - .2), (.03, .03, .16), TRIM)
            m.flank(s * (W + .003), axle[0] + .42, axle[1] - .42, low + .13, low + .18, TRIM)
    m.panel(L + .006, -.32, .32, .34, .47, TRIM)                                                            # grille, plates
    if m.l == 0:
        m.panel(L + .012, -.22, .22, .37, .45, WHITE); m.panel(-L - .008, -.24, .24, .5, .6, WHITE, True)
        m.tube((-.28, belt + .02, z1 - .02), (.1, belt + .035, z1 - .05), .012, .012, TRIM, 4)               # wiper
        m.box((-.33, belt + .1, z1 - 1.0), (.36, .5, .16), TRIM); m.box((.33, belt + .1, z1 - 1.0), (.36, .5, .16), TRIM)

@model('hatch')
def _(m): car(m, 1.9, .83, .92, 1.47, (-1.72, .92), pillars=(-.2,), rake=(.3, .62))
@model('suv')
def _(m):
    car(m, 2.02, .87, 1.02, 1.66, (-1.92, .95), bonnet=.07, wr=.34, axle=(-1.26, 1.28), pillars=(-1.05, -.05), rake=(.22, .55), arch=.09, low=.26)
    if m.l == 0:
        for s in (-1, 1): m.tube((s * .58, 1.69, -1.45), (s * .58, 1.69, .1), .022, .022, CHROME, 6)
@model('taxi')
def _(m):
    car(m, 2.25, .89, 1.0, 1.72, (-2.14, 1.2), bonnet=.1, wr=.32, axle=(-1.42, 1.45), pillars=(-1.15, .05), rake=(.2, .72))
    m.box((0, 1.79, -.1), (.62, .17, .2), SIGN, taper=(.86, .6))
    if m.l == 0:
        m.panel(.004, -.2, .2, 1.75, 1.83, TRIM); m.panel(-.204, -.2, .2, 1.75, 1.83, TRIM, True)
@model('micro')
def _(m):
    """the narrow two-seat electric rental: a rounded cabin with open wheels at the corners"""
    lv = [(.24, .36, -.98, .98, .2), (.5, .46, -1.06, 1.08, .28), (.86, .47, -1.0, .92, .3), (1.32, .4, -.86, .48, .26), (1.44, .33, -.72, .26, .24), (1.48, .2, -.5, .08, .15)]
    if m.l == 2: lv = [lv[1], lv[2], lv[4]]
    gl = 2 if m.l < 2 else 1
    m.shell(lv, lambda i, t, k: TRIM if t == 'bottom' or (i == 0 and m.l < 2) else (GLASS if i == gl and (t in ('front', 'rear') or (t in 'LR' and k % 2 == 0)) else PAINT), side=[-.42, -.34])
    for s in (-1, 1):
        for z in (-.84, .84):
            m.wheel(s * .6, z, .27, .15)
            if m.l < 2: m.box((s * .53, .58, z), (.2, .06, .5), PAINT, taper=(.9, .7)); m.tube((s * .5, .27, z), (s * .3, .36, z), .04, .04, TRIM)
        m.ball((s * .24, .62, 1.0), (.1, .1, .08), LAMP); m.box((s * .3, .66, -1.0), (.12, .1, .08), TAIL)
    if m.l == 0: m.box((0, .8, -.1), (.42, .62, .2), TRIM)
@model('van')
def _(m):
    car(m, 2.3, .87, 1.08, 1.95, (-2.24, 1.75), bonnet=.16, wr=.32, axle=(-1.45, 1.5), pillars=(.42,), rake=(.05, .85), low=.24, cargo=True)
@model('truck')
def _(m):
    """a small flat-nosed island truck with a box or tipper back"""
    m.shell([(.45, .92, .95, 2.75, .12), (1.2, .95, .9, 2.8, .16), (1.28, .94, .9, 2.78, .16), (1.95, .86, .98, 2.5, .16), (2.1, .78, 1.05, 2.36, .14)], lambda i, t, k: TRIM if t == 'bottom' else (GLASS if i == 2 and t in ('L', 'R', 'front') and k % 2 == 0 else PAINT))
    m.box((0, .62, -.95), (.9, .2, 3.9), TRIM)
    m.box((0, 1.52, -1.0), (1.94, 1.5, 3.7), WHITE)
    if m.l < 2:
        for k in range(m.n(5, 0, 0)):
            for s in (-1, 1): m.box((s * .985, 1.52, -2.7 + k * .85), (.04, 1.5, .06), CHROME)
        m.box((0, .62, 2.8), (1.8, .24, .08), TRIM)
    for s in (-1, 1):
        m.wheel(s * .95, 2.0, .38, .24); m.wheel(s * .95, -1.7, .38, .34)
        m.box((s * .68, .86, 2.79), (.28, .16, .06), LAMP); m.box((s * .8, .68, -2.86), (.24, .14, .05), TAIL)
        if m.l == 0: m.box((s * 1.08, 1.6, 2.5), (.1, .34, .16), TRIM); m.box((s * .99, 1.05, 1.5), (.03, .04, .18), CHROME)
    if m.l == 0: m.panel(2.85, -.26, .26, .56, .68, WHITE); m.panel(-2.87, -.26, .26, .56, .68, WHITE, True); m.tube((-.5, 1.31, 2.8), (.1, 1.33, 2.8), .014, .014, TRIM, 4)

@model('bus')
def _(m):
    """the Bermuda bus: pink with a blue band and skirt, white roof, doors on the left"""
    L, W = 5.25, 1.2; f = L - .02
    lv = [(.38, W - .03, -L + .06, L - .06, .28), (.62, W, -L, L, .3), (1.02, W, -L, L, .3), (1.32, W, -L, L, .3), (1.5, W, -L + .01, L - .01, .3), (2.5, W - .03, -L + .06, L - .14, .3), (2.84, W - .05, -L + .1, L - .2, .3), (2.98, W - .13, -L + .2, L - .3, .3), (3.05, W - .4, -L + .5, L - .6, .3)]
    pil = [k * 1.12 - 4.3 for k in range(8)] + [4.35]      # window posts
    cuts = [] if m.l == 2 else [c for p in pil for c in (p - .05, p + .05)]
    if m.l == 2: lv = [lv[0], lv[2], lv[3], lv[4], lv[5], lv[6], lv[8]]
    band, win, roof = (2, 4, 6) if m.l < 2 else (1, 3, 5)
    def part(i, t, k):
        if t == 'bottom': return TRIM
        if t == 'top' or i >= roof: return WHITE
        if i == win: return PINK if t == 'corner' and m.l < 2 else (PINK if t in ('L', 'R') and k % 2 else GLASS)
        return BLUE if i == band or (i == 0 and m.l < 2) else PINK
    m.shell(lv, part, side=cuts)
    for s in (-1, 1):
        for z in (-3.15, 3.05):
            if m.l < 2: m.disc(s * (W + .005), .5, z, .62, TRIM, 0, math.pi)
            m.wheel(s * (W + .012), z, .5, .3)
        if m.l < 2:
            m.box((s * .85, .8, L), (.36, .2, .05), LAMP); m.box((s * .98, .92, -L), (.2, .42, .05), TAIL)
            m.box((s * .56, .8, L + .005), (.13, .13, .04), ORANGE)
    if m.l == 2: m.panel(L + .01, -1, 1, .7, .9, LAMP); m.panel(-L - .01, -1, 1, .75, .95, TAIL, True); return
    # two doors on the kerb side (+X), glazed from top to bottom, laid on the body
    for z0, z1 in ((3.78, 4.78), (-.62, .55)):
        m.flank(W + .012, z0, z1, .5, 2.55, TRIM)
        for a in (0, 1): c = z0 + .06 + a * (z1 - z0 - .06) / 2; m.flank(W + .02, c, c + (z1 - z0) / 2 - .09, .62, 2.45, GLASS)
    m.box((0, 2.72, L - .12), (1.6, .32, .14), TRIM)                                                           # route sign
    m.panel(L + .012, -.3, .3, .44, .58, TRIM)
    if m.l == 0:
        for k, x in enumerate((-.6, -.46, .0, .12, .24, .36, .48)): m.box((x, 2.72, L - .045), (.08, .16 if k < 2 else .11, .02), ORANGE)   # the lit route number and name
        for s in (-1, 1):
            m.tube((s * 1.12, 2.5, L - .1), (s * 1.3, 2.35, L + .22), .02, .02, TRIM, 5); m.box((s * 1.31, 2.12, L + .22), (.2, .42, .1), TRIM)
            m.tube((s * .7, 1.5, L + .01), (s * .15, 1.62, L), .016, .016, TRIM, 4)
        m.box((0, .55, L + .03), (1.7, .16, .06), CHROME); m.panel(L + .066, -.26, .26, .49, .61, WHITE)
        m.box((0, 3.1, -2.6), (1.3, .2, 1.8), WHITE, taper=(.9, .92)); m.box((0, 3.07, 1.6), (.7, .1, .7), WHITE)       # air conditioning, roof hatch
        m.panel(-L - .012, -.62, .62, .62, 1.0, TRIM, True); m.panel(-L - .012, -.26, .26, 1.1, 1.24, WHITE, True)
        # the driver on the right-hand side, and people at the windows
        m.box((-.62, 1.75, 4.25), (.44, .7, .3), JEANS); m.ball((-.62, 2.2, 4.27), .14, SKIN, 8)
        for k, z in enumerate((-3.7, -2.6, -1.4, 1.1, 2.3)): s = (-1, 1)[k % 2]; m.ball((s * 1.0, 1.95, z), .13, SKIN, 8)

def scooter(m, two=False, rider=True):
    for z in (-.6, .62): m.wheel(.055, z, .21, .11, hub=False); [m.disc(s * .062, .21, z, .12, CHROME) for s in (-1, 1) if m.l < 2]
    if m.l == 2:
        m.box((0, .45, -.45), (.34, .45, .85), PAINT); m.box((0, .6, .5), (.34, .75, .16), PAINT, -.25)
        m.box((0, 1.02, -.2), (.42, .62, .28), SECOND); m.ball((0, 1.47, -.14), .16, SECOND)
        if two: m.box((0, 1.06, -.62), (.4, .6, .26), SIGN); m.ball((0, 1.5, -.58), .15, WHITE)
        return
    # bodywork: floor, tail, leg shield, mudguard, nose
    m.shell([(.2, .13, -.2, .5, .08), (.3, .17, -.24, .5, .08)], lambda i, t, k: TRIM if t == 'top' else PAINT)
    m.shell([(.3, .13, -.72, -.05, .1), (.42, .19, -.86, -.03, .14), (.6, .18, -.98, -.06, .14), (.7, .13, -.98, -.1, .1)], lambda i, t, k: PAINT)
    m.box((0, .62, .5), (.38, .66, .07), PAINT, -.28, taper=(.72, 1)); m.box((0, .9, .44), (.26, .16, .16), PAINT, -.28, taper=(.7, .8))
    m.box((0, .44, .64), (.15, .05, .42), PAINT, .12); m.box((0, .52, -1.0), (.2, .09, .05), TAIL)
    m.ball((0, .92, .52), (.085, .075, .06), LAMP); m.tube((0, .24, .64), (0, .62, .52), .035, .035, TRIM)
    m.box((0, .74, -.45), (.27, .08, .78), TRIM, taper=(.85, .94))
    m.tube((-.34, 1.0, .36), (.34, 1.0, .36), .022, .022, TRIM, 5)
    if m.l == 0:
        for s in (-1, 1): m.tube((s * .2, 1.0, .37), (s * .27, 1.2, .36), .01, .01, TRIM, 4); m.ball((s * .28, 1.23, .36), (.06, .045, .015), TRIM, 8); m.box((s * .13, .8, .53), (.06, .05, .05), ORANGE)
        m.tube((-.15, .26, -.35), (-.17, .3, -.92), .045, .055, CHROME); m.panel(-1.03, -.08, .08, .34, .45, WHITE, True)
        if not two and rider: m.box((0, .93, -.83), (.34, .26, .28), TRIM, taper=(.9, .88)); m.box((0, 1.07, -.83), (.35, .03, .29), CHROME)      # top box
    def person(z, coat, helmet, legs, reach):
        """sits with the hips at z; arms go to the bars, or round the rider in front"""
        m.loft([[(x * w, y, z + dz + zz * d) for x, zz in ((1, -1), (1.05, 0), (1, 1), (-1, 1), (-1.05, 0), (-1, -1))][::-1] for y, w, d, dz in ((.76, .16, .13, 0), (.98, .165, .12, .02), (1.2, .2, .115, .07), (1.3, .13, .08, .09))], coat)
        m.tube((0, 1.28, z + .09), (0, 1.38, z + .1), .055, .055, SKIN); h = (0, 1.475, z + .11)
        m.ball(h, (.14, .145, .155), helmet, m.n(14, 8, 4)); m.ball((0, 1.45, z + .16), (.105, .1, .12), GLASS, m.n(10, 6, 4))
        for s in (-1, 1):
            el = (s * .29, 1.04, z + .26)
            m.tube((s * .2, 1.23, z + .08), el, .058, .046, coat); hand = (s * .3, 1.02, .34) if reach else (s * .17, .98, z + .5)
            m.tube(el, hand, .045, .035, coat if m.l else SKIN);
            if m.l == 0: m.ball(hand, .045, SKIN, 6)
            kn = (s * .17, .77, z + .42) if legs else (s * .27, .68, z + .36); ft = (s * .13, .34, z + .4) if legs else (s * .24, .36, z + .16)
            m.tube((s * .1, .79, z), kn, .085, .066, JEANS); m.tube(kn, ft, .062, .045, JEANS)
            m.box((ft[0], ft[1] - .02, ft[2] + .05), (.09, .07, .23), WHITE)
    if rider: person(-.24, SECOND, SECOND, True, True)
    if two: person(-.62, SIGN, WHITE, False, False)
@model('scooter')
def _(m): scooter(m)
@model('scooter2')
def _(m): scooter(m, True)
@model('parked')
def _(m):
    """a scooter on its stand, for the parking rows"""
    if m.l == 2: m.box((0, .45, -.45), (.34, .5, .95), PAINT); m.box((0, .6, .5), (.34, .8, .16), PAINT, -.25); return
    scooter(m, rider=False)
    m.tube((-.1, .24, -.1), (-.24, .0, -.14), .015, .015, TRIM, 4)

# ==================================================================================================== write
bpy.ops.wm.read_factory_settings(use_empty=True)
HEX = [0x4f9fd8, 0xe0452f, 0x24384a, 0x17181c, 0x2c2f35, 0xb9bec5, 0xfff3c8, 0xd42a20, 0xf27fb0, 0x2b63bd, 0xf5f5f0, 0xb98260, 0x2a3350, 0xf4c62a, 0xf39a2b, 0xffffff]
mats = []
for i, h in enumerate(HEX):
    k = bpy.data.materials.new('part%d' % i); c = [(((h >> s) & 255) / 255) ** 2.2 for s in (16, 8, 0)]; k.diffuse_color = (*c, 1); mats.append(k)
OUT, ox = {}, 0
for name, lods in MODELS.items():
    o = dict(lods=[])
    for l, m in enumerate(lods):
        me = bpy.data.meshes.new('%s_%d' % (name, l)); me.from_pydata([(x, -z, y) for x, y, z in m.V], [], m.F)       # stands upright, nose toward the viewer
        for k in mats: me.materials.append(k)
        for f, p in zip(me.polygons, m.P): f.material_index = p
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
        for f in bm.faces: f.smooth = True
        for e in bm.edges: e.smooth = not (len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(38))
        bm.to_mesh(me); bm.free(); me.calc_loop_triangles(); cn = me.corner_normals
        P, N, K = [], [], []
        for t in me.loop_triangles:
            if t.area < 1e-7: continue
            for li, vi in zip(t.loops, t.vertices): v = me.vertices[vi].co; n = cn[li].vector; P += [v.x, v.z, -v.y]; N += [n.x, n.z, -n.y]
            K.append(t.material_index)
        b = lambda a, t: base64.b64encode(np.array(a).astype(t).tobytes()).decode()
        o['lods'].append(dict(n=len(K), pos=b(np.round(np.array(P) * 500), '<i2'), nrm=b(np.round(np.array(N) * 127), 'i1'), part=b(K, 'u1')))
        q = np.array(P).reshape(-1, 3)
        if l == 0: o['lo'], o['hi'] = [round(float(v), 3) for v in q.min(0)], [round(float(v), 3) for v in q.max(0)]
        ob = bpy.data.objects.new(me.name, me); ob.location = (ox, l * 14, 0); bpy.context.scene.collection.objects.link(ob)
    ox += 1.6 + (o['hi'][0] - o['lo'][0]); OUT[name] = o
    print('%-9s' % name, 'size', [round(b - a, 2) for a, b in zip(o['lo'], o['hi'])], 'triangles', [x['n'] for x in o['lods']])
with open(os.path.join(here, '..', '..', 'js', 'models', 'vehicles.js'), 'w') as f:
    f.write('// GENERATED by tools/blender/vehicles.py (Blender %s). Do not edit: change the script and run it again.\n' % bpy.app.version_string)
    f.write('export default ' + json.dumps(OUT, separators=(',', ':')) + ';\n')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, 'vehicles.blend'), compress=True)
