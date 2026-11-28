#!/usr/bin/env python3
"""Top view of a compiled stage. Usage: render_stage_top.py data/stages/X.compiled.json out.png"""
import sys, json, math, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter
cfgp, outp = sys.argv[1], sys.argv[2]
D = json.load(open(cfgp)); rnd = random.Random(D['seed'])
S = 0.62; SS = 2; PAN = 560; M = 200
segs = D['main'] + [s for b in D['branches'] for s in b['segments']]
xs = [p[0] for s in segs for p in s['samples']]; ys = [p[1] for s in segs for p in s['samples']]
x0, x1, y0, y1 = min(xs) - M, max(xs) + M, min(ys) - M, max(ys) + M
W = int((x1 - x0) * S); H = int((y1 - y0) * S)
def P(x, y): return ((x - x0) * S * SS, (y1 - y) * S * SS)
img = Image.new('RGB', (W * SS, H * SS), (226, 222, 190)); d = ImageDraw.Draw(img, 'RGBA')
def poly(pts, col): d.polygon([P(*p) for p in pts], fill=col)
def rect(cx, cy, w, h, th, col, outline=None):
    c, s = math.cos(th), math.sin(th); pts = []
    for u, v in [(-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2)]: pts.append((cx + u*c - v*s, cy + u*s + v*c))
    d.polygon([P(*p) for p in pts], fill=col, outline=outline)
def circ(x, y, r, col):
    px, py = P(x, y); rr = r * S * SS; d.ellipse([px-rr, py-rr, px+rr, py+rr], fill=col)
# terrain patches
for _ in range(1400):
    x = rnd.uniform(x0, x1); y = rnd.uniform(y0, y1); w = rnd.uniform(60, 220); h = rnd.uniform(60, 220)
    c = rnd.choice([(214, 214, 176, 150), (206, 210, 168, 140), (222, 214, 184, 150), (200, 208, 160, 120)]); rect(x, y, w, h, 0, c)
