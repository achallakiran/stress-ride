'use strict';
// Variants for the extension models (buses, trucks, scooters, cows, stalls, children...). Additive: separate catalogue,
// v1 variants and ext base models are untouched. Specs are stored in ext_catalogue.json; builders only read stored specs.
//   node gen/variants/ext.js --reroll     (re-rolls ext_catalogue.json on purpose)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const vk = require('../../src/voxkit');
const { mulberry32, toHex } = require('../../src/variant');
const A = require('../ext/animals'), S = require('../ext/stalls'), Q = require('../ext/people2'), V = require('../ext/vehicles2');
const P = require('./palettes');
const CAT = path.join(__dirname, 'ext_catalogue.json');
const REG = { jeep: V.jeep, water_tanker: V.waterTanker, truck: V.truck, bus: V.bus, tractor_trolley: V.tractorTrolley, bicycle: V.bicycle, scooter: V.scooter, cruiser_bike: V.cruiser,
  cow_standing: A.cowStanding, cow_resting: A.cowResting, dog_standing: A.dogStanding, child_boy: Q.boy, child_girl: Q.girl, vendor_woman: Q.vendorWoman,
  veg_cart: S.vegCart, flower_stall: S.flowerStall, samosa_stall: S.samosaStall, chai_stall: S.chaiStall, panipuri_cart: S.paniPuriCart };
