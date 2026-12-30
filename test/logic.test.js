import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const MIN = 60000, T0 = new Date(2026, 11, 30, 14, 0).getTime();
const run = (s, str, start = T0, gap = MIN) => [...str].reduce((q, c, i) => L.addTap(q, { k: 'knock', t: 'test', d: 'deal' }[c], start + i * gap), s);

test('7% close rate and 5 deals a day is 70 knocks', () => {
  const p = L.plan(L.newState());
  assert.equal(p.knocksPerDeal, 14);
  assert.deepEqual(p.daily, { knock: 70, test: 10, deal: 5 });
  assert.equal(p.money, 1000);
  assert.equal(p.perDeal, 200);
});

test('real close rate waits for 100 knocks and a deal', () => {
  let s = { ...L.newState() };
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
