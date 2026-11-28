#!/usr/bin/env python3
"""Rasterise a compiled area: ground colour (1 px = 1 voxel), height map, and placed objects. Deterministic.
Usage: area_raster.py data/areas/X.compiled.json area/data"""
import sys, json, math, random
import numpy as np
from PIL import Image, ImageDraw
cp, outd = sys.argv[1], sys.argv[2]
D = json.load(open(cp)); LIB = json.load(open(outd + '/library.json')); rnd = random.Random(D['seed']); nrng = np.random.default_rng(D['seed'])
W, H = D['size']; G = D['groundLevel']
ground = Image.new('RGB', (W, H), (176, 160, 112)); gd = ImageDraw.Draw(ground)
hmap = Image.new('L', (W, H), G); hd = ImageDraw.Draw(hmap)
keep = Image.new('L', (W, H), 0); kd = ImageDraw.Draw(keep)
surf = Image.new('L', (W, H), 0); SRF = ImageDraw.Draw(surf)       # surface class per voxel: 0 offroad 1 asphalt 2 concrete 3 mud 4 footpath/kerb 5 pothole 6 puddle 7 rut 8 water(nala) 9 lake 10 rail       # 255 = no buildings or trees
def Y(y): return H - y                                              # world y up -> image row
def poly(draw, pts, fill): draw.polygon([(x, Y(y)) for x, y in pts], fill=fill)
SC = {'asphalt': 1, 'concrete': 2, 'mud': 3, 'dirt': 4, 'grass': 0, 'paver': 4, 'kerb': 4, 'drain_cov': 4, 'drain_open': 4, 'median': 4, 'wall': 4, 'rock': 4}
# ---------- terrain colour: soil, dry grass, scrub (multi-scale noise) ----------
def noise(scale, seed):
    r = np.random.default_rng(seed); g = r.random((H // scale + 3, W // scale + 3)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize(((W // scale + 3) * scale, (H // scale + 3) * scale), Image.BICUBIC); return np.asarray(im, dtype=np.float32)[:H, :W] / 255
n1, n2, n3 = noise(160, 1), noise(48, 2), noise(10, 3)
soil = np.array([178, 142, 98], np.float32); dry = np.array([184, 172, 118], np.float32); grass = np.array([112, 150, 78], np.float32); red = np.array([166, 112, 78], np.float32)
t = np.clip((n1 * 0.6 + n2 * 0.4), 0, 1)[..., None]
base = soil * (1 - t) + dry * t; gm = np.clip((n2 - 0.5) * 3, 0, 1)[..., None] * (n1[..., None] > 0.45); base = base * (1 - gm * 0.8) + grass * gm * 0.8
rm = np.clip((n1 - 0.62) * 4, 0, 1)[..., None]; base = base * (1 - rm * 0.5) + red * rm * 0.5
base = base * (0.93 + n3[..., None] * 0.14); ground = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)); gd = ImageDraw.Draw(ground)
# ---------- bands ----------
COL = {'asphalt': (84, 84, 90), 'concrete': (176, 172, 160), 'mud': (126, 92, 60), 'dirt': (170, 134, 90), 'grass': (110, 148, 78), 'paver': (186, 108, 80), 'kerb': (216, 212, 200), 'drain_cov': (150, 146, 138), 'drain_open': (66, 72, 68), 'median': (150, 152, 150), 'wall': (200, 186, 152), 'rock': (140, 132, 120)}
HB = {'asphalt': 0, 'concrete': 0, 'mud': 0, 'dirt': 1, 'grass': 1, 'paver': 2, 'kerb': 2, 'drain_cov': 2, 'drain_open': -3, 'median': 3, 'wall': 2, 'rock': 4}
PROF = D['profiles']; ROADS = D['roads']
def bands_for(road, s):
    sec = road['sections'][s[5]]; fr, tt = s[6], s[7]; key = fr if (fr and tt < 0.5) else sec['norm']
    key = {'flyover': None}.get(key, key)
    if key is None: return None, 0, 0
    b = PROF[key]; tot = sum(w for _, w in b); tw = sec['width']
    if fr:
        wf = sum(w for _, w in PROF[fr]) if fr in PROF else 78; tw = wf + (sec['width'] - wf) * tt
    return b, tot, tw
