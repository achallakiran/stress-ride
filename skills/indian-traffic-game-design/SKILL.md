---
name: "indian-traffic-game-design"
description: "Locked design, rules and modular-code contract for Ravi's voxel Indian-traffic bike/car game; use when designing, generating assets or writing code for it."
---

# Indian Traffic Voxel Driving Game: locked design and workflow

Use this skill whenever the user works on the voxel bike and car driving game (heavy Indian traffic, broken roads, closed street corridors). It holds every decision already locked. Follow it; do not re-open locked items unless the user does.

## 0. Working rules
- Design is locked first. Do NOT write game code until the user approves the contracts document (section 8). Assets (models, scenes) may be generated any time.
- Code must be modular from the first line (section 7). Changing one module must never break another.
- Everything generated is deterministic and reproducible: no Math.random, use positional hash noise; same input gives byte-identical files.
- Visuals must look fine-grained (about 8 cm voxels, shading, AO, shadows), not blocky or generic. Concept art that looked blocky was rejected.
- Targets: desktop and mobile web, one WebGL codebase (Three.js or Babylon), quality tiers (voxel density near camera, shadow quality, NPC cap). Measure the budget on a mid-range phone.

## 1. World and street rules
- Streets are closed corridors; vehicles cannot drive off the sides. Cross-section from road outward: carriageway, kerb (bump), drain with slabs (trap), footpath (pedestrians; bikes only at ramps), frontage (shops, walls, buildings, trees are solid).
- Openings only at designed gaps: slab gaps, forecourts, lane mouths, bike pockets (NPCs use them too).
- Roads are two-way: 1 shared lane, 2 lanes total (1 each way), 4 lanes total (2 each way).
- Density tiers per road: very high, medium, low.
- Fictional composite map styled on Bangalore. Near open world with natural boundaries. Chase camera by default, top-down map available.
- Bike may mount footpaths only at ramps and forecourt gaps.
- Maps are CONFIG: a stage JSON (segments with road type, length, curve, density tier, variant, plus a seed). Nothing about a map lives in code; the world module only loads and validates the stage (schema, join compatibility, curve limits). Stage generators come later and emit the same JSON.
- Curves are first-class for every road type (arcs and splines). The road is rasterised from distance to the centerline so bands keep constant width on bends. Each type has a minimum radius; structures (tunnel, metro viaduct) only on straight or large-radius sections.

## 2. Roads, curves, junctions
- Roads are centerline splines with per-point attributes: road type id, lane count, width, surface condition, density tier, footpath width, frontage type, elevation profile (humps, troughs, dips) and camber. A road type is DATA (a cross-section recipe plus kit pieces and rules); no module special-cases a type. Lookup by nearest curve point plus lateral offset; lane count and width blend smoothly.
- Junction patch = union of road bands (outermost drawn first so asphalt merges and footpaths/drains join), rounded kerb corners, slab crossings at drain mouths.
- Unmarked junctions resolved by vehicle size, assertiveness, honk and nudge. Traffic lights and police are IN.
- Risk: stair-stepped diagonals; mitigate with edge dressing (kerb stones, drain slabs, mud edge noise); voxels are 8 cm so steps are small.

## 2b. Natural joins between road types
Types have scale (lane count and width) and quality: muddy lane 1/1, residential lane 1/3, market street 2/3, underpass 3/2, canopy avenue 3/4, metro road 4/4, broad arterial 5/5. Join rule: Natural if scale and quality each differ by at most 1; Transition (generated taper segment) if at most 2; Forbidden otherwise. Structure types (metro road, underpass) always need portal or pier pieces. A muddy lane never joins the arterial directly; the stage validator rejects it and suggests intermediate types (for example arterial, metro road, market, residential, muddy). Full draft matrix and schemas: voxkit/docs/CONTRACTS.md.

## 2c. Surface integrity (no jitter)
One composed height field per chunk; road, kerb, drain, footpath, patches, holes and ruts write into it by priority. Never stack coplanar voxel layers from different scripts (z-fighting). Patches replace height, not add layers. Roughness is low-frequency, band-limited noise per type; per-voxel random height noise is forbidden (hash noise is for colour only). Physics reads height filtered over the wheel contact patch, never raw voxels. Seams share boundary heights and bound slope change. Hazard edges are declared; undeclared steps fail automated jitter checks (max step, second derivative, wheel acceleration spikes).

