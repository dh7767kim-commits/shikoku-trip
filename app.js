/* 공통: 상태, 잠금, 저장, 입력창 */
const $ = id => document.getElementById(id), hm = Engine.hm, clone = x => JSON.parse(JSON.stringify(x));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = ['#3a5be0', '#c9305f', '#0a7f76', '#8b45d6', '#b4500f', '#0878a8', '#a62a9c', '#4c7d1f', '#4a5a8c', '#7a5138'];
const WK = '일월화수목금토', KIND = { food: '맛집', shrine: '신사·절', sight: '경치', culture: '문화', shop: '쇼핑', stay: '숙소', move: '이동' };
const ST = ['', '예약필요', '예약권장', '전화확인', '예매필요', '예약완료'];
const lab = d => `${+d.date.slice(5, 7)}/${+d.date.slice(8)} ${WK[d.dow]}`;
const dur = m => (m = Math.round(m)) >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ' ' + m % 60 + '분' : ''}` : `${m}분`;
const yen = n => '¥' + Math.round(n || 0).toLocaleString(), won = n => Math.round(n || 0).toLocaleString() + '원';
const ext = (u, t) => link(u, t), TODAY = () => new Date().toLocaleDateString('sv'), gmap = s => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([s.ja || s.n, s.addr].filter(Boolean).join(' '));
/* 사진과 날씨를 다시 받지 않게 두는 곳. 장소 이름이 들어가므로 여행처럼 잠가서 이 기기에만 둔다 */
const LS = (() => { let M = {}, t = 0; return { get: (k, d = null) => M[k] ?? d, set(k, v) { M[k] = v; clearTimeout(t); t = setTimeout(async () => { try { if (key) localStorage.setItem('trip-cache', JSON.stringify(await Store.seal(M, key, salt))); } catch { } }, 1500); }, async load() { try { const b = JSON.parse(localStorage.getItem('trip-cache')); if (b?.salt === salt) M = { ...await Store.open(b, key), ...M }; } catch { } } }; })();
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const link = (u, t) => /^https?:\/\//.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>` : '';
let D = null, days = [], plan = [], sims = [], undo = [], ready = false;
const hooks = { render() { } };
const calc = () => { days = Resolve.days(D); plan = Resolve.plan(D); if (Engine.edges) sims = days.map((d, i) => Engine.sim(d, plan[i])); if (typeof Droid !== 'undefined') Droid.sync(); };
/* 모든 수정은 여기를 지난다. 되돌리기, 저장, 화면 갱신을 한 번에 한다. */
const edit = (fn, t) => { const was = { plan: D.plan.map(p => [...p]) }; undo.push(JSON.stringify(D)); if (undo.length > 40) undo.shift(); fn(D); Store.mark(was, D, Date.now()); calc(); save(); hooks.render(); if (t) toast(t, true); };
const doUndo = () => { if (!undo.length) return; const rv = D.rev || []; D = JSON.parse(undo.pop()); const kp = new Set((D.rev || []).map(v => v.id)); if (rv.some(v => !kp.has(v.id))) D.rev = rv.map(v => kp.has(v.id) ? v : { ...v, back: Date.now() }); /* 배포를 되돌려도 이력은 남긴다 */ $('toast').hidden = true; calc(); save(); hooks.render(); };
let tt; const toast = (t, u) => { const e = $('toast'); e.innerHTML = `<span>${esc(t)}</span>${u ? '<button data-a="undo">되돌리기</button>' : ''}`; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, 8000); };

