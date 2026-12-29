"""The Causeway, the Swing Bridge, Somerset Bridge and the Unfinished Church in St George's.
Centre lines and deck heights come from js/bridges-plan.js, so the road and the models always agree. The Causeway, Somerset
Bridge and the church follow photographs; no usable photo of the Swing Bridge was found, so its ironwork is a guess.

    blender -b -P tools/blender/bridges.py"""
import json, math, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from arch import Site, Wall, walls, frame, sides, offset

here = os.path.dirname(os.path.abspath(__file__))
PLAN = json.loads(re.search(r'/\* json \*/(.*?);\n/\* end json \*/', open(os.path.join(here, '..', '..', 'js', 'bridges-plan.js')).read(), re.S).group(1))
kit.reset()
for n, c in dict(stone=0xcfc6b2, stonedk=0xa79f8e, grey=0xb2b4b0, greydk=0x92958f, ochre=0xc9ab6c, white=0xffffff, concrete=0xb9b7b0, wood=0x9b7a52, rail=0xe9e4d6, steel=0x7f9a8c,
                 steeldk=0x5f776b, metal=0x4a4f55, red=0xb0503c, grass=0x74ad3c).items(): kit.mat(n, c, 0.0, 0.85)
kit.mat('dark', 0x1c232b, kind='glass'); kit.mat('glass', 0x2f5468, kind='glass')

class Line:
    """a centre line: p(s, v, dy) = the point s metres along it, v to its left, dy above the deck."""
    def __init__(self, name):
        L = PLAN[name]['line']; self.half = PLAN[name]['half']; self.o = (L[0][0], L[0][1])
        self.P = [(x - self.o[0], y, z - self.o[1]) for x, z, y in L]; self.S = [0]
        for a, b in zip(self.P, self.P[1:]): self.S.append(self.S[-1] + math.hypot(b[0] - a[0], b[2] - a[2]))
        self.len = self.S[-1]; d = [((b[0] - a[0]), (b[2] - a[2])) for a, b in zip(self.P, self.P[1:])]; d = [(x / math.hypot(x, z), z / math.hypot(x, z)) for x, z in d]
        self.N = []
        for i in range(len(self.P)):
            a, b = d[max(0, i - 1)], d[min(len(d) - 1, i)]; m = (a[0] + b[0], a[1] + b[1]); k = math.hypot(*m); m = (m[0] / k, m[1] / k); c = m[0] * b[0] + m[1] * b[1]
            self.N.append((-m[1] / c, m[0] / c))
    def p(self, s, v=0.0, dy=0.0, y=None):
        i = 0
        while i < len(self.S) - 2 and s > self.S[i + 1]: i += 1
        t = (s - self.S[i]) / (self.S[i + 1] - self.S[i]); a, b, n, m = self.P[i], self.P[i + 1], self.N[i], self.N[i + 1]; L = lambda q, r: q + (r - q) * t
        return (L(a[0], b[0]) + v * L(n[0], m[0]), (L(a[1], b[1]) + dy) if y is None else y, L(a[2], b[2]) + v * L(n[1], m[1]))
    def cuts(self, s0, s1): return [s0] + [s for s in self.S if s0 + .05 < s < s1 - .05] + [s1]
def sweep(st, L, s0, s1, sec, mat, layer='solid', top=None):
    """a closed section [(v, dy or ('y', height)), ...] drawn along the line from s0 to s1, capped at both ends."""
    pt = lambda s, q: L.p(s, q[0], y=q[1][1]) if isinstance(q[1], tuple) else L.p(s, q[0], q[1])
    C = L.cuts(s0, s1); n = len(sec); mid = lambda R: [sum(p[k] for p in R) / n for k in range(3)]
    R = [[pt(s, q) for q in sec] for s in C]
    for A, B in zip(R, R[1:]):
        c = [(a + b) / 2 for a, b in zip(mid(A), mid(B))]
        for i in range(n):
            j = (i + 1) % n; q = [A[i], A[j], B[j], B[i]]; m = [sum(p[k] for p in q) / 4 for k in range(3)]
            st.face(layer, top if top and i == 0 else mat, q, [m[k] * 11 - c[k] * 10 for k in range(3)])
    for r, o in ((R[0], R[-1]), (R[-1], R[0])):
        a, b = mid(r), mid(R[1] if r is R[0] else R[-2]); st.face(layer, mat, r, [a[k] * 11 - b[k] * 10 for k in range(3)])
