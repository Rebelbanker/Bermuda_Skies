"""Bermuda's everyday houses, shops and garden pieces, for the 21,000 buildings that are not landmarks.
Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/houses.py
Writes js/models/houses.js (read by js/houses.js and js/gardens.js) and houses.blend (to look at; edit this script, not the .blend).

Game axes: +X right, +Y up, +Z the front (street) side, metres, ground floor at y 0, origin at the middle of the footprint.
Every model is built four times: 0 close up, 1 near, 2 middle distance, 3 far. A face carries a PART, not a colour: the game
paints the walls and shutters differently for every house."""
import bpy, math, os, json, base64, random
import numpy as np
here = os.path.dirname(os.path.abspath(__file__))
WALL, ROOF, TRIM, SHUT, GLASS, DOOR, WOOD, STONE, LEAF, LEAF2, FLOWER, AWN = range(12)
SKIRT = 5.0                                              # walls reach this far below the floor, for houses on slopes
H1 = 2.9                                                 # one storey
MODELS = {}

class Side:
    """a wall seen from outside: S(a, y, out), a metres from its left end"""
    def __init__(s, p, q):
        s.p, s.len = p, math.hypot(q[0] - p[0], q[1] - p[1]); s.d = ((q[0] - p[0]) / s.len, (q[1] - p[1]) / s.len); s.n = (-s.d[1], s.d[0])
    def __call__(s, a, y, o=0.0): return (s.p[0] + s.d[0] * a + s.n[0] * o, y, s.p[1] + s.d[1] * a + s.n[1] * o)
def sides(x0, x1, z0, z1):
    return dict(f=Side((x0, z1), (x1, z1)), r=Side((x1, z1), (x1, z0)), b=Side((x1, z0), (x0, z0)), l=Side((x0, z0), (x0, z1)))

