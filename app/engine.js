/* 일정 계산: 이동시간, 하루 시뮬레이션, 장소 끼워 넣기, 순서 최적화. 시간은 0시부터의 분. */
(function (root) {
  const R = { roads: {} };
  const km = R.km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.la - a.la) * r / 2) ** 2 + Math.cos(a.la * r) * Math.cos(b.la * r) * Math.sin((b.lo - a.lo) * r / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(x))); };
  R.key = (a, b) => [a.la, a.lo, b.la, b.lo].map(x => (+x).toFixed(4)).join();
  R.hm = m => { m = Math.round(m); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const spd = d => d < 5 ? 20 : d < 20 ? 32 : d < 80 ? 50 : 72, pub = d => d < 10 ? 18 : d < 50 ? 38 : d < 200 ? 70 : 130;
  const LONG = R.LONG = ['train', 'bus', 'ferry', 'flight'];
  /* 두 지점 이동. 도로 경로를 받아 둔 구간은 그 값을, 아니면 거리로 어림한다. est=1이면 어림값 */
  R.leg = (a, b, base) => {
    const d = km(a, b), path = [[a.la, a.lo], [b.la, b.lo]]; if (!(d > .03)) return { mode: 'stay', km: 0, min: 0, path: [] };
    const via = b.via, told = b.tm > 0 && (!b.pv || b.pv === a.id);
    if (LONG.includes(via)) return { mode: via, km: d * 1.15, min: Math.round(told ? b.tm : via === 'flight' ? 150 + d / 11 : 15 + d * 1.2 / pub(d) * 60), path, est: told ? 0 : 1 };
    if (via === 'walk' && d < 6 || d <= 1.1) return { mode: 'walk', km: d * 1.3, min: Math.max(2, Math.round(d * 1.3 / 4.5 * 60)), path };
    const m = via === 'taxi' ? 'taxi' : via === 'transit' || via === 'car' ? via : base === 'car' ? 'car' : 'transit';
    if (m === 'transit') return { mode: m, km: d * 1.3, min: Math.round(told ? b.tm : 10 + d * 1.3 / pub(d) * 60), path, est: told ? 0 : 1 };
    const r = R.roads[R.key(a, b)], k = r ? r[0] : d * 1.35, t = r ? r[1] * 1.1 : k / spd(k) * 60;
    return { mode: m, km: k, min: Math.round(t) + 5 + (t > 90 ? 10 : 0), path: r ? r[2] : path, est: r ? 0 : 1 };
  };
  R.sim = (day, stops) => {
    let t = day.start, prev = day.from, move = 0, drive = 0, dkm = 0, late = 0, drunk = false; const rows = [], bad = [];
    const go = s => { const leg = R.leg(prev, s, day.mode); move += leg.min; if (leg.mode === 'car') { drive += leg.min; if (drunk) bad.push({ id: s.id, m: '술자리 뒤 운전 구간이 있습니다' }); } if (['car', 'taxi'].includes(leg.mode)) dkm += leg.km; return leg; };
    stops.forEach(s => {
      const leg = go(s), arr = t + leg.min, st = Math.max(arr, s.at || 0, s.open || 0), full = st + s.d, en = s.close != null && s.close > st ? Math.min(full, s.close) : full;
      if ((s.off || []).includes(day.dow)) bad.push({ id: s.id, m: '쉬는 요일입니다' });
      const lim = Math.min(s.by ?? 1e4, s.close != null ? s.close - Math.min(s.d, 20) : 1e4);
      if (st > lim) { late += st - lim; bad.push({ id: s.id, m: `${Math.round(st - lim)}분 늦습니다 (늦어도 ${R.hm(lim)} 도착)` }); }
      rows.push({ s, leg, arr, st, en, wait: st - arr, cut: full - en }); t = en; prev = s; if (s.drink) drunk = true;
    });
    const last = go(day.to), end = t + last.min;
    if (end > day.end) { late += end - day.end; bad.push({ id: '_end', m: `하루가 ${R.hm(day.end)}보다 ${Math.round(end - day.end)}분 늦게 끝납니다` }); }
    return { rows, last, end, move, drive, km: dkm, late, bad, ok: !bad.length };
  };
  const score = r => r.move + r.late * 20 + r.bad.length * 400 + r.end * .02 + r.rows.reduce((a, x) => a + x.wait * .1 + x.cut * .4, 0);
  const span = L => { let a = 0, b = L.length; while (a < b && L[a].k === 'move') a++; while (b > a && L[b - 1].k === 'move') b--; return [a, b]; };
  R.suggest = (days, plan, s, only) => {
    const out = []; days.forEach((d, i) => {
      if (only != null && only !== i) return; const base = R.sim(d, plan[i]), [lo, hi] = span(plan[i]); let b = null;
      for (let p = lo; p <= hi; p++) {
        const r = R.sim(d, [...plan[i].slice(0, p), s, ...plan[i].slice(p)]), c = score(r) - score(base);
        if (!b || c < b.cost) b = { day: i, pos: p, cost: c, r, add: r.move - base.move, ok: r.ok || r.bad.length <= base.bad.length && r.late <= base.late, new: r.bad.filter(x => !base.bad.some(y => y.id === x.id)), row: r.rows[p] };
      } out.push(b);
    }); return out.sort((a, b) => b.ok - a.ok || a.cost - b.cost);
  };
  /* 하루 순서 최적화. 기차나 비행기로 도시를 옮기는 날은 앞뒤가 정해져 있어 건드리지 않는다 */
  R.order = (day, stops) => {
    if (stops.some(s => LONG.includes(s.via))) return stops; let L = [...stops], best = score(R.sim(day, L)), go = true, n = 0; const first = best, [lo, hi] = span(L);
    while (go && n++ < 30) { go = false; for (let i = lo; i < hi; i++) for (let j = lo; j < hi; j++) if (i !== j) { const M = [...L], [x] = M.splice(i, 1); M.splice(j, 0, x); const T = [...L];[T[i], T[j]] = [T[j], T[i]]; for (const Q of [M, T]) { const c = score(R.sim(day, Q)); if (c < best - .5) { best = c; L = Q; go = true; } } } }
    return first - best >= 6 ? L : stops;
  };
  root.Engine = R; if (typeof module !== 'undefined') module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