box = lambda v0, v1, a, b: [(v0, b), (v1, b), (v1, a), (v0, a)]          # the first edge is the top

# ============================================================================================ the Causeway
L = Line('causeway'); s = Site('causeway'); H = L.half
ARCH = [c for c in range(70, int(L.len) - 60, 56)]
sweep(s, L, 0, L.len, [(-H - .5, -.06), (H + .5, -.06), (H + .7, ('y', -4)), (-H - .7, ('y', -4))], 'stone', top='concrete')
for sg in (-1, 1):
    sweep(s, L, 0, L.len, box(sg * H, sg * (H + .55), -.1, .85), 'stone'); sweep(s, L, 0, L.len, box(sg * (H - .05), sg * (H + .7), .85, 1.02), 'white')
    prev = 0
    for c in ARCH + [None]:                              # the rubble foot of the bank, open where the water runs through
        a, b = prev, (c - 11 if c else L.len); prev = (c + 11) if c else 0
        n = max(1, int((b - a) / 7))
        for k in range(n):
            u0, u1 = a + (b - a) * k / n, a + (b - a) * (k + 1) / n; w = 2.0 + .8 * math.sin(k * 2.3 + sg); h = .55 + .3 * math.sin(k * 1.7 + 2 * sg)
            sweep(s, L, u0, u1, [(sg * (H + .5), ('y', h + .5)), (sg * (H + w * .6), ('y', h)), (sg * (H + w + 1), ('y', -3)), (sg * (H + .5), ('y', -3))], 'greydk' if k % 3 else 'grey')
    for c in ARCH:
        for e in (-6, 0, 6):                             # three little arches under the road
            A = L.p(c + e - 2.2, sg * (H + .72)); B = L.p(c + e + 2.2, sg * (H + .72)); w = Wall((A[0], A[2]), (B[0], B[2])); o = L.p(c + e, sg * 50)
            if w.n[0] * (o[0] - A[0]) + w.n[1] * (o[2] - A[2]) < 0: w = Wall(w.q, w.p)
            prof = lambda r, k: (w.len / 2 - r * math.cos(k * math.pi / 10), .15 + r * .78 * math.sin(k * math.pi / 10))
            s.add('glass', 'dark', [w(0.35, -2, .02)] + [w(*prof(w.len / 2 - .35, k), .02) for k in range(11)] + [w(w.len - .35, -2, .02)], [tuple(range(13))])
            for k in range(10): s.bar(Wall(w(prof(2.2, k)[0], 0)[::2], w(prof(2.2, k + 1)[0], 0)[::2]), 0, .01, 0, .01, 0, .01, 'stonedk', 'fine') if False else s.rod(w(*prof(2.05, k), .02), w(*prof(2.05, k + 1), .02), .16, 'stonedk', 4)
s.flush()

# ============================================================================================ the Swing Bridge
L = Line('swingbridge'); s = Site('swingbridge'); H = L.half; MID = 74; SW = 19                                    # the swing span: 2 x 19 m about its pivot
for a, b in ((0, MID - SW - .15), (MID + SW + .15, L.len)):
    sweep(s, L, a, b, [(-H - .4, -.06), (H + .4, -.06), (H + .4, -.7), (-H - .4, -.7)], 'concrete')
    for v in (-3, 0, 3): sweep(s, L, a, b, box(v - .3, v + .3, -1.5, -.7), 'concrete')
    for sg in (-1, 1): sweep(s, L, a, b, box(sg * H, sg * (H + .4), -.1, .35), 'white')
    n = int((b - a) / 2.2)
    for sg in (-1, 1):
        for k in range(n + 1): u = a + .1 + (b - a - .2) * k / n; s.rod(L.p(u, sg * (H + .2), .3), L.p(u, sg * (H + .2), 1.15), .05, 'rail', 4)
        for h in (.75, 1.15): sweep(s, L, a, b, box(sg * (H + .15), sg * (H + .25), h - .05, h + .05), 'rail', 'solid' if h > 1 else 'fine')
