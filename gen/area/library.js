'use strict';
// Builds the model pack for the area viewer: every model the layout can place, flattened to one grid (rest pose), colours quantised so the pack stays small.
// Output: area/data/library.json (names, sizes, categories) and area/data/models.pack.json.gz (name -> encoded model).
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const vk = require('../../src/voxkit'), B = require('../ext/buildings');
const root = path.join(__dirname, '../..'), out = path.join(root, 'area/data'); fs.mkdirSync(out, { recursive: true });
const ld = f => vk.loadModel(path.join(root, 'models', f + '.voxel.json'));
const q = c => { const f = v => Math.max(0, Math.min(255, Math.round(v / 14) * 14)); return (f((c >> 16) & 255) << 16 | f((c >> 8) & 255) << 8 | f(c & 255)) >>> 0; };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const lib = {}, pack = {};
function add(name, cat, m) {
  const flat = vk.flatten(m), W = flat.w, D = flat.d, H = flat.h, out2 = new vk.Model(name, [W, D, H], { kind: m.meta.kind, role: m.meta.role, tags: m.meta.tags || [], mobilityProfile: m.meta.mobilityProfile });
  for (let z = 0; z < H; z++) for (let y = 0; y < D; y++) for (let x = 0; x < W; x++) { const c = flat.get(x, y, z); if (c) out2.body.s(x, y, z, q(c & 0xFFFFFF)); }
  for (const [k, v] of Object.entries(m.anchors || {})) out2.anchor(k, v);
  pack[name] = JSON.parse(vk.encodeModel(out2)); lib[name] = { size: [W, D, H], cat, anchors: m.anchors || {} };
}
const man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
// v1 and variants
for (const n of ['bike_rider', 'auto_rickshaw', 'hatchback_car', 'pedestrian_man', 'pedestrian_woman_saree', 'vendor_man', 'street_dog', 'fruit_cart', 'neem_tree', 'power_line']) add(n, { bike_rider: 'bike', auto_rickshaw: 'auto', hatchback_car: 'car', pedestrian_man: 'person', pedestrian_woman_saree: 'person', vendor_man: 'vendor', street_dog: 'dog', fruit_cart: 'stall', neem_tree: 'tree', power_line: 'pole' }[n], ld(n));
for (const n of ['shopfront_terracotta', 'shopfront_teal', 'shopfront_mustard']) add(n, 'shop', ld(n));
for (const v of man.variants) { const cat = { bike_rider: 'bike', auto_rickshaw: 'auto', hatchback_car: 'car', pedestrian_man: 'person', pedestrian_woman_saree: 'person', vendor_man: 'vendor', street_dog: 'dog', shopfront: 'shop', neem_tree: 'tree', fruit_cart: 'stall' }[v.base]; if (cat) add('variants/' + v.name, cat, ld('variants/' + v.name)); }
// ext models
const EXT = { dog_standing: 'dog', cow_standing: 'cow', cow_resting: 'cow_rest', child_boy: 'person', child_girl: 'person', vendor_woman: 'vendor', veg_cart: 'stall', flower_stall: 'stall', samosa_stall: 'stall', chai_stall: 'stall', panipuri_cart: 'stall', jeep: 'jeep', water_tanker: 'tanker', truck: 'truck', bus: 'bus', tractor_trolley: 'tractor', bicycle: 'cycle', scooter: 'bike', cruiser_bike: 'bike', tree_rain_tree: 'tree', tree_coconut_palm: 'palm', tree_gulmohar: 'tree', prop_street_light: 'prop', prop_signboard: 'prop', prop_traffic_light: 'prop', prop_police_booth: 'prop', prop_bus_stop: 'prop', prop_bench: 'prop', prop_dustbin: 'prop', prop_garbage_pile: 'prop', prop_barricade: 'prop' };
for (const [n, cat] of Object.entries(EXT)) add('ext/' + n, cat, vk.loadModel(path.join(root, 'models/ext', n + '.voxel.json')));
// building library: seeded specs, old and new, varied width/height
const R = rng(20261128), lim = B.LIM, pick = (a, b) => Math.round(a + R() * (b - a));
const plan = [['house', 'old', 8], ['house', 'new', 6], ['apartment', 'old', 6], ['apartment', 'new', 7], ['tower', 'new', 5], ['techpark', 'new', 3], ['heritage', 'old', 2], ['shrine', 'old', 2]];
for (const [type, style, n] of plan) for (let i = 0; i < n; i++) {
  const L = lim[type], spec = { type, style, width: pick(L.w[0], Math.min(L.w[1], type === 'techpark' ? 150 : L.w[1])), depth: pick(L.d[0], Math.min(L.d[1], type === 'techpark' ? 80 : L.d[1])), floors: pick(L.f[0], type === 'tower' ? 16 : L.f[1]), floorH: pick(12, 16), seed: 100 + i * 7 + type.length };
  const m = B.building(spec); const name = `bld/${type}_${style}_${i}`; m.name = name; add(name, 'bld_' + type + '_' + style, m);
}
// station for the metro, train carriages are built in the viewer
fs.writeFileSync(path.join(out, 'library.json'), JSON.stringify(lib));
const raw = Buffer.from(JSON.stringify(pack)); fs.writeFileSync(path.join(out, 'models.pack.json.gz'), zlib.gzipSync(raw, { level: 9 }));
console.log(Object.keys(lib).length, 'models; raw', (raw.length / 1e6).toFixed(1), 'MB; gz', (fs.statSync(path.join(out, 'models.pack.json.gz')).size / 1e6).toFixed(2), 'MB');
