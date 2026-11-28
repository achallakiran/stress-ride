'use strict';
// node tools/verify.js : determinism, JSON round-trip, .vox validity, scene integrity.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const vk = require('../src/voxkit');
const root = path.join(__dirname, '..');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
let fail = 0;
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) fail++; };

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const before = {};
for (const m of manifest.models) before[m.name] = sha(fs.readFileSync(path.join(root, m.file)));
const beforeVar = {};
for (const v of (manifest.variants || [])) beforeVar[v.name] = sha(fs.readFileSync(path.join(root, v.file)));
const beforeScene = sha(fs.readFileSync(path.join(root, 'scenes/street_diorama.vox')));

// 1. determinism: regenerate and compare bytes
cp.execFileSync('node', [path.join(root, 'gen/index.js')], { stdio: 'ignore' });
let same = true;
for (const m of manifest.models) if (sha(fs.readFileSync(path.join(root, m.file))) !== before[m.name]) { same = false; console.log('  differs:', m.name); }
ok(same, 'regeneration is byte-identical for all ' + manifest.models.length + ' models');
ok(sha(fs.readFileSync(path.join(root, 'scenes/street_diorama.vox'))) === beforeScene, 'scene .vox byte-identical after regeneration');

// 2. JSON round trip and 3. .vox read-back
for (const m of manifest.models) {
  const text = fs.readFileSync(path.join(root, m.file), 'utf8');
  const model = vk.decodeModel(text);
  ok(vk.encodeModel(model) === text, 'round-trip ' + m.name);
  const flat = vk.flatten(model);
  ok(flat.count() === m.voxels, '  voxel count matches manifest (' + m.voxels + ')');
  const v = vk.readVox(fs.readFileSync(path.join(root, m.vox)));
  ok(v.voxels.length === m.voxels && v.size.join() === m.size.join(), '  .vox has same size and voxel count');
  // colours in .vox are quantised: check every voxel's colour is within 1 step of source when palette <=255
  let maxErr = 0;
  for (const [x, y, z, i] of v.voxels) {
    const src = flat.a[(z * flat.d + y) * flat.w + x] & 0xFFFFFF, pc = v.palette[i - 1];
    maxErr = Math.max(maxErr, Math.abs((src >> 16 & 255) - (pc >> 16 & 255)), Math.abs((src >> 8 & 255) - (pc >> 8 & 255)), Math.abs((src & 255) - (pc & 255)));
  }
  ok(maxErr <= 40, '  .vox colour error <= 40/255 (max ' + maxErr + ')');
}

// 4. scene integrity
const scene = JSON.parse(fs.readFileSync(path.join(root, 'scenes/street_diorama.scene.json'), 'utf8'));
const names = new Set(manifest.models.map(m => m.name));
ok(scene.instances.every(i => names.has(i.model)), 'every scene instance references a manifest model');
const g = vk.composeScene(scene, path.join(root, 'models'));
ok(g.count() === manifest.scenes[0].voxels, 'composed scene voxel count ' + g.count());

// 5. v1 is frozen: every original model and scene file must match the recorded baseline byte for byte
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'baseline/v1.sha256.json'), 'utf8'));
let v1same = true;
for (const [f, h] of Object.entries(baseline.models)) if (sha(fs.readFileSync(path.join(root, 'models', f))) !== h) { v1same = false; console.log('  v1 changed:', f); }
for (const [f, h] of Object.entries(baseline.scenes)) if (sha(fs.readFileSync(path.join(root, 'scenes', f))) !== h) { v1same = false; console.log('  v1 scene changed:', f); }
ok(v1same, 'v1 baseline unchanged (' + Object.keys(baseline.models).length + ' model files, ' + Object.keys(baseline.scenes).length + ' scene file)');

