// Goal math and the tap log. No screen code in here.

export const BREAK_MIN = 30; // a gap longer than this between taps is a break, and doesn't count as knocking
export const DAY_MIN = 240; // a knocking day is at least 4 hours of knocking
export const REAL_RATE_KNOCKS = 100; // knocks needed before a rep's own close rate can be used

// step, lowest, highest
export const LIMITS = {
  commission: [500, 500, 100000],
  deals: [1, 1, 300],
  days: [1, 1, 14],
  tests: [5, 0, 500],
  rate: [1, 1, 50],
  first: [15, 360, 1260], // minutes after midnight
  hours: [30, 240, 720], // minutes of knocking a day
};

export const newState = () => ({
  rep: '',
  started: false,
  goals: { commission: 6000, deals: 30, days: 6, tests: 60, rate: 7, first: 840, hours: 300, useReal: false },
  day: 1,
  taps: [], // { type: 'knock' | 'test' | 'deal', at: milliseconds, day: 1, 2, ... }
  past: [], // earlier { taps, day }, newest last, for undo
});

const remember = (s) => s.past.concat({ taps: s.taps, day: s.day }).slice(-50);

export const addTap = (s, type, at) => ({ ...s, past: remember(s), taps: s.taps.concat({ type, at, day: s.day }) });

// Takes back the newest tap of one type from today.
export function removeTap(s, type) {
  const i = s.taps.findLastIndex((t) => t.type === type && t.day === s.day);
  return i < 0 ? s : { ...s, past: remember(s), taps: s.taps.toSpliced(i, 1) };
}

export const undo = (s) => (s.past.length ? { ...s, ...s.past.at(-1), past: s.past.slice(0, -1) } : s);

export const nextDay = (s) => ({ ...s, past: remember(s), day: s.day + 1 });

export function stepGoal(s, key, dir) {
  const [by, low, high] = LIMITS[key];
  return { ...s, goals: { ...s.goals, [key]: Math.min(high, Math.max(low, s.goals[key] + by * dir)) } };
}

export const count = (taps, type, day) => taps.filter((t) => t.type === type && (!day || t.day === day)).length;

// The rep's own close rate this trip, or null while there is too little to go on.
export function realRate(taps) {
  const knocks = count(taps, 'knock'), deals = count(taps, 'deal');
  return knocks >= REAL_RATE_KNOCKS && deals ? (deals / knocks) * 100 : null;
}

// Daily goals are the trip goals divided by knocking days. Knocks come from deals and the close rate.
export function plan(s) {
  const g = s.goals, real = realRate(s.taps), usingReal = g.useReal && real !== null;
  const rate = usingReal ? real : g.rate;
  const knocksPerDeal = Math.max(1, Math.round(100 / rate));
  const dealsExact = g.deals / g.days;
  return {
    usingReal, real, rate, knocksPerDeal, dealsExact,
    money: g.commission / g.days,
    perDeal: g.commission / g.deals,
    daily: { knock: Math.ceil(dealsExact * knocksPerDeal), test: Math.ceil(g.tests / g.days), deal: Math.ceil(dealsExact) },
    trip: { knock: g.deals * knocksPerDeal, test: g.tests, deal: g.deals },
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

export const money = (x) => '$' + Math.round(x).toLocaleString('en-US');
export const clock = (min) => ((Math.floor(min / 60) + 11) % 12) + 1 + ':' + String(min % 60).padStart(2, '0') + (min < 720 ? ' AM' : ' PM');
export const clockAt = (ms) => { const d = new Date(ms); return clock(d.getHours() * 60 + d.getMinutes()); };
export const span = (min) => (min >= 60 ? Math.floor(min / 60) + 'h' + (min % 60 ? ' ' + (min % 60) + 'm' : '') : min + 'm');
export const tenth = (x) => Math.round(x * 10) / 10;
