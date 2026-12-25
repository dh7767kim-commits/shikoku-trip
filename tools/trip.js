#!/usr/bin/env node
/* 암호화된 여행 데이터를 풀고, 검사하고, 다시 저장한다. 비밀번호는 환경변수 TRIP_PASSWORD, 잠금 열쇠는 TRIP_KEY로만 받는다.
   open: data 브랜치 최신본을 work/trip.json(평문)으로 풀기 / check: 일정 검사 / find 이름: 장소 좌표 찾기 / 
   propose --id 요청id[,id2] --reply "설명" [--title "제목"]: 사이트 요청함에 배포 제안으로 올리기(기본) / save: 바로 저장(사용자가 분명히 원할 때만) */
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
const side = async o => {
  const r = remote(), { key } = await unlock(r.box), blob = git(['hash-object', '-w', '--stdin'], { input: JSON.stringify(await S.seal(o, key, r.box.salt)) });
  const ls = git(['ls-tree', 'HEAD']).split('\n').filter(l => !l.endsWith('\tproposal.json')), tree = git(['mktree'], { input: [...ls, `100644 blob ${blob}\tproposal.json`].join('\n') + '\n' }), c = git(['commit-tree', tree, '-p', 'HEAD', '-m', '배포 제안']);
  const cur = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  for (const b of [cur.startsWith('claude/') && cur, 'claude/proposal-' + o.id.replace(/[^\w-]/g, '')].filter(Boolean)) try { git(['push', '-q', 'origin', `${c}:refs/heads/${b}`], { stdio: ['pipe', 'pipe', 'pipe'] }); console.log(`${b} 브랜치에 제안을 올렸습니다. 사이트 요청함이 자동으로 찾아 보여줍니다. PR은 만들지 않습니다.`); return true; } catch { }
  return false;
};
const cmd = {
  async open() { const r = remote(), { d } = await unlock(r.box); fs.mkdirSync(at('work'), { recursive: true }); for (const f of [W, B]) fs.writeFileSync(at(f), JSON.stringify(d, null, 1)); fs.writeFileSync(at(LK), JSON.stringify({ salt: r.box.salt })); console.log(W + '에 풀었습니다.'); (d.req || []).filter(x => x.status === '시키기').forEach(x => console.log(`[${x.id}] ${x.kind}: ${x.n}${x.why ? ' / 조건: ' + x.why : ''}`)); },
  check() { process.exitCode = check(read(W)) ? 0 : 1; },
  find(q) { if (!q) throw '장소 이름을 적어 주세요.'; const n = s => s.normalize('NFKC').toLowerCase().replace(/\s/g, ''); read('places.json').filter(p => n(p[0]).includes(n(q))).slice(0, 15).forEach(p => console.log(p[0], p[1], p[2], p[4] || '')); },
  async propose(...A) {
    const opt = k => { const i = A.indexOf('--' + k); return i < 0 ? '' : A[i + 1] || ''; }, ids = opt('id').split(',').filter(Boolean), reply = opt('reply');
    if (!reply) throw '--reply에 무엇을 왜 바꿨는지 한두 문장으로 적어 주세요.'; if (!ids.length) ids.push('c' + Date.now().toString(36));
    const prop = S.diff(read(B), read(W)); if (!Object.keys(prop.m).length) throw '바뀐 내용이 없습니다. work/trip.json을 먼저 고치세요.';
    if (!check(S.apply(read(B), prop), true)) throw '검사에서 걸려 올리지 않았습니다.';
    const o = { id: ids[0], ids, kind: opt('kind') || '장소 추가', n: opt('title') || 'Claude 제안', reply, prop, at: Date.now() }, code = () => { fs.writeFileSync(at('work/proposal.txt'), S.code(o)); console.log('저장소에 올리지 못했습니다. work/proposal.txt의 코드를 사용자에게 주고, 사이트 요청함의 "제안 코드 붙여넣기"에 넣게 하세요.'); };
    try {
      await upload(d => { d.req ||= []; ids.forEach((id, i) => { let x = d.req.find(y => y.id === id); if (!x) d.req.push(x = { id, who: '0', kind: o.kind, day: '', date: new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), n: o.n }); delete x.done; x.status = '배포 대기'; if (i) x.with = ids[0]; else { delete x.with; x.prop = prop; x.reply = reply; x.pv = o.at; } }); return d; });
      console.log('요청함에 배포 제안으로 올렸습니다. 사용자가 사이트에서 배포하기를 눌러야 반영됩니다.');
    } catch (e) { if (e.push) { if (await side(o)) return; console.error(e.push); code(); } else throw e; }
  },
  async save(flag) {
    const out = await upload(d => { const o = S.fold(read(B), read(W), d); if (!check(o, true) && flag !== '--force') throw '검사에서 걸려 저장하지 않았습니다.'; return o; });
    if (!out) return console.log('바뀐 내용이 없습니다.'); for (const f of [W, B]) fs.writeFileSync(at(f), JSON.stringify(out, null, 1)); console.log('저장했습니다. 사이트를 새로고침하면 보입니다.');
  }
};
const [, , c, ...a] = process.argv;
(async () => { if (!cmd[c]) throw '사용법: node tools/trip.js open | check | find 이름 | propose | save'; await cmd[c](...a); })().catch(e => { console.error(e.push || e); process.exitCode = 1; });
