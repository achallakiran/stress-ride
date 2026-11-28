'use strict';
// Dependency-free loader for game code (browser or Node). Works with Three.js InstancedMesh, Babylon thin instances, etc.
//   const m = voxLoad(JSON.parse(text));
//   m.parts[0] is the body; each part: { name, offset:[x,y,z], pivot:[x,y,z]|null, axis, size:[w,d,h], voxels: Int32Array [x,y,z,rgb, x,y,z,rgb ...] }
//   World position of a voxel = (part.offset + voxel) * m.voxelCm / 100 metres.
function voxLoad(j) {
  if (j.format !== 'voxkit/1') throw new Error('unsupported format ' + j.format);
  const pal = j.palette.map(c => parseInt(c.slice(1), 16));
  const parts = j.parts.map(p => {
    const [w, d] = p.size, out = [];
    let i = 0;
    for (let k = 0; k < p.rle.length; k += 2) {
      const n = p.rle[k], idx = p.rle[k + 1];
      if (idx) for (let t = 0; t < n; t++) { const c = i + t; out.push(c % w, ((c / w) | 0) % d, (c / (w * d)) | 0, pal[idx - 1]); }
      i += n;
    }
    return { name: p.name, offset: p.offset, pivot: p.pivot, axis: p.axis, size: p.size, voxels: Int32Array.from(out) };
  });
  return { name: j.name, size: j.size, voxelCm: j.voxelCm, meta: j.meta, anchors: j.anchors, parts };
}
if (typeof module !== 'undefined') module.exports = { voxLoad };
