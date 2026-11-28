'use strict';
const { Model, hs, sc, mix } = require('./util');
// Data-driven road slices. x runs ALONG the road (L voxels), y runs ACROSS (sum of band widths). Road ground z: asphalt 3, footpath 5.
// One composed height field per slice (heightAt) so surface features blend by construction; joins are handled by profile blending in the game.
const C = { asphalt: 0x4A4A50, asphalt2: 0x55555B, concrete: 0xB8B4A8, mud: 0x7A5A3A, mud2: 0x6A4C30, paver: 0xB5654A, dirt: 0xA8855A, grass: 0x6B8F4A, kerb: 0xC9C5B8, drain: 0x3A3A3E, slab: 0x9A968C, wall: 0xD8C9A8, hedge: 0x3F7A3A, median: 0x8D9096, water: 0x6F8FA0, line: 0xF2EAD7, yline: 0xE8C23A, rock: 0x8A8478 };
const H0 = { asphalt: 3, concrete: 3, mud: 3, paver: 5, dirt: 4, grass: 4, kerb: 5, drain: 5, drain_open: 2, slab: 5, wall: 5, hedge: 5, median: 5, water: 1, rock: 6, nala: 1 };
const PROFILES = {
  market_street:   { bands: [['dirt', 8], ['drain_cov', 6], ['paver', 14], ['kerb', 2], ['asphalt', 58], ['kerb', 2], ['paver', 14], ['drain_cov', 6], ['dirt', 8]], overhead: 'bunting', rough: 0.4 },
  canopy_avenue:   { bands: [['grass', 12], ['paver', 14], ['kerb', 2], ['asphalt', 60], ['kerb', 2], ['paver', 14], ['grass', 12]], overhead: 'canopy', rough: 0.2 },
  broad_arterial:  { bands: [['paver', 12], ['kerb', 2], ['asphalt', 44], ['median', 6], ['asphalt', 44], ['kerb', 2], ['paver', 12]], overhead: 'none', rough: 0.15 },
  metro_road:      { bands: [['paver', 12], ['kerb', 2], ['asphalt', 40], ['median', 8], ['asphalt', 40], ['kerb', 2], ['paver', 12]], overhead: 'viaduct', rough: 0.15 },
  underpass_road:  { bands: [['wall', 4], ['paver', 8], ['asphalt', 52], ['paver', 8], ['wall', 4]], overhead: 'tunnel', rough: 0.9, humps: true },
  muddy_lane:      { bands: [['dirt', 10], ['mud', 54], ['dirt', 10], ['grass', 8]], overhead: 'none', rough: 1.4, features: ['ruts', 'puddles', 'potholes', 'trench'] },
  residential_lane:{ bands: [['wall', 3], ['drain_open', 5], ['paver', 6], ['concrete', 34], ['paver', 6], ['drain_open', 5], ['wall', 3]], overhead: 'none', rough: 0.3 },
  highway:         { bands: [['rock', 6], ['asphalt', 12], ['asphalt', 56], ['median', 6], ['asphalt', 56], ['asphalt', 12], ['rock', 6]], overhead: 'gantry', rough: 0.05, dashed: true },
  flyover:         { bands: [['paver', 4], ['asphalt', 70], ['paver', 4]], overhead: 'deck', rough: 0.05, elevated: 56, dashed: true },
};
function vnoise(x, y, seed, k) { const a = Math.floor(x / k), b = Math.floor(y / k), fx = x / k - a, fy = y / k - b, s = t => t * t * (3 - 2 * t);
  const v = (i, j) => hs(i + seed * 17, j, seed); return (v(a, b) * (1 - s(fx)) + v(a + 1, b) * s(fx)) * (1 - s(fy)) + (v(a, b + 1) * (1 - s(fx)) + v(a + 1, b + 1) * s(fx)) * s(fy); }
