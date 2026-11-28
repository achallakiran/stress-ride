'use strict';
// The randomiser. Picks variant specs from the palettes with a seeded PRNG and stores them in catalogue.json.
// Generators only ever read the stored specs, so changing this file never silently changes existing models.
//   node gen/variants/randomise.js          (re-rolls the catalogue; review the diff before committing)
const fs = require('fs'), path = require('path');
const { mulberry32, toHex } = require('../../src/variant');
const P = require('./palettes');

const SEED = 20261128;
const rng = mulberry32(SEED);
const pick = a => a[Math.floor(rng() * a.length)];
const chance = p => rng() < p;
const col = a => toHex(pick(a));
const lighten = (n, t) => { const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, f = x => Math.round(x + (255 - x) * t); return (f(r) << 16) | (f(g) << 8) | f(b); };

const gen = {
  bike_rider() {
    const bike = pick(P.bikeBody), colors = { bike: toHex(bike), tank: toHex(lighten(bike, 0.35)), jacket: col(P.jacket), pants: col(P.pants), helmet: col(P.helmet), bag: col(P.bag) };
    const opts = { bag: chance(0.6), cargo: pick(['none', 'none', 'crate', 'sacks', 'tall_crate']), stripe: chance(0.3), scuffs: pick([0, 0, 0.4, 0.8]) };
    if (opts.cargo !== 'none') { colors.cargo = col(P.cargo); opts.bag = false; }
    return { seed: Math.floor(rng() * 1e6), colors, opts };
  },
  auto_rickshaw() {
    const colors = { yellow: col(P.autoYellow), seat: col(P.autoSeat), stripe: col(P.autoStripe), driverShirt: col(P.shirt), driverSkin: col(P.skin), passenger: col(P.womanSaree), passengerSkin: col(P.skin), luggage: col(P.luggage) };
    const opts = { stripe: chance(0.8), passenger: chance(0.5), luggage: pick(['none', 'none', 'bags', 'boxes']), scuffs: pick([0, 0.3, 0.7, 1]) };
    return { seed: Math.floor(rng() * 1e6), colors, opts };
  },
  hatchback_car() {
    const colors = { paint: col(P.carPaint), stripe: col(P.carStripe), cargo: col(P.cargo) };
    const opts = { rack: chance(0.3), load: pick(['none', 'none', 'none', 'sacks', 'boxes']), stripe: chance(0.25), dents: pick([0, 0, 0.3, 0.6, 1]), dust: pick([0.1, 0.2, 0.35, 0.5]) };
    return { seed: Math.floor(rng() * 1e6), colors, opts };
  },
  person(woman) {
    const colors = { shirt: col(woman ? P.womanSaree : P.shirt), skin: col(P.skin), hair: col(P.hair), pants: col(P.pants), hat: col(P.hat), bag: col(P.cargo), border: col(P.border) };
    if (woman) colors.pants = colors.shirt;
    const opts = { height: pick([-2, -1, 0, 1, 2, 3]), hat: woman ? 'none' : pick(['none', 'none', 'cap', 'topi', 'turban']), beard: woman ? false : chance(0.35),
      bag: pick(['none', 'none', 'sling', 'satchel']), hairStyle: woman ? pick(['default', 'long', 'bun']) : pick(['default', 'default', 'bald', 'long']), border: woman ? chance(0.8) : false };
    return { seed: Math.floor(rng() * 1e6), colors, opts };
  },
  street_dog() {
    const coat = pick(P.coat), dark = n => (Math.round(((n >> 16) & 255) * 0.86) << 16) | (Math.round(((n >> 8) & 255) * 0.86) << 8) | Math.round((n & 255) * 0.86);
    return { seed: Math.floor(rng() * 1e6), colors: { coat: toHex(coat), back: toHex(dark(coat)), head: toHex(dark(dark(coat)) + 0x0A0A0A) }, opts: { patch: pick(['none', 'spots', 'sock']), collar: chance(0.4) } };
  },
  shopfront() {
    const params = { width: pick([42, 44]), i: Math.floor(rng() * 9), wall: toHex(pick(P.shopWall)), awn: toHex(pick(P.shopAwn)), sg: toHex(pick(P.shopSign)) };
    const colors = { flag1: col(P.flags), flag2: col(P.flags), flag3: col(P.flags), roof: col(P.shopSign), awn2: toHex(pick([0xF2EAD7, 0xE9E3D2, 0xFFF3C4])) };
    const opts = { roof: pick(['none', 'none', 'tank', 'hoarding', 'dish']), ac: pick([0, 1, 2]), shutter: pick(['none', 'none', 'half', 'closed']), bunting: chance(0.4), plants: chance(0.5) };
    return { params, seed: Math.floor(rng() * 1e6), colors, opts };
  },
  neem_tree() {
    const rx = 6 + Math.floor(rng() * 6), ry = 5 + Math.floor(rng() * 5), rz = 7 + Math.floor(rng() * 5);
    return { seed: Math.floor(rng() * 1e6), colors: { leafLow: col(P.leafLow), leafHigh: col(P.leafHigh) }, opts: { canopyX: rx, canopyY: ry, canopyZ: rz, canopyBase: 31 + Math.floor(rng() * 7), gap: pick([0.78, 0.86, 0.9]) } };
  },
  fruit_cart() {
    return { seed: Math.floor(rng() * 1e6), colors: { umbrellaA: col(P.umbrella), body: col(P.cartBody) }, opts: { pile: 1 + Math.floor(rng() * 5) } };
  },
  power_line() { return { seed: Math.floor(rng() * 1e6), colors: {}, opts: { sag: 3 + Math.floor(rng() * 7), wires: pick([2, 3]) } }; },
};

const plan = [['bike_rider', 8], ['auto_rickshaw', 8], ['hatchback_car', 8], ['pedestrian_man', 8], ['pedestrian_woman_saree', 6], ['vendor_man', 4], ['street_dog', 4], ['shopfront', 6], ['neem_tree', 5], ['fruit_cart', 4], ['power_line', 2]];
const out = { format: 'voxkit-variants/1', randomiserSeed: SEED, note: 'Stored specs. Re-run gen/variants/randomise.js only on purpose.', entries: [] };
for (const [base, n] of plan) for (let k = 1; k <= n; k++) {
  const g = base === 'pedestrian_man' || base === 'vendor_man' ? gen.person(false) : base === 'pedestrian_woman_saree' ? gen.person(true) : gen[base]();
  const id = 'v' + String(k).padStart(2, '0');
  const { params, ...spec } = g;
  out.entries.push({ id, base, ...(params ? { params } : {}), spec });
}
fs.writeFileSync(path.join(__dirname, 'catalogue.json'), JSON.stringify(out, null, 1) + '\n');
console.log('catalogue entries:', out.entries.length);