for u in (24, 39, MID - SW - .8, MID + SW + .8, 107, 121):                 # piers with cutwaters
    y = L.p(u)[1]; A = [L.p(u + a, v)[::2] for a, v in ((-.8, -H), (0, -H - 1.2), (.8, -H), (.8, H), (0, H + 1.2), (-.8, H))]
    s.prism(A, -5, y - 1.45, 'concrete'); s.prism(offset(A, .25), y - 1.9, y - 1.45, 'stonedk', bottom=True)
sweep(s, L, MID - SW, MID + SW, [(-H - .2, -.06), (H + .2, -.06), (H + .2, -.6), (-H - .2, -.6)], 'steeldk')
for sg in (-1, 1):                                                          # plate girders, deepest over the pivot
    n = 12
    for k in range(n):
        a, b = MID - SW + 2 * SW * k / n, MID - SW + 2 * SW * (k + 1) / n; h = lambda u: 1.1 + .9 * (1 - abs(u - MID) / SW)
        o, i = sg * (H + .55), sg * (H + .2); c = L.p((a + b) / 2)
        for v, t in ((o, sg * 60), (i, 0)): s.face('solid', 'steel', [L.p(a, v, -1.0), L.p(b, v, -1.0), L.p(b, v, h(b)), L.p(a, v, h(a))], L.p((a + b) / 2, t))
        s.face('solid', 'white', [L.p(a, o, h(a)), L.p(b, o, h(b)), L.p(b, i, h(b)), L.p(a, i, h(a))], (c[0], 99, c[2])); s.face('solid', 'steeldk', [L.p(a, o, -1), L.p(b, o, -1), L.p(b, i, -1), L.p(a, i, -1)], (c[0], -99, c[2]))
        s.rod(L.p(a, o + sg * .04, -1), L.p(a, o + sg * .04, h(a)), .09, 'steeldk', 4)
    for u in (MID - SW, MID + SW): s.face('solid', 'steel', [L.p(u, sg * (H + .2), -1), L.p(u, sg * (H + .55), -1), L.p(u, sg * (H + .55), 1.1), L.p(u, sg * (H + .2), 1.1)], L.p(u * 3 - MID * 2 if 0 < u * 3 - MID * 2 < L.len else (1 if u < MID else L.len - 1)))
c = L.p(MID)[::2]; y = L.p(MID)[1]
s.turned(c, [(5.0, -5), (5.0, y - 2.2), (4.4, y - 2.2), (4.4, y - 1.4), (3.4, y - 1.4), (3.4, y - .5)], ['concrete', 'stonedk', 'concrete', 'metal', 'metal'], 28)
for sg in (-1, 1):                                                          # timber fenders guiding the boats, up and down stream
    for e in (-1, 1):
        A, B = L.p(MID + e * 5.6, sg * 5), L.p(MID + e * 3.2, sg * 24)
        for t in range(6): q = [A[k] + (B[k] - A[k]) * t / 5 for k in range(3)]; s.rod((q[0], -5, q[2]), (q[0], 2.7, q[2]), .28, 'wood', 6, 'solid')
        for h in (1.0, 2.1): s.rod((A[0], h, A[2]), (B[0], h, B[2]), .2, 'wood', 4, 'solid')
    q = L.p(MID, sg * 25); s.turned(q[::2], [(1.6, -5), (1.6, 2.6), (.4, 3.4)], 'wood', 10)
