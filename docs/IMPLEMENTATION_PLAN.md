# Indian Traffic Voxel Game: locked design additions and implementation plan

Status: PLAN ONLY. No game code, no new generators until Ravi approves each gate below.
Baseline: voxkit v1 (14 models, reference scene, verifier) stays untouched and is frozen as the regression baseline.

## A. Locked design additions (from feedback of 28 Nov)

| # | Decision | Owner (single place it lives) |
|---|---|---|
| D1 | Seven road types, all fictional composites styled on Bangalore (section B) | `gen/roads/` road profiles + kits |
| D2 | A road type is DATA: one cross-section recipe with parameters, plus kit pieces and rules. No type is hard-coded into world, traffic or physics code | road profile schema |
| D3 | Roads gain an elevation profile (humps, troughs, dips) and camber; bike pitch and jiggle follow it | road profile + SurfaceQuery |
| D4 | Overhead structures (metro viaduct, railway over a tunnel, tree canopy) are visual layers over a flat height lookup; physics only reads the surface and solid pillars | structure kits + render |
| D5 | Surface materials: asphalt, patched, cracked, dirt, mud (slip, deep ruts, puddles). Lane classes extended: medians, service roads, up to 6+ lanes on the arterial | road-surface generator |
| D6 | Hole and damage families, not circles: irregular potholes, elongated trenches, manholes, edge crumble, patched rectangles, ruts, open drains, broken slabs. Physics reads heights, so any shape works | road-surface generator |
| D7 | Seamless joins by parameter blending over a transition zone (width, lane count, surface mix by noise patches, prop and tree density, slope, light tint). Tunnel and metro get designed portal and pier pieces. Compatibility matrix decides which pairs need a transitional segment | transition module |
| D8 | Variant system in the generators: every builder takes a variant spec (colours, size, load, dents, signage) plus a seed; the manifest records the spec. Existing no-argument calls keep producing identical bytes | `src/voxkit.js` variant layer + generators |
| D9 | NPC ride response: every NPC vehicle gets a cheap suspension reading the same surface lookup, so bounce is visible; pedestrians get a visible walk bob | physics (NPC ride) |
| D10 | Pedestrian behaviour: avoid each other and vendors, cross roads through gaps, react to bikes. Vehicle contact rules: size-aware yielding, nudge, honk, no pass-through | traffic module |
| D11 | NPC vehicles overtake and change lanes, slow for holes, steer around them | traffic module |
| D12 | Additive rule: new road types are new scripts beside the old ones. Existing models, street slice and stages are never edited to fit new work; they are versioned instead | repo policy |
| D13 | Routing rule (section E) and no-workaround policy | the skill |
| D14 | Joins must feel natural: a graded compatibility matrix (Natural, Transition, Forbidden). Muddy lane never joins the arterial directly; incompatible stages are rejected at load, with a suggested path | CONTRACTS.md section 5 |
| D15 | Curves are first-class for every road type (arcs and splines, per-type minimum radius). Structures only on straight or gentle sections | CONTRACTS.md section 4 |
| D16 | The map is config: a stage JSON of segments, curves, density, variants and seed. No map data in code | CONTRACTS.md section 3 |
| D17 | No surface jitter: one composed height field per chunk, band-limited roughness, filtered wheel height, seam continuity, automated jitter checks | CONTRACTS.md section 6 |

Status: G0 approved. M1 (variant system) built and verified, waiting for gate G1 (review of the variant sheet).

## B. The seven road types

1. Market street (existing): shops both sides, drain, footpath, 2 lanes. Becomes profile #1 with byte-identical output.
2. Canopy avenue: wide tree-lined road, tall trees on both sides meeting overhead, dappled light, calmer traffic.
3. Broad arterial: 6+ lanes, median, service road, wide footpaths, fast heavy traffic.
4. Metro-viaduct main road: elevated track on pillars in the median, deck overhead, pillars are solid obstacles.
5. Underpass road: railway bridge with a short tunnel, train above, vehicles below, big humps and troughs.
6. Muddy broken lane: mud, deep ruts, puddles, broken edges, slow and risky.
7. Narrow residential lane: 1 shared lane, walls, gates, parked bikes, pedestrians and dogs.