function slice(name, profileName, o = {}) {
  const P = PROFILES[profileName], L = o.length || 128, seed = o.seed || 1;
  const bands = []; let y = 0; for (const [k, w] of P.bands) { bands.push({ k, y0: y, y1: y + w }); y += w; }
  const Wd = y, ground = P.elevated ? 0 : 0, topZ = P.elevated ? P.elevated + 8 : P.overhead === 'tunnel' ? 70 : P.overhead === 'viaduct' ? 82 : P.overhead === 'canopy' ? 64 : P.overhead === 'gantry' ? 50 : 40;
  const m = new Model(name, [L, Wd, topZ + 4], { kind: 'environment', role: 'road_slice', tags: ['road', profileName], generator: 'gen/ext/roads.js#slice@1', profile: profileName, bands: P.bands, seed, roadYRange: [bands.find(b => b.k.startsWith('asphalt') || b.k === 'mud' || b.k === 'concrete').y0, [...bands].reverse().find(b => b.k.startsWith('asphalt') || b.k === 'mud' || b.k === 'concrete').y1] });
  const F = m.body, R = P.rough, bandAt = yy => bands.find(b => yy >= b.y0 && yy < b.y1);
  const H = [], COL = [], hole = [];
  for (let x = 0; x < L; x++) { H.push([]); COL.push([]); for (let yy = 0; yy < Wd; yy++) { const b = bandAt(yy); let h = H0[b.k] !== undefined ? H0[b.k] : 5, col = C[b.k] || C.slab;
    if (b.k === 'drain_cov') { col = (x >> 3) & 1 ? C.slab : sc(C.slab, 0.9); h = 5; } if (b.k === 'drain_open') { h = 2; col = C.drain; } if (b.k === 'paver') col = (((x >> 1) + (yy >> 1)) & 1) ? C.paver : sc(C.paver, 0.93);
    if (b.k === 'mud' || b.k === 'dirt' || b.k === 'grass') col = sc(col, 0.88 + hs(x, yy, 4) * 0.24);
    // band-limited roughness (2 octaves) on rideable surfaces only, tapered toward band edges so joins stay flush
    if (['asphalt', 'mud', 'concrete', 'dirt'].includes(b.k)) { const edge = Math.min(yy - b.y0, b.y1 - 1 - yy), tap = Math.min(1, edge / 4); const n = (vnoise(x, yy, seed, 14) - 0.5) * 2 + (vnoise(x, yy, seed + 5, 6) - 0.5) * 0.8; h += Math.round(n * R * 1.6 * tap + (P.humps ? 0 : 0)); }
    if (P.humps && b.k === 'asphalt') { const hu = Math.max(0, 3 - Math.abs(x - L * 0.3) / 3) + Math.max(0, 3 - Math.abs(x - L * 0.75) / 3); h += Math.round(hu); } // speed humps
    if (b.k === 'asphalt' || b.k === 'concrete') col = ((x ^ yy) & 5) === 0 && hs(x, yy, 9) > 0.7 ? C.asphalt2 : (b.k === 'concrete' ? C.concrete : C.asphalt);
    H[x].push(Math.max(1, h)); COL[x].push(col); } }
  const asp = bands.filter(b => b.k.startsWith('asphalt')), road = { y0: m.meta.roadYRange[0], y1: m.meta.roadYRange[1] };
  // lane markings (white dashes on centre, yellow on median edge)
  if (['market_street', 'canopy_avenue', 'highway', 'flyover'].includes(profileName)) { const cy = profileName === 'highway' ? Wd >> 1 : (road.y0 + road.y1) >> 1; for (let x = 0; x < L; x++) if (!(P.dashed) || (x % 12) < 7) for (const yy of (profileName === 'highway' ? [cy - 30, cy + 30] : [cy])) COL[x][yy] = C.line; }
  if (profileName === 'broad_arterial' || profileName === 'metro_road') for (let x = 0; x < L; x++) for (const b of bands.filter(b => b.k === 'asphalt')) if (x % 10 < 6) COL[x][(b.y0 + b.y1) >> 1] = C.line;
  // surface features written into the same height field
  const feats = P.features || (profileName === 'market_street' ? ['patch', 'manhole'] : profileName === 'broad_arterial' || profileName === 'highway' || profileName === 'flyover' ? ['patch'] : ['patch', 'potholes']);
  const rb = { y0: road.y0 + 3, y1: road.y1 - 3 };
  const blob = (cx, cy, rx, ry, depth, col, k) => { for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) for (let yy = Math.floor(cy - ry - 2); yy <= cy + ry + 2; yy++) { if (x < 0 || x >= L || yy < rb.y0 || yy >= rb.y1) continue; const ang = Math.atan2(yy - cy, x - cx), wob = 1 + 0.35 * Math.sin(ang * 3 + k) + 0.2 * Math.sin(ang * 5 + k * 2), d = Math.hypot((x - cx) / rx, (yy - cy) / ry) / wob; if (d < 1) { const dd = Math.round(depth * (1 - d * d)); H[x][yy] = Math.max(1, H[x][yy] - Math.max(1, dd)); COL[x][yy] = mix(COL[x][yy], 0x2A2A2E, 0.45); } else if (d < 1.25) COL[x][yy] = mix(COL[x][yy], C.asphalt2, 0.5); } };
  const R2 = n => hs(n, seed, 77);
  if (feats.includes('potholes')) for (let i = 0; i < 7; i++) { const sh = i % 4; const rx = [5, 8, 3, 6][sh], ry = [5, 3, 9, 4][sh]; blob(8 + R2(i) * (L - 16), rb.y0 + 6 + R2(i + 20) * (rb.y1 - rb.y0 - 12), rx, ry, 3, 0, i * 1.7); } // round, elongated, narrow, oval
  if (feats.includes('patch')) for (let i = 0; i < 3; i++) { const cx = 12 + R2(i + 40) * (L - 30), cy = rb.y0 + 8 + R2(i + 50) * (rb.y1 - rb.y0 - 20), w = 10 + Math.floor(R2(i + 60) * 8), h = 6 + Math.floor(R2(i + 70) * 8); for (let x = Math.floor(cx); x < cx + w && x < L; x++) for (let yy = Math.floor(cy); yy < cy + h && yy < rb.y1; yy++) { COL[x][yy] = mix(C.asphalt, 0x2A2A2E, 0.5); H[x][yy] = Math.max(H[x][yy], 3) + (x === Math.floor(cx) || x === Math.floor(cx + w - 1) ? 1 : 0); } } // darker raised patch with lip
  if (feats.includes('manhole')) for (let i = 0; i < 2; i++) { const cx = 20 + i * 60, cy = (road.y0 + road.y1) / 2 + (i ? 8 : -10); for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) if (Math.hypot(dx, dy) <= 3.2) { const x = cx + dx, yy = Math.floor(cy + dy); if (x >= 0 && x < L) { COL[x][yy] = Math.hypot(dx, dy) > 2.2 ? 0x8D9096 : 0x6A6A70; H[x][yy] = Math.max(1, H[x][yy] - 1); } } }
  if (feats.includes('ruts')) for (const cy of [road.y0 + 18, road.y1 - 18]) for (let x = 0; x < L; x++) { const off = Math.round(Math.sin(x / 11 + cy) * 3); for (let dy = -3; dy <= 3; dy++) { const yy = cy + off + dy; if (yy >= road.y0 && yy < road.y1) { H[x][yy] = Math.max(1, H[x][yy] - (Math.abs(dy) < 2 ? 2 : 1)); COL[x][yy] = sc(C.mud2, 0.85); } } }
  if (feats.includes('puddles')) for (let i = 0; i < 4; i++) { const cx = 12 + R2(i + 80) * (L - 24), cy = road.y0 + 10 + R2(i + 90) * (road.y1 - road.y0 - 20); for (let x = Math.floor(cx - 9); x <= cx + 9; x++) for (let yy = Math.floor(cy - 5); yy <= cy + 5; yy++) if (x >= 0 && x < L && Math.hypot((x - cx) / 9, (yy - cy) / 5) < 1 && H[x][yy] <= 3) { COL[x][yy] = mix(C.water, C.mud2, 0.25); H[x][yy] = Math.min(H[x][yy], 2); } }
  if (feats.includes('trench')) { const x0 = Math.floor(L * 0.55); for (let x = x0; x < x0 + 5; x++) for (let yy = road.y0 + 2; yy < road.y1 - 2; yy++) { H[x][yy] = 1; COL[x][yy] = 0x3A2A1E; } for (let yy = road.y0 + 2; yy < road.y1 - 2; yy += 6) { H[x0 + 1][yy] = 3; COL[x0 + 1][yy] = C.dirt; } } // pipe trench with a plank bridge
  // underpass: dip the road down inside the tunnel length
  const dip = x => profileName === 'underpass_road' ? -Math.round(2 * Math.sin(Math.PI * x / L)) : 0;
  const baseZ = P.elevated || 0;
  for (let x = 0; x < L; x++) for (let yy = 0; yy < Wd; yy++) { const b = bandAt(yy); let h = H[x][yy] + (b.k === 'asphalt' ? dip(x) : 0); h = Math.max(1, h);
    if (P.elevated) { if (yy >= road.y0 - 4 && yy < road.y1 + 4) { F.b(x, yy, P.elevated, x + 1, yy + 1, P.elevated + h - 1, COL[x][yy]); F.b(x, yy, P.elevated - 4, x + 1, yy + 1, P.elevated, C.concrete); } else F.b(x, yy, 0, x + 1, yy + 1, 3, C.asphalt); }
    else F.b(x, yy, 0, x + 1, yy + 1, h, COL[x][yy]); }
  // overhead & edge structures
  const o2 = P.overhead;
  if (b => 1) for (const b of bands) { if (b.k === 'kerb') for (let x = 0; x < L; x++) F.b(x, b.y0, 5, x + 1, b.y1, 6, C.kerb); if (b.k === 'wall') for (let x = 0; x < L; x++) F.b(x, b.y0, 5, x + 1, b.y1, profileName === 'underpass_road' ? topZ - 6 : 22 + (x >> 3) % 2, mix(C.wall, 0x8F7A5A, hs(x >> 3, b.y0, 3) * 0.4)); if (b.k === 'median') for (let x = 0; x < L; x++) { F.b(x, b.y0, 5, x + 1, b.y1, 8, C.median); if (x % 24 === 12 && profileName !== 'metro_road') F.b(x, b.y0 + b.y1 >> 1, 8, x + 1, (b.y0 + b.y1 >> 1) + 1, 26, 0x4A4A50); } if (b.k === 'rock') for (let x = 0; x < L; x++) F.b(x, b.y0, 5, x + 1, b.y1, 6 + Math.floor(hs(x, b.y0, 2) * 5), C.rock); }
  if (o2 === 'viaduct') { const mid = bands.find(b => b.k === 'median'), cy = (mid.y0 + mid.y1) >> 1; for (let x = 8; x < L; x += 64) F.b(x, cy - 3, 8, x + 6, cy + 3, 70, C.concrete); F.b(0, cy - 12, 70, L, cy + 12, 78, 0xC9C5B8); F.b(0, cy - 12, 78, L, cy - 11, 82, C.concrete); F.b(0, cy + 11, 78, L, cy + 12, 82, C.concrete); for (let x = 0; x < L; x += 10) F.b(x, cy - 2, 78, x + 1, cy + 2, 79, 0x4A4A50); }
  if (o2 === 'tunnel') { const t0 = Math.floor(L * 0.3), t1 = Math.floor(L * 0.7); F.b(t0, 0, topZ - 6, t1, Wd, topZ - 2, C.concrete); F.b(t0, 0, topZ - 2, t1, Wd, topZ, 0x6A6A70); for (let x = t0; x < t1; x += 3) F.b(x, 0, topZ, x + 1, Wd, topZ + 1, 0x4A4A50); F.b(t0, 20, topZ, t1, 22, topZ + 3, 0x8D9096); F.b(t0, Wd - 22, topZ, t1, Wd - 20, topZ + 3, 0x8D9096); for (let x = t0 + 4; x < t1 - 4; x += 12) F.b(x, Wd >> 1, topZ - 7, x + 3, (Wd >> 1) + 3, topZ - 6, 0xFFF3C4); } // short tunnel with railway deck above
  if (o2 === 'canopy') for (let x = 0; x < L; x += 32) for (const yy of [6, Wd - 7]) { F.b(x + 2, yy, 5, x + 5, yy + 3, 30, 0x5A4632); for (let dx = -12; dx <= 12; dx++) for (let dy = -14; dy <= 14; dy++) for (let dz = 0; dz < 14; dz++) { const d = Math.hypot(dx / 12, dy / 13, (dz - 7) / 7); if (d < 1 && hs(x + dx, yy + dy, dz) > 0.2) { const X = x + 3 + dx; if (X >= 0 && X < L) { const Y = yy + dy + (yy < Wd / 2 ? 8 : -8) * (dz > 6 ? 1 : 0.4) | 0; if (Y >= 0 && Y < Wd) F.s(X, Y, 34 + dz, sc(0x3F7A3A, 0.8 + hs(X, Y, dz) * 0.5)); } } } }
  if (o2 === 'bunting') for (let x = 0; x < L; x++) { if (x % 40 === 4) { F.b(x, 7, 5, x + 1, 8, 36, 0x5A4632); F.b(x, Wd - 9, 5, x + 1, Wd - 8, 36, 0x5A4632); } const z = 34 - Math.round(3 * Math.sin(x / 10)); F.s(x, 8, z, [0xE8A21A, 0xC8325A, 0x2F7D4F][(x >> 1) % 3]); F.s(x, Wd - 9, z, [0xE8A21A, 0xC8325A, 0x2F7D4F][(x >> 1) % 3]); }
  if (o2 === 'gantry') { const gx = Math.floor(L / 2); for (const yy of [2, Wd - 4]) F.b(gx, yy, 6, gx + 2, yy + 2, 44, 0x8D9096); F.b(gx, 2, 44, gx + 2, Wd - 2, 48, 0x2F7D4F); F.b(gx, 20, 44, gx, 26, 48, 0xF2EAD7); }
  if (o2 === 'deck') { for (const yy of [road.y0 - 4, road.y1 + 3]) { F.b(0, yy, P.elevated, L, yy + 1, P.elevated + 7, C.concrete); for (let x = 0; x < L; x += 8) F.b(x, yy, P.elevated + 7, x + 1, yy + 1, P.elevated + 9, 0x8D9096); } for (let x = 10; x < L; x += 60) F.b(x, (road.y0 + road.y1) / 2 - 4, 0, x + 8, (road.y0 + road.y1) / 2 + 4, P.elevated - 4, C.concrete); F.b(0, 0, 0, L, Wd, 3, C.asphalt); } // piers + ground below
  m.anchor('lane_centre', [0, (road.y0 + road.y1) / 2, P.elevated || 3]).anchor('road_y0', [0, road.y0, 0]).anchor('road_y1', [0, road.y1, 0]);
  return m;
}
const KEYS = Object.keys(PROFILES);
module.exports = { slice, PROFILES, KEYS };
