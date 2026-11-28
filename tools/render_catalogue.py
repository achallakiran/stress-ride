#!/usr/bin/env python3
"""Labelled catalogue sheets of every extension model (one of each type). Usage: render_catalogue.py [outdir]"""
import sys, os, json, subprocess
from PIL import Image, ImageDraw, ImageFont
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'previews')
os.makedirs(out, exist_ok=True)
M = json.load(open(os.path.join(root, 'manifest.json')))
man = M['ext'] + [dict(e, category='v1', file=e['file'] if '/' in e['file'] else 'models/' + e['file']) for e in M['models']]
SHEETS = [('catalogue_v1_earlier', 'Earlier models (v1, frozen): riders, autos, cars, people, dog, shops, tree, cart, power line, street base', ['v1'], 5),
          ('catalogue_npcs_animals', 'NPCs, vendors, stalls and animals', ['people', 'stalls', 'animals'], 4),
          ('catalogue_vehicles', 'NPC vehicles', ['vehicles'], 4),
          ('catalogue_buildings', 'Buildings (old and new styles, configurable width/height)', ['buildings'], 4),
          ('catalogue_roads', 'Road types (one slice each)', ['roads'], 3),
          ('catalogue_flyovers_underpasses', 'Flyovers and underpasses: eased ramps (max grade 14%), straight, curved and looped', ['spans'], 2),
          ('catalogue_edges_trees_props', 'Edges, trees and street props', ['edges', 'trees', 'props'], 6)]
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22); big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34)
except Exception: font = big = ImageFont.load_default()
tmp = '/tmp/cat'; os.makedirs(tmp, exist_ok=True)
for fn, title, cats, cols in SHEETS:
    items = [e for c in cats for e in man if e['category'] == c]
    ims = []
    for e in items:
        png = f"{tmp}/{e['name']}.png"
        sc = {'roads': '3', 'buildings': '4', 'spans': '2'}.get(e['category'], '6')
        subprocess.run(['python3', os.path.join(root, 'tools/render_preview.py'), os.path.join(root, e['file']), png, sc], stdout=subprocess.DEVNULL, check=True)
        im = Image.open(png).convert('RGB'); lim = 1000 if e['category'] == 'spans' else 520
        if max(im.size) > lim: im.thumbnail((lim, lim))
        ims.append((e, im))
    cw = max(i.width for _, i in ims) + 40; ch = max(i.height for _, i in ims) + 70
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new('RGB', (cw * cols, ch * rows + 80), (243, 235, 220)); d = ImageDraw.Draw(sheet)
    d.text((24, 20), title, fill=(40, 40, 40), font=big)
    for k, (e, im) in enumerate(ims):
        x, y = (k % cols) * cw, 80 + (k // cols) * ch
        sheet.paste(im, (x + (cw - im.width) // 2, y + ch - 60 - im.height))
        d.text((x + 20, y + ch - 50), e['name'], fill=(40, 40, 40), font=font)
        d.text((x + 20, y + ch - 24), 'x'.join(map(str, e['size'])) + ' vox', fill=(110, 100, 90), font=font)
    sheet.save(f'{out}/{fn}.png'); print(fn, sheet.size)
