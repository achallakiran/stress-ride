'use strict';
const { Model, hs, sc, variant, wheelPart } = require('./util');

// Street vendor stalls. Front faces +y (towards the road), length along x. Wheel parts spin; everything else is static.
const MARIGOLD = [0xF08A1C, 0xE8A21A, 0xF2B33A], ROSE = [0xC8325A, 0xE05A7A, 0xF2EAD7];
const DEF = { colors: { tarp: 0x2F6FB2, wood: 0x7A5A3A, tarp2: 0xF2EAD7 }, opts: { striped: true } , enums: { striped: [true, false] } };
function tarpTop(F, x0, x1, y0, y1, z, drop, c, striped) {
  for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) F.s(x, y, z - Math.floor((y - y0) * drop), striped && ((x >> 2) & 1) ? c.tarp2 : c.tarp);
}
function handCart(m, wy0, wy1, x, z0) { wheelPart(m, 'wheel_l', x, z0, wy0, wy0 + 1, 5); wheelPart(m, 'wheel_r', x, z0, wy1 - 1, wy1, 5); }

function vegCart(spec) {
  const V = variant.resolve('veg_cart', spec, DEF), c = V.c, o = V.o;
  const m = new Model('veg_cart', [40, 20, 36], { kind: 'environment', role: 'vendor_stall', tags: ['vendor', 'vegetables', 'cart'], generator: 'gen/ext/stalls.js#vegCart@1' });
  const F = m.body;
  F.b(4, 3, 9, 34, 17, 11, c.wood, 0.08); F.b(4, 3, 11, 34, 4, 15, c.wood); F.b(4, 16, 11, 34, 17, 15, c.wood); F.b(4, 3, 11, 5, 17, 15, c.wood); F.b(33, 3, 11, 34, 17, 15, c.wood);
  F.b(34, 8, 10, 40, 10, 11, c.wood); // pull handle
  const heaps = [[0xD9382B, 'tom'], [0x5E9F3A, 'leaf'], [0x6B4A2F, 'pot'], [0x8B3A62, 'onion'], [0xF2EAD7, 'cauli'], [0xE8A21A, 'carrot']];
  heaps.forEach(([col, k], i) => {
    const cx = 9 + (i % 3) * 9, cy = 7 + Math.floor(i / 3) * 6;
    for (let dx = -3; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) { const d = Math.hypot(dx / 3.4, dy / 2.6); if (d <= 1) { const h = Math.round((1 - d) * 5) + 1; for (let z = 0; z < h; z++) F.s(cx + dx, cy + dy, 11 + z, sc(col, 0.88 + hs(cx + dx, cy + dy, z) * 0.24)); } }
  });
  for (const px of [6, 32]) for (const py of [4, 16]) F.b(px, py, 15, px + 1, py + 1, 33, c.wood); // umbrella poles
  tarpTop(F, 3, 36, 2, 19, 33, 0.35, c, o.striped);
  handCart(m, 1, 19, 20, 5); wheelPart; // wheels sit at the cart sides
  m.anchor('vendor_stand', [20, 18, 0]).anchor('customer_front', [20, 20, 0]);
  return variant.stamp(m, V);
}
function flowerStall(spec) {
  const V = variant.resolve('flower_stall', spec, { ...DEF, colors: { ...DEF.colors, tarp: 0xD97A2B } }), c = V.c, o = V.o;
  const m = new Model('flower_stall', [38, 20, 36], { kind: 'environment', role: 'vendor_stall', tags: ['vendor', 'flowers', 'stall'], generator: 'gen/ext/stalls.js#flowerStall@1' });
  const F = m.body;
  F.b(3, 4, 0, 35, 18, 10, c.wood, 0.1); F.b(3, 4, 10, 35, 18, 11, sc(c.wood, 1.15));
  for (let k = 0; k < 5; k++) { const x = 5 + k * 6; F.b(x, 6, 11, x + 5, 12, 16, [0x7A8FA6, 0x8E5B3C, 0x7A8FA6, 0x8E5B3C, 0x7A8FA6][k]); // buckets
    for (let dx = 0; dx < 5; dx++) for (let dy = 0; dy < 6; dy++) F.s(x + dx, 6 + dy, 16 + (hs(x + dx, dy, 2) > 0.5 ? 1 : 0), (k % 2 ? ROSE : MARIGOLD)[Math.floor(hs(x + dx, dy, 3) * 3)]); }
  for (let x = 4; x < 34; x += 2) { F.s(x, 14, 11, MARIGOLD[(x >> 1) % 3]); F.s(x, 14, 12, 0xF2EAD7); } // loose flowers on the table front
  for (const px of [3, 34]) F.b(px, 4, 11, px + 1, 5, 32, c.wood); for (const px of [3, 34]) F.b(px, 17, 11, px + 1, 18, 32, c.wood);
  F.b(3, 4, 31, 35, 5, 33, c.wood); // hanging bar
  for (let x = 6; x < 33; x += 4) for (let z = 17; z < 31; z++) F.s(x, 5, z, z % 3 ? MARIGOLD[(x >> 2) % 3] : 0xF2EAD7); // garlands
  tarpTop(F, 2, 36, 3, 19, 34, 0.25, c, o.striped);
  m.anchor('vendor_stand', [19, 3, 0]).anchor('customer_front', [19, 19, 0]);
  return variant.stamp(m, V);
}
function samosaStall(spec) {
  const V = variant.resolve('samosa_stall', spec, { ...DEF, colors: { ...DEF.colors, tarp: 0xC23B2E } }), c = V.c, o = V.o;
  const m = new Model('samosa_stall', [38, 22, 38], { kind: 'environment', role: 'vendor_stall', tags: ['vendor', 'street-food', 'samosa'], generator: 'gen/ext/stalls.js#samosaStall@1' });
  const F = m.body;
  F.b(3, 4, 0, 35, 20, 11, 0x8D9096, 0.06); F.b(3, 4, 11, 35, 20, 12, 0x5A5A60); // steel counter
  F.b(5, 14, 12, 21, 19, 21, 0xA5C6D8); F.c(6, 15, 13, 20, 18, 20); // glass display case
  for (let x = 7; x < 19; x += 3) for (let y = 15; y < 18; y += 2) { F.b(x, y, 13, x + 2, y + 1, 15, 0xD9A441); F.b(x, y, 15, x + 1, y + 1, 16, 0xE8C060); } // samosas
  F.b(24, 8, 12, 32, 16, 14, 0x24242A); F.ell(28, 12, 15.5, 4.2, 4.2, 2, (x, y, z) => z > 15 ? 0x3A2B24 : 0x1F1F22); // stove + kadhai
  F.b(25, 9, 16, 31, 15, 17, 0xE8A21A); for (let i = 0; i < 6; i++) F.s(26 + i, 10 + (i % 3) * 2, 17, 0xF08A1C); // oil + bubbling
  F.b(6, 6, 12, 10, 10, 20, 0xC23B2E); F.b(7, 7, 20, 9, 9, 22, 0x8D9096); // gas cylinder
  for (const px of [3, 34]) { F.b(px, 4, 12, px + 1, 5, 34, c.wood); F.b(px, 19, 12, px + 1, 20, 34, c.wood); }
  tarpTop(F, 2, 36, 2, 21, 35, 0.2, c, o.striped);
  F.b(8, 20, 28, 30, 21, 32, 0xF2EAD7); for (let x = 9; x < 29; x += 3) F.b(x, 20, 29, x + 2, 21, 31, 0x2A2118); // price board
  m.anchor('vendor_stand', [19, 6, 0]).anchor('customer_front', [19, 21, 0]);
  return variant.stamp(m, V);
}
function chaiStall(spec) {
  const V = variant.resolve('chai_stall', spec, { ...DEF, colors: { ...DEF.colors, tarp: 0x2F7D4F } }), c = V.c, o = V.o;
  const m = new Model('chai_stall', [38, 22, 36], { kind: 'environment', role: 'vendor_stall', tags: ['vendor', 'tea', 'tapri'], generator: 'gen/ext/stalls.js#chaiStall@1' });
  const F = m.body;
  F.b(3, 3, 0, 33, 19, 9, c.wood, 0.1); F.b(3, 3, 9, 33, 19, 10, sc(c.wood, 1.2));
  F.b(8, 8, 10, 16, 14, 12, 0x24242A); F.b(9, 9, 12, 15, 13, 17, 0xB0B4BA); F.b(15, 10, 14, 18, 12, 15, 0xB0B4BA); F.b(10, 10, 17, 14, 12, 18, 0x24242A); // kettle on stove
  for (let k = 0; k < 6; k++) { F.b(22 + k, 14, 10, 23 + k, 15, 13, 0xA5C6D8); F.b(22 + k, 14, 12, 23 + k, 15, 13, 0xC8892E); } // chai glasses
  for (let k = 0; k < 3; k++) { F.b(6 + k * 5, 15, 10, 10 + k * 5, 18, 16, 0xD8D8D4); F.b(6 + k * 5, 15, 16, 10 + k * 5, 18, 17, 0xE8A21A); } // biscuit jars
  F.b(4, 19, 0, 30, 22, 6, 0x6B4F3A); F.b(4, 19, 6, 30, 22, 7, 0x8E6A44); // bench in front
  for (const px of [3, 33]) { F.b(px, 3, 10, px + 1, 4, 32, c.wood); F.b(px, 18, 10, px + 1, 19, 32, c.wood); }
  tarpTop(F, 2, 35, 2, 22, 33, 0.3, c, o.striped);
  F.b(10, 21, 24, 26, 22, 30, 0xF2EAD7); F.b(12, 21, 26, 24, 22, 28, 0x7A2530);
  m.anchor('vendor_stand', [18, 6, 0]).anchor('customer_front', [18, 22, 0]);
  return variant.stamp(m, V);
}
function paniPuriCart(spec) {
  const V = variant.resolve('panipuri_cart', spec, { ...DEF, colors: { ...DEF.colors, tarp: 0xE8A21A } }), c = V.c, o = V.o;
  const m = new Model('panipuri_cart', [32, 20, 34], { kind: 'environment', role: 'vendor_stall', tags: ['vendor', 'street-food', 'panipuri'], generator: 'gen/ext/stalls.js#paniPuriCart@1' });
  const F = m.body;
  F.b(4, 4, 9, 28, 16, 11, c.wood, 0.08); F.b(4, 4, 11, 28, 16, 20, 0xC8892E, 0.06);
  F.b(6, 14, 20, 26, 15, 22, 0xA5C6D8); F.b(6, 5, 20, 26, 6, 22, 0xA5C6D8); F.b(6, 5, 20, 7, 15, 22, 0xA5C6D8); F.b(25, 5, 20, 26, 15, 22, 0xA5C6D8); // glass box rim
  for (let x = 8; x < 25; x += 2) for (let y = 7; y < 14; y += 2) F.b(x, y, 20, x + 1, y + 1, 22, 0xE8B84A); // puris
  F.ell(10, 9, 14.5, 4, 4, 3.5, (x, y, z) => z > 16 ? null : 0xA8553A); F.ell(20, 9, 14.5, 4, 4, 3.5, (x, y, z) => z > 16 ? null : 0xA8553A); // matkas
  F.b(18, 4, 12, 22, 8, 14, 0xD8D8D4); F.b(8, 4, 12, 12, 8, 14, 0x6B8F4A);
  for (const px of [4, 27]) for (const py of [4, 15]) F.b(px, py, 22, px + 1, py + 1, 32, c.wood);
  tarpTop(F, 3, 29, 3, 17, 32, 0.4, c, o.striped);
  handCart(m, 2, 18, 16, 5); 
  m.anchor('vendor_stand', [16, 18, 0]).anchor('customer_front', [16, 20, 0]);
  return variant.stamp(m, V);
}
module.exports = { vegCart, flowerStall, samosaStall, chaiStall, paniPuriCart };