COL = {'asphalt': (78, 78, 84), 'concrete': (170, 166, 156), 'mud': (122, 90, 58), 'dirt': (176, 138, 92), 'grass': (112, 150, 78), 'paver': (186, 108, 80), 'kerb': (214, 210, 198), 'drain_cov': (150, 146, 138), 'drain_open': (70, 74, 70), 'median': (150, 152, 150), 'wall': (205, 190, 156), 'rock': (140, 132, 120)}
# index of road centres for clearance checks
grid = {}
def gk(x, y): return (int(x // 120), int(y // 120))
for s in segs:
    for p in s['samples']: grid.setdefault(gk(p[0], p[1]), []).append((p[0], p[1], s['width']))
def clearance(x, y, r):
    gx, gy = gk(x, y)
    for i in range(-2, 3):
        for j in range(-2, 3):
            for (px, py, w) in grid.get((gx + i, gy + j), []):
                if math.hypot(px - x, py - y) < w / 2 + r: return False
    return True
def bands(seg, sm):
    t = seg['norm']; fr, tt = sm[4], sm[5]
    use = fr if (fr and tt < 0.5) else t
    key = {'flyover': 'broad_arterial'}.get(use, use)
    b = D['profiles'][key]; tot = sum(w for _, w in b)
    tw = seg['width']
    if fr:
        wfrom = sum(w for _, w in D['profiles'][{'flyover': 'broad_arterial'}.get(fr, fr)]) if fr != 'flyover' else 78
        tw = wfrom + (seg['width'] - wfrom) * tt
    return b, tot, tw
# roads
for seg in segs:
    sa = seg['samples']
    for i in range(len(sa) - 1):
        a, b2 = sa[i], sa[i + 1]; bl, tot, tw = bands(seg, a); k = tw / tot; off = -tw / 2
        for kind, w in bl:
            w2 = w * k; col = COL.get(kind, (150, 150, 150))
            if kind == 'asphalt' and a[4] and a[5] < 1: col = (78, 78, 84)
            e = []
            for (px, py, th) in (a[:3], b2[:3]):
                nx, ny = -math.sin(th), math.cos(th); e.append(((px + nx * off, py + ny * off), (px + nx * (off + w2), py + ny * (off + w2))))
            poly([e[0][0], e[0][1], e[1][1], e[1][0]], col + (255,) if len(col) == 3 else col); off += w2
    # lane markings
    for i in range(0, len(sa) - 1, 3):
        px, py, th = sa[i][:3]
        if seg['norm'] in ('market_street', 'canopy_avenue', 'highway', 'residential_lane', 'broad_arterial', 'underpass_road', 'flyover', 'metro_road') and (i // 3) % 2 == 0:
            for lo in ([-24, 24] if seg['norm'] in ('broad_arterial', 'metro_road') else [0] if seg['norm'] != 'highway' else [-30, 30]):
                nx, ny = -math.sin(th), math.cos(th); qx, qy = px + nx * lo, py + ny * lo
                rect(qx, qy, 7, 1.6, th, (242, 234, 215, 235))
    # special overlays
    mid = len(sa) // 2
    if seg['norm'] == 'metro_road':
        for i in range(0, len(sa) - 1):
            px, py, th = sa[i][:3]; rect(px + 7, py - 7, 24, 22, th, (60, 60, 60, 50)); rect(px, py, 24, 20, th, (198, 194, 182, 255))
            if i % 16 == 4: rect(px, py, 6, 14, th, (130, 130, 138, 255))
            if i % 4 == 1: rect(px, py, 3, 1.5, th, (90, 90, 96, 255))
    if seg['norm'] == 'underpass_road':
        for i in range(0, len(sa) - 1):
            px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th)
            for sd in (-1, 1): rect(px + nx * sd * 31, py + ny * sd * 31, 6, 9, th, (150, 100, 70, 255))
        px, py, th = sa[mid][:3]; rect(px, py, 40, 100, th, (110, 108, 112, 255)); rect(px, py, 40, 100, th, (110, 108, 112, 255), (60, 60, 60))
        for k in range(-16, 17, 4): rect(px + math.cos(th) * k, py + math.sin(th) * k, 1.4, 96, th, (88, 66, 46, 255))
        rect(px - math.sin(th) * 0 + math.cos(th) * -8, py + math.sin(th) * -8, 1.2, 96, th, (190, 192, 198, 255)); rect(px + math.cos(th) * 8, py + math.sin(th) * 8, 1.2, 96, th, (190, 192, 198, 255))
    if seg['norm'] == 'flyover':
        for i in range(0, len(sa) - 1):
            px, py, th = sa[i][:3]; z = i / (len(sa) - 1); hh = math.sin(math.pi * min(1, z * 1.08)) ** 0.7
            rect(px + 10 * hh, py - 10 * hh, 8, 80, th, (40, 60, 40, 70)); 
        for i in range(0, len(sa) - 1):
            px, py, th = sa[i][:3]; rect(px, py, 8, 52, th, (120, 118, 124, 255)); 
            if i % 3 == 0: rect(px, py, 3, 1.5, th, (242, 234, 215, 255))
            nx, ny = -math.sin(th), math.cos(th)
            for sd in (-1, 1): rect(px + nx * sd * 26, py + ny * sd * 26, 8, 3, th, (205, 200, 190, 255))
        # ground road crossing beneath the deck
        px, py, th = sa[mid][:3]; rect(px, py, 56, 400, th + math.pi / 2, (84, 84, 90, 255))
        for k in range(-180, 181, 24): rect(px - math.sin(th) * k, py + math.cos(th) * k, 2, 8, th, (242, 234, 215, 255))
        for i in range(8, len(sa) - 8, 14): rect(sa[i][0], sa[i][1], 6, 6, 0, (150, 148, 156, 255))
    if seg['norm'] == 'highway':
        px, py, th = sa[mid][:3]; rect(px, py, 5, 160, th, (50, 120, 80, 255))
# buildings by zone
ZONE = {
 'old_homes': [('house_old', 40, 34, 'old'), ('apartment_old', 76, 40, 'old'), ('house_old', 44, 34, 'old')],
 'market': [('shop', 42, 24, 'old'), ('shop', 44, 24, 'old'), ('apartment_old', 76, 40, 'old')],
 'orr': [('apartment_new', 84, 44, 'new'), ('tower_new', 52, 48, 'new'), ('apartment_new', 84, 44, 'new'), ('apartment_old', 76, 40, 'old')],
 'metro': [('tower_new', 52, 48, 'new'), ('apartment_new', 84, 44, 'new'), ('apartment_old', 76, 40, 'old')],
 'flyover': [('apartment_new', 84, 44, 'new'), ('tower_new', 52, 48, 'new')],
 'hal_canopy': [('house_new', 44, 36, 'new'), ('house_old', 40, 34, 'old'), ('heritage_old', 84, 44, 'old')],
 'rail_underpass': [('house_old', 40, 34, 'old'), ('apartment_old', 76, 40, 'old')],
 'highway': [('warehouse', 120, 56, 'new')],
 'tech_park': [('techpark_new', 160, 80, 'new'), ('tower_new', 52, 48, 'new'), ('techpark_new', 160, 80, 'new')],
 'muddy': [('hut', 26, 22, 'old'), ('hut', 22, 20, 'old'), ('shrine_old', 30, 28, 'old')],
}
PAINT = {'old': [(217, 184, 143), (201, 162, 122), (185, 198, 160), (207, 154, 138), (224, 207, 160), (157, 181, 184)], 'new': [(233, 227, 210), (201, 214, 223), (216, 200, 184), (191, 201, 184), (242, 234, 215)]}
SHOP = [(200, 100, 72), (80, 150, 150), (216, 160, 50), (170, 80, 100)]
HEIGHT = {'house_old': 2, 'house_new': 3, 'apartment_old': 4, 'apartment_new': 8, 'tower_new': 16, 'techpark_new': 8, 'heritage_old': 2, 'shrine_old': 2, 'shop': 3, 'hut': 1, 'warehouse': 2}
placed = []
def place(x, y, th, bw, bd, name, style, label=None):
    for (qx, qy, qr) in placed:
        if math.hypot(qx - x, qy - y) < qr + max(bw, bd) / 2 - 4: return False
    h = HEIGHT.get(name, 2)
    if not clearance(x, y, max(bw, bd) / 2 + 4): return False
    base = rnd.choice(SHOP) if name == 'shop' else (150, 150, 156) if name == 'warehouse' else (176, 140, 100) if name == 'hut' else rnd.choice(PAINT[style])
    sh = 3 + h * 1.4; rect(x + sh, y - sh, bw, bd, th, (50, 50, 50, 70))
    rect(x, y, bw, bd, th, base + (255,), (110, 100, 90)); 
    if name in ('house_old', 'hut'): rect(x, y, bw * 0.92, bd * 0.5, th, (181, 80, 47, 255) if name == 'house_old' else (140, 100, 60, 255)); rect(x, y, bw * 0.92, 1.6, th, (150, 60, 36, 255))
    elif name in ('tower_new', 'techpark_new', 'apartment_new'): rect(x, y, bw * 0.8, bd * 0.7, th, (186, 196, 206, 255), (120, 130, 140)); 
    elif name == 'shrine_old': circ(x, y, 7, (224, 160, 100, 255)); circ(x, y, 3, (232, 194, 58, 255))
    else: rect(x, y, bw * 0.84, bd * 0.7, th, (196, 188, 170, 255))
    placed.append((x, y, max(bw, bd) / 2)); return True
for seg in D['main'] + [s for b in D['branches'] for s in b['segments']]:
    z = seg.get('zone'); lst = ZONE.get(z)
    if not lst: continue
    sa = seg['samples']; step = 4
    for side in (-1, 1):
        s = 8
        while s < len(sa) - 6:
            nm, bw, bd, st = rnd.choice(lst); px, py, th = sa[s][:3]; nx, ny = -math.sin(th), math.cos(th)
            gap = 10 if z in ('market', 'old_homes', 'muddy') else rnd.uniform(24, 60) if z not in ('highway',) else rnd.uniform(70, 160)
            if z == 'tech_park': gap = rnd.uniform(40, 90)
            off = seg['width'] / 2 + gap + bd / 2
            if seg['norm'] == 'flyover': off = 80 + bd / 2
            if z == 'highway' and rnd.random() < 0.7: s += int(bw / step) + 20; continue
            if z == 'hal_canopy' and rnd.random() < 0.3: s += 8; continue
            ok = place(px + nx * side * off, py + ny * side * off, th, bw, bd, nm, st)
            s += int((bw + (4 if z in ('market', 'muddy') else rnd.uniform(6, 26))) / step) + 1
# ambient town: dense near roads, thinning with distance; farmland beside highway and muddy lane
allseg = [s for s in segs if s.get('zone') in ZONE and s['norm'] not in ('highway',)]
for _ in range(9000):
    sg = rnd.choice(allseg); sa = sg['samples']; i = rnd.randrange(2, len(sa) - 2); px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th)
    dist = rnd.uniform(90, 520)
    if rnd.random() > math.exp(-dist / 230): continue
    side = rnd.choice([-1, 1]); nm, bw, bd, st = rnd.choice(ZONE[sg['zone']]); 
    if nm in ('tower_new',) and dist > 300: continue
    place(px + nx * side * (sg['width'] / 2 + dist), py + ny * side * (sg['width'] / 2 + dist), th + (rnd.random() < 0.15) * math.pi / 2, bw, bd, nm, st)
for sg in segs:
    if sg['norm'] in ('highway', 'muddy_lane'):
        sa = sg['samples']
        for _ in range(len(sa) // 3):
            i = rnd.randrange(2, len(sa) - 2); px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th); side = rnd.choice([-1, 1]); dist = sg['width'] / 2 + rnd.uniform(50, 260)
            fx, fy = px + nx * side * dist, py + ny * side * dist
            if clearance(fx, fy, 70) and all(math.hypot(qx - fx, qy - fy) > qr + 40 for qx, qy, qr in placed):
                fw, fh = rnd.uniform(90, 160), rnd.uniform(50, 90); col = rnd.choice([(150, 178, 90, 255), (190, 176, 100, 255), (120, 160, 80, 255)]); rect(fx, fy, fw, fh, th, col, (110, 120, 70))
                for k in range(-int(fh / 2) + 6, int(fh / 2), 9): rect(fx + nx * k, fy + ny * k, fw - 6, 1.4, th, (90, 120, 60, 120))
                placed.append((fx, fy, max(fw, fh) / 2))
# vendor stalls on market footpath + cows, dogs, pedestrians
mk = [s for s in D['main'] if s['norm'] == 'market_street'][0]; sa = mk['samples']
for i in range(14, len(sa) - 10, 14):
    px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th)
    sd = rnd.choice([-1, 1]); c = rnd.choice([(47, 111, 178), (217, 122, 43), (194, 59, 46), (47, 125, 79), (232, 162, 26)])
    rect(px + nx * sd * 40, py + ny * sd * 40, 20, 14, th, c + (255,), (70, 50, 30)); rect(px + nx * sd * 40, py + ny * sd * 40, 20, 2, th, (242, 234, 215, 255))
