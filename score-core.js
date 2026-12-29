/* VANTOR 종합 평점 v3 — 백테스트(scripts/backtest.mjs)로 고른 공식
   안정성 60 (20일 변동성이 낮을수록) · 고점 근접 40 (52주 최고가에 가까울수록). PER 은 참고 정보로만 보여준다.
   v3 (2026-12-29 사용자 결정): v2(안정성 40·고점 30·이익 30)는 26.6~26.11 사이트 추천 20종목(50억↑)이 시장 대비 +0.0%p,
     실전 추적 10~11월 −3.0%p. PER 만으로 고르면 같은 기간 −5.3%p·−7.9%p 였고(한국가스공사가 매일 1위였던 이유),
     PER 은 과거 값을 못 구해 백테스트에 미래 정보가 섞여 효과가 부풀려진다. PER 을 빼고 안정 60·고점 40:
     25.7~26.5 +0.6%p(v2 +1.3) · 26.6~26.11 +1.4%p · 10~11월 −0.6%p. 최근 기간을 보고 고른 것이라 낙관적일 수 있다.
   (아래 v2 설명은 기록용)
   점수 = 세 지표를 그날 전 종목(거래대금 5억↑) 안에서 줄 세운 위치(0~1)의 가중합 × 100
   → 그날 전 종목 상위 20% 점수 이상 추천 · 하위 20% 점수 미만 매수 금지 · 그 사이 중립 (경계 점수는 매일 기준표 bp.cut 에 담긴다)
   2025-09~2026-09 주간 검증: 상위 20% 는 이후 20일 평균 +0.8%p, 하위 20% 는 −1.7%p (같은 날 전체 평균 대비).
   추세(이평·RSI)·외국인·기관 수급은 같은 검증에서 예측력이 없어 점수에서 빼고 참고 정보로만 보여준다.
   사이트(브라우저)와 매일 채점(scripts/score_all.mjs)·백테스트가 이 파일 하나를 같이 쓴다.
   미장(2026-10-10 사용자 결정): 같은 공식이 미장에선 추천이 시장 평균보다 못해(뒤 1.5년 −2.5%p) 미장 전용 공식을 따로 고름.
     1년 모멘텀 67 (1년 전 → 한 달 전 상승률, 최근 한 달은 뺀다) · 흑자 33 (PER 있음). 기준표 bp.mkt === 'US' 면 이 공식.
     지표 11개·조합 1,540개를 앞 1.5년(23.10~25.2)으로 고르고 뒤 1.5년으로 확인: 60일 추천 +2.62%p · 매수 금지 −4.04%p (시장 대비).
   교육용 참고 지표이며 매매 신호가 아니다. */
