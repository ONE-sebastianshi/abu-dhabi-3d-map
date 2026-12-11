"""Generate AlMarkaz ADGM district from Modon masterplan zones + land/water mask.
Usage: python3 tools/almarkaz_site.py <repo>
All buildings are estimates placed on the masterplan's land; see README.
"""
import json, math, sys, random
repo = sys.argv[1]
random.seed(7)

# ---------- georeference (Modon top view, 1920x1080 frame, rotated ~180 deg) ----------
def img2ll(ix, iy):
    mx = 855.26 + (960 - ix) * 0.5859
    my = 618.42 + (540 - iy) * 0.5859
    tx = 21336 + mx / 256; ty = 14081 + my / 256
    lon = tx / 32768 * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * ty / 32768))))
    return lon, lat
O_LON, O_LAT = img2ll(960, 540)
S = 0.5859 * 2 * math.pi * 6378137 / (256 * 32768) * math.cos(math.radians(O_LAT))  # metres per image px
def img2m(ix, iy):  # local metres east/north of origin
    return -(ix - 960) * S, (iy - 540) * S
def r5(v): return round(v, 6)

# ---------- mask (240x135 cells of 8 image px) ----------
W, H, CELL = 240, 135, 8
txt = open(f'{repo}/tools/almarkaz_mask.txt').read().split('\n')
def dec(line):
    rows = line.split('=', 1)[1].split(';')
    m = [[0] * W for _ in range(H)]
    for y, r in enumerate(rows[:H]):
        for run in filter(None, r.split(',')):
            a, b = map(int, run.split('-'))
            for x in range(a, b + 1): m[y][x] = 1
    return m
LAND = dec(txt[0]); MANG = dec(txt[1])

ZONES = {  # left, top, width, height (Modon masterplan.json)
    'financial': (991, 315, 463, 599), 'northern': (65, 100, 1067, 815), 'beach': (562, 340, 444, 225),
    'southern': (1408, 305, 411, 606), 'canal_plaza': (1094, 717, 323, 197), 'village': (1043, 576, 375, 154),
    'seed': (991, 316, 463, 242),
}
def inz(z, ix, iy):
    l, t, w, h = ZONES[z]; return l <= ix <= l + w and t <= iy <= t + h
ORDER = ['seed', 'canal_plaza', 'village', 'beach', 'financial', 'southern', 'northern']
def zone_of(ix, iy):
    for z in ORDER:
        if inz(z, ix, iy): return z
    return None

SPINE = (717, 1776, 549, 581)     # x0,x1,y0,y1 elevated green corridor (est. inside green_spine box)
WALK = (1247, 1277, 283, 918)     # climate-controlled walkway (est. centre line of its box)
def in_box(b, ix, iy, m=0): return b[0] - m <= ix <= b[1] + m and b[2] - m <= iy <= b[3] + m

# Bespoke anchors in image px: (id, ix, iy, w_m, d_m)
BESPOKE = {
    'limad-tower-1': (1235, 518, 46, 46), 'limad-tower-2': (1298, 518, 44, 44),
    'almarkaz-equinox': (1360, 523, 40, 40), 'almarkaz-interlock': (1267, 407, 380, 120),
    'almarkaz-station': (1321, 641, 250, 90), 'almarkaz-d12': (1085, 470, 40, 34), 'almarkaz-d13': (1140, 470, 42, 34),
}
def reserved(ix, iy):
    for _, (bx, by, w, d) in BESPOKE.items():
        if abs(ix - bx) * S < w / 2 + 30 and abs(iy - by) * S < d / 2 + 30: return True
    return False

P = json.load(open(f'{repo}/data/projects.geojson'))
others = [f['geometry']['coordinates'] for f in P['features'] if f['geometry']['type'] == 'Point'
          and not any(k in f['properties']['id'] for k in ('almarkaz', 'limad'))]
def near_existing(lon, lat, m=90):
    for x, y in others:
        if math.hypot((x - lon) * 101200, (y - lat) * 110800) < m: return True
    return False

