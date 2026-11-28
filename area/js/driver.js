// Driver: what an NPC sees and how it uses its three controls. It never moves a vehicle by itself: it returns {steer, throttle, brake} for the Chassis.
//  - Steering: pure pursuit of the planned path (so a turn is a smooth arc the chassis can actually drive).
//  - Speed: the Intelligent Driver Model against the nearest thing the vehicle's own swept footprint would touch, capped by a speed that suits the bends ahead.
//  - Right of way: followers always keep their gap; crossing traffic is resolved by who arrives first (ties by id); the rider always has priority.
// Tunables in DRV.
import {VEH} from './vehicle.js';
export const DRV = {T: 1.0, s0: 8, comfort: 42, aMax: 34, step: 5, maxLook: 170, perceive: .12, honkDist: 36, honkEvery: 1.6, crit: 7, margin: .5, predict: 1.2, sameDir: .6, squeeze: 3};
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export function obb(ax, ay, ac, as, ahl, ahw, bx, by, bc, bs, bhl, bhw) {
  const dx = bx - ax, dy = by - ay; let d, ra, rb;
  d = Math.abs(dx * ac + dy * as); rb = bhl * Math.abs(bc * ac + bs * as) + bhw * Math.abs(-bs * ac + bc * as); if (d > ahl + rb) return false;
  d = Math.abs(-dx * as + dy * ac); rb = bhl * Math.abs(-bc * as + bs * ac) + bhw * Math.abs(bs * as + bc * ac); if (d > ahw + rb) return false;
  d = Math.abs(dx * bc + dy * bs); ra = ahl * Math.abs(ac * bc + as * bs) + ahw * Math.abs(-as * bc + ac * bs); if (d > ra + bhl) return false;
  d = Math.abs(-dx * bs + dy * bc); ra = ahl * Math.abs(-ac * bs + as * bc) + ahw * Math.abs(as * bs + ac * bc); return d <= ra + bhw;
}
export class Grid {
  constructor(cell = 96) { this.c = cell; this.m = new Map(); }
  clear() { this.m.clear(); }
  add(b) { const k = Math.floor(b.px / this.c) * 4096 + Math.floor(b.py / this.c); let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push(b); }
  query(x, y, r, out) { out.length = 0; const c = this.c, i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((y - r) / c), j1 = Math.floor((y + r) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = this.m.get(i * 4096 + j); if (l) for (const b of l) out.push(b); } return out; }
}
const pose = {}, o2 = {}, cand = [];
// Pose `d` voxels ahead along the vehicle's queued path (d = 0 is the chassis itself). Returns null past the end of the plan.
export function ahead(t, d, o) {
  let rem = d; for (let i = 0; i < t.q.length; i++) { const g = t.q[i], left = g.end - (i ? g.u0 : g.u);
    if (rem <= left || i === t.q.length - 1) { if (rem > left + .01) return null; return g.p.at((i ? g.u0 : g.u) + rem, o); } rem -= left; }
  return null; }
