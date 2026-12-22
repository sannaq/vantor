import test from 'node:test';
import assert from 'node:assert/strict';
import { newAccount, advanceDay } from '../scripts/paper-engine.mjs';
import { reviewCandidate } from '../scripts/gemini-review.mjs';
const position = () => ({ symbol: 'TEST', name: 'Fixture', quantity: 10, entry: 100,
  stop: 90, target: 120, target1: 110, costBasis: 100, lastPrice: 100,
  heldDays: 1, entryDate: '20261028' });
test('gap through stop includes the full loss, including when account paused', () => {
  const a = newAccount('KR'); a.positions = [position()]; a.cash -= 1000; a.paused = true;
  const b = advanceDay(a, '20261030', { TEST: ['20261030', 70, 125, 60, 100, 1000] });
  assert.equal(b.positions.length, 0); assert.equal(b.trades[0].price, 70);
  assert.equal(b.trades[0].reason, 'stop'); assert(b.trades[0].pnl < -300);
  assert.equal(a.positions.length, 1);
});
test('missing bars preserve state; duplicate day cannot repeat trades', () => {
  const a = newAccount('KR'); a.positions = [position()];
  assert.throws(() => advanceDay(a, '20261030', {}), /price_data_missing/);
  const bars = { TEST: ['20261030', 100, 130, 95, 120, 1000] };
  const b = advanceDay(a, '20261030', bars);
  assert.equal(b.trades.length, 1);
  assert.deepEqual(advanceDay(b, '20261030', bars), b);
});
test('60-session exit and first target with remaining shares', () => {
  const a = newAccount('US'); a.positions = [{ ...position(), heldDays: 59 }];
  const b = advanceDay(a, '20261030', { TEST: ['20261030', 100, 105, 95, 101, 1000] });
  assert.equal(b.trades[0].reason, 'max_holding');
  a.positions[0].heldDays = 1;
  const c = advanceDay(a, '20261030', { TEST: ['20261030', 100, 115, 95, 111, 1000] });
  assert.equal(c.positions[0].quantity, 5); assert.equal(c.trades[0].reason, 'first_target');
  a.positions[0].heldDays = 59;
  const d = advanceDay(a, '20261030', { TEST: ['20261030', 100, 115, 95, 111, 1000] });
  assert.equal(d.positions.length, 0); assert.equal(d.trades.at(-1).reason, 'max_holding');
});
test('new limit entry cannot count earlier same-day high as a profit', () => {
  const a = newAccount('US'); a.lastDate = '20261029';
  a.pending = [{ ...position(), signalDate: '20261029',
    reviewCreatedAt: '2026-10-30T12:00:00Z', reviewExpiresAt: '2026-11-01T12:00:00Z' }];
  const b = advanceDay(a, '20261030', { TEST: ['20261030', 105, 150, 95, 100, 1000] });
  assert.equal(b.trades.length, 1); assert.equal(b.trades[0].side, 'buy');
  // NY is on DST: a review after 13:30 UTC is too late for this session.
  a.pending[0].reviewCreatedAt = '2026-10-30T14:00:00Z';
  assert.equal(advanceDay(a, '20261030', { TEST: ['20261030', 105, 150, 95, 100, 1000] }).trades.length, 0);
});
const params = () => ({ market: 'KR', candidate: { c: 'TEST', n: 'Fixture', date: '20261030',
  total: 80, per: 10, tv20: 100, accountSecret: 'NEVER_SEND' }, apiKey: 'fake-test-key',
  freeTierConfirmed: true, now: () => Date.parse('2026-10-30T09:00:00Z'),
  documents: [{ id: 'source1', type: 'news', title: 'Fixture', text: 'Synthetic public evidence.',
    url: 'https://example.com/fixture', verified: true,
    publishedAt: '2026-10-30T07:00:00Z', fetchedAt: '2026-10-30T08:00:00Z' }] });
test('key or free-project confirmation missing means zero network calls', async () => {
  const p = params(); p.fetcher = () => { throw Error('must not call'); };
  p.apiKey = ''; assert.equal((await reviewCandidate(p)).status, 'waiting_key');
  p.apiKey = 'test'; p.freeTierConfirmed = false;
  assert.equal((await reviewCandidate(p)).status, 'waiting_free_tier_confirmation');
});
test('quota or errors never retry or fall back to a paid model', async () => {
  let calls = 0; const p = params();
  p.fetcher = async () => { calls++; return { ok: false, status: 429 }; };
  assert.equal((await reviewCandidate(p)).status, 'quota_wait'); assert.equal(calls, 1);
});
test('model output must cite supplied evidence, private fields never sent', async () => {
  const p = params(); let sourceIds = ['source1'];
  p.fetcher = async (url, opts) => {
    assert(!url.includes(p.apiKey)); assert(!opts.body.includes('NEVER_SEND'));
    const body = JSON.parse(opts.body); assert.equal(body.tools, undefined);
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify({ decision: 'pass', reason: '테스트 근거', company: '시험 회사', sourceIds }) }] } }] }) };
  };
  assert.equal((await reviewCandidate(p)).status, 'review_pass');
  sourceIds = ['fabricated']; assert.equal((await reviewCandidate(p)).status, 'review_invalid');
});

