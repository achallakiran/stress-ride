'use strict';
const { Model, hs, sc, variant } = require('./util');

// Quadrupeds: four leg parts (pivot at the hip, axis y) so the game can swing them for a walk cycle,
// plus head, jaw and tail parts. All face +x.
function leg(m, name, x, y, w, len, top, col, hoof) {
  const g = m.part(name, [w, 2, len], [x, y, top - len], [x + w / 2, y + 1, top], 'y');
  g.b(0, 0, 1, w, 2, len, col, 0.08); g.b(0, 0, 0, w, 2, 1, hoof);
  return g;
}
const DEF_DOG = { colors: { coat: 0xC79A62, belly: 0xE6D2A8, ear: 0x6B4A2F, nose: 0x1E1713, tail: 0xB98B55 }, opts: {}, };
function dogStanding(spec) {
  const V = variant.resolve('dog_standing', spec, DEF_DOG), c = V.c;
  const m = new Model('dog_standing', [20, 6, 13], { kind: 'npc', role: 'animal', tags: ['dog', 'standing', 'quadruped'], generator: 'gen/ext/animals.js#dogStanding@1', mobilityProfile: 'dog' });
  const F = m.body;
  F.b(3, 1, 5, 15, 5, 9, c.coat, 0.12); F.b(3, 1, 5, 15, 5, 6, c.belly, 0.08); F.b(13, 1, 8, 16, 5, 10, c.coat, 0.1); // body + shoulders
  leg(m, 'leg_fl', 13, 1, 2, 5, 6, c.coat, 0x3A2B24); leg(m, 'leg_fr', 13, 3, 2, 5, 6, c.coat, 0x3A2B24);
  leg(m, 'leg_bl', 3, 1, 2, 5, 6, c.coat, 0x3A2B24); leg(m, 'leg_br', 3, 3, 2, 5, 6, c.coat, 0x3A2B24);
  const h = m.part('head', [6, 4, 5], [14, 1, 8], [15, 3, 9], 'y');
  h.b(0, 0, 0, 4, 4, 4, c.coat, 0.1); h.b(4, 1, 0, 6, 3, 2, c.coat); h.b(5, 1, 1, 6, 3, 2, c.nose); h.b(1, 0, 4, 2, 1, 5, c.ear); h.b(1, 3, 4, 2, 4, 5, c.ear);
  const t = m.part('tail', [4, 1, 4], [0, 2, 7], [3, 2.5, 7], 'y'); t.b(0, 0, 0, 4, 1, 1, c.tail); t.b(0, 0, 1, 2, 1, 3, c.tail);
  m.anchor('feet', [10, 3, 0]).anchor('head', [18, 3, 11]);
  return variant.stamp(m, V);
}