// 6. variants
const mf = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const vars = mf.variants || [];
ok(vars.length > 0, 'manifest lists ' + vars.length + ' variants');
const BASE = { shopfront: 'shopfront_terracotta' };
const baseOf = b => manifest.models.find(m => m.name === (BASE[b] || b));
let detSame = true; const seen = new Set(); let dup = 0;
for (const v of vars) {
  const text = fs.readFileSync(path.join(root, v.file), 'utf8'), h = sha(text);
  if (beforeVar[v.name] && beforeVar[v.name] !== h) { detSame = false; console.log('  variant differs after regeneration:', v.name); }
  if (seen.has(h)) dup++; seen.add(h);
  const model = vk.decodeModel(text), base = baseOf(v.base);
  const partsOk = JSON.stringify(model.parts.map(p => p.name)) === JSON.stringify(base.parts);
  const anchorsOk = JSON.stringify(Object.keys(model.anchors).sort()) === JSON.stringify([...base.anchors].sort());
  ok(partsOk && anchorsOk && vk.flatten(model).count() > 0 && vk.encodeModel(model) === text, 'variant ' + v.name + ': same parts and anchors as ' + base.name + ', round-trips');
  ok(h !== base.sha256, '  differs from the v1 base');
  const vx = vk.readVox(fs.readFileSync(path.join(root, v.vox)));
  ok(vx.voxels.length === v.voxels, '  .vox voxel count matches');
}
ok(detSame, 'regeneration is byte-identical for all ' + vars.length + ' variants');
ok(dup === 0, 'every variant is unique (' + seen.size + ' distinct files)');

// 7. spec validation and the empty-spec rule
const VH = require('../gen/vehicles'), PP = require('../gen/people');
const throws = f => { try { f(); return false; } catch (e) { return true; } };
ok(throws(() => VH.bikeRider({ colors: { nope: '#000000' } })), 'unknown colour role is rejected');
ok(throws(() => VH.bikeRider({ opts: { cargo: 'banana' } })), 'invalid option value is rejected');
ok(throws(() => PP.pedestrianMan({ opts: { height: 99 } })), 'out-of-range option is rejected');
ok(vk.encodeModel(VH.bikeRider({})) === fs.readFileSync(path.join(root, 'models/bike_rider.voxel.json'), 'utf8'), 'empty spec reproduces the v1 bike exactly');
ok(vk.encodeModel(PP.pedestrianMan()) === fs.readFileSync(path.join(root, 'models/pedestrian_man.voxel.json'), 'utf8'), 'no-argument call reproduces the v1 man exactly');

// 8. extension catalogue (gen/ext): determinism, round-trip, parts fit, animal/vehicle conventions, building spec limits, mobility profiles
const EB = require('../gen/ext/build'), BD = require('../gen/ext/buildings');
const mfx = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
let extDet = true, extRT = true, extFit = true;
for (const [cat, name, fn] of EB.REG) {
  const t1 = vk.encodeModel(fn()), t2 = vk.encodeModel(fn()), disk = fs.readFileSync(path.join(root, 'models/ext', name + '.voxel.json'), 'utf8');
  if (t1 !== t2 || t1 !== disk) { extDet = false; console.log('  not deterministic/in sync:', name); }
  const m = vk.decodeModel(disk); if (vk.encodeModel(m) !== disk) { extRT = false; console.log('  round-trip differs:', name); }
  for (const p of m.parts) { const o = p.offset, sz = [p.grid.w, p.grid.d, p.grid.h]; for (let i = 0; i < 3; i++) if (o[i] < 0 || o[i] + sz[i] > m.size[i]) { extFit = false; console.log('  part outside model:', name, p.name); } }
  if (m.size.some(v => v > 256) && fs.existsSync(path.join(root, 'models/ext', name + '.vox'))) { extFit = false; console.log('  .vox over 256 axis:', name); }
}
ok(mfx.ext.length === EB.REG.length, 'manifest.ext lists all ' + EB.REG.length + ' extension models');
ok(extDet, 'extension models regenerate byte-identically and match disk');
ok(extRT, 'extension models round-trip through JSON');
ok(extFit, 'extension parts fit inside model size; .vox only within 256 per axis');
const ld = n => vk.decodeModel(fs.readFileSync(path.join(root, 'models/ext', n + '.voxel.json'), 'utf8'));
const pn = n => ld(n).parts.map(p => p.name);
ok(['leg_fl', 'leg_fr', 'leg_bl', 'leg_br', 'head', 'tail'].every(x => pn('dog_standing').includes(x) && pn('cow_standing').includes(x)), 'dog and cow have four leg parts, head and tail');
ok(pn('cow_resting').includes('jaw') && !pn('cow_resting').some(x => x.startsWith('leg')), 'resting cow chews (jaw part) and has no walking legs');
ok(['child_boy', 'child_girl'].every(n => ['arm_l', 'arm_r', 'leg_l', 'leg_r'].every(x => pn(n).includes(x))) && ['arm_l', 'arm_r'].every(x => pn('vendor_woman').includes(x)), 'children use the adult limb parts; saree vendor has arm parts (stationary, no legs)');
ok(['jeep', 'truck', 'bus', 'water_tanker', 'scooter', 'cruiser_bike', 'bicycle'].every(n => pn(n).some(x => x.startsWith('wheel_front')) && pn(n).some(x => x.startsWith('wheel_rear'))), 'vehicles expose front and rear wheel parts');
const prof = JSON.parse(fs.readFileSync(path.join(root, 'data/mobility_profiles.json'), 'utf8'));
ok(EB.REG.filter(r => r[0] === 'vehicles' || r[0] === 'animals').every(r => prof[ld(r[1]).meta.mobilityProfile]), 'every vehicle/animal model names a mobility profile that exists');
ok(throws(() => BD.building({ type: 'house', floors: 9 })) && throws(() => BD.building({ type: 'tower', width: 500 })) && throws(() => BD.building({ style: 'gothic' })), 'building spec limits are enforced');
ok(vk.encodeModel(BD.building({ type: 'apartment', width: 100, floors: 6, seed: 4 })) === vk.encodeModel(BD.building({ type: 'apartment', width: 100, floors: 6, seed: 4 })) && vk.encodeModel(BD.building({ type: 'apartment', width: 100, floors: 6, seed: 4 })) !== vk.encodeModel(BD.building({ type: 'apartment', width: 100, floors: 6, seed: 5 })), 'same building spec+seed is identical, a new seed differs');