class M:
    def __init__(m, lod): m.l, m.T, m.P = lod, [], []
    def face(m, pts, part, layer=0):
        """a flat polygon, counter-clockwise from outside"""
        for i in range(1, len(pts) - 1):
            a, b, c = pts[0], pts[i], pts[i + 1]
            n = np.cross(np.subtract(b, a), np.subtract(c, a))
            if np.linalg.norm(n) < 1e-5: continue
            m.T.append((a, b, c)); m.P.append(part + 16 * layer)
    def toward(m, pts, part, t, layer=0):
        n = sum((np.cross(np.subtract(pts[i], pts[0]), np.subtract(pts[i + 1], pts[0])) for i in range(1, len(pts) - 1)), np.zeros(3))
        m.face(pts if np.dot(n, np.subtract(t, np.mean(pts, 0))) >= 0 else pts[::-1], part, layer)
    def ring(m, A, B, part, layer=0):
        """a band between two loops of corners (wound counter-clockwise seen from below, so the band faces out)"""
        n = len(A)
        for i in range(n): m.face([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]], part, layer)
    def box(m, x0, x1, y0, y1, z0, z1, part, bottom=False, top=None):
        R = lambda y: [(x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0)]
        m.ring(R(y0), R(y1), part); m.face(R(y1), part if top is None else top)
        if bottom: m.face(R(y0)[::-1], part)
    def bar(m, S, a0, a1, y0, y1, o0, o1, part, layer=0):
        q = lambda o: [S(a0, y0, o), S(a1, y0, o), S(a1, y1, o), S(a0, y1, o)]
        A, B = q(o0), q(o1); m.face(B, part, layer)
        for i in range(4): m.face([A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i]], part, layer)
    def flat(m, S, a0, a1, y0, y1, part, layer, o=.03): m.face([S(a0, y0, o), S(a1, y0, o), S(a1, y1, o), S(a0, y1, o)], part, layer)

    # ------------------------------------------------------------------------------------------ roofs
    def courses(m, rise): return [max(3, round(rise / .27)), max(3, min(7, round(rise / .42))), 3, 1][m.l]
    def hip(m, x0, x1, z0, z1, y, pitch=.58, over=.38, rafters=True):
        """white limestone slates in close steps, each course lapping the one below, on a thin eave with rafter ends under it"""
        if rafters: m.rafters(x0, x1, z0, z1, y, over)
        X0, X1, Z0, Z1 = x0 - over, x1 + over, z0 - over, z1 + over; h = min(X1 - X0, Z1 - Z0) / 2; rise = h * pitch
        R = lambda t, yy: [(X0 + h * t, yy, Z1 - h * t), (X1 - h * t, yy, Z1 - h * t), (X1 - h * t, yy, Z0 + h * t), (X0 + h * t, yy, Z0 + h * t)]
        n = m.courses(rise); r = [.10, .13, .2, 0][m.l]
        if m.l < 3: m.ring(R(0, y - .02), R(0, y + r), ROOF)
        if m.l == 0: m.face(R(0, y - .02)[::-1], ROOF)
        for k in range(n):
            a, b = k / n, (k + 1) / n
            m.ring(R(a, y + rise * a + r), R(b, y + rise * b), ROOF)
            if r and k < n - 1: m.ring(R(b, y + rise * b), R(b, y + rise * b + r), ROOF)
        return y + rise
    def rafters(m, x0, x1, z0, z1, y, over):
        if m.l: return
        for S in sides(x0, x1, z0, z1).values():
            n = int(S.len / .75)
            for k in range(n + 1): c = S.len * k / n; m.bar(S, c - .05, c + .05, y - .17, y - .02, 0, over - .08, WOOD)
    def gable(m, x0, x1, z0, z1, y, along='x', pitch=.72, over=.3, end=.12, shaped=None):
        """pitched roof with plain, or shaped (Flemish), gable ends; returns the height of the ridge"""
        P = (lambda a, yy, b: (a, yy, b)) if along == 'x' else (lambda a, yy, b: (b, yy, a))
        a0, a1, b0, b1 = (x0, x1, z0, z1) if along == 'x' else (z0, z1, x0, x1)
        mid, hw = (b0 + b1) / 2, (b1 - b0) / 2; rise = hw * pitch; n = m.courses(rise); r = [.10, .13, .2, 0][m.l]
        A0, A1 = a0 - end, a1 + end
        for s in (-1, 1):
            up = P((a0 + a1) / 2, y + 99, mid + s * 60); H = hw + over; B = lambda t: mid + s * H * (1 - t); base = y - over * pitch; full = rise + over * pitch
            if m.l < 3: m.toward([P(A0, base, B(0)), P(A1, base, B(0)), P(A1, base + r, B(0)), P(A0, base + r, B(0))], ROOF, P((a0 + a1) / 2, base, mid + s * 99))
            if m.l == 0: m.toward([P(A0, base, B(0)), P(A1, base, B(0)), P(A1, y + .02, mid + s * hw), P(A0, y + .02, mid + s * hw)], ROOF, P((a0 + a1) / 2, -999, mid + s * hw))
            for k in range(n):
                t, u = k / n, (k + 1) / n; yt, yu = base + full * t, base + full * u
                m.toward([P(A0, yt + r, B(t)), P(A1, yt + r, B(t)), P(A1, yu, B(u)), P(A0, yu, B(u))], ROOF, up)
                if r and k < n - 1: m.toward([P(A0, yu, B(u)), P(A1, yu, B(u)), P(A1, yu + r, B(u)), P(A0, yu + r, B(u))], ROOF, P((a0 + a1) / 2, yu, mid + s * 99))
                if m.l < 2:
                    for a, e in ((A0, -99), (A1, 99)): m.toward([P(a, yt - .1, B(t)), P(a, yt + r, B(t)), P(a, yu, B(u)), P(a, yu - .1, B(u))], ROOF, P(a + e, yt, B(t)))
        for a, e in ((a0, -1), (a1, 1)): m.toward([P(a, y, b0), P(a, y, b1), P(a, y + rise, mid)], WALL, P(a + e * 99, y, mid))
        if shaped and m.l < 3:                                          # the gable wall carried up past the roof in curves, with a white edge
            q = [(-1.0, 0), (-1.0, .16), (-.80, .22), (-.66, .52), (-.50, .60), (-.34, .92), (-.24, 1.0), (-.2, 1.18), (0, 1.24)]; q = q if m.l < 2 else q[1::2] + q[-1:]
            pr = [(mid + u * (hw + .1), y - .1 + v * (rise + .25)) for u, v in q] + [(mid - u * (hw + .1), y - .1 + v * (rise + .25)) for u, v in q[-2::-1]]
            for a, e in ((a0, -1), (a1, 1)):
                if shaped == 'front' and e < 0: continue
                o, i = a + e * .22, a - e * .2
                for (p, yp), (s, ys) in zip(pr, pr[1:]):
                    c = max(y - .1, min(yp, ys))
                    m.toward([P(o, y - .1, p), P(o, yp, p), P(o, ys, s), P(o, y - .1, s)], WALL, P(a + e * 99, y, mid))
                    m.toward([P(i, y - .1, p), P(i, yp, p), P(i, ys, s), P(i, y - .1, s)], WALL, P(a - e * 99, y, mid))
                    m.toward([P(o + e * .06, yp + .06, p), P(o + e * .06, ys + .06, s), P(i, ys + .06, s), P(i, yp + .06, p)], TRIM, P(a, y + 999, (p + s) / 2 + (p + s - 2 * mid) * 50))
                    if m.l == 0: m.toward([P(o + e * .06, yp + .06, p), P(o + e * .06, ys + .06, s), P(o + e * .06, ys - .1, s), P(o + e * .06, yp - .1, p)], TRIM, P(a + e * 99, y, mid))
        if shaped and m.l == 3:                                         # far away: a plain triangle as tall as the curved gable
            for a, e in ((a0, -1), (a1, 1)):
                if shaped == 'front' and e < 0: continue
                for s in (-1, 1): m.toward([P(a + e * .2, y, b0), P(a + e * .2, y, b1), P(a + e * .2, y + 1.24 * (rise + .25), mid)], WALL, P(a + e * .2 + s * 99, y, mid))
        return y + rise
    def body(m, x0, x1, z0, z1, h, y0=0, quoin=True, band=False, skirt=True, base='lrb'):
        m.ring(*[[(x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0)] for y in (y0 - (SKIRT if skirt else 0), h)], WALL)
        S = sides(x0, x1, z0, z1)
        if m.l < 2 and quoin:
            for s in S.values():
                if m.l == 1:
                    for a in (0, s.len - .36): m.flat(s, a, a + .36, y0, h, TRIM, 1)
                    continue
                n = max(4, int((h - y0) / .42)); st = (h - y0) / n
                for k in range(n):
                    w = .5 if k % 2 else .3
                    m.bar(s, -.04, w, y0 + k * st + .02, y0 + (k + 1) * st - .02, 0, .05, TRIM); m.bar(s, s.len - w, s.len + .04, y0 + k * st + .02, y0 + (k + 1) * st - .02, 0, .05, TRIM)
        if m.l < 2:
            for s in S.values(): m.flat(s, 0, s.len, y0 - .5, y0 + .22, STONE, 1, .02) if y0 == 0 else None
        if m.l < 3 and y0 == 0 and skirt:                                # small basement windows: underground on the flat, seen where the ground falls away
            for k in base:
                n = max(1, int(S[k].len / 4.6))
                for i in range(n):
                    c = S[k].len * (i + .5) / n
                    if m.l < 2: m.flat(S[k], c - .5, c + .5, -2.0, -1.0, TRIM, 1)
                    m.flat(S[k], c - .38, c + .38, -1.88, -1.12, GLASS, 2)
        if band and m.l < 3:
            for s in S.values(): m.bar(s, -.1, s.len + .1, h - .22, h, 0, .14, TRIM) if m.l == 0 else m.flat(s, 0, s.len, h - .24, h, TRIM, 1)
        return S

    # ------------------------------------------------------------------------------------------ on the walls
    def window(m, S, c, y, w=.95, h=1.35, kind='shutter', eyebrow=False):
        """kind: 'shutter' (side-hung, louvred), 'blind' (the Bermuda push-out blind, hinged at the top), 'shop', 'plain'"""
        if m.l > 2: return
        a0, a1, y1 = c - w / 2, c + w / 2, y + h
        if m.l == 2:
            if kind == 'shutter': m.flat(S, a0 - .5, a1 + .5, y, y1, SHUT, 1)
            if kind == 'blind': m.flat(S, a0, a1, y + h * .35, y1 + .05, SHUT, 3, .2); m.flat(S, a0, a1, y, y1, GLASS, 2); return
            m.flat(S, a0 - (.1 if kind == 'plain' else 0), a1 + (.1 if kind == 'plain' else 0), y, y1, GLASS, 2); return
        if m.l == 1:
            m.flat(S, a0 - .12, a1 + .12, y - .14, y1 + .12, TRIM, 1); m.flat(S, a0, a1, y, y1, GLASS, 2)
        else:
            m.flat(S, a0, a1, y, y1, GLASS, 1)
            for p in ((a0 - .11, a0, y - .02, y1 + .11), (a1, a1 + .11, y - .02, y1 + .11), (a0, a1, y1, y1 + .11)): m.bar(S, *p, 0, .09, TRIM)
            m.bar(S, a0 - .2, a1 + .2, y - .14, y - .02, 0, .2, TRIM)
            nx = 2 if kind == 'shop' and w > 1.6 else 1
            for k in range(1, nx + 1): q = a0 + w * k / (nx + 1); m.flat(S, q - .03, q + .03, y, y1, TRIM, 3, .05)
            for q in ((.5,) if h < 1.6 else (.36, .7)): m.flat(S, a0, a1, y + h * q - .03, y + h * q + .03, TRIM, 3, .05)
        if kind == 'shutter':
            for s in (a0 - .58, a1 + .13):
                if m.l: m.flat(S, s, s + .45, y - .03, y1 + .05, SHUT, 2)
                else:
                    m.bar(S, s, s + .45, y - .03, y1 + .05, 0, .08, SHUT)
                    for k in range(1, 6): m.flat(S, s + .06, s + .39, y + h * k / 6 - .03, y + h * k / 6 + .03, WOOD, 2, .1)
        if kind == 'blind':
            o0, o1, yl = .1, .62, y + h * .22
            A = [S(a0 - .08, yl, o1), S(a1 + .08, yl, o1), S(a1 + .08, y1 + .1, o0), S(a0 - .08, y1 + .1, o0)]
            m.face(A, SHUT); m.face([(p[0], p[1] - .05, p[2]) for p in A][::-1], SHUT)
            if m.l == 0:
                for k in range(1, 6):
                    u, v = k / 6, k / 6 + .05; L = lambda t: (yl + (y1 + .1 - yl) * t, o1 + (o0 - o1) * t + .02)
                    m.face([S(a0, *L(u)), S(a1, *L(u)), S(a1, *L(v)), S(a0, *L(v))], WOOD, 1)
                for q in (a0, a1): m.bar(S, q - .02, q + .02, y + .02, y + .07, .05, o1 - .03, WOOD)
        if eyebrow and m.l < 2:                                          # the moulded "eyebrow" over the window
            n, r0, r1 = (7 if m.l == 0 else 4), w / 2 + .12, w / 2 + .32; g = lambda r, k: (c + r * math.cos(math.pi * k / n), y1 + .1 + r * .62 * math.sin(math.pi * k / n))
            for k in range(n):
                q = [g(r0, k), g(r1, k), g(r1, k + 1), g(r0, k + 1)]
                m.face([S(a, yy, .15) for a, yy in q], TRIM, 1)
                if m.l == 0: m.face([S(*q[1], 0), S(*q[2], 0), S(*q[2], .15), S(*q[1], .15)], TRIM); m.face([S(*q[3], 0), S(*q[0], 0), S(*q[0], .15), S(*q[3], .15)], TRIM)
    def door(m, S, c, y=0, w=1.0, h=2.15, eyebrow=True):
        if m.l > 2: return
        a0, a1 = c - w / 2, c + w / 2
        if m.l < 2: m.flat(S, a0 - .16, a1 + .16, y, y + h + .16, TRIM, 1); m.flat(S, a0, a1, y, y + h, DOOR, 2, .05)
        else: m.flat(S, a0, a1, y, y + h, DOOR, 1)
        if m.l == 0:
            for q in (a0 + .12, c + .05):
                for v in (.2, 1.15): m.bar(S, q, q + w / 2 - .17, y + v, y + v + .75, .05, .08, DOOR, 2)
            if eyebrow: m.window_eyebrow(S, c, y + h + .08, w)
    def window_eyebrow(m, S, c, y, w):
        n, r0, r1 = 7, w / 2 + .14, w / 2 + .36; g = lambda r, k: (c + r * math.cos(math.pi * k / n), y + r * .62 * math.sin(math.pi * k / n))
        for k in range(n):
            q = [g(r0, k), g(r1, k), g(r1, k + 1), g(r0, k + 1)]; m.face([S(a, yy, .16) for a, yy in q], TRIM, 1); m.face([S(*q[1], 0), S(*q[2], 0), S(*q[2], .16), S(*q[1], .16)], TRIM)
    def row(m, S, y, n, skip=(), a0=0, a1=None, **k):
        a1 = S.len if a1 is None else a1
        for i in range(n):
            if i not in skip: m.window(S, a0 + (a1 - a0) * (i + .5) / n, y, **k)
    def arms(m, S, c, top, n=5, w=1.7, flare=1.5, run=.34):
        """"welcoming arms": steps that open wider toward the bottom between two low flared walls"""
        if m.l > 2: return
        L = n * run + .5; ws = lambda t: w / 2 + flare * t * t
        if m.l == 2: m.face([S(c - ws(1), 0, L), S(c + ws(1), 0, L), S(c + ws(0), top, .4), S(c - ws(0), top, .4)], STONE); return
        m.face([S(c - ws(0), top, .5), S(c + ws(0), top, .5), S(c + ws(0), top, 0), S(c - ws(0), top, 0)], STONE)
        for k in range(n):
            o0, o1, yy = .5 + k * run, .5 + (k + 1) * run, top * (1 - (k + 1) / n) + .0; a, b = ws(k / n), ws((k + 1) / n); yt = top * (1 - k / n)
            m.face([S(c - a, yy, o0), S(c + a, yy, o0), S(c + a, yt, o0), S(c - a, yt, o0)], STONE)
            m.face([S(c - b, yy, o1), S(c + b, yy, o1), S(c + a, yy, o0), S(c - a, yy, o0)], STONE)
        seg = 5 if m.l == 0 else 2
        for s in (-1, 1):
            for k in range(seg):
                t, u = k / seg, (k + 1) / seg; P = lambda t, e, up: S(c + s * (ws(t) + e), (top * (1 - t) + .55 if up else -3), t * L)
                m.toward([P(t, .26, 1), P(u, .26, 1), P(u, 0, 1), P(t, 0, 1)], TRIM, S(c, 999, 0))
                for e, d in ((0, -s), (.26, s)): m.toward([P(t, e, 0), P(u, e, 0), P(u, e, 1), P(t, e, 1)], WALL, S(c + d * 999, 0, 0))
            m.toward([P(1, 0, 0), P(1, .26, 0), P(1, .26, 1), P(1, 0, 1)], WALL, S(c, 0, 999))
    def chimney(m, S, c, top, base=2.1, proud=.85, eave=2.9):
        """a big outside chimney: wide at the hearth, drawing in over curved shoulders to a tall white shaft with a moulded cap"""
        if m.l == 3:
            q = base * .2; R = lambda y: [S(c - q, y, .75), S(c - q, y, -.25), S(c + q, y, -.25), S(c + q, y, .75)][::-1]
            m.ring(R(eave * 1.1), R(top), TRIM); m.face(R(top), TRIM); return
        prof = [(-SKIRT, 1), (eave * .55, 1), (eave * .8, .86), (eave * 1.05, .62), (eave * 1.4, .47), (eave * 1.75, .41), (top - .5, .38)]
        prof = [prof[0], prof[1], prof[3], prof[-1]] if m.l == 1 else [prof[0], prof[2], prof[-1]] if m.l == 2 else prof
        R = lambda y, k: [S(c - base / 2 * k, y, max(proud * k, .5)), S(c - base / 2 * k, y, -.35), S(c + base / 2 * k, y, -.35), S(c + base / 2 * k, y, max(proud * k, .5))][::-1]
        ps = [(min(y, top - .6), k) for y, k in prof[:-1]] + [(top - .5, prof[-1][1])]
        for (y, k), (v, j) in zip(ps, ps[1:]): m.ring([*R(y, k)], [*R(v, j)], WALL if v <= eave * .82 else TRIM)
        k = prof[-1][1]
        if m.l == 2: m.face(R(top - .5, k), TRIM); return
        for y0, y1, g in ((top - .5, top - .36, 1.3), (top - .36, top - .12, 1.08), (top - .12, top, 1.38)):
            G = lambda y: [S(c - base / 2 * k * g, y, proud * k * .5 + .08 + .5 * g), S(c - base / 2 * k * g, y, .08 + proud * k * .5 - .5 * g), S(c + base / 2 * k * g, y, .08 + proud * k * .5 - .5 * g), S(c + base / 2 * k * g, y, proud * k * .5 + .08 + .5 * g)][::-1]
            m.ring(G(y0), G(y1), TRIM); m.face(G(y1), TRIM); m.face(G(y0)[::-1], TRIM)
    def stack(m, x, z, y0, y1, w=.8):
        """a chimney through the roof"""
        m.box(x - w / 2, x + w / 2, y0, y1, z - w / 2, z + w / 2, TRIM)
        if m.l < 2: g = w / 2 + .12; m.box(x - g, x + g, y1 - .3, y1 - .16, z - g, z + g, TRIM, True); m.box(x - g, x + g, y1, y1 + .12, z - g, z + g, TRIM, True)
    def verandah(m, S, a0, a1, y, h, depth, bays, roof=True, rail=True, floor=True, post=.16, base=True):
        """a covered porch or balcony on white posts with a balustrade"""
        if m.l == 3:
            if roof: m.face([S(a0 - .2, y + h, depth + .2), S(a1 + .2, y + h, depth + .2), S(a1 + .2, y + h + .5, 0), S(a0 - .2, y + h + .5, 0)], ROOF)
            return
        if floor: m.bar(S, a0, a1, y - (.3 if not base else 2.5), y, 0, depth, STONE if base else TRIM)
        for k in range(bays + 1):
            c = a0 + post / 2 + (a1 - a0 - post) * k / bays
            if m.l < 2: m.bar(S, c - post / 2, c + post / 2, y, y + h, depth - post, depth, TRIM)
            else: m.flat(S, c - .12, c + .12, y, y + h, TRIM, 0, depth)
        if m.l < 2: m.bar(S, a0, a1, y + h - .22, y + h, depth - .2, depth + .02, TRIM)
        if rail:
            if m.l < 2: m.bar(S, a0, a1, y + .88, y + .98, depth - .14, depth, TRIM); m.bar(S, a0, a1, y + .08, y + .16, depth - .12, depth - .02, TRIM)
            if m.l == 0:
                n = int((a1 - a0) / .3)
                for k in range(1, n): c = a0 + (a1 - a0) * k / n; m.flat(S, c - .04, c + .04, y + .16, y + .88, TRIM, 0, depth - .05); m.face([S(c + .04, y + .16, depth - .05), S(c - .04, y + .16, depth - .05), S(c - .04, y + .88, depth - .05), S(c + .04, y + .88, depth - .05)], TRIM)
            elif m.l == 1: m.flat(S, a0, a1, y + .3, y + .74, TRIM, 0, depth - .06)
        if roof:
            n = [3, 2, 1][m.l]; o = depth + .3; rise = .75
            for k in range(n):
                t, u = k / n, (k + 1) / n; r = .08 if m.l < 2 else 0
                m.face([S(a0 - .25, y + h + rise * t + r, o * (1 - t)), S(a1 + .25, y + h + rise * t + r, o * (1 - t)), S(a1 + .25, y + h + rise * u, o * (1 - u)), S(a0 - .25, y + h + rise * u, o * (1 - u))], ROOF)
                if m.l < 2: m.face([S(a0 - .25, y + h + rise * t - .05, o * (1 - t)), S(a1 + .25, y + h + rise * t - .05, o * (1 - t)), S(a1 + .25, y + h + rise * t + r, o * (1 - t)), S(a0 - .25, y + h + rise * t + r, o * (1 - t))], ROOF)
            if m.l < 2: m.face([S(a0 - .25, y + h - .05, 0), S(a1 + .25, y + h - .05, 0), S(a1 + .25, y + h - .05, o), S(a0 - .25, y + h - .05, o)], TRIM)
            for a, d in ((a0 - .25, -1), (a1 + .25, 1)): m.toward([S(a, y + h, o), S(a, y + h, 0), S(a, y + h + rise, 0)], ROOF, S(a + d * 999, 0, 0))

