'use strict';
const { Model, hs, sc, mix, variant } = require('./util');
// Configurable Indian-style buildings. Front faces +y (street), back at y=0, length along x.
// spec: { type, style: old|new, width, depth, floors, floorH, seed } -- width/depth/floors/floorH are the "scripts that grow buildings".
const GL = 0x7FA3B8, GLD = 0x3F6E8A, CON = 0xA8A59C, CONd = 0x8F8C84;
const PAINT_OLD = [0xD9B88F, 0xC9A27A, 0xB9C6A0, 0xCF9A8A, 0xE0CFA0, 0x9DB5B8];
const PAINT_NEW = [0xE9E3D2, 0xF2EAD7, 0xC9D6DF, 0xD8C8B8, 0xBFC9B8];
const TYPES = ['house', 'apartment', 'tower', 'techpark', 'heritage', 'shrine'];
const LIM = { house: { w: [24, 60], d: [24, 56], f: [1, 3] }, apartment: { w: [40, 120], d: [30, 64], f: [3, 9] }, tower: { w: [36, 80], d: [36, 70], f: [10, 20] }, techpark: { w: [80, 200], d: [50, 110], f: [4, 12] }, heritage: { w: [50, 110], d: [34, 64], f: [2, 3] }, shrine: { w: [20, 40], d: [20, 36], f: [1, 1] } };
const DEFAULTS = { type: 'house', style: 'old', width: 36, depth: 32, floors: 2, floorH: 14, seed: 1 };

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function validate(s) {
  if (!TYPES.includes(s.type)) throw new Error('building.type ' + s.type);
  if (!['old', 'new'].includes(s.style)) throw new Error('building.style ' + s.style);
  const L = LIM[s.type];
  for (const [k, key] of [['width', 'w'], ['depth', 'd'], ['floors', 'f']]) if (!(s[k] >= L[key][0] && s[k] <= L[key][1])) throw new Error(`building.${k}=${s[k]} outside ${L[key]} for ${s.type}`);
  if (!(s.floorH >= 10 && s.floorH <= 18)) throw new Error('building.floorH ' + s.floorH);
  if (s.floors * s.floorH + 14 > 400) throw new Error('building too tall');
}
function windows(F, x0, x1, z0, h, y, style, R, col, shut) {
  for (let x = x0; x < x1 - 3; x += 7) { const wz = z0 + 4;
    if (style === 'new') { F.b(x, y, z0 + 2, x + 5, y + 1, z0 + h - 3, GL); F.b(x, y, z0 + 2, x + 5, y + 1, z0 + 3, CONd); }
    else { F.b(x, y, wz, x + 4, y + 1, wz + h - 8, 0x2A2A2E); F.b(x - 1, y, wz - 1, x + 5, y + 1, wz, 0xE9E3D2); if (shut && R() > 0.4) { F.b(x - 2, y, wz, x - 1, y + 1, wz + h - 8, 0x4F7A4F); F.b(x + 4, y, wz, x + 5, y + 1, wz + h - 8, 0x4F7A4F); } } }
}
function weather(F, W, D, H, R, amount, stains) { // old buildings: streaks, patches of exposed brick, moss on the roofline
  for (let i = 0; i < amount; i++) { const x = Math.floor(R() * W), z = 4 + Math.floor(R() * (H - 4)); if (F.get(x, D - 1, z) || F.get(x, D - 2, z)) { const col = R() > 0.5 ? 0x9A5A3E : stains; const l = 2 + Math.floor(R() * 6); for (let k = 0; k < l; k++) for (let yy = D - 3; yy < D; yy++) if (F.get(x, yy, z - k)) F.s(x, yy, z - k, sc(col, 0.9 + R() * 0.2)); } }
}
function water(F, x, y, z, R) { F.b(x, y, z, x + 7, y + 7, z + 6, 0x2A2A2E); F.b(x + 1, y + 1, z + 6, x + 6, y + 6, z + 7, 0x3A3A3E); F.b(x, y, z - 2, x + 7, y + 1, z, CONd); }
function ac(F, x, y, z) { F.b(x, y, z, x + 4, y + 2, z + 3, 0xE9E3D2); F.b(x + 1, y + 1, z + 1, x + 3, y + 2, z + 2, 0x4A4A50); }
function balcony(F, x, y, z, w, col, rail) { F.b(x, y, z, x + w, y + 3, z + 1, col); F.b(x, y + 2, z + 1, x + w, y + 3, z + 4, rail); }

