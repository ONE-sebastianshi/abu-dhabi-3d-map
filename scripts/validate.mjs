// Validates data/projects.geojson and data/massing.geojson. Run: node scripts/validate.mjs
import { readFileSync } from 'node:fs';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const fc = load('projects.geojson');
const massing = load('massing.geojson');
const ISLANDS = ['al-reem', 'al-maryah', 'saadiyat'];
const TYPES = ['residential', 'office', 'mixed', 'cultural', 'hotel', 'villa', 'transport', 'masterplan'];
const STATUS = ['completed', 'under_construction', 'announced', 'planned'];
// Rough bounding box around the three islands.
const BOX = { minLon: 54.37, maxLon: 54.50, minLat: 24.47, maxLat: 24.60 };

const errors = [];
const ids = new Set();
if (fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) errors.push('Root must be a FeatureCollection');

for (const [i, f] of (fc.features || []).entries()) {
  const p = f.properties || {};
  const at = `feature #${i} (${p.id || 'no id'})`;
  const need = (cond, msg) => { if (!cond) errors.push(`${at}: ${msg}`); };
  need(typeof p.id === 'string' && /^[a-z0-9-]+$/.test(p.id), 'id must be kebab-case');
  need(!ids.has(p.id), 'duplicate id'); ids.add(p.id);
  need(typeof p.name === 'string' && p.name.length > 0, 'name required');
  need(ISLANDS.includes(p.island), `island must be one of ${ISLANDS.join(', ')}`);
  need(TYPES.includes(p.type), `type must be one of ${TYPES.join(', ')}`);
  need(STATUS.includes(p.status), `status must be one of ${STATUS.join(', ')}`);
  need(Number.isInteger(p.completionYear) && p.completionYear >= 2000 && p.completionYear <= 2060, 'completionYear must be a year');
  need(Array.isArray(p.sources) && p.sources.length > 0 && p.sources.every((s) => /^https:\/\//.test(s.url) && s.title), 'at least one source with title and https url');
  if (p.heightM != null) need(typeof p.heightM === 'number' && p.heightM > 0 && p.heightM < 1000, 'heightM must be 0–1000');

  const g = f.geometry || {};
  const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates?.[0] || [] : [];
  need(pts.length > 0, 'geometry must be Point or Polygon');
  if (g.type === 'Point') need(p.footprint && p.footprint.widthM > 0 && p.footprint.depthM > 0, 'Point needs footprint.widthM/depthM');
  if (g.type === 'Polygon') {
    const r = g.coordinates[0];
    need(r.length >= 4 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1], 'polygon ring must be closed');
  }
  for (const [lon, lat] of pts) {
    need(lon >= BOX.minLon && lon <= BOX.maxLon && lat >= BOX.minLat && lat <= BOX.maxLat, `coordinate ${lon},${lat} outside the islands area (lon,lat order?)`);
  }
}

// Estimated massing: lighter rules, but every block must point at a masterplan in projects.geojson.
const plans = new Set(fc.features.filter((f) => f.properties.type === 'masterplan').map((f) => f.properties.id));
for (const [i, f] of (massing.features || []).entries()) {
  const p = f.properties || {};
  const at = `massing #${i} (${p.id || 'no id'})`;
  const need = (cond, msg) => { if (!cond) errors.push(`${at}: ${msg}`); };
  need(typeof p.id === 'string' && !ids.has(p.id), 'unique id required'); ids.add(p.id);
  need(plans.has(p.parent), 'parent must be a masterplan id in projects.geojson');
  need(ISLANDS.includes(p.island), 'bad island');
  need(TYPES.includes(p.type) && p.type !== 'masterplan', 'bad type');
  need(Number.isInteger(p.completionYear), 'completionYear required');
  need(typeof p.heightM === 'number' && p.heightM > 0, 'heightM required');
  const [lon, lat] = f.geometry?.coordinates || [];
  need(f.geometry?.type === 'Point' && lon >= BOX.minLon && lon <= BOX.maxLon && lat >= BOX.minLat && lat <= BOX.maxLat, 'Point inside islands area required');
  need(p.footprint?.widthM > 0 && p.footprint?.depthM > 0, 'footprint required');
}

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} problem(s) found.`);
  process.exit(1);
}
console.log(`OK: ${fc.features.length} projects and ${massing.features.length} massing blocks valid.`);