# ---------- site items (local metres around origin, one ENU frame) ----------
items = []
def add(shape, x, y, z0, sx, sy, sz, col, gloss=0, rot=0):
    items.append([shape, round(x, 1), round(y, 1), round(z0 + sz / 2, 2), round(sx, 1), round(sy, 1), round(sz, 2), col, gloss, rot])
def cell_box(cx, cy):
    return cx * CELL, cy * CELL
SITE = (60, 1600, 95, 925)  # west of ~1600 px is existing Reem in the satellite overlay
def in_site(ix, iy): return SITE[0] <= ix <= SITE[1] and SITE[2] <= iy <= SITE[3]

# ground and mangrove plates: the 20 m mask is blurred and resampled at 10 m so shorelines step less
FINE = 2
def field(m):
    out = [[0.0] * W for _ in range(H)]
    for y in range(H):
        for x in range(W):
            t = n = 0.0
            for j in (-1, 0, 1):
                for i in (-1, 0, 1):
                    yy, xx = y + j, x + i
                    if 0 <= yy < H and 0 <= xx < W:
                        wgt = 4 if (i == 0 and j == 0) else 2 if (i == 0 or j == 0) else 1
                        t += wgt * m[yy][xx]; n += wgt
            out[y][x] = t / n
    return out
FL = field([[LAND[y][x] for x in range(W)] for y in range(H)])
FM = field([[LAND[y][x] and MANG[y][x] for x in range(W)] for y in range(H)])
def samp(F, fx, fy):  # fx, fy in cell units (cell centres at k + 0.5)
    x, y = fx - 0.5, fy - 0.5
    x0, y0 = max(0, min(W - 2, int(math.floor(x)))), max(0, min(H - 2, int(math.floor(y))))
    tx, ty = min(1, max(0, x - x0)), min(1, max(0, y - y0))
    return (F[y0][x0] * (1 - tx) * (1 - ty) + F[y0][x0 + 1] * tx * (1 - ty) + F[y0 + 1][x0] * (1 - tx) * ty + F[y0 + 1][x0 + 1] * tx * ty)
FW, FH, FC = W * FINE, H * FINE, CELL / FINE
def fine_land(fx, fy): return samp(FL, (fx + 0.5) / FINE, (fy + 0.5) / FINE) >= 0.5
def fine_mang(fx, fy): return samp(FM, (fx + 0.5) / FINE, (fy + 0.5) / FINE) >= 0.5
for fy in range(FH):
    for kind in ('land', 'mang'):
        run = None
        for fx in range(FW + 1):
            ok = False
            if fx < FW:
                ix, iy = fx * FC + FC / 2, fy * FC + FC / 2
                if in_site(ix, iy):
                    l, mg = fine_land(fx, fy), fine_mang(fx, fy)
                    ok = (kind == 'land' and l and not mg) or (kind == 'mang' and mg)
            if ok and run is None: run = fx
            if not ok and run is not None:
                x0, y0 = img2m(run * FC, fy * FC); x1, y1 = img2m(fx * FC, fy * FC + FC)
                cxm, cym = (x0 + x1) / 2, (y0 + y1) / 2
                if kind == 'land': add('box', cxm, cym, -0.4, abs(x1 - x0), abs(y1 - y0) + 0.3, 0.5, 'ground')
                else: add('box', cxm, cym, -0.4, abs(x1 - x0), abs(y1 - y0) + 0.3, 0.5, 'mud', 0, 'mangrove')
                run = None
