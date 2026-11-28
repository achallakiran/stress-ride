'use strict';
const { Model, hs, sc, variant, wheelPart, cylX, rider } = require('./util');
// More road vehicles. All face +x, wheels are separate parts (axis y). Movement numbers live in data/mobility_profiles.json, not here.
const T = 0x1B1B1D, S2 = 0xB0B4BA, GL = 0x7FA3B8, K = 0x24242A;
const meta = (kind, tags, fn, prof) => ({ kind: 'vehicle', role: 'npc', tags, generator: 'gen/ext/vehicles2.js#' + fn + '@1', mobilityProfile: prof });
const DEF_BODY = { colors: { body: 0, trim: 0, accent: 0, glass: GL }, opts: {} };
const mk = (kind, spec, c) => variant.resolve(kind, spec, { colors: { ...DEF_BODY.colors, ...c }, opts: {} });

function jeep(spec) {
  const V = mk('jeep', spec, { body: 0x6B7B4B, trim: 0xE9E3D2, accent: 0xB0B4BA }), c = V.c;
  const m = new Model('jeep', [48, 22, 28], meta('vehicle', ['four-wheeler', 'jeep', '4x4'], 'jeep', 'jeep'));
  const F = m.body;
  for (const [n, u, a, b] of [['wheel_front_l', 37, 1, 5], ['wheel_front_r', 37, 17, 21], ['wheel_rear_l', 10, 1, 5], ['wheel_rear_r', 10, 17, 21]]) wheelPart(m, n, u, 6, a, b, 6);
  F.b(3, 2, 8, 46, 20, 11, c.body, 0.05);                       // chassis + floor
  F.b(30, 1, 11, 46, 21, 17, c.body, 0.05); F.b(46, 3, 13, 47, 19, 16, c.accent); // bonnet + grille
  F.b(44, 2, 17, 46, 6, 19, 0xFFF0A8); F.b(44, 16, 17, 46, 20, 19, 0xFFF0A8);   // headlamps on the fenders
  F.b(28, 1, 11, 31, 21, 21, c.body); F.b(28, 3, 21, 30, 19, 26, c.glass);        // windscreen
  F.b(6, 1, 11, 28, 2, 16, c.body); F.b(6, 20, 11, 28, 21, 16, c.body);          // low doors
  F.b(8, 4, 11, 14, 18, 15, 0x2A2A2D); F.b(18, 4, 11, 24, 18, 14, 0x2A2A2D);     // seats
  F.b(6, 1, 25, 30, 21, 27, c.trim); for (const [x, y] of [[7, 2], [7, 19], [28, 2], [28, 19]]) F.b(x, y, 16, x + 1, y + 1, 25, c.trim); // roof + pillars
  F.b(2, 4, 11, 4, 18, 17, c.body); F.b(1, 7, 12, 3, 15, 16, K); F.b(0, 8, 13, 2, 14, 15, 0x3A3A3E); // tailgate + spare wheel
  F.b(1, 3, 9, 2, 6, 10, 0xE03030); F.b(1, 16, 9, 2, 19, 10, 0xE03030);
  m.anchor('front', [47, 11, 0]).anchor('driver_seat', [20, 6, 12]).anchor('wheel_front_axle', [37.5, 11, 6.5]).anchor('wheel_rear_axle', [10.5, 11, 6.5]);
  return variant.stamp(m, V);
}
function sixWheel(m, xFront, xRear1, xRear2, y1) {
  for (const [n, u, a, b, r] of [['wheel_front_l', xFront, 0, 4, 6], ['wheel_front_r', xFront, y1 - 4, y1, 6]]) wheelPart(m, n, u, 6, a, b, r);
  for (const [i, u] of [[1, xRear1], [2, xRear2]]) { wheelPart(m, 'wheel_rear' + i + '_l', u, 6, 0, 4, 6); wheelPart(m, 'wheel_rear' + i + '_r', u, 6, y1 - 4, y1, 6); }
}
function waterTanker(spec) {
  const V = mk('water_tanker', spec, { body: 0x2F5F8F, trim: 0xE9E3D2, accent: 0xE8C23A }), c = V.c;
  const m = new Model('water_tanker', [86, 24, 36], meta('vehicle', ['truck', 'water-tanker', 'heavy'], 'waterTanker', 'water_tanker'));
  const F = m.body; sixWheel(m, 72, 18, 29, 24);
  F.b(2, 3, 8, 86, 21, 12, 0x3A3A3E);                                          // chassis
  F.b(64, 1, 12, 86, 23, 30, c.trim, 0.04); F.b(64, 1, 12, 86, 23, 17, c.body); F.b(84, 2, 20, 86, 22, 27, c.glass); // cab + windscreen
  F.b(66, 0, 22, 78, 1, 27, c.glass); F.b(66, 23, 22, 78, 24, 27, c.glass); F.b(85, 3, 14, 86, 21, 16, 0x45474C); F.b(85, 3, 18, 86, 7, 20, 0xFFF3C4); F.b(85, 17, 18, 86, 21, 20, 0xFFF3C4);
  cylX(F, 4, 62, 12, 22, 10.4, c.body, 0.05);                                  // tank
  cylX(F, 4, 62, 12, 22, 10.4, c.body, 0.05); for (const x of [8, 20, 32, 44, 56]) cylX(F, x, x + 2, 12, 22, 10.8, 0x8D9096);  // bands
  F.b(28, 10, 32, 36, 14, 34, 0x8D9096); F.b(30, 11, 34, 34, 13, 35, 0x4A4A50); // filler hatch
  F.b(4, 1, 20, 62, 2, 21, c.accent); F.b(4, 22, 20, 62, 23, 21, c.accent);     // stripe on both flanks
  F.b(2, 8, 8, 6, 16, 11, 0x24242A); F.b(3, 9, 12, 5, 15, 16, 0x24242A);         // rear hose box
  F.b(1, 4, 10, 2, 7, 12, 0xE03030); F.b(1, 17, 10, 2, 20, 12, 0xE03030);
  m.anchor('front', [85, 12, 0]).anchor('driver_seat', [74, 7, 14]).anchor('wheel_front_axle', [72.5, 12, 6.5]).anchor('wheel_rear_axle', [23.5, 12, 6.5]);
  return variant.stamp(m, V);
}
function truck(spec) {
  const V = mk('truck', spec, { body: 0xD97A2B, trim: 0x2F5F8F, accent: 0xE8C23A }), c = V.c;
  const m = new Model('truck', [86, 24, 40], meta('vehicle', ['truck', 'lorry', 'heavy'], 'truck', 'truck'));
  const F = m.body; sixWheel(m, 74, 18, 29, 24);
  F.b(2, 3, 8, 86, 21, 12, 0x3A3A3E);
  F.b(66, 1, 12, 86, 23, 30, c.trim); F.b(66, 1, 12, 86, 23, 17, c.accent); F.b(84, 2, 20, 86, 22, 27, c.glass); F.b(86, 3, 14, 87, 21, 16, 0x45474C);   // painted cab
  F.b(66, 0, 22, 78, 1, 27, c.glass); F.b(66, 23, 22, 78, 24, 27, c.glass); F.b(66, 1, 30, 86, 23, 32, c.accent); // cab roof visor
  for (let x = 67; x < 85; x += 3) F.b(x, 0, 17, x + 1, 1, 21, c.body);               // painted flourishes
  F.b(2, 1, 12, 64, 23, 14, c.body);                                                    // deck
  for (const y of [1, 22]) { F.b(2, y, 14, 64, y + 1, 26, c.body, 0.06); for (let x = 4; x < 64; x += 4) F.b(x, y, 14, x + 1, y + 1, 26, sc(c.body, 0.75)); F.b(2, y, 24, 64, y + 1, 26, c.trim); } // side boards
  F.b(2, 1, 14, 3, 23, 26, c.body); F.b(63, 1, 14, 64, 23, 28, c.body);
  for (let x = 5; x < 60; x += 6) for (let y = 3; y < 21; y += 6) F.b(x, y, 14, x + 5, y + 5, 20 + Math.floor(hs(x, y, 5) * 4), 0xD9CBA8, 0.1); // sacks load
  F.b(1, 4, 10, 2, 8, 12, 0xE03030); F.b(1, 16, 10, 2, 20, 12, 0xE03030); F.b(66, 9, 33, 70, 15, 36, c.accent);
  m.anchor('front', [86, 12, 0]).anchor('driver_seat', [76, 7, 14]).anchor('wheel_front_axle', [74.5, 12, 6.5]).anchor('wheel_rear_axle', [23.5, 12, 6.5]);
  return variant.stamp(m, V);
}
function bus(spec) {
  const V = mk('bus', spec, { body: 0x2F5F8F, trim: 0xF2EAD7, accent: 0xE8C23A }), c = V.c;
  const m = new Model('bus', [106, 24, 42], meta('vehicle', ['bus', 'public-transport', 'heavy'], 'bus', 'bus'));
  const F = m.body;
  for (const [n, u, a, b] of [['wheel_front_l', 84, 0, 4], ['wheel_front_r', 84, 20, 24], ['wheel_rear_l', 22, 0, 4], ['wheel_rear_r', 22, 20, 24]]) wheelPart(m, n, u, 6, a, b, 6);
  F.b(3, 1, 8, 105, 23, 38, c.trim, 0.03); F.b(3, 1, 8, 105, 23, 18, c.body, 0.03);        // body, coloured skirt
  F.b(3, 1, 18, 105, 23, 20, c.accent);
  for (const y of [0, 23]) F.b(8, y, 22, 102, y + 1, 33, c.glass);                          // window band
  for (const y of [0, 23]) for (let x = 14; x < 100; x += 12) F.b(x, y, 22, x + 1, y + 1, 33, c.trim);
  F.b(104, 3, 22, 106, 21, 34, c.glass); F.b(104, 6, 35, 106, 18, 38, 0x1F1F22); F.b(105, 7, 36, 106, 17, 37, 0xE8A21A); // windscreen + destination board
  F.b(104, 3, 10, 106, 7, 13, 0xFFF3C4); F.b(104, 17, 10, 106, 21, 13, 0xFFF3C4); F.b(104, 4, 8, 106, 20, 10, 0x45474C);
  F.b(2, 4, 24, 4, 20, 34, c.glass); F.b(1, 4, 10, 3, 8, 13, 0xE03030); F.b(1, 16, 10, 3, 20, 13, 0xE03030);
  F.b(3, 1, 38, 105, 23, 40, 0xD8D8D4); F.b(40, 6, 40, 52, 18, 42, 0xB0B4BA);               // roof + vent
  F.b(88, 23, 8, 96, 24, 21, K);                                                            // door
  m.anchor('front', [105, 12, 0]).anchor('driver_seat', [96, 6, 10]).anchor('wheel_front_axle', [84.5, 12, 6.5]).anchor('wheel_rear_axle', [22.5, 12, 6.5]);
  return variant.stamp(m, V);
}
function tractorTrolley(spec) {
  const V = mk('tractor_trolley', spec, { body: 0xC23B2E, trim: 0x2F7D4F, accent: 0xE8C23A }), c = V.c;
  const m = new Model('tractor_trolley', [92, 22, 38], meta('vehicle', ['tractor', 'trolley', 'articulated', 'farm'], 'tractorTrolley', 'tractor_trolley'));
  const F = m.body;
  for (const [n, u, a, b, r] of [['wheel_rear_l', 62, 0, 5, 9], ['wheel_rear_r', 62, 17, 22, 9], ['wheel_front_l', 84, 2, 5, 5], ['wheel_front_r', 84, 17, 20, 5], ['trolley_wheel_l', 16, 0, 3, 6], ['trolley_wheel_r', 16, 19, 22, 6]]) wheelPart(m, n, u, r, a, b, r);
  F.b(52, 6, 12, 90, 16, 17, c.body, 0.05); F.b(70, 5, 17, 90, 17, 25, c.body, 0.05); F.b(88, 6, 18, 91, 16, 22, 0x8D9096); F.b(88, 6, 25, 90, 9, 27, 0xFFF3C4); F.b(88, 13, 25, 90, 16, 27, 0xFFF3C4); // chassis, engine, hood, grille, lamps
  F.b(54, 6, 17, 68, 16, 21, c.body); F.b(56, 8, 21, 62, 14, 22, K); F.b(60, 8, 22, 61, 14, 26, K); // seat + backrest
  F.b(66, 10, 21, 69, 12, 29, K); F.b(64, 8, 29, 71, 14, 30, K);                                      // steering
  F.b(78, 15, 25, 80, 17, 36, 0x4A4A50); F.b(77, 14, 36, 81, 18, 37, 0x3A3A3E);                       // exhaust pipe
  F.b(54, 4, 18, 70, 6, 24, c.body); F.b(54, 16, 18, 70, 18, 24, c.body);                             // rear mudguards (over the big wheels)
  F.b(40, 10, 12, 54, 12, 14, 0x4A4A50); F.b(40, 8, 12, 42, 14, 14, 0x4A4A50);                        // drawbar to the trolley
  F.b(2, 1, 11, 42, 21, 13, c.trim); for (const y of [1, 20]) F.b(2, y, 13, 42, y + 1, 20, c.trim); F.b(2, 1, 13, 3, 21, 20, c.trim); F.b(41, 1, 13, 42, 21, 20, c.trim); // trolley bed + sides
  for (let x = 4; x < 40; x++) for (let y = 3; y < 19; y++) { const h = 6 + Math.floor(hs(x >> 1, y >> 1, 9) * 6) + Math.round(5 * (1 - Math.hypot((x - 22) / 18, (y - 11) / 8))); for (let z = 13; z < 13 + Math.max(1, h); z++) F.s(x, y, z, sc(0xD2B24A, 0.85 + hs(x, y, z) * 0.3)); } // hay/sugarcane heap
  m.anchor('front', [91, 11, 0]).anchor('driver_seat', [58, 11, 22]).anchor('hitch', [41, 11, 13]).anchor('wheel_rear_axle', [62.5, 11, 9.5]).anchor('wheel_front_axle', [84.5, 11, 5.5]);
  return variant.stamp(m, V);
}

