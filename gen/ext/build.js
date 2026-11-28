'use strict';
// Extension registry: one list, one place. gen/index.js calls buildAll(root) and stores the result in manifest.ext (additive; v1 and variants untouched).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const vk = require('../../src/voxkit');
const A = require('./animals'), S = require('./stalls'), Q = require('./people2'), V = require('./vehicles2'), B = require('./buildings'), RP = require('./ramps'), R = require('./roads'), P = require('./props');
const named = (n, m) => { m.name = n; return m; };
const REG = [
  ['animals', 'dog_standing', () => A.dogStanding()], ['animals', 'cow_standing', () => A.cowStanding()], ['animals', 'cow_resting', () => A.cowResting()],
  ['people', 'child_boy', () => Q.boy()], ['people', 'child_girl', () => Q.girl()], ['people', 'vendor_woman', () => Q.vendorWoman()],
  ['stalls', 'veg_cart', () => S.vegCart()], ['stalls', 'flower_stall', () => S.flowerStall()], ['stalls', 'samosa_stall', () => S.samosaStall()], ['stalls', 'chai_stall', () => S.chaiStall()], ['stalls', 'panipuri_cart', () => S.paniPuriCart()],
  ...Object.entries(V).map(([k, f]) => ['vehicles', { jeep: 'jeep', waterTanker: 'water_tanker', truck: 'truck', bus: 'bus', tractorTrolley: 'tractor_trolley', bicycle: 'bicycle', scooter: 'scooter', cruiser: 'cruiser_bike' }[k], () => f()]),
  ...Object.entries(B.LIB).map(([k, s]) => ['buildings', 'bld_' + k, () => named('bld_' + k, B.building(s))]),
  ...R.KEYS.map(k => ['roads', 'road_' + k, () => R.slice('road_' + k, k, { seed: 3 })]),
  ...Object.entries(RP.LIB).map(([k, sp]) => ['spans', k, () => RP.span(k, sp)]),
  ...Object.entries(P.edge).map(([k, f]) => ['edges', 'edge_' + k, f]),
  ...Object.entries(P.trees).map(([k, f]) => ['trees', 'tree_' + k, f]),
  ...Object.entries(P.props).map(([k, f]) => ['props', 'prop_' + k, f]),
];
function buildAll(root) {
  const dir = path.join(root, 'models', 'ext'); fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const [cat, name, fn] of REG) {
    const m = fn(); if (m.name !== name) throw new Error(`registry name mismatch ${name} vs ${m.name}`);
    vk.saveModel(m, dir);
    let vox = !m.size.some(v => v > 256); if (vox) try { fs.writeFileSync(path.join(dir, name + '.vox'), vk.writeVox(vk.flatten(m))); } catch (e) { vox = false; }
    const f = path.join(dir, name + '.voxel.json');
    out.push({ name, category: cat, file: 'models/ext/' + name + '.voxel.json', size: m.size, parts: m.parts.map(p => p.name), vox, sha256: crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') });
  }
  return out;
}
module.exports = { buildAll, REG };
