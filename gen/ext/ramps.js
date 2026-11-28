'use strict';
const { Model, hs, sc, mix } = require('./util');
// Grade-separated road spans: flyovers (up and over) and underpasses (down and under), straight or curved.
// Two independent curves, both config: PLAN (centreline heading, constant curvature 1/R, R=0 is straight) and PROFILE
// (eased ramp, plateau, eased ramp). Ramp length is derived from maxGrade so slope never exceeds it.
// One surface: every voxel column comes from the same z(s), so ramps, deck, walls and piers cannot disagree.
const C = { asphalt: 0x4A4A50, asphalt2: 0x55555B, concrete: 0xB8B4A8, conc2: 0xA8A59C, line: 0xF2EAD7, ground: 0x7A6E56, grass: 0x6B8F4A, paver: 0xB5654A, wall: 0xC9C5B8, rail: 0x8D9096, sleeper: 0x5A4632, dark: 0x2A2A2E };
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);   // zero slope at both ends: no kink where it meets level road
const DEFAULTS = { kind: 'flyover', rise: 36, maxGrade: 0.14, plateau: 120, width: 44, radius: 0, arcDeg: 0, loop: false, seed: 1 };
function plan(o) {
  const peak = 1.5 * o.rise / o.maxGrade;            // smoothstep peak slope = 1.5 * rise / length
  const Lr = o.loop ? 0 : Math.ceil(peak);
  const Ltot = o.loop ? Math.ceil(peak) : 2 * Lr + o.plateau;
  return { Lr, Ltot };
}
function zOf(o, P, s) {                              // elevation above/below the surrounding level, as a function of arc length
  if (o.loop) return o.rise * smooth(s / P.Ltot);
  if (s < P.Lr) return o.rise * smooth(s / P.Lr);
  if (s < P.Lr + o.plateau) return o.rise;
  return o.rise * (1 - smooth((s - P.Lr - o.plateau) / P.Lr));
}
function validate(o) {
  if (!['flyover', 'underpass'].includes(o.kind)) throw new Error('ramps.kind ' + o.kind);
  if (!(o.maxGrade >= 0.06 && o.maxGrade <= 0.22)) throw new Error('ramps.maxGrade ' + o.maxGrade);
  if (!(o.rise >= 12 && o.rise <= 60)) throw new Error('ramps.rise ' + o.rise);
  if (!(o.width >= 30 && o.width <= 90)) throw new Error('ramps.width ' + o.width);
  if (o.radius !== 0 && o.radius < Math.max(o.width * 1.6, 60)) throw new Error('ramps.radius too tight for width: ' + o.radius);
  if (o.loop && !o.radius) throw new Error('ramps.loop needs radius');
}
function span(name, spec) {
  const o = { ...DEFAULTS, ...spec }; validate(o);
  const P = plan(o), W2 = o.width / 2, up = o.kind === 'flyover', G = up ? 3 : o.rise + 6; // G = surrounding ground level
  const kappa = o.radius ? 1 / o.radius : 0, STEP = 0.5;
  // 1. dry run of the centreline to get the bounding box
  const pts = []; let x = 0, y = 0, th = 0;
  for (let s = 0; s <= P.Ltot; s += STEP) { pts.push([x, y, th, s]); x += Math.cos(th) * STEP; y += Math.sin(th) * STEP; th += kappa * STEP; }
  const M = W2 + 12; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [px, py] of pts) { x0 = Math.min(x0, px - M); x1 = Math.max(x1, px + M); y0 = Math.min(y0, py - M); y1 = Math.max(y1, py + M); }
  const SX = Math.ceil(x1 - x0), SY = Math.ceil(y1 - y0), SZ = (up ? o.rise + 14 : G + 8);
  const m = new Model(name, [SX, SY, SZ], { kind: 'environment', role: 'road_span', tags: ['road', o.kind, kappa ? 'curved' : 'straight', ...(o.loop ? ['loop'] : [])], generator: 'gen/ext/ramps.js#span@1', spec: o, noVox: SX > 256 || SY > 256 || SZ > 256, grade: { peak: +(1.5 * o.rise / (o.loop ? P.Ltot : P.Lr)).toFixed(3) } });
  const F = m.body, put = (px, py, z, c) => F.s(Math.round(px - x0), Math.round(py - y0), z, c);
  // 2. ground plate
  for (let i = 0; i < SX; i++) for (let j = 0; j < SY; j++) F.b(i, j, 0, i + 1, j + 1, G, up ? sc(C.grass, 0.85 + hs(i, j, 1) * 0.3) : sc(C.ground, 0.9 + hs(i, j, 2) * 0.2));
  if (!up) for (let i = 0; i < SX; i++) for (let j = 0; j < SY; j++) if (hs(i >> 3, j >> 3, 4) > 0.82) F.s(i, j, G - 1, C.grass);
  // 3. walk the centreline; at each station sweep across the carriageway
  const bridge = !up && !o.radius ? [Math.floor(P.Ltot / 2) - 14, Math.floor(P.Ltot / 2) + 14] : null;
  for (const [px, py, h, s] of pts) {
    const z = Math.round(zOf(o, P, s)), nx = -Math.sin(h), ny = Math.cos(h), surf = up ? G + z : G - z, deckTop = up ? surf : surf; 
    for (let t = -W2 - 3; t <= W2 + 3; t += STEP) {
      const X = px + nx * t, Y = py + ny * t, at = Math.abs(t), edge = at > W2, inB = bridge && s >= bridge[0] && s <= bridge[1];
      let top = up ? G + z : G - z;                                     // road surface level (voxel top)
      if (up) {
        const high = z > 12; // embankment below 12 voxels, slab on piers above
        if (!edge) {
          const body = high ? top - 4 : 0; for (let k = body; k < top; k++) put(X, Y, k, k >= top - 1 ? C.asphalt : (high ? C.concrete : C.ground));
          const mark = (Math.abs(t) < 0.8 && (Math.floor(s) % 12) < 7) || Math.abs(at - (W2 - 5)) < 0.55; if (mark) put(X, Y, top - 1, C.line); else if (hs(Math.floor(X), Math.floor(Y), 7) > 0.93) put(X, Y, top - 1, C.asphalt2);
        } else { for (let k = high ? top - 4 : 0; k < top + 4; k++) put(X, Y, k, (k >= top + 2 && (Math.floor(s) % 6) < 3) ? C.concrete : (k >= top + 2 ? C.conc2 : C.concrete)); }
      } else {
        if (!edge) { if (inB) { continue; } for (let k = top; k < G + 1; k++) F.k(Math.round(X - x0), Math.round(Y - y0), k); put(X, Y, top - 1, C.asphalt); const mark = (Math.abs(t) < 0.8 && (Math.floor(s) % 12) < 7) || Math.abs(at - (W2 - 5)) < 0.55; if (mark) put(X, Y, top - 1, C.line); }
        else { const dep = G - top; for (let k = 0; k < G; k++) put(X, Y, k, dep >= 2 && k >= top ? C.concrete : (hs(Math.floor(X), Math.floor(Y), k) > 0.5 ? C.ground : sc(C.ground, 0.92))); if (dep >= 2) put(X, Y, G - 1, C.conc2); }
      }
    }
    // piers under the elevated deck: centreline, every 56 voxels of arc where the deck is clear of the ground
    if (up && z > 12 && Math.abs((s % 56) - 28) < 3.2) for (let t = -3; t <= 3; t += STEP) for (let k = 0; k < G + z - 4; k++) put(px + nx * t, py + ny * t, k, k > G + z - 10 ? C.conc2 : C.concrete);
  }
  // 4. railway bridge over the underpass: deck level with the ground, rails and sleepers across the road
  if (bridge) for (const [px, py, h, s] of pts) if (s >= bridge[0] && s <= bridge[1]) { const nx = -Math.sin(h), ny = Math.cos(h); for (let t = -W2 - 3; t <= W2 + 3; t += STEP) { const X = px + nx * t, Y = py + ny * t; for (let k = G - 5; k < G; k++) put(X, Y, k, k === G - 5 ? C.dark : C.concrete); put(X, Y, G, ((Math.floor(s) % 3) === 0) ? C.sleeper : C.ground); if (Math.abs(s - (bridge[0] + 9)) < 0.5 || Math.abs(s - (bridge[0] + 19)) < 0.5) put(X, Y, G, C.rail); } }
  m.anchor('start', [pts[0][0] - x0, pts[0][1] - y0, up ? G : G]).anchor('end', [pts[pts.length - 1][0] - x0, pts[pts.length - 1][1] - y0, up ? G : G]).anchor('ground_level', [0, 0, G]);
  return m;
}
const LIB = {
  flyover_span:         { kind: 'flyover', rise: 36, plateau: 120, width: 44 },
  flyover_curved_span:  { kind: 'flyover', rise: 36, plateau: 150, width: 44, radius: 190 },
  flyover_loop_ramp:    { kind: 'flyover', rise: 30, width: 40, radius: 80, loop: true, maxGrade: 0.14 },
  underpass_dip:        { kind: 'underpass', rise: 22, plateau: 80, width: 44, maxGrade: 0.14 },
  underpass_curved_dip: { kind: 'underpass', rise: 22, plateau: 60, width: 44, radius: 160, maxGrade: 0.14 },
};
module.exports = { span, validate, plan, zOf, LIB, DEFAULTS };
