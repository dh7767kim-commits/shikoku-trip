#!/usr/bin/env node
/* 암호화된 여행 데이터를 풀고, 검사하고, 다시 저장한다. 비밀번호는 환경변수 TRIP_PASSWORD로만 받는다.
   open: data 브랜치 최신본을 work/trip.json(평문)으로 풀기 / check: 일정 검사 / find 이름: 장소 좌표 찾기 / save: 검사, 합치기, 암호화, push */
const fs = require('fs'), path = require('path'), { execFileSync: run } = require('child_process');
global.location = { hostname: 'local', pathname: '/' };
const root = path.join(__dirname, '..'), at = f => path.join(root, f), E = require('../engine.js'), R = require('../resolve.js'), S = require('../store.js');
const git = (a, o = {}) => run('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1e8, ...o }).trim(), read = f => JSON.parse(fs.readFileSync(at(f), 'utf8'));
const W = 'work/trip.json', B = 'work/base.json', LK = 'work/lock.json';
const remote = () => { git(['fetch', '-q', 'origin', '+refs/heads/data:refs/remotes/origin/data']); return { box: JSON.parse(git(['show', 'refs/remotes/origin/data:trip.json'])), head: git(['rev-parse', 'refs/remotes/origin/data']) }; };
const unlock = async box => { const pw = process.env.TRIP_PASSWORD; if (!pw) throw 'TRIP_PASSWORD 환경변수에 사이트 비밀번호를 넣어 주세요.'; const key = await S.derive(pw, box.salt, box.it); try { return { key, d: await S.open(box, key) }; } catch { throw '비밀번호가 맞지 않습니다.'; } };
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
const cmd = {
  async open() { const r = remote(), { d } = await unlock(r.box); fs.mkdirSync(at('work'), { recursive: true }); for (const f of [W, B]) fs.writeFileSync(at(f), JSON.stringify(d, null, 1)); fs.writeFileSync(at(LK), JSON.stringify({ salt: r.box.salt })); console.log(W + '에 풀었습니다.'); (d.req || []).filter(x => x.status === '시키기').forEach(x => console.log(`[${x.id}] ${x.kind}: ${x.n}${x.why ? ' / 조건: ' + x.why : ''}`)); },
  check() { process.exitCode = check(read(W)) ? 0 : 1; },
  find(q) { if (!q) throw '장소 이름을 적어 주세요.'; const n = s => s.normalize('NFKC').toLowerCase().replace(/\s/g, ''); read('places.json').filter(p => n(p[0]).includes(n(q))).slice(0, 15).forEach(p => console.log(p[0], p[1], p[2], p[4] || '')); },
  async save(flag) {
    for (let n = 0; n < 3; n++) {
      const r = remote(), { key, d } = await unlock(r.box); if (r.box.salt !== read(LK).salt) throw '비밀번호가 바뀌었습니다. open부터 다시 하세요.';
      const out = S.fold(read(B), read(W), d); if (!check(out, true) && flag !== '--force') throw '검사에서 걸려 저장하지 않았습니다.';
      if (JSON.stringify(out) === JSON.stringify(d)) return console.log('바뀐 내용이 없습니다.');
      const blob = git(['hash-object', '-w', '--stdin'], { input: JSON.stringify(await S.seal(out, key, r.box.salt)) }), tree = git(['mktree'], { input: `100644 blob ${blob}\ttrip.json\n` }), c = git(['commit-tree', tree, '-p', r.head, '-m', '여행 데이터 저장']);
      try { git(['push', '-q', 'origin', c + ':refs/heads/data'], { stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { if (/reject|fetch first|non-fast/.test(String(e.stderr))) continue; throw String(e.stderr); }
      for (const f of [W, B]) fs.writeFileSync(at(f), JSON.stringify(out, null, 1)); return console.log('저장했습니다. 사이트를 새로고침하면 보입니다.');
    } throw '다른 사람이 계속 저장하고 있습니다. 잠시 뒤 다시 하세요.';
  }
};
const [, , c, a] = process.argv;
(async () => { if (!cmd[c]) throw '사용법: node tools/trip.js open | check | find 이름 | save'; await cmd[c](a); })().catch(e => { console.error(e); process.exitCode = 1; });
