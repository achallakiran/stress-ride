# stress-ride

Voxel Indian-traffic bike/car game: model, road and environment generators (voxkit), plan and contracts.

```
node gen/index.js        # regenerates models/ (v1, variants, ext), manifest.json
node tools/verify.js     # determinism, v1 byte-identity, round-trips, specs
python3 tools/render_catalogue.py previews
```

Demo (GitHub Pages): /demo/. Plan: docs/IMPLEMENTATION_PLAN.md. Contracts: docs/CONTRACTS.md.

## Variants (M1)
- `node gen/variants/randomise.js` re-rolls the stored catalogue (only on purpose; review the diff).
- `node gen/index.js` builds v1 models, variants, scenes and the manifest.
- `node tools/verify.js` also checks: v1 baseline unchanged, variant determinism and uniqueness, same parts and anchors as the base, spec validation.
- `python3 tools/render_variants.py` writes `previews/variants_*.png`.

## Extension catalogue
`node gen/index.js` also writes `models/ext/` (60 models) and `manifest.ext`. `python3 tools/render_catalogue.py previews` renders labelled sheets. Buildings: `require('./gen/ext/buildings').building({type:'apartment',style:'old',width:80,floors:5,seed:7})`.

Skills snapshot: skills/ holds read-only copies of the three Claude skills (as saved in the account at commit time). Edits are made via Claude skill proposals, then re-snapshotted here.


## Area map (M2 revision)
`area/index.html` is the interactive connected map (Utopia -> Bagmane). Rebuild: `node gen/area/compile.js && node gen/area/library.js && python3 tools/area_raster.py data/areas/utopia_bagmane.compiled.json area/data && node gen/area/roadvox.js && python3 tools/area_objects.py data/areas/utopia_bagmane.compiled.json area/data && cp data/areas/utopia_bagmane.compiled.json area/data/compiled.json`. Serve `area/` over http to view.