## C. Milestones (each ends with a demo and a gate; nothing starts before its gate is approved)

- M0 Foundations. Contracts document, module folder layout, schemas (road profile, variant spec, surface sample, events), freeze v1 hashes, regression test that v1 output never changes. Gate G0: Ravi approves contracts.
- M1 Variant system. Variant layer in the generators, seeds, manifest records. Variants for vehicles, people, shops, props. Demo: variant sheet showing colour and physical variants of every model. Gate G1.
- M2 Road-surface generator. Height field, material tags, hole and damage families, SurfaceQuery export. Demo: surface gallery of every hole family and material. Gate G2.
- M3 Road type kits, one at a time, each its own script, scene and verifier, never touching the others. Order by risk: arterial, residential, canopy, mud, metro, underpass. The market street is refactored into a profile only after it can prove identical output. Demo per type: that type with its own NPC mix. Gate G3 after each.
- M4 Transitions. Blend engine, portals and piers, compatibility matrix for all 21 pairs (7 types), transitional segments where needed. Demo: a long strip joining all seven types. Gate G4.
- M5 Game modules, one at a time, each with a standalone test page: core, assets, render, world (road graph, curves, chunks, surface), physics (player first, then NPC ride response), traffic (steering, density, lights, police, pedestrians, contact), player and controls and camera, feedback. Gate G5 after each.
- M6 Stage assembler. A stage file is a sequence of segments plus transitions plus a seed. First stage built from it. Gate G6.
- M7 Mobile performance pass. Quality tiers, canopy and shadow budgets, NPC caps, measured on a mid-range phone. Gate G7.

## D. Risks to settle with a demo before committing

- Tunnel and canopy: chase camera clipping and mobile cost of dense overhead voxels and shadows.
- Elevation: bike pitch and the jiggle feel on big humps; tuning by feel.
- Mud: grip and rut numbers are guesses until driven.
- Seven types make 21 joins; shared cross-section parameters should keep special pieces to a handful.
- NPC steering with pillars, medians and service roads in the free-width map.

## E. Where each kind of change goes (no workarounds)

| Change | Goes to |
|---|---|
| Colour or physical variant of a model | variant spec in the generators |
| New hole, damage or material | road-surface generator |
| New road type or look | new profile and kit script |
| Join between types | transition module |
| NPC bounce, bike feel | physics |
| NPC or pedestrian behaviour, contact | traffic |
| Camera, controls | player |
| Concept or gameplay change | the skill, then the contracts |

Rules: a change that touches more than one module amends the contract first. Consumers never special-case a road type or a model. If a fix needs an if-statement about a specific asset, it belongs in the data instead.

## F. Open items for Ravi

- Time of day or weather variation per stage (not decided).
- Whether stages may mix all seven types freely or follow a curated order.
- Road snapping versus free curves, decided when the stage assembler starts.

## Extension catalogue (D18-D24) - added after G0/M1, additive only

