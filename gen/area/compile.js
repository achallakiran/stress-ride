'use strict';
// Area compiler: a connected road network (spline roads with typed sections, overlay flyovers, loop ramps) -> samples, elevation, junctions, validation.
const fs = require('fs'), path = require('path');

// rail line profile: embankment rises to a bridge deck high enough for road traffic to pass beneath (clearance >= 40 voxels)
function railSamples(rl) {
  const P = [rl.pts[0], ...rl.pts, rl.pts[rl.pts.length - 1]], pts = [];
  for (let i = 1; i < P.length - 2; i++) for (let j = 0; j < 30; j++) { const t = j / 30, t2 = t * t, t3 = t2 * t, [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    pts.push([0, 1].map(a => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3))); }
  pts.push(rl.pts[rl.pts.length - 1]);
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  let sb = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.hypot(p[0] - rl.bridgeAt[0], p[1] - rl.bridgeAt[1]); if (d < bd) { bd = d; sb = cum[i]; } });
  const sm = t => t * t * (3 - 2 * t), base = 4, top = rl.deckRise || 30, plateau = 75, downLen = 300;
  return pts.map((p, i) => { const s = cum[i], d = s - sb; let f; if (Math.abs(d) <= plateau) f = 1; else if (d < 0) f = sm(Math.max(0, 1 - (-d - plateau) / Math.max(1, sb - plateau))); else f = sm(Math.max(0, 1 - (d - plateau) / downLen));
    const th = i < pts.length - 1 ? Math.atan2(pts[i + 1][1] - p[1], pts[i + 1][0] - p[0]) : Math.atan2(p[1] - pts[i - 1][1], p[0] - pts[i - 1][0]);
    return [+p[0].toFixed(2), +p[1].toFixed(2), +th.toFixed(4), +s.toFixed(2), +(base + (top - base) * f).toFixed(2)]; });
}
const { can } = require('../stage/joins');
const { PROFILES } = require('../ext/roads');
const RP = require('../ext/ramps');
const STEP = 4, TRANS = 48;
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const widthOf = t => t === 'flyover' || t === 'flyover_span' ? 78 : PROFILES[t].bands.reduce((a, b) => a + b[1], 0);
const norm = t => t === 'flyover_span' ? 'flyover' : t;
function catmull(pts, perSeg = 24) { // uniform Catmull-Rom through pts, dense, then resample by arc length
  const P = [pts[0], ...pts, pts[pts.length - 1]], dense = [];
  for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < perSeg; k++) { const t = k / perSeg, t2 = t * t, t3 = t2 * t, [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    dense.push([0, 1].map(a => 0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3))); }
  dense.push(pts[pts.length - 1]); return resample(dense);
}
function resample(dense) {
  const out = []; let acc = 0, next = 0;
  for (let i = 0; i < dense.length - 1; i++) { const a = dense[i], b = dense[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (next <= acc + L + 1e-9) { const t = (next - acc) / (L || 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); next += STEP; } acc += L; }
  return out;
}
function withHeading(xy) { return xy.map((p, i) => { const a = xy[Math.max(0, i - 1)], b = xy[Math.min(xy.length - 1, i + 1)]; return [p[0], p[1], Math.atan2(b[1] - a[1], b[0] - a[0]), i * STEP]; }); }
function arc(l) { const R = l.radius, h0 = l.heading * Math.PI / 180, sw = l.sweep * Math.PI / 180, dir = Math.sign(sw), n = Math.ceil(Math.abs(sw) * R / STEP), pts = [];
  const cx = l.p0[0] + Math.cos(h0 + dir * Math.PI / 2) * R, cy = l.p0[1] + Math.sin(h0 + dir * Math.PI / 2) * R, a0 = Math.atan2(l.p0[1] - cy, l.p0[0] - cx);
  for (let i = 0; i <= n; i++) { const a = a0 + sw * i / n; pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); } return pts; }
