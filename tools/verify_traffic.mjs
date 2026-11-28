// Headless check of the NPC traffic network on the generated area data (run by tools/verify.js).
// Runs the same TrafficNet the ride uses, with no renderer, and prints one JSON line of measurements:
// determinism (two runs give identical positions), how many vehicles stand still over time (gridlock shows as nearly all),
// and how many vehicle pairs ever overlap.
import fs from 'fs';
import {TrafficNet} from '../area/js/traffic.js';
import {obb} from '../area/js/driver.js';

const dir = new URL('../area/data/', import.meta.url);
const area = JSON.parse(fs.readFileSync(new URL('compiled.json', dir))), objs = JSON.parse(fs.readFileSync(new URL('objects.json', dir))), lib = JSON.parse(fs.readFileSync(new URL('library.json', dir)));
const secs = +(process.argv[2] || 240);

function run(seconds, sample) {
  const R = {}; for (const r of area.roads) R[r.id] = r;
  const tv = objs.traffic.map(t => ({...t, k: 1, px: 0, py: 0, pz: 0, th: 0, len: lib[t.m] ? lib[t.m].size[0] : 40, wid: lib[t.m] ? lib[t.m].size[1] : 20}));
  const net = new TrafficNet({tv, R, area, G: area.groundLevel ?? 24, objs}), rider = {x: -9999, y: -9999, psi: 0, z: 0, v: 0}, out = {stopped: [], pairs: new Set()};
  for (let k = 1; k <= seconds * 30; k++) {
    net.update(1 / 30, rider, []);
    if (k % 3 === 0 && k > 30 * 20) for (const t of tv) { const q = []; net.grid.query(t.px, t.py, 70, q); for (const b of q) if (b.kind === 'npc' && b.id > t.id && (b.level || 0) === (t.level || 0) && obb(t.px, t.py, Math.cos(t.th), Math.sin(t.th), t.len / 2 - 1, t.wid / 2 - 1, b.px, b.py, Math.cos(b.th), Math.sin(b.th), b.len / 2 - 1, b.wid / 2 - 1)) out.pairs.add(t.id + '-' + b.id); }
    if (k % (30 * sample) === 0) out.stopped.push(tv.filter(t => t.c.v < 1).length);
  }
  out.sig = tv.map(t => t.px.toFixed(3) + ',' + t.py.toFixed(3)).join(';'); out.n = tv.length; return out;
}
const a = run(secs, 30), b = run(30, 30), c = run(30, 30);
console.log(JSON.stringify({vehicles: a.n, seconds: secs, deterministic: b.sig === c.sig, stoppedEvery30s: a.stopped, maxStoppedShare: Math.max(...a.stopped) / a.n, lastStoppedShare: a.stopped[a.stopped.length - 1] / a.n, overlapPairs: a.pairs.size}));
