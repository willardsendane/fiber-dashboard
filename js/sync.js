// Keeps a rep's trip on the phone first, then in the database. Taps never wait for a signal.
import { newState } from './logic.js';

const tripOf = (s) => ({ id: s.trip, startedAt: s.startedAt, day: s.day, goals: s.goals, word: s.word });
const metaOf = (s) => JSON.stringify(tripOf(s));
const nothing = { id: null, meta: '', taps: [], tried: [] };

// What the database doesn't have yet, or null. sent.taps are confirmed. sent.tried went out, but the answer may have been lost.
export function changes(s, sent) {
  if (!s.started) return null;
  const base = sent.id === s.trip ? sent : nothing, had = new Set(base.taps), have = new Set(s.taps.map((t) => t.id));
  const gone = [...new Set([...base.taps, ...base.tried])].filter((id) => !have.has(id)).map((id) => ({ id, gone: true }));
  const taps = [...gone, ...s.taps.filter((t) => !had.has(t.id))].slice(0, 500);
  return taps.length || base.meta !== metaOf(s) ? { trip: tripOf(s), taps } : null;
}

// The state after loading. Keeps the rep's undo list when nothing is different.
export function adopt(s, got) {
  const rep = got.name, dealPay = got.dealPay, t = got.trip;
  if (!t) return s.started ? { ...newState(), rep, dealPay } : { ...s, rep, dealPay };
  const word = t.word ?? null, countersign = t.countersign ?? null;
  const ids = (list) => list.map((x) => x.id).sort().join();
  if (s.trip === t.id && s.day === t.day && ids(s.taps) === ids(t.taps) && Object.keys(t.goals).every((k) => t.goals[k] === s.goals[k]) && s.word?.at === word?.at && s.word?.share === word?.share) return { ...s, rep, dealPay, countersign };
  const blank = newState();
  return { ...blank, rep, dealPay, started: true, trip: t.id, startedAt: t.startedAt, day: t.day, word, countersign, taps: t.taps, goals: { ...blank.goals, ...t.goals } };
}

// status: 'loading' (first visit), 'saved', 'saving', 'waiting' (no signal) or 'dead' (the link was turned off).
export function connect({ token, call, store, get, set, onStatus, retryMs = 15000 }) {
  const key = 'rep:' + token;
  let kept = null;
  try { kept = JSON.parse(store.getItem(key)); } catch {}
  let sent = kept?.sent ?? nothing, ended = kept?.ended ?? [], known = !!kept, load = true, busy = false, again = false, timer = 0, state = '';
  const status = (x) => { if (x !== state) onStatus((state = x)); };
  const keep = () => { try { store.setItem(key, JSON.stringify({ s: get(), sent, ended })); } catch {} };
  const save = (c) => call('rep_save', { p_token: token, p_trip: c.trip, p_taps: c.taps });

  async function run() {
    if (busy) { again = true; return; }
    busy = true; clearTimeout(timer);
    try {
      do {
        again = false;
        while (ended.length) {
          if (!(await save(ended[0]))) return status('dead');
          ended = ended.slice(1); keep();
        }
        for (let c; (c = changes(get(), sent)); ) {
          if (state !== 'waiting') status('saving');
          if (sent.id !== c.trip.id) sent = { ...nothing, id: c.trip.id };
          const added = c.taps.filter((t) => !t.gone).map((t) => t.id), gone = new Set(c.taps.filter((t) => t.gone).map((t) => t.id));
          sent = { ...sent, tried: [...new Set([...sent.tried, ...added])] }; keep();
          const got = await save(c);
          if (!got) return status('dead');
          if (sent.id === c.trip.id) sent = { id: sent.id, meta: JSON.stringify(c.trip), taps: [...sent.taps.filter((id) => !gone.has(id)), ...added], tried: sent.tried.filter((id) => !gone.has(id) && !added.includes(id)) };
          if (got.name !== get().rep || got.dealPay !== get().dealPay) set({ ...get(), rep: got.name, dealPay: got.dealPay });
          keep();
        }
        if (load) {
          const before = get(), got = await call('rep_load', { p_token: token });
          if (!got) return status('dead');
          if (get() !== before) { again = true; continue; } // the rep tapped meanwhile: save that first
          const next = adopt(before, got);
          set(next); load = false; known = true;
          sent = next.started ? { id: next.trip, meta: metaOf(next), taps: next.taps.map((t) => t.id), tried: [] } : nothing;
          keep();
        }
      } while (again || ended.length || changes(get(), sent));
      status('saved');
    } catch {
      status(known ? 'waiting' : 'offline');
      timer = setTimeout(run, retryMs);
    } finally { busy = false; }
  }
  if (!known) status('loading');
  return {
    saved: kept?.s ?? null,
    changed() { if (known) { keep(); run(); } }, // call after every change
    refresh() { load = true; run(); }, // call when the app is opened again
    // Call before starting over, while the finished trip is still the current one.
    end() {
      const s = get(); if (!s.started) return;
      const c = changes(s, sent) ?? { trip: tripOf(s), taps: [] };
      ended = [...ended, { ...c, trip: { ...c.trip, ended: true } }];
    },
  };
}
