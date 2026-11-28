// Traffic network and NPC fleet.
//  - Lanes: every vehicle belongs to a lane group (road, direction, lane offset). A lane group has a centreline Path.
//  - Plans: a vehicle follows a queue of path segments: lane -> connector -> lane. A connector is a smooth curve from the vehicle's lane to the lane it turns into
//    (T-junction turn, turn-off at a junction, host transfer onto the flyover deck, hand-over to the next lane group, or a U-turn at a road end).
//    A connector is only accepted if the vehicle's steering can follow it (curvature limit from its wheelbase and steering lock); otherwise it starts earlier or is stretched.
//  - Motion: each vehicle is a Chassis driven by a Driver (steer, throttle, brake), exactly as the rider is driven by the player. Nothing teleports or blends.
// Randomness is seeded (deterministic). Tunables in NET (here) and DRV (driver.js), VEH (vehicle.js).
import {Path, lanePath, hermite, maxCurvature, roadAt} from './paths.js';
import {Junctions} from './junction.js';
import {Chassis} from './vehicle.js';
import {Driver, Grid, DRV, remaining} from './driver.js';
const RANK = {highway: 7, broad_arterial: 6, metro_road: 6, flyover: 6, market_street: 5, canopy_avenue: 5, underpass_road: 4, residential_lane: 2, muddy_lane: 1};      // right of way at crossings: bigger road first, through traffic before turning traffic
export const NET = {turnP: .06, seed: 20261129, horizon: 150, step: 1 / 30, backs: [0, 24, 48, 72], leads: [28, 50, 75], minAhead: 10};
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export class TrafficNet {
  constructor(world) {
    const {tv, R, area, G} = world; Object.assign(this, {R, tv, G, rnd: mulberry(NET.seed), lanes: [], byRoad: new Map(), turns: new Map(), grid: new Grid(), events: [], acc: 0, time: 0, ctl: {steer: 0, throttle: 0, brake: 0}});
    const g = new Map();
    const mk = d => { const k = d.road + '|' + d.a + '|' + Math.round(d.lane / 6) + '|' + d.sign; let L = g.get(k); if (!L) { L = {road: d.road, a: d.a, b: d.b, sign: d.sign, lane: d.lane, spd: d.spd, n: 0, list: [], path: null}; g.set(k, L); this.lanes.push(L); (this.byRoad.get(d.road) || this.byRoad.set(d.road, []).get(d.road)).push(L); } return L; };
    for (const d of world.objs.lanes) mk(d);      // the lane network comes from the generated config, so a lane exists even where no vehicle spawned on it
    for (const t of tv) { const L = mk({road: t.road, a: t.a, b: t.b, sign: Math.sign(t.v), lane: t.lane, spd: Math.abs(t.v)}); L.list.push(t); L.n++; t.lg = L; }
    for (const L of this.lanes) L.cap = Math.ceil(L.n * 1.25) + 2;      // cap: optional turn-offs never overfill a lane, so densities stay near their design values
    const add = (road, e) => { (this.turns.get(road) || this.turns.set(road, []).get(road)).push(e); };
    for (const j of area.junctions) { if (j.kind === 'grade_separated') continue; if (!R[j.a] || !R[j.b]) continue; const sA = this.nearestS(j.a, j.x, j.y), sB = this.nearestS(j.b, j.x, j.y), endA = this.endOf(j.a, sA), endB = this.endOf(j.b, sB);
      add(j.a, {x: j.kind === 'X', s: sA, to: j.b, toS: sB, signs: endB === 0 ? [1] : endB === 1 ? [-1] : [1, -1], stem: endA !== null}); add(j.b, {x: j.kind === 'X', s: sB, to: j.a, toS: sA, signs: endA === 0 ? [1] : endA === 1 ? [-1] : [1, -1], stem: endB !== null}); }
    for (const r of area.roads) if (r.host && R[r.host]) { const sa = r.samples, s0 = sa[0], s1 = sa[sa.length - 1]; add(r.host, {s: this.nearestS(r.host, s0[0], s0[1]), to: r.id, toS: 0, signs: [1], stem: false}); add(r.host, {s: this.nearestS(r.host, s1[0], s1[1]), to: r.id, toS: s1[3], signs: [-1], stem: false}); }
    this.plazas = area.plazas || []; this.jx = new Junctions(area, R); this.boxStop = {kind: 'box'};
    this.rb = {px: 0, py: 0, th: 0, len: 28, wid: 12, pz: 0, vx: 0, vy: 0, v: 0, kind: 'rider'};
    // place every vehicle on its lane path, keep the initial layout free of overlaps, and start it at its design speed
    for (const L of this.lanes) { const p = this.laneP(L), us = L.list.map(t => ({t, u: p.uOfS(t.s)})).sort((a, b) => a.u - b.u);
      for (let i = 0; i < us.length; i++) { const e = us[i]; if (i) { const q = us[i - 1], need = (q.t.len + e.t.len) / 2 + 8; if (e.u - q.u < need) e.u = q.u + need; } e.u = Math.min(e.u, p.len - 1);
        const t = e.t, a = p.at(e.u); t.id = tv.indexOf(t); t.kind = 'npc'; t.c = new Chassis(t.len, t.wid); Object.assign(t.c, {x: a.x, y: a.y, psi: a.th}); t.v0 = Math.abs(t.v); t.c.v = t.v0 * .85; t.q = [{p, u: e.u, u0: e.u, end: p.len, L, kind: 'lane', prio: this.rank(L.road) * 10 + 5, level: this.R[L.road].host ? 1 : 0}]; t.waitT = 0; t.prio = t.q[0].prio; t.seen = new Set();
        t.pt = this.rnd() * DRV.perceive; t.gap = 1e9; t.vLead = 0; t.vCap = 1e9; t.honkAt = -9; t.retry = 0; this.publish(t, a); } }
  }
  rank(road) { return RANK[this.R[road].sections[0].norm] ?? 3; }
  laneP(L) { return L.path || (L.path = lanePath(this.R[L.road].samples, L.a, L.b, L.lane, L.sign, this.G)); }
  nearestS(road, x, y) { let bd = 1e18, bs = 0; for (const s of this.R[road].samples) { const d = (s[0] - x) ** 2 + (s[1] - y) ** 2; if (d < bd) { bd = d; bs = s[3]; } } return bs; }
  endOf(road, s) { const sa = this.R[road].samples, len = sa[sa.length - 1][3]; return s < 70 ? 0 : s > len - 70 ? 1 : null; }
  pickLane(road, sign, s, only, cost) { const c = (only || this.byRoad.get(road) || []).filter(L => L.sign === sign); if (!c.length) return null; let best = [], bd = 1e18; for (const L of c) { const d = s < L.a ? L.a - s : s > L.b ? s - L.b : 0; if (d < bd - 1e-6) { bd = d; best = [L]; } else if (Math.abs(d - bd) < 1e-6) best.push(L); } if (cost) { let m = 1e18; for (const L of best) m = Math.min(m, cost(L)); best = best.filter(L => cost(L) <= m + 1e-6); } return best[Math.floor(this.rnd() * best.length)]; }
  publish(t, a) { const c = t.c; const f = t.pub; t.ox = f ? t.px : c.x; t.oy = f ? t.py : c.y; t.oth = f ? t.th : c.psi; t.pub = 1;      // last published pose, so the renderer can draw between ticks
    t.px = c.x; t.py = c.y; t.th = c.psi; t.pz = (a || t.q[0].p.at(t.q[0].u)).z; t.level = t.q[0].level; t.v = c.v; t.vx = Math.cos(c.psi) * c.v; t.vy = Math.sin(c.psi) * c.v; }
  // ---------- planning ----------
  // Try to build lane -> connector -> lane starting near uEnd on the vehicle's last lane segment. sTf(A) gives the road s to aim at on lane L2 for a connector leaving pose A.
  connect(t, last, uEnd, L2, sTf, kind, mk) {
    const P2 = this.laneP(L2), uMin = (t.q.length > 1 ? last.u0 : last.u) + NET.minAhead + t.c.v * 1.1, kLim = .6 / t.c.wb; let best = null;
    for (const back of NET.backs) { const uc = Math.min(last.p.len - 1, Math.max(uMin, uEnd - back)), A = last.p.at(uc);
      for (const lead of kind === 'u' ? [0, 14] : NET.leads) { const sT = Math.max(L2.a + 6, Math.min(L2.b - 6, sTf(A) + L2.sign * lead)), uT = P2.uOfS(sT); if (uT > P2.len - 4) continue; const B = P2.at(uT), ch = Math.hypot(B.x - A.x, B.y - A.y);
        for (const m of kind === 'u' ? [50, 70, 95, 130] : [ch * .9, ch * 1.25, ch * 1.7]) { const conn = mk ? mk(A, B, m) : hermite(A, B, Math.max(m, 12), Math.max(m, 12)), k = maxCurvature(conn);
          if (!best || k < best.k) best = {conn, k, uc, uT, P2}; if (k <= kLim) return this.commit(t, last, best, L2, kind); } } }
    return best ? this.commit(t, last, best, L2, kind) : false; }
  commit(t, last, b, L2, kind) {
    last.end = b.uc; const old = t.lg; old.list.splice(old.list.indexOf(t), 1); L2.list.push(t); t.lg = L2; t.seen = new Set(); t.road = L2.road;
    t.q.push({p: b.conn, u: 0, u0: 0, end: b.conn.len, kind: 'conn', mv: kind, L: null, level: last.level && this.R[L2.road].host ? 1 : 0, prio: Math.min(this.rank(old.road), this.rank(L2.road)) * 10 + 1}, {p: b.P2, u: b.uT, u0: b.uT, end: b.P2.len, L: L2, kind: 'lane', prio: this.rank(L2.road) * 10 + 5, level: this.R[L2.road].host ? 1 : 0}); return true; }
  plan(t) {
    const last = t.q[t.q.length - 1]; if (last.kind !== 'lane') return; const L = last.L, sg = L.sign, p = last.p, u0 = t.q.length > 1 ? last.u0 : last.u, rem = last.end - u0;
    const sNow = p.at(u0).s, tl = this.turns.get(L.road) || [], cs = [];
    for (const e of tl) { if (t.seen.has(e)) continue; const ds = (e.s - sNow) * sg; if (ds > 60 + t.c.v * 1.1 && ds < rem - 20 && ds < NET.horizon) cs.push([ds, e]); }
    cs.sort((x, y) => x[0] - y[0]);
    // optional turn-offs: left only, from the kerb lane, and only at T junctions (crossroads are crossed straight on)
    for (const [, e] of cs) { t.seen.add(e); if (e.stem || e.x || e.to === L.road || this.rnd() > NET.turnP) continue; if (!this.kerb(L)) continue; const L2 = this.joinLane(L, e.s, e.to, e.toS, true); if (!L2 || L2.list.length >= L2.cap) continue;
      if (this.connect(t, last, p.uOfS(e.s) - 40, L2, () => e.toS, 'turn')) return; }
    if (rem <= NET.horizon) { last.dead = !this.route(t, last); }
  }
  // Left-hand traffic: optional turn-offs are left turns from the kerb lane into the kerb lane, so they cross no other stream. Crossing a road straight on goes through a controlled junction (junction.js).
  heading(road, sign, s) { return roadAt(this.R[road].samples, s)[2] + (sign < 0 ? Math.PI : 0); }
  kerb(L) { return (this.byRoad.get(L.road) || []).filter(q => q.sign === L.sign && Math.abs(q.a - L.a) < 30).every(q => Math.abs(L.lane) >= Math.abs(q.lane)); }
  // joining another road: prefer the left turn (crosses nobody); straight on where the roads meet at a shallow angle; a right turn only where nothing else exists. The lane must lead away from the junction.
  joinLane(L, s, to, toS, leftOnly) {
    const h0 = this.heading(L.road, L.sign, s), opts = [];
    for (const sg of [1, -1]) { const h1 = this.heading(to, sg, toS), d = Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)); if (Math.abs(d) < 2.6) opts.push({sg, d, k: d > .35 ? 0 : d > -.35 ? 1 : 2}); }
    opts.sort((a, b) => a.k - b.k);
    for (const o of opts) { if (leftOnly && o.k !== 0) continue; const M = this.pickLane(to, o.sg, toS, null, N => o.k === 2 ? Math.abs(N.lane) : -Math.abs(N.lane)); if (M && (o.sg > 0 ? M.b - toS : toS - M.a) > 120) return M; }
    return null; }
  // what to do at the end of this lane group
  route(t, last) {
    const L = last.L, sg = L.sign, endS = sg > 0 ? L.b : L.a, road = this.R[L.road], sa = road.samples, len = sa[sa.length - 1][3], uEnd = last.p.len;
    if (sg > 0 ? endS < len - 75 : endS > 75) {      // the road goes on past this lane's domain: hand over to the next lane group of the same road
      const c = (this.byRoad.get(L.road) || []).filter(M => M.sign === sg && M !== L && (sg > 0 ? M.a <= endS + 60 && M.b > endS + 20 : M.b >= endS - 60 && M.a < endS - 20));
      for (const M of c.sort((p, q) => Math.abs(p.lane - L.lane) - Math.abs(q.lane - L.lane))) if (this.connect(t, last, uEnd, M, () => (sg > 0 ? Math.max(M.a, endS) : Math.min(M.b, endS)), 'next')) return true; if (c.length) return false; }
    const tl = this.turns.get(L.road) || [], near = tl.filter(e => Math.abs(e.s - endS) < 110 && e.stem);
    if (near.length) { const e = near[0], M = this.joinLane(L, endS, e.to, e.toS, false); return !!M && this.connect(t, last, uEnd, M, () => e.toS, 'stem'); }      // a road that ends on another joins it
    if (road.host) { const hs = this.R[road.host].samples, q = sa[Math.max(0, Math.min(sa.length - 1, Math.round(endS / 4)))], sT = this.nearestS(road.host, q[0], q[1]), M = this.pickLane(road.host, sg, sT); return !!M && this.connect(t, last, uEnd, M, () => sT, 'host'); }
    const M = this.pickLane(L.road, -sg, endS, null, N => Math.abs(N.lane + L.lane));      // mirror lane: inner turns into inner, outer into outer
    if (!M) return false;
    const pz = this.plazas.find(q => q.road === L.road && q.end === (endS > len / 2 ? 'end' : 'start'));
    if (!pz) return this.connect(t, last, uEnd, M, A => A.s, 'u');
    // turnaround plaza: a one-lane roundabout. Every lane feeds the same ring (clockwise, left-hand traffic) a lane-width inside the plaza edge, so entering streams merge instead of crossing.
    const R = pz.r - 15;
    return this.connect(t, last, uEnd, M, A => A.s, 'u', (A, B) => this.ring(A, B, pz, R));
  }
  // Path from pose A round the plaza island (centre pz, radius R, clockwise) and out to pose B. Entry and exit are the antipodal points whose tangents match the approach and departure headings.
  ring(A, B, pz, R) {
    const h = A.th, ln = -Math.sin(h), lm = Math.cos(h), E = {x: pz.x + R * ln, y: pz.y + R * lm, th: h, z: A.z, s: A.s}, X = {x: pz.x - R * ln, y: pz.y - R * lm, th: h + Math.PI, z: B.z, s: B.s}, p = new Path();
    const d1 = Math.hypot(E.x - A.x, E.y - A.y) * 1.1 + 8, d2 = Math.hypot(B.x - X.x, B.y - X.y) * 1.1 + 8, c1 = hermite(A, E, d1, d1), n = Math.ceil(Math.PI * R / 3), c2 = hermite(X, B, d2, d2);
    for (let i = 0; i < c1.x.length - 1; i++) p.push(c1.x[i], c1.y[i], c1.th[i], c1.z[i], A.s);
    const f0 = h + Math.PI / 2; for (let i = 0; i <= n; i++) { const f = f0 - Math.PI * i / n; p.push(pz.x + R * Math.cos(f), pz.y + R * Math.sin(f), f - Math.PI / 2, A.z + (B.z - A.z) * i / n, A.s); }
    for (let i = 1; i < c2.x.length; i++) p.push(c2.x[i], c2.y[i], c2.th[i], c2.z[i], B.s);
    return p.finish();
  }
  // ---------- per-tick ----------
  update(dt, rider, cows) {
    this.events.length = 0; const r = this.rb; r.px = rider.x; r.py = rider.y; r.th = rider.psi; r.pz = rider.z; r.level = rider.deck ? 1 : 0; r.v = Math.abs(rider.v); r.vx = Math.cos(rider.ang) * rider.v; r.vy = Math.sin(rider.ang) * rider.v; this.cows = cows;
    this.acc += Math.min(dt, .1); while (this.acc >= NET.step) { this.acc -= NET.step; this.time += NET.step; this.tick(NET.step); } this.alpha = this.acc / NET.step;
  }
  // Waiting cycles (A waits for B, B for A, or longer rings round a junction box) cannot clear on their own. In each one, exactly one member, the highest in a single strict order
  // (priority, then lower id), stops counting the vehicle it waits for for a moment and moves on; everyone else keeps waiting. Its own sensing still sees everyone else.
  breakCycles() {
    const now = this.time, rank = (a, b) => a.prio !== b.prio ? a.prio > b.prio : a.id < b.id;
    for (const t of this.tv) {
      if (t.ignore && now > t.ignoreT) t.ignore = null;
      const ring = []; let c = t; while (c && c.kind === 'npc' && ring.length < 16 && !ring.includes(c)) { ring.push(c); c = c.blocker; }
      if (c !== t || ring.length < 2) continue;
      let w = ring[0]; for (const m of ring) if (rank(m, w)) w = m;
      if (w !== t || !t.blocker) continue;
      t.ignore = t.blocker; t.ignoreT = now + 1.2; t.blocker = null; t.gap = 1e9; t.pt = 0;
    }
  }
  tick(h) {
    const grid = this.grid, tv = this.tv, ctl = this.ctl; grid.clear(); for (const t of tv) grid.add(t); grid.add(this.rb); if (this.cows) for (const c of this.cows) { c.kind = 'cow'; c.pz = c.z; c.v = 0; grid.add(c); }
    this.breakCycles();
    for (const t of tv) {
      const g = t.q[0]; g.u = g.p.project(t.c.x, t.c.y, g.u); if (g.u >= g.end - 1.5 && t.q.length > 1) { t.q.shift(); t.q[0].u = Math.max(t.q[0].u0, t.q[0].p.project(t.c.x, t.c.y, t.q[0].u0, 0, 30)); }
      t.retry -= h; if (t.q[t.q.length - 1].dead) { if (t.retry <= 0) { t.retry = .5; const l = t.q[t.q.length - 1]; l.dead = false; this.plan(t); if (t.q[t.q.length - 1] === l) l.dead = true; } } else this.plan(t);
      t.pt -= h; if (t.pt <= 0) { Driver.sense(t, grid); const js = this.jx.gate(t, grid, this.time); if (js !== null && js < t.gap) { t.gap = js; t.vLead = 0; t.blocker = this.boxStop; } t.pt = DRV.perceive * (.8 + .4 * this.rnd());
        const b = t.blocker; if (b && (b.kind === 'rider' || b.kind === 'cow') && t.gap < DRV.honkDist && this.time - t.honkAt > DRV.honkEvery) { t.honkAt = this.time; this.events.push({t: 'honk', x: t.px, y: t.py, big: t.len > 70, d: Math.hypot(t.px - this.rb.px, t.py - this.rb.py), cow: b.kind === 'cow'}); } }
      else if (t.gap < 1e8) t.gap = Math.max(0, t.gap - (t.c.v - t.vLead) * h);
      if (t.c.v < 4 && t.blocker && t.blocker.kind === "npc") t.waitT += h; else if (t.c.v > 8) t.waitT = 0;
      t.prio = t.q[0].prio + Math.min(80, t.waitT * 5);      // waiting raises priority, so no standoff at a crossing can last
      Driver.control(t, ctl); t.c.step(h, ctl, t.v0 * 1.2 + 5); this.publish(t);
    }
  }
}
