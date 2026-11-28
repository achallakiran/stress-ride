// Tiny WebAudio kit: engine hum, horn, thud, splash. Created on first user gesture.
export class Sound {
  constructor() { this.ctx = null; this.on = true; }
  init() { if (this.ctx) return; try { const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = .5; this.master.connect(this.ctx.destination);
    this.eng = this.ctx.createOscillator(); this.eng.type = 'sawtooth'; this.engG = this.ctx.createGain(); this.engG.gain.value = 0; const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    this.eng.connect(lp); lp.connect(this.engG); this.engG.connect(this.master); this.eng.start();
    const n = this.ctx.createBuffer(1, this.ctx.sampleRate * .5, this.ctx.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n; } catch (e) { this.ctx = null; } }
  engine(v, thr) { if (!this.ctx) return; const t = this.ctx.currentTime; this.eng.frequency.setTargetAtTime(48 + Math.abs(v) * .75, t, .08); this.engG.gain.setTargetAtTime(this.on ? .05 + .05 * Math.min(1, Math.abs(thr)) + Math.min(.05, Math.abs(v) / 3000) : 0, t, .1); }
  horn(gain = .25, pitch = 1) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + .02); g.gain.setValueAtTime(gain, t + .22); g.gain.linearRampToValueAtTime(0, t + .3); g.connect(this.master);
    for (const f of [410, 510]) { const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = f * pitch; o.connect(g); o.start(t); o.stop(t + .32); } }
  burst(gain, freq, dur) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, s = this.ctx.createBufferSource(); s.buffer = this.noise; const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur); }
  thud(k) { this.burst(.35 * k + .1, 160, .22); } splash(k) { this.burst(.12 * k, 1400, .18); } pothole(k) { this.burst(.4 * k + .1, 110, .26); }
}
