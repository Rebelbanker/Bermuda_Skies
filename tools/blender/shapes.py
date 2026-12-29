"""Extra shape helpers for the aircraft scripts: bent pipes, rounded boxes, limbs, skins with paint and panel lines."""
import math
import numpy as np
from kit import *

FLAT = ('noOutline',)
PAINT = FLAT                                      # paint is banded like the skin under it, without an outline of its own

def smooth_path(pts, sub=6):
    """Catmull-Rom through the points (each may carry a radius as a 4th number)."""
    P = [np.array(p, float) for p in pts]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for k in range(sub):
            t = k / sub
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(P[-2])
    return out

def pipe(name, pts, r, m, parent, n=10, sub=6, flags=(), closed=False, caps=True):
    """a tube swept along a smooth path; r is one radius, or None when every point is (x, y, z, r)."""
    if closed:
        path = [np.array(p, float) for p in pts]
    else:
        path = smooth_path(pts, sub) if sub > 1 else [np.array(p, float) for p in pts]
    C = [p[:3] for p in path]
    R = [r if r is not None else max(1e-3, p[3]) for p in path]
    N = len(C)
    T = []
    for i in range(N):
        a, b = (C[(i - 1) % N], C[(i + 1) % N]) if closed else (C[max(0, i - 1)], C[min(N - 1, i + 1)])
        d = b - a
        T.append(d / np.linalg.norm(d))
    ref = np.array([0, 1, 0.0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0])
    if closed:                                             # flat loops only: a constant normal keeps the seam shut
        nrm = np.cross(T[0], T[N // 4]); nrm /= np.linalg.norm(nrm)
    u = np.cross(T[0], ref); u /= np.linalg.norm(u)
    rings = []
    for c, t, rr in zip(C, T, R):
        if closed:
            u = nrm
        u = u - t * np.dot(u, t); u /= np.linalg.norm(u)
        v = np.cross(t, u)
        rings.append([tuple(c + rr * (math.cos(2 * math.pi * k / n) * u + math.sin(2 * math.pi * k / n) * v)) for k in range(n)])
    if closed:
        rings.append(rings[0])
    V, F, FM = loft(rings, caps and not closed, caps and not closed)
    return mesh(name, V, F, m, parent, FM, flags=flags, sharp=50)

def ring(name, c, r, rt, m, parent, n=48, nt=8, axis='z', flags=(), sy=1.0):
    def p(a):
        x, y = r * math.cos(a), r * sy * math.sin(a)
        return {'z': (c[0] + x, c[1] + y, c[2]), 'x': (c[0], c[1] + y, c[2] + x), 'y': (c[0] + x, c[1], c[2] + y)}[axis]
    return pipe(name, [p(2 * math.pi * k / n) for k in range(n)], rt, m, parent, n=nt, closed=True, flags=flags)

def _sq(a, e):
    c, s = math.cos(a), math.sin(a)
    return math.copysign(abs(c) ** (2 / e), c), math.copysign(abs(s) ** (2 / e), s)

def body(name, st, m, parent, axis='z', n=24, sub=5, e=2.4, flags=(), band=None, sharp=40, shear=None):
    """a smooth body through stations (along, cx, cy, half-width, half-height[, squareness]).
    axis 'z': cx, cy are x, y;  'y': cx, cy are x, z (a torso, a leg);  'x': y, z."""
    st = [tuple(s) + ((e,) if len(s) == 5 else ()) for s in st]
    cs = [Curve([(s[0], s[k]) for s in st]) for k in range(1, 6)]
    zs = []
    for a, b in zip(st, st[1:]):
        zs += [a[0] + (b[0] - a[0]) * k / sub for k in range(sub)]
    zs.append(st[-1][0])
    rings = []
    for z in zs:
        cx, cy, hw, hh, ex = (c(z) for c in cs)
        r = []
        for k in range(n):
            px, py = _sq(2 * math.pi * k / n, ex)
            p, q = cx + hw * px, cy + hh * py
            r.append({'z': (p, q, z), 'y': (p, z, q), 'x': (z, p, q)}[axis])
        rings.append(r)
    V, F, FM = loft(rings, band_mat=band)
    return mesh(name, V, F, m, parent, FM, sharp=sharp, flags=flags)

def ball(name, c, r, m, parent, n=16, flags=(), y0=-1.0, y1=1.0, tilt=0.0):
    """an ellipsoid (r = one or three radii), or a slice of it between heights y0..y1 (-1..1); tilt about x."""
    r = (r, r, r) if not hasattr(r, '__len__') else r
    a0, a1 = math.asin(max(-0.999, y0)), math.asin(min(0.999, y1))
    k = max(4, n // 2)
    ct, st_ = math.cos(tilt), math.sin(tilt)
    rings = []
    for i in range(k + 1):
        a = a0 + (a1 - a0) * i / k
        rr = []
        for j in range(n):
            t = 2 * math.pi * j / n
            x, y, z = r[0] * math.cos(a) * math.cos(t), r[1] * math.sin(a), r[2] * math.cos(a) * math.sin(t)
            rr.append((c[0] + x, c[1] + y * ct - z * st_, c[2] + y * st_ + z * ct))
        rings.append(rr)
    V, F, FM = loft(rings)
    return mesh(name, V, F, m, parent, FM, sharp=50, flags=flags)

def rbox(name, c, size, r, m, parent, rot=(0, 0, 0), flags=(), seg=3):
    """a box with rounded edges, turned by rot (x, y, z) about its centre."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = (v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(r, min(size) * 0.49), segments=seg, profile=0.5, affect='EDGES')
    cx, sx, cy, sy, cz, sz = (f(a) for a in rot for f in (math.cos, math.sin))
    M = (np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
         @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]))
    bm.verts.index_update()
    V = [tuple(np.array(c) + M @ np.array(v.co)) for v in bm.verts]
    F = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return mesh(name, V, F, m, parent, sharp=50, flags=flags)

def sheet(name, fn, u0, u1, v0, v1, m, parent, nu=10, nv=8, flags=PAINT, out=(0, 1, 0)):
    """paint on a surface: fn(u, v) -> point. `out` = the way it must face, or a function of the point."""
    rings = [[fn(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv) for j in range(nv + 1)] for i in range(nu + 1)]
    V, F, FM = loft(rings, False, False, closed=False)
    f_out = out if callable(out) else (lambda p: out)
    s = 0.0
    for f in F:
        P = [np.array(V[i]) for i in f]
        s += float(np.dot(sum(np.cross(P[i], P[(i + 1) % 4]) for i in range(4)), f_out(sum(P) / 4)))
    if s < 0:
        F = [tuple(reversed(f)) for f in F]
    return mesh(name, V, F, m, parent, FM, fix=False, flags=flags)

def slab(name, pts, thick, m, parent, flags=()):
    """a thin plate: outline in 3D, thickness vector."""
    n = len(pts)
    V = [tuple(p[i] + s * thick[i] / 2 for i in range(3)) for s in (-1, 1) for p in pts]
    F = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh(name, V, F, m, parent, flags=flags, sharp=40)

class Skin:
    """a fuselage through stations (z, half-width, top, bottom, squareness[, centre x]) with paint and panel lines on it."""
    def __init__(self, st):
        st = [tuple(s) + ((0.0,) if len(s) == 5 else ()) for s in st]
        self.z0, self.z1 = st[0][0], st[-1][0]
        self.hw, self.top, self.bot, self.e, self.cx = (Curve([(s[0], s[k]) for s in st]) for k in range(1, 6))
    def pt(self, z, th, off=0.0, sd=1):
        px, py = _sq(th, self.e(z))
        t, b = self.top(z) + off, self.bot(z) - off
        return (sd * (self.cx(z) + (self.hw(z) + off) * px), (t + b) / 2 + (t - b) / 2 * py, z)
    def x_at(self, z, y):
        t, b, e = self.top(z), self.bot(z), self.e(z)
        r = min(0.9999, abs((y - (t + b) / 2) / ((t - b) / 2)))
        return self.cx(z) + self.hw(z) * (1 - r ** e) ** (1 / e)
    def zs(self, a=None, b=None, step=0.16):
        a, b = self.z0 if a is None else a, self.z1 if b is None else b
        n = max(2, int(math.ceil((b - a) / step)))
        return [a + (b - a) * i / n for i in range(n + 1)]
    def build(self, name, m, parent, n=40, step=0.16, sd=1, cap0=True, cap1=True, a=None, b=None, band=None, sharp=35, extra=()):
        zs = sorted(set(self.zs(a, b, step) + list(extra)))
        V, F, FM = loft([[self.pt(z, 2 * math.pi * k / n, sd=sd) for k in range(n)] for z in zs], cap0, cap1,
                        band_mat=(lambda i, j: band((zs[i] + zs[i + 1]) / 2, 2 * math.pi * (j + 0.5) / n)) if band else None)
        return mesh(name, V, F, m, parent, FM, sharp=sharp)
    def _out(self, sd):
        return lambda p: (p[0] - sd * self.cx(p[2]), p[1] - (self.top(p[2]) + self.bot(p[2])) / 2, 0)
    def paint(self, name, z0, z1, a0, a1, m, parent, off=0.008, sd=1, nu=24, nv=6):
        return sheet(name, lambda z, a: self.pt(z, a, off, sd), z0, z1, a0, a1, m, parent, nu=nu, nv=nv, out=self._out(sd))
    def stripe(self, name, z0, z1, lo, hi, m, parent, off=0.008, sd=1, nu=60, nv=4):
        """side stripe between heights lo(z)..hi(z)."""
        return sheet(name, lambda z, v: (sd * (self.x_at(z, lo(z) + (hi(z) - lo(z)) * v) + off), lo(z) + (hi(z) - lo(z)) * v, z),
                     z0, z1, 0, 1, m, parent, nu=nu, nv=nv, out=(sd, 0, 0))
    def joint(self, name, z, m, parent, w=0.012, off=0.005, sd=1, a0=0, a1=2 * math.pi, nv=40):
        return self.paint(name, z - w / 2, z + w / 2, a0, a1, m, parent, off, sd, nu=1, nv=nv)
    def seam(self, name, z0, z1, a, m, parent, w=0.012, off=0.005, sd=1, nu=30):
        def f(z, v):
            r = max(0.05, self.hw(z))
            return self.pt(z, a + v * w / r, off, sd)
        return sheet(name, f, z0, z1, -0.5, 0.5, m, parent, nu=nu, nv=1, out=self._out(sd))

def out_path(*p):
    import os
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', *p)
