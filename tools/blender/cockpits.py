"""Cockpit interiors, modelled from photographs. Run:  blender -b -P tools/blender/cockpits.py [-- lightning jet goose clipper ultralight]
Writes js/models/cockpit_<name>.js (used through js/cabin.js) and tools/blender/cockpit_<name>.blend."""
import sys, os, math
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy
import cabin, kit
from cabin import *
from kit import reset, mat, node
ROOT = os.path.dirname(os.path.dirname(HERE))

def paints(panel, side, trim=0x15181d):
    mat('panel', panel); mat('side', side); mat('coam', trim)
    mat('ink', 0x1c2027); mat('bezel', 0x14171c); mat('rim', 0x59636f); mat('steel', 0xaeb6bf); mat('chrome', 0xd3d9df)
    mat('yellow', 0xf2c230); mat('red', 0xd8392b); mat('green', 0x3fae5a); mat('amber', 0xf0962c); mat('white', 0xeae7dc); mat('blue', 0x2f6bd3)
    mat('rubber', 0x262b33); mat('leather', 0x8a5a33); mat('floor', 0x2b3038)

def done(name, **k):
    cabin.export_cabin(os.path.join(ROOT, 'js', 'models', 'cockpit_%s.js' % name), os.path.join(HERE, 'cockpit_%s.blend' % name), 'tools/blender/cockpits.py', **k)

def start(*a, **k):
    reset(); cabin.DIALS.clear(); cabin._n[0] = 0; paints(*a, **k)

def mirror(f):
    for s in (-1, 1): f(s)