# street network on the block grid (asphalt strips over land)
BLK = 32
def strips(vertical):
    for g in range((SITE[0] if vertical else SITE[2]) // BLK * BLK, (SITE[1] if vertical else SITE[3]) + 1, BLK):
        major = (g // BLK) % 4 == 0
        run = None
        rng_ = range(int(SITE[2] / FC), int(SITE[3] / FC) + 2) if vertical else range(int(SITE[0] / FC), int(SITE[1] / FC) + 2)
        for k in rng_:
            ix, iy = (g, k * FC + FC / 2) if vertical else (k * FC + FC / 2, g)
            ok = in_site(ix, iy) and fine_land(int(ix // FC), int(iy // FC)) and not fine_mang(int(ix // FC), int(iy // FC)) \
                and not in_box(SPINE, ix, iy) and zone_of(ix, iy) is not None
            if ok and run is None: run = k
            if (not ok or k == rng_[-1]) and run is not None:
                if k - run >= 3:
                    a = img2m(g, run * FC) if vertical else img2m(run * FC, g)
                    b = img2m(g, k * FC) if vertical else img2m(k * FC, g)
                    wd = 22 if major else 14
                    add('box', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.1, wd if vertical else abs(b[0] - a[0]), abs(b[1] - a[1]) if vertical else wd, 0.12, 'asphalt')
                    if major:  # median with palms
                        L = abs(b[1] - a[1]) if vertical else abs(b[0] - a[0])
                        add('box', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.22, 3 if vertical else L, L if vertical else 3, 0.3, 'lawn')
                run = None
strips(True); strips(False)

# one sea plate under the whole site (smooth shoreline under the land plates)
x0, y0 = img2m(SITE[0] - 40, SITE[2] - 40); x1, y1 = img2m(SITE[1] + 40, SITE[3] + 40)
add('box', (x0 + x1) / 2, (y0 + y1) / 2, -1.6, abs(x1 - x0), abs(y1 - y0), 0.3, 'sea', 0.95)
# mangrove canopy (only drawn without photoreal tiles; marked by tag)
for cy in range(H):
    for cx in range(W):
        if MANG[cy][cx] and in_site(cx * CELL + 4, cy * CELL + 4):
            for k in range(2):
                x, y = img2m(cx * CELL + random.uniform(0, 8), cy * CELL + random.uniform(0, 8))
                r = random.uniform(4, 7)
                items.append(['ball', round(x, 1), round(y, 1), 2.2, round(r * 2, 1), round(r * 2, 1), round(r * 0.9, 1), random.choice(['mg1', 'mg2']), 0, 'mangrove'])

def landfrac(ix0, iy0, ix1, iy1):
    n = t = 0
    for cy in range(int(iy0 // CELL), int(iy1 // CELL) + 1):
        for cx in range(int(ix0 // CELL), int(ix1 // CELL) + 1):
            if 0 <= cx < W and 0 <= cy < H:
                t += 1; n += LAND[cy][cx] and not MANG[cy][cx]
    return n / max(t, 1)

def tree(x, y, kind='tree'):
    if kind == 'palm':
        h = random.uniform(6, 10)
        add('cyl', x, y, 0, 0.6, 0.6, h, 'trunk')
        add('ball', x, y, h - 0.5, 5.2, 5.2, 1.8, 'palm')
    else:
        h = random.uniform(2, 3.5); cr = random.uniform(2, 3.6)
        add('cyl', x, y, 0, 0.45, 0.45, h, 'trunk')
        add('ball', x, y, h + cr * 0.7 - cr * 0.85, cr * 2, cr * 2, cr * 1.7, random.choice(['leaf1', 'leaf2', 'leaf3']))

# Green spine: elevated park deck with trees and water
x0, y0 = img2m(SPINE[0], SPINE[2]); x1, y1 = img2m(SPINE[1], SPINE[3])
step = 24
ix = SPINE[0]
while ix < SPINE[1]:
    cxm, cym = img2m(ix + step / 2, (SPINE[2] + SPINE[3]) / 2)
    if landfrac(ix, SPINE[2], ix + step, SPINE[3]) > 0.5 and not in_box(WALK, ix + step / 2, SPINE[2] + 10):
        L = step * S; D = (SPINE[3] - SPINE[2]) * S
        add('box', cxm, cym, 0, L, D, 0.6, 'paving')
        add('box', cxm, cym, 0.6, L - 2, D * 0.55, 0.4, 'lawn')
        add('box', cxm, cym + D * 0.36, 0.6, L - 2, 4, 0.2, 'pool', 0.9)
        for k in range(5):
            tree(cxm + random.uniform(-L / 2, L / 2), cym + random.uniform(-D * 0.3, D * 0.25), 'palm' if random.random() < 0.3 else 'tree')
    ix += step
# Climate-controlled walkway: glass canopy on slim columns
iy = WALK[2]
while iy < WALK[3]:
    cxm, cym = img2m((WALK[0] + WALK[1]) / 2, iy + 10)
    if landfrac(WALK[0], iy, WALK[1], iy + 20) > 0.4 and not (370 < iy < 445) and not (590 < iy < 693):
        Wd = (WALK[1] - WALK[0]) * S; L = 20 * S
        add('box', cxm, cym, 0, Wd, L, 0.5, 'paving')
        add('box', cxm, cym, 9, Wd * 0.8, L, 0.5, 'canopy', 0.9)
        for sx in (-1, 1):
            add('box', cxm + sx * Wd * 0.38, cym, 0, 0.8, 0.8, 9, 'slab')
        add('box', cxm, cym, 0.5, Wd * 0.25, L - 4, 0.2, 'pool', 0.9)
        tree(cxm - Wd * 0.25, cym, 'palm'); tree(cxm + Wd * 0.25, cym, 'palm')
    iy += 20

# Canal plaza: water channels
for iy in range(735, 905, 34):
    for ix in range(1110, 1405, 40):
        if inz('canal_plaza', ix, iy) and landfrac(ix, iy, ix + 30, iy + 6) > 0.8 and not in_box(WALK, ix + 15, iy):
            cxm, cym = img2m(ix + 15, iy + 3)
            add('box', cxm, cym, 0, 30 * S, 5, 0.35, 'pool', 0.95)

# Marina: pontoons + yachts near pin (277,471)
yachts = 0
for iy in range(420, 530, 14):
    ixs = [ix for ix in range(215, 345, 6) if not LAND[iy // CELL][ix // CELL]]
    if len(ixs) < 6: continue
    a, b = img2m(ixs[0], iy); c, d = img2m(ixs[-1], iy)
    add('box', (a + c) / 2, b, -1.2, abs(c - a), 2.4, 1.6, 'wood')
    for ix in ixs[1:-1:2]:
        x, y = img2m(ix, iy)
        for side in (-1, 1):
            if random.random() < 0.7:
                L = random.uniform(12, 24)
                add('box', x, y + side * 5, -1.2, 4.2, L * 0.55, 2.0, 'hull', 0.4)
                add('box', x, y + side * 5, 0.8, 3.0, L * 0.3, 1.8, 'hull2', 0.6)
                yachts += 1

# Beach: sand + umbrellas on land cells next to water in beach zone / marina tip
for cy in range(H):
    for cx in range(W):
        ix, iy = cx * CELL + 4, cy * CELL + 4
        if not LAND[cy][cx] or MANG[cy][cx]: continue
        if not (inz('beach', ix, iy) or ix < 470) or not in_site(ix, iy): continue
        if any(not LAND[cy + j][cx + i] for j in (-1, 0, 1) for i in (-1, 0, 1) if 0 <= cy + j < H and 0 <= cx + i < W):
            x, y = img2m(ix, iy)
            add('box', x, y, 0, CELL * S + 1, CELL * S + 1, 0.55, 'beach')
            if random.random() < 0.5:
                add('cyl', x, y, 0.5, 0.15, 0.15, 2.4, 'slab'); add('cone', x, y, 2.6, 3.2, 3.2, 0.8, 'umbrella')
            elif random.random() < 0.5:
                tree(x, y, 'palm')

# ---------- buildings on a block grid ----------
feats = []
cnt = {}
def feat(ix, iy, typ, floors, h, yr, w, d, model=None, name=None):
    lon, lat = img2ll(ix, iy)
    n = cnt[typ] = cnt.get(typ, 0) + 1
    p = {'id': f'markaz-{typ}-{n}', 'parent': 'almarkaz-adgm', 'island': 'al-reem', 'type': typ, 'floors': floors,
         'heightM': h, 'completionYear': yr, 'footprint': {'widthM': round(w), 'depthM': round(d), 'rotationDeg': 0}}
    if model: p['model'] = model
    if name: p['name'] = name
    feats.append({'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [r5(lon), r5(lat)]}, 'properties': p})

HOTELS = [(1026, 392), (1414, 404), (1151, 684), (1222, 779), (1295, 779)]
SCHOOL = [(1694, 666), (560, 640), (820, 760), (1010, 820), (1480, 720)]; HEALTH = [(1122, 606)]
special = {}
for (x, y) in HOTELS: special[(x // BLK, y // BLK)] = 'hotel'
for (x, y) in SCHOOL: special[(x // BLK, y // BLK)] = 'school'
for (x, y) in HEALTH: special[(x // BLK, y // BLK)] = 'health'
homes = 0
for by in range(SITE[2] // BLK, SITE[3] // BLK + 1):
    for bx in range(SITE[0] // BLK, SITE[1] // BLK + 1):
        ix0, iy0 = bx * BLK, by * BLK; cx, cy = ix0 + BLK / 2, iy0 + BLK / 2
        z = zone_of(cx, cy)
        if not z or not in_site(cx, cy): continue
        if landfrac(ix0 + 4, iy0 + 4, ix0 + BLK - 4, iy0 + BLK - 4) < 0.85: continue
        if in_box(SPINE, cx, cy, 14) or in_box(WALK, cx, cy, 14) or reserved(cx, cy): continue
        lon, lat = img2ll(cx, cy)
        if near_existing(lon, lat): continue
        bm = BLK * S
        # block pad (lighter paving) so streets read as streets
        x, y = img2m(cx, cy)
        add('box', x, y, 0, bm - 16, bm - 16, 0.3, 'pad')
        sp = special.get((bx, by))
        rnd = random.random()
        if sp == 'hotel':
            fl = random.randint(18, 32); feat(cx, cy, 'hotel', fl, round(fl * 3.8), 2032, 44, 34, name='Hotel (est.)'); continue
        if sp == 'school':
            feat(cx, cy, 'cultural', 3, 14, 2032, 70, 50, model='school', name='School (est.)'); continue
        if sp == 'health':
            feat(cx, cy, 'mixed', 6, 26, 2031, 60, 44, name='Healthcare facility (est.)'); continue
        if rnd < 0.25 and z not in ('seed',):  # pocket park
            add('box', x, y, 0.3, bm - 22, bm - 22, 0.25, 'lawn')
            for k in range(9): tree(x + random.uniform(-bm / 2 + 14, bm / 2 - 14), y + random.uniform(-bm / 2 + 14, bm / 2 - 14), 'palm' if random.random() < 0.3 else 'tree')
            continue
        quad = ((-0.22, -0.22), (0.22, -0.22), (-0.22, 0.22), (0.22, 0.22))
        if z == 'seed':
            if rnd < 0.55:
                fl = random.randint(30, 45); t = 'residential' if rnd < 0.35 else 'office'
                feat(cx, cy, t, fl, round(fl * (3.5 if t == 'residential' else 4.2)), 2030, 38, 34)
            else:
                fl = random.randint(8, 12); feat(cx, cy, 'residential', fl, round(fl * 3.5), 2030, 58, 40)
        elif z == 'financial':
            fl = random.randint(12, 30); t = 'office' if rnd < 0.6 else 'mixed' if rnd < 0.75 else 'residential'
            feat(cx, cy, t, fl, round(fl * 4), 2031 + int(random.random() < 0.4), 42, 36)
        elif z == 'canal_plaza':
            fl = random.randint(2, 4); feat(cx, cy, 'mixed', fl, round(fl * 4.5), 2031, 56, 44)
        elif z == 'village':
            fl = random.randint(4, 6); feat(cx, cy, 'residential', fl, round(fl * 3.5), 2031, 58, 40)
        elif z == 'beach':
            fl = random.randint(4, 8); feat(cx, cy, 'residential', fl, round(fl * 3.6), 2032, 60, 38)
        elif z == 'southern':
            fl = random.randint(6, 14); feat(cx, cy, 'residential', fl, round(fl * 3.5), 2032 + int(random.random() * 3), 58, 40)
        elif z == 'northern':
            if cx < 700:   # marina tip and east shore: villas and townhouses
                for (ox, oy) in quad: feat(cx + ox * BLK, cy + oy * BLK, 'villa', 2 if cx < 470 else 3, 8 if cx < 470 else 11, 2034, 16, 20)
            else:
                fl = random.randint(4, 7)
                feat(cx, cy, 'residential', fl, round(fl * 3.5), 2033 + int(random.random() * 4), 58, 40)
# one low resort hotel at the marina (7th hotel incl. Equinox)
feat(300, 430, 'hotel', 6, 24, 2034, 70, 40, name='Marina hotel (est.)')

for f in feats:
    p = f['properties']
    if p['type'] == 'residential': homes += round(p['floors'] * p['footprint']['widthM'] * p['footprint']['depthM'] * 0.78 / 180)
    if p['type'] == 'villa': homes += 1

# ---------- write massing ----------
M = json.load(open(f'{repo}/data/massing.geojson'))
M['features'] = [f for f in M['features'] if f['properties']['parent'] != 'almarkaz-adgm'] + feats
json.dump(M, open(f'{repo}/data/massing.geojson', 'w'), separators=(',', ':'))

# ---------- site file ----------
json.dump({'origin': [r5(O_LON), r5(O_LAT)], 'parent': 'almarkaz-adgm', 'island': 'al-reem', 'fromYear': 2029,
           'note': 'Estimated site works for AlMarkaz ADGM, traced from the land/water layout of Modon\'s published masterplan (approximate georeference). Not an official design.',
           'items': items}, open(f'{repo}/data/sites/almarkaz.json', 'w'), separators=(',', ':'))

# ---------- named projects ----------
def setpt(fid, ix, iy):
    for f in P['features']:
        if f['properties']['id'] == fid:
            lon, lat = img2ll(ix, iy); f['geometry']['coordinates'] = [r5(lon), r5(lat)]; return f
for fid, (ix, iy, w, d) in BESPOKE.items():
    f = setpt(fid, ix, iy)
    if f: f['properties']['footprint'] = {'widthM': w, 'depthM': d, 'rotationDeg': 0}
# outline: site land hull approximated by zone union rectangle corners, clipped to land
pts = []
for cy in range(H):
    xs = [cx for cx in range(W) if LAND[cy][cx] and not MANG[cy][cx] and in_site(cx * CELL + 4, cy * CELL + 4)
          and zone_of(cx * CELL + 4, cy * CELL + 4)]
    if xs: pts += [img2ll(xs[0] * CELL, cy * CELL + 4), img2ll(xs[-1] * CELL + CELL, cy * CELL + 4)]
def hull(pts):
    pts = sorted(set((round(a, 5), round(b, 5)) for a, b in pts))
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]
h = [list(p) for p in hull(pts)]
for f in P['features']:
    if f['properties']['id'] == 'almarkaz-adgm':
        f['geometry']['coordinates'] = [h + [h[0]]]
json.dump(P, open(f'{repo}/data/projects.geojson', 'w'), ensure_ascii=False, indent=1)
from collections import Counter
print('origin', O_LON, O_LAT, 'S', S, 'items', len(items), 'buildings', len(feats), Counter(f['properties']['type'] for f in feats), 'yachts', yachts, 'homes~', homes)