const DEF_COW = { colors: { coat: 0xE8E2D2, patch: 0x7A5A3A, horn: 0xE9E3CB, nose: 0xC98C86, hoof: 0x2A2118 }, opts: { patches: 0.35, humped: true }, ranges: { patches: [0, 1] }, enums: { humped: [true, false] } };
function paintBody(F, x0, x1, y0, y1, z0, z1, c, o, seed) {
  for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = hs(Math.floor(x / 4) + seed, Math.floor(y / 4), Math.floor(z / 4)) < o.patches;
    F.s(x, y, z, sc(p ? c.patch : c.coat, 0.94 + hs(x, y, z) * 0.12));
  }
}
function cowStanding(spec) {
  const V = variant.resolve('cow_standing', spec, DEF_COW), c = V.c, o = V.o;
  const m = new Model('cow_standing', [34, 12, 26], { kind: 'npc', role: 'animal', tags: ['cow', 'standing', 'quadruped'], generator: 'gen/ext/animals.js#cowStanding@1', mobilityProfile: 'cow' });
  const F = m.body;
  paintBody(F, 5, 24, 2, 10, 9, 18, c, o, 3);
  if (o.humped) F.ell(19, 6, 19, 3, 3, 2.6, (x, y, z) => sc(c.coat, 0.96 + hs(x, y, z) * 0.1));
  F.b(21, 3, 6, 24, 9, 12, sc(c.coat, 0.9)); // dewlap
  for (const [n, x, y] of [['leg_fl', 21, 2], ['leg_fr', 21, 8], ['leg_bl', 6, 2], ['leg_br', 6, 8]]) leg(m, n, x, y, 3, 9, 11, n.includes('l') ? c.coat : sc(c.coat, 0.92), c.hoof);
  const h = m.part('head', [10, 8, 9], [23, 2, 12], [24, 6, 17], 'y');
  h.b(0, 1, 2, 5, 7, 8, c.coat, 0.08); h.b(5, 2, 1, 9, 6, 6, c.coat); h.b(8, 2, 1, 9, 6, 3, c.nose); h.b(1, 0, 6, 3, 1, 8, c.coat); h.b(1, 7, 6, 3, 8, 8, c.coat);
  h.b(1, 1, 8, 2, 2, 9, c.horn); h.b(1, 6, 8, 2, 7, 9, c.horn); h.b(1, 0, 8, 2, 1, 9, c.horn); h.b(1, 7, 8, 2, 8, 9, c.horn);
  h.b(6, 3, 5, 7, 4, 6, 0x1E1713); h.b(6, 4, 5, 7, 5, 6, 0x1E1713);
  const t = m.part('tail', [3, 2, 11], [3, 5, 8], [4, 6, 18], 'y'); t.b(0, 0, 2, 1, 1, 11, c.coat); t.b(0, 0, 0, 2, 2, 2, c.patch);
  m.anchor('feet', [16, 6, 0]).anchor('head', [32, 6, 22]);
  return variant.stamp(m, V);
}
// Lying down, chewing: the jaw part moves, the tail flicks, the head sways. No walk legs (static).
function cowResting(spec) {
  const V = variant.resolve('cow_resting', spec, DEF_COW), c = V.c, o = V.o;
  const m = new Model('cow_resting', [32, 14, 17], { kind: 'npc', role: 'animal', tags: ['cow', 'resting', 'obstacle'], generator: 'gen/ext/animals.js#cowResting@1', mobilityProfile: 'cow_resting' });
  const F = m.body;
  paintBody(F, 4, 24, 1, 13, 3, 11, c, o, 7);
  if (o.humped) F.ell(19, 7, 12, 3, 3, 2.4, (x, y, z) => sc(c.coat, 0.96 + hs(x, y, z) * 0.1));
  F.b(21, 2, 0, 26, 5, 4, c.coat); F.b(21, 9, 0, 26, 12, 4, c.coat); // folded forelegs
  F.b(3, 1, 0, 11, 5, 4, sc(c.coat, 0.92)); F.b(3, 9, 0, 11, 13, 4, sc(c.coat, 0.92)); // folded hind legs
  F.b(21, 3, 2, 24, 11, 9, sc(c.coat, 0.9));
  const h = m.part('head', [9, 8, 9], [22, 3, 7], [23, 7, 9], 'y');
  h.b(0, 1, 2, 4, 7, 8, c.coat, 0.08); h.b(4, 2, 2, 7, 6, 6, c.coat); h.b(1, 0, 5, 3, 1, 7, c.coat); h.b(1, 7, 5, 3, 8, 7, c.coat);
  h.b(1, 1, 7, 2, 2, 9, c.horn); h.b(1, 6, 7, 2, 7, 9, c.horn); h.b(5, 3, 5, 6, 5, 6, 0x1E1713);
  const j = m.part('jaw', [4, 4, 2], [27, 5, 7], [27, 7, 8], 'y'); j.b(0, 0, 0, 4, 4, 1, c.coat); j.b(3, 1, 0, 4, 3, 1, c.nose);
  const t = m.part('tail', [3, 2, 7], [2, 6, 3], [3, 7, 10], 'y'); t.b(0, 0, 1, 1, 1, 7, c.coat); t.b(0, 0, 0, 2, 2, 2, c.patch);
  m.anchor('chew', [29, 7, 8]).anchor('head', [29, 7, 12]);
  return variant.stamp(m, V);
}
module.exports = { dogStanding, cowStanding, cowResting, DEFAULTS: { dog_standing: DEF_DOG, cow: DEF_COW } };