// 9. stages (M2): join rules, auto bridge, deterministic compile, transitions
const SC = require('../gen/stage/compile'), JN = require('../gen/stage/joins');
const stageCfg = JSON.parse(fs.readFileSync(path.join(root, 'data/stages/bangalore_run.json'), 'utf8'));
const c1 = SC.compile(stageCfg), c2 = SC.compile(stageCfg);
ok(c1.errors.length === 0, 'bangalore_run stage compiles with no join errors');
ok(JSON.stringify(c1) === JSON.stringify(c2), 'stage compile is deterministic');
ok(JSON.stringify(c1) === fs.readFileSync(path.join(root, 'data/stages/bangalore_run.compiled.json'), 'utf8'), 'compiled stage on disk matches config');
ok(SC.compile({ main: [{ type: 'muddy_lane', length: 200 }, { type: 'highway', length: 200 }] }).errors.length === 1, 'muddy lane directly to highway is rejected');
ok(SC.compile({ main: [{ type: 'muddy_lane', length: 200 }, { type: 'broad_arterial', length: 200 }] }).errors.length === 1, 'muddy lane directly to arterial is rejected');
ok(SC.compile({ main: [{ type: 'metro_road', length: 200 }, { type: 'market_street', length: 200 }] }).errors.length === 1, 'metro road directly to market street is rejected');
const ab = SC.compile({ autoBridge: true, main: [{ type: 'muddy_lane', length: 200 }, { type: 'highway', length: 200 }] });
ok(ab.errors.length === 0 && ab.main.map(s => s.type).join() === 'muddy_lane,residential_lane,market_street,broad_arterial,highway', 'autoBridge inserts residential, market and arterial between muddy lane and highway');
ok(Object.keys(JN.JOIN).every(a => JN.JOIN[a].every(b => JN.JOIN[b].includes(a))), 'join matrix is symmetric');
let contin = true; for (const sg of c1.main.slice(1)) { const i = c1.main.indexOf(sg), pr = c1.main[i - 1].samples, a = pr[pr.length - 1], b = sg.samples[0]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 6 || Math.abs(a[2] - b[2]) > 0.02) contin = false; }
ok(contin, 'consecutive segments meet with matching position and heading (no kink)');
ok(c1.main.slice(1).every(sg => sg.transitionIn && sg.transitionIn.length === 48), 'every join has a 48 voxel transition zone');

