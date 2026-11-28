'use strict';
// Variant layer. A variant spec is plain JSON:
//   { "seed": 12, "colors": { role: "#rrggbb" }, "opts": { name: value } }
// Each generator declares DEFAULTS (colour roles + options + allowed values). resolve() merges a spec onto them
// and rejects unknown roles/options, so typos never pass silently. An empty spec resolves to the defaults,
// which reproduces the original (v1) bytes exactly.
const { sc } = require('./voxkit');

function hex(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) return parseInt(v.slice(1), 16);
  throw new Error('bad colour ' + JSON.stringify(v));
}
const toHex = n => '#' + (n >>> 0).toString(16).padStart(6, '0');

function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function mulberry32(a) { // seeded PRNG: allowed because it is seeded; Math.random is never used
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// def = { colors: {role: 0xRRGGBB}, opts: {name: default}, enums: {name: [allowed]}, ranges: {name: [min, max]} }
function resolve(kind, spec, def) {
  spec = spec || {};
  for (const k of Object.keys(spec)) if (!['seed', 'colors', 'opts'].includes(k)) throw new Error(`${kind}: unknown spec key "${k}"`);
  const c = { ...def.colors }, o = { ...def.opts };
  for (const [k, v] of Object.entries(spec.colors || {})) {
    if (!(k in def.colors)) throw new Error(`${kind}: unknown colour role "${k}" (allowed: ${Object.keys(def.colors).join(', ')})`);
    c[k] = hex(v);
  }
  for (const [k, v] of Object.entries(spec.opts || {})) {
    if (!(k in def.opts)) throw new Error(`${kind}: unknown option "${k}" (allowed: ${Object.keys(def.opts).join(', ')})`);
    if (def.enums && def.enums[k] && !def.enums[k].includes(v)) throw new Error(`${kind}: option ${k} must be one of ${def.enums[k].join('|')}`);
    if (def.ranges && def.ranges[k] && (typeof v !== 'number' || v < def.ranges[k][0] || v > def.ranges[k][1])) throw new Error(`${kind}: option ${k} must be a number in [${def.ranges[k].join(', ')}]`);
    o[k] = v;
  }
  const isDefault = Object.keys(c).every(k => c[k] === def.colors[k]) && Object.keys(o).every(k => o[k] === def.opts[k]);
  const out = { kind, c, o, empty: isDefault, rng: mulberry32(((spec.seed | 0) ^ strHash(kind)) >>> 0), spec: null };
  if (!isDefault) { // canonical, minimal spec recorded in the model meta and the manifest
    out.spec = { seed: spec.seed | 0, colors: {}, opts: {} };
    for (const k of Object.keys(c)) if (c[k] !== def.colors[k]) out.spec.colors[k] = toHex(c[k]);
    for (const k of Object.keys(o)) if (o[k] !== def.opts[k]) out.spec.opts[k] = o[k];
  }
  return out;
}
function stamp(m, V) { if (V.spec) m.meta.variant = V.spec; return m; }

// Darken scattered patches on a plane y = const: paint scuffs/dust/dents without changing silhouette.
function scuff(F, rng, x0, x1, y, z0, z1, n, k) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(x0 + rng() * (x1 - x0)), z = Math.floor(z0 + rng() * (z1 - z0)), w = 2 + Math.floor(rng() * 3), h = 1 + Math.floor(rng() * 2);
    for (let dx = 0; dx < w; dx++) for (let dz = 0; dz < h; dz++) { const v = F.get(x + dx, y, z + dz); if (v) F.s(x + dx, y, z + dz, sc(v & 0xFFFFFF, k)); }
  }
}
// Real dent: remove one surface voxel and darken the one behind it.
function dent(F, rng, x0, x1, y, dir, z0, z1, n) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(x0 + rng() * (x1 - x0)), z = Math.floor(z0 + rng() * (z1 - z0));
    const inner = F.get(x, y + dir, z);
    if (F.get(x, y, z) && inner) { F.k(x, y, z); F.s(x, y + dir, z, sc(inner & 0xFFFFFF, 0.78)); }
  }
}
module.exports = { resolve, stamp, scuff, dent, hex, toHex, mulberry32, strHash };