a, b = L.p(52, H + .4), L.p(56, H + .4); g = frame(math.degrees(math.atan2(b[2] - a[2], b[0] - a[0])), a[0], a[2]); v = 1 if (g(0, 1)[0] - L.p(52)[0]) ** 2 + (g(0, 1)[1] - L.p(52)[2]) ** 2 > H * H * 1.1 else -1; y = a[1]   # the bridge-keeper's hut
v0, v1 = (.1, 3.4) if v > 0 else (-3.4, -.1)
s.box(g, -1.5, 2.5, -5, y - .1, v0, v1, 'concrete'); s.box(g, -1.4, 2.4, y - .1, y + 2.7, v0 + .1, v1 - .1, 'white'); s.hip(g, -1.4, 2.4, v0 + .1, v1 - .1, y + 2.9, 1.1, 'white', steps=1, over=.4)
for w in sides(g, -1.4, 2.4, v0 + .1, v1 - .1): s.window(w, w.len / 2, y + .9, w.len - 1.4, 1.2, frame='steel')
s.flush()

# ============================================================================================ Somerset Bridge (the smallest drawbridge in the world)
L = Line('somersetbridge'); s = Site('somersetbridge'); H = L.half; A0, A1 = 10.5, 28.5
for a, b, e in ((0, A0, 1), (A1, L.len, -1)):                               # stone abutments with parapets and end posts
    sweep(s, L, a, b, [(-H - .5, -.06), (H + .5, -.06), (H + .9, ('y', -4)), (-H - .9, ('y', -4))], 'stone')
    for sg in (-1, 1):
        sweep(s, L, a, b, box(sg * H, sg * (H + .5), -.1, .95), 'stone'); sweep(s, L, a, b, box(sg * (H - .1), sg * (H + .6), .95, 1.15), 'white')
        u = b if e > 0 else a; sweep(s, L, u - 1 if e > 0 else u, u if e > 0 else u + 1, box(sg * (H - .15), sg * (H + .75), -.1, 1.6), 'stone'); sweep(s, L, u - 1.1 if e > 0 else u - .1, u + .1 if e > 0 else u + 1.1, box(sg * (H - .25), sg * (H + .85), 1.6, 1.8), 'white')
        for h in (.4, 1.7, 3.0):                                            # stone courses
            y = L.p((a + b) / 2)[1] - h; sweep(s, L, a, b, box(sg * (H + .5), sg * (H + .62 + h * .1), ('y', y - .12), ('y', y)), 'stonedk', 'fine')
C = (A0 + A1) / 2
sweep(s, L, A0, C - .45, [(-H - .2, -.06), (H + .2, -.06), (H + .2, -.35), (-H - .2, -.35)], 'wood'); sweep(s, L, C + .45, A1, [(-H - .2, -.06), (H + .2, -.06), (H + .2, -.35), (-H - .2, -.35)], 'wood')
sweep(s, L, C - .4, C + .4, box(-H - .2, H + .2, -.3, -.03), 'rail')         # the flap a yacht's mast slips through
for v in (-H, -H / 2, 0, H / 2, H):
    sweep(s, L, A0, A1, box(v - .16, v + .16, -.85, -.35), 'wood')
    for u0, u1 in ((A0, C - 3), (A1, C + 3)):                                # the diagonal struts, wall to beam
        p = L.p(u0, v); s.rod((p[0], .7, p[2]), L.p(u1, v, -.75), .17, 'wood', 5, 'solid')
for sg in (-1, 1):
    for h in (.55, 1.1):
        for a, b in ((A0, C - .5), (C + .5, A1)): sweep(s, L, a, b, box(sg * (H + .05), sg * (H + .17), h - .07, h + .07), 'rail')
    for k in range(9): u = A0 + .3 + (A1 - A0 - .6) * k / 8; s.rod(L.p(u + (.5 if k == 4 else 0), sg * (H + .11), -.3), L.p(u + (.5 if k == 4 else 0), sg * (H + .11), 1.2), .09, 'rail', 4, 'solid')
    s.rod(L.p(C - .5, sg * (H + .11), .8), L.p(C, sg * (H + .11), .45), .035, 'metal', 4); s.rod(L.p(C, sg * (H + .11), .45), L.p(C + .5, sg * (H + .11), .8), .035, 'metal', 4)
s.flush()

