import { advanceDay, validBar } from './paper-engine.mjs';

// Conservative end-of-day buffer, including shortened sessions. Only observed
// exchange bars are used, so holidays are not manufactured as trading days.
export function completedBars(rows, market, now = Date.now()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: market === 'KR' ? 'Asia/Seoul' : 'America/New_York',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
  }).formatToParts(now).map(x => [x.type,x.value]));
  const today = parts.year + parts.month + parts.day;
  const settled = +parts.hour >= (market === 'KR' ? 17 : 18);
  return rows.filter(b => b[0] < today || (b[0] === today && settled)).sort((a,b)=>a[0].localeCompare(b[0]));
}
// Stock splits: price sources rewrite past bars to split-adjusted values. If the
// close we recorded on lastDate differs from the source's (adjusted) close for the
// same date by a clean split ratio, rescale the holding before the next session.
// Same-date comparison, so market moves cannot look like a split.
// (2026-12-30: SNDK 8:1 split sold 2 pre-split shares at a post-split price → fake −$1,258.)
const SPLIT_RATIOS = [1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100];
export function splitRatio(recorded, adjusted) {
  if (!(recorded > 0 && adjusted > 0)) return null;
  const r = recorded / adjusted, big = r >= 1 ? r : 1 / r;
  const hit = SPLIT_RATIOS.find(c => Math.abs(big / c - 1) < 0.02);
  return hit ? (r >= 1 ? hit : 1 / hit) : null;
}
export function applySplits(account, histories) {
  if (!account.lastDate) return account;
  let a = account;
  for (const p of account.positions) {
    const row = (histories.get(p.symbol) || []).find(r => r[0] === account.lastDate);
    const ratio = row && validBar(row) ? splitRatio(p.lastPrice, row[4]) : null;
    if (!ratio) continue;
    if (a === account) a = structuredClone(account);
    const q = a.positions.find(x => x.symbol === p.symbol);
    const before = q.quantity, exact = before * ratio, after = Math.floor(exact + 1e-9);
    q.quantity = after;
    for (const k of ['entry', 'stop', 'target', 'target1', 'costBasis', 'lastPrice'])
      if (Number.isFinite(q[k])) q[k] = q[k] / ratio;
    const cashInLieu = (exact - after) * q.lastPrice; // fractional share paid out (reverse/odd splits)
    if (cashInLieu > 0) a.cash += cashInLieu;
    (a.corporateActions ||= []).push({ type: 'split', date: account.lastDate, symbol: q.symbol, name: q.name,
      ratio, quantityBefore: before, quantityAfter: after, ...(cashInLieu > 0 ? { cashInLieu } : {}) });
  }
  return a;
}
export async function advancePortfolio(account, market, load, now = Date.now(), {recordEmpty = false} = {}) {
  const reference = completedBars(await load(market, market === 'KR' ? '005930' : 'AAPL.O'), market, now);
  if (!reference.length || !validBar(reference.at(-1))) throw Error('price_data_missing');
  const latestDate = reference.at(-1)[0];
  if (!recordEmpty && !account.positions.length && !account.pending.length) return { account, latestDate };
  const needed = [...new Map([...account.positions,...account.pending].map(p=>[p.symbol,p])).values()];
  const histories = new Map();
  for (const p of needed) histories.set(p.symbol, await load(market, market === 'US' ? p.rc : p.symbol));
  // Halted: has history, but no valid bar for the latest two reference sessions.
  // A one-session gap still aborts, since that is usually lagging data, not a halt.
  const prior = reference.length > 1 ? reference.at(-2)[0] : latestDate;
  const halted = new Set(account.positions.filter(p => {
    const last = (histories.get(p.symbol) || []).filter(validBar).map(r => r[0]).sort().at(-1);
    // Already-halted holdings stay halted even when the source drops the ticker entirely (delisted).
    return last ? last < prior : (p.haltDays || 0) > 0;
  }).map(p => p.symbol));
  let next = applySplits(account, histories);
  for (const b of reference.filter(b=>b[0] > (account.lastDate || latestDate))) {
    const bars = Object.fromEntries([...histories].map(([symbol,rows])=>[symbol,rows.find(r=>r[0]===b[0])]));
    next = advanceDay(next,b[0],bars,{halted});
  }
  return { account: next, latestDate }; // atomic catch-up: no partial assignment on failure
}
export function evidenceCoverage(reviews, sourceDate) {
  const latest = new Map();
  for(const r of reviews) if(r.sourceDate === sourceDate) latest.set(r.symbol,r);
  const rows=[...latest.values()];
  return { checked: rows.length,
    // Legacy news_missing was emitted only after successful filing collection.
    verified: rows.filter(r=>r.evidenceReason==='news_missing'||r.sources?.some(s=>s.type==='filing')).length,
    officialIr: rows.filter(r=>r.sources?.some(s=>s.provider==='official_ir')).length,
    held: rows.filter(r=>r.status==='waiting_evidence').length };
}