# =============================================================================================================== LIGHTNING F.6
# eye (0, 1.42, -2.45). References: photographs of F.6 cockpits, the T.5 panel drawing, AP 101B-1003 (Light Fighter Sight).
def lightning():
    start(0x4a5a6b, 0x43515f, 0x20252c)
    mat('frame', 0x5b6976); mat('seal', 0xc79a35); mat('sight', 0x272d35); mat('grille', 0x7d8a96)
    fr = node('frame'); pn = node('panel')
    # ---- windscreen: flat-topped arch with chamfered shoulders, the flat front screen, quarter panels
    Z = -3.18
    arch = [(-.535, .98), (-.525, 1.20), (-.475, 1.44), (-.375, 1.635), (-.245, 1.745), (.245, 1.745), (.375, 1.635), (.475, 1.44), (.525, 1.20), (.535, .98)]
    pipe([(x, y, Z + (1.745 - y) * .10) for x, y in arch], 0, 'frame', fr, flat=(.030, .021), up=(0, 0, 1), n=12)
    pipe([(x * .945, y - (.020 if y > 1.3 else 0), Z + .030 + (1.745 - y) * .10) for x, y in arch], .013, 'rubber', fr, n=8)
    P = Frame((0, 0, 0))
    for (x0, y0), (x1, y1) in zip(arch[1:-1], arch[2:-1]):              # bolts round the arch
        k = 3 if abs(x0 + x1) > .05 else 5
        for i in range(k):
            t = (i + .5) / k; x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            turn(Frame((x, y, Z + (1.745 - y) * .10)), 0, 0, [(.017, .0075), (.0235, .0070), (.0255, .004)], 'steel', fr, n=8, flags=SMALL)
    b0, t0 = (.375, 1.215, -3.93), (.235, 1.735, -3.20)
    for s in (-1, 1):
        a, b = (s * b0[0], b0[1], b0[2]), (s * t0[0], t0[1], t0[2])
        pipe([a, b], 0, 'frame', fr, flat=(.024, .020), n=10)
        pipe([(a[0] - s * .024, a[1] + .006, a[2] + .004), (b[0] - s * .024, b[1] - .008, b[2] + .004)], .0075, 'seal', fr, n=6)
        pipe([a, (s * .50, 1.19, -3.50), (s * .528, 1.17, -3.16)], .022, 'frame', fr, n=10)                # quarter-panel foot
        pipe([(s * .30, 1.55, -3.44), (s * .425, 1.555, -3.17)], .0, 'frame', fr, flat=(.004, .004), n=6) if False else None
    pipe([(-b0[0], b0[1], b0[2]), b0], .024, 'frame', fr, n=10)
    pipe([(-.21, 1.722, -3.20), (.21, 1.722, -3.20)], .0075, 'seal', fr, n=6)
    pipe([(-.35, 1.238, -3.925), (.35, 1.238, -3.925)], .0075, 'seal', fr, n=6)
    # sills with the canopy locking rail and the side walls
    for s in (-1, 1):
        box(Frame((s * .545, 1.10, -2.45)), 0, 0, -.72, .075, .11, 1.5, 'frame', fr, bevel=.016, seg=3)
        box(Frame((s * .505, 1.158, -2.45)), 0, 0, -.72, .018, .014, 1.5, 'rubber', fr, bevel=.004)
        for i in range(9):
            turn(Frame((s * .5075, 1.115, -3.10 + i * .075), 0, -s * 90), 0, 0, [(0, .008), (.005, .0065), (.007, .003)], 'steel', fr, n=8, flags=SMALL)
        box(Frame((s * .535, .80, -2.7)), 0, 0, -1.25, .05, .62, 2.0, 'side', fr, bevel=0)
    box(Frame((0, .45, -2.7)), 0, 0, -1.25, 1.1, .03, 2.0, 'floor', fr, bevel=0)
    # ---- coaming: the padded black deck in front of the pilot, arched across its width
    secs = [(-3.00, .0, 0), (-3.02, .012, 0), (-3.10, .010, .0), (-3.5, -.030, .01), (-3.93, -.075, .02)]
    U = [i / 12 for i in range(-12, 13)]
    top = lambda x: 1.298 - .150 * abs(x / .52) ** 2.8
    rings = []
    for z, dy, _ in secs:
        rings.append([(.53 * u, top(.53 * u) + dy, z) for u in U] + [(.53 * u, top(.53 * u) + dy - (.020 if z > -3.01 else .035), z) for u in reversed(U)])
    V, F, FM = loft(rings); mesh('coaming', V, F, 'coam', fr, FM, sharp=50)
    pipe([(.53 * u, top(.53 * u) - .004, -3.000) for u in U], .0125, 'rubber', fr, n=10)                    # rolled leather lip
    # the bulkhead under the coaming: what the HUD view shows instead of the instruments
    V, F, FM = loft([[(.53 * u, top(.53 * u) - .006, z) for u in U] + [(.53, .45, z), (-.53, .45, z)] for z in (-3.075, -3.10)]); mesh('bulkhead', V, F, 'side', fr, FM, sharp=30)

    # ---- the sight: Light Fighter Sight body, brightness knob and the notched reflector glass (the game draws the picture in it)
    S = Frame((0, 1.300, -3.045))
    box(S, 0, -.004, -.075, .150, .046, .082, 'sight', pn, bevel=.010, seg=3)
    box(S, 0, .016, -.060, .110, .012, .055, 'rubber', pn, bevel=.004)
    turn(Frame((0, 1.318, -3.075), 90), 0, 0, [(0, .034), (.006, .034), (.008, .028), (.004, .026)], 'bezel', pn, n=24)   # the lens
    for s in (-1, 1):
        plate(Frame((s * .0875, 1.31, -3.075), 0, 90), rounded([(-.030, -.012), (.030, -.012), (.018, .062), (.004, .066)], .008), -.0035, .007, 'sight', pn, bevel=.0015)
    G = Frame((0, 1.330, -3.062), 14)
    gl = [(-.085, 0), (.085, 0), (.087, .115), (.083, .148), (.070, .163), (.050, .162), (.028, .150), (0, .145), (-.028, .150), (-.050, .162), (-.070, .163), (-.083, .148), (-.087, .115)]
    n = len(gl); inner = [(x * .965, .004 + v * .957) for x, v in gl]
    frame_plate(G, gl, inner, -.0016, .0032, 'rim', pn, flags=SMALL)
    dialless = dict(name='glass', c=G(0, 0), r=list(G.r), u=list(G.u), poly=[list(p) for p in inner], node='panel'); DIALS.append(dialless)
    K = Frame((.0, 1.300, -3.045)).at(.098, -.004, -.03)
    box(K, 0, 0, 0, .042, .044, .03, 'sight', pn, bevel=.005); knob(K, 0, 0, .0135, pn, 'ink', 'white', .012)
    K = Frame((.0, 1.300, -3.045)).at(-.098, -.004, -.03)
    box(K, 0, 0, 0, .042, .044, .03, 'sight', pn, bevel=.005); toggle(K, -.008, .004, pn); toggle(K, .010, .004, pn)

    # ---- strip speed display, right under the coaming lip
    A = Frame((0, 1.232, -3.022), 8)
    box(A, -.02, 0, -.05, .345, .066, .052, 'ink', pn, bevel=.007, seg=2)
    screen(A.at(0, 0, .002), -.02, .0, .300, .046, 'strip', pn, ring='rim', edge=.005, depth=.006)
    # ---- main instrument panel
    M = Frame((0, 1.088, -3.045), 13)
    plate(M, rounded([(-.52, -.30), (.52, -.30), (.52, .07), (.40, .118), (-.40, .118), (-.52, .07)], .03), -.030, .022, 'panel', pn, bevel=.004)
    # flight display group: a raised slab carrying height, climb, attitude and navigation
    box(M, -.022, -.004, -.010, .420, .186, .014, 'panel', pn, bevel=.004)
    f = M.at(0, 0, .0045)
    dial(f, -.190, .041, .0375, 'alt', pn, screws=False); dial(f, -.190, -.050, .0375, 'vsi', pn, screws=False)
    dial(f, -.068, -.006, .0660, 'adi', pn, square=True, depth=.012)
    dial(f, .096, -.006, .0660, 'nav', pn, square=True, depth=.012)
    for u in (.012, .176): knob(f, u, -.080, .0070, pn)
    for v in (.040, .015): lamp_sq(f, .178, v, .010, .010, 'amber', pn)
    # engine cluster (right): seven small dials in a honeycomb
    f = M.at(0, 0, -.008)
    plate(f, rounded([(.200, -.19), (.352, -.19), (.352, .060), (.330, .082), (.200, .082)], .012), 0, .008, 'side', pn, bevel=.003)
    f = f.at(0, 0, .008)
    for i, (nme, u, v) in enumerate([('rpm1', .234, .050), ('rpm2', .290, .050), ('jpt1', .234, -.004), ('jpt2', .290, -.004), ('noz1', .234, -.058), ('noz2', .290, -.058), ('hyd', .334, .012)]):
        dial(f, u, v, .0225 if i < 6 else .016, nme, pn, screws=False, depth=.006)
    # left: standby instruments and the undercarriage lights
    f = M.at(0, 0, -.008)
    plate(f, rounded([(-.352, -.19), (-.242, -.19), (-.242, .082), (-.330, .082), (-.352, .060)], .012), 0, .008, 'side', pn, bevel=.003)
    f = f.at(0, 0, .008)
    dial(f, -.292, .040, .0290, 'stbyasi', pn, screws=False, depth=.006)
    dial(f, -.292, -.030, .0290, 'stbyadi', pn, screws=False, depth=.006)
    screen(f, -.292, -.084, .066, .026, 'gear', pn, edge=.004)
    # undercarriage lever, on the left of the panel
    g = M.at(-.395, .010, -.008)
    box(g, 0, 0, 0, .046, .120, .010, 'bezel', pn, bevel=.004)
    gl_ = node('gearLever', g(0, -.0, .010), None)
    pipe([g(0, 0, .010), g(0, .004, .050)], .0055, 'steel', gl_, n=8)
    turn(g.at(0, .004, .050), 0, 0, [(-.012, .017), (.012, .017)], 'red', gl_, n=16)
    for v in (.080,): button(g, -.006, v, .006, 'red', pn); button(g, .014, v, .006, 'green', pn)
    # centre pedestal below the flight display
    c = M.at(0, -.145, 0)
    box(c, -.02, -.02, -.01, .36, .072, .018, 'ink', pn, bevel=.004)
    for u in (-.16, -.12, .08, .12): knob(c.at(0, 0, .008), u, -.012, .011, pn)
    # ---- radar scope: the tube, in a flared rubber hood, on the right end of the coaming
    R = Frame((.207, 1.284, -2.985), 13, -21)
    turn(R, 0, 0, [(-.10, .040), (-.06, .050), (.0, .0545), (.004, .0545)], 'sight', pn, n=28)
    kk = 28; prof = [(.004, .066, .066), (.030, .069, .067), (.052, .076, .070), (.060, .079, .072), (.062, .075, .068), (.050, .069, .063), (.010, .056, .056)]
    rings = [[R(.85 * a * math.cos(2 * math.pi * k / kk), .85 * b * math.sin(2 * math.pi * k / kk) - (.010 if w > .04 and math.sin(2 * math.pi * k / kk) < 0 else 0), w) for k in range(kk)] for w, a, b in prof]
    V, F, FM = loft(rings, False, False); mesh('hood', V, F, 'coam', pn, FM, sharp=60, fix=False)
    dial(R.at(0, 0, .008), 0, 0, .0425, 'scope', pn, screws=False, depth=.004)
    # accelerometer and the E2B compass on brackets above it
    Q = Frame((.262, 1.368, -3.12), 6, -22)
    box(Q, 0, 0, -.055, .058, .058, .05, 'sight', pn, bevel=.012, seg=3); dial(Q.at(0, 0, -.004), 0, 0, .0235, 'g', pn, screws=False, depth=.005)
    C = Frame((.278, 1.442, -3.14), 0, -22)
    pipe([C(0, -.045, -.03), C(0, 0, -.03)], .007, 'ink', pn, n=8)
    ball(C(0, 0, -.022), .025, 'ink', pn, sq=(1, .95, 1)); box(C, 0, 0, -.016, .040, .022, .022, 'bezel', pn, bevel=.004)
    screen(C.at(0, 0, .0065), 0, 0, .032, .014, 'compass', pn, edge=.0025, depth=.002, r=.002)
    # ---- right shelf: cabin-pressure dial and the long vent grille
    r = Frame((.440, 1.128, -3.085), 42, -30)
    plate(r, rounded([(-.085, -.10), (.09, -.12), (.10, .09), (.01, .115), (-.07, .06)], .02), -.03, .03, 'side', pn, bevel=.005)
    dial(r, .0, .045, .0275, 'fuel', pn, square=True, screws=False)
    for u in (-.045, -.015, .02, .05): button(r, u, -.012, .0062, ('red', 'amber', 'ink', 'ink')[int((u + .05) / .03) % 4], pn)
    v = Frame((.430, 1.075, -2.93), 55, -62)
    box(v, 0, 0, -.02, .22, .060, .035, 'grille', pn, bevel=.006)
    for i in range(11): box(v, -.090 + i * .018, 0, .013, .011, .046, .004, 'bezel', pn, bevel=.001, seg=1, flags=SMALL)
    # ---- left wall: throttle box, reheat gate, trim switches
    l = Frame((-.455, 1.055, -2.96), 40, 34)
    box(l, 0, 0, -.06, .115, .20, .06, 'ink', pn, bevel=.010, seg=3)
    for u in (-.022, .022): box(l, u, .0, -.001, .008, .15, .003, 'steel', pn, bevel=0, flags=SMALL)
    th = node('throttle', (-.445, .99, -2.93), None)
    for i, (dx, dz) in enumerate(((-.024, .0), (.024, -.004))):
        x = -.445 + dx
        pipe([(x, .99, -2.93 + dz), (x, 1.10, -2.945 + dz)], .0065, 'steel', th, n=8)
        box(Frame((x, 1.118, -2.945 + dz)), 0, 0, -.022, .034, .040, .044, 'rubber', th, bevel=.011, seg=3)
        box(Frame((x, 1.134, -2.945 + dz)), 0, 0, -.010, .010, .012, .020, 'yellow' if i else 'steel', th, bevel=.003)
    w = Frame((-.503, 1.118, -2.95), 0, 90)
    # canopy / hood jettison handle in stripes, on the left coaming shoulder
    e = Frame((-.415, 1.185, -3.10), 25, 28)
    box(e, 0, 0, -.03, .085, .050, .032, 'side', pn, bevel=.006)
    hazard([e(-.028, -.004, .0), e(-.026, .004, .022), e(0, .006, .028), e(.026, .004, .022), e(.028, -.004, .0)], .0058, pn, step=4)
    # ---- control column: black gaiter, grip with its buttons
    st = node('stick', (0, .52, -2.80), None)
    pipe([(0, .52, -2.80), (0, .80, -2.84), (0, .93, -2.885)], .019, 'ink', st, smooth=5, n=10)
    pipe([(0, .92, -2.88), (0, .97, -2.905), (0, 1.035, -2.925), (0, 1.068, -2.925)], 0, 'rubber', st, smooth=4, flat=(.0225, .0255), n=12, up=(0, 0, 1))
    T = Frame((0, 1.076, -2.920), 40)
    box(T, 0, 0, -.018, .056, .040, .030, 'ink', st, bevel=.014, seg=4); button(T.at(0, 0, .012), -.015, .004, .0065, 'red', st); knob(T.at(0, 0, .012), .014, .002, .006, st, 'steel', 'ink', .008)
    # seat pan firing handle between the knees
    done('lightning')

