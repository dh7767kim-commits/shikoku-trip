/* 일정 탭: 지도, 시간표, 장소 추가와 자동 배치 */
const MODE = { car: '차로', walk: '도보', taxi: '택시', bus: '버스' };
{
  const side = $('side'), E = Engine;
  const DUR = { food: 60, shrine: 40, sight: 45, culture: 60, shop: 60 }, GK = { f: 'food', s: 'sight', t: 'shrine', o: 'sight', h: 'sight', x: 'sight' };
  let sel = -1, open = null, mode = 'plan', draft = null, opts = [], results = [], places = null, picking = false, q = '';

  /* ---------- 지도 ---------- */
  const css = n => { const s = document.createElement('i'); s.style.color = `var(${n})`; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const map = L.map('map', { zoomSnap: .25, minZoom: 6, maxZoom: 18, attributionControl: false });
  L.control.attribution({ prefix: false }).addAttribution('도로 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, Overture Maps').addTo(map);
  map.setView([33.55, 133.6], 8);
  const zoomReset = () => map.fitBounds([[32.7, 132.5], [34.35, 134.7]], { padding: [8, 8], animate: false });
  [['land', 150], ['relief', 160], ['roads', 170], ['vec', 200]].forEach(([n, z]) => { const p = map.createPane(n); p.style.zIndex = z; p.style.pointerEvents = 'none'; });
  /* 그래픽 가속이 없거나 배경 지도를 받지 못하면 저장소에 있는 지형과 도로망을 그린다 */
  let plain = false; const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const simple = () => { if (!plain) { plain = true; drawBase(); if (ready) labels(); } };
  if (gl) { const v = L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty', pane: 'vec', interactive: false }); try { v.addTo(map); const g = v.getMaplibreMap(), t = setTimeout(simple, 9000); g.once('styledata', () => clearTimeout(t)); } catch (e) { console.warn('배경 지도를 그릴 수 없습니다', e); map.off(v.getEvents(), v); delete map._layers[L.stamp(v)]; v._container?.remove(); plain = true; } } else plain = true;
  const rRoad = L.canvas({ pane: 'roads' });
  const base = L.layerGroup().addTo(map), minor = L.layerGroup(), routes = L.layerGroup().addTo(map), pins = L.layerGroup().addTo(map), extra = L.layerGroup().addTo(map), towns = L.layerGroup();
  let baseData = null, flying = 0;
  const drawBase = () => {
    if (!baseData) return; base.clearLayers(); minor.clearLayers();
    const un = f => { let a = f[0], b = f[1]; const o = [[a / 1e4, b / 1e4]]; for (let i = 2; i < f.length; i += 2) { a += f[i]; b += f[i + 1]; o.push([a / 1e4, b / 1e4]); } return o; };
    baseData.poly ||= baseData.land.map(un);
    L.polygon(baseData.poly.map(p => [p]), { pane: 'land', color: css('--coast'), weight: 1, fillColor: css('--land'), fillOpacity: 1, interactive: false }).addTo(base); if (!plain) return;
    L.imageOverlay('relief.webp', [[32.54681317351515, 131.8359375], [34.59704151614416, 135]], { pane: 'relief', opacity: .75 }).addTo(base);
    const rd = (c, col, w, to) => L.polyline(E.edges.filter(e => c.includes(e.c)).map(e => e.p), { renderer: rRoad, color: css(col), weight: w, interactive: false, smoothFactor: 1.2 }).addTo(to);
    rd([3, 4], '--r2', 1, minor); rd([2], '--r2', 1.2, base); rd([1], '--r1', 1.8, base); rd([0], '--r0', 2, base); map.getZoom() >= 10.5 && minor.addTo(map);
  };
  const NM = [['에히메현', 33.62, 132.86, 'pf'], ['고치현', 33.42, 133.3, 'pf'], ['도쿠시마현', 33.8, 134.38, 'pf'], ['가가와현', 34.23, 133.96, 'pf'],
    ['마쓰야마', 33.84, 132.74], ['이마바리', 34.05, 133], ['오즈', 33.51, 132.54], ['우와지마', 33.22, 132.56], ['시만토', 32.99, 132.93], ['고치', 33.55, 133.53], ['다카마쓰', 34.34, 134.05], ['도쿠시마', 34.07, 134.55], ['무로토', 33.26, 134.16], ['고토히라', 34.19, 133.82], ['나루토', 34.17, 134.6], ['니하마', 33.95, 133.28], ['스사키', 33.4, 133.28], ['미요시', 34.02, 133.8]];
  const town = box => { // 도시 이름은 핀과 겹치지 않을 때만
    towns.clearLayers(); if (!plain) return; const W = map.getSize();
    NM.forEach(([n, a, b, c]) => {
      const p = map.latLngToContainerPoint([a, b]), w = n.length * (c ? 7.5 : 6.5) + 3, o = [p.x - w, p.y - 9, p.x + w, p.y + 9];
      if (o[0] < 0 || o[1] < 0 || o[2] > W.x || o[3] > W.y || box.some(q => o[0] < q[2] && o[2] > q[0] && o[1] < q[3] && o[3] > q[1])) return;
      box.push(o); L.marker([a, b], { icon: L.divIcon({ className: '', iconSize: [0, 0] }), interactive: false, keyboard: false }).bindTooltip(n, { permanent: true, direction: 'center', className: 'nm ' + (c || 'ct') }).addTo(towns);
    });
  };
  /* 카메라가 날아가는 동안에도 선을 매 프레임 다시 그린다. 그대로 두면 선이 옛 배율에 남아 점과 어긋난다 */
  map.on('zoom', () => { if (flying) map.getRenderer(routes)?._reset?.(); }); map.on('moveend', () => flying = 0);
  map.on('zoomend', () => { plain && map.getZoom() >= 10.5 ? minor.addTo(map) : minor.remove(); if (ready) labels(); });
  map.on('moveend', () => ready && labels());
  const pin = (t, c, cls, s = 26) => L.divIcon({ className: '', html: `<div class="pin ${cls}" style="--c:${c};width:${s}px;height:${s}px">${esc(t)}</div>`, iconSize: [s, s] });
  let marks = [];
  /* 겹치지 않는 이름표만 보인다 */
  const labels = () => {
    const Z = map.getSize(), box = [[0, 0, 58, 112], [Z.x - 210, Z.y - 24, Z.x, Z.y]]; marks.forEach(m => { const p = map.latLngToContainerPoint(m.getLatLng()); box.push([p.x - 13, p.y - 13, p.x + 13, p.y + 13]); });
    marks.forEach(m => {
      m.unbindTooltip(); const p = map.latLngToContainerPoint(m.getLatLng()), w = m.nm.length * 12.5 + 4; let done = false;
      for (const [dir, b] of [['right', [p.x + 15, p.y - 8, p.x + 15 + w, p.y + 8]], ['left', [p.x - 15 - w, p.y - 8, p.x - 15, p.y + 8]], ['bottom', [p.x - w / 2, p.y + 14, p.x + w / 2, p.y + 30]], ['top', [p.x - w / 2, p.y - 30, p.x + w / 2, p.y - 14]]]) {
        if (b[0] < 0 || b[1] < 0 || b[2] > Z.x || b[3] > Z.y || box.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
        box.push(b); m.bindTooltip(esc(m.nm), { permanent: true, direction: dir, className: 'nm', offset: { right: [12, 0], left: [-12, 0], bottom: [0, 12], top: [0, -12] }[dir] }); done = true; break;
      }
      if (!done) m.bindTooltip(esc(m.nm), { direction: 'top', offset: [0, -12] });
    });
    town(box);
  };
  /* 길을 모르는 구간은 곧은 선 대신 살짝 휜 호로 그린다. 재생할 때도 같은 호를 따라간다 */
  const bend = p => { if (p.length !== 2) return p; const [a, b] = p, k = Math.cos(a[0] * Math.PI / 180) || 1, dy = b[0] - a[0], dx = (b[1] - a[1]) * k; if (Math.hypot(dx, dy) < .0008) return p; const m = [(a[0] + b[0]) / 2 + Math.abs(dx) * .16, (a[1] + b[1]) / 2 - Math.sign(dx || 1) * dy * .16 / k]; return Array.from({ length: 25 }, (_, i) => { const t = i / 24, u = 1 - t; return [0, 1].map(n => u * u * a[n] + 2 * u * t * m[n] + t * t * b[n]); }); };
  /* 빛 번짐, 흰 테두리, 본선, 가는 방향으로 흐르는 빛 */
  const line = (path, c, dash, to = routes) => { const add = o => { L.polyline(bend(path), { lineCap: 'round', lineJoin: 'round', interactive: false, smoothFactor: 1, ...o }).addTo(to).no = lineNo; }; add({ color: c, weight: 14, opacity: .2 }); if (!dash) add({ color: '#fff', weight: 7, opacity: .95 }); add({ color: c, weight: dash ? 3.5 : 4, dashArray: dash }); if (sel >= 0) add({ color: '#fff', weight: 3, className: 'flow', dashArray: '12 150' }); lineNo++; }; let lineNo = 0;
  const drawMap = fit => {
    lineNo = 0; routes.clearLayers(); pins.clearLayers(); marks = []; const bb = [];
    const put = (la, lo, icon, nm, fn, z = 0) => { const m = L.marker([la, lo], { icon, title: nm, alt: nm, zIndexOffset: z }).on('click', fn).addTo(pins); m.nm = nm; marks.push(m); return m; };
    const show = sel < 0 ? days.map((_, i) => i) : [sel];
    show.forEach(i => {
      [...sims[i].rows.map(r => r.leg), sims[i].last].forEach(l => { if (l.path.length) { line(l.path, COL[i], ['car', 'taxi', 'bus'].includes(l.mode) ? undefined : '.1 8'); bb.push(...l.path); } });
    });
    if (sel < 0) {
      const H = new Map(); days.slice(0, -1).forEach((d, i) => { const k = d.to.n; H.has(k) ? H.get(k).d.push(i) : H.set(k, { b: d.to, d: [i] }); });
      H.forEach(({ b, d }) => put(b.la, b.lo, pin(d.length + '박', COL[d[0]], 'h', 34), b.n, () => go(d[0]), 500));
      days.forEach((_, i) => plan[i].forEach(s => { if (!['stay', 'move'].includes(s.k) && !(s.k === 'food' && s.at > 1000 && !s.must)) put(s.la, s.lo, pin(i + 1, COL[i], '', 22), s.n, () => { go(i); openStop(s.id); }, s.must || s.user ? 300 : 0); }));
      marks.sort((a, b) => b.options.zIndexOffset - a.options.zIndexOffset);
    } else {
      const d = days[sel]; if (sel && d.from.n !== plan[sel][0]?.n) { put(d.from.la, d.from.lo, pin('출발', COL[sel], 'h', 34), d.from.n, () => { }); bb.push([d.from.la, d.from.lo]); }
      plan[sel].forEach((s, j) => { put(s.la, s.lo, pin(j + 1, COL[sel], s.k === 'stay' ? 'h' : ''), s.n, () => openStop(s.id), 100 - j); bb.push([s.la, s.lo]); });
    }
    if (fit !== false) sel < 0 ? zoomReset() : map.fitBounds(L.latLngBounds(bb), { padding: [40, 40], maxZoom: 14, animate: false });
    labels();
  };

  let car = null, tick = 0;
  /* 시간 막대. 이동(move)과 머무름(stay)을 조각으로 나눠, 재생할 때 이동은 구간 전체를, 머무름은 그 장소를 확대해 보여 준다 */
  const span = () => sel < 0 ? days.map((d, i) => [i, d.start, sims[i].end]) : [[sel, days[sel].start, sims[sel].end]];
  let segs = [], cur0 = -1, fast = LS.get('fast', 1), last = 0, frac = 0;
  const cutUp = () => { segs = []; let v = 0; span().forEach(([i, a, b]) => { let t = a, prev = days[i].from, n = 0; const push = (k, to, o) => { if (to > t) { segs.push({ k, i, a: v, b: v + to - t, t, ...o }); v += to - t; t = to; } }; sims[i].rows.forEach(r => { push('move', Math.min(b, r.arr), { from: prev, s: r.s, path: r.leg.path, mode: r.leg.mode }); push('stay', Math.min(b, r.en), { s: r.s, r, n }); prev = r.s; n++; }); push('move', b, { from: prev, s: days[i].to, path: sims[i].last.path, mode: sims[i].last.mode, home: 1 }); }); return v; };
  const stop = () => { cancelAnimationFrame(tick); tick = 0; const g = $('go'); if (g) { g.textContent = '재생'; g.classList.remove('on'); } $('sched')?.classList.remove('playing'); };
  const setRange = () => { const t = $('time'), N = cutUp(); t.max = N; t.value = 0; t.style.setProperty('--seg', N ? `linear-gradient(90deg,${segs.map(g => `${g.k === 'stay' ? COL[g.i] : 'var(--line)'} ${(g.a / N * 100).toFixed(2)}% ${(g.b / N * 100).toFixed(2)}%`).join(',')})` : 'none'); stop(); cur0 = -1; fill(); car?.remove(); car = null; trail(null); Look.hide(); $('now').textContent = '재생을 누르면 여행을 처음부터 따라가며 보여 드립니다'; };
  const fill = () => { const t = $('time'); t.style.setProperty('--at', `${+t.max ? t.value / t.max * 100 : 0}%`); };
  const along = (p, f) => { const l = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])); let x = f * l.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) { if (x <= l[i]) { const r = l[i] ? x / l[i] : 0; return [p[i][0] + (p[i + 1][0] - p[i][0]) * r, p[i][1] + (p[i + 1][1] - p[i][1]) * r]; } x -= l[i]; } return p.at(-1); };
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const pathOf = g => bend(g.path?.length ? g.path : [[g.from.la, g.from.lo], [g.s.la, g.s.lo]]);
  /* 카드가 지도를 가리는 만큼 비켜서 가운데를 잡는다 */
  const look = (g, quick) => { const wide = innerWidth > 760, z = map.getSize(), pad = wide ? { paddingTopLeft: [Math.min(400, z.x * .42), 50], paddingBottomRight: [50, 50] } : { padding: [36, 36] }, o = { animate: !calm, duration: quick ? .5 : .9, easeLinearity: .3 }; flying = calm ? 0 : performance.now(); if (g.k === 'move') map.flyToBounds(L.latLngBounds(pathOf(g)).pad(.12), { ...pad, maxZoom: 16, ...o }); else { const Z = ['stay', 'move'].includes(g.s.k) ? 15 : 16.5, p = map.project([g.s.la, g.s.lo], Z), c = wide ? map.unproject(p.subtract([Math.min(180, z.x * .2), 0]), Z) : [g.s.la, g.s.lo]; map.flyTo(c, Z, o); } };
  /* 지금 가는 구간에서 지나온 만큼을 빛나게 덧그린다 */
  let tr = null, trK = null; const trail = (g, f) => { if (!g || g.k !== 'move') { tr?.remove(); tr = trK = null; return; } if (trK !== g) { tr?.remove(); trK = g; const o = { lineCap: 'round', interactive: false }; tr = L.featureGroup([L.polyline([], { ...o, color: '#5fe3ff', weight: 13, opacity: .38 }), L.polyline([], { ...o, color: COL[g.i], weight: 7 }), L.polyline([], { ...o, color: '#fff', weight: 2.5 })]).addTo(map); } const p = pathOf(g), l = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])); let x = Math.min(1, Math.max(0, f)) * l.reduce((a, b) => a + b, 0), n = 0; while (n < l.length && x > l[n]) x -= l[n++]; const P = [...p.slice(0, n + 1), along(p, Math.min(1, Math.max(0, f)))]; tr.eachLayer(y => y.setLatLngs(P)); };
  const showAt = v => {
    let k = segs.findIndex(g => v < g.b); if (k < 0) k = segs.length - 1; const g = segs[k]; if (!g) return; const d = days[g.i], t = g.t + v - g.a, f = (v - g.a) / (g.b - g.a), pos = g.k === 'stay' ? [g.s.la, g.s.lo] : along(pathOf(g), Math.min(1, Math.max(0, f)));
    $('now').innerHTML = `<b>${esc(lab(d))} ${hm(Math.round(t))}</b> ${g.k === 'stay' ? esc(g.s.n) : `${MODE[g.mode] || ''} 이동: ${esc(g.s.n)}`}`; fill();
    if (!car) car = L.marker(pos, { icon: L.divIcon({ className: '', html: '<div class="car"></div>', iconSize: [24, 24] }), interactive: false, zIndexOffset: 2000 }).addTo(map); else car.setLatLng(pos); const pv = segs[k - 1]; if (g.k === 'move') trail(g, f); else trail(pv?.k === 'move' && pv.i === g.i ? pv : null, 1); if (k === cur0) return;
    cur0 = k; look(g, !tick); document.querySelectorAll('#side .cur').forEach(e => e.classList.remove('cur')); const row = sel < 0 ? side.querySelector(`.g[data-day="${g.i}"]`) : $('s-' + g.s.id); if (row && !g.home) { row.classList.add('cur'); const a = row.getBoundingClientRect(), b = side.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) side.scrollTo({ top: side.scrollTop + a.top - b.top - 60, behavior: calm ? 'auto' : 'smooth' }); }
    if (g.k === 'stay') Look.open(g.s, `${lab(d)} ${hm(g.r.st)}~${hm(g.r.en)}${g.s.yen ? `, 2인 ${yen(g.s.yen)}` : ''}`); else { Look.hide(); if (navigator.onLine && Look.tab === 'photo' && !g.home) Look.find(g.s).catch(() => { }); }
  };
  act.pic = () => { const s = plan[sel]?.find(x => x.id === open); if (s) Look.open(s, `${lab(days[sel])}${s.yen ? `, 2인 ${yen(s.yen)}` : ''}`); };
  /* 조각마다 볼 만한 시간을 준다. 실제 걸리는 시간에 비례하면 짧은 산책은 지나가고 긴 기차는 지루하다 */
  const ms = g => (g.k === 'stay' ? (sel < 0 ? 3400 : 5200) + (Look.tab === 'photo' ? 0 : 2600) : Math.min(3200, Math.max(1500, (g.b - g.a) * 45))) / fast;
  const run = now => {
    const t = $('time'); if (!tick || $('sched').hidden || $('app').hidden) return stop(); const dt = Math.min(200, now - (last || now)); last = now; const g = segs.find(g => frac < g.b); if (!g) { stop(); trail(null); Look.hide(); drawMap(); return; }
    if (g.k === 'move' && cur0 === segs.indexOf(g) && flying && now - flying < 1500) { tick = requestAnimationFrame(run); return; }
    frac = Math.min(g.b, frac + (g.b - g.a) * dt / ms(g)); t.value = frac; showAt(Math.min(frac, g.b - 1e-6)); tick = requestAnimationFrame(run);
  };
  const play = () => { const t = $('time'); if (!segs.length) return; if (+t.value >= +t.max) t.value = 0; frac = +t.value; last = 0; cur0 = -1; if (mode !== 'plan' || open) { mode = 'plan'; draft = null; open = null; extra.clearLayers(); const v = frac; render(false); t.value = frac = v; } $('go').textContent = '멈춤'; $('go').classList.add('on'); $('sched').classList.add('playing'); tick = requestAnimationFrame(run); };
  /* 완성 직후: 길과 장소를 여행 순서대로 하나씩 그린다 */
  const intro = () => { if (calm) return; const m = $('map'); let n = 0; const T = Math.min(90, 2600 / Math.max(1, marks.length)); marks.forEach(k => { const e = k.getElement()?.firstElementChild; if (e) { e.style.animationDelay = n++ * T + 'ms'; e.classList.add('pop'); } }); routes.eachLayer(l => { const e = l.getElement?.(); if (e) { e.style.animationDelay = `${l.no * 220}ms`; e.classList.add('draw'); } }); side.classList.add('deal'); [...side.children].forEach((e, i) => e.style.setProperty('--n', Math.min(i, 14))); m.classList.add('intro'); setTimeout(() => { m.classList.remove('intro'); side.classList.remove('deal'); }, 3600); };

  $('time').oninput = e => { stop(); showAt(+e.target.value); };
  $('go').onclick = () => tick ? stop() : play(); $('fast').onclick = () => { fast = fast === 1 ? 2 : fast === 2 ? .5 : 1; LS.set('fast', fast); $('fast').textContent = fast + '배'; };

  /* ---------- 일정 보기 ---------- */
  const tabs = () => { $('days').innerHTML = `<button data-day="-1" aria-pressed="${sel < 0}">전체<small>${days.length - 1}박 ${days.length}일</small></button>` + days.map((d, i) => `<button data-day="${i}" style="--c:${COL[i]}" aria-pressed="${sel === i}">${lab(d)}<small>${esc(d.area)}</small>${plan[i].some(isNew) ? NEW : ''}</button>`).join(''); };
  /* 새로 들어온 장소의 NEW. 사람마다 따로 세고, 장소를 열어 보면 사라지고, 안 봐도 7일 뒤에는 사라진다 */
  const fresh = s => s.nt && Date.now() - s.nt < 7 * 864e5, isNew = s => fresh(s) && LS.get('seen' + whoami(), {})[s.id] !== s.nt, NEW = '<span class="new">NEW</span>';
  const saw = s => { if (s && isNew(s)) LS.set('seen' + whoami(), { ...Object.fromEntries(Object.entries(LS.get('seen' + whoami(), {})).filter(([, t]) => Date.now() - t < 7 * 864e5)), [s.id]: s.nt }); };
  const when = t => { const d = new Date(t + 9 * 36e5).toISOString(); return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)} 추가`; };
  const addBtn = '<button id="add" class="pri" data-a="add">가고 싶은 곳 추가하고 자동 배치하기</button>';
  /* 그날 가는 곳의 날씨. 보름 안이면 예보, 더 멀면 지난 5년 같은 때의 기록 */
  const wx = i => { const w = Wx.read({ days, plan }, i); return w ? `<span class="sub wx">${w.f ? '예보' : '예년 이맘때'}: ${esc(Wx.say(w))}</span>` : ''; };
  const overview = () => {
    const X = m => (Math.max(360, Math.min(1380, m)) - 360) / 10.2, tk = sims.reduce((a, s) => a + s.km, 0), th = sims.reduce((a, s) => a + s.drive, 0);
    const yen = plan.flat().reduce((a, s) => a + (s.yen || 0), 0);
    return addBtn + `<div class="head"><h2>${lab(days[0])}부터 ${lab(days[days.length - 1])}까지</h2><p class="sub">총 ${Math.round(tk).toLocaleString()}km, 운전 ${dur(th)}. 식비와 입장료 2인 약 ¥${yen.toLocaleString()}</p></div>
    <div class="axis"><span>6시</span><span>10시</span><span>14시</span><span>18시</span><span>23시</span></div>` + days.map((d, i) => {
      let pe = d.start; const b = sims[i].rows.map(r => { const o = (r.leg.mode === 'car' ? `<i class="d" style="left:${X(pe)}%;width:${X(r.arr) - X(pe)}%"></i>` : '') + `<i style="left:${X(r.st)}%;width:calc(${X(r.en) - X(r.st)}% - 1px)"></i>`; pe = r.en; return o; }).join('') + (sims[i].last.mode === 'car' ? `<i class="d" style="left:${X(pe)}%;width:${X(sims[i].end) - X(pe)}%"></i>` : '');
      return `<button class="g" data-day="${i}" style="--c:${COL[i]}"><b>${lab(d)} ${esc(d.t)}<span>${Math.round(sims[i].km)}km</span></b><div class="track" aria-hidden="true">${b}</div><div class="sub">${plan[i].filter(s => !['stay', 'move'].includes(s.k)).map(s => esc(s.n) + (isNew(s) ? NEW : '')).join(' → ')}${i < 9 ? `<br>숙박: ${esc(d.to.n)}` : ''}</div>${wx(i)}${sims[i].ok ? '' : '<span class="err">시간이 맞지 않는 곳이 있습니다</span>'}</button>`;
    }).join('') + Eat.table() + `<p class="sub" style="margin-top:12px">진한 막대는 머무는 시간, 얇은 막대는 운전입니다.</p><div class="bar"><button data-a="copy">표로 복사</button><button data-a="undo" ${undo.length ? '' : 'disabled'}>되돌리기</button></div>
    <p class="sub">운전시간은 실제 도로망에 평균속도를 적용한 추정치입니다. 주차 5분과 90분마다 휴식 10분을 더했습니다. 눈길에서는 더 걸립니다.</p>`;
  };
  const gm = (a, b, w) => `https://www.google.com/maps/dir/?api=1&origin=${a.la},${a.lo}&destination=${b.la},${b.lo}&travelmode=${w ? 'walking' : 'driving'}`;
  const legTxt = (l, a, b) => l.mode === 'stay' ? '' : `<li class="leg"><a href="${gm(a, b, l.mode === 'walk')}" target="_blank" rel="noopener">${MODE[l.mode]} ${dur(l.min)}, ${l.km.toFixed(l.km < 10 ? 1 : 0)}km</a></li>`;
  const dayView = () => {
    const d = days[sel], sm = sims[sel]; let prev = d.from;
    return addBtn + `<div class="head" style="--c:${COL[sel]}"><h2>${esc(d.t)}</h2><p class="sub">${lab(d)}. ${Math.round(sm.km)}km, 운전 ${dur(sm.drive)}${sel < 9 ? `. 숙박 ${esc(d.to.n)}` : ''}</p>${wx(sel)}</div>
    ${sm.bad.filter(b => b.id === '_end').map(b => `<p class="warn">${esc(b.m)}</p>`).join('')}<ol style="--c:${COL[sel]}">` + sm.rows.map((r, j) => {
      const s = r.s, bad = sm.bad.filter(b => b.id === s.id), h = legTxt(r.leg, prev, s); prev = s;
      return h + `<li><button class="stop" id="s-${esc(s.id)}" data-stop="${esc(s.id)}" aria-expanded="${open === s.id}"><time>${hm(r.st)}<small>${hm(r.en)}</small></time><span class="no">${j + 1}</span><span><strong>${esc(s.n)}</strong>${isNew(s) ? NEW : ''}${Eat.tag(s)}${s.st ? `<span class="tag">${esc(s.st)}</span>` : ''}${s.nt ? `<span class="tag u">${when(s.nt)}</span>` : s.user ? '<span class="tag u">추가함</span>' : ''}<br><span class="sub">${esc([s.menu, s.note].filter(Boolean).join('. ') || KIND[s.k])}</span>${s.tb || s.gg ? Eat.score(s) : ''}${r.cut >= 10 ? `<br><span class="err">닫는 시각 때문에 ${dur(r.cut)} 짧아짐</span>` : ''}${bad.map(b => `<br><span class="err">${esc(b.m)}</span>`).join('')}</span></button>${open === s.id ? editor(s, j) : ''}</li>`;
    }).join('') + legTxt(sm.last, prev, d.to) + (sm.last.mode !== 'stay' ? `<li class="stop"><time>${hm(sm.end)}</time><span class="no">★</span><strong>${esc(d.to.n)}</strong></li>` : '') + `</ol><div class="bar"><button data-a="order">이날 순서 최적화</button><button data-a="reqadd" data-id="${sel}">이날 수정 요청</button><button data-a="undo" ${undo.length ? '' : 'disabled'}>되돌리기</button></div>`;
  };
  const editor = (s, j) => `<div class="edit"><p class="sub">${esc(s.ja || '')}${s.yen ? `, 2인 약 ¥${s.yen.toLocaleString()}` : ''}</p><label>머무는 시간(분)<input id="dur" type="number" min="5" max="600" step="5" value="${s.d}"></label>
    <div class="bar" style="margin:0"><button data-a="pic">사진·평점·로드뷰</button><button data-a="up" ${j ? '' : 'disabled'}>앞으로</button><button data-a="down" ${j < plan[sel].length - 1 ? '' : 'disabled'}>뒤로</button>${s.fix ? '' : '<button data-a="move">다른 날 찾기</button><button data-a="del">빼기</button>'}</div>
    <button data-a="sinfo">이름·시간·메모·비용 고치기</button>
    <a class="sub" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.ja || s.la + ',' + s.lo)}" target="_blank" rel="noopener">구글 지도에서 보기</a>${Eat.view(s)}</div>`;

  /* ---------- 장소 추가 ---------- */
  const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s·・]/g, '');
  const inPlan = id => plan.some(p => p.some(s => s.id === id));
  const search = () => {
    const c = q.match(/@?(-?\d{2}\.\d+)\s*,\s*(\d{3}\.\d+)/) || q.match(/!3d(-?\d+\.\d+)!4d(\d+\.\d+)/);
    const pl = q.match(/!3d(-?\d+\.\d+)!4d(\d+\.\d+)/) || c;
    if (pl) { const nm = q.match(/\/place\/([^/@]+)/); let n = '지정한 위치'; try { if (nm) n = decodeURIComponent(nm[1].replace(/\+/g, ' ')); } catch { } return [{ n, ja: nm ? n : '', la: +pl[1], lo: +pl[2], k: 'sight' }]; }
    const k = norm(q), W = D.wish.filter(w => !inPlan(w.id));
    if (!k) return W;
    const out = [...W, ...plan.flat().filter(s => !inPlan(s.id) && !s.fix)].filter(w => norm(w.n + w.ja).includes(k));
    if (places && k.length > 1) {
      const P = []; for (const p of places) { const n = norm(p[0]), i = n.indexOf(k); if (i >= 0) P.push([(i ? 5 : 0) + n.length - k.length + ('sto'.includes(p[3]) ? 0 : 4), p]); }
      P.sort((a, b) => a[0] - b[0]).slice(0, 30).forEach(([, p]) => out.push({ n: p[0], ja: p[0], la: p[1], lo: p[2], k: GK[p[3]], loc: p[4] }));
    }
    return out;
  };
  const rowsHtml = () => { results = search(); return results.map((r, i) => `<button class="r" data-res="${i}">${esc(r.n)}<small>${esc([KIND[r.k], r.loc, r.note, r.ja !== r.n && r.ja].filter(Boolean).join(', '))}</small></button>`).join('') || `<p class="sub">목록에 없습니다. Claude 채팅에 시키거나 지도에서 직접 찍어 주세요.</p>`; };
  const addView = () => `<div class="head"><h2>어디를 더 가고 싶으세요?</h2><p class="sub">이름, 구글 지도의 긴 주소, 좌표로 찾습니다. 말로 적어서 Claude에게 시켜도 됩니다.</p></div>
    <label for="q">장소 이름</label><input id="q" type="search" autocomplete="off" value="${esc(q)}" placeholder="예: 소용돌이, 善通寺">
    <div class="bar"><button data-a="pick" aria-pressed="${picking}">${picking ? '지도를 눌러 주세요' : '지도에서 찍기'}</button><button data-a="askplace">Claude 채팅에 시키기</button><button data-a="close">닫기</button></div>
    <p id="msg" class="err" role="status"></p><h3 id="rt">${q ? '찾은 곳' : '추천 후보'}</h3><div id="res">${rowsHtml()}</div>`;
  const tm = v => v == null ? '' : hm(v);
  const draftView = () => `<div class="head"><h2>${esc(draft.n)}</h2><p class="sub">${esc([draft.ja !== draft.n && draft.ja, draft.note].filter(Boolean).join('. '))}</p></div>
    <div class="f"><label>종류<select id="dk">${Object.keys(DUR).map(k => `<option value="${k}" ${draft.k === k ? 'selected' : ''}>${KIND[k]}</option>`).join('')}</select></label><label>머무는 시간(분)<input id="dd" type="number" min="5" max="600" step="5" value="${draft.d}"></label>
    <label>여는 시각<input id="do" type="time" value="${tm(draft.open)}"></label><label>닫는 시각<input id="dc" type="time" value="${tm(draft.close)}"></label>
    <label>가고 싶은 날<select id="dy"><option value="">알아서 찾기</option>${days.map((d, i) => `<option value="${i}" ${draft.only === i ? 'selected' : ''}>${lab(d)}</option>`).join('')}</select></label><label>이 시각 이후에<input id="da" type="time" value="${tm(draft.at)}"></label>
    <fieldset class="wk">쉬는 요일<div>${[1, 2, 3, 4, 5, 6, 0].map(w => `<button data-off="${w}" aria-pressed="${(draft.off || []).includes(w)}">${WK[w]}</button>`).join('')}</div></fieldset></div>
    <div id="opts">${optsHtml()}</div><div class="bar"><button data-a="back">다른 장소 고르기</button><button data-a="close">취소</button></div>`;
  const optHtml = (o, i, best) => { const d = days[o.day], prev = o.pos ? plan[o.day][o.pos - 1] : d.from;
    return `<div class="o ${best ? 'best' : ''}" data-prev="${i}"><span class="when" style="color:${o.ok ? 'var(--ok)' : 'inherit'}">${lab(d)} ${hm(o.row.st)}~${hm(o.row.en)}</span><span>${esc(prev.n)} 다음. 운전 ${o.add > 0 ? '+' + dur(o.add) : o.add < 0 ? '-' + dur(-o.add) : '추가 없음'}${o.addKm > .5 ? `, +${Math.round(o.addKm)}km` : ''}</span><span class="sub">이날 마무리 ${hm(o.r.end)}</span>${o.cuts.map(c => `<span class="sub">${esc(c.id === draft.id ? '이곳' : c.n)} 체류가 ${dur(c.m)} 짧아집니다</span>`).join('')}${o.new.map(b => `<span class="err">${esc(b.id === draft.id ? '' : b.id === '_end' ? '' : (plan[o.day].find(s => s.id === b.id)?.n || '') + ': ')}${esc(b.m)}</span>`).join('')}<div><button data-put="${i}" class="${best ? 'pri' : ''}">${o.ok ? '이때 넣기' : '그래도 넣기'}</button></div></div>`; };
  const optsHtml = () => {
    opts = E.suggest(days, plan, draft, draft.only);
    const good = opts.filter(o => o.ok), bad = opts.filter(o => !o.ok);
    return `<h3>${good.length ? `${lab(days[good[0].day])} ${hm(good[0].row.st)}에 가는 것이 가장 좋습니다` : '지금 일정에는 그대로 들어갈 자리가 없습니다'}</h3>` + (good.length ? '' : '<p class="sub">머무는 시간을 줄이거나 같은 날의 다른 곳을 빼면 가능해질 수 있습니다.</p>') + good.slice(0, 3).map((o, i) => optHtml(o, i, !i)).join('') +
      (bad.length ? `<details ${good.length ? '' : 'open'}><summary>어려운 날과 이유 ${bad.length}일</summary>${bad.slice(0, good.length ? 9 : 4).map(o => optHtml(o, opts.indexOf(o))).join('')}</details>` : '');
  };
  const preview = i => {
    extra.clearLayers(); if (!draft) return;
    L.marker([draft.la, draft.lo], { icon: pin('+', '', 'n', 32), zIndexOffset: 3000 }).bindTooltip(esc(draft.n), { permanent: true, direction: 'top', className: 'nm', offset: [0, -14] }).addTo(extra);
    const o = opts[i]; if (!o) return; const c = css('--acc'), nx = o.r.rows[o.pos + 1]?.leg || o.r.last; [o.row.leg, nx].forEach(l => l.path.length && line(l.path, c, '9 8', extra));
  };
  const focusDraft = () => { preview(0); const o = opts[0], b = L.latLngBounds([[draft.la, draft.lo]]); if (o) { const s = plan[o.day][o.pos - 1] || days[o.day].from, n = plan[o.day][o.pos] || days[o.day].to; b.extend([s.la, s.lo]).extend([n.la, n.lo]); } map.fitBounds(b, { padding: [50, 50], maxZoom: 13, animate: false }); };
  const choose = r => {
    if (!(r.la > 32.6 && r.la < 34.45 && r.lo > 131.9 && r.lo < 134.9)) return msg('시코쿠 밖의 위치라 도로 계산을 할 수 없습니다.');
    draft = { id: r.id || 'u' + Date.now().toString(36), n: r.n, ja: r.ja || '', la: r.la, lo: r.lo, k: DUR[r.k] ? r.k : 'sight', note: r.note || '', off: r.off || [], user: 1, ...r }; delete draft.loc;
    if (draft.close == null && ['sight', 'shrine'].includes(draft.k)) draft.close = 1050; // 야외는 해 지는 17:30까지
    draft.d = r.d || DUR[draft.k]; if (draft.k === 'food' && r.open == null) { draft.open = 660; draft.close = 1200; }
    mode = 'draft'; picking = false; document.body.classList.remove('pick'); render(false); focusDraft(); side.scrollTop = 0;
  };
  const msg = t => { const m = $('msg'); if (m) m.textContent = t; };
  const readDraft = () => {
    const mn = v => v ? +v.slice(0, 2) * 60 + +v.slice(3) : undefined;
    Object.assign(draft, { k: $('dk').value, d: Math.max(5, Math.min(600, +$('dd').value || 30)), open: mn($('do').value), close: mn($('dc').value), at: mn($('da').value), only: $('dy').value === '' ? undefined : +$('dy').value });
    $('opts').innerHTML = optsHtml(); preview(0);
  };
  const loadPlaces = async () => { if (places) return; try { places = await (await fetch('places.json')).json(); if (mode === 'add' && $('res') && q) $('res').innerHTML = rowsHtml(); } catch { msg('장소 목록을 불러오지 못했습니다. 지도에서 찍기는 쓸 수 있습니다.'); } };
  /* ---------- 바꾸기·저장 ---------- */
  const commit = (fn, t) => edit(D => { fn(); D.plan = Resolve.back(D, plan); }, t);
  const table = () => { const o = [['날짜', '시작', '끝', '장소', '일본어 이름', '종류', '이동', '이동(분)', '거리(km)', '메뉴', '메모', '예약', '2인 비용(엔)', '위도', '경도']]; days.forEach((d, i) => sims[i].rows.forEach(r => o.push([lab(d), hm(r.st), hm(r.en), r.s.n, r.s.ja || '', KIND[r.s.k], MODE[r.leg.mode] || '', r.leg.min, +r.leg.km.toFixed(1), r.s.menu || '', r.s.note || '', r.s.st || '', r.s.yen || 0, r.s.la, r.s.lo]))); return o; };
  const go = i => { sel = i; open = null; mode = 'plan'; draft = null; extra.clearLayers(); render(); side.scrollTop = 0; side.classList.remove('in'); void side.offsetWidth; side.classList.add('in'); try { history.replaceState(null, '', i < 0 ? '#plan' : '#day-' + (i + 1)); } catch { } };
  const openStop = id => { open = open === id ? null : id; mode = 'plan'; render(false); if (open) { const s = plan[sel]?.find(x => x.id === id); if (s) { look({ k: 'stay', s }, true); if (innerWidth > 760) act.pic(); } $('s-' + id)?.scrollIntoView({ block: 'nearest' }); } };
  const render = fit => {
    if (open) saw(plan[sel]?.find(x => x.id === open));
    tabs(); side.innerHTML = (mode === 'plan' ? '<div class="bgp"><p class="bgc"></p></div>' : '') + (mode === 'add' ? addView() : mode === 'draft' ? draftView() : sel < 0 ? overview() : dayView());
    Look.bg(sel < 0 ? plan.flat() : plan[sel]); drawMap(fit); setRange();
    const b = $('days').querySelector('[aria-pressed=true]'), n = $('days'); if (b) n.scrollLeft = b.offsetLeft - n.offsetLeft - n.clientWidth / 2 + b.clientWidth / 2;
  };
  const wishPins = () => { extra.clearLayers(); D.wish.filter(w => !inPlan(w.id)).forEach(w => L.marker([w.la, w.lo], { icon: pin('+', '', 'w', 24), title: w.n, alt: w.n }).bindTooltip(esc(w.n), { direction: 'top', offset: [0, -12] }).on('click', () => choose({ ...w })).addTo(extra)); };
  Object.assign(act, {
    askplace() { // 요청을 먼저 요청함에 남기고 Claude를 연다
      if (!q.trim()) { msg('찾고 싶은 곳을 위 칸에 적어 주세요. 예: 나고로 근처 주차 되는 카페'); return $('q').focus(); }
      const x = { id: uid('r'), who: whoami(), kind: '장소 추가', day: '', date: rdate(), status: '확인 전', n: q.trim() }; edit(D => (D.req ||= []).push(x)); askClaude([x]);
    },
    add() { mode = 'add'; draft = null; q = ''; render(false); zoomReset(); wishPins(); side.scrollTop = 0; loadPlaces(); if (matchMedia('(hover:hover)').matches) $('q').focus(); },
    back() { mode = 'add'; draft = null; render(false); wishPins(); },
    close() { mode = 'plan'; draft = null; picking = false; document.body.classList.remove('pick'); extra.clearLayers(); render(); },
    pick(b) { picking = !picking; document.body.classList.toggle('pick', picking); b.textContent = picking ? '지도를 눌러 주세요' : '지도에서 찍기'; b.setAttribute('aria-pressed', picking); },
    copy() { navigator.clipboard.writeText(table().map(r => r.map(c => String(c).replace(/[\t\n]/g, ' ')).join('\t')).join('\n')).then(() => toast('복사했습니다. 스프레드시트에 붙여 넣으세요.'), () => toast('복사가 막혀 있습니다.')); },
    order() { const o = E.order(days[sel], plan[sel]); if (o === plan[sel] || o.every((s, i) => s === plan[sel][i])) return toast('이미 가장 좋은 순서입니다.'); const a = sims[sel].drive; commit(() => plan[sel] = o); toast(`순서를 바꿨습니다. 운전 ${dur(a)}에서 ${dur(sims[sel].drive)}(으)로 바뀝니다.`, true); },
    up: () => shift(-1), down: () => shift(1),
    del() { const s = plan[sel].find(x => x.id === open); commit(() => { plan[sel] = plan[sel].filter(x => x !== s); open = null; }, `${s.n}을(를) 뺐습니다.`); },
    move() { const s = plan[sel].find(x => x.id === open), i = sel; commit(() => { plan[i] = plan[i].filter(x => x !== s); open = null; }); choose({ ...s, user: s.user, nt: s.nt || 0 }); toast(`${s.n}을(를) 뺐습니다. 새 자리를 골라 주세요.`, true); },
    eat: b => Eat.choose(b),
    sinfo() { const s = plan[sel].find(x => x.id === open); stopForm(sel, s); }
  });
  const shift = v => { const i = plan[sel].findIndex(x => x.id === open), j = i + v; if (j < 0 || j >= plan[sel].length) return; commit(() => { const p = plan[sel] = [...plan[sel]];[p[i], p[j]] = [p[j], p[i]]; }); };
  const put = i => {
    const o = opts[i], s = clone(draft), before = sims[o.day]; delete s.only;
    if (draft.at == null) delete s.at;
    mode = 'plan'; draft = null; extra.clearLayers(); sel = o.day; open = null;
    commit(() => plan[o.day] = [...plan[o.day].slice(0, o.pos), s, ...plan[o.day].slice(o.pos)]);
    const ch = sims[o.day].rows.map(r => { const b = before.rows.find(x => x.s.id === r.s.id); return b && Math.abs(b.st - r.st) >= 5 ? `${r.s.n} ${hm(b.st)}→${hm(r.st)}` : ''; }).filter(Boolean);
    toast(`${lab(days[o.day])} ${hm(o.row.st)}에 넣었습니다.${ch.length ? ' 함께 바뀐 시각: ' + ch.slice(0, 3).join(', ') + (ch.length > 3 ? ` 외 ${ch.length - 3}곳` : '') : ''}`, true); $('s-' + s.id)?.scrollIntoView({ block: 'center' });
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !ready) return; const d = b.dataset;
    if (d.eat) { go(+d.i); openStop(d.eat); $('s-' + d.eat)?.scrollIntoView({ block: 'start' }); } else if (d.day) go(+d.day); else if (d.stop) openStop(d.stop); else if (d.res) choose({ ...results[d.res] }); else if (d.put) put(+d.put);
    else if (d.off) { const w = +d.off, o = draft.off || []; draft.off = o.includes(w) ? o.filter(x => x !== w) : [...o, w]; b.setAttribute('aria-pressed', draft.off.includes(w)); readDraft(); }
  });
  side.addEventListener('input', e => { if (e.target.id === 'q') { q = e.target.value; msg(''); $('rt').textContent = q ? '찾은 곳' : '추천 후보'; $('res').innerHTML = rowsHtml(); } });
  side.addEventListener('change', e => { const t = e.target; if (t.id === 'dur') { const v = Math.max(5, Math.min(600, +t.value || 30)); commit(() => plan[sel] = plan[sel].map(s => s.id === open ? { ...s, d: v } : s)); } else if (mode === 'draft') readDraft(); });
  for (const ev of ['pointerover', 'focusin']) side.addEventListener(ev, e => { const o = e.target.closest?.('[data-prev]'); if (o && draft) preview(+o.dataset.prev); });
  map.on('click', async e => {
    if (!picking) return; await loadPlaces(); const at = [e.latlng.lat, e.latlng.lng];
    const n = (places || []).map(p => [E.km(at, [p[1], p[2]]), p]).filter(x => x[0] < Math.max(.08, 1200 / 2 ** map.getZoom())).sort((a, b) => a[0] - b[0])[0];
    n ? choose({ n: n[1][0], ja: n[1][0], la: n[1][1], lo: n[1][2], k: GK[n[1][3]] }) : choose({ n: '지도에서 찍은 곳', la: at[0], lo: at[1], k: 'sight' });
  });

  /* ---------- 시작 ---------- */
  const load = async u => { const r = await fetch(u); if (!r.ok) throw u; return r.json(); };
  window.Sched = {
    stop,
    async start() {
      try {
        const [r, b] = await Promise.all([load('roads.json'), load('base.json')]); $('loadt').textContent = '동선을 계산하는 중입니다'; await new Promise(r => setTimeout(r, 30));
        E.load(r); baseData = b; calc(); drawBase(); towns.addTo(map); ready = true; $('load').remove(); fast = LS.get('fast', 1); $('fast').textContent = fast + '배'; hooks.render(); setTimeout(() => page === 'plan' && !tick && intro(), 50);
        Wx.load({ days, plan }).then(ok => { if (ok && page === 'plan' && mode === 'plan' && !tick && !open) side.querySelectorAll('.g').length ? hooks.render() : render(false); }).catch(() => { });
      } catch (e) { $('loadt').textContent = '지도 자료를 불러오지 못했습니다. 새로고침해 주세요.'; console.error(e); }
    },
    show(i) { map.invalidateSize({ animate: false, pan: false }); if (i !== undefined && i !== sel) { sel = days[i] ? i : -1; open = null; mode = 'plan'; draft = null; extra.clearLayers(); } render(); },
    render() { if (mode === 'plan') render(false); else { tabs(); drawMap(false); } },
    openAt(i, id) { sel = i; open = null; mode = 'plan'; draft = null; extra.clearLayers(); render(); openStop(id); $('s-' + id)?.scrollIntoView({ block: 'center' }); }
  };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => ready && (drawBase(), preview(0)));
  new ResizeObserver(() => { if (!$('map').clientWidth) return; map.invalidateSize({ animate: false, pan: false }); if (ready) labels(); }).observe($('map'));
}
