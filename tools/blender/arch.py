"""Building helpers for the landmarks (used by landmarks.py). Game coordinates: +X east, +Y up, +Z south, metres.
Everything is gathered per landmark into three layers, which the game shows at different ranges (js/landmarks.js):
  solid  walls, roofs, towers      outlined, always drawn
  glass  windows, clock faces      flat colour, depth-biased so they never flicker against the wall
  fine   frames, rails, balusters  only drawn close up"""
import math
import kit

FLAGS = {'solid': (), 'glass': ('decal', 'noOutline'), 'fine': ('fine', 'noOutline')}

class Site:
    def __init__(self, name):
        self.node = kit.node(name)
        self.name = name
        self.bins = {}
    def add(self, layer, mat, V, F):
        vs, fs, ms, mats = self.bins.setdefault(layer, ([], [], [], []))
        if mat not in mats:
            mats.append(mat)
        k, o = mats.index(mat), len(vs)
        vs.extend(V); fs.extend(tuple(i + o for i in f) for f in F); ms.extend([k] * len(F))
    def flush(self):
        for layer, (V, F, M, mats) in self.bins.items():
            kit.mesh('%s_%s' % (self.name, layer), V, F, mats, self.node, M, sharp=32, fix=False, flags=FLAGS[layer])

    # ------------------------------------------------------------------------------------------ solids
    def prism(self, poly, y0, y1, mat, top=None, layer='solid', bottom=False):
        """an upright prism over a plan polygon [(x, z)]; `top` = material of the lid (default: the wall's)."""
        P = ccw(poly); n = len(P)
        for i in range(n):
            a, b = P[i], P[(i + 1) % n]
            self.add(layer, mat, [(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])], [(0, 1, 2, 3)])
        self.add(layer, top or mat, [(p[0], y1, p[1]) for p in P], [tuple(range(n))])
        if bottom:
            self.add(layer, mat, [(p[0], y0, p[1]) for p in P], [tuple(reversed(range(n)))])
    def box(self, f, u0, u1, y0, y1, v0, v1, mat, layer='solid', bottom=False, top=None):
        self.prism([f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)], y0, y1, mat, top, layer, bottom)
    def frustum(self, P0, y0, P1, y1, mat, lid=False, layer='solid'):
        """sloping faces between two rings with the same number of points."""
        if area(P0) > 0:
            P0, P1 = P0[::-1], P1[::-1]
        n = len(P0)
        for i in range(n):
            j = (i + 1) % n
            q = [(P0[i][0], y0, P0[i][1]), (P0[j][0], y0, P0[j][1]), (P1[j][0], y1, P1[j][1]), (P1[i][0], y1, P1[i][1])]
            self.add(layer, mat, q, [(0, 1, 2, 3)])
        if lid:
            self.add(layer, mat, [(p[0], y1, p[1]) for p in P1], [tuple(range(n))])
    def turned(self, c, prof, mat, n=32, lid=True, layer='solid', phase=0.0):
        """a round (or n-sided) tower from a profile [(radius, y)]; mat = one name, or one per band."""
        for i in range(len(prof) - 1):
            (r0, y0), (r1, y1) = prof[i], prof[i + 1]
            V, F = [], []
            for r, y in ((r0, y0), (r1, y1)):
                for k in range(n):
                    a = 2 * math.pi * k / n + phase
                    V.append((c[0] + r * math.cos(a), y, c[1] + r * math.sin(a)))
            for k in range(n):
                j = (k + 1) % n
                F.append((k, n + k, n + j, j))
            self.add(layer, mat if isinstance(mat, str) else mat[i], V, F)
        if lid:
            r, y = prof[-1]
            self.add(layer, mat if isinstance(mat, str) else mat[-1],
                     [(c[0] + r * math.cos(2 * math.pi * k / n + phase), y, c[1] + r * math.sin(2 * math.pi * k / n + phase)) for k in range(n)],
                     [tuple(reversed(range(n)))])
    def rod(self, a, b, r, mat, n=6, layer='fine'):
        import numpy as np
        a, b = np.array(a, float), np.array(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(d, u)
        V = [tuple(c + r * (math.cos(2 * math.pi * k / n) * u + math.sin(2 * math.pi * k / n) * w)) for c in (a, b) for k in range(n)]
        F = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)] + [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
        self.add(layer, mat, V, F)

    # ------------------------------------------------------------------------------------------ roofs
    def hip(self, f, u0, u1, v0, v1, y, rise, mat, over=0.6, steps=4, fascia=0.35):
        """the Bermuda roof: white stone courses stepping up to a short ridge."""
        u0, u1, v0, v1 = u0 - over, u1 + over, v0 - over, v1 + over
        h = min(u1 - u0, v1 - v0) / 2 * 0.94
        ring = lambda t: [f(u0 + h * t, v0 + h * t), f(u1 - h * t, v0 + h * t), f(u1 - h * t, v1 - h * t), f(u0 + h * t, v1 - h * t)]
        self.prism(ring(0), y - fascia, y, mat, bottom=True)
        for k in range(steps):
            a, b = k / steps, (k + 1) / steps
            self.frustum(ring(a), y + rise * a, ring(b), y + rise * (b - 0.28 / steps), mat)
            self.frustum(ring(b), y + rise * (b - 0.28 / steps), ring(b), y + rise * b, mat, lid=k == steps - 1)
    def gable(self, f, u0, u1, v0, v1, y, rise, roof, wall, along='u', over=0.5, thick=0.35):
        """pitched roof; `along` = the direction of the ridge. The end walls close with a triangle of `wall`."""
        g = f if along == 'u' else (lambda a, b: f(b, a))
        a0, a1, b0, b1 = (u0, u1, v0, v1) if along == 'u' else (v0, v1, u0, u1)
        m, hw = (b0 + b1) / 2, (b1 - b0) / 2
        P = lambda a, b, yy: (*[g(a, b)[0]], yy, g(a, b)[1])
        for a, s in ((a0, -1), (a1, 1)):
            self.face('solid', wall, [P(a, b0, y), P(a, b1, y), P(a, m, y + rise)], P(a + s, m, y + rise / 3))
        o, k = over, rise / hw
        A0, A1 = a0 - o, a1 + o
        for s in (-1, 1):
            e = m + s * (hw + o); ye = y - o * k
            q = [P(A0, e, ye + thick), P(A1, e, ye + thick), P(A1, m, y + rise + thick), P(A0, m, y + rise + thick)]
            self.face('solid', roof, q, P((a0 + a1) / 2, m + s * hw * 2, y + rise * 3))
            self.face('solid', roof, [P(A0, e, ye), P(A1, e, ye), P(A1, e, ye + thick), P(A0, e, ye + thick)], P((a0 + a1) / 2, e + s * 9, ye))
            for a, t in ((A0, -1), (A1, 1)):
                self.face('solid', roof, [P(a, e, ye), P(a, m, y + rise), P(a, m, y + rise + thick), P(a, e, ye + thick)], P(a + t * 9, e, ye))
    def face(self, layer, mat, pts, toward):
        """one flat polygon turned to face the point `toward`."""
        n = newell(pts); c = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        if sum(n[i] * (toward[i] - c[i]) for i in range(3)) < 0:
            pts = pts[::-1]
        self.add(layer, mat, pts, [tuple(range(len(pts)))])
    def slab_roof(self, poly, y, mat, over=0.7, rise=1.3, inset=3.0, fascia=0.5):
        """white eaves, a low sloping edge and a flat top, over any plan."""
        E = offset(poly, over)
        self.prism(E, y - fascia, y, mat, bottom=True)
        self.frustum(E, y, offset(poly, -inset), y + rise, mat, lid=True)

    # ------------------------------------------------------------------------------------------ wall furniture
    def panel(self, w, a0, a1, y0, y1, mat, out=0.03, layer='glass'):
        self.add(layer, mat, [w(a0, y0, out), w(a1, y0, out), w(a1, y1, out), w(a0, y1, out)], [(0, 1, 2, 3)])
    def bar(self, w, a0, a1, y0, y1, o0, o1, mat, layer='solid'):
        """a box standing on a wall between depths o0 and o1."""
        V = [w(a, y, o) for o in (o0, o1) for a, y in ((a0, y0), (a1, y0), (a1, y1), (a0, y1))]
        self.add(layer, mat, V, [(4, 5, 6, 7), (3, 7, 6, 2), (0, 1, 5, 4), (0, 4, 7, 3), (1, 2, 6, 5), (0, 3, 2, 1)])
    def window(self, w, a, y, ww, hh, frame='white', glass='glass', arch=False, sill=True, shutter=None, out=0.03, surround=0.14):
        hw = ww / 2
        shape = [(-hw, 0), (hw, 0), (hw, hh)]
        if arch:
            shape = [(-hw, 0), (hw, 0)] + [(hw * math.cos(math.pi * k / 8), hh + hw * math.sin(math.pi * k / 8)) for k in range(9)]
        else:
            shape.append((-hw, hh))
        self.add('glass', glass, [w(a + p, y + q, out) for p, q in shape], [tuple(range(len(shape)))])
        if frame:
            cy = hh * 0.5
            big = [(p + math.copysign(surround, p) if abs(p) > .01 else p, q + (surround if q > cy else -surround)) for p, q in shape]
            n = len(shape)
            V = [w(a + p, y + q, out + 0.07) for p, q in shape] + [w(a + p, y + q, out + 0.07) for p, q in big]
            self.add('fine', frame, V, [(n + i, n + (i + 1) % n, (i + 1) % n, i) for i in range(n)])
            top = hh + (hw if arch else 0)
            for p0, p1, q0, q1 in ((-.04, .04, 0, top), (-hw, hw, hh * .52 - .04, hh * .52 + .04)):
                self.panel(w, a + p0, a + p1, y + q0, y + q1, frame, out + 0.05, 'fine')
        if sill and frame:
            self.bar(w, a - hw - .2, a + hw + .2, y - .22, y - .08, 0, .22, frame, 'fine')
        if shutter:
            for s in (-1, 1):
                m = a + s * (hw + ww * .27)
                self.panel(w, m - ww * .23, m + ww * .23, y - .05, y + hh + .05, shutter, out + 0.02)
    def windows(self, w, y0, floors, fh, pitch, ww, hh, margin=1.5, skip=(), **k):
        n = max(1, int((w.len - 2 * margin) / pitch) + 1) if w.len > 2 * margin else 0
        for fl in range(floors):
            for i in range(n):
                if (fl, i) not in skip:
                    self.window(w, w.len / 2 + (i - (n - 1) / 2) * pitch, y0 + fl * fh, ww, hh, **k)
    def arcade(self, w, a0, a1, n, y0, spring, y1, thick, wall, trim=None, pier=0.35, depth=0.0, seg=10, layer='solid'):
        """n round arches in a wall panel: piers, arch rings, soffits. `depth` pushes the panel out from the wall line."""
        bw = (a1 - a0) / n; hw = bw / 2 - pier; o1 = depth; o0 = depth - thick
        for i in range(n + 1):
            c = a0 + i * bw
            self.bar(w, max(a0, c - pier), min(a1, c + pier), y0, spring, o0, o1, wall, layer)
            if trim:
                self.bar(w, max(a0, c - pier - .1), min(a1, c + pier + .1), spring - .12, spring + .14, o0 - .08, o1 + .1, trim, layer)
        for i in range(n):
            c = a0 + (i + .5) * bw
            pts = [(c + hw * math.cos(math.pi * k / seg), spring + min(hw, y1 - spring - .15) * math.sin(math.pi * k / seg)) for k in range(seg + 1)]
            pts = [(c + bw / 2, spring)] + pts + [(c - bw / 2, spring)]
            for o, flip in ((o1, False), (o0, True)):
                for (p, q), (r, s) in zip(pts, pts[1:]):
                    if abs(p - r) < 1e-6: continue
                    f = [w(r, s, o), w(p, q, o), w(p, y1, o), w(r, y1, o)]
                    self.add(layer, wall, f[::-1] if flip else f, [(0, 1, 2, 3)])
            for (p, q), (r, s) in zip(pts[1:-1], pts[2:-1]):
                self.add(layer, wall, [w(p, q, o0), w(p, q, o1), w(r, s, o1), w(r, s, o0)], [(0, 1, 2, 3)])
            if trim:
                R = lambda r0: [(c + r0 * math.cos(math.pi * k / seg), spring + r0 * min(hw, y1 - spring - .15) / hw * math.sin(math.pi * k / seg)) for k in range(seg + 1)]
                A, Bq = R(hw), R(hw + .3)
                for k in range(seg):
                    self.add('glass', trim, [w(*A[k], o1 + .04), w(*Bq[k], o1 + .04), w(*Bq[k + 1], o1 + .04), w(*A[k + 1], o1 + .04)], [(0, 1, 2, 3)])
        self.bar(w, a0, a1, y1 - .02, y1, o0, o1, wall, layer)
    def balustrade(self, w, a0, a1, y, mat, h=1.0, pitch=0.45, out=0.0, post=4.0):
        """rail and plinth always; balusters close up."""
        self.bar(w, a0, a1, y + h - .16, y + h, out - .14, out + .14, mat)
        self.bar(w, a0, a1, y, y + .14, out - .12, out + .12, mat)
        n = max(1, round((a1 - a0) / post))
        for i in range(n + 1):
            c = a0 + (a1 - a0) * i / n
            self.bar(w, c - .2, c + .2, y, y + h + .08, out - .2, out + .2, mat)
        k = int((a1 - a0) / pitch)
        for i in range(1, k):
            c = a0 + (a1 - a0) * i / k
            self.bar(w, c - .07, c + .07, y + .14, y + h - .16, out - .07, out + .07, mat, 'fine')

    def balconies(self, poly, y0, floors, fh, pink, deep, white, skirt, depth=1.7, bay=4.2, solid_under=20, plain=(), top_extra=0.9):
        """a hotel block: recessed balconies divided by fins on the long sides, arches on the top floor, plain end walls."""
        O = ccw(poly); I = offset(O, -depth); n = len(O); y1 = y0 + floors * fh + top_extra
        self.prism(I, y0 - skirt, y1, deep)
        for i in range(n):
            j = (i + 1) % n
            w, wi = Wall(O[i], O[j]), Wall(I[i], I[j])
            Q = [O[i], O[j], I[j], I[i]]
            if w.len < solid_under or i in plain:
                self.prism(Q, y0 - skirt, y1, pink)
                if w.len > 5:
                    self.windows(w, y0 + .9, floors, fh, 4.0, 1.3, 1.5, margin=2.4)
                continue
            self.prism(Q, y0 - skirt, y0 + .12, pink)
            nb = max(1, round(w.len / bay)); b = w.len / nb
            off = (wi.p[0] - O[i][0]) * w.d[0] + (wi.p[1] - O[i][1]) * w.d[1]          # where the inner wall starts along the outer one
            for k in range(1, floors):
                self.prism(Q, y0 + k * fh - .13, y0 + k * fh + .12, pink, bottom=True)
            for k in range(nb + 1):
                self.bar(w, max(0, k * b - .2), min(w.len, k * b + .2), y0, y1, -depth, .06, pink)
            for fl in range(floors):
                y = y0 + fl * fh + .12
                for k in range(nb):
                    a0, a1 = max(k * b + .5, off + .3), min((k + 1) * b - .5, off + wi.len - .3)
                    if a1 - a0 > 1:
                        self.panel(w, a0, a1, y + .05, y + 2.25, 'glass', -depth + .04)
                        self.panel(w, (a0 + a1) / 2 - .05, (a0 + a1) / 2 + .05, y + .05, y + 2.25, white, -depth + .09, 'fine')
                self.bar(w, .2, w.len - .2, y + .92, y + 1.02, -.1, 0, white)
                self.bar(w, .2, w.len - .2, y + .1, y + .16, -.08, -.02, white, 'fine')
                m = int(w.len / .8)
                for k in range(1, m):
                    c = w.len * k / m
                    self.add('fine', white, [w(c - .03, y + .1, -.05), w(c + .03, y + .1, -.05), w(c + .03, y + .92, -.05), w(c - .03, y + .92, -.05)], [(0, 1, 2, 3), (3, 2, 1, 0)])
            self.arcade(w, 0, w.len, nb, y0 + (floors - 1) * fh + 1.2, y0 + (floors - 1) * fh + 1.25, y1, .35, pink, pier=.2, depth=.03)
        return y1

# ---------------------------------------------------------------------------------------------- plan geometry
def area(P):
    return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) / 2
