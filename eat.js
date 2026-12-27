/* 끼니마다 여러 식당을 후보로 두고 그날 고른다. 후보는 장소의 alts에, 같은 도시에서 여러 끼를 먹으면 pool 이름으로 묶어 함께 쓴다 */
const Eat = (() => {
  const F = ['oid', 'n', 'ja', 'la', 'lo', 'd', 'note', 'menu', 'yen', 'by', 'open', 'close', 'off', 'dates', 'shut', 'min', 'st', 'user', 'must', 'ky', 'tb', 'tn', 'gg', 'gn', 'uniq'];
  const take = s => { const o = {}; F.forEach(k => { if (s[k] !== undefined) o[k] = s[k]; }); o.id = s.oid || 'x' + s.id; return o; };
  const wear = (s, o) => { const n = { ...s }; F.forEach(k => { if (o[k] !== undefined) n[k] = o[k]; else delete n[k]; }); n.oid = o.id; return n; };
  const meals = pool => plan.flatMap((p, i) => p.filter(s => s.pool === pool).map(s => ({ s, i })));
  const shutOn = (o, d) => (o.off || []).includes(d.dow) || (o.shut || []).includes(d.date) || (o.dates || []).length > 0 && !o.dates.includes(d.date);
  /* 같은 도시의 다른 끼니에 있는 후보까지 모은다. 지금 고른 곳이 맨 앞 */
  const list = s => {
    const L = [], seen = new Set([s.n]), add = (o, at) => { if (!seen.has(o.n)) { seen.add(o.n); L.push({ o, at }); } }, M = s.pool ? meals(s.pool).filter(x => x.s.id !== s.id) : [];
    M.forEach(x => add(take(x.s), x)); (s.alts || []).forEach(o => add(o)); M.forEach(x => (x.s.alts || []).forEach(o => add(o)));
    return L;
  };
  const has = s => s.k === 'food' && list(s).length > 0;
  /* 그 식당으로 바꿔 하루를 다시 계산해 새로 생기는 문제를 본다 */
  const test = (i, s, o) => { const r = Engine.sim(days[i], plan[i].map(x => x.id === s.id ? wear(s, o) : x)), b = sims[i]; return { r, row: r.rows.find(x => x.s.id === s.id), bad: r.bad.filter(x => !b.bad.some(y => y.id === x.id && y.m === x.m)) }; };
  const score = o => `<span class="sc">${o.tb ? `<span>타베로그 <b>${o.tb.toFixed(2)}</b>${o.tn ? ` (${o.tn.toLocaleString()})` : ''}</span>` : ''}${o.gg ? `<span>구글 <b>${o.gg.toFixed(1)}</b>${o.gn ? ` (${o.gn.toLocaleString()})` : ''}</span>` : '<span>구글 평점 미확인</span>'}</span>`;
  const hours = o => [o.open != null || o.close != null ? `${o.open != null ? hm(o.open) : ''}~${o.close != null ? hm(o.close) : ''}` : '영업시간 확인 필요', o.off?.length ? `${[...o.off].sort((a, b) => (a || 7) - (b || 7)).map(w => WK[w]).join('·')} 휴무` : ''].filter(Boolean).join(', ');
  const free = (o, M) => M.filter(x => !shutOn(o, days[x.i]));
  /* 이날만 되는 곳: 자료에 이유가 적혀 있거나, 머무는 날 가운데 하루만 여는 곳 */
  const uniq = (o, s) => { if (o.uniq) return o.uniq; if (!s.pool) return ''; const M = meals(s.pool), k = [...new Set(M.map(x => x.i))], f = [...new Set(free(o, M).map(x => x.i))]; return k.length > 1 && f.length === 1 ? `머무는 동안 ${lab(days[f[0]])}에만 엽니다` : ''; };
  const badge = (s, o = s) => uniq(o, s) ? '<span class="only">이날만</span>' : '';
  const dayChips = (o, s) => { const M = s.pool ? meals(s.pool) : []; return M.length > 1 ? `<span class="dc">${M.map(x => { const c = shutOn(o, days[x.i]); return `<span class="${c ? 'x' : ''}">${lab(days[x.i])} ${c ? '휴무' : '가능'}</span>`; }).join('')}</span>` : ''; };
  const map = o => link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.ja || o.la + ',' + o.lo)}`, '구글 지도');
  const card = (s, i, o, at, k) => {
    const on = k < 0, d = days[i], t = on ? null : test(i, s, o), shut = shutOn(o, d), u = uniq(o, s), other = at && days[at.i];
    const msg = on ? '' : shut ? `<span class="err">이날(${lab(d)})은 휴무입니다</span>` : t.bad.length ? `<span class="err">${esc(t.bad.map(b => (b.id === s.id || b.id === '_end' ? '' : (plan[i].find(x => x.id === b.id)?.n || '') + ': ') + b.m).join(', '))}</span>` : `<span class="sub">${hm(t.row.st)} 시작, 하루 끝 ${hm(t.r.end)}</span>`;
    return `<div class="al ${on ? 'on' : ''} ${shut ? 'sh' : ''}"><div><strong>${esc(o.n)}</strong>${o.ky ? `<span class="ky">${esc(o.ky)}</span>` : ''}${u ? '<span class="only">이날만</span>' : ''}</div>${score(o)}
      <span class="sub">${esc([o.menu, o.yen ? `2인 약 ¥${o.yen.toLocaleString()}` : '', hours(o), o.st].filter(Boolean).join('. '))}</span>${o.note && !on ? `<span class="sub">${esc(o.note)}</span>` : ''}${u ? `<span class="why">${esc(u)}</span>` : ''}${dayChips(o, s)}${other ? `<span class="sub">${lab(other)}에 골라 둔 곳입니다. 고르면 두 날이 서로 바뀝니다.</span>` : ''}${msg}
      <div class="ab">${on ? '<b class="ok">지금 고른 곳</b>' : `<button data-a="eat" data-id="${esc(s.id)}" data-o="${esc(o.id)}">${shut || t.bad.length ? '그래도 선택' : '여기로 선택'}</button>`}${map(o)}</div></div>`;
  };
  const view = s => {
    const i = plan.findIndex(p => p.some(x => x.id === s.id)); if (i < 0 || !has(s)) return ''; const d = days[i], M = s.pool ? meals(s.pool) : [];
    const rank = ({ o, at }) => shutOn(o, d) ? 3 : test(i, s, o).bad.length ? 2 : at ? 1 : 0, L = list(s).map(x => ({ ...x, r: rank(x) })).sort((a, b) => a.r - b.r || !!uniq(b.o, s) - !!uniq(a.o, s));
    return `<div class="als"><h3>이 끼니에 갈 수 있는 곳 ${L.length + 1}곳</h3><p class="sub">${M.length > 1 ? `이 도시에서 ${M.length}끼를 먹어 후보를 함께 씁니다. 어느 날이든 고를 수 있고 휴무일만 피하면 됩니다. ` : ''}그날 컨디션에 맞춰 고르면 시간이 다시 계산됩니다.</p>${card(s, i, take(s), null, -1)}${L.map((x, k) => card(s, i, x.o, x.at, k)).join('')}
      <p class="sub">평점은 2026년 12월에 확인한 값입니다. 구글 평점은 여행 사이트에 실린 값이라 지금과 조금 다를 수 있습니다.</p></div>`;
  };
  const choose = b => {
    const i = plan.findIndex(p => p.some(x => x.id === b.dataset.id)), s = plan[i]?.find(x => x.id === b.dataset.id), hit = s && list(s).find(x => x.o.id === b.dataset.o); if (!hit) return; const { o, at } = hit, old = take(s);
    const keep = (x, now, was) => [...(x.alts || []).filter(y => y.n !== now.n && y.n !== was.n), was];
    edit(D => {
      const put = (k, id, n) => { plan[k] = plan[k].map(x => x.id === id ? n : x); };
      put(i, s.id, { ...wear(s, o), alts: at ? (s.alts || []).filter(y => y.n !== o.n) : keep(s, o, old) });
      if (at) put(at.i, at.s.id, { ...wear(at.s, old), alts: (at.s.alts || []).filter(y => y.n !== old.n) });
      D.plan = Resolve.back(D, plan);
    }, `${lab(days[i])} 식당을 ${o.n}(으)로 바꿨습니다.${at ? ` ${lab(days[at.i])}은 ${old.n}입니다.` : ''}${/예약/.test(old.st || '') && !at ? ` ${old.n}을(를) 예약했다면 취소하세요.` : ''}${/예약|전화/.test(o.st || '') ? ' 예약이나 전화 확인이 필요한 곳입니다.' : ''}`);
    document.getElementById('s-' + s.id)?.scrollIntoView({ block: 'nearest' });
  };
  /* 전체 화면의 식사 한눈에 보기 */
  const table = () => {
    const R = plan.flatMap((p, i) => p.filter(has).map(s => ({ s, i }))); if (!R.length) return '';
    const u = plan.flatMap((p, i) => p.filter(s => s.k === 'food' && (has(s) || s.uniq)).map(s => ({ s, i }))).flatMap(({ s, i }) => [take(s), ...list(s).filter(x => !x.at).map(x => x.o)].filter(o => uniq(o, s) && !shutOn(o, days[i])).map(o => ({ o, s, i }))), once = [...new Map(u.map(x => [x.o.n, x])).values()];
    return `<h3 class="eh">식사 고르기</h3><p class="sub">끼니마다 후보를 여러 곳 넣어 두었습니다. 눌러서 그날 바꾸면 됩니다.</p>${R.map(({ s, i }) => `<button class="em" data-eat="${esc(s.id)}" data-i="${i}" style="--c:${COL[i]}"><span>${lab(days[i])}<small>${hm(sims[i].rows.find(r => r.s.id === s.id).st)}</small></span><span><b>${esc(s.n)}</b>${badge(s)}<small>${esc([s.ky, `다른 후보 ${list(s).length}곳`].filter(Boolean).join(', '))}</small></span></button>`).join('')}
      ${once.length ? `<h3 class="eh">그날이 아니면 못 먹는 곳</h3><ul class="eu">${once.map(({ o, s, i }) => `<li><b>${lab(days[i])} ${esc(o.n)}</b> <span class="sub">${esc(uniq(o, s))}</span></li>`).join('')}</ul>` : ''}`;
  };
  const tag = s => { const n = s.k === 'food' ? list(s).length : 0; return badge(s) + (n ? `<span class="cnt">후보 ${n + 1}곳</span>` : ''); };
  return { F, view, choose, table, tag, score, list };
})();
