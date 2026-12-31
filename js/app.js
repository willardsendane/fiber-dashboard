import { html, render, useState, useEffect, useRef } from './vendor/preact-htm.js';
import * as L from './logic.js';
import { Promise as Word, Signature, SignBox } from './word.js';
import { TIPS, PUSH, FRESH, DAY_END, shortDay, EVERY_DAY, PLEDGE, VIDEOS } from './content.js';

const KINDS = {
  knock: { page: 'knocks', name: 'Knocks', button: 'Knock', aria: 'Log a knock', d: 'M10 39V7a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v32M5 39h34M28 21v4' },
  follow: { page: 'follow-ups', name: 'Follow-ups set', button: 'Follow-up set', aria: 'Log a follow-up set', one: 'a follow-up', d: 'M9 9h26a3 3 0 0 1 3 3v24a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3zM6 18h32M15 5v8M29 5v8M16 28l4.5 4.5L29 24' },
  deal: { page: 'deals', name: 'Deals', button: 'Deal', aria: 'Log a deal', d: 'M22 5v34M31 12c-2-3-5-4-9-4-5 0-9 2-9 7 0 9 19 4 19 14 0 5-5 7-10 7s-8-2-10-5' },
  // Small wins, in the second row.
  test: { page: 'speed-tests', name: 'Speed tests', button: 'Speed test', aria: 'Log a speed test', one: 'a speed test', d: 'M4 17c10-10 26-10 36 0M10 24c7-6.5 17-6.5 24 0M16 31c3.5-3 8.5-3 12 0M22 37.5v.1' },
  phone: { page: 'phone-numbers', name: 'Phone numbers', button: 'Phone number', aria: 'Log a phone number you got', one: 'a phone number', d: 'M14 4h16a3 3 0 0 1 3 3v30a3 3 0 0 1-3 3H14a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM19 34h6' },
  bill: { page: 'current-bills', name: 'Current bills', button: 'Current bill', aria: 'Log learning what they pay now', one: 'a current bill', d: 'M10 5h24v34l-4-3-4 3-4-3-4 3-4-3-4 3zM17 15h10M17 23h10' },
};
const TYPES = Object.keys(KINDS), MAIN = ['knock', 'follow', 'deal'], SMALL = ['test', 'phone', 'bill'];
const PAGES = ['goals', 'word', 'finish', 'motivation', ...TYPES.map((k) => KINDS[k].page)];

const Icon = ({ d, size = 16, w = 2.2, box = 24 }) => html`<svg width=${size} height=${size} viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width=${w} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${d} /></svg>`;
const More = () => html`<span class="sand"><${Icon} d="m9 5 7 7-7 7" /></span>`;
const PLUS = 'M4 12h16M12 4v16', MINUS = 'M4 12h16';
const pct = (a, b) => (b ? Math.min(100, (a / b) * 100) : 0) + '%';
const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

// Pages live in the address (#knocks), so the phone's back button works.
const go = (page) => { location.hash = page; };
const readPage = () => { const h = location.hash.slice(1); return PAGES.includes(h) ? h : ''; };