# =============================================================================================================== ALPHA JET
# eye (0, .86, -2.12), front seat. The blue-grey board narrows at the top and sits in a deep black hood; the sight unit is above it.
def jet():
    start(0x5b7288, 0x50657a, 0x1b1f25)
    mat('arch', 0xe4e6e4)
    fr = node('frame'); pn = node('panel')
    AZ = -2.82
    arc = [(.535 * math.copysign(abs(math.cos(a)) ** .87, math.cos(a)), .50 + .70 * math.sin(a) ** .87, AZ + .02 * math.cos(a) ** 2) for a in [math.pi * k / 40 for k in range(41)]]
    arc = [(.545, .20, AZ + .03)] + arc + [(-.545, .20, AZ + .03)]
    pipe(arc, 0, 'arch', fr, flat=(.030, .017), up=(0, 0, 1), n=12)
    pipe([(x * .945, .50 + (y - .50) * .95 if y > .5 else y, z + .028) for x, y, z in arc], .0105, 'rubber', fr, n=8)
    for k in range(2, 40, 3):
        x, y, z = arc[k + 1]; turn(Frame((x, y, z)), 0, 0, [(.014, .006), (.0185, .0055), (.020, .003)], 'steel', fr, n=8, flags=SMALL)
    for s in (-1, 1):
        pipe([(s * .33, .56, -3.46), (s * .30, .90, -3.14), (s * .245, 1.145, -2.84)], 0, 'rubber', fr, smooth=4, flat=(.020, .020), n=10)
        pipe([(s * .33, .56, -3.46), (s * .46, .53, -3.18), (s * .535, .51, -2.84)], .024, 'rubber', fr, smooth=4, n=10)
        # sills, canopy locks, side walls
        box(Frame((s * .555, .455, -2.1)), 0, 0, -.72, .080, .10, 1.5, 'arch', fr, bevel=.016, seg=3)
        box(Frame((s * .512, .512, -2.1)), 0, 0, -.72, .020, .014, 1.5, 'rubber', fr, bevel=.004)
        box(Frame((s * .545, .10, -2.35)), 0, 0, -1.15, .05, .70, 1.9, 'side', fr, bevel=0)
        # mirrors on the arch
        m = Frame((s * .335, 1.035, -2.79), -14, -s * 16)
        box(m, 0, 0, -.012, .118, .050, .018, 'ink', fr, bevel=.008, seg=3); box(m, 0, 0, .004, .102, .036, .004, 'steel', fr, bevel=.003, flags=SMALL)
        pipe([m(0, .02, -.01), (s * .350, 1.095, -2.82)], .007, 'ink', fr, n=8)
    pipe([(-.33, .56, -3.46), (.33, .56, -3.46)], .024, 'rubber', fr, n=10)
    box(Frame((0, -.28, -2.35)), 0, 0, -1.15, 1.1, .03, 1.9, 'floor', fr, bevel=0)
    # ---- the hood: a roof over the board that flares toward the pilot, and the black deck in front of it
    line_ = [(-.545, .42), (-.350, .585), (-.205, .742), (-.150, .760), (.150, .760), (.205, .742), (.350, .585), (.545, .42)]
    q = rounded(line_, .05, 4); line_ = [line_[0]] + q[4:-4] + [line_[-1]]      # round the shoulders, not the two open ends
    n = len(line_)
    rings = []
    for z, k, dy in ((-3.46, .95, -.16), (-3.05, 1.0, -.012), (-2.80, 1.0, .004), (-2.655, 1.015, .012)):
        rings.append([(x * k, y + dy, z) for x, y in line_] + [(x * k * .985, y + dy - .012, z) for x, y in reversed(line_)])
    V, F, FM = loft(rings); mesh('hood', V, F, 'coam', fr, FM, sharp=50)
    pipe([(x * 1.013, y + .006, -2.655) for x, y in line_], .0085, 'rubber', fr, n=8)
    bk = [(x * .99, y - .008) for x, y in line_]
    plate(Frame((0, 0, -2.80)), ([(-.56, -.25), (.56, -.25)] + bk[::-1]), -.02, .02, 'coam', fr, bevel=0)
    # ---- sight unit with its combiner glass
    H = Frame((0, .752, -2.735), 0)
    box(H, 0, -.018, -.06, .176, .080, .105, 'ink', pn, bevel=.010, seg=3)
    box(H, 0, -.018, .040, .130, .044, .010, 'bezel', pn, bevel=.004)
    for u in (-.048, -.016, .016): button(H.at(u, -.026, .050), 0, 0, .0058, 'rim', pn)
    knob(H.at(.048, -.022, .050), 0, 0, .012, pn, 'rubber', 'white', .012)
    lamp_sq(H.at(0, 0, .050), -.048, -.004, .018, .009, 'green', pn); lamp_sq(H.at(0, 0, .050), -.016, -.004, .018, .009, 'amber', pn)
    for s in (-1, 1): plate(Frame((s * .078, .79, -2.79), 0, 90), rounded([(-.040, -.012), (.040, -.012), (.012, .150), (-.006, .150)], .008), -.003, .006, 'ink', pn, bevel=.0015)
    G = Frame((0, .800, -2.79), -10)
    o = rounded(rect(0, .085, .150, .165), .018, 5); frame_plate(G, o, [(u * .965, .085 + (v - .085) * .965) for u, v in o], -.0015, .003, 'rim', pn, flags=SMALL)
    # ---- the board
    M = Frame((0, .585, -2.752), 12)
    pts = [(-.305, -.235), (.305, -.235), (.305, .040), (.185, .165), (-.185, .165), (-.305, .040)]
    plate(M, rounded(pts, .02), -.02, .02, 'panel', pn, bevel=.004)
    rivets(M, line((-.29, -.142), (-.29, .03), 4) + line((.29, -.142), (.29, .03), 4) + [(-.17, .148), (.17, .148)], 'steel', pn)
    dial(M, -.120, .094, .0245, 'clock', pn, screws=False); dial(M, .122, .094, .0245, 'g', pn, screws=False)
    dial(M, -.108, .012, .0420, 'ajasi', pn); dial(M, .000, .008, .0440, 'adi', pn, square=True, depth=.011); dial(M, .108, .012, .0420, 'ajalt', pn)
    dial(M, .000, -.098, .0440, 'nav', pn); dial(M, -.098, -.088, .0310, 'aoa', pn, screws=False); dial(M, .098, -.088, .0330, 'vsi', pn, screws=False)
    dial(M, -.205, .010, .0330, 'adf', pn)
    screen(M, -.205, .072, .066, .040, 'ajgear', pn, edge=.004)
    for i, (a, b) in enumerate((('rpm1', 'rpm2'), ('jpt1', 'jpt2'), ('ff1', 'ff2'))):
        for u, q in ((.194, a), (.254, b)): dial(M, u, .012 - i * .058, .0245, q, pn, screws=False, depth=.007)
    dial(M, .224, .072, .0245, 'fuel', pn, screws=False, depth=.007)
    lamp_sq(M, .180, .066, .011, .013, 'red', pn); lamp_sq(M, .160, .125, .014, .014, 'amber', pn)
    lamp_sq(M, -.160, .130, .014, .014, 'amber', pn); lamp_sq(M, -.075, .100, .012, .014, 'red', pn)
    # radio box on the left, warning strip
    box(M, -.218, -.092, 0, .130, .088, .014, 'ink', pn, bevel=.005)
    R = M.at(0, 0, .014)
    screen(R, -.232, -.070, .080, .018, 'radio', pn, edge=.003)
    knob(R, -.170, -.078, .013, pn, 'rubber', 'white', .014)
    for u in (-.265, -.235, -.205): toggle(R, u, -.112, pn)
    hazard([M(-.292, .030, .004), M(-.292, .040, .016), M(-.292, .062, .016), M(-.292, .072, .004)], .0045, pn, step=4)
    # ---- throttles on the left, levers and handles on the sides
    for s in (-1, 1):
        w = Frame((s * .470, .355, -2.62), 30, s * -52)
        box(w, 0, 0, -.05, .34, .16, .05, 'side', pn, bevel=.008)
        if s > 0:
            box(w, .02, .02, 0, .10, .08, .010, 'ink', pn, bevel=.004)
            for i in range(4):
                for j in range(3): lamp_sq(w.at(0, 0, .010), -.012 + i * .022, -.002 + j * .021, .014, .009, 'amber' if (i + j) % 3 else 'red', pn)
            hazard([w(-.09, -.03, .0), w(-.085, .0, .03), w(-.085, .05, .03), w(-.09, .075, .0)], .008, pn, step=4)
        else:
            hazard([w(.10, -.03, .0), w(.095, .0, .03), w(.095, .05, .03), w(.10, .075, .0)], .008, pn, step=4)
            for j in range(3): toggle(w, .03, -.02 + j * .035, pn)
    th = node('throttle', (-.445, .33, -2.58), None)
    for i, dx in enumerate((-.022, .022)):
        x = -.440 + dx
        pipe([(x, .33, -2.58), (x, .475, -2.60)], .0065, 'steel', th, n=8)
        box(Frame((x, .495, -2.60)), 0, 0, -.020, .034, .042, .042, 'rubber', th, bevel=.012, seg=3)
        box(Frame((x, .513, -2.60)), 0, 0, -.008, .012, .010, .018, 'yellow' if i else 'white', th, bevel=.003)
    st = node('stick', (0, -.10, -2.50), None)
    pipe([(0, -.10, -2.50), (0, .22, -2.53), (0, .33, -2.565)], .018, 'ink', st, smooth=5, n=10)
    pipe([(0, .32, -2.56), (0, .38, -2.590), (0, .440, -2.605), (0, .478, -2.605)], 0, 'rubber', st, smooth=4, flat=(.022, .025), n=12, up=(0, 0, 1))
    T = Frame((0, .486, -2.602), 42)
    box(T, 0, 0, -.018, .056, .042, .030, 'ink', st, bevel=.014, seg=4)
    for v in (.010, .017): box(T, 0, v, .0085, .050, .0035, .005, 'yellow', st, bevel=.001, seg=1, flags=SMALL)
    button(T.at(0, 0, .012), -.012, -.004, .006, 'red', st); knob(T.at(0, 0, .012), .012, -.004, .006, st, 'steel', 'ink', .008)
    done('jet')