export function remaining(t) { let r = 0; for (let i = 0; i < t.q.length; i++) { const g = t.q[i]; r += g.end - (i ? g.u0 : g.u); } return r; }
export class Driver {
  // sense: find what the swept footprint touches first. Sets t.gap (distance it can still travel), t.vLead (speed of the blocker along our heading), t.blocker, t.vCap (speed the bends allow).
  static sense(t, grid) {
    const v = t.c.v, D = Math.min(DRV.maxLook, 26 + v * 1.6 + v * v / (2 * DRV.comfort)), hl = t.len / 2, hw = t.wid / 2 + DRV.margin, rem = remaining(t);
    t.gap = 1e9; t.vLead = 0; t.blocker = null; t.nudgeT = 0;
    grid.query(t.px, t.py, D + 70, cand); let n = 0; const c0 = Math.cos(t.c.psi), s0 = Math.sin(t.c.psi);
    for (const b of cand) { if (b === t || b === t.ignore) continue; if ((b.level || 0) !== (t.level || 0)) continue; const dx = b.px - t.px, dy = b.py - t.py, R = D + b.len / 2 + hl + 4; if (dx * dx + dy * dy > R * R) continue;
      if (dx * c0 + dy * s0 < -(hl + b.len / 2 + 6)) continue; cand[n++] = b; }       // anything well behind us cannot be run into
    // path samples ahead: bend limit as we go
    let vCap = 1e9; const bt = DRV.comfort * .8, o = pose, step = DRV.step;
    for (let d = 0; d <= D; d += step) {
      const p = d === 0 ? (o.x = t.c.x, o.y = t.c.y, o.th = t.c.psi, o.k = 0, o) : ahead(t, d, o); if (!p) break;
      if (d > 0 && p.k > 1e-3) { const vk = Math.min(Math.sqrt(VEH.latAcc / p.k), Math.max(4, VEH.steerFade * (VEH.maxSteer / Math.atan(t.c.wb * p.k * 1.1) - 1))); vCap = Math.min(vCap, Math.sqrt(vk * vk + 2 * bt * d)); }      // speed this bend allows (grip and steering lock), plus what we can shed before reaching it
      if (t.gap < d) continue;       // already found something closer than this sample
      const ac = Math.cos(p.th), as = Math.sin(p.th);
      for (let i = 0; i < n; i++) { const b = cand[i], same = Math.abs(wrap(b.th - p.th)) < DRV.sameDir, opp = !same && Math.abs(wrap(b.th - p.th)) > Math.PI - .5 && b.kind !== 'cow', sq = opp ? DRV.squeeze : 0, bl = b.len / 2, bw = b.wid / 2 + .5 - sq, hwb = hw - sq; let hit = false;      // oncoming traffic: both keep to their own kerb side, so each body counts DRV.squeeze narrower
        if (opp && d < 90) { const dx = b.px - p.x, dy = b.py - p.y; if (Math.abs(-dx * as + dy * ac) < (b.wid + t.wid) / 2 + 3 && Math.abs(dx * ac + dy * as) < bl + hl + 10) t.nudgeT = DRV.squeeze; }
        if (b.kind === 'npc' && !same && b.v >= 1.5 && b.q) {        // a moving NPC crossing our way: where will it be when we get there? (space-time check along its own planned path)
          const tau = d / Math.max(t.c.v, 5);
          for (let k = -1; k <= 1 && !hit; k++) { const bp = ahead(b, b.c.v * Math.max(0, tau + k * .5), o2) || o2; if (obb(p.x, p.y, ac, as, hl, hwb, bp.x, bp.y, Math.cos(bp.th), Math.sin(bp.th), bl, bw)) hit = true; } }
        else { const mv = same || b.v < 1 ? 0 : Math.min(DRV.predict, d / Math.max(t.c.v, 5));
          hit = obb(p.x, p.y, ac, as, hl, hwb, b.px + (b.vx || 0) * mv, b.py + (b.vy || 0) * mv, Math.cos(b.th), Math.sin(b.th), bl, bw); }
        if (!hit) continue;
        if (d <= DRV.step && b.kind === 'npc') {       // bodies touch or all but touch: one antisymmetric rule, so exactly one of the two moves on. The one further along their common direction leaves first; head-on or crossing at right angles, priority then id decides
          const hx = Math.cos(t.th) + Math.cos(b.th), hy = Math.sin(t.th) + Math.sin(b.th), fw = (b.px - t.px) * hx + (b.py - t.py) * hy;
          const go = Math.hypot(hx, hy) > .7 && Math.abs(fw) > .5 ? fw < 0 : (t.prio !== b.prio ? t.prio > b.prio : t.id < b.id);
          if (go) continue; t.gap = 0; t.blocker = b; t.vLead = 0; break; }
        if (same) { const dd = (b.px - p.x) * ac + (b.py - p.y) * as; if (dd < 0 || (dd < (t.len + b.len) * .25 && t.id < b.id)) continue; }      // behind us: it follows. Level with us: the lower id goes, so side-by-side vehicles never both wait.      // a same-way vehicle whose centre is behind ours is following us, not leading (matters once bodies already overlap)
        if (!Driver.yields(t, b, d, same, p)) continue; if (d < t.gap) { t.gap = d; t.blocker = b; t.vLead = (b.vx || 0) * c0 + (b.vy || 0) * s0; } }
    }
    if (rem < D + 1 && t.q[t.q.length - 1].dead) { const g = Math.max(0, rem - 4); if (g < t.gap) { t.gap = g; t.vLead = 0; t.blocker = null; } }      // the plan ends here and no way on is known yet: stop at the end of the lane
    t.vCap = vCap; }
  // does this vehicle have to give way to b, which its footprint would touch after d voxels?
  static yields(t, b, d, same, p) {
    if (b.kind === 'npc' && t.c.v < 4 && b.v < 4 && t.waitT > 1.5 && b.waitT > 1.5) return !(t.prio > b.prio || (t.prio === b.prio && t.id < b.id));      // two vehicles that have each stood waiting for the other: one strict order (priority, then id) settles it, whatever the geometry
    if (same || b.kind !== 'npc') return true;                 // leaders, riders, cows: always keep clear
    const sp = t.c.v, close = d < DRV.crit + sp * .25;
    const lt = t.q.find(g => g.kind === 'lane'), lb = b.q.find(g => g.kind === 'lane');
    if (lt && lb && lt.L === lb.L) { const ut = lt === t.q[0] ? lt.u : lt.u0, ub = lb === b.q[0] ? lb.u : lb.u0; if (Math.abs(ut - ub) > 1) return ut < ub; }      // both on or merging into the same lane: the one further along it leads, the other waits for it
    const bIn = b.q[0].kind === 'conn' && b.q[0].u > 2, tIn = t.q[0].kind === 'conn' && t.q[0].u > 2;
    if (bIn !== tIn) return bIn;      // whoever is already part-way through a turn or lane change is in the way: the other waits for it, so nobody stops in the box and blocks the junction
    if (sp < 2 && b.v < 2) return t.prio !== b.prio ? t.prio < b.prio : t.id > b.id;      // both standing: strictly the higher priority goes, then the lower id (no standoff)
    if (t.prio !== b.prio) return t.prio < b.prio || close || b.v < 1.5;       // right of way: bigger road, then through before turning, then whoever has waited longest; never drive into someone close or standing
    if (close || b.v < 1.5) return true;
    const tMe = d / Math.max(sp, 5), du = Math.max(0, Math.hypot(p.x - b.px, p.y - b.py) - b.len / 2), tU = du / Math.max(b.v, 5);      // equal rank: whoever reaches the crossing first goes
    return tU < tMe || (tU === tMe && b.id < t.id); }
  // control: IDM + pure pursuit. Returns {steer, throttle, brake} in the same convention the chassis uses.
  static control(t, out) {
    const c = t.c, v = c.v, v0 = Math.min(t.v0, t.vCap ?? 1e9), b = DRV.comfort;
    let a = DRV.aMax * (1 - Math.pow(v / Math.max(v0, 1), 4));
    if (t.gap < 1e8) { const s = Math.max(.1, t.gap), dv = v - t.vLead, sStar = DRV.s0 + Math.max(0, v * DRV.T + v * dv / (2 * Math.sqrt(DRV.aMax * b))); a = DRV.aMax * (1 - Math.pow(v / Math.max(v0, 1), 4) - (sStar / s) ** 2); }
    out.throttle = a > 0 ? Math.min(1, a / 42) : 0; out.brake = a < 0 ? Math.min(1, -a / 150) : 0; if (v0 < 1 && v < 1) { out.throttle = 0; out.brake = 1; }
    // pure pursuit
    const Ld = Math.max(10, Math.min(38, 8 + v * .45)), tg = ahead(t, Ld, {}) || ahead(t, 1, {}); if (!tg) { out.steer = 0; return out; }
    t.nudge = (t.nudge || 0) + ((t.nudgeT || 0) - (t.nudge || 0)) * .05; tg.x -= Math.sin(tg.th) * t.nudge; tg.y += Math.cos(tg.th) * t.nudge;      // meeting oncoming traffic on a narrow road: aim a little towards our own kerb (left)
    const al = wrap(Math.atan2(tg.y - c.y, tg.x - c.x) - c.psi), delta = Math.atan2(2 * c.wb * Math.sin(al), Math.max(Ld, 1)); out.steer = Math.max(-1, Math.min(1, delta / c.lock(Math.max(v, 4))));
    return out; }
}
