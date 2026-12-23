# Builds spikes/18/ams.js: the Amstel at the Magere Brug, Amsterdam, as compact arrays in local metres.
#   buildings: 3D BAG (LoD 2.2: the measured roof shapes; walls and roofs as polygons, from api.3dbag.nl, CC BY 4.0)
#   the rest: OpenStreetMap (water, bridges, houseboats, streets, tram lines, trees, street lamps, parks; ODbL)
#   python3 spikes/18/osm/gen.py <bag.json> <osm.json>
# Local frame: origin at the Magere Brug (RD New 121975, 486298); x east, z south, y up = NAP height (m).
import json, sys, math, base64, struct, random

CX, CY = 121975.0, 486298.0
X0, X1, Z0, Z1 = -400, 400, -402, 398  # what the BAG covers (RD bbox 121575..122375 × 485900..486700)
R_OSM = 700  # how far the OSM layers reach

# ---- WGS84 → RD New (Schreutelkamp & Strang van Hees), good to a metre or so here
P0, L0 = 52.15517440, 5.38720621
RR = [(0,1,190094.945),(1,1,-11832.228),(2,1,-114.221),(0,3,-32.391),(1,0,-0.705),(3,1,-2.340),(1,3,-0.608),(0,2,-0.008),(2,3,0.148)]
SS = [(1,0,309056.544),(0,2,3638.893),(2,0,73.077),(1,2,-157.984),(3,0,59.788),(0,1,0.433),(2,2,-6.439),(1,1,-0.032),(0,4,0.092),(1,4,-0.054)]
def loc(lat, lon):
    dp, dl = 0.36 * (lat - P0), 0.36 * (lon - L0)
    x = 155000 + sum(c * dp**p * dl**q for p, q, c in RR)
    y = 463000 + sum(c * dp**p * dl**q for p, q, c in SS)
    return (x - CX, -(y - CY))

def b64(vals):
    vals = [max(-32768, min(32767, int(round(v)))) for v in vals]
    return base64.b64encode(struct.pack('<%dh' % len(vals), *vals)).decode()

# ---- the buildings
bag = json.load(open(sys.argv[1]))['features']
S = []  # one Int16 stream: per building [nv, ns, floors, year, ground(cm)] + nv·(x,y,z in 5 cm) + per surface [hdr, (len, idx…)…]
nb = ntri = 0
for f in bag:
    tr = f['transform']; sc, tl = tr['scale'], tr['translate']; V = f['vertices']
    objs = f['CityObjects']
    b = next((o for o in objs.values() if o['type'] == 'Building'), None)
    if not b: continue
    at = b.get('attributes', {})
    parts = [objs[c] for c in b.get('children', []) if c in objs] or [b]
    surf = []
    for p in parts:
        gs = {g['lod']: g for g in p.get('geometry', [])}
        g = gs.get('2.2') or gs.get('1.3') or gs.get('1.2')
        if not g or g['type'] != 'Solid': continue
        sem = g.get('semantics', {}); st = sem.get('surfaces', []); sv = (sem.get('values') or [[]])[0]
        for si, s in enumerate(g['boundaries'][0]):
            k = sv[si] if si < len(sv) and sv[si] is not None else None
            t = st[k] if k is not None and k < len(st) else {'type': 'WallSurface', 'on_footprint_edge': True}
            if t['type'] == 'GroundSurface': continue
            ty = 2 if t['type'] == 'RoofSurface' else (0 if t.get('on_footprint_edge', True) else 1)
            surf.append((ty, s))
    if not surf: continue
    used = {}; verts = []
    def vid(i):
        if i not in used:
            v = V[i]; X = v[0] * sc[0] + tl[0]; Y = v[1] * sc[1] + tl[1]; Z = v[2] * sc[2] + tl[2]
            used[i] = len(verts); verts.append((X - CX, Z, -(Y - CY)))
        return used[i]
    body = []
    for ty, s in surf:
        body.append(ty | (len(s) << 2))
        for ring in s:
            body.append(len(ring)); body += [vid(i) for i in ring]
            ntri += len(ring) - 2
    xs = [v[0] for v in verts]; zs = [v[2] for v in verts]
    cx, cz = sum(xs) / len(xs), sum(zs) / len(zs)
    if not (X0 - 60 < cx < X1 + 60 and Z0 - 60 < cz < Z1 + 60): continue
    yr = at.get('oorspronkelijkbouwjaar') or 1900
    fl = at.get('b3_bouwlagen') or 0
    gr = at.get('b3_h_maaiveld') or 0.5
    S += [len(verts), len(surf), fl, yr, gr * 100]
    for x, y, z in verts: S += [x * 20, y * 20, z * 20]
    S += body; nb += 1