def model(name, w, d, storeys, tags):
    """decorator: the function builds one level of detail; w x d is the footprint it stands for"""
    def go(f):
        MODELS[name] = dict(w=w, d=d, storeys=storeys, tags=tags, lods=[]); random.seed(name)
        for l in range(4): m = M(l); f(m); MODELS[name]['lods'].append(m)
    return go

# ==================================================================================================== homes
@model('cottage', 8, 7.5, 1, 'home')
def _(m):
    S = m.body(-4, 4, -3.75, 3.75, H1); m.hip(-4, 4, -3.75, 3.75, H1)
    m.door(S['f'], 4); m.row(S['f'], .85, 3, (1,), eyebrow=True); m.row(S['b'], .85, 2); m.row(S['l'], .85, 2); m.row(S['r'], .85, 1, a0=0, a1=3.4)
    m.chimney(S['r'], 5.2, 5.9, 1.6, .7); m.arms(S['f'], 4, .0 + .02, 1, 1.4, .3)
@model('gable', 12, 7.6, 1, 'home old')
def _(m):
    S = m.body(-6, 6, -3.8, 3.8, H1); t = m.gable(-6, 6, -3.8, 3.8, H1)
    m.door(S['f'], 6); m.row(S['f'], .85, 5, (2,), kind='blind'); m.row(S['b'], .85, 4, kind='blind')
    for s in 'lr': m.chimney(S[s], 3.8, t + 1.5, 2.2, .95); m.window(S[s], 1.2, .9, .75, 1.15, 'plain'); m.window(S[s], 6.4, .9, .75, 1.15, 'plain')
    m.arms(S['f'], 6, .02, 1, 1.6, .4)
