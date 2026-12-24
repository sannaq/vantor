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
