"""The Royal Naval Dockyard: King's Wharf and Heritage Wharf, two cruise ships, the National Museum (the Keep with the
Commissioner's House), the Clocktower and the Casemates. Plans follow the OpenStreetMap footprints and shoreline, looks are
read off photographs. The ships are invented: no real line's name, logo or paint.
Coordinates in the tables below are the game's world metres (x east, z south); each site subtracts its own origin.

    blender -b -P tools/blender/dockyard.py"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from arch import Site, Wall, walls, frame, sides, offset, ccw, area

kit.reset()
for n, c in dict(white=0xffffff, offwhite=0xe2e2e0, stone=0xcfc6b2, stonedk=0xa79f8e, pale=0xe6dfcf, maroon=0x8a4248, grass=0x74ad3c, concrete=0xb9b7b0,
                 paving=0xc9c3b6, metal=0x4a4f55, pink=0xeda9a8, blue=0xa9cbdc, navy=0x24406f, teal=0x2f97a3, coral=0xe8806a, sun=0xf0c04a, orange=0xe88636,
                 boot=0x8c3a3a, deck=0xc7a878, pool=0x49b9d6, court=0x5f9d6b, fender=0x2b2e33, trunk=0x9b8468, leaf=0x4f8f47, steel=0x8d959c).items():
    kit.mat(n, c, 0.0, 0.8)
kit.mat('glass', 0x2b4560, kind='glass'); kit.mat('dark', 0x1c232b, kind='glass'); kit.mat('dial', 0x20242a, kind='glass'); kit.mat('gold', 0xe8d9a0, kind='glass')

def ground(x, z, o): return (x - o[0], z - o[1])
def face_wall(w, c):
    """the wall turned so that it looks away from the plan point c."""
    return w if sum(w.n[k] * (w.p[k] - c[k]) for k in (0, 1)) > 0 else Wall(w.q, w.p)

def palm(s, x, z, y, h=7.0):
    s.rod((x, y - .3, z), (x + .3, y + h, z), .17, 'trunk', 5, 'solid')
    for k in range(9):
        a = 2 * math.pi * k / 9; c, d = math.cos(a), math.sin(a)
        pts = [(0, 0, 0), (1.3, .7, .5), (2.7, -.1, .32), (3.5, -1.5, 0), (2.7, -.1, -.32), (1.3, .7, -.5)]
        V = [(x + .3 + r * c - t * d, y + h + e, z + r * d + t * c) for r, e, t in pts]
        s.add('solid', 'leaf', V, [(0, 1, 2, 3, 4, 5)]); s.add('solid', 'leaf', V, [(5, 4, 3, 2, 1, 0)])

# ============================================================================================ King's Wharf + Heritage Wharf
O = (-14460, 4330); s = Site('wharf')
W = [ground(x, z, O) for x, z in ((-14514, 4142), (-14506, 4148), (-14489, 4185), (-14470, 4212), (-14448, 4238), (-14446, 4254), (-14480, 4312), (-14487, 4326), (-14483, 4329),
     (-14549, 4459), (-14555, 4455), (-14603.5, 4551), (-14617, 4587), (-14631, 4608), (-14651, 4609), (-14660, 4601), (-14670, 4612), (-14663, 4628), (-14639, 4627), (-14614, 4624),
     (-14601, 4612), (-14593, 4596), (-14530, 4468), (-14512, 4478), (-14471, 4396), (-14491, 4386), (-14473, 4351), (-14431, 4266), (-14415, 4265), (-14408, 4258), (-14407, 4247),
     (-14412, 4240), (-14390, 4197), (-14361, 4125), (-14342, 4142), (-14282.5, 4026.5), (-14317, 4015), (-14410, 4197), (-14465, 4111.5), (-14504, 4133))]
s.prism(W, -4, 2.55, 'concrete', top='paving')
for w in walls(W):
    s.bar(w, 0, w.len, 2.5, 2.85, -.7, .08, 'offwhite')
    for k in range(int(w.len / 24)): s.turned(w(12 + k * 24, 0, -1.6)[::2], [(.45, 2.5), (.3, 3.2), (.5, 3.35)], 'metal', 8, layer='fine')
D = -63.85; d = (math.cos(math.radians(D)), math.sin(math.radians(D))); nrm = (-d[1], d[0])         # along the quay (NNE), and out to sea
SHIPS = {'shipA': (-14472.6, 4446.7, 300, 37), 'shipB': (-14293.0, 4094.7, 290, 35)}
for a, b in (((-14512, 4478), (-14471, 4396)), ((-14342, 4142), (-14282.5, 4026.5))):                  # fenders on the ships' faces
    w = face_wall(Wall(ground(*a, O), ground(*b, O)), (ground(*a, O)[0] - nrm[0] * 9, ground(*a, O)[1] - nrm[1] * 9))
    for k in range(int(w.len / 11) + 1): s.bar(w, 1 + k * 11, 3.4 + k * 11, .1, 2.4, 0, 1.6, 'fender')
def ship_pt(n, u, v): x, z, _, _ = SHIPS[n]; return ground(x + d[0] * u + nrm[0] * v, z + d[1] * u + nrm[1] * v, O)
for n in SHIPS:                                           # mooring dolphins ahead and astern, joined by catwalks; lines; gangways
    B = SHIPS[n][3] / 2
    for u in (-118, -78, 78, 112):
        p = ship_pt(n, u, -B - 9); s.turned(p, [(3.2, -4), (3.2, 2.6), (.5, 2.6), (.5, 3.4)], ['concrete', 'offwhite', 'metal'], 16)
        q = ship_pt(n, u + math.copysign(18, u), -B * .84); s.rod((p[0], 3.2, p[1]), (q[0], 12.5, q[1]), .09, 'fender', 4)
    for sg in (-1, 1):
        a, b = ship_pt(n, sg * 78, -B - 9), ship_pt(n, sg * 112 if sg > 0 else -118, -B - 9)
        s.rod((a[0], 2.7, a[1]), (b[0], 2.7, b[1]), .35, 'steel', 6, 'solid')
        a = ship_pt(n, sg * 40, -B - 9); b = ship_pt(n, sg * 78, -B - 9)
        s.rod((a[0], 2.7, a[1]), (b[0], 2.7, b[1]), .35, 'steel', 6, 'solid')
    for u in (-20, 22):
        a, b = ship_pt(n, u, -B - 13), ship_pt(n, u, -B - .2); w = Wall(a, b)
        V = [w(t, y, o) for t, y in ((0, 2.6), (w.len, 5.0)) for o in (-1.1, 1.1)] + [w(t, y, o) for t, y in ((0, 5.0), (w.len, 7.4)) for o in (-1.1, 1.1)]
        s.add('solid', 'offwhite', V, [(0, 1, 5, 4), (3, 2, 6, 7), (1, 3, 7, 5), (2, 0, 4, 6), (4, 5, 7, 6), (1, 0, 2, 3)])
def shed(cx, cz, hu, hv, h, col, rise):
    f = frame(D, *ground(cx, cz, O))
    s.box(f, -hu, hu, 2.5, 2.5 + h, -hv, hv, col); s.gable(f, -hu, hu, -hv, hv, 2.5 + h, rise, 'white', col, over=1.0)
    for w in sides(f, -hu, hu, -hv, hv): s.windows(w, 3.0, 1, 3, 4.2, 2.4, 2.2, margin=2, arch=True, frame='white')
    return f
shed(-14509, 4432.2, 20.5, 8, 4.4, 'pink', 3.2)
f = shed(-14323.9, 4076.5, 26, 7.5, 4.8, 'blue', 3.0)
def tent(x, z, r=4.2):
    p = ground(x, z, O); s.turned(p, [(r, 5.2), (r * .42, 6.7), (.2, 8.4)], 'white', 4, phase=math.radians(D + 45))
    for k in range(4): a = math.radians(D + 45 + 90 * k); s.rod((p[0] + r * .95 * math.cos(a), 2.5, p[1] + r * .95 * math.sin(a)), (p[0] + r * .95 * math.cos(a), 5.2, p[1] + r * .95 * math.sin(a)), .09, 'white', 4)
for k in range(5): tent(-14535 + 4.4 * k * 0.88 * 1.9, 4456 - 8.98 * k * .88 * 1.9 + 22, 3.6)
for k in range(4): tent(-14345.5 + d[0] * k * 9 - 6, 4121 + d[1] * k * 9 + 10, 3.6)
for k in range(5):                                        # the little pink kiosks on the inner quay
    x, z = -14571 + d[0] * k * 9, 4508 + d[1] * k * 9; g = frame(D, *ground(x, z, O))
    s.box(g, -2.8, 2.8, 2.5, 5.2, -2.4, 2.4, 'pink'); s.hip(g, -2.8, 2.8, -2.4, 2.4, 5.4, 1.5, 'white', steps=2, over=.4)
for k in range(11):                                       # lamps and palms down the middle
    x, z = -14582 + d[0] * k * 27, 4553 + d[1] * k * 27; p = ground(x, z, O)
    if k in (4, 5): continue
    s.rod((p[0], 2.5, p[1]), (p[0], 10, p[1]), .1, 'metal', 6, 'solid'); s.box(frame(D, *p), -.9, .9, 10, 10.2, -.2, .2, 'offwhite')
    q = ground(x + d[0] * 13, z + d[1] * 13, O); palm(s, q[0], q[1], 2.55, 6 + k % 3)
for x, z in ((-14470, 4150), (-14455, 4170), (-14440, 4190), (-14430, 4210), (-14425, 4250), (-14330, 4040), (-14350, 4100), (-14380, 4160)): p = ground(x, z, O); palm(s, p[0], p[1], 2.55, 7)
s.flush()

# ============================================================================================ the cruise ships
def ship(name, L, B, hullc, accent, funnel, art):
    s = Site(name); f = frame(D); H = L / 2; b = B / 2
    def plan(y, g=0.0):
        """hull outline at height y: raked bow, rounded stern."""
        k = max(0, min(1, (y + 2) / 17)); tip = H - 13 + 13 * k ** 1.4; full = 86 - 14 * k * 0; st = []
        for i in range(9):
            t = i / 8; u = full + (tip - full) * t; st.append((u, (b * (1 - t ** (1.7 + 1.1 * k)) + .15) if t < 1 else .15))
        a = [(-H + 5 - 5 * k, b * .72), (-H + 11 - 5 * k, b * .95), (-H + 22, b), (0, b)] + st
        return [f(u, v + (g if v > 1 else 0)) for u, v in a] + [f(u, -v - (g if v > 1 else 0)) for u, v in a[::-1]]
    lv = [(-3, 'boot'), (.9, 'boot'), (1.0, hullc[0]), (6.2, hullc[1]), (6.9, hullc[2]), (15, None)]
    for (y0, m), (y1, _) in zip(lv, lv[1:]): s.frustum(plan(y0), y0, plan(y1), y1, m)
    s.frustum(plan(14.99, .01), 14.99, plan(15, .01), 15, 'deck', lid=True)
    for sg in (-1, 1):
        w = face_wall(Wall(f(-H + 24, sg * b), f(84, sg * b)), f(0, 0))
        for y in (3.4, 8.6, 11.6): s.windows(w, y, 1, 3, 3.6, 1.0, 1.0, margin=3, frame=None, out=.05)
        if art:                                            # ribbons of colour sweeping along the side
            for m, y, amp, th, ph in (('teal', 5.0, 2.2, 2.0, 0), ('coral', 7.4, 2.4, 1.5, .8), ('sun', 9.4, 2.0, 1.0, 1.5)):
                n = 44
                pt = lambda k, e: w(w.len * k / n, y + amp * math.sin(ph + k / n * 5.2) + e * th * math.sin(math.pi * k / n), .03)
                for k in range(n): s.add('glass', m + 'g', [pt(k, -.5), pt(k + 1, -.5), pt(k + 1, .5), pt(k, .5)], [(0, 1, 2, 3)])
    # superstructure: ten decks, rounded and stepped at the front, terraced aft
    N, dh = 9, 2.9
    def deckplan(k, over=0.0):
        nose = 98 - 2.4 * k - (6 if k > 5 else 0); tail = -H + 10 + (3.2 * max(0, k - 2)); v = b - .4 + over - (1.2 if k == 0 else 0)
        P = [(tail, v), (nose - 16, v), (nose - 6, v * .82), (nose - 1.5, v * .45), (nose, 0)]
        return P, [f(*p) for p in P] + [f(u, -q) for u, q in P[-2::-1]]
    for k in range(N):
        y = 15 + k * dh; P, poly = deckplan(k); s.prism(poly, y, y + dh, 'white')
        s.prism(offset(poly, .55), y + dh - .28, y + dh, 'offwhite' if k else accent, bottom=True)
        u0, u1 = P[0][0], P[1][0]
        for sg in (-1, 1):
            w = face_wall(Wall(f(u0, sg * P[0][1]), f(u1, sg * P[0][1])), f(0, 0))
            s.panel(w, 1.5, w.len - .5, y + (.2 if k == 0 else .95), y + dh - .35, 'dark' if k == 0 else 'glass', .04)
            if k:                                         # balconies: dividers and rails
                m = int(w.len / 3.6)
                for i in range(m + 1): c = 1.5 + (w.len - 2) * i / m; s.bar(w, c - .07, c + .07, y, y + dh - .28, 0, .55, 'white', 'fine')
                for i in range(1, 6): c = w.len * i / 6; s.bar(w, c - .8, c + .8, y, y + dh, 0, .6, 'white')
        fr = [Wall(poly[i], poly[i + 1]) for i in range(1, 7)] if k else []
        for w in fr:
            w = face_wall(w, f(40, 0)); s.panel(w, .3, w.len - .3, y + 1.0, y + 2.3, 'glass', .05)
        w = face_wall(Wall(f(u0, -P[0][1]), f(u0, P[0][1])), f(0, 0)); s.panel(w, 1, w.len - 1, y + .9, y + 2.4, 'glass', .05)
    for sg in (-1, 1):                                    # lifeboats in the recess of the promenade deck
        for k in range(13):
            u = -92 + k * 12.5; g = lambda a, c, u=u, sg=sg: f(u + a, sg * (b - .1 + c))
            R = lambda a, c0, c1: [g(-a, c0), g(-a + 1.4, c1), g(a - 1.4, c1), g(a, c0), g(a - 1.4, c0 - .3), g(-a + 1.4, c0 - .3)]
            s.frustum(R(4.4, .4, .9), 15.5, R(5.1, .5, 1.9), 16.7, 'white'); s.frustum(R(5.1, .5, 1.9), 16.7, R(4.6, .4, 1.5), 18.0, 'orange', lid=True)
    # bridge with wings
    y = 15 + 5 * dh; s.box(f, 74, 80, y, y + dh, -b - 3.4, b + 3.4, 'white', bottom=True)
    for w in sides(f, 74, 80, -b - 3.4, b + 3.4): s.panel(w, .3, w.len - .3, y + 1.0, y + 2.4, 'dark', .05)
    # top decks
    T = 15 + N * dh; P, poly = deckplan(N - 1)
    s.prism(offset(poly, -1), T, T + .06, 'deck')
    for w in walls(offset(poly, -.3)): s.panel(w, 0, w.len, T, T + 1.5, 'glass', 0, 'fine'); s.panel(Wall(w.q, w.p), 0, w.len, T, T + 1.5, 'glass', 0, 'fine'); s.bar(w, 0, w.len, T + 1.45, T + 1.6, -.1, .1, 'white')
    s.box(f, 18, 62, T, T + 3.2, -11, 11, 'white'); s.prism(offset([f(18, -11), f(62, -11), f(62, 11), f(18, 11)], 1.2), T + 3.2, T + 3.6, 'white', bottom=True)
    for w in sides(f, 18, 62, -11, 11): s.panel(w, .8, w.len - .8, T + .8, T + 2.7, 'glass', .05)
    for u, v, a, c in ((2, 0, 9, 5), (-20, 0, 7, 4.5)):
        s.box(f, u - a, u + a, T, T + .6, v - c, v + c, 'offwhite', top='pool')
        for x in (-1, 1): s.turned(f(u + x * (a + 2.2), 6), [(1.6, T), (1.6, T + .8)], 'white', 12, layer='fine')
    for k in range(16):
        for sg in (-1, 1): s.box(f, -30 + k * 2.6, -29 + k * 2.6, T + .1, T + .5, sg * 11 - 1, sg * 11 + 1, 'offwhite' if k % 2 else accent, 'fine')
    s.box(f, -112, -88, T - 5.0, T + .3, -9, 9, 'white', top='court')
    y = T + 3.6                                            # mast with radars and domes
    s.frustum([f(48, -4), f(58, -4), f(58, 4), f(48, 4)], y, [f(48, -1.4), f(51, -1.4), f(51, 1.4), f(48, 1.4)], y + 8, 'white', lid=True)
    s.box(f, 47, 54, y + 5, y + 5.4, -4.5, 4.5, 'white', bottom=True); p = f(49.5, 0); s.rod((p[0], y + 8, p[1]), (p[0], y + 14, p[1]), .2, 'white', 6, 'solid')
    s.box(f, 48.9, 50.1, y + 9.4, y + 9.8, -3, 3, 'offwhite', bottom=True)
    for u, v, r in ((40, 7, 2.0), (40, -7, 2.0), (28, 7, 1.5), (-44, 8.5, 1.8)):
        yy = y if u > 0 else T; s.turned(f(u, v), [(r * .6, yy), (r, yy + r * .7), (r * .95, yy + r * 1.3), (r * .6, yy + r * 1.8), (.1, yy + r * 2)], 'white', 14)
    # funnel
    s.box(f, -78, -46, T, T + 4, -8, 8, 'white')
    for w in sides(f, -78, -46, -8, 8): s.panel(w, 1, w.len - 1, T + 1.2, T + 3, 'glass', .05)
    q = lambda u0, u1, v: [f(u0, -v), f(u1 - 3, -v), f(u1, 0), f(u1 - 3, v), f(u0, v)]
    if funnel == 'raked':
        A, B1, C = (q(-74, -50, 6), T + 4), (q(-77, -56, 5), T + 13), (q(-79, -60, 4.4), T + 17)
        s.frustum(A[0], A[1], B1[0], B1[1], accent); s.frustum(B1[0], B1[1], C[0], C[1], 'white', lid=True)
        for k in range(4): s.box(f, -80 + k * 4.6, -78.4 + k * 4.6, T + 17, T + 19.5, -2.6, 2.6, 'metal')
        for sg in (-1, 1): s.frustum([f(-76, sg * 5), f(-60, sg * 5), f(-64, sg * 9), f(-80, sg * 9)], T + 11, [f(-77, sg * 5), f(-61, sg * 5), f(-65, sg * 9), f(-81, sg * 9)], T + 11.8, 'white', lid=True)
    else:
        for sg in (-1, 1):
            r = lambda u0, u1, g: [f(u0, sg * (1.2 - g)), f(u1, sg * (1.2 - g)), f(u1, sg * (6 + g)), f(u0, sg * (6 + g))]
            s.frustum(r(-74, -54, 0), T + 4, r(-77, -62, -.6), T + 14, accent); s.frustum(r(-77, -62, -.6), T + 14, r(-78, -64, -.8), T + 16.5, 'navy', lid=True)
            for k in range(3): p = f(-74 + k * 4, sg * 3.6); s.rod((p[0], T + 16.4, p[1]), (p[0], T + 18.5, p[1]), .6, 'metal', 8, 'solid')
    # a water slide winding down beside the funnel
    last = None
    for k in range(37):
        a = k / 36 * 4 * math.pi; p = f(-34 + 4.4 * math.cos(a), 4.4 * math.sin(a)); p = (p[0], T + 9.5 - k * .24, p[1])
        if last: s.rod(last, p, .55, 'sun' if art else 'coral', 6, 'solid')
        last = p
    p = f(-34, 0); s.rod((p[0], T, p[1]), (p[0], T + 10.5, p[1]), .5, 'white', 8, 'solid')
    p = f(H - 22, 0); s.rod((p[0], 15, p[1]), (p[0], 23, p[1]), .18, 'white', 6, 'solid')
    s.turned(f(H - 38, 0), [(6.2, 15.02), (6.2, 15.1)], 'court', 24)                                         # helipad on the bow
    s.flush()
for n, c in (('teal', 0x2f97a3), ('coral', 0xe8806a), ('sun', 0xf0c04a)): kit.mat(n + 'g', c, kind='glass')
ship('shipA', 300, 37, ('navy', 'white', 'white'), 'navy', 'raked', False)
ship('shipB', 290, 35, ('white', 'white', 'white'), 'teal', 'twin', True)

# ============================================================================================ the Keep (National Museum of Bermuda)
O = (-14530, 3910); s = Site('keep')
R = [(-14492.5, 4064, 9.5), (-14461, 4045, 9.5), (-14456, 4010, 9.5), (-14433, 4001, 10), (-14423.5, 3978, 10), (-14430, 3961, 10), (-14423, 3936, 11), (-14414, 3928, 11.5), (-14414, 3902, 12),
     (-14427, 3890, 12), (-14430, 3859, 13), (-14421, 3846, 13), (-14432, 3811, 14), (-14443, 3794, 14), (-14453, 3770, 14), (-14467, 3756.6, 14), (-14528, 3760, 14.5), (-14545, 3754, 14.5),
     (-14557, 3774, 14.5), (-14596, 3823, 14), (-14616, 3823, 14), (-14640, 3837, 13.5), (-14652, 3858, 13), (-14664, 3880, 13), (-14641, 3894, 13), (-14608, 3928, 13), (-14587, 3925, 13),
     (-14551, 3978, 12.5), (-14559, 3992, 12), (-14542, 4031, 12), (-14520, 4047, 11)]
P = [ground(x, z, O) for x, z, _ in R]; T = [t for *_, t in R]
if area(P) > 0: P, T = P[::-1], T[::-1]
G = {g: offset(P, -g) for g in (.6, 1.8, 6.5)}; n = len(P)
for i in range(n):
    j = (i + 1) % n; a, b = P[i], P[j]; w = Wall(a, b); far = lambda k: (a[0] + w.n[0] * k, 5, a[1] + w.n[1] * k)
    q = lambda A, Y, Bq, Z: [(A[i][0], T[i] + Y, A[i][1]), (A[j][0], T[j] + Y, A[j][1]), (Bq[j][0], T[j] + Z, Bq[j][1]), (Bq[i][0], T[i] + Z, Bq[i][1])]
    base = [(a[0], -5, a[1]), (b[0], -5, b[1]), (G[.6][j][0], T[j] - 1.4, G[.6][j][1]), (G[.6][i][0], T[i] - 1.4, G[.6][i][1])]
    s.face('solid', 'stone', base, far(500))                                                              # battered scarp
    s.face('solid', 'stonedk', q(P, -1.4, P, -1.0), far(500)); s.face('solid', 'stonedk', q(P, -1.4, G[.6], -1.4), (a[0], -900, a[1])); s.face('solid', 'stonedk', q(P, -1.0, G[.6], -1.0), (a[0], 900, a[1]))
    s.face('solid', 'stone', q(G[.6], -1.0, G[.6], 0), far(500)); s.face('solid', 'stonedk', q(G[.6], 0, G[1.8], 0), (a[0], 900, a[1]))
    s.face('solid', 'stone', q(G[1.8], 0, G[1.8], -1.2), far(-500)); s.face('solid', 'grass', q(G[1.8], -1.2, G[6.5], -1.2), (a[0], 900, a[1]))
    inn = q(G[6.5], -1.2, G[6.5], -1.2); inn[2] = (inn[2][0], 1, inn[2][2]); inn[3] = (inn[3][0], 1, inn[3][2]); s.face('solid', 'stone', inn, far(-500))
    for k in range(int(w.len / 6)):                                                                        # stone courses
        c = 3 + k * 6; t = T[i] + (T[j] - T[i]) * c / w.len; s.bar(w, c, c + .9, t - 4.4, t - 4.0, -.55, -.3, 'stonedk', 'fine')
F = [ground(x, z, O) for x, z in ((-14534, 3768), (-14545, 3764), (-14561, 3782), (-14598, 3830), (-14616, 3830), (-14637, 3843), (-14645, 3860), (-14655, 3879), (-14640, 3885), (-14612, 3915), (-14590, 3900), (-14570, 3850), (-14535, 3810))]
s.prism(F, 1, 6.6, 'grass')                               # the shoreline runs inside the north-west wall: fill behind it
def gun(x, z, y, a):
    x, z = ground(x, z, O); e = (math.cos(math.radians(a)), math.sin(math.radians(a)))
    s.turned((x, z), [(2.6, y - .4), (2.6, y + .1)], 'concrete', 18); s.box(frame(a, x, z), -1.6, .9, y, y + .9, -.6, .6, 'metal')
    s.rod((x - e[0] * 1.8, y + 1.2, z - e[1] * 1.8), (x + e[0] * .6, y + 1.25, z + e[1] * .6), .5, 'metal', 10, 'solid'); s.rod((x + e[0] * .5, y + 1.25, z + e[1] * .5), (x + e[0] * 3.6, y + 1.4, z + e[1] * 3.6), .28, 'metal', 10, 'solid')
for a in ((-14475, 3775, 15.0, -60), (-14522, 3772, 15.6, -90), (-14450, 3818, 13.2, -30), (-14441, 3850, 12, 0), (-14436, 3978, 9.2, 20)): gun(*a)
def store(cx, cz, a, hu, hv, y, h, bays, floors=2, mat='stone'):
    """a naval storehouse: big blind arches, cornice, low white roof."""
    f = frame(a, *ground(cx, cz, O)); s.box(f, -hu, hu, y - 3, y + h, -hv, hv, mat)
    s.prism(offset([f(-hu, -hv), f(hu, -hv), f(hu, hv), f(-hu, hv)], .5), y + h - .9, y + h, 'pale', bottom=True)
    s.hip(f, -hu, hu, -hv, hv, y + h + .35, 1.5, 'white', steps=1, over=.1)
    for i, w in enumerate(sides(f, -hu, hu, -hv, hv)):
        nb = bays if w.len > 1.9 * min(hu, hv) + .1 and (i % 2 == 0) == (hu > hv) else max(2, round(w.len / 5.5))
        s.arcade(w, .4, w.len - .4, nb, y - .2, y + h * .55, y + h - .9, .35, 'pale', pier=.55, depth=.35)
        for k in range(nb):
            c = .4 + (w.len - .8) * (k + .5) / nb
            for fl in range(floors): s.window(w, c, y + .9 + fl * h * .42, 1.2, 1.5, frame='white', glass='dark')
store(-14526.4, 3959.6, 28.7, 18.5, 6.5, 4.5, 8.0, 7)
store(-14496.6, 3975.3, 28.7, 11.4, 6.8, 4.5, 8.5, 4)
store(-14471.5, 3950, 28.7, 5.0, 21.5, 5.0, 6.5, 8, 1)
store(-14526.3, 3988.7, 31.4, 6.6, 10.8, 4.8, 7.5, 4)
g = Wall(ground(-14587, 3925, O), ground(-14551, 3978, O)); g = face_wall(g, ground(-14500, 3950, O))                 # the gate, with its white pediment
c = g.len / 2; s.bar(g, c - 4.5, c + 4.5, 4, 13.6, -1.5, .8, 'pale'); s.window(g, c, 7.4, 3.2, 2.4, arch=True, frame='white', glass='dark', sill=False, out=.84)
s.face('solid', 'pale', [g(c - 5.2, 13.6, .9), g(c + 5.2, 13.6, .9), g(c, 16, .9)], g(c, 14, 50)); s.face('solid', 'pale', [g(c - 5.2, 13.6, -1.5), g(c + 5.2, 13.6, -1.5), g(c, 16, -1.5)], g(c, 14, -50))
for a in (-5.2, 5.2): s.face('solid', 'white', [g(c + a, 13.6, .9), g(c, 16, .9), g(c, 16, -1.5), g(c + a, 13.6, -1.5)], g(c + a * 5, 60, 0))
p = ground(-14462, 3835, O); s.rod((p[0], 14, p[1]), (p[0], 32, p[1]), .14, 'white', 6, 'solid'); s.box(frame(20, *p), .1, 3.6, 29.6, 31.6, -.04, .04, 'boot', bottom=True)
s.flush()

# ============================================================================================ the Commissioner's House
s = Site('house'); f = frame(28.7)
U0, U1, V0, V1 = -4, 28.6, -9, 21; IN = 3.4                      # verandah line, and how far the walls stand back
s.box(f, U0, U1, -3, 3.4, V0, V1, 'stone', top='paving')
s.box(f, U0 + IN, U1 - IN, 3.4, 12.6, V0 + IN, V1 - IN, 'pale')
for w in sides(f, U0 + IN, U1 - IN, V0 + IN, V1 - IN):
    for fl in range(2):
        for k in range(6):
            a = (k + .5) * w.len / 6
            if fl == 0 and w is not None and k == 3 and w.n[1] > .5: continue
            s.window(w, a, 4.0 + fl * 4.6, 1.3, 2.5, frame='white', glass='dark', shutter='metal', sill=False)
front = sides(f, U0, U1, V0, V1)[0]; fi = sides(f, U0 + IN, U1 - IN, V0 + IN, V1 - IN)[0]
s.window(fi, 3.5 * fi.len / 6, 3.5, 1.9, 2.3, arch=True, frame='white', glass='dark', sill=False)
s.prism([f(U0, V0), f(U1, V0), f(U1, V1), f(U0, V1)], 7.8, 8.15, 'maroon', top='pale', bottom=True)                    # upper gallery floor
def rail(w, y):
    s.bar(w, 0, w.len, y + 1.05, y + 1.17, -.1, 0, 'maroon'); s.bar(w, 0, w.len, y + .12, y + .2, -.1, 0, 'maroon', 'fine')
    m = int(w.len / .7)
    for k in range(m): a = (k + .5) * w.len / m; s.rod(w(a - .3, y + .2, -.05), w(a + .3, y + 1.05, -.05), .025, 'maroon', 3); s.rod(w(a + .3, y + .2, -.05), w(a - .3, y + 1.05, -.05), .025, 'maroon', 3)
for w in sides(f, U0, U1, V0, V1):
    m = 11
    for k in range(m + 1):
        a = .15 + (w.len - .3) * k / m; p = w(a, 0, -.15)
        s.rod((p[0], 3.4, p[2]), (p[0], 12.5, p[2]), .13, 'maroon', 6, 'solid')
        for y in (7.4, 12.2): s.bar(w, max(0, a - .28), min(w.len, a + .28), y, y + .35, -.4, .05, 'maroon', 'fine')
    rail(w, 3.4); rail(w, 8.15); s.bar(w, 0, w.len, 12.45, 12.95, -.35, .05, 'maroon')
    for k in range(5): s.window(w, (k + .5) * w.len / 5, 1.1, .9, .5, frame='pale', glass='dark', sill=False)
s.hip(f, U0, U1, V0, V1, 13.3, 3.0, 'white', steps=1, over=.5, fascia=.35)
for u in (6, 18): s.box(f, u, u + 1.6, 14, 18.4, 5.5, 7, 'pale')
for sg in (-1, 1):                                                                                                  # twin curved stairs
    for k in range(10):
        a = front.len / 2 + sg * (1.2 + k * .75); s.bar(front, a - .4, a + .4, -2, 3.4 - k * .34, 0, 2.6 + .12 * k, 'stone')
        s.rod(front(a, 3.4 - k * .34, 2.6 + .12 * k), front(a, 4.4 - k * .34, 2.6 + .12 * k), .04, 'maroon', 4)
s.bar(front, front.len / 2 - 1.3, front.len / 2 + 1.3, -2, 3.4, 0, 2.6, 'stone')
for u0, u1, v0, v1, h in ((-24.6, -15, -23, 16.4, 5.4), (-15, 4.8, -23.2, -11, 5.4)):                              # barrack ranges behind
    s.box(f, u0, u1, -4, h, v0, v1, 'stone'); s.prism(offset([f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)], .5), h, h + .5, 'white', bottom=True)
    for w in sides(f, u0, u1, v0, v1): s.windows(w, 1.2, 1, 3, 4, 1.2, 2, margin=1.6, frame='white', glass='dark')
s.flush()

# ============================================================================================ the Clocktower
s = Site('clocktower'); f = frame(-63.4)
s.box(f, -46.2, 46.3, -5, 10.2, -8.3, 8.3, 'stone')
s.prism(offset([f(-46.2, -8.3), f(46.3, -8.3), f(46.3, 8.3), f(-46.2, 8.3)], .4), 9.5, 10.2, 'pale', bottom=True)
s.hip(f, -46.2, 46.3, -8.3, 8.3, 10.5, 4.2, 'offwhite', steps=1, over=.3)
for w in sides(f, -46.2, 46.3, -8.3, 8.3):
    n = 2 * max(1, round(w.len / 11)) + 1
    for k in range(n):
        a = (k + .5) * w.len / n; big = k % 2 == 0
        s.window(w, a, .3 if big else 1.2, 2.6 if big else 1.4, 3.4 if big else 2.2, frame='white', glass='dark'); s.window(w, a, 5.6, 2.4 if big else 1.4, 2.7, frame='white', glass='dark')
for u in (-26, 26):
    c = (u, 5.4); h = 2.9; sq = lambda r: [f(c[0] - r, c[1] - r), f(c[0] + r, c[1] - r), f(c[0] + r, c[1] + r), f(c[0] - r, c[1] + r)]
    s.prism(sq(h), -3, 21, 'stone')
    for y in (10.4, 14.4, 20.4): s.prism(sq(h + .45), y, y + .6, 'pale', bottom=True)
    for w in walls(sq(h)):
        for r, m, o in ((1.55, 'gold', .05), (1.38, 'dial', .1)): s.add('glass', m, [w(w.len / 2 + r * math.cos(k * math.pi / 12), 17.6 + r * math.sin(k * math.pi / 12), o) for k in range(24)], [tuple(range(24))])
        for a, l in ((60, 1.1), (-30, .75)): e = math.radians(a); s.rod(w(w.len / 2, 17.6, .16), w(w.len / 2 + l * math.cos(e), 17.6 + l * math.sin(e), .16), .06, 'pale', 4)
        for k in range(12): e = k * math.pi / 6; s.rod(w(w.len / 2 + 1.12 * math.cos(e), 17.6 + 1.12 * math.sin(e), .14), w(w.len / 2 + 1.3 * math.cos(e), 17.6 + 1.3 * math.sin(e), .14), .045, 'pale', 3)
    s.prism(sq(h - .9), 21, 26.2, 'stonedk')                                                                       # belfry with open arches
    for w in walls(sq(h - .35)): s.arcade(w, 0, w.len, 1, 21, 23.8, 26.2, .5, 'stone', pier=1.35)
    for w in walls(sq(h - .9)): s.panel(w, 1.0, w.len - 1.0, 21.3, 25, 'dark', .03)
    s.prism(sq(h + .1), 26.2, 26.9, 'pale', bottom=True)
    s.turned(f(*c), [(2.6, 26.9), (2.5, 27.8), (1.7, 29.4), (.8, 30.6), (.5, 31.8), (.12, 33.2)], 'pale', 12)
    p = f(*c); s.rod((p[0], 33, p[1]), (p[0], 35.6, p[1]), .07, 'metal', 5, 'solid'); s.box(frame(20, *p), -.8, .8, 34.4, 34.5, -.05, .05, 'metal', bottom=True)
s.flush()

# ============================================================================================ the Casemates
O = (-14980, 4400); s = Site('casemates')
def bar(P, h, floors, mat='stone', bays=5.0, crest=True):
    P = [ground(x, z, O) for x, z in P]; s.prism(P, -8, h, mat, top='offwhite')
    if crest:
        s.prism(offset(P, .45), h - .7, h - .1, 'stonedk', bottom=True)
        for w in walls(P): s.bar(w, 0, w.len, h, h + 1.1, -.7, 0, mat)
    for w in walls(P):
        if w.len > 6: s.windows(w, 1.2, floors, 4.1, bays, 1.3, 1.9, margin=2.2, arch=True, frame='pale', glass='dark')
bar([(-15015.8, 4382.7), (-15031.3, 4456.4), (-15015.4, 4459.7), (-14999.6, 4386)], 13.4, 3)                    # the long barrack block
bar([(-14999.6, 4386), (-14986.5, 4388.9), (-14927, 4401), (-14933, 4411.3), (-15004.1, 4406.0)][:1] + [(-14929, 4400.5), (-14932.5, 4411.3), (-15002.4, 4404.5)], 9.0, 2)
for P in ([(-15085.9, 4392), (-15093.1, 4421.8), (-15080, 4424), (-15070, 4405), (-15078, 4393)], [(-15065.4, 4378.8), (-15034.9, 4386), (-15048, 4404), (-15060, 4399)],
          [(-15079.3, 4433), (-15077.7, 4442.5), (-15047.7, 4449.4), (-15044.3, 4441.3), (-15060, 4424)], [(-14982, 4354), (-14975, 4341.7), (-14958.3, 4355.8), (-14966, 4364), (-14980, 4364)],
          [(-14949.3, 4342), (-14926.8, 4347.3), (-14922, 4356), (-14932, 4376), (-14950, 4358)]):
    bar(P, 6.4, 1, 'pale', 4.0, False)
for x, z in ((-15013.5, 4384.5), (-15029.2, 4454.8), (-15001, 4387.6), (-15016.6, 4457.8)):
    s.turned(ground(x, z, O), [(2.4, -4), (2.4, 15), (2.8, 15.3), (2.8, 16.4)], 'stonedk', 12)
s.flush()

here = os.path.dirname(os.path.abspath(__file__))
kit.export(os.path.join(here, '..', '..', 'js', 'models', 'dockyard.js'), os.path.join(here, 'dockyard.blend'), 'tools/blender/dockyard.py')