// token and Sync are only there on a rep's personal link. Without them nothing is saved.
function App({ saved, token, Sync }) {
  const link = useRef(null), live = useRef(null), [net, setNet] = useState('');
  const [s, draw] = useState(() => {
    if (token) {
      link.current = Sync.connect({ token, call: Sync.call, store: localStorage, get: () => live.current, set: (q) => { live.current = q; draw(q); }, onStatus: setNet });
      saved = link.current.saved;
    }
    return (live.current = { ...L.newState(), ...(saved?.taps ? saved : {}) });
  });
  // live is always the newest state, even before the screen redraws, so saving never misses a tap.
  const setS = (f) => { live.current = f(live.current); draw(live.current); link.current?.changed(); };
  const [page, setPage] = useState(readPage);
  const [now, setNow] = useState(Date.now());
  const [last, setLast] = useState({ text: '', type: '', n: 0 });
  const [party, setParty] = useState(0);
  const [ending, setEnding] = useState(false); // the end-of-day screen is open

  useEffect(() => {
    const onHash = () => { setPage(readPage()); scrollTo(0, 0); };
    const tick = () => { setNow(Date.now()); if (document.visibilityState === 'visible') link.current?.refresh(); };
    const online = () => link.current?.refresh();
    addEventListener('hashchange', onHash);
    document.addEventListener('visibilitychange', tick);
    addEventListener('online', online);
    const timer = setInterval(() => setNow(Date.now()), 15000);
    online();
    // Keeps a trip going when a new version of the page loads without a personal link.
    window.claude?.hot?.snapshot?.(() => live.current);
    return () => { removeEventListener('hashchange', onHash); removeEventListener('online', online); document.removeEventListener('visibilitychange', tick); clearInterval(timer); };
  }, []);
  useEffect(() => { if (party) { const t = setTimeout(() => setParty(0), 3200); return () => clearTimeout(t); } }, [party]);

  const act = {
    log(type) {
      const at = Date.now();
      setS((q) => L.addTap(q, type, at));
      setNow(at);
      setLast((l) => ({ text: KINDS[type].button + ' logged', type, n: l.n + 1 }));
      try { navigator.vibrate?.(15); } catch {}
      if (type === 'deal') setParty(at);
    },
    remove(type) { setS((q) => L.removeTap(q, type)); setLast((l) => ({ ...l, text: KINDS[type].button + ' removed', type: '' })); },
    undo() { setS(L.undo); setLast((l) => ({ ...l, text: 'Last tap undone', type: '' })); },
    step: (key, dir) => setS((q) => L.stepGoal(q, key, dir)),
    testsOn: (on) => setS((q) => ({ ...q, goals: { ...q.goals, testsOn: on } })),
    useReal: (on) => setS((q) => ({ ...q, goals: { ...q.goals, useReal: on } })),
    sign(word) { setS((q) => L.signWord(q, word, Date.now())); go(''); scrollTo(0, 0); },
    endDay() { setEnding(true); scrollTo(0, 0); },
    keepGoing() { setEnding(false); go(''); },
    lastDay() { setEnding(false); go('finish'); scrollTo(0, 0); },
    nextDay() { setEnding(false); setS(L.nextDay); setLast((l) => ({ ...l, text: 'New day started', type: '' })); go(''); scrollTo(0, 0); },
    reset() { link.current?.end(); setS((q) => (token ? { ...L.newState(), rep: q.rep, dealPay: q.dealPay } : L.newState())); setLast({ text: '', type: '', n: 0 }); go(''); scrollTo(0, 0); },
  };
  const p = L.plan(s), kind = TYPES.find((k) => KINDS[k].page === page);
  const props = { s, p, now, act, last, net, own: !!token };
  if (net === 'dead') return html`<main class="stack msg"><h1>This link isn’t working</h1><p>Ask your manager to send you a new one.</p></main>`;
  if (net === 'loading' || net === 'offline') return html`<main class="stack msg"><h1>${net === 'loading' ? 'Loading your trip' : 'No signal'}</h1>${net === 'offline' ? html`<p>Your trip will load when you’re back online.</p><button class="main-btn" onClick=${() => link.current.refresh()}>Try again</button>` : null}</main>`;
  return html`
    ${s.started && ending ? html`<${DayEnd} ...${props} />` : !s.started && page === 'word' ? html`<${Sign} ...${props} />` : s.started && page === 'finish' ? html`<${Finish} ...${props} />` : !s.started || page === 'goals' ? html`<${Goals} ...${props} />` : page === 'motivation' ? html`<${Motivation} />` : kind ? html`<${Metric} key=${kind} kind=${kind} ...${props} />` : html`<${Main} ...${props} />`}
    ${party ? html`<${Party} key=${party} s=${s} p=${p} close=${() => setParty(0)} />` : null}`;
}

function Main({ s, p, now, act, last, net }) {
  const n = Object.fromEntries(TYPES.map((k) => [k, L.count(s.taps, k, s.day)]));
  const tripDeals = L.count(s.taps, 'deal'), earned = tripDeals * s.dealPay, since = L.sinceDeal(s.taps);
  const left = p.daily.knock - n.knock;
  const card = (type, title, progress, sub) => html`<button class="card goal" onClick=${() => go(KINDS[type].page)}>
    <span class="row">${title}<${More} /></span>
    <span class="num big">${n[type]}<span class="of">of ${p.daily[type]}</span></span>
    ${progress}
    <span class="sub">${sub}</span></button>`;
  return html`<main>
    <h1 class="sr">Today, day ${s.day}</h1>
    <button class="card trip" aria-label="${L.money(earned)} of ${L.money(s.goals.commission)} this trip. Day ${s.day} of ${Math.max(s.day, s.goals.days)}. Open goals" onClick=${() => go('goals')}>
      <span class="row"><span class="num">${L.money(earned)}<span class="of">of ${L.money(s.goals.commission)}</span></span><span class="sand">${tripDeals} of ${many(p.trip.deal, 'deal')}</span></span>
      <span class="blocks">${L.dayBlocks(s).map((b) => html`<span key=${b.day} class=${b.now ? 'now' : ''}><i class=${b.hit ? 'hit' : ''} style=${{ width: b.full * 100 + '%' }} /></span>`)}</span>
    </button>
    ${L.isNewDate(s, now) ? html`<div class="card row newday"><span>Is this a new day of knocking?</span><button class="main-btn small" onClick=${act.endDay}>Finish day ${s.day}</button></div>` : null}
    <div class="goals">
      ${card('deal', 'Daily deal goal', html`<span class="bar"><i style=${{ width: pct(n.deal, p.daily.deal) }} /></span>`, L.money(n.deal * s.dealPay) + ' of ' + L.money(p.money))}
      ${card('knock', 'Daily knock goal', html`<${Dots} goal=${p.daily.knock} done=${n.knock} fresh=${last.type === 'knock' ? last.n : 0} />`, left > 0 ? left + ' to go' : left < 0 ? -left + ' past your goal' : 'Goal hit')}
    </div>
    <${Pace} s=${s} p=${p} now=${now} />
    <${Streak} since=${since} knocks=${L.count(s.taps, 'knock')} />
    ${s.word && L.longRun(s) ? html`<section class="card pad comeback"><p class="sand">You signed this</p><p class="why">${PLEDGE}</p><${Signature} d=${s.word.sign} label="Your signature" /></section>` : null}
    <section class="card logs" aria-label="Log a door">
      ${MAIN.map((k) => html`<${Tap} key=${k} k=${k} n=${n[k]} last=${last} log=${act.log} />`)}
      ${SMALL.map((k) => html`<${Tap} key=${k} k=${k} n=${n[k]} last=${last} log=${act.log} small />`)}
    </section>
    <div class="row after"><span aria-live="polite">${last.text || 'Tap to log it'}</span>
      <button class="undo" disabled=${!s.past.length} onClick=${act.undo}><${Icon} d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" size=18 w=2.6 />Undo</button></div>
    ${net === 'waiting' ? html`<p class="note">No signal. Your taps are safe on this phone and will save when you’re back online.</p>` : null}
    <button class="plain-btn motivate" onClick=${() => go('motivation')}><${Icon} d="M7 5l12 7-12 7z" size=18 w=2.4 />Need some motivation?</button>
    <button class="plain-btn" onClick=${act.endDay}>End day ${s.day}</button>
    <${Training} />
  </main>`;
}

