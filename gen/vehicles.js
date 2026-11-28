'use strict';
const { Model, sc } = require('../src/voxkit');
const variant = require('../src/variant');

// All vehicles face +x. Wheels are separate parts (axis y) so the game can spin them.
function wheelPart(m, name, uc, wc, v0, v1, r, tire, hub) {
  const s = 2 * r + 1;
  const g = m.part(name, [s, v1 - v0, s], [uc - r, v0, wc - r], [uc + 0.5, (v0 + v1) / 2, wc + 0.5], 'y');
  g.wheel(r, r, 0, v1 - v0, r, tire, hub);
  return g;
}

const DEF_BIKE = {
  colors: { bike: 0xE2531F, tank: 0xFF8A5C, seat: 0x1F1F22, plate: 0xE8C23A, bag: 0xE8A21A, jacket: 0x2E5E8C, pants: 0x2A3550, helmet: 0xF5F0E6, visor: 0x2A3A4A, tail: 0xE03030, stripe: 0xFFFFFF, cargo: 0x9C6B3A },
  opts: { bag: true, cargo: 'none', stripe: false, scuffs: 0 },
  enums: { cargo: ['none', 'crate', 'sacks', 'tall_crate'], bag: [true, false], stripe: [true, false] },
  ranges: { scuffs: [0, 1] },
};
function bikeRider(spec) {
  const V = variant.resolve('bike_rider', spec, DEF_BIKE), c = V.c, o = V.o;
  const m = new Model('bike_rider', [28, 6, 26], { kind: 'vehicle', role: 'player', tags: ['two-wheeler', 'rider'], generator: 'gen/vehicles.js#bikeRider@1' });
  const F = m.body, T = 0x1B1B1D, S2 = 0xB0B4BA, J = c.jacket, Pn = c.pants;
  wheelPart(m, 'wheel_front', 21, 4, 2, 4, 4, T, S2);
  wheelPart(m, 'wheel_rear', 5, 4, 2, 4, 4, T, S2);
  F.b(9, 1, 4, 16, 5, 9, 0x3C3C40); F.b(10, 0, 5, 14, 1, 8, S2); F.b(10, 5, 5, 14, 6, 8, S2);
  F.b(12, 1, 9, 19, 5, 12, c.bike, 0.05); F.b(13, 2, 11, 18, 4, 12, c.tank);
  F.b(5, 1, 9, 12, 5, 10, c.seat); F.b(1, 1, 9, 6, 5, 10, c.bike); F.b(0, 2, 9, 1, 4, 10, c.tail);
  F.L(21, 2, 4, 19, 2, 12, 1, 0x9A9EA4); F.L(21, 3, 4, 19, 3, 12, 1, 0x9A9EA4);
  F.b(20, 1, 11, 22, 5, 13, 0xFFF0A8); F.b(17, 0, 13, 19, 6, 14, 0x2E2E32); F.b(1, 5, 3, 10, 6, 5, S2); F.b(0, 1, 6, 1, 5, 8, c.plate);
  if (o.bag) F.b(5, 0, 11, 8, 6, 17, c.bag); // delivery backpack
  F.L(8, 1, 10, 13, 1, 17, 4, J); F.L(13, 1, 16, 15, 1, 18, 3, J); F.L(14, 0, 17, 18, 0, 14, 1, J); F.L(14, 5, 17, 18, 5, 14, 1, J);
  F.L(8, 1, 9, 13, 1, 8, 2, Pn); F.L(8, 3, 9, 13, 3, 8, 2, Pn); F.L(13, 1, 8, 12, 1, 4, 2, Pn); F.L(13, 3, 8, 12, 3, 4, 2, Pn);
  F.b(11, 1, 3, 14, 3, 4, 0x25252A); F.b(11, 3, 3, 14, 5, 4, 0x25252A);
  for (let du = -3; du <= 3; du++) for (let dv = -3; dv <= 3; dv++) for (let dw = -3; dw <= 3; dw++) {
    const d = (du / 3.1) ** 2 + (dv / 3) ** 2 + (dw / 3.3) ** 2;
    if (d <= 1) F.s(15 + du, 2 + dv, 21 + dw, (du >= 2 && dw <= 1 && dw >= -1) ? c.visor : c.helmet); // helmet + visor
  }
  // --- variant-only additions (never run for the default spec) ---
  if (o.stripe) F.b(12, 2, 11, 19, 3, 12, c.stripe);
  if (o.cargo === 'crate') { F.b(0, 0, 10, 5, 6, 15, c.cargo, 0.08); F.b(0, 0, 12, 5, 6, 13, sc(c.cargo, 0.7)); }
  if (o.cargo === 'tall_crate') { F.b(0, 0, 10, 5, 6, 21, c.cargo, 0.08); for (const z of [13, 17]) F.b(0, 0, z, 5, 6, z + 1, sc(c.cargo, 0.7)); }
  if (o.cargo === 'sacks') { F.b(0, 0, 10, 5, 3, 17, 0xD9CBA8, 0.1); F.b(0, 3, 10, 5, 6, 15, sc(0xD9CBA8, 0.9), 0.1); }
  if (o.scuffs > 0) { const n = Math.round(o.scuffs * 5); variant.scuff(F, V.rng, 12, 19, 1, 9, 12, n, 0.72); variant.scuff(F, V.rng, 12, 19, 4, 9, 12, n, 0.72); }
  m.anchor('front', [27, 3, 0]).anchor('seat', [8, 3, 10]).anchor('headlight', [22, 3, 12])
    .anchor('wheel_front_axle', [21.5, 3, 4.5]).anchor('wheel_rear_axle', [5.5, 3, 4.5])
    .anchor('handlebar', [18, 3, 13]).anchor('rider_head', [15, 2.5, 21]).anchor('contact_front', [21.5, 3, 0]).anchor('contact_rear', [5.5, 3, 0]);
  return variant.stamp(m, V);
}

