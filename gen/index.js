'use strict';
// Rebuilds every model, the scene, the manifest and the .vox exports. Deterministic: same code => same bytes.
//   node gen/index.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vk = require('../src/voxkit');
const V = require('./vehicles');
const P = require('./people');
const E = require('./environment');

const root = path.join(__dirname, '..');
const modelsDir = path.join(root, 'models');
const scenesDir = path.join(root, 'scenes');
for (const d of [modelsDir, scenesDir]) fs.mkdirSync(d, { recursive: true });

const builders = [
  V.bikeRider, V.autoRickshaw, V.hatchback,
  P.pedestrianMan, P.pedestrianWoman, P.vendorMan, P.streetDog,
  E.streetBase,
  () => E.shop('shopfront_terracotta', 42, 0, 0xB8664A, 0xC23B2E, 0x1F3A6B, ['terracotta']),
  () => E.shop('shopfront_teal', 44, 1, 0x4A8B88, 0x2F7D4F, 0x7A2530, ['teal']),
  () => E.shop('shopfront_mustard', 42, 2, 0xD4A03E, 0x2B4C7E, 0x2A3A55, ['mustard']),
  E.neemTree, E.fruitCart, E.powerLine,
];

const manifest = { format: 'voxkit-manifest/1', voxelCm: 8, models: [], scenes: [] };
for (const build of builders) {
  const m = build();
  const out = vk.saveModel(m, modelsDir);
  const flat = vk.flatten(m);
  fs.writeFileSync(path.join(modelsDir, m.name + '.vox'), vk.writeVox(flat));
  manifest.models.push({
    name: m.name, file: 'models/' + out.file, vox: 'models/' + m.name + '.vox', sha256: out.sha256,
    size: m.size, voxels: flat.count(), parts: m.parts.map(p => p.name), anchors: Object.keys(m.anchors),
    kind: m.meta.kind, role: m.meta.role || null, tags: m.meta.tags, generator: m.meta.generator,
  });
}

// Scene: where each model sits in the reference street slice. rot is degrees about z (0/90/180/270).
const scene = {
  format: vk.SCENE_FORMAT, name: 'street_diorama', size: [128, 92, 80], voxelCm: 8,
  note: 'Reference slice: shops, drain, footpath, two-way street with oncoming auto, hatchback and the player bike threading between.',
  instances: [
    { id: 'ground', model: 'street_base', pos: [0, 0, 0], rot: 0 },
    { id: 'shop_a', model: 'shopfront_terracotta', pos: [0, 0, 2], rot: 0 },
    { id: 'shop_b', model: 'shopfront_teal', pos: [42, 0, 2], rot: 0 },
    { id: 'shop_c', model: 'shopfront_mustard', pos: [86, 0, 2], rot: 0 },
    { id: 'neem', model: 'neem_tree', pos: [102, 10, 5], rot: 0 },
    { id: 'pole', model: 'power_line', pos: [2, 24, 5], rot: 0 },
    { id: 'dog', model: 'street_dog', pos: [27, 22, 5], rot: 0 },
    { id: 'walker_1', model: 'pedestrian_man', pos: [44, 17, 5], rot: 0 },
    { id: 'walker_2', model: 'pedestrian_woman_saree', pos: [70, 12, 5], rot: 0 },
    { id: 'vendor', model: 'vendor_man', pos: [94, 11, 5], rot: 0 },
    { id: 'cart', model: 'fruit_cart', pos: [84, 10, 5], rot: 0 },
    { id: 'auto_oncoming', model: 'auto_rickshaw', pos: [18, 38, 3], rot: 180 },
    { id: 'car', model: 'hatchback_car', pos: [56, 68, 3], rot: 0 },
    { id: 'player_bike', model: 'bike_rider', pos: [40, 60, 3], rot: 0 },
  ],
};
const sceneText = JSON.stringify(scene, null, 1).replace(/\[\n\s+([^\]]*?)\n\s+\]/g, (_, a) => '[' + a.replace(/\n\s*/g, ' ') + ']') + '\n';
fs.writeFileSync(path.join(scenesDir, 'street_diorama.scene.json'), sceneText);
const grid = vk.composeScene(scene, modelsDir);
fs.writeFileSync(path.join(scenesDir, 'street_diorama.vox'), vk.writeVox(grid));
manifest.scenes.push({ name: scene.name, file: 'scenes/street_diorama.scene.json', vox: 'scenes/street_diorama.vox', size: scene.size, voxels: grid.count(), sha256: crypto.createHash('sha256').update(sceneText).digest('hex') });

// Variants (additive; v1 entries above are never touched)
const VB = require('./variants/build');
manifest.variants = VB.buildAll(root);
manifest.variantsExt = require('./variants/ext').buildAll(root);
manifest.scenes.push(VB.sheetScene(manifest.variants, scenesDir));
manifest.ext = require('./ext/build').buildAll(root);

fs.writeFileSync(path.join(root, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log('variants:', manifest.variants.length, ' models:', manifest.models.length, ' scene voxels:', grid.count());
for (const m of manifest.models) console.log(m.name.padEnd(26), m.size.join('x').padEnd(10), String(m.voxels).padStart(7), 'parts:', m.parts.length);
