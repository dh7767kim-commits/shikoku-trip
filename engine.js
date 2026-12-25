/* 시코쿠 플래너 엔진: 도로망 최단시간 경로 + 하루 일정 시뮬레이션 + 장소 삽입 최적화
   브라우저와 Node에서 같이 쓴다. 좌표는 [위도, 경도], 시간은 0시부터의 분. */
(function (root) {
  const R = {};
  let N, E, adj, grid;
  const CITY = [[33.84, 132.765, 6], [34.335, 134.05, 6], [33.56, 133.54, 5], [34.07, 134.55, 5]]; // 마쓰야마·다카마쓰·고치·도쿠시마 [위도, 경도, km]
  const km = (a, b) => {
    const k = Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
    return 111.2 * Math.hypot(a[0] - b[0], (a[1] - b[1]) * k);
  };
  R.km = km;
  R.load = raw => {
    N = []; for (let i = 0; i < raw.n.length; i += 2) N.push([raw.n[i + 1] / 1e4, raw.n[i] / 1e4]);
    adj = N.map(() => []); grid = new Map();
    E = raw.e.map((e, i) => {
      let x = raw.n[e[0] * 2], y = raw.n[e[0] * 2 + 1];
      const p = [[y / 1e4, x / 1e4]];
      for (let j = 0; j < e[5].length; j += 2) { x += e[5][j]; y += e[5][j + 1]; p.push([y / 1e4, x / 1e4]); }
      adj[e[0]].push(i); adj[e[1]].push(i);
      if (e[4] > 0) for (let j = 1; j < p.length; j++) {       // 고속도로에는 장소를 붙이지 않는다
        const a = p[j - 1], b = p[j], n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / .02) || 1;
        for (let s = 0; s <= n; s++) {
          const k = Math.floor((a[0] + (b[0] - a[0]) * s / n) / .05) + ',' + Math.floor((a[1] + (b[1] - a[1]) * s / n) / .05);
          let g = grid.get(k); if (!g) grid.set(k, g = new Set()); g.add(i);
        }
      }
      const m = p[p.length >> 1]; let t = e[3] / 100;
      if (e[4] > 0) { // 시내 신호 정체, 겨울 이야 산길은 느리게 잡는다
        if (CITY.some(c => km(c, m) < c[2])) t *= 1.45;
        if (m[0] > 33.82 && m[0] < 33.96 && m[1] > 133.78 && m[1] < 134.07) t *= 1.2;
      }
      return { a: e[0], b: e[1], km: e[2] / 100, t, c: e[4], p };
    });
    R.edges = E;
  };
  const snapC = new Map();
  R.snap = q => {
    const key = q[0].toFixed(4) + q[1].toFixed(4);
    if (snapC.has(key)) return snapC.get(key);
    const gx = Math.floor(q[0] / .05), gy = Math.floor(q[1] / .05), k = Math.cos(q[0] * Math.PI / 180);
    let best = null;
    for (let r = 1; r <= 5 && !best; r++) {
      const cand = new Set();
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) (grid.get((gx + i) + ',' + (gy + j)) || []).forEach(e => cand.add(e));
      for (const i of cand) {
        const p = E[i].p; let run = 0, tot = 0; const L = [];
        for (let j = 1; j < p.length; j++) { L.push(km(p[j - 1], p[j])); tot += L[j - 1]; }
        for (let j = 1; j < p.length; j++) {
          const ax = p[j - 1][1] * k, ay = p[j - 1][0], dx = p[j][1] * k - ax, dy = p[j][0] - ay, l2 = dx * dx + dy * dy || 1e-12;
          const f = Math.max(0, Math.min(1, ((q[1] * k - ax) * dx + (q[0] - ay) * dy) / l2));
          const at = [ay + dy * f, (ax + dx * f) / k], d = km(q, at);
          if (!best || d < best.d) best = { d, e: i, f: tot ? (run + L[j - 1] * f) / tot : 0, j, at };
          run += L[j - 1];
        }
      }
    }
    snapC.set(key, best); return best;
  };
  const cache = new Map();
  /* 최단시간 경로 {km, min, path, far} */
  R.route = (A, B) => {
    const key = [A, B].map(p => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join('|');
    if (cache.has(key)) return cache.get(key);
    const s = R.snap(A), g = R.snap(B); let out;
    if (!s || !g) { const d = km(A, B) * 1.5; out = { km: d, min: d / 35 * 60, path: [A, B], far: true }; cache.set(key, out); return out; }
    const es = E[s.e], eg = E[g.e], D = new Float64Array(N.length).fill(1e9), P = new Int32Array(N.length).fill(-1), H = [];
    const push = (d, n) => { let i = H.length; H.push([d, n]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
    const pop = () => { const t = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= H[i][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return t; };
    const cut = (e, f, to) => { // 간선 e의 비율 f 지점에서 끝점까지의 좌표
      const p = e.p; let tot = 0; const L = [0]; for (let j = 1; j < p.length; j++) { tot += km(p[j - 1], p[j]); L.push(tot); }
      return to === e.a ? p.filter((_, j) => L[j] <= f * tot).reverse() : p.filter((_, j) => L[j] >= f * tot);
    };
    D[es.a] = s.f * es.t; D[es.b] = Math.min(D[es.b], (1 - s.f) * es.t); push(D[es.a], es.a); push(D[es.b], es.b);
    const ea = g.f * eg.t, eb = (1 - g.f) * eg.t; let best = s.e === g.e ? Math.abs(s.f - g.f) * es.t : 1e9, bn = -1;
    while (H.length) {
      const [d, n] = pop(); if (d > D[n]) continue; if (d >= best) break;
      if (n === eg.a && d + ea < best) { best = d + ea; bn = n; }
      if (n === eg.b && d + eb < best) { best = d + eb; bn = n; }
      for (const i of adj[n]) { const e = E[i], m = e.a === n ? e.b : e.a, nd = d + e.t; if (nd < D[m]) { D[m] = nd; P[m] = i; push(nd, m); } }
    }
    let path, dist;
    if (bn < 0) { path = [A, s.at, g.at, B]; dist = Math.abs(s.f - g.f) * es.km; }
    else {
      const seg = []; let n = bn; dist = (bn === eg.a ? g.f : 1 - g.f) * eg.km;
      while (P[n] >= 0) { const e = E[P[n]]; dist += e.km; seg.push(e.b === n ? e.p : [...e.p].reverse()); n = e.b === n ? e.a : e.b; }
      dist += (n === es.a ? s.f : 1 - s.f) * es.km;
      path = [s.at, ...cut(es, s.f, n), ...seg.reverse().flat(), ...cut(eg, g.f, bn).reverse(), g.at];
    }
    out = { km: dist + s.d + g.d, min: best + (s.d + g.d) / 20 * 60, path, far: s.d > 5 || g.d > 5 };
    cache.set(key, out); return out;
  };
  const WALK = 1.1;
  /* 두 지점 이동: 직선 1.1km 이하는 도보, 술자리는 택시, 그 외 차량(주차·승하차 5분, 90분 넘으면 휴식 10분) */
  R.leg = (a, b) => {
    const A = [a.la, a.lo], B = [b.la, b.lo], d = km(A, B);
    if (d < .03) return { mode: 'stay', km: 0, min: 0, path: [] };
    if (a.busOut || b.busIn) { const r = R.route(A, B); return { mode: 'bus', km: r.km, min: Math.round(r.min) + 12, path: r.path }; }
    const foot = d < 3.5 && (a.foot || b.foot);
    if (d <= WALK && (foot || !a.car && !b.car)) return { mode: 'walk', km: d * 1.3, min: Math.max(2, Math.round(d * 1.3 / 4.5 * 60)), path: [A, B] };
    if (foot) { const r = R.route(A, B); return { mode: 'taxi', km: r.km, min: Math.round(r.min) + 5, path: r.path }; }
    const r = R.route(A, B);
    return { mode: 'car', km: r.km, min: Math.round(r.min) + 5 + (r.min > 90 ? 10 : 0), path: r.path, far: r.far };
  };
  /* 하루 시뮬레이션 */
  R.sim = (day, stops) => {
    let t = day.start, prev = day.from, drive = 0, dkm = 0, late = 0, drunk = false; const rows = [], bad = [];
    const visit = (s, last) => {
      const leg = R.leg(prev, s), arr = t + leg.min;
      if (leg.mode === 'car') { drive += leg.min; dkm += leg.km; if (drunk) bad.push({ id: s.id, m: '음주 후 운전 구간이 생김' }); }
      if (last) return { leg, arr };
      const st = Math.max(arr, s.at || 0, s.open || 0), full = st + s.d, en = s.close != null && s.close > st ? Math.min(full, s.close) : full; // 닫을 때까지만 머문다
      if ((s.off || []).includes(day.dow)) bad.push({ id: s.id, m: '휴무일' });
      if ((s.shut || []).includes(day.date)) bad.push({ id: s.id, m: '휴관일' });
      if ((s.dates || []).length && !s.dates.includes(day.date)) bad.push({ id: s.id, m: '이날은 열지 않음' });
      const lim = Math.min(s.by ?? 1e4, s.close != null ? s.close - Math.min(s.d, s.min || s.d) : 1e4);
      if (st > lim) { late += st - lim; bad.push({ id: s.id, m: `${st - lim}분 늦음 (늦어도 ${R.hm(lim)} 도착)` }); }
      rows.push({ s, leg, arr, st, en, wait: st - arr, cut: full - en }); t = en; prev = s; if (s.drink) drunk = true;
      return null;
    };
    stops.forEach(s => visit(s));
    const f = visit(day.to, true);
    if (f.arr > day.end) { late += f.arr - day.end; bad.push({ id: '_end', m: `하루 마감 ${R.hm(day.end)}보다 ${Math.round(f.arr - day.end)}분 초과` }); }
    return { rows, last: f.leg, end: f.arr, drive, km: dkm, late, bad, ok: !bad.length };
  };
  /* 도착·렌터카 인수 앞, 반납·출국 뒤에는 끼워 넣지 않는다 */
  const span = L => {
    let a = 0, b = L.length;
    while (a < L.length && L[a].k === 'move') a++;
    while (b > a && L[b - 1].k === 'move') b--;
    return [a, b];
  };
  const score = r => r.drive + r.late * 20 + r.bad.length * 400 + r.end * .02 + r.rows.reduce((a, x) => a + x.wait * .01 + x.cut * .4, 0);
  /* 새 장소를 모든 날·모든 순서에 넣어 보고 좋은 순으로 돌려준다 */
  R.suggest = (days, plan, s, only) => {
    const out = [];
    days.forEach((d, i) => {
      if (only != null && only !== i) return;
      const base = R.sim(d, plan[i]); let b = null;
      const [lo, hi] = span(plan[i]);
      for (let p = lo; p <= hi; p++) {
        const L = [...plan[i].slice(0, p), s, ...plan[i].slice(p)], r = R.sim(d, L), c = score(r) - score(base);
        if (!b || c < b.cost) b = { day: i, pos: p, cost: c, r, add: r.drive - base.drive, addKm: r.km - base.km, ok: r.ok || r.bad.length <= base.bad.length && r.late <= base.late, cuts: r.rows.map(x => ({ id: x.s.id, n: x.s.n, m: x.cut - (base.rows.find(y => y.s.id === x.s.id)?.cut || 0) })).filter(x => x.m >= 10), new: r.bad.filter(x => !base.bad.some(y => y.id === x.id)), row: r.rows[p] };
      }
      out.push(b);
    });
    return out.sort((a, b) => (b.ok - a.ok) || a.cost - b.cost);
  };
  /* 하루 순서 최적화: 한 곳씩 옮겨 보기 + 두 곳 맞바꾸기를 더 나아지지 않을 때까지 */
  R.order = (day, stops) => {
    let L = [...stops], best = score(R.sim(day, L)), go = true, n = 0;
    const first = best, [lo, hi] = span(L);
    while (go && n++ < 30) {
      go = false;
      for (let i = lo; i < hi; i++) for (let j = lo; j < hi; j++) if (i !== j) {
        const M = [...L], [x] = M.splice(i, 1); M.splice(j, 0, x);
        const S = [...L]; [S[i], S[j]] = [S[j], S[i]];
        for (const T of [M, S]) { const c = score(R.sim(day, T)); if (c < best - .5) { best = c; L = T; go = true; } }
      }
    }
    return first - best >= 6 ? L : stops; // 몇 분 차이로 순서를 뒤집지는 않는다
  };
  R.hm = m => { m = Math.round(m); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  root.Engine = R; if (typeof module !== 'undefined') module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
