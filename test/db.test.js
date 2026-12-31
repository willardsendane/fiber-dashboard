import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as id } from 'node:crypto';
import { openDb } from './db.js';
import { newState } from '../js/logic.js';

const { db, as, call, allowSetup } = await openDb();
const goals = newState().goals, now = Date.now();
await allowSetup('code');
const session = await call('portal_setup', { p_code: 'code', p_password: 'a long password' });
const add = (name, pay) => call('portal_save_rep', { p_session: session, p_id: null, p_name: name, p_deal_pay: pay, p_active: true });
const reps = () => call('portal_reps', { p_session: session });
const save = (rep, trip, taps = []) => call('rep_save', { p_token: rep.token, p_trip: { id: trip, startedAt: now, day: 1, goals }, p_taps: taps });
await add('Ann', 225); await add('Bo', 300);
const [ann, bo] = await reps();

test('setup works once, and only with a long enough password', async () => {
  assert.ok(session);
  assert.equal(await call('portal_setup', { p_code: 'code', p_password: 'another password' }), null);
  await allowSetup('two');
  assert.equal(await call('portal_setup', { p_code: 'two', p_password: 'short' }), null);
});

test('a rep link gives only that rep and their own rate', async () => {
  const got = await call('rep_load', { p_token: ann.token });
  assert.deepEqual(got, { name: 'Ann', dealPay: 225, trip: null });
  assert.equal((await call('rep_load', { p_token: bo.token })).dealPay, 300);
  assert.equal(await call('rep_load', { p_token: 'nope' }), null);
});

test('the web role cannot read any table or helper', async () => {
  for (const t of ['reps', 'trips', 'taps', 'manager', 'sessions', 'failed_logins']) await assert.rejects(as(`select * from private.${t}`), /permission denied/);
  await assert.rejects(as(`select private.new_session()`), /permission denied/);
});

test('manager functions refuse a rep link, a guess and nothing', async () => {
  for (const s of [ann.token, 'guess', '', null]) {
    assert.equal(await call('portal_reps', { p_session: s }), null);
    assert.equal(await call('portal_save_rep', { p_session: s, p_id: bo.id, p_name: 'x', p_deal_pay: 1, p_active: true }), false);
    assert.equal(await call('portal_new_link', { p_session: s, p_id: bo.id }), false);
  }
  assert.equal((await reps())[1].dealPay, 300);
});

test('taps save once, can be taken back and put back', async () => {
  const trip = id(), a = { id: id(), type: 'knock', at: now, day: 1 }, b = { id: id(), type: 'deal', at: now + 5, day: 1 };
  await save(ann, trip, [a, b]); await save(ann, trip, [a, b]);
  let t = (await call('rep_load', { p_token: ann.token })).trip;
  assert.deepEqual(t.taps, [a, b]);
  assert.deepEqual(t.goals, goals);
  await save(ann, trip, [{ id: a.id, gone: true }]);
  assert.deepEqual((await call('rep_load', { p_token: ann.token })).trip.taps, [b]);
  await save(ann, trip, [a]);
  assert.equal((await call('rep_load', { p_token: ann.token })).trip.taps.length, 2);
  const row = (await reps())[0].trip;
  assert.deepEqual([row.knocks, row.deals, row.todayDeals, row.goal], [1, 1, 1, 6000]);
  await assert.rejects(save(bo, trip, [{ id: id(), type: 'deal', at: now, day: 1 }]), /Not this rep/);
});

test('ending a trip keeps the rate it ended with', async () => {
  const trip = id();
  await call('rep_save', { p_token: bo.token, p_trip: { id: trip, startedAt: now, day: 2, goals, ended: true }, p_taps: [] });
  await call('portal_save_rep', { p_session: session, p_id: bo.id, p_name: 'Bo', p_deal_pay: 310, p_active: true });
  assert.equal((await db.query('select final_pay from private.trips where id = $1', [trip])).rows[0].final_pay, 300);
  assert.deepEqual(await call('rep_load', { p_token: bo.token }), { name: 'Bo', dealPay: 310, trip: null });
});

test('a new link or removing a rep turns the old link off', async () => {
  await call('portal_new_link', { p_session: session, p_id: bo.id });
  assert.equal(await call('rep_load', { p_token: bo.token }), null);
  const fresh = (await reps())[1];
  await call('portal_save_rep', { p_session: session, p_id: bo.id, p_name: 'Bo', p_deal_pay: 310, p_active: false });
  assert.equal(await call('rep_load', { p_token: fresh.token }), null);
});

test('login locks after 20 wrong tries, and signing out ends the session', async () => {
  const { session: s2 } = await call('portal_login', { p_password: 'a long password' });
  assert.ok(await call('portal_reps', { p_session: s2 }));
  await call('portal_logout', { p_session: s2 });
  assert.equal(await call('portal_reps', { p_session: s2 }), null);
  for (let i = 0; i < 20; i++) assert.deepEqual(await call('portal_login', { p_password: 'x' }), { error: 'wrong' });
  assert.deepEqual(await call('portal_login', { p_password: 'a long password' }), { error: 'wait' });
  assert.ok(await reps()); // a signed-in manager isn't locked out
});

test('My Word saves, the reason stays off the portal until shared, and the manager can sign under it', async () => {
  const [a] = await reps(), trip = id(), later = Date.now() + 60000, sign = 'M1 1L90 40L120 9';
  const word = { reason: 'my kids', share: false, sign, at: now, commission: 6000, deals: 27, days: 6, knocks: 75 };
  await call('rep_save', { p_token: a.token, p_trip: { id: a.trip.id, startedAt: now, day: 1, goals, ended: true }, p_taps: [] });
  const send = (w) => call('rep_save', { p_token: a.token, p_trip: { id: trip, startedAt: later, day: 1, goals, word: w }, p_taps: [] });
  await assert.rejects(send({ ...word, sign: '"><script>' }), /Bad signature/);
  await send(word);
  assert.deepEqual((await call('rep_load', { p_token: a.token })).trip.word, word);
  assert.ok(!JSON.stringify(await reps()).includes('my kids'));
  await send({ ...word, share: true });
  assert.equal((await reps())[0].trip.word.reason, 'my kids');
  assert.equal(await call('portal_countersign', { p_session: a.token, p_trip: trip, p_sign: sign }), false);
  assert.equal(await call('portal_countersign', { p_session: session, p_trip: trip, p_sign: sign }), true);
  assert.equal((await call('rep_load', { p_token: a.token })).trip.countersign, sign);
});

test('no function deletes or updates without a filter, which Supabase refuses from the web', async () => {
  const { rows } = await db.query(`select proname, prosrc from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosrc ~* '(delete|update)'`);
  assert.ok(rows.length > 5);
  for (const { proname, prosrc } of rows) for (const part of prosrc.split(';')) if (/\b(delete from|update private)/i.test(part)) assert.match(part, /\bwhere\b/i, proname);
});

test('every kind of tap saves, and an unknown one is refused', async () => {
  const [a] = await reps(), trip = id(), start = Date.now() + 120000, types = ['knock', 'follow', 'deal', 'test', 'phone', 'bill'];
  const send = (list) => call('rep_save', { p_token: a.token, p_trip: { id: trip, startedAt: start, day: 1, goals }, p_taps: list.map((type, i) => ({ id: id(), type, at: now + i, day: 1 })) });
  await send(types);
  assert.deepEqual((await db.query('select type from private.taps where trip_id = $1 order by at', [trip])).rows.map((r) => r.type), types);
  await assert.rejects(send(['other']), /taps_type_check/);
});
