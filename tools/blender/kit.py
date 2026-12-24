"""Shared Blender (bpy) helpers for the Bermuda Skies aircraft. Everything is authored in GAME coordinates
(+X right, +Y up, -Z forward, metres) and stored in Blender as (x, -z, y), so the .blend files stand upright."""
import bpy, bmesh, math, base64, json
import numpy as np

MATS = {}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()

def B(p):                      # game -> blender
    return (p[0], -p[2], p[1])

def mat(name, color, metal=0.1, rough=0.55, kind='std'):
    if name in MATS:
        return name
    m = bpy.data.materials.new(name)
    lin = [(((color >> s) & 255) / 255) ** 2.2 for s in (16, 8, 0)]
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*lin, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    MATS[name] = dict(color=color, metal=metal, rough=rough, kind=kind, bl=m)
    return name

def node(name, pos=(0, 0, 0), parent=None, axis=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = B([pos[i] - world(parent)[i] for i in range(3)])
    o['gpos'] = list(pos)
    if axis:
        o['axis'] = [a / math.sqrt(sum(b * b for b in axis)) for a in axis]
    return o

def world(o):
    return list(o['gpos']) if o is not None else [0, 0, 0]

def mesh(name, verts, faces, mats, parent, fmat=None, sharp=35, fix=True, flags=()):
    """verts in game coords (world, rest pose); mats = material name or list; fmat = material index per face."""
    o0 = world(parent)
    me = bpy.data.meshes.new(name)
    me.from_pydata([B((v[0] - o0[0], v[1] - o0[1], v[2] - o0[2])) for v in verts], [], faces)
    mats = [mats] if isinstance(mats, str) else mats
    for m in mats:
        me.materials.append(MATS[m]['bl'])
    if fmat is not None:
        for p, k in zip(me.polygons, fmat):
            p.material_index = k
    bm = bmesh.new()
    bm.from_mesh(me)
    if fix:                                   # closed or one-sheet parts: weld and make the normals consistent/outward
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp):
            e.smooth = False
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o['gpos'] = o0
    o['flags'] = ','.join(flags)
    return o

# ---------------------------------------------------------------------------------------------- generators
def loft(rings, cap0=True, cap1=True, closed=True, band_mat=None):
    n, m = len(rings[0]), len(rings)
    V = [p for r in rings for p in r]
    F, FM = [], []
    for i in range(m - 1):
        for j in range(n if closed else n - 1):
            j2 = (j + 1) % n
            F.append((i * n + j, i * n + j2, (i + 1) * n + j2, (i + 1) * n + j))
            FM.append(band_mat(i, j) if band_mat else 0)
    if cap0:
        F.append(tuple(range(n))); FM.append(band_mat(0, 0) if band_mat else 0)
    if cap1:
        F.append(tuple(range((m - 1) * n, m * n))); FM.append(band_mat(m - 2, 0) if band_mat else 0)
    return V, F, FM

def tube(p1, p2, r1, r2=None, n=10, name='tube', m=None, parent=None, flags=()):
    r2 = r1 if r2 is None else r2
    a, b = np.array(p1, float), np.array(p2, float)
    d = (b - a) / np.linalg.norm(b - a)
    u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u)
    v = np.cross(d, u)
    rings = [[tuple(c + r * (math.cos(2 * math.pi * k / n) * u + math.sin(2 * math.pi * k / n) * v)) for k in range(n)]
             for c, r in ((a, r1), (b, r2))]
    V, F, FM = loft(rings)
    return mesh(name, V, F, m, parent, FM, flags=flags)

def revolve(profile, center, axis='z', n=32, name='rev', m=None, parent=None, fmat=None, caps=False, sharp=40, flags=()):
    """profile: [(along, radius)] revolved about an axis through `center`."""
    rings = []
    for a, r in profile:
        ring = []
        for k in range(n):
            th = 2 * math.pi * k / n
            c, s = math.cos(th) * r, math.sin(th) * r
            off = {'z': (c, s, a), 'x': (a, c, s), 'y': (c, a, s)}[axis]
            ring.append(tuple(center[i] + off[i] for i in range(3)))
        rings.append(ring)
    V, F, FM = loft(rings, caps, caps, band_mat=(lambda i, j: fmat[i]) if fmat else None)
    return mesh(name, V, F, m, parent, FM, sharp=sharp, flags=flags)