@model('porch', 12.5, 11, 1, 'home')
def _(m):
    S = m.body(-6.25, 6.25, -5.5, 3.7, H1); m.hip(-6.25, 6.25, -5.5, 3.7, H1)
    P = m.body(-1.9, 1.9, 3, 5.5, H1 - .1, quoin=True); m.gable(-1.9, 1.9, 1.2, 5.5, H1 - .1, 'z', .8)
    m.door(P['f'], 1.9); m.row(S['f'], .85, 2, a0=.2, a1=4.2, eyebrow=True); m.row(S['f'], .85, 2, a0=8.3, a1=12.3, eyebrow=True)
    m.row(S['b'], .85, 4); m.row(S['l'], .85, 3); m.row(S['r'], .85, 3); m.stack(3.4, -1, H1 + 1, H1 + 3.6)
@model('longhouse', 16, 8.5, 1, 'home old')
def _(m):
    S = m.body(-8, 3, -4.25, 4.25, H1 + .25); t = m.gable(-8, 3, -4.25, 4.25, H1 + .25)
    W = m.body(3, 8, -3.2, 3.2, H1 - .35); u = m.gable(3, 8, -3.2, 3.2, H1 - .35)
    m.chimney(S['l'], 4.25, t + 1.5, 2.3, 1.0, H1 + .25); m.chimney(W['r'], 3.2, u + 1.5, 1.8, .8, H1 - .35)
    m.door(S['f'], 5.5); [m.window(S['f'], a, .95, kind='blind') for a in (1.6, 3.4, 7.6, 9.4)]
    m.row(W['f'], .8, 2, kind='blind'); m.row(S['b'], .95, 4, kind='blind'); m.row(W['b'], .8, 2, kind='blind'); m.arms(S['f'], 5.5, .02, 1, 1.6, .4)
