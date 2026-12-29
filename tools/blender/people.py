"""The pilot's head, shared by the paraglider and the ultralight: open-face helmet with ear cups, sunglasses, a smile."""
from shapes import *

def pilot_head(H, k, at=(0, 0, 0)):
    """builds the head under node H. k: material names for skin, helmet, trim, web, black, lips. `at` moves it."""
    before = set(bpy.data.objects)
    hc = (0, 0.885, 0.045)
    tube((0, 0.68, 0.085), (0, 0.80, 0.07), 0.052, 0.05, n=14, name='neck', m=k['skin'], parent=H)
    ball('face', hc, (0.102, 0.128, 0.112), k['skin'], H, n=22)
    ball('nose', (0, 0.865, -0.072), (0.016, 0.02, 0.022), k['skin'], H, n=10, flags=FLAT)
    ball('shell', (0, 0.90, 0.055), (0.136, 0.135, 0.146), k['helmet'], H, n=28, y0=-0.12, tilt=0.30)
    ball('peak', (0, 0.925, -0.062), (0.112, 0.016, 0.070), k['trim'], H, n=18, tilt=-0.10)
    sheet('stripe', lambda a, x: (x, 0.90 + 0.1375 * math.sin(a), 0.055 - 0.1485 * math.cos(a)), 0.45, 2.75, -0.022, 0.022, k['trim'], H, nu=20, nv=1, flags=FLAT, out=lambda p: p - np.array((0, 0.90, 0.055)))
    def on_face(x, y, off):
        q = max(0.02, 1 - (x / 0.102) ** 2 - ((y - hc[1]) / 0.128) ** 2)
        return (x, y, hc[2] - 0.112 * math.sqrt(q) - off)
    for sx in (-1, 1):                                     # sunglasses
        sheet(f'lens{sx}', lambda a, r, sx=sx: on_face(sx * 0.040 + 0.033 * r * math.cos(a), 0.893 + 0.025 * r * math.sin(a), 0.010), 0, 2 * math.pi, 0.01, 1, k['black'], H, nu=20, nv=2, flags=FLAT, out=(0, 0, -1))
        revolve([(-0.030, 0.02), (-0.028, 0.05), (0.0, 0.058), (0.024, 0.052), (0.026, 0.02)], (sx * 0.128, 0.875, 0.055), axis='x', name=f'ear{sx}', m=k['web'], parent=H, n=20)
        pipe(f'chinstrap{sx}', [(sx * 0.112, 0.84, 0.03), (sx * 0.075, 0.785, -0.01), (0, 0.757, -0.022)], 0.007, k['web'], H, n=5, sub=4, flags=FLAT)
    sheet('bridge', lambda x, v: on_face(x, 0.899 + v, 0.011), -0.012, 0.012, -0.005, 0.005, k['black'], H, nu=3, nv=1, flags=FLAT, out=(0, 0, -1))
    sheet('smile', lambda a, v: on_face(0.036 * math.sin(a), 0.836 - 0.018 * math.cos(a) + v, 0.004), -1.1, 1.1, -0.0035, 0.0035, k['lips'], H, nu=12, nv=1, flags=FLAT, out=(0, 0, -1))
    pipe('mic', [(-0.128, 0.85, 0.02), (-0.12, 0.825, -0.05), (-0.055, 0.815, -0.085)], 0.005, k['web'], H, n=5, sub=4, flags=FLAT)
    ball('micfoam', (-0.045, 0.815, -0.088), 0.013, k['black'], H, n=8, flags=FLAT)
    d = B(at)
    for o in set(bpy.data.objects) - before:
        for v in o.data.vertices:
            v.co.x += d[0]; v.co.y += d[1]; v.co.z += d[2]