Decisions
- D18 Everything new lives in `gen/ext/` and `models/ext/`; registry in `gen/ext/build.js`; manifest key `manifest.ext`. v1 (28 files) and variants stay byte-identical (verify.js checks both).
- D19 NPC set: adult man/woman (v1), child boy/girl (arm_l/arm_r/leg_l/leg_r - same walk animation as adults), saree vendor woman, five stalls (vegetable cart, flower stall, samosa stall, chai stall, pani-puri cart) each with `vendor_stand` and `customer_front` anchors.
- D20 Animals: dog and cow with four leg parts (leg_fl/fr/bl/br, pivot at hip, axis y), head, tail; resting cow has a `jaw` part (chew) and tail, is a static obstacle. Gait = diagonal pairs (fl+br / fr+bl), numbers in `data/mobility_profiles.json`.
- D21 Vehicles: jeep, water tanker, truck, bus, tractor + trolley (hitch anchor, articulated), bicycle (crank part), scooter, cruiser bike, plus v1 bike/auto/hatchback. Wheel parts named `wheel_front_*`/`wheel_rear_*`; movement mechanics (ackermann / handlebar lean / articulated) are data, not model code.
- D22 Road types grow from 7 to 9: + highway, + flyover (elevated deck on piers, ground road beneath). Slices come from one data-driven generator (`gen/ext/roads.js`, profile = list of bands) with one composed height field per slice, band-limited roughness tapered to zero at band edges, features: irregular potholes (4 shape families), patches, manholes, ruts, puddles, trench with plank. Joins stay a game-side profile blend; matrix in CONTRACTS.
- D23 Edges: footpath (paver/broken/dirt), drain (covered/open), nala, compound wall (old/new), hedge, grille fence, lake edge, rock+scrub. Trees: rain tree, coconut palm, gulmohar (+ neem v1). Props: street light, signboard, traffic light, police booth, bus stop, bench, dustbin, garbage pile, barricade.
- D24 Buildings: one `building(spec)` with type (house, apartment, tower, techpark, heritage, shrine), style (old|new), width, depth, floors, floorH, seed; limits per type are validated and reproducible. Old = clay tile roofs, weathering streaks, shutters, brick patches; new = glass, balconies, AC units, rooftop tanks. Random environment = sample specs from the config with a seed.

Milestone effect: M2 (road slices) prototype exists in `gen/ext/roads.js`; M3/M4 consume `mobility_profiles.json`. G1 (variant review) still pending.

## D25 Graded and curved spans (flyover / underpass)
`gen/ext/ramps.js`: plan curve (constant curvature, config radius) x elevation profile (smoothstep ramp, plateau, ramp; zero slope at both ends so it meets level road with no kink). Ramp length is derived from `maxGrade` (peak slope = 1.5 x rise / length), default 14%. Flyover: embankment below 12 voxels, slab on piers above, parapets. Underpass: retaining walls that rise as the road drops, rail bridge at the dip. Loop ramp = one eased climb along a circular arc. Models over 256 voxels are JSON-only. Game side: SurfaceQuery uses the continuous z(s); voxel stair-steps are only the visual approximation. Joins: a span meets level road only at z = ground, slope 0.

## M2 status: stage layout and joins (built, awaiting gate G2)
- `gen/stage/joins.js` (matrix + autoBridge), `gen/stage/compile.js` (map as config, curves by signed radius, branches), `data/stages/bangalore_run.json` (12 segments + 2 branches, about 9,200 voxels), `tools/render_stage_top.py` -> `previews/stage_top_view.png`.
- Not yet in M2: voxel-model assembly of a whole stage into the engine, per-sample height field across joins (blend rules recorded, geometry not yet composed), loop-ramp junction placement, NPC spawning from `zone`.


## D26 - Connected area map replaces the single straight route (M2 revision)
Ravi asked for a connected map within an area instead of one straight road, in the look of the Bengaluru references (loop-ramp flyovers, canopy avenues, metro viaduct, Panathur rail underpass, muddy broken lanes, nala).
- Config: `data/areas/<name>.area.json` (roads as Catmull-Rom splines with typed sections, `follow` overlay roads, arc loop ramps, rail, metro, nala, lake, regions, landmarks). Compiler: `gen/area/compile.js` -> `<name>.compiled.json`. Same join matrix and 48-voxel transitions as stages; at-grade junctions must satisfy `can()`; grade-separated crossings need dz >= 24.
- Pipeline: `node gen/area/compile.js`, `node gen/area/library.js` (model pack), `python3 tools/area_raster.py` (ground colour/height/keepout), `python3 tools/area_objects.py` (buildings by region, trees, stalls, people, cows, dogs, props, lane traffic). All seeded and deterministic.
- Viewer: `area/index.html` (Three.js, same voxel mesher as the demo). Flyover decks, piers, metro viaduct, rail bridge, striped underpass walls and water are generated from the compiled config, not hand placed.
- Verifier section 10 covers determinism, junction validity, a negative join test and ramp grade <= 16%.