# ------------------------------------------------------------------------------------------------ shared by the two flying boats
def ringhole(f, inner, box_, w, sw, m, parent):
    """a wall panel box_ = (u0, v0, u1, v1) with a window cut in it (outline `inner`)."""
    cu = sum(p[0] for p in inner) / len(inner); cv = sum(p[1] for p in inner) / len(inner)
    out = []
    for u, v in inner:
        du, dv = u - cu, v - cv
        k = min([((box_[2] if du > 0 else box_[0]) - cu) / du if abs(du) > 1e-6 else 1e9, ((box_[3] if dv > 0 else box_[1]) - cv) / dv if abs(dv) > 1e-6 else 1e9])
        out.append((cu + du * k, cv + dv * k))
    # keep the corners square: snap the nearest point of the ring to each corner
    for c in ((box_[0], box_[1]), (box_[2], box_[1]), (box_[2], box_[3]), (box_[0], box_[3])):
        j = min(range(len(out)), key=lambda i: math.dist(out[i], c)); out[j] = c
    return frame_plate(f, out, inner, w, sw, m, parent)

def yoke(side, x, y, z, R, ring, spoke, base, open_top=60, col=.030):
    """control wheel: node yoke<L|R> pivots at the foot of the column, wheel<L|R> turns on it."""
    Y = node('yoke' + side, base, None); W = node('wheel' + side, (x, y, z), Y)
    f = Frame((x, y, z), 14)
    a0, a1 = 90 + open_top / 2, 450 - open_top / 2
    pipe([f(R * math.cos(math.radians(a)), R * math.sin(math.radians(a)), 0) for a in np.linspace(a0, a1, 40)], R * .085, ring, W, n=10)
    for a in (a0, a1): ball(f(R * math.cos(math.radians(a)), R * math.sin(math.radians(a)), 0), R * .115, ring, W, n=10)
    for a in (150, 30, 270):
        c, s_ = math.cos(math.radians(a)), math.sin(math.radians(a))
        pipe([f(0, 0, .012), f(R * .5 * c, R * .5 * s_, .008), f(R * c, R * s_, 0)], 0, spoke, W, flat=(R * .085, R * .045), n=8)
    turn(f, 0, 0, [(-.035, R * .20), (.012, R * .24), (.022, R * .20), (.026, R * .10)], spoke, W, n=20)
    pipe([f(0, 0, -.03), (x, y - .10, z - .06), tuple(base)], col, spoke, Y, smooth=5, n=12)

