'use strict';
// Voxel roads for the area map. For every road listed in the area config's `voxelRoads`, lays that road type's cross-section (gen/ext/roads.js PROFILES:
// asphalt, kerb, median, footpath...) along the road's real curve, voxel by voxel, from each column's distance to the centreline (constant band widths on bends).
// Surface damage is written into the same height field: broken stretches with real potholes, patches and cracks. One composed field feeds the renderer
// (voxel columns), the bike (height) and gameplay (surface class), so what you see is exactly what you ride on.
// Output (area/data): roadvox.json (region, palette, class per colour) and roadvox.bin.b64.txt (gzipped planes: height, colour index), plus
// profiles.json (bands and lane centres derived from the profile, read by tools/area_objects.py so traffic lanes match the drawn road).
// Deterministic: positional hash noise and a seeded generator only.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { hs, sc, mix } = require('../../src/voxkit'), { PROFILES } = require('../ext/roads');
const root = path.join(__dirname, '../..'), outd = path.join(root, 'area/data');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'data/areas/utopia_bagmane.area.json'), 'utf8'));
const area = JSON.parse(fs.readFileSync(path.join(root, 'data/areas/utopia_bagmane.compiled.json'), 'utf8'));
const G = area.groundLevel, ids = cfg.voxelRoads || [];