## D27 - Ride prototype on the area map (M5 early slice) - G1 approved by Ravi
G1 (variant review) approved after the ext variants (87, `gen/variants/ext.js`) were added. First ride prototype:
- `area/ride.html` + `area/js/`: `world.js` (shared world builder, chunked + culled), `surface.js` (surface class map `surface.png`, drivable height incl. decks, obstacles), `bike.js` (physics; all tunables in `TUNE` and `SURF`), `npc.js` (traffic slows and honks), `input.js` (keyboard + touch stick), `audio.js`, `ride.js` (camera, HUD, quality tiers with auto step-down).
- Surface classes come from `tools/area_raster.py` (`surface.png`): asphalt, concrete, mud, footpath, pothole, puddle, ruts, nala water, lake, rail. Potholes jolt and slow, puddles splash, mud and ruts cut grip (travel direction lags heading).
- Known limits: decks lift a rider at ramp level (flyover centre lanes force onto the deck); pedestrians and cows are solid; no lane-aware NPC steering yet.

### D28 Ride feedback round 1 (controls, cows, collisions, camera)
- Controls: touch = horizontal steering stick (left) + GAS and BRAKE/BACK (brakes, then reverses) + HORN/CRUISE. Steering is screen-consistent: right input always turns the nose right, forwards or reversing (`bike.js`).
- Cows are living obstacles (`area/js/cows.js`, tunables in `COW`): rest until honked at twice within 3 s from within 120 voxels, then stand up, walk to the nearest free roadside and wander along it away from the rider. They collide like traffic bodies.
- Collisions: dynamic bodies (traffic, cows) resolved in two passes; `LaneKeeping` (npc.js) makes followers brake for leaders per lane+direction+section, so NPCs never overlap, and vehicles re-enter at a road end only when the entry is clear.
- Camera: `world.cut` dithers out anything between the chase camera and the rider (shader tube, radius `cut.r`); the rider mesh uses its own material.
- Generator: nothing solid (trees, poles, stalls, props, people) is placed on carriageway surface classes 1/2; cows are exempt.

### D29 Ride feedback round 2 (mud feel, NPC yielding, popping traffic, spawn side)
- Spawn/respawn offset was on the right of the heading (head-on into oncoming traffic); now on the left (left-hand traffic).
- Contacts: head-on hits still cost most speed, glancing scrapes cost little and slide the bike along the obstacle; hit/pothole/vehicle events have cooldowns; mud/ruts/open ground/puddle grip raised so slow surfaces stay rideable.
- NPCs (`NPC` in npc.js): brake early for the rider's current and predicted (0.9 s) position, freeze if overlapped, honk, release quickly; contact no longer freezes the vehicle ahead.
- Traffic never pops in view: a vehicle drives 50 voxels past its lane end, is hidden, and re-enters at the lane start only when that point is more than 280 voxels from the rider and clear (`t.off`).

### D30 Ride feedback round 3 (road character, no dead ends, real traffic network, levels, spawn)
- Road damage rule (`tools/area_raster.py`): muddy lanes are rugged everywhere; every other road is smooth with rare clustered broken stretches (per-type `BAD` odds) and occasional ditches, instead of a pothole every few tens of voxels.
- No dead ends: the compiler adds a turnaround plaza (asphalt disc + kerbed island with a tree, radius from road width) at every road end that touches no other road, including map edges (`plazas` in the compiled area; verified by `tools/verify.js`). The island is a solid obstacle in `surface.js`.
- Traffic is a lane network (`area/js/traffic.js`, tunables in `NET`): followers brake for leaders; vehicles continue onto the road they meet, onto the flyover deck, or U-turn at plazas; through traffic may turn off at junctions (seeded, capacity-limited so densities stay near design). Nothing vanishes or spawns in view; this replaces the earlier hide-and-respawn approach.
- NPC behaviour (`npc.js`): stop at `NPC.stop` voxels short of the rider instead of creeping into them, ignore riders on another level, never push.
- Levels: vehicles and cows more than 10 voxels above/below the rider are ignored for collisions and reactions (flyover vs road beneath).
- Spawn/respawn: placed in the lane traffic of that heading uses (keep left), not a fixed offset from the centreline.