def road_faces(road):
    """yield (poly points, kind, height) for the ground footprint of a road"""
    sa = road['samples']
    for i in range(len(sa) - 1):
        a, b2 = sa[i], sa[i + 1]; bl, tot, tw = bands_for(road, a)
        if bl is None: continue
        k = tw / tot; off = -tw / 2; under = road['sections'][a[5]]['norm'] == 'underpass_road'
        for kind, w in bl:
            w2 = w * k; e = []
            for (px, py, th) in (a[:3], b2[:3]):
                nx, ny = -math.sin(th), math.cos(th); ex, ey = math.cos(th) * 0.6, math.sin(th) * 0.6
                e.append(((px + nx * off - ex, py + ny * off - ey), (px + nx * (off + w2) + ex, py + ny * (off + w2) + ey)))
            h = G + HB.get(kind, 0)
            if under and kind != 'wall': h = G + HB.get(kind, 0) + round(a[4]) - (0 if kind in ('asphalt', 'concrete') else 1) + (1 if kind == 'paver' else 0)
            yield [e[0][0], e[0][1], e[1][1], e[1][0]], kind, h, a
            off += w2
# ---------- lake, nala ----------
lk = D['lake']; cx, cy, rx, ry = lk['c'][0], lk['c'][1], lk['rx'], lk['ry']
for i in range(0, 360, 3):
    pass
def ell(draw, c, rx, ry, fill): draw.ellipse([c[0] - rx, Y(c[1]) - ry, c[0] + rx, Y(c[1]) + ry], fill=fill)
ell(gd, (cx, cy), rx + 18, ry + 14, (206, 190, 148)); ell(hd, (cx, cy), rx + 18, ry + 14, G - 1); ell(gd, (cx, cy), rx, ry, (98, 146, 160)); ell(SRF, (cx, cy), rx, ry, 9); ell(hd, (cx, cy), rx, ry, G - 7); ell(gd, (cx, cy), rx * 0.7, ry * 0.7, (84, 132, 150)); ell(kd, (cx, cy), rx + 40, ry + 40, 255)
nl = D['nala']; npts = nl['pts']
from importlib import import_module
def spline(pts):
    P = [pts[0]] + pts + [pts[-1]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(30):
            t = k / 30; t2 = t * t; t3 = t2 * t; p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
            out.append([0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3) for a in (0, 1)])
    out.append(pts[-1]); return out
nsp = spline(npts); nw = nl['width']
for p in nsp:
    for r, c, h in ((nw / 2 + 8, (150, 116, 76), G + 1), (nw / 2, (112, 86, 56), G - 3), (nw / 2 * 0.62, (86, 98, 78), G - 8)):
        gd.ellipse([p[0] - r, Y(p[1]) - r, p[0] + r, Y(p[1]) + r], fill=c); SRF.ellipse([p[0] - r, Y(p[1]) - r, p[0] + r, Y(p[1]) + r], fill=(8 if h == G - 8 else 4 if h == G - 3 else 0)); hd.ellipse([p[0] - r, Y(p[1]) - r, p[0] + r, Y(p[1]) + r], fill=h)
    kd.ellipse([p[0] - nw - 14, Y(p[1]) - nw - 14, p[0] + nw + 14, Y(p[1]) + nw + 14], fill=255)
