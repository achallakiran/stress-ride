#!/usr/bin/env python3
"""Render voxkit models / scenes to isometric PNG previews (no GPU needed).
   python3 tools/render_preview.py            -> previews/scene.png + previews/models_sheet.png
   python3 tools/render_preview.py models/auto_rickshaw.voxel.json out.png [scale]
Shading: warm sun on tops, cool shadows (ray-marched), ambient occlusion on contact edges."""
import json, sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_model(path):
    j = json.load(open(path))
    pal = np.array([int(c[1:], 16) for c in j['palette']], dtype=np.uint32)
    w, d, h = j['size']
    out = np.zeros((h, d, w), dtype=np.uint32)  # 0 empty, else rgb | 0x1000000
    for p in j['parts']:
        pw, pd, ph = p['size']
        flat = np.zeros(pw * pd * ph, dtype=np.uint32)
        i = 0
        r = p['rle']
        for k in range(0, len(r), 2):
            n, idx = r[k], r[k + 1]
            if idx:
                flat[i:i + n] = pal[idx - 1] | 0x1000000
            i += n
        g = flat.reshape(ph, pd, pw)
        ox, oy, oz = p['offset']
        sub = out[oz:oz + ph, oy:oy + pd, ox:ox + pw]
        np.copyto(sub, g, where=g > 0)
    return j, out


def stamp(dst, src, px, py, pz, rot):
    h, d, w = src.shape
    if rot == 90: src = np.rot90(src, k=-1, axes=(1, 2)) if False else np.transpose(src[:, ::-1, :], (0, 2, 1))
    elif rot == 180: src = src[:, ::-1, ::-1]
    elif rot == 270: src = np.transpose(src[:, :, ::-1], (0, 2, 1))
    sh, sd, sw = src.shape
    sub = dst[pz:pz + sh, py:py + sd, px:px + sw]
    m = src[:sub.shape[0], :sub.shape[1], :sub.shape[2]]
    np.copyto(sub, m, where=m > 0)


def load_scene(path, models_dir):
    sc = json.load(open(path))
    w, d, h = sc['size']
    g = np.zeros((h, d, w), dtype=np.uint32)
    cache = {}
    for inst in sc['instances']:
        if inst['model'] not in cache:
            cache[inst['model']] = load_model(os.path.join(models_dir, inst['model'] + '.voxel.json'))[1]
        stamp(g, cache[inst['model']], *inst['pos'], inst.get('rot', 0))
    return g