// The pace that reaches today's knock goal. An early first knock makes it smaller.
function Pace({ s, p, now }) {
  const pace = L.paceNeeded(s, now), started = L.firstKnock(s.taps, s.day) !== null;
  if (pace === null) return null;
  const goal = `${p.daily.knock} by ${L.clock(L.lastGoal(s))}`;
  return html`<section class="card streak"><span class="num">${pace}</span>
    <div><b>${pace === 1 ? 'knock' : 'knocks'} an hour</b><span class="sand">${started ? `from here gets you to ${goal}` : L.clockMin(now) <= s.goals.first ? `from ${L.clock(s.goals.first)} gets you to ${goal}` : `starting now gets you to ${goal}`}</span></div></section>`;
}

// A button that logs one, with today's count under it. The count opens that page.
const Tap = ({ k, n, last, log, small }) => html`<div class=${small ? 'mini' : ''}>
  <button class="log ${k}" aria-label=${KINDS[k].aria} onClick=${() => log(k)}>
    ${last.type === k ? html`<span class="flash" key=${last.n}><i /><i /></span>` : null}
    <${Icon} d=${KINDS[k].d} size=${small ? 24 : 48} w=${small ? 3 : 2.6} box=44 />${KINDS[k].button}</button>
  <button class="count" aria-label="${n} today. Open ${KINDS[k].name.toLowerCase()}" onClick=${() => go(KINDS[k].page)}><span class="num">${n}</span>today<${Icon} d="m9 5 7 7-7 7" /></button></div>`;

// Each knock lights the next dot. fresh changes with every new knock, so the newest dot glows.
function Dots({ goal, done, fresh }) {
  const { total, lit, cols } = L.knockDots(goal, done), at = (i) => ({ cx: (i % cols) * 10 + 5, cy: Math.floor(i / cols) * 10 + 5 });
  return html`<svg class="dots" viewBox="0 0 ${cols * 10} ${Math.ceil(total / cols) * 10}" aria-hidden="true">
    ${Array.from({ length: total }, (_, i) => html`<circle key=${i} ...${at(i)} r="3.6" class=${i < lit ? 'lit' : ''} />`)}
    ${fresh && lit && done <= goal ? html`<circle key=${'glow' + fresh} ...${at(lit - 1)} r="3.6" class="glow" />` : null}</svg>`;
}

// Knocks since the last deal, with a push that changes every few doors.
function Streak({ since, knocks }) {
  const n = since ?? knocks;
  return html`<section class="card streak"><span class="num">${n}</span>
    <div><b>${n === 1 ? 'knock' : 'knocks'} ${since === null ? 'toward your first deal' : 'since your last deal'}</b><span class="sand">${n ? PUSH[Math.floor((n - 1) / 5) % PUSH.length] : FRESH}</span></div></section>`;
}

