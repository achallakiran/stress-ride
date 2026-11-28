'use strict';
// Which road types may touch end to end. Everything else needs an intermediate type (autoBridge) or is rejected.
// Rule of thumb: neighbours differ by at most one step in scale/quality (mud < lane < market < arterial < highway); grade-separated types join arterial/highway only.
const JOIN = {
  muddy_lane: ['residential_lane'],
  residential_lane: ['muddy_lane', 'market_street'],
  market_street: ['residential_lane', 'canopy_avenue', 'broad_arterial', 'underpass_road'],
  canopy_avenue: ['market_street', 'broad_arterial', 'underpass_road'],
  broad_arterial: ['market_street', 'canopy_avenue', 'metro_road', 'underpass_road', 'highway', 'flyover'],
  metro_road: ['broad_arterial'],
  underpass_road: ['market_street', 'canopy_avenue', 'broad_arterial'],
  highway: ['broad_arterial', 'flyover'],
  flyover: ['broad_arterial', 'highway'],
};
const can = (a, b) => a === b || (JOIN[a] || []).includes(b);
function path(a, b) { // shortest chain of types from a to b through allowed joins (BFS), used by autoBridge
  if (can(a, b)) return [a, b]; const q = [[a]], seen = new Set([a]);
  while (q.length) { const p = q.shift(), last = p[p.length - 1]; for (const n of JOIN[last] || []) { if (seen.has(n)) continue; const np = [...p, n]; if (n === b) return np; seen.add(n); q.push(np); } }
  return null;
}
module.exports = { JOIN, can, path };
