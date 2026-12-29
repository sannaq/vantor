#!/usr/bin/env node
/* 내 종목 위험 알림 (2026-12-29 사용자 결정: 추천 알림 채널에 같이 · 종목은 기기 동기화 자료에서 읽기)
   평일 장마감 채점(score_all.mjs) 뒤 한 번. 관심(aurWatch)·보유(aurHoldings)·매매일지 진행 중(aurJournal, 정리가 없는 기록) 국내 종목 중
     ① 오늘 매수 금지인 종목 (어제는 아니었으면 '새로')
     ② 손절가 근처(3% 이내)이거나 이미 아래인 종목 — 손절가는 매매일지에 적은 값, 없으면 보유 종목만 사이트 규칙(score-core levels)의 손절가
     ③ 매매일지 목표가에 닿았거나 3% 이내인 종목 (2026-12-29 추가)
   이 있으면 DISCORD_RECO_WEBHOOK 으로 한 번 보낸다. 해당 종목이 없으면 보내지 않는다.
   ⚠ 저장소·실행 기록은 공개라 종목 이름·코드를 로그에 찍지 않는다(개수만).
   환경변수: VANTOR_SYNC_CODE(필수), DISCORD_RECO_WEBHOOK(없으면 전송 안 함), PREV_SCORES(어제 stock-scores 경로, 선택),
            MYRISK_DATA_FILE(시험용: 동기화 대신 이 JSON {aurWatch,aurHoldings,aurJournal} 을 읽음), DRY=1(보낼 글을 화면에만) */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const V = require(path.join(ROOT, 'score-core.js'));
const S = require(path.join(ROOT, 'sync-core.js'));
const SYNC = 'https://aureum-kis.wlsghman1.workers.dev/sync';
const NEAR = 0.03;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };

async function req(key) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(SYNC + '?key=' + encodeURIComponent(key), { cache: 'no-store', signal: AbortSignal.timeout(20000) }); const j = await r.json();
      if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || '동기화 서버 응답 오류 ' + r.status); return j; }
    catch (e) { if (i === 2) throw e; await sleep(2000 * (i + 1)); }
  }
}
// 사이트 app.js _syncReadAll 과 같은 순서: 본문 → 조각 목록 확인(해시) → 합치기
async function readSync(code) {
  const j = await req(code); if (!j.found) throw new Error('동기화 자료 없음 — 동기화 코드를 확인하세요');
  const d = j.data && j.data.data; if (!d) throw new Error('동기화 자료 형식 오류');
  const groups = [];
  if (d._chunks) for (const ref of d._chunks) {
    if (!ref || !new RegExp('^' + code + '-P[0-9a-f]{32}$').test(ref.key) || !/^[0-9a-f]{64}$/.test(ref.hash)) throw new Error('설정 조각 주소 오류');
    const p = await req(ref.key); if (!p.found || !p.data || (await S.hash(p.data)) !== ref.hash) throw new Error('설정 조각 누락 또는 손상');
    groups.push(p.data.parts);
  } else if (d._x) for (let i = 0; i < d._x; i++) { const o = await req(code + '-X' + i); if (!o.found || !o.data) throw new Error('기존 설정 조각 누락'); groups.push(o.data.parts); }
  return S.assemble(d, groups);
}
async function candles(code, count) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(`https://fchart.stock.naver.com/sise.nhn?symbol=${code}&timeframe=day&count=${count}&requestType=0`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
      const t = await r.text(); return [...t.matchAll(/data="(\d{8})\|(\d+)\|(\d+)\|(\d+)\|(\d+)\|(\d+)"/g)].map((m) => [m[1], +m[2], +m[3], +m[4], +m[5], +m[6]]); }
    catch { await sleep(1500 * (i + 1)); }
  }
  return [];
}
const won = (v) => Math.round(v).toLocaleString('ko-KR') + '원';
const kr = (c) => /^\d{6}$/.test(String(c || ''));