def ccw(P):
    """order so that walls built a->b, bottom to top, face outward (x east, z south)."""
    return list(P) if area(P) < 0 else list(P)[::-1]
def offset(P, d):
    """grow (d > 0) or shrink a plan by d metres, mitred corners; keeps the caller's point order."""
    n = len(P); s = 1 if area(P) > 0 else -1; out = []
    for i in range(n):
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        def nrm(p, q):
            l = math.hypot(q[0] - p[0], q[1] - p[1]); return (s * (q[1] - p[1]) / l, -s * (q[0] - p[0]) / l)
        n1, n2 = nrm(a, b), nrm(b, c)
        k = d / max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1])
        out.append((b[0] + (n1[0] + n2[0]) * k, b[1] + (n1[1] + n2[1]) * k))
    return out
def newell(p):
    n = [0, 0, 0]
    for i in range(len(p)):
        a, b = p[i], p[(i + 1) % len(p)]
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1])
    return n

class Wall:
    """wall line p -> q seen from outside, left to right: w(a, y, out) = the point a metres along, y up, `out` proud of the wall."""
    def __init__(self, p, q):
        self.p, self.q = p, q
        self.len = math.hypot(q[0] - p[0], q[1] - p[1])
        self.d = ((q[0] - p[0]) / self.len, (q[1] - p[1]) / self.len)
        self.n = (-self.d[1], self.d[0])
    def __call__(self, a, y, out=0.0):
        return (self.p[0] + self.d[0] * a + self.n[0] * out, y, self.p[1] + self.d[1] * a + self.n[1] * out)

def walls(poly):
    P = ccw(poly)
    return [Wall(P[i], P[(i + 1) % len(P)]) for i in range(len(P))]

def frame(angle_deg=0.0, ox=0.0, oz=0.0):
    """local plan axes: u to the building's right, v towards its front (south), turned by angle."""
    c, s = math.cos(math.radians(angle_deg)), math.sin(math.radians(angle_deg))
    return lambda u, v: (ox + u * c - v * s, oz + u * s + v * c)
def sides(f, u0, u1, v0, v1):
    """the four walls of a rectangle in a frame: south, east, north, west."""
    return (Wall(f(u0, v1), f(u1, v1)), Wall(f(u1, v1), f(u1, v0)), Wall(f(u1, v0), f(u0, v0)), Wall(f(u0, v0), f(u0, v1)))
