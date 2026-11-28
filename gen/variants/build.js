'use strict';
// Builds every catalogue variant into models/variants/ (+ .vox), and the variant sheet scene. Additive: never touches v1 files.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const vk = require('../../src/voxkit');
const { hex } = require('../../src/variant');
const V = require('../vehicles'), P = require('../people'), E = require('../environment');

const REG = {
  bike_rider: e => V.bikeRider(e.spec), auto_rickshaw: e => V.autoRickshaw(e.spec), hatchback_car: e => V.hatchback(e.spec),
  pedestrian_man: e => P.pedestrianMan(e.spec), pedestrian_woman_saree: e => P.pedestrianWoman(e.spec), vendor_man: e => P.vendorMan(e.spec), street_dog: e => P.streetDog(e.spec),
  shopfront: e => E.shop('shopfront', e.params.width, e.params.i, hex(e.params.wall), hex(e.params.awn), hex(e.params.sg), ['variant'], e.spec),
  neem_tree: e => E.neemTree(e.spec), fruit_cart: e => E.fruitCart(e.spec), power_line: e => E.powerLine(e.spec),
};
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

function buildAll(root) {
  const cat = JSON.parse(fs.readFileSync(path.join(__dirname, 'catalogue.json'), 'utf8'));
  const dir = path.join(root, 'models', 'variants'); fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (const e of cat.entries) {
    if (!REG[e.base]) throw new Error('catalogue: unknown base ' + e.base);
    const m = REG[e.base](e); m.name = e.base + '__' + e.id;
    const saved = vk.saveModel(m, dir), flat = vk.flatten(m);
    fs.writeFileSync(path.join(dir, m.name + '.vox'), vk.writeVox(flat));
    out.push({ name: m.name, base: e.base, id: e.id, file: 'models/variants/' + saved.file, vox: 'models/variants/' + m.name + '.vox', sha256: saved.sha256,
      size: m.size, voxels: flat.count(), parts: m.parts.map(p => p.name), anchors: Object.keys(m.anchors), spec: m.meta.variant || null, generator: m.meta.generator });
  }
  return out;
}

// Variant sheet: every variant laid out in rows by base model (JSON scene only; wider than a single .vox allows).
function sheetScene(variants, scenesDir) {
  const order = ['bike_rider', 'auto_rickshaw', 'hatchback_car', 'pedestrian_man', 'pedestrian_woman_saree', 'vendor_man', 'street_dog', 'fruit_cart', 'neem_tree', 'shopfront', 'power_line'];
  const instances = []; let y = 0, maxX = 0, maxZ = 0;
  for (const b of order) {
    const list = variants.filter(v => v.base === b); let x = 0, rowD = 0;
    for (const v of list) {
      if (x + v.size[0] > 330) { x = 0; y += rowD + 6; rowD = 0; }
      instances.push({ id: v.name, model: 'variants/' + v.name, pos: [x, y, 0], rot: 0 });
      x += v.size[0] + 6; rowD = Math.max(rowD, v.size[1]); maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, v.size[2]);
    }
    y += rowD + 10;
  }
  const scene = { format: vk.SCENE_FORMAT, name: 'variant_sheet', size: [maxX, y, maxZ], voxelCm: 8, note: 'All catalogue variants in rows by base model. JSON only (too wide for one .vox).', instances };
  const text = JSON.stringify(scene, null, 1) + '\n';
  fs.writeFileSync(path.join(scenesDir, 'variant_sheet.scene.json'), text);
  return { name: scene.name, file: 'scenes/variant_sheet.scene.json', size: scene.size, instances: instances.length, sha256: sha(text) };
}
module.exports = { buildAll, sheetScene, REG };