print('buildings', nb, 'tris~', ntri, 'int16s', len(S), file=sys.stderr)

# ---- OpenStreetMap
osm = json.load(open(sys.argv[2]))['elements']
N = {e['id']: loc(e['lat'], e['lon']) for e in osm if e['type'] == 'node' and 'lat' in e}
W = {e['id']: e for e in osm if e['type'] == 'way'}
near = lambda pts, r=R_OSM: any(abs(x) < r and abs(z) < r for x, z in pts)
pts = lambda w: [N[n] for n in w['nodes'] if n in N]

def rings_of(rel, role):
    segs = [pts(W[m['ref']]) for m in rel['members'] if m['type'] == 'way' and m['role'] == role and m['ref'] in W]
    segs = [s for s in segs if len(s) > 1]; out = []
    while segs:
        r = segs.pop(0)
        while r[0] != r[-1] and segs:
            for i, s in enumerate(segs):
                if s[0] == r[-1]: r += s[1:]; segs.pop(i); break
                if s[-1] == r[-1]: r += s[::-1][1:]; segs.pop(i); break
            else: break
        out.append(r)
    return out

def poly(stream, rings, q=10):
    stream.append(len(rings))
    for r in rings:
        stream.append(len(r))
        for x, z in r: stream += [x * q, z * q]

WATER = []  # [nrings, (n, x,z…)…] per water body; the first ring outer, the rest holes
for w in W.values():
    t = w.get('tags', {})
    if t.get('natural') == 'water' and w['nodes'][0] == w['nodes'][-1]:
        p = pts(w)
        if near(p, 900): poly(WATER, [p])
for r in (e for e in osm if e['type'] == 'relation' and e.get('tags', {}).get('natural') == 'water'):
    o = rings_of(r, 'outer'); i = rings_of(r, 'inner')
    if o and near(sum(o, []), 900): poly(WATER, o + i)

BR = []  # bridges: [flag, nrings…]
for w in W.values():
    t = w.get('tags', {})
    if t.get('man_made') == 'bridge' and w['nodes'][0] == w['nodes'][-1]:
        p = pts(w)
        if near(p): BR.append(1 if t.get('name') == 'Magere Brug' else 0); poly(BR, [p])

def obb(p):
    best = None
    for i in range(len(p) - 1):
        a = math.atan2(p[i+1][1] - p[i][1], p[i+1][0] - p[i][0]); c, s = math.cos(a), math.sin(a)
        u = [x * c + z * s for x, z in p]; v = [-x * s + z * c for x, z in p]
        A = (max(u) - min(u)) * (max(v) - min(v))
        if not best or A < best[0]:
            mu, mv = (max(u) + min(u)) / 2, (max(v) + min(v)) / 2
            best = (A, mu * c - mv * s, mu * s + mv * c, max(u) - min(u), max(v) - min(v), a)
    return best[1:]

