// World builder shared by the viewer (index.html) and the ride prototype (ride.html): loads the compiled area, builds terrain,
// structures, water, voxel instances, traffic and trains. No UI, camera or input in here.
import {fresh, loadBytes} from './build.js';
import {loadRoadVox, buildRoadVoxMeshes} from './roadvox.js';
export async function buildWorld(THREE, scene, opts = {}) {
const D = opts.dataDir || './data/', W = 3600, H = 2600, G = 24;
const P = (x, y, z) => new THREE.Vector3(x, z, -y);          // world (x, y, z-up) -> three
// ---------- load ----------
const [area, objs, lib, groundTex, hd, packBuf, rv] = await Promise.all([
  fetch(fresh(D + 'compiled.json')).then(r => r.json()), fetch(fresh(D + 'objects.json')).then(r => r.json()), fetch(fresh(D + 'library.json')).then(r => r.json()),
  new THREE.TextureLoader().loadAsync(fresh(D + 'ground.jpg')), loadBytes(D + 'height.bin.b64.txt'),
  fetch(fresh(D + 'models.pack.b64.txt')).then(r => r.text()).then(t => new Blob([Uint8Array.from(atob(t), c => c.charCodeAt(0))]).stream()), loadRoadVox(D)]);
const pack = await new Response(packBuf.pipeThrough(new DecompressionStream('gzip'))).json();
const cows = opts.dynamicCows ? objs.objects.filter(o => o.m.startsWith('ext/cow')) : [];     // the ride animates cows itself; the static viewer keeps them in the chunks
if (cows.length) objs.objects = objs.objects.filter(o => !o.m.startsWith('ext/cow'));
if (hd.length !== W * H) throw new Error('height map size ' + hd.length);
const hPaint = (x, y) => hd[((H - 1 - Math.max(0, Math.min(H - 1, y | 0))) * W + Math.max(0, Math.min(W - 1, x | 0)))];
const hAt = rv ? (x, y) => rv.h(x, y) || hPaint(x, y) : hPaint;      // voxel roads are the ground truth where they exist
// ---------- terrain (tiled so distant tiles can be culled; analytic normals so tile seams light evenly) ----------
const RV_SINK = 4, STEP = 5, NX = W / STEP, NY = H / STEP, TILE = 80, tiles = [];
groundTex.colorSpace = THREE.SRGBColorSpace; groundTex.magFilter = THREE.NearestFilter; groundTex.minFilter = THREE.LinearMipmapLinearFilter; groundTex.anisotropy = 8;
const tmat = new THREE.MeshLambertMaterial({map: groundTex});
for (let tj = 0; tj < NY; tj += TILE) for (let ti = 0; ti < NX; ti += TILE) {
  const nx = Math.min(TILE, NX - ti), ny = Math.min(TILE, NY - tj), vn = (nx + 1) * (ny + 1);
  const pos = new Float32Array(vn * 3), nor = new Float32Array(vn * 3), uv = new Float32Array(vn * 2), idx = new Uint32Array(nx * ny * 6);
  for (let j = 0, v = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, v++) {
    const x = (ti + i) * STEP, y = (tj + j) * STEP, hx = (hPaint(x + STEP, y) - hPaint(x - STEP, y)) / (2 * STEP), hy = (hPaint(x, y + STEP) - hPaint(x, y - STEP)) / (2 * STEP), l = Math.hypot(hx, 1, hy);
    pos.set([x, rv && rv.covers(x, y) ? Math.min(hPaint(x, y), G) - RV_SINK : hAt(x, y), -y], v * 3); nor.set([-hx / l, 1 / l, hy / l], v * 3); uv.set([x / W, y / H], v * 2);      // the painted ground sinks out of sight under voxel roads
  }
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx.set([a, b, c, b, d, c], k); k += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.Mesh(g, tmat); m.receiveShadow = true; m.userData.c = [(ti + nx / 2) * STEP, (tj + ny / 2) * STEP, 300]; scene.add(m); tiles.push(m);
}
{ // diorama plinth: soil skirt around the edge
  const sp = [], sc = [], top = new THREE.Color(0xb28e62), bot = new THREE.Color(0x4a3a2a), BASE = -70;
  const edge = (pts) => { for (let k = 0; k < pts.length - 1; k++) { const [a, b] = [pts[k], pts[k + 1]];
    const q = [[a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], BASE, b[2]], [a[0], BASE, a[2]]];
    for (const t of [0, 1, 2, 0, 2, 3]) { sp.push(...q[t]); const c = q[t][1] === BASE ? bot : top; sc.push(c.r, c.g, c.b); } } };
  const E = []; for (let i = 0; i <= NX; i++) E.push([i * STEP, hAt(i * STEP, 0), 0]); edge(E);
  const E2 = []; for (let i = NX; i >= 0; i--) E2.push([i * STEP, hAt(i * STEP, H - 1), -H]); edge(E2);
  const E3 = []; for (let j = NY; j >= 0; j--) E3.push([0, hAt(0, j * STEP), -j * STEP]); edge(E3);
  const E4 = []; for (let j = 0; j <= NY; j++) E4.push([W, hAt(W - 1, j * STEP), -j * STEP]); edge(E4);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3)); sg.computeVertexNormals();
  scene.add(new THREE.Mesh(sg, new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide})));
}
// ---------- procedural structures (merged, vertex-coloured) ----------
class Mesher {
  constructor() { this.p = []; this.c = []; }
  quad(a, b, c, d, col) { const C = new THREE.Color(col); for (const q of [a, b, c, a, c, d]) { this.p.push(q.x, q.y, q.z); this.c.push(C.r, C.g, C.b); } }
  box(cx, cy, cz, w, d, h, ang, col, colTop) {      // world coords (z-up); centre of base
    const ca = Math.cos(ang), sa = Math.sin(ang), hw = w / 2, hd = d / 2;
    const q = (u, v, z) => P(cx + ca * u - sa * v, cy + sa * u + ca * v, cz + z);
    const A = q(-hw, -hd, 0), B = q(hw, -hd, 0), Cc = q(hw, hd, 0), Dd = q(-hw, hd, 0), A2 = q(-hw, -hd, h), B2 = q(hw, -hd, h), C2 = q(hw, hd, h), D2 = q(-hw, hd, h);
    this.quad(A2, B2, C2, D2, colTop || col); this.quad(A, B, B2, A2, col); this.quad(B, Cc, C2, B2, col); this.quad(Cc, Dd, D2, C2, col); this.quad(Dd, A, A2, D2, col);
  }
  mesh(shadow = true) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide})); m.castShadow = m.receiveShadow = shadow; return m; }
}
const R = {}; for (const r of area.roads) R[r.id] = r;
const structObs = [];     // circular solid obstacles from generated structures (piers, metro pillars): {x, y, r}
const nrm = (s) => [-Math.sin(s[2]), Math.cos(s[2])];
const deckZ = (s) => G + s[4];
function deckRibbon(M, road, hw, thick, opts = {}) {
  const sa = road.samples, par = opts.par ?? 3.5;
  for (let i = 0; i < sa.length - 1; i++) {
    const a = sa[i], b = sa[i + 1], na = nrm(a), nb = nrm(b), za = deckZ(a), zb = deckZ(b);
    const fa = opts.fade ? Math.min(1, a[3] / 40, (sa[sa.length - 1][3] - a[3]) / 40) : 1, fb = opts.fade ? Math.min(1, b[3] / 40, (sa[sa.length - 1][3] - b[3]) / 40) : 1;
    const L = (s, n, o, z) => P(s[0] + n[0] * o, s[1] + n[1] * o, z);
    const ha = hw, hb = hw;
    const cols = ['#4a4a52', '#4a4a52'];
    M.quad(L(a, na, -ha, za), L(b, nb, -hb, zb), L(b, nb, hb, zb), L(a, na, ha, za), (i % 2 ? '#52525a' : '#4a4a52'));          // asphalt
    if ((i % 6) < 3) { const cw = 0.9; M.quad(L(a, na, -cw, za + .1), L(b, nb, -cw, zb + .1), L(b, nb, cw, zb + .1), L(a, na, cw, za + .1), '#e9e2cf'); }   // centre dash
    for (const sd of [-1, 1]) {
      const o1 = sd * hw, o0 = sd * (hw - 3.2);                                                                                       // parapet
      M.quad(L(a, na, o0, za), L(b, nb, o0, zb), L(b, nb, o0, zb + par), L(a, na, o0, za + par), '#c9c3b4');
      M.quad(L(a, na, o1, za), L(b, nb, o1, zb), L(b, nb, o1, zb + par), L(a, na, o1, za + par), '#d8d2c2');
      M.quad(L(a, na, o0, za + par), L(b, nb, o0, zb + par), L(b, nb, o1, zb + par), L(a, na, o1, za + par), '#e6e0d0');
      M.quad(L(a, na, o1, za), L(b, nb, o1, zb), L(b, nb, o1, zb - thick), L(a, na, o1, za - thick), '#a9a395');                    // slab edge
    }
    M.quad(L(a, na, -ha, za - thick), L(b, nb, -hb, zb - thick), L(b, nb, hb, zb - thick), L(a, na, ha, za - thick), '#8d8779');
  }
}
function piers(M, road, hw, gap, minH) {
  const sa = road.samples; let last = -1e9;
  for (const s of sa) {
    if (s[3] - last < gap || s[3] < 30 || s[3] > sa[sa.length - 1][3] - 30) continue; const z = deckZ(s) - 6, g0 = hAt(s[0], s[1]);
    if (z - g0 < minH) continue; last = s[3];
    structObs.push({x: s[0], y: s[1], r: 7, top: z - 2}); M.box(s[0], s[1], g0 - 1, 11, 11, z - g0 + 1, s[2], '#b9b3a4', '#cfc9ba');
    M.box(s[0], s[1], z - 2, hw * 2 - 4, 12, 7, s[2] + Math.PI / 2, '#c4beaf', '#d6d0c1');       // crosshead
  }
}
{ // flyover + loop ramps
  const M = new Mesher();
  for (const id of ['orr_fly']) { deckRibbon(M, R[id], 39, 7); piers(M, R[id], 39, 90, 10); }
  for (const id of ['loop_ne', 'loop_sw']) { deckRibbon(M, R[id], 22, 6, {fade: true}); piers(M, R[id], 22, 60, 10); }
  scene.add(M.mesh());
}
{ // metro viaduct on the ORR median
  const orr = R.orr, mz = area.metro.z, M = new Mesher(), seg = orr.samples.filter(s => s[0] >= area.metro.fromX && s[0] <= area.metro.toX);
  for (let i = 0; i < seg.length - 1; i++) {
    const a = seg[i], b = seg[i + 1], na = nrm(a), nb = nrm(b), za = G + mz, hw = 11, f = (s, n, o, z) => P(s[0] + n[0] * o, s[1] + n[1] * o, z);
    M.quad(f(a, na, -hw, za), f(b, nb, -hw, za), f(b, nb, hw, za), f(a, na, hw, za), '#9d99ad');
    for (const sd of [-1, 1]) { M.quad(f(a, na, sd * hw, za), f(b, nb, sd * hw, za), f(b, nb, sd * hw, za - 9), f(a, na, sd * hw, za - 9), '#c5c0d6'); M.quad(f(a, na, sd * hw, za), f(b, nb, sd * hw, za), f(b, nb, sd * hw, za + 4), f(a, na, sd * hw, za + 4), '#dcd7e8');
      M.quad(f(a, na, sd * 3.4, za + .2), f(b, nb, sd * 3.4, za + .2), f(b, nb, sd * 4.6, za + .2), f(a, na, sd * 4.6, za + .2), '#3b3945'); }
    M.quad(f(a, na, -hw, za - 9), f(b, nb, -hw, za - 9), f(b, nb, hw, za - 9), f(a, na, hw, za - 9), '#8b8799');
    if (i % 28 === 5) { const g0 = hAt(a[0], a[1]); structObs.push({x: a[0], y: a[1], r: 6, top: G + mz - 9}); M.box(a[0], a[1], g0 - 1, 9, 9, za - 9 - g0 + 1, a[2], '#cfc9ba', '#ddd7c8'); M.box(a[0], a[1], za - 14, 4, 26, 6, a[2], '#c4beaf'); }
  }
  scene.add(M.mesh()); area._metroSeg = seg;
}
// ---------- rail, bridge, underpass walls ----------
function spline(pts, k = 30) { const Pp = [pts[0], ...pts, pts[pts.length - 1]], out = []; for (let i = 1; i < Pp.length - 2; i++) for (let j = 0; j < k; j++) { const t = j / k, t2 = t * t, t3 = t2 * t, [p0, p1, p2, p3] = [Pp[i - 1], Pp[i], Pp[i + 1], Pp[i + 2]];
  out.push([0, 1].map(a => .5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3))); } out.push(pts[pts.length - 1]); return out; }