# traffic and animals along lanes
def lane_pts(seg, n, lane):
    sa = seg['samples']
    for _ in range(n):
        i = rnd.randrange(8, max(9, len(sa) - 8)); px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th); yield px + nx * lane, py + ny * lane, th
VEH = [('bike', 9, 3.5, (30, 90, 160)), ('bike', 9, 3.5, (200, 60, 40)), ('auto', 13, 6, (232, 194, 40)), ('car', 18, 8, (220, 220, 215)), ('car', 18, 8, (80, 110, 80)), ('jeep', 16, 8, (107, 123, 75)), ('bus', 36, 9, (47, 95, 143)), ('truck', 30, 9, (217, 122, 43)), ('tanker', 30, 9, (47, 95, 143)), ('tractor', 24, 9, (194, 59, 46)), ('cycle', 8, 3, (47, 111, 178))]
for seg in segs:
    n = seg['norm']
    if n == 'flyover':
        lanes = [-14, 14]
    elif n in ('broad_arterial', 'metro_road'):
        lanes = [-36, -14, 14, 36]
    elif n == 'highway': lanes = [-44, -20, 20, 44]
    elif n in ('market_street', 'canopy_avenue'): lanes = [-16, -4, 8, 18]
    elif n == 'muddy_lane': lanes = [-10, 6]
    else: lanes = [-10, 10]
    cnt = max(6, seg['length'] // 24) if n not in ('highway', 'muddy_lane') else max(4, seg['length'] // 40)
    for k, (x, y, th) in enumerate(lane_pts(seg, cnt, 0)):
        lane = lanes[k % len(lanes)]; nx, ny = -math.sin(th), math.cos(th); name, vl, vw, col = rnd.choice(VEH)
        if n == 'muddy_lane' and name in ('bus', 'truck', 'tanker'): name, vl, vw, col = VEH[0]
        if n in ('highway',) and name in ('bike', 'cycle', 'tractor', 'auto'): name, vl, vw, col = VEH[3]
        t2 = th + (math.pi if lane < 0 else 0)
        rect(x + nx * lane + 2, y + ny * lane - 2, vl, vw, t2, (30, 30, 30, 70)); rect(x + nx * lane, y + ny * lane, vl, vw, t2, col + (255,), (20, 20, 20))
        if name == 'tractor': rect(x + nx * lane - math.cos(t2) * 22, y + ny * lane - math.sin(t2) * 22, 20, 9, t2, (210, 170, 70, 255), (60, 50, 30))
cows = [s for s in D['main'] if s['norm'] in ('market_street', 'residential_lane', 'canopy_avenue')] + [s for s in segs if s['norm'] == 'muddy_lane']
for seg in cows:
    sa = seg['samples']; ncow = 2 if seg['norm'] != 'muddy_lane' else 4
    for _ in range(ncow):
        i = rnd.randrange(12, len(sa) - 12); px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th); lane = rnd.uniform(-10, 10)
        rect(px + nx * lane, py + ny * lane, 14, 8, th + rnd.uniform(-.3, .3), (245, 240, 230, 255), (90, 70, 50)); circ(px + nx * lane + math.cos(th) * 7, py + ny * lane + math.sin(th) * 7, 3, (120, 90, 60, 255))