def render(grid, S=3.0, ss=2, bg=(243, 235, 220)):
    H, D, W = grid.shape
    occ = grid > 0
    pad = np.zeros((H + 4, D + 4, W + 4), dtype=np.int8)
    pad[2:-2, 2:-2, 2:-2] = occ

    def A(dz, dy, dx):  # occupancy of neighbour at offset
        return pad[2 + dz:2 + dz + H, 2 + dy:2 + dy + D, 2 + dx:2 + dx + W]

    top = occ & (A(1, 0, 0) == 0)
    rgt = occ & (A(0, 0, 1) == 0)
    lft = occ & (A(0, 1, 0) == 0)
    aoT = sum(A(1, b, a) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b)
    aoR = sum(A(b, a, 1) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b)
    aoL = sum(A(b, 1, a) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b)

    # shadows for top faces: march toward the sun (back-left, high)
    tz, ty, tx = np.nonzero(top)
    px = tx + 0.5; py = ty + 0.5; pz = tz + 1.05
    alive = np.ones(len(tx), bool); shadow = np.zeros(len(tx), bool)
    for _ in range(170):
        px = px - 0.14; py = py - 0.10; pz = pz + 0.5
        oob = (px < 0) | (py < 0) | (pz >= H)
        alive &= ~oob
        if not alive.any(): break
        ix = np.clip(px.astype(int), 0, W - 1); iy = np.clip(py.astype(int), 0, D - 1); iz = np.clip(pz.astype(int), 0, H - 1)
        hit = alive & occ[iz, iy, ix]
        shadow |= hit; alive &= ~hit
    shadow_map = np.zeros(grid.shape, bool); shadow_map[tz, ty, tx] = shadow

    LIT = np.array([1.1, 1.03, 0.9]); SHD = np.array([0.7, 0.76, 0.95]); LEFT = np.array([0.9, 0.87, 0.9]); RIGHT = np.array([0.64, 0.66, 0.8])
    EM = {0xFFE9A8, 0xFFF0A8, 0xFFF3C4}

    def col(c, m, ao):
        rgb = np.array([(c >> 16) & 255, (c >> 8) & 255, c & 255], float)
        rgb = np.clip(rgb * m * (1 - 0.065 * ao), 0, 255)
        return tuple(int(v) for v in rgb)

    CW = (W + D) * S + 12; CH = H * S + (W + D) * S / 2 + 14
    ox = (CW - (W + D) * S) / 2 + D * S; oy = H * S + 4
    img = Image.new('RGB', (int(CW * ss), int(CH * ss)), bg)
    dr = ImageDraw.Draw(img)
    k = ss
    for z, y, x in np.argwhere(occ):
        c = int(grid[z, y, x]) & 0xFFFFFF
        em = c in EM
        px_ = ox + (x - y) * S; py_ = oy + (x + y) * S / 2 - (z + 1) * S
        if top[z, y, x]:
            f = tuple(int(v) for v in (c >> 16 & 255, c >> 8 & 255, c & 255)) if em else col(c, SHD if shadow_map[z, y, x] else LIT, aoT[z, y, x])
            dr.polygon([(px_ * k, py_ * k), ((px_ + S) * k, (py_ + S / 2) * k), (px_ * k, (py_ + S) * k), ((px_ - S) * k, (py_ + S / 2) * k)], fill=f, outline=f)
        if rgt[z, y, x]:
            f = (c >> 16 & 255, c >> 8 & 255, c & 255) if em else col(c, RIGHT, aoR[z, y, x])
            dr.polygon([(px_ * k, (py_ + S) * k), ((px_ + S) * k, (py_ + S / 2) * k), ((px_ + S) * k, (py_ + 1.5 * S) * k), (px_ * k, (py_ + 2 * S) * k)], fill=f, outline=f)
        if lft[z, y, x]:
            f = (c >> 16 & 255, c >> 8 & 255, c & 255) if em else col(c, LEFT, aoL[z, y, x])
            dr.polygon([((px_ - S) * k, (py_ + S / 2) * k), (px_ * k, (py_ + S) * k), (px_ * k, (py_ + 2 * S) * k), ((px_ - S) * k, (py_ + 1.5 * S) * k)], fill=f, outline=f)
    return img.resize((int(CW), int(CH)), Image.LANCZOS) if ss > 1 else img


def crop_content(img, bg=(243, 235, 220), pad=8):
    a = np.array(img); m = (np.abs(a.astype(int) - np.array(bg)).sum(axis=2) > 12)
    ys, xs = np.nonzero(m)
    if len(xs) == 0: return img
    return img.crop((max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad, img.width), min(ys.max() + pad, img.height)))


def main():
    md = os.path.join(ROOT, 'models'); pv = os.path.join(ROOT, 'previews'); os.makedirs(pv, exist_ok=True)
    if len(sys.argv) >= 3:
        j, g = load_model(sys.argv[1]); S = float(sys.argv[3]) if len(sys.argv) > 3 else 5
        crop_content(render(g, S)).save(sys.argv[2]); return
    scene = load_scene(os.path.join(ROOT, 'scenes', 'street_diorama.scene.json'), md)
    render(scene, 3.0, 2).save(os.path.join(pv, 'scene.png'))
    names = ['bike_rider', 'auto_rickshaw', 'hatchback_car', 'pedestrian_man', 'pedestrian_woman_saree', 'vendor_man', 'street_dog',
             'fruit_cart', 'neem_tree', 'shopfront_terracotta', 'shopfront_teal', 'shopfront_mustard']
    tiles = []
    for n in names:
        j, g = load_model(os.path.join(md, n + '.voxel.json'))
        S = 6.0 if max(g.shape) <= 30 else (4.0 if max(g.shape) <= 60 else 3.0)
        t = crop_content(render(g, S, 2)); tiles.append((n, t))
    cw = 3; cellw = 470; cellh = 380
    rows = (len(tiles) + cw - 1) // cw
    sheet = Image.new('RGB', (cw * cellw, rows * cellh), (243, 235, 220)); dr = ImageDraw.Draw(sheet)
    for i, (n, t) in enumerate(tiles):
        t.thumbnail((cellw - 20, cellh - 50))
        cx = (i % cw) * cellw; cy = (i // cw) * cellh
        sheet.paste(t, (cx + (cellw - t.width) // 2, cy + 10 + (cellh - 50 - t.height) // 2))
        dr.text((cx + 12, cy + cellh - 30), n, fill=(60, 50, 40))
    sheet.save(os.path.join(pv, 'models_sheet.png'))


if __name__ == '__main__':
    main()
