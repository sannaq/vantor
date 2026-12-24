// 조건 검색기용 종목별 지표 (2026-12-24 사용자 결정: 기간 수익률·거래량 급증·이동평균선·골든크로스·RSI·시가총액 + 60일 미니 차트)
// 채점(score_all.mjs)이 이미 받아 둔 일봉 candles=[[날짜,시,고,저,종,거래량],...](오래된→최근)만으로 계산한다. 새 자료 출처 없음.
const SPARK = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'; // 64단계, 한 글자 = 하루
const r1 = (v, d = 1) => (v == null || !isFinite(v) ? null : +v.toFixed(d));
const ma = (c, n, end = c.length) => (end < n ? null : c.slice(end - n, end).reduce((s, x) => s + x, 0) / n);
const pct = (a, b) => (a > 0 && b > 0 ? (a / b - 1) * 100 : null);

export function rsi(c, n = 14) {
  if (c.length < n + 1) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
// 최근 lookback 거래일 안에 20일선이 60일선을 뚫었으면 +며칠 전(골든)/-며칠 전(데드), 없으면 0
export function cross(c, lookback = 5) {
  const n = c.length;
  for (let k = 0; k < lookback; k++) {
    const e = n - k; if (e - 1 < 60) break;
    const a1 = ma(c, 20, e), b1 = ma(c, 60, e), a0 = ma(c, 20, e - 1), b0 = ma(c, 60, e - 1);
    if (a0 <= b0 && a1 > b1) return k + 1;
    if (a0 >= b0 && a1 < b1) return -(k + 1);
  }
  return 0;
}
// 차트 모양 (2026-12-24 사용자 결정 ⑩) — 비트 묶음: 1 박스권 돌파 · 2 상승 중 눌림목 · 4 52주 신고가 첫 진입 · 8 갭 상승 유지 · 16 거래량 실린 장대 양봉
// rows=[[날짜,시,고,저,종,거래량],...], hg=52주 고점 대비(종가/52주고가-1, 채점값)
export const PATTERNS = [[1, '박스권 돌파'], [2, '눌림목'], [4, '신고가 첫 진입'], [8, '갭 상승 유지'], [16, '장대 양봉']];
export function patterns(rows, hg) {
  const n = rows.length; if (n < 61) return 0;
  const c = rows.map((x) => +x[4]), v = rows.map((x) => +x[5] || 0), px = c[n - 1], [, o, , , cl] = rows[n - 1], ph = +rows[n - 2][2];
  const v20 = v.slice(-21, -1).reduce((s, x) => s + x, 0) / 20, vr = v20 > 0 ? v[n - 1] / v20 : 0;
  let b = 0;
  const box = c.slice(-21, -1), bh = Math.max(...box), bl = Math.min(...box);
  if (bh / bl - 1 <= 0.12 && px > bh && vr >= 1.5) b |= 1; // 20일 동안 12% 안에서 움직이다 거래량 1.5배 이상 실려 위로 뚫음
  const m20 = ma(c, 20), m60 = ma(c, 60), m60p = ma(c, 60, n - 10);
  if (m20 > m60 && m60 > m60p && px >= m20 * 0.97 && px <= m20 * 1.02 && c[n - 6] > px) b |= 2; // 오르는 60일선 위에서 5일간 밀려 20일선 근처
  if (hg != null && isFinite(hg)) {
    const h52 = px / (1 + hg);
    if (px >= h52 * 0.99 && c.slice(-21, -1).every((x) => x < h52 * 0.97)) b |= 4; // 고점 1% 안으로 들어옴, 직전 20일은 3% 밖
  }
  if (o >= ph * 1.02 && cl >= o && cl > ph) b |= 8; // 어제 고가보다 2% 이상 높게 시작해 메우지 않고 마감
  if (o > 0 && cl / o - 1 >= 0.05 && vr >= 2) b |= 16; // 시가 대비 +5% 양봉 + 거래량 2배
  return b;
}
export function spark(c, n = 60) {
  const w = c.slice(-n); if (w.length < 2) return '';
  const lo = Math.min(...w), hi = Math.max(...w), sp = hi - lo || 1;
  return w.map((v) => SPARK[Math.round(((v - lo) / sp) * 63)]).join('');
}
export function parseMcap(s, us) { // "1,291억" · "53.9억 USD" · "1조 2,345억"
  if (s == null) return null; const t = String(s).replace(/,/g, '');
  let v = 0; const jo = t.match(/([\d.]+)\s*조/), ek = t.match(/([\d.]+)\s*억/);
  if (jo) v += +jo[1] * 10000; if (ek) v += +ek[1];
  if (!jo && !ek) return null;
  return us ? r1(v * 100, 0) : Math.round(v); // 국내 억원, 미국 백만 달러
}
export function scrFeatures(cs, ti = {}, us = false, hg = null) {
  const rows = (cs || []).filter((x) => x && x[4] > 0); if (rows.length < 21) return null;
  const c = rows.map((x) => +x[4]), v = rows.map((x) => +x[5] || 0), n = c.length, px = c[n - 1];
  const v20 = v.slice(-21, -1).reduce((s, x) => s + x, 0) / Math.max(1, v.slice(-21, -1).length);
  const m20 = ma(c, 20), m60 = ma(c, 60), m120 = ma(c, 120);
  const dist = (m) => (m ? r1(pct(px, m)) : null);
  return {
    r5: r1(pct(px, c[n - 6])), r20: r1(pct(px, c[n - 21])), r60: n > 60 ? r1(pct(px, c[n - 61])) : null,
    vr: v20 > 0 ? r1(v[n - 1] / v20, 2) : null,
    d20: dist(m20), d60: dist(m60), d120: dist(m120),
    al: m20 && m60 && m120 ? (px > m20 && m20 > m60 && m60 > m120 ? 1 : px < m20 && m20 < m60 && m60 < m120 ? -1 : 0) : null,
    cx: cross(c), rsi: r1(rsi(c.slice(-120))), mc: parseMcap(ti.marketValue, us),
    fr: ti.foreignRate != null ? r1(parseFloat(String(ti.foreignRate)), 2) : null,
    sp: spark(c), pt: patterns(rows, hg),
  };
}
const TREND = ['상승 추세', '횡보', '하락 추세'], FLOW = ['외국인·기관 동반 순매수', '외국인·기관 엇갈림', '외국인·기관 동반 순매도'];
// 행: [점수, 의견, 거래대금, 등락, 추세번호, 수급번호, 변동성, 고점대비, PER, 5일, 20일, 60일, 거래량배수, 20일선%, 60일선%, 120일선%, 정배열, 크로스, RSI, 시총, 외국인지분율, 미니차트, 차트모양]
export function scrRow(x, us) {
  const s = scrFeatures(x.f._cs, x.f._ti, us, x.f.hiGap); if (!s) return null;
  const ref = x.r.ref || [];
  const ti = (arr) => { const i = arr.findIndex((t) => ref.includes(t)); return i < 0 ? null : i; };
  return [x.r.total, x.r.view, r1(us ? x.f.tv20 * 100 : x.f.tv20, 1), r1(x.f.day, 2), ti(TREND), ti(FLOW), r1(x.f.vol * 100, 2), r1(x.f.hiGap * 100, 1),
    x.f.per == null ? null : r1(x.f.per, 2), s.r5, s.r20, s.r60, s.vr, s.d20, s.d60, s.d120, s.al, s.cx, s.rsi, s.mc, s.fr, s.sp, s.pt];
}
