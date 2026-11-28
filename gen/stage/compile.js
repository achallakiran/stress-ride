'use strict';
// Stage compiler: map config (data/stages/*.json) -> compiled stage (centreline samples, transitions, set pieces). Deterministic; no randomness except seeded mulberry.
const fs = require('fs'), path = require('path');
const { can, path: bridge } = require('./joins');
const { PROFILES } = require('../ext/roads');
const RP = require('../ext/ramps');
const STEP = 4, TRANS = 48;
const width = t => t === 'flyover' ? 78 : PROFILES[t].bands.reduce((a, b) => a + b[1], 0);
function roadWidth(t) { return width(t); }
function norm(t) { return t === 'flyover_span' ? 'flyover' : t; }
function expand(segs, autoBridge, errors, label) {
  const out = [];
  for (const s of segs) { const t = norm(s.type), prev = out.length ? norm(out[out.length - 1].type) : null;
    if (prev && !can(prev, t)) { if (!autoBridge) { errors.push(`${label}: ${prev} cannot join ${t} directly`); } else { const p = bridge(prev, t); if (!p) errors.push(`${label}: no path ${prev} -> ${t}`); else for (const mid of p.slice(1, -1)) out.push({ type: mid === 'flyover' ? 'flyover_span' : mid, length: 300, radius: 0, auto: true }); } }
    out.push({ ...s }); }
  return out;
}
function run(cfg, auto, pose, label, errors, all) {
  const segs = expand(cfg, auto, errors, label);
  let { x, y, th } = pose; const out = [];
  segs.forEach((sg, i) => {
    const t = norm(sg.type); let L = sg.length;
    if (sg.type === 'flyover_span') { const o = { ...RP.DEFAULTS, kind: 'flyover', ...(sg.span || {}) }; L = RP.plan(o).Ltot; sg.length = L; sg.spanSpec = o; }
    const k = sg.radius ? 1 / sg.radius : 0, samples = [];
    for (let s = 0; s <= L; s += STEP) { const prev = out.length ? norm(out[out.length - 1].type) : null; const tr = prev && prev !== t && s < TRANS ? { from: prev, t: s / TRANS } : null; samples.push([+x.toFixed(1), +y.toFixed(1), +th.toFixed(4), +s.toFixed(1), tr ? tr.from : null, tr ? +tr.t.toFixed(3) : 1]); x += Math.cos(th) * STEP; y += Math.sin(th) * STEP; th += k * STEP; }
    out.push({ id: `${label}${i}`, type: sg.type, norm: t, length: L, radius: sg.radius || 0, width: roadWidth(t), auto: !!sg.auto, zone: sg.zone || null, spanSpec: sg.spanSpec || null, samples, transitionIn: out.length && norm(out[out.length - 1].type) !== t ? { from: norm(out[out.length - 1].type), length: TRANS, rule: 'blend width, surface colour and edge kit across the zone; band set switches at 50%' } : null });
  });
  all.push(...out); return { x, y, th, segs: out };
}
function compile(cfg) {
  const errors = [], all = [];
  const main = run(cfg.main.map(s => ({ ...s })), cfg.autoBridge, { x: 0, y: 0, th: cfg.startHeading || 0 }, 'm', errors, all);
  const branches = [];
  for (const [bi, b] of (cfg.branches || []).entries()) {
    const host = main.segs[b.fromSegment]; if (!host) { errors.push('branch host missing'); continue; }
    const k = Math.min(host.samples.length - 1, Math.round(b.at / STEP)), [hx, hy, hth] = host.samples[k], side = b.side === 'right' ? -1 : 1, off = host.width / 2 + 2;
    const bx = hx - Math.sin(hth) * side * off, by = hy + Math.cos(hth) * side * off;
    if (!can(norm(host.type), norm(b.segments[0].type))) errors.push(`branch ${bi}: ${host.type} cannot join ${b.segments[0].type}`);
    const sub = []; const r = run(b.segments.map(s => ({ ...s })), cfg.autoBridge, { x: bx, y: by, th: hth + side * Math.PI / 2 }, 'b' + bi + '_', errors, sub);
    branches.push({ host: host.id, at: b.at, side: b.side || 'left', segments: sub }); }
  return { name: cfg.name, seed: cfg.seed, errors, main: all.filter(s => s.id.startsWith('m')), branches, setPieces: cfg.setPieces || [], profiles: Object.fromEntries(Object.entries(PROFILES).map(([k, v]) => [k, v.bands])), landmarks: cfg.landmarks || [] };
}
if (require.main === module) {
  const f = process.argv[2] || path.join(__dirname, '../../data/stages/bangalore_run.json');
  const out = compile(JSON.parse(fs.readFileSync(f, 'utf8')));
  if (out.errors.length) { console.error(out.errors.join('\n')); process.exit(1); }
  const dst = f.replace('.json', '.compiled.json'); fs.writeFileSync(dst, JSON.stringify(out)); console.log('compiled', dst, out.main.length, 'main segments,', out.branches.length, 'branches');
}
module.exports = { compile, TRANS };
