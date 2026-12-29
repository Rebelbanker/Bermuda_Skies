"""Cockpit-interior helpers: chunky bevelled parts laid out on tilted panels, dial positions for the game's live instruments,
and an export with soft shading baked into the vertex colours (so the interior reads as a lit room without any lights).
Everything is in the aircraft's game coordinates (+X right, +Y up, -Z forward, metres). Used by cockpits.py."""
import bpy, bmesh, math, json, random
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import kit
from kit import B, mat, mesh, node, loft, world, _b64, MATS

DIALS = []

def norm(v):
    v = np.array(v, float); return v / np.linalg.norm(v)

class Frame:
    """a tilted work plane: f(u, v, w) = u to the right, v up the panel, w out of it toward the pilot."""
    def __init__(self, o, tilt=0.0, yaw=0.0, roll=0.0):
        t, y = math.radians(tilt), math.radians(yaw)
        r = np.array([math.cos(y), 0, -math.sin(y)])
        n0 = np.array([math.sin(y), 0, math.cos(y)])
        up = math.cos(t) * np.array([0, 1, 0]) - math.sin(t) * n0
        if roll:
            a = math.radians(roll); r, up = math.cos(a) * r + math.sin(a) * up, math.cos(a) * up - math.sin(a) * r
        self.o, self.r, self.u, self.n = np.array(o, float), r, up, np.cross(r, up)
    def __call__(self, u, v, w=0.0):
        return tuple(self.o + u * self.r + v * self.u + w * self.n)
    def at(self, u, v, w=0.0, yaw=0.0, tilt=0.0):
        f = Frame((0, 0, 0)); f.o = np.array(self(u, v, w)); f.r, f.u, f.n = self.r, self.u, self.n
        if yaw:
            a = math.radians(yaw); f.r, f.n = math.cos(a) * f.r - math.sin(a) * f.n, math.cos(a) * f.n + math.sin(a) * f.r
        if tilt:
            a = math.radians(tilt); f.u, f.n = math.cos(a) * f.u - math.sin(a) * f.n, math.cos(a) * f.n + math.sin(a) * f.u
        return f

_n = [0]
def nm(s):
    _n[0] += 1; return '%s_%d' % (s, _n[0])

def _bev(bm, w, seg=2, angle=30):
    if w <= 0: return
    e = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle)]
    bmesh.ops.bevel(bm, geom=e, offset=w, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)

def _emit(bm, f, m, parent, flags, name, sharp=40):
    bm.verts.index_update()
    V = [f(*v.co) for v in bm.verts]
    F = [tuple(v.index for v in p.verts) for p in bm.faces]
    bm.free()
    return mesh(nm(name), V, F, m, parent, sharp=sharp, flags=flags)

