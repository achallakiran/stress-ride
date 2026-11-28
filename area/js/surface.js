// Ground truth for gameplay: surface class under any point, drivable height (ground or elevated deck), nearest road, solid obstacles.
import {fresh} from './build.js';
const SURF_NAMES = ['Open ground', 'Asphalt', 'Concrete lane', 'Mud', 'Footpath', 'Pothole', 'Puddle', 'Ruts', 'Nala water', 'Lake', 'Rail embankment'];
const TYPE_NAMES = {muddy_lane: 'Muddy lane', residential_lane: 'Residential lane', market_street: 'Market street', canopy_avenue: 'Canopy avenue', broad_arterial: 'Broad arterial', metro_road: 'Metro road', underpass_road: 'Underpass', highway: 'Highway', flyover: 'Flyover'};
export const surfaceName = c => SURF_NAMES[c] || 'Ground';
export async function createSurface(world, dataDir = './data/') {
  const {W, H, G, hAt, R, area, objs, lib, structObs} = world;
  const bmp = await fetch(fresh(dataDir + 'surface.png')).then(r => r.blob()).then(b => createImageBitmap(b, {colorSpaceConversion: 'none'}));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d', {willReadFrequently: true}); cx.drawImage(bmp, 0, 0);
  const sd = cx.getImageData(0, 0, W, H).data;
  const cls = (x, y) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return 99; return sd[((H - 1 - y) * W + x) * 4]; };
  // ---- decks (elevated roads) and nearest-road grids
  const CELL = 48, deckGrid = new Map(), roadGrid = new Map(), key = (i, j) => i * 4096 + j;
  for (const r of area.roads) {
    const deck = r.id === 'orr_fly' || r.id.startsWith('loop');
    for (const s of r.samples) { const sec = r.sections[s[5]], e = {x: s[0], y: s[1], th: s[2], z: G + s[4], hw: sec.width / 2, road: r, type: sec.norm, s: s[3]}, k = key(Math.floor(s[0] / CELL), Math.floor(s[1] / CELL));
      const g = deck ? deckGrid : roadGrid; if (!g.has(k)) g.set(k, []); g.get(k).push(e); }
  }
  const near = (grid, x, y, rad, f) => { const i0 = Math.floor((x - rad) / CELL), i1 = Math.floor((x + rad) / CELL), j0 = Math.floor((y - rad) / CELL), j1 = Math.floor((y + rad) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = grid.get(key(i, j)); if (l) for (const e of l) f(e); } };
  function deckAt(x, y, zHint) { let best = null, bd = 1e9;      // lateral distance from the deck centreline; ignore points beyond the deck ends
    near(deckGrid, x, y, 30, e => { const dx = x - e.x, dy = y - e.y, lat = Math.abs(-Math.sin(e.th) * dx + Math.cos(e.th) * dy), lon = Math.abs(Math.cos(e.th) * dx + Math.sin(e.th) * dy);
      if (lon < 5 && lat < e.hw && Math.abs(e.z - zHint) < 16 && lat < bd) { bd = lat; best = e; } }); return best ? {z: best.z, hw: best.hw, d: bd, e: best} : null; }
  function driveZ(x, y, zHint) { const g = hAt(x, y), d = deckAt(x, y, zHint);
    if (d) { const dd = Math.abs(d.z - zHint); if (dd <= Math.abs(g - zHint) + 0.01 || (d.z - g < 5 && dd < 5)) return {z: d.z, deck: d}; }   // ramps start flush with the road, so a rider at ramp level is carried onto the deck
    return {z: g, deck: null}; }
  function nearestRoad(x, y) { let best = null, bd = 1e9; near(roadGrid, x, y, 60, e => { const d = Math.hypot(e.x - x, e.y - y); if (d < bd) { bd = d; best = e; } }); return best ? {id: best.road.id, name: best.road.name, type: best.type, label: TYPE_NAMES[best.type] || best.type, d: bd, hw: best.hw, x: best.x, y: best.y, th: best.th} : null; }
  // ---- solid obstacles: oriented boxes in a spatial hash
  const OC = 80, ob = new Map(), okey = (i, j) => i * 4096 + j, all = [];
  const SOFT = /^(pedestrian|vendor|ext\/child|ext\/vendor|street_dog|ext\/dog)/, TREE = /tree|palm/;
  function addBox(o) { all.push(o); const i0 = Math.floor((o.x - o.r) / OC), i1 = Math.floor((o.x + o.r) / OC), j0 = Math.floor((o.y - o.r) / OC), j1 = Math.floor((o.y + o.r) / OC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = okey(i, j); if (!ob.has(k)) ob.set(k, []); ob.get(k).push(o); } }
  for (const o of objs.objects) {
    const L = lib[o.m]; if (!L) continue; let hw = L.size[0] / 2, hd = L.size[1] / 2, soft = false;
    if (TREE.test(o.m)) { hw = hd = 3; } else if (SOFT.test(o.m)) { hw = hd = 3.2; soft = true; } else if (o.m === 'ext/prop_garbage_pile') { soft = true; } else if (o.k === 'b') { hw -= 1; hd -= 1; }
    const zb = o.z ?? hAt(o.x, o.y); addBox({x: o.x, y: o.y, a: o.a, hw, hd, soft, r: Math.hypot(hw, hd), kind: o.k, zBot: zb, zTop: zb + (TREE.test(o.m) ? 30 : L.size[2])});
  }
  for (const p of structObs) addBox({x: p.x, y: p.y, a: 0, hw: p.r, hd: p.r, soft: false, r: p.r * 1.5, kind: 'pier', zTop: p.top});
  for (const p of area.plazas || []) { const r = p.ri * .9; addBox({x: p.x, y: p.y, a: 0, hw: r * .8, hd: r * .8, soft: false, r: r * 1.2, kind: 'island'}); addBox({x: p.x, y: p.y, a: Math.PI / 4, hw: r * .8, hd: r * .8, soft: false, r: r * 1.2, kind: 'island'}); }    // turnaround islands
  // circle (px,py,r) vs oriented box -> contact {nx, ny, depth} or null
  function circleBox(px, py, r, b) { const c = Math.cos(b.a), s = Math.sin(b.a), dx = px - b.x, dy = py - b.y, lx = dx * c + dy * s, ly = -dx * s + dy * c;
    const qx = Math.max(-b.hw, Math.min(b.hw, lx)), qy = Math.max(-b.hd, Math.min(b.hd, ly)), ex = lx - qx, ey = ly - qy, d2 = ex * ex + ey * ey;
    if (d2 >= r * r) return null; let nx, ny, depth;
    if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = ex / d; ny = ey / d; depth = r - d; } else { const ox = b.hw - Math.abs(lx), oy = b.hd - Math.abs(ly); if (ox < oy) { nx = Math.sign(lx) || 1; ny = 0; depth = ox + r; } else { nx = 0; ny = Math.sign(ly) || 1; depth = oy + r; } }
    return {nx: nx * c - ny * s, ny: nx * s + ny * c, depth, soft: b.soft, kind: b.kind}; }
  function contacts(px, py, r, out, z = 0) { const i0 = Math.floor((px - r) / OC), i1 = Math.floor((px + r) / OC), j0 = Math.floor((py - r) / OC), j1 = Math.floor((py + r) / OC), seen = new Set();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = ob.get(okey(i, j)); if (!l) continue; for (const b of l) { if (seen.has(b) || (b.zTop !== undefined && (z > b.zTop || (b.zBot !== undefined && z + 30 < b.zBot)))) continue; seen.add(b); const c = circleBox(px, py, r, b); if (c) out.push(c); } } return out; }
  return {cls, deckAt, driveZ, nearestRoad, contacts, circleBox, obstacleCount: all.length};
}
