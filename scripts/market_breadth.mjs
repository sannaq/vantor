// 시장 폭 · 업종 순환 · 상대강도 (2026-12-24 사용자 결정 ③④⑤)
// 채점(score_all.mjs)이 이미 받아 둔 일봉 candles=[[날짜,시,고,저,종,거래량],...]만으로 계산한다. 새 자료 출처 없음.
const r1 = (v, d = 1) => (v == null || !isFinite(v) ? null : +v.toFixed(d));
const med = (a) => { const s = a.filter((v) => v != null && isFinite(v)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

// 상대강도 원점수: 최근 3개월(63거래일) 수익률 60% + 6개월(126거래일) 40%. 6개월치가 없으면 3개월만.
export function rsRaw(c, end = c.length) {
  if (end < 64) return null;
  const px = c[end - 1], r63 = px / c[end - 64] - 1;
  if (!(isFinite(r63))) return null;
  return end > 126 ? 0.6 * r63 + 0.4 * (px / c[end - 127] - 1) : r63;
}
// {키: 원점수} → {키: 1~99 백분위}
export function rankPct(m) {
  const ks = Object.keys(m).filter((k) => m[k] != null && isFinite(m[k])).sort((a, b) => m[a] - m[b]), out = {}, n = ks.length;
  ks.forEach((k, i) => { out[k] = n > 1 ? Math.max(1, Math.min(99, Math.round((i / (n - 1)) * 98 + 1))) : 50; });
  return out;
}

// 시장 폭: 날짜별 [60일선 위 비율%, 오른 종목 비율%, 120일 신고가 수, 120일 신저가 수, 표본 수, 동일가중 지수]
// stocks = [{c, cs}] (거래대금 하한을 넘은 종목만 넘긴다)
export function breadth(stocks, days = 100) {
  const all = new Set(); const S = stocks.map((s) => { const rows = (s.cs || []).filter((x) => x && x[4] > 0); const ix = {}; rows.forEach((r, i) => { ix[r[0]] = i; all.add(r[0]); }); return { c: rows.map((r) => +r[4]), ix }; });
  const dates = [...all].sort().slice(-days), out = []; let idx = 100;
  for (const d of dates) {
    let n = 0, a60 = 0, up = 0, nh = 0, nl = 0, rs = 0, rn = 0;
    for (const s of S) {
      const i = s.ix[d]; if (i == null || i < 1) continue;
      const c = s.c, px = c[i]; n++;
      const ch = px / c[i - 1] - 1; if (ch > 0) up++; if (isFinite(ch) && Math.abs(ch) < 0.35) { rs += ch; rn++; }
      if (i >= 59) { let m = 0; for (let k = i - 59; k <= i; k++) m += c[k]; if (px > m / 60) a60++; }
      if (i >= 119) { let hi = -Infinity, lo = Infinity; for (let k = i - 119; k < i; k++) { if (c[k] > hi) hi = c[k]; if (c[k] < lo) lo = c[k]; } if (px > hi) nh++; if (px < lo) nl++; }
    }
    if (n < 20) continue;
    idx *= 1 + (rn ? rs / rn : 0);
    out.push([d, r1((a60 / n) * 100), r1((up / n) * 100), nh, nl, n, r1(idx, 2)]);
  }
  return out;
}

// 업종 순환: 업종별 20일·60일 수익률 중앙값을 [20, 10, 5, 0]거래일 전 시점마다. stocks = [{c, cs, ind, tv}]
export function rotation(stocks, offs = [20, 10, 5, 0], minCnt = 3) {
  const g = {};
  for (const s of stocks) { if (!s.ind) continue; const c = (s.cs || []).filter((x) => x && x[4] > 0).map((x) => +x[4]); if (c.length < 61 + offs[0]) continue; (g[s.ind] = g[s.ind] || []).push({ c, code: s.c, tv: s.tv || 0 }); }
  const inds = [];
  for (const [n, mem] of Object.entries(g)) {
    if (mem.length < minCnt) continue;
    const pts = offs.map((o) => {
      const r20 = med(mem.map((m) => { const e = m.c.length - o; return (m.c[e - 1] / m.c[e - 21] - 1) * 100; }));
      const r60 = med(mem.map((m) => { const e = m.c.length - o; return (m.c[e - 1] / m.c[e - 61] - 1) * 100; }));
      return [r1(r20), r1(r60)];
    });
    inds.push({ n, cnt: mem.length, pts, top: mem.sort((a, b) => b.tv - a.tv).slice(0, 8).map((m) => m.code), all: mem.map((m) => m.code) });
  }
  inds.sort((a, b) => b.cnt - a.cnt);
  const memOf = {}; inds.forEach((x, i) => { for (const c of x.all) memOf[c] = i; delete x.all; }); // 종목코드 → 업종 번호 (조건 검색 '업종 칸' 필터용)
  return { offs, inds, mem: memOf };
}

// 오늘 120거래일 신고가·신저가 종목 (종가 기준, 직전 119일과 비교)
export function highsLows(stocks, win = 120) {
  const h = [], l = [];
  for (const s of stocks) {
    const c = (s.cs || []).filter((x) => x && x[4] > 0).map((x) => +x[4]); if (c.length < win) continue;
    const px = c[c.length - 1], prev = c.slice(-win, -1);
    if (px > Math.max(...prev)) h.push(s.c); else if (px < Math.min(...prev)) l.push(s.c);
  }
  return { win, h, l };
}
