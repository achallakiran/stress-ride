// Unsignalled junction etiquette for NPC traffic.
// Each at-grade junction (overlapping junction boxes merged into one) is used by one movement at a time: straight along one road (both directions share it,
// their paths never cross, and left turns in and out of its kerb lanes go with it), or one vehicle turning right across it.
// At T junctions the through road keeps flowing; a vehicle turning right across it waits for a gap (gap acceptance). The stream that has waited longest goes next, a stream cannot hold the box forever, and nobody enters a box
// unless the space just past it on their own path is free (so nobody stops inside it). Gate decisions only add a stop point at the box edge;
// speed and steering still come from the driver (IDM + pure pursuit), so nothing here moves a vehicle.
import {ahead} from './driver.js';

export const JX = {pad: 12, scan: 150, step: 5, exitPad: 8, slow: 8, keep: .6, phase: 10, ask: 40, gap: 4.5};

export class Junctions {
  constructor(area, R) {
    const wid = id => Math.max(...R[id].sections.map(s => s.width));
    const near = (id, x, y) => { let b = null, bd = 1e18; for (const q of R[id].samples) { const d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < bd) { bd = d; b = q; } } return b; };
    const ends = (id, x, y, r) => { const sa = R[id].samples; return [sa[0], sa[sa.length - 1]].some(q => Math.hypot(q[0] - x, q[1] - y) < r); };
    const all = area.junctions.filter(j => j.kind !== 'grade_separated' && R[j.a] && R[j.b] && !j.a.startsWith('loop') && !j.b.startsWith('loop')).map(j => {      // centre: where the two centre lines meet; radius: corner to corner of the crossing
      let x = j.x, y = j.y; for (let i = 0; i < 6; i++) { const a = near(j.a, x, y), b = near(j.b, a[0], a[1]); x = (a[0] + b[0]) / 2; y = (a[1] + b[1]) / 2; }
      const r = Math.hypot(wid(j.a), wid(j.b)) / 2 + JX.pad, main = ends(j.b, x, y, r + 40) ? j.a : ends(j.a, x, y, r + 40) ? j.b : null;      // at a T, the road that carries on through
      const da = near(j.a, x, y)[2], db = near(j.b, x, y)[2];      // the conflict area is where the two carriageways overlap: inside both strips
      return {x, y, r, main, kind: j.kind, a: j.a, b: j.b, ua: [Math.cos(da), Math.sin(da)], ub: [Math.cos(db), Math.sin(db)], ha: wid(j.a) / 2, hb: wid(j.b) / 2}; });
    const box = all.filter(j => j.kind === 'X');
    this.tee = all.filter(j => j.kind !== 'X').map(j => ({box: [j]}));      // T junctions: the through road flows freely; a vehicle turning right across it waits for a gap (gapOk)
    this.cl = [];
    for (const b of box) {      // clusters: boxes that overlap behave as one junction
      const hit = this.cl.filter(c => c.box.some(o => Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r));
      const c = hit.length ? hit[0] : {box: [], hold: new Map(), wait: new Map(), t0: 0, phase: null}; if (!hit.length) this.cl.push(c);
      c.box.push(b); for (const o of hit.slice(1)) { c.box.push(...o.box); this.cl.splice(this.cl.indexOf(o), 1); }
    }
    this.tmp = []; this.o = {};
  }
  // the next T junction on t's path, the distance to its edge, and whether t crosses the through road there (a right turn)
  teeAhead(t) {
    if (t.level) return null; const half = t.len / 2, o = this.o;
    for (const c of this.tee) { const j = c.box[0]; if (Junctions.inside(j, t.c.x, t.c.y, half)) continue;
      if (Math.hypot(t.c.x - j.x, t.c.y - j.y) > JX.scan + j.r + half) continue;
      for (let d = JX.step; d <= JX.scan; d += JX.step) { const p = ahead(t, d, o); if (!p) break; if (Junctions.inside(j, p.x, p.y, half)) return {j, dIn: d, right: this.stream(t, c)[0] === 'T'}; } }
    return null; }
  static inside(j, x, y, half) { const dx = x - j.x, dy = y - j.y; return Math.abs(dx * j.ua[1] - dy * j.ua[0]) < j.ha + half && Math.abs(dx * j.ub[1] - dy * j.ub[0]) < j.hb + half; }
  at(x, y, half) { for (const c of this.cl) for (const j of c.box) if (Junctions.inside(j, x, y, half)) return c; return null; }
  stream(t, c) {      // straight through along a road, or a turn (exclusive): decided by the plan segment that passes closest to the junction centre
    const j = c.box[0]; let best = null, bd = 1e9;
    for (let i = 0; i < t.q.length; i++) { const g = t.q[i], u = g.p.project(j.x, j.y, i ? g.u0 : g.u), a = g.p.at(u), d = Math.hypot(a.x - j.x, a.y - j.y); if (d < bd) { bd = d; best = g; } }
    if (!best) return 'T:' + t.id;
    if (best.kind === 'lane') return 'S:' + best.L.road;
    const nx = t.q[t.q.indexOf(best) + 1], p = best.p, n = p.th.length - 1, turn = Math.atan2(Math.sin(p.th[n] - p.th[0]), Math.cos(p.th[n] - p.th[0]));
    if ((best.mv === 'next' || best.mv === 'u') && nx && nx.L) return 'S:' + nx.L.road;      // a hand-over along the same road, or a U-turn round its end, is part of that road's movement
    if (turn > -.35) return 'S:' + (j.main || (nx && nx.L ? nx.L.road : t.id));      // a left turn into or out of the kerb lane (or a shallow merge) crosses nobody: it moves with the through road
    return 'T:' + t.id;      // a right turn crosses the road
  }
  static fits(a, b) { return a === b && a[0] === 'S'; }
  // Don't block the box: past the box, on our own path, there must be room for us and for everyone already in the box heading the same way,
  // before the first slow or standing vehicle in our lane. Otherwise a queue that later backs up would leave us stopped inside.
  exitClear(t, grid, dIn, c) {
    const half = t.len / 2, o = this.o, same = (a, b) => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) < 1.0; let dOut = dIn;
    for (;; dOut += JX.step) { const p = ahead(t, dOut, o); if (!p) return true; if (!c.box.some(j => Junctions.inside(j, p.x, p.y, half))) break; }
    const ex = ahead(t, dOut, o), exTh = ex.th, j0 = c.box[0]; let need = t.len + JX.exitPad;
    for (const b of grid.query(j0.x, j0.y, j0.r + 80, this.tmp)) if (b !== t && b.kind === 'npc' && !(b.level || 0) && same(b.th, exTh) && c.box.some(j => Junctions.inside(j, b.px, b.py, b.len / 2))) need += b.len + JX.exitPad;
    for (let d = dOut; d <= dOut + need + 40; d += 8) {
      const p = ahead(t, d, o); if (!p) return true; const ca = Math.cos(p.th), sa = Math.sin(p.th);
      for (const b of grid.query(p.x, p.y, 50, this.tmp)) {
        if (b === t || b.kind !== 'npc' || (b.level || 0) !== (t.level || 0) || b.v > JX.slow || !same(b.th, p.th)) continue;
        const dx = b.px - p.x, dy = b.py - p.y; if (Math.abs(dx * ca + dy * sa) < b.len / 2 + 4 && Math.abs(-dx * sa + dy * ca) < (b.wid + t.wid) / 2 + 2) return d - dOut - b.len / 2 >= need; }
    }
    return true;
  }
  // gap acceptance for a right turn across a T junction's through road: nobody inside the box, nobody due there within JX.gap seconds, and the way out clear
  gapOk(t, grid, j, dIn) {
    for (const b of grid.query(j.x, j.y, j.r + 420, this.tmp)) {
      if (b === t || (b.level || 0) || (b.kind !== 'npc' && b.kind !== 'rider')) continue;
      const dx = j.x - b.px, dy = j.y - b.py, d = Math.hypot(dx, dy), half = (b.len || 20) / 2;
      if (Junctions.inside(j, b.px, b.py, half)) return false;
      const u = j.main === j.b ? j.ub : j.ua, hw = j.main === j.b ? j.hb : j.ha; if (Math.abs(dx * u[1] - dy * u[0]) > hw) continue;      // only traffic on the through road matters
      const vin = ((b.vx || 0) * dx + (b.vy || 0) * dy) / Math.max(d, 1); if (vin > 3 && (d - j.r - half) / vin < JX.gap) return false; }
    return this.exitClear(t, grid, dIn, {box: [j]});
  }
  // on each perception tick: the distance at which t must stop short of the next junction, or null to go on
  gate(t, grid, now) {
    const tj = this.teeAhead(t); if (tj) { const {j, dIn, right} = tj; if (dIn <= JX.ask + t.c.v * t.c.v / 80 && !(right ? this.gapOk(t, grid, j, dIn) : this.exitClear(t, grid, dIn, {box: [j]}))) return Math.max(0, dIn - 2); }      // T junctions: a right turn waits for a gap; everyone else just keeps the box clear
    if (t.level) return null;      // decks pass over junctions
    const half = t.len / 2, o = this.o, inside = this.at(t.c.x, t.c.y, half);
    if (inside) { const h = inside.hold.get(t); if (h) h.at = now; else inside.hold.set(t, {s: this.stream(t, inside), at: now}); }
    let dIn = -1, c = null;
    for (let d = JX.step; d <= JX.scan; d += JX.step) { const p = ahead(t, d, o); if (!p) break; const k = this.at(p.x, p.y, half); if (k && k !== inside) { c = k; dIn = d; break; } }
    if (!c) return null;
    for (const m of [c.hold, c.wait]) for (const [k, v] of m) if (now - v.at > JX.keep) m.delete(k);
    const mine = c.hold.get(t); if (mine) { mine.at = now; return null; }
    if (dIn > JX.ask + t.c.v * t.c.v / 80) return null;      // too far off to ask yet
    const s = this.stream(t, c), ok = this.exitClear(t, grid, dIn, c), w = c.wait.get(t) || {since: now}; Object.assign(w, {s, at: now, ok}); c.wait.set(t, w);
    // phases: the junction serves one movement for up to JX.phase seconds, then, once it has emptied, the movement whose vehicle has waited longest
    if (!c.hold.size && c.phase && (now - c.t0 > JX.phase || ![...c.wait.values()].some(v => v.ok && Junctions.fits(v.s, c.phase)))) c.phase = null;
    if (!c.phase) { let old = null; for (const [k, v] of c.wait) if (v.ok && (!old || v.since < old.v.since || (v.since === old.v.since && k.id < old.k.id))) old = {k, v}; if (old) { c.phase = old.v.s; c.t0 = now; } }
    let go = ok && !!c.phase && Junctions.fits(s, c.phase) || (ok && c.phase === s);
    if (go && now - c.t0 > JX.phase && [...c.wait.values()].some(v => v.ok && !Junctions.fits(v.s, c.phase))) go = false;      // time is up and others are waiting: let the box empty
    for (const [k, v] of c.hold) if (go && k !== t && !Junctions.fits(v.s, s)) go = false;
    if (!go) return Math.max(0, dIn - 2);
    c.hold.set(t, {s, at: now}); c.wait.delete(t); return null;
  }
}