const POOL = {
  bus: [0x2F5F8F, 0x2E7D4F, 0xB5382E, 0xE07A2B, 0xE8C23A, 0x6B2D8A], truck: [0xE07A2B, 0x2F5F8F, 0x2E7D4F, 0xB5382E, 0xE8C23A, 0x6A6E74], tanker: [0x2F5F8F, 0x2E7D4F, 0xE9E3D2, 0xB5382E],
  tractor: [0xB5382E, 0x2E7D4F, 0x2F5F8F, 0xE07A2B], jeep: [0x6B7B4B, 0xE9E3D2, 0x26272B, 0xB5382E, 0x2F5F8F, 0xCDB892], trim: [0xF2EAD7, 0xE9E3D2, 0xD9D2C0, 0xFFF3C4], accent: [0xE8C23A, 0xD83030, 0x1F1F22, 0x2E7D4F, 0x2F5F8F],
  tarp: [0x2F6FB2, 0xC23B2E, 0x2F7D4F, 0xE8C23A, 0x8B3A62, 0xD97A2B], wood: [0x7A5A3A, 0x6B4A2F, 0x8A6A44, 0x5A4636],
  cowCoat: [0xE8E2D2, 0xC79A62, 0x8A6A44, 0x3A2A1E, 0xB0B0AA, 0xD9C7A0], cowPatch: [0x7A5A3A, 0x2A2118, 0xA8703E, 0x8A8A86], dogCoat: [0xC79A62, 0x8A6A44, 0xD9C7A0, 0x4A3A2A, 0xB0B0AA, 0x1E1713],
  kidTop: [0xC23B6F, 0x2E7D79, 0xE8C23A, 0x3C6EA5, 0xD97A2B, 0x6B8F4A, 0xD83030], kidBottom: [0x2E7D79, 0x2A3550, 0x3A3A40, 0x6B2D8A, 0x4A4030],
};
const dark = (n, f) => (Math.round(((n >> 16) & 255) * f) << 16) | (Math.round(((n >> 8) & 255) * f) << 8) | Math.round((n & 255) * f);
function roll() {
  const rng = mulberry32(20261129), pick = a => a[Math.floor(rng() * a.length)], chance = p => rng() < p, col = a => toHex(pick(a)), seed = () => Math.floor(rng() * 1e6);
  const person = (woman) => ({ seed: seed(), colors: { shirt: col(woman ? P.womanSaree : P.shirt), pants: col(P.pants), skin: col(P.skin), hair: col(P.hair) }, opts: { height: pick([-2, -1, 0, 1, 2]), hairStyle: pick(['default', 'long', 'bun']), bag: pick(['none', 'sling', 'satchel']), border: chance(0.6) } });
  const rider = () => ({ shirt: col(P.jacket), pants: col(P.pants), skin: col(P.skin), hair: col(P.hair), helmet: col(P.helmet) });
  const gen = {
    bus: () => ({ seed: seed(), colors: { body: col(POOL.bus), trim: col(POOL.trim), accent: col(POOL.accent) } }),
    truck: () => ({ seed: seed(), colors: { body: col(POOL.truck), trim: col(POOL.trim), accent: col(POOL.accent) } }),
    water_tanker: () => ({ seed: seed(), colors: { body: col(POOL.tanker), trim: col(POOL.trim), accent: col(POOL.accent) } }),
    tractor_trolley: () => ({ seed: seed(), colors: { body: col(POOL.tractor), trim: col(POOL.trim), accent: col(POOL.accent) } }),
    jeep: () => ({ seed: seed(), colors: { body: col(POOL.jeep), trim: col(POOL.trim), accent: col(POOL.accent) } }),
    scooter: () => ({ seed: seed(), colors: { body: col(P.bikeBody), seat: col(P.autoSeat), ...rider() } }),
    cruiser_bike: () => ({ seed: seed(), colors: { tank: col(P.bikeBody), fender: col(P.bikeBody), ...rider() } }),
    bicycle: () => ({ seed: seed(), colors: { frame: col(P.bikeBody), shirt: col(P.shirt), pants: col(P.pants), skin: col(P.skin), hair: col(P.hair) } }),
    cow_standing: () => { const c = pick(POOL.cowCoat); return { seed: seed(), colors: { coat: toHex(c), patch: col(POOL.cowPatch) }, opts: { patches: pick([0, 0.2, 0.4, 0.6]), humped: chance(0.8) } }; },
    dog_standing: () => { const c = pick(POOL.dogCoat); return { seed: seed(), colors: { coat: toHex(c), tail: toHex(dark(c, 0.92)), ear: toHex(dark(c, 0.6)) } }; },
    child_boy: () => ({ seed: seed(), colors: { shirt: col(POOL.kidTop), bottom: col(POOL.kidBottom), skin: col(P.skin), hair: col(P.hair) }, opts: { bag: chance(0.6) } }),
    child_girl: () => ({ seed: seed(), colors: { shirt: col(POOL.kidTop), bottom: col(POOL.kidBottom), skin: col(P.skin), hair: col(P.hair), ribbon: col(P.flags) }, opts: { bag: chance(0.5), pigtails: chance(0.6) } }),
    vendor_woman: () => person(true),
    stall: () => ({ seed: seed(), colors: { tarp: col(POOL.tarp), tarp2: toHex(pick([0xF2EAD7, 0xE9E3D2, 0xFFF3C4])), wood: col(POOL.wood) }, opts: { striped: chance(0.7) } }),
  };
  gen.cow_resting = gen.cow_standing;
  const plan = [['bus', 6], ['truck', 6], ['water_tanker', 4], ['tractor_trolley', 4], ['jeep', 5], ['scooter', 6], ['cruiser_bike', 5], ['bicycle', 5], ['cow_standing', 5], ['cow_resting', 4], ['dog_standing', 5], ['child_boy', 4], ['child_girl', 4], ['vendor_woman', 4], ['veg_cart', 4], ['flower_stall', 4], ['samosa_stall', 4], ['chai_stall', 4], ['panipuri_cart', 4]];
  const entries = [];
  for (const [base, n] of plan) for (let k = 1; k <= n; k++) entries.push({ id: 'v' + String(k).padStart(2, '0'), base, spec: (gen[base] || gen.stall)() });
  fs.writeFileSync(CAT, JSON.stringify({ format: 'voxkit-variants/1', randomiserSeed: 20261129, note: 'Stored specs for ext models. Re-roll only on purpose: node gen/variants/ext.js --reroll', entries }, null, 1) + '\n');
  return entries.length;
}
function buildAll(root) {
  const cat = JSON.parse(fs.readFileSync(CAT, 'utf8')), dir = path.join(root, 'models', 'variants'); fs.mkdirSync(dir, { recursive: true }); const out = [];
  for (const e of cat.entries) {
    if (!REG[e.base]) throw new Error('ext catalogue: unknown base ' + e.base);
    const m = REG[e.base](e.spec); m.name = 'ext/' + e.base + '__' + e.id; const fname = 'ext_' + e.base + '__' + e.id;
    m.name = fname; const saved = vk.saveModel(m, dir), flat = vk.flatten(m);
    if (!m.size.some(v => v > 256)) fs.writeFileSync(path.join(dir, fname + '.vox'), vk.writeVox(flat));
    out.push({ name: fname, base: 'ext/' + e.base, id: e.id, file: 'models/variants/' + saved.file, sha256: saved.sha256, size: m.size, voxels: flat.count(), spec: m.meta.variant || e.spec });
  }
  return out;
}
if (require.main === module && process.argv.includes('--reroll')) console.log('ext catalogue entries:', roll());
module.exports = { buildAll, REG };