// A video plays inside the app where the page allows it. Elsewhere, such as the practice link, it opens YouTube.
function Motivation() {
  const [i, setI] = useState(() => Math.floor(Math.random() * VIDEOS.length)), v = VIDEOS[i], embed = self === top;
  const watch = 'https://www.youtube.com/watch?v=' + v.id;
  return html`<main class="stack">
    <${Back} title="Motivation" />
    ${embed ? html`<iframe key=${v.id} class="video" src=${`https://www.youtube-nocookie.com/embed/${v.id}?playsinline=1&rel=0`} title=${v.title} referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen />` : null}
    <h2>${v.title}</h2>
    ${embed ? null : html`<a class="main-btn" href=${watch} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>`}
    ${VIDEOS.length > 1 ? html`<button class="plain-btn" onClick=${() => setI((i + 1) % VIDEOS.length)}>Show me another</button>` : null}
    ${embed ? html`<p class="note">Needs a signal. If it won’t play here, <a href=${watch} target="_blank" rel="noopener noreferrer">open it on YouTube</a>.</p>` : null}
    <button class="main-btn" onClick=${() => go('')}>Back to the doors</button>
  </main>`;
}

function Training() {
  const [open, setOpen] = useState(''), [reply, setReply] = useState(0);
  return html`<section class="training"><h2>Training</h2>
    ${TIPS.map((t) => html`<div class="tip">
      <button aria-expanded=${String(open === t.id)} onClick=${() => setOpen(open === t.id ? '' : t.id)}><${Icon} d="m5 9 7 7 7-7" size=20 w=2.8 />${t.title}</button>
      ${open === t.id ? html`<div>
        ${t.replies ? html`<div class="chips">${t.replies.map(([name], i) => html`<button class="chip" aria-pressed=${String(i === reply)} onClick=${() => setReply(i)}>${name}</button>`)}</div><p>${t.replies[reply][1]}</p>` : t.tips.map((x) => html`<p>${x}</p>`)}
      </div>` : null}</div>`)}
  </section>`;
}

const Back = ({ title }) => html`<div class="head"><button class="round" aria-label="Back to main page" onClick=${() => go('')}><${Icon} d="m15 5-7 7 7 7" size=22 w=2.5 /></button><h1>${title}</h1></div>`;

function Metric({ kind, s, p, now, act }) {
  const [picked, setPicked] = useState(s.day);
  const day = Math.min(picked, s.day), isToday = day === s.day, goal = p.daily[kind] ?? 0;
  const days = Array.from({ length: Math.max(s.goals.days, s.day) }, (_, i) => i + 1);
  const per = days.map((d) => L.count(s.taps, kind, d));
  const total = L.count(s.taps, kind), done = per.slice(0, s.day);
  const top = Math.max(goal, ...per, 1), px = (x) => Math.round((x / top) * 184);
  const deals = L.dealsOn(s.taps, day);
  const cuts = (d, full) => kind !== 'knock' ? [] : L.dealsOn(s.taps, d).filter((x) => x.into).map((x) => { const y = px(x.into) - 4; return Math.max(0, full - y < 9 ? full - 15 : y); });
  return html`<main class="stack">
    <${Back} title=${KINDS[kind].name} />
    <div class="row today">
      <div><span class="sand">${isToday ? 'Today, day ' : 'Day '}${day}</span><div class="num">${per[day - 1]}${goal ? html`<span class="of">of ${goal}</span>` : null}</div></div>
      ${isToday ? html`<div class="pm"><button class="round" aria-label="Take one off" disabled=${!per[day - 1]} onClick=${() => act.remove(kind)}><${Icon} d=${MINUS} size=24 w=3 /></button><button class="round" aria-label="Add one" onClick=${() => act.log(kind)}><${Icon} d=${PLUS} size=24 w=3 /></button></div>` : null}
    </div>
    <section class="card chart">
      <div class="row"><h2>Every day of the trip</h2>${kind === 'knock' ? html`<span class="key"><i />deal</span>` : null}</div>
      <div class="days">${days.map((d) => { const v = per[d - 1], h = px(v); return html`<button key=${d} class=${d === s.day ? 'now' : ''} disabled=${d > s.day} aria-pressed=${String(d === day)} aria-label="Day ${d}, ${d > s.day ? 'not yet' : v}" onClick=${() => setPicked(d)}>
        <span class="pillbox"><i class="ghost" style=${{ height: px(goal) + 'px' }} />${d <= s.day ? html`<i class="fill" style=${{ height: h + 'px' }}>${cuts(d, h).map((y) => html`<b style=${{ bottom: y + 'px' }} />`)}</i>` : null}</span>
        <span>${d === s.day && days.length < 9 ? 'Today' : d}</span></button>`; })}</div>
    </section>
    <section class="card row stats">
      <div>Trip total<b>${total}${p.trip[kind] ? ' of ' + p.trip[kind] : ''}</b></div>
      <div>Daily average<b>${L.up(total / s.day)}</b></div>
      <div>Best day<b>${Math.max(...done)}</b></div>
    </section>
    ${kind === 'deal' && deals.length ? html`<section class="card pad"><h2>Knocks it took for each deal</h2><div class="took">${deals.map((x, i) => html`<div>Deal ${i + 1}<span><i style=${{ width: pct(x.took, Math.max(...deals.map((q) => q.took), 1)) }} /></span><b>${x.took}</b></div>`)}</div></section>` : null}
    <section class="card rows">${details(kind, s, p, now, day, isToday).map(([k, v]) => html`<div class="row"><span>${k}</span><b>${v}</b></div>`)}</section>
  </main>`;
}

