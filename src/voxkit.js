'use strict';
// voxkit: sculpt voxel models in code, save them as reproducible JSON (+ .vox), compose scenes.
// Axes: x = length (model faces +x), y = width, z = up. 1 voxel = voxelCm (default 8 cm).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FORMAT = 'voxkit/1';
const SCENE_FORMAT = 'voxkit-scene/1';
const MAX_PALETTE = 255;

const cl = v => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
const sc = (c, f) => (cl(((c >> 16) & 255) * f) << 16) | (cl(((c >> 8) & 255) * f) << 8) | cl((c & 255) * f);
const mix = (a, b, t) =>
  (cl(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t) << 16) |
  (cl(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t) << 8) |
  cl((a & 255) * (1 - t) + (b & 255) * t);

// Deterministic hash noise in [0,1). Never use Math.random in generators.
function hs(x, y, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

class Grid {
  constructor(w, d, h) {
    this.w = w; this.d = d; this.h = h;
    this.a = new Uint32Array(w * d * h); // 0 = empty, else 0x1000000 | rgb
    this.ox = 0; this.oy = 0; this.oz = 0;
  }
  // A view shares the voxels but shifts all coordinates by (ox,oy,oz).
  view(ox, oy, oz) {
    const v = Object.create(this);
    v.ox = this.ox + ox; v.oy = this.oy + oy; v.oz = this.oz + oz;
    return v;
  }
  _i(x, y, z) {
    x = Math.floor(x) + this.ox; y = Math.floor(y) + this.oy; z = Math.floor(z) + this.oz;
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.d || z >= this.h) return -1;
    return (z * this.d + y) * this.w + x;
  }
  s(x, y, z, c) { const i = this._i(x, y, z); if (i >= 0) this.a[i] = (c | 0x1000000) >>> 0; }
  k(x, y, z) { const i = this._i(x, y, z); if (i >= 0) this.a[i] = 0; }
  get(x, y, z) { const i = this._i(x, y, z); return i >= 0 ? this.a[i] : 0; }
  // box [x0,x1) etc, optional brightness jitter j (e.g. 0.08)
  b(x0, y0, z0, x1, y1, z1, c, j) {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++)
      this.s(x, y, z, j ? sc(c, 1 + (hs(x, y, z) - 0.5) * j) : c);
  }
  c(x0, y0, z0, x1, y1, z1) {
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.k(x, y, z);
  }
  // ellipsoid; fn(x,y,z,d) returns a colour or null to skip
  ell(cx, cy, cz, rx, ry, rz, fn) {
    for (let z = Math.floor(cz - rz); z <= cz + rz; z++)
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
        for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
          const d = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 + ((z + 0.5 - cz) / rz) ** 2;
          if (d <= 1) { const c = fn(x, y, z, d); if (c != null) this.s(x, y, z, c); }
        }
  }
  // thick line of t*t*t stamps
  L(x0, y0, z0, x1, y1, z1, t, c) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)) * 1.5) + 1;
    for (let i = 0; i <= n; i++) {
      const k = i / n, a = Math.round(x0 + (x1 - x0) * k), b = Math.round(y0 + (y1 - y0) * k), d = Math.round(z0 + (z1 - z0) * k);
      this.b(a, b, d, a + t, b + t, d + t, c);
    }
  }
  // wheel disc in the x-z plane, thickness v0..v1 along y, radius r, with hub + spoke sectors
  wheel(uc, wc, v0, v1, r, tire, hub) {
    for (let du = -r; du <= r; du++) for (let dw = -r; dw <= r; dw++) {
      const d = Math.hypot(du, dw); if (d > r + 0.3) continue;
      let c;
      if (d <= r * 0.38) c = hub;
      else if (d <= r * 0.62) c = (Math.floor((Math.atan2(dw, du) + Math.PI) / (Math.PI / 4)) & 1) ? sc(tire, 2.1) : sc(tire, 1.4);
      else c = tire;
      for (let v = v0; v < v1; v++) this.s(uc + du, v, wc + dw, c);
    }
  }
  count() { let n = 0; for (let i = 0; i < this.a.length; i++) if (this.a[i]) n++; return n; }
}

