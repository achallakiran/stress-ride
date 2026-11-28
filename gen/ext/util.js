'use strict';
// Shared helpers for the extension generators (gen/ext). Nothing here touches v1 or the variant layer.
const { Model, hs, sc, mix } = require('../../src/voxkit');
const variant = require('../../src/variant');

// Wheel as a separate part (axis y) so the game can spin it. Same convention as gen/vehicles.js.
function wheelPart(m, name, uc, wc, v0, v1, r, tire = 0x1B1B1D, hub = 0xB0B4BA) {
  const s = 2 * r + 1;
  const g = m.part(name, [s, v1 - v0, s], [uc - r, v0, wc - r], [uc + 0.5, (v0 + v1) / 2, wc + 0.5], 'y');
  g.wheel(r, r, 0, v1 - v0, r, tire, hub);
  return g;
}
// Horizontal cylinder along x: centre (cy, cz), radius r, from x0 to x1.
function cylX(F, x0, x1, cy, cz, r, col, j) {
  for (let z = Math.floor(cz - r); z <= cz + r; z++) for (let y = Math.floor(cy - r); y <= cy + r; y++)
    if (Math.hypot(y + 0.5 - cy, z + 0.5 - cz) <= r) for (let x = x0; x < x1; x++) F.s(x, y, z, j ? sc(col, 1 + (hs(x, y, z) - 0.5) * j) : col);
}
// Seated/standing rider made of boxes. Faces +x. (x,y) = hip centre, z = seat height.
function rider(F, x, y, z, c) {
  F.b(x - 2, y - 2, z, x + 3, y - 1, z + 1, c.pants); F.b(x - 2, y + 1, z, x + 3, y + 2, z + 1, c.pants); // thighs
  F.b(x + 2, y - 2, z - 4, x + 3, y - 1, z, c.pants); F.b(x + 2, y + 1, z - 4, x + 3, y + 2, z, c.pants); // shins
  F.b(x - 2, y - 2, z + 1, x + 1, y + 2, z + 8, c.shirt, 0.08); // torso
  F.b(x - 1, y - 3, z + 5, x + 4, y - 2, z + 6, c.shirt); F.b(x - 1, y + 2, z + 5, x + 4, y + 3, z + 6, c.shirt); // arms forward
  F.ell(x, y, z + 10, 2, 2.2, 2.4, () => c.skin);
  if (c.helmet != null) F.ell(x, y, z + 10.6, 2.4, 2.6, 2.3, () => c.helmet); else F.ell(x - 0.3, y, z + 11.2, 2.1, 2.3, 1.4, () => c.hair);
}
module.exports = { Model, hs, sc, mix, variant, wheelPart, cylX, rider };