def ghosts(f, spots, parent):
    for u, v, r in spots: turn(f, u, v, [(0, r), (.003, r), (.004, r * .9)], 'side', parent, n=20, flags=SMALL)

# =============================================================================================================== GRUMMAN GOOSE
# eye (-.46, 2.10, -4.10), the captain's seat on the left. Pale grey arched board with leather piping, two round-topped panes and the engine group hung from the roof.
def goose():
    start(0xb4bab6, 0x7f8c74, 0x262a2e)
    mat('wall', 0x9ba691); mat('cabin', 0xd5d3c6); mat('post', 0xc6cac7); mat('pipe', 0x8d4a2c); mat('wheel', 0x20242a); mat('seat', 0x9a5a34)
    fr = node('frame'); pn = node('panel')
    # ---- the two windscreen panes in one pale frame, a shallow V, leaning back
    for s in (-1, 1):
        f = Frame((s * .485, 2.27, -4.955), -17, -s * 9)
        hole = rounded([(-.435, -.315), (.435, -.315), (.435, .20), (.30, .335), (-.30, .335), (-.435, .20)], .10, 6)
        if s < 0: hole = hole
        ringhole(f, hole, (-.52, -.62, .52, .56), -.02, .030, 'cabin', fr)
        k = [(u * 1.022, v * 1.030) for u, v in hole] + [(hole[0][0] * 1.022, hole[0][1] * 1.030)]
        pipe([f(u, v, .012) for u, v in k], .0105, 'ink', fr, n=8)
        rivets(f, [(u * 1.075, v * 1.10) for u, v in hole[::2]], 'steel', fr, r=.0055)
        # corner post and side
        pipe([(s * .955, 1.60, -4.86), (s * .935, 2.68, -4.62)], .040, 'post', fr, n=10)
        pipe([(s * .990, 1.60, -4.97), (s * .985, 2.72, -4.67)], .060, 'cabin', fr, n=10)      # closes the slit beside the pane
        box(Frame((s * 1.02, 1.42, -4.2)), 0, 0, -.9, .07, .92, 1.9, 'wall', fr, bevel=0)
        box(Frame((s * .985, 1.885, -4.2)), 0, 0, -.68, .10, .045, 1.6, 'post', fr, bevel=.012)
        pipe([(s * .985, 2.62, -4.75), (s * .985, 2.62, -3.4)], .06, 'cabin', fr, n=10)
    pipe([(0, 1.86, -5.02), (0, 2.27, -4.925), (0, 2.66, -4.79)], 0, 'post', fr, flat=(.030, .026), n=12)
    box(Frame((0, 2.665, -4.2)), 0, 0, -.72, 2.1, .03, 1.7, 'cabin', fr, bevel=0)
    for z in (-4.62, -4.42): pipe([(-1.0, 2.638, z), (1.0, 2.638, z)], .014, 'post', fr, n=8)
    box(Frame((0, .98, -4.2)), 0, 0, -.95, 2.1, .03, 1.9, 'floor', fr, bevel=0)
    # wipers
    for s in (-1, 1):
        pipe([(s * .16, 1.955, -5.005), (s * .52, 2.12, -4.965)], .0055, 'ink', fr, n=6)
    # ---- the board
    M = Frame((0, 1.70, -4.845), 12)
    top = [(.98 * math.sin(a), -.03 + .275 * math.cos(a) ** .85) for a in [math.radians(-90 + 180 * k / 28) for k in range(29)]]
    low = [(.98, -.42), (.30, -.42), (.26, -.30), (-.26, -.30), (-.30, -.42), (-.98, -.42)]
    plate(M, low[::-1][::-1] and ([(-.98, -.42), (-.30, -.42), (-.26, -.30), (.26, -.30), (.30, -.42), (.98, -.42)] + top[::-1]), -.03, .03, 'panel', pn, bevel=.004)
    pipe([M(u, v + .004, -.004) for u, v in top], .017, 'pipe', pn, n=10)
    rivets(M, [(u * .965, v - .026) for u, v in top[3:-3]], 'steel', pn, r=.0048)
    # flight group in front of the left seat, on a black sub-panel
    plate(M, rounded(rect(-.460, .008, .385, .298), .03, 5), 0, .008, 'coam', pn, bevel=.003)
    B_ = M.at(0, 0, .008)
    for u, v, n_ in ((-.582, .083, 'asi'), (-.460, .083, 'oadi'), (-.338, .083, 'oalt'), (-.582, -.057, 'tc'), (-.460, -.057, 'dg'), (-.338, -.057, 'ovsi')):
        dial(B_, u, v, .0535, n_, pn, depth=.010, screws=True)
    # radio stack in the middle, wheel lamps, flap lamp and switches to the right of it
    box(M, -.165, .020, 0, .150, .270, .014, 'ink', pn, bevel=.006)
    R = M.at(0, 0, .014)
    screen(R, -.165, .120, .118, .032, 'radio', pn, edge=.004)
    for k, v in enumerate((.070, .030)):
        box(R, -.165, v, 0, .130, .032, .006, 'coam', pn, bevel=.003); box(R, -.165, v, .006, .062, .018, .002, 'amber' if k else 'green', pn, bevel=.001, flags=SMALL)
        for u in (-.214, -.116): knob(R.at(0, 0, .006), u, v, .010, pn, 'rubber', 'white', .010)
    for i in range(6): toggle(R, -.215 + i * .020, -.018, pn)
    for i in range(5): button(R, -.211 + i * .023, -.066, .007, ('red', 'amber', 'green', 'white', 'blue')[i], pn)
    screen(M, .022, .092, .150, .072, 'wheels', pn, edge=.005)
    dial(M, -.018, -.020, .0400, 'cht1', pn); dial(M, .090, -.020, .0400, 'cht2', pn)
    dial(M, .215, .060, .0400, 'oilp', pn); dial(M, .215, -.060, .0400, 'fuelp', pn)
    box(M, .36, .03, 0, .13, .085, .004, 'yellow', pn, bevel=.002); box(M, .36, .045, .004, .11, .016, .002, 'ink', pn, bevel=0, flags=SMALL); box(M, .36, .015, .004, .08, .008, .002, 'ink', pn, bevel=0, flags=SMALL)
    pipe([M(.33, -.045, .004), M(.36, -.045, .034), M(.40, -.05, .034)], .010, 'red', pn, smooth=4)
    dial(M, -.735, .045, .0420, 'clock', pn); lamp_sq(M, -.735, -.035, .050, .020, 'red', pn)
    for u, n_ in ((.52, 'asi'), (.64, 'oadi'), (.76, 'oalt')): dial(M, u, .040, .0500, n_, pn, depth=.010)      # the co-pilot's own three
    # compass on the centre post
    c = Frame((0, 2.035, -4.930), 4)
    box(c, 0, 0, -.03, .088, .080, .055, 'post', pn, bevel=.012, seg=3); screen(c.at(0, 0, .025), 0, .004, .058, .030, 'compass', pn, edge=.004)
    # ---- overhead group: four engine dials and the hanging levers
    O = Frame((0, 2.488, -4.735), -14)
    plate(O, rounded([(-.085, -.128), (.085, -.128), (.122, -.085), (.122, .16), (-.122, .16), (-.122, -.085)], .02), -.10, .10, 'coam', pn, bevel=.005)
    for u, v, n_ in ((-.056, .030, 'tach1'), (.056, .030, 'tach2'), (-.050, -.071, 'map1'), (.050, -.071, 'map2')): dial(O, u, v, .0440, n_, pn, screws=False)
    for nme, xs, col in (('throttle', (-.215, -.160), 'red'), ('props', (.160, .215), 'ink')):
        L = node(nme, (0, 2.62, -4.66), None)
        for x in xs:
            pipe([(x, 2.62, -4.66), (x, 2.50, -4.665), (x + (-.012 if x < 0 else .012), 2.445, -4.660)], .0062, 'chrome', L, smooth=3, n=8)
            ball((x + (-.012 if x < 0 else .012), 2.430, -4.660), .0215, col, L)
        box(Frame((sum(xs) / 2, 2.635, -4.66)), 0, 0, -.06, .12, .035, .12, 'coam', pn, bevel=.006)
    # ---- wheels, seats' front edges
    yoke('L', -.46, 1.700, -4.56, .165, 'wheel', 'wheel', (-.46, 1.15, -4.60), open_top=106); yoke('R', .46, 1.700, -4.56, .165, 'wheel', 'wheel', (.46, 1.15, -4.60), open_top=106)
    done('goose', grid=.09, reach=.35)