(function (root) {
  var W_US = { mom: 67, prof: 33 };
  var W = { stab: 60, high: 40 }, CUT = { buy: 68, ban: 33 }; // CUT 은 기준표가 없을 때만 쓰는 대략값
  function num(v) { return v == null || v === '' || isNaN(+v) ? null : +v; }
  function avg(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function ma(c, n) { return c.length >= n ? avg(c.slice(-n)) : null; }
  function pct(a, b) { return a && b ? (a / b - 1) * 100 : null; }

  /* 원자료 → 지표. candles=[[t,o,h,l,c,v],...] 오래된→최근, flows=[{f,i,v}] (참고용) */
  function features(d) {
    var cs = (d.candles || []).filter(function (x) { return x && x[4] > 0; });
    if (cs.length < 30) return null;
    var c = cs.map(function (x) { return +x[4]; }), n = c.length, px = c[n - 1];
    var rets = []; for (var i = Math.max(1, n - 20); i < n; i++) rets.push(c[i] / c[i - 1] - 1);
    var m = avg(rets), vol = Math.sqrt(avg(rets.map(function (x) { return (x - m) * (x - m); })));
    var w = c.slice(-250), hi = num(d.h52) || Math.max.apply(null, w), lo = num(d.l52) || Math.min.apply(null, w);
    hi = Math.max(hi, px);
    var per = num(d.per);
    var tv20 = avg(cs.slice(-20).map(function (x) { return x[4] * x[5]; })) / 1e8; // 원화면 억원, 달러면 억달러
    var mom = n > 250 ? c[n - 22] / c[n - 251] - 1 : null; // 1년 모멘텀(12-1): 250거래일 전 → 21거래일 전
    // 참고 정보(점수 미반영)
    var m20 = ma(c, 20), m60 = ma(c, 60), fl = (d.flows || []).slice(-5), f5 = 0, i5 = 0;
    fl.forEach(function (x) { f5 += +x.f || 0; i5 += +x.i || 0; });
    return {
      vol: vol, hiGap: px / hi - 1, mom: mom, ep: per != null && per > 0 ? 1 / per : -1, per: per,
      tv20: tv20, px: px, day: pct(px, c[n - 2]), ret20: pct(px, c[Math.max(0, n - 21)]), date: cs[n - 1][0],
      trend: m20 && m60 ? (px > m20 && m20 > m60 ? '상승 추세' : px < m20 && m20 < m60 ? '하락 추세' : '횡보') : null,
      flow5: fl.length >= 5 ? (f5 > 0 && i5 > 0 ? '외국인·기관 동반 순매수' : f5 < 0 && i5 < 0 ? '외국인·기관 동반 순매도' : '외국인·기관 엇갈림') : null
    };
  }

  /* 기준표: 지표마다 0~100 분위 경계값 (그날 전 종목에서) */
  function breakpoints(list, mkt) {
    function q(arr) { arr = arr.filter(function (x) { return x != null && isFinite(x); }).sort(function (a, b) { return a - b; });
      var out = []; for (var k = 0; k <= 100; k++) out.push(arr.length ? arr[Math.min(arr.length - 1, Math.round(k / 100 * (arr.length - 1)))] : 0); return out; }
    if (mkt === 'US') return { mkt: 'US', mom: q(list.map(function (f) { return f.mom; })) };
    return { vol: q(list.map(function (f) { return f.vol; })), hiGap: q(list.map(function (f) { return f.hiGap; })), ep: q(list.map(function (f) { return f.ep; })) };
  }
  function rankIn(bp, v) { // 기준표 안 위치 0~1
    if (v == null || !bp || !bp.length) return 0.5;
    var lo = 0, hi = bp.length - 1;
    if (v <= bp[0]) return 0; if (v >= bp[hi]) return 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (bp[mid] <= v) lo = mid; else hi = mid; }
    var span = bp[hi] - bp[lo]; return (lo + (span ? (v - bp[lo]) / span : 0.5)) / (bp.length - 1);
  }

  function score(f, bp) {
    if (!f || !bp) return null;
    if (bp.mkt === 'US') return scoreUS(f, bp);
    var rs = 1 - rankIn(bp.vol, f.vol), rh = rankIn(bp.hiGap, f.hiGap), re = f.ep < 0 ? 0 : rankIn(bp.ep, f.ep);
    var parts = [Math.round(W.stab * rs), Math.round(W.high * rh)];
    var total = Math.round(W.stab * rs + W.high * rh);
    var cut = bp.cut || CUT, view = total >= cut.buy ? '추천' : total < cut.ban ? '매수 금지' : '중립';
    var good = [], bad = [], gp = (f.hiGap * 100).toFixed(1);
    if (rs >= 0.7) good.push('주가 흔들림 작음(하루 ±' + (f.vol * 100).toFixed(1) + '%)'); else if (rs <= 0.3) bad.push('변동성 큼(하루 ±' + (f.vol * 100).toFixed(1) + '%)');
    if (rh >= 0.7) good.push('52주 고점 대비 덜 빠짐(' + gp + '%)'); else if (rh <= 0.3) bad.push('52주 고점 대비 ' + gp + '%');
    var perRef = f.ep < 0 ? '적자(PER 없음)' : f.per != null ? 'PER ' + f.per.toFixed(1) + '배' + (re >= 0.7 ? '(싼 편)' : re <= 0.3 ? '(비싼 편)' : '') : null; // v3: 점수 미반영 참고
    return { total: total, view: view, cut: cut, parts: parts, good: good, bad: bad, ref: [f.trend, f.flow5, perRef].filter(Boolean), m: f };
  }

  function scoreUS(f, bp) {
    var rm = f.mom == null ? 0.5 : rankIn(bp.mom, f.mom), pf = f.ep > 0 ? 1 : 0;
    var parts = [Math.round(W_US.mom * rm), Math.round(W_US.prof * pf)], total = Math.round(W_US.mom * rm + W_US.prof * pf);
    var cut = bp.cut || CUT, view = total >= cut.buy ? '추천' : total < cut.ban ? '매수 금지' : '중립';
    var good = [], bad = [], mp = f.mom == null ? null : (f.mom * 100).toFixed(0);
    if (f.mom == null) bad.push('상장 1년 미만(모멘텀 없음)');
    else if (rm >= 0.7) good.push('1년 상승세 강함(' + (f.mom >= 0 ? '+' : '') + mp + '%)'); else if (rm <= 0.3) bad.push('1년 흐름 약함(' + (f.mom >= 0 ? '+' : '') + mp + '%)');
    if (pf) good.push('흑자(PER ' + f.per.toFixed(1) + '배)'); else bad.push('적자(PER 없음)');
    // 과열 경고(점수 미반영, 2026-10-10 사용자 결정): 1년 +200%↑ 는 평균은 높지만 확인 구간 중앙값 −5%p·하위 5% −40%대
    if (f.mom != null && f.mom >= 2) bad.unshift('⚠ 과열 주의(1년 +' + mp + '% — 하위 5%는 −40%대)');
    return { total: total, view: view, cut: cut, parts: parts, good: good, bad: bad, ref: [f.trend].filter(Boolean), m: f };
  }
  /* 채점한 점수들로 추천·매수 금지 경계(상위·하위 20%)를 정한다 */
  function cuts(totals) { var a = totals.slice().sort(function (x, y) { return x - y; }); if (!a.length) return CUT;
    return { buy: a[Math.floor(a.length * 0.8)], ban: a[Math.floor(a.length * 0.2)] }; }
  /* 매수·손절 가격 (교육용 규칙) — 사이트 추천 펼침과 scripts/backtest_levels.mjs 가 같이 쓴다.
     cs = [[t,o,h,l,c,v],...] 오래된→최근. o(선택)로 규칙 숫자를 바꿔 시험한다.
     기본: 1차 = 60일선 부근(현재가가 아래면 현재가, 현재가−3ATR 보다 깊게는 안 내려감) · 2차 = 그 아래 4ATR 안의 최대 매물대(없으면 1차−1.5ATR) · 손절 = 2차 − 2ATR
     (2026-10-08 사용자 결정: 1차 20일선 → 60일선, 보유 기준 60거래일)
     (2026-10-08 백테스트: 손절 −1ATR 은 39% 가 걸리고 그중 54% 가 다시 올라와 너무 촘촘 → −2ATR 채택, scripts/backtest_levels.mjs) */
  function tick(p) { var t = p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000; return Math.round(p / t) * t; }
  function levels(cs, o) {
    o = o || {}; var T = o.usd ? function (p) { return Math.round(p * 100) / 100; } : tick; var b1Mode = o.b1 || 'ma60', b2Fb = o.b2Fb != null ? o.b2Fb : 1.5, b2Win = o.b2Win != null ? o.b2Win : 4, stopAtr = o.stopAtr != null ? o.stopAtr : 2;
    if (!cs || cs.length < 30) return null;
    var n = cs.length, px = cs[n - 1][4], tr = [];
    for (var i = Math.max(1, n - 14); i < n; i++) { var h = cs[i][2], l = cs[i][3], pc = cs[i - 1][4]; tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc))); }
    var atr = avg(tr);
    var mk = function (k) { var a = cs.slice(-k); return a.length < k ? null : avg(a.map(function (v) { return v[4]; })); };
    var m20 = mk(20), m60 = mk(60);
    var w = cs.slice(-120), lo = Math.min.apply(null, w.map(function (v) { return v[3]; })), hi = Math.max.apply(null, w.map(function (v) { return v[2]; })), B = 24, step = (hi - lo) / B || 1, vp = [];
    for (var b = 0; b < B; b++) vp.push(0);
    w.forEach(function (v) { var tp = (v[2] + v[3] + v[4]) / 3; vp[Math.min(B - 1, Math.floor((tp - lo) / step))] += v[5]; });
    var tot = vp.reduce(function (s, v) { return s + v; }, 0) || 1;
    var mb = b1Mode === 'ma60' ? m60 : m20;
    var b1 = b1Mode === 'now' ? px : (mb && px > mb) ? Math.max(mb, b1Mode === 'ma60' ? px - 3 * atr : px - atr) : px;
    if (o.b1Off) b1 = Math.min(b1, px) - o.b1Off * atr; // 심리 보정: 1차 매수를 ATR 배수만큼 더 아래로
    var below = vp.map(function (v, k) { return { v: v, p: lo + (k + 0.5) * step }; }).filter(function (z) { return z.p < b1 * 0.99 && z.p > b1 - b2Win * atr; }).sort(function (p, q) { return q.v - p.v; })[0];
    var b2 = below ? below.p : b1 - b2Fb * atr; if (m60 && m60 < b1 && m60 > b2) b2 = Math.max(b2, m60 * 0.995);
    var st = stopAtr > 0 ? b2 - stopAtr * atr : null;
    // 목표가 (2026-10-13 사용자 결정: 목표가에 닿으면 판다) — o.tgt: 'vp' 1차 위 최대 매물대(없으면 1차+tgK·ATR) · 'hi52' 52주 고점 · 'atr' 1차+tgK·ATR · 없음 = 보유 기간 끝에 정리
    var tgMode = o.tgt || null, tgK = o.tgK != null ? o.tgK : 4, tg = null;
    if (tgMode === 'atr') tg = b1 + tgK * atr;
    else if (tgMode === 'hi52') { var hw = cs.slice(-250).map(function (v) { return v[2]; }); tg = Math.max.apply(null, hw); if (tg < b1 + atr) tg = b1 + tgK * atr; }
    else if (tgMode === 'vp') { var up = vp.map(function (v, k) { return { v: v, p: lo + (k + 0.5) * step }; }).filter(function (z) { return z.p > Math.max(b1, px) + atr; }).sort(function (p, q) { return q.v - p.v; })[0]; tg = up ? up.p : b1 + tgK * atr; }
    // 1차 매도 (2026-10-19 사용자 결정: 1차·2차 매도, 백테스트로 고름) — 여기서 보유분 절반을 팔고 나머지는 2차 매도(tg)까지. o.tg1: 'atr' 1차+tg1K·ATR · 'vp' 1차 위 가장 가까운 큰 매물대 · 'hi20' 최근 20일 고점
    var tg1Mode = o.tg1 || null, tg1 = null, base = Math.max(b1, px);
    if (tg1Mode && tg != null) {
      if (tg1Mode === 'atr') tg1 = b1 + (o.tg1K != null ? o.tg1K : 2) * atr;
      else if (tg1Mode === 'hi20') { tg1 = Math.max.apply(null, cs.slice(-20).map(function (v) { return v[2]; })); if (tg1 < base + 0.5 * atr) tg1 = b1 + 2 * atr; }
      else if (tg1Mode === 'vp') { var near = vp.map(function (v, k) { return { v: v, p: lo + (k + 0.5) * step }; }).filter(function (z) { return z.p > base + 0.5 * atr && z.p < tg - 0.5 * atr && z.v / tot >= 0.05; }).sort(function (p, q) { return p.p - q.p; })[0]; tg1 = near ? near.p : b1 + 2 * atr; }
      if (tg1 >= tg - 0.3 * atr) tg1 = (b1 + tg) / 2; // 2차 매도보다 너무 붙으면 가운데
    }
    var zones = vp.map(function (v, k) { return { v: v, share: v / tot, lo: lo + k * step, hi: lo + (k + 1) * step }; }).sort(function (p, q) { return q.v - p.v; }).slice(0, 3);
    return { px: px, atr: atr, m20: m20, m60: m60, b1: T(b1), b2: T(b2), st: st == null ? null : T(st), tg: tg == null ? null : T(tg), tg1: tg1 == null ? null : T(tg1), be: !!o.be, vp: vp, lo: lo, step: step, zones: zones, b2src: below ? '매물대' : '1차−' + b2Fb + 'ATR' };
  }
  /* 한 건 모의매매 — 1차 50%·2차 50% 지정가, 손절가 닿으면 매도, 2차 매도(L.tg) 닿으면 매도(같은 날 둘 다면 손절 우선), H거래일째 종가 정리.
     L.tg1(1차 매도)이 있으면: 닿은 날 그때까지 산 물량의 절반을 tg1 에 팔고, 아직 안 산 2차 매수는 취소. L.be 면 그 뒤 손절을 평균 매수가로 올린다.
     c = 일봉, i = 가격을 정한 날(그날 장마감 뒤), L = levels() 결과. 체결: 시가가 지정가 이하면 시가, 아니면 저가가 닿으면 지정가.
     같은 날 손절가도 닿으면 그날 손절(보수적). 시가·저가 0 = 거래 없던 날 → 종가로. */
  function simulate(c, i, L, H) {
    var legs = [{ p: L.b1, w: 0.5, fill: null }, { p: L.b2, w: 0.5, fill: null }], exit = null, stopped = false, hit = false, hit1 = false, day = null, day1 = null, k, sold = 0, soldVal = 0, st = L.st;
    var held = function () { return legs.filter(function (g) { return g.fill != null; }); };
    for (k = i + 1; k <= i + H; k++) {
      var cl = c[k][4], o = c[k][1] > 0 ? c[k][1] : cl, l = c[k][3] > 0 ? c[k][3] : Math.min(o, cl), hh = c[k][2] > 0 ? c[k][2] : Math.max(o, cl);
      legs.forEach(function (g) { if (g.fill == null && !g.cancel && l <= g.p) g.fill = o <= g.p ? o : g.p; });
      var hv = held(); if (!hv.length) continue;
      if (st != null && l <= st) { exit = o <= st ? o : st; stopped = !hit1 || st < L.b2; break; }
      if (L.tg1 != null && !hit1 && hh >= L.tg1) { var px1 = o >= L.tg1 ? o : L.tg1, wh = hv.reduce(function (s2, g) { return s2 + g.w; }, 0);
        sold = wh / 2; soldVal = px1; hit1 = true; day1 = k - i; legs.forEach(function (g) { if (g.fill == null) g.cancel = true; });
        if (L.be) { var avgIn = hv.reduce(function (s2, g) { return s2 + g.w * g.fill; }, 0) / wh; st = Math.max(st || 0, avgIn); } }
      if (L.tg != null && hh >= L.tg) { exit = o >= L.tg ? o : L.tg; hit = true; day = k - i; break; }
    }
    if (exit != null && day == null) day = k - i;
    if (exit == null) exit = c[i + H][4];
    var filled = held(), w = filled.reduce(function (s2, g) { return s2 + g.w; }, 0), avgP = w ? filled.reduce(function (s2, g) { return s2 + g.w * g.fill; }, 0) / w : null;
    // 수익 = 산 물량 중 sold 만큼은 tg1 에, 나머지는 exit 에 판 결과 (들어간 돈 기준)
    var ret = w ? ((sold ? sold * (soldVal / avgP - 1) : 0) + (w - sold) * (exit / avgP - 1)) / w : null;
    return { f1: legs[0].fill != null, f2: legs[1].fill != null, w: w, ret: ret, alloc: ret == null ? 0 : ret * w, stopped: stopped, hit: hit, hit1: hit1, day1: day1, day: day == null ? H : day, recovered: stopped ? c[i + H][4] > L.st : null };
  }
  /* 종목별 예상 (2026-10-13 사용자 결정) — feeds/levels-model*.json(scripts/levels_study.mjs, 매달 자동)의 변동성 구간별 과거 결과를 이 종목 가격에 맞춘다.
     L = levels() 결과, M = 모델. 돌려주는 것: 구간 b, 예상 수익(들어간 돈 기준 ret·이긴 비율 win·목표 도달 hit·손절 stop·1차 체결 fill1·보유일 day),
     목표·손절까지 %(평균 매수가 기준), 경로 band = [[거래일, 10%,25%,50%,75%,90% 가격], ...] (그날 종가 기준) */
  function expect(L, M, usd) {
    if (!L || !M || !M.model || !L.px || !L.atr) return null;
    var T = usd ? function (p) { return Math.round(p * 100) / 100; } : tick, ap = L.atr / L.px, b = (M.vcut || []).filter(function (v) { return ap > v; }).length, m = M.model[b];
    if (!m) return null;
    var avgIn = (L.b1 + L.b2) / 2;
    return { b: b, ap: ap, ret: m.ret, win: m.win, hit: m.hit, stop: m.stop, fill1: m.fill1, day: m.day, alloc: m.alloc,
      tgPct: L.tg ? L.tg / avgIn - 1 : null, stPct: L.st ? L.st / avgIn - 1 : null,
      band: M.days.map(function (d, i) { return [d].concat(m.path[i].map(function (z) { return T(L.px * (1 + z * ap)); })); }) };
  }
  /* 실제 가격이 예상 경로 어디쯤인지: 2 = 위쪽 끝(90%↑) · 1 = 예상보다 위(75~90%) · 0 = 예상 안(25~75%) · −1 = 예상보다 아래(10~25%) · −2 = 아래쪽 끝(10%↓) */
  function bandZone(band, d, price) {
    if (!band || !band.length || d < 1) return null;
    var k = 0; while (k + 1 < band.length && band[k + 1][0] <= d) k++;
    var r = band[k]; if (k + 1 < band.length && d > r[0]) { var nx = band[k + 1], t = (d - r[0]) / (nx[0] - r[0]); r = r.map(function (v, j) { return j ? v + (nx[j] - v) * t : d; }); }
    return price > r[5] ? 2 : price > r[4] ? 1 : price >= r[2] ? 0 : price >= r[1] ? -1 : -2;
  }
  /* 시장 심리 보정 (2026-10-19 사용자 결정: 공포탐욕을 매수·매도 가격에 반영) — levels-model*.json 의 regime 에 백테스트로 고른 보정이 있으면 얹는다.
     a 의 숫자는 기본값에 더하는 양(tgK·tg1K·stopAtr), b1Off 는 그대로, 문자열(b1:'now')은 바꿔 끼움. fg = CNN 공포탐욕(0~100) */
  function adjust(o, a) { var r = {}, k; for (k in o) r[k] = o[k];
    for (k in (a || {})) { var v = a[k]; if (typeof v === 'number' && k !== 'b1Off') { var d0 = o[k] != null ? o[k] : (k === 'tgK' ? 4 : 2); r[k] = Math.max(k === 'tgK' ? 2 : 1, d0 + v); } else r[k] = v; }
    return r; }
  function ruleFor(M, fg) { var o = {}, k; if (M && M.rule) for (k in M.rule.o) o[k] = M.rule.o[k];
    var cut = (M && M.fgCut) || [25, 75], z = fg == null ? null : fg < cut[0] ? 'fear' : fg >= cut[1] ? 'greed' : null, R = z && M && M.regime && M.regime[z];
    if (R && R.o && Object.keys(R.o).length) return { o: adjust(o, R.o), zone: z, adj: R.use };
    return { o: o, zone: z, adj: null }; }
  var api = { rankIn: rankIn, adjust: adjust, ruleFor: ruleFor, expect: expect, bandZone: bandZone, features: features, breakpoints: breakpoints, score: score, cuts: cuts, levels: levels, tick: tick, simulate: simulate, W: W, CUT: CUT,
    PARTS: [['안정성', W.stab], ['고점 근접', W.high]], PARTS_V2: [['안정성', 40], ['고점 근접', 30], ['이익', 30]], PARTS_US: [['모멘텀', W_US.mom], ['흑자', W_US.prof]], W_US: W_US,
    VIEW_DESC: { '추천': '전 종목 상위 20% — 검증 기간 60일 보유 시 시장보다 나았던 구간', '중립': '뚜렷한 우위 없음', '매수 금지': '전 종목 하위 20% — 검증 기간 60일 보유 시 시장보다 못했던 구간' } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VScore = api;
})(typeof window !== 'undefined' ? window : globalThis);
