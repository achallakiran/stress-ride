#!/usr/bin/env python3
"""Deterministic object placement for a compiled area -> area/data/objects.json
Usage: area_objects.py compiled.json area/data"""
import sys, json, math, random
import numpy as np
from PIL import Image
cp, outd = sys.argv[1], sys.argv[2]
D = json.load(open(cp)); L = json.load(open(outd + '/library.json')); rnd = random.Random(D['seed'] + 77)
W, H = D['size']; G = D['groundLevel']
keep = np.asarray(Image.open(outd + '/keep.png'))          # row = H - y
occ = np.zeros((H // 8 + 2, W // 8 + 2), np.uint8)         # 8-voxel occupancy grid
def kp(x, y): return 0 <= x < W and 0 <= y < H and keep[int(H - 1 - y), int(x)] > 0
def free(x, y, w, d, a):
    c, s = math.cos(a), math.sin(a)
    for u in (-.5, 0, .5):
        for v in (-.5, 0, .5):
            px, py = x + c * u * w - s * v * d, y + s * u * w + c * v * d
            if not (4 < px < W - 4 and 4 < py < H - 4) or kp(px, py) or occ[int(py // 8), int(px // 8)]: return False
    return True
def mark(x, y, w, d, a, pad=1):
    c, s = math.cos(a), math.sin(a); n = int(max(w, d) / 6) + 1
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            u, v = i / n * w / 2, j / n * d / 2; px, py = x + c * u - s * v, y + s * u + c * v
            if 0 <= px < W and 0 <= py < H: occ[int(py // 8), int(px // 8)] = 1
def region(x, y):
    best = None
    for r in D['regions']:
        x0, y0, x1, y1 = r['rect']
        if x0 <= x <= x1 and y0 <= y <= y1: best = r
    return best
O = []
def add(m, x, y, a, z=None, **kw):
    o = {'m': m, 'x': round(x, 1), 'y': round(y, 1), 'a': round(a, 4)}
    if z is not None: o['z'] = round(z, 1)
    o.update(kw); O.append(o)
BL = {k: [n for n in L if n.startswith('bld/' + k + '_')] for k in set(n.rsplit('_', 1)[0][4:] for n in L if n.startswith('bld/'))}
STY = {'old_town': [('house_old', .6), ('apartment_old', .25), ('shrine_old', .05), ('heritage_old', .1)],
       'market': [('apartment_old', .5), ('house_old', .35), ('shrine_old', .05), ('heritage_old', .1)],
       'new_apartments': [('apartment_new', .55), ('house_new', .4), ('tower_new', .05)],
       'utopia_apartments': [('tower_new', .3), ('apartment_new', .7)],
       'orr_commercial': [('tower_new', .15), ('apartment_new', .4), ('techpark_new', .45)],
       'tech_park': [('techpark_new', .7), ('tower_new', .3)],
       'park': []}
def pick(tbl):
    r = rnd.random(); c = 0
    for k, p in tbl:
        c += p
        if r <= c: return rnd.choice(BL[k])
    return rnd.choice(BL[tbl[0][0]])
ground = [r for r in D['roads'] if not r['overlay'] and not r['id'].startswith('loop')]
# ---- buildings along every ground road, both sides, then trees/props ----
for road in ground:
    sa = road['samples']; i = 6
    while i < len(sa) - 6:
        s = sa[i]; sec = road['sections'][s[5]]; hw = sec['width'] / 2; th = s[2]; px, py = s[0], s[1]
        if sec['norm'] == 'underpass_road' or s[4] < -1 or s[6]: i += 3; continue
        for sd in (-1, 1):
            nx, ny = -math.sin(th) * sd, math.cos(th) * sd
            reg = region(px + nx * 80, py + ny * 80)
            if not reg or not STY.get(reg['kind']): continue
            if rnd.random() > min(1, reg['density'] * 1.25): continue
            m = pick(STY[reg['kind']]); w, d, hgt = L[m]['size']
            off = hw + 16 + d / 2 + rnd.uniform(0, 14)
            cx, cy = px + nx * off, py + ny * off; al = th + (math.pi if sd > 0 else 0)
            if free(cx, cy, w + 6, d + 6, al): add(m, cx, cy, al, k='b', rg=reg['kind']); mark(cx, cy, w + 6, d + 6, al)
            elif rnd.random() < .5:   # second row set back
                off2 = off + d + 18; cx, cy = px + nx * off2, py + ny * off2
                if free(cx, cy, w + 6, d + 6, al): add(m, cx, cy, al, k='b', rg=reg['kind']); mark(cx, cy, w + 6, d + 6, al)
        i += max(4, int(rnd.uniform(4, 9)))

# ---- infill: fill blocks between roads, facing the nearest road ----
NS = np.array([[s_[0], s_[1], s_[2], road['sections'][s_[5]]['width'] / 2] for road in ground for s_ in road['samples'] if road['sections'][s_[5]]['norm'] != 'underpass_road'])
for rg in D['regions']:
    if not STY.get(rg['kind']): continue
    x0, y0, x1, y1 = rg['rect']; n = int((x1 - x0) * (y1 - y0) / 9000 * rg['density'])
    for _ in range(n):
        x, y = rnd.uniform(x0, x1), rnd.uniform(y0, y1); d2 = (NS[:, 0] - x) ** 2 + (NS[:, 1] - y) ** 2; k = int(d2.argmin()); dist = math.sqrt(d2[k])
        sx, sy, th, hw = NS[k]
        if dist < hw + 34 or dist > 420: continue
        sd = 1 if (-(math.sin(th)) * (x - sx) + math.cos(th) * (y - sy)) > 0 else -1; al = th + (math.pi if sd > 0 else 0)
        m = pick(STY[rg['kind']]); w, d, hgt = L[m]['size']
        if free(x, y, w + 8, d + 8, al): add(m, x, y, al, k='b', rg=rg['kind']); mark(x, y, w + 8, d + 8, al)
nb = len(O)
# ---- trees: canopy rows on canopy_avenue/arterial, scattered in parks & verge ----
TREES = [n for n in L if L[n]['cat'] in ('tree', 'palm')]; BIGT = ['ext/tree_rain_tree', 'ext/tree_gulmohar', 'neem_tree']
for road in ground:
    for i in range(2, len(road['samples']) - 2, 1):
        s = road['samples'][i]; sec = road['sections'][s[5]]; t = sec['norm']; hw = sec['width'] / 2
        if t == 'underpass_road' or s[6] or s[4] < -1: continue
        step = {'canopy_avenue': 3, 'market_street': 5, 'broad_arterial': 6, 'residential_lane': 7, 'muddy_lane': 9}.get(t, 8)
        if i % step: continue
        for sd in (-1, 1):
            off = hw - (9 if t == 'canopy_avenue' else 7); x = s[0] - math.sin(s[2]) * sd * off; y = s[1] + math.cos(s[2]) * sd * off
            if t in ('highway', 'metro_road'): continue
            if rnd.random() < (.95 if t == 'canopy_avenue' else .45): add(rnd.choice(BIGT if t == 'canopy_avenue' else TREES), x, y, rnd.uniform(0, 6.28), k='t')
for _ in range(1400):      # scatter
    x, y = rnd.uniform(10, W - 10), rnd.uniform(10, H - 10)
    if kp(x, y) or occ[int(y // 8), int(x // 8)]: continue
    reg = region(x, y); pk = reg and reg['kind'] == 'park'
    if rnd.random() < (.9 if pk else .25): add(rnd.choice(TREES), x, y, rnd.uniform(0, 6.28), k='t'); occ[int(y // 8), int(x // 8)] = 1
# ---- props + street life ----
def side_pt(s, sec, sd, off):
    return s[0] - math.sin(s[2]) * sd * off, s[1] + math.cos(s[2]) * sd * off
STALLS = [n for n in L if L[n]['cat'] == 'stall' and 'variants' not in n]; PEOPLE = [n for n in L if L[n]['cat'] in ('person',) and 'variants' not in n]; VEND = [n for n in L if L[n]['cat'] == 'vendor' and 'variants' not in n]
DOGS = [n for n in L if L[n]['cat'] == 'dog' and 'variants' not in n]
for road in ground:
    sa = road['samples']
    for i in range(4, len(sa) - 4, 3):
        s = sa[i]; sec = road['sections'][s[5]]; t = sec['norm']; hw = sec['width'] / 2; th = s[2]
        if t == 'underpass_road' or s[6] or s[4] < -1: continue
        sd = rnd.choice([-1, 1])
        if t in ('market_street', 'residential_lane') and rnd.random() < .5:
            x, y = side_pt(s, sec, sd, hw - 11); m = rnd.choice(STALLS); add(m, x, y, th + (math.pi / 2 if sd > 0 else -math.pi / 2), k='s')
            x2, y2 = side_pt(s, sec, sd, hw - 22); add(rnd.choice(VEND), x2, y2, th, k='p')
        if t in ('market_street', 'residential_lane', 'canopy_avenue', 'broad_arterial') and rnd.random() < .18:
            x, y = side_pt(s, sec, sd, hw - 9); add(rnd.choice(PEOPLE), x, y, th + rnd.choice([0, math.pi, math.pi / 2]), k='p')
        if t in ('market_street', 'broad_arterial', 'canopy_avenue') and i % 9 == 0:
            x, y = side_pt(s, sec, sd, hw - 5); add('ext/prop_street_light', x, y, th + (math.pi / 2 if sd > 0 else -math.pi / 2), k='x')
        if t in ('market_street', 'residential_lane', 'muddy_lane') and rnd.random() < .05:
            x, y = side_pt(s, sec, sd, hw - rnd.uniform(4, 16)); add('ext/prop_garbage_pile', x, y, rnd.uniform(0, 6.28), k='x')
        if t in ('market_street', 'muddy_lane', 'residential_lane') and rnd.random() < .05:
            x, y = side_pt(s, sec, sd, rnd.uniform(0, hw - 6)); add('ext/cow_resting' if rnd.random() < .4 else 'ext/cow_standing', x, y, th + rnd.uniform(-.4, .4), k='c')
        if rnd.random() < .04:
            x, y = side_pt(s, sec, sd, rnd.uniform(0, hw - 4)); add(rnd.choice(DOGS), x, y, rnd.uniform(0, 6.28), k='d')
        if t in ('market_street', 'broad_arterial') and i % 40 == 0:
            x, y = side_pt(s, sec, sd, hw - 8); add('ext/prop_bus_stop', x, y, th + (math.pi / 2 if sd > 0 else -math.pi / 2), k='x')
        if t in ('muddy_lane', 'residential_lane') and rnd.random() < .04:
            x, y = side_pt(s, sec, sd, hw * .3); add('ext/prop_barricade', x, y, th + math.pi / 2, k='x')
# signboards / traffic lights at at-grade junctions
for j in D['junctions']:
    if j['kind'] == 'grade_separated': continue
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4; r = 60
        add('ext/prop_traffic_light', j['x'] + math.cos(a) * r, j['y'] + math.sin(a) * r, a + math.pi, k='x')
# ---- traffic: vehicles driven by the viewer along road samples (lane offset, direction, speed) ----
VEH = {'bike': ['bike_rider', 'ext/scooter', 'ext/cruiser_bike', 'ext/bicycle'], 'auto': ['auto_rickshaw'], 'car': ['hatchback_car', 'ext/jeep'], 'big': ['ext/bus', 'ext/truck', 'ext/water_tanker', 'ext/tractor_trolley']}
LANES = {'broad_arterial': [-44, -30, -14, 14, 30, 44], 'metro_road': [-40, -26, 26, 40], 'highway': [-60, -44, 44, 60], 'flyover': [-26, -9, 9, 26], 'canopy_avenue': [-20, -9, 9, 20], 'market_street': [-18, -8, 8, 18], 'underpass_road': [-18, -8, 8, 18], 'residential_lane': [-8, 8], 'muddy_lane': [-14, 12]}
MIX = {'broad_arterial': (.35, .2, .25, .2), 'flyover': (.15, .15, .4, .3), 'market_street': (.4, .35, .15, .1), 'underpass_road': (.3, .3, .2, .2), 'canopy_avenue': (.4, .2, .3, .1), 'metro_road': (.2, .2, .4, .2), 'highway': (.1, .1, .4, .4), 'residential_lane': (.7, .2, .1, 0), 'muddy_lane': (.5, .2, .1, .2)}
GAP = {'broad_arterial': (10, 100), 'metro_road': (30, 160), 'highway': (40, 200), 'flyover': (14, 70), 'canopy_avenue': (14, 90), 'market_street': (14, 70), 'underpass_road': (4, 20), 'residential_lane': (30, 150), 'muddy_lane': (40, 220)}
SPD = {'broad_arterial': 62, 'metro_road': 80, 'highway': 110, 'flyover': 92, 'canopy_avenue': 60, 'market_street': 30, 'underpass_road': 26, 'residential_lane': 28, 'muddy_lane': 16}
T = []
# keep the player's spawn (Brigade Utopia end of the Utopia road) clear of traffic
_lm = next(l['at'] for l in D['landmarks'] if l['label'] == 'BRIGADE UTOPIA')
_ut = next(r for r in D['roads'] if r['id'] == 'utopia')['samples']; SPAWN = min(_ut, key=lambda q: math.hypot(q[0] - _lm[0], q[1] - _lm[1]))[:2]
for road in D['roads']:
    if road['id'].startswith('loop'): continue
    sa = road['samples']; by = {}
    for s_ in sa: by.setdefault(road['sections'][s_[5]]['norm'], []).append(s_)
    for t, ss in by.items():
        if t not in LANES: continue
        _pz = {q['end']: q for q in D.get('plazas', []) if q['road'] == road['id']}      # traffic turns round before a plaza island
        s0 = ss[0][3] + (1.7 * _pz['start']['r'] if 'start' in _pz and ss[0][3] < 1 else 70); s1 = ss[-1][3] - (1.7 * _pz['end']['r'] if 'end' in _pz and ss[-1][3] > sa[-1][3] - 1 else 70)
        if s1 - s0 < 120: continue
        for lane in LANES[t]:
            v = SPD[t] * rnd.uniform(.8, 1.15) * (1 if lane > 0 else -1); x = s0 + rnd.uniform(0, GAP[t][1])
            while True:
                kind = rnd.choices(['bike', 'auto', 'car', 'big'], MIX[t])[0]; m = rnd.choice(VEH[kind]); ln = L[m]['size'][0]
                x += ln / 2
                if x > s1: break
                _p = [q for q in ss if q[3] >= x][:1]
                if _p and math.hypot(_p[0][0] - SPAWN[0], _p[0][1] - SPAWN[1]) < 280: x += ln / 2 + 12; continue
                T.append({'m': m, 'road': road['id'], 's': round(x, 1), 'lane': lane + rnd.uniform(-2, 2) * (kind == 'bike'), 'v': round(v * (1.25 if kind == 'bike' else 1), 1), 'a': round(s0, 1), 'b': round(s1, 1)})
                x += ln / 2 + rnd.uniform(*GAP[t])
for _p in D.get('plazas', []): add('ext/tree_rain_tree', _p['x'], _p['y'], rnd.uniform(0, 6), k='t')      # tree on every plaza island
# nothing stands under an elevated deck (poles and trunks would poke through it)
_dk = np.array([[q[0], q[1], r['sections'][q[5]]['width'] / 2 + 6 + (22 if True else 0)] for r in D['roads'] if r['id'] == 'orr_fly' or r['id'].startswith('loop') for q in r['samples'] if q[4] > 6])
def _under(o):
    if not len(_dk): return False
    rr = _dk[:, 2] - (0 if o.get('k') == 't' else 22)      # trees keep 22 voxels clear of a deck edge so the chase camera is never inside a crown
    return bool(((_dk[:, 0] - o['x']) ** 2 + (_dk[:, 1] - o['y']) ** 2 < rr ** 2).any())
nb0 = len(O); O = [o for o in O if not _under(o)]; print('removed under decks:', nb0 - len(O))
# nothing solid (trees, poles, stalls, props, people) stands on the carriageway: a rider must always be able to enter a junction. Cows are exempt (they are the road hazard).
_sf = (lambda a: a if a.ndim == 2 else a[:, :, 0])(np.asarray(Image.open(outd + '/surface.png')))
def _onroad(o):
    if o.get('k') in ('b', 'c', None): return False
    x, y = int(o['x']), int(o['y']); return 0 <= x < W and 0 <= y < H and _sf[H - 1 - y, x] in (1, 2)
nb0 = len(O); O = [o for o in O if not _onroad(o)]; print('removed from carriageway:', nb0 - len(O))
json.dump({'objects': O, 'traffic': T, 'bld': nb}, open(outd + '/objects.json', 'w'), separators=(',', ':'))
from collections import Counter
print(len(O), 'objects', Counter(o['k'] for o in O if 'k' in o), len(T), 'vehicles')
