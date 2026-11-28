# Contracts (M0): modules, schemas, rules

Status: DRAFT for gate G0. Documentation only. No game code and no new generators exist until Ravi approves this.
Frozen baseline: voxkit v1 (14 models, reference scene, manifest hashes). `node tools/verify.js` must keep passing unchanged for v1.

## 1. Folder layout (target)

```
voxkit/                    existing, frozen as v1; only additive changes
  gen/                     model generators (get the variant layer in M1)
  gen/roads/               NEW: road profiles + kits, one script per road type
  gen/surface/             NEW: road-surface generator (heights, materials, hole families)
  src/                     voxkit.js, voxload.js (loader), variant.js (M1)
game/
  core/ assets/ world/ environment/ physics/ traffic/ player/ render/ feedback/
  stages/                  map configs only (JSON), no code
  tests/<module>.html      one standalone test page per module
docs/                      FORMAT.md, CONTRACTS.md, IMPLEMENTATION_PLAN.md
```
Dependency rule: arrows point one way only (stages -> world -> assets; physics -> SurfaceQuery; traffic -> world + physics; render and feedback read events and state). No cycles. A module never imports another module's internals, only its published interface below.

## 2. Interfaces

```
SurfaceQuery.sample(x, y) -> { height, material, roughness, grip, slope, hazard? }
  height: filtered over the wheel contact patch, never a raw voxel (see section 6)
RoadGraph.nearest(x, y) -> { roadId, segmentId, typeId, s, lateral }
RoadGraph.freeWidth(x, y, dir) -> { left, right }        // shared by player and NPCs
Traffic.spawnAround(player, tier) / Traffic.step(dt)
Physics.step(vehicle, input, SurfaceQuery, dt)
Assets.load(name, variantSpec?) -> Model                 // model JSON + variant spec only
Stage.load(configJson) -> World                          // the ONLY way a map enters the game
```
Events (the only cross-module signalling): `impact{vehicle,tier,pos}`, `fall{vehicle}`, `honk{vehicle}`, `signal-change{id,state}`, `segment-enter{roadId,typeId}`, `pedestrian-cross{id}`, `contact{a,b,tier}`.

## 3. Map is config (stage file)

Maps are JSON only. World code reads it; nothing about a map lives in code.
```json
{ "format": "stage/1", "name": "demo_ring", "seed": 20261128,
  "segments": [
    { "id": "s1", "type": "market_street", "length": 220,
      "curve": { "kind": "arc", "radius": 140, "angle": 25 }, "density": "very_high", "variant": { "palette": "warm" } },
    { "id": "s2", "type": "canopy_avenue", "length": 300, "curve": { "kind": "straight" }, "density": "medium" },
    { "id": "s3", "type": "broad_arterial", "length": 400, "curve": { "kind": "spline", "points": [[0,0],[120,30],[260,10]] }, "density": "low" } ],
  "transitions": { "auto": true, "overrides": [ { "from": "s2", "to": "s3", "length": 60 } ] },
  "validate": "strict" }
```
Validation runs when the stage loads: schema check, compatibility check (section 5), curve limits (section 4). An invalid stage fails with a message. No runtime patching to make it work.

## 4. Curves

- Every road type supports curved centerlines (arc, spline). Centerline is the source; the voxel road is rasterised from distance to the centerline, so lane, kerb, drain and footpath bands stay constant width around bends.
- Per-type minimum radius: lane and mud tight, market medium, arterial and canopy gentle. Structures (tunnel, metro viaduct) allowed only on straight or large-radius sections; the validator enforces it.
- Edge dressing hides stair-stepping on diagonals (kerb stones, drain slabs, mud edge noise). Voxel is 8 cm, so steps are small against road width.

## 5. Road types, profile schema, joins

