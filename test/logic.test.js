import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const MIN = 60000, T0 = new Date(2026, 11, 30, 14, 0).getTime();
const run = (s, str, start = T0, gap = MIN) => [...str].reduce((q, c, i) => L.addTap(q, { k: 'knock', t: 'test', d: 'deal' }[c], start + i * gap), s);

test('commission goal decides the deals, and every step rounds up', () => {
  const s = L.newState(), p = L.plan(s);
  assert.equal(s.dealPay, 225);
  assert.equal(p.trip.deal, 27); // 6000 / 225 = 26.67
  assert.equal(p.daily.deal, 5); // 27 / 6 = 4.5
  assert.equal(p.knocksPerDeal, 15); // 100 / 7 = 14.29
  assert.deepEqual(p.daily, { knock: 75, test: 0, deal: 5 });
  assert.equal(p.money, 1000);
});

test('exact divisions are not bumped up', () => {
  const s = { ...L.newState(), dealPay: 200 };
  assert.equal(L.plan(s).trip.deal, 30);
  assert.equal(L.plan(s).daily.deal, 5);
  assert.equal(L.up(100 / (100 / 14)), 14);
});

test('a different rate per deal changes the deals, not the commission goal', () => {
  const p = L.plan({ ...L.newState(), dealPay: 300 });
  assert.equal(p.trip.deal, 20);
  assert.equal(p.money, 1000);
});

test('no plan number is ever a decimal', () => {
  for (let commission = 500; commission <= 20000; commission += 500) for (const days of [1, 3, 6, 7, 11]) for (const rate of [1, 3, 7, 9, 13]) {
    const s = L.newState(); s.goals = { ...s.goals, commission, days, rate, tests: 55 };
    const p = L.plan(s);
    for (const n of [p.money, p.knocksPerDeal, ...Object.values(p.daily), ...Object.values(p.trip)]) assert.ok(Number.isInteger(n));
    assert.ok(p.trip.deal * s.dealPay >= commission);
    assert.ok(p.daily.deal * days >= p.trip.deal);
  }
});

test('real close rate waits for 100 knocks and a deal', () => {
  let s = L.newState();
  s.goals = { ...s.goals, useReal: true };
  assert.equal(L.plan(run(s, 'kkd')).rate, 7);
  s = run(s, 'k'.repeat(100) + 'd'.repeat(10));
  assert.equal(L.plan(s).rate, 10);
  assert.equal(L.plan(s).daily.knock, 50);
});

test('taps, minus and undo', () => {
  let s = run(L.newState(), 'kkdk');
  assert.equal(L.sinceDeal(s.taps), 1);
  s = L.removeTap(s, 'deal');
  assert.equal(L.sinceDeal(s.taps), null);
  s = L.undo(s);
  assert.equal(L.count(s.taps, 'deal'), 1);
  for (let i = 0; i < 9; i++) s = L.undo(s);
  assert.equal(s.taps.length, 0);
  assert.equal(L.removeTap(s, 'knock'), s);
});

test('minus only touches today, and undo can take back starting a day', () => {
  let s = L.nextDay(run(L.newState(), 'kk'));
  assert.equal(L.removeTap(s, 'knock'), s);
  assert.equal(L.undo(s).day, 1);
});

test('knocks per deal carry over between days', () => {
  let s = run(L.newState(), 'kkkdkk');
  s = run(L.nextDay(s), 'kkdd', T0 + 1440 * MIN);
  assert.deepEqual(L.dealsOn(s.taps, 1), [{ took: 3, into: 3 }]);
  assert.deepEqual(L.dealsOn(s.taps, 2), [{ took: 4, into: 2 }, { took: 0, into: 2 }]);
});

