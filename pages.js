/* 일정 말고 다른 탭들: 이동·차량, 숙소, 예약, 지출, 관광·맛집, 쇼핑, 준비물 */
const PAGES = [['plan', '일정·지도'], ['move', '이동·차량'], ['stay', '숙소'], ['book', '예약'], ['money', '지출·정산'], ['food', '관광·맛집'], ['shop', '쇼핑'], ['prep', '준비물'], ['req', '요청함'], ['rev', '배포 이력']];
const CAT = ['항공', '숙박', '렌터카', '교통', '식비', '입장·체험', '쇼핑', '기타'];
let page = 'plan';
const by = (a, id) => a.find(x => x.id === id), rm = (o, k, id) => o[k] = o[k].filter(x => x.id !== id);
const toWon = y => y * D.rate / 100;
const carNow = () => by(D.car.opts, D.car.sel) || D.car.opts[0];
const kmAll = () => sims.reduce((a, s) => a + [...s.rows.map(r => r.leg), s.last].reduce((b, l) => b + (l.mode === 'car' ? l.km : 0), 0), 0);
const fuel = () => { const km = kmAll() * (1 + D.car.margin / 100); return { km, l: km / D.car.kml, yen: km / D.car.kml * D.car.gas }; };
const carSum = c => c.items.reduce((a, x) => a + (x.yen || 0), 0);
const optSum = (s, o) => (o.yen + (o.park || 0)) * s.nights;
/* 예상 비용(2인, 엔). 항공은 원화로 따로 */
const budget = () => {
  const b = Object.fromEntries(CAT.map(c => [c, 0])); b['항공'] = (D.air || 0) / D.rate * 100;
  D.stays.forEach(s => b['숙박'] += optSum(s, Resolve.hotel(D, s.id))); b['렌터카'] = carSum(carNow()) + fuel().yen;
  D.extra.forEach(x => b[CAT.includes(x.cat) ? x.cat : '기타'] += x.yen || 0);
  plan.flat().forEach(s => { b[s.k === 'food' ? '식비' : s.k === 'move' ? '교통' : '입장·체험'] += s.yen || 0; b['식비'] += s.food || 0; });
  b['쇼핑'] = D.shop.reduce((a, x) => a + (x.yen || 0), 0); return b;
};
const expYen = x => x.cur === 'won' ? x.amt / D.rate * 100 : x.amt;
const expWon = x => x.cur === 'won' ? x.amt : toWon(x.amt);
/* 사람별: 낸 돈, 쓴 돈, 정산액 */
const settle = () => {
  const paid = [0, 0], own = [0, 0]; D.exp.forEach(x => { const w = expWon(x); paid[+x.payer] += w; if (x.share === 'both') { own[0] += w / 2; own[1] += w / 2; } else own[+x.share] += w; });
  return { paid, own, net: paid[0] - own[0] };
};
const head = (t, lead, btn = '') => `<div class="ph"><div><h2>${t}</h2><p class="lead" style="margin:0">${lead}</p></div>${btn}</div>`;
const btn = (a, t, id = '', c = '') => `<button class="${c}" data-a="${a}" data-id="${esc(id)}">${t}</button>`;
const ed = (a, id) => btn(a, '고치기', id, 'ed');
const dl = L => `<dl class="dl">${L.map(([t, v, s, c]) => `<div><dt>${t}</dt><dd class="${c || ''}">${v}${s ? `<small>${s}</small>` : ''}</dd></div>`).join('')}</dl>`;
const stSel = (kind, id, v, L) => `<select class="sm" data-st="${kind}" data-id="${esc(id)}" aria-label="상태">${L.map(x => `<option ${x === (v || '') ? 'selected' : ''} value="${x}">${x || '-'}</option>`).join('')}</select>`;
const gdir = (a, b, w) => `https://www.google.com/maps/dir/?api=1&origin=${a.la},${a.lo}&destination=${b.la},${b.lo}&travelmode=${w ? 'walking' : 'driving'}`;

