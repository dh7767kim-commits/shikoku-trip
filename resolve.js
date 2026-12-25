/* 고른 숙소·렌터카에 따라 달라지는 일정을 계산용 일정으로 바꾼다 */
(function (root) {
  const X = {}, AIR = { n: '마쓰야마 공항', ja: '松山空港', la: 33.82907, lo: 132.70411 };
  X.hotel = (D, id) => { const s = D.stays.find(x => x.id === id); return s && (s.opts.find(o => o.id === s.sel) || s.opts[0]); };
  const key = (D, w) => w === 'car' ? D.car.sel : X.hotel(D, w).type || 'biz';
  X.days = D => D.days.map(d => { const p = id => { if (!id) return AIR; const h = X.hotel(D, id); return { n: h.n, ja: h.ja, la: h.la, lo: h.lo }; }; return { ...d, from: p(d.from), to: p(d.to), fromId: d.from, toId: d.to }; });
  X.stop = (D, r) => {
    if (r.slot) { const h = X.hotel(D, r.slot); return { ...r, n: h.n, ja: h.ja, la: h.la, lo: h.lo }; }
    if (!r.swap) return { ...r };
    const { v, ...o } = r, x = v[key(D, r.swap)]; if (!x) return null;
    const h = x.la == null ? X.hotel(D, r.swap) : x; return { fix: 1, ...o, ...x, la: h.la, lo: h.lo, ja: x.ja || h.ja };
  };
  X.plan = D => D.plan.map(p => p.map(r => X.stop(D, r)).filter(Boolean));
  /* 화면에서 바꾼 하루를 원본 형태로 되돌린다 */
  X.back = (D, view) => {
    const raw = new Map(D.plan.flat().map(r => [r.id, r]));
    return view.map((p, i) => {
      const out = p.map(s => {
        const r = raw.get(s.id); if (!r || !(r.slot || r.swap)) return s;
        if (r.slot) return { ...r, d: s.d, note: s.note };
        const k = key(D, r.swap), o = r.v[k], n = { ...o }; ['n', 'ja', 'd', 'at', 'by', 'open', 'close', 'off', 'menu', 'note', 'yen', 'st'].forEach(f => { if (f === 'ja' && !o.ja) return; if (s[f] !== undefined || o[f] !== undefined) n[f] = s[f]; });
        return { ...r, v: { ...r.v, [k]: n } };
      });
      D.plan[i].forEach((r, j) => { if (r.swap && !X.stop(D, r)) out.splice(Math.min(j, out.length), 0, r); });
      return out;
    });
  };
  root.Resolve = X; if (typeof module !== 'undefined') module.exports = X;
})(typeof window !== 'undefined' ? window : globalThis);
