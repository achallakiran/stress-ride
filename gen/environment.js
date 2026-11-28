'use strict';
const { Model, hs, sc, mix } = require('../src/voxkit');
const variant = require('../src/variant');

const PAL = [0xC23B2E, 0xE8C23A, 0x2F7D4F, 0x3C6EA5, 0xE9E3D2, 0xD97A2B, 0x8B3A62];

// Ground layer for the street slice: soil, footpath, slabbed drain, kerb, asphalt, potholes, cracks.
// Footpath top is z=5, road top is z=3 (a 2 voxel = 16 cm kerb step).
function streetBase() {
  const W = 128, D = 92;
  const m = new Model('street_base', [W, D, 5], { kind: 'environment', tags: ['ground', 'road', 'footpath', 'drain'], generator: 'gen/environment.js#streetBase@1' });
  const g = m.body;
  g.b(0, 0, 0, W, D, 2, 0x7A6048, 0.2);
  for (let y = 12; y < 27; y++) for (let x = 0; x < W; x++) {
    let c = ((x >> 3) + (y >> 3)) & 1 ? 0xD8C7A3 : 0xCDBB96;
    if (x % 8 === 0 || y % 8 === 0) c = 0xAEA183;
    c = sc(c, 0.94 + hs(x, y, 5) * 0.12); if (hs(x >> 3, y >> 3, 9) > 0.9) c = sc(c, 0.85);
    g.s(x, y, 2, 0x9A9384); g.s(x, y, 3, 0x9A9384); g.s(x, y, 4, c);
  }
  for (let y = 27; y < 32; y++) for (let x = 0; x < W; x++) {
    g.s(x, y, 2, sc(0x2C4558, 0.8 + hs(x, y, 2) * 0.5));
    const open = (x >= 52 && x < 76) || (x >= 100 && x < 104); // missing / broken slabs
    if (!open) { const sl = sc(0xAAA48F, 0.92 + hs(x, y, 7) * 0.16); g.s(x, y, 3, sl); g.s(x, y, 4, x % 24 === 0 ? 0x7C776A : sl); }
  }
  for (let y = 32; y < 34; y++) for (let x = 0; x < W; x++) for (let z = 2; z < 5; z++) g.s(x, y, z, sc(0xC2B79D, 0.93 + hs(x, y, z) * 0.12));
  for (let y = 34; y < D; y++) for (let x = 0; x < W; x++) {
    let c = sc(0x58585E, 0.9 + hs(x >> 2, y >> 2, 3) * 0.2 + hs(x, y, 1) * 0.08);
    if (y < 38 && hs(x, y, 4) > 0.5) c = mix(c, 0x7A6B55, 0.5);
    g.s(x, y, 2, c);
  }
  for (const p of [[96, 42, 16, 8, 0x4B4B50], [28, 72, 14, 9, 0x66666B], [8, 48, 10, 6, 0x4B4B50]])
    for (let y = p[1]; y < p[1] + p[3]; y++) for (let x = p[0]; x < p[0] + p[2]; x++) g.s(x, y, 2, sc(p[4], 0.95 + hs(x, y, 2) * 0.1));
  for (let x = 0; x < W; x++) if (x % 18 < 10 && hs(x, 0, 8) > 0.2) g.s(x, 62, 2, 0xDEDACB); // worn centre line
  const pit = (cx, cy, r) => {
    for (let y = cy - r - 2; y <= cy + r + 2; y++) for (let x = cx - r - 2; x <= cx + r + 2; x++) {
      const d = Math.hypot(x - cx, (y - cy) * 1.2);
      if (d <= r) { g.k(x, y, 2); g.s(x, y, 1, 0x4A3D32); }
      else if (d <= r + 1.6 && hs(x, y, 6) > 0.4) g.s(x, y, 2, 0x45454A);
    }
  };
  pit(78, 82, 5); pit(14, 58, 4); pit(110, 70, 3);
  const crack = (x, y, n, s) => { for (let i = 0; i < n; i++) { g.s(x, y, 2, 0x39393E); const h = hs(x, y, s); x += h < 0.4 ? 1 : h < 0.55 ? 0 : -1; y += h < 0.25 ? -1 : 1; } };
  crack(30, 40, 24, 1); crack(100, 55, 20, 2); crack(64, 76, 16, 3);
  // surface hazards the vehicle-feel system reads (x,y,radius in voxels, depth in voxels)
  m.meta.hazards = [
    { type: 'pothole', at: [78, 82], r: 5, depth: 1 }, { type: 'pothole', at: [14, 58], r: 4, depth: 1 }, { type: 'pothole', at: [110, 70], r: 3, depth: 1 },
    { type: 'open_drain', x: [52, 76], y: [27, 32], depth: 3 }, { type: 'broken_slab', x: [100, 104], y: [27, 32], depth: 3 },
    { type: 'kerb', y: [32, 34], height: 2 },
  ];
  m.anchor('road_y_range', [34, D, 0]).anchor('footpath_y_range', [12, 27, 0]);
  return m;
}