# ============================================================================================ the Unfinished Church
s = Site('church'); f = frame(-17.7, 160.7 - 178, -2185.0 + 2183)                # u: nave towards the apse, v: across
def ruin(p, q, y1, holes=(), t=.8, mat='grey', y0=-2, jag=0.0, seed=0):
    """a free-standing wall with pointed openings right through it. holes: (centre, sill, width, springing height)."""
    p, q = f(*p), f(*q); w = Wall(p, q); In = lambda a, y: w(a, y, -t); Ou = lambda a, y: w(a, y, 0); far = lambda a, y, k: w(a, y, k * 90)
    def piece(P):                                       # one upright slab, P = outline in (a, y)
        s.face('solid', mat, [Ou(*x) for x in P], far(*P[0], 1)); s.face('solid', mat, [In(*x) for x in P], far(*P[0], -1))
    def rim(a, b, to, m=mat): s.face('solid', m, [Ou(*a), Ou(*b), In(*b), In(*a)], w(to[0], to[1], -t / 2))
    top = lambda a: y1 + jag * (math.sin(a * 1.9 + seed) + .6 * math.sin(a * 4.7 + seed * 2)) * .6
    cut = [0]; H = sorted(holes)
    for c, _, ww, _ in H: cut += [c - ww / 2, c + ww / 2]
    cut.append(w.len)
    for a, b in zip(cut[::2], cut[1::2]):
        n = max(1, int((b - a) / 1.6)) if jag else 1; X = [a + (b - a) * k / n for k in range(n + 1)]
        for x, x1 in zip(X, X[1:]): piece([(x, y0), (x1, y0), (x1, top(x1)), (x, top(x))]); rim((x, top(x)), (x1, top(x1)), ((x + x1) / 2, 99))
    for c, sill, ww, sp in H:
        a, b = c - ww / 2, c + ww / 2; r = ww * 1.05                                # two arcs meeting in a point
        arc = [(a, sp)]
        for k in range(1, 6): x = a + ww / 2 * k / 5; arc.append((x, sp + math.sqrt(max(0, r * r - (a + r - x) ** 2))))
        arc += [(2 * c - x, y) for x, y in arc[-2::-1]]
        if sill > y0: piece([(a, y0), (b, y0), (b, sill), (a, sill)]); rim((a, sill), (b, sill), (c, 99))
        rim((a, max(sill, y0)), (a, sp), (c, sp)); rim((b, max(sill, y0)), (b, sp), (c, sp))
        for m, n in zip(arc, arc[1:]): piece([m, n, (n[0], top(n[0])), (m[0], top(m[0]))]); rim(m, n, (c, sp - .5)); rim((m[0], top(m[0])), (n[0], top(n[0])), (m[0], 99))
        for g, h in zip(arc, arc[1:]): s.rod(w(*g, .05), w(*h, .05), .11, 'greydk', 4)
    rim((0, y0), (0, top(0)), (-50, 0)); rim((w.len, y0), (w.len, top(w.len)), (w.len + 50, 0))
def butt(u, v, du, dv, h):                               # stepped buttress, sticking out by (du, dv)
    for k, y in ((1, h * .55), (.62, h * .85)):
        a, b = (u - .45, u + .45) if dv else sorted((u, u + du * k)); c, d = sorted((v, v + dv * k)) if dv else (v - .45, v + .45)
        s.box(f, a, b, -2, y, c, d, 'greydk')
V = 14.9; UT = 19.8
low = [(c, 1.8, 1.3, 4.2) for c in (2.4, 6.2, 10.0, 13.8, 17.4)]
ruin((UT, 0), (0, 0), 7.6, [(UT - c, a, b, d) for c, a, b, d in low], jag=.35)              # north and south aisles
ruin((0, V), (UT, V), 7.6, low, jag=.35, seed=2)
ruin((0, 0), (0, V), 8.4, [(2.4, 1.8, 1.3, 4.2), (V / 2, -2, 2.6, 4.2), (V - 2.4, 1.8, 1.3, 4.2)], jag=.5, seed=4)
for v in (4.0, V - 4.0 + .8):                                                              # the nave arcades on round piers
    ruin((UT, v - .8) if v < 5 else (0, v), (0, v - .8) if v < 5 else (UT, v), 9.6, [(c, -2, 3.0, 4.4) for c in (2.6, 6.3, 10.0, 13.7, 17.3)], jag=.3, seed=v)
    for c in (.45, 4.45, 8.15, 11.85, 15.5): s.turned(f(UT - c if v < 5 else c, v - .4), [(.62, -2), (.62, 3.6), (.8, 3.8), (.8, 4.3)], ['ochre', 'grey', 'grey'], 12)