function details(kind, s, p, now, day, isToday) {
  const all = (k) => L.count(s.taps, k), on = (k) => L.count(s.taps, k, day);
  const oneIn = (a, b) => (b ? '1 in ' + Math.max(1, L.up(a / b)) : 'None yet');
  if (kind === 'knock') {
    const min = L.minutes(s.taps, day, isToday ? now : undefined), first = L.firstKnock(s.taps, day), since = L.sinceDeal(s.taps), need = isToday ? L.paceNeeded(s, now) : null;
    return [
      ...(isToday ? [['Since your last deal', since === null ? 'No deals yet' : many(since, 'knock')]] : []),
      ...(need !== null ? [['Pace needed', need + ' an hour']] : []),
      ['Your pace', min >= 10 ? L.up(on('knock') / (min / 60)) + ' an hour' : 'After 10 minutes'],
      ['Knocks that close this trip', oneIn(all('knock'), all('deal'))],
      ['Time knocking', L.span(min) + ' of ' + L.span(L.dayMinutes(s))],
      ['Counts as a knocking day', min >= L.DAY_MIN ? 'Yes' : L.span(L.DAY_MIN - min) + (isToday ? ' to go' : ' short')],
      ['First knock', first ? L.clockAt(first) : 'Goal ' + L.clock(s.goals.first)],
    ];
  }
  if (kind !== 'deal') return [
    [`Knocks that get ${KINDS[kind].one}`, oneIn(all('knock'), all(kind))],
    [KINDS[kind].name + ' per deal', all('deal') ? L.up(all(kind) / all('deal')) : 'No deals yet'],
    ...(kind === 'test' && p.trip.test ? [...(isToday ? [['Left to hit today’s goal', Math.max(0, p.daily.test - on('test'))]] : []), ['Left to hit the trip goal', Math.max(0, p.trip.test - all('test'))]] : []),
  ];
  return [
    [isToday ? 'Commission today' : 'Commission that day', L.money(on('deal') * s.dealPay) + ' of ' + L.money(p.money)],
    ['Commission this trip', L.money(all('deal') * s.dealPay) + ' of ' + L.money(s.goals.commission)],
    ['Deals left this trip', Math.max(0, p.trip.deal - all('deal'))],
    ['Knocking days left, with today', Math.max(1, s.goals.days - s.day + 1)],
    ['Close rate this trip', all('knock') ? L.up((all('deal') / all('knock')) * 100) + '%' : 'No knocks yet'],
  ];
}

// The last step before a trip: the rep reads their numbers and signs.
function Sign({ s, p, act }) {
  const [sign, setSign] = useState('');
  const w = { commission: s.goals.commission, deals: p.trip.deal, days: s.goals.days, knocks: p.daily.knock, first: s.goals.first };
  return html`<main class="stack">
    <div class="head"><button class="round" aria-label="Back to goals" onClick=${() => go('goals')}><${Icon} d="m15 5-7 7 7 7" size=22 w=2.5 /></button><h1>My Word</h1></div>
    <section class="card pad stack">
      <${Word} w=${w} />
      <${SignBox} label=${s.rep.trim() ? `Signed, ${s.rep.trim()}` : 'Sign with your finger'} onSign=${setSign} />
    </section>
    <button class="main-btn" disabled=${!sign} onClick=${() => act.sign(sign)}>${sign ? 'I’m in. Start my trip' : 'Sign to start'}</button>
  </main>`;
}

const Signed = ({ s }) => html`<${Signature} d=${s.word.sign} label="Your signature" />${s.countersign ? html`<div class="counter"><p>I’ve got your back.</p><${Signature} d=${s.countersign} label="Your manager’s signature" /><p class="sand">Your manager</p></div>` : null}`;