# =============================================================================================================== BOEING 314
# eye (-.60, 5.90, -10.40), the captain's seat on the left. Teal-grey board right across the bow with chamfered shoulders, silver wheels, blue curtains, cream roof.
def clipper():
    start(0x4e666c, 0x5b7076, 0x23282c)
    mat('cream', 0xddd2b4); mat('wood', 0xb58a55); mat('curtain', 0x2f5490); mat('post', 0x2c343a); mat('silver', 0xc9ced2); mat('carpet', 0x2d6178); mat('tan', 0xb87a3a); mat('dark', 0x181c20)
    fr = node('frame'); pn = node('panel')
    zb = lambda x: -12.15 + .32 * (x / 1.45) ** 2
    X = [-1.45, -.90, -.30, .30, .90, 1.45]; lean = .38; y0, y1 = 5.70, 6.74
    for x in X: pipe([(x, y0 - .05, zb(x) - .02), (x * .97, y1 + .08, zb(x) + lean + .03)], 0, 'post', fr, flat=(.036 if abs(x) < 1.4 else .055, .034), n=12, up=(0, 0, 1))
    for a, b in zip(X[:-1], X[1:]):                                       # light wood beads round each pane
        s_ = .040; P0 = (a + s_, y0 + .035, zb(a) + .01); P1 = (b - s_, y0 + .035, zb(b) + .01); P2 = (b * .97 - s_, y1 - .02, zb(b) + lean); P3 = (a * .97 + s_, y1 - .02, zb(a) + lean)
        pipe([P0, P1, P2, P3, P0], .011, 'wood', fr, n=8)
        pipe([(a, y0, zb(a)), (b, y0, zb(b))], .045, 'post', fr, n=10); pipe([(a * .97, y1 + .02, zb(a) + lean), (b * .97, y1 + .02, zb(b) + lean)], .048, 'post', fr, n=10)
    # brow over the windows and the ribbed cream roof
    U = [i / 14 for i in range(-14, 15)]
    rf = lambda u, h: 5.2 + (h - 5.2) * (1 - abs(u) ** 4) ** .5
    rings = [[(1.62 * u, max(y1 + .05, 6.90 + dh - .22 * u * u), z) for u in U] for z, dh in ((-11.95, -.10), (-11.45, .05), (-10.9, .14), (-10.0, .20))]
    V, F, FM = loft(rings, False, False, closed=False); mesh('roof', V, F, 'cream', fr, FM, sharp=60, fix=False)
    V = [tuple(p) for p in V]; mesh('roof2', V, [tuple(reversed(q)) for q in F], 'cream', fr, FM, sharp=60, fix=False)
    for z, dh in ((-11.45, .05), (-11.17, .095), (-10.9, .14)): pipe([(1.60 * u, 6.885 + dh - .22 * u * u, z) for u in U], .020, 'cream', fr, n=8)
    plate(Frame((0, 6.80, -11.80), -30), rounded(rect(0, .05, 3.3, .22), .03), -.03, .03, 'post', fr, bevel=.006)
    for s in (-1, 1):
        # walls, side window ledge and the gathered blue curtains
        box(Frame((s * 1.60, 5.14, -10.8)), 0, 0, -1.4, .08, 1.10, 2.6, 'side', fr, bevel=0)
        pipe([(s * 1.53, 5.70, -12.0), (s * 1.53, 5.70, -10.6)], .035, 'wood', fr, n=8)
        n = 40; rings = []                                                # drawn right back along the side window, clear of the pilots' view
        for y, w, sag in ((6.93, 1.0, 0), (6.55, .92, .02), (6.05, .62, .04), (5.92, .50, .05), (5.75, .62, .04), (5.35, .85, .02)):
            rings.append([(s * (1.53 - sag + .030 * math.sin(k * 1.15) * (1.2 - .5 * w)), y, -11.55 + .36 * w * k / (n - 1)) for k in range(n)])
        V, F, FM = loft(rings, False, False, closed=False)
        mesh('curtain', V, F, 'curtain', fr, FM, sharp=80, fix=False); mesh('curtainb', V, [tuple(reversed(q)) for q in F], 'curtain', fr, FM, sharp=80, fix=False)
        pipe([(s * 1.50, 5.93, -11.56), (s * 1.435, 5.92, -11.46), (s * 1.50, 5.93, -11.365)], .016, 'wood', fr, smooth=4, n=8)
    box(Frame((0, 4.66, -10.8)), 0, 0, -1.4, 3.3, .04, 2.6, 'carpet', fr, bevel=0)
    # ---- the board
    M = Frame((0, 5.36, -11.76), 12)
    pts = [(-1.56, -.34), (1.56, -.34), (1.56, .10), (.80, .300), (-.80, .300), (-1.56, .10)]
    plate(M, rounded(pts, .05), -.04, .04, 'panel', pn, bevel=.008)
    pipe([M(u, v, -.010) for u, v in rounded(pts, .05)[10:]], .022, 'coam', pn, n=10)
    # deck between the board and the windows
    V = [(-1.60, 5.45, -11.80), (-.80, 5.645, -11.82), (.80, 5.645, -11.82), (1.60, 5.45, -11.80), (1.60, 5.68, -11.90), (.9, 5.69, -12.06), (0, 5.69, -12.17), (-.9, 5.69, -12.06), (-1.60, 5.68, -11.90)]
    F = [(0, 1, 7, 8), (1, 2, 5, 6, 7), (2, 3, 4, 5)]
    mesh('deck', V, F, 'coam', fr, fix=False); mesh('deck2', V, [tuple(reversed(q)) for q in F], 'coam', fr, fix=False)
    rivets(M, line((-.78, .272), (.78, .272), 14) + line((-1.5, -.31), (1.5, -.31), 24), 'steel', pn, r=.006)
    # each pilot has the full flight group; the engine dials stand between them, one column per engine
    for s in (-1, 1):
        plate(M, rounded(rect(s * .60, -.005, .660, .460), .03, 4), 0, .010, 'side', pn, bevel=.004); C = M.at(0, 0, .010)
        for k, (a, b) in enumerate((('asi', 'tc'), ('oadi', 'dg'), ('oalt', 'ovsi'))):
            u = s * .60 + (k - 1) * .215; dial(C, u, .105, .0960, a, pn, depth=.012); dial(C, u, -.115, .0960, b, pn, depth=.012)
        for i in range(3): button(M, s * (.97 + i * .05), -.230, .012, ('red', 'green', 'amber')[i], pn)
    for i in range(4):
        for v, n_ in ((.205, 'tach'), (.072, 'map'), (-.061, 'cht')): dial(M, -.195 + i * .130, v, .0560, n_ + str(i + 1), pn, screws=False)
    dial(M, -.065, -.194, .0560, 'oilp', pn, screws=False); dial(M, .065, -.194, .0560, 'fuelp', pn, screws=False)
    dial(M, -1.04, .070, .0700, 'clock', pn); dial(M, -1.04, -.110, .0700, 'adf', pn)
    # below the board: the dark way through to the bow, and a shelf each side with switches
    box(Frame((0, 4.86, -11.80)), 0, 0, -.35, .74, .40, .02, 'dark', pn, bevel=0)
    for s in (-1, 1):
        box(Frame((s * .97, 4.86, -11.82)), 0, 0, -.10, 1.20, .40, .16, 'side', pn, bevel=.01)
        f = Frame((s * .62, 5.005, -11.62), 60); box(f, 0, 0, -.05, .42, .20, .05, 'side', pn, bevel=.008)
        for i in range(6): toggle(f, -.15 + i * .06, .02, pn, s=2.2)
    # throttle quadrant on the lower lip
    q = Frame((0, 4.965, -11.655), 45); box(q, 0, 0, -.06, .40, .14, .06, 'ink', pn, bevel=.012, seg=3)
    L = node('throttle', (0, 4.92, -11.66), None)
    for i in range(4):
        x = -.135 + i * .09
        pipe([(x, 4.92, -11.66), (x, 5.02, -11.635)], .008, 'chrome', L, n=8); ball((x, 5.040, -11.630), .027, 'red' if i % 2 else 'white', L)
    # bubble compass on the deck
    ball((0, 5.755, -11.95), .055, 'ink', pn); c = Frame((0, 5.755, -11.905), 6); screen(c.at(0, 0, .008), 0, .002, .062, .030, 'compass', pn, edge=.005)
    yoke('L', -.60, 5.26, -11.22, .235, 'silver', 'silver', (-.60, 4.70, -11.35), open_top=100, col=.045); yoke('R', .60, 5.26, -11.22, .235, 'silver', 'silver', (.60, 4.70, -11.35), open_top=100, col=.045)
    done('clipper', grid=.14, reach=.55)

