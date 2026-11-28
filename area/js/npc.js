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
