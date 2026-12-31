// Goal math and the tap log. No screen code in here.

export const BREAK_MIN = 30; // a gap longer than this between taps is a break, and doesn't count as knocking
export const DAY_MIN = 240; // a knocking day is at least 4 hours of knocking
export const DEAL_PAY = 225; // commission per deal
export const REAL_RATE_KNOCKS = 100; // knocks needed before a rep's own close rate can be used

// step, lowest, highest
export const LIMITS = {
  commission: [500, 500, 100000],
  days: [1, 1, 14],
  tests: [1, 1, 500],
  rate: [1, 1, 50],
  first: [15, 360, 1260], // minutes after midnight
  hours: [30, 240, 720], // minutes of knocking a day
};

export const newState = () => ({
  rep: '',
  started: false,
  trip: null, // id
  startedAt: null,
  word: null, // the promise the rep signed: { sign, at, commission, deals, days, knocks }
  countersign: null, // the manager's signature under it
  dealPay: DEAL_PAY, // not editable in the app
  goals: { commission: 6000, days: 6, testsOn: false, tests: null, rate: 7, first: 840, hours: 300, useReal: false },
  // testsOn: speed tests have a goal. tests: that goal, or null to match the deals.
  day: 1,
  taps: [], // { id, type: 'knock' | 'follow' | 'deal' | 'test' | 'phone' | 'bill', at: milliseconds, day: 1, 2, ... }
  past: [], // earlier { taps, day }, newest last, for undo
});

const remember = (s) => s.past.concat({ taps: s.taps, day: s.day }).slice(-50);

// Signing starts the trip. The numbers are kept as signed, even if the goals change later.
export function signWord(s, sign, at) {
  const p = plan(s);
  return startTrip({ ...s, word: { sign, at, commission: s.goals.commission, deals: p.trip.deal, days: s.goals.days, knocks: p.daily.knock } }, at);
}
// How a day went: 'hit' (deal goal reached, and commission with it), 'work' (knock goal reached) or 'short'.
export function dayResult(s, day = s.day) {
  const p = plan(s), on = (k) => count(s.taps, k, day);
  return on('deal') >= p.daily.deal ? 'hit' : on('knock') >= p.daily.knock ? 'work' : 'short';
}
// One block per knocking day for the trip bar: how full it is (0 to 1) and whether the deal goal was hit.
export function dayBlocks(s) {
  const goal = plan(s).daily.knock;
  return Array.from({ length: Math.max(s.goals.days, s.day) }, (_, i) => {
    const day = i + 1, hit = day <= s.day && dayResult(s, day) === 'hit';
    return { day, hit, now: day === s.day, full: hit ? 1 : Math.min(1, count(s.taps, 'knock', day) / goal) };
  });
}
// Dots for the daily knock goal: one per knock, unless the goal is too big to draw that way.
export function knockDots(goal, done) {
  const each = up(goal / 160), total = up(goal / each);
  return { each, total, lit: Math.min(total, Math.floor(done / each)), cols: Math.min(24, Math.max(10, up(Math.sqrt(total * 3.2)))) };
}
// A long run: twice the knocks a deal usually takes.
export const longRun = (s) => (sinceDeal(s.taps) ?? count(s.taps, 'knock')) >= plan(s).knocksPerDeal * 2;

export const startTrip = (s, at) => ({ ...s, started: true, trip: crypto.randomUUID(), startedAt: at });

export const addTap = (s, type, at) => ({ ...s, past: remember(s), taps: s.taps.concat({ id: crypto.randomUUID(), type, at, day: s.day }) });

// Takes back the newest tap of one type from today.
export function removeTap(s, type) {
  const i = s.taps.findLastIndex((t) => t.type === type && t.day === s.day);
  return i < 0 ? s : { ...s, past: remember(s), taps: s.taps.toSpliced(i, 1) };
}

export const undo = (s) => (s.past.length ? { ...s, ...s.past.at(-1), past: s.past.slice(0, -1) } : s);

export const nextDay = (s) => ({ ...s, past: remember(s), day: s.day + 1 });

