/* 일반 Claude 채팅(무료 포함)에 시키기. 채팅은 장소 조사만 하고 JSON으로 답한다.
   동선 계산과 가능 여부 검사는 사이트가 최신 일정으로 한다. */
const Chat = (() => {
  const S = {}, TM = x => { const m = String(x ?? '').match(/^(\d{1,2}):(\d{2})/); return m && +m[1] < 31 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
  const str = (x, n = 200) => String(x ?? '').trim().slice(0, n), num = x => x == null || x === '' || !Number.isFinite(+x) ? null : Math.max(0, +x);
  const inBox = (la, lo) => la > 32.6 && la < 34.45 && lo > 131.9 && lo < 134.9;
  const locked = s => s.fix || s.slot || s.k === 'move';
  const md = d => `${+d.date.slice(5, 7)}/${+d.date.slice(8)}`;
  const dayOf = x => { const m = String(x ?? '').match(/(\d{1,2})\s*[/월.-]\s*(\d{1,2})(?!.*\d)/); return m ? days.findIndex(d => +d.date.slice(5, 7) === +m[1] && +d.date.slice(8) === +m[2]) : -1; };

  /* 채팅에 보낼 명령. 장소 추가만이면 날짜별 지역만, 나머지는 일정 id까지 보낸다. */
  S.command = L => {
    const add = L.every(x => x.kind === '장소 추가'), only = !add && L.every(x => x.day !== '' && x.day != null) ? new Set(L.map(x => +x.day)) : null;
    const T = days.map((d, i) => only && !only.has(i) ? '' : `${lab(d)} ${d.area}${add ? '' : ': ' + sims[i].rows.filter(r => !locked(r.s)).map(r => `${r.s.id}=${r.s.n}(${hm(r.st)})`).join(', ')}`).filter(Boolean).join('\n');
    const has = k => L.some(x => x.kind === k), ops = ['{"op":"add","day":"","n":"한국어 이름","ja":"일본어 정식 이름","addr":"주소","la":33.5,"lo":133.5,"k":"food|shrine|sight|culture|shop","d":60,"open":"11:00","close":"14:30","off":["월"],"yen":2000,"menu":"","note":"주차, 주의점","src":"확인한 페이지 주소"}'];
    if (!add) ops.push('{"op":"remove","id":""}', '{"op":"move","id":"","day":"1/22"}', '{"op":"time","id":"","d":60,"at":"13:00","by":"14:00"}');
    if (has('숙소')) ops.push(`{"op":"hotel","stay":"${D.stays.map(s => s.id).join('|')}","n":"","ja":"","la":33.5,"lo":133.5,"yen":12000,"park":0,"note":"","src":""}`);
    if (has('쇼핑')) ops.push('{"op":"shop","n":"","yen":1000,"where":"","tag":"","note":""}');
    return `일본 시코쿠 렌터카 여행(2027년, 2명) 일정 요청이야. 웹 검색으로 확인하고 답해줘.

${L.map((x, i) => `${i + 1}. ${rday(x)}, ${x.kind}: ${x.n}${x.why ? ` (조건: ${x.why})` : ''}`).join('\n')}

날짜와 지역
${T}
${has('숙소') ? '숙소: ' + D.stays.map(s => `${s.id}=${s.label}`).join(', ') + '\n' : ''}
규칙
- 실제로 있고 지금 영업하는 곳만. 위치, 영업시간, 쉬는 요일을 확인하고, 모르는 값은 null로 두고 note에 적어.
- 링크를 열 수 없거나 어느 곳인지 모르면 추측하지 말고 먼저 나에게 물어봐.
- 이름 없이 종류만 적힌 요청이면 동선에 맞는 가장 좋은 한 곳을 골라.
- 들를 날과 순서는 사이트가 계산하니 day는 내가 날짜를 정했을 때만 "1/22"처럼 적어. d는 머무는 분, yen은 2인 엔.
- 마지막에 아래 형식의 json 코드 블록 하나로 답해. 필요한 항목만 ops에 넣고, 할 수 없으면 ops를 비우고 reply에 이유와 대안을 적어.
{"ids":${JSON.stringify(L.map(x => x.id))},"reply":"무엇을 왜 골랐는지 두 문장","ops":[${ops.join(',')}]}`;
  };

  /* 답변 전체를 붙여 넣어도 JSON 부분만 찾아 읽는다 */
  S.parse = t => {
    t = String(t); const C = [...t.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1]).reverse(), i = t.indexOf('{'), j = t.lastIndexOf('}'); if (j > i && i >= 0) C.push(t.slice(i, j + 1));
    for (const c of C) for (const f of [x => x, x => x.replace(/[“”]/g, '"').replace(/\u00a0/g, ' ').replace(/,\s*([}\]])/g, '$1')]) try { const o = JSON.parse(f(c)); if (o && (Array.isArray(o.ops) || o.check)) return o; } catch { }
    return null;
  };

  const spot = o => {
    const la = num(o.la), lo = num(o.lo), n = str(o.n, 60), ja = str(o.ja, 80); if (!n) throw '장소 이름이 없습니다.'; if (la == null || lo == null) throw `${n}의 좌표가 없습니다. Claude에게 위도와 경도를 확인해 달라고 하세요.`;
    if (!inBox(la, lo)) throw `${n}의 좌표가 시코쿠 밖입니다. Claude에게 위치를 다시 확인해 달라고 하세요.`; return { n, ja: ja || n, la, lo };
  };
  const place = (N, s, i, out) => { // 가장 좋은 자리를 찾아 넣는다
    const v = Resolve.plan(N), R = Engine.suggest(Resolve.days(N), v, s, i >= 0 ? i : null), b = R[0]; if (!b) throw `${s.n}을(를) 넣을 자리가 없습니다.`;
    v[b.day].splice(b.pos, 0, s); N.plan = Resolve.back(N, v);
    const alt = R.slice(1).filter(x => x.ok).slice(0, 2); if (alt.length) out.push(`${s.n} 다른 후보: ${alt.map(x => `${lab(days[x.day])} ${hm(x.row.st)} (운전 ${x.add >= 0 ? '+' : '-'}${dur(Math.abs(x.add))})`).join(', ')}`);
  };
  /* 답변을 일정에 적용해 본 제안을 만든다. 실제 일정은 건드리지 않는다. */
  S.build = (o, ids) => {
    const N = clone(D), out = [], chk = [], find = id => { const v = Resolve.plan(N), i = v.findIndex(p => p.some(s => s.id === id)); if (i < 0) throw '답변에 지금 일정에 없는 항목이 있습니다. 다시 시켜 주세요.'; return [v, i, v[i].find(s => s.id === id)]; };
    const day = x => { if (x == null || x === '') return -1; const i = dayOf(x); if (i < 0) throw `여행 기간에 없는 날짜입니다: ${str(x, 20)}`; return i; };
    for (const p of o.ops.slice(0, 20)) {
      if (p.op === 'add') {
        const s = spot(p), off = (Array.isArray(p.off) ? p.off : []).map(w => WK.indexOf(String(w)[0])).filter(w => w >= 0), open = TM(p.open); let close = TM(p.close); if (open != null && close != null && close <= open) close += 1440;
        Object.assign(s, { id: uid('c'), k: ['food', 'shrine', 'sight', 'culture', 'shop'].includes(p.k) ? p.k : 'sight', d: Math.min(600, Math.max(5, num(p.d) || 45)), off, note: str(p.note, 300), menu: str(p.menu), yen: num(p.yen) || 0, user: 1 });
        if (open != null) s.open = open; if (close != null) s.close = close; if (TM(p.at) != null) s.at = TM(p.at); if (TM(p.by) != null) s.by = TM(p.by);
        place(N, s, day(p.day), out); chk.push({ n: s.n, ja: s.ja, la: s.la, lo: s.lo, addr: str(p.addr), src: str(p.src, 500), hours: open != null || close != null ? 1 : 0 });
      } else if (['remove', 'move', 'time'].includes(p.op)) {
        const [v, i, s] = find(p.id); if (locked(s) && !(p.op === 'time' && s.slot)) throw `${s.n}은(는) 이 방법으로 바꿀 수 없습니다.`;
        if (p.op === 'time') { if (num(p.d)) s.d = Math.min(600, Math.max(5, num(p.d))); if (!s.slot) ['at', 'by'].forEach(k => { if (TM(p[k]) != null) s[k] = TM(p[k]); }); N.plan = Resolve.back(N, v); }
        else { v[i] = v[i].filter(x => x !== s); N.plan = Resolve.back(N, v); if (p.op === 'move') place(N, s, day(p.day), out); }
      } else if (p.op === 'hotel') {
        const s = spot(p), t = by(N.stays, p.stay); if (!t) throw '어느 숙소를 바꿀지 답변에 없습니다.'; if (!num(p.yen)) throw `${s.n}의 요금이 없습니다.`;
        const h = { id: uid('h'), ...s, type: 'biz', yen: num(p.yen), park: num(p.park) || 0, meal: 0, note: str(p.note, 300), url: /^https?:\/\//.test(p.src) ? str(p.src, 500) : '' }; t.opts.push(h); t.sel = h.id; chk.push({ n: s.n, ja: s.ja, la: s.la, lo: s.lo, addr: '', src: h.url, hours: 1 });
      } else if (p.op === 'shop') { const n = str(p.n, 80); if (n) N.shop.push({ id: uid('s'), done: 0, n, yen: num(p.yen) || 0, where: str(p.where, 80), tag: str(p.tag, 20) || '기타', who: 'both', note: str(p.note, 300) }); }
      else throw '답변에 사이트가 처리할 수 없는 항목이 있습니다. 다시 시켜 주세요.';
    }
    const prop = Store.diff(D, N), reply = [str(o.reply, 600), ...out].filter(Boolean).join('\n');
    return { id: ids[0], ids, kind: '기타', n: 'Claude 답변', reply, prop: Object.keys(prop.m).length ? prop : null, chk, ans: { reply: str(o.reply, 600), ops: o.ops.slice(0, 20) }, at: Date.now() };
  };
  const J = '{"op":"add","day":"1/22","n":"","ja":"","addr":"","la":33.5,"lo":133.5,"k":"food|shrine|sight|culture|shop","d":60,"open":"11:00","close":"14:30","off":["월"],"yen":0,"menu":"","note":"","src":""}';
  /* 배포 전에 다른 Claude가 다시 확인하게 하는 명령. 바뀌는 날의 계산 결과와 새 장소의 근거를 보낸다. */
  S.checkCommand = x => {
    const N = Store.apply(D, x.prop), nd = Resolve.days(N), np = Resolve.plan(N), old = new Set(plan.flat().map(s => s.id)), add = [], T = [];
    nd.forEach((d, i) => {
      const b = Engine.sim(d, np[i]), f = q => q.rows.map(y => y.s.id + y.s.n + Math.round(y.st) + Math.round(y.en)).join(); if (f(b) === f(sims[i])) return;
      T.push(`${lab(d)} ${d.area}, 운전 ${dur(b.drive)}, ${hm(b.end)} 끝\n` + b.rows.map(y => `  ${hm(y.st)}~${hm(y.en)} ${y.s.n}`).join('\n') + b.bad.map(y => `\n  문제: ${np[i].find(s => s.id === y.id)?.n || ''} ${y.m}`).join(''));
      b.rows.forEach(y => { const s = y.s, c = (x.chk || []).find(c => c.n === s.n); if (!old.has(s.id)) add.push(`- ${s.n} / ${s.ja} / ${c?.addr || '주소 없음'} / 좌표 ${s.la},${s.lo} / 영업 ${s.open != null ? hm(s.open) : '모름'}~${s.close != null ? hm(s.close) : '모름'} / 휴무 ${(s.off || []).map(w => WK[w]).join('') || '없음 또는 모름'} / 방문 ${lab(d)} ${hm(y.st)}~${hm(y.en)}${s.note ? ` / ${s.note}` : ''}${c?.src ? ` / 출처 ${c.src}` : ''}`); });
    });
    const o = Object.keys(x.prop.m).filter(k => k !== 'plan');
    return `일본 시코쿠 렌터카 여행(2027년 1월, 2명)에 넣을 변경안을 최종 배포 전에 크로스체크해줘. 다른 Claude가 만든 결과이니 그대로 믿지 말고 웹 검색으로 새로 확인해.

요청: ${x.n}${x.why ? ` (조건: ${x.why})` : ''}
먼저 나온 답: ${x.reply || '없음'}

새로 넣는 곳
${add.join('\n') || '없음'}

바뀌는 날의 일정 (이동시간은 사이트가 도로망으로 계산)
${T.join('\n') || '시간 변화 없음'}
${o.includes('stays') ? (x.chk || []).map(c => `숙소 후보: ${c.n} / ${c.ja} / 좌표 ${c.la},${c.lo}`).join('\n') + '\n' : ''}
확인할 것
- 장소가 실제로 있고 지금 영업하는지, 좌표가 주소와 맞는지
- 방문하는 날짜와 요일, 시각에 열려 있는지, 주차할 수 있는지
- 요청 내용과 맞는지, 시간 배분에 무리가 없는지

마지막에 json 코드 블록 하나로 답해. check는 문제없으면 "ok", 값을 고치면 되면 "fix", 넣지 말아야 하면 "no". 확인하지 못한 것은 reply에 적어. fix일 때만 ops에 고친 변경안 전체를 넣어.
{"ids":${JSON.stringify([x.id])},"check":"ok|fix|no","reply":"확인한 내용과 남은 문제 두세 문장","ops":[${J}]}`;
  };
  /* 편집 키가 없는 사람이 보낼 파일. 받는 쪽 사이트가 최신 일정으로 다시 계산한다. */
  S.file = (x, all) => {
    const L = [x, ...all.filter(y => y.with === x.id)], t = document.createElement('div'); t.innerHTML = propView(x).html.replace(/<\/(p|li)>/g, '\n').replace(/<li>/g, '- ');
    const ask = L.map(({ id, who, kind, day, date, n, why }) => ({ id, who, kind, day, date, n, why }));
    return `# 여행 일정 제안\n\n보낸 사람: ${D.people[+x.who] ?? ''}\n${L.map(y => `요청: ${y.kind}, ${y.n}`).join('\n')}\n\n## Claude 답변\n${x.reply}\n\n## 바뀌는 일정\n${t.textContent.trim()}\n\n사이트 요청함의 "받은 답변 넣기"에 이 파일을 넣으세요.\n\n\`\`\`json\n${JSON.stringify({ ids: L.map(y => y.id), ask, ...x.ans })}\n\`\`\`\n`;
  };
  /* 받은 파일에 든 요청 정보를 검사해서 읽는다 */
  S.ask = o => (Array.isArray(o.ask) ? o.ask : []).slice(0, 20).filter(a => /^[\w-]{1,40}$/.test(a?.id)).map(a => ({ id: a.id, who: a.who === '1' ? '1' : '0', kind: RK.includes(a.kind) ? a.kind : '기타', day: days[+a.day] && a.day !== '' ? +a.day : '', date: /^\d{4}-\d\d-\d\d$/.test(a.date) ? a.date : rdate(), n: str(a.n, 1000), why: str(a.why, 1000) }));
  return S;
})();