# =============================================================================================================== ULTRALIGHT
# eye (0, .36, -.62): an open seat, a little moulded pod with six dials, your own knees, and the stick between them.
def ultralight():
    start(0x2c3238, 0x23282e, 0x1c2025)
    mat('shell', 0xf2efe6); mat('stripe', 0xe0453a); mat('jeans', 0x34506f); mat('shoe', 0xd8d4c8); mat('sole', 0x2a2d31); mat('tube', 0xc2c8cf); mat('skin', 0xd9a07a)
    pn = node('panel')
    M = Frame((0, .128, -1.150), 20)
    o = rounded([(-.185, -.150), (.185, -.150), (.222, .050), (.185, .134), (-.185, .134), (-.222, .050)], .05, 7)
    # the pod: a moulded shell swept forward from the rim
    V, F, FM = loft([[M(u * k, v * k + dy, w) for u, v in o] for w, k, dy in ((-.34, .30, .02), (-.30, .62, .012), (-.20, .92, .004), (-.06, 1.05, 0), (.010, 1.085, 0), (.022, 1.055, 0), (.020, 1.0, 0), (-.004, .985, 0))], True, False)
    mesh('pod', V, F, 'shell', pn, FM, sharp=50)
    V, F, FM = loft([[M(u * k * 1.004, v * k * 1.004, w) for u, v in o] for w, k in ((-.050, 1.056), (-.026, 1.071))], False, False); mesh('stripe', V, F, 'stripe', pn, FM, fix=False)
    plate(M, [(u * .99, v * .99) for u, v in o], -.012, .012, 'panel', pn, bevel=0)
    for u, v, r, n_ in ((-.125, .064, .0500, 'uasi'), (0, .064, .0500, 'ualt'), (.125, .064, .0500, 'uvsi'), (-.112, -.058, .0480, 'utach'), (0, -.058, .0480, 'ucht'), (.112, -.058, .0480, 'tc')):
        dial(M, u, v, r, n_, pn, depth=.009, screws=False)
    rivets(M, [(-.0625, .118), (.0625, .118), (-.056, .004), (.056, .004), (-.19, .0), (.19, .0)], 'steel', pn, r=.004)
    toggle(M, -.030, -.128, pn); toggle(M, .030, -.128, pn); button(M, 0, -.126, .008, 'red', pn)
    # whisky compass on top
    c = Frame((0, .312, -1.206), 6); ball((0, .305, -1.245), .030, 'ink', pn); box(c, 0, -.004, -.016, .050, .032, .020, 'bezel', pn, bevel=.006, seg=3); screen(c.at(0, 0, .004), 0, -.003, .036, .017, 'compass', pn, edge=.003, depth=.002, r=.003)
    # knees and shoes either side of the pod
    for s in (-1, 1):
        pipe([(s * .20, -.12, -.72), (s * .290, .035, -1.02), (s * .305, .060, -1.12), (s * .300, .020, -1.20), (s * .275, -.22, -1.46)], .056, 'jeans', pn, smooth=6, n=14)
        ball((s * .303, .052, -1.125), .061, 'jeans', pn, n=16)
        box(Frame((s * .272, -.25, -1.56), 12), 0, 0, -.13, .100, .085, .25, 'shoe', pn, bevel=.035, seg=4)
        box(Frame((s * .272, -.295, -1.56), 12), 0, 0, -.135, .106, .030, .262, 'sole', pn, bevel=.010)
    pipe([(-.42, -.20, -1.70), (.42, -.20, -1.70)], .018, 'tube', pn, n=10)
    # throttle on the left
    pipe([(-.42, -.02, -.60), (-.42, -.02, -1.30)], .017, 'tube', pn, n=10)
    L = node('throttle', (-.42, -.02, -1.02), None)
    pipe([(-.42, -.02, -1.02), (-.405, .085, -1.02)], .007, 'steel', L, n=8); ball((-.402, .100, -1.02), .016, 'red', L)
    # yaw string on its stalk
    pipe([(0, .20, -2.06), (0, .40, -2.10)], .006, 'tube', pn, n=6)
    Y = node('string', (0, .40, -2.10), None); pipe([(0, .40, -2.10), (0, .405, -2.0), (0, .395, -1.90)], .0045, 'stripe', Y, smooth=4, n=6)
    done('ultralight')

ALL = dict(lightning=lightning, jet=jet, goose=goose, clipper=clipper, ultralight=ultralight)
if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(ALL)
    for k in a: ALL[k]()
