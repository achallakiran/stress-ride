'use strict';
const { Model, sc } = require('../src/voxkit');
const variant = require('../src/variant');

// A walker is torso+head (body) plus swingable arms/legs parts. Walks along +x.
// Local layout: x 0..4 depth, y 0..8 width, z 0..23 height (about 1.8 m at 8 cm voxels); height option adds legs/torso length.
const DEF_PERSON = {
  colors: { shirt: 0, pants: 0, skin: 0, hair: 0, shoes: 0x25252A, hat: 0xE9E3D2, bag: 0x6B4A2F, border: 0xE0B040 }, // first four are filled per person below
  opts: { height: 0, hat: 'none', beard: false, bag: 'none', hairStyle: 'default', border: false },
  enums: { hat: ['none', 'cap', 'topi', 'turban'], bag: ['none', 'sling', 'satchel'], hairStyle: ['default', 'long', 'bun', 'bald'], beard: [true, false], border: [true, false] },
  ranges: { height: [-2, 3] },
};
function person(name, v, spec) {
  const def = { ...DEF_PERSON, colors: { ...DEF_PERSON.colors, shirt: v.shirt, pants: v.pants, skin: v.skin, hair: v.hair } };
  const V = variant.resolve(name, spec, def), c = V.c, o = V.o, dh = Math.round(o.height);
  const m = new Model(name, [5, 9, 24 + dh], { kind: 'npc', role: 'pedestrian', tags: ['person', ...(v.tags || [])], generator: 'gen/people.js#person@1' });
  const F = m.body.view(0, 0, dh), sk = c.skin; // everything above the legs shifts up by dh
  F.b(0, 1, 10, 3, 8, 18, c.shirt, 0.1); // torso
  F.ell(1.5, 4.5, 20, 1.7, 2, 2.1, () => sk); // head
  if (o.hairStyle !== 'bald') F.ell(1.2, 4.5, 21.2, 1.9, 2.2, 1.4, () => c.hair); // hair
  if (v.skirt) m.body.b(0, 2, 1, 3, 7, 10 + dh, c.pants, 0.1); // saree/skirt hides the legs, stays in body
  // arms (pivot at shoulder)
  for (const [nm, y] of [['arm_l', 0], ['arm_r', 8]]) {
    const g = m.part(nm, [3, 1, 8], [0, y, 9 + dh], [1.5, y + 0.5, 17 + dh], 'y');
    g.b(0, 0, 2, 3, 1, 8, c.shirt); g.b(0, 0, 0, 3, 1, 2, sk);
  }
  if (!v.skirt) for (const [nm, y] of [['leg_l', 2], ['leg_r', 5]]) {
    const g = m.part(nm, [4, 2, 10 + dh], [0, y, 0], [1.5, y + 1, 10 + dh], 'y');
    g.b(0, 0, 1, 3, 2, 10 + dh, c.pants, 0.1); g.b(0, 0, 0, 4, 2, 1, c.shoes);
  }
  // --- variant-only additions ---
  if (o.hairStyle === 'long') F.b(0, 3, 14, 1, 7, 21, c.hair);
  if (o.hairStyle === 'bun') F.ell(0.8, 4.5, 23, 1.2, 1.4, 1.1, () => c.hair);
  if (o.beard) F.b(3, 3, 17, 4, 6, 19, c.hair);
  if (o.hat === 'cap') { F.b(0, 3, 22, 3, 7, 23, c.hat); F.b(3, 3, 21, 4, 7, 22, sc(c.hat, 0.8)); }
  if (o.hat === 'topi') F.b(0, 3, 22, 3, 7, 24, c.hat);
  if (o.hat === 'turban') F.ell(1.5, 4.5, 21.6, 2.2, 2.5, 1.7, () => c.hat);
  if (o.bag === 'sling') { for (let t = 0; t < 7; t++) F.s(3, 1 + t, 17 - t, c.bag); F.b(3, 1, 8, 5, 4, 11, c.bag); }
  if (o.bag === 'satchel') F.b(3, 1, 8, 5, 5, 12, c.bag, 0.1);
  if (o.border && v.skirt) { m.body.b(0, 2, 1, 3, 7, 2, c.border); F.b(0, 1, 12, 3, 8, 13, c.border); }
  m.anchor('head_top', [1.5, 4.5, 23 + dh]).anchor('hand_l', [1.5, 0.5, 9 + dh]).anchor('hand_r', [1.5, 8.5, 9 + dh]).anchor('feet', [1.5, 4.5, 0]);
  return variant.stamp(m, V);
}

function pedestrianMan(spec) { return person('pedestrian_man', { shirt: 0xE9E3D2, pants: 0x3A4258, skin: 0xB67E57, hair: 0x1E1713 }, spec); }
function pedestrianWoman(spec) { return person('pedestrian_woman_saree', { shirt: 0xC23B6F, pants: 0xC23B6F, skin: 0xA8704E, hair: 0x1E1713, skirt: true }, spec); }
function vendorMan(spec) { return person('vendor_man', { shirt: 0x6B8F4A, pants: 0x4A4030, skin: 0xB07850, hair: 0x2A2118, tags: ['vendor'] }, spec); }

const DEF_DOG = {
  colors: { coat: 0xC79A62, back: 0xAE824E, head: 0xB98B55, ear: 0x6B4A2F, nose: 0x1E1713, patch: 0xF2EAD7, collar: 0xD83030 },
  opts: { patch: 'none', collar: false },
  enums: { patch: ['none', 'spots', 'sock'], collar: [true, false] },
};
function streetDog(spec) {
  const V = variant.resolve('street_dog', spec, DEF_DOG), c = V.c, o = V.o;
  const m = new Model('street_dog', [18, 6, 6], { kind: 'npc', role: 'animal', tags: ['dog', 'lying'], generator: 'gen/people.js#streetDog@1' });
  const F = m.body;
  F.b(3, 0, 0, 13, 5, 4, c.coat, 0.12); F.b(4, 1, 3, 12, 4, 4, c.back); F.b(13, 1, 0, 17, 5, 4, c.head, 0.1);
  F.b(14, 0, 3, 16, 1, 6, c.ear); F.b(14, 5, 3, 16, 6, 6, c.ear); F.b(17, 2, 1, 18, 4, 2, c.nose); F.b(0, 2, 0, 3, 4, 2, c.coat);
  if (o.patch === 'spots') for (let i = 0; i < 4; i++) { const x = 3 + Math.floor(V.rng() * 9), y = Math.floor(V.rng() * 4); F.b(x, y, 3, x + 2, y + 2, 4, c.patch); }
  if (o.patch === 'sock') { F.b(0, 2, 0, 3, 4, 2, c.patch); F.b(13, 1, 0, 15, 5, 1, c.patch); }
  if (o.collar) F.b(12, 0, 0, 13, 5, 4, c.collar);
  m.anchor('head', [15, 3, 2]);
  return variant.stamp(m, V);
}

module.exports = { person, pedestrianMan, pedestrianWoman, vendorMan, streetDog, DEFAULTS: { person: DEF_PERSON, street_dog: DEF_DOG } };