/* ---------- 저장 ---------- */
let key = null, salt = '', base = null, sha = null, timer = 0, busy = false, state = '', localBusy = Promise.resolve();
/* 이 기기를 쓰는 사람. 고르지 않았으면 편집 키가 있는 기기를 첫 번째 사람으로 본다. 배포는 편집 키가 있는 첫 번째 사람만 한다. */
const me = () => { try { return localStorage.getItem('trip-me') || ''; } catch { return ''; } }, whoami = () => me() || (Store.token() ? '0' : '1'), boss = () => !!Store.token() && whoami() === '0';
const setMe = v => { try { localStorage.setItem('trip-me', v); } catch { } if (v === '1') (D.req || []).filter(x => x.who === '0' && !(base.req || []).some(y => y.id === x.id)).forEach(x => x.who = '1'); keep(); save(); hooks.render(); }; // 이 기기에만 있던 요청의 이름도 바로잡는다
const askMe = () => { dlg.innerHTML = `<form method="dialog"><h2>누가 쓰는 기기인가요?</h2><p class="sub">요청과 지출에 이 이름이 적힙니다. 한 번만 고르면 됩니다.</p>${D.people.map((p, i) => `<button type="button" class="go" data-a="me" data-id="${i}"><b>${esc(p)}</b></button>`).join('')}</form>`; onOk = null; if (!dlg.open) dlg.showModal(); };
const dirty = () => JSON.stringify(D) !== JSON.stringify(base);
const setState = (t, no) => { state = t; const b = $('sync'); b.textContent = t; b.className = no ? 'bad' : ''; };
const keep = () => { const d = clone(D), b = clone(base); return localBusy = localBusy.then(async () => { try { localStorage.setItem('trip-local', JSON.stringify(await Store.seal({ d, b }, key, salt))); } catch { setState('이 기기에 저장하지 못함', true); } }); };
const status = () => !dirty() ? setState('최신 상태') : Store.token() ? setState('저장 대기 중') : setState('이 기기에만 저장됨', true);
const save = () => { keep(); status(); if (Store.token() && dirty()) { clearTimeout(timer); timer = setTimeout(publish, 4000); } };
const absorb = async p => { // 다른 사람이 올린 내용을 합친다
  const t = await Store.open(p.box, key); D = clone(Store.fold(base, D, t)); base = t; sha = p.sha; calc();
};
const publish = async () => {
  if (busy) { clearTimeout(timer); timer = setTimeout(publish, 2000); return; }
  if (!Store.token()) return status(); busy = true; clearTimeout(timer); setState('저장 중');
  try {
    for (let n = 0; ; n++) {
      const p = await Store.pull(); if (p.badToken) throw Object.assign(Error(), { status: 401 });
      if (!p.sha) throw Error('연결'); if (p.sha !== sha) { await absorb(p); refresh(); }
      if (!dirty()) break; const sent = clone(D);
      try { sha = await Store.push(await Store.seal(sent, key, salt), p.sha); base = sent; break; } catch (e) { if (![409, 422].includes(e.status) || n > 2) throw e; }
    }
    busy = false; keep(); dirty() ? save() : setState('모두에게 저장됨 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
  } catch (e) { busy = false; setState([401, 403, 404].includes(e.status) ? '편집 키 확인 필요' : '저장 못 함, 눌러서 다시', true); }
};
const refresh = () => { if (!$('dlg').open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) hooks.render(); };
const working = () => (D?.req || []).some(x => x.status === 'Claude 작업 중');
let last = 0; const poll = async back => {
  if (!key || busy || document.hidden || Date.now() - last < (back === true ? 0 : 90000)) return; last = Date.now(); busy = true;
  try { const p = await Store.pull(); if (p.sha && p.sha !== sha) { const j = JSON.stringify(D); await absorb(p); keep(); if (JSON.stringify(D) !== j) { undo = []; refresh(); toast('다른 사람이 바꾼 내용을 반영했습니다.'); } } } catch { } 
  fresh();
  let V = [];
  if (Store.token() && (working() || (D.req || []).some(x => x.prop))) try { const A = await Store.proposals(key); V = A.filter(o => o.verdict); const L = A.filter(o => o.prop && !((D.req || []).find(x => x.id === o.id)?.pv >= o.at)); if (L.length) { edit(D => L.forEach(o => takeProp(D, o))); toast('Claude가 만든 결과가 요청함에 올라왔습니다.'); } } catch { }
  busy = false; if (!/^모두/.test(state)) status(); if (dirty()) save();
  V.forEach(verdict); await inbox();
};
/* 배포를 맡은 기기가 요청 상자의 제안을 가져와 최신 일정으로 다시 계산한다. 저장이 끝난 것만 상자에서 치운다. */
/* 새 버전이 올라오면 옛 화면을 새로고침한다. 입력 중이거나 저장 전이면 기다린다. */
const VER = document.currentScript?.src.split('v=')[1];
const fresh = async () => { try { const v = (await (await fetch('index.html', { cache: 'no-store' })).text()).match(/pages\.js\?v=(\w+)/)?.[1]; if (v && VER && v !== VER && sessionStorage.getItem('trip-ver') !== v && !$('dlg').open && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && !(Store.token() && dirty())) { await localBusy; sessionStorage.setItem('trip-ver', v); location.reload(); } } catch { } };
let taking = false; const inbox = async () => {
  if (taking || !Store.token() || !D?.rk) return; taking = true;
  try {
    const L = await Store.inbox(D.rk, key); let n = 0;
    let paid = 0; for (const o of L) if (o.pay) { if (Book.take(o)) paid++; } else if (takeMd(o)) n++;
    if (n || paid) { toast(n ? `요청함에 새 제안 ${n}건이 올라왔습니다.` : `${D.people[1]}의 예약 기록 ${paid}건을 지출에 넣었습니다.`); await publish(); }
    if (!dirty()) for (const o of L) await Store.done(D.rk, o.num);
  } catch (e) { console.error(e); } taking = false;
};
let checking = 0; setInterval(() => checking && Date.now() - checking < 18e5 && Date.now() - last > 25000 && poll(true), 10000); // Claude Code가 확인하는 동안은 자주 본다
document.addEventListener('visibilitychange', () => poll(checking && Date.now() - last > 5000 || undefined)); setInterval(poll, 120000);

/* ---------- 잠금 ---------- */
const enter = async (k, p) => {
  const t = await Store.open(p.box, k); key = k; salt = p.box.salt; base = t; sha = p.sha; D = clone(t); last = Date.now();
  try { const l = JSON.parse(localStorage.getItem('trip-local')); if (l?.salt === salt) { const o = await Store.open(l, k); D = clone(Store.fold(o.b, o.d, t)); } } catch { }
  try { sessionStorage.setItem('trip-key', JSON.stringify({ salt, k: await Store.exportKey(k) })); } catch { }
  await LS.load(); $('gate').remove(); Globe.show(null); $('app').hidden = false; calc(); status(); hooks.start(); if (p.off) toast('인터넷이 끊겨 마지막으로 받은 일정을 보여 드립니다.'); if (p.badToken) setState('편집 키 확인 필요', true); else if (dirty()) save(); inbox(); if (!me()) askMe(); Book.flush();
};
let first = Store.first(); first.catch(() => { });
$('gf').onsubmit = async e => {
  e.preventDefault(); const b = $('gb'), m = $('gm'); b.disabled = true; m.textContent = ''; b.textContent = '확인 중';
  let p; try { p = await first; } catch { first = Store.first(); first.catch(() => { }); m.textContent = '데이터를 불러오지 못했습니다. 연결을 확인하고 다시 눌러 주세요.'; }
  if (p) try { await enter(await Store.derive($('pw').value, p.box.salt, p.box.it), p); return; } catch (x) { if (!$('gate')) { console.error(x); return; } m.textContent = '비밀번호가 맞지 않습니다.'; $('pw').select(); }
  b.disabled = false; b.textContent = '열기';
};
addEventListener('DOMContentLoaded', async () => { Globe.home('서울'); Globe.show(document.querySelector('#gate .orb')); Globe.to({ n: '시코쿠', la: 33.7, lo: 133.5, sub: '' }, { z: 1.5 }); // 같은 탭에서 새로고침하면 다시 묻지 않는다
  try { const s = JSON.parse(sessionStorage.getItem('trip-key')), p = await first; if (s && s.salt === p.box.salt) return await enter(await Store.importKey(s.k), p); } catch { } $('pw')?.focus();
});

/* ---------- 입력창 ---------- */
const dlg = $('dlg'); let onOk = null, onDel = null;
/* fields: [키, 이름, 종류, 선택지|옵션]. 종류: text num date time area sel off url */
const form = (title, fields, obj, ok, del) => {
  const T = v => v == null ? '' : hm(v);
  dlg.innerHTML = `<form method="dialog" novalidate><h2>${esc(title)}</h2><div class="ff">${fields.map(([k, n, t, o]) => {
    const v = obj[k], id = 'f-' + k, full = ['area', 'off', 'url'].includes(t) || o === 'full' ? 'full' : '';
    if (t === 'off') return `<fieldset class="wk full" data-f="off">쉬는 요일<div>${[1, 2, 3, 4, 5, 6, 0].map(w => `<button type="button" data-tog="${w}" aria-pressed="${(v || []).includes(w)}">${WK[w]}</button>`).join('')}</div></fieldset>`;
    const i = t === 'sel' ? `<select id="${id}">${o.map(([a, b]) => `<option value="${esc(a)}" ${String(v ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>` : t === 'area' ? `<textarea id="${id}">${esc(v)}</textarea>`
      : `<input id="${id}" type="${{ num: 'number', date: 'date', time: 'time', url: 'url' }[t] || 'text'}" ${t === 'num' ? 'min="0" step="any" inputmode="decimal"' : ''} value="${esc(t === 'time' ? T(v) : v)}">`;
    return `<label class="${full}">${n}${i}</label>`;
  }).join('')}</div><p class="err" id="fe" role="alert"></p><div class="bar">${del ? '<button type="button" class="del" data-a="fdel">지우기</button>' : ''}<button type="button" data-a="fno">취소</button><button class="pri">저장</button></div></form>`;
  onDel = del; onOk = () => {
    const r = {}; for (const [k, n, t] of fields) {
      if (t === 'off') { r[k] = [...dlg.querySelectorAll('[data-tog][aria-pressed=true]')].map(b => +b.dataset.tog); continue; }
      const v = $('f-' + k).value.trim(); r[k] = t === 'num' ? (v === '' ? null : Math.max(0, +v)) : t === 'time' ? (v ? +v.slice(0, 2) * 60 + +v.slice(3) : null) : v;
      if (n.endsWith('*') && (r[k] == null || r[k] === '')) { $('fe').textContent = n.replace('*', '') + '을(를) 적어 주세요.'; $('f-' + k).focus(); return; }
      if (t === 'num' && Number.isNaN(r[k])) { $('fe').textContent = n + '은(는) 숫자로 적어 주세요.'; return; }
    }
    dlg.close(); ok(r);
  };
  dlg.showModal();
};
dlg.addEventListener('submit', e => { e.preventDefault(); onOk?.(); });
dlg.addEventListener('close', () => { onOk = onDel = null; });
const ccOk = u => /^https:\/\/claude\.ai\/code\/session_\w+$/.test(u || '');
const act = {
  undo: doUndo, fno: () => dlg.close(), fdel: () => { const f = onDel; dlg.close(); f?.(); },
  me: b => { setMe(b.dataset.id); dlg.close(); setTimeout(Droid.ready, 300); },
  settings() {
    const has = !!Store.token(); if (has && dirty() && !/확인 필요/.test(state)) { publish(); }
    dlg.innerHTML = `<form method="dialog"><h2>저장 설정</h2><p>${has ? '이 기기에 편집 키가 있습니다. 바꾸면 몇 초 뒤 모두에게 저장됩니다.' : '지금 바꾼 내용은 이 기기에만 남습니다. 편집 키는 배포를 맡은 사람의 기기에만 넣습니다.'}</p>
    <div class="ff" style="margin-top:12px"><label class="full">이 기기를 쓰는 사람<select id="mw">${D.people.map((p, i) => `<option value="${i}" ${whoami() === String(i) ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label><label class="full">편집 키<input id="tk" type="password" autocomplete="off" placeholder="github_pat_"></label></div><p class="err" id="fe" role="alert"></p>
    <details ${has ? '' : 'open'}><summary>편집 키 만드는 법 (저장소 주인이 한 번만)</summary><ol><li>${link('https://github.com/settings/personal-access-tokens/new', 'GitHub 토큰 만들기')}를 엽니다.</li><li>Expiration은 여행이 끝난 뒤 날짜로 고릅니다.</li><li>Repository access에서 Only select repositories를 고르고 ${esc(S0())}만 선택합니다.</li><li>Permissions에서 Contents를 Read and write로 바꾸고 만듭니다.</li><li>나온 키를 위 칸에 붙여 넣습니다. 키를 가진 사람은 누구나 배포할 수 있으니 다른 사람에게 주지 마세요.</li></ol></details>
    ${has ? `<h3 style="margin-top:18px">배포 확인용 Claude Code 대화</h3><p class="sub">배포하기를 누르면 이 대화가 열립니다. 비우면 새 작업으로 엽니다.</p><div class="ff"><label class="full">대화 주소<input id="cc" type="url" autocomplete="off" value="${esc(D.cc || '')}" placeholder="https://claude.ai/code/session_"></label></div>
    <h3 style="margin-top:18px">요청 키 ${D.rk ? '(등록됨)' : '(아직 없음)'}</h3><p class="sub">${esc(D.people[1])}이(가) 결과를 요청함에 바로 올리는 데 씁니다. 배포는 할 수 없는 키입니다. 한 번 등록하면 따로 전달하지 않아도 됩니다.</p><div class="ff"><label class="full">요청 키<input id="rk" type="password" autocomplete="off" placeholder="github_pat_"></label></div>
    <details><summary>요청 키 만드는 법</summary><ol><li>${link('https://github.com/settings/personal-access-tokens/new', 'GitHub 토큰 만들기')}를 엽니다.</li><li>Expiration은 여행이 끝난 뒤 날짜로 고릅니다.</li><li>Only select repositories에서 ${esc(S0())}만 선택합니다.</li><li>Permissions에서 Issues만 Read and write로 바꿉니다. Contents는 넣지 마세요.</li><li>나온 키를 위 칸에 붙여 넣고 저장을 누릅니다.</li></ol></details>` : ''}
    <div class="bar">${has ? '<button type="button" class="del" data-a="tkdel">이 기기에서 키 지우기</button><button type="button" data-a="pub">지금 저장</button>' : ''}<button type="button" data-a="fno">닫기</button><button class="pri">저장</button></div></form>`;
    onOk = async () => {
      const t = $('tk').value.trim(), e = $('fe'), k = $('rk')?.value.trim(), c = $('cc')?.value.trim().split(/[?#]/)[0];
      if (c && !ccOk(c)) return e.textContent = '대화 주소는 https://claude.ai/code/session_ 으로 시작해야 합니다.';
      const cch = c !== undefined && c !== (D.cc || ''); if (cch) edit(D => D.cc = c); const mv = $('mw').value, mch = mv !== whoami(); if (mch || !me()) setMe(mv);
      if (k) {
        e.textContent = '요청 키를 확인하는 중입니다.'; let v; try { v = await Store.checkRk(k); } catch { return e.textContent = 'GitHub에 연결하지 못했습니다.'; }
        if (v === 'wide') return e.textContent = '이 키는 배포까지 할 수 있어 등록하지 않았습니다. Issues 권한만 있는 키를 새로 만드세요.';
        if (v !== 'ok') return e.textContent = '이 키로는 요청을 올릴 수 없습니다. 저장소 선택과 Issues 권한을 확인하세요.';
        edit(D => D.rk = k); undo = []; if (!t) { dlg.close(); toast('요청 키를 등록했습니다.'); return publish(); }
      }
      if (!t && (cch || mch)) { dlg.close(); toast('저장했습니다.'); return Store.token() ? publish() : status(); }
      if (!t) return e.textContent = '편집 키를 붙여 넣어 주세요.'; e.textContent = '확인하는 중입니다.';
      let ok = false; try { ok = await Store.check(t); } catch { return e.textContent = 'GitHub에 연결하지 못했습니다.'; }
      if (!ok) return e.textContent = '이 키로는 저장할 수 없습니다. 저장소 선택과 Contents 권한을 확인하세요.';
      Store.setToken(t); dlg.close(); toast('편집 키를 저장했습니다.'); publish(); hooks.render();
    }; dlg.showModal();
  },
  tkdel() { Store.setToken(''); clearTimeout(timer); dlg.close(); status(); hooks.render(); }, pub() { dlg.close(); publish(); }
};
const S0 = () => Store.repo.owner + '/' + Store.repo.name;
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tog) return b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  if (b.dataset.a) act[b.dataset.a]?.(b);
});
addEventListener('beforeunload', e => { if (Store.token() && D && dirty()) e.preventDefault(); });