## 3. NPC traffic
- NPCs share the same free-width map as the player and fill spare pockets. No lane graph for steering; a road graph is used only for routing, with per-edge density tiers.
- Size-aware steering by free space and gap width; temperaments patient, pushy, opportunistic; honk and nudge.
- Slow naturally in dense traffic and thread through tight gaps.
- Density bubble around the player, chunk streaming seeded by seed + road ID.
- Pedestrians walk footpaths; vendors, dogs, carts are props or light NPCs. Pedestrians avoid each other and vendors, cross roads through gaps and react to bikes; they never pass through each other.
- Vehicles never pass through each other: size-aware yielding, nudge, honk. NPC cars, autos and bikes overtake, change lanes, slow for holes and steer around them. (Early demo had fixed lanes and straight lines; that was a demo shortcut, not the design.)
- Ride prototype (area map, rounds 3-4, docs D30-D31): NPCs drive like the player. Each is a kinematic-bicycle chassis with the player's three controls (steer, throttle, brake; finite steering lock, acceleration, braking), driven by pure-pursuit steering along planned lane/connector paths and IDM speed control. Perception sweeps the vehicle's own footprint along its path (rider, cows, NPCs, crossing traffic predicted in space and time). Left-hand traffic: turn-offs are left turns from the kerb lane at T junctions; crossroads are crossed straight on, one movement at a time in phases; a right turn at a T waits for a gap; nobody enters a junction box without room past it. Plazas are one-lane roundabouts. Waiting cycles are broken by one strict order. NPCs always keep clear of the rider, queue and honk. Never fix an NPC behaviour by teleporting, despawning or special-casing one spot; fix the rule in driver/traffic/junction.
- Traffic acceptance (tools/verify.js runs tools/verify_traffic.mjs): deterministic, no gridlock over 10 minutes, NPC bodies rarely touch.

## 4. Vehicle feel (starting values, tune by feel)
- Motion core: engine curve, drag, rolling resistance, brake, speed-dependent steering, bike lean.
- Per-wheel spring-damper suspension (damping ratio about 0.3 to 0.5) drives pitch and roll; roughness vibration seeded by position. Aim for a jiggly, tactile feel on broken roads.
- Surface query returns height, material, roughness, grip.
- Penalties: extra drag at full throttle patched ~10%, cracked ~25%, dirt ~60%; grip 1.0 down to ~0.7; comfort speeds ~60/45/35/25 km/h (not a cap; wobble and braking distance grow above them).
- Bike stability meter: drains with depth x speed x lean, worse on the front wheel; refills riding straight and easing throttle; zero = fall.
- Hits: light (jolt, 5-10% speed loss); medium (20-30% speed loss, handlebar kick, ~0.3 s weaker steering); hard (0.5 s wobble warning, then fall: slide, speed to zero, 2-3 s recovery).
- DECISION: a fall costs TIME ONLY (no health or money loss).
- Cars and autos do not fall but can get stuck in open drains.
- Hazards are telegraphed (dust, dark patches, shadows). Mobile joystick gets light auto-correction.
- Feedback: camera shake, audio, haptics, dust.
- NPC ride response: every NPC vehicle gets a cheap suspension reading the same surface lookup so bounce is clearly visible; pedestrians get a visible walk bob. Tiny sub-centimetre bob is not enough.
- Road character (Ravi, rounds 3-4): only muddy lanes are rugged everywhere. Every other road is mostly smooth asphalt with some broken stretches, lone potholes and the odd ditch, visible on every main road (placed clear of junctions).
- Gameplay maps (height, surface class) ship as raw gzipped bytes and are never decoded through a canvas: Safari adds anti-fingerprinting noise to canvas read-back, which made every road lumpy on iPhone (D32).
- Roads are voxels, never a painted texture (D33): each road type's profile is laid along the curve voxel by voxel into one composed height field with real kerbs, medians and potholes; the renderer, the bike and surface classes all read that field. Lanes come from the profile (main lane + kerb-side two-wheeler strip on arterials). Roadside items stand on the footpath band.
- Hole and damage families, not circles: irregular potholes, elongated trenches, manholes, edge crumble, patched rectangles, ruts, open drains, broken slabs. They blend into the road as the user liked. Physics reads heights, so any shape works.
- Materials: asphalt, patched, cracked, dirt, mud (slip, deep ruts, puddles).

