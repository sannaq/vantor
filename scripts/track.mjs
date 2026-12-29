#!/usr/bin/env node
/* 실제 성과 기록 — 백테스트가 아니라 '그날 실제로 낸 추천'이 그 뒤 어떻게 됐는지 쌓는다.
   record: 평일 장마감 채점(score_all.mjs) 직후, 그날 거래 활발 종목·추천·매수 금지와 추천 종목의 1차·2차·손절 가격을
           feeds/track/<YYYYMM>.json 에 남긴다. 이미 있는 날짜는 덮지 않는다(기록은 고치지 않는다).
   eval:   기록된 날마다 20·60거래일이 지났으면, 다음 날 시가에 사서 그날 종가까지의 실제 수익률을
           같은 날 거래 활발 종목 평균과 비교하고, 추천 종목은 1차·2차·손절 규칙대로 모의매매(score-core.js simulate)한다.
           → feeds/track-summary.json (사이트 추천 화면 '실제 성과')
   MKT=US → 미장: feeds/stock-scores-us.json 을 읽어 feeds/track-us/ · feeds/track-summary-us.json (종목 키 = 로이터 코드, 가격은 달러)
   사용: node scripts/track.mjs record | eval */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const V = require(path.join(ROOT, 'score-core.js'));
const US = process.env.MKT === 'US';
const DIR = path.join(ROOT, US ? 'feeds/track-us' : 'feeds/track');
const MIN_TV = US ? 0.1 : 5, HS = [1, 5, 20, 60], CONC = 8; // 1·5일은 참고용(공식은 60일 보유 기준) — 2026-10-12 사용자 결정
fs.mkdirSync(DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function candles(code, count) {
  if (US) {
    const ymd = (x) => x.toISOString().slice(0, 10).replace(/-/g, ''), end = new Date(), st = new Date(end - Math.ceil(count * 1.5 + 10) * 864e5);
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch(`https://api.stock.naver.com/chart/foreign/item/${code}/day?startDateTime=${ymd(st)}0000&endDateTime=${ymd(end)}2359`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
        const a = await r.json();
        return (Array.isArray(a) ? a : []).map((x) => [x.localDate, +x.openPrice, +x.highPrice, +x.lowPrice, +x.closePrice, +x.accumulatedTradingVolume]).slice(-count);
      } catch { await sleep(1500 * (i + 1)); }
    }
    return [];
  }
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=${count}&requestType=0`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
      const t = await r.text();
      return [...t.matchAll(/data="(\d{8})\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)"/g)].map((m) => [m[1], +m[2], +m[3], +m[4], +m[5], +m[6]]);
    } catch { await sleep(1500 * (i + 1)); }
  }
  return [];
}
async function pool(items, fn) { const out = new Map(); let k = 0;
  await Promise.all(Array.from({ length: CONC }, async () => { while (k < items.length) { const x = items[k++]; out.set(x, await fn(x)); } })); return out; }
// 결과가 나오는 날(어림): 마지막 거래일에서 남은 거래일 수만큼 평일을 더한다 (공휴일 미반영)
function dueDate(from, n) { const t = new Date(+from.slice(0, 4), +from.slice(4, 6) - 1, +from.slice(6, 8)); while (n > 0) { t.setDate(t.getDate() + 1); if (t.getDay() % 6) n--; }
  return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}`; }
const mean = (a) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const loadAll = () => fs.readdirSync(DIR).filter((f) => /^\d{6}\.json$/.test(f)).sort()
  .flatMap((f) => Object.entries(JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).days || {}));

/* 옛 공식(v2: 안정성40·고점근접30·이익30)과 지금 공식(v3: 안정성60·고점근접40)이 그날 고를 TOP 20 (2026-12-29 사용자 결정 '옛 공식과 성적 비교').
   stock-scores 행의 원자료(9 변동성%, 10 고점 대비%, 11 PER)와 그날 기준표(bp)로 두 공식을 똑같이 다시 계산한다. 사이트 추천과 같은 조건: 거래대금 50억↑·하락 추세 제외. */