function building(spec) {
  const s = { ...DEFAULTS, ...(spec || {}) };
  validate(s);
  const R = rng(s.seed * 7919 + s.floors * 31 + s.width), old = s.style === 'old';
  const W = s.width, D = s.depth, fh = s.floorH, N = s.floors, base = old ? 3 : 4;
  const wallH = base + N * fh, roofH = s.type === 'house' && old ? 10 : s.type === 'heritage' ? 14 : s.type === 'shrine' ? 26 : 12;
  const H = Math.min(400, wallH + roofH + 12);
  const nm = `bldg_${s.type}_${s.style}`;
  const m = new Model(nm, [W, D, H], { kind: 'environment', role: 'building', tags: ['building', s.type, s.style], generator: 'gen/ext/buildings.js#building@1', spec: { ...s }, noVox: W > 256 || D > 256 || H > 256 });
  const F = m.body, paint = (old ? PAINT_OLD : PAINT_NEW)[Math.floor(R() * (old ? PAINT_OLD : PAINT_NEW).length)];
  const wall = c => F.b(0, 0, 0, W, D, wallH, c, old ? 0.1 : 0.04);
  F.b(0, 0, 0, W, D, base, CON, 0.08); // plinth
  if (s.type === 'house') {
    F.b(1, 1, base, W - 1, D - 1, wallH, paint, old ? 0.1 : 0.04);
    for (let f = 0; f < N; f++) { windows(F, 4, W - 6, base + f * fh, fh, D - 1, s.style, R, null, old); if (f > 0) F.b(0, D - 4, base + f * fh - 1, W, D, base + f * fh, CONd); }
    F.b(W / 2 - 3, D - 1, base, W / 2 + 3, D, base + 10, old ? 0x6B4A2E : 0x4A3A2E); // door
    if (old) { for (let i = 0; i < 6; i++) { const rz = wallH + i * 2; for (let x = i; x < W - i; x++) for (let y = 0; y < D; y++) F.s(x, y, rz, R() > 0.12 ? 0xB5502F : 0x9A4326); } for (let x = 0; x < W; x += 2) F.b(x, D, wallH, x + 1, D + 0, wallH + 1, 0xB5502F); F.b(W - 8, D - 8, wallH + 4, W - 5, D - 5, wallH + 14, 0x9A5A3E); } // clay tile gable roof + chimney
    else { F.b(0, 0, wallH, W, D, wallH + 2, CONd); F.b(0, D - 2, wallH + 2, W, D, wallH + 5, paint); water(F, 4, 4, wallH + 2, R); ac(F, W - 10, D - 2, base + fh + 4); if (N > 1) balcony(F, 6, D - 4, base + fh - 1, 12, CONd, 0x2A2A2E); }
  } else if (s.type === 'apartment') {
    F.b(1, 1, base, W - 1, D - 1, wallH, paint, old ? 0.12 : 0.05);
    for (let f = 0; f < N; f++) { windows(F, 4, W - 4, base + f * fh, fh, D - 1, s.style, R, null, old); for (let x = 6; x < W - 12; x += 22) { if (old) { F.b(x, D - 1, base + f * fh + 1, x + 10, D + 3, base + f * fh + 2, CONd); F.b(x, D + 2, base + f * fh + 2, x + 10, D + 3, base + f * fh + 5, 0x6B4A2E); } else balcony(F, x, D - 1, base + f * fh + 1, 10, CON, GL); if (R() > 0.5) ac(F, x + 12, D - 1, base + f * fh + 5); } }
    F.b(0, 0, wallH, W, D, wallH + 2, CONd); for (let x = 4; x < W - 10; x += 14) water(F, x, 6, wallH + 2, R); F.b(W / 2 - 5, D - 2, base, W / 2 + 5, D, base + 11, 0x3A3A3E);
    if (!old) F.b(0, D - 1, 0, W, D, 3, 0xD8D8D4); // new: stilt parking band
  } else if (s.type === 'tower') {
    const core = (x0, x1, y0, y1, z1) => F.b(x0, y0, base, x1, y1, z1, mix(GLD, GL, 0.5));
    core(0, W, 0, D, wallH);
    for (let f = 0; f < N; f++) { const z = base + f * fh; F.b(0, 0, z, W, D, z + 2, CON); F.b(0, D - 1, z + 2, W, D, z + fh, GL); for (let x = 0; x < W; x += 6) F.b(x, D - 1, z + 2, x + 1, D, z + fh, CONd); for (let y = 0; y < D; y += 6) F.b(W - 1, y, z + 2, W, y + 1, z + fh, GLD); }
    F.b(2, 2, wallH, W - 2, D - 2, wallH + 6, CON); F.b(W / 2 - 4, D / 2 - 4, wallH + 6, W / 2 + 4, D / 2 + 4, H - 1, CONd); F.b(W / 2 - 1, D / 2 - 1, H - 1, W / 2 + 1, D / 2 + 1, H, 0xE03030); // crown + antenna
    F.b(W / 2 - 8, D - 3, 0, W / 2 + 8, D, 10, 0xE9E3D2);
  } else if (s.type === 'techpark') {
    const wing = (x0, x1, f) => { const h = base + f * fh; F.b(x0, 0, 0, x1, D, h, mix(0xC9D6DF, GL, 0.35)); for (let k = 0; k < f; k++) { const z = base + k * fh; F.b(x0, D - 1, z + 2, x1, D, z + fh - 1, GL); F.b(x0, D - 3, z, x1, D, z + 2, CON); F.b(x0, D - 1, z + 2, x1, D, z + 4, 0xE9E3D2); } F.b(x0, 0, h, x1, D, h + 2, CONd); return h; };
    const wA = Math.floor(W * 0.34), wB = Math.floor(W * 0.28);
    const h1 = wing(0, wA, N), h2 = wing(wA, W - wB, Math.max(2, N - 2)), h3 = wing(W - wB, W, N);
    F.b(wA - 2, 6, base, wA + 2, D - 4, base + 2 * fh, GL); F.b(0, D - 1, 0, W, D, 3, 0x5C6B58);
    F.b(wA + 4, D - 8, 0, wA + 24, D, 12, 0xD8D8D4); F.b(wA + 4, D - 8, 12, wA + 24, D, 14, 0x2F5F8F); // lobby canopy
    F.b(W / 2 - 14, D - 5, h2 + 2, W / 2 + 14, D - 2, h2 + 9, 0x2F5F8F); for (let x = W / 2 - 12; x < W / 2 + 12; x += 4) F.b(x, D - 5, h2 + 5, x + 2, D - 4, h2 + 8, 0xF2EAD7); // logo band
    for (let k = 0; k < 3; k++) F.b(8 + k * 12, 8, h1 + 2, 16 + k * 12, 16, h1 + 6, 0xA5C6D8); // solar/hvac
  } else if (s.type === 'heritage') {
    F.b(1, 1, base, W - 1, D - 1, wallH, 0xE6D9B4, 0.12);
    for (let f = 0; f < N; f++) { for (let x = 6; x < W - 6; x += 9) { F.b(x, D - 1, base + f * fh + 3, x + 5, D, base + f * fh + fh - 2, 0x2A2A2E); F.b(x - 1, D - 1, base + f * fh + fh - 2, x + 6, D, base + f * fh + fh - 1, 0xE9E3D2); F.b(x + 1, D - 1, base + f * fh + fh - 1, x + 4, D, base + f * fh + fh + 1, 0xE9E3D2); } F.b(0, D - 2, base + f * fh, W, D, base + f * fh + 1, 0xC7B88F); }
    const cols = Math.floor(W / 14); for (let i = 0; i <= cols; i++) { const x = 4 + i * Math.floor((W - 12) / Math.max(1, cols)); F.b(x, D, base, x + 3, D + 4 > D ? D : D, wallH - 2, 0xF2EAD7); F.b(x, D - 3, base, x + 3, D, wallH - 2, 0xF2EAD7); } // pillars
    F.b(0, 0, wallH, W, D, wallH + 3, 0xC7B88F); F.b(W / 2 - 14, D - 4, wallH + 3, W / 2 + 14, D, wallH + 12, 0xE6D9B4); F.b(W / 2 - 3, D - 3, wallH + 12, W / 2 + 3, D, wallH + 14, 0xD9A21B); // pediment + finial
    F.b(2, 2, wallH + 3, 10, 10, wallH + 11, 0xE6D9B4); F.b(W - 10, 2, wallH + 3, W - 2, 10, wallH + 11, 0xE6D9B4); // chhatri bases
    weather(F, W, D, wallH, R, 80, 0x5A6B48);
  } else if (s.type === 'shrine') {
    F.b(0, 0, 0, W, D, 4, 0xD8D0BC); F.b(3, 3, 4, W - 3, D - 3, 14, old ? 0xD9B88F : 0xF2EAD7, 0.06); F.b(W / 2 - 3, D - 3, 4, W / 2 + 3, D - 2, 12, 0x2A2A2E);
    for (let k = 0; k < 12; k++) { const inset = Math.floor(k * 0.9), z = 14 + k; F.b(3 + inset, 3 + inset, z, W - 3 - inset, D - 3 - inset, z + 1, k % 3 === 0 ? 0xE0C060 : (old ? 0xD9A07A : 0xF2D6B8), 0.05); } // shikhara
    F.b(W / 2 - 1, D / 2 - 1, 26, W / 2 + 1, D / 2 + 1, Math.min(H, 33), 0xE8C23A); F.b(W / 2 - 4, D - 2, 1, W / 2 + 4, D, 5, 0xE9E3D2); for (let x = 4; x < W - 4; x += 3) F.s(x, D - 3, 15, [0xF08A1C, 0xE8A21A][x % 2]);
  }
  if (old) weather(F, W, D, wallH, R, Math.floor(W * N * 0.8), 0x5A6B48);
  m.anchor('door', [W / 2, D, 0]).anchor('roof', [W / 2, D / 2, wallH + 2]).anchor('front_left', [0, D, 0]).anchor('front_right', [W, D, 0]);
  return m;
}
const LIB = {
  house_old:      { type: 'house', style: 'old', width: 40, depth: 34, floors: 2, floorH: 14, seed: 3 },
  house_new:      { type: 'house', style: 'new', width: 44, depth: 36, floors: 3, floorH: 14, seed: 5 },
  apartment_old:  { type: 'apartment', style: 'old', width: 76, depth: 40, floors: 4, floorH: 14, seed: 7 },
  apartment_new:  { type: 'apartment', style: 'new', width: 84, depth: 44, floors: 8, floorH: 14, seed: 9 },
  tower_new:      { type: 'tower', style: 'new', width: 52, depth: 48, floors: 16, floorH: 14, seed: 11 },
  techpark_new:   { type: 'techpark', style: 'new', width: 160, depth: 80, floors: 8, floorH: 14, seed: 13 },
  heritage_old:   { type: 'heritage', style: 'old', width: 84, depth: 44, floors: 2, floorH: 18, seed: 15 },
  shrine_old:     { type: 'shrine', style: 'old', width: 30, depth: 28, floors: 1, floorH: 14, seed: 17 },
};
module.exports = { building, validate, LIB, LIM, TYPES, DEFAULTS };
