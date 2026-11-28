// Bike physics (kinematic with slip). Units: voxels (8 cm) and seconds. 1 voxel/s = 0.288 km/h.
// All tunable numbers are in SURF and TUNE; nothing else in the game hard-codes surface behaviour.
export const TUNE = {accel: 95, brake: 190, reverseMax: 22, wheelbase: 13, maxSteer: 0.55, steerRate: 9, cliff: 12, radius: 6};
// class: 0 open ground, 1 asphalt, 2 concrete lane, 3 mud, 4 footpath/kerb, 5 pothole, 6 puddle, 7 ruts, 8 nala water, 10 rail embankment
export const SURF = {
  0: {maxV: 62, grip: .6, drag: .06, rough: .9}, 1: {maxV: 150, grip: 1, drag: .004, rough: 0}, 2: {maxV: 130, grip: .95, drag: .006, rough: .15},
  3: {maxV: 72, grip: .55, drag: .045, rough: .6}, 4: {maxV: 95, grip: .8, drag: .02, rough: .35}, 5: {maxV: 120, grip: .9, drag: .01, rough: .2},
  6: {maxV: 85, grip: .6, drag: .06, rough: .2}, 7: {maxV: 80, grip: .5, drag: .05, rough: .9}, 8: {maxV: 38, grip: .35, drag: .12, rough: .8}, 10: {maxV: 45, grip: .5, drag: .07, rough: 1.1},
};
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export class Bike {
  constructor(S, hAt, W, H, spawn) {
    this.S = S; this.W = W; this.H = H; Object.assign(this, {x: spawn.x, y: spawn.y, psi: spawn.psi, ang: spawn.psi, v: 0, steer: 0, lean: 0, pitch: 0, zOff: 0, zOffV: 0, travel: 0, deck: null, cls: 1, shake: 0, lastF: 1, lastR: 1, splashT: 0, events: [], hitCd: 0, potCd: 0, vehCd: 0, stats: {hits: 0, soft: 0, potholes: 0, dist: 0, time: 0}});
    const d = S.driveZ(this.x, this.y, hAt(this.x, this.y)); this.z = d.z; this.vehicleHit = null;
  }
  step(dt, inp, vehicles) {
    const S = this.S, T = TUNE; let P = SURF[this.cls] || SURF[0]; const ev = this.events;
    // longitudinal
    let a = 0;
    if (inp.throttle > 0) a = T.accel * inp.throttle * Math.max(0, 1 - Math.max(this.v, 0) / P.maxV);
    else if (inp.throttle < 0) a = this.v > 2 ? -T.brake * -inp.throttle : (this.v > -T.reverseMax ? -45 * -inp.throttle : 0);
    if (inp.brake && this.v > 0) a -= T.brake * 1.1;
    a -= this.v * P.drag * 6 + Math.sign(this.v) * (1 - P.grip) * 14; if (this.v > P.maxV) a -= (this.v - P.maxV) * 3;
    this.v += a * dt; if (Math.abs(this.v) < .4 && inp.throttle === 0) this.v = 0;
    // steering: bicycle model; slip makes the travel direction lag the heading on low grip
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * T.steerRate);
    const delta = this.steer * T.maxSteer / (1 + Math.abs(this.v) / 80), yaw = -Math.abs(this.v) * Math.tan(delta) / T.wheelbase;   // right input = nose turns right on screen, forwards or reversing
    this.psi = wrap(this.psi + yaw * dt); this.ang = wrap(this.ang + wrap(this.psi - this.ang) * Math.min(1, P.grip * 9 * dt));
    const v = this.v; let nx = this.x + Math.cos(this.ang) * v * dt, ny = this.y + Math.sin(this.ang) * v * dt, blocked = false;
    const c2 = S.cls(nx, ny);
    if (c2 === 99 || c2 === 9) { blocked = true; this.why = c2 === 9 ? 'lake' : 'edge'; }
    else { const t = S.driveZ(nx, ny, this.z); const dz = t.z - this.z;
      if (Math.abs(dz) > T.cliff * Math.max(1, dt * 60) && !(t.deck && this.deck)) { blocked = true; this.why = 'cliff ' + dz.toFixed(1); }
      else if (t.deck && t.deck.d > t.deck.hw - 3.5 && this.deck) { blocked = true; this.why = 'parapet'; }    // parapet
      else if (!t.deck && this.deck && this.deck.d > this.deck.hw - 6) { blocked = true; this.why = 'deckedge'; } // never roll off the side of a deck
    }
    if (blocked) { if (Math.abs(v) > 12 && this.hitCd <= 0) { this.hitCd = .35; ev.push({t: 'hit', impact: Math.abs(v), soft: false}); this.stats.hits++; this.shake = Math.min(1, Math.abs(v) / 90); } this.v *= -.15; nx = this.x; ny = this.y; }
    this.x = nx; this.y = ny;
    // solid obstacles (two circles along the bike) and vehicles
    const fx = Math.cos(this.psi), fy = Math.sin(this.psi), out = [];
    for (const k of [-8, 8]) { out.length = 0; S.contacts(this.x + fx * k, this.y + fy * k, T.radius, out, this.z + 2);
      for (const c of out) this.resolve(c.nx, c.ny, c.depth, c.soft, ev); }
    if (vehicles) for (let pass = 0; pass < 2; pass++) for (const t of vehicles) { const dx = t.px - this.x, dy = t.py - this.y; if (dx * dx + dy * dy > 6400 || Math.abs((t.pz ?? t.z ?? this.z) - this.z) > 10) continue; const box = {x: t.px, y: t.py, a: t.th, hw: t.len / 2 - 1, hd: t.wid / 2 - 1, soft: false};
      for (const k of [-8, 8]) { const c = S.circleBox(this.x + fx * k, this.y + fy * k, T.radius, box); if (c) { this.resolve(c.nx, c.ny, c.depth, false, ev); if (this.vehCd <= 0) { this.vehCd = .5; ev.push({t: 'vehicle', v: t}); } } } }
    // ground, deck, pitch
    const d = S.driveZ(this.x, this.y, this.z); this.deck = d.deck; const tz = d.z; this.z += (tz - this.z) * Math.min(1, dt * 18);
    const ah = S.driveZ(this.x + fx * 9, this.y + fy * 9, this.z).z, bh = S.driveZ(this.x - fx * 9, this.y - fy * 9, this.z).z; this.pitch += (Math.atan2(ah - bh, 18) - this.pitch) * Math.min(1, dt * 10);
    // surfaces under both wheels
    this.cls = S.cls(this.x, this.y); P = SURF[this.cls] || SURF[0];
    const cf = S.cls(this.x + fx * 8, this.y + fy * 8), cr = S.cls(this.x - fx * 8, this.y - fy * 8);
    if (cf === 5 && this.lastF !== 5) this.pothole(ev); if (cr === 5 && this.lastR !== 5) this.pothole(ev); this.lastF = cf; this.lastR = cr;
    this.splashT -= dt; if ((this.cls === 6 || this.cls === 8) && Math.abs(this.v) > 20 && this.splashT <= 0) { ev.push({t: 'splash', v: Math.abs(this.v)}); this.splashT = .09; }
    this.travel += Math.abs(this.v) * dt; const vib = P.rough * (Math.sin(this.travel * .37) + .7 * Math.sin(this.travel * .91 + 1)) * Math.min(1, Math.abs(this.v) / 60) * .6;
    this.zOffV += (-260 * this.zOff - 16 * this.zOffV) * dt; this.zOff += this.zOffV * dt; this.zVis = this.zOff + vib;
    const lt = Math.max(-.55, Math.min(.55, -Math.abs(this.v) * yaw / 520)); this.lean += (lt - this.lean) * Math.min(1, dt * 8);
    this.shake = Math.max(0, this.shake - dt * 2.5); this.hitCd -= dt; this.potCd -= dt; this.vehCd -= dt; this.stats.dist += Math.abs(this.v) * dt; this.stats.time += dt;
  }
  // Contact response. A head-on hit costs most of the speed; a glancing scrape costs little and slides the bike along the obstacle instead of stopping it.
  resolve(nx, ny, depth, soft, ev) {
    this.x += nx * depth; this.y += ny * depth; const sp = Math.abs(this.v) || 1, sg = this.v < 0 ? -1 : 1, vx = Math.cos(this.ang) * this.v, vy = Math.sin(this.ang) * this.v, imp = -(vx * nx + vy * ny), c = Math.max(0, Math.min(1, imp / sp));
    if (imp > 0) { this.v *= 1 - (soft ? .45 : .7) * c * (imp > 6 ? 1 : .35);
      if (c < .8) { let tx = -ny, ty = nx; if ((tx * Math.cos(this.ang) + ty * Math.sin(this.ang)) * sg < 0) { tx = -tx; ty = -ty; } const ta = Math.atan2(ty, tx) + (sg < 0 ? Math.PI : 0), k = .3 * (1 - c);
        this.ang = wrap(this.ang + wrap(ta - this.ang) * k); this.psi = wrap(this.psi + wrap(ta - this.psi) * k); } }
    if (imp > 6 && this.hitCd <= 0) { this.hitCd = .35; this.shake = Math.min(1, imp / 80); ev.push({t: 'hit', impact: imp, soft}); soft ? this.stats.soft++ : this.stats.hits++; }
  }
  pothole(ev) { if (this.potCd > 0) return; this.potCd = .6; const k = Math.min(1, Math.abs(this.v) / 70); this.stats.potholes++; this.v *= 1 - .14 * k; this.zOffV += 26 + 34 * k; this.shake = Math.max(this.shake, .35 + .5 * k); ev.push({t: 'pothole', k}); }
}