const RS = ['확인 전', '시키기', 'Claude 작업 중', '배포 대기', '보류', '반영됨'], RK = ['장소 추가', '장소 빼기', '시간·순서 변경', '숙소', '차량·이동', '쇼핑', '기타'];
const reqs = () => D.req || [], rday = x => x.day === '' || x.day == null ? '전체 일정' : lab(days[+x.day]), rdate = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
/* 제안을 지금 일정에 합쳤을 때 달라지는 점 */
const propView = x => {
  let N; try { N = Store.apply(D, x.prop); } catch { return { html: '<p class="err">제안 내용을 읽을 수 없습니다.</p>', bad: 1 }; }
  const nd = Resolve.days(N), np = Resolve.plan(N), ns = nd.map((d, i) => Engine.sim(d, np[i])); let h = '', bad = 0;
  nd.forEach((d, i) => {
    const a = sims[i].rows, b = ns[i].rows, L = [];
    b.forEach(r => { const o = a.find(y => y.s.id === r.s.id); if (!o) L.push(`<li><b class="ok">추가</b> ${hm(r.st)}~${hm(r.en)} ${esc(r.s.n)}</li>`); else if (o.s.n !== r.s.n) L.push(`<li><b>변경</b> ${esc(o.s.n)} → ${esc(r.s.n)}</li>`); else if (Math.abs(o.st - r.st) >= 1 || Math.abs(o.en - r.en) >= 1) L.push(`<li>${esc(r.s.n)} ${hm(o.st)}~${hm(o.en)} → ${hm(r.st)}~${hm(r.en)}</li>`); });
    a.forEach(r => { if (!b.some(y => y.s.id === r.s.id)) L.push(`<li><b class="no2">뺌</b> ${esc(r.s.n)}</li>`); });
    const nb = ns[i].bad.filter(y => !sims[i].bad.some(z => z.id === y.id && z.m === y.m)); bad += nb.length;
    if (L.length || nb.length) h += `<p><b>${lab(d)}</b> 운전 ${dur(sims[i].drive)} → ${dur(ns[i].drive)}</p><ul>${L.join('')}${nb.map(y => `<li class="err">${esc(np[i].find(s => s.id === y.id)?.n || '')} ${esc(y.m)}</li>`).join('')}</ul>`;
  });
  const other = { stays: '숙소', wish: '추천 후보', pack: '준비물', book: '예약', shop: '쇼핑 리스트', info: '쇼핑 정보', car: '차량', extra: '예상 비용', ryokan: '료칸 비교', days: '날짜 정보' }, ks = Object.keys(x.prop.m).filter(k => other[k] && JSON.stringify(N[k]) !== JSON.stringify(D[k]));
  const sum = p => p.flat().reduce((a, s) => a + (s.yen || 0) + (s.food || 0), 0), dy = sum(np) - sum(plan);
  return { bad, html: h + (ks.length ? `<p>그 밖에 바뀌는 탭: ${ks.map(k => other[k]).join(', ')}</p>` : '') + (dy ? `<p>식비·입장료 2인 ${dy > 0 ? '+' : '-'}${yen(Math.abs(dy))}</p>` : '') || '<p class="sub">지금 일정과 달라지는 것이 없습니다.</p>' };
};
const revs = () => [...(D.rev || [])].sort((a, b) => a.at - b.at).map((v, i) => ({ ...v, no: i + 1 })), kst = t => { const d = new Date(t + 9 * 36e5).toISOString(); return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)}`; };
const V = {
  rev() {
    const L = revs().reverse(), cnt = h => L.filter(v => v.how === h).length, day = s => lab(days.find(d => d.date === s) || { date: s });
    const tag = v => v.back ? '<span class="tag">되돌림</span>' : v.how === 'check' ? '<span class="tag u">크로스체크 통과</span>' : v.how === 'user' ? '<span class="tag">직접 승인</span>' : '<span class="tag">확인 없이 배포</span>';
    const sum = v => { const l = v.ch.days.flatMap(d => d.l.filter(t => !t.startsWith('시간:')).map(t => `${day(d.date)} ${t}`)); return l.slice(0, 2).join(', ') + (l.length > 2 ? ` 외 ${l.length - 2}건` : '') || (v.ch.days.length ? `${v.ch.days.map(d => day(d.date)).join(', ')} 시간 변경` : v.ch.etc.length ? v.ch.etc.join(', ') + ' 변경' : v.n); };
    return head('배포 이력', '요청함에서 배포할 때마다 무엇이, 어떤 절차로 바뀌었는지 자동으로 남습니다. 직접 고친 내용은 여기에 나오지 않습니다.') + (L.length ? dl([['최신', `Rev ${L[0].no}`, `${kst(L[0].at)} 배포`], ['크로스체크 통과', `${cnt('check')}건`], ['직접 승인', `${cnt('user')}건`, '문제를 알고 배포'], ['확인 없이 배포', `${cnt('direct')}건`]]) : '<p class="sub">아직 배포한 내용이 없습니다.</p>') +
      L.map((v, i) => `<details class="rv" ${i ? '' : 'open'}><summary><span><b>Rev ${v.no}</b> ${esc(sum(v))}<span class="sub">${kst(v.at)} 배포 ${tag(v)}</span></span></summary>
      <h3>요청</h3><p class="rt">${esc(D.people[+v.who] ?? '')}, ${esc(v.kind)}: ${esc(v.n)}</p>${v.reply ? `<p class="rt"><b>Claude 답변</b> ${esc(v.reply)}</p>` : ''}
      <h3>바뀐 내용</h3><div class="df">${v.ch.days.map(d => `<p><b>${day(d.date)}</b> 운전 ${dur(d.was)} → ${dur(d.now)}</p><ul>${d.l.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`).join('')}${v.ch.etc.length ? `<p>바뀐 탭: ${esc(v.ch.etc.join(', '))}</p>` : ''}</div>
      <h3>절차</h3><ol class="stp">${[...v.steps, ...(v.back ? [{ at: v.back, t: '되돌림' }] : [])].map(s => `<li><time>${s.at ? kst(s.at) : ''}</time><span><b>${esc(s.t)}</b>${s.note && s.note !== v.reply ? `<span class="sub">${esc(s.note)}</span>` : ''}</span></li>`).join('')}</ol>${v.md ? `<details><summary>원본 마크다운</summary><pre class="md">${esc(v.md)}</pre></details>` : ''}</details>`).join('');
  },
  req() {
    const L = reqs(), of = s => L.filter(x => x.status === s), go = of('시키기'), only = !boss(), wait = of('배포 대기').filter(x => x.prop);
    const top = x => `<div class="rh"><b>${esc(x.kind)}, ${esc(rday(x))}</b><span class="sub">${esc(D.people[+x.who] ?? '')} ${esc(x.date || '')}</span></div><p class="rt">${esc(x.n)}</p>${x.why ? `<p class="sub rt">조건: ${esc(x.why)}</p>` : ''}${x.reply ? `<p class="rt"><b>Claude 답변</b> ${esc(x.reply)}</p>` : ''}`;
    const spots = x => (x.chk || []).map(c => `<p class="rt">${esc(c.n)}: ${link(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.ja, c.addr].filter(Boolean).join(' '))}`, '이름으로 보기')} ${link(`https://www.google.com/maps/search/?api=1&query=${+c.la},${+c.lo}`, '계산에 쓴 위치')} ${link(c.src, '출처')}${c.hours ? '' : ' <span class="err">영업시간 미확인</span>'}</p>`).join('') + (x.chk?.length ? '<p class="sub">배포하기 전에 두 지도의 위치가 같은지 확인하세요. 다르면 운전시간도 틀립니다.</p>' : '');
    const row = x => `<div class="rq">${top(x)}<div class="bar">${['확인 전', '시키기', 'Claude 작업 중', '보류'].includes(x.status) ? btn('ask1', 'Claude 채팅에 시키기', x.id, 'ed') : ''}${x.status === '배포 대기' ? '' : stSel('req', x.id, x.status, RS.filter(s => s !== '배포 대기' && (s !== 'Claude 작업 중' || x.status === s)))}${x.status === 'Claude 작업 중' ? btn('answer', '답변 붙여넣기', x.id, 'pri') : ''}${ed('req', x.id)}${only ? btn('reqcopy', '요청만 글로 복사', x.id, 'ed') : ''}</div></div>`;
    const prop = x => { const p = propView(x), w = L.filter(y => y.with === x.id); return `<div class="rq pr">${top(x)}${w.map(y => `<p class="rt">함께 처리: ${esc(y.n)}</p>`).join('')}<div class="df">${p.html}</div>${spots(x)}${x.md ? `<details><summary>원본 마크다운</summary><pre class="md">${esc(x.md)}</pre></details>` : ''}${p.bad ? '<p class="err">지금 일정과 합치면 시간이 맞지 않습니다. 배포하기 전에 다시 시키는 편이 좋습니다.</p>' : ''}${x.ck ? `<p class="rt"><b class="${x.ck.ok ? 'ok' : 'no2'}">${x.ck.ok ? '크로스체크 통과' : '크로스체크에서 문제 발견'}</b> ${esc(x.ck.reply)}</p>` : ''}<div class="bar">${only ? (x.ans ? x.sent ? '<span class="sub">요청함에 올렸습니다. 확인을 기다리고 있습니다.</span>' : btn('send', D.rk ? '요청함에 올리기' : `${esc(D.people[0])}에게 파일로 보내기`, x.id, 'pri') : '') : btn(x.ck?.ok ? 'deploy' : 'check', x.ck?.ok ? (p.bad ? '시간이 안 맞아도 배포' : '최종 배포') : '배포하기', x.id, p.bad && x.ck?.ok ? '' : 'pri')}${only && !x.ans ? `<span class="sub">${esc(D.people[0])}이(가) 확인하고 있습니다.</span>` : btn('nodeploy', only ? '취소' : '배포 안 함', x.id) + btn('ask1', '다시 시키기', x.id)}</div></div>`; };
    return head('요청함', '적은 요청과 Claude가 만든 결과를 모읍니다. ' + (only ? `결과를 올리면 ${esc(D.people[0])}이(가) 확인한 뒤 배포합니다.` : '배포하기를 누르면 내 Claude Code가 원본과 대조하고 확인한 뒤 배포합니다.') + (!only && !D.rk ? ` <b class="no2">${esc(D.people[1])}이(가) 바로 올릴 수 있게 오른쪽 위 저장 설정에서 요청 키를 등록하세요.</b>` : ''), `<span>${btn('answer', only ? '답변 붙여넣기' : '받은 답변 넣기')} ${btn('reqadd', '요청 적기', '', 'pri')}</span>`) +
      `<section><h2>${only ? '배포를 기다리는 결과' : '배포할지 정할 것'} ${wait.length}건</h2>${wait.map(prop).join('') || '<p class="sub">Claude의 답변을 붙여 넣으면 바뀌는 내용이 여기에 올라옵니다.</p>'}</section>
      <section><h2>확인할 요청 ${of('확인 전').length}건</h2>${of('확인 전').map(row).join('') || '<p class="sub">새 요청이 없습니다.</p>'}</section>
      <section><h2>시키기로 고른 요청 ${go.length}건</h2>${go.length ? `${go.map(row).join('')}<div class="bar">${btn('askall', `${go.length}건 한꺼번에 Claude 채팅에 시키기`, '', 'pri')}</div>` : '<p class="sub">여러 건을 한 번에 시키려면 상태를 시키기로 바꾸세요.</p>'}</section>
      ${of('Claude 작업 중').length ? `<section><h2>답변을 기다리는 요청 ${of('Claude 작업 중').length}건</h2><p class="lead">Claude 채팅의 답변을 복사해 붙여 넣으세요.</p>${of('Claude 작업 중').map(row).join('')}</section>` : ''}
      ${revs().length ? `<p class="bar"><a href="#rev">배포 이력 ${revs().length}건 보기</a></p>` : ''}${['보류', '반영됨'].map(s => of(s).length ? `<details><summary>${s} ${of(s).length}건</summary>${of(s).map(row).join('')}</details>` : '').join('')}`;
  },
  move() {
    const f = fuel(), c = carNow(), tot = carSum(c) + f.yen, cap = D.car.cap, ok = tot <= cap;
    return head('이동과 차량', `렌터카와 기름값을 합쳐 ${yen(cap)} 안에서 맞춥니다. 일정이 바뀌면 거리와 기름값도 다시 계산됩니다.`) +
      dl([['렌터카 + 주유', yen(tot), ok ? `상한까지 ${yen(cap - tot)} 남음` : `상한보다 ${yen(tot - cap)} 초과`, ok ? 'ok' : 'no2'], ['운전 거리', Math.round(kmAll()).toLocaleString() + 'km', `여유 ${D.car.margin}% 더해 ${Math.round(f.km).toLocaleString()}km로 계산`], ['주유', yen(f.yen), `${f.l.toFixed(0)}L, 연비 ${D.car.kml}km/L, 1L ${yen(D.car.gas)}`], ['운전 시간', dur(sims.reduce((a, s) => a + s.drive, 0)), '두 사람이 나눠 운전']]) +
      `<p>${btn('carcfg', '연비·기름값·상한 고치기', '', 'ed')}</p>
      <section><h2>렌터카 고르기</h2><p class="lead">고르면 첫날 인수 방법과 동선, 비용이 함께 바뀝니다. 표시 요금은 최저가 기준이라 예약할 때 확정됩니다.</p>${D.car.opts.map(o => { const t = carSum(o), on = o.id === c.id; return `<div class="sty"><div class="opt ${on ? 'on' : ''}"><input type="radio" name="car" id="car-${o.id}" data-car="${o.id}" ${on ? 'checked' : ''}><label for="car-${o.id}">${esc(o.n)}</label><b class="nu">${yen(t)}</b><p class="sub">${esc(o.note)}<br>전화 ${esc(o.tel)}. ${link(o.url, '홈페이지')}${on ? Book.tag('c:' + o.id) || ' ' + btn('bk', '예약하기', 'c:' + o.id, 'pri') : ''}</p></div><table><tbody>${o.items.map(x => `<tr><td>${esc(x.n)}</td><td class="nu">${yen(x.yen)}</td><td class="nu">${ed('caritem', o.id + '|' + x.id)}</td></tr>`).join('')}</tbody></table><div class="bar">${btn('caradd', '항목 추가', o.id, 'ed')}</div></div>`; }).join('')}</section>
      <section><h2>예약 전에 전화로 확인할 것</h2>${D.car.ask.map(x => ck('ask', x)).join('')}</section>
      <section><h2>날짜별 이동</h2>${days.map((d, i) => { let p = d.from, t = d.start; const R = [...sims[i].rows, ...(sims[i].last.mode !== 'stay' ? [{ s: d.to, leg: sims[i].last, arr: sims[i].end }] : [])].map(r => { const a = p, go = t; p = r.s; t = r.en; return r.leg.mode === 'stay' ? '' : `<tr><td class="nw">${hm(go)}</td><td>${esc(a.n)} → ${esc(r.s.n)}</td><td class="nw">${MODE[r.leg.mode]}</td><td class="nu">${r.leg.km.toFixed(1)}km</td><td class="nu">${dur(r.leg.min)}</td><td class="nw">${link(gdir(a, r.s, r.leg.mode === 'walk'), '길찾기')}</td></tr>`; }).join(''); return `<details ${i < 2 ? 'open' : ''}><summary>${lab(d)} ${esc(d.t)}, ${Math.round(sims[i].km)}km</summary><div class="tb"><table><thead><tr><th>출발</th><th>구간</th><th>수단</th><th class="nu">거리</th><th class="nu">시간</th><th></th></tr></thead><tbody>${R}</tbody></table></div></details>`; }).join('')}</section>`;
  },
  stay() {
    const tot = D.stays.reduce((a, s) => a + optSum(s, Resolve.hotel(D, s.id)), 0), PR = presets();
    return head('숙소', '깔끔한 비즈니스호텔 1인실 2개가 기본입니다. 고른 숙소에 맞춰 지도, 저녁 식사, 비용이 함께 바뀝니다. 요금은 2명 합계 추정이라 날짜를 넣고 다시 확인하세요.') +
      dl([['9박 합계 (2인, 주차 포함)', yen(tot), won(toWon(tot))], ['1인', won(toWon(tot) / 2), `1박 평균 ${won(toWon(tot) / 2 / 9)}`], ['예약 완료', D.stays.filter(s => s.st === '예약완료').length + ' / ' + D.stays.length]]) +
      D.stays.map(s => `<div class="sty"><div class="ph" style="margin:0"><h3>${esc(s.label)} ${esc(s.area)}, ${s.nights}박</h3><span>${stSel('stay', s.id, s.st, ['미예약', '예약완료', '결제완료'])} ${btn('payhotel', '결제 기록', s.id, 'ed')}</span></div>${s.opts.map(o => { const on = Resolve.hotel(D, s.id) === o, r = s.id + '-' + o.id; return `<div class="opt ${on ? 'on' : ''}"><input type="radio" name="${s.id}" id="${r}" data-hotel="${s.id}|${o.id}" ${on ? 'checked' : ''}><label for="${r}">${esc(o.n)}${o.type === 'ryokan' ? ' <span class="tag">객실 노천탕</span>' : ''}${Book.tag(`s:${s.id}:${o.id}`)}</label><span class="nu"><b>${yen(o.yen)}</b> /박</span><p class="sub">${esc(o.note)}. ${['식사 없음', '아침 포함', '저녁·아침 포함'][o.meal || 0]}, 주차 ${o.park ? yen(o.park) : '무료'}</p><p class="bar">${link(o.url, '예약 페이지')} ${link('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(o.ja), '지도')} ${ed('hotel', s.id + '|' + o.id)}${on && !Book.rec(`s:${s.id}:${o.id}`) ? btn('bk', '예약하기', `s:${s.id}:${o.id}`, 'pri') : ''}</p></div>`; }).join('')}<div class="bar">${btn('hoteladd', '후보 추가', s.id, 'ed')}</div></div>`).join('') +
      `<section><h2>료칸으로 바꿔 본다면</h2><p class="lead">온천은 일정에서 뺐습니다. 아래는 객실에 노천탕이 딸린 곳만 고른 별도 안입니다. 료칸 숙박비 상한은 2박 기준 1인 80만원으로 비교했습니다.</p><div class="tb"><table class="st"><thead><tr><th>안</th><th class="nu">료칸 숙박비 1인</th><th class="nu">전체 숙박비 1인</th><th class="nu">지금보다</th><th></th></tr></thead><tbody>${PR.map((p, i) => `<tr><td class="full"><b>${esc(p.n)}</b><br><span class="sub">${esc(p.d)}</span></td><td class="nu">${p.ry ? won(p.ry) : '-'}${p.ry ? `<br><span class="${p.ry <= 800000 ? 'ok' : 'no2'}">${p.ry <= 800000 ? '80만원 이내' : '80만원 초과'}</span>` : ''}</td><td class="nu">${won(p.all)}</td><td class="nu">${p.diff ? (p.diff > 0 ? '+' : '-') + won(Math.abs(p.diff)) : '같음'}</td><td class="nu">${btn('preset', '적용', i, 'ed')}</td></tr>`).join('')}</tbody></table></div><p class="lead" style="margin-top:12px">${esc(D.ryNote)}</p></section>`;
  },
  book() {
    const L = ['미예약', '확인 필요', '예약완료', '결제완료'], n = D.book.filter(b => /완료/.test(b.status)).length;
    return head('예약', `${D.book.length}건 중 ${n}건 끝났습니다. 예약번호와 여권 정보는 여기에 적지 마세요.`, btn('bookadd', '예약 추가', '', 'pri')) + Book.html() +
      `<h2>확인 목록</h2><div class="tb"><table class="st"><thead><tr><th>날짜</th><th>예약</th><th>언제까지</th><th>상태</th><th></th></tr></thead><tbody>${D.book.map(b => `<tr><td class="nw sub">${esc(b.when)}</td><td class="full"><b>${esc(b.n)}</b><br><span class="sub">${esc(b.note)}</span> ${link(b.url, '예약 페이지')}</td><td class="nw">${esc(b.due)}</td><td>${stSel('book', b.id, b.status, L)}</td><td class="nu">${ed('book', b.id)}</td></tr>`).join('')}</tbody></table></div>`;
  },
  money() {
    const s = settle(), b = budget(), real = Object.fromEntries(CAT.map(c => [c, 0])); D.exp.forEach(x => real[CAT.includes(x.cat) ? x.cat : '기타'] += expYen(x));
    const tb = CAT.reduce((a, c) => a + b[c], 0), tr = CAT.reduce((a, c) => a + real[c], 0), [A, B] = D.people, n = Math.round(Math.abs(s.net));
    const byDay = {}; D.exp.forEach(x => { const k = x.date || '날짜 없음'; (byDay[k] ||= [0, 0]); const w = expWon(x); x.share === 'both' ? (byDay[k][0] += w / 2, byDay[k][1] += w / 2) : byDay[k][+x.share] += w; });
    return head('지출과 정산', '쓴 돈을 적으면 사람별 사용액과 서로 보낼 돈이 바로 계산됩니다.', btn('expadd', '지출 적기', '', 'pri')) +
      `<div class="settle">${n < 1 ? '지금은 서로 보낼 돈이 없습니다' : s.net > 0 ? `${esc(B)} → ${esc(A)} ${won(n)}` : `${esc(A)} → ${esc(B)} ${won(n)}`}<small>100엔 = ${D.rate}원 기준 ${btn('cfg', '이름·환율·항공권', '', 'ed')}</small></div>
      <section><h2>사람별 사용액</h2><div class="tb"><table><thead><tr><th></th>${D.people.map(p => `<th class="nu">${esc(p)}</th>`).join('')}<th class="nu">합계</th></tr></thead><tbody><tr><td>쓴 돈 (자기 몫)</td>${s.own.map(x => `<td class="nu"><b>${won(x)}</b></td>`).join('')}<td class="nu">${won(s.own[0] + s.own[1])}</td></tr><tr><td>실제로 낸 돈</td>${s.paid.map(x => `<td class="nu">${won(x)}</td>`).join('')}<td class="nu">${won(s.paid[0] + s.paid[1])}</td></tr>${CAT.filter(c => real[c]).map(c => { const v = [0, 0]; D.exp.filter(x => (CAT.includes(x.cat) ? x.cat : '기타') === c).forEach(x => { const w = expWon(x); x.share === 'both' ? (v[0] += w / 2, v[1] += w / 2) : v[+x.share] += w; }); return `<tr><td class="sub">${c}</td>${v.map(x => `<td class="nu sub">${won(x)}</td>`).join('')}<td class="nu sub">${won(v[0] + v[1])}</td></tr>`; }).join('')}</tbody></table></div></section>
      <section><h2>지출 내역</h2>${D.exp.length ? `<div class="tb"><table class="st"><thead><tr><th>날짜</th><th>항목</th><th class="nu">금액</th><th>낸 사람</th><th>누구 몫</th><th></th></tr></thead><tbody>${[...D.exp].sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map(x => `<tr><td class="nw sub">${esc([x.date && x.date.slice(5).replace('-', '/'), x.cat].filter(Boolean).join(' '))}</td><td class="full"><b>${esc(x.n)}</b>${x.memo ? `<br><span class="sub">${esc(x.memo)}</span>` : ''}</td><td class="nu">${x.cur === 'won' ? won(x.amt) : yen(x.amt)}<br><span class="sub">${x.cur === 'won' ? yen(expYen(x)) : won(expWon(x))}</span></td><td>${esc(D.people[x.payer])} 냄</td><td>${x.share === 'both' ? '반반' : esc(D.people[x.share]) + ' 몫'}</td><td class="nu">${ed('exp', x.id)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="lead">아직 적은 지출이 없습니다. 항공권부터 적어 두면 정산이 편합니다.</p>'}</section>
      ${Object.keys(byDay).length ? `<section><h2>날짜별</h2><div class="tb"><table><thead><tr><th>날짜</th>${D.people.map(p => `<th class="nu">${esc(p)}</th>`).join('')}<th class="nu">합계</th></tr></thead><tbody>${Object.keys(byDay).sort().map(k => `<tr><td>${esc(k)}</td>${byDay[k].map(x => `<td class="nu">${won(x)}</td>`).join('')}<td class="nu">${won(byDay[k][0] + byDay[k][1])}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      <section><h2>예산과 비교</h2><p class="lead">예상은 지금 고른 숙소, 차량, 일정, 쇼핑 목록에서 계산합니다.${D.air ? '' : ' 항공권 값은 아직 넣지 않았습니다.'}</p><div class="tb"><table><thead><tr><th>분류</th><th class="nu">예상 2인</th><th class="nu">예상 1인</th><th class="nu">실제 2인</th></tr></thead><tbody>${CAT.filter(c => b[c] || real[c]).map(c => `<tr><td>${c}</td><td class="nu">${yen(b[c])}</td><td class="nu">${won(toWon(b[c]) / 2)}</td><td class="nu">${real[c] ? yen(real[c]) : '-'}</td></tr>`).join('')}</tbody><tfoot><tr><td>합계</td><td class="nu">${yen(tb)}</td><td class="nu">${won(toWon(tb) / 2)}</td><td class="nu">${tr ? yen(tr) : '-'}</td></tr></tfoot></table></div>
      <details><summary>통행료·주차·간식 예상 고치기</summary><table><tbody>${D.extra.map(x => `<tr><td>${esc(x.n)}</td><td class="nu">${yen(x.yen)}</td><td class="nu">${ed('extra', x.id)}</td></tr>`).join('')}</tbody></table><div class="bar">${btn('extraadd', '항목 추가', '', 'ed')}</div></details></section>`;
  },
  food() {
    const all = plan.flatMap((p, i) => p.filter(s => !['stay', 'move'].includes(s.k)).map(s => ({ s, i, r: sims[i].rows.find(r => r.s.id === s.id) })));
    const closed = (s, d) => (s.off || []).includes(d.dow) || (s.shut || []).includes(d.date) || (s.dates?.length && !s.dates.includes(d.date));
    const G = [['맛집', ['food']], ['신사·절', ['shrine']], ['관광·문화', ['sight', 'culture']], ['쇼핑', ['shop']]];
    const lim = all.filter(x => x.s.off?.length || x.s.shut?.length || x.s.dates?.length);
    return head('관광과 맛집', '이름을 누르면 일정에서 그 장소를 열어 시간을 바꿀 수 있습니다. 새 장소는 일정 탭에서 추가합니다.', btn('goadd', '새 장소 추가', '', 'pri')) +
      G.map(([g, k]) => `<section><h2>${g}</h2><div class="tb"><table class="st"><thead><tr><th>날짜</th><th>장소</th><th>영업</th><th class="nu">2인</th><th>예약</th><th></th></tr></thead><tbody>${all.filter(x => k.includes(x.s.k)).map(({ s, i, r }) => `<tr><td class="nw sub">${lab(days[i])} ${r ? hm(r.st) : ''}</td><td class="full"><button class="lk" data-open="${i}|${esc(s.id)}">${esc(s.n)}</button>${s.must ? ' <span class="tag">꼭</span>' : ''} <span class="sub">${esc(s.ja)}</span><br><span class="sub">${esc([s.menu, s.note].filter(Boolean).join('. '))}</span></td><td class="nw sub">${s.open != null || s.close != null ? `${s.open != null ? hm(s.open) : ''}~${s.close != null ? hm(s.close) : ''}` : ''}</td><td class="nu">${s.yen ? yen(s.yen) : ''}</td><td>${stSel('stop', i + '|' + s.id, s.st, ST)}</td><td class="nu">${ed('stop', i + '|' + s.id)}</td></tr>`).join('')}</tbody></table></div></section>`).join('') +
      `<section><h2>쉬는 날 확인</h2><p class="lead">가는 날을 검게, 쉬는 날에 겹치면 붉게 표시합니다.</p><div class="tb"><table class="mx"><thead><tr><th>장소</th>${days.map(d => `<th>${+d.date.slice(8)}<br>${WK[d.dow]}</th>`).join('')}</tr></thead><tbody>${lim.map(({ s, i }) => `<tr><td>${esc(s.n)}</td>${days.map((d, j) => { const c = closed(s, d); return `<td class="${j === i ? 'v' + (c ? ' b' : '') : c ? 'x' : ''}">${j === i ? '감' : c ? '휴' : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  },
  shop() {
    const t = D.shop.reduce((a, x) => a + (x.yen || 0), 0), dq = D.shop.filter(x => /돈키/.test(x.where)).reduce((a, x) => a + (x.yen || 0), 0), G = [...new Set(D.shop.map(x => x.tag))];
    const who = x => x.who === 'both' ? '함께' : D.people[+x.who];
    return head('쇼핑', '살 것, 카드 혜택, 돈키호테, 이온몰, 면세를 모았습니다.', btn('shopadd', '살 것 추가', '', 'pri')) +
      dl([['예상 합계', yen(t), won(toWon(t))], ['돈키호테에서 살 것', yen(dq), dq >= 33000 ? '7% 쿠폰 구간' : dq >= 11000 ? `5% 쿠폰 구간, 7%까지 ${yen(33000 - dq)}` : `5% 쿠폰까지 ${yen(11000 - dq)}`], ['산 것', D.shop.filter(x => x.done).length + ' / ' + D.shop.length]]) +
      `<section><h2>쇼핑 리스트</h2>${G.map(g => `<h3 style="margin-top:14px">${esc(g)}</h3><div class="tb"><table class="st"><tbody>${D.shop.filter(x => x.tag === g).map(x => `<tr class="${x.done ? 'done' : ''}"><td class="gr"><label style="display:flex;gap:10px;font-size:16px;color:inherit"><input type="checkbox" style="flex:none" data-ck="shop|${x.id}" ${x.done ? 'checked' : ''}><span><b>${esc(x.n)}</b><br><span class="sub">${esc([x.where, who(x), x.note].filter(Boolean).join('. '))}</span></span></label></td><td class="nu">${yen(x.yen)}<br>${ed('shop', x.id)}</td></tr>`).join('')}</tbody></table></div>`).join('')}</section>` +
      D.info.map(g => `<section><h2>${esc(g.t)}</h2><p class="lead">${esc(g.lead)}</p><div class="tb"><table class="st"><tbody>${g.rows.map(r => `<tr><td class="full" style="width:24%"><b>${esc(r.n)}</b><br><span class="${r.st === '확정' ? 'ok' : 'no2'}" style="font-size:14px">${r.st === '확정' ? '확인됨' : '다시 확인'}</span></td><td class="full">${esc(r.a)}<br><span class="sub">${esc(r.c)}</span> ${link(r.url, '출처')}</td><td class="nu">${ed('info', g.id + '|' + r.id)}</td></tr>`).join('')}</tbody></table></div><div class="bar">${btn('infoadd', '줄 추가', g.id, 'ed')}</div></section>`).join('') + '<p class="sub" style="margin-top:20px">2026년 12월 25일에 검색으로 확인한 내용입니다. 출발 직전에 다시 확인하세요.</p>';
  },
  prep() {
    const G = [...new Set(D.pack.map(x => x.g))];
    return head('준비물과 할 일', `${D.pack.filter(x => x.done).length} / ${D.pack.length} 끝났습니다.`, btn('packadd', '항목 추가', '', 'pri')) + `<div class="cols">${G.map(g => `<div><h3>${esc(g)}</h3>${D.pack.filter(x => x.g === g).map(x => ck('pack', x, 1)).join('')}</div>`).join('')}</div>`;
  }
};
const ck = (k, x, e) => `<div class="ck"><input type="checkbox" id="${k}-${x.id}" data-ck="${k}|${x.id}" ${x.done ? 'checked' : ''}><label for="${k}-${x.id}">${esc(x.n)}</label>${e ? ed(k, x.id) : ''}</div>`;
/* 료칸 조합 비교 */
const presets = () => {
  const now = D.stays.reduce((a, s) => a + optSum(s, Resolve.hotel(D, s.id)), 0);
  return D.ryokan.map(({ n, d, m }) => { let all = 0, ry = 0; D.stays.forEach(s => { const o = pickFor(s, m), v = optSum(s, o); all += v; if (o.type === 'ryokan') ry += v; }); return { n, d, m, all: toWon(all) / 2, ry: toWon(ry) / 2, diff: Math.round(toWon(all - now) / 2) }; });
};
const pickFor = (s, m) => { const c = Resolve.hotel(D, s.id); return (m[s.id] && by(s.opts, m[s.id])) || (c.type === 'ryokan' ? s.opts.find(o => o.type !== 'ryokan') : c); };

/* ---------- 입력 ---------- */
const P2 = () => [['0', D.people[0]], ['1', D.people[1]]], same = a => a.map(x => [x, x]);
const F = {
  req: () => [['who', '누가', 'sel', P2()], ['kind', '무엇을', 'sel', same(RK)], ['day', '언제', 'sel', [['', '전체 일정'], ...days.map((d, i) => [i, lab(d) + ' ' + d.area])]], ['date', '적은 날', 'date'], ['n', '요청 내용*', 'area'], ['why', '조건이나 이유', 'area']],
  exp: () => [['n', '항목*', 'text', 'full'], ['amt', '금액*', 'num'], ['cur', '통화', 'sel', [['yen', '엔'], ['won', '원']]], ['payer', '낸 사람', 'sel', P2()], ['share', '누구 몫', 'sel', [['both', '반반'], ...P2()]], ['cat', '분류', 'sel', same(CAT)], ['date', '날짜', 'date'], ['memo', '메모', 'area']],
  book: () => [['n', '예약 이름*', 'text', 'full'], ['when', '날짜', 'text'], ['due', '언제까지', 'text'], ['note', '메모', 'area'], ['url', '링크', 'url']],
  shop: () => [['n', '살 것*', 'text', 'full'], ['yen', '예상 금액(엔)', 'num'], ['tag', '분류*', 'text'], ['where', '어디서', 'text'], ['who', '누가', 'sel', [['both', '함께'], ...P2()]], ['note', '메모', 'area']],
  pack: () => [['n', '항목*', 'text', 'full'], ['g', '묶음*', 'text', 'full']],
  extra: () => [['n', '항목*', 'text', 'full'], ['yen', '금액 2인(엔)*', 'num'], ['cat', '분류', 'sel', same(CAT)]],
  info: () => [['n', '제목*', 'text', 'full'], ['a', '핵심 내용', 'area'], ['c', '조건·메모', 'area'], ['st', '상태', 'sel', [['확정', '확인됨'], ['확인 필요', '다시 확인']]], ['url', '출처 링크', 'url']],
  item: () => [['n', '항목*', 'text', 'full'], ['yen', '금액(엔)*', 'num']],
  hotel: () => [['n', '이름*', 'text', 'full'], ['ja', '일본어 이름', 'text', 'full'], ['yen', '1박 요금 2인(엔)*', 'num'], ['park', '주차 1박(엔)', 'num'], ['meal', '식사', 'sel', [[0, '없음'], [1, '아침'], [2, '저녁·아침']]], ['type', '종류', 'sel', [['biz', '호텔'], ['ryokan', '료칸 (저녁 포함)']]], ['la', '위도*', 'num'], ['lo', '경도*', 'num'], ['note', '메모', 'area'], ['url', '예약 링크', 'url']]
};
const today = () => { const d = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); return days.some(x => x.date === d) ? d : ''; };
const listForm = (k, id, title, blank = {}) => { const o = id ? by(D[k], id) : blank;  form(id ? title + ' 고치기' : title + ' 추가', F[k](), o, r => edit(D => { id ? Object.assign(by(D[k], id), r) : (D[k] ||= []).push({ id: uid(k[0]), done: 0, ...blank, ...r }); if (k === 'req' && !id) setTimeout(() => askClaude([D.req.at(-1)])); }), id && (() => edit(D => rm(D, k, id), '지웠습니다.'))); };
const hotelForm = (sid, id) => { const s = by(D.stays, sid), o = id ? by(s.opts, id) : { type: 'biz', park: 0, meal: 0, la: Resolve.hotel(D, sid).la, lo: Resolve.hotel(D, sid).lo };
  form(id ? '숙소 고치기' : `${s.label} 후보 추가`, F.hotel(), o, r => { if (!(r.la > 32.6 && r.la < 34.45 && r.lo > 131.9 && r.lo < 134.9)) return toast('시코쿠 안의 위도·경도가 필요합니다. 저장하지 않았습니다.'); r.meal = +r.meal; edit(D => { const s = by(D.stays, sid); id ? Object.assign(by(s.opts, id), r) : s.opts.push({ id: uid('h'), ...r }); }); }, id && s.opts.length > 1 && (() => edit(D => { const s = by(D.stays, sid); rm(s, 'opts', id); if (s.sel === id) s.sel = (s.opts.find(o => o.type !== 'ryokan') || s.opts[0]).id; }, '지웠습니다.'))); };
const stopForm = (i, s) => {
  if (s.slot) return form(s.n, [['d', '머무는 시간(분)*', 'num'], ['note', '메모', 'area']], s, r => stopSet(i, s.id, r));
  form('장소 고치기', [['n', '이름*', 'text', 'full'], ['ja', '일본어 이름', 'text', 'full'], ['d', '머무는 시간(분)*', 'num'], ['yen', '비용 2인(엔)', 'num'], ['at', '이 시각 이후 시작', 'time'], ['by', '늦어도 도착', 'time'], ['open', '여는 시각', 'time'], ['close', '닫는 시각', 'time'], ['off', '쉬는 요일', 'off'], ['menu', '메뉴·할 것', 'text', 'full'], ['note', '메모', 'area'], ['st', '예약', 'sel', ST.map(x => [x, x || '필요 없음'])]], s, r => stopSet(i, s.id, r), s.fix ? null : () => edit(D => rm2(D, i, s.id), '일정에서 뺐습니다.'));
};
const rm2 = (D, i, id) => D.plan[i] = D.plan[i].filter(x => x.id !== id);
const stopSet = (i, id, r) => edit(D => { const v = Resolve.plan(D); v[i] = v[i].map(s => s.id === id ? { ...s, ...r } : s); D.plan = Resolve.back(D, v); });
const two = f => b => { const [x, y] = b.dataset.id.split('|'); f(x, y); };
const takeProp = (D, o) => { D.req ||= []; const ids = o.ids?.length ? o.ids : [o.id]; ids.forEach((id, i) => { let x = by(D.req, id); const a = (o.ask || []).find(y => y.id === id); if (!x) D.req.push(x = { id, who: whoami(), kind: String(o.kind || '기타'), day: '', date: rdate(), n: String(o.n || 'Claude 제안') }); if (a) Object.assign(x, a); delete x.done; x.status = '배포 대기'; if (i) x.with = ids[0]; else { delete x.with; delete x.chk; if (o.prop) x.prop = o.prop; else { delete x.prop; x.status = '보류'; x.done = 1; } if (o.chk?.length) x.chk = o.chk; if (o.ans) x.ans = o.ans; delete x.ck; delete x.sent; x.reply = String(o.reply || ''); x.md = o.md || (o.prop && o.ans ? Chat.file(x, D.req) : ''); x.pv = o.at || 0; if (o.prop) Store.step(x, x.pv || Date.now(), '답변 등록', x.reply); } }); };
/* 요청 상자에서 온 마크다운을 배포 대기로 만든다. 이미 받은 것은 넘어간다. */
const takeMd = o => {
  const j = Chat.parse(o.md); if (!j) return false; const ask = Chat.ask(j); if (!ask.length) return false; const x = by(reqs(), ask[0].id); if (x && (x.pv || 0) >= o.at) return false;
  let p; try { p = Chat.build(j, ask.map(a => a.id)); } catch (e) { p = { id: ask[0].id, ids: ask.map(a => a.id), reply: `${j.reply || ''}\n지금 일정에 넣지 못했습니다. ${typeof e === 'string' ? e : '형식이 맞지 않습니다.'}`, prop: null, at: Date.now() }; }
  p.ask = ask; p.md = o.md; edit(D => takeProp(D, p)); return true;
};
/* 내 Claude Code의 확인 결과. 통과했고 지금 일정과도 맞으면 배포한다. */
const verdict = o => {
  const x = by(reqs(), o.id); if (!x?.prop || x.pv !== o.pv || x.ck?.at >= o.at) return; checking = 0; const ck = { ok: o.verdict.ok ? 1 : 0, reply: String(o.verdict.reply || ''), at: o.at };
  edit(D => { const y = by(D.req, o.id); y.ck = ck; if (!ck.ok) Store.step(y, ck.at, '크로스체크에서 문제 발견', ck.reply); }); if (ck.ok && !propView(x).bad) act.deploy({ dataset: { id: o.id } }); else toast(ck.ok ? '확인은 통과했지만 그 사이 일정이 바뀌어 배포하지 않았습니다.' : 'Claude가 문제를 찾아 배포하지 않았습니다.');
};
/* 배포하기: 내 Claude Code를 열어 원본 대조와 크로스체크를 맡긴다 */
const checkForm = async x => {
  const cc = ccOk(D.cc) ? D.cc : ''; let kk = false; if (!cc) try { kk = localStorage.getItem('trip-sendkey') === '1'; } catch { }
  const c = `${S0()} 저장소의 요청함에 있는 배포 제안 [${x.id}]을(를) 최종 확인하고 배포해줘. CLAUDE.md의 "배포 확인 순서"대로 원본 마크다운과 실제 변경이 일치하는지 대조하고, 장소와 영업시간을 웹에서 다시 확인해. 모두 맞을 때만 배포하고, 하나라도 다르면 배포하지 말고 이유를 남겨줘.${kk ? `\n- TRIP_KEY: ${await Store.exportKey(key)}` : ''}`;
  const q = encodeURIComponent(c), rp = S0(), phone = matchMedia('(pointer:coarse)').matches, a = (u, t, d) => `<a class="go" data-code href="${esc(u)}" ${u.startsWith('https') ? 'target="_blank" rel="noopener noreferrer"' : ''}><b>${t}</b><span class="sub">${d}</span></a>`;
  dlg.innerHTML = `<form method="dialog"><h2>배포하기</h2><p>내 Claude Code가 원본과 대조하고 장소를 다시 확인합니다. 맞으면 배포하고, 다르면 이유를 남깁니다.</p>
  ${cc ? a(cc, '내 Claude Code 대화 열기', '명령은 자동으로 복사됩니다. 대화에 붙여 넣고 보내세요') + '<details><summary>대화가 안 열리면 새 작업으로</summary>' : ''}${a(`https://claude.ai/code/new?repo=${rp}&q=${q}`, phone ? 'Claude Code 열기' : '웹에서 Claude Code 열기', '저장소가 선택된 새 작업. 보내기만 누르세요')}${phone ? '' : a(`claude://code/new?q=${q}`, 'PC의 Claude 앱', '저장소를 받아 둔 폴더를 고르세요') + a(`claude-cli://open?repo=${rp}&q=${q}`, 'PC의 터미널 Claude Code', '그 폴더에서 한 번이라도 쓴 적이 있어야 열립니다')}${cc ? '</details>' : ''}
  <label class="kk" ${cc ? 'hidden' : ''}><input type="checkbox" id="kk" ${kk ? 'checked' : ''}><span>잠금 열쇠도 함께 보내기<span class="sub">켜면 Claude가 사이트 비밀번호를 묻지 않습니다. 열쇠는 내 Claude 대화에 남습니다.</span></span></label>
  <details><summary>명령 내용</summary><textarea id="cmd" readonly aria-label="명령 내용">${esc(c)}</textarea></details><div class="bar"><button type="button" class="del" data-a="deploy" data-id="${esc(x.id)}">확인 없이 배포</button><button type="button" data-a="fno">닫기</button><button type="button" data-a="codecopy">명령만 복사</button></div></form>`;
  $('kk').onchange = e => { try { localStorage.setItem('trip-sendkey', e.target.checked ? '1' : '0'); } catch { } checkForm(x); };
  if (!dlg.open) dlg.showModal();
};
const coded = () => { copyText($('cmd').value, '명령을 복사했습니다. 확인이 끝나면 이 화면에 결과가 나옵니다.'); checking = Date.now(); if (dirty()) publish(); setTimeout(() => dlg.close(), 400); };
/* Claude 채팅을 명령이 채워진 상태로 연다. 자동 채움이 안 되는 기기를 위해 명령을 함께 복사한다. */
let asking = null;
const askClaude = L => openChat(Chat.command(L), L.map(x => x.id));
const openChat = (c, ids) => {
  asking = ids; const q = encodeURIComponent(c), fit = q.length < 12000, phone = matchMedia('(pointer:coarse)').matches;
  const a = (u, t, d) => `<a class="go" data-go href="${esc(u)}" ${u.startsWith('https') ? 'target="_blank" rel="noopener noreferrer"' : ''}><b>${t}</b><span class="sub">${d}</span></a>`;
  dlg.innerHTML = `<form method="dialog"><h2>Claude 채팅에 시키기</h2><p class="sub">Claude 채팅이 열리고 명령은 자동으로 복사됩니다. 입력칸이 비어 있으면 붙여 넣고 보내세요. 무료 플랜도 됩니다.</p>
  ${a('https://claude.ai/new' + (fit ? '?q=' + q : ''), 'Claude 채팅 열기', phone ? '앱이나 브라우저로 열립니다' : '브라우저에서 새 채팅')}${phone ? '' : a('claude://claude.ai/new' + (c.length < 13000 ? '?q=' + q : ''), 'PC의 Claude 앱', '앱이 설치되어 있어야 열립니다')}
  <details><summary>명령 내용</summary><textarea id="cmd" readonly aria-label="명령 내용">${esc(c)}</textarea></details><div class="bar"><button type="button" data-a="fno">닫기</button><button type="button" data-a="cmdcopy">명령만 복사</button></div></form>`;
  if (!dlg.open) dlg.showModal();
};
/* 채팅에서 돌아오면 바로 답변을 넣을 수 있게 이 창을 띄워 둔다 */
const answerForm = ids => {
  dlg.innerHTML = `<form method="dialog"><h2>Claude 답변 붙여넣기</h2><p class="sub">답변을 통째로 복사해도 됩니다. 사이트가 동선과 영업시간을 계산해 배포 대기로 올립니다.</p><label for="ans">Claude 답변</label><textarea id="ans" rows="6"></textarea><label for="af">또는 받은 파일<input id="af" type="file" accept=".md,.txt,.json,text/plain,text/markdown"></label><p class="err" id="fe" role="alert"></p>
  <div class="bar"><button type="button" data-a="fno">나중에</button>${navigator.clipboard?.readText ? '<button type="button" data-a="clip">복사한 답변 가져오기</button>' : ''}<button class="pri">확인하기</button></div></form>`;
  $('af').onchange = async e => { const f = e.target.files[0]; if (f && f.size < 1e6) $('ans').value = await f.text(); };
  onDel = null; onOk = async () => {
    const t = $('ans').value, fail = m => { $('fe').textContent = m; }; let o = Store.uncode(t);
    if (!o) {
      const j = Chat.parse(t); if (!j) return fail('답변에서 json 부분을 찾지 못했습니다. Claude가 질문을 했다면 먼저 답하고, 마지막 답변을 다시 복사하세요.');
      const own = (Array.isArray(j.ids) ? j.ids : []).filter(id => by(reqs(), id)); 
      const ask = Chat.ask(j), to = ids.length ? ids : ask.length ? ask.map(a => a.id) : own.length ? own : [uid('r')];
      try {
        if (!busy) await poll(true);
        if (by(reqs(), to[0])?.done && ask.length) return fail('이미 처리한 제안입니다.'); o = Chat.build(j, to); o.ask = ask;
      } catch (e) { if (typeof e !== 'string') console.error(e); return fail(typeof e === 'string' ? e : '답변 형식이 맞지 않습니다. Claude에게 형식대로 다시 답해 달라고 하세요.'); }
    }
    dlg.close(); edit(D => takeProp(D, o), o.prop ? '배포할지 정할 것에 올렸습니다.' : 'Claude가 바꿀 내용이 없다고 답했습니다. 보류에 답변을 남겼습니다.'); location.hash = '#req'; if (!Store.token() && o.prop) toast(`배포를 기다리는 결과에 넣었습니다. 요청함에 올리기를 누르세요.`);
  };
  if (!dlg.open) dlg.showModal();
};
const sent = () => {
  const k = asking; if (!k) return; asking = null; copyText($('cmd').value, '명령을 복사했습니다. 입력칸이 비어 있으면 붙여 넣으세요.');
  setTimeout(() => { edit(D => D.req.filter(x => k.includes(x.id)).forEach(x => { x.status = 'Claude 작업 중'; x.done = 0; ['prop', 'with', 'chk', 'ans', 'ck', 'md', 'sent'].forEach(f => delete x[f]); })); if (Store.token() && dirty()) publish(); answerForm(k); }, 400);
};
dlg.addEventListener('click', e => { if (e.target.closest('[data-go]')) sent(); if (e.target.closest('[data-code]')) coded(); });
const copyText = (t, m) => (navigator.clipboard?.writeText(t) ?? Promise.reject()).then(() => toast(m), () => { const c = $('cmd'); if (c) { c.focus(); c.select(); } toast('자동 복사가 막혀 있습니다. 글을 길게 눌러 복사해 주세요.'); });
Object.assign(act, {
  req: b => listForm('req', b.dataset.id, '요청'), reqadd: b => listForm('req', '', '요청', { who: whoami(), kind: RK[0], day: b.dataset.id ?? '', status: '확인 전', date: rdate() }),
  ask1: b => askClaude([by(reqs(), b.dataset.id)]), askall: () => askClaude(reqs().filter(x => x.status === '시키기')),
  cmdcopy: () => sent(), answer: b => { const x = by(reqs(), b.dataset.id); answerForm(x ? [x.id] : []); },
  clip: () => navigator.clipboard.readText().then(t => { $('ans').value = t; }, () => { $('fe').textContent = '가져오기가 막혀 있습니다. 위 칸을 길게 눌러 붙여 넣으세요.'; }),
  check: b => checkForm(by(reqs(), b.dataset.id)), codecopy: () => coded(),
  send: async b => {
    const x = by(reqs(), b.dataset.id), t = x.md || Chat.file(x, reqs()), nm = `trip-${x.id}`;
    if (D.rk) { b.disabled = true; try { await Store.send(D.rk, await Store.seal({ md: t, at: Date.now() }, key, salt)); return edit(D => { by(D.req, x.id).sent = 1; }, `요청함에 올렸습니다. ${D.people[0]}이(가) 확인한 뒤 배포합니다.`); } catch { b.disabled = false; toast('요청함에 올리지 못했습니다. 대신 파일로 보냅니다.'); } }
    for (const [e, m] of [['md', 'text/markdown'], ['txt', 'text/plain']]) { const f = new File([t], `${nm}.${e}`, { type: m }); if (navigator.canShare?.({ files: [f] })) try { return await navigator.share({ files: [f], title: '여행 일정 제안' }); } catch (er) { if (er.name === 'AbortError') return; } }
    const u = URL.createObjectURL(new Blob([t], { type: 'text/markdown' })), a = document.createElement('a'); a.href = u; a.download = nm + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); toast('파일로 저장했습니다. 메신저로 보내세요.');
  },
  deploy: b => { if (!boss()) return; if (dlg.open) dlg.close(); const id = b.dataset.id; edit(D => { const x = by(D.req, id), N = Store.apply(D, x.prop); Store.record(Engine, Resolve, { ...D }, N, x, Date.now(), x.ck); [...Store.keys, 'rev'].forEach(k => D[k] = N[k]); D.req.filter(y => y.id === id || y.with === id).forEach(y => { y.status = '반영됨'; y.done = 1; delete y.prop; delete y.ans; delete y.md; delete y.hs; }); }, '배포했습니다. 몇 초 뒤 모두에게 반영됩니다.'); publish(); },
  nodeploy: b => { const id = b.dataset.id; edit(D => D.req.filter(y => y.id === id || y.with === id).forEach(y => { y.status = '보류'; y.done = 1; delete y.prop; delete y.ans; delete y.md; }), '배포하지 않고 보류로 옮겼습니다.'); },
  reqcopy: b => { const x = by(reqs(), b.dataset.id); copyText(`[여행 일정 요청] ${rday(x)}, ${x.kind}\n${x.n}${x.why ? '\n조건: ' + x.why : ''}`, '복사했습니다. 메신저에 붙여 넣으세요.'); },
  exp: b => listForm('exp', b.dataset.id, '지출'), expadd: () => listForm('exp', '', '지출', { cur: 'yen', payer: whoami(), share: 'both', cat: '식비', date: today() }),
  book: b => listForm('book', b.dataset.id, '예약'), bookadd: () => listForm('book', '', '예약', { status: '미예약' }),
  shop: b => listForm('shop', b.dataset.id, '살 것'), shopadd: () => listForm('shop', '', '살 것', { tag: '돈키', who: 'both' }),
  pack: b => listForm('pack', b.dataset.id, '준비물'), packadd: () => listForm('pack', '', '준비물', { g: '가방' }),
  extra: b => listForm('extra', b.dataset.id, '예상 비용'), extraadd: () => listForm('extra', '', '예상 비용', { cat: '기타' }),
  info: two((g, id) => form('정보 고치기', F.info(), by(by(D.info, g).rows, id), r => edit(D => Object.assign(by(by(D.info, g).rows, id), r)), () => edit(D => rm(by(D.info, g), 'rows', id), '지웠습니다.'))),
  infoadd: b => { const g = b.dataset.id; form('정보 추가', F.info(), { st: '확인 필요' }, r => edit(D => by(D.info, g).rows.push({ id: uid('r'), ...r }))); },
  caritem: two((c, id) => form('차량 비용 고치기', F.item(), by(by(D.car.opts, c).items, id), r => edit(D => Object.assign(by(by(D.car.opts, c).items, id), r)), () => edit(D => rm(by(D.car.opts, c), 'items', id), '지웠습니다.'))),
  caradd: b => { const c = b.dataset.id; form('차량 비용 추가', F.item(), {}, r => edit(D => by(D.car.opts, c).items.push({ id: uid('c'), ...r }))); },
  carcfg: () => form('차량 계산 기준', [['kml', '연비(km/L)*', 'num'], ['gas', '휘발유 1L(엔)*', 'num'], ['margin', '거리 여유(%)*', 'num'], ['cap', '상한(엔)*', 'num']], D.car, r => { if (!r.kml) return toast('연비는 0보다 커야 합니다.'); edit(D => Object.assign(D.car, r)); }),
  hotel: two(hotelForm), hoteladd: b => hotelForm(b.dataset.id),
  payhotel: b => { const s = by(D.stays, b.dataset.id), o = Resolve.hotel(D, s.id); listForm('exp', '', '지출', { n: `${o.n} ${s.nights}박`, amt: optSum(s, o), cur: 'yen', payer: '0', share: 'both', cat: '숙박', date: '' }); },
  preset: b => { const m = D.ryokan[+b.dataset.id].m; edit(D => D.stays.forEach(s => s.sel = pickFor(s, m).id), `${D.ryokan[+b.dataset.id].n}(으)로 바꿨습니다.`); },
  cfg: () => form('이름·환율·항공권', [['a', '첫 번째 사람*', 'text'], ['b', '두 번째 사람*', 'text'], ['rate', '100엔은 몇 원*', 'num'], ['air', '항공권 2인 합계(원)', 'num']], { a: D.people[0], b: D.people[1], rate: D.rate, air: D.air }, r => { if (!r.rate) return toast('환율은 0보다 커야 합니다.'); edit(D => { D.people = [r.a, r.b]; D.rate = r.rate; D.air = r.air; }); }),
  stop: two((i, id) => stopForm(+i, plan[i].find(s => s.id === id))), goadd: () => { location.hash = '#plan'; setTimeout(() => act.add(), 60); }
});
$('page').addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.ck) { const [k, id] = d.ck.split('|'); edit(D => { by(k === 'ask' ? D.car.ask : D[k], id).done = t.checked ? 1 : 0; }); }
  else if (d.hotel) { const [s, o] = d.hotel.split('|'); edit(D => by(D.stays, s).sel = o, '숙소를 바꿨습니다.'); }
  else if (d.car) edit(D => D.car.sel = d.car, '렌터카를 바꿨습니다.');
  else if (d.st === 'stop') { const [i, id] = d.id.split('|'); stopSet(+i, id, { st: t.value }); }
  else if (d.st) edit(D => { by({ stay: D.stays, book: D.book, req: D.req }[d.st], d.id)[d.st === 'stay' ? 'st' : 'status'] = t.value; });
});
$('page').addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { const [i, id] = b.dataset.open.split('|'); history.pushState(null, '', '#day-' + (+i + 1)); page = 'plan'; frame(); Sched.openAt(+i, id); } });

/* ---------- 화면 전환 ---------- */
const todo = x => x.status === '확인 전' || x.status === '배포 대기' && x.prop;
const frame = () => {
  $('title').textContent = D.title; $('nav').innerHTML = PAGES.map(([k, n]) => `<a href="#${k}" ${k === page ? 'aria-current="page"' : ''}>${n}${k === 'req' && reqs().some(todo) ? ' ' + reqs().filter(todo).length : ''}</a>`).join('');
  $('sched').hidden = page !== 'plan'; $('page').hidden = page === 'plan';
  const n = $('nav'), c = n.querySelector('[aria-current]'); if (c) n.scrollLeft = c.offsetLeft - n.offsetLeft - n.clientWidth / 2 + c.clientWidth / 2;
};
const paint = keep => {
  if (!ready) return; frame(); if (page === 'plan') return;
  const p = $('page'), y = p.scrollTop, a = document.activeElement, sel = a && p.contains(a) ? (a.id ? '#' + CSS.escape(a.id) : ['ck', 'st', 'id', 'a'].filter(k => a.dataset[k] !== undefined).map(k => `[data-${k}="${CSS.escape(a.dataset[k])}"]`).join('')) : '';
  const op = [...p.querySelectorAll('details')].map(d => d.open);
  if (!keep) { p.classList.remove('in'); void p.offsetWidth; p.classList.add('in'); } p.innerHTML = `<div class="cap"><p class="bgc"></p></div><div class="w">${V[page]()}</div>`; Sched.stop(); Look.bg(plan.flat(), Math.max(0, PAGES.findIndex(x => x[0] === page))); if (keep) { p.querySelectorAll('details').forEach((d, i) => { if (op[i] !== undefined) d.open = op[i]; }); p.scrollTop = y; if (sel) p.querySelector(sel)?.focus({ preventScroll: true }); } else p.scrollTop = 0;
};
const route = () => {
  const h = location.hash.slice(1), m = h.match(/^day-(\d+)$/); page = m || !V[h] ? 'plan' : h; if (!ready) return;
  if (page === 'plan') { frame(); Sched.show(m ? m[1] - 1 : h === 'plan' ? -1 : undefined); } else paint();
};
hooks.render = () => { if (!ready) return; if (page === 'plan') { frame(); Sched.render(); } else paint(true); };
hooks.start = async () => { frame(); await Sched.start(); route(); if (me()) Droid.ready(); };
addEventListener('hashchange', route);