export function formulaTops(sc, n = 20) {
  const bp = sc.bp; if (!bp || !bp.vol) return null;
  const rows = Object.entries(sc.items).filter(([, it]) => (it[6] ?? 0) >= 50 && !(it[8] || []).includes('하락 추세') && it[9] != null && it[10] != null)
    .map(([c, it]) => { const rs = 1 - V.rankIn(bp.vol, it[9] / 100), rh = V.rankIn(bp.hiGap, it[10] / 100), per = it[11], ep = per != null && per > 0 ? 1 / per : -1, re = ep < 0 ? 0 : V.rankIn(bp.ep, ep);
      return [c, 40 * rs + 30 * rh + 30 * re, 60 * rs + 40 * rh, it[6]]; });
  const top = (k) => rows.slice().sort((p, q) => q[k] - p[k] || q[3] - p[3]).slice(0, n).map((r) => r[0]);
  return { v2: top(1), v3: top(2) };
}

async function record() {
  const sc = JSON.parse(fs.readFileSync(path.join(ROOT, US ? 'feeds/stock-scores-us.json' : 'feeds/stock-scores.json'), 'utf8'));
  // 그날 디스코드로 보낸 TOP 10 (미장은 로이터 코드로 바꿔 둔다)
  let top = null;
  try { const pk = JSON.parse(fs.readFileSync(path.join(ROOT, US ? 'feeds/stock-picks-us.json' : 'feeds/stock-picks.json'), 'utf8'));
    if (pk.date === sc.date) top = pk.top.slice(0, 10).map((x) => (US ? (sc.items[x.c] || [])[14] : x.c)).filter(Boolean); } catch { /* 없으면 생략 */ }
  if (US) sc.items = Object.fromEntries(Object.values(sc.items).map((it) => [it[14], it])); // 미장은 로이터 코드(AAPL.O)로 기록 — 일봉을 다시 받을 때 쓴다
  const d = sc.date, file = path.join(DIR, d.slice(0, 6) + '.json');
  const cur = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { days: {} };
  if (cur.days[d]) {
    if (!cur.days[d].t && top) { cur.days[d].t = top; fs.writeFileSync(file, JSON.stringify(cur)); console.log('이미 기록됨', d, '· TOP 10 만 보탬'); return; }
    console.log('이미 기록됨', d); return;
  }
  const liq = Object.entries(sc.items).filter(([, it]) => (it[6] ?? 0) >= MIN_TV);
  // 국장 추천은 거래대금 50억↑ · 하락 추세 제외만 (2026-10-13 사용자 결정, score_all.mjs PICK_TV). 비교 기준(u)은 그대로 5억↑ 전체.
  const buys = liq.filter(([, it]) => it[1] === '추천' && (US || ((it[6] ?? 0) >= 50 && !(it[8] || []).includes('하락 추세')))), bans = liq.filter(([, it]) => it[1] === '매수 금지');
  const cs = await pool(buys.map(([c]) => c), (c) => candles(c, 250));
  // 매수·손절·목표가 규칙과 예상 경로는 그날 쓰던 feeds/levels-model*.json 그대로 기록 (나중에 모델이 바뀌어도 그날 예상으로 채점)
  let M = null; try { M = JSON.parse(fs.readFileSync(path.join(ROOT, US ? 'feeds/levels-model-us.json' : 'feeds/levels-model.json'), 'utf8')); } catch { /* 없으면 기본 규칙 */ }
  let FGN = null; try { FGN = JSON.parse(fs.readFileSync(path.join(ROOT, 'feeds/fear-study.json'), 'utf8')).now.fg; } catch { /* 없음 */ }
  const RU = V.ruleFor(M, FGN), o = { ...RU.o, ...(US ? { usd: true } : {}) }; // 심리 보정 포함 (2026-10-19)
  // b = [코드, 점수, 1차, 2차, 손절, 2차 매도(목표), 그날 종가, ATR/종가, 변동성 구간, 1차 매도]
  const b = buys.map(([c, it]) => { const L = V.levels(cs.get(c) || [], o); const e = L && M ? V.expect(L, M, US) : null;
    return [c, it[0], L ? L.b1 : null, L ? L.b2 : null, L ? L.st : null, L ? L.tg : null, L ? L.px : null, e ? +e.ap.toFixed(5) : null, e ? e.b : null, L ? L.tg1 : null]; });
  cur.days[d] = { u: liq.map(([c]) => c), b, t: top || undefined, fc: US ? undefined : formulaTops(sc) || undefined, n: bans.map(([c, it]) => [c, it[0]]), formula: (US ? 'US 모멘텀67·흑자33' : 'v3 안정성60·고점근접40 · 50억↑·하락추세 제외') + ' · ' + (M ? M.rule.key : 'ma60|s2|hold') + (RU.adj ? ' · 심리 ' + RU.zone + ' ' + RU.adj : ''),
    mz: M ? { days: M.days, vcut: M.vcut, path: M.model.map((m) => m.path), ex: M.model.map((m) => [m.ret, m.hit, m.stop]) } : undefined };
  fs.writeFileSync(file, JSON.stringify(cur));
  console.log(`기록 ${d}: 거래 활발 ${liq.length} · 추천 ${b.length} · 매수 금지 ${bans.length}`);
}