## 5. Asset pipeline (voxkit)
Project folder: voxkit (gen/, src/, tools/, models/, scenes/, docs/FORMAT.md, docs/vehicle-feel.md). Axes: x = length (models face +x), y = width, z = up. Voxel about 8 cm.
- Generators are code in gen/*.js (vehicles.js: bikeRider, autoRickshaw, hatchback; people.js: pedestrianMan, pedestrianWoman, vendorMan, streetDog; environment.js: streetBase, shop variants, neemTree, fruitCart, powerLine). gen/index.js runs all and writes models/*.voxel.json (RLE layers, parts, anchors), models/*.vox (MagicaVoxel, <=255 colours, <=256 per axis), scenes/*.scene.json and .vox, and manifest.json (sha256, sizes, counts, tags).
- Palette must be canonical (unique, sorted) or round-trips fail with >255 colours.
- Variant system (decided, to build): every builder takes a variant spec (colours, size, load, dents, signage) plus a seed; the manifest records the spec. Today only person() (colours) and shop() (colours, width) take parameters; vehicles, street, tree, cart, power line, dog take none. Existing no-argument calls must keep producing identical bytes (v1 is a frozen regression baseline).
- Additive rule: new road types and variants are new scripts beside the old ones. Never edit existing models, the street slice or stages to fit new work; version them.
- Commands: `node gen/index.js` (regenerate v1 models, variants, scenes, manifest), `node tools/verify.js` (byte-identical regeneration, JSON round-trip, .vox read-back, scene integrity, v1 baseline unchanged, variant determinism/uniqueness/parts+anchors, spec validation), `python3 tools/render_preview.py` (isometric preview with AO and shadows), `python3 tools/render_variants.py` (variant sheets), `node gen/variants/randomise.js` (re-roll stored variant catalogue, only on purpose).
- M1 BUILT (awaiting gate G1): variant layer in src/variant.js; every generator takes a spec {seed, colors:{role}, opts:{name}} and exports DEFAULTS (roles, options, enums, ranges); unknown roles or bad values throw; empty spec reproduces v1 bytes (baseline/v1.sha256.json). Palettes in gen/variants/palettes.js, randomiser gen/variants/randomise.js writes stored specs to gen/variants/catalogue.json (63 variants); gen/variants/build.js writes models/variants/<base>__vNN. Variants keep base part and anchor names. Street base variants belong to the road-surface generator (M2), not M1.
- Game-side loader: src/voxload.js `voxLoad(json)` returns per-part voxels, offsets, pivots, axis, anchors, meta. The game only reads files; it never imports generators.
- To add a model or scene piece: use the voxel-sculpt-save skill for models/NPCs and the voxel-environment-scene skill for environment kits and scenes. Add the generator to gen/, register it in gen/index.js, then regenerate, verify, preview and check the manifest diff.
- Always include wheel/limb parts and named anchors (seat, handlebar, exhaust, etc.) on vehicles and people so physics and animation can attach.

## 6. Generation workflow for any new asset
1. State what it is and which module consumes it (section 7).
2. Sculpt in gen/ using deterministic helpers; keep palette disciplined (warm and cool light, non-generic colours).
3. Run generate, verify, preview; look at the preview image before reporting.
4. Report the files produced and any verify failures. Never claim success without verify passing.

## 7. Modular architecture (hard requirement)
Modules: core, assets, world, environment, physics, traffic, player, render, feedback, with stages as a plug-in.
- core: fixed-step loop, event bus, config.
- assets: loads voxel models and manifest.
- world: road graph, surface lookup, chunk streaming; stages plug in here.
- environment: shopfronts, props, lighting built from world data.
- physics: bike/car motion, suspension, stability; knows only a SurfaceQuery interface.
- traffic: NPC steering, density, junctions, lights, police.
- player: input, controllers, camera.
- render: voxel meshing, quality tiers.
- feedback: HUD, audio, haptics, driven only by events.
Rules: modules talk only through typed interfaces and the event bus; no reaching into another module's internals; one JSON config per module; each module has a standalone test page; dependencies point one way (no cycles). Example contracts: `SurfaceQuery.sample(x,y) -> {height, material, roughness, grip}`; events `impact`, `fall`, `honk`, `signal-change`.

## 7b. Road type library (seven fictional composites styled on Bangalore)
1. Market street (existing shop street). 2. Canopy avenue (trees meeting overhead, dappled light). 3. Broad arterial (6+ lanes, median, service road). 4. Metro-viaduct main road (pillars in median are solid, deck overhead). 5. Underpass road (railway bridge and short tunnel, train above, big humps and troughs). 6. Muddy broken lane. 7. Narrow residential lane.
Overhead structures are visual layers over a flat height lookup; physics reads the surface and solid pillars only. Watch chase-camera clipping in tunnels and mobile cost of canopy shadows.

## 7c. Transitions
Joins are seamless by blending parameters over a transition zone: width, lane count (taper), surface mix by noise patches (not a straight fade), prop and tree density, slope, light tint. Tunnel and metro get designed portal and pier pieces. A compatibility matrix (21 pairs) decides which pairs need a transitional segment. Each type is built and verified alone first, then combined.

## 7d. Where changes go (no workarounds)
Variants and colours: generator variant spec. Holes, damage, materials: road-surface generator. New road type: new profile and kit script. Joins: transition module. Bounce and bike feel: physics. NPC and pedestrian behaviour and contact: traffic. Camera and controls: player. Concept or gameplay change: update THIS skill, then the contracts. A change touching more than one module amends the contract first. Consumers never special-case a road type or model; put it in the data.
Full plan, milestones M0-M7 and gates: voxkit/docs/IMPLEMENTATION_PLAN.md. Every milestone ends with a demo and needs approval before the next starts.

## 7b. Extension catalogue (added)
- Content lives in gen/ext + models/ext, listed in manifest.ext (additive; v1 and variants must stay byte-identical).
- NPCs: man, woman, child boy/girl (same limb parts), saree vendor, five stalls (veg cart, flower, samosa, chai, pani-puri) with vendor_stand/customer_front anchors.
- Animals: dog and cow with four leg parts + head + tail (diagonal-pair gait); resting cow = jaw chew + tail, static obstacle.
- Vehicles: jeep, water tanker, truck, bus, tractor+trolley (articulated), bicycle, scooter, cruiser; movement values only in data/mobility_profiles.json.
- Road types now 9 (adds highway, flyover) from one band-profile generator with one composed height field; edges: footpaths, drains, nala, walls, hedge, fence, lake, rock; trees and street props listed in docs/CONTRACTS.md.
- Buildings: building(spec) with type, style old|new, width, depth, floors, floorH, seed; limits validated; random environment = seeded spec sampling from config.

## 7c. Flyovers and underpasses (graded, curved)
- Spans have a plan curve (config radius, curves supported) and a vertical profile: eased ramp up (or down), plateau/dip, eased ramp back, zero slope at both ends so they join level road with no kink.
- Ramp length comes from maxGrade (default 14%), never hand-tuned; loop ramps are one eased climb on a circular arc.
- Underpass: retaining walls rise as the road drops, rail bridge over the dip. Flyover: embankment then slab on piers with parapets.
- Game reads continuous height z(s) from the same function; voxel steps are only the look.

## 8. Next step and open items
- Next: M0 contracts document (folder layout, interfaces, event list, config and road-profile and variant schemas, dependency rules) for user approval BEFORE any game code or new generators.
- Open: traffic-light and police behaviour, mobile performance budget, rider/bike polish, road snapping versus free curves, stage generators.

## 9. Communication
- The user is on mobile: lead with the answer, keep replies short, send files with previews.
- When pushing to a GitHub project's main branch, always give the GitHub Pages link plus commit and repo links.