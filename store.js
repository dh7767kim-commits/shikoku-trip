/* 암호화, 합치기, GitHub 저장. 여행 데이터는 비밀번호로 잠근 파일 하나로만 저장소에 올라간다. */
(function (root) {
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const te = new TextEncoder(), td = new TextDecoder(), ITER = 600000, sub = () => crypto.subtle;
  const S = {};
  S.derive = async (pw, salt, it = ITER) => sub().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: un(salt), iterations: it }, await sub().importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  S.salt = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  S.exportKey = async k => b64(new Uint8Array(await sub().exportKey('raw', k)));
  S.importKey = s => sub().importKey('raw', un(s), 'AES-GCM', true, ['encrypt', 'decrypt']);
  S.seal = async (obj, key, salt) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return { v: 1, it: ITER, salt, iv: b64(iv), data: b64(new Uint8Array(await sub().encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj))))) }; };
  S.open = async (box, key) => JSON.parse(td.decode(await sub().decrypt({ name: 'AES-GCM', iv: un(box.iv) }, key, un(box.data))));

  /* 둘이 동시에 고쳤을 때: 마지막으로 같았던 상태를 기준으로 항목마다 합친다. 같은 칸을 둘 다 고치면 지금 저장하는 쪽이 남는다. */
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), isO = x => x && typeof x === 'object' && !Array.isArray(x);
  const ids = a => Array.isArray(a) && a.every(x => isO(x) && x.id);
  const merge = S.merge = (b, m, t) => {
    if (eq(m, b) || eq(m, t)) return t; if (eq(t, b)) return m;
    if (isO(m) && isO(t)) {
      const o = {}; for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
        const v = merge(b?.[k], m[k], t[k]); if (v !== undefined) o[k] = v;
      } return o;
    }
    if (ids(m) && ids(t) && ids(b || [])) {
      const B = new Map((b || []).map(x => [x.id, x])), M = new Map(m.map(x => [x.id, x])), T = new Map(t.map(x => [x.id, x])), f = x => x.map(y => y.id).join();
      const lead = f(m) !== f(b || []) ? m : t, rest = lead === m ? t : m, order = lead.map(x => x.id);
      rest.forEach((x, i) => { if (!order.includes(x.id)) { const p = i ? order.indexOf(rest[i - 1].id) : -1; order.splice(p < 0 && i ? order.length : p + 1, 0, x.id); } });
      return order.map(id => {
        const bb = B.get(id), mm = M.get(id), tt = T.get(id);
        if (mm && tt) return merge(bb, mm, tt);
        return bb ? (eq(mm || tt, bb) ? undefined : mm || tt) : mm || tt; // 한쪽이 지웠으면 지우되, 다른 쪽이 고쳤으면 남긴다
      }).filter(Boolean);
    }
    if (Array.isArray(m) && Array.isArray(t) && m.length === t.length && m.every(Array.isArray)) return m.map((x, i) => merge(b?.[i], x, t[i]));
    return m;
  };
  /* 날짜 사이를 옮긴 장소가 합친 뒤 두 번 나오지 않게 한다 */
  S.fold = (b, m, t) => {
    const o = merge(b, m, t);
    // Claude가 올린 제안은 기준 상태에 없던 요청이라도 이 기기의 옛 상태에 덮이지 않는다
    if (o.req) o.req = o.req.map(x => { const bb = (b.req || []).find(y => y.id === x.id), tt = (t.req || []).find(y => y.id === x.id), mm = (m.req || []).find(y => y.id === x.id); return tt && mm && (tt.prop && !bb?.prop && !mm.prop && !mm.done || tt.done && !bb?.done && !mm.done && (!bb || mm.prop)) ? tt : x; });
    // 제안은 한 덩어리다. 같은 요청에 제안이 두 번 올라오면 섞지 않고 나중 것을 쓴다
    if (o.req) o.req = o.req.map(x => {
      const mm = (m.req || []).find(y => y.id === x.id), tt = (t.req || []).find(y => y.id === x.id); if (!x.prop || !mm?.prop || !tt?.prop || eq(mm.prop, tt.prop)) return x;
      const w = (mm.pv || 0) >= (tt.pv || 0) ? mm : tt, y = { ...x }; ['prop', 'md', 'ans', 'chk', 'reply', 'pv', 'ck'].forEach(k => { if (w[k] === undefined) delete y[k]; else y[k] = w[k]; }); return y;
    });
    if (!o.plan) return o; const at = (p, id) => p.findIndex(d => d.some(x => x.id === id)), seen = new Map();
    o.plan.forEach((d, i) => d.forEach(x => seen.set(x.id, [...(seen.get(x.id) || []), i])));
    seen.forEach((L, id) => { if (L.length < 2) return; const moved = at(m.plan, id) !== at(b.plan, id) ? at(m.plan, id) : at(t.plan, id), keep = L.includes(moved) ? moved : L[0]; let one = false; o.plan = o.plan.map((d, i) => d.filter(x => x.id !== id || (i === keep && !one && (one = true)))); });
    return o;
  };

  /* 제안: 바뀐 묶음만 기준(b)과 결과(m)로 담는다. 배포를 누를 때 그 시점의 데이터와 합친다. */
  const KEYS = S.keys = ['days', 'plan', 'stays', 'wish', 'pack', 'book', 'shop', 'info', 'car', 'extra', 'ryokan'];
  S.diff = (b, m) => { const p = { b: {}, m: {} }; KEYS.forEach(k => { if (!eq(b[k], m[k])) { p.b[k] = b[k]; p.m[k] = m[k]; } }); return p; };
  /* 일정에 처음 들어온 장소에 추가 시각(nt)을 남긴다. 다른 날로 옮긴 것은 새 장소로 보지 않는다 */
  S.mark = (old, D, t) => { const had = new Set((old.plan || []).flat().map(s => s.id)); D.plan = D.plan.map(p => p.map(s => had.has(s.id) || s.nt !== undefined ? s : { ...s, nt: t })); return D; };
  S.apply = (D, p) => { const ks = Object.keys(p.m).filter(k => KEYS.includes(k)), pick = o => Object.fromEntries(ks.map(k => [k, o[k]])); return { ...D, ...S.fold(pick(p.b), pick(p.m), pick(D)) }; };
  /* 배포 이력: 요청마다 거친 절차(hs)를 모았다가 배포할 때 바뀐 내용과 함께 rev에 남긴다 */
  S.step = (x, at, t, note = '') => { const id = 's' + at.toString(36) + t.length; if (!(x.hs ||= []).some(h => h.id === id)) x.hs = [...x.hs, { id, at, t, note }]; };
  const OTHER = { stays: '숙소', wish: '추천 후보', pack: '준비물', book: '예약', shop: '쇼핑 리스트', info: '쇼핑 정보', car: '차량', extra: '예상 비용', ryokan: '료칸 비교', days: '날짜 정보' };
  S.changes = (E, R, a, b) => {
    const run = D => { const p = R.plan(D); return R.days(D).map((d, i) => ({ d, s: E.sim(d, p[i]) })); }, A = run(a), B = run(b), tm = r => `${E.hm(r.st)}~${E.hm(r.en)}`, L = [];
    const had = new Set(A.flatMap(x => x.s.rows.map(r => r.s.id))), has = new Set(B.flatMap(x => x.s.rows.map(r => r.s.id)));
    B.forEach(({ d, s }, i) => {
      const o = A[i].s, l = []; s.rows.forEach(r => { const q = o.rows.find(y => y.s.id === r.s.id); if (!q) l.push(`${had.has(r.s.id) ? '다른 날에서 옮겨 옴' : '추가'}: ${r.s.n} ${tm(r)}`); else if (q.s.n !== r.s.n) l.push(`변경: ${q.s.n} → ${r.s.n}`); else if (tm(q) !== tm(r)) l.push(`시간: ${r.s.n} ${tm(q)} → ${tm(r)}`); });
      o.rows.forEach(r => { if (!s.rows.some(y => y.s.id === r.s.id)) l.push(`${has.has(r.s.id) ? '다른 날로 옮김' : '뺌'}: ${r.s.n}`); }); if (l.length) L.push({ date: d.date, was: o.drive, now: s.drive, l });
    });
    const ks = Object.keys(OTHER).filter(k => !eq(a[k], b[k])); return { days: L, etc: ks.map(k => OTHER[k]) };
  };
  S.record = (E, R, a, b, x, at, ck) => {
    const made = /^r[a-z0-9]{11}$/.test(x.id) ? parseInt(x.id.slice(1, 9), 36) : 0, st = [...(x.hs || [])].sort((p, q) => p.at - q.at).map(({ at, t, note }) => ({ at, t, note }));
    if (x.pv && !st.some(h => h.t === '답변 등록')) st.unshift({ at: x.pv, t: '답변 등록', note: '' });
    st.unshift({ at: made > 1.7e12 && made < at ? made : 0, t: '요청', note: '' }); if (ck?.ok) st.push({ at, t: ck.user ? '남은 문제를 알고 직접 승인' : '크로스체크 통과', note: ck.reply || '' }); st.push({ at, t: ck?.ok ? '배포' : '확인 없이 배포', note: '' });
    let id = `v${x.id}${(x.pv || 0).toString(36)}`; while ((b.rev || []).some(v => v.id === id)) id += 'b';
    b.rev = [...(b.rev || []), { id, at, req: x.id, who: x.who, kind: x.kind, n: x.n, reply: x.reply || '', how: ck?.ok ? ck.user ? 'user' : 'check' : 'direct', steps: st, ch: S.changes(E, R, a, b), md: x.md || '' }]; return b;
  };
  const enc = o => b64(te.encode(JSON.stringify(o)));
  S.code = o => 'TRIP1.' + enc(o);
  S.uncode = s => { const m = String(s).replace(/\s/g, '').match(/TRIP1\.([A-Za-z0-9+/=]+)/); if (!m) return null; try { const o = JSON.parse(td.decode(un(m[1]))); return o?.id && isO(o.prop?.m) && isO(o.prop?.b) ? o : null; } catch { return null; } };

  /* GitHub 저장소: 페이지 주소에서 소유자와 이름을 알아낸다 */
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  S.repo = h.endsWith('.github.io') ? { owner: h.split('.')[0], name: seg || h } : { owner: 'local', name: 'local' };
  const BR = 'data', FILE = 'trip.json', api = p => `https://api.github.com/repos/${S.repo.owner}/${S.repo.name}${p}`;
  S.token = () => { try { return localStorage.getItem('trip-token') || ''; } catch { return ''; } };
  S.setToken = t => { try { t ? localStorage.setItem('trip-token', t) : localStorage.removeItem('trip-token'); } catch { } };
  const head = t => ({ Accept: 'application/vnd.github+json', ...(t ? { Authorization: 'Bearer ' + t } : {}) });
  /* 마지막으로 받은 잠긴 데이터를 기기에 두어, 인터넷이 끊겨도 비밀번호로 열 수 있게 한다 */
  const hold = box => { try { localStorage.setItem('trip-box', JSON.stringify(box)); } catch { } };
  S.first = async () => { try { return await S.pull(); } catch (e) { let b = null; try { b = JSON.parse(localStorage.getItem('trip-box')); } catch { } if (b?.data) return { box: b, sha: null, off: true }; throw e; } };
  S.pull = async () => { const p = await pull(); hold(p.box); return p; };
  const pull = async () => {
    try {
      const r = await fetch(api(`/contents/${FILE}?ref=${BR}`), { headers: head(S.token()), cache: 'no-store' });
      if (r.ok) { const j = await r.json(); return { box: JSON.parse(td.decode(un(j.content.replace(/\s/g, '')))), sha: j.sha }; }
      if (r.status === 401 && S.token()) { const q = await fetch(api(`/contents/${FILE}?ref=${BR}`), { headers: head(), cache: 'no-store' }); if (q.ok) { const j = await q.json(); return { box: JSON.parse(td.decode(un(j.content.replace(/\s/g, '')))), sha: j.sha, badToken: true }; } }
    } catch { }
    const r = await fetch(`https://raw.githubusercontent.com/${S.repo.owner}/${S.repo.name}/${BR}/${FILE}`, { cache: 'no-store' }).catch(() => null);
    if (r?.ok) return { box: await r.json(), sha: null };
    const f = await fetch(FILE, { cache: 'no-store' }); if (!f.ok) throw Error('데이터 없음'); return { box: await f.json(), sha: null };
  };
  S.push = async (box, sha) => {
    const r = await fetch(api('/contents/' + FILE), { method: 'PUT', headers: head(S.token()), body: JSON.stringify({ message: '여행 데이터 저장', content: b64(te.encode(JSON.stringify(box))), branch: BR, ...(sha ? { sha } : {}) }) });
    if (r.ok) { hold(box); return (await r.json()).content.sha; } const e = Error('저장 실패 ' + r.status); e.status = r.status; throw e;
  };
  /* Claude 세션이 data 브랜치에 쓸 수 없을 때 claude/ 브랜치에 남긴 암호화된 제안을 찾는다 */
  const seen = new Set();
  S.proposals = async key => {
    const r = await fetch(api('/git/matching-refs/heads/claude/'), { headers: head(S.token()), cache: 'no-store' }); if (!r.ok) return []; const out = [];
    for (const x of (await r.json()).slice(-20)) {
      const k = x.ref + x.object.sha; if (seen.has(k)) continue;
      const q = await fetch(api('/contents/proposal.json?ref=' + encodeURIComponent(x.ref.replace('refs/heads/', ''))), { headers: head(S.token()), cache: 'no-store' }); if (!q.ok && q.status !== 404) continue; seen.add(k); if (!q.ok) continue;
      try { const o = await S.open(JSON.parse(td.decode(un((await q.json()).content.replace(/\s/g, '')))), key); if (o?.id && (isO(o.verdict) || isO(o.prop?.m) && isO(o.prop?.b))) out.push(o); } catch { }
    } return out;
  };
  /* 요청 상자: 배포 권한이 없는 사람은 이슈 쓰기만 되는 요청 키로 암호화한 제안을 이슈에 올린다 */
  const post = (t, p, m, o) => fetch(api(p), { method: m, headers: head(t), body: JSON.stringify(o) });
  S.send = async (rk, box) => { const r = await post(rk, '/issues', 'POST', { title: 'trip request', body: JSON.stringify(box) }); if (r.status !== 201) throw Error('이슈 ' + r.status); return (await r.json()).number; };
  S.done = (rk, n) => post(rk, '/issues/' + n, 'PATCH', { state: 'closed' });
  S.inbox = async (rk, key) => {
    const r = await fetch(api('/issues?state=open&per_page=50&direction=asc'), { headers: head(rk), cache: 'no-store' }); if (!r.ok) return []; const out = [];
    for (const x of await r.json()) if (x.title === 'trip request') try { const o = await S.open(JSON.parse(x.body), key); if (typeof o.md === 'string' || o.pay) out.push({ ...o, num: x.number }); } catch { } // 비밀번호로 잠기지 않은 글은 무시한다
    return out;
  };
  /* 요청 키는 여행 데이터에 함께 들어가므로 코드와 데이터를 고칠 수 있는 키는 받지 않는다 */
  S.checkRk = async t => {
    if ((await post(t, '/git/blobs', 'POST', { content: 'x', encoding: 'utf-8' })).status === 201) return 'wide';
    const r = await post(t, '/issues', 'POST', { title: 'trip key check', body: 'ok' }); if (r.status !== 201) return 'no'; await S.done(t, (await r.json()).number); return 'ok';
  };
  S.check = async t => { const r = await fetch(api(''), { headers: head(t), cache: 'no-store' }); if (!r.ok) return false; return !!(await r.json()).permissions?.push; };
  root.Store = S; if (typeof module !== 'undefined') module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