async function evaluate() {
  const days = loadAll();
  if (!days.length) { console.log('기록 없음'); return; }
  const ref = await candles(US ? 'AAPL.O' : '005930', 200), td = ref.map((x) => x[0]);
  const codes = [...new Set(days.flatMap(([, x]) => x.u))];
  const cs = await pool(codes, (c) => candles(c, 200));
  const cohorts = [];
  for (const [d, x] of days) {
    const k0 = td.indexOf(d), co = { d, nU: x.u.length, nB: x.b.length, nN: x.n.length };
    for (const H of HS) {
      if (k0 < 0 || k0 + H >= td.length) { co['h' + H] = { due: dueDate(k0 < 0 ? d : td[td.length - 1], k0 < 0 ? H : k0 + H - (td.length - 1)), pending: true }; continue; }
      const end = td[k0 + H];
      const ret = (c) => { const a = cs.get(c) || [], i = a.findIndex((v) => v[0] === d), j = a.findIndex((v) => v[0] === end);
        if (i < 0 || j < 0 || i + 1 > j) return null; const o = a[i + 1][1] || a[i + 1][4]; return o ? a[j][4] / o - 1 : null; };
      const all = x.u.map(ret).filter((v) => v != null), m = mean(all);
      const rb = x.b.map((b) => ret(b[0])).filter((v) => v != null), rn = x.n.map((b) => ret(b[0])).filter((v) => v != null);
      const rt = (x.t || []).map(ret).filter((v) => v != null);
      const fcr = (k) => { const a = ((x.fc || {})[k] || []).map(ret).filter((v) => v != null); return a.length && m != null ? mean(a) - m : null; };
      // 적중 = 시장 평균(같은 날 거래 활발 종목)보다 나았던 종목 비율. 매수 금지는 평균보다 못했던 비율
      const hit = (a, up) => (a.length && m != null ? a.filter((v) => (up ? v > m : v < m)).length / a.length : null);
      const sims = H < 20 ? [] : x.b.map(([c, , b1, b2, st, tg]) => { const a = cs.get(c) || [], i = a.findIndex((v) => v[0] === d);
        if (b1 == null || i < 0 || i + H >= a.length) return null; return V.simulate(a, i, { b1, b2, st, tg: tg == null ? null : tg }, H); }).filter(Boolean);
      const inv = sims.filter((s) => s.ret != null);
      co['h' + H] = { end, mkt: m, buy: mean(rb) - m, ban: mean(rn) - m, buyAbs: mean(rb), banAbs: mean(rn),
        top: rt.length ? mean(rt) - m : null, nT: rt.length, fc: x.fc ? { v2: fcr('v2'), v3: fcr('v3') } : undefined, hitB: hit(rb, true), hitT: hit(rt, true), hitN: hit(rn, false),
        lv: { n: sims.length, fill1: mean(sims.map((s) => (s.f1 ? 1 : 0))), stop: mean(sims.map((s) => (s.stopped ? 1 : 0))), hit: mean(inv.map((s) => (s.hit ? 1 : 0))), ret: mean(inv.map((s) => s.ret)), win: mean(inv.map((s) => (s.ret > 0 ? 1 : 0))) } };
    }
    cohorts.push(co);
  }
  const agg = {};
  for (const H of HS) {
    const done = cohorts.map((c) => c['h' + H]).filter((h) => h && !h.pending);
    agg['h' + H] = { n: done.length, buy: mean(done.map((h) => h.buy)), ban: mean(done.map((h) => h.ban)),
      beat: done.length ? done.filter((h) => h.buy > 0).length / done.length : null, banLose: done.length ? done.filter((h) => h.ban < 0).length / done.length : null,
      top: mean(done.map((h) => h.top).filter((v) => v != null)), hitB: mean(done.map((h) => h.hitB).filter((v) => v != null)),
      hitT: mean(done.map((h) => h.hitT).filter((v) => v != null)), hitN: mean(done.map((h) => h.hitN).filter((v) => v != null)),
      lvRet: mean(done.map((h) => h.lv.ret).filter((v) => v != null)), lvStop: mean(done.map((h) => h.lv.stop).filter((v) => v != null)), lvHit: mean(done.map((h) => h.lv.hit).filter((v) => v != null)),
      next: (cohorts.map((c) => c['h' + H]).find((h) => h && h.pending && h.due) || {}).due || null };
    // 옛 공식 vs 지금 공식 — 둘 다 계산된 날만 (fc.win = 지금 공식이 나았던 날 비율)
    const fd = done.filter((h) => h.fc && h.fc.v2 != null && h.fc.v3 != null);
    if (fd.length) agg['h' + H].fc = { n: fd.length, v2: mean(fd.map((h) => h.fc.v2)), v3: mean(fd.map((h) => h.fc.v3)), win: fd.filter((h) => h.fc.v3 > h.fc.v2).length / fd.length };
  }
  // 성적 경고 (2026-12-29 사용자 결정) — 20일 결과가 나온 최근 추천일 15번의 추천 평균이 시장보다 낮고, 그중 10번 이상 시장에 졌으면 경고
  const w20 = cohorts.map((c) => [c.d, c.h20]).filter(([, h]) => h && !h.pending && h.buy != null).slice(-15);
  const warn = w20.length >= 15 ? { n: w20.length, avg: mean(w20.map(([, h]) => h.buy)), lose: w20.filter(([, h]) => h.buy < 0).length, from: w20[0][0], to: w20[w20.length - 1][0] } : null;
  if (warn) warn.on = warn.avg < 0 && warn.lose >= 10;
  // 예상 경로 적중 (2026-10-13 사용자 결정) — 그날 기록한 예상 경로(mz)에 실제 종가가 들어왔는지. 잘 맞으면 25~75% 칸에 절반, 10~90% 칸에 80%.
  //   경과일(1·2·3·5·10·…·60거래일)마다: in50 = 25~75% 안 비율, in80 = 10~90% 안 비율, up = 예상 가운데(50%)보다 위였던 비율, bias = 가운데와의 차이(ATR 배수)
  const pathAcc = {}, pos = {};
  for (const [d, x] of days) {
    if (!x.mz) continue; const k0 = td.indexOf(d); if (k0 < 0) continue;
    for (const bb of x.b) {
      const [c, , , , , , px0, ap, bk] = bb; if (px0 == null || ap == null || bk == null) continue;
      const a = cs.get(c) || [], i = a.findIndex((v) => v[0] === d); if (i < 0) continue;
      const P = x.mz.path[bk];
      x.mz.days.forEach((dd, di) => { if (k0 + dd >= td.length || !a[i + dd]) return; const z = (a[i + dd][4] / px0 - 1) / ap, q = P[di];
        const g = pathAcc[dd] || (pathAcc[dd] = { n: 0, in50: 0, in80: 0, up: 0, bias: 0 });
        g.n++; if (z >= q[1] && z <= q[3]) g.in50++; if (z >= q[0] && z <= q[4]) g.in80++; if (z > q[2]) g.up++; g.bias += z - q[2]; });
      // 종목별 지금 위치 — 가장 최근 추천일 기준 (추천 화면 '예상 경로 대비')
      const e = Math.min(60, a.length - 1 - i); if (e >= 1) { const band = x.mz.days.map((dd, di) => [dd].concat(P[di].map((z) => px0 * (1 + z * ap))));
        pos[c] = { d, e, z: V.bandZone(band, e, a[a.length - 1][4]), b1: bb[2], b2: bb[3], st: bb[4], tg: bb[5], px0 }; }
    }
  }
  const pathOut = Object.entries(pathAcc).map(([dd, g]) => ({ d: +dd, n: g.n, in50: g.in50 / g.n, in80: g.in80 / g.n, up: g.up / g.n, bias: +(g.bias / g.n).toFixed(3) })).sort((p, q) => p.d - q.d);
  const out = { updated: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' '), start: days[0][0], days: days.length, agg, warn, path: pathOut, cohorts: cohorts.slice(-120) };

  // 종목별 — 추천 화면 각 줄의 '추천 이후 성과'와 펼치면 보이는 '추천일별 결과' (2026-10-12 사용자 결정)
  //   s = 이번에 연속으로 추천되기 시작한 기록일, r = 그 다음 날 시가에 사서 최근 종가까지, m = 같은 날 거래 활발 종목 평균(같은 기간)
  //   h = 최근 추천일 6개의 [기록일, 1일·5일·20일 뒤 시장 대비] (아직이면 null)
  const lastTd = td[td.length - 1];
  const between = (c, d, end) => { const a = cs.get(c) || [], i = a.findIndex((v) => v[0] === d), j = a.findIndex((v) => v[0] === end);
    if (i < 0 || j < 0 || i + 1 > j) return null; const o = a[i + 1][1] || a[i + 1][4]; return o ? a[j][4] / o - 1 : null; };
  const mkC = {}, mkt = (d, end, u) => { const k = d + end; if (!(k in mkC)) mkC[k] = mean(u.map((c) => between(c, d, end)).filter((v) => v != null)); return mkC[k]; };
  const coBy = Object.fromEntries(cohorts.map((c) => [c.d, c]));
  const recSets = days.map(([d, x]) => [d, new Set(x.b.map((b) => b[0])), x.u]);
  const items = {};
  for (const c of new Set(days.flatMap(([, x]) => x.b.map((b) => b[0])))) {
    let i = recSets.length - 1; while (i >= 0 && !recSets[i][1].has(c)) i--;
    if (i < 0) continue;
    const now = i === recSets.length - 1; let st = i; while (st > 0 && recSets[st - 1][1].has(c)) st--;
    const [sd, , su] = recSets[st], r = between(c, sd, lastTd), m = r == null ? null : mkt(sd, lastTd, su);
    const h = recSets.filter(([, set]) => set.has(c)).slice(-6).map(([d]) => [d].concat([1, 5, 20].map((H) => {
      const co = coBy[d] && coBy[d]['h' + H]; if (!co || co.pending) return null; const v = between(c, d, co.end); return v == null || co.mkt == null ? null : +((v - co.mkt) * 100).toFixed(2); })));
    items[c] = { s: sd, n: i - st + 1, now, r: r == null ? null : +(r * 100).toFixed(2), m: m == null ? null : +(m * 100).toFixed(2), h, p: pos[c] || undefined };
  }
  // 매수 금지 종목별 지난 기록 (2026-12-29 사용자 결정 '매수 금지 목록 강화') — 오늘 매수 금지 종목만.
  //   k = 최근 60 기록일 중 매수 금지였던 날 수, s = 처음 매수 금지가 된 날(최근 연속 구간), x = 20일 결과가 나온 매수 금지일들의 시장 대비 평균 %p, w = 그중 시장보다 못했던 비율, nx = 표본 수
  const bans = {}, lastDay = days[days.length - 1][1], rec60 = days.slice(-60);
  for (const [c] of lastDay.n || []) {
    const inBan = rec60.map(([d, x]) => [d, (x.n || []).some((b) => b[0] === c)]);
    let st = inBan.length - 1; while (st > 0 && inBan[st - 1][1]) st--;
    const rs = rec60.filter(([d, x]) => (x.n || []).some((b) => b[0] === c)).map(([d]) => { const co = coBy[d] && coBy[d].h20; if (!co || co.pending || co.mkt == null) return null; const v = between(c, d, co.end); return v == null ? null : v - co.mkt; }).filter((v) => v != null);
    bans[c] = { k: inBan.filter((z) => z[1]).length, s: inBan[st][0], x: rs.length ? +(mean(rs) * 100).toFixed(2) : null, w: rs.length ? +(rs.filter((v) => v < 0).length / rs.length).toFixed(2) : null, nx: rs.length };
  }
  fs.writeFileSync(path.join(ROOT, US ? 'feeds/track-codes-us.json' : 'feeds/track-codes.json'), JSON.stringify({ updated: out.updated, last: lastTd, items, bans }));

  // 추천일별 변동 — 사이트 '추천 변동' 화면 (2026-10-15 사용자 요청: 투자 안 해도 추천한 날 종가 대비 지금 얼마나 변했는지)
  //   추천일 종가 → 최근 종가 (위 r 은 다음 날 시가 매수 기준이라 다름). mkt = 같은 날 거래 활발 종목 평균(같은 기간)
  //   i = [코드, 이름, 점수, 추천일 종가, 최근 종가, 변동%, TOP10 여부(, 미장 티커, 거래소)] 점수 높은 순
  const names = {}, tick = {}; // 미장은 사이트에서 종목 열 때 티커·거래소가 필요 → i 뒤에 [티커, 거래소]
  try { if (US) Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'feeds/stock-scores-us.json'), 'utf8')).items).forEach(([tk, it]) => { if (it[14]) { names[it[14]] = it[12] || tk; tick[it[14]] = [tk, it[13] || '']; } });
    else JSON.parse(fs.readFileSync(path.join(ROOT, 'feeds/stock-list.json'), 'utf8')).forEach((x) => { names[x[0]] = x[1]; }); } catch { /* 이름 없으면 코드로 */ }
  const closeTo = (c, d) => { const a = cs.get(c) || [], i = a.findIndex((v) => v[0] === d); if (i < 0 || !a.length) return null; return [a[i][4], a[a.length - 1][4]]; };
  const hist = days.slice(-60).reverse().map(([d, x]) => {
    const top = new Set(x.t || []);
    const rows = x.b.map((b) => { const p = closeTo(b[0], d), p0 = p ? p[0] : b[6], p1 = p ? p[1] : null;
      return [b[0], names[b[0]] || b[0], b[1], p0, p1, p0 && p1 != null ? +((p1 / p0 - 1) * 100).toFixed(2) : null, top.has(b[0]) ? 1 : 0].concat(US ? tick[b[0]] || [b[0].replace(/\..*$/, ''), ''] : []); })
      .sort((p, q) => q[2] - p[2] || (q[6] - p[6]));
    const um = mean(x.u.map((c) => { const p = closeTo(c, d); return p && p[0] ? p[1] / p[0] - 1 : null; }).filter((v) => v != null));
    const k0 = td.indexOf(d);
    return { d, e: k0 < 0 ? null : td.length - 1 - k0, mkt: um == null ? null : +(um * 100).toFixed(2), i: rows };
  });
  fs.writeFileSync(path.join(ROOT, US ? 'feeds/track-days-us.json' : 'feeds/track-days.json'), JSON.stringify({ updated: out.updated, last: lastTd, days: hist }));
  fs.writeFileSync(path.join(ROOT, US ? 'feeds/track-summary-us.json' : 'feeds/track-summary.json'), JSON.stringify(out));
  console.log(`기록 ${days.length}일 (${out.start}~) · ` + HS.map((H) => `${H}일 결과 ${agg['h' + H].n}건`).join(' · '));
}

