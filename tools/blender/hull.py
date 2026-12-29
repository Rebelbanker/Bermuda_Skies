"""A flying-boat hull as one smooth skin: V planing bottom, hard chine, step, rounded sides and top, and a flight-deck
hump that grows out of the top instead of sitting on it. All windows and paint are generated on this same surface."""
import math
import numpy as np
from kit import *
from shapes import PAINT

class Hull:
    def __init__(self, keel, chine, chw, hw, roof, hump=None, hump_w=None, sweep=0.35, sweep_w=1.45, e=2.5):
        self.keel, self.chine, self.chw, self.hw, self.roof = map(Curve, (keel, chine, chw, hw, roof))
        self.hump = Curve(hump) if hump else None
        self.hump_w = Curve(hump_w) if hump_w else None
        self.sweep, self.sweep_w, self.e = sweep, sweep_w, e
        self._cache = {}

    def top(self, z, x, ymain):
        """raise a top-surface point into the flight-deck hump (smooth maximum)."""
        if not self.hump:
            return ymain
        zz = z - self.sweep * (x / self.sweep_w) ** 2          # the windscreen curves back toward the sides
        h = self.hump(zz); w = self.hump_w(zz); roof = self.roof(z)
        if h <= roof + 1e-3 or abs(x) >= w:
            return ymain
        base = roof - 0.6
        yh = base + (h - base) * (1 - (abs(x) / w) ** 3.2)
        k = 0.14
        t = max(k - abs(yh - ymain), 0) / k
        rise = min(1.0, (h - roof) / 0.3)
        return max(ymain, yh) + t * t * k * 0.25 * rise

    def half(self, z, nb=8, ns=8, nt=30):
        """right half of the cross-section, keel -> roof centreline, as [(x, y)]."""
        keel, chine, chw, hw, roof = self.keel(z), self.chine(z), self.chw(z), self.hw(z), self.roof(z)
        chine = max(chine, keel + 0.02)
        wy = chine + (roof - chine) * 0.42
        pts = []
        for k in range(nb + 1):                                   # planing bottom: a slightly hollow V
            s = k / nb
            pts.append((chw * s, keel + (chine - keel) * s ** 1.35))
        for k in range(1, ns + 1):                                # chine -> widest point
            s = k / ns
            pts.append((chw + (hw - chw) * math.sin(s * math.pi / 2), chine + (wy - chine) * s))
        for k in range(1, nt + 1):                                # round top
            a = k / nt * math.pi / 2
            x = hw * max(math.cos(a), 0) ** (2 / self.e)
            y = wy + (roof - wy) * math.sin(a) ** (2 / self.e)
            pts.append((x, self.top(z, x, y)))
        return pts

    def ring(self, z):
        h = self.half(z)
        return [(x, y, z) for x, y in h] + [(-x, y, z) for x, y in reversed(h[1:-1])]

    def build(self, zs, mats, parent, name='hull'):
        rings = [self.ring(z) for z in zs]
        n = len(rings[0]); nb = 8
        bottom = lambda i, j: 1 if (j < nb or j >= n - nb) else 0
        V, F, FM = loft(rings, band_mat=bottom)
        return mesh(name, V, F, mats, parent, FM, sharp=38)

    # -------- points on the skin ---------------------------------------------------------------------------
    def x_at(self, z, y):
        """half-width of the skin at height y (outermost)."""
        h = self._cache.get(z)
        if h is None:
            h = self._cache[z] = self.half(z, 16, 24, 120)
        best = 0.0
        for (x0, y0), (x1, y1) in zip(h, h[1:]):
            if (y0 - y) * (y1 - y) <= 0 and y1 != y0:
                best = max(best, x0 + (x1 - x0) * (y - y0) / (y1 - y0))
        return best

    def y_top(self, z, x):
        roof, chine, hw = self.roof(z), self.chine(z), self.hw(z)
        wy = chine + (roof - chine) * 0.42
        c = min(abs(x) / hw, 0.999)
        a = math.acos(c ** (self.e / 2))
        return self.top(z, x, wy + (roof - wy) * math.sin(a) ** (2 / self.e))

    def side(self, sd, z, y, off=0.018):
        return (sd * (self.x_at(z, y) + off), y, z)

    def window(self, sd, z, y, w, h, r, m, parent, name, frame=None, shear=0.0):
        """rounded window on the side of the hull, with an optional frame behind it."""
        for (mm, grow, off) in ([(frame, 0.045, 0.02)] if frame else []) + [(m, 0.0, 0.036)]:
            ww, hh = w + 2 * grow, h + 2 * grow
            _, o = decal(lambda u, v: self.side(sd, z + u + shear * (v - 0.5), y + (v - 0.5) * hh, off),
                         rrect(ww, hh, r + grow), name, mm, parent, nv=8, nu=4, flags=PAINT)
            face_out(o, (0, y, z))

    def glint(self, sd, z, y, w, h, m, parent, name):
        """two slanting streaks of light on a window pane."""
        for i, (c, d) in enumerate(((-0.16, 0.09), (0.02, 0.035))):
            _, o = decal(lambda u, v: self.side(sd, z + u + (v - 0.5) * w * 0.4, y + (v - 0.5) * h * 0.78, 0.042),
                         lambda v: ((c - d) * w, (c + d) * w), f'{name}_{i}', m, parent, nv=3, nu=1)
            face_out(o, (0, y, z))

    def joint(self, z, m, parent, name, w=0.016, off=0.007):
        """a panel line round the hull above the chine."""
        a, b = self.ring(z - w / 2), self.ring(z + w / 2)
        n, nb = len(a), 8
        out = []
        for r in (a, b):
            q = r[nb + 1:n - nb]
            cy = (self.chine(z) + self.roof(z)) / 2
            row = []
            for x, y, zz in q:
                d = math.hypot(x, y - cy) or 1.0
                row.append((x + off * x / d, y + off * (y - cy) / d, zz))
            out.append(row)
        V, F, FM = loft(out, False, False, closed=False)
        o = mesh(name, V, F, m, parent, FM, fix=False, flags=PAINT)
        face_out(o, (0, (self.chine(z) + self.roof(z)) / 2, z))

    def stripe(self, sd, z0, z1, ylo, yhi, m, parent, name, off=0.016, n=110):
        _, o = decal(lambda u, v: self.side(sd, u, ylo(u) + (yhi(u) - ylo(u)) * v, off),
                     lambda v: (z0, z1), name, m, parent, nv=3, nu=n, flags=PAINT)
        face_out_axis(o, sd)

    def ring_band(self, z, th_lo, th_hi, m, parent, name):
        pass

def face_out_axis(obj, sd):
    """orient a side decal so it faces outboard."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.normal_update()
    flip = [f for f in bm.faces if f.normal.x * sd < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(obj.data); bm.free()

def stations(z0, z1, step, extra=()):
    zs = [z0]
    z = z0
    while z < z1 - 1e-6:
        near = min(z - z0, z1 - z)
        z = min(z1, z + max(0.06, min(step, near * 0.35 + 0.05)))
        zs.append(z)
    return sorted(set([round(v, 4) for v in zs + list(extra)]))
