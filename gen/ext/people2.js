'use strict';
const { Model, hs, sc, variant } = require('./util');
const P = require('../people');

// Children: same part names as adults (arm_l, arm_r, leg_l, leg_r) so one walk animation works for everybody.
const DEF_CHILD = {
  colors: { shirt: 0x3C6EA5, bottom: 0x3A4258, skin: 0xB67E57, hair: 0x1E1713, shoes: 0x25252A, bag: 0xD83030, ribbon: 0xD83030 },
  opts: { bag: false, pigtails: false },
  enums: { bag: [true, false], pigtails: [true, false] },
};
function child(name, spec, dress) {
  const V = variant.resolve(name, spec, DEF_CHILD), c = V.c, o = V.o;
  const m = new Model(name, [5, 7, 15], { kind: 'npc', role: 'pedestrian', tags: ['person', 'child'], generator: 'gen/ext/people2.js#child@1', mobilityProfile: 'child' });
  const F = m.body;
  F.b(0, 1, 6, 3, 6, 11, c.shirt, 0.1);
  F.ell(1.5, 3.5, 12.6, 1.9, 2.3, 2.3, () => c.skin); F.ell(1.2, 3.5, 13.6, 2.0, 2.4, 1.5, () => c.hair);
  if (dress) F.b(0, 1, 3, 3, 6, 6, c.bottom, 0.1); // frock covers the legs
  for (const [nm, y] of [['arm_l', 0], ['arm_r', 6]]) { const g = m.part(nm, [3, 1, 5], [0, y, 6], [1.5, y + 0.5, 10], 'y'); g.b(0, 0, 1, 3, 1, 5, c.shirt); g.b(0, 0, 0, 3, 1, 1, c.skin); }
  if (!dress) for (const [nm, y] of [['leg_l', 1], ['leg_r', 4]]) { const g = m.part(nm, [3, 2, 6], [0, y, 0], [1.5, y + 1, 6], 'y'); g.b(0, 0, 1, 3, 2, 6, c.bottom, 0.1); g.b(0, 0, 0, 4 > 3 ? 3 : 3, 2, 1, c.shoes); }
  else for (const [nm, y] of [['leg_l', 1], ['leg_r', 4]]) { const g = m.part(nm, [3, 2, 3], [0, y, 0], [1.5, y + 1, 3], 'y'); g.b(0, 0, 1, 3, 2, 3, c.skin); g.b(0, 0, 0, 3, 2, 1, c.shoes); }
  if (o.pigtails) { F.b(0, 0, 11, 1, 1, 14, c.hair); F.b(0, 6, 11, 1, 7, 14, c.hair); F.b(0, 0, 14, 1, 1, 15, c.ribbon); F.b(0, 6, 14, 1, 7, 15, c.ribbon); }
  if (o.bag) F.b(0, 1, 5, 1, 6, 11, c.bag); // school bag on the back
  m.anchor('head_top', [1.5, 3.5, 15]).anchor('feet', [1.5, 3.5, 0]);
  return variant.stamp(m, V);
}
const boy = spec => child('child_boy', spec, false);
const girl = spec => child('child_girl', { ...(spec || {}), colors: { shirt: '#C23B6F', bottom: '#2E7D79', ...((spec || {}).colors || {}) }, opts: { pigtails: true, ...((spec || {}).opts || {}) } }, true);
const vendorWoman = spec => P.person('vendor_woman', { shirt: 0xD9A21B, pants: 0x6B2D8A, skin: 0xA8704E, hair: 0x1E1713, skirt: true, tags: ['vendor'] }, spec);
module.exports = { boy, girl, vendorWoman, DEFAULTS: { child: DEF_CHILD } };