# ---------- rail embankment ----------
rl = D['rail']; rsp = [r[:2] for r in rl['samples']]; rz = [r[4] for r in rl['samples']]; rw = rl['width']
for i in range(len(rsp) - 1):
    a, b = rsp[i], rsp[i + 1]; th = math.atan2(b[1] - a[1], b[0] - a[0]); nx, ny = -math.sin(th), math.cos(th)
    zz = (rz[i] + rz[i + 1]) / 2
    for off0, off1, col, h in ((-rw / 2 - zz * 0.9, rw / 2 + zz * 0.9, (150, 128, 96), G + zz * 0.5), (-rw / 2, rw / 2, (96, 90, 84), G + zz), (-6, 6, (74, 70, 66), G + zz + 1)):
        poly(SRF, [(a[0] + nx * off0, a[1] + ny * off0), (a[0] + nx * off1, a[1] + ny * off1), (b[0] + nx * off1 + math.cos(th), b[1] + ny * off1 + math.sin(th)), (b[0] + nx * off0 + math.cos(th), b[1] + ny * off0 + math.sin(th))], 10); poly(gd, [(a[0] + nx * off0, a[1] + ny * off0), (a[0] + nx * off1, a[1] + ny * off1), (b[0] + nx * off1 + math.cos(th), b[1] + ny * off1 + math.sin(th)), (b[0] + nx * off0 + math.cos(th), b[1] + ny * off0 + math.sin(th))], col); poly(hd, [(a[0] + nx * off0, a[1] + ny * off0), (a[0] + nx * off1, a[1] + ny * off1), (b[0] + nx * off1 + math.cos(th), b[1] + ny * off1 + math.sin(th)), (b[0] + nx * off0 + math.cos(th), b[1] + ny * off0 + math.sin(th))], int(round(h)))
    if i % 2 == 0:
        for sd in (-1, 1): poly(gd, [(a[0] + nx * (sd * 3.2 - 0.5), a[1] + ny * (sd * 3.2 - 0.5)), (a[0] + nx * (sd * 3.2 + 0.5), a[1] + ny * (sd * 3.2 + 0.5)), (b[0] + nx * (sd * 3.2 + 0.5), b[1] + ny * (sd * 3.2 + 0.5)), (b[0] + nx * (sd * 3.2 - 0.5), b[1] + ny * (sd * 3.2 - 0.5))], (190, 192, 198))
        poly(gd, [(a[0] - 1 + nx * -5, a[1] + ny * -5), (a[0] + 1 + nx * -5, a[1] + ny * -5), (a[0] + 1 + nx * 5, a[1] + ny * 5), (a[0] - 1 + nx * 5, a[1] + ny * 5)], (84, 62, 44))
    poly(kd, [(a[0] + nx * -rw, a[1] + ny * -rw), (a[0] + nx * rw, a[1] + ny * rw), (b[0] + nx * rw, b[1] + ny * rw), (b[0] + nx * -rw, b[1] + ny * -rw)], 255)
# ---------- roads: bands then keepout ----------
ground_roads = [r for r in ROADS if not r['overlay'] and r['id'] not in ('loop_ne', 'loop_sw')]
CARR = ('asphalt', 'concrete', 'mud')
for road in ground_roads:
    for pts, kind, h, a in road_faces(road):
        if kind not in CARR: poly(gd, pts, COL.get(kind, (150, 150, 150))); poly(hd, pts, max(0, h)); poly(SRF, pts, SC.get(kind, 4))
for road in ground_roads:           # carriageways last so junctions merge into one surface
    for pts, kind, h, a in road_faces(road):
        if kind in CARR: poly(gd, pts, COL.get(kind, (150, 150, 150))); poly(hd, pts, max(0, h)); poly(SRF, pts, SC.get(kind, 4))