### D31 Ride feedback round 4 (road character, NPCs drive like the player, no bumping, junction etiquette)
Feedback: roads still felt rugged everywhere; wanted ordinary roads with some broken parts and potholes. NPCs turned as they liked, bumped into the rider and each other, and should move like the player (left/right, accelerate, brake).
- Road character: ordinary roads stay asphalt (about 85-95% of the carriageway, 0% rough), with broken stretches and lone potholes a little more often than round 3 (`BAD`, stretch spacing and lone-pothole rate in `tools/area_raster.py`). Broken stretches are placed on plain road, clear of junctions and section changes, so every main road shows some. Muddy lanes stay rugged everywhere.
- Fresh data: every data request carries the build stamp (`area/js/build.js`, `fresh()`), and the HUD shows `build <stamp>` in the bottom-right corner, so a cached old build is easy to spot.
- NPCs are vehicles, not points on a line (`vehicle.js`): a kinematic bicycle chassis driven by the same three controls as the player (steer, throttle, brake), with steering lock that narrows with speed, finite acceleration and braking. Nothing outside `Chassis.step` moves a vehicle.
- NPC driver (`driver.js`): pure-pursuit steering along a planned path; IDM speed control (time gap, standstill gap, comfortable braking); bend speed from grip and steering lock. Perception sweeps the vehicle's own footprint along its path (rider, cows, NPCs), with space-time prediction for crossing traffic. On a narrow road oncoming vehicles both keep a little to their kerb (`DRV.squeeze`).
- Plans (`traffic.js`, `paths.js`): a queue of lane and connector segments. Connectors are curvature-checked Hermite curves the chassis can actually drive; U-turns at turnaround plazas go round the island as a one-lane roundabout. Consecutive road sections with the same lane layout form one lane run (no hand-over at every type change). The lane network is generated (`lanes` in `objects.json`), independent of where vehicles spawn.
- Turning rules (left-hand traffic): optional turn-offs are left turns from the kerb lane, only at T junctions; a road that ends on another joins it with a left turn where possible, straight on at a shallow angle, otherwise a right turn. Crossroads are crossed straight on.
- Junction etiquette (`junction.js`): at a crossroads one movement uses the box at a time (straight along one road, both directions together), served in phases of up to `JX.phase` seconds, longest-waiting movement next. At a T, through traffic flows and a right turn waits for a gap in the through road. Nobody enters a box unless there is room past it for them and everyone already in it heading the same way (no stopping inside a box).
- Right of way between vehicles: road rank, then lane over connector, then waiting time; touching bodies are settled by one antisymmetric rule (the one further along their shared direction leaves first). A waiting cycle (A waits for B ... waits for A) is broken by letting exactly one member, the highest in one strict order, stop counting its blocker for 1.2 s.
- Rider: NPCs always keep clear of the rider (never in a waiting-cycle break), queue behind and honk; honks near cows go to `cows.honk`.
- Density: `DENS` in `tools/area_objects.py` (169 vehicles); long vehicles keep to outer lanes (`lane_maxl`).
- Checks (`tools/verify.js` via `tools/verify_traffic.mjs`): headless 10-minute run is deterministic, never gridlocks (under 75% stopped at once; typically 15-35%), and NPC bodies rarely touch (under 8 touching pairs per minute across the map; about 3 now). Known remaining contact: brief touches where a joining vehicle merges or when a waiting cycle is broken.

