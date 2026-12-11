# 阿布扎比未来三岛 3D 地图

Photorealistic 3D map of **Al Reem**, **Al Maryah** and **Saadiyat** islands in Abu Dhabi, showing how they will look as announced real estate projects complete. Drag the year slider (or press ▶) to watch the skyline grow; the sun slider changes the light and shadows.

- Existing city: **Google Photorealistic 3D Tiles** in [CesiumJS](https://cesium.com/platform/cesiumjs/) 1.147 (needs a key, see below). Without a key the page falls back to an OpenStreetMap basemap.
- Future buildings: generated in the browser by [`models.js`](models.js) from the data: towers with podiums, balcony slabs, glass, fins and crowns; villas with stepped terraces, pergolas, pools and gardens; trees. Key landmarks have bespoke models (`"model"` field): L'IMAD Towers, the Interlock podium, AlMarkaz D12/D13, Equinox AlMarkaz, schools, One Maryah Place, Guggenheim Abu Dhabi, Zayed National Museum, Dar Al Funoon, AlMarkaz station.
- Project data: [`data/projects.geojson`](data/projects.geojson), one feature per project, each with sources; [`data/massing.geojson`](data/massing.geojson) for estimated blocks.
- [`lite.html`](lite.html): the earlier MapLibre version, for low-end devices.

No build step. It's a static site.

## Basemap key

Put **one** of these in [`config.js`](config.js), or paste it into the box on the page (kept only in that browser):

| Option | Use | Notes |
|---|---|---|
| `googleMapsApiKey` | Public website | Google Cloud project with billing and **Map Tiles API** enabled. Restrict the key to your domain (HTTP referrer). Usage is billed per root-tile request beyond the free allowance. |
| `cesiumIonToken` | Personal / non-commercial | Free Cesium ion account; includes the same Google tiles with a monthly cap. |

With photorealistic tiles on, projects whose status is `completed` are not drawn, because they already exist in Google's mesh.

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
| `type` | `residential`, `office`, `mixed`, `cultural`, `hotel`, `villa`, `transport`, `masterplan` |
| `model` | optional bespoke model name from `models.js` (e.g. `limad`, `guggenheim`); otherwise the type decides the look |
| `status` | `completed`, `under_construction`, `announced`, `planned` |
| `completionYear` | integer; drives the time slider |
| `heightM` | optional; if missing, `floors × 3.8 m`, else 30 m |
| `heightEstimated`, `positionApprox` | `true` shows an "估" (estimate) tag in the detail card |

Coordinates are `[longitude, latitude]`. Then check the file:

```bash
node scripts/validate.mjs
```

CI runs the same check on every pull request.

## Estimated massing

Big masterplans announce totals (homes, office m², hotels) but not individual buildings. To show their future skyline, `data/massing.geojson` holds **1157 estimated blocks** placed on free land inside each plan and sized from the announced programme. They are drawn like other buildings, tagged "推算，非官方设计" in the detail card, and link to their parent masterplan (`parent`).

| Masterplan | Announced programme (source) | Modelled as (estimate) |
|---|---|---|
| AlMarkaz ADGM (Modon, Reem Island east) | 1.3m m²; 14,000+ homes, 50,000+ residents; L'IMAD twin towers 120,000 m² offices; 7 hotels incl. Equinox; 3 retail, 5 schools, 3 healthcare; 1.5 km green corridor; 70-berth marina; rail station | Laid out building by building on Modon's district plan (see below): L'IMAD 72/68 floors, Equinox, Interlock, station, D12/D13; ~330 mid- and high-rise blocks, 600 villas/townhouses, 6 hotels, 5 schools; 2030–2036 |
| Al Maryah Island expansion (Aldar + Mubadala) | 770,000 m² GFA; 460,000 m² offices; 1,100+ homes; 3 hotels; start 2027 | 6 office towers 35–55 floors; 6 residential towers; 3 hotels; 2 podiums; 2030–2033 |
| Marsa Al Saadiyat (Aldar) | 6.4m m²; 58,000+ residents; 350-berth marina; Dar Al Funoon; rail station | 70 mid-rise blocks 6–12 floors; 140 villas; 2 hotels; 3 retail blocks; 2028–2035 |

### AlMarkaz detailed site

AlMarkaz is modelled in more detail than the other plans, from Modon's public 3D masterplan (world.modon.com/abu-dhabi/AlMarkaz):

- **Position**: Modon's top-view render was overlaid on satellite imagery; it fits Reem Island's undeveloped east land with the render rotated ~180° (north at the bottom), mangroves to the south and the channel to the north. Accuracy is roughly ±50–100 m.
- **Districts**: the zone boxes from Modon's `masterplan.json` (financial, seed block, village, canal plaza, beach, northern, southern) set building type, height and phase. The west part of the southern district overlaps existing Reem neighbourhoods, so no new blocks are drawn there.
- **Ground**: `data/sites/almarkaz.json` holds the site works traced from the render's land/water mask: land, sea, the 1.5 km green spine, the climate-controlled walkway, canal-plaza water channels, the marina (pontoons and yachts), beach and mangroves. Each item is `[shape, x, y, z, sx, sy, sz, colour, gloss, tag]` in metres around `origin`.
- **Buildings**: one building per ~80 m block on the masterplan's land, with hotels, schools and a clinic at Modon's amenity pins. The total comes to about 20,000 homes by our rough unit count, versus the official 14,000+; treat heights as indicative.
- Generator: `python3 tools/almarkaz_site.py .` (needs `tools/almarkaz_mask.txt`, the land/water mask exported from the render).

Regenerate or add a masterplan with `tools/massing-generator.js` (runs in the browser console on the map, because it needs the basemap's water, buildings and roads to avoid placing blocks in the sea). When an official plot plan or building list is published, replace the estimated blocks with real entries in `projects.geojson`.

## Data accuracy

The first dataset (Dec 2026) comes from developer listings and press releases linked in each feature. **Positions are approximate** (placed by hand near the right neighbourhood, not surveyed plots) and most heights are estimates. Masterplan outlines for the Al Maryah expansion and Marsa Al Saadiyat are illustrative. Correct them as official plot data becomes available.

## Publish

The repo is public and served by GitHub Pages straight from a branch (Settings → Pages → Deploy from a branch). `.nojekyll` makes Pages serve files as-is. Alternatively `.github/workflows/ci.yml` can deploy on each push to `main` if Pages source is set to "GitHub Actions".