for seg in segs:
    if seg['norm'] in ('market_street', 'residential_lane', 'canopy_avenue', 'muddy_lane'):
        sa = seg['samples']
        for _ in range(len(sa) // 6):
            i = rnd.randrange(4, len(sa) - 4); px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th); sd = rnd.choice([-1, 1]); off = seg['width'] / 2 - rnd.uniform(4, 14)
            circ(px + nx * sd * off, py + ny * sd * off, 2.2, rnd.choice([(40, 90, 170, 255), (190, 50, 100, 255), (230, 230, 230, 255), (60, 140, 90, 255)]))
        for _ in range(3):
            i = rnd.randrange(4, len(sa) - 4); px, py, th = sa[i][:3]; circ(px + rnd.uniform(-20, 20), py + rnd.uniform(-20, 20), 2.4, (190, 140, 80, 255))
# trees
for seg in segs:
    sa = seg['samples']
    if seg['norm'] == 'canopy_avenue':
        for i in range(3, len(sa) - 3, 8):
            px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th)
            for sd in (-1, 1):
                for r, c in ((24, (50, 108, 54, 255)), (18, (62, 128, 62, 255)), (10, (80, 148, 74, 220))): circ(px + nx * sd * 52, py + ny * sd * 52, r, c)
                circ(px + nx * sd * 52 + 14, py + ny * sd * 52 - 14, 22, (30, 60, 30, 60))
    elif seg['norm'] in ('market_street', 'broad_arterial', 'residential_lane', 'metro_road', 'muddy_lane'):
        for i in range(6, len(sa) - 6, 22):
            px, py, th = sa[i][:3]; nx, ny = -math.sin(th), math.cos(th); sd = rnd.choice([-1, 1]); off = seg['width'] / 2 + rnd.uniform(-2, 24) if seg['norm'] != 'market_street' else seg['width'] / 2 - 6
            if seg['norm'] == 'muddy_lane': off = seg['width'] / 2 + 6
            circ(px + nx * sd * off, py + ny * sd * off, 14, (64, 120, 62, 255)); circ(px + nx * sd * off - 3, py + ny * sd * off + 3, 7, (86, 148, 76, 255))
