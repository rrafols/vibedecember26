# Turns the OpenStreetMap extract of Clarence Park, St Albans (clarence-osm.json, © OpenStreetMap contributors, ODbL)
# into spikes/15/clarence.js: metres round the bandstand, x east, z south, everything pushed out by PUSH so the lamp
# ring of the spike fits between the bandstand and the real surroundings.
#   python3 spikes/15/osm/gen.py
import json, math, random, os

HERE = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(HERE, 'clarence-osm.json')))
EL = d['elements']
band = next(e for e in EL if e.get('tags', {}).get('leisure') == 'bandstand')
LAT0 = sum(g['lat'] for g in band['geometry'][:-1]) / (len(band['geometry']) - 1)
LON0 = sum(g['lon'] for g in band['geometry'][:-1]) / (len(band['geometry']) - 1)
PUSH, RMAX = 8.0, 300.0
KX = 111320 * math.cos(math.radians(LAT0))

def raw(g): return ((g['lon'] - LON0) * KX, -(g['lat'] - LAT0) * 110540)
def push(p):
    x, z = p; r = math.hypot(x, z)
    if r < 1e-6: return (0.0, 0.0)
    k = (r + PUSH) / r; return (x * k, z * k)
def P(g): return push(raw(g))
def R(v): return round(v, 1)
def flat(pts): return [R(c) for p in pts for c in p]
def near(pts, r=RMAX): return any(math.hypot(*p) < r for p in pts)

def obb(pts):
    best = None
    for i in range(len(pts) - 1):
        a = math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]); c, s = math.cos(a), math.sin(a)
        us = [p[0] * c + p[1] * s for p in pts]; vs = [-p[0] * s + p[1] * c for p in pts]
        A = (max(us) - min(us)) * (max(vs) - min(vs))
        if best is None or A < best[0]:
            cu, cv = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            best = (A, cu * c - cv * s, cu * s + cv * c, max(us) - min(us), max(vs) - min(vs), a)
    return best[1:]

def inside(p, poly):
    x, z = p; n = len(poly); c = False
    for i in range(n):
        x1, z1 = poly[i]; x2, z2 = poly[(i + 1) % n]
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1 + 1e-12) + x1: c = not c
    return c

def segd(p, a, b):
    ax, az = a; bx, bz = b; px, pz = p; dx, dz = bx - ax, bz - az; L = dx * dx + dz * dz
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / L))
    return math.hypot(px - ax - t * dx, pz - az - t * dz)

def lined(p, pts): return min(segd(p, pts[i], pts[i + 1]) for i in range(len(pts) - 1))

# ---- buildings: an oriented box each, with a kind that picks height and roof
HT = {'detached': (2, 1), 'semidetached_house': (2, 1), 'house': (2, 1), 'terrace': (2, 1), 'apartments': (3, 1), 'retail': (2, 0), 'office': (3, 0),
      'school': (2, 1), 'church': (3, 2), 'kindergarten': (2, 1), 'pavilion': (1, 3), 'toilets': (1, 1), 'shed': (1, 0), 'garage': (1, 0), 'garages': (1, 0),
      'stadium': (2, 4), 'train_station': (2, 0), 'yes': (2, 1)}
BLD = []
for e in EL:
    t = e.get('tags', {}); b = t.get('building')
    if e['type'] != 'way' or not b or b in ('roof', 'parking') or t.get('leisure') == 'bandstand': continue
    pts = [P(g) for g in e['geometry']]
    if not near(pts, 320): continue
    lv, roof = HT.get(b, (2, 1))
    lv = int(float(t.get('building:levels', lv)))
    cx, cz, w, dd, a = obb(pts)
    if w * dd < 6: continue
    kind = {'pavilion': 1, 'toilets': 2, 'stadium': 3, 'church': 4}.get(b, 0)
    BLD.append([R(cx), R(cz), R(w), R(dd), round(a, 3), lv, roof, kind])

# ---- ways
ROADS, PATHS, FENCES, RAILS = [], [], [], []
RW = {'primary': 8.5, 'secondary': 7.5, 'tertiary': 7, 'unclassified': 6.5, 'residential': 6, 'service': 3.6, 'pedestrian': 4}
PW = {'footway': 2.2, 'path': 2.0, 'cycleway': 2.6, 'steps': 2.0}
AREAS = {}
for e in EL:
    t = e.get('tags', {})
    if e['type'] != 'way': continue
    pts = [P(g) for g in e['geometry']]
    if not near(pts): continue
    h = t.get('highway')
    if h in RW and t.get('service') not in ('driveway', 'parking_aisle'): ROADS.append([RW[h], flat(pts)])
    elif h == 'service': PATHS.append([2.8, flat(pts)])
    elif h in PW: PATHS.append([PW[h], flat(pts)])
    b = t.get('barrier')
    if b in ('fence', 'wall', 'hedge'): FENCES.append([{'fence': 0, 'wall': 1, 'hedge': 2}[b], flat(pts)])
    if t.get('railway') == 'rail': RAILS.append(flat(pts))
    if t.get('railway') == 'platform': AREAS.setdefault('platform', []).append(flat(pts))
    l = t.get('leisure')
    if l == 'pitch': AREAS.setdefault('pitch_' + t.get('sport', 'x').split(';')[0], []).append(flat(pts))
    if l in ('playground', 'stadium', 'park'): AREAS.setdefault(l, []).append(flat(pts))
    if t.get('landuse') in ('cemetery', 'grass'): AREAS.setdefault(t['landuse'], []).append(flat(pts))