@model('ell', 16, 12, 1, 'home')
def _(m):
    S = m.body(-8, 8, -6, 1.6, H1 + .1); m.hip(-8, 8, -6, 1.6, H1 + .1)
    W = m.body(-8, -1.6, 1, 6, H1 - .1); m.hip(-8, -1.6, -1.5, 6, H1 - .05, rafters=False)
    m.row(W['f'], .85, 2, eyebrow=True); m.row(W['l'], .85, 2); m.door(S['f'], 9.2); m.window(S['f'], 11.6, .85, eyebrow=True); m.window(S['f'], 14, .85, eyebrow=True)
    m.row(S['b'], .85, 5); m.row(S['r'], .85, 2, a0=1, a1=7); m.window(S['l'], 2, .85); m.stack(4.5, -2.2, H1 + 1.2, H1 + 3.7)
    m.verandah(S['f'], 6.6, 15.8, .02, 2.5, 2.0, 4, rail=False)
@model('ellgable', 15.5, 12.5, 1, 'home old')
def _(m):
    S = m.body(-7.75, 7.75, -6.25, .8, H1 + .1); t = m.gable(-7.75, 7.75, -6.25, .8, H1 + .1)
    W = m.body(1.6, 7.75, .6, 6.25, H1 - .1); m.gable(1.6, 7.75, -2, 6.25, H1 - .1, 'z', .74, shaped='front')
    m.chimney(S['l'], 3.5, t + 1.6, 2.2, .95); m.row(W['f'], .85, 2, kind='blind'); m.row(W['r'], .85, 2, kind='blind')
    m.door(S['f'], 7.4); [m.window(S['f'], a, .9, kind='blind') for a in (1.6, 3.4, 5.3)]; m.row(S['b'], .85, 5, kind='blind'); m.arms(S['f'], 7.4, .02, 1, 1.5, .3)
@model('wings', 20, 13, 1, 'home')
def _(m):
    S = m.body(-10, 10, -6.5, 2, H1 + .2); m.hip(-10, 10, -6.5, 2, H1 + .2)
    for x0, x1 in ((-10, -4.2), (4.2, 10)):
        W = m.body(x0, x1, 1, 6.5, H1); m.hip(x0, x1, -1, 6.5, H1 + .02, rafters=False); m.row(W['f'], .85, 2, eyebrow=True); m.row(W['l'], .85, 1, a0=1, a1=5); m.row(W['r'], .85, 1, a0=0, a1=4)
    m.door(S['f'], 10); m.window(S['f'], 7.7, .85); m.window(S['f'], 12.3, .85); m.verandah(S['f'], 6, 14, .02, 2.5, 2.6, 3, rail=False)
    m.row(S['b'], .85, 6); m.row(S['l'], .85, 2, a0=0, a1=6); m.row(S['r'], .85, 2, a0=2.4, a1=8.4); m.stack(-3, -2.2, H1 + 1.6, H1 + 4.2); m.stack(6.5, -2.2, H1 + 1.2, H1 + 3.8)
