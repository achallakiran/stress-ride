// NPC behaviour towards the rider. Tunables in NPC.
// Reactions: vehicles look at where the rider IS and where the rider will be in ~1 s, and yield early to anyone entering their path (so a rider can turn across or nudge into a stream);
// they never drive into the rider, honk when yielding, and set off again as soon as the way is clear.
export const NPC = {look: 26, lookSpeed: .75, predict: .9, margin: 9, honkEvery: 1.6, honkDist: 36, release: 3.2, brake: 7};
export class NpcReactions {
  constructor() { this.cool = new WeakMap(); this.events = []; }
  update(dt, bike, vehicles, now) {
    this.events.length = 0; const bv = bike.v, bx = Math.cos(bike.ang) * bv, by = Math.sin(bike.ang) * bv;
    for (const t of vehicles) {
      if (t.off) continue; const dx = bike.x - t.px, dy = bike.y - t.py; if (dx * dx + dy * dy > 150 * 150) { t.k += (1 - t.k) * Math.min(1, dt * 2); continue; }
      const c = Math.cos(t.th), s = Math.sin(t.th), sp = Math.abs(t.v) * t.k, look = NPC.look + sp * NPC.lookSpeed, half = t.len / 2, hw = t.wid / 2 + NPC.margin;
      let target = 1, closest = 1e9, hazard = false;
      for (const k of [0, NPC.predict]) {   // rider now and where the rider will be shortly
        const ex = dx + bx * k, ey = dy + by * k, fwd = ex * c + ey * s, lat = -ex * s + ey * c;
        if (Math.abs(lat) < hw && fwd > -half && fwd < half + look) { hazard = true; const gap = fwd - half - 4; closest = Math.min(closest, gap); target = Math.min(target, Math.max(0, gap / look)); }
        else if (k === 0 && Math.abs(fwd) < half + 4 && Math.abs(lat) < hw) { hazard = true; target = 0; }   // rider overlapping the body: freeze
      }
      if (t.hold > 0) { t.hold -= dt; target = 0; }
      t.k += (target - t.k) * Math.min(1, dt * (target < t.k ? NPC.brake : NPC.release * .5));
      if (hazard && closest < NPC.honkDist) { const last = this.cool.get(t) || -9; if (now - last > NPC.honkEvery) { this.cool.set(t, now); this.events.push({t: 'honk', x: t.px, y: t.py, big: t.len > 70, d: Math.hypot(dx, dy)}); } }
    }
    return this.events;
  }
}
// Lane keeping: vehicles in the same lane and direction never overlap. Each follower brakes for its leader (t.kl in [0,1]); order in a lane is therefore preserved.
// Vehicles that are hidden (t.off) are ignored. A lane is "free" when its rear-most visible vehicle is far enough from the entry point.
export class LaneKeeping {
  constructor(vehicles) { const g = {}; for (const t of vehicles) (g[t.road + '|' + t.a + '|' + Math.round(t.lane / 6) + '|' + Math.sign(t.v)] ||= []).push(t); this.groups = Object.values(g); for (const l of this.groups) { l.forEach(t => { t.kl = 1; t.canWrap = () => l.free !== false; }); l.act = []; } }
  update(dt) {
    for (const l of this.groups) {
      const a = l.act; a.length = 0; for (const t of l) if (!t.off) { t._d = Math.sign(t.v); a.push(t); }
      if (!a.length) { l.free = true; continue; }
      a.sort((p, q) => (p.s - q.s) * p._d);                 // ascending along travel: last element is the front-most
      for (let i = 0; i < a.length - 1; i++) { const f = a[i], ld = a[i + 1];
        const gap = (ld.s - f.s) * f._d - (f.len + ld.len) / 2 - 4, sp = Math.abs(f.v), look = 10 + sp * .45;
        let tgt = 1; if (gap < look) tgt = Math.max(0, (gap - 1) / look) * Math.min(1, (ld.k * (ld.kl ?? 1) * Math.abs(ld.v) + 8) / Math.max(sp, 1));
        f.kl += (tgt - f.kl) * Math.min(1, dt * (tgt < f.kl ? 10 : 2)); if (gap < 0) f.kl = 0; }
      const r = a[0], d = r._d; l.free = (((d > 0 ? r.s - r.a : r.b - r.s)) - r.len - 6) > 14;
      const fr = a[a.length - 1]; fr.kl += (1 - fr.kl) * Math.min(1, dt * 2);
    }
  }
}
