"""Bermuda's south shore: the kit of limestone rocks, cliffs and beach pieces that js/shore.js sets along the coast.

The rock is eolianite: old sand dunes turned to stone, so it lies in tilted beds that weather into jagged grey blades, with an
ochre band and an undercut notch where the sea reaches it. Every rock is modelled the same way:
  slabs lying along the bedding -> joined into one solid (voxel remesh) -> beds, pits and the wave notch carved in ->
  reduced to three levels of detail -> facets painted from height, slope and ambient occlusion (ray cast).

Game coordinates (+X right, +Y up, -Z inland for the cliffs so their face looks out along +Z), metres, sea level y = 0.

    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/shore.py

Writes js/models/shore.js and shore.blend. Change this script, not the .blend."""
import base64, json, math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

here = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUT, SHOW = {}, [0.0]

# ---- paint (sRGB)
PALE, GREY, DARK, CREV = (176, 180, 188), (118, 122, 132), (70, 74, 84), (36, 38, 47)
OCHRE, WET, ALGAE = (150, 124, 84), (50, 48, 48), (84, 74, 52)
SCRUB, SCRUB2 = (92, 132, 58), (66, 104, 48)

def mix(a, b, t):
    t = min(1.0, max(0.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))

def new_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o

def evaluated(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    return bm

# meshes are kept in game axes (y up) while modelling; the .blend copies are turned upright at the end
def slab(bm, rng, c, size, tilt, yaw, roll=0.0, jit=.12):
    """one bed of rock: a box whose corners have weathered, tilted by `tilt` degrees and turned by `yaw`."""
    m = Matrix.Translation(c) @ Matrix.Rotation(math.radians(yaw), 4, 'Y') @ Matrix.Rotation(math.radians(tilt), 4, 'Z') @ Matrix.Rotation(math.radians(roll), 4, 'X')
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r['verts']:
        v.co = m @ Vector([v.co[i] * size[i] * (1 + rng.uniform(-jit, jit) * 2) for i in range(3)])

def simplify(bm, tris, name):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    n = len(bm.faces)
    o = new_obj(name, bm)
    if n > tris:
        d = o.modifiers.new('dec', 'DECIMATE'); d.ratio = tris / n
    b = evaluated(o)
    bmesh.ops.triangulate(b, faces=b.faces)
    bpy.data.objects.remove(o)
    return b

def carve(name, build, voxel, bed, notch=.9, rough=.3, spikes=.6, ledge=.3, bedth=1.0, floor=-1.6, seed=1):
    """slabs -> one weathered solid (fine mesh). bed = bedding normal (the direction the strata are stacked in)."""
    rng = random.Random(seed)
    bm = bmesh.new(); build(bm, rng)
    o = new_obj(name, bm)
    m = o.modifiers.new('re', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
    b = evaluated(o); bpy.data.objects.remove(o)
    b.normal_update()
    B, S = Vector(bed).normalized(), Vector((seed * 13.7, seed * 5.1, seed * 9.3))
    cx = sum((v.co.x for v in b.verts)) / len(b.verts); cz = sum((v.co.z for v in b.verts)) / len(b.verts)
    move = []
    for v in b.verts:
        p, n = v.co, v.normal
        t = p.dot(B) / bedth + .35 * noise.noise(p * .25 + S)
        f = t - math.floor(t)
        d = ledge * (1 if f < .62 else -1.1) * (1 - abs(n.dot(B)))                      # hard and soft beds: ledges on the broken edges
        d += rough * noise.fractal(p * .55 + S, 1.0, 2.0, 4)
        d -= .35 * rough * max(0, noise.noise(p * 1.6 + S)) * 2                          # solution pits
        q = p + n * d
        if n.y > .25 and p.y > 1:
            q.y += spikes * (noise.ridged_multi_fractal(p * .45 + S, 1.0, 2.1, 3, 1.0, 2.0) - .9) * n.y
        if notch and -1.2 < p.y < 1.5:                                                   # the sea's undercut at the waterline
            k = notch * (1 - abs((p.y - .15) / 1.35)) * (1 - max(0, n.y))
            h = Vector((n.x, 0, n.z))
            if h.length > .05: q -= h.normalized() * max(0, k)
        move.append(q)
    for v, q in zip(b.verts, move): v.co = q
    geom = b.verts[:] + b.edges[:] + b.faces[:]
    bmesh.ops.bisect_plane(b, geom=geom, plane_co=(0, floor, 0), plane_no=(0, 1, 0), clear_inner=True)
    return b

def bushes(spots, seed, sub=1):
    """low salt-pruned scrub (sea grape, buttonwood) growing out of the top of a rock."""
    bm, rng = bmesh.new(), random.Random(seed)
    for x, y, z, r in spots:
        res = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
        for v in res['verts']:
            k = 1 + rng.uniform(-.16, .16)
            v.co = Vector((x + v.co.x * r * k, y + max(-.4, v.co.y) * r * .62 * k, z + v.co.z * r * k))
    return bm

def paint(bm, bvh, scrubz=None, sea=True, seed=1, tint=None, green=False):
    """one colour per facet. scrubz: behind this z (landward) flat tops are overgrown."""
    S = Vector((seed * 3.1, seed * 7.7, 0)); out = []
    dirs = []
    for k in range(20):
        a, y = k * 2.39996, (k + .5) / 20
        r = math.sqrt(1 - y * y); dirs.append(Vector((r * math.cos(a), y, r * math.sin(a))))
    for f in bm.faces:
        c, n = f.calc_center_median(), f.normal
        r = noise.noise(c * .5 + S); r2 = noise.noise(c * 1.7 + S)
        if green:
            out.append(mix(SCRUB2, SCRUB, .35 + .6 * n.y + .35 * r2)); continue
        up = Vector((0, 1, 0)) if abs(n.y) < .95 else Vector((1, 0, 0))
        u = n.cross(up).normalized(); w = n.cross(u)
        hit = 0
        for d in dirs:
            q = u * d.x + w * d.z + n * d.y
            if q.y < -.35: hit += .5; continue
            if bvh.ray_cast(c + n * .12, q, 5.0)[0] is not None: hit += 1
        ao = hit / len(dirs)
        col = mix(GREY, PALE, .15 + .75 * max(0, n.y) + .5 * r)                          # sun-bleached tops
        col = mix(col, DARK, .75 * max(0, .35 - n.y) + .35 * max(0, r2))                 # black lichen and algae down the faces
        col = mix(col, CREV, max(0, ao - .22) * 1.7)
        if scrubz is not None and n.y > .55 and c.z < scrubz + 1.6 * r and c.y > 1.6:
            col = mix(SCRUB2, SCRUB, .5 + .8 * r2)
        elif sea:
            if c.y < 1.9: col = mix(col, OCHRE, (1.9 - c.y) * .8 * (.55 + .5 * r))        # the golden tidal band
            if c.y < .55: col = mix(col, WET, (.75 - c.y) * 1.5)
        if tint: col = mix(col, tint[0], tint[1])
        out.append(col)
    return out

def store(name, lods, kind='rock'):
    """lods: list of [(bmesh, facet colours), ...] parts per level."""
    rec, lo, hi = [], np.full(3, 1e9), np.full(3, -1e9)
    for li, parts in enumerate(lods):
        P, N, SM, C = [], [], [], []
        for bm, cols in parts:
            bm.normal_update()
            for f, c in zip(bm.faces, cols):
                for v in f.verts:
                    P.append(tuple(v.co)); N.append(tuple(f.normal)); SM.append(tuple(v.normal)); C.append(c)
        P = np.array(P, 'f4'); lo = np.minimum(lo, P.min(0)); hi = np.maximum(hi, P.max(0))
        b = lambda a: base64.b64encode(a.tobytes()).decode()
        rec.append(dict(n=len(P), pos=b(np.round(P * 200).astype('<i2')), nrm=b(np.round(np.array(N) * 127).astype('i1')),
                        smo=b(np.round(np.array(SM) * 127).astype('i1')), col=b(np.clip(np.round(np.array(C)), 0, 255).astype('u1'))))
        if li == 0: show(name, parts)
    OUT[name] = dict(kind=kind, lo=[round(float(x), 2) for x in lo], hi=[round(float(x), 2) for x in hi], lods=rec)
    print('%-10s %s triangles, size %s' % (name, [r['n'] // 3 for r in rec], np.round(hi - lo, 1)))

def show(name, parts):
    """a painted copy in the .blend, set out in a row."""
    for k, (bm, cols) in enumerate(parts):
        b = bm.copy(); layer = b.loops.layers.color.new('Col')
        for f, c in zip(b.faces, cols):
            for l in f.loops: l[layer] = tuple((x / 255) for x in c) + (1,)
        for v in b.verts: v.co = Vector((v.co.x, -v.co.z, v.co.y))
        o = new_obj('%s_%d' % (name, k), b); o.location.x = SHOW[0]
        m = bpy.data.materials.get('paint')
        if not m:
            m = bpy.data.materials.new('paint'); m.use_nodes = True
            a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
            m.node_tree.links.new(a.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
        o.data.materials.append(m)
    SHOW[0] += 30

def rock(name, build, tris=(1300, 460, 110), voxel=.32, bush=(), scrubz=None, seed=1, tint=None, **kw):
    fine = carve(name, build, voxel, seed=seed, **kw)
    lods = []
    for li, t in enumerate(tris):
        bm = simplify(fine.copy(), t, name)
        bm.normal_update()
        parts = [(bm, paint(bm, BVHTree.FromBMesh(bm), scrubz, seed=seed, tint=tint))]
        if bush:                                                                         # sit the scrub on whatever this level's surface is
            top = BVHTree.FromBMesh(bm); spots = []
            for x, z, r in bush:
                h = top.ray_cast(Vector((x, 40, z)), Vector((0, -1, 0)))[0]
                if h: spots.append((x, h.y - r * .08, z, r))
            g = bushes(spots, seed, 1 if li < 2 else 0) if li < 2 else bushes(spots, seed, 1)
            bmesh.ops.triangulate(g, faces=g.faces)
            g.normal_update(); parts.append((g, paint(g, None, green=True)))
        lods.append(parts)
    store(name, lods)
    fine.free()

# ==================================================================================================== crags: the leaning grey blades
def leaning(n, L, H, W, tilt, spread=1.0):
    """n thick beds leaning together like books, the tallest in the middle."""
    def f(bm, rng):
        for k in range(n):
            u = (k + .5) / n * 2 - 1
            h = H * (1 - .5 * abs(u) ** 1.6) * rng.uniform(.82, 1.12)
            slab(bm, rng, (u * L * .42 * spread, h * .36 - .6, rng.uniform(-.12, .12) * W), (h * 1.25, L / n * 1.15, W * rng.uniform(.7, 1.05) * (1 - .3 * abs(u))), tilt + rng.uniform(-7, 7), rng.uniform(-9, 9))
        slab(bm, rng, (0, -.4, 0), (L * .95, 2.6, W * .95), 3, 0)                         # the common foot
    return f
rad = math.radians
def bedn(tilt): return (-math.sin(rad(tilt)), math.cos(rad(tilt)), 0)

rock('cragA', leaning(6, 17, 9.5, 9, 48), bed=bedn(48), seed=3, bush=[(-3.5, .5, 1.7), (-5.2, -1.2, 1.3)])                       # Horseshoe Bay's sheaf of tilted beds
rock('cragB', leaning(4, 12, 7.2, 8, 36), bed=bedn(36), seed=8, bush=[(1.5, -1.2, 1.4)])
rock('cragC', leaning(5, 13, 12.5, 8.5, 62), bed=bedn(62), seed=14, spikes=.9)                                                    # tall blades: Jobson's Cove
rock('cragD', leaning(3, 8, 4.6, 6, 30), tris=(750, 200, 50), bed=bedn(30), seed=21)

# ==================================================================================================== sea stack: Warwick Long Bay's rock
def stack(bm, rng):
    slab(bm, rng, (0, .2, 0), (9.5, 3.4, 7), 4, 0)
    for x, y, z, l, h, w, t in ((-1.5, 3.6, 0, 11.5, 3.0, 8.4, 12), (1.8, 4.6, .6, 9, 2.6, 7, 14), (-2.6, 6.0, -.4, 7, 2.6, 6, 18), (3.6, 2.6, -.6, 8, 2.6, 7.4, 9), (-.8, 7.4, 0, 4.2, 1.8, 4.2, 22)):
        slab(bm, rng, (x, y, z), (l, h, w), t, rng.uniform(-14, 14))
rock('stack', stack, bed=bedn(14), seed=5, notch=1.5, bush=[(-2, -.4, 1.5), (.8, .8, 1.2)])

# ==================================================================================================== cliffs: 18 m lengths, face to +Z, overgrown behind
def cliff(hs, seed_y=0.0, tilt=20):
    def f(bm, rng):
        n = len(hs)
        for k, h in enumerate(hs):
            x = ((k + .5) / n - .5) * 17
            slab(bm, rng, (x, h * .5 - 1, rng.uniform(-1.3, 1.1) - 2.2), (17 / n * 1.5, h + 1.6, 6.2), tilt * rng.uniform(.3, 1.1), rng.uniform(-22, 22))
            if rng.random() < .7:                                                        # a broken bed standing out of the face
                slab(bm, rng, (x + rng.uniform(-1, 1), h * .32, 1.2), (5.2, 1.5, 3.2), tilt + rng.uniform(-6, 10), rng.uniform(-30, 30))
        slab(bm, rng, (0, 1.2, -8), (17.6, 5.6, 9), 0, 0, roll=5, jit=.03)                # the ground behind, buried in the hill
        slab(bm, rng, (0, -.7, 2.0), (17, 2.0, 5.0), 2, 0, jit=.1)                        # wave-cut shelf at its foot
    return f
rock('cliffA', cliff([4.4, 5.8, 5.0, 6.4, 4.8]), bed=bedn(20), seed=31, scrubz=-3.4, bush=[(-5, -5, 1.6), (3, -4.6, 1.9), (6.5, -6, 1.4)])
rock('cliffB', cliff([6.2, 4.6, 5.6, 4.2, 5.4], tilt=30), bed=bedn(30), seed=37, scrubz=-3.0, bush=[(-6, -5.2, 1.8), (0, -5.6, 1.5)])
rock('cliffC', cliff([3.8, 4.8, 6.6, 6.0, 4.4], tilt=-24), bed=bedn(-24), seed=43, scrubz=-3.4, bush=[(5, -4.8, 1.7), (-3, -5.4, 1.4)])

# ==================================================================================================== ledges, boulders, boiler reefs
def shelf(bm, rng):
    for k in range(5):
        a = k * 1.3
        slab(bm, rng, (math.cos(a) * 3.6, .1 + .25 * (k % 3), math.sin(a) * 2.2), (7.5, 1.5, 5.2), 7, rng.uniform(-30, 30))
rock('ledge', shelf, tris=(700, 180, 46), bed=bedn(7), seed=51, notch=.5, spikes=.35)
def lump(l, h, w, t): return lambda bm, rng: [slab(bm, rng, (0, h * .28, 0), (l, h, w), t, 0, jit=.2), slab(bm, rng, (l * .2, h * .2, w * .15), (l * .7, h * .8, w * .8), t + 14, 40, jit=.2)]
rock('boulderA', lump(3.4, 2.4, 2.6, 22), tris=(260, 80, 24), voxel=.2, bed=bedn(22), seed=61, notch=.2, rough=.22, spikes=.25, ledge=.13, bedth=.55, floor=-.8)
rock('boulderB', lump(2.2, 1.5, 1.8, 12), tris=(180, 60, 20), voxel=.15, bed=bedn(12), seed=67, notch=.1, rough=.16, spikes=.15, ledge=.09, bedth=.4, floor=-.6)
rock('boulderC', lump(4.6, 1.7, 2.9, 35), tris=(260, 80, 24), voxel=.2, bed=bedn(35), seed=71, notch=.2, rough=.22, spikes=.25, ledge=.13, bedth=.5, floor=-.8)

# Boiler reefs (algal cup reefs): built by red algae and worm shells, not limestone. A flat-topped cup whose rim just breaks the
# surface round a shallow pool, pale and level, undercut below. Never tall, never jagged: that is what tells them from the rocks.
RIM, RIM2, POOL, LIP = (178, 164, 138), (122, 108, 84), (74, 92, 74), (70, 60, 46)
def cup(parts, seed, n):
    """parts: (x, z, rx, rz, gap) - gap: (middle in degrees, half width) where the rim is broken down below the water, or None."""
    bm, cols, S = bmesh.new(), [], Vector((seed * 4.7, seed * 2.9, seed * 6.1))
    for x, z, rx, rz, gap in parts:
        rings = []
        for kind, fr in enumerate((.26, .44, .62, .82, 1.0, 1.02, .9)):
            ring = []
            for k in range(n):
                a = 2 * math.pi * k / n; d = Vector((math.cos(a), math.sin(a), 0)); o = Vector((x, z, 0))
                out = 1 + .34 * noise.noise(d * 1.3 + S + o) + .20 * noise.noise(d * 3.6 + S + o)
                if kind < 3: out *= 1 + .75 * noise.noise(d * 1.9 + S * 3 + o)              # the pool wanders: a broad ledge here, a thin lip there
                h = .20 + .20 * noise.noise(d * 2.2 + S * 2 + o * kind) + .16 * noise.noise(d * 6 + S + o * kind)
                if gap:
                    t = abs((math.degrees(a) - gap[0] + 180) % 360 - 180)
                    h -= .75 * max(0, min(1, (gap[1] - t) / 25 + .5))
                y = (-.5, -.12, h * .55 + .02, h, h * .45 - .03, -.45, -1.5)[kind]
                ring.append(bm.verts.new((x + d.x * rx * out * fr, y, z + d.y * rz * out * fr)))
            rings.append(ring)
        mid = bm.verts.new((x, -.6, z))
        for k in range(n):
            m = (k + 1) % n
            bm.faces.new((mid, rings[0][m], rings[0][k]))
            for a, b in zip(rings, rings[1:]):
                bm.faces.new((a[k], a[m], b[m])); bm.faces.new((a[k], b[m], b[k]))
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median(); r = noise.noise(c * .9 + S) + .5 * noise.noise(c * 2.6 + S)
        up = f.normal.y > .5
        cols.append(mix(RIM2, RIM, max(0, min(1, (c.y - .05) * 3.2 + r * .8))) if up and c.y > .04 else mix(LIP, POOL, max(0, min(1, .6 + r))) if up else LIP)
    return [(bm, cols)]
def reef(name, parts, seed): store(name, [cup(parts, seed, n) for n in (36, 24, 14)])
reef('boilerA', [(0, 0, 6.2, 5.4, None)], 81)
reef('boilerB', [(0, 0, 7.4, 5.4, (-90, 62))], 88)                                       # a crescent, whole on the side the sea comes from (+Z)
reef('boilerC', [(-4.2, .6, 5.2, 4.6, None), (4.0, -1.6, 4.4, 4.0, (200, 30)), (2.6, 4.6, 3.4, 2.8, None)], 95)

# ==================================================================================================== South Shore Park, east of Horseshoe Bay (from the aerial photos)
def isle(bm, rng):                                                                        # Peel Rock's island: a tall crag on its north side, a low shelf to the south
    slab(bm, rng, (0, -.2, 2), (25, 2.4, 21), 3, 10, jit=.1)
    slab(bm, rng, (4, .1, 10), (20, 1.9, 7), 4, -12, jit=.14)
    for x, y, z, l, h, w, t in ((-1, 2.4, -3, 17, 5.2, 13, 14), (2, 4.6, -5, 11, 4.2, 9, 22), (-3.5, 4.2, -2, 8, 4, 8, 20), (3.5, 6.6, -5.5, 6, 3, 6, 28), (-6, 2, 4, 8, 2.8, 7, 12)):
        slab(bm, rng, (x, y, z), (l, h, w), t, rng.uniform(-14, 14))
rock('isle', isle, tris=(1700, 560, 120), voxel=.38, bed=bedn(18), seed=113, notch=1.3, bush=[(0, -5, 1.5), (-3.4, -2.4, 1.3)])

def spine(bm, rng):
    """a rocky spur running out to sea (+Z): tilted beds along its length, overgrown at the landward end, bare and lower at the tip."""
    n = 9
    for k in range(n):
        u = k / (n - 1); z = -21 + 42 * u
        h = 8.6 * (1 - .62 * u ** 2.2) * rng.uniform(.86, 1.1); w = 17 * (1 - .5 * u ** 1.7) * rng.uniform(.88, 1.1)
        x = 1.3 * math.sin(k * 1.9)
        slab(bm, rng, (x, h * .36 - .8, z), (w * .95, h * .95 + 1, 7.4), rng.uniform(12, 24), rng.uniform(-16, 16))
        slab(bm, rng, (x + w * .16, h * .56, z + 1), (w * .5, h * .55, 5.8), rng.uniform(28, 44), rng.uniform(-24, 24))
    slab(bm, rng, (0, -.4, 0), (16, 2.4, 43), 2, 0, jit=.08)
rock('spine', spine, tris=(2600, 860, 180), voxel=.42, bed=bedn(26), seed=127, notch=1.1, spikes=.7, scrubz=-6,
     bush=[(0, -18, 2.4), (2.6, -13, 2.0), (-3, -14.5, 2.2), (-.6, -8.5, 1.8), (3, -5, 1.3)])

def fin(bm, rng):                                                                        # Stonehole's leaning slabs, standing in the sand
    slab(bm, rng, (0, 1.5, 0), (9.5, 2.6, 4.4), 36, 0)
    slab(bm, rng, (-2.6, .9, 1.9), (7, 1.9, 3.2), 40, 12)
    slab(bm, rng, (3.2, .4, -1.6), (4.6, 1.8, 3), 30, -14)
rock('fin', fin, tris=(620, 190, 50), voxel=.24, bed=bedn(36), seed=131, notch=0, rough=.2, spikes=.3, ledge=.22, bedth=.7)

# low salt-pruned scrub along the top of a beach
def dune(name, spots, seed):
    lods = []
    for s in (2, 1, 1):
        g = bushes(spots if s == 2 or not lods or len(lods) == 1 else spots[:3], seed, s); bmesh.ops.triangulate(g, faces=g.faces); g.normal_update()
        lods.append([(g, paint(g, None, green=True, seed=seed))])
    store(name, lods, 'scrub')
dune('duneA', [(0, .1, 0, 1.7), (1.9, 0, .5, 1.3), (-1.8, 0, -.3, 1.4), (.6, 0, -1.4, 1.2), (3.2, -.1, -.4, .9)], 5)
dune('duneB', [(0, 0, 0, 1.3), (-1.4, 0, .8, 1.0), (1.5, 0, -.5, 1.1), (-2.7, -.1, .1, .8)], 9)

# ==================================================================================================== built things
TIMBER, TIMBER2 = (164, 138, 108), (122, 100, 78)
def boxes(bm, items):
    """items: (centre, size, yaw, tilt, colour). The colour travels as the material index, which survives triangulation."""
    for c, s, yaw, tilt, col in items:
        r = bmesh.ops.create_cube(bm, size=1.0)
        m = Matrix.Translation(c) @ Matrix.Rotation(rad(yaw), 4, 'Y') @ Matrix.Rotation(rad(tilt), 4, 'Z')
        for v in r['verts']: v.co = m @ Vector([v.co[i] * s[i] for i in range(3)])
        for f in {f for v in r['verts'] for f in v.link_faces}: f.material_index = pal(col)
PAL = []
def pal(c):
    if c not in PAL: PAL.append(c)
    return PAL.index(c)
def done(bm):
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    return [(bm, [PAL[f.material_index] for f in bm.faces])]
def build(name, items, lod1=None):
    def make(its): bm = bmesh.new(); boxes(bm, its); return done(bm)
    store(name, [make(items), make(lod1 or items), make(lod1 or items)], 'built')

# Church Bay's wooden stairs: two flights and a landing, coming down from the origin (the top) towards -X, as steep as the bank
def stairs(run, rise, w=1.5):
    full, far = [], []
    ang = math.degrees(math.atan2(rise, run)); ln = math.hypot(run, rise)
    for out, n in ((full, 20), (far, 9)):                       # chunky steps, a pale tread over a darker riser, so it reads as stairs
        for k in range(n):
            x, y = -(k + .5) * run / n, -k * rise / n
            out.append(((x, y - .06, 0), (run / n + .1, .12, w), 0, 0, TIMBER))
            out.append(((x - run / n / 2, y - rise / n / 2, 0), (.08, rise / n, w * .94), 0, 0, TIMBER2))
    for z in (-w / 2, w / 2):
        for y, h in ((-.12, .24), (1.0, .1), (.55, .07)):
            b = ((-run / 2, -rise / 2 + y, z), (ln, h, .08), 0, ang, TIMBER2 if y < 0 else TIMBER)
            full.append(b)
            if y != .55: far.append(b)
        m = max(2, int(run / 1.8))
        for k in range(m + 1):
            full.append(((-run * k / m, -rise * k / m - .7, z), (.12, 3.5, .12), 0, 0, TIMBER2))
    return full, far
f, l = stairs(10, 6.6); build('stairs', f, l)
deck = [((0, -.05, 0), (3.2, .12, 3.2), 0, 0, TIMBER)] + [((x, -.7, z), (.14, 3.5, .14), 0, 0, TIMBER2) for x in (-1.5, 1.5) for z in (-1.5, 1.5)] + [((0, 1.0, -1.5), (3.2, .1, .08), 0, 0, TIMBER)]
build('deck', deck)

# Elbow Beach's navy umbrellas, each with a pair of white loungers facing the sea (+Z)
def umbrella(cloth, trim, full=True):
    bm, n = bmesh.new(), 8
    def ring(r, y): return [bm.verts.new((r * math.cos(2 * math.pi * k / n), y, r * math.sin(2 * math.pi * k / n))) for k in range(n)]
    a, b = ring(1.45, 1.95), ring(1.45, 2.1); tip = bm.verts.new((0, 2.75, 0)); low = bm.verts.new((0, 2.45, 0))
    for k in range(n):
        j = (k + 1) % n
        for f, c in (((a[k], b[k], b[j], a[j]), trim), ((b[k], tip, b[j]), cloth), ((a[j], low, a[k]), tuple(int(x * .7) for x in cloth))):
            bm.faces.new(f).material_index = pal(c)
    WHITE = (246, 244, 238)
    its = [((0, 1.1, 0), (.07, 2.8, .07), 0, 0, (214, 196, 166))]
    for x in (-.95, .95):
        its += [((x, .34, .35), (1.35, .1, .62), 90, 0, WHITE), ((x, .58, -.58), (.8, .1, .62), 90, 36, WHITE)]
        if full: its += [((x, .1, .7), (.5, .5, .07), 0, 0, WHITE), ((x, .1, -.2), (.5, .5, .07), 0, 0, WHITE)]
    boxes(bm, its)
    return done(bm)
NAVY = (38, 52, 96)
store('umbrella', [umbrella(NAVY, (30, 40, 78)), umbrella(NAVY, (30, 40, 78), False), umbrella(NAVY, (30, 40, 78), False)], 'built')

# ==================================================================================================== write
js = os.path.join(here, '..', '..', 'js', 'models', 'shore.js')
with open(js, 'w') as f:
    f.write('// GENERATED by tools/blender/shore.py (Blender %s). Do not edit: change the script and run it again.\n' % bpy.app.version_string)
    f.write('export default ' + json.dumps(OUT, separators=(',', ':')) + ';\n')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(here, 'shore.blend'), compress=True)
print('wrote', js, os.path.getsize(js) // 1024, 'KB')