JX = [(j['x'], j['y']) for j in D['junctions'] if j['kind'] != 'grade_separated']
PLZ = D.get('plazas', []); JX += [(p['x'], p['y']) for p in PLZ]
for p in PLZ:       # turnaround plaza: asphalt disc (class 1), keep-out margin
    c = (p['x'], Y(p['y'])); R_ = p['r']; gd.ellipse([c[0] - R_, c[1] - R_, c[0] + R_, c[1] + R_], fill=COL.get('asphalt', (62, 62, 68))); SRF.ellipse([c[0] - R_, c[1] - R_, c[0] + R_, c[1] + R_], fill=1); kd.ellipse([c[0] - R_ - 14, c[1] - R_ - 14, c[0] + R_ + 14, c[1] + R_ + 14], fill=255)
def near_jx(x, y, r): return any(math.hypot(x - a, y - b) < r for a, b in JX)
for road in ground_roads:           # keepout: carriageway + generous margin
    sa = road['samples']
    for i in range(0, len(sa) - 1):
        a, b2 = sa[i], sa[i + 1]; w = road['sections'][a[5]]['width'] / 2 + 14; nx, ny = -math.sin(a[2]), math.cos(a[2])
        poly(kd, [(a[0] + nx * w, a[1] + ny * w), (a[0] - nx * w, a[1] - ny * w), (b2[0] - nx * w, b2[1] - ny * w), (b2[0] + nx * w, b2[1] + ny * w)], 255)
for road in ROADS:
    if road['id'] in ('loop_ne', 'loop_sw'):
        for s in road['samples'][::2]: kd.ellipse([s[0] - 34, Y(s[1]) - 34, s[0] + 34, Y(s[1]) + 34], fill=255)
# ---------- surface character: markings, potholes, puddles, ruts, patches ----------
def blob(cx, cy, rx, ry, k, ring, fill, spec=True):
    pts = []; 
    for j in range(24):
        a = j / 24 * math.tau; wob = 1 + 0.32 * math.sin(a * 3 + k) + 0.18 * math.sin(a * 5 + k * 2) + 0.1 * math.sin(a * 7 + k * 3)
        pts.append((cx + math.cos(a) * rx * wob, Y(cy + math.sin(a) * ry * wob)))
    ex = [(cx + (p[0] - cx) * 1.25, Y(cy) + (p[1] - Y(cy)) * 1.25) for p in pts]
    gd.polygon(ex, fill=ring); gd.polygon(pts, fill=fill); SRF.polygon(pts, fill=(6 if fill == (150, 106, 66) else 5))
    if spec:
        gd.polygon([(cx + (p[0] - cx) * 0.45 - 1, Y(cy) + (p[1] - Y(cy)) * 0.45 - 1) for p in pts], fill=(196, 150, 100))   # lighter puddle centre
        for _ in range(int(rx * ry / 5)): px = cx + rnd.uniform(-rx * 1.3, rx * 1.3); py = Y(cy) + rnd.uniform(-ry * 1.3, ry * 1.3); gd.point((px, py), fill=(52, 50, 54))
