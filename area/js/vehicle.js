// Vehicle chassis for NPCs: the same kinematic bicycle the rider uses, driven by the same three controls (steer, throttle, brake).
// Nothing outside step() moves a vehicle, so an NPC can only turn as fast as its steering allows and only speed up or stop as fast as its engine and brakes allow.
// Tunables live in VEH. Units: voxels (8 cm) and seconds.
export const VEH = {accel: 42, brake: 150, drag: .01, steerRate: 5, maxSteer: .62, steerFade: 120, wbMin: 12, wbMax: 34, wbK: .5, latAcc: 34};
export class Chassis {
  constructor(len, wid) { this.len = len; this.wid = wid; this.wb = Math.max(VEH.wbMin, Math.min(VEH.wbMax, len * VEH.wbK)); this.x = 0; this.y = 0; this.psi = 0; this.v = 0; this.steer = 0; this.delta = 0; }
  // steering lock available at the current speed (wide lock when slow, narrow when fast), the same shape the bike uses
  lock(v = this.v) { return VEH.maxSteer / (1 + Math.abs(v) / VEH.steerFade); }
  minRadius(v = 0) { return this.wb / Math.tan(this.lock(v)); }
  // inp: {steer -1..1 (+ = left), throttle 0..1, brake 0..1}. Returns nothing; state is x, y, psi, v.
  step(dt, inp, vmax) {
    let a = VEH.accel * inp.throttle * Math.max(0, 1 - Math.max(this.v, 0) / vmax) - VEH.brake * inp.brake * (this.v > 0 ? 1 : 0) - this.v * VEH.drag * 6; this.v = Math.max(0, this.v + a * dt);
    if (inp.brake > 0 && this.v < .6) this.v = 0;
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * VEH.steerRate); this.delta = this.steer * this.lock();
    this.psi += this.v * Math.tan(this.delta) / this.wb * dt; this.x += Math.cos(this.psi) * this.v * dt; this.y += Math.sin(this.psi) * this.v * dt; }
}