// One shop. Built in scene z-coordinates (z0=2 is ground floor) through a view shifted by -2.
const DEF_SHOP = {
  colors: { awn2: 0xF2EAD7, trim: 0xE8E0CE, signText: 0xF2EAD7, shutter: 0x8D9096, ac: 0xD8D8D4, pot: 0x9C5B3C, leaf: 0x3E8A4E, roof: 0x3A5F8A, flag1: 0xE03030, flag2: 0xE8C23A, flag3: 0x2F7D4F },
  opts: { roof: 'none', ac: 0, shutter: 'none', bunting: false, plants: false },
  enums: { roof: ['none', 'tank', 'hoarding', 'dish'], shutter: ['none', 'half', 'closed'], bunting: [true, false], plants: [true, false] },
  ranges: { ac: [0, 2] },
};
function shop(name, width, i, wall, awn, sg, tags, spec) {
  const V = variant.resolve(name, spec, DEF_SHOP), c = V.c, o = V.o, extra = o.roof !== 'none' ? 10 : 0;
  const m = new Model(name, [width, 24, 76 + extra], { kind: 'environment', tags: ['building', 'shopfront', ...tags], generator: 'gen/environment.js#shop@1' });
  const F = m.body.view(0, 0, -2), x0 = 0, x1 = width;
  F.b(x0, 0, 2, x1, 12, 74, wall, 0.07); F.b(x0, 10, 2, x1, 12, 8, sc(wall, 0.72), 0.1);
  for (let x = x0; x < x1; x++) if (hs(x, 3, i) > 0.72) { const L = 8 + Math.floor(hs(x, 9, i) * 22); for (let z = 73; z > 73 - L; z--) F.s(x, 11, z, sc(wall, 0.8)); }
  const sx = x0 + 8;
  F.c(sx, 4, 5, sx + 24, 12, 36); F.b(sx, 3, 5, sx + 24, 4, 36, 0x3A2B24, 0.15); F.b(sx, 4, 4, sx + 24, 12, 5, 0x6B4F3A, 0.1);
  for (const z of [13, 21, 29]) {
    F.b(sx + 1, 4, z, sx + 23, 7, z + 1, 0x5A4636);
    for (let x = sx + 2; x < sx + 22; x += 2) { const hh = 1 + Math.floor(hs(x, z, i) * 4); F.b(x, 4, z + 1, x + 2, 6, z + 1 + hh, PAL[Math.floor(hs(x, z, 3) * PAL.length)], 0.1); }
  }
  F.b(sx + 2, 8, 5, sx + 22, 11, 11, 0x7A5A3A, 0.1); F.b(sx + 10, 6, 32, sx + 14, 8, 34, 0xFFE9A8);
  F.b(sx - 1, 10, 30, sx + 25, 12, 37, 0x8D9096, 0.06); for (let z = 30; z < 37; z += 2) F.b(sx - 1, 11, z, sx + 25, 12, z + 1, 0x72757B);
  F.b(x0, 11, 5, x0 + 2, 13, 70, sc(wall, 1.15)); F.b(x1 - 2, 11, 5, x1, 13, 70, sc(wall, 1.15));
  const aw = [c.awn2, awn];
  for (let x = sx - 3; x < sx + 27; x++) {
    const col = aw[((x - sx + 3) >> 2) & 1];
    for (let y = 12; y < 24; y++) F.s(x, y, 42 - Math.floor((y - 12) * 0.6), col);
    const dv = ((x - sx + 3) & 3) < 3 ? 4 : 3; for (let k = 1; k <= dv; k++) F.s(x, 23, 36 - k, col);
  }
  F.b(x0 + 3, 10, 44, x1 - 3, 13, 52, sg);
  const n = Math.floor((x1 - x0 - 12) / 6);
  for (let k = 0; k < n; k++) for (let gx = 0; gx < 4; gx++) for (let gz = 0; gz < 6; gz++) if (hs(k * 7 + gx, gz + i * 13, 5) > 0.42) F.s(x0 + 6 + k * 6 + gx, 12, 45 + gz, c.signText);
  for (const wx of [x0 + 6, x0 + 26]) {
    F.c(wx, 11, 56, wx + 10, 12, 70);
    for (let z = 56; z < 70; z++) F.b(wx, 10, z, wx + 10, 11, z + 1, mix(0x2D3C4A, 0x7FA0B8, (z - 56) / 13));
    F.b(wx + 4, 10, 56, wx + 5, 12, 70, c.trim); F.b(wx - 1, 11, 55, wx + 11, 14, 56, c.trim); F.b(wx - 1, 11, 70, wx + 11, 13, 71, c.trim);
    for (let z = 56; z < 70; z++) { const cc = z & 1 ? 0x3E6B4E : 0x2F5A40; F.b(wx - 3, 11, z, wx, 13, z + 1, cc); F.b(wx + 10, 11, z, wx + 13, 13, z + 1, cc); }
  }
  F.b(x0, 0, 74, x1, 12, 78, sc(wall, 1.12)); F.b(x0, 11, 71, x1, 14, 73, 0xE9E0CB); F.b(x0, 0, 77, x1, 12, 78, sc(wall, 1.3));
  // --- variant-only additions ---
  if (o.shutter !== 'none') { const z0 = o.shutter === 'closed' ? 5 : 21; for (let z = z0; z < 36; z++) F.b(sx, 10, z, sx + 24, 12, z + 1, z & 1 ? c.shutter : sc(c.shutter, 0.85)); }
  for (let k = 0; k < o.ac; k++) { const z = 58 + k * 8; F.b(x0 + 18, 12, z, x0 + 25, 16, z + 5, c.ac); F.b(x0 + 19, 15, z + 1, x0 + 24, 16, z + 4, sc(c.ac, 0.6)); }
  if (o.bunting) for (let x = sx - 3; x < sx + 27; x++) { const col = [c.flag1, c.flag2, c.flag3][((x - sx + 3) >> 1) % 3]; F.s(x, 23, 33 - ((x & 1) ? 2 : 0), col); F.s(x, 23, 34, 0x3A2B24); }
  if (o.plants) for (const px of [sx - 2, sx + 24]) { F.b(px, 14, 5, px + 3, 17, 8, c.pot); F.ell(px + 1.5, 15.5, 10.5, 2.4, 2.4, 2.6, (x, y, z) => hs(x, y, z) > 0.2 ? c.leaf : null); }
  if (o.roof === 'tank') { F.b(x0 + 8, 3, 78, x0 + 10, 5, 81, 0x4A4A50); F.b(x0 + 15, 3, 78, x0 + 17, 5, 81, 0x4A4A50); F.b(x0 + 7, 2, 81, x0 + 18, 8, 87, c.roof, 0.06); }
  if (o.roof === 'hoarding') { F.b(x0 + 3, 6, 78, x1 - 3, 8, 86, c.roof); F.b(x0 + 5, 7, 80, x1 - 5, 8, 84, c.signText); F.b(x0 + 3, 4, 78, x0 + 5, 6, 86, 0x4A4A50); F.b(x1 - 5, 4, 78, x1 - 3, 6, 86, 0x4A4A50); }
  if (o.roof === 'dish') { F.b(x1 - 10, 5, 78, x1 - 9, 6, 82, 0x4A4A50); F.ell(x1 - 9.5, 6, 83, 4, 1.5, 4, () => 0xE8E4DA); }
  m.anchor('door_center', [sx + 12, 11, 3]).anchor('shop_interior', [sx + 12, 7, 3]);
  return variant.stamp(m, V);
}

