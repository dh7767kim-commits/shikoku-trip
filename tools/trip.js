#!/usr/bin/env node
/* 암호화된 여행 데이터를 풀고, 검사하고, 다시 저장한다. 비밀번호는 환경변수 TRIP_PASSWORD, 잠금 열쇠는 TRIP_KEY로만 받는다.
   open: data 브랜치 최신본을 work/trip.json(평문)으로 풀기 / check: 일정 검사 / find 이름: 장소 좌표 찾기 / 
   propose --id 요청id[,id2] --reply "설명" [--title "제목"]: 사이트 요청함에 배포 제안으로 올리기(기본)
   review --id 요청id: 배포 전에 원본 마크다운과 실제 변경 대조 / deploy|reject --id 요청id --reply "확인 내용": 배포하거나 이유를 남기고 돌려보내기
   save: 바로 저장(사용자가 분명히 원할 때만) */
const fs = require('fs'), path = require('path'), { execFileSync: run } = require('child_process');
global.location = { hostname: 'local', pathname: '/' };
const root = path.join(__dirname, '..'), at = f => path.join(root, f), E = require('../engine.js'), R = require('../resolve.js'), S = require('../store.js');
const git = (a, o = {}) => run('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1e8, ...o }).trim(), read = f => JSON.parse(fs.readFileSync(at(f), 'utf8'));
const W = 'work/trip.json', B = 'work/base.json', LK = 'work/lock.json';
const remote = () => { git(['fetch', '-q', 'origin', '+refs/heads/data:refs/remotes/origin/data']); return { box: JSON.parse(git(['show', 'refs/remotes/origin/data:trip.json'])), head: git(['rev-parse', 'refs/remotes/origin/data']) }; };
const unlock = async box => { const pw = process.env.TRIP_PASSWORD, tk = process.env.TRIP_KEY; if (!pw && !tk) throw 'TRIP_KEY(명령에 있으면) 또는 TRIP_PASSWORD 환경변수가 필요합니다.'; const key = tk ? await S.importKey(tk) : await S.derive(pw, box.salt, box.it); try { return { key, d: await S.open(box, key) }; } catch { throw '비밀번호가 맞지 않습니다.'; } };
const sims = D => { const days = R.days(D), plan = R.plan(D); return days.map((d, i) => ({ d, s: E.sim(d, plan[i]) })); };
const check = (D, quiet) => {
  E.load(read('roads.json')); let bad = 0;
  const ids = D.plan.flat().map(x => x.id); if (new Set(ids).size !== ids.length) { bad++; console.log('! 같은 id가 두 번 있습니다'); }
  D.plan.flat().forEach(x => { if (!x.slot && !x.swap && !(x.la > 32.6 && x.la < 34.45 && x.lo > 131.9 && x.lo < 134.9)) { bad++; console.log('! 좌표가 시코쿠 밖입니다:', x.id, x.n); } });
  sims(D).forEach(({ d, s }) => { if (!quiet || s.bad.length) console.log(`\n${d.date} ${d.t}: ${Math.round(s.km)}km, 운전 ${s.drive}분, 끝 ${E.hm(s.end)}`);
    if (!quiet) s.rows.forEach(r => console.log(`  ${E.hm(r.st)}~${E.hm(r.en)} [${r.s.id}] ${r.s.n} (${r.leg.mode} ${r.leg.min}분${r.cut ? `, 체류 ${r.cut}분 짧아짐` : ''})`));
    s.bad.forEach(b => { bad++; console.log(`  ! ${b.id}: ${b.m}`); }); });
  console.log(bad ? `\n문제 ${bad}개` : '\n문제 없음'); return !bad;
};
/* 최신본을 받아 고치고 암호화해 data 브랜치에 올린다. 그 사이 바뀌었으면 다시 한다. */
const upload = async fn => {
  for (let n = 0; n < 4; n++) {
    const r = remote(), { key, d } = await unlock(r.box); if (r.box.salt !== read(LK).salt) throw '비밀번호가 바뀌었습니다. open부터 다시 하세요.';
    const old = JSON.stringify(d), out = fn(d); if (JSON.stringify(out) === old) return null;
    const blob = git(['hash-object', '-w', '--stdin'], { input: JSON.stringify(await S.seal(out, key, r.box.salt)) }), tree = git(['mktree'], { input: `100644 blob ${blob}\ttrip.json\n` }), c = git(['commit-tree', tree, '-p', r.head, '-m', '여행 데이터 저장']);
    try { git(['push', '-q', 'origin', c + ':refs/heads/data'], { stdio: ['pipe', 'pipe', 'pipe'] }); return out; } catch (e) { if (/fetch first|non-fast|stale info|cannot lock/.test(String(e.stderr))) continue; throw { push: String(e.stderr) }; }
  } throw { push: '다른 사람이 계속 저장하고 있습니다.' };
};
/* data 브랜치에 쓸 수 없는 세션이면 claude/ 브랜치에 암호화한 제안 파일을 남긴다. 사이트가 찾아 읽는다. */
const side = async (o, what = '제안을') => {
  const r = remote(), { key } = await unlock(r.box), blob = git(['hash-object', '-w', '--stdin'], { input: JSON.stringify(await S.seal(o, key, r.box.salt)) });
  const ls = git(['ls-tree', 'HEAD']).split('\n').filter(l => !l.endsWith('\tproposal.json')), tree = git(['mktree'], { input: [...ls, `100644 blob ${blob}\tproposal.json`].join('\n') + '\n' }), c = git(['commit-tree', tree, '-p', 'HEAD', '-m', '배포 제안']);
  const cur = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  for (const b of [cur.startsWith('claude/') && cur, 'claude/proposal-' + o.id.replace(/[^\w-]/g, '')].filter(Boolean)) try { git(['push', '-q', 'origin', `${c}:refs/heads/${b}`], { stdio: ['pipe', 'pipe', 'pipe'] }); console.log(`${b} 브랜치에 ${what} 올렸습니다. 배포 담당 기기에서 사이트를 열면 자동으로 처리합니다. PR은 만들지 않습니다.`); return true; } catch { }
  return false;
};
const arg = (A, k) => { const i = A.indexOf('--' + k); return i < 0 ? '' : A[i + 1] || ''; };
/* 원본 마크다운(보낸 사람이 본 내용)과 제안이 실제로 바꾸는 내용을 대조한다 */
const compare = (D, x) => {
  E.load(read('roads.json')); const N = S.apply(D, x.prop), P = [], flat = d => new Map(R.plan(d).flatMap((p, i) => p.map((s, j) => [s.id, { s, i, j }]))), a = flat(D), b = flat(N), same = (p, q) => JSON.stringify(p ?? null) === JSON.stringify(q ?? null);
  const add = [...b.values()].filter(y => !a.has(y.s.id)), gone = [...a.values()].filter(y => !b.has(y.s.id)), moved = [...b.values()].filter(y => a.has(y.s.id) && a.get(y.s.id).i !== y.i), chg = [...b.values()].filter(y => a.has(y.s.id) && !same(a.get(y.s.id).s, y.s));
  const old = sims(D), now = sims(N), bad = now.flatMap(({ d, s }, i) => s.bad.filter(q => !old[i].s.bad.some(z => z.id === q.id && z.m === q.m)).map(q => `${d.date} ${b.get(q.id)?.s.n || ''} ${q.m}`));
  const ks = Object.keys(x.prop.m); if (!x.md) return { N, now, old, bad, P, none: true, add };
  const m = [...x.md.matchAll(/```json\s*([\s\S]*?)```/g)].pop(); let o; try { o = JSON.parse(m[1]); } catch { return { N, now, old, bad, add, P: ['원본에서 변경 내용(json)을 읽을 수 없습니다'] }; }
  const ops = o.ops || [], of = k => ops.filter(q => q.op === k), tm = t => { const q = String(t ?? '').match(/^(\d{1,2}):(\d{2})/); return q ? +q[1] * 60 + +q[2] : null; }, wk = q => (q.off || []).map(w => '일월화수목금토'.indexOf(w[0])).filter(w => w >= 0);
  new Set(add.map(y => y.s.n)).forEach(n => { const q = of('add').filter(z => String(z.n).trim().slice(0, 60) === n).length, r = add.filter(y => y.s.n === n).length; if (q && r !== q) P.push(`${n}: 원본은 ${q}번, 실제 변경은 ${r}번 추가합니다`); });
  if (!same(o.ids?.[0], x.id)) P.push('원본의 요청 번호가 다릅니다');
  of('add').forEach(q => { const y = add.find(y => y.s.n === String(q.n).trim().slice(0, 60)); if (!y) return P.push(`원본의 "${q.n}"이(가) 실제 변경에 없습니다`); const s = y.s;
    if (Math.abs(s.la - q.la) > 1e-6 || Math.abs(s.lo - q.lo) > 1e-6) P.push(`${s.n}: 좌표가 다릅니다`); if (q.d && s.d !== Math.min(600, Math.max(5, +q.d))) P.push(`${s.n}: 머무는 시간이 다릅니다`); if ((s.yen || 0) !== (+q.yen || 0)) P.push(`${s.n}: 비용이 다릅니다`);
    if ((s.open ?? null) !== tm(q.open) || (s.close ?? null) !== tm(q.close) && (s.close ?? 0) - 1440 !== tm(q.close)) P.push(`${s.n}: 영업시간이 다릅니다`); if (!same([...(s.off || [])].sort(), wk(q).sort())) P.push(`${s.n}: 쉬는 요일이 다릅니다`);
    const w = x.md.split('```json')[0].match(new RegExp(`추가 (\\d\\d:\\d\\d~\\d\\d:\\d\\d) ${s.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)), r = now[y.i].s.rows.find(r => r.s.id === s.id), t = `${E.hm(r.st)}~${E.hm(r.en)}`; if (!w || w[1] !== t) P.push(`${s.n}: 원본에는 ${w?.[1] || '시각이 없음'}, 지금 계산은 ${now[y.i].d.date} ${t}`); });
  add.filter(y => !of('add').some(q => String(q.n).trim().slice(0, 60) === y.s.n)).forEach(y => P.push(`원본에 없는 장소가 추가됩니다: ${y.s.n}`));
  of('remove').forEach(q => { if (!gone.some(y => y.s.id === q.id)) P.push(`원본은 ${q.id}을(를) 빼지만 실제로는 남아 있습니다`); }); gone.filter(y => !of('remove').some(q => q.id === y.s.id)).forEach(y => P.push(`원본에 없는데 빠지는 장소: ${y.s.n}`));
  moved.filter(y => !of('move').some(q => q.id === y.s.id)).forEach(y => P.push(`원본에 없는데 날짜가 바뀌는 장소: ${y.s.n}`)); chg.filter(y => !of('time').some(q => q.id === y.s.id) && !(of('hotel').length && (y.s.slot || y.s.swap))).forEach(y => P.push(`원본에 없는데 내용이 바뀌는 장소: ${y.s.n}`));
  const okk = new Set([...(ops.some(q => ['add', 'remove', 'move', 'time'].includes(q.op)) ? ['plan'] : []), ...(of('hotel').length ? ['stays'] : []), ...(of('shop').length ? ['shop'] : [])]); ks.filter(k => !okk.has(k)).forEach(k => P.push(`원본에 없는 묶음이 바뀝니다: ${k}`));
  if (of('hotel').some(q => { const t = N.stays.find(s => s.id === q.stay), h = t?.opts.find(h => h.id === t.sel); return !h || h.n !== q.n || h.yen !== +q.yen; })) P.push('숙소 내용이 원본과 다릅니다'); if (of('shop').some(q => !N.shop.some(s => s.n === q.n))) P.push('쇼핑 항목이 원본과 다릅니다');
  return { N, now, old, bad, P, add };
};
const pick = (d, id) => { const x = (d.req || []).find(y => y.id === id); if (!x?.prop || x.status !== '배포 대기') throw '배포를 기다리는 제안이 아닙니다. 이미 처리했는지 사이트 요청함을 확인하세요.'; return x; };
const RV = 'work/review.json';
const settle = async (A, ok) => {
  const id = arg(A, 'id'), reply = arg(A, 'reply'); if (!reply) throw '--reply에 확인한 내용을 적어 주세요.'; let rv; try { rv = read(RV); } catch { } if (rv?.id !== id) throw '먼저 review를 실행하세요.'; const now = Date.now();
  try {
    await upload(d => {
      const x = pick(d, id); if ((x.pv ?? null) !== rv.pv) throw '확인하는 사이에 제안이 바뀌었습니다. review부터 다시 하세요.';
      if (!ok) { x.ck = { ok: 0, reply, at: now }; S.step(x, now, '크로스체크에서 문제 발견', reply); return d; }
      const c = compare(d, x); if (c.P.length || c.bad.length) throw '원본과 다르거나 시간이 맞지 않아 배포하지 않았습니다.\n' + [...c.P, ...c.bad].join('\n');
      const N = c.N; S.record(E, R, d, N, x, now, { ok: 1, reply, user: A.includes('--approved') }); N.req.filter(y => y.id === id || y.with === id).forEach(y => { y.status = '반영됨'; y.done = 1; ['prop', 'ans', 'md', 'hs'].forEach(k => delete y[k]); }); N.req.find(y => y.id === id).ck = { ok: 1, reply, at: now }; return S.mark(d, N, now);
    });
    console.log(ok ? '배포했습니다. 사이트를 새로고침하면 보입니다.' : '배포하지 않고 요청함에 이유를 남겼습니다.');
  } catch (e) { if (!e.push) throw e; if (!await side({ id, pv: rv.pv ?? undefined, at: now, verdict: { ok: ok ? 1 : 0, reply } }, '확인 결과를')) throw e; }
};
const cmd = {
  async review(...A) {
    await cmd.open(); const id = arg(A, 'id'), D = read(B), x = pick(D, id), c = compare(D, x); fs.writeFileSync(at('work/proposal.md'), x.md || ''); fs.writeFileSync(at(RV), JSON.stringify({ id, pv: x.pv ?? null }));
    console.log(`\n요청: ${x.n}${x.why ? ' / 조건: ' + x.why : ''}\n답변: ${x.reply || ''}`); console.log(x.md ? '\n원본: work/proposal.md' : '\n원본 마크다운이 없는 제안입니다. 아래 실제 변경만 확인하세요.');
    c.add.forEach(({ s, i }) => console.log(`추가: ${c.now[i].d.date} ${s.n} / ${s.ja} / ${s.la},${s.lo} / 영업 ${s.open != null ? E.hm(s.open) : '?'}~${s.close != null ? E.hm(s.close) : '?'} / 쉬는 요일 ${(s.off || []).map(w => '일월화수목금토'[w]).join('') || '?'} / ${s.note || ''}`));
    c.now.forEach(({ d, s }, i) => { const f = q => q.rows.map(r => `  ${E.hm(r.st)}~${E.hm(r.en)} ${r.s.n}`).join('\n'); if (f(s) !== f(c.old[i].s)) console.log(`\n${d.date} 운전 ${c.old[i].s.drive}분에서 ${s.drive}분\n${f(s)}`); });
    const L = [...c.P, ...c.bad]; console.log(L.length ? '\n대조 결과: 문제 ' + L.length + '개\n' + L.map(q => '! ' + q).join('\n') : c.none ? '\n일정 검사: 문제 없음' : '\n대조 결과: 원본과 일치, 일정 문제 없음'); process.exitCode = L.length ? 1 : 0;
  },
  deploy: (...A) => settle(A, true), reject: (...A) => settle(A, false),
  async open() { const r = remote(), { d } = await unlock(r.box); delete d.rk; fs.mkdirSync(at('work'), { recursive: true }); for (const f of [W, B]) fs.writeFileSync(at(f), JSON.stringify(d, null, 1)); fs.writeFileSync(at(LK), JSON.stringify({ salt: r.box.salt })); console.log(W + '에 풀었습니다.'); (d.req || []).filter(x => x.status === '시키기').forEach(x => console.log(`[${x.id}] ${x.kind}: ${x.n}${x.why ? ' / 조건: ' + x.why : ''}`)); },
  check() { process.exitCode = check(read(W)) ? 0 : 1; },
  find(q) { if (!q) throw '장소 이름을 적어 주세요.'; const n = s => s.normalize('NFKC').toLowerCase().replace(/\s/g, ''); read('places.json').filter(p => n(p[0]).includes(n(q))).slice(0, 15).forEach(p => console.log(p[0], p[1], p[2], p[4] || '')); },
  async propose(...A) {
    const opt = k => { const i = A.indexOf('--' + k); return i < 0 ? '' : A[i + 1] || ''; }, ids = opt('id').split(',').filter(Boolean), reply = opt('reply');
    if (!reply) throw '--reply에 무엇을 왜 바꿨는지 한두 문장으로 적어 주세요.'; if (!ids.length) ids.push('c' + Date.now().toString(36));
    const prop = S.diff(read(B), read(W)); if (!Object.keys(prop.m).length) throw '바뀐 내용이 없습니다. work/trip.json을 먼저 고치세요.';
    if (!check(S.apply(read(B), prop), true)) throw '검사에서 걸려 올리지 않았습니다.';
    const o = { id: ids[0], ids, kind: opt('kind') || '장소 추가', n: opt('title') || 'Claude 제안', reply, prop, at: Date.now() }, code = () => { fs.writeFileSync(at('work/proposal.txt'), S.code(o)); console.log('저장소에 올리지 못했습니다. work/proposal.txt의 코드를 사용자에게 주고, 사이트 요청함의 "받은 답변 넣기"에 넣게 하세요.'); };
    try {
      await upload(d => { d.req ||= []; ids.forEach((id, i) => { let x = d.req.find(y => y.id === id); if (!x) d.req.push(x = { id, who: '0', kind: o.kind, day: '', date: new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), n: o.n }); delete x.done; x.status = '배포 대기'; if (i) x.with = ids[0]; else { delete x.with; x.prop = prop; x.reply = reply; x.pv = o.at; S.step(x, o.at, '답변 등록', reply); ['ck', 'md', 'ans', 'chk'].forEach(k => delete x[k]); } }); return d; });
      console.log('요청함에 배포 제안으로 올렸습니다. 사용자가 사이트에서 배포하기를 눌러야 반영됩니다.');
    } catch (e) { if (e.push) { if (await side(o)) return; console.error(e.push); code(); } else throw e; }
  },
  async save(flag) {
    const out = await upload(d => { const o = S.fold(read(B), read(W), d); if (!check(o, true) && flag !== '--force') throw '검사에서 걸려 저장하지 않았습니다.'; return o; });
    if (!out) return console.log('바뀐 내용이 없습니다.'); for (const f of [W, B]) fs.writeFileSync(at(f), JSON.stringify(out, null, 1)); console.log('저장했습니다. 사이트를 새로고침하면 보입니다.');
  }
};
const [, , c, ...a] = process.argv;
(async () => { if (!cmd[c]) throw '사용법: node tools/trip.js open | check | find 이름 | propose | review | deploy | reject | save'; await cmd[c](...a); })().catch(e => { console.error(e.push || e); process.exitCode = 1; });
