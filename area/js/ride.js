// Ride prototype: wires world + surface + bike + NPC reactions + camera + HUD. Gameplay numbers live in bike.js (TUNE, SURF).
import * as THREE from 'three';
import {buildWorld} from './world.js';
import {createSurface, surfaceName} from './surface.js';
import {Bike, SURF} from './bike.js';
import {TrafficNet} from './traffic.js';
import {Cows} from './cows.js';
import {Input} from './input.js';
import {Sound} from './audio.js';
import {BUILD} from './build.js';
const $ = id => document.getElementById(id), coarse = matchMedia('(pointer:coarse)').matches; if (coarse) document.body.classList.add('touch');
const QUAL = [{n: 'Low', pr: 1, sh: false, map: 1024, ext: 200, draw: 850, tr: 650}, {n: 'Med', pr: 1.25, sh: true, map: 2048, ext: 240, draw: 1300, tr: 900}, {n: 'High', pr: Math.min(devicePixelRatio, 2), sh: true, map: 4096, ext: 300, draw: 1900, tr: 1300}];
let q = coarse ? 0 : 1;
const renderer = new THREE.WebGLRenderer({canvas: $('gl'), antialias: !coarse, alpha: true, preserveDrawingBuffer: true});
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 4, 3000);
scene.add(new THREE.HemisphereLight(0xcfe3ff, 0xb59a74, 1.35));
const sun = new THREE.DirectionalLight(0xffe2b8, 2.9); sun.castShadow = true; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 1.0; scene.add(sun, sun.target);
scene.fog = new THREE.Fog(0xe6d6b8, 400, 900);
function applyQuality() { const Q = QUAL[q]; renderer.setPixelRatio(Q.pr); renderer.setSize(innerWidth, innerHeight); sun.castShadow = Q.sh; sun.shadow.mapSize.set(Q.map, Q.map); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  Object.assign(sun.shadow.camera, {left: -Q.ext, right: Q.ext, top: Q.ext, bottom: -Q.ext, near: 10, far: 4000}); sun.shadow.camera.updateProjectionMatrix(); scene.fog.near = Q.draw * .5; scene.fog.far = Q.draw; camera.far = Q.draw + 300; camera.updateProjectionMatrix(); $('bQual').textContent = 'Quality: ' + Q.n; }
applyQuality();
$('bQual').onclick = () => { q = (q + 1) % QUAL.length; applyQuality(); };
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
const lt = $('lt'); lt.textContent = 'Loading map data…';
const world = await buildWorld(THREE, scene, {chunk: 450, dynamicCows: true});
lt.textContent = 'Building surfaces…';
document.getElementById('build').textContent = 'build ' + BUILD;
const S = await createSurface(world), {area, hAt, tv, W, H, G, geoOf, vmat} = world;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const lanes = new TrafficNet(world); world.state.net = lanes;      // lanes + routing exist before anything is placed
// ---- spawn at Brigade Utopia, facing the ORR end of the Utopia road
const lm = Object.fromEntries(area.landmarks.map(l => [l.label, l.at])), ut = area.roads.find(r => r.id === 'utopia').samples;
let si = 0, sd = 1e9; ut.forEach((s, i) => { const d = Math.hypot(s[0] - lm['BRIGADE UTOPIA'][0], s[1] - lm['BRIGADE UTOPIA'][1]); if (d < sd) { sd = d; si = i; } });
const toEnd = ut.length - 1 - si > si ? 1 : -1, sp = ut[si + 6 * toEnd] || ut[si], th0 = Math.atan2(sp[1] - ut[si][1], sp[0] - ut[si][0]) + (toEnd < 0 ? 0 : 0);
const spawnAt = (s, psi, road) => { const sg = Math.cos(wrap(psi - s[2])) > 0 ? 1 : -1, L = road ? lanes.pickLane(road, sg, s[3], null, N => -Math.abs(N.lane)) : null, off = L ? L.lane : sg * 9; return {x: s[0] - Math.sin(s[2]) * off, y: s[1] + Math.cos(s[2]) * off, psi}; };   // start in the kerb-side lane of that direction (keep left; two-wheelers ride along the kerb)
const startRoad = new URLSearchParams(location.search).get('start'), sr = startRoad && area.roads.find(r => r.id === startRoad);      // ?start=<road id>: begin a third of the way along that road
// ?start=<road id>: ride that road end to end. Start at the end nearer the Bagmane goal, facing away from it; the goal then becomes Brigade Utopia, so the whole road is ridden first.
const goalB = lm['BAGMANE TECH PARK'], srEnd = sr && (() => { const a = sr.samples[Math.floor(sr.samples.length * .15)], b = sr.samples[Math.floor(sr.samples.length * .7)], dA = Math.hypot(a[0] - goalB[0], a[1] - goalB[1]), dB = Math.hypot(b[0] - goalB[0], b[1] - goalB[1]); return dA < dB ? [a, a[2]] : [b, b[2] + Math.PI]; })();
const sp0 = sr ? spawnAt(srEnd[0], srEnd[1], sr.id) : spawnAt(ut[si], th0, 'utopia');
const bike = new Bike(S, hAt, W, H, sp0), input = new Input(document), snd = new Sound();
const cows = new Cows(world, S, scene), cowHint = new WeakSet();
const mesh = new THREE.Mesh(geoOf('bike_rider'), new THREE.MeshLambertMaterial({vertexColors: true})); mesh.castShadow = true; mesh.rotation.order = 'YZX'; scene.add(mesh);
// ---- splash particles
const NP = 220, ppos = new Float32Array(NP * 3), pvel = new Float32Array(NP * 3), plife = new Float32Array(NP); let pi = 0;
const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3)); const pts = new THREE.Points(pg, new THREE.PointsMaterial({color: 0x8a6540, size: 3.2, sizeAttenuation: true})); pts.frustumCulled = false; scene.add(pts); ppos.fill(-1e5);
function splash(n, k, col) { pts.material.color.setHex(col); for (let i = 0; i < n; i++) { const j = pi++ % NP; ppos.set([bike.x, bike.z + 2, -bike.y], j * 3); const a = Math.random() * 6.28, sp = (8 + Math.random() * 22) * k; pvel.set([Math.cos(a) * sp, 20 + Math.random() * 40 * k, Math.sin(a) * sp], j * 3); plife[j] = .5 + Math.random() * .4; } }
// ---- minimap
const mini = $('mini'), mx = mini.getContext('2d'), base = document.createElement('canvas'); base.width = mini.width; base.height = mini.height; { const b = base.getContext('2d'), sx = base.width / W, sy = base.height / H; b.fillStyle = '#d9c9a4'; b.fillRect(0, 0, base.width, base.height);
  const lk = area.lake; b.fillStyle = '#6fa8bd'; b.beginPath(); b.ellipse(lk.c[0] * sx, base.height - lk.c[1] * sy, lk.rx * sx, lk.ry * sy, 0, 0, 7); b.fill();
  b.strokeStyle = '#8a6a44'; b.lineWidth = 3; b.beginPath(); area.nala.pts.forEach((p, i) => i ? b.lineTo(p[0] * sx, base.height - p[1] * sy) : b.moveTo(p[0] * sx, base.height - p[1] * sy)); b.stroke();
  const col = {muddy_lane: '#8a6a44', residential_lane: '#fff', market_street: '#fff', canopy_avenue: '#6fae5a', broad_arterial: '#f1c24a', metro_road: '#f1c24a', underpass_road: '#4a8fd0', flyover: '#e8742c', highway: '#e8742c'};
  for (const r of area.roads) { b.strokeStyle = col[r.sections[0].norm] || '#fff'; b.lineWidth = r.sections[0].width > 100 ? 4 : 2.5; b.beginPath(); r.samples.forEach((s, i) => i ? b.lineTo(s[0] * sx, base.height - s[1] * sy) : b.moveTo(s[0] * sx, base.height - s[1] * sy)); b.stroke(); } }