async function main() {
  const code = (process.env.VANTOR_SYNC_CODE || '').trim();
  let raw;
  if (process.env.MYRISK_DATA_FILE) raw = J(process.env.MYRISK_DATA_FILE, {});
  else if (!code) { console.log('VANTOR_SYNC_CODE 비어 있음 → 건너뜀'); return; }
  else raw = await readSync(code);
  const P = (k, d) => { try { const v = raw[k]; return v == null ? d : (typeof v === 'string' ? JSON.parse(v) : v); } catch { return d; } };
  const watch = (P('aurWatch', []) || []).filter(kr), hold = P('aurHoldings', {}) || {}, journal = (P('aurJournal', []) || []).filter((e) => e && kr(e.c) && !e.us && !(e.exitPx > 0));
  const tags = {}; const tag = (c, t) => { (tags[c] = tags[c] || new Set()).add(t); };
  watch.forEach((c) => tag(c, '관심')); Object.keys(hold).filter((c) => kr(c) && hold[c] && hold[c].avg > 0).forEach((c) => tag(c, '보유')); journal.forEach((e) => tag(e.c, '일지'));
  const codes = Object.keys(tags);
  console.log(`대상 국내 종목 ${codes.length}개 (관심 ${watch.length} · 보유 ${Object.keys(hold).filter(kr).length} · 일지 진행 ${journal.length})`);
  if (!codes.length) return;

  const sc = J(path.join(ROOT, 'feeds/stock-scores.json'), { items: {} }), prev = process.env.PREV_SCORES ? J(process.env.PREV_SCORES, null) : null;
  const names = Object.fromEntries((J(path.join(ROOT, 'feeds/stock-list.json'), []) || []).map((x) => [x[0], x[1]]));
  let M = null, FGN = null; try { M = J(path.join(ROOT, 'feeds/levels-model.json'), null); FGN = J(path.join(ROOT, 'feeds/fear-study.json'), {}).now.fg; } catch { /* 기본 규칙 */ }
  const o = V.ruleFor(M, FGN).o;
  const nm = (c) => (names[c] || c) + '(' + c + ')', tg = (c) => '[' + [...tags[c]].join('·') + ']';

  const banNew = [], banOld = [], stops = [], targets = [];
  for (const c of codes) {
    const it = sc.items[c]; if (!it) continue;
    if (it[1] === '매수 금지') { const was = prev && prev.items && prev.items[c] ? prev.items[c][1] === '매수 금지' : null;
      const why = [...(it[5] || []), ...(it[8] || []).filter((t) => t === '하락 추세' || t.indexOf('적자') === 0)].slice(0, 3).join(' · ');
      (was === false ? banNew : banOld).push(`• ${nm(c)} ${it[0]}점${why ? ' — ' + why : ''} ${tg(c)}`); }
    const je = journal.filter((e) => e.c === c && e.stop > 0).sort((a, b) => b.stop - a.stop)[0];
    const jt = journal.filter((e) => e.c === c && e.target > 0).sort((a, b) => a.target - b.target)[0];
    if (!je && !jt && !tags[c].has('보유')) continue;
    const cs = await candles(c, 250); if (!cs.length) continue;
    const px = cs[cs.length - 1][4];
    // 목표가 (2026-12-29 사용자 결정 ④) — 매매일지에 적은 목표가에 닿았거나 3% 이내
    if (jt) { const tgap = px / jt.target - 1; if (tgap >= -NEAR) targets.push([-tgap, `• ${nm(c)} ${won(px)} · 목표 ${won(jt.target)} ${tgap >= 0 ? '**도달 (' + (tgap * 100).toFixed(1) + '% 위)**' : '까지 ' + (-tgap * 100).toFixed(1) + '% 남음'}${jt.px > 0 ? ' · 매수가 대비 ' + ((px / jt.px - 1) * 100 >= 0 ? '+' : '') + ((px / jt.px - 1) * 100).toFixed(1) + '%' : ''} ${tg(c)}`]); }
    if (!je && !tags[c].has('보유')) continue;
    let st = je ? +je.stop : null, src = '일지';
    if (st == null) { const L = V.levels(cs, o); st = L && L.st; src = '사이트 규칙'; }
    if (!(st > 0)) continue;
    const gap = px / st - 1;
    if (gap <= NEAR) stops.push([gap, `• ${nm(c)} ${won(px)} · 손절 ${won(st)}(${src}) ${gap <= 0 ? '**아래로 ' + (gap * 100).toFixed(1) + '% 내려감**' : '까지 ' + (gap * 100).toFixed(1) + '% 남음'} ${tg(c)}`]);
  }
  stops.sort((a, b) => a[0] - b[0]); targets.sort((a, b) => a[0] - b[0]);
  console.log(`매수 금지 새로 ${banNew.length} · 계속 ${banOld.length} · 손절 근처 ${stops.length} · 목표 근처 ${targets.length}`);
  if (!banNew.length && !banOld.length && !stops.length && !targets.length) { console.log('알릴 종목 없음 → 전송 안 함'); return; }
  const d = String(sc.date || ''), dd = d ? +d.slice(4, 6) + '/' + +d.slice(6, 8) : '';
  const lines = [`🛡️ **내 종목 위험 알림** · ${dd} 장마감`];
  if (stops.length) lines.push('', '⚠️ **손절가 근처** (3% 이내·아래)', ...stops.map((s) => s[1]));
  if (targets.length) lines.push('', '💰 **목표가 근처** (3% 이내·도달)', ...targets.map((t) => t[1]));
  if (banNew.length) lines.push('', '🚫 **오늘 새로 매수 금지**', ...banNew);
  if (banOld.length) lines.push('', '🚫 **계속 매수 금지**', ...banOld);
  lines.push('', '-# 관심·보유·매매일지(진행 중) 국내 종목 기준 · 손절가는 일지에 적은 값, 없으면 사이트 규칙 · 목표가는 일지에 적은 값 · 교육용 참고');
  let text = lines.join('\n'); if (text.length > 1950) text = text.slice(0, 1930) + '\n… (더 있음)';
  const hook = (process.env.DISCORD_RECO_WEBHOOK || '').trim();
  if (process.env.DRY === '1' || !hook) { console.log(process.env.DRY === '1' ? text : 'DISCORD_RECO_WEBHOOK 비어 있음 → 전송 안 함'); return; }
  const r = await fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }) });
  if (!r.ok) throw new Error('디스코드 전송 실패 ' + r.status);
  console.log('디스코드 전송 완료');
}
main().catch((e) => { console.error('내 종목 위험 알림 실패:', e.message); process.exit(1); });
