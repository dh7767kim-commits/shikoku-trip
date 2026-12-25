/* 여행 화면: 지도, 시간표, 장소 추가, 나머지 탭. 앱과 내보낸 페이지가 같이 쓴다 */
const SHELL = `<header id="top"><h1 id="title"></h1><nav id="nav" aria-label="메뉴"></nav><div class="tools"><button id="home-b" data-a="home">내 여행</button><button id="share" class="pri" data-a="share">저장·공유</button></div></header>
<section id="sched"><nav id="days" aria-label="날짜 고르기"></nav><div id="mapbox"><div id="map" aria-label="지도"></div><div id="play"><p id="now"></p><button id="go">재생</button><input id="time" type="range" min="0" max="1" value="0" aria-label="시각"></div></div><main id="side"></main></section><main id="page" hidden></main>`;
const PAGES = [['plan', '일정·지도'], ['move', '교통'], ['stay', '숙소'], ['book', '예약'], ['money', '지출·정산'], ['food', '관광·맛집'], ['shop', '쇼핑'], ['prep', '준비물'], ['ai', 'AI로 고치기']];
const NEW = '<span class="new">NEW</span>', isNew = s => s.nt && Date.now() - s.nt < 7 * 864e5;
let page = 'plan';
const Sched = (() => {
  let side, map, sel = -1, open = null, mode = 'plan', draft = null, opts = [], picking = false, routes, pins, extra, land, marks = [], car = null, tick = 0;
  const DUR = { food: 60, sight: 50, culture: 70, act: 120, shop: 60 };
  const css = n => { const s = document.createElement('i'); s.style.color = `var(${n})`; document.body.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const pin = (t, c, cls = '', s = 26) => L.divIcon({ className: '', html: `<div class="pin ${cls}" style="--c:${c};width:${s}px;height:${s}px">${esc(t)}</div>`, iconSize: [s, s] });
  const drawLand = () => { land.clearLayers(); (D.land || []).forEach(p => { const o = []; for (let i = 0; i < p.length; i += 2) o.push([p[i], p[i + 1]]); L.polygon(o, { pane: 'land', color: css('--coast'), weight: 1, fillColor: css('--land'), fillOpacity: 1, interactive: false }).addTo(land); }); };
  const init = () => {
    side = $('side'); map = L.map('map', { zoomSnap: .25, minZoom: 2, maxZoom: 18, attributionControl: false, worldCopyJump: false }).setView([D.arr.la, D.arr.lo], 8);
    L.control.attribution({ prefix: false }).addAttribution('<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, 경로 <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">FOSSGIS</a>').addTo(map);
    [['land', 150], ['vec', 200]].forEach(([n, z]) => { const p = map.createPane(n); p.style.zIndex = z; p.style.pointerEvents = 'none'; });
    land = L.layerGroup().addTo(map); routes = L.layerGroup().addTo(map); pins = L.layerGroup().addTo(map); extra = L.layerGroup().addTo(map);
    try { L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty', pane: 'vec', interactive: false }).addTo(map); } catch (e) { console.warn('배경 지도를 그릴 수 없습니다', e); }
    map.on('zoomend moveend', labels); map.on('click', e => { if (!picking) return; picking = false; document.body.classList.remove('pick'); const p = { la: +e.latlng.lat.toFixed(5), lo: +e.latlng.lng.toFixed(5) }; if (picked) { const f = picked; picked = null; return f(p); } choose({ n: $('q')?.value.trim() || '지도에서 고른 곳', ...p }); });
    matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => drawLand());
    $('time').oninput = e => { stop(); showAt(+e.target.value); };
    $('go').onclick = () => { if (tick) return stop(); const t = $('time'); if (+t.value >= +t.max) t.value = 0; $('go').textContent = '멈춤'; tick = setInterval(() => { t.value = +t.value + (sel < 0 ? 8 : 2); showAt(+t.value); if (+t.value >= +t.max) stop(); }, 60); };
  };
  let picked = null;
  const labels = () => {
    if (!marks.length) return; const Z = map.getSize(), box = [[0, 0, 58, 112]]; marks.forEach(m => { const p = map.latLngToContainerPoint(m.getLatLng()); box.push([p.x - 13, p.y - 13, p.x + 13, p.y + 13]); });
    marks.forEach(m => {
      m.unbindTooltip(); const p = map.latLngToContainerPoint(m.getLatLng()), w = m.nm.length * 12.5 + 4; let ok = false;
      for (const [dir, b] of [['right', [p.x + 15, p.y - 8, p.x + 15 + w, p.y + 8]], ['left', [p.x - 15 - w, p.y - 8, p.x - 15, p.y + 8]], ['bottom', [p.x - w / 2, p.y + 14, p.x + w / 2, p.y + 30]], ['top', [p.x - w / 2, p.y - 30, p.x + w / 2, p.y - 14]]]) {
        if (b[0] < 0 || b[1] < 0 || b[2] > Z.x || b[3] > Z.y || box.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
        box.push(b); m.bindTooltip(esc(m.nm), { permanent: true, direction: dir, className: 'nm', offset: { right: [12, 0], left: [-12, 0], bottom: [0, 12], top: [0, -12] }[dir] }); ok = true; break;
      } if (!ok) m.bindTooltip(esc(m.nm), { direction: 'top', offset: [0, -12] });
    });
  };
  const line = (path, c, dash, to = routes) => { if (!dash) L.polyline(path, { color: '#fff', weight: 7, opacity: .8, interactive: false }).addTo(to); L.polyline(path, { color: c, weight: 4, interactive: false, dashArray: dash }).addTo(to); };
  const drawMap = fit => {
    routes.clearLayers(); pins.clearLayers(); marks = []; const bb = [], put = (s, icon, fn, z = 0) => { const m = L.marker([s.la, s.lo], { icon, title: s.n, alt: s.n, zIndexOffset: z }).on('click', fn).addTo(pins); m.nm = s.n; marks.push(m); bb.push([s.la, s.lo]); };
    (sel < 0 ? days.map((_, i) => i) : [sel]).forEach(i => [...sims[i].rows.map(r => r.leg), sims[i].last].forEach(l => { if (l.path.length) line(l.path, col(i), ['car', 'taxi'].includes(l.mode) && !l.est ? undefined : '2 7'); }));
    if (sel < 0) { const H = new Map(); days.slice(0, -1).forEach((d, i) => { const k = d.to.id; H.has(k) ? H.get(k).d.push(i) : H.set(k, { b: d.to, d: [i] }); }); if (D.stays.length) H.forEach(({ b, d }) => put(b, pin(d.length + '박', col(d[0]), 'h', 34), () => go(d[0]), 500)); days.forEach((_, i) => plan[i].forEach(s => { if (!['stay', 'move'].includes(s.k)) put(s, pin(i + 1, col(i), '', 22), () => { go(i); openStop(s.id); }, s.must ? 300 : 0); })); }
    else { const d = days[sel]; put(d.from, pin('출발', col(sel), 'h', 34), () => { }); plan[sel].forEach((s, j) => put(s, pin(j + 1, col(sel), s.k === 'stay' ? 'h' : ''), () => openStop(s.id), 100 - j)); if (d.to.id !== d.from.id && !plan[sel].some(s => s.slot)) put(d.to, pin('도착', col(sel), 'h', 34), () => { }); }
    if (fit !== false && bb.length) map.fitBounds(L.latLngBounds(bb), { padding: [40, 40], maxZoom: 15, animate: false }); labels();
  };

  /* 시간 막대 */
  const span = () => sel < 0 ? days.map((d, i) => [i, d.start, sims[i].end]) : [[sel, days[sel].start, sims[sel].end]];
  const stop = () => { clearInterval(tick); tick = 0; $('go').textContent = '재생'; };
  const setRange = () => { const t = $('time'); t.max = span().reduce((a, s) => a + s[2] - s[1], 0); t.value = 0; stop(); car?.remove(); car = null; $('now').textContent = '막대를 움직이면 그 시각의 위치가 나타납니다'; };
  const along = (p, f) => { const l = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])); let x = f * l.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) { if (x <= l[i]) { const r = l[i] ? x / l[i] : 0; return [p[i][0] + (p[i + 1][0] - p[i][0]) * r, p[i][1] + (p[i + 1][1] - p[i][1]) * r]; } x -= l[i]; } return p.at(-1); };
  const showAt = v => {
    const A = span(); let k = 0; while (k < A.length - 1 && v > A[k][2] - A[k][1]) { v -= A[k][2] - A[k][1]; k++; }
    const i = A[k][0], t = A[k][1] + v, d = days[i], m = sims[i]; let pos = [d.from.la, d.from.lo], txt = d.from.n + '에서 출발', pe = d.start, hit = false;
    for (const r of [...m.rows, { leg: m.last, arr: m.end, st: m.end, en: m.end, s: d.to }]) { if (t < r.arr) { if (r.leg.path.length) pos = along(r.leg.path, (t - pe) / Math.max(1, r.arr - pe)); txt = `${MODE[r.leg.mode] || ''} 이동: ${r.s.n}`; hit = true; break; } pos = [r.s.la, r.s.lo]; if (t <= r.en) { txt = r.s.n; hit = true; break; } pe = r.en; }
    if (!hit) txt = d.to.n; $('now').innerHTML = `<b>${esc(lab(d))} ${hm(t)}</b> ${esc(txt)}`;
    if (!car) car = L.marker(pos, { icon: L.divIcon({ className: '', html: '<div class="car"></div>', iconSize: [22, 22] }), interactive: false, zIndexOffset: 2000 }).addTo(map); else car.setLatLng(pos); if (!map.getBounds().contains(pos)) map.panTo(pos);
  };

  /* 일정 */
  const tabs = () => { $('days').innerHTML = `<button data-day="-1" aria-pressed="${sel < 0}">전체<small>${days.length - 1 ? `${days.length - 1}박 ${days.length}일` : '당일'}</small></button>` + days.map((d, i) => `<button data-day="${i}" style="--c:${col(i)}" aria-pressed="${sel === i}">${lab(d)}<small>${esc(d.area)}</small>${plan[i].some(isNew) ? NEW : ''}</button>`).join(''); };
  const ADD = '<button id="add" class="pri" data-a="add">가고 싶은 곳 추가하고 자동 배치하기</button>';
  const overview = () => {
    const X = m => (Math.max(360, Math.min(1440, m)) - 360) / 10.8, cost = plan.flat().reduce((a, s) => a + (s.cost || 0), 0);
    return ADD + `<div class="head"><h2>${esc(D.title)}</h2><p class="sub">${lab(days[0])}부터 ${lab(days.at(-1))}까지, ${D.people.length}명. 이동 ${dur(sims.reduce((a, s) => a + s.move, 0))}, 식비와 입장료 ${cash(cost)}</p>${D.sum ? `<p>${esc(D.sum)}</p>` : ''}</div>${D.warn?.length ? `<div class="warn">${D.warn.map(w => `<p>${esc(w)}</p>`).join('')}<div class="bar"><button data-a="warnok">확인했어요</button></div></div>` : ''}
    <div class="axis"><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>` + days.map((d, i) => { let pe = d.start; const b = [...sims[i].rows.map(r => { const o = `<i class="d" style="left:${X(pe)}%;width:${X(r.arr) - X(pe)}%"></i><i style="left:${X(r.st)}%;width:calc(${X(r.en) - X(r.st)}% - 1px)"></i>`; pe = r.en; return o; }), ''].join('') + `<i class="d" style="left:${X(pe)}%;width:${X(sims[i].end) - X(pe)}%"></i>`;
      return `<button class="g" data-day="${i}" style="--c:${col(i)}"><b>${lab(d)} ${esc(d.t)}<span>이동 ${dur(sims[i].move)}</span></b><div class="track" aria-hidden="true">${b}</div><div class="sub">${plan[i].filter(s => !['stay', 'move'].includes(s.k)).map(s => esc(s.n) + (isNew(s) ? NEW : '')).join(' → ')}${i < days.length - 1 && D.stays.length ? `<br>숙박: ${esc(d.to.n)}` : ''}</div>${sims[i].ok ? '' : '<span class="err">확인할 시간이 있습니다</span>'}</button>`; }).join('') +
      `<p class="sub" style="margin-top:12px">진한 막대는 머무는 시간, 얇은 막대는 이동입니다. 차로 이동은 실제 도로 경로로, 받지 못한 구간과 대중교통은 거리로 어림했습니다.</p><div class="bar"><button data-a="table">표로 복사</button><button data-a="orderall">전체 순서 최적화</button><button data-a="undo" ${undo.length ? '' : 'disabled'}>되돌리기</button></div>`;
  };
  const dir = (a, b, m) => `https://www.google.com/maps/dir/?api=1&origin=${a.la},${a.lo}&destination=${b.la},${b.lo}&travelmode=${{ walk: 'walking', car: 'driving', taxi: 'driving' }[m] || 'transit'}`;
  const leg = (l, a, b) => l.mode === 'stay' ? '' : `<li class="leg">${ext(dir(a, b, l.mode), `${MODE[l.mode]} ${l.est ? '약 ' : ''}${dur(l.min)}, ${l.km.toFixed(l.km < 10 ? 1 : 0)}km`)}</li>`;
  const dayView = () => {
    const d = days[sel], m = sims[sel]; let prev = d.from;
    return ADD + `<div class="head"><h2>${esc(d.t)}</h2><p class="sub">${lab(d)}, ${hm(d.start)} ${esc(d.from.n)} 출발. 이동 ${dur(m.move)}</p></div>${m.bad.filter(b => b.id === '_end').map(b => `<p class="warn">${esc(b.m)}</p>`).join('')}<ol style="--c:${col(sel)}">` + m.rows.map((r, j) => {
      const s = r.s, bad = m.bad.filter(b => b.id === s.id), h = leg(r.leg, prev, s); prev = s;
      return h + `<li><button class="stop" id="s-${esc(s.id)}" data-stop="${esc(s.id)}" aria-expanded="${open === s.id}"><time>${hm(r.st)}<small>${hm(r.en)}</small></time><span class="no">${j + 1}</span><span><strong>${esc(s.n)}</strong>${isNew(s) ? NEW : ''}${s.st ? `<span class="tag">${esc(s.st)}</span>` : ''}${s.must ? '<span class="tag u">꼭 가기</span>' : ''}${s.nt ? `<span class="tag u">${stamp(s.nt)} 추가</span>` : ''}<br><span class="sub">${esc([s.menu, s.note].filter(Boolean).join('. ') || KIND[s.k])}</span>${r.cut >= 10 ? `<br><span class="err">닫는 시각 때문에 ${dur(r.cut)} 짧아집니다</span>` : ''}${bad.map(b => `<br><span class="err">${esc(b.m)}</span>`).join('')}</span></button>${open === s.id ? editor(s, j) : ''}</li>`;
    }).join('') + leg(m.last, prev, d.to) + (m.last.mode !== 'stay' ? `<li class="stop mv"><time>${hm(m.end)}</time><span class="no">★</span><strong>${esc(d.to.n)}</strong></li>` : '') + `</ol><div class="bar"><button data-a="order">이날 순서 최적화</button><button data-a="dayset">이날 설정</button><button data-a="undo" ${undo.length ? '' : 'disabled'}>되돌리기</button></div>`;
  };
  const editor = (s, j) => `<div class="edit"><p class="sub">${esc(s.ja || '')}${s.cost ? `, ${cash(s.cost)}` : ''}</p><div class="bar" style="margin:0"><button data-a="up" ${j ? '' : 'disabled'}>앞으로</button><button data-a="down" ${j < plan[sel].length - 1 ? '' : 'disabled'}>뒤로</button>${s.slot ? '' : '<button data-a="mv">다른 날 찾기</button><button data-a="rm">빼기</button>'}</div><button data-a="info">이름·시간·위치·비용 고치기</button><p class="sub">${ext(gmap(s), '이름으로 지도 보기')} · ${ext(gpos(s), '이 앱이 쓴 위치')}</p></div>`;

  /* 장소 추가 */
  const inPlan = id => D.plan.some(p => p.some(s => s.id === id));
  const addView = () => `<div class="head"><h2>어디에 가고 싶나요?</h2><p class="sub">장소를 고르면 이동시간과 영업시간을 계산해 가장 좋은 날과 시각을 찾습니다.</p></div><label>이름<input id="q" placeholder="예: 기요미즈데라"></label><label style="margin-top:10px">구글 지도 주소나 좌표<input id="qp" placeholder="예: 34.9949, 135.7850"></label><div class="bar"><button class="pri" data-a="useq">자동 배치하기</button><button data-a="find">이름으로 위치 찾기</button><button data-a="pick">지도에서 찍기</button><button data-a="close">취소</button></div><p id="msg" class="err" role="status"></p><div id="hits"></div><h3 style="margin-top:12px">추천 후보</h3>${D.wish.filter(w => !inPlan(w.id)).map(w => `<button class="r" data-wish="${esc(w.id)}">${esc(w.n)}<small>${esc([KIND[w.k], w.area, w.note].filter(Boolean).join('. '))}</small></button>`).join('') || '<p class="sub">남은 후보가 없습니다.</p>'}`;
  const tm = v => v == null ? '' : hm(v % 1440);
  const draftView = () => `<div class="head"><h2>${esc(draft.n)}</h2><p class="sub">${esc(draft.note || '')}</p></div><div class="f"><label>종류<select id="dk">${Object.keys(DUR).map(k => `<option value="${k}" ${draft.k === k ? 'selected' : ''}>${KIND[k]}</option>`).join('')}</select></label><label>머무는 시간(분)<input id="dd" type="number" min="5" max="720" step="5" value="${draft.d}"></label><label>여는 시각<input id="do" type="time" value="${tm(draft.open)}"></label><label>닫는 시각<input id="dc" type="time" value="${tm(draft.close)}"></label><label>가고 싶은 날<select id="dy"><option value="">알아서 찾기</option>${days.map((d, i) => `<option value="${i}" ${draft.only === i ? 'selected' : ''}>${lab(d)}</option>`).join('')}</select></label><label>이 시각 이후<input id="da" type="time" value="${tm(draft.at)}"></label></div><div id="opts">${optsHtml()}</div><div class="bar"><button data-a="add">다른 장소</button><button data-a="close">취소</button></div>`;
  const optsHtml = () => {
    opts = Engine.suggest(days, plan, draft, draft.only); const good = opts.filter(o => o.ok), one = (o, best) => `<div class="o ${best ? 'best' : ''}"><span class="when">${lab(days[o.day])} ${hm(o.row.st)}~${hm(o.row.en)}</span><span>${esc(o.pos ? plan[o.day][o.pos - 1].n : days[o.day].from.n)} 다음. 이동 ${o.add > 0 ? '+' + dur(o.add) : o.add < 0 ? '-' + dur(-o.add) : '추가 없음'}</span>${o.new.map(b => `<span class="err">${esc((plan[o.day].find(s => s.id === b.id)?.n || '') + ' ' + b.m)}</span>`).join('')}<div><button data-put="${opts.indexOf(o)}" class="${best ? 'pri' : ''}">${o.ok ? '이때 넣기' : '그래도 넣기'}</button></div></div>`;
    return `<h3>${good.length ? `${lab(days[good[0].day])} ${hm(good[0].row.st)}이 가장 좋습니다` : '그대로 들어갈 자리가 없습니다'}</h3>${good.slice(0, 3).map((o, i) => one(o, !i)).join('')}${opts.length > good.length ? `<details ${good.length ? '' : 'open'}><summary>어려운 날과 이유</summary>${opts.filter(o => !o.ok).slice(0, 5).map(o => one(o)).join('')}</details>` : ''}`;
  };
  const choose = r => { draft = { id: uid('u'), ja: '', note: '', off: [], cost: 0, ...r, k: DUR[r.k] ? r.k : 'sight' }; draft.d = r.d || DUR[draft.k]; delete draft.area; mode = 'draft'; picking = false; document.body.classList.remove('pick'); render(false); extra.clearLayers(); L.marker([draft.la, draft.lo], { icon: pin('+', '', 'n', 32), zIndexOffset: 3000 }).addTo(extra); map.panTo([draft.la, draft.lo]); side.scrollTop = 0; };
  const msg = t => { const m = $('msg'); if (m) m.textContent = t; };
  const commit = (fn, t) => edit(() => { fn(); D.plan = back(plan); }, t);
  const cur = () => plan[sel]?.find(x => x.id === open);
  const go = i => { sel = i; open = null; mode = 'plan'; draft = null; extra.clearLayers(); if (page !== 'plan') { page = 'plan'; frame(); } render(); side.scrollTop = 0; };
  const openStop = id => { open = open === id ? null : id; mode = 'plan'; render(false); const s = cur(); if (s) { map.panTo([s.la, s.lo]); $('s-' + id)?.scrollIntoView({ block: 'nearest' }); } };
  const render = fit => { if (!map) init(); if (sel >= days.length) sel = -1; tabs(); side.innerHTML = mode === 'add' ? addView() : mode === 'draft' ? draftView() : sel < 0 ? overview() : dayView(); drawMap(fit); setRange(); const n = $('days'), b = n.querySelector('[aria-pressed=true]'); if (b) n.scrollLeft = b.offsetLeft - n.offsetLeft - n.clientWidth / 2 + b.clientWidth / 2; };
  const shift = v => { const i = plan[sel].findIndex(x => x.id === open), j = i + v; if (j < 0 || j >= plan[sel].length) return; commit(() => { const p = plan[sel];[p[i], p[j]] = [p[j], p[i]]; }); };
  const sortDays = L => { let a = 0, b = 0; const N = plan.map((p, i) => L.includes(i) ? Engine.order(days[i], p) : p); L.forEach(i => { a += sims[i].move; b += Engine.sim(days[i], N[i]).move; }); if (N.every((p, i) => p === plan[i])) return toast('이미 가장 좋은 순서입니다.'); commit(() => plan = N, `순서를 바꿨습니다. 이동 ${dur(a)}에서 ${dur(b)}(으)로 바뀝니다.`); };
  Object.assign(act, {
    add() { mode = 'add'; draft = null; render(false); extra.clearLayers(); D.wish.filter(w => !inPlan(w.id)).forEach(w => L.marker([w.la, w.lo], { icon: pin('+', '', 'w', 24), title: w.n }).on('click', () => choose({ ...w })).addTo(extra)); side.scrollTop = 0; },
    close() { mode = 'plan'; draft = null; picking = false; document.body.classList.remove('pick'); extra.clearLayers(); render(); },
    useq() { const n = $('q').value.trim(), p = coord($('qp').value); if (!p) return msg('좌표를 읽을 수 없습니다. "이름으로 위치 찾기"나 "지도에서 찍기"를 써 보세요.'); choose({ n: n || '새 장소', ...p }); },
    pick() { picking = !picking; document.body.classList.toggle('pick', picking); msg(picking ? '지도에서 위치를 눌러 주세요.' : ''); },
    async find(b) { const q = $('q').value.trim(); if (!q) return msg('이름을 적어 주세요.'); b.disabled = true; msg('찾는 중입니다.'); try { const L = await geocode(q); msg(L.length ? '' : '찾지 못했습니다. 현지 이름으로 적어 보세요.'); $('hits').innerHTML = L.map((x, i) => `<button class="r" data-hit="${i}">${esc(x.n)}<small>${esc(x.addr)}</small></button>`).join('') + GEO; hits = L; } catch { msg('위치 찾기 서비스에 연결하지 못했습니다.'); } b.disabled = false; },
    order: () => sortDays([sel]), orderall: () => sortDays(days.map((_, i) => i)), up: () => shift(-1), down: () => shift(1),
    rm() { const s = cur(); commit(() => { plan[sel] = plan[sel].filter(x => x.id !== s.id); open = null; }, `${s.n}을(를) 뺐습니다.`); },
    mv() { const s = cur(), i = sel; commit(() => { plan[i] = plan[i].filter(x => x.id !== s.id); open = null; }); choose({ ...s, nt: s.nt || 0, tm: undefined, via: undefined }); toast(`${s.n}을(를) 뺐습니다. 새 자리를 골라 주세요.`, true); },
    warnok() { edit(D => { delete D.warn; }); },
    dayset() { const d = D.days[sel]; form('이날 설정', [['t', '제목', 'text', { full: 1 }], ['area', '지역'], ['mode', '기본 이동 수단', 'sel', { of: [['', '여행 전체 설정'], ['car', '차'], ['transit', '대중교통·도보']] }], ['start', '출발 시각', 'time', { req: 1 }], ['end', '늦어도 끝나는 시각', 'time', { req: 1 }]], { ...d, start: tm(d.start), end: tm(d.end) }, v => { const a = mins(v.start), b = mins(v.end); edit(D => Object.assign(D.days[sel], { t: v.t, area: v.area, mode: v.mode || undefined, start: a, end: b <= a ? b + 1440 : b })); }); },
    info() {
      const s = cur(), i = sel; if (s.slot) return form('체크인', [['at', '이 시각 이후', 'time'], ['d', '머무는 시간(분)', 'number'], ['note', '메모', 'area']], { ...s, at: tm(s.at) }, v => { edit(D => { const x = by(D.plan[i], s.id); x.d = Math.max(5, v.d); x.note = v.note; const a = mins(v.at); a == null ? delete x.at : x.at = a; }); });
      form('장소 고치기', [['n', '이름', 'text', { req: 1 }], ['ja', '현지 이름'], ['k', '종류', 'sel', { of: Object.keys(KIND).filter(k => k !== 'stay').map(k => [k, KIND[k]]) }], ['d', '머무는 시간(분)', 'number'], ['at', '이 시각 이후 시작', 'time'], ['by', '늦어도 도착', 'time'], ['open', '여는 시각', 'time'], ['close', '닫는 시각', 'time'], ['cost', `비용 전체(${D.cur.code})`, 'number'], ['via', '여기까지 이동', 'sel', { of: [['', '자동'], ...Object.entries(MODE)] }], ['tm', '이동 시간(분), 비우면 자동', 'number'], ['st', '예약 상태', 'sel', { of: ['', '예약필요', '예약권장', '확인필요', '예약완료'] }], ['pos', '위치: 구글 지도 주소나 좌표', 'text', { full: 1 }], ['note', '메모', 'area']], { ...s, at: tm(s.at), by: tm(s.by), open: tm(s.open), close: tm(s.close), pos: `${s.la}, ${s.lo}`, tm: s.tm || '' }, v => {
        const p = coord(v.pos); if (!p) return '위치를 읽을 수 없습니다. 좌표를 "34.99, 135.78"처럼 적어 주세요.';
        edit(D => { const x = by(D.plan[i], s.id); Object.assign(x, { n: v.n, ja: v.ja, k: v.k, d: Math.max(5, v.d), cost: v.cost, st: v.st, note: v.note }); if (x.la !== p.la || x.lo !== p.lo) Object.assign(x, p, { ok: 1 }); ['at', 'by', 'open', 'close'].forEach(k => { const t = mins(v[k]); t == null ? delete x[k] : x[k] = t; }); if (x.close != null && x.open != null && x.close <= x.open) x.close += 1440; v.via ? x.via = v.via : delete x.via; if (v.tm) { x.tm = v.tm; delete x.pv; } else delete x.tm; });
      });
    },
    table() { const o = [['날짜', '시작', '끝', '장소', '현지 이름', '종류', '이동', '이동(분)', '메모', '예약', `비용(${D.cur.code})`, '위도', '경도']]; days.forEach((d, i) => sims[i].rows.forEach(r => o.push([lab(d), hm(r.st), hm(r.en), r.s.n, r.s.ja || '', KIND[r.s.k], MODE[r.leg.mode] || '', r.leg.min, r.s.note || '', r.s.st || '', r.s.cost || 0, r.s.la, r.s.lo]))); copy(o.map(r => r.map(c => String(c).replace(/[\t\n]/g, ' ')).join('\t')).join('\n')).then(ok => toast(ok ? '복사했습니다. 스프레드시트에 붙여 넣으세요.' : '복사하지 못했습니다.')); }
  });
  let hits = [];
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !map) return; const d = b.dataset;
    if (d.day) go(+d.day); else if (d.stop) openStop(d.stop); else if (d.wish) choose({ ...by(D.wish, d.wish) }); else if (d.hit) choose({ n: $('q').value.trim() || hits[d.hit].n, ja: hits[d.hit].n, la: hits[d.hit].la, lo: hits[d.hit].lo, ok: 1 });
    else if (d.put) { const o = opts[d.put], s = { ...draft }; delete s.only; mode = 'plan'; draft = null; extra.clearLayers(); sel = o.day; open = null; commit(() => plan[o.day].splice(o.pos, 0, s), `${lab(days[o.day])} ${hm(o.row.st)}에 넣었습니다.`); $('s-' + s.id)?.scrollIntoView({ block: 'center' }); }
  });
  document.addEventListener('change', e => { if (mode === 'draft' && /^d[kdocya]$/.test(e.target.id)) { let c = mins($('dc').value); const o = mins($('do').value); if (c != null && o != null && c <= o) c += 1440; Object.assign(draft, { k: $('dk').value, d: Math.max(5, +$('dd').value || 30), open: o, close: c, at: mins($('da').value), only: $('dy').value === '' ? undefined : +$('dy').value }); $('opts').innerHTML = optsHtml(); } });
  return { render: f => { if (map) map.invalidateSize(); render(f); }, reset() { sel = -1; open = null; mode = 'plan'; if (map) { extra.clearLayers(); drawLand(); } else { init(); drawLand(); } }, go };
})();
/* 구글 지도 주소나 "위도, 경도"에서 좌표를 읽는다 */
const coord = t => { t = String(t || ''); const m = t.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/) || t.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || t.match(/(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{1,3}\.\d+)/); if (!m) return null; const la = +m[1], lo = +m[2]; return Math.abs(la) <= 85 && Math.abs(lo) <= 180 ? { la, lo } : null; };
/* 이름으로 위치 찾기(Nominatim). 사용자가 누를 때만, 1초에 한 번 넘지 않게 */
const GEO = `<p class="sub">위치 검색: ${ext('https://nominatim.org/', 'Nominatim')} © ${ext('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}. ${ext('https://operations.osmfoundation.org/policies/nominatim/', '이용 규칙')}에 따라 한 곳씩만 찾습니다.</p>`;
let geoAt = 0; const geoC = {}; const geocode = async q => { if (geoC[q]) return geoC[q]; const w = geoAt + 1200 - Date.now(); geoAt = Date.now() + Math.max(0, w); if (w > 0) await new Promise(r => setTimeout(r, w)); const c = plan.flat()[0] || D.arr, r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=ko&viewbox=${[c.lo - 3, c.la + 3, c.lo + 3, c.la - 3].join()}&q=${encodeURIComponent(q)}`); if (!r.ok) throw r.status; return geoC[q] = (await r.json()).map(x => ({ n: x.name || q, addr: x.display_name, la: +(+x.lat).toFixed(5), lo: +(+x.lon).toFixed(5) })); };