export function stepGoal(s, key, dir) {
  const [by, low, high] = LIMITS[key];
  const from = key === 'tests' ? testGoal(s) : s.goals[key];
  return { ...s, goals: { ...s.goals, [key]: Math.min(high, Math.max(low, from + by * dir)) } };
}

// Every calculated number rounds up to a whole one. The tiny offset stops 5.000000001 becoming 6.
export const up = (x) => Math.ceil(x - 1e-9) + 0; // + 0 turns -0 into 0

export const count = (taps, type, day) => taps.filter((t) => t.type === type && (!day || t.day === day)).length;

export const dealGoal = (s) => up(s.goals.commission / s.dealPay);
// Starts equal to the deals and follows them until the rep picks a number.
export const testGoal = (s) => s.goals.tests ?? Math.min(LIMITS.tests[2], dealGoal(s));

// The rep's own close rate this trip, or null while there is too little to go on.
export function realRate(taps) {
  const knocks = count(taps, 'knock'), deals = count(taps, 'deal');
  return knocks >= REAL_RATE_KNOCKS && deals ? (deals / knocks) * 100 : null;
}

// Commission goal -> deals -> deals a day -> knocks a day. Each step rounds up before the next one uses it.
export function plan(s) {
  const g = s.goals, real = realRate(s.taps), usingReal = g.useReal && real !== null;
  const rate = usingReal ? real : g.rate;
  const deals = dealGoal(s), tests = g.testsOn ? testGoal(s) : 0, dayDeals = up(deals / g.days), knocksPerDeal = up(100 / rate);
  return {
    usingReal, real, rate, knocksPerDeal,
    money: up(g.commission / g.days),
    daily: { knock: dayDeals * knocksPerDeal, test: up(tests / g.days), deal: dayDeals },
    trip: { knock: deals * knocksPerDeal, test: tests, deal: deals },
  };
}

// Knocks since the last deal of the trip. Null before the first deal.
export function sinceDeal(taps) {
  const i = taps.findLastIndex((t) => t.type === 'deal');
  return i < 0 ? null : count(taps.slice(i + 1), 'knock');
}

// For each deal on a day: how many knocks it took, and how many knocks into that day it happened.
export function dealsOn(taps, day) {
  const out = [];
  let run = 0, into = 0;
  for (const t of taps) {
    if (t.type === 'knock') { run++; if (t.day === day) into++; }
    if (t.type === 'deal') { if (t.day === day) out.push({ took: run, into }); run = 0; }
  }
  return out;
}

// Minutes of knocking on a day: the time between taps, leaving out breaks. Pass now while the day is still going.
export function minutes(taps, day, now) {
  const at = taps.filter((t) => t.day === day).map((t) => t.at).sort((a, b) => a - b);
  if (at.length && now) at.push(now);
  let ms = 0;
  for (let i = 1; i < at.length; i++) { const gap = at[i] - at[i - 1]; if (gap > 0 && gap <= BREAK_MIN * 60000) ms += gap; }
  return Math.floor(ms / 60000);
}

export const firstKnock = (taps, day) => taps.find((t) => t.type === 'knock' && t.day === day)?.at ?? null;

// True when the newest tap was on an earlier date, so the rep probably forgot to start the next day.
export function isNewDate(s, now) {
  const last = s.taps.filter((t) => t.day === s.day).at(-1);
  return !!last && new Date(last.at).toDateString() !== new Date(now).toDateString();
}

export const money = (x) => '$' + up(x).toLocaleString('en-US');
export const clock = (min) => ((Math.floor(min / 60) + 11) % 12) + 1 + ':' + String(min % 60).padStart(2, '0') + (min < 720 ? ' AM' : ' PM');
export const clockAt = (ms) => { const d = new Date(ms); return clock(d.getHours() * 60 + d.getMinutes()); };
export const span = (min) => (min >= 60 ? Math.floor(min / 60) + 'h' + (min % 60 ? ' ' + (min % 60) + 'm' : '') : min + 'm');