def naca(u, t):
    return 5 * t * (0.2969 * math.sqrt(u) - 0.1260 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4)

def airfoil_ring(sc, u0, u1, nu):
    us = [u0 + (u1 - u0) * (1 - math.cos(math.pi * k / nu)) / 2 for k in range(nu + 1)]
    up = [(u, naca(u, sc['t'])) for u in us]
    lo = [(u, -0.8 * naca(u, sc['t'])) for u in reversed(us)]
    out = []
    for u, h in up + lo:
        y, z = sc['y'] + h * sc['c'], sc['zle'] + u * sc['c']
        out.append((sc['x'], y, z))
    return out

def foil(secs, u0=0.0, u1=1.0, nu=14, name='foil', m=None, parent=None, vertical=None, band=None, flags=()):
    """a wing / tail piece through sections {x,y,zle,c,t}. vertical=(x0,y0): stand it up as a fin (x = height)."""
    rings = [airfoil_ring(s, u0, u1, nu) for s in secs]
    if vertical:
        x0, y0 = vertical
        rings = [[(x0 + (p[1]), y0 + p[0], p[2]) for p in r] for r in rings]
    V, F, FM = loft(rings, band_mat=band)
    return mesh(name, V, F, m, parent, FM, sharp=50, flags=flags)

def rounded_tip(sec, sgn, length, n=6):
    """extra sections rounding off the tip of a panel: elliptical chord closure about the 45% chord line."""
    out = []
    for k in range(1, n + 1):
        a = k / n * math.pi / 2 * 0.985
        q = math.cos(a)
        out.append(dict(x=sec['x'] + sgn * length * math.sin(a), y=sec['y'], c=sec['c'] * q,
                        zle=sec['zle'] + sec['c'] * (1 - q) * 0.45, t=sec['t'] * (0.35 + 0.65 * q)))
    return out

def decal(surf, outline, name, m, parent, nv=8, nu=5, flags=('noToon',)):
    """a painted patch lying on a skin. outline(v) -> (u_lo, u_hi) for v in 0..1; surf(u, v) -> point on the skin."""
    rings = []
    for i in range(nv + 1):
        v = i / nv
        a, b = outline(v)
        rings.append([surf(a + (b - a) * k / nu, v) for k in range(nu + 1)])
    V, F, FM = loft(rings, False, False, closed=False)
    return rings, mesh(name, V, F, m, parent, FM, fix=False, flags=flags)