function DayEnd({ s, p, now, act }) {
  const how = L.dayResult(s), late = L.isNewDate(s, now), on = (k) => L.count(s.taps, k, s.day), last = s.day >= s.goals.days;
  // A rep who ends the day the next morning reads about yesterday.
  const when = (x) => (late ? x.replace(/Today|Tomorrow/g, (w) => (w === 'Today' ? 'Yesterday' : 'Today')) : x);
  const min = L.minutes(s.taps, s.day), first = L.firstKnock(s.taps, s.day), t = first && new Date(first), mins = t && L.clockMin(first), pace = min >= 10 ? L.up(on('knock') / (min / 60)) : null;
  const say = how !== 'short' ? DAY_END[how] : shortDay({
    last, deals: on('deal'), earned: L.money(on('deal') * s.dealPay), tests: on('test'), knocks: on('knock'), left: p.daily.knock - on('knock'),
    onTime: !!first && mins <= s.goals.first, lateStart: !!first && mins > s.goals.first + 15, shortTime: min < L.dayMinutes(s) - 60,
    first: L.clock(s.goals.first), stop: L.clock(L.lastGoal(s)), pace: L.dayPace(s), did: pace,
  });
  const rows = [
    ...(how === 'work' ? [] : [['Deals', on('deal'), p.daily.deal, on('deal') >= p.daily.deal]]),
    ['Knocks', on('knock'), p.daily.knock, on('knock') >= p.daily.knock],
    ...(on('follow') ? [['Follow-ups set', on('follow'), null, true]] : []),
    ...(p.daily.test ? [['Speed tests', on('test'), p.daily.test, on('test') >= p.daily.test]] : []),
    ...(pace ? [['Knocks an hour', pace, L.dayPace(s), pace >= L.dayPace(s)]] : []),
    ['Time knocking', L.span(min), L.span(L.dayMinutes(s)), min >= L.dayMinutes(s)],
    ['First knock', first ? L.clockAt(first) : 'None', L.clock(s.goals.first), !!first && mins <= s.goals.first],
  ];
  return html`<main class="dayend ${how}">
    <p class="sand">Day ${s.day} of ${Math.max(s.day, s.goals.days)}</p>
    ${say.lines ? html`<h1 class="oath" aria-label=${say.lines.join(' ')}>${say.lines.map((x, i) => html`<span aria-hidden="true"><i style=${{ animationDelay: 0.15 + i * 0.28 + 's' }}>${x}</i></span>`)}</h1><span class="sweep" />${s.word ? html`<${Signature} d=${s.word.sign} label="Your signature" />` : null}`
    : html`<h1>${when(say.title)}</h1>`}
    ${say.good ? html`<p class="lead">${say.good}</p>` : null}
    <p class="lead">${when(say.text)}</p>
    <h2 class="every">${EVERY_DAY}</h2>
    <section class="card rows">${rows.map(([k, did, goal, ok]) => html`<div class="row"><span>${k}</span><b>${did}${goal === null ? null : html`<span class="of">${k === 'First knock' ? 'goal' : 'of'} ${goal}</span>`}${ok ? html`<span class="tick" role="img" aria-label="Goal reached"><${Icon} d="m5 13 4.5 4.5L19 7" size=18 w=3 /></span>` : html`<span class="tick" />`}</b></div>`)}</section>
    <div class="stack"><button class="main-btn" onClick=${last ? act.lastDay : act.nextDay}>${last ? 'See how the trip went' : `Get ready for day ${s.day + 1}`}</button>
      ${last ? html`<button class="plain-btn" onClick=${act.nextDay}>Add another day</button>` : null}
      <button class="plain-btn" onClick=${act.keepGoing}>I’m not done yet</button></div>
  </main>`;
}

// What the rep signed next to what they did.
function Finish({ s, p, act, own }) {
  const [sure, setSure] = useState(false), deals = L.count(s.taps, 'deal'), earned = deals * s.dealPay;
  const w = s.word ?? { commission: s.goals.commission, deals: p.trip.deal, days: s.goals.days, knocks: p.daily.knock, first: s.goals.first }, kept = earned >= w.commission;
  const rows = [['Commission', L.money(w.commission), L.money(earned)], ['Deals', w.deals, deals], ['Days', w.days, s.day], ['Doors a day', w.knocks, L.up(L.count(s.taps, 'knock') / s.day)], ...(w.first ? [['Days started by ' + L.clock(w.first), w.days, L.onTimeDays(s, w.first)]] : [])];
  return html`<main class="stack">
    <${Back} title="How this trip went" />
    <section class="card pad stack">
      <table class="versus"><thead><tr><td /><th>${s.word ? 'I signed' : 'Goal'}</th><th>I did</th></tr></thead><tbody>${rows.map(([k, a, b]) => html`<tr><th>${k}</th><td>${a}</td><td><b>${b}</b></td></tr>`)}</tbody></table>
      ${s.word ? html`<div class="ending"><${Signed} s=${s} /></div>` : null}
      <p class="sand">${kept ? 'You hit the number you signed for.' : deals ? `${many(deals, 'deal')} you didn’t have before this trip. Bring what worked to the next one.` : 'No deals yet. The doors you knocked still count toward the next trip.'}</p>
    </section>
    <button class="main-btn" onClick=${() => (sure ? act.reset() : setSure(true))}>${sure ? (own ? 'Tap again to end this trip' : 'Tap again to clear this trip') : 'End this trip'}</button>
    <button class="plain-btn" onClick=${() => go('')}>Keep knocking</button>
  </main>`;
}

