# voxkit file formats

Units and axes: 1 voxel = `voxelCm` (8 cm). x = length (vehicles/people face +x), y = width, z = up.
Voxel linear index = `(z*d + y)*w + x`.

## Model: `models/<name>.voxel.json`  (`format: "voxkit/1"`)

| field | meaning |
|---|---|
| `name`, `size [w,d,h]`, `voxelCm` | identity and grid size |
| `meta` | `kind` (vehicle/npc/environment), `role`, `tags`, `generator` (source + version). Street base also has `hazards` |
| `anchors` | named points in model coordinates: seats, axles, headlights, `front`, tyre contact points |
| `palette` | up to 255 `#rrggbb` colours (canonical: sorted, unique). Index `i>0` means `palette[i-1]`, `0` = empty |
| `parts[]` | `body` first, then animatable parts (wheels, arms, legs): `name, offset[x,y,z], pivot[x,y,z], axis, size, rle` |
| `rle` | flat list `[count, paletteIndex, count, paletteIndex, ...]` over the part's grid |

Parts sit at `offset` inside the model; `pivot` is in absolute model coordinates, `axis` the rotation axis. The
game rotates wheel parts around `pivot` (axis y) for spin and limb parts for walk cycles; the rest-pose union of all
parts is the finished model. Colours with more than 255 distinct values are median-cut quantised when saved.

## Scene: `scenes/<name>.scene.json`  (`format: "voxkit-scene/1"`)

`instances[]`: `{ id, model, pos:[x,y,z], rot }` where `pos` is the minimum corner of the rotated model in scene
voxels and `rot` is degrees about z (0/90/180/270). Later instances overwrite earlier ones.

## Manifest: `manifest.json`

One entry per model (file, `.vox`, sha256, size, voxel count, part and anchor names, tags, generator) and per scene.
Re-running `node gen/index.js` must reproduce the same sha256 values; `node tools/verify.js` checks this.

## `.vox` export

Merged single-model MagicaVoxel files (version 150, <=255 colours) for opening in a voxel editor. Parts are
flattened in the `.vox`; the JSON keeps the parts.

## Using models in a game

`src/voxload.js` decodes a model into per-part voxel arrays. Build one mesh per part (greedy-meshed chunk or
instanced cubes) and keep the parts as child objects so wheels and limbs can rotate about `pivot`.

## Variants (M1)

A variant is a normal model file plus `meta.variant`, the canonical spec that produced it (only non-default values):
`{ "seed": 12, "colors": { "<role>": "#rrggbb" }, "opts": { "<option>": value } }`.
- Roles and options are declared per generator (`DEFAULTS` exported from `gen/vehicles.js`, `gen/people.js`, `gen/environment.js`). Unknown roles, bad values and out-of-range numbers throw.
- An empty spec, or no argument, reproduces the v1 bytes exactly (checked against `baseline/v1.sha256.json`).
- Specs are chosen by `gen/variants/randomise.js` from `gen/variants/palettes.js` and stored in `gen/variants/catalogue.json`. Generators read only the stored specs.
- Outputs: `models/variants/<base>__vNN.voxel.json` and `.vox`; `manifest.json` gains a `variants` array (base, id, spec, sha256, size, parts, anchors); `scenes/variant_sheet.scene.json` lays them all out.
- Variants keep the base model's part names and anchor names so physics, animation and traffic code never need to know which variant they hold.
