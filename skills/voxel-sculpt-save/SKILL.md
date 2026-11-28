---
name: "voxel-sculpt-save"
description: "Sculpt voxel models (vehicles, NPCs, props) in code and save them as reproducible JSON plus .vox, with parts, anchors, manifest and verification."
---

# Sculpt and save voxel models

Use when the user wants voxel vehicles, characters, props or any model that must be stored in files and rebuilt identically later.

## Conventions (keep them fixed across all models)
- 1 voxel = 8 cm. Axes: x = length (model faces +x), y = width, z = up. Model origin = minimum corner; tyre bottoms and feet at z=0.
- Index = (z*d + y)*w + x. Colours are 0xRRGGBB. Never use Math.random: use a deterministic hash `hs(x,y,z)` in [0,1) so output is byte-identical every run.
- Real sizes in voxels: person 22-24 tall (shoulders 7 wide), motorbike+rider 28x6x26 (wheel radius 4), auto-rickshaw 40x19x28 (wheel radius 5), hatchback 52x22x20, door 24 wide x 31 tall, kerb 2 (16 cm).

## Workflow
1. If a `voxkit/` folder exists (src/voxkit.js, gen/, models/, manifest.json), reuse it. Otherwise recreate the core below.
2. Write one builder per model returning a Model: `body` grid, `part(name,size,offset,pivot,axis)` for anything that moves (wheels axis y; arms and legs pivot at shoulder/hip), `anchor(name,[x,y,z])` for seats, axles, headlights, `front`, tyre contacts, and `meta` {kind, role, tags, generator}.
3. Make it look sculpted, not blocky: jitter large flats (0.04-0.1 brightness), add trim, lights, dust on sills, glass with a light-to-dark gradient, ellipsoids for heads and canopies, 2-3 tones per material. Light colours 0xFFE9A8, 0xFFF0A8, 0xFFF3C4 are emissive (unshaded) in previews. Wheels get hub plus alternating spoke sectors so spin is visible.
4. Save: `models/<name>.voxel.json` (palette up to 255 canonical sorted colours, one rle line per part), `models/<name>.vox` (merged, for editors), and `manifest.json` entries with sha256, size, voxel count, part and anchor names, generator id.
5. Verify before reporting: (a) rebuild twice and compare bytes, (b) decode then re-encode equals the file, (c) read the .vox back and compare voxel counts, (d) render an isometric preview (warm sun on tops, cool ray-marched shadows, ambient occlusion from neighbour counts) and LOOK at it; fix anything flat, floating or mis-rotated.
6. Deliver the zip plus preview images and list the model names, parts and anchors.