@model('verandah', 17, 11, 1, 'home')
def _(m):
    y = .55; S = m.body(-8.5, 8.5, -5.5, 3, H1 + y); m.hip(-8.5, 8.5, -5.5, 3, H1 + y)
    m.verandah(S['f'], .2, 16.8, y, 2.55, 2.5, 6); m.door(S['f'], 8.5, y); m.row(S['f'], y + .7, 5, (2,), h=1.6); m.row(S['b'], y + .85, 5); m.row(S['l'], y + .85, 2); m.row(S['r'], y + .85, 2)
    m.arms(Side((-8.5, 5.5), (8.5, 5.5)), 8.5, y, 3, 1.8, .8); m.stack(-4, -1.5, H1 + 1.7, H1 + 4.5)
@model('steps', 23, 11, 1, 'home')
def _(m):
    for x0, x1, z0, z1, h, p in ((-11.5, -4, -4.2, 4.2, H1 - .3, 'g'), (-4, 5, -5.5, 5.5, H1 + .55, 'h'), (5, 11.5, -4.4, 3.4, H1 - .1, 'h')):
        S = m.body(x0, x1, z0, z1, h); t = m.gable(x0, x1, z0, z1, h) if p == 'g' else m.hip(x0, x1, z0, z1, h)
        if x0 < -10: m.chimney(S['l'], 4.2, t + 1.5, 2.1, .95); m.row(S['f'], .8, 3, eyebrow=True); m.row(S['b'], .8, 3)
        elif x0 < 0: m.door(S['f'], 4.5); m.row(S['f'], 1.0, 3, (1,), eyebrow=True); m.row(S['b'], 1.0, 3); m.arms(S['f'], 4.5, .02, 1, 1.8, .5)
        else: m.row(S['f'], .8, 2, eyebrow=True); m.row(S['b'], .8, 2); m.row(S['r'], .8, 2)
@model('georgian', 14, 11, 2, 'home old')
def _(m):
    h = 2 * H1; S = m.body(-7, 7, -5.5, 5.5, h, band=True); m.hip(-7, 7, -5.5, 5.5, h)
    m.door(S['f'], 7, 1.0); m.row(S['f'], 1.2, 5, (2,), h=1.2); m.row(S['f'], H1 + .85, 5, eyebrow=True)
    for s, n in (('b', 4), ('r', 3)): m.row(S[s], .9, n); m.row(S[s], H1 + .85, n)
    m.row(S['l'], H1 + .85, 2, a0=0, a1=4); m.window(S['l'], 9.4, H1 + .85); m.chimney(S['l'], 5.5, h + 4.4, 2.3, .95, h * .8); m.arms(S['f'], 7, 1.0, 6, 1.7, 1.7)
@model('balcony', 17, 11.5, 2, 'home')
def _(m):
    h = 2 * H1; S = m.body(-8.5, 8.5, -5.75, 3.55, h); m.hip(-8.5, 8.5, -5.75, 3.55, h)
    m.verandah(S['f'], 1, 16, 0, H1 - .3, 2.2, 5, roof=False, rail=False); m.verandah(S['f'], 1, 16, H1, H1 - .55, 2.2, 5, base=False)
    for y, d in ((0, 8.5), (H1, 8.5)): m.door(S['f'], d, y + .02, eyebrow=False); m.row(S['f'], y + .75, 5, (2,), h=1.5)
    for s, n in (('b', 5), ('l', 2), ('r', 2)): m.row(S[s], .85, n); m.row(S[s], H1 + .85, n)
    m.stack(5, -2, h + 1, h + 3.6)
@model('villa', 28, 18, 2, 'home big')
def _(m):
    h = 2 * H1; A = m.body(-6, 6, -7, 4, h, band=True); m.hip(-6, 6, -7, 4, h)
    L = m.body(-14, -5.5, -5, 5, H1 + .2); m.hip(-14, -5.5, -5, 5, H1 + .2); R = m.body(5.5, 14, -9, 1.5, H1 + .2); m.hip(5.5, 14, -9, 1.5, H1 + .2)
    F = m.body(7, 13.4, 1, 9, H1); t = m.gable(7, 13.4, -2, 9, H1, 'z', .7); m.chimney(L['l'], 5, H1 + 5, 2.2, .95)
    m.door(A['f'], 6); m.row(A['f'], .85, 3, (1,), eyebrow=True); m.row(A['f'], H1 + .85, 4); m.row(A['b'], .85, 4); m.row(A['b'], H1 + .85, 4)
    m.row(L['f'], .85, 3, eyebrow=True); m.row(L['b'], .85, 3); m.row(R['b'], .85, 3); m.row(R['r'], .85, 3); m.row(F['f'], .85, 2, eyebrow=True); m.row(F['r'], .85, 2); m.row(F['l'], .85, 2)
    m.verandah(A['f'], .3, 11.7, .02, 2.5, 2.6, 4, rail=False); m.stack(3, -2, h + 1.4, h + 4)
@model('flats', 28, 14, 3, 'flats big')
def _(m):
    h = 3 * H1
    for x0, x1, k in ((-14, -4.6, 0), (-4.7, 4.7, 1), (4.6, 14, 0)):
        z1 = 5.2 if k else 4.2; hh = h - (0 if k else H1); S = m.body(x0, x1, -7, z1, hh, base='b'); m.hip(x0, x1, -7, z1, hh)
        for f in range(3 if k else 2):
            m.row(S['f'], f * H1 + .7, 3, h=1.5); m.row(S['b'], f * H1 + .85, 3); m.row(S['l'], f * H1 + .85, 3) if x0 < -9 else None; m.row(S['r'], f * H1 + .85, 3) if x1 > 9 else None
            if f: m.verandah(S['f'], .6, x1 - x0 - .6, f * H1, H1 - .4, 1.8, 3, base=False, roof=f == (2 if k else 1))
        if k: m.door(S['f'], 4.7, eyebrow=False)