/* 지난 기록일에 fc(두 공식 TOP 20)를 채운다 — git 기록의 그날 stock-scores.json 으로 (기록의 다른 칸은 건드리지 않음) */
async function backfillFc() {
  const { execSync } = await import('node:child_process');
  const log = execSync('git log --format=%H -- feeds/stock-scores.json', { cwd: ROOT, maxBuffer: 1 << 26 }).toString().trim().split('\n');
  const want = new Set(loadAll().filter(([, x]) => !x.fc).map(([d]) => d)), got = {};
  for (const h of log) { if (!want.size) break; let sc; try { sc = JSON.parse(execSync('git show ' + h + ':feeds/stock-scores.json', { cwd: ROOT, maxBuffer: 1 << 28 }).toString()); } catch { continue; }
    if (want.has(sc.date)) { const f = formulaTops(sc); if (f) { got[sc.date] = f; want.delete(sc.date); } } }
  for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))) { const p = path.join(DIR, f), j = JSON.parse(fs.readFileSync(p, 'utf8')); let k = 0;
    for (const d of Object.keys(j.days)) if (!j.days[d].fc && got[d]) { j.days[d].fc = got[d]; k++; }
    if (k) { fs.writeFileSync(p, JSON.stringify(j)); console.log(f, k + '일 채움'); } }
  console.log('못 찾은 날', [...want].join(' ') || '없음');
}

const mode = process.argv[2];
if (mode === 'backfill-fc') await backfillFc(); else if (mode === 'record') await record(); else if (mode === 'eval') await evaluate(); else if (mode) { console.error('사용: node scripts/track.mjs record | eval'); process.exit(1); }
