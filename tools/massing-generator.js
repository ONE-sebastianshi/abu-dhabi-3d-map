// Estimated-massing generator. Paste into the browser console on the running map page
// (after the map has loaded), adjust SITES, then run. It prints rows for data/massing.geojson.
//
// How it works: for each masterplan, it scatters candidate plots inside a bounding box and keeps
// only those that are on land, clear of existing OSM buildings and major roads, and clear of other
// plots. Counts, floors and years come from the announced programme (see README "Estimated massing").
(async () => {
  const map = window.__map;
  const ML = 111320, MO = 111320 * Math.cos((24.5 * Math.PI) / 180);
  const SITES = {
    // key: { center, box: [minLon, minLat, maxLon, maxLat], prog: [[type, count, minFloors, maxFloors, widthM, depthM, fromYear, toYear]] }
    markaz: { center: [54.4115, 24.506], box: [54.399, 24.4975, 54.426, 24.5155], prog: [['residential', 40, 25, 45, 38, 32, 2030, 2036], ['office', 8, 30, 50, 45, 40, 2030, 2034], ['hotel', 7, 20, 40, 40, 30, 2030, 2035], ['mixed', 3, 3, 5, 90, 60, 2030, 2034]] },
    maryah: { center: [54.39, 24.5075], box: [54.382, 24.503, 54.398, 24.512], prog: [['office', 6, 35, 55, 55, 50, 2030, 2033], ['residential', 6, 30, 45, 38, 32, 2030, 2033], ['hotel', 3, 25, 35, 40, 32, 2030, 2033], ['mixed', 2, 3, 4, 100, 60, 2030, 2032]] },
    marsa: { center: [54.425, 24.525], box: [54.403, 24.517, 54.447, 24.529], prog: [['residential', 70, 6, 12, 55, 30, 2028, 2035], ['villa', 140, 2, 3, 16, 22, 2028, 2034], ['hotel', 2, 10, 15, 60, 40, 2030, 2033], ['mixed', 3, 2, 3, 90, 40, 2029, 2033]] },
  };
  const water = [], bld = [], road = [];
  for (const s of Object.values(SITES)) {
    map.jumpTo({ center: s.center, zoom: 14.5 });
    await new Promise((r) => map.once('idle', r));
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'water' })) water.push(f.geometry);
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) bld.push(f.geometry);
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation' })) if (f.geometry.type.includes('Line')) road.push(f);
  }
  const polys = (gs) => gs.flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []));
  const inRing = (x, y, r) => { let i = false; for (let j = 0, k = r.length - 1; j < r.length; k = j++) { const [xi, yi] = r[j], [xk, yk] = r[k]; if ((yi > y) !== (yk > y) && x < ((xk - xi) * (y - yi)) / (yk - yi) + xi) i = !i; } return i; };
  const inPoly = (x, y, P) => inRing(x, y, P[0]) && !P.slice(1).some((h) => inRing(x, y, h));
  const segD = (x, y, [ax, ay], [bx, by]) => { const X = (x - ax) * MO, Y = (y - ay) * ML, dx = (bx - ax) * MO, dy = (by - ay) * ML, l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, (X * dx + Y * dy) / l)) : 0; return Math.hypot(X - t * dx, Y - t * dy); };
  const W = polys(water), B = polys(bld);
  const R = road.flatMap((f) => { const w = /motorway|trunk|primary/.test(f.properties.class) ? 22 : /secondary|tertiary/.test(f.properties.class) ? 14 : 8; const ls = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates; return ls.flatMap((l) => l.slice(1).map((p, i) => [l[i], p, w])); });
  const free = (x, y, r) => {
    const dx = r / MO, dy = r / ML;
    if (W.some((P) => [[0, 0], [dx, 0], [-dx, 0], [0, dy], [0, -dy]].some(([a, b]) => inPoly(x + a, y + b, P)))) return false;
    if (B.some((P) => inPoly(x, y, P) || P[0].slice(1).some((p, i) => segD(x, y, P[0][i], p) < r * 0.8))) return false;
    return !R.some(([a, b, w]) => segD(x, y, a, b) < w + r * 0.6);
  };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const taken = [], rows = [];
  for (const [key, S] of Object.entries(SITES)) {
    const [x0, y0, x1, y1] = S.box;
    for (const [t, n, f0, f1, w, d, yA, yB] of S.prog) {
      const r = Math.max(w, d) / 2;
      for (let got = 0, tries = 0; got < n && tries < 6000; tries++) {
        const x = x0 + (x1 - x0) * rnd(), y = y0 + (y1 - y0) * rnd();
        if (taken.every(([a, b, rr]) => Math.hypot((a - x) * MO, (b - y) * ML) > r + rr + (t === 'villa' ? 4 : 14)) && free(x, y, r)) {
          taken.push([x, y, r]); got++;
          rows.push([key, t, Math.round(f0 + (f1 - f0) * rnd()), Math.round(yA + (yB - yA) * rnd()), +x.toFixed(5), +y.toFixed(5)]);
        }
      }
    }
  }
  console.log(JSON.stringify(rows));
})();
