import test from 'node:test';
import assert from 'node:assert/strict';
import { rsi, cross, spark, parseMcap, scrFeatures } from '../scripts/scr_features.mjs';

test('rsi: 계속 오르면 100, 계속 내리면 0 근처', () => {
  const up = Array.from({ length: 40 }, (_, i) => 100 + i);
  assert.equal(rsi(up), 100);
  const dn = Array.from({ length: 40 }, (_, i) => 200 - i);
  assert.ok(rsi(dn) < 1);
  assert.equal(rsi([1, 2, 3]), null);
});

test('cross: 하락 뒤 급반등이면 골든크로스(양수), 반대면 데드크로스(음수)', () => {
  const g = [...Array.from({ length: 80 }, (_, i) => 200 - i), ...Array.from({ length: 30 }, (_, i) => 121 + i * 6)];
  let k = null; for (let e = 81; e <= g.length; e++) { const v = cross(g.slice(0, e)); if (v > 0) { k = v; break; } }
  assert.ok(k > 0);
  const d = g.map((v) => 400 - v);
  let j = null; for (let e = 81; e <= d.length; e++) { const v = cross(d.slice(0, e)); if (v < 0) { j = v; break; } }
  assert.ok(j < 0);
});

test('spark: 60글자, 최저 A · 최고 _', () => {
  const c = Array.from({ length: 100 }, (_, i) => i);
  const s = spark(c);
  assert.equal(s.length, 60); assert.equal(s[0], 'A'); assert.equal(s.at(-1), '_');
});

test('parseMcap: 국내 억원, 미국 백만 달러', () => {
  assert.equal(parseMcap('1,291억'), 1291);
  assert.equal(parseMcap('1조 2,345억'), 12345);
  assert.equal(parseMcap('53.9억 USD', true), 5390);
  assert.equal(parseMcap(null), null);
});

test('scrFeatures: 거래 없는 날 제외, 20일 미만이면 null', () => {
  const cs = Array.from({ length: 130 }, (_, i) => ['d' + i, 0, 0, 0, 100 + i, i === 129 ? 3000 : 1000]);
  const f = scrFeatures(cs, { marketValue: '1,000억', foreignRate: '12.5%' });
  assert.equal(f.vr, 3); assert.equal(f.al, 1); assert.ok(f.d20 > 0); assert.equal(f.mc, 1000); assert.equal(f.fr, 12.5);
  assert.equal(scrFeatures(cs.slice(0, 15)), null);
});

import { patterns } from '../scripts/scr_features.mjs';
const mk = (closes, last = {}) => closes.map((c, i) => [String(i), c, c * 1.005, c * 0.995, c, 1000]).map((r, i, a) => (i === a.length - 1 ? Object.assign([...r], last) : r));

test('patterns: 박스권 돌파 = 좁게 횡보하다 거래량 실려 위로', () => {
  const base = Array.from({ length: 80 }, (_, i) => 100 + (i % 4)); // 100~103 반복
  const rows = mk([...base, 110], { 1: 104, 2: 111, 4: 110, 5: 2500 });
  assert.ok(patterns(rows, -0.2) & 1);
  const quiet = mk([...base, 110], { 1: 104, 2: 111, 4: 110, 5: 1000 }); // 거래량 없으면 아님
  assert.equal(patterns(quiet, -0.2) & 1, 0);
});

test('patterns: 갭 상승 유지·장대 양봉', () => {
  const base = Array.from({ length: 80 }, () => 100);
  const gap = mk([...base, 108], { 1: 102.6, 2: 109, 4: 108, 5: 2500 });
  const p = patterns(gap, -0.3);
  assert.ok(p & 8); assert.ok(p & 16);
});

test('patterns: 신고가 첫 진입은 직전 20일이 고점에서 떨어져 있어야', () => {
  const base = Array.from({ length: 80 }, () => 90);
  assert.ok(patterns(mk([...base, 100]), 0) & 4);
  const already = Array.from({ length: 81 }, () => 100);
  assert.equal(patterns(mk(already), 0) & 4, 0);
});

import { consCols } from '../scripts/scr_features.mjs';
test('consCols: 목표가 여력과 의견', () => {
  assert.deepEqual(consCols({ t: 460000, r: 4 }, 400000), [460000, 15, 4]);
  assert.deepEqual(consCols(null, 100), [null, null, null]);
  assert.deepEqual(consCols({ t: null, r: 3.5 }, 100), [null, null, 3.5]);
});

import { btSamples } from '../scripts/scr_features.mjs';
test('btSamples: 5일 간격 표본과 앞날 수익률', () => {
  const cs = Array.from({ length: 160 }, (_, i) => ['d' + String(i).padStart(3, '0'), 0, 0, 0, 10000 + i * 10, 100000]);
  const s = btSamples(cs, false);
  assert.ok(s.length > 10);
  const r = s[0]; // 가장 최근 표본 = 끝에서 21번째
  assert.equal(r[0], 'd139');
  assert.ok(r[17] > 0 && r[18] > r[17]); // 계속 오르는 자료라 5일 뒤 < 20일 뒤 수익
  assert.equal(btSamples(cs.map((x) => [...x.slice(0, 5), 1]), false).length, 0); // 거래대금 하한 미달이면 없음
});

import { rsRaw, rankPct, breadth, rotation } from '../scripts/market_breadth.mjs';
test('상대강도: 순위 1~99', () => {
  assert.equal(rsRaw([1, 2, 3]), null);
  const r = rankPct({ a: -0.2, b: 0, c: 0.5, d: null });
  assert.equal(r.a, 1); assert.equal(r.c, 99); assert.equal(r.d, undefined);
});
test('시장 폭·업종 순환', () => {
  const mk = (f) => Array.from({ length: 160 }, (_, i) => ['d' + String(i).padStart(3, '0'), 0, 0, 0, f(i), 1]);
  const st = Array.from({ length: 30 }, (_, k) => ({ c: 'S' + k, cs: mk((i) => 100 + i * (k % 2 ? 1 : -0.2)), ind: k % 2 ? '상승업종' : '하락업종', tv: k }));
  const b = breadth(st); const last = b.at(-1);
  assert.equal(last[5], 30); assert.equal(last[1], 50); assert.equal(last[3], 15); assert.equal(last[4], 15);
  const r = rotation(st); const up = r.inds.find((x) => x.n === '상승업종');
  assert.ok(up.pts[3][0] > 0 && up.pts[3][1] > 0); assert.equal(up.top.length, 8);
});
import { highsLows } from '../scripts/market_breadth.mjs';
test('업종 소속·신고가 목록', () => {
  const mk = (f) => Array.from({ length: 160 }, (_, i) => ['d' + i, 0, 0, 0, f(i), 1]);
  const st = [{ c: 'U', cs: mk((i) => 100 + i), ind: 'A', tv: 1 }, { c: 'D', cs: mk((i) => 300 - i), ind: 'A', tv: 2 }, { c: 'F', cs: mk(() => 100), ind: 'A', tv: 3 }];
  const r = rotation(st); assert.equal(r.mem.U, 0); assert.equal(r.inds[0].all, undefined);
  const hl = highsLows(st); assert.deepEqual(hl.h, ['U']); assert.deepEqual(hl.l, ['D']);
});
