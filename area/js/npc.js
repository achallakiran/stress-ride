// NPC reactions to the player: vehicles slow and honk when the rider cuts in front, and stop when blocked.
export class NpcReactions {
  constructor() { this.cool = new WeakMap(); this.events = []; }
  update(dt, bike, vehicles, now) {
    this.events.length = 0;
    for (const t of vehicles) {
      const dx = bike.x - t.px, dy = bike.y - t.py; if (dx * dx + dy * dy > 120 * 120) { t.k += (1 - t.k) * Math.min(1, dt * 2); continue; }
      const c = Math.cos(t.th), s = Math.sin(t.th), fwd = dx * c + dy * s, lat = -dx * s + dy * c;
      const inLane = fwd > -2 && fwd < 40 + t.len / 2 + Math.max(0, Math.abs(t.v)) * .35 && Math.abs(lat) < t.wid / 2 + 8;
      let target = 1; if (t.hold > 0) { t.hold -= dt; target = 0; } else if (inLane) target = fwd < 22 + t.len / 2 ? 0 : .35;
      t.k += (target - t.k) * Math.min(1, dt * (target < t.k ? 6 : 1.6));
      if (inLane && fwd < 34 + t.len / 2) { const last = this.cool.get(t) || -9; if (now - last > 1.6) { this.cool.set(t, now); this.events.push({t: 'honk', x: t.px, y: t.py, big: t.len > 70, d: Math.hypot(dx, dy)}); } }
    }
    return this.events;
  }
}

// Lane keeping: vehicles in the same lane and direction never overlap. Each follower brakes for its leader (t.kl in [0,1]); order in a lane is therefore preserved.
export class LaneKeeping {
  constructor(vehicles) { const g = {}; for (const t of vehicles) (g[t.road + '|' + t.a + '|' + Math.round(t.lane / 6) + '|' + Math.sign(t.v)] ||= []).push(t); this.groups = Object.values(g); for (const l of this.groups) l.forEach(t => { t.kl = 1; t.canWrap = () => l.free !== false; }); }
  update(dt) {
    for (const l of this.groups) {
      for (const t of l) t._d = Math.sign(t.v);
      l.sort((a, b) => (a.s - b.s) * a._d);                 // ascending along travel: last element is the front-most
      for (let i = 0; i < l.length - 1; i++) { const f = l[i], ld = l[i + 1];
        const gap = (ld.s - f.s) * f._d - (f.len + ld.len) / 2 - 4, sp = Math.abs(f.v), look = 10 + sp * .45;
        let tgt = 1; if (gap < look) tgt = Math.max(0, (gap - 1) / look) * Math.min(1, (ld.k * (ld.kl ?? 1) * Math.abs(ld.v) + 8) / Math.max(sp, 1)) ;
        f.kl += (tgt - f.kl) * Math.min(1, dt * (tgt < f.kl ? 10 : 2)); if (gap < 0) f.kl = 0; }
      { const t0 = l[0], a = t0.a, b = t0.b, d = t0._d, rear = l.length > 1 ? l[0] : null; l.free = !rear || (((d > 0 ? rear.s - a : b - rear.s)) - rear.len - 6) > 14; }
      l[l.length - 1].kl += (1 - l[l.length - 1].kl) * Math.min(1, dt * 2);
    }
  }
}