T0, T1, W0, W1 = UT, UT + 7.4, V / 2 - 3.7, V / 2 + 3.7                                     # the tower over the crossing
big = [(3.7, -2, 4.6, 4.6)]
for p, q, k in (((T1, W0), (T0, W0), 1), ((T0, W1), (T1, W1), 2), ((T0, W0), (T0, W1), 3), ((T1, W1), (T1, W0), 4)):
    ruin(p, q, 11.4, big, t=1.0, seed=k); ruin(p, q, 17.6, [(2.2, 13, .9, 14.6), (5.2, 13, .9, 14.6)], t=1.0, y0=11.4, jag=.3, seed=k)
sq = lambda g: [f(T0 - g, W0 - g), f(T1 + g, W0 - g), f(T1 + g, W1 + g), f(T0 - g, W1 + g)]
for i, w in enumerate(walls(sq(.0))):
    for y in (11.2, 16.6): s.bar(w, -.15, w.len + .15, y, y + .35, 0, .18, 'greydk')
for u, v in ((T0, W0), (T1, W0), (T1, W1), (T0, W1)): c = (u + (.35 if u == T0 else -.35), v + (.35 if v == W0 else -.35)); s.box(f, c[0] - .75, c[0] + .75, -2, 13.4, c[1] - .75, c[1] + .75, 'greydk'); s.box(f, c[0] - .6, c[0] + .6, 13.4, 18.7, c[1] - .6, c[1] + .6, 'grey')
for v0, v1, sg in ((-4.6, W0, -1), (W1, V + 4.6, 1)):                                        # transepts with big end windows
    a, b = (v0, v1) if sg < 0 else (v1, v0)
    ruin((T1, a), (T0, a), 9.4, [(3.7, 2, 2.6, 5.2)], jag=.5, seed=5 + sg) if sg < 0 else ruin((T0, a), (T1, a), 9.4, [(3.7, 2, 2.6, 5.2)], jag=.5, seed=7)
    L_ = abs(v1 - v0)
    for u, rev in ((T0, sg > 0), (T1, sg < 0)):
        p, q = ((u, v0), (u, v1)) if u == T0 else ((u, v1), (u, v0)); ruin(p, q, 8.8, [(L_ * .5, 2, 1.2, 4.8)], jag=.4, seed=u)
A = [(T1, W0 - .2), (T1 + 5.2, W0 - .2), (T1 + 8.4, V / 2 - 1.8), (T1 + 8.4, V / 2 + 1.8), (T1 + 5.2, W1 + .2), (T1, W1 + .2)]  # the apse
for k, (p, q) in enumerate(zip(A, A[1:])):
    l = math.hypot(q[0] - p[0], q[1] - p[1]); ruin(p, q, 9.0, [(l / 2, 2.4, 1.3, 5.6)], jag=.35, seed=k) 
    if k: butt(p[0], p[1], .9, 0, 8.6)
for c in (.5, 4.3, 8.1, 11.9, 15.7): butt(c, 0, 0, -1.0, 7.4); butt(c, V, 0, 1.0, 7.4)
for v in (.4, V - .4): butt(0, v, -1.0, 0, 7.6)
for u in (T0 + .5, T1 - .5): butt(u, -4.6, 0, -1.0, 8.4); butt(u, V + 4.6, 0, 1.0, 8.4)
s.box(f, .8, UT, -2, .1, .8, V - .8, 'grass')
s.flush()
kit.export(os.path.join(here, '..', '..', 'js', 'models', 'bridges.js'), os.path.join(here, 'bridges.blend'), 'tools/blender/bridges.py')
