"""Engines and propellers shared by the two seaplanes."""
import math
from kit import *

def engine(i, x, y, zf, r, back_len, parent, prop_r, mats):
    cowl, ring, dark, metal, blade, tip = (mats[k] for k in ('cowl', 'ring', 'dark', 'metal', 'blade', 'tip'))
    c = (x, y, zf)
    L = r * 1.15
    # NACA cowling: open at the front, rolled lip, cooling-flap ring at the back
    revolve([(0.34 * L, r * 0.72), (0.10 * L, r * 0.70), (0.015 * L, r * 0.76), (0, r * 0.84), (0.03 * L, r * 0.92),
             (0.14 * L, r * 0.985), (0.4 * L, r), (0.78 * L, r * 0.975), (L, r * 0.93), (L, r * 0.86), (0.86 * L, r * 0.84)],
            c, name=f'cowl{i}', m=[cowl, ring], fmat=[1, 1, 1, 1, 1, 0, 0, 0, 0, 0], parent=parent, n=36)
    # the nine-cylinder radial seen through the opening
    revolve([(0.30 * L, 0.001), (0.30 * L, r * 0.73)], c, name=f'firewall{i}', m=dark, parent=parent, n=36, flags=('noOutline',))
    for k in range(9):
        a = 2 * math.pi * k / 9
        d = (math.sin(a), math.cos(a), 0)
        p = lambda rr, dz: (x + d[0] * rr, y + d[1] * rr, zf + dz)
        tube(p(r * 0.2, 0.2 * L), p(r * 0.68, 0.2 * L), r * 0.085, r * 0.11, n=8, name=f'cyl{i}_{k}', m=metal, parent=parent, flags=('noOutline',))
    revolve([(0.02 * L, 0.001), (0.05 * L, r * 0.17), (0.16 * L, r * 0.24), (0.3 * L, r * 0.24)], c, name=f'case{i}', m=dark, parent=parent, n=16, flags=('noOutline',))
    # nacelle behind the cowling, fairing away into the wing
    revolve([(0.84 * L, r * 0.86), (L + 0.2 * back_len, r * 0.88), (L + 0.55 * back_len, r * 0.66), (L + 0.85 * back_len, r * 0.34), (L + back_len, 0.02)],
            c, name=f'nacelle{i}', m=cowl, parent=parent, n=28)
    tube((x + r * 0.5, y - r * 0.72, zf + L * 0.9), (x + r * 0.55, y - r * 0.82, zf + L + back_len * 0.35), r * 0.065, r * 0.065, name=f'exhaust{i}', m=dark, parent=parent)
    # propeller: its own pivot so the game can spin it
    hub = node(f'prop{i}', (x, y, zf - 0.1), parent)
    revolve([(-0.32, 0.001), (-0.29, r * 0.09), (-0.18, r * 0.15), (0.0, r * 0.17), (0.2, r * 0.13)], (x, y, zf - 0.1), name=f'spinner{i}', m=metal, parent=hub, n=18, sharp=60)
    for b in range(3):
        ang = 2 * math.pi * b / 3
        rings, stations_ = [], [0.10, 0.2, 0.34, 0.5, 0.66, 0.8, 0.86, 0.93, 0.975, 1.0]
        chord = [0.055, 0.07, 0.125, 0.16, 0.165, 0.148, 0.135, 0.11, 0.075, 0.02]
        for s, ch in zip(stations_, chord):
            rr, cw = s * prop_r, ch * prop_r
            tw = math.radians(62 - 40 * s)                  # blade twist
            th = max(0.012, 0.05 * prop_r * (1 - s) * 0.8 + 0.008)
            pts = []
            for u, h in [(-0.5, 0), (-0.25, 1), (0.15, 0.85), (0.5, 0), (0.15, -0.4), (-0.25, -0.5)]:
                a, t = u * cw, h * th * 0.6
                lx = a * math.cos(tw) - t * math.sin(tw); lz = a * math.sin(tw) + t * math.cos(tw)
                pts.append((lx, rr, lz))
            rings.append([(x + px * math.cos(ang) - py * math.sin(ang), y + px * math.sin(ang) + py * math.cos(ang), zf - 0.1 + pz) for px, py, pz in pts])
        V, F, FM = loft(rings, band_mat=lambda i_, j_: 1 if i_ >= 6 else 0)
        mesh(f'blade{i}_{b}', V, F, [blade, tip], hub, FM, sharp=50)