function nearestIdx(samples, q, from = 0) { let best = from, bd = 1e18; for (let i = from; i < samples.length; i++) { const d = (q.x !== undefined ? Math.abs(samples[i][0] - q.x) : 0) + (q.y !== undefined ? Math.abs(samples[i][1] - q.y) : 0); if (d < bd) { bd = d; best = i; } } return best; }
function compile(cfg) {
  const errors = [], roads = [], byId = {};
  for (const r of cfg.roads) {
    let xy;
    if (r.pts) xy = catmull(r.pts); else if (r.loop) xy = arc(r.loop); else if (r.follow) { const host = byId[r.follow.road], a = nearestIdx(host.samples, { x: r.follow.fromX }), b = nearestIdx(host.samples, { x: r.follow.toX }); xy = host.samples.slice(a, b + 1).map(s => [s[0], s[1]]); }
    const sm = withHeading(xy), secs = []; let from = 0;
    r.sections.forEach((sc, k) => { const to = sc.until ? nearestIdx(sm, sc.until, from) : sm.length - 1; secs.push({ type: sc.type, norm: norm(sc.type), from, to, width: widthOf(sc.type) }); from = to; });
    if (r.loop) secs.forEach(s => { s.width = 44; });
    const road = { id: r.id, name: r.name, overlay: !!r.follow, host: r.follow ? r.follow.road : undefined, samples: [], sections: secs };
    // elevation (voxels above ground level) and blend info per sample
    for (let i = 0; i < sm.length; i++) {
      const si = secs.findIndex((s, k) => i >= s.from && (i < s.to || k === secs.length - 1)), sec = secs[si], prev = si > 0 ? secs[si - 1] : null;
      let z = 0; const rel = (i - sec.from) * STEP, L = (sec.to - sec.from) * STEP;
      if (sec.type === 'flyover_span' || (r.follow && sec.type === 'flyover_span')) { const rise = 36, Lr = Math.ceil(1.5 * rise / 0.14); const pl = Math.max(0, L - 2 * Lr), Lr2 = (L - pl) / 2; z = rel < Lr2 ? rise * smooth(rel / Lr2) : rel < Lr2 + pl ? rise : rise * (1 - smooth((rel - Lr2 - pl) / Lr2)); }
      if (sec.type === 'underpass_road') { const D = 22, Lr = Math.ceil(1.5 * D / 0.14), pl = Math.max(0, L - 2 * Lr), Lr2 = (L - pl) / 2; z = -(rel < Lr2 ? D * smooth(rel / Lr2) : rel < Lr2 + pl ? D : D * (1 - smooth((rel - Lr2 - pl) / Lr2))); }
      const tr = prev && prev.norm !== sec.norm && rel < TRANS ? { from: prev.norm, t: +(rel / TRANS).toFixed(3) } : null;
      road.samples.push([+sm[i][0].toFixed(1), +sm[i][1].toFixed(1), +sm[i][2].toFixed(4), sm[i][3], +z.toFixed(2), si, tr ? tr.from : null, tr ? tr.t : 1]);
    }
    roads.push(road); byId[r.id] = road;
    if (r.loop) road.loopSpec = r.loop;
  }
  // loop ramps: climb to the height of the deck they merge into
  for (const road of roads) if (road.loopSpec) { const host = byId[road.loopSpec.endsOn], e = road.samples[road.samples.length - 1]; let bi = 0, bd = 1e18; host.samples.forEach((s, i) => { const d = Math.hypot(s[0] - e[0], s[1] - e[1]); if (d < bd) { bd = d; bi = i; } }); const Z = host.samples[bi][4], L = road.samples.length;
    road.samples.forEach((s, i) => { s[4] = +(Z * smooth(i / (L - 1))).toFixed(2); }); road.mergeZ = Z; road.peakGrade = +(1.5 * Z / ((L - 1) * STEP)).toFixed(3); }
  // junctions: contacts between roads, clustered, validated
  const grid = new Map(), K = 160, key = (x, y) => Math.floor(x / K) + ',' + Math.floor(y / K);
  roads.forEach((r, ri) => r.samples.forEach((s, si) => { const k = key(s[0], s[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([ri, si]); }));
  const pairs = new Map();
  roads.forEach((r, ri) => r.samples.forEach((s, si) => { if (si % 2) return; const gx = Math.floor(s[0] / K), gy = Math.floor(s[1] / K);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [rj, sj] of grid.get((gx + i) + ',' + (gy + j)) || []) { if (rj <= ri) continue; const o = roads[rj]; if (o.overlay && o.id === 'orr_fly' && r.id === 'orr') continue; if (r.overlay && r.id === 'orr_fly' && o.id === 'orr') continue;
      const t = o.samples[sj], w1 = r.sections[s[5]].width, w2 = o.sections[t[5]].width, d = Math.hypot(s[0] - t[0], s[1] - t[1]); if (d < (w1 + w2) / 2 * 0.75) { const k = ri + '|' + rj; if (!pairs.has(k)) pairs.set(k, []); pairs.get(k).push({ x: (s[0] + t[0]) / 2, y: (s[1] + t[1]) / 2, si, sj, ri, rj, d }); } } }));
  const junctions = [];
  for (const [k, list] of pairs) { const clusters = []; for (const c of list) { const cl = clusters.find(q => Math.hypot(q.x - c.x, q.y - c.y) < 200); if (cl) { cl.items.push(c); } else clusters.push({ x: c.x, y: c.y, items: [c] }); }
    for (const cl of clusters) { const best = cl.items.reduce((a, b) => (b.d < a.d ? b : a)), A = roads[best.ri], B = roads[best.rj], sa = A.samples[best.si], sb = B.samples[best.sj], ta = A.sections[sa[5]].norm, tb = B.sections[sb[5]].norm, dz = Math.abs(sa[4] - sb[4]);
      const nearEnd = (r, i) => i * STEP < 60 || (r.samples.length - 1 - i) * STEP < 60; const kind = dz >= 24 ? 'grade_separated' : (nearEnd(A, best.si) || nearEnd(B, best.sj)) ? 'T' : 'X';
      const j = { a: A.id, b: B.id, x: +cl.x.toFixed(0), y: +cl.y.toFixed(0), typeA: ta, typeB: tb, kind, dz: +dz.toFixed(1), rule: kind === 'grade_separated' ? 'separated by height or depth' : 'at grade: types must be in the join matrix' };
      if (kind !== 'grade_separated' && !can(ta, tb)) errors.push(`junction ${A.id} x ${B.id} at (${j.x},${j.y}): ${ta} cannot meet ${tb} at grade`);
      junctions.push(j); } }
  // No dead ends: every road end that touches no other road (open ground or map edge) gets a circular turnaround plaza with a central island, tangent to the old end.
  const plazas = [];
  for (const r of roads) { if (r.overlay || r.loopSpec) continue;
    for (const end of ['start', 'end']) { const sa = r.samples, e = end === 'start' ? sa[0] : sa[sa.length - 1], q = end === 'start' ? sa[Math.min(sa.length - 1, 5)] : sa[Math.max(0, sa.length - 6)];
      if (roads.some(o => o !== r && o.samples.some(t => Math.hypot(t[0] - e[0], t[1] - e[1]) < 60 && Math.abs(t[4] - e[4]) < 20))) continue;
      const rad = Math.max(46, r.sections[e[5]].width / 2 + 16), ux = q[0] - e[0], uy = q[1] - e[1], m = Math.hypot(ux, uy) || 1;
      plazas.push({ road: r.id, end, x: +(e[0] + ux / m * rad).toFixed(1), y: +(e[1] + uy / m * rad).toFixed(1), r: +rad.toFixed(1), ri: +(rad * 0.3).toFixed(1), ex: +e[0].toFixed(1), ey: +e[1].toFixed(1) }); } }
  const railOut = Object.assign({}, cfg.rail, { samples: railSamples(cfg.rail) });
  return { name: cfg.name, seed: cfg.seed, size: cfg.size, groundLevel: cfg.groundLevel, errors, roads, junctions, plazas, rail: railOut, metro: cfg.metro, nala: cfg.nala, lake: cfg.lake, regions: cfg.regions, landmarks: cfg.landmarks, profiles: Object.fromEntries(Object.entries(PROFILES).map(([k, v]) => [k, v.bands])) };
}
if (require.main === module) {
  const f = process.argv[2] || path.join(__dirname, '../../data/areas/utopia_bagmane.area.json'), out = compile(JSON.parse(fs.readFileSync(f, 'utf8')));
  if (out.errors.length) { console.error(out.errors.join('\n')); process.exit(1); }
  fs.writeFileSync(f.replace('.area.json', '.compiled.json'), JSON.stringify(out)); console.log('roads', out.roads.length, 'junctions', out.junctions.length, 'samples', out.roads.reduce((a, r) => a + r.samples.length, 0));
  for (const j of out.junctions) console.log(j.kind.padEnd(16), j.a.padEnd(10), j.b.padEnd(10), j.typeA, '/', j.typeB, `(${j.x},${j.y})`);
  for (const r of out.roads) if (r.mergeZ !== undefined) console.log(r.id, 'merge z', r.mergeZ, 'peak grade', r.peakGrade);
}
module.exports = { compile };