## Core code (condensed)
```js
const cl=v=>v<0?0:v>255?255:v|0;
const sc=(c,f)=>(cl((c>>16&255)*f)<<16)|(cl((c>>8&255)*f)<<8)|cl((c&255)*f);
function hs(x,y,z){let h=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(z|0,1274126177))|0;h=Math.imul(h^(h>>>13),1103515245);h^=h>>>16;return (h>>>0)/4294967295}
class Grid{constructor(w,d,h){this.w=w;this.d=d;this.h=h;this.a=new Uint32Array(w*d*h);this.ox=this.oy=this.oz=0}
 view(ox,oy,oz){const v=Object.create(this);v.ox=this.ox+ox;v.oy=this.oy+oy;v.oz=this.oz+oz;return v}
 _i(x,y,z){x=Math.floor(x)+this.ox;y=Math.floor(y)+this.oy;z=Math.floor(z)+this.oz;return(x<0||y<0||z<0||x>=this.w||y>=this.d||z>=this.h)?-1:(z*this.d+y)*this.w+x}
 s(x,y,z,c){const i=this._i(x,y,z);if(i>=0)this.a[i]=(c|0x1000000)>>>0}
 k(x,y,z){const i=this._i(x,y,z);if(i>=0)this.a[i]=0}
 b(x0,y0,z0,x1,y1,z1,c,j){for(let z=z0;z<z1;z++)for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)this.s(x,y,z,j?sc(c,1+(hs(x,y,z)-.5)*j):c)}
 c(x0,y0,z0,x1,y1,z1){for(let z=z0;z<z1;z++)for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)this.k(x,y,z)}
 ell(cx,cy,cz,rx,ry,rz,fn){for(let z=Math.floor(cz-rz);z<=cz+rz;z++)for(let y=Math.floor(cy-ry);y<=cy+ry;y++)for(let x=Math.floor(cx-rx);x<=cx+rx;x++){const d=((x+.5-cx)/rx)**2+((y+.5-cy)/ry)**2+((z+.5-cz)/rz)**2;if(d<=1){const c=fn(x,y,z,d);if(c!=null)this.s(x,y,z,c)}}}
 L(x0,y0,z0,x1,y1,z1,t,c){const n=Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0),Math.abs(z1-z0))*1.5)+1;for(let i=0;i<=n;i++){const k=i/n,a=Math.round(x0+(x1-x0)*k),b=Math.round(y0+(y1-y0)*k),d=Math.round(z0+(z1-z0)*k);this.b(a,b,d,a+t,b+t,d+t,c)}}
 wheel(uc,wc,v0,v1,r,tire,hub){for(let du=-r;du<=r;du++)for(let dw=-r;dw<=r;dw++){const d=Math.hypot(du,dw);if(d>r+.3)continue;const c=d<=r*.38?hub:d<=r*.62?((Math.floor((Math.atan2(dw,du)+Math.PI)/(Math.PI/4))&1)?sc(tire,2.1):sc(tire,1.4)):tire;for(let v=v0;v<v1;v++)this.s(uc+du,v,wc+dw,c)}}}
// RLE per part over the flat grid: [count, paletteIndex, ...]; index 0 = empty, i>0 -> palette[i-1]
function rleEncode(g,map){const o=[];let run=0,cur=-1;for(const v of g.a){const i=v?map.get(v&0xFFFFFF)+1:0;if(i===cur)run++;else{if(run)o.push(run,cur);cur=i;run=1}}o.push(run,cur);return o}
```
Palette: collect unique colours; if more than 255, median-cut to 255 (split the box with the largest channel range x sqrt(count) at the weighted median; deterministic tie-break by colour value); then make the palette canonical: unique colours sorted ascending and indexes remapped, so saving a loaded model gives identical bytes.

JSON layout: header keys one per line (format `voxkit/1`, name, size [w,d,h], voxelCm, axes note, meta, anchors, palette as hex strings), then `parts` with one JSON line each: body first {name, offset [0,0,0], pivot null, axis null, size, rle}, then {name, offset, pivot (absolute model coords), axis, size, rle}.

.vox export (MagicaVoxel version 150): header `VOX ` + 150, `MAIN` chunk whose children are `SIZE` (w,d,h int32), `XYZI` (count then x,y,z,colourIndex bytes, index 1-based into the palette), `RGBA` (256 entries x 4 bytes; entry i is colour index i+1). Merge body + parts at their offsets; max 256 per axis and 255 colours.

## Extension catalogue (reference: github.com/achallakiran/stress-ride, gen/ext)
- Registry gen/ext/build.js lists [category, name, builder]; verifier tools/verify.js checks determinism, round-trip, parts inside model size, wheel/leg parts, mobility profile names.
- Quadruped legs: leg_fl/fr/bl/br, pivot at hip, axis y; resting animals get jaw and tail parts only. Children and adults share arm_l/arm_r/leg_l/leg_r. Wheels: wheel_front_*/wheel_rear_*, axis y; articulated trailers expose a hitch anchor.
- Models over 256 per axis are JSON-only (no .vox). Movement numbers live in data/mobility_profiles.json, never in model code.
- Buildings take {type, style old|new, width, depth, floors, floorH, seed} with validated limits.

## Pitfalls
- A `view()` shares voxels but shifts coordinates; jitter uses local coordinates, so keep builders deterministic.
- Carve wheel arches in the body before adding wheel parts; keep wheels out of the body so they can spin.
- Rotating a model 180 degrees about z flips y as well as x; mirror asymmetric details accordingly.
- Do not claim a model looks right until you have rendered and viewed it.