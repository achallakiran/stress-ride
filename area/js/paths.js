// Paths: polylines a vehicle can follow (lane centrelines and the smooth connectors between lanes).
// A Path stores pose samples (x, y, heading, z, road-s) and cumulative length; curvature is derived once so drivers can slow for bends.
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export class Path {
  constructor() { this.x = []; this.y = []; this.th = []; this.z = []; this.s = []; this.cum = []; this.k = []; this.len = 0; }
  push(x, y, th, z, s) { const n = this.x.length; this.cum.push(n ? this.cum[n - 1] + Math.hypot(x - this.x[n - 1], y - this.y[n - 1]) : 0); this.x.push(x); this.y.push(y); this.th.push(th); this.z.push(z); this.s.push(s); return this; }
  finish() { const n = this.x.length; this.len = this.cum[n - 1] || 0; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), d = this.cum[b] - this.cum[a]; this.k.push(d > 0.01 ? Math.abs(wrap(this.th[b] - this.th[a])) / d : 0); } return this; }
  // index of the sample at or before arclength u
  idx(u) { const c = this.cum; let lo = 0, hi = c.length - 1; if (u <= 0) return 0; if (u >= c[hi]) return hi - 1 < 0 ? 0 : hi - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= u) lo = m; else hi = m; } return lo; }
  at(u, o = {}) { const n = this.x.length; if (n === 1) { o.x = this.x[0]; o.y = this.y[0]; o.th = this.th[0]; o.z = this.z[0]; o.s = this.s[0]; o.k = 0; return o; }
    const i = this.idx(u), j = i + 1, d = this.cum[j] - this.cum[i] || 1, t = Math.max(0, Math.min(1, (u - this.cum[i]) / d));
    o.x = this.x[i] + (this.x[j] - this.x[i]) * t; o.y = this.y[i] + (this.y[j] - this.y[i]) * t; o.th = this.th[i] + wrap(this.th[j] - this.th[i]) * t; o.z = this.z[i] + (this.z[j] - this.z[i]) * t; o.s = this.s[i] + (this.s[j] - this.s[i]) * t; o.k = Math.max(this.k[i], this.k[j]); return o; }
  // arclength of the sample whose road-s is closest to s (lane paths only; s is monotonic along them)
  uOfS(s) { const S = this.s, n = S.length, up = S[n - 1] >= S[0]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((S[m] <= s) === up) lo = m; else hi = m; }
    const d = S[hi] - S[lo] || 1, t = Math.max(0, Math.min(1, (s - S[lo]) / d)); return this.cum[lo] + (this.cum[hi] - this.cum[lo]) * t; }
  // closest arclength to a point, searched near u0
  project(px, py, u0, back = 8, fwd = 30) { const a = this.idx(Math.max(0, u0 - back)), b = Math.min(this.x.length - 1, this.idx(u0 + fwd) + 1); let best = u0, bd = 1e18;
    for (let i = a; i < b; i++) { const ax = this.x[i], ay = this.y[i], bx = this.x[i + 1], by = this.y[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)), qx = ax + dx * t, qy = ay + dy * t, d = (px - qx) ** 2 + (py - qy) ** 2;
      if (d < bd) { bd = d; best = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t; } } return best; }
}
export function roadAt(sa, s) { let lo = 0, hi = sa.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sa[m][3] <= s) lo = m; else hi = m; } const a = sa[lo], b = sa[hi], t = Math.max(0, Math.min(1, (s - a[3]) / (b[3] - a[3] || 1)));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[4] + (b[4] - a[4]) * t]; }
// Lane centreline in travel direction: road samples offset sideways by the lane offset (left of travel is +lane for sign>0).
export function lanePath(sa, a, b, lane, sign, G) {
  const p = new Path(), ss = []; ss.push(a); for (const q of sa) if (q[3] > a + 1 && q[3] < b - 1) ss.push(q[3]); ss.push(b); if (sign < 0) ss.reverse();
  for (const s of ss) { const [x, y, th, z] = roadAt(sa, s), nx = -Math.sin(th), ny = Math.cos(th); p.push(x + nx * lane, y + ny * lane, th + (sign < 0 ? Math.PI : 0), G + z, s); }
  return p.finish(); }
// Smooth connector (cubic Hermite) from pose A to pose B. m0/m1 are tangent magnitudes. Heading follows the curve's own tangent.
export function hermite(A, B, m0, m1, step = 3) {
  const c0 = Math.cos(A.th) * m0, s0 = Math.sin(A.th) * m0, c1 = Math.cos(B.th) * m1, s1 = Math.sin(B.th) * m1, chord = Math.hypot(B.x - A.x, B.y - A.y), n = Math.max(6, Math.ceil((chord + Math.abs(m0) * .5) / step)), p = new Path();
  for (let i = 0; i <= n; i++) { const t = i / n, t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const dx = (6 * t2 - 6 * t) * A.x + (3 * t2 - 4 * t + 1) * c0 + (-6 * t2 + 6 * t) * B.x + (3 * t2 - 2 * t) * c1, dy = (6 * t2 - 6 * t) * A.y + (3 * t2 - 4 * t + 1) * s0 + (-6 * t2 + 6 * t) * B.y + (3 * t2 - 2 * t) * s1;
    p.push(h00 * A.x + h10 * c0 + h01 * B.x + h11 * c1, h00 * A.y + h10 * s0 + h01 * B.y + h11 * s1, Math.atan2(dy, dx), A.z + (B.z - A.z) * (3 * t2 - 2 * t3), t < .5 ? A.s : B.s); }
  return p.finish(); }
export const maxCurvature = p => { let m = 0; for (const k of p.k) if (k > m) m = k; return m; };