class Model {
  constructor(name, size, meta = {}) {
    this.name = name; this.size = size; this.voxelCm = 8; this.meta = meta;
    this.body = new Grid(size[0], size[1], size[2]);
    this.parts = []; // animatable sub-models: wheels, limbs...
    this.anchors = {}; // named points in model coords: seats, headlights, axles...
  }
  // pivot is in absolute model coords; axis is the rotation axis ('x'|'y'|'z')
  part(name, size, offset, pivot, axis) {
    const g = new Grid(size[0], size[1], size[2]);
    this.parts.push({ name, grid: g, offset, pivot, axis });
    return g;
  }
  anchor(name, p) { this.anchors[name] = p; return this; }
}

// ---------- palette quantisation (median cut, deterministic) ----------
function quantize(counts, maxN) {
  const cols = [...counts.entries()].map(([c, n]) => ({ c, n, ch: [(c >> 16) & 255, (c >> 8) & 255, c & 255] }));
  cols.sort((a, b) => a.c - b.c);
  if (cols.length <= maxN) return { palette: cols.map(x => x.c), map: new Map(cols.map((x, i) => [x.c, i])) };
  let boxes = [cols];
  while (boxes.length < maxN) {
    let bi = -1, bs = -1, bch = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255, hi = 0; for (const x of b) { lo = Math.min(lo, x.ch[ch]); hi = Math.max(hi, x.ch[ch]); }
        const s = (hi - lo) * Math.sqrt(b.length);
        if (s > bs) { bs = s; bi = i; bch = ch; }
      }
    });
    if (bi < 0 || bs <= 0) break;
    const b = boxes[bi];
    b.sort((p, q) => p.ch[bch] - q.ch[bch] || p.c - q.c);
    const total = b.reduce((s, x) => s + x.n, 0);
    let acc = 0, cut = 1;
    for (let i = 0; i < b.length - 1; i++) { acc += b[i].n; cut = i + 1; if (acc >= total / 2) break; }
    boxes.splice(bi, 1, b.slice(0, cut), b.slice(cut));
  }
  const boxColor = [], boxOf = new Map();
  boxes.forEach((b, i) => {
    let r = 0, g = 0, bl = 0, t = 0;
    for (const x of b) { r += x.ch[0] * x.n; g += x.ch[1] * x.n; bl += x.ch[2] * x.n; t += x.n; boxOf.set(x.c, i); }
    boxColor.push((cl(r / t) << 16) | (cl(g / t) << 8) | cl(bl / t));
  });
  // canonical palette: unique colours sorted ascending, so re-saving a loaded model is byte-identical
  const palette = [...new Set(boxColor)].sort((a, b) => a - b);
  const pidx = new Map(palette.map((c, i) => [c, i]));
  const map = new Map();
  for (const [c, bi] of boxOf) map.set(c, pidx.get(boxColor[bi]));
  return { palette, map };
}

function collectColors(grids) {
  const counts = new Map();
  for (const g of grids) for (let i = 0; i < g.a.length; i++) { const v = g.a[i]; if (v) { const c = v & 0xFFFFFF; counts.set(c, (counts.get(c) || 0) + 1); } }
  return counts;
}

function rleEncode(g, map) {
  const out = []; let run = 0, cur = -1;
  for (let i = 0; i < g.a.length; i++) {
    const v = g.a[i]; const idx = v ? map.get(v & 0xFFFFFF) + 1 : 0;
    if (idx === cur) run++; else { if (run) out.push(run, cur); cur = idx; run = 1; }
  }
  out.push(run, cur);
  return out;
}
function rleDecode(rle, g, palette) {
  let i = 0;
  for (let k = 0; k < rle.length; k += 2) {
    const n = rle[k], idx = rle[k + 1];
    if (idx) { const col = (parseInt(palette[idx - 1].slice(1), 16) | 0x1000000) >>> 0; for (let j = 0; j < n; j++) g.a[i + j] = col; }
    i += n;
  }
}
const hex = c => '#' + c.toString(16).padStart(6, '0');