Road profile (data, one file per type, e.g. `gen/roads/canopy_avenue.profile.json`):
```json
{ "id": "canopy_avenue", "scale": 3, "quality": 4, "speed": "mid", "character": "green",
  "bands": [ {"k":"frontage","w":[10,16]}, {"k":"footpath","w":[8,12]}, {"k":"drain","w":5}, {"k":"kerb","w":2}, {"k":"lane","n":2,"w":14}, {"k":"median","w":[0,6]}, {"k":"lane","n":2,"w":14} ],
  "surface": { "base": "asphalt", "patch": 0.05, "crack": 0.1, "roughBand": "low" },
  "elevation": { "amp": [0,2], "wavelength": [200,400] },
  "overhead": "tree_canopy", "kits": ["avenue_tree_a","avenue_tree_b","streetlight"],
  "minRadius": 120 }
```
Seven types: market_street (existing, profile #1 with byte-identical output), canopy_avenue, broad_arterial, metro_viaduct_road, underpass_road, muddy_broken_lane, narrow_residential_lane.

Axes (draft values): scale (lane count and width) MD1 RL1 MK2 UP3 CA3 MV4 AR5; quality MD1 UP2 MK3 RL3 CA4 MV4 AR5.
Join rule: Natural (N) if scale and quality each differ by at most 1; Transition (T) if each differs by at most 2 (a designed taper segment is generated); Forbidden (X) otherwise. Structure types (MV, UP) always need their portal or pier-start pieces.

Draft matrix (to lock at G0). MK market, CA canopy, AR arterial, MV metro road, UP underpass, MD muddy, RL residential:

| | MK | CA | AR | MV | UP | MD | RL |
|---|---|---|---|---|---|---|---|
| MK | - | N | X | T | N+portal | T | N |
| CA | | - | T | N | T | X | T |
| AR | | | - | N | X | X | X |
| MV | | | | - | T | X | X |
| UP | | | | | - | T | T |
| MD | | | | | | - | T |

So a muddy lane never meets the arterial directly. A path such as AR -> MV -> MK -> RL -> MD is valid; the validator can suggest the intermediate types when a stage is invalid.

Transitions blend parameters over a transition zone: width, lane count (taper), surface mix by noise patches, prop and tree density, slope, light tint. Hard structures use portal and pier pieces.

## 6. Surface integrity (no jitter)

Rules, checked automatically (these become verifier gates):
1. One height authority per chunk. Road, kerb, drain, footpath, patches, holes and ruts all write into ONE composed height field by priority; no two scripts place overlapping coplanar voxel layers (no z-fighting, no flicker). A patch replaces height; it does not add a layer on top.
2. Seam continuity: neighbouring chunks and segments share boundary heights (C0) and slope change per voxel is bounded across joins and transitions.
3. Roughness is low-frequency, band-limited noise per type. Per-voxel random HEIGHT noise is forbidden; deterministic hash noise is allowed for colour only.
4. Physics never reads raw voxel heights. SurfaceQuery filters height over the wheel contact patch, so a one-voxel edge gives a bump, not a spike.
5. Hazard edges are declared (hole rim, trench edge) so they can be allowed; undeclared steps fail.
6. Visual shading: hole and rut edges use ambient occlusion and soft colour blending to blend into the road.
Starting limits (tune): max undeclared height step 1 voxel between neighbours; max slope change across a join 4 degrees per 4 voxels; filtered wheel height second difference below a set bound at 60 Hz. Metrics: maximum step, second derivative along the centerline, and vertical wheel acceleration spikes in a scripted drive test.

## 7. Variant spec (M1)

```json
{ "seed": 12, "colors": { "body": "#d9a21b", "trim": "#1f3a6b" }, "size": { "length": 0, "width": 0 },
  "load": "none|sacks|crates", "dents": 0.2, "signage": "a" }
```
Builders take `(variantSpec)`; empty spec reproduces v1 bytes. Manifest stores the spec and the generator version.

## 8. Config per module

Each module reads `game/<module>/config.json` with a schema; defaults live in the schema, never in code branches. Tuning numbers (suspension, grip, density tiers, hazard rates) are config, so tuning never needs a code change.

## 9. Change routing

See IMPLEMENTATION_PLAN.md section E. A change touching more than one module amends this document first.

## 10. Gates

G0: approve this document (folder layout, interfaces, events, stage config, join matrix, surface rules). After G0 the next work is M1 (variant system).

## Extension catalogue contract
- Registry: `gen/ext/build.js` REG = [category, name, builder]. Categories: people, stalls, animals, vehicles, buildings, roads, edges, trees, props.
- Building spec: `{type, style, width, depth, floors, floorH, seed}`; limits: house w24-60 d24-56 f1-3; apartment w40-120 d30-64 f3-9; tower w36-80 d36-70 f10-20; techpark w80-200 d50-110 f4-12; heritage w50-110 d34-64 f2-3; shrine w20-40 d20-36 f1; floorH 10-18. Front faces +y, x along street.
- Animal/limb parts: pivot at hip/shoulder, axis y; the game swings opposite pairs. Resting cow: `jaw`, `tail` only.
- Vehicles: parts `wheel_*` axis y; anchors front, driver_seat, wheel_*_axle (+ hitch, seat, contact_front/rear).
- Road slice: x along road, y across; `meta.bands`, `meta.roadYRange`, anchor `lane_centre`. Elevated profiles carry `lane_centre` z = deck height.
- Mobility: `data/mobility_profiles.json`, keyed by `meta.mobilityProfile`; verify.js enforces that every vehicle/animal names an existing profile.

## Span spec (gen/ext/ramps.js)
`{kind: flyover|underpass, rise 12-60, maxGrade 0.06-0.22, plateau, width 30-90, radius 0 (straight) or >= max(1.6*width, 60), loop}`; anchors `start`, `end`, `ground_level`; `meta.grade.peak`.

## Stage config and join matrix (M2, final)
Stage = `data/stages/<name>.json`: `{name, seed, startHeading, autoBridge, main: [{type, length, radius (signed, 0 straight), zone, span?}], branches: [{fromSegment, at, side, segments}], landmarks}`. `node gen/stage/compile.js` writes `<name>.compiled.json` (centreline samples every 4 voxels, per-segment width, transitions, profiles).
Join matrix (symmetric, enforced by gen/stage/joins.js and verify.js): muddy_lane: residential_lane. residential_lane: muddy_lane, market_street. market_street: residential_lane, canopy_avenue, broad_arterial, underpass_road. canopy_avenue: market_street, broad_arterial, underpass_road. broad_arterial: market_street, canopy_avenue, metro_road, underpass_road, highway, flyover. metro_road: broad_arterial. underpass_road: market_street, canopy_avenue, broad_arterial. highway: broad_arterial, flyover. flyover: broad_arterial, highway.
Anything else is a compile error; with `autoBridge: true` the shortest chain of allowed types is inserted (muddy_lane to highway becomes muddy_lane, residential_lane, market_street, broad_arterial, highway).
Transition: 48 voxels at the start of every segment whose type differs from the previous one: width, surface colour and edge kit blend, band set switches at 50%. Segments meet with matching position and heading.
