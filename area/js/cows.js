// Cows are living obstacles. A resting cow ignores the rider until honked at twice (two honks within HONK_WINDOW seconds,
// from within HEAR voxels). Then it stands up, walks to the nearest roadside and wanders along it, away from the rider.
// Cows publish {px, py, th, len, wid} bodies so the bike collides with them exactly like traffic.
export const COW = {hear: 120, window: 3, rise: .9, speed: 9, wander: 150, graze: 5, radius: 6};
export class Cows {
  constructor(world, S, scene) {
    const {THREE, cows, geoOf, vmat, hAt, lib, dummy} = world; Object.assign(this, {THREE, S, hAt, dummy});
    this.list = cows.map((o, i) => ({i, x: o.x, y: o.y, a: o.a, z: o.z ?? hAt(o.x, o.y), model: o.m, st: o.m === 'ext/cow_resting' ? 'rest' : 'stand', honks: [], t: 0, tx: 0, ty: 0, walked: 0, dir: 1,
      px: o.x, py: o.y, th: o.a, len: lib['ext/cow_standing'].size[0] - 4, wid: lib['ext/cow_standing'].size[1] + 2, hold: 0, cow: true}));
    this.meshes = {};
    for (const m of ['ext/cow_resting', 'ext/cow_standing']) { const im = new THREE.InstancedMesh(geoOf(m), vmat, this.list.length); im.castShadow = true; im.frustumCulled = false; im.count = 0; scene.add(im); this.meshes[m] = im; }
    this.events = [];
  }
  // called once per player honk
  honk(bx, by, now) {
    for (const c of this.list) { if (c.st !== 'rest' && c.st !== 'stand') continue; if (Math.hypot(c.x - bx, c.y - by) > COW.hear) continue;
      c.honks = c.honks.filter(t => now - t < COW.window); c.honks.push(now);
      if (c.honks.length >= 2) { c.honks.length = 0; c.st = 'rise'; c.t = 0; c.bx = bx; c.by = by; this.events.push({t: 'cow', c}); } }
  }
  pickTarget(c) {   // nearest roadside: perpendicular off the road centreline, on the side the cow already stands
    const r = this.S.nearestRoad(c.x, c.y); if (!r || r.th === undefined) { c.tx = c.x + Math.cos(c.a) * 30; c.ty = c.y + Math.sin(c.a) * 30; return; }
    const nx = -Math.sin(r.th), ny = Math.cos(r.th), side = Math.sign((c.x - r.x) * nx + (c.y - r.y) * ny) || 1, lat = Math.abs((c.x - r.x) * nx + (c.y - r.y) * ny), want = Math.max(lat, r.hw - 3) + 12;
    let best = lat; const o = [];      // walk outwards across the road until something solid blocks the way; the last free spot is the roadside
    for (let L = lat; L <= want; L += 4) { o.length = 0; this.S.contacts(r.x + nx * side * L, r.y + ny * side * L, COW.radius + 1, o, c.z + 2); const cl = this.S.cls(r.x + nx * side * L, r.y + ny * side * L); if (o.length || cl === 99 || cl === 9) break; best = L; }
    c.tx = r.x + nx * side * best; c.ty = r.y + ny * side * best;
    // walk along the road away from the rider afterwards
    const tx = Math.cos(r.th), ty = Math.sin(r.th); c.dir = ((c.x - c.bx) * tx + (c.y - c.by) * ty) >= 0 ? 1 : -1; c.rt = [tx, ty, nx * side, ny * side];
  }
  update(dt, bike) {
    const S = this.S, out = [];
    for (const c of this.list) {
      c.hold = 0;
      if (c.st === 'rise') { c.t += dt; if (c.t >= COW.rise) { c.st = 'toside'; c.t = 0; this.pickTarget(c); } }
      else if (c.st === 'toside' || c.st === 'wander') {
        let gx, gy;
        if (c.st === 'toside') { gx = c.tx - c.x; gy = c.ty - c.y; const dd = Math.hypot(gx, gy); if (dd < 4) { c.st = 'wander'; c.walked = 0; } else { c.prog = (c.prog ?? dd) ; c.pt = (c.pt || 0) + dt; if (c.pt > 1.5) { if (c.prog - dd < 3) { c.st = 'wander'; c.walked = 0; } c.prog = dd; c.pt = 0; } } }
        if (c.st === 'wander') { const r = c.rt || [Math.cos(c.a), Math.sin(c.a), 0, 0]; gx = r[0] * c.dir + r[2] * .15; gy = r[1] * c.dir + r[3] * .15; if (c.walked > COW.wander || c.t > 40) { c.st = 'stand'; c.t = 0; } }
        if (c.st === 'toside' || c.st === 'wander') {
          const m = Math.hypot(gx, gy) || 1; gx /= m; gy /= m; const sp = COW.speed * dt, ta = Math.atan2(gy, gx); let da = ta - c.a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          c.a += da * Math.min(1, dt * 4); c.x += Math.cos(c.a) * sp; c.y += Math.sin(c.a) * sp; c.walked += sp; c.t += dt;
          out.length = 0; S.contacts(c.x, c.y, COW.radius, out, c.z + 2); for (const k of out) { c.x += k.nx * k.depth; c.y += k.ny * k.depth; if (c.st === 'wander' && c.t - (c.flipT ?? -9) > .8) { c.dir *= -1; c.flipT = c.t; } }
          if (S.cls(c.x, c.y) === 99 || S.cls(c.x, c.y) === 9) { c.x -= Math.cos(c.a) * sp; c.y -= Math.sin(c.a) * sp; c.st = 'stand'; }
        }
      }
      c.z += (this.hAt(c.x, c.y) - c.z) * Math.min(1, dt * 8); c.px = c.x; c.py = c.y; c.th = c.a;
    }
  }
  draw(cx, cy, radius) {
    const THREE = this.THREE, d = this.dummy, r2 = radius * radius, n = {'ext/cow_resting': 0, 'ext/cow_standing': 0};
    for (const c of this.list) {
      if ((c.x - cx) ** 2 + (c.y - cy) ** 2 > r2) continue;
      const rest = c.st === 'rest' || (c.st === 'rise' && c.t < COW.rise * .35), m = rest ? 'ext/cow_resting' : 'ext/cow_standing', im = this.meshes[m], walking = c.st === 'toside' || c.st === 'wander';
      let sy = 1, lift = 0, roll = 0;
      if (c.st === 'rise') { const k = Math.max(0, (c.t - COW.rise * .35) / (COW.rise * .65)); sy = k > 0 ? .78 + .22 * Math.min(1, k) : 1; lift = k > 0 ? Math.sin(Math.min(1, k) * Math.PI) * 2 : 0; }
      if (walking) { const ph = c.t * 7; lift = Math.abs(Math.sin(ph)) * 1.4; roll = Math.sin(ph) * .05; }
      d.position.set(c.x, c.z + lift + .3, -c.y); d.rotation.set(roll, c.a, 0, 'YXZ'); d.scale.set(1, sy, 1); d.updateMatrix(); im.setMatrixAt(n[m]++, d.matrix);
    }
    for (const m in this.meshes) { this.meshes[m].count = n[m]; this.meshes[m].instanceMatrix.needsUpdate = true; }
    d.scale.set(1, 1, 1);
  }
}