for _ in range(500):
    x = rnd.uniform(x0 + 40, x1 - 40); y = rnd.uniform(y0 + 40, y1 - 40)
    if clearance(x, y, 60) and all(math.hypot(qx - x, qy - y) > qr + 14 for qx, qy, qr in placed):
        circ(x + 6, y - 6, 12, (30, 60, 30, 60)); circ(x, y, 12, rnd.choice([(70, 124, 64, 255), (84, 138, 70, 255), (96, 150, 76, 255)])); circ(x - 3, y + 3, 6, (110, 164, 90, 255))
# lake beside the canopy avenue
cn = [s for s in D['main'] if s['norm'] == 'canopy_avenue'][0]['samples']; lx, ly, lth = cn[len(cn) // 2][:3]
lx += math.cos(lth + math.pi / 2) * -330; ly += math.sin(lth + math.pi / 2) * -330
# draw lake only if clear
if clearance(lx, ly, 160):
    for r, c in ((170, (205, 190, 150, 255)), (150, (104, 150, 170, 255)), (110, (92, 138, 160, 255))): d.ellipse([P(lx - r, ly + r * .7)[0], P(lx - r, ly + r * .7)[1], P(lx + r, ly - r * .7)[0], P(lx + r, ly - r * .7)[1]], fill=c)
# set-piece pins and labels
img = img.resize((W, H), Image.LANCZOS); d = ImageDraw.Draw(img, 'RGBA')
try:
    F = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20); F2 = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 17); FB = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
