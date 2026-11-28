// Build stamp: shown in the ride HUD and appended to every data request, so a phone never mixes a new page with stale cached data.
export const BUILD = '2026-11-28 r4';
export const fresh = url => url + '?v=' + encodeURIComponent(BUILD);