// Neem tree. Local origin: trunk centre (12,10), base on the footpath surface (z=0).
const DEF_TREE = {
  colors: { trunk: 0x6B4A2F, leafLow: 0x2B6232, leafHigh: 0x80B656, accent: 0xB6DB62, roots: 0x9C968A },
  opts: { canopyX: 11, canopyY: 9, canopyZ: 11, canopyBase: 37, gap: 0.86 },
  ranges: { canopyX: [6, 11], canopyY: [5, 9], canopyZ: [7, 11], canopyBase: [31, 37], gap: [0.7, 0.95] },
};
function neemTree(spec) {
  const V = variant.resolve('neem_tree', spec, DEF_TREE), c = V.c, o = V.o;
  const m = new Model('neem_tree', [24, 22, 50], { kind: 'environment', tags: ['tree', 'neem', 'solid'], generator: 'gen/environment.js#neemTree@1' });
  const g = m.body, cx = 12, cy = 10;
  for (let z = 0; z < 27; z++) { const r = z < 4 ? 4 : 3; g.b(cx - 1, cy - 1, z, cx - 1 + r, cy - 1 + r, z + 1, c.trunk, 0.3); }
  g.L(cx, cy, 21, cx - 7, cy + 1, 31, 2, c.trunk); g.L(cx, cy, 23, cx + 6, cy + 1, 33, 2, c.trunk);
  g.ell(cx, cy + 1, o.canopyBase, o.canopyX, o.canopyY, o.canopyZ, (x, y, z) => {
    if (hs(x, y, z) > o.gap) return null;
    const t = (z - 26) / 22; let col = mix(c.leafLow, c.leafHigh, Math.max(0, Math.min(1, t + (hs(x, y, z + 3) - 0.5) * 0.5)));
    if (hs(x, y, z + 9) > 0.96) col = c.accent; return col;
  });
  for (let a = 0; a < 360; a += 15) { const px = Math.round(cx + 1 + Math.cos(a * Math.PI / 180) * 6), py = Math.round(cy + 1 + Math.sin(a * Math.PI / 180) * 6); g.b(px, py, 0, px + 1, py + 1, 2, c.roots, 0.15); }
  m.anchor('trunk', [cx + 0.5, cy + 0.5, 0]);
  return variant.stamp(m, V);
}