@model('shed', 6.5, 4.5, 1, 'shed')
def _(m):
    S = m.body(-3.25, 3.25, -2.25, 2.25, 2.4, quoin=False); m.hip(-3.25, 3.25, -2.25, 2.25, 2.4, .55, .25, rafters=False)
    m.door(S['f'], 4.6, w=.9, h=1.95, eyebrow=False); m.window(S['f'], 1.7, .85, .8, .9, 'plain'); m.window(S['l'], 2.25, .85, .7, .9, 'plain')

# ==================================================================================================== St George's
@model('townhouse', 9.5, 9, 2, 'george')
def _(m):
    h = 2 * H1 - .2; S = m.body(-4.75, 4.75, -4.5, 4.5, h); t = m.gable(-4.75, 4.75, -4.5, 4.5, h, shaped=True)
    m.door(S['f'], 2, eyebrow=True); m.window(S['f'], 4.9, .9, kind='shutter'); m.window(S['f'], 7.6, .9, kind='shutter'); m.row(S['f'], H1 + .7, 3, kind='blind')
    m.row(S['b'], .85, 3); m.row(S['b'], H1 + .7, 3, kind='blind'); m.chimney(S['r'], 4.5, t + 1.9, 2.2, .85, h * .75); m.row(S['l'], H1 + .6, 2, kind='blind'); m.row(S['l'], .85, 2)
@model('street', 16, 9, 2, 'george')
def _(m):
    h = 2 * H1 - .1; S = m.body(-8, 8, -4.5, 4.5, h); t = m.hip(-8, 8, -4.5, 4.5, h)
    m.door(S['f'], 8); m.window(S['f'], 2.6, .5, 2.4, 1.7, 'shop'); m.window(S['f'], 5.6, .8, kind='shutter'); m.window(S['f'], 10.4, .8, kind='shutter'); m.window(S['f'], 13.4, .5, 2.4, 1.7, 'shop')
    m.row(S['f'], H1 + .8, 6); m.row(S['b'], .85, 5); m.row(S['b'], H1 + .8, 5); m.row(S['l'], H1 + .8, 2); m.row(S['r'], .85, 2); m.chimney(S['l'], 4.5, t + 1.5, 2.0, .8, h * .75); m.stack(5, 0, h + 1.4, h + 3.9)
@model('gableend', 7.5, 13, 1, 'george old')
def _(m):
    S = m.body(-3.75, 3.75, -6.5, 6.5, H1 + .3); t = m.gable(-3.75, 3.75, -6.5, 6.5, H1 + .3, 'z', .85, shaped='front')
    m.door(S['f'], 5.6); m.window(S['f'], 2.4, .9, kind='blind'); m.row(S['l'], .9, 4, kind='blind'); m.row(S['r'], .9, 4, kind='blind'); m.chimney(S['b'], 3.75, t + 1.5, 2.1, .95)

# ==================================================================================================== Hamilton
@model('shopgable', 12, 16, 3, 'town')
def _(m):
    h = 3 * H1 + .5; S = m.body(-6, 6, -8, 6, h); m.gable(-6, 6, -8, 6, h, 'z', .75, shaped='front')
    for a in (2.2, 9.8): m.window(S['f'], a, .4, 2.8, 2.2, 'shop')
    m.door(S['f'], 6, h=2.4, eyebrow=False); m.verandah(S['f'], 0, 12, 0, H1 + .1, 2, 4, roof=False, rail=False); m.verandah(S['f'], 0, 12, H1 + .4, H1 - .3, 2, 4, base=False)
    for f in (1, 2): m.row(S['f'], f * H1 + 1.2, 4, h=1.5); m.row(S['b'], f * H1 + 1.2, 3); m.row(S['l'], f * H1 + 1.2, 4, kind='plain'); m.row(S['r'], f * H1 + 1.2, 4, kind='plain')
    m.window(S['f'], 6, h + 1.0, 1.0, 1.2, 'plain', True)
@model('shoprow', 20, 15, 2, 'town')
def _(m):
    h = 2 * H1 + .4; S = m.body(-10, 10, -7.5, 5.3, h, band=True); m.hip(-10, 10, -7.5, 5.3, h, .5)
    for a in (2.4, 7, 13, 17.6): m.window(S['f'], a, .4, 2.9, 2.1, 'shop')
    m.door(S['f'], 10, h=2.4, eyebrow=False); m.verandah(S['f'], .2, 19.8, 0, H1, 2.2, 6, roof=False, rail=False); m.verandah(S['f'], .2, 19.8, H1 + .3, H1 - .4, 2.2, 6, base=False)
    m.row(S['f'], H1 + 1.0, 6, h=1.6); m.row(S['b'], .9, 5); m.row(S['b'], H1 + 1.0, 5); m.row(S['l'], H1 + 1.0, 3); m.row(S['r'], H1 + 1.0, 3)
@model('office', 26, 18, 4, 'town big')
def _(m):
    h = 4 * 3.1; S = m.body(-13, 13, -9, 9, h, band=True); m.hip(-13, 13, -9, 9, h, .42, .6)
    for s, n in (('f', 8), ('b', 8), ('l', 5), ('r', 5)):
        for f in range(4):
            if f == 0 and s == 'f':
                for k in range(8): m.window(S[s], 26 * (k + .5) / 8, .4, 2.2, 2.1, 'shop')
            else: m.row(S[s], f * 3.1 + .95, n, h=1.45, w=1.1, kind='shutter' if f else 'plain')
        if m.l < 3: m.bar(S[s], -.05, S[s].len + .05, 3.0, 3.22, 0, .16, TRIM)
    if m.l < 2: m.bar(S['f'], 1, 25, 2.72, 2.82, 0, 1.5, AWN)

# ==================================================================================================== garden pieces (origin at the middle, along X)
@model('wall', 4, .4, 0, 'garden')
def _(m):
    m.box(-2.02, 2.02, -1.6, .85, -.15, .15, TRIM)
    if m.l < 2: m.box(-2.02, 2.02, .85, .97, -.22, .22, ROOF, True)
