// Build stamp: shown in the ride HUD and appended to every data request, so a phone never mixes a new page with stale cached data.
export const BUILD = '2026-11-28 r4.1';
export const fresh = url => url + '?v=' + encodeURIComponent(BUILD);
// Raw gzipped bytes (height and surface maps). Gameplay data is never decoded through a canvas: browsers may add anti-fingerprinting noise to canvas read-back.
export const loadBytes = url => fetch(fresh(url)).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(b => new Uint8Array(b));