const goal = sr && Math.hypot(sp0.x - goalB[0], sp0.y - goalB[1]) < 600 ? lm['BRIGADE UTOPIA'] : goalB;      // the goal is always the far end of the ride
// ---- helpers
let toastT = 0; const toast = (t, ms = 900) => { const e = $('toast'); e.textContent = t; e.style.opacity = 1; toastT = ms / 1000; };
function respawn() { let best = null, bd = 1e9; for (const r of area.roads) { if (r.id === 'orr_fly' || r.id.startsWith('loop')) continue; for (let i = 0; i < r.samples.length - 1; i++) { const s = r.samples[i], d = Math.hypot(s[0] - bike.x, s[1] - bike.y); if (d < bd) { bd = d; best = [s, r.samples[i + 1], r.id]; } } }
  const s = best[0], psi = Math.cos(wrap(s[2] - bike.psi)) > 0 ? s[2] : s[2] + Math.PI, p = spawnAt(s, psi, best[2]); Object.assign(bike, {x: p.x, y: p.y, psi, ang: psi, v: 0, lean: 0, zOff: 0, zOffV: 0}); bike.z = S.driveZ(p.x, p.y, hAt(p.x, p.y)).z; toast('Reset'); }
let view = 0; $('bView').onclick = () => { view = 1 - view; $('bView').textContent = view ? 'High' : 'Chase'; }; $('bReset').onclick = respawn;
let camYaw = bike.psi, camPos = new THREE.Vector3(), started = false, finished = false, acc = 0, tClock = performance.now(), fpsE = 60, lowT = 0, cullT = 0, now = 0;
$('go').textContent = 'Tap to ride'; lt.textContent = ''; $('go').onclick = () => { started = true; $('start').style.display = 'none'; snd.init(); if (snd.ctx) snd.ctx.resume(); };
const near = [], prev = {x: bike.x, y: bike.y, z: bike.z, psi: bike.psi, pitch: 0, lean: 0}, rp = {...prev};
function frame() {
  requestAnimationFrame(frame); const t1 = performance.now(), dt = Math.min(.05, (t1 - tClock) / 1000); tClock = t1; now += dt;
  fpsE += (1 / Math.max(dt, 1e-3) - fpsE) * .05; lowT = fpsE < 26 ? lowT + dt : 0; if (lowT > 4 && q > 0) { q--; applyQuality(); toast('Quality: ' + QUAL[q].n, 1200); lowT = 0; }
  const Q = QUAL[q], inp = input.poll(); if (!started || finished) { inp.throttle = 0; inp.steer = 0; }
  if (input.reset) { input.reset = false; respawn(); }
  // honk: the player's horn also makes nearby riders and pedestrians hesitate (handled by npc.t.hold)
  if (input.honk) { input.honk = false; snd.horn(.3, 1.15); toast('HONK!', 500); cows.honk(bike.x, bike.y, now); }
  acc += dt; near.length = 0; for (const t of tv) { const dx = t.px - bike.x, dy = t.py - bike.y; if (dx * dx + dy * dy < 220 * 220) near.push(t); }
  for (const c of cows.list) { const dx = c.px - bike.x, dy = c.py - bike.y; if (dx * dx + dy * dy < 220 * 220) near.push(c); }
  while (acc >= 1 / 60) { prev.x = bike.x; prev.y = bike.y; prev.z = bike.z + (bike.zVis || 0); prev.psi = bike.psi; prev.pitch = bike.pitch; prev.lean = bike.lean; bike.step(1 / 60, inp, near); acc -= 1 / 60; }
  // draw the bike between its last two physics steps, so motion is smooth at any screen rate (60, 90, 120 Hz)
  const al = acc * 60, lp = (a, b) => a + (b - a) * al; rp.x = lp(prev.x, bike.x); rp.y = lp(prev.y, bike.y); rp.z = lp(prev.z, bike.z + (bike.zVis || 0)); rp.psi = prev.psi + wrap(bike.psi - prev.psi) * al; rp.pitch = lp(prev.pitch, bike.pitch); rp.lean = lp(prev.lean, bike.lean);
  cows.update(dt, bike); lanes.update(dt, bike, cows.list); cows.draw(bike.x, bike.y, Q.draw); world.stepTraffic(dt, bike.x, bike.y, Q.tr); world.stepTrains(now);
  for (const e of lanes.events) { snd.horn(Math.max(0, .22 * (1 - e.d / 170)), e.big ? .7 : 1.05 + Math.random() * .1); if (e.cow) cows.honk(e.x, e.y, now); }
  for (const e of bike.events) { if (e.t === 'hit') { snd.thud(Math.min(1, e.impact / 80)); toast(e.soft ? 'Careful!' : 'BUMP!', 600); splash(6, .5, 0x9a8a70); } else if (e.t === 'pothole') { snd.pothole(e.k); toast('POTHOLE!', 700); splash(10, .8 + e.k, 0x5a4a3a); } else if (e.t === 'splash') { snd.splash(Math.min(1, e.v / 90)); splash(5, Math.min(1.6, e.v / 60), 0x8a6540); } else if (e.t === 'vehicle') toast('Watch it!', 600); }
  bike.events.length = 0;
  for (const e of cows.events) toast('The cow gets up…', 1200); cows.events.length = 0;
  for (const c of cows.list) if (c.st === 'rest' && !cowHint.has(c) && Math.hypot(c.x - bike.x, c.y - bike.y) < 70) { cowHint.add(c); toast('Cow ahead — honk twice', 1600); }
  snd.engine(bike.v, inp.throttle);
  // particles
  for (let i = 0; i < NP; i++) { if (plife[i] <= 0) { ppos[i * 3 + 1] = -1e5; continue; } plife[i] -= dt; pvel[i * 3 + 1] -= 90 * dt; for (let k = 0; k < 3; k++) ppos[i * 3 + k] += pvel[i * 3 + k] * dt; } pg.attributes.position.needsUpdate = true;
  // bike mesh
  mesh.position.set(rp.x, rp.z, -rp.y); mesh.rotation.set(rp.lean, rp.psi, rp.pitch, 'YZX');
  // camera
  camYaw += wrap(rp.psi - camYaw) * Math.min(1, dt * (view ? 2 : 3.2)); const sh = bike.shake;
  if (!view) { const dist = 88 + Math.min(40, Math.abs(bike.v) * .22), h = 46 + Math.min(26, Math.abs(bike.v) * .12); camPos.set(rp.x - Math.cos(camYaw) * dist, rp.z + h, -(rp.y - Math.sin(camYaw) * dist));
    camera.position.lerp(camPos, Math.min(1, dt * 9)); camera.position.y = Math.max(camera.position.y, hAt(camera.position.x, -camera.position.z) + 12); camera.fov += ((58 + Math.min(14, Math.abs(bike.v) * .09)) - camera.fov) * .1;
    camera.lookAt(rp.x + Math.cos(camYaw) * 36, rp.z + 12, -(rp.y + Math.sin(camYaw) * 36)); }
  else { camera.position.lerp(new THREE.Vector3(rp.x + 260, rp.z + 300, -rp.y + 260), Math.min(1, dt * 4)); camera.fov += (34 - camera.fov) * .1; camera.lookAt(rp.x, rp.z, -rp.y); }
  if (sh > 0) { const k = sh * sh * 2.2; camera.position.x += Math.sin(now * 31) * k; camera.position.y += Math.sin(now * 43 + 1) * k * .7; camera.position.z += Math.sin(now * 37 + 2) * k; } camera.updateProjectionMatrix();      // a short damped wobble, not random jumps
  // camera cut-away tube: anything between the camera and the rider dithers out
  world.cut.cam.copy(camera.position); world.cut.tgt.set(bike.x, bike.z + 8, -bike.y); world.cut.r = view ? 26 : 34;
  // sun + culling follow the bike
  const dir = new THREE.Vector3(-.55, .8, .45).normalize(); sun.target.position.set(bike.x, bike.z, -bike.y); sun.position.copy(sun.target.position).addScaledVector(dir, 1200);
  cullT -= dt; if (cullT <= 0) { world.cull(bike.x, bike.y, Q.draw); cullT = .25; }
  // HUD
  const kmh = Math.abs(bike.v) * .288; $('speed').firstChild.nodeValue = Math.round(kmh);
  const nr = S.nearestRoad(bike.x, bike.y); $('road').textContent = nr && nr.d < nr.hw + 20 ? `${nr.name} · ${nr.label}` : 'Off road'; const sn = surfaceName(bike.cls), bad = [3, 5, 6, 7, 8, 10].includes(bike.cls); $('surf').textContent = bike.deck ? 'Flyover' : sn; $('surf').classList.toggle('bad', bad && !bike.deck);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  const dg = Math.hypot(goal[0] - bike.x, goal[1] - bike.y); $('dist').textContent = dg > 1250 ? (dg * .08 / 1000).toFixed(1) + ' km' : Math.round(dg * .08) + ' m'; $('arrow').style.transform = `rotate(${(Math.PI / 2 - Math.atan2(goal[1] - bike.y, goal[0] - bike.x) + bike.psi - Math.PI / 2) * -1 + Math.PI / 2 - Math.PI / 2}rad)`;
  mx.drawImage(base, 0, 0); const px = bike.x / W * mini.width, py = mini.height - bike.y / H * mini.height; mx.fillStyle = '#e8742c'; mx.beginPath(); mx.arc(goal[0] / W * mini.width, mini.height - goal[1] / H * mini.height, 7 + Math.sin(now * 4) * 2, 0, 7); mx.fill();
  mx.save(); mx.translate(px, py); mx.rotate(-bike.psi); mx.fillStyle = '#c0231f'; mx.strokeStyle = '#fff'; mx.lineWidth = 2; mx.beginPath(); mx.moveTo(10, 0); mx.lineTo(-7, 6); mx.lineTo(-7, -6); mx.closePath(); mx.fill(); mx.stroke(); mx.restore();
  if (!finished && dg < 130 && started) { finished = true; const s = bike.stats; $('res').innerHTML = `Time ${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')} · Distance ${(s.dist * .08 / 1000).toFixed(1)} km<br>Bumps ${s.hits} · Close calls ${s.soft} · Potholes ${s.potholes}`; $('end').style.display = 'flex'; }
  renderer.render(scene, camera);
}
window.__ride = {spawnAt, bike, input, S, world, cows, lanes, setQ: n => { q = n; applyQuality(); }, start: () => $('go').click(), respawn, frame};
frame();
