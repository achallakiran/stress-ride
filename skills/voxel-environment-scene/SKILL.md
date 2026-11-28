---
name: "voxel-environment-scene"
description: "Build voxel street environments (kerb, drain, footpath, shopfronts, trees) as reusable kits plus a scene file with placed instances and road hazard data."
---

# Voxel environment kits and scenes

Use with the `voxel-sculpt-save` skill (same conventions: 8 cm voxels, x/y/z axes, deterministic `hs()` noise, JSON+RLE models, manifest, verification). This skill covers streets and frontage.

## Closed-corridor rule
Every street is a corridor so vehicles cannot drive off the sides. Edge stack from the road outward: carriageway, kerb (bump), drain with slabs (trap), footpath (pedestrians, ramps only), frontage (shop, wall, building, tree = solid). Openings exist only at designed gaps: slab gaps, shop forecourts, lane mouths, small bike pockets that NPCs also fill.

## Street base cross-section (voxels, y across the street, z up)
- Soil z0-1. Footpath y12-26, top z5: tiles on an 8-voxel grid with darker grout, light random stain tiles. Back wall of shops at y0-11.
- Drain y27-31: dark water at z2, slabs at z3-4 with gaps (open drain 20+ voxels long, a small broken slab) and joints every 24.
- Kerb y32-33, z2-4 (top z5). Road y34+: asphalt at z2 only (top z3), low-frequency tone noise plus fine noise, dirt blend near the kerb, patches, worn dashed centre line, cracks as random walks.
- Potholes: clear the asphalt cell and recolour the soil cell below darker; crumble the rim with hash noise. Record every hazard in `meta.hazards` (type, position, radius, depth in voxels) because the vehicle-feel system reads them: pothole, open_drain, broken_slab, kerb.
- Road classes are properties of the map, not the model: 1 shared lane, 2 lanes, 4 lanes, plus a density tier (very high / medium / low).

## Shopfront recipe (width 42-44, depth 24 including awning, height 76; build in scene z through `view(0,0,-2)` and place at z=2)
- Wall shell y0-11 with a darker plinth, rain-streak columns (hash) down from the top, lighter pilasters at both ends.
- Opening 24 wide, z5-36: dark interior, wood floor, three shelf rows with random coloured goods, counter, a warm emissive lamp, a half-rolled grey shutter with ridges.
- Striped awning: 4-voxel stripes alternating cream and the shop accent, sloping down 0.6 voxel per y step over 12 voxels, scalloped valance 3-4 deep.
- Signboard (accent colour) with pseudo-lettering from hash bits; two upper windows: recessed, light-to-dark glass gradient, mullion, sill, lintel, louvre shutters in two greens; cornice, parapet and lighter cap.
- Make 3 colour variants (terracotta, teal, mustard) with different seeds.

## Tree recipe
Trunk 3x3 (4x4 at the base) with two angled branch lines, an ellipsoid canopy about 22x18x22 with leaf holes (hash above 0.86 skipped), dark-to-light green by height with noise and rare bright specks, and a stone ring at the base. Local origin = trunk centre at footpath level.

## Scene file
`scenes/<name>.scene.json`: `{format:'voxkit-scene/1', name, size:[w,d,h], voxelCm, instances:[{id, model, pos:[x,y,z], rot}]}`. `pos` is the minimum corner of the rotated model; `rot` is 0/90/180/270 degrees about z; later instances overwrite earlier ones. Compose by stamping each model's flattened voxels (rot 180: x'=w-1-x, y'=d-1-y). Export a merged `.vox` of the whole scene and add it to the manifest with its sha256.

## Road types, spans and edges (reference: github.com/achallakiran/stress-ride, gen/ext)
- Roads are band profiles (gen/ext/roads.js): market street, canopy avenue, broad arterial, metro viaduct road, underpass road, muddy lane, residential lane, highway, flyover. One composed height field per slice; roughness is band-limited and tapers to zero at band edges so joins stay flush. Never join a muddy lane directly to an arterial or highway.
- Flyovers and underpasses (gen/ext/ramps.js): plan curve (config radius) x eased vertical profile (smoothstep ramp, plateau, ramp), ramp length derived from maxGrade (default 14%), zero slope at both ends.
- Edge kits: footpath paver/broken/dirt, drain covered/open, nala, compound wall old/new, hedge, grille fence, lake edge, rock and scrub. Trees: rain tree, coconut palm, gulmohar. Props: street light, signboard, traffic light, police booth, bus stop, bench, dustbin, garbage pile, barricade.

## Variation and density
Give dense roads more clutter (hoardings, wires, laundry, tea stalls, a cow) and low-density roads more empty frontage; vary shop colours and signs so no two adjacent facades match.

## Verification
Regenerate twice (bytes identical), re-compose the scene and check the voxel count against the manifest, render the scene and every kit piece isometrically, and look at them: no floating pieces, awnings attached, drain gaps visible, tree base on the footpath, vehicles on the asphalt.