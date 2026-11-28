// Voxel roads: loads the composed road field (gen/area/roadvox.js) and builds it as real voxel columns, chunk by chunk, with the same
// corner ambient occlusion and per-voxel shade as the voxel models. The same field answers height and surface class for gameplay,
// so the bike rides exactly the surface that is drawn (kerbs, medians, real potholes).
import {loadBytes, fresh} from './build.js';

export const RV = {chunk: 64, floor: 6};      // chunk size in voxels; columns are drawn this far below ground at open edges

export async function loadRoadVox(dataDir) {
  let hdr; try { hdr = await fetch(fresh(dataDir + 'roadvox.json')).then(r => r.ok ? r.json() : null); } catch (e) { hdr = null; }
  if (!hdr || !hdr.regions.length) return null;
  const bytes = await loadBytes(dataDir + 'roadvox.bin.b64.txt'); let o = 0;
  const regions = hdr.regions.map(r => { const n = r.w * r.h, R = {...r, H: bytes.subarray(o, o + n), C: bytes.subarray(o + n, o + 2 * n)}; o += 2 * n; return R; });
  const find = (x, y) => { for (const r of regions) { const i = (x | 0) - r.x0, j = (y | 0) - r.y0; if (i >= 0 && j >= 0 && i < r.w && j < r.h) { const k = j * r.w + i; if (r.H[k]) return [r, k]; } } return null; };
  return {
    G: hdr.G, regions,
    h(x, y) { const f = find(x, y); return f ? f[0].H[f[1]] : 0; },                      // 0 = not a voxel road column
    cls(x, y) { const f = find(x, y); return f ? f[0].cls[f[0].C[f[1]]] : -1; },          // -1 = not a voxel road column
    covers(x, y) { return !!find(x, y); },
  };
}

// Builds THREE meshes (one per chunk) and returns them; each carries userData.c = [cx, cy, r] for distance culling.
export function buildRoadVoxMeshes(THREE, rv, material, P) {
  const AOT = [0.5, 0.68, 0.85, 1], HS = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const out = [], CH = RV.chunk;
  for (const r of rv.regions) {
    const pc = r.palette.map(c => new THREE.Color(c)), Hof = (i, j) => (i < 0 || j < 0 || i >= r.w || j >= r.h) ? 0 : r.H[j * r.w + i];
    for (let cj = 0; cj < r.h; cj += CH) for (let ci = 0; ci < r.w; ci += CH) {
      const pos = [], nor = [], col = [], ind = [];
      const quad = (pts, n, cols, flip) => { const b = pos.length / 3; for (let q = 0; q < 4; q++) { const p = pts[q]; pos.push(p[0], p[2], -p[1]); nor.push(n[0], n[2], -n[1]); col.push(...cols[q]); } if (flip) ind.push(b + 1, b + 2, b + 3, b + 1, b + 3, b); else ind.push(b, b + 1, b + 2, b, b + 2, b + 3); };
      for (let j = cj; j < Math.min(r.h, cj + CH); j++) for (let i = ci; i < Math.min(r.w, ci + CH); i++) {
        const h = r.H[j * r.w + i]; if (!h) continue; const X = r.x0 + i, Y = r.y0 + j, c = pc[r.C[j * r.w + i]], nz = 0.93 + 0.14 * HS(X, Y, h);
        // top face: corner AO from the 8 neighbours that stand higher
        const up = (a, b) => Hof(i + a, j + b) > h ? 1 : 0, cs = [], aos = [];
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const sx = a ? 1 : -1, sy = b ? 1 : -1, s1 = up(sx, 0), s2 = up(0, sy), s3 = up(sx, sy), ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3), k = AOT[ao] * nz; aos.push(ao); cs.push([c.r * k, c.g * k, c.b * k]); }
        quad([[X, Y, h], [X + 1, Y, h], [X + 1, Y + 1, h], [X, Y + 1, h]], [0, 0, 1], cs, aos[0] + aos[2] < aos[1] + aos[3]);
        // side faces down to each lower neighbour (open edges go down below ground so no gap shows)
        for (const [a, b, n] of [[1, 0, [1, 0, 0]], [-1, 0, [-1, 0, 0]], [0, 1, [0, 1, 0]], [0, -1, [0, -1, 0]]]) {
          let nh = Hof(i + a, j + b); if (nh >= h) continue; if (!nh) nh = rv.G - RV.floor;
          const k1 = .8 * nz, k0 = .55 * nz, top = [c.r * k1, c.g * k1, c.b * k1], bot = [c.r * k0, c.g * k0, c.b * k0];
          const x0 = a > 0 ? X + 1 : X, y0 = b > 0 ? Y + 1 : Y, ex = a ? 0 : 1, ey = b ? 0 : 1, p0 = [x0, y0], p1 = [x0 + ex, y0 + ey];
          const pts = [[p0[0], p0[1], nh], [p1[0], p1[1], nh], [p1[0], p1[1], h], [p0[0], p0[1], h]], cols = [bot, bot, top, top];
          if (a > 0 || b < 0) quad(pts, n, cols); else quad([pts[1], pts[0], pts[3], pts[2]], n, [bot, bot, top, top]);
        }
      }
      if (!pos.length) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(pos.length / 3 > 65000 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.castShadow = true; m.userData.c = [r.x0 + ci + CH / 2, r.y0 + cj + CH / 2, CH]; out.push(m);
    }
  }
  return out;
}