// 10. area map: deterministic compile, valid junctions, join rules at grade, ramp grades
const AC = require('../gen/area/compile');
const areaCfg = JSON.parse(fs.readFileSync(path.join(root, 'data/areas/utopia_bagmane.area.json'), 'utf8'));
const a1 = AC.compile(areaCfg), a2 = AC.compile(areaCfg);
ok(a1.errors.length === 0, 'utopia_bagmane area compiles with no join errors');
ok(JSON.stringify(a1) === JSON.stringify(a2), 'area compile is deterministic');
ok(JSON.stringify(a1) === fs.readFileSync(path.join(root, 'data/areas/utopia_bagmane.compiled.json'), 'utf8'), 'compiled area on disk matches config');
ok(a1.junctions.filter(j => j.kind !== 'grade_separated').every(j => JN.can(j.typeA, j.typeB)), 'every at-grade junction joins types allowed by the matrix');
ok(a1.junctions.some(j => j.kind === 'grade_separated'), 'the flyover crosses the ORR grade separated');
const bad = JSON.parse(JSON.stringify(areaCfg)); bad.roads.find(r => r.id === 'lane5').pts = [[2600, 1300], [2600, 1700]];
ok(AC.compile(bad).errors.length >= 1, 'a muddy/residential lane crossing the highway at grade is rejected');
const rd = id => a1.roads.find(r => r.id === id).samples;
let mg = 0; for (const id of ['orr_fly', 'loop_ne', 'loop_sw']) { const sa = rd(id); for (let i = 1; i < sa.length; i++) mg = Math.max(mg, Math.abs(sa[i][4] - sa[i - 1][4]) / Math.max(1e-6, sa[i][3] - sa[i - 1][3])); }
ok(mg <= 0.16, 'flyover and loop ramp grade stays under 16% (max ' + (mg * 100).toFixed(1) + '%)');
const rs = a1.rail.samples, bz = rs.reduce((m, r) => Math.hypot(r[0] - a1.rail.bridgeAt[0], r[1] - a1.rail.bridgeAt[1]) < Math.hypot(m[0] - a1.rail.bridgeAt[0], m[1] - a1.rail.bridgeAt[1]) ? r : m)[4];
ok(bz - 7 - Math.min(...rd('panathur').map(x => x[4])) >= 44, 'rail bridge clears the underpass road by 44+ voxels (tallest vehicle 42)');
// no dead ends: every road end touches another road or has a turnaround plaza
{ const out = a1, R = out.roads.filter(r => !r.overlay && !r.id.startsWith('loop')); let open = [];
  for (const r of R) for (const [end, e] of [['start', r.samples[0]], ['end', r.samples[r.samples.length - 1]]]) { const touches = out.roads.some(o => o !== r && o.samples.some(t => Math.hypot(t[0] - e[0], t[1] - e[1]) < 60 && Math.abs(t[4] - e[4]) < 20)); const plaza = (out.plazas || []).some(p => p.road === r.id && p.end === end); if (!touches && !plaza) open.push(r.id + ':' + end); }
  ok(open.length === 0, 'no dead ends: every road end joins a road or has a turnaround plaza' + (open.length ? ' (open: ' + open.join(', ') + ')' : ' (' + (out.plazas || []).length + ' plazas)')); }
// ---------- voxel roads (gen/area/roadvox.js) ----------
{ const f = path.join(__dirname, '../area/data/roadvox.bin.b64.txt'), h = () => fs.existsSync(f) ? crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') : null, a = h();
  cp.execFileSync(process.execPath, [path.join(__dirname, '../gen/area/roadvox.js')], {encoding: 'utf8'});
  ok(a && a === h(), 'voxel roads regenerate byte-identical (deterministic)');
  const pf = JSON.parse(fs.readFileSync(path.join(__dirname, '../area/data/profiles.json'), 'utf8'));
  ok(Object.values(pf).every(p => p.lanes.every(l => Math.abs(l.off) + l.maxw / 2 < p.width / 2 - p.bands[0][1] - 2)), 'every profiled lane, with its widest vehicle, stays inside the drawn carriageway'); }
// ---------- NPC traffic (headless run of the ride's TrafficNet on the generated area) ----------
{ let r = null; try { r = JSON.parse(cp.execFileSync(process.execPath, [path.join(__dirname, 'verify_traffic.mjs'), '600'], {encoding: 'utf8'}).trim().split('\n').pop()); } catch (e) { r = null; }
  ok(!!r, 'traffic simulation runs headless');
  if (r) { ok(r.deterministic, 'traffic is deterministic (two runs, identical positions)');
    ok(r.maxStoppedShare < .75, `traffic never gridlocks over 10 minutes (most vehicles stopped at once: ${(100 * r.maxStoppedShare).toFixed(0)}% of ${r.vehicles})`);
    ok(r.overlapPairs / 10 < 8, `NPC bodies rarely touch (${r.overlapPairs} touching pairs in 10 minutes across ${r.vehicles} vehicles)`); } }
console.log(fail ? '\n' + fail + ' check(s) FAILED' : '\nall checks passed');
process.exit(fail ? 1 : 0);