### D32 Lumpy roads on iPhone: gameplay maps no longer pass through a canvas
Ravi's phone screenshot showed every road lumpy (bent lane dashes, uneven shading) while desktop tests were flat. Cause: the height and surface maps were PNGs decoded by drawing them onto a canvas and reading the pixels back. Safari adds anti-fingerprinting noise to canvas read-back, so the phone got random heights (lumpy terrain mesh and bike height) and random surface classes (asphalt read as open ground, mud or ruts, so the ride was rough everywhere). Reproduced on desktop by adding the same kind of noise: asphalt height 22-29 and about 30% of road samples misread.
- Fix (data format, not a workaround): `tools/area_raster.py` also writes `height.bin.b64.txt` and `surface.bin.b64.txt` (one raw byte per voxel, gzipped, base64 like the models pack so every static host serves them; same row order as the PNGs). The game loads them with `loadBytes` (`area/js/build.js`) through `DecompressionStream`, so the values are exact on every browser. The PNGs remain for previews and tools only.
- Rule: never decode gameplay data through a canvas (`getImageData`). Display-only images (ground texture, minimap) may use images.
- Build stamp `2026-11-28 r4.1`.
- Still open from the round-4 review: smooth motion between steps for the bike, camera and traffic; a gentler camera reaction to bumps; solid objects in lanes (flyover pier on Varthur Road, roadside props, NPCs blind to static objects); stepped ramp heights in the underpass.

### D33 Back to voxel roads (gate demo: Bagmane road, broad arterial)
Review with Ravi (28 Nov): since the area map (D26) the roads were a painted ground texture on a coarse height mesh, with gameplay read from separate painted maps. That broke the locked rules: fine-grained 8 cm voxel look, corridors of carriageway/kerb/footpath, road types as data (profile plus kit), one composed height field with real holes, the drawn surface being the ridden surface. Process cause: the ride was built on the map viewer, skipping the road-surface and road-kit milestones (M2/M3).
- `gen/area/roadvox.js`: for each road in the area config's `voxelRoads`, lays the road type's cross-section (`gen/ext/roads.js` PROFILES) along the real curve, voxel by voxel, from distance to the centreline (constant band widths on bends). Asphalt has the original street's fine grain; kerb stones, paved footpath and planted median are real height steps. Damage is written into the same field: seeded broken stretches (2-3 voxel deep potholes with loose stones and a worn rim, patches, cracks) plus the odd lone pothole. Junction boxes of other roads and turnaround plazas are left to the painted map for now. Output: `roadvox.json` + `roadvox.bin.b64.txt` (height and colour planes), `profiles.json`.
- Lanes come from the profile (`profiles.json`, read by `tools/area_objects.py`): per direction a main lane on the median side (cars, autos, buses; widest 24) and a two-wheeler strip along the kerb (widest 10), the way Bengaluru arterials flow. The dashed line marks that boundary. The rider spawns in the kerb-side lane.
- Roadside items on a voxel road stand on its footpath band: anything placed reaching over the kerb is moved back onto the footpath (people, children, dogs, trees, bus stops), not deleted.
- Game (`area/js/roadvox.js`): columns meshed per 64-voxel chunk with the same corner AO and per-voxel shade as the models, own material (the camera cut-away never dithers the road), culled with the model chunks. `world.hAt` and `surface.cls` read the voxel field first, so the bike rides exactly what is drawn (real dip in a pothole, kerb bump, median blocks). The painted ground sinks out of sight under voxel roads.
- Smooth motion: the bike, camera and NPC vehicles are drawn between their last two fixed physics/traffic steps (no judder on 60/90/120 Hz screens). Camera shake on bumps is a short damped wobble instead of random jumps.
- Demo: `ride.html?start=bagmane` starts near the Bagmane end of the road, facing the ORR, and the goal becomes Brigade Utopia (the goal is always the far end of the ride), so the whole voxel stretch is ridden first. Build `2026-11-29 r5.1`. Checks: voxel roads regenerate byte-identical; every profiled lane with its widest vehicle stays inside the drawn carriageway; traffic as before.
- Next gates: NPC suspension over potholes (D9); the other road types one at a time (residential, canopy, mud, metro, market, underpass, highway, flyover deck); voxel junction boxes and plazas; then the whole map.