HB = []; OUT = []  # houseboats (oriented boxes); the town beyond the BAG's square (footprints, heights)
random.seed(18)
for w in W.values():
    t = w.get('tags', {})
    if 'building' not in t or w['nodes'][0] != w['nodes'][-1]: continue
    p = pts(w)
    if len(p) < 4 or not near(p): continue
    cx = sum(x for x, z in p) / len(p); cz = sum(z for x, z in p) / len(p)
    if t['building'] == 'houseboat':
        x, z, L, Wd, a = obb(p)
        if L < Wd: L, Wd, a = Wd, L, a + math.pi / 2
        HB += [x * 10, z * 10, L * 10, Wd * 10, a * 1000]
        continue
    if X0 - 5 < cx < X1 + 5 and Z0 - 5 < cz < Z1 + 5: continue
    if 'bridge' in t or t['building'] in ('roof', 'construction'): continue
    h = None
    try: h = float(t.get('height', '').split()[0])
    except Exception: pass
    if h is None and t.get('building:levels'):
        try: h = float(t['building:levels']) * 3.2 + 1.5
        except Exception: pass
    if h is None: h = random.uniform(12, 18)
    OUT.append(h * 10); poly(OUT, [p[:-1]], 5)

CLS = {'primary': 0, 'secondary': 0, 'tertiary': 1, 'unclassified': 2, 'residential': 2, 'living_street': 2, 'service': 3, 'pedestrian': 4, 'busway': 1, 'cycleway': 5, 'footway': 6, 'path': 6, 'steps': 6, 'primary_link': 0}
RD = []; TRAM = []
for w in W.values():
    t = w.get('tags', {})
    if t.get('tunnel') or t.get('layer', '0').startswith('-'): continue
    p = pts(w)
    if len(p) < 2 or not near(p): continue
    if t.get('highway') in CLS and t.get('area') != 'yes':
        RD += [len(p), CLS[t['highway']] + (8 if t.get('bridge') else 0)] + [v * 10 for x, z in p for v in (x, z)]
    if t.get('railway') == 'tram':
        TRAM += [len(p)] + [v * 10 for x, z in p for v in (x, z)]

TR = []; LAMP = []
for e in osm:
    t = e.get('tags', {})
    if e['type'] == 'node' and e['id'] in N:
        x, z = N[e['id']]
        if abs(x) < R_OSM and abs(z) < R_OSM:
            if t.get('natural') == 'tree': TR += [x * 10, z * 10]
            if t.get('highway') == 'street_lamp': LAMP += [x * 10, z * 10]
for w in W.values():
    if w.get('tags', {}).get('natural') == 'tree_row':
        p = pts(w)
        for (ax, az), (bx, bz) in zip(p, p[1:]):
            L = math.hypot(bx - ax, bz - az); n = max(1, int(L / 9))
            for k in range(n):
                f = (k + 0.5) / n; x, z = ax + (bx - ax) * f, az + (bz - az) * f
                if abs(x) < R_OSM and abs(z) < R_OSM: TR += [x * 10, z * 10]

GREEN = []
for w in W.values():
    t = w.get('tags', {})
    if (t.get('leisure') in ('park', 'garden', 'playground') or t.get('landuse') in ('grass', 'flowerbed', 'forest')) and w['nodes'][0] == w['nodes'][-1]:
        p = pts(w)
        if near(p): poly(GREEN, [p])

out = {'BLD': S, 'WATER': WATER, 'BR': BR, 'HB': HB, 'OUT': OUT, 'RD': RD, 'TRAM': TRAM, 'TR': TR, 'LAMP': LAMP, 'GREEN': GREEN}
js = ['// The Amstel at the Magere Brug, Amsterdam, in local metres (origin at the bridge, x east, z south, y = NAP height).',
      '// Buildings: 3D BAG (LoD 2.2, tudelft3d / 3DBAG, CC BY 4.0). Everything else: © OpenStreetMap contributors (ODbL).',
      '// Generated by spikes/18/osm/gen.py: each array is little-endian Int16, base64.']
for k, v in out.items():
    js.append(f"export const {k} = '{b64(v)}'")
    print(k, len(v), file=sys.stderr)
open('spikes/18/ams.js', 'w').write('\n'.join(js) + '\n')
