/* 장소 카드: 실제 사진(위키백과·위키미디어 공용), 구글 지도(평점), 로드뷰. trip-maker 저장소의 look.js를 옮겨 온 것이다.
   구글 평점과 사진은 구글 화면 안에서만 보여 준다. 값을 읽어 오거나 저장하지 않는다 */
const Look = (() => {
  const busy = {}, K = { 1: 'photo', 2: 'map', 3: 'road' }; let tab = LS.get('look') || 'photo', now = null, turn = 0;
  /* 위키 검색은 한 번에 하나씩만 부른다. 바쁘다는 답(오류인데 200으로 올 때도 있다)이면 알려 준 만큼 쉬었다 다시 하고, 그래도 안 되면 1분 동안 부르지 않는다 */
  let line = Promise.resolve(), rest = 0; const wait = ms => new Promise(r => setTimeout(r, ms));
  const get = (h, q) => { const run = async () => { for (let k = 0; ; k++) { if (Date.now() < rest) throw Error('쉬는 중'); let r = null, o = null; try { r = await fetch(`https://${h}/w/api.php?` + new URLSearchParams({ origin: '*', format: 'json', formatversion: 2, maxage: 86400, smaxage: 86400, action: 'query', ...q })); o = r.ok ? await r.json() : null; } catch { } if (o && !o.error) return o.query || {}; if (r && r.status !== 429 && r.status < 500 && !/busy|maxlag|ratelimit|readonly/.test(o?.error?.code || '')) throw Error(o?.error?.code || r.status); if (k) { rest = Date.now() + 6e4; throw Error(o?.error?.code || r?.status || '연결 안 됨'); } await wait(Math.min(20, +r?.headers.get('retry-after') || 3) * 1000 + 300); } }; const p = line.then(run); line = p.catch(() => { }).then(() => wait(120)); return p; };
  const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)|（.*?）/g, '').replace(/(산책|구경|관람|방문|체험|야경|점심|저녁|아침|둘러보기|전망)$/g, '').replace(/[\s·'’".,\-_]/g, '');
  const same = (t, names) => { t = norm(t); return t.length > 1 && names.some(n => n.length > 1 && (t === n || t.includes(n) || n.includes(t) && t.length >= n.length * .6)); };
  const lang = s => /[\u3040-\u30ff]/.test(s) ? 'ja' : /[\u4e00-\u9fff]/.test(s) ? (['TWD', 'CNY', 'HKD', 'MOP'].includes('JPY') ? 'zh' : 'ja') : /[\u0e00-\u0e7f]/.test(s) ? 'th' : /[\u0400-\u04ff]/.test(s) ? 'ru' : /[\u0370-\u03ff]/.test(s) ? 'el' : /[\u0600-\u06ff]/.test(s) ? 'ar' : ({ VND: 'vi', TRY: 'tr', CZK: 'cs', HUF: 'hu', PLN: 'pl', IDR: 'id' }['JPY'] || 'en');
  const txt = h => new DOMParser().parseFromString(String(h || ''), 'text/html').body.textContent.trim().replace(/\s+/g, ' ').slice(0, 80);
  const pic = p => { const i = p.imageinfo?.[0], m = i?.extmetadata || {}, u = i?.thumburl || i?.url; if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(u || '') || !/\.(jpe?g|png|webp)/i.test(u) || i.width < 500 || !m.LicenseShortName) return null; return { u: u.split('?')[0], w: i.width, h: i.height, by: txt(m.Artist?.value) || '작가 미상', lic: txt(m.LicenseShortName.value), pg: /^https:\/\/commons\.wikimedia\.org\//.test(i.descriptionurl || '') ? i.descriptionurl : 'https://commons.wikimedia.org/' }; };
  const INFO = { prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: 960, iiextmetadatafilter: 'Artist|LicenseShortName' };
  const keyOf = s => [norm(s.ja || s.n), (+s.la).toFixed(3), (+s.lo).toFixed(3)].join('|'), got = s => { const c = LS.get('pho', {})[keyOf(s)]; return c && Date.now() - c.at < (c.L.length ? 30 : 3) * 864e5 ? c : null; };
  const put = O => { const C = LS.get('pho', {}); Object.assign(C, O); const k = Object.keys(C); if (k.length > 300) k.sort((a, b) => C[a].at - C[b].at).slice(0, 100).forEach(x => delete C[x]); LS.set('pho', C); };
  const file = t => String(t || '').replace(/^[^:]*:/, '').replace(/_/g, ' '), bare = s => String(s || '').replace(/\s*[(（].*?[)）]/g, '').replace(/\s*(산책|구경|관람|방문|체험|야경|점심|저녁|아침|둘러보기|전망)$/, '').replace(/[|#<>[\]{}]/g, '').trim();
  /* 문서의 대표 사진. 좌표가 3km 안이거나, 좌표가 없으면 현지 이름이 똑같을 때만 믿는다 */
  const lead = (s, t, g, c, title) => {
    const m = String(g?.source || '').split('?')[0].match(/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?(\w\/\w\w)\/([^/]+)/);
    if (!m || !/\.(jpe?g|png|webp)$/i.test(m[2]) || g.width < 500 || !(c ? Engine.km([+s.la, +s.lo], [c.lat, c.lon]) < 3 : t.length > 2 && title === s.ja)) return null;
    const f = decodeURIComponent(m[2]), W = g.width > 960 ? 960 : 500; return { u: g.width > W ? `https://thumb.wikimedia.org/wikipedia/commons/thumb/${m[1]}/${m[2]}/${W}px-${m[2]}` : `https://upload.wikimedia.org/wikipedia/commons/${m[1]}/${m[2]}`, w: g.width, h: g.height, f, by: '', lic: '', pg: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(f) };
  };
  const one = async (s, l, t) => {
    const ask = () => { if (Date.now() < rest) throw Error('쉬는 중'); return fetch(`https://${l}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`); }; let r = await ask(); if (r.status === 429) { await wait(Math.min(20, +r.headers.get('retry-after') || 5) * 1000 + 300); r = await ask(); if (r.status === 429) rest = Date.now() + 6e4; }
    if (r.status === 404) return null; if (!r.ok) throw Error(r.status); const o = await r.json(); return o.type === 'standard' ? lead(s, t, o.originalimage, o.coordinates, o.title) : null;
  };
  /* 여러 곳을 말별로 묶어 한 번에 묻는다(40곳에 요청 하나). 그것이 막히면 앞의 몇 곳만 요약 주소로 하나씩 묻는다 */
  const direct = async S => {
    const F = new Map(), try3 = s => [[lang(s.ja || ''), s.ja], [lang(s.ja || ''), bare(s.ja)], ['ko', bare(s.n)]].filter(([, t]) => String(t || '').length > 1 && !/[|#<>[\]{}]/.test(t)), Q = {}; let bad = 0;
    S.forEach(s => try3(s).forEach(([l, t]) => { const M = Q[l] ||= new Map(); M.has(t) ? M.get(t).push(s) : M.set(t, [s]); }));
    for (const l of Object.keys(Q).sort((a, b) => (a === 'ko') - (b === 'ko'))) { const T = [...Q[l].keys()].filter(t => Q[l].get(t).some(s => !F.has(s))); for (let i = 0; i < T.length; i += 40) try {
      const q = await get(l + '.wikipedia.org', { titles: T.slice(i, i + 40).join('|'), redirects: 1, prop: 'pageimages|coordinates', piprop: 'original', pilimit: 50, colimit: 50 }), go = new Map([...(q.normalized || []), ...(q.redirects || [])].map(x => [x.from, x.to])), P = new Map((q.pages || []).map(p => [p.title, p]));
      T.slice(i, i + 40).forEach(t => { let n = t; for (let k = 0; k < 3 && go.has(n); k++) n = go.get(n); const p = P.get(n); if (p?.original) Q[l].get(t).forEach(s => { const x = !F.has(s) && lead(s, t, p.original, p.coordinates?.[0], p.title); if (x) F.set(s, x); }); });
    } catch (e) { bad++; console.warn('photo', l, e.message); } }
    if (bad) for (const s of S.filter(s => !F.has(s)).slice(0, 6)) { const [l, t] = try3(s)[0] || []; if (!t) continue; try { const x = await one(s, l, t); if (x) F.set(s, x); } catch { break; } }
    await credit([...F.values()]); return { F, bad };
  };
  /* 찍은 사람과 이용 조건을 채운다. 못 받으면 원본 페이지로 가는 링크만 보여 준다 */
  const credit = async X => { X = X.filter(x => x.f && !x.lic); for (let i = 0; i < X.length; i += 30) try { const q = await get('commons.wikimedia.org', { titles: X.slice(i, i + 30).map(x => 'File:' + x.f.replace(/_/g, ' ')).join('|'), ...INFO }); const P = new Map((q.pages || []).map(p => [file(p.title), pic(p)])); X.forEach(x => { const y = P.get(x.f.replace(/_/g, ' ')); if (y) { x.by = y.by; x.lic = y.lic; } }); } catch (e) { console.warn('photo credit', e.message); } };
  const who = p => p.lic ? `사진: ${ext(p.pg, esc(p.by))}, ${esc(p.lic)}` : `사진: ${ext(p.pg, '위키미디어 공용 (작가·이용 조건)')}`;
  /* 여행에 나오는 곳을 한꺼번에 찾아 둔다 */
  const warm = S => { const N = S.filter(s => !got(s) && !busy[keyOf(s)]); if (!N.length) return Promise.resolve(); const p = direct(N).then(({ F, bad }) => { const O = {}; N.forEach(s => { const x = F.get(s); if (x) O[keyOf(s)] = { at: Date.now(), L: [x], d: 1 }; else if (!bad) miss.add(keyOf(s)); }); put(O); }).finally(() => N.forEach(s => delete busy[keyOf(s)])); N.forEach(s => busy[keyOf(s)] = p); return p; }, miss = new Set(), more = {};
  /* 한 곳의 사진. 문서를 못 찾았으면 그 자리의 문서, 그 자리에서 찍힌 사진 순서로 본다. 다른 곳의 사진을 보여 주느니 비워 둔다. 못 받아 온 것(null)과 없는 것([])을 가른다 */
  const find = async (s, all) => {
    const key = keyOf(s); if (busy[key]) await busy[key].catch(() => { }); let c = got(s); if (!c && !miss.has(key)) { await warm([s]).catch(() => { }); c = got(s); } if (c && (!all || !c.d)) return c.L;
    return more[key] ||= (async () => {
      const names = [norm(s.ja), norm(s.n)].filter(Boolean); let bad = !c && !miss.has(key) ? 1 : 0, L = c?.L || []; const no = e => { bad++; console.warn('photo', e.message); return {}; };
      if (!L.length) { const l = lang(s.ja || ''), h = l + '.wikipedia.org', q = await get(h, { generator: 'geosearch', ggscoord: `${+s.la}|${+s.lo}`, ggsradius: 1500, ggslimit: 50, prop: 'pageimages', piprop: 'name', pilimit: 50 }).catch(no), f = (q.pages || []).filter(p => p.pageimage && same(p.title, names)).sort((a, b) => names.includes(norm(b.title)) - names.includes(norm(a.title)) || a.index - b.index)[0]?.pageimage; if (f) L = ((await get(h, { titles: 'File:' + f, ...INFO }).catch(no)).pages || []).map(pic).filter(Boolean); }
      if (all || !L.length) { const near = await get('commons.wikimedia.org', { generator: 'search', gsrnamespace: 6, gsrlimit: 6, gsrsearch: `"${(s.ja || s.n).replace(/["():]/g, ' ').trim()}" nearcoord:2km,${+s.la},${+s.lo} filetype:bitmap`, ...INFO }).catch(no); L = [...L, ...(near.pages || []).sort((a, b) => a.index - b.index).map(pic)].filter(Boolean).filter((p, i, A) => A.findIndex(y => y.pg === p.pg) === i).slice(0, 4); }
      if (!bad) put({ [key]: { at: Date.now(), L } }); return L.length || !bad ? L : null;
    })().finally(() => delete more[key]);
  };
  const frame = u => `<iframe title="구글 지도" src="${esc(u)}" loading="eager" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" allow="fullscreen"></iframe>`;
  const mapU = s => `https://www.google.com/maps?${new URLSearchParams({ q: [s.ja || s.n, s.addr].filter(Boolean).join(' '), ll: `${+s.la},${+s.lo}`, z: 16, hl: 'ko', output: 'embed' })}`, roadU = s => `https://www.google.com/maps?${new URLSearchParams({ layer: 'c', cbll: `${+s.la},${+s.lo}`, cbp: '11,0,0,0,0', hl: 'ko', output: 'svembed' })}`;
  const roadL = s => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${+s.la},${+s.lo}`;
  const media = async () => {
    const s = now, my = ++turn, m = $('lk-m'); if (!s || !m) return; document.querySelectorAll('#card [data-look]').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === tab)); const cap = t => { if ($('lk-c')) $('lk-c').innerHTML = t; };
    if (!navigator.onLine) { m.innerHTML = '<p class="nil">인터넷에 연결되면 사진과 지도가 나옵니다.</p>'; return cap(''); }
    if (tab === 'map') { m.innerHTML = frame(mapU(s)); return cap(`평점과 후기는 구글 지도 화면입니다. ${ext(gmap(s), '크게 보기')}`); } if (tab === 'road') { m.innerHTML = frame(roadU(s)); return cap(`이 위치에서 가장 가까운 로드뷰입니다. ${ext(roadL(s), '크게 보기')}`); }
    m.innerHTML = '<div class="shim"></div>'; cap('사진을 찾는 중입니다.'); const quick = got(s)?.L; let L = quick?.length ? quick : await Promise.race([find(s).catch(() => null), wait(7000).then(() => null)]); if (my !== turn || !$('lk-m')) return;
    if (!L?.length) { m.innerHTML = frame(mapU(s)); return cap(`${L ? '공개된 사진이 없어' : '사진을 불러오지 못해'} 구글 지도를 보여 드립니다. ${ext(gmap(s), '크게 보기')}`); }
    m.innerHTML = L.map((p, i) => `<img src="${esc(p.u)}" alt="${esc(s.n)}" class="${i ? '' : 'on'}" referrerpolicy="no-referrer">`).join(''); let i = 0; const put = () => cap(who(L[i]) + (L[i].lic ? ', 위키미디어 공용' : '')); put();
    const I = [...m.children]; I.forEach((e, n) => e.onerror = () => { if (e.src.includes('//thumb.')) return void (e.src = e.src.replace('//thumb.', '//upload.')); e.dataset.bad = 1; if (n === i) step(); }); const step = () => { if (my !== turn) return; const g = I.map((_, n) => (i + 1 + n) % I.length).find(n => !I[n].dataset.bad); if (g === undefined) { m.innerHTML = '<p class="nil">사진을 불러오지 못했습니다.</p>'; return; } I[i].classList.remove('on'); i = g; I[i].classList.add('on'); put(); };
    if (L.length > 1) { const t = setInterval(() => my === turn && m.isConnected ? step() : clearInterval(t), 3200); }
  };
  const hide = () => { now = null; turn++; const c = $('card'); if (c && !c.hidden) { c.hidden = true; c.innerHTML = ''; } };
  const open = (s, head) => { const c = $('card'); if (!c) return; if (now && now.id === s.id && now.la === s.la && !c.hidden) return; now = s; c.hidden = false;
    c.innerHTML = `<div id="lk-m"></div><div class="lkb"><p class="lkh">${esc(head || '')}</p><h3>${esc(s.n)}</h3>${s.ja && s.ja !== s.n ? `<p class="sub">${esc(s.ja)}</p>` : ''}${s.menu || s.note ? `<p class="lkn">${esc([s.menu, s.note].filter(Boolean).join('. '))}</p>` : ''}<div class="lkt" role="group" aria-label="보기 고르기"><button data-look="photo">사진</button><button data-look="map">지도·평점</button><button data-look="road">로드뷰</button></div><p class="sub" id="lk-c"></p></div><button id="lk-x" data-a="lookx" aria-label="닫기">×</button>`; media(); };
  /* 여행 화면의 배경 사진. 그날(또는 여행 전체) 가는 곳에서 가로로 큰 사진을 차례로 보여 준다 */
  const BG = { key: '', L: [], i: 0, t: 0, n: 0 }, big = p => { const W = innerWidth * Math.min(2, devicePixelRatio || 1) > 1300 ? 1920 : 1280; return p.w > W ? p.u.replace(/\/960px-(?=[^/]+$)/, `/${W}px-`) : p.u; };
  const cap = () => { const x = BG.L[BG.i], h = x && x.on ? `<b>${esc(x.s.n)}</b> ${who(x.p)}` : ''; document.querySelectorAll('.bgc').forEach(e => { if (e.innerHTML !== h) e.innerHTML = h; }); document.querySelectorAll('.bgp').forEach(e => { e.hidden = !h; e.style.backgroundImage = h ? `url("${x.p.u.replace(/["\\]/g, encodeURIComponent)}")` : ''; }); };
  const swap = async i => { const x = BG.L[i], my = ++BG.n, k = BG.key; if (!x || !$('bg')) return; const load = u => new Promise((y, n) => { const m = new Image(); m.referrerPolicy = 'no-referrer'; m.alt = ''; m.onload = () => y(m); m.onerror = n; m.src = u; }); let m; try { m = await load(big(x.p)).catch(() => load(x.p.u)).catch(() => load(x.p.u.replace('//thumb.', '//upload.'))); } catch { x.bad = 1; const g = BG.L.findIndex(y => !y.bad); return my === BG.n && g >= 0 ? swap(g) : undefined; }
    if (my !== BG.n || k !== BG.key || !$('bg')) return; BG.i = i; x.on = 1; const old = [...$('bg').children]; $('bg').append(m); void m.offsetWidth; m.className = 'on'; setTimeout(() => old.forEach(e => e.remove()), 1500); cap(); };
  const bg = (S, from = 0) => {
    const w = s => (s.out ? 2 : 0) + ({ sight: 2, culture: 2, shrine: 2 }[s.k] || 0), C = S.filter(s => !s.slot && s.k !== 'move' && s.k !== 'food' && Number.isFinite(s.la)).map((s, i) => [s, i]).sort((a, b) => w(b[0]) - w(a[0]) || a[1] - b[1]).map(x => x[0]).slice(0, 8), key = C.map(s => s.n + s.la).join('|'); cap();
    if (!key || !navigator.onLine) return; if (key === BG.key) { const n = BG.L.length; if (from !== BG.from && n > 1) { BG.from = from; swap(from % n); } return; }
    Object.assign(BG, { key, from, L: [], i: 0 }); clearInterval(BG.t); BG.n++;
    (async () => { await warm(S.filter(s => !s.slot && s.k !== 'move' && Number.isFinite(s.la))).catch(() => { }); for (const s of C) { const L = await find(s).catch(() => null); if (BG.key !== key) return; const p = (L || []).find(p => p.w >= 1200 && p.w > p.h * 1.15); if (p) { BG.L.push({ s, p }); if (BG.L.length === 1) swap(0); } } if (from && BG.L.length > 1) swap(from % BG.L.length); if (!BG.L.length && rest > Date.now()) setTimeout(() => { if (BG.key === key) { BG.key = ''; bg(S, from); } }, 65e3); })();
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches) BG.t = setInterval(() => { if (document.hidden || $('app').hidden || BG.L.length < 2) return; for (let k = 1; k < BG.L.length; k++) { const g = (BG.i + k) % BG.L.length; if (!BG.L[g].bad) return swap(g); } }, 16000);
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (!b) return; tab = b.dataset.look; LS.set('look', tab); media(); }); act.lookx = hide;
  return { open, hide, find, bg, get tab() { return tab; }, get on() { return !!now; } };
})();