function Goals({ s, p, act, net, own }) {
  const g = { ...s.goals, last: L.lastGoal(s) }, pace = L.dayPace(s), early = g.first - 60, [more, setMore] = useState(g.testsOn);
  const Step = (key, label, value, less = 'Lower', more = 'Raise') => html`<div class="row step"><span><span class="sand">${label}</span><span class="num">${value}</span></span>
    <span><button class="round" aria-label="${less} ${label.toLowerCase()}" disabled=${(key === 'tests' ? value : g[key]) <= L.LIMITS[key][1]} onClick=${() => act.step(key, -1)}><${Icon} d=${MINUS} size=20 w=3 /></button><button class="round" aria-label="${more} ${label.toLowerCase()}" disabled=${(key === 'tests' ? value : g[key]) >= L.LIMITS[key][2]} onClick=${() => act.step(key, 1)}><${Icon} d=${PLUS} size=20 w=3 /></button></span></div>`;
  const day = (v, k) => html`<div><b>${v}</b><span>${k}</span></div>`;
  return html`<main class="stack">
    ${s.started ? html`<${Back} title="Goals" />` : html`<div class="head"><h1>${own && s.rep ? s.rep + ', set your trip goals' : 'Set your trip goals'}</h1></div>`}
    <section class="card daily"><h2>Your daily goals</h2><div>
      ${day(L.money(p.money), 'commission')}${day(p.daily.deal, 'deals')}${day(p.daily.knock, 'knocks')}${day(L.clock(g.first), 'first knock')}${day(pace, 'an hour')}${g.testsOn ? day(p.daily.test, 'speed tests') : null}</div></section>
    ${s.started && s.word ? html`<section class="card pad stack"><h2>My Word</h2><${Word} w=${s.word} /><${Signed} s=${s} /></section>` : null}
    <h2 class="sect">For the whole trip</h2>
    <section class="card steps">${Step('commission', 'Commission', L.money(g.commission))}<div class="row step"><span><span class="sand">Deals to get there</span><span class="num">${p.trip.deal}</span></span></div>${Step('days', 'Knocking days', g.days)}</section>
    <section class="card extra">
      <button class="row" aria-expanded=${String(more)} onClick=${() => setMore(!more)}><span>Additional metrics<span class="sand">Optional</span></span><${Icon} d="m5 9 7 7 7-7" size=20 w=2.8 /></button>
      ${more ? html`<div><label class="row"><span>Set a speed test goal</span><input class="switch" type="checkbox" role="switch" checked=${g.testsOn} onChange=${(e) => act.testsOn(e.target.checked)} /></label>
        ${g.testsOn ? Step('tests', 'Speed tests', L.testGoal(s)) : null}</div>` : null}
    </section>
    <h2 class="sect">What it takes</h2>
    <section class="card pad stack">
      <div class="seg"><button aria-pressed=${String(!p.usingReal)} onClick=${() => act.useReal(false)}>Starting rate</button><button aria-pressed=${String(p.usingReal)} disabled=${p.real === null} onClick=${() => act.useReal(true)}>My real rate</button></div>
      ${p.usingReal ? html`<div><span class="sand">Close rate</span><div class="step num" style="padding:0;font-size:32px">${L.up(p.real)}%</div></div>` : Step('rate', 'Close rate', g.rate + '%')}
      <p class="note">${p.usingReal ? `${many(L.count(s.taps, 'deal'), 'deal')} from ${many(L.count(s.taps, 'knock'), 'knock')} this trip.` : p.real === null ? `Your real rate unlocks after ${L.REAL_RATE_KNOCKS} knocks and your first deal.` : `Your real rate so far is ${L.up(p.real)}%.`}</p>
      <p><b>About 1 deal every ${many(p.knocksPerDeal, 'knock')}. So ${many(p.daily.deal, 'deal')} a day takes about ${many(p.daily.knock, 'knock')}.</b></p>
    </section>
    <h2 class="sect">For each knocking day</h2>
    <section class="card steps">${Step('first', 'First knock by', L.clock(g.first), 'Earlier', 'Later')}${Step('last', 'Last knock by', L.clock(g.last), 'Earlier', 'Later')}</section>
    <section class="card pad stack">
      <div><span class="sand">Pace needed</span><div class="num" style="font-size:32px;line-height:38px">${pace}<span class="of" style="font-size:19px">knocks an hour</span></div></div>
      <p>That’s ${many(p.daily.knock, 'knock')} in ${L.span(L.dayMinutes(s))} of knocking, with an hour for breaks.</p>
      ${early >= L.LIMITS.first[1] ? html`<p><b>Start at ${L.clock(early)} and ${L.dayPace(s, early)} an hour gets you there.</b> Keep the ${pace} pace instead, and the extra hour is worth about ${L.money(L.hourWorth(s))} a day.</p>` : null}
    </section>
    <p class="note">A knocking day is at least 4 hours of knocking. A break of more than ${L.BREAK_MIN} minutes between taps doesn’t count.</p>
    <p class="note">${!own ? 'This version doesn’t save anything. Refreshing or closing the page clears the trip.' : net === 'waiting' ? 'No signal. Everything is safe on this phone and will save when you’re back online.' : net === 'saving' ? 'Saving' : 'Everything is saved.'}</p>
    ${s.started ? html`
      <button class="main-btn" onClick=${act.endDay}>End day ${s.day}</button>
      <button class="plain-btn" onClick=${() => { go('finish'); scrollTo(0, 0); }}>End this trip</button>`
    : html`<button class="main-btn start" onClick=${() => { go('word'); scrollTo(0, 0); }}>Next: give your word</button>`}
  </main>`;
}

