# 阿布扎比未来三岛 3D 地图

Interactive 3D map of **Al Reem**, **Al Maryah** and **Saadiyat** islands in Abu Dhabi, showing how they will look as announced real estate projects complete. Drag the year slider (or press ▶) to watch projects appear.

- Basemap and existing 3D buildings: [OpenFreeMap](https://openfreemap.org) (OpenStreetMap data, free, no API key)
- Rendering: [MapLibre GL JS](https://maplibre.org) 4.7.1 via CDN
- Project data: [`data/projects.geojson`](data/projects.geojson), one feature per project, each with sources

No build step. It's a static site: `index.html`, `style.css`, `app.js`, `data/`.

## Run locally

```bash
npx serve .          # or: python3 -m http.server 8000
```

Open the printed URL. Opening `index.html` by double-click will not work, because the browser blocks loading the data file from `file://`.

## Add or update a project

Edit `data/projects.geojson` and add a feature. A single tower is a **Point** plus a footprint in metres; a district or masterplan is a **Polygon**.

```json
{
  "type": "Feature",
  "geometry": { "type": "Point", "coordinates": [54.4100, 24.5000] },
  "properties": {
    "id": "my-new-tower",
    "name": "My New Tower",
    "island": "al-reem",
    "developer": "Developer name",
    "type": "residential",
    "status": "announced",
    "completionYear": 2029,
    "completionLabel": "Q4 2029",
    "floors": 40,
    "heightM": 160,
    "heightEstimated": true,
    "positionApprox": true,
    "footprint": { "widthM": 35, "depthM": 35, "rotationDeg": 0 },
    "sources": [{ "title": "Press release", "url": "https://..." }],
    "notes": "Optional free text"
  }
}
```

| Field | Values |
|---|---|
| `island` | `al-reem`, `al-maryah`, `saadiyat` |
| `type` | `residential`, `office`, `mixed`, `cultural`, `hotel`, `masterplan` |
| `status` | `completed`, `under_construction`, `announced`, `planned` |
| `completionYear` | integer; drives the time slider |
| `heightM` | optional; if missing, `floors × 3.8 m`, else 30 m |
| `heightEstimated`, `positionApprox` | `true` shows an "估" (estimate) tag in the detail card |

Coordinates are `[longitude, latitude]`. Then check the file:

```bash
node scripts/validate.mjs
```

CI runs the same check on every pull request.

## Data accuracy

The first dataset (Dec 2026) comes from developer listings and press releases linked in each feature. **Positions are approximate** (placed by hand near the right neighbourhood, not surveyed plots) and most heights are estimates. Masterplan outlines for the Al Maryah expansion and Marsa Al Saadiyat are illustrative. Correct them as official plot data becomes available.

## Publish

`.github/workflows/ci.yml` deploys to GitHub Pages on each push to `main` once Pages is enabled (Settings → Pages → Source: GitHub Actions). GitHub Pages on a private repo needs a paid plan; alternatively deploy the folder to Cloudflare Pages or Netlify as a static site with no build command.
