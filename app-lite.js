{
  const DATA_URL = 'data/projects.geojson';
  const MASSING_URL = 'data/massing.geojson';
  const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
  const START_YEAR = 2025;

  const ISLANDS = {
    'al-reem': { label: 'Al Reem 阿尔里姆岛', center: [54.409, 24.499], zoom: 14.6 },
    'al-maryah': { label: 'Al Maryah 玛丽亚岛', center: [54.392, 24.502], zoom: 15.4 },
    'saadiyat': { label: 'Saadiyat 萨迪亚特岛', center: [54.412, 24.535], zoom: 13.9 },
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
  const state = { year: new Date().getFullYear(), islands: new Set(Object.keys(ISLANDS)), ghost: true, q: '', timer: null };

  // Convert a point + footprint (metres) into a rotated rectangle polygon.
  function rect([lon, lat], { widthM = 30, depthM = 30, rotationDeg = 0 } = {}) {
    const mLat = 111320, mLon = 111320 * Math.cos((lat * Math.PI) / 180);
    const r = (rotationDeg * Math.PI) / 180, w = widthM / 2, d = depthM / 2;
    const ring = [[-w, -d], [w, -d], [w, d], [-w, d], [-w, -d]].map(([x, y]) => [
      lon + (x * Math.cos(r) - y * Math.sin(r)) / mLon,
      lat + (x * Math.sin(r) + y * Math.cos(r)) / mLat,
    ]);
    return { type: 'Polygon', coordinates: [ring] };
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
      const geometry = f.geometry.type === 'Point' ? rect(f.geometry.coordinates, p.footprint) : f.geometry;
      return { type: 'Feature', geometry, properties: p };
    });
  }

  function visible(p) {
    if (!state.islands.has(p.island)) return false;
    if (!state.q) return true;
    return (p.name + ' ' + (p.developer || '')).toLowerCase().includes(state.q);
  }

  const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  Promise.all([getJSON(DATA_URL), getJSON(MASSING_URL).catch(() => ({ features: [] }))]).then(([fc, mfc]) => {
    const feats = prepare(fc).concat(prepare(mfc));
    const byId = Object.fromEntries(feats.map((f) => [f.properties.id, f]));
    const maxYear = Math.max(...feats.map((f) => f.properties.completionYear));
    state.year = Math.min(Math.max(state.year, START_YEAR), maxYear);
    $('updated').textContent = fc.metadata?.updated || '';

    // --- controls ---
    const yr = $('year');
    yr.min = START_YEAR; yr.max = maxYear; yr.value = state.year;
    $('ticks').innerHTML = [START_YEAR, Math.round((START_YEAR + maxYear) / 2), maxYear].map((y) => `<span>${y}</span>`).join('');
    $('islands').innerHTML = Object.entries(ISLANDS).map(([k, v]) =>
      `<button class="chip" type="button" data-k="${k}" aria-pressed="true">${esc(v.label)}</button>`).join('');
    $('legend').innerHTML = Object.values(TYPES).map((t) => `<span style="--c:${t.color}">${t.label}</span>`).join('');

    const map = new maplibregl.Map({
      container: 'map', style: STYLE_URL, center: [54.405, 24.515], zoom: 13.4, pitch: 60, bearing: -20, antialias: true,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    window.__map = map;

    const fcOf = (list) => ({ type: 'FeatureCollection', features: list });

    function refresh() {
      $('yearVal').textContent = state.year;
      const shown = feats.filter((f) => visible(f.properties));
      const built = shown.filter((f) => f.properties.completionYear <= state.year);
      const future = shown.filter((f) => f.properties.completionYear > state.year);
      const named = (l) => l.filter((f) => !f.properties.massing && f.properties.type !== 'masterplan').length;
      const mass = (l) => l.filter((f) => f.properties.massing).length;
      $('count').textContent = `${state.year} 年底前：${named(built)} 个已公布项目 + ${mass(built)} 栋推算体块建成；之后还有 ${named(future)} 个项目、${mass(future)} 栋体块`;
      if (map.getSource('built')) {
        const isBld = (f) => f.properties.type !== 'masterplan';
        map.getSource('built').setData(fcOf(built.filter(isBld)));
        map.getSource('future').setData(fcOf(state.ghost ? future.filter(isBld) : []));
        map.getSource('plans').setData(fcOf(shown.filter((f) => !isBld(f))));
        map.getSource('labels').setData(fcOf(shown.map((f) => ({
          type: 'Feature', geometry: { type: 'Point', coordinates: f.properties.center },
          properties: { name: f.properties.name, built: f.properties.completionYear <= state.year ? 1 : 0, plan: f.properties.type === 'masterplan' ? 1 : 0 },
        }))));
      }
      const sorted = shown.filter((f) => !f.properties.massing).sort((a, b) => a.properties.completionYear - b.properties.completionYear || a.properties.name.localeCompare(b.properties.name));
      $('items').innerHTML = sorted.map(({ properties: p }) =>
        `<li tabindex="0" data-id="${esc(p.id)}" class="${p.completionYear > state.year ? 'future' : ''}">
          <span class="dot" style="--c:${p.color}"></span><span class="nm">${esc(p.name)}</span><span class="yr">${esc(p.completionYear)}</span></li>`).join('');
    }

    function showDetail(id) {
      const f = byId[id]; if (!f) return;
      const p = f.properties, t = TYPES[p.type] || TYPES.mixed;
      const est = (b) => (b ? '<span class="est">估</span>' : '');
      if (p.massing) {
        const par = byId[p.parent]?.properties;
        $('detail').innerHTML = `
          <button class="close" type="button" aria-label="关闭">✕</button>
          <h2>推算体块：${esc(t.label)}</h2>
          <span class="badge" style="--c:${t.color}">${t.label}</span> <span class="badge" style="--c:#b07d00">推算，非官方设计</span>
          <dl>
            <dt>所属规划</dt><dd>${esc(par?.name || p.parent)}</dd>
            <dt>层数</dt><dd>${esc(p.floors)}${est(true)}</dd>
            <dt>高度</dt><dd>${esc(p.heightM)} m${est(true)}</dd>
            <dt>建成年份</dt><dd>${esc(p.completionYear)}${est(true)}</dd>
          </dl>
          <p>该规划已公布总量（住宅套数、办公面积、酒店数等），但未公布每栋楼的设计。此体块按公布总量推算并放在规划范围内的空地上，用于展示未来天际线的量感。</p>
          ${par ? `<button type="button" id="toParent">查看所属规划与来源</button>` : ''}`;
        $('detail').hidden = false;
        $('detail').querySelector('.close').onclick = () => { $('detail').hidden = true; };
        if (par) $('toParent').onclick = () => showDetail(p.parent);
        return;
      }
      $('detail').innerHTML = `
        <button class="close" type="button" aria-label="关闭">✕</button>
        <h2>${esc(p.name)}</h2>
        <span class="badge" style="--c:${t.color}">${t.label}</span> <span class="badge" style="--c:#5b6875">${esc(STATUS[p.status] || p.status)}</span>
        <dl>
          <dt>岛屿</dt><dd>${esc(ISLANDS[p.island]?.label || p.island)}</dd>
          <dt>开发商</dt><dd>${esc(p.developer || '—')}</dd>
          <dt>交付</dt><dd>${esc(p.completionLabel || p.completionYear)}</dd>
          ${p.floors ? `<dt>层数</dt><dd>${esc(p.floors)}</dd>` : ''}
          ${p.heightM ? `<dt>高度</dt><dd>${esc(p.heightM)} m${est(p.heightEstimated)}</dd>` : ''}
          <dt>位置</dt><dd>${p.positionApprox ? '示意位置' + est(true) : '已核实'}</dd>
        </dl>
        ${p.notes ? `<p>${esc(p.notes)}</p>` : ''}
        <strong>来源</strong>
        <ul>${(p.sources || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('')}</ul>`;
      $('detail').hidden = false;
      $('detail').querySelector('.close').onclick = () => { $('detail').hidden = true; };
      map.flyTo({ center: p.center, zoom: p.type === 'masterplan' ? 14.5 : 16.2, pitch: 60, duration: 1200 });
    }

    function setExisting(on) {
      for (const l of map.getStyle().layers) {
        if (l['source-layer'] === 'building') map.setLayoutProperty(l.id, 'visibility', on ? 'visible' : 'none');
      }
    }

    map.on('load', () => {
      ['built', 'future', 'plans', 'labels'].forEach((s) => map.addSource(s, { type: 'geojson', data: fcOf([]) }));
      map.addLayer({ id: 'plans-fill', type: 'fill', source: 'plans', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.16 } });
      map.addLayer({ id: 'plans-line', type: 'line', source: 'plans', paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-dasharray': [2, 1.5] } });
      map.addLayer({ id: 'future-3d', type: 'fill-extrusion', source: 'future', paint: {
        'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'renderH'], 'fill-extrusion-opacity': 0.25 } });
      map.addLayer({ id: 'built-3d', type: 'fill-extrusion', source: 'built', paint: {
        'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'renderH'], 'fill-extrusion-opacity': 0.92 } });
      map.addLayer({ id: 'labels', type: 'symbol', source: 'labels', minzoom: 14.5, layout: {
        'text-field': ['get', 'name'], 'text-size': ['case', ['==', ['get', 'plan'], 1], 14, 11], 'text-font': ['Noto Sans Regular'],
        'text-offset': [0, -1.2], 'text-max-width': 10, 'text-optional': true },
        paint: { 'text-color': '#14202b', 'text-halo-color': '#fff', 'text-halo-width': 1.5, 'text-opacity': ['case', ['==', ['get', 'built'], 1], 1, 0.55] } });
      for (const id of ['built-3d', 'future-3d', 'plans-fill']) {
        map.on('click', id, (e) => showDetail(e.features[0].properties.id));
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
      }
      refresh();
    });

    yr.addEventListener('input', () => { state.year = +yr.value; refresh(); });
    $('play').addEventListener('click', () => {
      if (state.timer) { clearInterval(state.timer); state.timer = null; $('play').textContent = '▶ 播放'; return; }
      if (state.year >= maxYear) state.year = START_YEAR - 1;
      $('play').textContent = '❚❚ 暂停';
      const step = () => {
        if (state.year >= maxYear) { clearInterval(state.timer); state.timer = null; $('play').textContent = '▶ 播放'; return; }
        state.year += 1; yr.value = state.year; refresh();
      };
      step(); state.timer = setInterval(step, 1300);
    });
    $('islands').addEventListener('click', (e) => {
      const b = e.target.closest('.chip'); if (!b) return;
      const k = b.dataset.k, on = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!on));
      on ? state.islands.delete(k) : state.islands.add(k);
      if (!on) map.flyTo({ center: ISLANDS[k].center, zoom: ISLANDS[k].zoom, pitch: 60, duration: 1200 });
      refresh();
    });
    $('ghost').addEventListener('change', (e) => { state.ghost = e.target.checked; refresh(); });
    $('existing').addEventListener('change', (e) => setExisting(e.target.checked));
    $('q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); refresh(); });
    const pick = (e) => { const li = e.target.closest('li[data-id]'); if (li) showDetail(li.dataset.id); };
    $('items').addEventListener('click', pick);
    $('items').addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(e); });
  }).catch((err) => {
    $('count').textContent = '数据加载失败：' + err.message + '（请通过本地服务器或网站打开，而不是直接双击文件）';
  });
}