except Exception: F = F2 = FB = ImageFont.load_default()
def px(x, y): return ((x - x0) * S, (y1 - y) * S)
NAMES = {'residential_lane': 'Residential lane', 'market_street': 'Market street', 'broad_arterial': 'Broad arterial (ORR)', 'metro_road': 'Metro-viaduct road', 'flyover_span': 'Flyover (eased ramps)', 'canopy_avenue': 'Canopy avenue (HAL)', 'underpass_road': 'Rail underpass', 'highway': 'Highway', 'muddy_lane': 'Muddy broken lane'}
for n, seg in enumerate(D['main'], 1):
    sa = seg['samples']; a = sa[min(len(sa) - 1, 6)]; cx, cy = px(a[0], a[1])
    d.ellipse([cx - 17, cy - 17, cx + 17, cy + 17], fill=(30, 30, 34, 255), outline=(255, 255, 255, 255), width=3); d.text((cx, cy), str(n), fill=(255, 255, 255), font=F, anchor='mm')
for bi, b in enumerate(D['branches']):
    for seg in b['segments']:
        a = seg['samples'][6]; cx, cy = px(a[0], a[1]); d.ellipse([cx - 17, cy - 17, cx + 17, cy + 17], fill=(120, 70, 30, 255), outline=(255, 255, 255, 255), width=3); d.text((cx, cy), 'B', fill=(255, 255, 255), font=F, anchor='mm')
# joins
for seg in D['main'][1:]:
    a = seg['samples'][0]; cx, cy = px(a[0], a[1]); d.ellipse([cx - 7, cy - 7, cx + 7, cy + 7], fill=(255, 255, 255, 255), outline=(30, 30, 34, 255), width=2)