# Damage character (design rule): muddy lanes are rugged everywhere; every other road is smooth with RARE broken stretches (clustered potholes) and occasional ditches.
BAD = {'residential_lane': .6, 'market_street': .55, 'underpass_road': .4, 'canopy_avenue': .4, 'broad_arterial': .4, 'metro_road': .35, 'highway': .2}      # chance that a stretch is broken (round 4: Ravi wants visible broken parts and potholes on ordinary roads, still mostly smooth)
CW = {'muddy_lane': 28, 'residential_lane': 14, 'market_street': 22, 'underpass_road': 22, 'canopy_avenue': 22, 'broad_arterial': 40, 'metro_road': 38, 'highway': 60}
for road in ground_roads:
    sa = road['samples']; L_ = sa[-1][3]; stretches = []; ditches = []
    if not road['id'].startswith('muddy'):
        c0 = rnd.uniform(120, 420)
        while c0 < L_ - 80:
            q_ = sa[min(range(len(sa)), key=lambda q: abs(sa[q][3] - c0))]; tn = road['sections'][q_[5]]['norm']
            if q_[6] or near_jx(q_[0], q_[1], 110): c0 += 60; continue      # broken stretches sit on plain road, clear of junctions and section changes, so they always show
            if rnd.random() < BAD.get(tn, .2): stretches.append((c0, c0 + rnd.uniform(40, 90)))
            if rnd.random() < BAD.get(tn, .2) * .5: ditches.append(c0 + rnd.uniform(150, 300))
            c0 += rnd.uniform(260, 520)
    for i in range(3, len(sa) - 3, 1):
        s = sa[i]; sec = road['sections'][s[5]]; t = sec['norm']; px, py, th = s[:3]; nx, ny = -math.sin(th), math.cos(th)
        # lane markings
        if t in ('market_street', 'canopy_avenue', 'broad_arterial', 'metro_road', 'underpass_road', 'highway') and (i % 6) < 3 and not near_jx(px, py, sec['width'] / 2 + 12):
            offs = {'market_street': [0], 'canopy_avenue': [0], 'underpass_road': [0], 'broad_arterial': [-22, 22], 'metro_road': [-20, 20], 'highway': [-34, 34]}[t]
            for o in offs: poly(gd, [(px + nx * o - 0.8 * nx, py + ny * o - 0.8 * ny), (px + nx * o + 0.8 * nx, py + ny * o + 0.8 * ny), (px + nx * o + 0.8 * nx + math.cos(th) * 5, py + ny * o + 0.8 * ny + math.sin(th) * 5), (px + nx * o - 0.8 * nx + math.cos(th) * 5, py + ny * o - 0.8 * ny + math.sin(th) * 5)], (236, 228, 208))
        if i % 5: continue
        cw = CW.get(t, 20); inb = any(a0 <= s[3] <= a1 for a0, a1 in stretches); dit = any(abs(s[3] - d0) < 10 for d0 in ditches)
        pr = 1.0 * .7 if t == 'muddy_lane' else (.55 if inb else .02)      # muddy: everywhere; others: clustered in broken stretches plus the odd lone pothole
        if (rnd.random() < pr and not s[6] and not near_jx(px, py, 60)):
            o = rnd.uniform(-cw, cw); rx = rnd.choice([4, 6, 9, 13, 18]) * (1.6 if t == 'muddy_lane' else 1); ry = rnd.choice([4, 6, 10, 5, 8]) * (1.4 if t in ('muddy_lane', 'residential_lane') else 1); wet = rnd.random() < 0.65
            blob(px + nx * o, py + ny * o, rx, ry, rnd.uniform(0, 6), (46, 46, 50), (150, 106, 66) if wet else (58, 56, 60))
        if dit and not s[6] and not near_jx(px, py, 60) and abs(s[3] - min(ditches, key=lambda d0: abs(s[3] - d0))) < 6:   # ditch: a wide trench across the lane
            blob(px, py, 3.5, min(cw * .85, 36), rnd.uniform(0, 6), (40, 40, 44), (58, 56, 60), spec=False)
        if t == 'muddy_lane' and i % 2 == 0:
            for o in (-14, 12):
                oo = o + math.sin(i / 5) * 3; gd.line([(px + nx * oo, Y(py + ny * oo)), (px + nx * oo + math.cos(th) * 8, Y(py + ny * oo + math.sin(th) * 8))], fill=(86, 60, 38), width=4); SRF.line([(px + nx * oo, Y(py + ny * oo)), (px + nx * oo + math.cos(th) * 8, Y(py + ny * oo + math.sin(th) * 8))], fill=7, width=4)
        if t in ('market_street', 'residential_lane', 'broad_arterial', 'underpass_road') and rnd.random() < 0.03:  # patched tar
            o = rnd.uniform(-18, 18); poly(gd, [(px + nx * o, py + ny * o), (px + nx * (o + 10) + math.cos(th) * 14, py + ny * (o + 10) + math.sin(th) * 14), (px + nx * (o + 10) + math.cos(th) * 16, py + ny * (o + 10) + math.sin(th) * 16), (px + nx * o + math.cos(th) * 8, py + ny * o + math.sin(th) * 8)], (44, 44, 48))