// ---------- save / load ----------
function encodeModel(m) {
  const grids = [m.body, ...m.parts.map(p => p.grid)];
  const q = quantize(collectColors(grids), MAX_PALETTE);
  const parts = [{ name: 'body', offset: [0, 0, 0], pivot: null, axis: null, size: [m.body.w, m.body.d, m.body.h], rle: rleEncode(m.body, q.map) }];
  for (const p of m.parts) parts.push({ name: p.name, offset: p.offset, pivot: p.pivot, axis: p.axis, size: [p.grid.w, p.grid.d, p.grid.h], rle: rleEncode(p.grid, q.map) });
  const head = {
    format: FORMAT, name: m.name, size: m.size, voxelCm: m.voxelCm,
    axes: 'x=length(front=+x) y=width z=up; voxel index = (z*d+y)*w+x; rle=[count,paletteIndex,...]; index 0=empty, i>0 -> palette[i-1]',
    meta: m.meta, anchors: m.anchors, palette: q.palette.map(hex),
  };
  return '{\n' + Object.entries(head).map(([k, v]) => ' ' + JSON.stringify(k) + ': ' + JSON.stringify(v)).join(',\n') +
    ',\n "parts": [\n' + parts.map(p => '  ' + JSON.stringify(p)).join(',\n') + '\n ]\n}\n';
}

function decodeModel(text) {
  const j = JSON.parse(text);
  if (j.format !== FORMAT) throw new Error('unsupported format ' + j.format);
  const m = new Model(j.name, j.size, j.meta || {});
  m.voxelCm = j.voxelCm; m.anchors = j.anchors || {};
  for (const p of j.parts) {
    if (p.name === 'body') { rleDecode(p.rle, m.body, j.palette); }
    else { const g = m.part(p.name, p.size, p.offset, p.pivot, p.axis); rleDecode(p.rle, g, j.palette); }
  }
  return m;
}

function saveModel(m, dir) {
  const text = encodeModel(m);
  const file = path.join(dir, m.name + '.voxel.json');
  fs.writeFileSync(file, text);
  return { file: path.basename(file), sha256: crypto.createHash('sha256').update(text).digest('hex'), text };
}
const loadModel = file => decodeModel(fs.readFileSync(file, 'utf8'));

// flatten body + parts (rest pose) into one grid
function flatten(m) {
  const g = new Grid(m.size[0], m.size[1], m.size[2]);
  g.a.set(m.body.a);
  for (const p of m.parts) {
    const pg = p.grid;
    for (let z = 0; z < pg.h; z++) for (let y = 0; y < pg.d; y++) for (let x = 0; x < pg.w; x++) {
      const v = pg.a[(z * pg.d + y) * pg.w + x];
      if (v) g.s(x + p.offset[0], y + p.offset[1], z + p.offset[2], v & 0xFFFFFF);
    }
  }
  return g;
}

// ---------- scenes ----------
function stamp(dst, src, px, py, pz, rot) {
  const w = src.w, d = src.d;
  for (let z = 0; z < src.h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const v = src.a[(z * d + y) * w + x]; if (!v) continue;
    let nx, ny;
    if (rot === 0) { nx = x; ny = y; }
    else if (rot === 90) { nx = d - 1 - y; ny = x; }
    else if (rot === 180) { nx = w - 1 - x; ny = d - 1 - y; }
    else { nx = y; ny = w - 1 - x; }
    dst.s(px + nx, py + ny, pz + z, v & 0xFFFFFF);
  }
}
function composeScene(scene, modelsDir) {
  const g = new Grid(scene.size[0], scene.size[1], scene.size[2]);
  const cache = {};
  for (const inst of scene.instances) {
    if (!cache[inst.model]) cache[inst.model] = flatten(loadModel(path.join(modelsDir, inst.model + '.voxel.json')));
    stamp(g, cache[inst.model], inst.pos[0], inst.pos[1], inst.pos[2], inst.rot || 0);
  }
  return g;
}