const DEF_AUTO = {
  colors: { yellow: 0xE6B422, black: 0x24242A, glass: 0x7FA3B8, glassHi: 0xA5C6D8, seat: 0x7A2530, stripe: 0x2F8F5B, driverShirt: 0xB9A67C, driverSkin: 0xB67E57, driverCap: 0xD8D2C0, lamp: 0xFFF0A8, tail: 0xE03030, passenger: 0xC23B6F, passengerSkin: 0xA8704E, luggage: 0x8A6A44 },
  opts: { stripe: true, passenger: false, luggage: 'none', scuffs: 0 },
  enums: { luggage: ['none', 'bags', 'boxes'], stripe: [true, false], passenger: [true, false] },
  ranges: { scuffs: [0, 1] },
};
function autoRickshaw(spec) {
  const V = variant.resolve('auto_rickshaw', spec, DEF_AUTO), c = V.c, o = V.o;
  const extra = o.luggage !== 'none' ? 6 : 0;
  const m = new Model('auto_rickshaw', [40, 19, 28 + extra], { kind: 'vehicle', role: 'npc', tags: ['three-wheeler'], generator: 'gen/vehicles.js#autoRickshaw@1' });
  const F = m.body, Y = c.yellow, K = c.black, G = c.glass, T = 0x1B1B1D, S2 = 0xB0B4BA;
  wheelPart(m, 'wheel_front', 34, 5, 8, 11, 5, T, S2);
  wheelPart(m, 'wheel_rear_l', 8, 5, 0, 3, 5, T, S2);
  wheelPart(m, 'wheel_rear_r', 8, 5, 16, 19, 5, T, S2);
  F.b(3, 2, 5, 33, 17, 7, K); F.b(2, 1, 7, 28, 18, 15, Y, 0.06); F.c(4, 3, 9, 22, 16, 15);
  F.b(6, 4, 9, 12, 15, 13, c.seat); F.b(3, 3, 13, 6, 16, 19, c.seat);
  for (let u = 28; u < 38; u++) { const t = (u - 28) / 9, a = Math.round(3 + t * 5), b = Math.round(16 - t * 5), h = Math.round(14 - t * 4); F.b(u, a, 5, u + 1, b, h, Y, 0.06); }
  for (let w = 15; w < 25; w++) { const u = 27 + Math.round((w - 15) * 0.35); F.b(u, 4, w, u + 2, 15, w + 1, w > 21 ? c.glassHi : G); F.b(u, 3, w, u + 2, 4, w + 1, K); F.b(u, 15, w, u + 2, 16, w + 1, K); }
  F.b(1, 1, 25, 29, 18, 27, K, 0.05); F.b(2, 1, 15, 4, 3, 25, K); F.b(2, 16, 15, 4, 18, 25, K); F.b(26, 2, 15, 28, 4, 25, K); F.b(26, 15, 15, 28, 17, 25, K); F.b(1, 3, 15, 3, 16, 25, K);
  if (o.stripe) { F.b(4, 1, 11, 27, 2, 12, c.stripe); F.b(4, 17, 11, 27, 18, 12, c.stripe); }
  F.b(17, 6, 9, 21, 13, 17, c.driverShirt); F.b(17, 7, 17, 21, 12, 21, c.driverSkin); F.b(17, 7, 20, 21, 12, 22, c.driverCap);
  F.b(20, 4, 13, 25, 6, 14, c.driverShirt); F.b(20, 12, 13, 25, 14, 14, c.driverShirt); F.b(25, 3, 14, 26, 15, 15, 0x2A2A2D); F.b(25, 8, 9, 26, 10, 14, 0x2A2A2D);
  F.b(37, 7, 8, 38, 11, 10, c.lamp); F.b(1, 3, 9, 2, 5, 10, c.tail); F.b(1, 13, 9, 2, 15, 10, c.tail);
  // --- variant-only additions ---
  if (o.passenger) { F.b(7, 6, 13, 11, 13, 20, c.passenger); F.ell(9, 9.5, 22, 2, 2.5, 2.3, () => c.passengerSkin); }
  if (o.luggage === 'bags') { F.b(4, 4, 27, 12, 14, 32, c.luggage, 0.1); F.b(14, 5, 27, 22, 13, 31, sc(c.luggage, 0.85), 0.1); }
  if (o.luggage === 'boxes') { F.b(3, 3, 27, 26, 16, 33, c.luggage, 0.08); F.b(10, 3, 27, 11, 16, 33, K); F.b(18, 3, 27, 19, 16, 33, K); }
  if (o.scuffs > 0) { const n = Math.round(o.scuffs * 6); variant.scuff(F, V.rng, 3, 28, 1, 7, 15, n, 0.75); variant.scuff(F, V.rng, 3, 28, 17, 7, 15, n, 0.75); }
  m.anchor('front', [39, 9.5, 0]).anchor('driver_seat', [19, 9.5, 9]).anchor('passenger_seat', [9, 9.5, 13])
    .anchor('headlight', [37.5, 9, 9]).anchor('wheel_front_axle', [34.5, 9.5, 5.5]).anchor('wheel_rear_axle', [8.5, 9.5, 5.5]);
  return variant.stamp(m, V);
}