test('cancelled orders retain exact reasons and review identity without changing cash', () => {
  const date='20261030', bar=['20261030',100,105,95,100,1000];
  const order={...position(),signalDate:'20261029',reviewId:'review-1',reviewCreatedAt:'2026-10-29T12:00:00Z',reviewExpiresAt:'2026-11-01T12:00:00Z'};
  for(const [patch,paused,reason] of [
    [{reviewExpiresAt:'bad'},false,'review_time_invalid'],
    [{},true,'drawdown_pause'],
    [{reviewExpiresAt:'2026-10-30T10:00:00Z'},false,'review_expired'],
    [{stop:100},false,'open_below_stop'],
    [{entry:94},false,'limit_not_reached'],
    [{quantity:0},false,'entry_capacity_insufficient']
  ]){
    const a=newAccount('US');a.pending=[{...order,...patch}];a.paused=paused;
    const b=advanceDay(a,date,{TEST:bar});
    assert.equal(b.cash,a.cash);assert.equal(b.trades.length,0);assert.equal(b.pending.length,0);
    assert.equal(b.orderEvents.length,1);assert.equal(b.orderEvents[0].reason,reason);assert.equal(b.orderEvents[0].reviewId,'review-1');
    assert.deepEqual(advanceDay(b,date,{TEST:bar}),b);assert.equal(a.orderEvents,undefined);
  }
});
test('fill and exit retain review identity; later-session orders are not cancelled',()=>{
 const a=newAccount('US');a.pending=[{...position(),signalDate:'20261029',reviewId:'review-1',reviewCreatedAt:'2026-10-30T12:00:00Z',reviewExpiresAt:'2026-11-01T12:00:00Z'}];
 const b=advanceDay(a,'20261030',{TEST:['20261030',100,105,85,95,1000]});
 assert.equal(b.trades.length,2);assert(b.trades.every(t=>t.reviewId==='review-1'));assert.equal(b.positions.length,0);
 a.pending[0].reviewCreatedAt='2026-10-30T14:00:00Z';
 const c=advanceDay(a,'20261030',{TEST:['20261030',100,105,95,100,1000]});
 assert.equal(c.pending.length,1);assert.equal(c.orderEvents,undefined);
});
test('pending order without a session bar is cancelled; held position without one still aborts', () => {
  const a = newAccount('US'); a.lastDate = '20261127';
  a.pending = [{ symbol: 'DV', name: 'DV', quantity: 10, entry: 13.55, stop: 13.47, reserved: 136, signalDate: '20261127',
    reviewCreatedAt: '2026-11-28T02:00:00Z', reviewExpiresAt: '2026-12-05T02:00:00Z' }];
  const b = advanceDay(a, '20261201', {});
  assert.equal(b.pending.length, 0); assert.equal(b.lastDate, '20261201');
  assert.equal(b.orderEvents[0].reason, 'no_session_bar'); assert.equal(b.cash, a.cash);
  const c = structuredClone(a); c.pending[0].reviewCreatedAt = '2026-12-01T16:00:00Z';
  assert.equal(advanceDay(c, '20261201', {}).pending.length, 1);
  const d = newAccount('US'); d.positions = [{ ...position(), symbol: 'DV' }];
  assert.throws(() => advanceDay(d, '20261201', {}), /price_data_missing/);
});
test('halted holding is valued at last price, then settled after the limit', async () => {
  const { HALT_SETTLE_DAYS } = await import('../scripts/paper-engine.mjs');
  const a = newAccount('US'); a.positions = [position(), { ...position(), symbol: 'OK' }]; a.cash -= 2000;
  const ok = d => ({ OK: [d, 100, 101, 99, 100, 1000] }), halted = new Set(['TEST']);
  let b = advanceDay(a, '20261201', ok('20261201'), { halted });
  assert.equal(b.positions.length, 2); assert.equal(b.positions.find(p => p.symbol === 'TEST').haltDays, 1);
  assert.equal(b.equity, b.cash + 2000);
  for (let i = 2; i <= HALT_SETTLE_DAYS; i++) b = advanceDay(b, '2026120' + i, ok('2026120' + i), { halted });
  assert.deepEqual(b.positions.map(p => p.symbol), ['OK']);
  assert.equal(b.trades.at(-1).reason, 'halted_settle'); assert.equal(b.trades.at(-1).price, 100);
});