// ---------- MagicaVoxel .vox (merged, single model, <=256 per axis, <=255 colours) ----------
function writeVox(grid) {
  const q = quantize(collectColors([grid]), MAX_PALETTE);
  const vox = [];
  for (let z = 0; z < grid.h; z++) for (let y = 0; y < grid.d; y++) for (let x = 0; x < grid.w; x++) {
    const v = grid.a[(z * grid.d + y) * grid.w + x];
    if (v) vox.push([x, y, z, q.map.get(v & 0xFFFFFF) + 1]);
  }
  const chunk = (id, content) => { const h = Buffer.alloc(12); h.write(id, 0, 'ascii'); h.writeInt32LE(content.length, 4); h.writeInt32LE(0, 8); return Buffer.concat([h, content]); };
  const size = Buffer.alloc(12); size.writeInt32LE(grid.w, 0); size.writeInt32LE(grid.d, 4); size.writeInt32LE(grid.h, 8);
  const xyzi = Buffer.alloc(4 + vox.length * 4); xyzi.writeInt32LE(vox.length, 0);
  vox.forEach((v, i) => { xyzi[4 + i * 4] = v[0]; xyzi[5 + i * 4] = v[1]; xyzi[6 + i * 4] = v[2]; xyzi[7 + i * 4] = v[3]; });
  const rgba = Buffer.alloc(1024);
  q.palette.forEach((c, i) => { rgba[i * 4] = (c >> 16) & 255; rgba[i * 4 + 1] = (c >> 8) & 255; rgba[i * 4 + 2] = c & 255; rgba[i * 4 + 3] = 255; });
  const kids = Buffer.concat([chunk('SIZE', size), chunk('XYZI', xyzi), chunk('RGBA', rgba)]);
  const main = Buffer.alloc(12); main.write('MAIN', 0, 'ascii'); main.writeInt32LE(0, 4); main.writeInt32LE(kids.length, 8);
  const head = Buffer.alloc(8); head.write('VOX ', 0, 'ascii'); head.writeInt32LE(150, 4);
  return Buffer.concat([head, main, kids]);
}
function readVox(buf) {
  if (buf.toString('ascii', 0, 4) !== 'VOX ') throw new Error('not a vox file');
  let p = 8, size = null, voxels = [], palette = [];
  const end = buf.length;
  while (p < end) {
    const id = buf.toString('ascii', p, p + 4), n = buf.readInt32LE(p + 4), nc = buf.readInt32LE(p + 8);
    p += 12;
    if (id === 'MAIN') continue;
    if (id === 'SIZE') size = [buf.readInt32LE(p), buf.readInt32LE(p + 4), buf.readInt32LE(p + 8)];
    if (id === 'XYZI') { const c = buf.readInt32LE(p); for (let i = 0; i < c; i++) voxels.push([buf[p + 4 + i * 4], buf[p + 5 + i * 4], buf[p + 6 + i * 4], buf[p + 7 + i * 4]]); }
    if (id === 'RGBA') for (let i = 0; i < 256; i++) palette.push((buf[p + i * 4] << 16) | (buf[p + i * 4 + 1] << 8) | buf[p + i * 4 + 2]);
    p += n + nc;
  }
  return { size, voxels, palette };
}

module.exports = { Grid, Model, hs, sc, mix, saveModel, loadModel, encodeModel, decodeModel, flatten, composeScene, writeVox, readVox, FORMAT, SCENE_FORMAT };
