#!/usr/bin/env python3
"""Render the variant catalogue as isometric sheets: previews/variants_<group>.png
   python3 tools/render_variants.py"""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_preview import load_model, stamp, render, crop_content, ROOT

man = json.load(open(os.path.join(ROOT, 'manifest.json')))
GROUPS = {
    'vehicles': ['bike_rider', 'auto_rickshaw', 'hatchback_car'],
    'people': ['pedestrian_man', 'pedestrian_woman_saree', 'vendor_man', 'street_dog'],
    'props': ['fruit_cart', 'neem_tree'],
    'shops': ['shopfront'],
    'ext_vehicles': ['ext/bus', 'ext/truck', 'ext/water_tanker', 'ext/tractor_trolley', 'ext/jeep', 'ext/scooter', 'ext/cruiser_bike', 'ext/bicycle'],
    'ext_people_animals': ['ext/child_boy', 'ext/child_girl', 'ext/vendor_woman', 'ext/dog_standing', 'ext/cow_standing', 'ext/cow_resting'],
    'ext_stalls': ['ext/veg_cart', 'ext/flower_stall', 'ext/samosa_stall', 'ext/chai_stall', 'ext/panipuri_cart'],
}
os.makedirs(os.path.join(ROOT, 'previews'), exist_ok=True)
only = sys.argv[1:] or list(GROUPS)
for g in only:
    rows = []
    for b in GROUPS[g]:
        vs = [v for v in man['variants'] + man.get('variantsExt', []) if v['base'] == b]
        maxw = 150 if g == 'shops' else (330 if g == 'ext_vehicles' else 230)
        x = y = rowd = 0; items = []
        for v in vs:
            w, d, h = v['size']
            if x + w > maxw: x = 0; y += rowd + 8; rowd = 0
            items.append((v, x, y)); x += w + 8; rowd = max(rowd, d)
        rows.append((items, y + rowd))
    W = max(max(x + v['size'][0] for v, x, y in items) for items, _ in rows)
    D = sum(dd + 12 for _, dd in rows)
    H = max(v['size'][2] for items, _ in rows for v, _, _ in items)
    grid = np.zeros((H, D, W), dtype=np.uint32)
    cache = {}; yoff = 0
    for items, dd in rows:
        for v, x, y in items:
            if v['name'] not in cache: cache[v['name']] = load_model(os.path.join(ROOT, v['file']))[1]
            stamp(grid, cache[v['name']], x, yoff + y, 0, 0)
        yoff += dd + 12
    img = crop_content(render(grid, S=3.0 if g in ('vehicles','people','props') else (2.4 if g in ('shops','ext_vehicles') else 3.0)))
    out = os.path.join(ROOT, 'previews', f'variants_{g}.png'); img.save(out); print(out, img.size)