const DEF_HATCH = {
  colors: { paint: 0xE6E2D6, glass: 0x7FA3B8, glassHi: 0x9CC0D4, glassBack: 0x5F8196, trim: 0x45474C, lamp: 0xFFF3C4, grille: 0x25262A, tail: 0xD83030, dust: 0xC9C0AA, stripe: 0x1F1F22, cargo: 0x8A6A44, rack: 0x2E2E32 },
  opts: { rack: false, load: 'none', stripe: false, dents: 0, dust: 0.2 },
  enums: { load: ['none', 'sacks', 'boxes'], rack: [true, false], stripe: [true, false] },
  ranges: { dents: [0, 1], dust: [0, 0.6] },
};
function hatchback(spec) {
  const V = variant.resolve('hatchback_car', spec, DEF_HATCH), c = V.c, o = V.o;
  const extra = o.load !== 'none' ? 7 : o.rack ? 3 : 0;
  const m = new Model('hatchback_car', [52, 22, 20 + extra], { kind: 'vehicle', role: 'npc', tags: ['four-wheeler', 'car'], generator: 'gen/vehicles.js#hatchback@1' });
  const F = m.body, P = c.paint, G = c.glass, T = 0x1B1B1D, S2 = 0xB0B4BA;
  F.b(1, 0, 4, 51, 22, 11, P, 0.04);
  for (const uc of [9, 42]) for (let du = -7; du <= 7; du++) for (let dw = -7; dw <= 7; dw++)
    if (Math.hypot(du, dw - 1) <= 6.4) for (let v = 0; v < 5; v++) { F.k(uc + du, v, 5 + dw); F.k(uc + du, 21 - v, 5 + dw); }
  for (let w = 11; w < 20; w++) {
    const r = 14 + Math.round((w - 11) * 0.7), f = 40 - Math.round((w - 11) * 1.3);
    F.b(r, 1, w, f, 21, w + 1, P, 0.04);
    if (w >= 12 && w <= 17) for (let u = r + 2; u < f - 1; u++) if (u < 25 || u > 27) { const gc = w >= 16 ? c.glassHi : G; F.s(u, 1, w, gc); F.s(u, 20, w, gc); }
    if (w <= 18) for (let v = 3; v < 19; v++) { F.s(f - 2, v, w, w >= 16 ? c.glassHi : G); F.s(f - 1, v, w, G); F.s(r, v, w, c.glassBack); }
  }
  for (const [a, b] of [[1, 5], [17, 21]]) { wheelPart(m, 'wheel_front_' + (a < 10 ? 'l' : 'r'), 42, 5, a, b, 5, T, S2); wheelPart(m, 'wheel_rear_' + (a < 10 ? 'l' : 'r'), 9, 5, a, b, 5, T, S2); }
  F.b(50, 2, 4, 51, 20, 6, c.trim); F.b(50, 2, 7, 51, 6, 9, c.lamp); F.b(50, 16, 7, 51, 20, 9, c.lamp); F.b(50, 7, 6, 51, 15, 8, c.grille);
  F.b(1, 2, 8, 2, 6, 10, c.tail); F.b(1, 16, 8, 2, 20, 10, c.tail); F.b(31, 0, 13, 33, 1, 15, P); F.b(31, 21, 13, 33, 22, 15, P);
  F.b(1, 0, 4, 51, 1, 6, c.dust, o.dust); F.b(1, 21, 4, 51, 22, 6, c.dust, o.dust); // road dust on the sills
  // --- variant-only additions ---
  if (o.stripe) { F.b(20, 9, 19, 30, 13, 20, c.stripe); F.b(33, 9, 10, 51, 13, 11, c.stripe); F.b(1, 9, 10, 14, 13, 11, c.stripe); }
  if (o.rack || o.load !== 'none') {
    F.b(20, 1, 20, 30, 2, 21, c.rack); F.b(20, 19, 20, 30, 20, 21, c.rack); F.b(21, 1, 20, 22, 20, 21, c.rack); F.b(28, 1, 20, 29, 20, 21, c.rack);
  }
  if (o.load === 'sacks') { F.b(21, 3, 21, 29, 10, 25, 0xD9CBA8, 0.1); F.b(21, 10, 21, 29, 18, 24, sc(0xD9CBA8, 0.9), 0.1); }
  if (o.load === 'boxes') { F.b(21, 2, 21, 29, 19, 27, c.cargo, 0.08); F.b(24, 2, 21, 25, 19, 27, 0x2A2A2D); }
  if (o.dents > 0) {
    const n = Math.round(o.dents * 6);
    variant.dent(F, V.rng, 10, 46, 0, 1, 5, 10, n); variant.dent(F, V.rng, 10, 46, 21, -1, 5, 10, n);
    variant.scuff(F, V.rng, 3, 48, 0, 5, 10, n * 2, 0.7); variant.scuff(F, V.rng, 3, 48, 21, 5, 10, n * 2, 0.7);
  }
  m.anchor('front', [51, 11, 0]).anchor('driver_seat', [24, 5, 8]).anchor('headlight_l', [50, 4, 8]).anchor('headlight_r', [50, 18, 8])
    .anchor('wheel_front_axle', [42.5, 11, 5.5]).anchor('wheel_rear_axle', [9.5, 11, 5.5]);
  return variant.stamp(m, V);
}

module.exports = { bikeRider, autoRickshaw, hatchback, DEFAULTS: { bike_rider: DEF_BIKE, auto_rickshaw: DEF_AUTO, hatchback_car: DEF_HATCH } };
