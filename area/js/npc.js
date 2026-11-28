// NPC behaviour towards the rider. Tunables in NPC.
// Reactions: vehicles look at where the rider IS and where the rider will be in ~1 s, and yield early to anyone entering their path (so a rider can turn across or nudge into a stream);
// they never drive into the rider, honk when yielding, and set off again as soon as the way is clear.
export const NPC = {look: 26, lookSpeed: .75, predict: .9, margin: 9, honkEvery: 1.6, honkDist: 36, release: 3.2, brake: 7, stop: 10};
export class NpcReactions {
  constructor() { this.cool = new WeakMap(); this.events = []; }
  update(dt, bike, vehicles, now) {
    this.events.length = 0; const bv = bike.v, bx = Math.cos(bike.ang) * bv, by = Math.sin(bike.ang) * bv;
    for (const t of vehicles) {
      if (Math.abs((t.pz ?? 0) - bike.z) > 10) { t.k += (1 - t.k) * Math.min(1, dt * 2); continue; }   // different level (flyover vs road below): ignore
      const dx = bike.x - t.px, dy = bike.y - t.py; if (dx * dx + dy * dy > 150 * 150) { t.k += (1 - t.k) * Math.min(1, dt * 2); continue; }
      const c = Math.cos(t.th), s = Math.sin(t.th), sp = Math.abs(t.v) * t.k, look = NPC.look + sp * NPC.lookSpeed, half = t.len / 2, hw = t.wid / 2 + NPC.margin;
      let target = 1, closest = 1e9, hazard = false;
      for (const k of [0, NPC.predict]) {   // rider now and where the rider will be shortly
        const ex = dx + bx * k, ey = dy + by * k, fwd = ex * c + ey * s, lat = -ex * s + ey * c;
        if (Math.abs(lat) < hw && fwd > -half && fwd < half + look) { hazard = true; const gap = fwd - half - 14, rv = bx * c + by * s; closest = Math.min(closest, gap);
          if (!(gap > NPC.stop && rv >= sp * .9)) target = Math.min(target, Math.max(0, (gap - NPC.stop) / Math.max(1, look - NPC.stop))); }
        else if (k === 0 && Math.abs(fwd) < half + 4 && Math.abs(lat) < hw) { hazard = true; target = 0; }   // rider overlapping the body: freeze
      }
      if (t.hold > 0) { t.hold -= dt; target = 0; }
      t.k += (target - t.k) * Math.min(1, dt * (target < t.k ? NPC.brake : NPC.release * .5));
      if (hazard && closest < NPC.honkDist) { const last = this.cool.get(t) || -9; if (now - last > NPC.honkEvery) { this.cool.set(t, now); this.events.push({t: 'honk', x: t.px, y: t.py, big: t.len > 70, d: Math.hypot(dx, dy)}); } }
    }
    return this.events;
  }
}