@model('gate', 3.2, .5, 0, 'garden')
def _(m):
    for x in (-1.45, 1.45):
        m.box(x - .24, x + .24, -1.6, 1.35, -.24, .24, TRIM)
        if m.l < 2: m.box(x - .32, x + .32, 1.35, 1.47, -.32, .32, ROOF, True); m.ring([(x - .24, 1.47, .24), (x + .24, 1.47, .24), (x + .24, 1.47, -.24), (x - .24, 1.47, -.24)], [(x, 1.85, 0)] * 4, ROOF)
@model('moongate', 4, .7, 0, 'garden')
def _(m):
    n = [18, 12, 8, 6][m.l]; r0, r1, cy = 1.12, 1.62, 1.05
    for z in (.32, -.32):
        for k in range(n):
            a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n; p = lambda r, t: (r * math.cos(t), max(-.6, cy + r * math.sin(t)), z)
            m.toward([p(r0, a), p(r1, a), p(r1, b), p(r0, b)], STONE, (0, cy, z * 99))
    for k in range(n):
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        for r, s in ((r0, -1), (r1, 1)):
            q = [(r * math.cos(t), max(-.6, cy + r * math.sin(t)), z) for t, z in ((a, .32), (b, .32), (b, -.32), (a, -.32))]; c = (a + b) / 2
            m.toward(q, STONE if s < 0 else TRIM, (s * 99 * math.cos(c), cy + s * 99 * math.sin(c), 0))
    for s in (-1, 1): m.box(min(s * 1.3, s * 2.02), max(s * 1.3, s * 2.02), -1.6, .95, -.15, .15, TRIM)
@model('hedge', 4, 1.1, 0, 'garden')
def _(m):
    rnd = random.Random(4); n = [6, 4, 2, 1][m.l]; W = lambda x: .42 + .1 * math.sin(x * 2.3)
    top = [1.15 + .16 * math.sin(k * 2.1 + .5) for k in range(n + 1)]; xs = [-2.05 + 4.1 * k / n for k in range(n + 1)]
    def sec(k): x, t = xs[k], top[k]; w = .5 + .07 * math.sin(k * 1.7); return [(x, -.8, w * .8), (x, t * .55, w), (x, t, w * .5), (x, t, -w * .5), (x, t * .55, -w), (x, -.8, -w * .8)]
    for k in range(n):
        A, B = sec(k), sec(k + 1)
        for i in range(5): m.toward([A[i], B[i], B[i + 1], A[i + 1]], LEAF if (i + k) % 3 else LEAF2, (0, .2 + (99 if i == 2 else 0), 0) if i == 2 else (0, .5, 99 if i < 2 else -99))
    for k, s in ((0, -1), (n, 1)): m.toward(sec(k), LEAF, (s * 99, 0, 0))
    if m.l < 2:
        for k in range(26 if m.l == 0 else 12):                        # hibiscus and oleander: small flowers lying on the leaves
            x, z, s = rnd.uniform(-1.9, 1.9), rnd.choice((-1, 1)), .075 if m.l == 0 else .1; y = rnd.uniform(.3, .95); zz = z * (.5 + .1)
            m.toward([(x - s, y, zz), (x, y - s, zz), (x + s, y, zz), (x, y + s, zz)], FLOWER, (x, y, z * 99), 1)
@model('tank', 5, 3, 0, 'garden')
def _(m):
    """the barrel-topped white water tank"""
    m.box(-2.5, 2.5, -1.6, .7, -1.5, 1.5, TRIM); n = [8, 5, 3, 2][m.l]
    p = [(1.5 * math.cos(math.pi * k / n), .7 + .75 * math.sin(math.pi * k / n)) for k in range(n + 1)]
    for (z, y), (u, v) in zip(p, p[1:]): m.toward([(-2.5, y, z), (2.5, y, z), (2.5, v, u), (-2.5, v, u)], ROOF, (0, 99, (z + u) * 40))
    for x in (-2.5, 2.5): m.toward([(x, y, z) for z, y in p], TRIM, (x * 99, 0, 0))

# ==================================================================================================== write
OUT = {}
bpy.ops.wm.read_factory_settings(use_empty=True)
COL = [(.95, .62, .66), (.97, .97, .95), (.96, .95, .92), (.05, .22, .14), (.05, .08, .13), (.05, .22, .14), (.35, .25, .17), (.8, .76, .68), (.16, .36, .12), (.24, .46, .16), (.9, .16, .3), (.1, .3, .25)]
mats = []
for i, c in enumerate(COL):
    k = bpy.data.materials.new('part%d' % i); k.diffuse_color = (*c, 1); mats.append(k)
ox = 0
for name, d in MODELS.items():
    o = dict(w=d['w'], d=d['d'], storeys=d['storeys'], tags=d['tags'].split(), lods=[])
    for l, m in enumerate(d['lods']):
        T = np.array(m.T, float).reshape(-1, 3)
        o['lods'].append(dict(n=len(m.T), pos=base64.b64encode(np.round(T * 200).astype('<i2').tobytes()).decode(), part=base64.b64encode(np.array(m.P, 'u1').tobytes()).decode()))
        if l == 0:
            o['lo'], o['hi'] = [round(float(v), 3) for v in T.min(0)], [round(float(v), 3) for v in T.max(0)]
            me = bpy.data.meshes.new(name); me.from_pydata([(x, -z, y) for x, y, z in T.tolist()], [], [(i, i + 1, i + 2) for i in range(0, len(T), 3)])
            for k in mats: me.materials.append(k)
            for f, p in zip(me.polygons, m.P): f.material_index = p % 16
            ob = bpy.data.objects.new(name, me); ob.location = (ox + d['w'] / 2, 0, 0); ox += d['w'] + 5; bpy.context.scene.collection.objects.link(ob)
    OUT[name] = o; print('%-10s %5.1f x %4.1f' % (name, d['w'], d['d']), [x['n'] for x in o['lods']])
with open(os.path.join(here, '..', '..', 'js', 'models', 'houses.js'), 'w') as f:
    f.write('// GENERATED by tools/blender/houses.py (Blender %s). Do not edit: change the script and run it again.\n' % bpy.app.version_string)
    f.write('export default ' + json.dumps(OUT, separators=(',', ':')) + ';\n')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, 'houses.blend'), compress=True)
