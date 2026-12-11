{
  const DATA_URL = 'data/projects.geojson?v=6';
  const MASSING_URL = 'data/massing.geojson?v=6';
  const SITE_URLS = ['data/sites/almarkaz.json?v=6'];
  const START_YEAR = 2025;
  const KEY_STORE = 'adm3d-basemap-key';

  const ISLANDS = {
    'al-reem': { label: 'Al Reem 阿尔里姆岛', center: [54.412, 24.503], range: 2600 },
    'al-maryah': { label: 'Al Maryah 玛丽亚岛', center: [54.39, 24.503], range: 1800 },
    'saadiyat': { label: 'Saadiyat 萨迪亚特岛', center: [54.418, 24.528], range: 3200 },
  };
  const TYPES = {
    residential: { label: '住宅', color: '#2f80ed' },
    office: { label: '办公', color: '#f2994a' },
    mixed: { label: '综合体', color: '#9b51e0' },
    cultural: { label: '文化', color: '#eb5757' },
    hotel: { label: '酒店', color: '#27ae60' },
    villa: { label: '别墅', color: '#56ccf2' },
    transport: { label: '交通', color: '#4f4f4f' },
    masterplan: { label: '片区规划', color: '#0b7a75' },
  };
  const STATUS = { completed: '已建成', under_construction: '在建', announced: '已公布', planned: '规划中' };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const state = { year: new Date().getFullYear(), islands: new Set(Object.keys(ISLANDS)), ghost: true, plans: true, q: '', timer: null };
  const store = { get: () => { try { return localStorage.getItem(KEY_STORE) || ''; } catch { return ''; } }, set: (v) => { try { v ? localStorage.setItem(KEY_STORE, v) : localStorage.removeItem(KEY_STORE); } catch { /* private mode */ } } };

  // ---------- Cesium scene ----------
  const cfg = window.MAP_CONFIG || {};
  const userKey = store.get();
  const googleKey = cfg.googleMapsApiKey || (/^AIza/.test(userKey) ? userKey : '');
  const ionToken = cfg.cesiumIonToken || (!googleKey && userKey ? userKey : '');
  const photoreal = Boolean(googleKey || ionToken);
  if (ionToken) Cesium.Ion.defaultAccessToken = ionToken;

  const viewer = new Cesium.Viewer('map', {
    baseLayer: photoreal ? false : new Cesium.ImageryLayer(new Cesium.OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' })),
    baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false,
    animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
    shadows: true, terrainShadows: Cesium.ShadowMode.RECEIVE_ONLY, msaaSamples: 4,
  });
  window.__viewer = viewer;
  const scene = viewer.scene;
  scene.highDynamicRange = true;
  scene.light = new Cesium.SunLight({ intensity: 1.7 });
  scene.globe.enableLighting = true;
  scene.globe.depthTestAgainstTerrain = false; // flat globe without terrain: site plates sit slightly below the ellipsoid
  scene.fog.enabled = true;
  scene.fog.density = 1.2e-4;
  scene.postProcessStages.fxaa.enabled = true;
  scene.skyAtmosphere.atmosphereLightIntensity = 12;
  const sm = viewer.shadowMap;
  sm.softShadows = true; sm.size = 4096; sm.maximumDistance = 5000; sm.darkness = 0.35;
  viewer.clock.shouldAnimate = false;

  function setTimeOfDay(h) {
    // Gulf Standard Time is UTC+4.
    const d = new Date(Date.UTC(2026, 11, 10, 0, 0, 0) + (h - 4) * 3600e3);
    viewer.clock.currentTime = Cesium.JulianDate.fromDate(d);
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    $('todVal').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  setTimeOfDay(16);

  // ---------- Appearance: per-instance colour, alpha channel carries glossiness ----------
  const FS = `
in vec3 v_positionEC;
in vec3 v_normalEC;
in vec4 v_color;
void main() {
  vec3 toEye = normalize(-v_positionEC);
  vec3 n = normalize(v_normalEC);
  float gloss = clamp((1.0 - v_color.a) / 0.6, 0.0, 1.0);
  vec3 base = czm_gammaCorrect(v_color.rgb);
  float fres = pow(1.0 - max(dot(n, toEye), 0.0), 3.0);
  vec3 up = normalize(czm_normal * vec3(0.0, 0.0, 1.0));
  vec3 sky = mix(vec3(0.62, 0.70, 0.78), vec3(0.78, 0.86, 0.95), clamp(dot(reflect(-toEye, n), up) * 0.5 + 0.5, 0.0, 1.0));
  czm_materialInput mi; mi.normalEC = n; mi.positionToEyeEC = -v_positionEC;
  czm_material m = czm_getDefaultMaterial(mi);
  m.diffuse = mix(base * (1.0 - 0.35 * gloss), sky, gloss * (0.12 + 0.5 * fres));
  m.specular = gloss * 0.8;
  m.shininess = mix(8.0, 90.0, gloss);
  m.alpha = 1.0;
  out_FragColor = czm_phong(toEye, m, czm_lightDirectionEC);
}`;
  const solidAppearance = new Cesium.PerInstanceColorAppearance({ closed: true, translucent: false, fragmentShaderSource: FS });
  const ghostAppearance = new Cesium.PerInstanceColorAppearance({ closed: true, translucent: true });
  const VF = Cesium.PerInstanceColorAppearance.VERTEX_FORMAT;
  const UNIT = {
    box: Cesium.BoxGeometry.fromDimensions({ vertexFormat: VF, dimensions: new Cesium.Cartesian3(1, 1, 1) }),
    cyl: new Cesium.CylinderGeometry({ vertexFormat: VF, length: 1, topRadius: 0.5, bottomRadius: 0.5, slices: 10 }),
    cone: new Cesium.CylinderGeometry({ vertexFormat: VF, length: 1, topRadius: 0, bottomRadius: 0.5, slices: 24 }),
    ball: new Cesium.EllipsoidGeometry({ vertexFormat: VF, radii: new Cesium.Cartesian3(0.5, 0.5, 0.5), stackPartitions: 6, slicePartitions: 10 }),
  };

  // ---------- Data ----------
  function rect([lon, lat], { widthM = 30, depthM = 30, rotationDeg = 0 } = {}) {
    const mLat = 111320, mLon = 111320 * Math.cos((lat * Math.PI) / 180);
    const r = (rotationDeg * Math.PI) / 180, w = widthM / 2, d = depthM / 2;
    return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => [lon + (x * Math.cos(r) - y * Math.sin(r)) / mLon, lat + (x * Math.sin(r) + y * Math.cos(r)) / mLat]);
  }
  function centroid(g) {
    if (g.type === 'Point') return g.coordinates;
    const pts = g.coordinates[0].slice(0, -1);
    return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  }
  function prepare(fc) {
    return fc.features.map((f) => {
      const p = { ...f.properties };
      p.center = centroid(f.geometry);
      p.color = (TYPES[p.type] || TYPES.mixed).color;
      p.renderH = p.type === 'masterplan' ? 0 : (p.heightM || (p.floors ? p.floors * 3.8 : 30));
      if (p.parent) { p.massing = true; p.name = p.name || `推算体块 · ${p.id}`; }
      return { geometry: f.geometry, properties: p };
    });
  }
  const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

  async function loadPhotoreal() {
    if (!photoreal) { $('keyBox').hidden = false; return null; }
    try {
      if (googleKey) Cesium.GoogleMaps.defaultApiKey = googleKey;
      const tiles = await Cesium.createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true }, { shadows: Cesium.ShadowMode.ENABLED });
      scene.primitives.add(tiles);
      scene.globe.show = false;
      return tiles;
    } catch (e) {
      console.error(e);
      $('keyBox').hidden = false;
      $('keyBox').querySelector('p').insertAdjacentHTML('afterbegin', `<span class="err">Key 无效或未开通 Map Tiles API：${esc(e.message || e)}</span><br>`);
      return null;
    }
  }

  async function groundHeights(tiles, feats) {
    if (!tiles) return feats.map(() => 0);
    // Sample a coarse grid (about 250 m) and reuse it, so a few hundred buildings cost a few dozen samples.
    const cell = (c) => `${Math.round(c[0] / 0.0025)}|${Math.round(c[1] / 0.0025)}`;
    const cells = new Map();
    for (const f of feats) { const k = cell(f.properties.center); if (!cells.has(k)) cells.set(k, f.properties.center); }
    const keys = [...cells.keys()];
    const cartos = keys.map((k) => Cesium.Cartographic.fromDegrees(...cells.get(k)));
    let heights = {};
    try {
      const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 25000));
      const res = await Promise.race([scene.sampleHeightMostDetailed(cartos, []), timeout]);
      const ok = res.map((c) => c.height).filter((h) => Number.isFinite(h)).sort((a, b) => a - b);
      const median = ok.length ? ok[Math.floor(ok.length / 2)] : -28;
      // Ignore samples that hit a roof or a bridge: keep values near the median ground level.
      keys.forEach((k, i) => { const h = res[i].height; heights[k] = Number.isFinite(h) && Math.abs(h - median) < 6 ? h : median; });
    } catch (e) {
      console.warn('Height sampling failed, using default', e);
      keys.forEach((k) => { heights[k] = -28; });
    }
    return feats.map((f) => heights[cell(f.properties.center)]);
  }

  Promise.all([getJSON(DATA_URL), getJSON(MASSING_URL).catch(() => ({ features: [] })), loadPhotoreal(),
    Promise.all(SITE_URLS.map((u) => getJSON(u).catch(() => null)))]).then(async ([fc, mfc, tiles, siteFiles]) => {
    const feats = prepare(fc).concat(prepare(mfc));
    const byId = Object.fromEntries(feats.map((f) => [f.properties.id, f]));
    // With photorealistic tiles, buildings that already stand are in the city mesh; don't draw them twice.
    const buildings = feats.filter((f) => f.properties.type !== 'masterplan' && !(tiles && f.properties.status === 'completed'));
    const plans = feats.filter((f) => f.properties.type === 'masterplan');
    const maxYear = Math.max(...feats.map((f) => f.properties.completionYear));
    state.year = Math.min(Math.max(state.year, START_YEAR), maxYear);
    $('updated').textContent = fc.metadata?.updated || '';

    $('count').textContent = tiles ? '正在贴合地面高度…' : '正在生成建筑模型…';
    const hs = await groundHeights(tiles, buildings);
    buildings.forEach((f, i) => { f.properties.groundH = hs[i]; });
    const planH = await groundHeights(tiles, plans);
    plans.forEach((f, i) => { f.properties.groundH = planH[i]; });

    // ---------- Build primitives, grouped by island and year ----------
    $('count').textContent = '正在生成建筑模型…';
    const groups = new Map();
    const group = (isl, yr) => {
      const k = `${isl}|${yr}`;
      if (!groups.has(k)) groups.set(k, { isl, yr, solid: [], ghost: [] });
      return groups.get(k);
    };
    const M4 = Cesium.Matrix4, C3 = Cesium.Cartesian3;
    for (const f of buildings) {
      const p = f.properties;
      const [lon, lat] = f.geometry.type === 'Point' ? f.geometry.coordinates : p.center;
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(C3.fromDegrees(lon, lat, p.groundH));
      const rot = M4.fromRotationTranslation(Cesium.Matrix3.fromRotationZ(Cesium.Math.toRadians(-(p.footprint?.rotationDeg || 0))));
      const frame = M4.multiply(enu, rot, new M4());
      const g = group(p.island, p.completionYear);
      for (const part of window.BuildingModels.buildParts(p)) {
        const q = part.rot ? Cesium.Quaternion.fromAxisAngle(C3.UNIT_Z, Cesium.Math.toRadians(part.rot)) : Cesium.Quaternion.IDENTITY;
        const local = M4.fromTranslationRotationScale(new Cesium.TranslationRotationScale(new C3(part.x, part.y, part.z), q, new C3(part.sx, part.sy, part.sz)));
        g.solid.push(new Cesium.GeometryInstance({
          geometry: UNIT[part.shape], modelMatrix: M4.multiply(frame, local, new M4()), id: p.id,
          attributes: { color: new Cesium.ColorGeometryInstanceAttribute(part.color[0], part.color[1], part.color[2], 1 - (part.gloss || 0) * 0.6) },
        }));
      }
      const w = p.footprint?.widthM || 30, d = p.footprint?.depthM || 30;
      const env = M4.fromTranslationRotationScale(new Cesium.TranslationRotationScale(new C3(0, 0, p.renderH / 2), Cesium.Quaternion.IDENTITY, new C3(w, d, p.renderH)));
      const c = Cesium.Color.fromCssColorString(p.color);
      g.ghost.push(new Cesium.GeometryInstance({
        geometry: UNIT.box, modelMatrix: M4.multiply(frame, env, new M4()), id: p.id,
        attributes: { color: new Cesium.ColorGeometryInstanceAttribute(0.5 + c.red * 0.5, 0.5 + c.green * 0.5, 0.5 + c.blue * 0.5, 0.28) },
      }));
    }
    for (const g of groups.values()) {
      g.solidPrim = scene.primitives.add(new Cesium.Primitive({ geometryInstances: g.solid, appearance: solidAppearance, shadows: Cesium.ShadowMode.ENABLED, show: false }));
      g.ghostPrim = scene.primitives.add(new Cesium.Primitive({ geometryInstances: g.ghost, appearance: ghostAppearance, shadows: Cesium.ShadowMode.DISABLED, show: false }));
    }


    // ---------- Site works (ground, water, canals, parks, marina) for detailed masterplans ----------
    // Each site file holds parts in metres around one origin, so the whole site shares one ENU frame.
    const PAL = window.BuildingModels.palette;
    const sites = siteFiles.filter(Boolean).map((sf) => {
      const plan = byId[sf.parent]?.properties;
      const h0 = plan?.groundH ?? 0;
      const frame = Cesium.Transforms.eastNorthUpToFixedFrame(C3.fromDegrees(sf.origin[0], sf.origin[1], h0));
      const inst = [];
      for (const [shape, x, y, z, sx, sy, sz, col, gloss, tag] of sf.items) {
        if (tag === 'mangrove' && tiles) continue; // existing mangroves are already in the photo mesh
        const q = typeof tag === 'number' && tag ? Cesium.Quaternion.fromAxisAngle(C3.UNIT_Z, Cesium.Math.toRadians(tag)) : Cesium.Quaternion.IDENTITY;
        const c = PAL[col] || PAL.paving;
        inst.push(new Cesium.GeometryInstance({
          geometry: UNIT[shape], id: sf.parent,
          modelMatrix: M4.multiply(frame, M4.fromTranslationRotationScale(new Cesium.TranslationRotationScale(new C3(x, y, z), q, new C3(sx, sy, sz))), new M4()),
          attributes: { color: new Cesium.ColorGeometryInstanceAttribute(c[0], c[1], c[2], 1 - (gloss || 0) * 0.6) },
        }));
      }
      const prim = scene.primitives.add(new Cesium.Primitive({ geometryInstances: inst, appearance: solidAppearance, shadows: Cesium.ShadowMode.ENABLED, show: false }));
      return { prim, island: sf.island, fromYear: sf.fromYear || 0, parent: sf.parent };
    });

    // Masterplan outlines draped on the ground / 3D tiles
    const planEntities = plans.map((f) => viewer.entities.add({
      id: f.properties.id,
      polygon: {
        hierarchy: C3.fromDegreesArray(f.geometry.coordinates[0].flat()),
        material: Cesium.Color.fromCssColorString('#12a39c').withAlpha(0.16),
        classificationType: Cesium.ClassificationType.BOTH,
      },
    }));

    // Labels for announced (named) projects
    const labels = scene.primitives.add(new Cesium.LabelCollection());
    const labelOf = {};
    for (const f of buildings.filter((b) => !b.properties.massing)) {
      const p = f.properties;
      labelOf[p.id] = labels.add({
        position: C3.fromDegrees(p.center[0], p.center[1], p.groundH + p.renderH + 12),
        text: p.name, font: '600 13px system-ui, "PingFang SC", sans-serif', fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.fromCssColorString('#14202b'), outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 2200), disableDepthTestDistance: 0, show: false,
      });
    }

    // ---------- UI ----------
    const yr = $('year');
    yr.min = START_YEAR; yr.max = maxYear; yr.value = state.year;
    $('ticks').innerHTML = [START_YEAR, Math.round((START_YEAR + maxYear) / 2), maxYear].map((y) => `<span>${y}</span>`).join('');
    $('islands').innerHTML = Object.entries(ISLANDS).map(([k, v]) => `<button class="chip" type="button" data-k="${k}" aria-pressed="true">${esc(v.label)}</button>`).join('');
    $('legend').innerHTML = Object.values(TYPES).map((t) => `<span style="--c:${t.color}">${t.label}</span>`).join('');

    const matches = (p) => !state.q || (p.name + ' ' + (p.developer || '')).toLowerCase().includes(state.q);
    function refresh() {
      $('yearVal').textContent = state.year;
      for (const g of groups.values()) {
        const on = state.islands.has(g.isl);
        g.solidPrim.show = on && g.yr <= state.year;
        g.ghostPrim.show = on && state.ghost && g.yr > state.year;
      }
      for (const st of sites) st.prim.show = state.islands.has(st.island) && state.year >= st.fromYear;
      for (const e of planEntities) e.show = state.plans && !sites.some((st) => st.parent === e.id && st.prim.show) && state.islands.has(byId[e.id].properties.island);
      for (const [id, l] of Object.entries(labelOf)) { const p = byId[id].properties; l.show = state.islands.has(p.island) && p.completionYear <= state.year; }
      const shown = buildings.filter((f) => state.islands.has(f.properties.island));
      const built = shown.filter((f) => f.properties.completionYear <= state.year);
      const named = (l) => l.filter((f) => !f.properties.massing).length, mass = (l) => l.filter((f) => f.properties.massing).length;
      $('count').textContent = `${state.year} 年底前：${named(built)} 个已公布项目 + ${mass(built)} 栋推算体块建成；之后还有 ${named(shown) - named(built)} 个项目、${mass(shown) - mass(built)} 栋体块`;
      const list = feats.filter((f) => !f.properties.massing && state.islands.has(f.properties.island) && matches(f.properties))
        .sort((a, b) => a.properties.completionYear - b.properties.completionYear || a.properties.name.localeCompare(b.properties.name));
      $('items').innerHTML = list.map(({ properties: p }) =>
        `<li tabindex="0" data-id="${esc(p.id)}" class="${p.completionYear > state.year ? 'future' : ''}">
          <span class="dot" style="--c:${p.color}"></span><span class="nm">${esc(p.name)}</span><span class="yr">${esc(p.completionYear)}</span></li>`).join('');
    }

    function fly(center, range, h = 0) {
      const target = C3.fromDegrees(center[0], center[1], h);
      viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(target, 1), {
        offset: new Cesium.HeadingPitchRange(Cesium.Math.toRadians(25), Cesium.Math.toRadians(-28), range), duration: 1.6,
      });
    }

    function showDetail(id) {
      const f = byId[id]; if (!f) return;
      const p = f.properties, t = TYPES[p.type] || TYPES.mixed;
      const est = (b) => (b ? '<span class="est">估</span>' : '');
      const close = '<button class="close" type="button" aria-label="关闭">✕</button>';
      if (p.massing) {
        const par = byId[p.parent]?.properties;
        $('detail').innerHTML = `${close}
          <h2>推算体块：${esc(t.label)}</h2>
          <span class="badge" style="--c:${t.color}">${t.label}</span> <span class="badge" style="--c:#b07d00">推算，非官方设计</span>
          <dl><dt>所属规划</dt><dd>${esc(par?.name || p.parent)}</dd>
            <dt>层数</dt><dd>${esc(p.floors)}${est(true)}</dd>
            <dt>高度</dt><dd>${esc(p.heightM)} m${est(true)}</dd>
            <dt>建成年份</dt><dd>${esc(p.completionYear)}${est(true)}</dd></dl>
          <p>该规划已公布总量（住宅套数、办公面积、酒店数等），但未公布每栋楼的设计。此体块按公布总量推算，放在规划范围内的空地上，外观按同类建筑程序化生成，用于展示未来天际线。</p>
          ${par ? '<button type="button" id="toParent">查看所属规划与来源</button>' : ''}`;
      } else {
        $('detail').innerHTML = `${close}
          <h2>${esc(p.name)}</h2>
          <span class="badge" style="--c:${t.color}">${t.label}</span> <span class="badge" style="--c:#5b6875">${esc(STATUS[p.status] || p.status)}</span>
          <dl><dt>岛屿</dt><dd>${esc(ISLANDS[p.island]?.label || p.island)}</dd>
            <dt>开发商</dt><dd>${esc(p.developer || '—')}</dd>
            <dt>交付</dt><dd>${esc(p.completionLabel || p.completionYear)}</dd>
            ${p.floors ? `<dt>层数</dt><dd>${esc(p.floors)}</dd>` : ''}
            ${p.heightM ? `<dt>高度</dt><dd>${esc(p.heightM)} m${est(p.heightEstimated)}</dd>` : ''}
            <dt>位置</dt><dd>${p.positionApprox ? '示意位置' + est(true) : '已核实'}</dd></dl>
          ${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
          <strong>来源</strong>
          <ul>${(p.sources || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ul>`;
        fly(p.center, p.type === 'masterplan' ? 2200 : Math.max(260, p.renderH * 3.2), (p.groundH || 0) + p.renderH * 0.4);
      }
      $('detail').hidden = false;
      $('detail').querySelector('.close').onclick = () => { $('detail').hidden = true; };
      if ($('toParent')) $('toParent').onclick = () => showDetail(p.parent);
    }

    new Cesium.ScreenSpaceEventHandler(scene.canvas).setInputAction((e) => {
      const picked = scene.pick(e.position);
      const id = picked && (typeof picked.id === 'string' ? picked.id : picked.id?.id);
      if (id && byId[id]) showDetail(id);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    yr.addEventListener('input', () => { state.year = +yr.value; refresh(); });
    $('play').addEventListener('click', () => {
      if (state.timer) { clearInterval(state.timer); state.timer = null; $('play').textContent = '▶ 播放'; return; }
      if (state.year >= maxYear) state.year = START_YEAR - 1;
      $('play').textContent = '❚❚ 暂停';
      const step = () => {
        if (state.year >= maxYear) { clearInterval(state.timer); state.timer = null; $('play').textContent = '▶ 播放'; return; }
        state.year += 1; yr.value = state.year; refresh();
      };
      step(); state.timer = setInterval(step, 1400);
    });
    $('islands').addEventListener('click', (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      const k = b.dataset.k, on = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!on));
      on ? state.islands.delete(k) : state.islands.add(k);
      if (!on) fly(ISLANDS[k].center, ISLANDS[k].range, planH[0] || 0);
      refresh();
    });
    $('ghost').addEventListener('change', (e) => { state.ghost = e.target.checked; refresh(); });
    $('plans').addEventListener('change', (e) => { state.plans = e.target.checked; refresh(); });
    $('q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); refresh(); });
    const pick = (e) => { const li = e.target.closest('li[data-id]'); if (li) showDetail(li.dataset.id); };
    $('items').addEventListener('click', pick);
    $('items').addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(e); });

    refresh();
    fly([54.426, 24.499], 4200, planH[0] || 0);
    $('loading').hidden = true;
    window.__ready = true;
  }).catch((err) => {
    console.error(err);
    $('loading').textContent = '加载失败：' + err.message + '（请通过网站或本地服务器打开）';
  });

  $('tod').addEventListener('input', (e) => setTimeOfDay(+e.target.value));
  $('keySave').addEventListener('click', () => { store.set($('keyInput').value.trim()); location.reload(); });
}