for p in PLZ:       # island: kerbed paver disc (class 4) in the middle of each plaza
    c = (p['x'], Y(p['y'])); ri = p['ri']; gd.ellipse([c[0] - ri - 3, c[1] - ri - 3, c[0] + ri + 3, c[1] + ri + 3], fill=(196, 188, 168)); gd.ellipse([c[0] - ri, c[1] - ri, c[0] + ri, c[1] + ri], fill=(118, 142, 84)); SRF.ellipse([c[0] - ri - 3, c[1] - ri - 3, c[0] + ri + 3, c[1] + ri + 3], fill=4)
# earth mounds beside nala / muddy lanes (height bumps + colour)
mound = np.zeros((H, W), np.float32)
def add_mound(cx, cy, r, hgt):
    x0, x1, y0, y1 = int(max(0, cx - r * 2)), int(min(W, cx + r * 2)), int(max(0, Y(cy) - r * 2)), int(min(H, Y(cy) + r * 2))
    if x1 <= x0 or y1 <= y0: return
    xx, yy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); d = np.hypot(xx - cx, yy - Y(cy)) / r; mound[y0:y1, x0:x1] = np.maximum(mound[y0:y1, x0:x1], np.clip(1 - d * d, 0, 1) * hgt)
    gd.ellipse([cx - r, Y(cy) - r * 0.8, cx + r, Y(cy) + r * 0.8], fill=(150, 104, 66))
for i in range(0, len(nsp), 4):
    if rnd.random() < 0.35:
        p = nsp[i]; q = nsp[min(len(nsp) - 1, i + 1)]; th = math.atan2(q[1] - p[1], q[0] - p[0]); sd = rnd.choice([-1, 1]); add_mound(p[0] - math.sin(th) * sd * (nw / 2 + 22), p[1] + math.cos(th) * sd * (nw / 2 + 22), rnd.uniform(14, 26), rnd.uniform(6, 12))
for road in ground_roads:
    if road['id'].startswith('muddy'):
        for s in road['samples'][::10]:
            if rnd.random() < 0.5: sd = rnd.choice([-1, 1]); add_mound(s[0] - math.sin(s[2]) * sd * 44, s[1] + math.cos(s[2]) * sd * 44, rnd.uniform(12, 22), rnd.uniform(5, 10))
hm = np.asarray(hmap, dtype=np.float32) + mound; hmap = Image.fromarray(np.clip(hm, 0, 255).astype(np.uint8))
gn = np.asarray(ground, dtype=np.float32); gr = noise(3, 9) * 0.10 + noise(24, 11) * 0.10; gn = np.clip(gn * (0.92 + gr[..., None]), 0, 255); ground = Image.fromarray(gn.astype(np.uint8))
surf.save(outd + '/surface.png')
ground.save(outd + '/ground.png'); hmap.save(outd + '/height.png'); keep.save(outd + '/keep.png')
# Gameplay copies of the height and surface maps as raw gzipped bytes in base64 (one uint8 per voxel, rows top to bottom like the PNGs).
# The game must not decode these through a canvas: browsers may add anti-fingerprinting noise to canvas read-back (Safari does), which made every road lumpy.
import gzip as _gz, base64 as _b64      # base64 text like models.pack.b64.txt, so every static host (Pages, artifacts) serves it
for _im, _n in ((hmap, 'height'), (surf, 'surface')): open(outd + '/' + _n + '.bin.b64.txt', 'w').write(_b64.b64encode(_gz.compress(np.asarray(_im.convert('L'), dtype=np.uint8).tobytes(), 9, mtime=0)).decode())
print('ground', ground.size)
ground.convert('RGB').save(outd + '/ground.jpg', quality=92)     # texture the viewer loads (ground.png is the lossless source, not committed)