// Two-wheelers with riders ------------------------------------------------------------------
function thinWheel(m, name, uc, wc, v, r) {
  const s = 2 * r + 1, g = m.part(name, [s, 1, s], [uc - r, v, wc - r], [uc + 0.5, v + 0.5, wc + 0.5], 'y');
  for (let du = -r; du <= r; du++) for (let dw = -r; dw <= r; dw++) { const d = Math.hypot(du, dw); if (d <= r + 0.3 && d > r - 1) g.s(uc - uc + r + du, 0, r + dw, 0x24242A); else if (d <= 1.2) g.s(r + du, 0, r + dw, S2); else if (d < r - 1 && (Math.abs(du) <= 0 || Math.abs(dw) <= 0 || Math.abs(Math.abs(du) - Math.abs(dw)) < 0.5) && hs(du, dw, 1) > 0.3) g.s(r + du, 0, r + dw, 0xB0B4BA); }
}
function bicycle(spec) {
  const V = variant.resolve('bicycle', spec, { colors: { frame: 0x2F6FB2, shirt: 0xE9E3D2, pants: 0x3A4258, skin: 0xB67E57, hair: 0x1E1713 }, opts: {} }), c = V.c;
  const m = new Model('bicycle', [28, 6, 26], meta('vehicle', ['two-wheeler', 'bicycle', 'human-powered'], 'bicycle', 'bicycle'));
  const F = m.body;
  thinWheel(m, 'wheel_front', 22, 5, 2, 5); thinWheel(m, 'wheel_rear', 5, 5, 2, 5);
  F.L(5, 3, 5, 13, 3, 6, 1, c.frame); F.L(13, 3, 6, 22, 3, 5, 1, c.frame); F.L(13, 3, 6, 10, 3, 14, 1, c.frame); F.L(10, 3, 14, 20, 3, 13, 1, c.frame); F.L(20, 3, 13, 22, 3, 5, 1, c.frame); F.L(5, 3, 5, 10, 3, 14, 1, c.frame); // frame
  F.b(8, 2, 14, 13, 5, 15, 0x1F1F22); F.b(18, 1, 14, 21, 5, 15, 0x3A3A3E); // saddle + handlebar
  const cr = m.part('crank', [5, 4, 5], [11, 1, 2], [13.5, 3, 4.5], 'y'); cr.b(0, 1, 2, 5, 2, 3, 0x4A4A50); cr.b(0, 0, 2, 1, 1, 3, 0x1F1F22); cr.b(4, 2, 2, 5, 3, 3, 0x1F1F22);
  rider(F, 11, 3, 14, { ...c, helmet: null }); F.b(16, 0, 19, 20, 1, 20, c.shirt); F.b(16, 5, 19, 20, 6, 20, c.shirt);
  m.anchor('seat', [11, 3, 14]).anchor('wheel_front_axle', [22.5, 3, 5.5]).anchor('wheel_rear_axle', [5.5, 3, 5.5]).anchor('contact_front', [22.5, 3, 0]).anchor('contact_rear', [5.5, 3, 0]);
  return variant.stamp(m, V);
}
function scooter(spec) {
  const V = variant.resolve('scooter', spec, { colors: { body: 0xE8E2D2, seat: 0x1F1F22, shirt: 0xB84A2E, pants: 0x3A4258, skin: 0xA8704E, helmet: 0xD83030, hair: 0x1E1713 }, opts: {} }), c = V.c;
  const m = new Model('scooter', [30, 8, 28], meta('vehicle', ['two-wheeler', 'scooter'], 'scooter', 'scooter'));
  const F = m.body;
  wheelPart(m, 'wheel_front', 24, 4, 3, 5, 4, T, S2); wheelPart(m, 'wheel_rear', 6, 4, 3, 5, 4, T, S2);
  F.b(2, 1, 5, 11, 7, 12, c.body, 0.05); F.b(10, 2, 4, 21, 6, 6, c.body); F.b(19, 1, 5, 23, 7, 15, c.body); F.b(21, 2, 14, 25, 6, 17, c.body); // rear cowl, floor board, leg shield, headset
  F.b(3, 1, 12, 11, 7, 14, c.seat); F.b(21, 0, 16, 23, 8, 17, 0x2E2E32); F.b(24, 2, 13, 26, 6, 15, 0xFFF0A8); F.b(0, 2, 7, 2, 6, 9, 0xE03030); F.L(24, 3, 3, 22, 3, 14, 1, 0x9A9EA4);
  rider(F, 8, 4, 14, c); F.b(11, 1, 14, 15, 7, 15, c.pants);
  m.anchor('seat', [8, 4, 14]).anchor('wheel_front_axle', [24.5, 4, 4.5]).anchor('wheel_rear_axle', [6.5, 4, 4.5]).anchor('contact_front', [24.5, 4, 0]).anchor('contact_rear', [6.5, 4, 0]);
  return variant.stamp(m, V);
}
function cruiser(spec) {
  const V = variant.resolve('cruiser_bike', spec, { colors: { tank: 0x2E5E4A, fender: 0x1F1F22, shirt: 0x3A3A40, pants: 0x2A3550, skin: 0xB67E57, helmet: 0x1F1F22, hair: 0x1E1713 }, opts: {} }), c = V.c;
  const m = new Model('cruiser_bike', [36, 8, 30], meta('vehicle', ['two-wheeler', 'motorcycle', 'cruiser'], 'cruiser', 'cruiser'));
  const F = m.body;
  wheelPart(m, 'wheel_front', 29, 5, 3, 5, 5, T, S2); wheelPart(m, 'wheel_rear', 7, 5, 3, 5, 5, T, S2);
  F.b(11, 2, 6, 24, 6, 10, 0x3C3C40); F.b(12, 1, 10, 25, 7, 16, c.tank, 0.05); F.ell(18, 4, 16, 7, 3, 2.5, () => c.tank); // engine + teardrop tank
  F.b(3, 1, 8, 12, 7, 9, 0x1F1F22); F.b(0, 1, 9, 9, 7, 11, c.fender); F.b(2, 3, 11, 9, 5, 12, 0x2E2E32);
  F.L(31, 2, 5, 28, 2, 14, 1, 0xB0B4BA); F.L(31, 5, 5, 28, 5, 14, 1, 0xB0B4BA); F.b(28, 1, 14, 31, 7, 17, 0xB0B4BA); F.b(30, 2, 14, 34, 6, 17, 0xFFF0A8); F.b(26, 0, 18, 29, 8, 19, 0xB0B4BA); // fork, round lamp, handlebar
  F.L(10, 6, 6, 1, 6, 7, 2, 0xB0B4BA); F.b(11, 2, 5, 22, 3, 6, 0x4A4A50);
  rider(F, 8, 4, 10, c); F.b(11, 0, 10, 15, 1, 11, c.pants); F.b(11, 7, 10, 15, 8, 11, c.pants);
  m.anchor('seat', [8, 4, 10]).anchor('wheel_front_axle', [29.5, 4, 5.5]).anchor('wheel_rear_axle', [7.5, 4, 5.5]).anchor('contact_front', [29.5, 4, 0]).anchor('contact_rear', [7.5, 4, 0]);
  return variant.stamp(m, V);
}
module.exports = { jeep, waterTanker, truck, bus, tractorTrolley, bicycle, scooter, cruiser };