// Fruit cart with striped umbrella. Cart origin offset (2,7,0) so the canopy fits.
const DEF_CART = {
  colors: { wood: 0x7A5A3A, body: 0x2E6F8E, umbrellaA: 0xD6422F, umbrellaB: 0xF2EAD7, pole: 0x666666, f1: 0xD9382B, f2: 0xF08A1C, f3: 0xE8C531, f4: 0x5E9F3A },
  opts: { pile: 3 },
  ranges: { pile: [1, 5] },
};
function fruitCart(spec) {
  const V = variant.resolve('fruit_cart', spec, DEF_CART), c = V.c, o = V.o;
  const m = new Model('fruit_cart', [24, 23, 32], { kind: 'environment', role: 'prop', tags: ['vendor', 'cart', 'umbrella'], generator: 'gen/environment.js#fruitCart@1' });
  const F = m.body.view(2, 7, 0);
  F.b(0, 0, 8, 22, 8, 10, c.wood); F.b(0, 0, 10, 22, 1, 13, c.body, 0.06); F.b(0, 7, 10, 22, 8, 13, c.body, 0.06); F.b(0, 0, 10, 1, 8, 13, c.body); F.b(21, 0, 10, 22, 8, 13, c.body);
  for (let u = 1; u < 21; u++) for (let v = 1; v < 7; v++) {
    const h = hs(u, v, 4);
    if (h < 0.9) { const t = hs(u >> 2, v >> 2, 6); const col = t < 0.3 ? c.f1 : t < 0.55 ? c.f2 : t < 0.8 ? c.f3 : c.f4; F.b(u, v, 10, u + 1, v + 1, 10 + 1 + Math.floor(h * o.pile), sc(col, 0.9 + h * 0.2)); }
  }
  for (const [nm, uc, v] of [['wheel_a_l', 4, -1], ['wheel_b_l', 17, -1], ['wheel_a_r', 4, 8], ['wheel_b_r', 17, 8]]) {
    const gw = m.part(nm, [9, 1, 9], [2 + uc - 4, 7 + v, 0], [2 + uc + 0.5, 7 + v + 0.5, 4.5], 'y'); gw.wheel(4, 4, 0, 1, 4, 0x1B1B1D, 0xB0B4BA);
  }
  F.b(9, 4, 10, 10, 5, 31, c.pole);
  const cx = 11, cy = 11;
  for (let dy = -11; dy <= 11; dy++) for (let dx = -11; dx <= 11; dx++) {
    const d = Math.hypot(dx, dy); if (d > 11) continue;
    const a = Math.floor((Math.atan2(dy, dx) + Math.PI) / (Math.PI / 6));
    m.body.s(cx + dx, cy + dy, 31 - Math.floor(d * 0.22), a % 2 ? c.umbrellaA : c.umbrellaB);
  }
  m.anchor('vendor_stand', [11, 2, 0]);
  return variant.stamp(m, V);
}

// Utility pole + two sagging wires running along +x. Local origin x offset so the cross-arm fits.
const DEF_POLE = {
  colors: { pole: 0x5A5A60, arm: 0x4A4A50, wire: 0x2A2A2E },
  opts: { sag: 6, wires: 2 },
  ranges: { sag: [3, 9], wires: [2, 3] },
};
function powerLine(spec) {
  const V = variant.resolve('power_line', spec, DEF_POLE), c = V.c, o = V.o;
  const m = new Model('power_line', [126, 2, 66], { kind: 'environment', tags: ['pole', 'wires', 'overhead'], generator: 'gen/environment.js#powerLine@1' });
  const g = m.body;
  g.b(4, 0, 0, 6, 2, 65, c.pole); g.b(0, 0, 61, 11, 2, 63, c.arm);
  for (let x = 4; x < 126; x++) { const z = 61 - Math.round(o.sag * Math.sin(Math.PI * (x - 4) / 122)); g.s(x, 0, z, c.wire); g.s(x, 1, z - 3, c.wire); if (o.wires > 2) g.s(x, 0, z - 6, c.wire); }
  return variant.stamp(m, V);
}

module.exports = { streetBase, shop, neemTree, fruitCart, powerLine, DEFAULTS: { shop: DEF_SHOP, neem_tree: DEF_TREE, fruit_cart: DEF_CART, power_line: DEF_POLE } };