// colours (24-bit) and gameplay class of each material; class numbers are the surface classes of area/js/surface.js
const C = { asphalt: 0x58585E, paver: 0xB5654A, kerb: 0xC9C5B8, median: 0x8D9096, mtop: 0x6B8F4A, line: 0xEDE6D3, patch: 0x45454B, hole: 0x3E352E, holeRim: 0x6A6A6E, crack: 0x38383D };
const CLS = { asphalt: 1, line: 1, patch: 1, crack: 1, hole: 5, holeRim: 1, paver: 4, kerb: 4, median: 99, mtop: 99 };
// top of each band above the ground level (voxels): asphalt sits at G, footpath 2 above (16 cm kerb step), kerb stones 3, median 5
const TOP = { asphalt: 0, paver: 2, kerb: 3, median: 5, drain_cov: 2, concrete: 0, mud: 0, dirt: 1, grass: 1 };

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function bandsOf(type) { const P = PROFILES[type]; let y = 0; const b = []; for (const [k, w] of P.bands) { b.push({ k, y0: y, y1: y + w }); y += w; } return { b, W: y }; }
// Lanes from the profile, per direction: a main lane on the median side (cars, autos, buses) and, where the carriageway is wide enough,
// a two-wheeler strip along the kerb, the way Bengaluru arterials actually flow. Returns [{off, maxw}] (offset from the centreline, widest vehicle allowed).
const BIKE_STRIP = 16, CLEAR = 2;
function lanesOf(type) {
  const { b, W } = bandsOf(type), runs = []; let cur = null;
  for (const x of b) { if (x.k === 'asphalt') { if (cur) cur.y1 = x.y1; else runs.push(cur = { y0: x.y0, y1: x.y1 }); } else cur = null; }
  const out = []; out.divs = [];
  for (const r of runs) { const a = r.y0 - W / 2, c = r.y1 - W / 2, inner = Math.abs(a) < Math.abs(c) ? a : c, outer = inner === a ? c : a, dir = Math.sign(outer - inner), wr = Math.abs(c - a);
    if (wr >= 40) { const main = wr - BIKE_STRIP; out.push({ off: +(inner + dir * main / 2).toFixed(1), maxw: main - 2 * CLEAR }, { off: +(inner + dir * (main + BIKE_STRIP / 2)).toFixed(1), maxw: BIKE_STRIP - 2 * CLEAR - 2 }); out.divs.push(inner + dir * main); }
    else out.push({ off: +((a + c) / 2).toFixed(1), maxw: wr - 2 * CLEAR }); }
  out.sort((p, q) => p.off - q.off); return out;
}
const roads = {}; for (const r of area.roads) roads[r.id] = r;
const ground = area.roads.filter(r => !r.overlay && !r.id.startsWith('loop'));
const halfW = r => Math.max(...r.sections.map(s => s.width)) / 2;
const regions = [];
for (const id of ids) {
  const r = roads[id], sa = r.samples, type = r.sections[0].norm, { b: bands, W } = bandsOf(type), hw = W / 2, P = PROFILES[type];
  if (r.sections.some(s => s.norm !== type)) throw new Error(id + ': voxel roads support one road type per road for now');
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of sa) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  x0 = Math.floor(x0 - hw - 2); y0 = Math.floor(y0 - hw - 2); x1 = Math.ceil(x1 + hw + 2); y1 = Math.ceil(y1 + hw + 2);
  const w = x1 - x0, h = y1 - y0, N = w * h, dist = new Float32Array(N).fill(1e9), S = new Float32Array(N), D = new Float32Array(N);
  // nearest centreline point per column (segment by segment)
  for (let i = 0; i < sa.length - 1; i++) { const a = sa[i], c = sa[i + 1], ex = c[0] - a[0], ey = c[1] - a[1], L2 = ex * ex + ey * ey || 1, L = Math.sqrt(L2);
    const bx0 = Math.max(x0, Math.floor(Math.min(a[0], c[0]) - hw - 2)), bx1 = Math.min(x1, Math.ceil(Math.max(a[0], c[0]) + hw + 2)), by0 = Math.max(y0, Math.floor(Math.min(a[1], c[1]) - hw - 2)), by1 = Math.min(y1, Math.ceil(Math.max(a[1], c[1]) + hw + 2));
    for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) { const px = x + .5 - a[0], py = y + .5 - a[1], tr = (px * ex + py * ey) / L2; if ((i === 0 && tr < 0) || (i === sa.length - 2 && tr > 1)) continue; const t = Math.max(0, Math.min(1, tr)), qx = px - t * ex, qy = py - t * ey, dd = Math.hypot(qx, qy), k = (y - y0) * w + (x - x0);
      if (dd < dist[k]) { dist[k] = dd; S[k] = a[3] + t * (c[3] - a[3]); D[k] = (ex * py - ey * px) / L; } } }      // D > 0: left of the direction of travel
  // where the road is not drawn in voxels: other roads' carriageways (junctions), turnaround plazas, beyond the profile width
  const others = ground.filter(o => o.id !== id && o.samples.some(q => q[0] > x0 - 200 && q[0] < x1 + 200 && q[1] > y0 - 200 && q[1] < y1 + 200));
  const plazas = (area.plazas || []).filter(p => p.road === id);
  const blocked = (x, y) => { for (const o of others) { const ow = halfW(o) + 6; for (const q of o.samples) if (Math.abs(q[0] - x) < ow && Math.abs(q[1] - y) < ow && Math.hypot(q[0] - x, q[1] - y) < ow) return true; } for (const p of plazas) if (Math.hypot(p.x - x, p.y - y) < p.r + 2) return true; return false; };
  // broken stretches along the road (seeded): a few clusters of potholes and patches; elsewhere the road is smooth with the odd lone pothole
  const R = rng(area.seed + id.length * 131), Ltot = sa[sa.length - 1][3], holes = [], patches = [], cracks = [];
  const asph = bands.filter(x => x.k === 'asphalt'), lane = () => { const b = asph[Math.floor(R() * asph.length)]; return b.y0 + 4 + R() * (b.y1 - b.y0 - 8) - hw; };
  for (let s = 90 + R() * 120; s < Ltot - 60; s += 240 + R() * 260) {
    const len = 40 + R() * 50; for (let i = 0, n = 3 + Math.floor(R() * 4); i < n; i++) holes.push({ s: s + R() * len, d: lane(), rx: 3 + R() * 5, ry: 2.5 + R() * 4, depth: 2 + Math.floor(R() * 2), k: R() * 6 });
    for (let i = 0, n = 1 + Math.floor(R() * 2); i < n; i++) patches.push({ s: s + R() * len, d: lane(), ls: 8 + R() * 10, ld: 5 + R() * 7 });
    cracks.push({ s: s + R() * len, d: lane(), n: 18 + Math.floor(R() * 14), seed: Math.floor(R() * 1e6) }); }
  for (let s = 150 + R() * 200; s < Ltot - 60; s += 380 + R() * 300) holes.push({ s, d: lane(), rx: 2.5 + R() * 2.5, ry: 2 + R() * 2, depth: 2, k: R() * 6 });
  const divs = lanesOf(type).divs;
  const H = new Uint8Array(N), COL = new Uint32Array(N);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y - y0) * w + (x - x0), d = D[k], s = S[k]; if (dist[k] > hw - .01) continue;
    if (blocked(x + .5, y + .5)) continue;
    const yy = d + hw, band = bands.find(b => yy >= b.y0 && yy < b.y1) || bands[bands.length - 1], kk = band.k; const si = Math.floor(s), yi = Math.floor(yy);
    let top = TOP[kk] ?? 0, col, m = kk;
    if (kk === 'asphalt') { col = sc(C.asphalt, 0.9 + hs(si >> 2, yi >> 2, 3) * 0.2 + hs(si, yi, 1) * 0.08);      // the original street's fine asphalt grain
      if (divs.some(v => Math.abs(d - v) < .75) && (si % 10) < 6) { col = C.line; m = 'line'; } }                         // dashes between the main lane and the two-wheeler strip
    else if (kk === 'paver') { col = (((si >> 2) + (yi >> 2)) & 1) ? C.paver : sc(C.paver, 0.9); if (si % 4 === 0 || yi % 4 === 0) col = sc(col, 0.82); col = sc(col, 0.95 + hs(si, yi, 5) * 0.1); }
    else if (kk === 'kerb') { col = ((si >> 2) & 1) ? C.kerb : sc(C.kerb, 0.86); }
    else if (kk === 'median') { const edge = yy - band.y0 < 1 || band.y1 - yy <= 1; col = edge ? C.median : sc(C.mtop, 0.85 + hs(si, yi, 11) * 0.3); m = edge ? 'median' : 'mtop'; top = edge ? 5 : 4; }
    else { col = sc(C.asphalt, 0.95); }
    H[k] = G + top; COL[k] = col; S[k] = m === 'asphalt' ? 1 : 0;      // reuse S as a flag: plain asphalt (damage may go here)
    const cm = Object.keys(C).indexOf(m); D[k] = cm; }
  // damage, written into the same field: patches (darker, flush), cracks (dark lines), potholes (real dips with a worn rim)
  const toXY = (s, d) => { let i = Math.max(0, Math.min(sa.length - 2, Math.floor(s / 4))); while (i < sa.length - 2 && sa[i + 1][3] < s) i++; const a = sa[i], c = sa[i + 1], t = (s - a[3]) / ((c[3] - a[3]) || 1), x = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t, th = Math.atan2(c[1] - a[1], c[0] - a[0]); return [x - Math.sin(th) * d, y + Math.cos(th) * d, th]; };
  const at = (x, y) => { x = Math.floor(x); y = Math.floor(y); if (x < x0 || y < y0 || x >= x1 || y >= y1) return -1; const k = (y - y0) * w + (x - x0); return H[k] && S[k] === 1 ? k : -1; };
  const setM = (k, m) => { D[k] = Object.keys(C).indexOf(m); S[k] = 2; };
  for (const p of patches) { const [cx, cy, th] = toXY(p.s, p.d), ux = Math.cos(th), uy = Math.sin(th); for (let a = -p.ls / 2; a <= p.ls / 2; a += .5) for (let b = -p.ld / 2; b <= p.ld / 2; b += .5) { const k = at(cx + ux * a - uy * b, cy + uy * a + ux * b); if (k >= 0) { COL[k] = sc(C.patch, 0.94 + hs(k, 7, 2) * 0.1); setM(k, 'patch'); } } }
  for (const c of cracks) { let [x, y] = toXY(c.s, c.d); for (let i = 0; i < c.n; i++) { const k = at(x, y); if (k >= 0) { COL[k] = C.crack; setM(k, 'crack'); } const r = hs(i, c.seed, 3); x += r < .4 ? 1 : r < .55 ? 0 : -1; y += hs(i, c.seed, 5) < .3 ? -1 : 1; } }
  for (const p of holes) { const [cx, cy, th] = toXY(p.s, p.d), ux = Math.cos(th), uy = Math.sin(th);
    for (let yy = Math.floor(cy - p.rx - 3); yy <= cy + p.rx + 3; yy++) for (let xx = Math.floor(cx - p.rx - 3); xx <= cx + p.rx + 3; xx++) { const lx = (xx + .5 - cx) * ux + (yy + .5 - cy) * uy, ly = -(xx + .5 - cx) * uy + (yy + .5 - cy) * ux, an = Math.atan2(ly, lx), wob = 1 + .3 * Math.sin(an * 3 + p.k) + .18 * Math.sin(an * 5 + p.k * 2), e = Math.hypot(lx / p.rx, ly / p.ry) / wob;
      const k = at(xx, yy); if (k < 0 && !(e < 1)) continue; const kk2 = k >= 0 ? k : (() => { const X = Math.floor(xx), Y = Math.floor(yy); if (X < x0 || Y < y0 || X >= x1 || Y >= y1) return -1; const q = (Y - y0) * w + (X - x0); return H[q] ? q : -1; })(); if (kk2 < 0) continue;
      if (e < 1) { const dep = Math.max(1, Math.round(p.depth * (1 - e * e * .6))); H[kk2] = G - dep; const r = hs(xx, yy, 13); COL[kk2] = r > .82 ? sc(0x8C8478, 0.9 + r * .2) : sc(C.hole, 1.05 - dep * .1 + r * .2); setM(kk2, 'hole'); }      // muddy bottom with loose stones
      else if (e < 1.35 && hs(xx, yy, 6) > .35 && k >= 0) { COL[kk2] = sc(C.holeRim, 0.92 + hs(xx, yy, 2) * 0.12); setM(kk2, 'holeRim'); } } }
  // palette (quantised like the model pack so it stays small)
  const q = c => { const f = v => Math.max(0, Math.min(255, Math.round(v / 6) * 6)); return (f((c >> 16) & 255) << 16 | f((c >> 8) & 255) << 8 | f(c & 255)) >>> 0; };
  const pal = [0], pidx = new Map(), cls = [0], CI = new Uint8Array(N), keys = Object.keys(C);
  for (let k = 0; k < N; k++) { if (!H[k]) continue; const m = keys[D[k]], key = q(COL[k]) * 16 + keys.indexOf(m); let i = pidx.get(key); if (i === undefined) { i = pal.length; if (i > 255) throw new Error('palette over 255'); pidx.set(key, i); pal.push(q(COL[k])); cls.push(CLS[m]); } CI[k] = i; }
  regions.push({ road: id, type, x0, y0, w, h, palette: pal, cls, H, CI, holes: holes.length, stretches: patches.length });
  console.log(id, type, `${w}x${h}`, 'columns', H.filter(v => v).length, 'palette', pal.length, 'potholes', holes.length);
}
// one file for all regions: header JSON + one b64 text of gzipped [H, CI] planes per region, concatenated
const hdr = regions.map(r => ({ road: r.road, type: r.type, x0: r.x0, y0: r.y0, w: r.w, h: r.h, palette: r.palette, cls: r.cls }));
const bin = Buffer.concat(regions.flatMap(r => [Buffer.from(r.H), Buffer.from(r.CI)]));
fs.writeFileSync(path.join(outd, 'roadvox.json'), JSON.stringify({ G, regions: hdr }));
fs.writeFileSync(path.join(outd, 'roadvox.bin.b64.txt'), zlib.gzipSync(bin, { level: 9 }).toString('base64'));
const prof = {}; for (const t of new Set(regions.map(r => r.type))) prof[t] = { bands: PROFILES[t].bands, width: bandsOf(t).W, lanes: lanesOf(t).map(l => ({ off: l.off, maxw: l.maxw })) };
fs.writeFileSync(path.join(outd, 'profiles.json'), JSON.stringify(prof));
console.log('lanes', JSON.stringify(Object.fromEntries(Object.entries(prof).map(([k, v]) => [k, v.lanes]))));