const railPts = area.rail.samples.map(r => [r[0], r[1]]), railLen = area.rail.samples.map(r => r[3]), railZ = area.rail.samples.map(r => r[4]);
const railZAt = s => { let lo = 0, hi = railLen.length - 1; s = Math.max(0, Math.min(railLen[hi], s)); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (railLen[m] <= s) lo = m; else hi = m; } const t = (s - railLen[lo]) / (railLen[hi] - railLen[lo] || 1); return railZ[lo] + (railZ[hi] - railZ[lo]) * t; };
function onPoly(pts, cum, s) { s = Math.max(0, Math.min(cum[cum.length - 1] - 1e-3, s)); let lo = 0, hi = cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1); return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t, Math.atan2(pts[hi][1] - pts[lo][1], pts[hi][0] - pts[lo][0])]; }
const bg = area.rail.bridgeAt; function onPolyS(p) { let b = 0, bd = 1e9; railPts.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; b = railLen[i]; } }); return b; }
{
  const M = new Mesher(), RZ = G + railZAt(onPolyS(bg)), ang = Math.PI / 2;
  const half = 90;   // bridge half-length along the rail (y)
  M.box(bg[0], bg[1], RZ - 7, half * 2, 36, 7, ang, '#8f8a7c', '#6e6a60');     // deck slab
  for (const sd of [-1, 1]) { for (let k = -half; k < half; k += 10) M.box(bg[0] + sd * 17.5, bg[1] + k + 5, RZ - 7, 10, 2.5, 12, ang, ((k / 10) | 0) % 2 === 0 ? '#2f6fb5' : '#f1f1ee'); }
  // underpass retaining walls (blue / white stripes) along the dip
  const up = R.panathur, prof = area.profiles.underpass_road, tot = prof.reduce((a, b) => a + b[1], 0), W2 = [];
  let off = 0; for (const [kind, w] of prof) { W2.push([kind, off, off + w]); off += w; }
  const wallBands = W2.filter(b => b[0] === 'wall'), inL = wallBands[0][2] / tot, inR = wallBands[wallBands.length - 1][1] / tot;
  const sa = up.samples; let run = 0;
  for (let i = 0; i < sa.length - 1; i++) {
    const a = sa[i], b = sa[i + 1]; if (up.sections[a[5]].norm !== 'underpass_road' || a[6] || a[4] > -1.5) continue;
    const tw = up.sections[a[5]].width, na = nrm(a), nb = nrm(b), za = deckZ(a), zb = deckZ(b), ca = hAt(a[0] + na[0] * (inL * tw - tw / 2 - 4), a[1] + na[1] * (inL * tw - tw / 2 - 4));
    for (const sd of [-1, 1]) {
      const o = sd < 0 ? (inL * tw - tw / 2) : (inR * tw - tw / 2); const f = (s, n, z) => P(s[0] + n[0] * o, s[1] + n[1] * o, z);
      const col = ((a[3] / 7) | 0) % 2 ? '#f1f1ee' : '#2f6fb5'; const top = Math.max(G + 2.5, hAt(a[0] + na[0] * (o + sd * 6), a[1] + na[1] * (o + sd * 6)));
      M.quad(f(a, na, za), f(b, nb, zb), f(b, nb, top), f(a, na, top), col);
      M.quad(f(a, na, top), f(b, nb, top), P(b[0] + nb[0] * (o + sd * 5), b[1] + nb[1] * (o + sd * 5), top), P(a[0] + na[0] * (o + sd * 5), a[1] + na[1] * (o + sd * 5), top), '#cfc9ba');
    }
  }
  scene.add(M.mesh());
}
// ---------- water ----------
const flood = new THREE.Group(), waters = new THREE.Group(); scene.add(flood, waters);
const wmat = (c, o) => new THREE.MeshPhongMaterial({color: c, transparent: true, opacity: o, shininess: 60, specular: 0x222222, side: THREE.DoubleSide});
{
  const M = new Mesher(), sa = R.panathur.samples;
  for (let i = 0; i < sa.length - 1; i++) { const a = sa[i], b = sa[i + 1]; if (a[4] > -12 || b[4] > -12) continue; const na = nrm(a), nb = nrm(b), zw = G - 14;
    M.quad(P(a[0] - na[0] * 36, a[1] - na[1] * 36, zw), P(b[0] - nb[0] * 36, b[1] - nb[1] * 36, zw), P(b[0] + nb[0] * 36, b[1] + nb[1] * 36, zw), P(a[0] + na[0] * 36, a[1] + na[1] * 36, zw), '#8a6540'); }
  const m = M.mesh(false); m.material = wmat(0x8a6540, .86); flood.add(m);
  const lk = area.lake, lg = new THREE.CircleGeometry(1, 64); lg.rotateX(-Math.PI / 2); const lm = new THREE.Mesh(lg, wmat(0x4f9bb5, .92)); lm.scale.set(lk.rx * .96, 1, lk.ry * .96); lm.position.copy(P(lk.c[0], lk.c[1], G - 4)); waters.add(lm);
  const ns = spline(area.nala.pts, 24), nm = new Mesher(); for (let i = 0; i < ns.length - 1; i++) { const a = ns[i], b = ns[i + 1], t = Math.atan2(b[1] - a[1], b[0] - a[0]), n = [-Math.sin(t), Math.cos(t)], w = area.nala.width * .5, z = G - 5.2;
    nm.quad(P(a[0] - n[0] * w, a[1] - n[1] * w, z), P(b[0] - n[0] * w, b[1] - n[1] * w, z), P(b[0] + n[0] * w, b[1] + n[1] * w, z), P(a[0] + n[0] * w, a[1] + n[1] * w, z), '#6d7f5a'); }
  const nmesh = nm.mesh(false); nmesh.material = wmat(0x66785a, .9); waters.add(nmesh);
}
// ---------- voxel models ----------
const HS = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const AOT = [0.5, 0.68, 0.85, 1], DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], CORN = [[0, 0], [1, 0], [1, 1], [0, 1]];
function buildGeo(part, palette, origin) {
  const [w, d, h] = part.size, off = part.offset, g = new Uint8Array(w * d * h); let i = 0;
  for (let k = 0; k < part.rle.length; k += 2) { const n = part.rle[k], idx = part.rle[k + 1]; if (idx) g.fill(idx, i, i + n); i += n; }
  const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < w && y < d && z < h && g[x + w * (y + d * z)] > 0;
  const pos = [], nor = [], col = [], ind = [], tmp = new THREE.Color(), pc = palette.map(c => new THREE.Color(c));
  for (let z = 0; z < h; z++) for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const c = g[x + w * (y + d * z)]; if (!c) continue; const nz = 0.93 + 0.14 * HS(x + off[0], y + off[1], z + off[2]);
    for (const dir of DIRS) {
      if (solid(x + dir[0], y + dir[1], z + dir[2])) continue;
      const a = dir[0] ? 0 : dir[1] ? 1 : 2, s = dir[a], u = (a + 1) % 3, v = (a + 2) % 3, order = s > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1], base = pos.length / 3, aos = [];
      for (const oi of order) {
        const [cu, cv] = CORN[oi], p = [x, y, z]; p[a] += s > 0 ? 1 : 0; p[u] += cu; p[v] += cv;
        const su = cu ? 1 : -1, sv = cv ? 1 : -1, q = [x + dir[0], y + dir[1], z + dir[2]], qu = q.slice(), qv = q.slice(), qc = q.slice(); qu[u] += su; qv[v] += sv; qc[u] += su; qc[v] += sv;
        const s1 = solid(...qu), s2 = solid(...qv), s3 = solid(...qc), ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3); aos.push(ao);
        const b = AOT[ao] * nz, C = pc[c - 1]; col.push(C.r * b, C.g * b, C.b * b);
        pos.push(p[0] + off[0] - origin[0], p[2] + off[2] - origin[2], -(p[1] + off[1] - origin[1])); nor.push(dir[0], dir[2], -dir[1]);
      }
      if (aos[0] + aos[2] > aos[1] + aos[3]) ind.push(base, base + 1, base + 2, base, base + 2, base + 3); else ind.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1)); return geo;
}
// Camera cut-away: fragments of anything standing between the chase camera and the rider dither out inside a tube (radius cut.r; 0 = off), so buildings and tree crowns never block the view.
const cut = {cam: new THREE.Vector3(), tgt: new THREE.Vector3(), r: 0};
function withCut(m) { m.onBeforeCompile = sh => { sh.uniforms.uCam = {value: cut.cam}; sh.uniforms.uTgt = {value: cut.tgt}; sh.uniforms.uCutR = {get value() { return cut.r; }};
  sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vWP;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwp = instanceMatrix * wp;\n#endif\nvWP = (modelMatrix * wp).xyz; }');
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vWP; uniform vec3 uCam; uniform vec3 uTgt; uniform float uCutR;
void main() { if (uCutR > 0.0) { vec3 d = uTgt - uCam; float L = length(d); vec3 n = d / L; float t = dot(vWP - uCam, n);
  if (t > 0.0 && t < L - 14.0) { float q = length(vWP - (uCam + n * t)); float R = uCutR * (0.3 + 0.7 * smoothstep(0.0, L, t)); float cov = 1.0 - smoothstep(R * 0.35, R, q);
    vec2 f = floor(mod(gl_FragCoord.xy, 4.0)); float th = (mod(f.x * 7.0 + f.y * 13.0 + f.x * f.y * 3.0, 16.0) + 0.5) / 16.0; if (cov > th) discard; } }`); };
  return m; }
const vmat = withCut(new THREE.MeshLambertMaterial({vertexColors: true})), geos = {};
function geoOf(name) { if (geos[name]) return geos[name]; const m = pack[name], p = m.parts[0]; return geos[name] = buildGeo(p, m.palette, [m.size[0] / 2, m.size[1] / 2, 0]); }
const chunks = []; const CH = opts.chunk || 1e9, chunkMap = new Map(), dummy = new THREE.Object3D(), tint = new THREE.Color();
for (const o of objs.objects) { if (!pack[o.m]) continue; const key = Math.floor(o.x / CH) + ',' + Math.floor(o.y / CH) + ',' + o.m; if (!chunkMap.has(key)) chunkMap.set(key, []); chunkMap.get(key).push(o); }
for (const [key, list] of chunkMap) {
  const name = list[0].m, im = new THREE.InstancedMesh(geoOf(name), vmat, list.length); im.castShadow = true; im.receiveShadow = true;
  let sx = 0, sy = 0;
  list.forEach((o, i) => { const z = o.z ?? hAt(o.x, o.y); dummy.position.set(o.x, z, -o.y); dummy.rotation.set(0, o.a, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    const t = 0.9 + HS(o.x | 0, o.y | 0, 7) * 0.2; im.setColorAt(i, tint.setRGB(t, t * (0.97 + HS(o.y | 0, o.x | 0, 3) * .06), t)); sx += o.x; sy += o.y; });
  im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.userData.c = [sx / list.length, sy / list.length, 0]; scene.add(im); chunks.push(im);
}
// ---------- traffic (positions published on each vehicle so gameplay can read them) ----------
const tv = objs.traffic.map(t => ({...t, k: 1, px: 0, py: 0, pz: 0, th: 0, len: lib[t.m] ? lib[t.m].size[0] : 40, wid: lib[t.m] ? lib[t.m].size[1] : 20})), tby = {};
for (const t of tv) { t.sa = R[t.road].samples; (tby[t.m] ||= []).push(t); }
const tms = {}; for (const [name, list] of Object.entries(tby)) { const im = new THREE.InstancedMesh(geoOf(name), vmat, list.length); im.castShadow = true; im.frustumCulled = false; scene.add(im); tms[name] = im; }
function sampleAt(sa, s) { let lo = 0, hi = sa.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sa[m][3] <= s) lo = m; else hi = m; } const a = sa[lo], b = sa[hi], t = (s - a[3]) / (b[3] - a[3] || 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[4] + (b[4] - a[4]) * t]; }
const state = {trafficOn: true};
function stepTraffic(dt, cx = 0, cy = 0, radius = Infinity) {
  const r2 = radius * radius;
  for (const [name, list] of Object.entries(tby)) { const im = tms[name]; let n = 0;
    for (const t of list) {
      if (!state.net) {      // viewer without a traffic network: simple loop along the lane
        if (state.trafficOn) { t.s += t.v * t.k * dt; if (t.s > t.b) t.s = t.a; else if (t.s < t.a) t.s = t.b; }
        const [x, y, th, z] = sampleAt(t.sa, t.s), nn = [-Math.sin(th), Math.cos(th)]; t.px = x + nn[0] * t.lane; t.py = y + nn[1] * t.lane; t.pz = G + z; t.th = th + (t.v < 0 ? Math.PI : 0); }
      if ((t.px - cx) ** 2 + (t.py - cy) ** 2 > r2) continue;
      let x = t.px, y = t.py, th = t.th; if (state.net && t.ox !== undefined) { const a = state.net.alpha || 0, dth = Math.atan2(Math.sin(t.th - t.oth), Math.cos(t.th - t.oth)); x = t.ox + (t.px - t.ox) * a; y = t.oy + (t.py - t.oy) * a; th = t.oth + dth * a; }      // between traffic ticks
      dummy.position.set(x, t.pz + 0.3, -y); dummy.rotation.set(0, th, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(n++, dummy.matrix); }
    im.count = n; im.instanceMatrix.needsUpdate = true; }
}
// ---------- trains ----------
function makeTrain(n, len, colA, colB, h, w) { const cars = []; for (let i = 0; i < n; i++) { const M = new Mesher(); M.box(0, 0, 0, len, w, h, 0, i % 2 ? colB : colA, '#e8e8ee'); M.box(0, 0, h * .55, len - 2, w + .6, 3.4, 0, '#2a3a52'); const m = M.mesh(); scene.add(m); cars.push(m); } return {cars, gap: len + 3}; }
const rt = makeTrain(5, 40, '#f1f1ee', '#2f6fb5', 14, 15), mt = makeTrain(3, 44, '#7a3f9d', '#8a4bad', 14, 12);
const metroSeg = area._metroSeg, metroCum = [0]; for (let i = 1; i < metroSeg.length; i++) metroCum.push(metroCum[i - 1] + Math.hypot(metroSeg[i][0] - metroSeg[i - 1][0], metroSeg[i][1] - metroSeg[i - 1][1]));
const metroPts = metroSeg.map(s => [s[0], s[1]]);
function placeTrain(tr, pts, cum, s, zf) { tr.cars.forEach((c, i) => { const ss = s - i * tr.gap; if (ss < 0 || ss > cum[cum.length - 1]) { c.visible = false; return; } c.visible = true; const [x, y, a] = onPoly(pts, cum, ss); c.position.copy(P(x, y, zf(ss))); c.rotation.y = a; }); }
function stepTrains(t) { placeTrain(rt, railPts, railLen, (t * 40) % (railLen[railLen.length - 1] + 400), ss => G + railZAt(ss) + 1.2);
  placeTrain(mt, metroPts, metroCum, (t * 46) % (metroCum[metroCum.length - 1] + 300), () => G + area.metro.z + .5); }
// ---------- voxel roads (built after the voxel-model material exists; culled with the model chunks) ----------
const roadMat = new THREE.MeshLambertMaterial({vertexColors: true}), roadChunks = rv ? buildRoadVoxMeshes(THREE, rv, roadMat, P) : []; for (const m of roadChunks) scene.add(m);      // own material, no camera cut-away: the road under the rider is never dithered out
const cull = (cx, cy, dist) => { const d2 = dist * dist; for (const m of roadChunks) { const c = m.userData.c; m.visible = (c[0] - cx) ** 2 + (c[1] - cy) ** 2 < (d2 + 200 * 200); } for (const m of chunks) { const c = m.userData.c; m.visible = (c[0] - cx) ** 2 + (c[1] - cy) ** 2 < (d2 + 250 * 250); } for (const m of tiles) { const c = m.userData.c; m.visible = (c[0] - cx) ** 2 + (c[1] - cy) ** 2 < (d2 + 420 * 420); } };
return {rv, roadChunks, cows, cut, structObs, THREE, area, objs, lib, pack, W, H, G, P, hAt, hPaint, R, flood, waters, state, stepTraffic, stepTrains, tv, tiles, chunks, cull, geoOf, vmat, HS, onPoly, dummy, hd, spline, nrm, deckZ};
}