const CASH = html`<svg viewBox="0 0 150 66"><rect x="2" y="2" width="146" height="62" rx="9" fill="#8FF0A4" stroke="#0E3B1D" stroke-width="4" /><circle cx="75" cy="33" r="21" fill="#F2FFE9" stroke="#0E3B1D" stroke-width="3" /><path d="M67 30v2M83 30v2M66 39c5 7 13 7 18 0" stroke="#0E3B1D" stroke-width="4" stroke-linecap="round" fill="none" /><path d="M14 16h18M14 50h18M118 16h18M118 50h18" stroke="#0E3B1D" stroke-width="5" stroke-linecap="round" /></svg>`;
const Bill = ({ name }) => html`<svg viewBox="0 0 600 256" role="img" aria-label="Hundred dollar bill">
<rect x="3" y="3" width="594" height="250" rx="22" fill="#8FF0A4" stroke="#0E3B1D" stroke-width="6"></rect>
<rect x="20" y="20" width="560" height="216" rx="12" fill="none" stroke="#0E3B1D" stroke-width="3"></rect>
<g fill="none" stroke="#3FB862" stroke-width="3" stroke-linecap="round">
<path d="M40 128c18-26 34-26 52 0s34 26 52 0 34-26 52 0"></path>
<path d="M404 128c18-26 34-26 52 0s34 26 52 0 34-26 52 0"></path>
<path d="M40 144c18-26 34-26 52 0s34 26 52 0 34-26 52 0"></path>
<path d="M404 144c18-26 34-26 52 0s34 26 52 0 34-26 52 0"></path>
</g>
<g fill="#0E3B1D" font-weight="800" font-size="60">
<text x="38" y="80">100</text><text x="562" y="80" text-anchor="end">100</text>
<text x="38" y="222">100</text><text x="562" y="222" text-anchor="end">100</text>
</g>
<ellipse cx="300" cy="112" rx="92" ry="98" fill="#F2FFE9" stroke="#0E3B1D" stroke-width="6"></ellipse>
<g stroke="#0E3B1D" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
<path d="M228 176c10-26 40-34 72-34s62 8 72 34c-18 22-44 34-72 34s-54-12-72-34z" fill="#FF9F43"></path>
<path d="M284 136v18c0 10 32 10 32 0v-18z" fill="#E9B48A"></path>
<path d="M256 88c0 40 18 62 44 62s44-22 44-62z" fill="#F6C9A0"></path>
<path d="M250 86c0-34 22-52 50-52s50 18 50 52z" fill="#2B2D33"></path>
<path d="M300 86h78c4-10-10-18-28-18" fill="#2B2D33"></path>
<path d="M281 103v4M320 103v4" stroke-width="8"></path>
<path d="M280 124c10 14 32 14 42-2z" fill="#fff"></path>
<path d="M302 104l-4 12h7" fill="none" stroke-width="4"></path>
</g>
<path d="M196 192h208l-12 20 12 20H196l12-20z" fill="#0E3B1D"></path>
<text x="300" y="223" text-anchor="middle" font-size="32" font-weight="800" fill="#8FF0A4" letter-spacing=${name.length > 13 ? 0 : 2} textLength=${name.length > 13 ? 186 : null} lengthAdjust="spacingAndGlyphs">${name}</text>
</svg>`;

function Party({ s, p, close }) {
  const n = L.count(s.taps, 'deal', s.day), left = p.daily.deal - n, rep = s.rep.trim();
  return html`<button class="party" aria-label="Deal logged. Close" onClick=${close}>
    ${Array.from({ length: 22 }, (_, i) => html`<span class="cash" style=${{ left: ((i * 21) % 97) - 12 + '%', width: 110 + ((i * 37) % 70) + 'px', animation: `${i % 2 ? 'washA' : 'washB'} ${1.3 + ((i * 13) % 9) / 10}s cubic-bezier(.35,.1,.7,.9) ${(i % 11) * 0.09}s backwards` }}>${CASH}</span>`)}
    <span class="bucks"><${Bill} name=${((rep || 'Rep') + ' bucks').toUpperCase()} /></span>
    <strong>Deal ${n}!</strong>
    <em>${L.money(n * s.dealPay)} today${left > 0 ? `, ${left} more to hit your goal` : '. Daily goal hit!'}</em></button>`;
}

const root = document.getElementById('app');
const token = new URLSearchParams(location.search).get('r');
const start = (saved, Sync) => render(html`<${App} saved=${saved} token=${token} Sync=${Sync} />`, root);
if (token) {
  const [{ connect }, { call }] = await Promise.all([import('./sync.js'), import('./api.js')]);
  start(null, { connect, call });
  navigator.serviceWorker?.register('sw.js').catch(() => {});
} else if (window.claude?.hot?.ready) window.claude.hot.ready((saved) => start(saved));
else start(window.claude?.hot?.data);
