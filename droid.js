/* 안드로이드 앱: 일정으로 알림 목록을 만들어 휴대폰에 예약한다. 웹에서는 설치 안내만 보인다 */
const Droid = (() => {
  const A = typeof window !== 'undefined' && window.TripApp || null, MIN = 6e4, JST = 9 * 36e5; let tok = '', timer = 0, sent = '';
  const conf = () => { let c = {}; try { c = JSON.parse(localStorage.getItem('trip-noti')) || {}; } catch { } return { on: 1, move: 10, meal: 60, eve: 1260, morn: 60, book: 1, ...c }; };
  const at = (d, m) => Date.parse(d.date + 'T00:00:00Z') - JST + m * MIN;
  const meal = (s, t) => s.d <= 25 ? '간식' : t < 600 ? '아침' : t < 960 ? '점심' : '저녁';
  const rate = o => o.gg ? `구글 ${o.gg.toFixed(1)}` : o.tb ? `타베로그 ${o.tb.toFixed(2)}` : '';
  const real = s => !['stay', 'move'].includes(s.k);
  /* 시각은 모두 일본(한국과 같음) 기준이다. now보다 앞선 것은 뺀다 */
  const list = (cfg, now, book) => {
    if (!cfg.on) return []; const L = [], add = (t, kind, title, text, go) => { if (t > now) L.push({ at: t, kind, title, text, go }); };
    days.forEach((d, i) => {
      const R = sims[i]?.rows || [], go = '#day-' + (i + 1); if (!R.length) return; const off = R.find(r => r.leg.mode !== 'stay'), t0 = off ? off.st - off.leg.min : R[0].st, ask = plan[i].filter(s => /예약필요|예약권장|전화/.test(s.st || ''));
      const way = plan[i].filter(real).map(s => s.n).join(' → '), tail = ask.length ? `\n예약·전화 확인: ${ask.map(s => s.n).join(', ')}` : '';
      if (cfg.eve) add(at(d, cfg.eve - 1440), 'plan', `내일 ${lab(d)}: ${d.t}`, `${hm(i ? t0 : R[0].st)} ${i ? '출발' : '시작'}\n${way}${tail}`, go);
      if (cfg.morn && i) add(at(d, t0 - cfg.morn), 'plan', `오늘 ${hm(t0)} 출발: ${d.t}`, `${way}\n운전 ${dur(sims[i].drive)}, 하루 끝 ${hm(sims[i].end)}${tail}`, go);
      R.forEach((r, j) => {
        const s = r.s, lv = r.st - r.leg.min; // 일찍 도착해 기다리게 되는 만큼 늦게 나서도 된다
        if (cfg.move && r.leg.mode !== 'stay' && r.leg.min >= 5) add(at(d, lv - cfg.move), 'move', `${cfg.move}분 뒤 출발: ${s.n}`, `${hm(lv)} 출발, ${MODE[r.leg.mode]} ${dur(r.leg.min)}, ${hm(r.st)} 도착${s.by != null && s.by < 1e3 ? `\n늦어도 ${hm(s.by)}까지 도착` : ''}${s.note ? '\n' + s.note : ''}`, go);
        if (cfg.meal && s.k === 'food') {
          const O = Eat.list(s).filter(x => !x.at).map(x => x.o), sh = o => (o.off || []).includes(d.dow) || (o.shut || []).includes(d.date) || (o.dates || []).length > 0 && !o.dates.includes(d.date), ok = O.filter(o => !sh(o)), no = O.filter(sh); if (!O.length) return;
          add(at(d, r.st - cfg.meal), 'meal', `${hm(r.st)} ${meal(s, r.st)}: ${s.n}`, `${[s.ky, rate(s), s.menu].filter(Boolean).join(', ')}${ok.length ? `\n다른 후보: ${ok.map(o => o.n + (rate(o) ? ` (${rate(o)})` : '')).join(', ')}` : ''}${no.length ? `\n오늘 휴무: ${no.map(o => o.n).join(', ')}` : ''}`, go);
        }
      });
      const e = sims[i].last; if (cfg.move && e.mode !== 'stay' && e.min >= 5 && R.length) add(at(d, sims[i].end - e.min - cfg.move), 'move', `${cfg.move}분 뒤 출발: ${d.to.n}`, `${hm(sims[i].end - e.min)} 출발, ${MODE[e.mode]} ${dur(e.min)}`, go);
    });
    /* 아직 안 한 예약: 급한 것은 사흘마다, 때가 적힌 것은 그 무렵 저녁 7시에 한 번 */
    if (cfg.book && days.length) {
      const start = at(days[0], 0), y = +days[0].date.slice(0, 4), G = new Map(), put = (t, n) => { if (t > now && t < start) G.set(t, [...(G.get(t) || []), n]); }, day = (m, d) => Date.UTC(y, m - 1, d) - JST + 1140 * MIN;
      const first = Math.floor((now + JST) / 864e5);
      (book || []).filter(b => !/완료/.test(b.status || '')).forEach(b => {
        const u = b.due || '', m = u.match(/(\d{1,2})\/(\d{1,2})/), w = u.match(/(\d{1,2})월\s*(초|중순|말)?/);
        if (m) { put(day(+m[1], +m[2]) - 864e5, `${b.n} (${u})`); put(day(+m[1], +m[2]) - 420 * MIN, `${b.n} (${u})`); }
        else if (w) put(day(+w[1], { 초: 3, 중순: 12, 말: 24 }[w[2]] || 3), b.n);
        else for (let k = first; k * 864e5 - JST < start; k++) if (k % 3 === 0) put(k * 864e5 - JST + 1140 * MIN, b.n);
      });
      G.forEach((n, t) => add(t, 'book', `아직 안 한 예약 ${n.length}건`, n.join(', '), '#book'));
    }
    return L.sort((a, b) => a.at - b.at).slice(0, 500);
  };
  const push = () => { if (!A || !tok || !D || !sims.length) return; const l = list(conf(), Date.now(), D.book), j = JSON.stringify(l); if (j === sent) return; if (A.schedule(tok, j)) sent = j; };
  const sync = () => { if (!A) return; clearTimeout(timer); timer = setTimeout(push, 1500); };
  const state = () => { try { return JSON.parse(A.state(tok)); } catch { return {}; } };
  const say = t => { const d = new Date(t + JST).toISOString(); return `${+d.slice(5, 7)}/${+d.slice(8, 10)} ${d.slice(11, 16)}`; };
  const O = { move: ['출발 알림', [[0, '끄기'], [5, '5분 전'], [10, '10분 전'], [15, '15분 전'], [30, '30분 전']]], meal: ['식당 고르기', [[0, '끄기'], [30, '30분 전'], [60, '1시간 전'], [120, '2시간 전']]], eve: ['내일 일정', [[0, '끄기'], [1200, '전날 20시'], [1260, '전날 21시'], [1320, '전날 22시']]], morn: ['오늘 일정', [[0, '끄기'], [30, '출발 30분 전'], [60, '출발 1시간 전'], [90, '출발 1시간 반 전']]], book: ['안 한 예약', [[0, '끄기'], [1, '저녁 7시에']]] };
  const box = () => {
    if (!A) { dlg.innerHTML = `<form method="dialog"><h2>안드로이드 앱</h2><p>이 사이트를 앱으로 쓰고, 출발 시각과 식당 후보, 내일 일정을 휴대폰 알림으로 받습니다.</p><ol><li>휴대폰에서 아래 버튼을 누릅니다.</li><li>받은 파일을 열고, 처음이면 이 출처 허용을 켭니다.</li><li>앱을 열어 비밀번호를 넣고 알림을 허용합니다.</li></ol><p class="sub">갤럭시에서 설치가 막히면 설정의 보안 및 개인정보 보호에서 보안 위험 자동 차단을 잠시 끕니다. 설치한 뒤 다시 켜세요.</p><div class="bar"><button type="button" data-a="fno">닫기</button><a class="btn pri" href="shikoku-trip.apk" download>앱 받기 (APK)</a></div></form>`; onOk = null; if (!dlg.open) dlg.showModal(); return; }
    push(); const s = state(), c = conf(), fut = list(c, Date.now(), D.book);
    dlg.innerHTML = `<form method="dialog" data-droid><h2>휴대폰 알림</h2>${s.on ? `<p>알림 ${fut.length}개가 예약되어 있습니다.${fut[0] ? ` 다음은 ${say(fut[0].at)} "${esc(fut[0].title)}"입니다.` : ''}</p>` : '<p class="err">알림이 꺼져 있습니다.</p><button type="button" class="pri" data-a="nask">알림 허용하기</button>'}${s.on && !s.exact ? '<p class="err">정확한 시각에 울리지 않을 수 있습니다. 앱 정보에서 알람 및 리마인더를 허용하세요.</p>' : ''}
      <div class="ff">${Object.entries(O).map(([k, [n, o]]) => `<label>${n}<select data-n="${k}">${o.map(([v, t]) => `<option value="${v}" ${+c[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div>
      <p class="sub">일정이 바뀌면 앱을 열 때 알림도 다시 맞춥니다. 여행 중에는 하루에 한 번 열어 주세요. 시각은 일본 기준이며 한국과 같습니다.</p>
      ${s.free ? '' : '<p class="sub">며칠 열지 않으면 갤럭시가 앱을 재울 수 있습니다. 앱 정보의 배터리에서 제한 없음을 고르면 확실합니다.</p>'}
      <div class="bar"><button type="button" data-a="ntest">시험 알림</button>${s.free ? '' : '<button type="button" data-a="nbat">배터리 설정</button>'}<button type="button" class="pri" data-a="fno">닫기</button></div></form>`; onOk = null; if (!dlg.open) dlg.showModal();
  };
  if (typeof document !== 'undefined') {
    Object.assign(act, { droid: box, nask: () => A.ask(tok), ntest: () => state().on ? A.test(tok) : A.ask(tok), nbat: () => A.battery(tok) });
    dlg.addEventListener('change', e => { const k = e.target.dataset?.n; if (!k) return; try { localStorage.setItem('trip-noti', JSON.stringify({ ...conf(), [k]: +e.target.value })); } catch { } box(); });
    if (A) {
      /* 웹뷰에 없는 복사와 공유를 휴대폰 기능으로 잇는다 */
      const def = (o, k, v) => { try { Object.defineProperty(o, k, { value: v, configurable: true }); } catch { } };
      def(navigator, 'clipboard', { writeText: async t => { if (!tok) throw Error(); A.copy(tok, String(t)); }, readText: async () => { if (!tok) throw Error(); return A.paste(tok); } });
      def(navigator, 'canShare', o => !!o?.files?.length); def(navigator, 'share', async o => { if (!A.share(tok, o.files[0].name.replace(/\.md$/, '.txt'), await o.files[0].text())) throw Error('공유 실패'); });
    }
  }
  return { app: !!A, list, conf, sync, hello(t) { tok = t; sync(); }, changed() { sync(); if (dlg.open && dlg.querySelector('[data-droid]')) box(); }, ready() { sync(); if (A && tok && !state().on) box(); } };
})();
if (typeof window !== 'undefined') window.Droid = Droid; // 앱이 부르는 이름