def box(f, u, v, w, su, sv, sw, m, parent, bevel=0.004, seg=2, flags=(), taper=1.0):
    """rounded box centred at (u, v), its back at height w and sw deep; taper scales the front face."""
    bm = bmesh.new()
    vs = [bm.verts.new((u + a * su / 2 * k, v + b * sv / 2 * k, w + (sw if c else 0))) for c in (0, 1) for k in ((taper if c else 1),) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for q in ((3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([vs[i] for i in q])
    _bev(bm, min(bevel, su * .45, sv * .45, sw * .45), seg)
    return _emit(bm, f, m, parent, flags, 'box')

def plate(f, pts, w, sw, m, parent, bevel=0.004, seg=2, flags=()):
    """a flat plate of any outline [(u, v)...] (counter-clockwise), sw thick."""
    bm = bmesh.new()
    n = len(pts)
    a = [bm.verts.new((p[0], p[1], w)) for p in pts]; b = [bm.verts.new((p[0], p[1], w + sw)) for p in pts]
    bm.faces.new(a[::-1]); bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n; bm.faces.new((a[i], a[j], b[j], b[i]))
    _bev(bm, bevel, seg)
    return _emit(bm, f, m, parent, flags, 'plate')

def rounded(pts, r, n=5):
    """round the corners of an outline."""
    out = []
    k = len(pts)
    for i in range(k):
        p, a, b = (np.array(pts[j % k], float) for j in (i, i - 1, i + 1))
        da, db = np.linalg.norm(a - p), np.linalg.norm(b - p)
        q = min(r, da * .45, db * .45)
        s, e = p + (a - p) / da * q, p + (b - p) / db * q
        for t in np.linspace(0, 1, n):
            out.append(tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * p + t * t * e))
    return out

def rect(u, v, w, h):
    return [(u - w / 2, v - h / 2), (u + w / 2, v - h / 2), (u + w / 2, v + h / 2), (u - w / 2, v + h / 2)]

def frame_plate(f, outer, inner, w, sw, m, parent, bevel=0.0, flags=()):
    """a flat ring between two outlines with the same number of points (window surrounds, bezels)."""
    n = len(outer)
    rings = [[(*p, w) for p in outer], [(*p, w + sw) for p in outer], [(*p, w + sw) for p in inner], [(*p, w) for p in inner]]
    V = [f(*p) for r in rings for p in r]
    F = [(i * n + j, i * n + (j + 1) % n, ((i + 1) % 4) * n + (j + 1) % n, ((i + 1) % 4) * n + j) for i in range(4) for j in range(n)]
    return mesh(nm('ring'), V, F, m, parent, sharp=40, flags=flags)

def turn(f, u, v, prof, m, parent, n=24, fm=None, flags=(), sharp=45):
    """a turned part standing out of the panel. prof: [(w, radius)...] from the panel outward."""
    rings = [[f(u + r * math.cos(2 * math.pi * k / n), v + r * math.sin(2 * math.pi * k / n), w) for k in range(n)] for w, r in prof]
    V, F, FM = loft(rings, True, True, band_mat=(lambda i, j: fm[min(i, len(fm) - 1)]) if fm else None)
    return mesh(nm('turn'), V, F, m, parent, FM, sharp=sharp, flags=flags)

def pipe(pts, r, m, parent, n=10, smooth=0, flags=(), flat=None, up=(0, 1, 0)):
    """a tube along a path. smooth > 0: Catmull-Rom with that many steps a span. flat=(a, b): elliptical, a across, b along `up`."""
    P = [np.array(p, float) for p in pts]
    if smooth:
        Q = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
        P = []
        for i in range(1, len(Q) - 2):
            for k in range(smooth):
                t = k / smooth
                P.append(.5 * (2 * Q[i] + (Q[i + 1] - Q[i - 1]) * t + (2 * Q[i - 1] - 5 * Q[i] + 4 * Q[i + 1] - Q[i + 2]) * t * t + (3 * Q[i] - Q[i - 1] - 3 * Q[i + 1] + Q[i + 2]) * t ** 3))
        P.append(Q[-2])
    a, b = flat or (r, r)
    rings = []
    for i, p in enumerate(P):
        d = norm((P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]))
        ref = np.array(up, float)
        if abs(np.dot(d, norm(ref))) > .95: ref = np.array([1, 0, 0.])
        s = norm(np.cross(d, ref)); t = np.cross(s, d)
        # keep the wall thickness through a corner
        k = 1.0
        if 0 < i < len(P) - 1:
            k = min(1.5, 1 / max(.5, math.cos(.5 * math.acos(max(-1, min(1, np.dot(norm(P[i] - P[i - 1]), norm(P[i + 1] - P[i]))))))))
        rings.append([tuple(p + k * (a * math.cos(2 * math.pi * j / n) * s + b * math.sin(2 * math.pi * j / n) * t)) for j in range(n)])
    V, F, FM = loft(rings)
    return mesh(nm('pipe'), V, F, m, parent, FM, sharp=50, flags=flags)

def ball(c, r, m, parent, n=14, sq=(1, 1, 1), flags=()):
    rings = [[(c[0] + r * sq[0] * math.sin(a) * math.cos(2 * math.pi * j / n), c[1] - r * sq[1] * math.cos(a), c[2] + r * sq[2] * math.sin(a) * math.sin(2 * math.pi * j / n)) for j in range(n)]
             for a in [math.pi * (i + .02) / (n // 2 + .04) for i in range(n // 2 + 1)]]
    V, F, FM = loft(rings)
    return mesh(nm('ball'), V, F, m, parent, FM, sharp=70, flags=flags)

# ------------------------------------------------------------------------------------------------ instruments and controls
SMALL = ('noOutline',)
def screw(f, u, v, m, parent, r=0.0028):
    turn(f, u, v, [(0, r), (r * .5, r), (r * .8, r * .6)], m, parent, n=8, flags=SMALL)

def dial(f, u, v, r, name, parent, ring='bezel', lip='rim', depth=0.008, screws=True, square=False, sc='steel'):
    """a round instrument: a raised bezel, a recessed face the game paints (dial `name`), four screws."""
    if square:
        frame_plate(f, rounded(rect(u, v, r * 2.32, r * 2.32), r * .3, 5), [(u + r * math.cos(a), v + r * math.sin(a)) for a in [math.radians(225 + 360 * (k + .5) / 20 - 9) for k in range(20)]], 0, depth * .75, ring, parent)
    prof = [(0, r * 1.17), (depth * .7, r * 1.17), (depth, r * 1.11), (depth, r * 1.03), (depth * .35, r * .985)]
    n = 36
    rings = [[f(u + q * math.cos(2 * math.pi * k / n), v + q * math.sin(2 * math.pi * k / n), w) for k in range(n)] for w, q in prof]
    V, F, FM = loft(rings, False, False, band_mat=lambda i, j: 1 if i in (2,) else 0)
    mesh(nm('bezel'), V, F, [ring, lip], parent, FM, sharp=30, fix=False)
    if screws:
        for a in (45, 135, 225, 315):
            q = r * (1.40 if not square else 1.42)
            screw(f, u + q * math.cos(math.radians(a)), v + q * math.sin(math.radians(a)), sc, parent, max(.0022, r * .06))
    DIALS.append(dict(name=name, c=f(u, v, depth * .3), r=list(f.r), u=list(f.u), R=r, node=parent.name))

def screen(f, u, v, w, h, name, parent, ring='bezel', edge=0.006, depth=0.006, r=0.004):
    """a rectangular instrument window painted by the game."""
    frame_plate(f, rounded(rect(u, v, w + edge * 2, h + edge * 2), r + edge * .6, 5), rounded(rect(u, v, w, h), r, 5), 0, depth, ring, parent)
    DIALS.append(dict(name=name, c=f(u, v, depth * .35), r=list(f.r), u=list(f.u), W=w, H=h, node=parent.name))

def toggle(f, u, v, parent, m='steel', base='bezel', lean=20, s=1.0):
    turn(f, u, v, [(0, .0065 * s), (.003 * s, .0065 * s), (.004 * s, .004 * s)], base, parent, n=8, flags=SMALL)
    g = f.at(u, v, .003 * s, tilt=lean)
    turn(g, 0, 0, [(0, .0018 * s), (.012 * s, .003 * s), (.016 * s, .0032 * s), (.018 * s, .0018 * s)], m, parent, n=8, flags=SMALL)

def knob(f, u, v, r, parent, m='ink', cap='steel', h=None):
    h = h or r * 1.1
    turn(f, u, v, [(0, r * 1.15), (h * .2, r * 1.15), (h * .25, r), (h * .9, r * .92), (h, r * .78)], m, parent, n=14)
    box(f, u, v, h, r * .22, r * 1.5, h * .08, cap, parent, bevel=0, flags=SMALL)

def button(f, u, v, r, m, parent, base='bezel'):
    turn(f, u, v, [(0, r * 1.35), (r * .5, r * 1.35), (r * .55, r)], base, parent, n=12, flags=SMALL)
    turn(f, u, v, [(r * .4, r), (r * .9, r * .95), (r * 1.15, r * .5)], m, parent, n=12, flags=SMALL)

def lamp_sq(f, u, v, w, h, m, parent, base='bezel'):
    box(f, u, v, 0, w * 1.25, h * 1.35, .005, base, parent, bevel=.0015, seg=1, flags=SMALL)
    box(f, u, v, .004, w, h, .004, m, parent, bevel=.0015, seg=1, flags=SMALL)

def rivets(f, pts, m, parent, r=0.0028):
    for u, v in pts:
        turn(f, u, v, [(0, r), (r * .5, r * .85), (r * .8, r * .4)], m, parent, n=6, flags=SMALL)

def line(a, b, n):
    return [(a[0] + (b[0] - a[0]) * i / (n - 1), a[1] + (b[1] - a[1]) * i / (n - 1)) for i in range(n)]

def hazard(pts, r, parent, a='yellow', b='ink', step=None):
    """a yellow-and-black handle along a smooth path."""
    P = [np.array(p, float) for p in pts]
    Q = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    S = []
    for i in range(1, len(Q) - 2):
        for k in range(8):
            t = k / 8
            S.append(.5 * (2 * Q[i] + (Q[i + 1] - Q[i - 1]) * t + (2 * Q[i - 1] - 5 * Q[i] + 4 * Q[i + 1] - Q[i + 2]) * t * t + (3 * Q[i] - Q[i - 1] - 3 * Q[i + 1] + Q[i + 2]) * t ** 3))
    S.append(Q[-2])
    step = step or 4
    for i in range(0, len(S) - 1, step):
        seg = S[i:i + step + 1]
        if len(seg) > 1: pipe(seg, r, a if (i // step) % 2 == 0 else b, parent, n=8)

# ------------------------------------------------------------------------------------------------ export
def _shade(bvhs, p, nrm, dirs, reach):
    a = Vector((1, 0, 0)) if abs(nrm.x) < .8 else Vector((0, 1, 0))
    t = nrm.cross(a).normalized(); b = nrm.cross(t)
    o = p + nrm * .0015
    occ = 0.0
    for x, y, z in dirs:
        d = t * x + b * y + nrm * z
        for bvh in bvhs:
            hit = bvh.ray_cast(o, d, reach)
            if hit[0] is not None:
                occ += (1 - hit[3] / reach) ** .6
                break
    return 1 - occ / len(dirs)

def export_cabin(js_path, blend_path, source, reach=0.22, grid=0.05, rays=28, seed=4):
    rnd = random.Random(seed)
    dirs = []
    for i in range(rays):                                 # cosine-weighted, stratified
        r = math.sqrt((i + .5) / rays); a = i * 2.399963
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    objs = [o for o in bpy.context.scene.collection.objects if o.type == 'MESH']
    empties = [o for o in bpy.context.scene.collection.objects if o.type == 'EMPTY']
    # cut large faces so the shading has points to live on
    for o in objs:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        for _ in range(5):
            long = [e for e in bm.edges if e.calc_length() > grid * 1.5 and (e.verts[0].co - e.verts[1].co).length > grid]
            if not long: break
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(o.data); bm.free()
    glassy = lambda o: any(MATS[m.name]['kind'] in ('glass', 'canopy') for m in o.data.materials)
    V, F = [], []
    for o in objs:
        if glassy(o): continue
        p = Vector(B(world(o.parent))); k = len(V)
        V += [v.co + p for v in o.data.vertices]; F += [tuple(k + i for i in f.vertices) for f in o.data.polygons]
    bvh = BVHTree.FromPolygons(V, F)
    nodes, tris, nv = [], 0, 0
    def visit(o):
        pp = world(o.parent); p = world(o)
        rec = dict(name=o.name, parent=o.parent.name if o.parent else None, pos=[round(p[i] - pp[i], 4) for i in range(3)]); nodes.append(rec)
        for c in empties:
            if c.parent == o: visit(c)
    for o in empties:
        if o.parent is None: visit(o)
    groups = {}
    for o in objs:
        me = o.data; me.calc_loop_triangles(); nr = me.corner_normals; p0 = Vector(B(world(o.parent)))
        outl = 'noOutline' not in (o.get('flags') or '')
        clear = glassy(o)
        seen = {}
        for lt in me.loop_triangles:
            g = groups.setdefault((o.parent.name, me.materials[lt.material_index].name, outl), ([], [], [], []))
            for li, vi in zip(lt.loops, lt.vertices):
                n = nr[li].vector
                key = (lt.material_index, vi, round(n.x, 1), round(n.y, 1), round(n.z, 1))
                k = seen.get(key)
                if k is None:
                    co = me.vertices[vi].co
                    s = 1.0 if clear else _shade([bvh], co + p0, n.copy(), dirs, reach)
                    k = seen[key] = len(g[0]) // 3
                    g[0].extend((co.x, co.z, -co.y)); g[1].extend(int(round(c * 127)) for c in (n.x, n.z, -n.y))
                    g[2].append(int(255 * max(0, min(1, .30 + .70 * s ** 1.15))))
                g[3].append(k)
    parts = []
    for (par, mname, outl), (pos, nrm, ao, idx) in groups.items():
        tris += len(idx) // 3; nv += len(ao); big = len(ao) > 65535
        lo = [min(pos[i::3]) for i in range(3)]; hi = [max(pos[i::3]) for i in range(3)]
        sc = [max(1e-6, h - l) for l, h in zip(lo, hi)]
        q = np.round((np.array(pos).reshape(-1, 3) - lo) / sc * 65535).astype('<u2')
        parts.append(dict(node=par, mat=mname, ink=outl, lo=[round(x, 5) for x in lo], sc=[round(x, 5) for x in sc], pos=_b64(q), nrm=_b64(np.array(nrm, 'i1')), ao=_b64(np.array(ao, 'u1')),
                          idx=_b64(np.array(idx, '<u4' if big else '<u2')), big=big))
    mats = {k: {a: b for a, b in v.items() if a != 'bl'} for k, v in MATS.items()}
    dials = []
    for d in DIALS:
        o = world(bpy.data.objects[d['node']]); d = dict(d); d['c'] = [round(d['c'][i] - o[i], 5) for i in range(3)]
        d['r'] = [round(float(x), 5) for x in d['r']]; d['u'] = [round(float(x), 5) for x in d['u']]; dials.append(d)
    with open(js_path, 'w') as fh:
        fh.write('// GENERATED by %s (Blender %s). Do not edit: change the script and run it again.\n' % (source, bpy.app.version_string))
        fh.write('export default ' + json.dumps(dict(materials=mats, nodes=nodes, parts=parts, dials=dials), separators=(',', ':')) + ';\n')
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    print('%s: %d triangles, %d vertices, %d parts, %d dials' % (js_path, tris, nv, len(parts), len(dials)))