for lm in D['landmarks']:
    seg = D['main'][lm['segment']]; a = seg['samples'][min(len(seg['samples']) - 1, lm['at'] // 4)]; cx, cy = px(a[0], a[1])
    d.rounded_rectangle([cx - 70, cy - 90, cx + 70, cy - 52], 8, fill=(200, 40, 40, 255)); d.text((cx, cy - 71), lm['label'], fill=(255, 255, 255), font=F, anchor='mm')
    d.line([cx, cy - 52, cx, cy - 20], fill=(200, 40, 40, 255), width=4)
# legend panel
out = Image.new('RGB', (W + PAN, H), (250, 246, 236)); out.paste(img, (0, 0)); d = ImageDraw.Draw(out); X = W + 24; Y = 24
d.text((X, Y), 'PROPOSED STAGE', fill=(30, 30, 34), font=FB); Y += 44
d.text((X, Y), D['name'], fill=(90, 80, 70), font=F2); Y += 40
tot = sum(s['length'] for s in D['main'])
d.text((X, Y), 'ROUTE (numbered on the map)', fill=(30, 30, 34), font=F); Y += 34
for n, seg in enumerate(D['main'], 1):
    d.ellipse([X, Y, X + 28, Y + 28], fill=(30, 30, 34)); d.text((X + 14, Y + 14), str(n), fill=(255, 255, 255), font=F2, anchor='mm')
    d.text((X + 40, Y + 2), f"{NAMES.get(seg['type'], seg['type'])}", fill=(30, 30, 34), font=F2); d.text((X + 40, Y + 22), f"{seg['length']} vox" + (f"  - join blend from {NAMES.get(seg['transitionIn']['from'], seg['transitionIn']['from']).split(' (')[0]}" if seg['transitionIn'] else ''), fill=(120, 110, 100), font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)); Y += 52
d.ellipse([X, Y, X + 28, Y + 28], fill=(120, 70, 30)); d.text((X + 14, Y + 14), 'B', fill=(255, 255, 255), font=F2, anchor='mm'); d.text((X + 40, Y + 4), 'Branches: muddy broken lane, old-town lane', fill=(30, 30, 34), font=F2); Y += 52
d.text((X, Y), f'Total main route {tot} voxels', fill=(90, 80, 70), font=F2); Y += 40
d.text((X, Y), 'KEY', fill=(30, 30, 34), font=F); Y += 32
for lab, c in [('Asphalt carriageway', (78, 78, 84)), ('Paver footpath', (186, 108, 80)), ('Drain / kerb', (150, 146, 138)), ('Mud / dirt', (122, 90, 58)), ('Grass / canopy trees', (62, 128, 62)), ('Metro viaduct / flyover deck', (198, 194, 182)), ('Old building (tiles, weathered)', (217, 184, 143)), ('New building (glass, flat roof)', (201, 214, 223)), ('Vendor stall', (217, 122, 43)), ('Cow (some sit and chew)', (245, 240, 230)), ('Pedestrian / dog', (190, 50, 100))]:
    d.rounded_rectangle([X, Y, X + 28, Y + 20], 4, fill=c, outline=(90, 90, 90)); d.text((X + 40, Y), lab, fill=(60, 60, 64), font=F2); Y += 30
Y += 10; d.text((X, Y), 'White dots = join zones (48 voxel blend).', fill=(90, 80, 70), font=F2); Y += 26
d.text((X, Y), 'Muddy lane never touches arterial or', fill=(90, 80, 70), font=F2); Y += 24; d.text((X, Y), 'highway directly (join matrix).', fill=(90, 80, 70), font=F2)
bx = 40; by = H - 50; d.line([bx, by, bx + 100 * S * 1.0 * 4, by], fill=(30, 30, 34), width=4); d.text((bx, by - 28), f'{int(100*4)} voxels (about {int(400*0.08)} m)', fill=(30, 30, 34), font=F2)
out.save(outp); print(outp, out.size)
