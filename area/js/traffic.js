// Traffic network: lanes, lane keeping and routing. Vehicles never vanish or spawn in view.
//  - Lane keeping: followers brake for their leader (t.kl); order inside a lane is preserved.
//  - Routing: at a lane end a vehicle continues onto the road it meets (T junction), onto the host road (flyover deck) or, at a plaza, makes a U-turn into the opposite lane.
//    While passing a junction on a through road it may turn off (TURN_P). A transfer only happens when the entry gap in the target lane is clear; otherwise the vehicle waits at the junction.
// Transfers blend the drawn pose over BLEND seconds, so the turn is a smooth glide. Randomness is seeded (deterministic).
export const NET = {turnP: .12, entryGap: 16, blend: 1.2, seed: 20261129};
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export class TrafficNet {
  constructor(world) {
    const {tv, R, area} = world; this.R = R; this.tv = tv; this.rnd = mulberry(NET.seed); this.lanes = []; this.byRoad = new Map(); this.turns = new Map(); const g = new Map();
    for (const t of tv) { const k = t.road + '|' + t.a + '|' + Math.round(t.lane / 6) + '|' + Math.sign(t.v); let L = g.get(k); if (!L) { L = {road: t.road, a: t.a, b: t.b, sign: Math.sign(t.v), lane: 0, spd: 0, n: 0, list: [], act: []}; g.set(k, L); this.lanes.push(L); (this.byRoad.get(t.road) || this.byRoad.set(t.road, []).get(t.road)).push(L); }
      L.list.push(t); t.kl = 1; L.lane += t.lane; L.spd += Math.abs(t.v); L.n++; t.lg = L; }
    for (const L of this.lanes) { L.lane /= L.n; L.spd /= L.n; L.cap = Math.ceil(L.n * 1.25) + 1; }      // cap: optional turn-offs never overfill a lane, so densities stay near their design values
    const add = (road, e) => { (this.turns.get(road) || this.turns.set(road, []).get(road)).push(e); };
    for (const j of area.junctions) { if (j.kind === 'grade_separated') continue; if (!R[j.a] || !R[j.b]) continue; const sA = this.nearestS(j.a, j.x, j.y), sB = this.nearestS(j.b, j.x, j.y), endA = this.endOf(j.a, sA), endB = this.endOf(j.b, sB);
      add(j.a, {s: sA, to: j.b, toS: sB, signs: endB === 0 ? [1] : endB === 1 ? [-1] : [1, -1], stem: endA !== null}); add(j.b, {s: sB, to: j.a, toS: sA, signs: endA === 0 ? [1] : endA === 1 ? [-1] : [1, -1], stem: endB !== null}); }
    for (const r of area.roads) if (r.host && R[r.host]) { const sa = r.samples, s0 = sa[0], s1 = sa[sa.length - 1]; add(r.host, {s: this.nearestS(r.host, s0[0], s0[1]), to: r.id, toS: 0, signs: [1], stem: false}); add(r.host, {s: this.nearestS(r.host, s1[0], s1[1]), to: r.id, toS: s1[3], signs: [-1], stem: false}); }
  }
  nearestS(road, x, y) { let bd = 1e18, bs = 0; for (const s of this.R[road].samples) { const d = (s[0] - x) ** 2 + (s[1] - y) ** 2; if (d < bd) { bd = d; bs = s[3]; } } return bs; }
  endOf(road, s) { const sa = this.R[road].samples, len = sa[sa.length - 1][3]; return s < 70 ? 0 : s > len - 70 ? 1 : null; }
  pickLane(road, sign, s, only) { const c = (only || this.byRoad.get(road) || []).filter(L => L.sign === sign); if (!c.length) return null; let best = [], bd = 1e18; for (const L of c) { const d = s < L.a ? L.a - s : s > L.b ? s - L.b : 0; if (d < bd - 1e-6) { bd = d; best = [L]; } else if (Math.abs(d - bd) < 1e-6) best.push(L); } return best[Math.floor(this.rnd() * best.length)]; }
  free(L, s, t) { for (const u of L.list) if (u !== t && Math.abs(u.s - s) < (u.len + t.len) / 2 + NET.entryGap) return false; return true; }
  transfer(t, road, s, sign, forced, optional) {
    const L = forced || this.pickLane(road, sign, s); if (!L || (optional && L.list.length >= L.cap)) return false; s = Math.max(L.a, Math.min(L.b, s)); if (!this.free(L, s, t)) return false;
    const old = t.lg; old.list.splice(old.list.indexOf(t), 1); t.bl = {x: t.px, y: t.py, th: t.th, t: 0}; Object.assign(t, {road, sa: this.R[road].samples, s, a: L.a, b: L.b, lg: L, wait: false}); t.lane = L.lane + (t.lane - old.lane) * .5;
    t.v = sign * Math.max(L.spd * .7, Math.min(L.spd * 1.3, Math.abs(t.v))); L.list.push(t); return true; }
  // called by the world after a vehicle moved from s0 to t.s
  after(t, s0) {
    const sg = Math.sign(t.v), over = sg > 0 ? t.s > t.b : t.s < t.a;
    if (over) { const endS = sg > 0 ? t.b : t.a; t.s = endS; if (!this.route(t, endS)) t.wait = true; return; }
    const tl = this.turns.get(t.road); if (!tl || t.s === s0) return;
    for (const e of tl) { if ((s0 - e.s) * (t.s - e.s) >= 0) continue;      // strictly crossed this frame if (e.stem || this.rnd() > NET.turnP) continue; if (t.road === e.to) continue;
      const sgn = e.signs[Math.floor(this.rnd() * e.signs.length)]; if (this.transfer(t, e.to, e.toS, sgn, null, true)) return; }
  }
  route(t, endS) {
    const sg = Math.sign(t.v), sa = this.R[t.road].samples, len = sa[sa.length - 1][3];
    if (sg > 0 ? endS < len - 75 : endS > 75) {      // the road goes on past this lane's domain: continue into the next lane group of the same road
      const c = (this.byRoad.get(t.road) || []).filter(L => L.sign === sg && L !== t.lg && (sg > 0 ? L.a <= endS + 60 && L.b > endS + 20 : L.b >= endS - 60 && L.a < endS - 20));
      for (const L of c.sort(() => this.rnd() - .5)) if (this.transfer(t, t.road, sg > 0 ? Math.max(L.a, endS) : Math.min(L.b, endS), sg, L)) return true; if (c.length) return false; }
    const tl = this.turns.get(t.road) || [], near = tl.filter(e => Math.abs(e.s - endS) < 110 && e.stem);
    if (near.length) { const e = near[0], fill = sg => { const L = this.pickLane(e.to, sg, e.toS); return L ? L.list.length / L.cap : 9; }, order = e.signs.slice().sort((p, q) => fill(p) - fill(q) || this.rnd() - .5);
      for (const sg of order) if (this.transfer(t, e.to, e.toS, sg)) return true; return false; }
    const host = this.R[t.road].host; if (host) { const p = t.sa[Math.max(0, Math.min(t.sa.length - 1, Math.round(endS / 4)))]; return this.transfer(t, host, this.nearestS(host, p[0], p[1]), Math.sign(t.v)); }
    return this.transfer(t, t.road, endS, -Math.sign(t.v));      // plaza / road end: U-turn
  }
  update(dt) {
    for (const t of this.tv) if (t.wait) { const endS = t.v > 0 ? t.b : t.a; t.s = endS; if (this.route(t, endS)) t.wait = false; }
    for (const L of this.lanes) {
      const a = L.act; a.length = 0; for (const t of L.list) { t._d = Math.sign(t.v); a.push(t); } if (!a.length) continue;
      a.sort((p, q) => (p.s - q.s) * p._d);
      for (let i = 0; i < a.length - 1; i++) { const f = a[i], ld = a[i + 1], gap = (ld.s - f.s) * f._d - (f.len + ld.len) / 2 - 4, sp = Math.abs(f.v), look = 10 + sp * .45;
        let tgt = 1; if (gap < look) tgt = Math.max(0, (gap - 1) / look) * Math.min(1, ((ld.wait ? 0 : ld.k * (ld.kl ?? 1)) * Math.abs(ld.v) + 8) / Math.max(sp, 1));
        f.kl += (tgt - f.kl) * Math.min(1, dt * (tgt < f.kl ? 10 : 2)); if (gap < 0) f.kl = 0; }
      const fr = a[a.length - 1]; fr.kl += (1 - fr.kl) * Math.min(1, dt * 2);
    }
  }
}