test('breaks over 30 minutes do not count as knocking', () => {
  let s = run(L.newState(), 'kkk', T0, 10 * MIN); // 20 minutes
  s = run(s, 'kk', T0 + 80 * MIN, 10 * MIN); // an hour's break, then 10 more
  assert.equal(L.minutes(s.taps, 1), 30);
  assert.equal(L.minutes(s.taps, 1, T0 + 95 * MIN), 35);
  assert.equal(L.minutes(s.taps, 1, T0 + 200 * MIN), 30);
  assert.equal(L.minutes([], 1, T0), 0);
});

test('goals stay inside their limits', () => {
  let s = L.newState();
  for (let i = 0; i < 50; i++) s = L.stepGoal(s, 'days', -1);
  assert.equal(s.goals.days, 1);
  for (let i = 0; i < 50; i++) s = L.stepGoal(s, 'tests', -1);
  assert.equal(L.plan(s).daily.test, 0);
});

test('a new date is noticed, and times read well', () => {
  const s = run(L.newState(), 'k');
  assert.equal(L.isNewDate(s, T0 + MIN), false);
  assert.equal(L.isNewDate(s, T0 + 1440 * MIN), true);
  assert.equal(L.clockAt(T0 + 5 * MIN), '2:05 PM');
  assert.equal(L.clock(720), '12:00 PM');
  assert.equal(L.span(160), '2h 40m');
});

test('speed test goal is optional and starts at the number of deals', () => {
  let s = L.newState();
  assert.equal(L.plan(s).trip.test, 0);
  s = { ...s, goals: { ...s.goals, testsOn: true } };
  assert.equal(L.plan(s).trip.test, 27);
  assert.equal(L.plan(s).daily.test, 5);
  s = L.stepGoal(s, 'commission', 1);
  assert.equal(L.plan(s).trip.test, 29); // follows the deals until the rep changes it
  s = L.stepGoal(s, 'tests', 1);
  assert.equal(L.plan(L.stepGoal(s, 'commission', 1)).trip.test, 30);
});

test('signing starts the trip and keeps the numbers as signed', () => {
  let s = L.signWord(L.newState(), 'M1 1L9 9', T0);
  assert.ok(s.started && s.trip);
  assert.deepEqual({ ...s.word }, { sign: 'M1 1L9 9', at: T0, commission: 6000, deals: 27, days: 6, knocks: 75, first: 840, last: 1200 });
  s = L.stepGoal(s, 'commission', 1);
  assert.equal(s.word.commission, 6000);
});

test('the promise comes back after twice the usual knocks, and leaves after a deal', () => {
  let s = run(L.newState(), 'k'.repeat(29));
  assert.equal(L.longRun(s), false);
  s = run(s, 'k');
  assert.equal(L.longRun(s), true);
  assert.equal(L.longRun(run(s, 'd')), false);
});

test('a day is hit by deals, work by knocks, or short', () => {
  const s = L.newState();
  assert.equal(L.dayResult(run(s, 'ddddd')), 'hit');
  assert.equal(L.dayResult(run(s, 'k'.repeat(75) + 'd')), 'work');
  assert.equal(L.dayResult(run(s, 'k'.repeat(74))), 'short');
  assert.equal(L.dayResult(L.nextDay(run(s, 'ddddd'))), 'short'); // each day counts alone
});

test('trip blocks fill with knocks, and a day with the deal goal hit is full', () => {
  let s = run(L.newState(), 'ddddd');
  s = run(L.nextDay(s), 'k'.repeat(30));
  const b = L.dayBlocks(s);
  assert.equal(b.length, 6);
  assert.deepEqual(b[0], { day: 1, hit: true, now: false, full: 1 });
  assert.deepEqual(b[1], { day: 2, hit: false, now: true, full: 0.4 });
  assert.equal(b[2].full, 0);
});

test('one dot per knock, and big goals share a dot', () => {
  assert.deepEqual(L.knockDots(75, 31), { each: 1, total: 75, lit: 31, cols: 16 });
  assert.equal(L.knockDots(75, 90).lit, 75);
  const big = L.knockDots(900, 13);
  assert.equal(big.each, 6);
  assert.equal(big.lit, 2);
  assert.ok(big.total <= 160);
});