def face_out(obj, inside):
    """flip any face of a one-sheet decal whose normal points toward `inside` (game point)."""
    me = obj.data
    o0 = world(obj.parent)
    c = np.array(B([inside[i] - o0[i] for i in range(3)]))
    bm = bmesh.new(); bm.from_mesh(me)
    bm.normal_update()
    flip = [f for f in bm.faces if np.dot(np.array(f.normal), np.array(f.calc_center_median()) - c) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(me); bm.free()

def rrect(w, h, r):
    """half width of a rounded rectangle at height v (0..1)."""
    def f(v):
        y = (v - 0.5) * h
        d = abs(y) - (h / 2 - r)
        hw = w / 2 if d <= 0 else w / 2 - r + math.sqrt(max(0.0, r * r - d * d))
        return (-hw, hw)
    return f

def text_mesh(s, height, place, name, m, parent, flags=('noToon',)):
    """lettering wrapped onto a skin: place(a, b) -> point, a along the word (m, centred), b up (m)."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = s; cu.size = height / 0.72; cu.align_x = 'CENTER'; cu.resolution_u = 4
    o = bpy.data.objects.new(name + '_t', cu)
    bpy.context.scene.collection.objects.link(o)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(3):
        long = [e for e in bm.edges if e.calc_length() > height * 0.3]
        if long:
            bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
            bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table(); bm.verts.index_update()
    V = [place(v.co.x, v.co.y) for v in bm.verts]
    F = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    bpy.data.objects.remove(o)
    return mesh(name, V, F, m, parent, fix=False, flags=flags)

class Curve:
    """monotone cubic interpolation through (z, value) knots: smooth, never overshoots."""
    def __init__(self, knots):
        x = np.array([k[0] for k in knots], float); y = np.array([k[1] for k in knots], float)
        h = np.diff(x); d = np.diff(y) / h
        m = np.zeros_like(y); m[0] = d[0]; m[-1] = d[-1]
        for i in range(1, len(y) - 1):
            if d[i - 1] * d[i] > 0:
                w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
        self.x, self.y, self.m = x, y, m
    def __call__(self, z):
        x, y, m = self.x, self.y, self.m
        z = min(max(z, x[0]), x[-1])
        i = min(max(int(np.searchsorted(x, z, 'right')) - 1, 0), len(x) - 2)
        h = x[i + 1] - x[i]; t = (z - x[i]) / h
        return float((2*t**3 - 3*t*t + 1) * y[i] + (t**3 - 2*t*t + t) * h * m[i] + (-2*t**3 + 3*t*t) * y[i+1] + (t**3 - t*t) * h * m[i+1])

# ---------------------------------------------------------------------------------------------- export
def _b64(a):
    return base64.b64encode(a.tobytes()).decode()

def export(js_path, blend_path, source):
    nodes, tris = [], 0
    objs = list(bpy.context.scene.collection.objects)
    order = []
    def visit(o):
        order.append(o)
        for c in objs:
            if c.parent == o:
                visit(c)
    for o in objs:
        if o.parent is None:
            visit(o)
    # static pieces that move together become one node (one draw call per material); the .blend keeps them separate
    merged = {}
    for o in order:
        p = world(o); pp = world(o.parent)
        par = o.parent.name if o.parent else None
        if o.type == 'EMPTY':
            rec = dict(name=o.name, parent=par, pos=[round(p[i] - pp[i], 4) for i in range(3)])
            if o.get('axis'):
                rec['axis'] = [round(a, 4) for a in o['axis']]
            nodes.append(rec)
            continue
        flags = o.get('flags') or ''
        groups = merged.get((par, flags))
        if groups is None:
            groups = merged[(par, flags)] = {}
        me = o.data
        me.calc_loop_triangles()
        normals = me.corner_normals
        seen = {}
        for lt in me.loop_triangles:
            mname = me.materials[lt.material_index].name
            pos, nrm, idx = groups.setdefault(mname, ([], [], []))
            for li, vi in zip(lt.loops, lt.vertices):
                co = me.vertices[vi].co; n = normals[li].vector
                gn = (n.x, n.z, -n.y)
                key = (mname, vi, round(gn[0], 2), round(gn[1], 2), round(gn[2], 2))
                k = seen.get(key)
                if k is None:
                    k = seen[key] = len(pos) // 3
                    pos.extend((co.x, co.z, -co.y)); nrm.extend(int(round(c * 127)) for c in gn)
                idx.append(k)
    for n, ((par, flags), groups) in enumerate(merged.items()):
        rec = dict(name='%s_mesh%d' % (par, n), parent=par, parts=[])
        for mname, (pos, nrm, idx) in groups.items():
            tris += len(idx) // 3
            big = len(pos) // 3 > 65535
            rec['parts'].append(dict(mat=mname, pos=_b64(np.array(pos, '<f4')), nrm=_b64(np.array(nrm, 'i1')),
                                     idx=_b64(np.array(idx, '<u4' if big else '<u2')), big=big))
        if flags:
            rec['flags'] = flags.split(',')
        nodes.append(rec)
    mats = {k: {a: b for a, b in v.items() if a != 'bl'} for k, v in MATS.items()}
    with open(js_path, 'w') as f:
        f.write('// GENERATED by %s (Blender %s). Do not edit: change the script and run it again.\n' % (source, bpy.app.version_string))
        f.write('export default ' + json.dumps(dict(materials=mats, nodes=nodes), separators=(',', ':')) + ';\n')
    bpy.context.preferences.filepaths.save_version = 0        # no .blend1 backups
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
    print('%s: %d triangles, %d nodes, %d meshes' % (js_path, tris, len(nodes), sum(len(n.get('parts', [])) for n in nodes)))
