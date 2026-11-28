// One input object for keyboard and touch. Touch: left stick = steering only (horizontal); right buttons = GAS and BRAKE/BACK (brakes, then reverses). steer in [-1,1] (right positive), throttle in [-1,1], brake/honk/reset booleans.
export class Input {
  constructor(root) {
    this.steer = 0; this.throttle = 0; this.brake = false; this.honk = false; this.reset = false; this.cruise = false; this.used = false;
    this.k = {}; this.stick = {x: 0, y: 0, id: null};
    addEventListener('keydown', e => { this.k[e.code] = true; this.used = true; if (e.code === 'KeyH') this.honk = true; if (e.code === 'KeyR') this.reset = true; if (e.code === 'KeyC') this.cruise = !this.cruise; if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
    addEventListener('keyup', e => { this.k[e.code] = false; });
    const base = root.querySelector('#stick'), knob = root.querySelector('#knob'); if (!base) return;
    const upd = (t) => { const r = base.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
      let dx = (t.clientX - cx) / R, dy = (t.clientY - cy) / R; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } this.stick.x = dx; this.stick.y = 0; knob.style.transform = `translate(${dx * R * .6}px,0px)`; };
    base.addEventListener('touchstart', e => { e.preventDefault(); this.used = true; this.stick.id = e.changedTouches[0].identifier; upd(e.changedTouches[0]); }, {passive: false});
    base.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === this.stick.id) upd(t); }, {passive: false});
    const end = e => { for (const t of e.changedTouches) if (t.identifier === this.stick.id) { this.stick.id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; } };
    base.addEventListener('touchend', end); base.addEventListener('touchcancel', end);
    const hold = (id, f) => { const b = root.querySelector(id); if (!b) return; b.addEventListener('touchstart', e => { e.preventDefault(); this.used = true; f(true); }, {passive: false}); b.addEventListener('touchend', () => f(false)); b.addEventListener('mousedown', () => f(true)); b.addEventListener('mouseup', () => f(false)); };
    hold('#bGas', v => this.tGas = v); hold('#bBack', v => this.tBack = v); hold('#bHonk', v => { if (v) this.honk = true; });
    root.querySelector('#bCruise')?.addEventListener('click', e => { this.cruise = !this.cruise; e.target.classList.toggle('on', this.cruise); });
  }
  poll() { const k = this.k; let s = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0), t = (k.ArrowUp || k.KeyW ? 1 : 0) - (k.ArrowDown || k.KeyS ? 1 : 0);
    s = Math.abs(this.stick.x) > .05 ? this.stick.x : s; t = this.tGas ? 1 : this.tBack ? -1 : t; if (this.cruise && t >= 0) t = Math.max(t, .6);
    this.steer = Math.max(-1, Math.min(1, s)); this.throttle = Math.max(-1, Math.min(1, t)); this.brake = !!k.Space; return this; }
}