POI = {'gates': [], 'trees': []}
for e in EL:
    t = e.get('tags', {})
    if e['type'] != 'node': continue
    p = P(e)
    if math.hypot(*p) > RMAX: continue
    if t.get('historic') == 'monument': POI['fountain'] = [R(p[0]), R(p[1])]
    if t.get('barrier') == 'gate': POI['gates'].append([R(p[0]), R(p[1])])
    if t.get('natural') == 'tree': POI['trees'].append([R(p[0]), R(p[1])])

# ---- trees: the park is full of old planes and limes; lawns open in the middle, thick round the edges and the paths;
#      the cricket field, pitches, stadium and playground kept clear; street trees along the roads
random.seed(15)
poly = lambda f: [(f[i], f[i + 1]) for i in range(0, len(f), 2)]
park = poly(AREAS['park'][0])
clear = [poly(f) for k, v in AREAS.items() if k.startswith('pitch') or k in ('stadium', 'playground') for f in v]
bl = [[(b[0] + c * b[2] / 2 * math.cos(b[4]) - s * b[3] / 2 * math.sin(b[4]), b[1] + c * b[2] / 2 * math.sin(b[4]) + s * b[3] / 2 * math.cos(b[4])) for c, s in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for b in BLD]
pathl = [poly(p[1]) for p in PATHS] + [poly(r[1]) for r in ROADS]
roadl = [(r[0], poly(r[1])) for r in ROADS]
park_edge = lambda p: min(segd(p, park[i], park[(i + 1) % len(park)]) for i in range(len(park)))
TREES = []
def ok(p, sp):
    if math.hypot(*p) < 18: return False
    if any(inside(p, c) for c in clear) or any(inside(p, b) for b in bl): return False
    if any(lined(p, l) < 3.2 for l in pathl if len(l) > 1): return False
    return all(math.hypot(p[0] - q[0], p[1] - q[1]) > sp for q in TREES)
for q in POI['trees']: TREES.append((q[0], q[1], 1))
for _ in range(9000):
    p = (random.uniform(-RMAX, RMAX), random.uniform(-RMAX, RMAX))
    if math.hypot(*p) > RMAX: continue
    if inside(p, park):
        edge = park_edge(p)
        keep = 0.95 if edge < 22 else 0.5 if any(lined(p, l) < 9 for l in pathl if len(l) > 1) else 0.12
        if random.random() < keep and ok(p, 10.5): TREES.append((p[0], p[1], 0))
    elif any(lined(p, l) < w / 2 + 5 for w, l in roadl) and random.random() < 0.25 and ok(p, 13) and not any(lined(p, l) < w / 2 + 1.5 for w, l in roadl):
        TREES.append((p[0], p[1], 2))

out = os.path.join(HERE, '..', 'clarence.js')
with open(out, 'w') as f:
    f.write('// Clarence Park, St Albans, round its bandstand: generated by osm/gen.py from OpenStreetMap data (© OpenStreetMap contributors,\n')
    f.write(f'// ODbL). Metres, x east, z south, pushed out {PUSH} m from the bandstand.\n')
    f.write('// BLD: [x, z, w, d, angle, levels, roof (0 flat, 1 pitched, 2 steep, 3 pavilion, 4 stand), kind]; ROADS/PATHS: [width, xz…]\n')
    for k, v in (('BLD', BLD), ('ROADS', ROADS), ('PATHS', PATHS), ('FENCES', FENCES), ('RAILS', RAILS), ('AREAS', AREAS), ('POI', POI),
                 ('TREES', [[R(t[0]), R(t[1]), t[2]] for t in TREES])):
        f.write(f'export const {k} = {json.dumps(v, separators=(",", ":"))}\n')
print(len(BLD), 'buildings', len(ROADS), 'roads', len(PATHS), 'paths', len(FENCES), 'fences', len(RAILS), 'rails', len(TREES), 'trees', 'areas', {k: len(v) for k, v in AREAS.items()}, 'poi', {k: (len(v) if isinstance(v[0], list) else v) for k, v in POI.items() if v})
