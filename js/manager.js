// The manager's page: reps, commission per deal, personal links. Every call needs a signed-in session.
import { html, render, useState, useEffect } from './vendor/preact-htm.js';
import { call } from './api.js';
import { Promise as Word, Signature, SignBox } from './word.js';
import { money, newState, up } from './logic.js';

const KEY = 'manager-session', many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const linkFor = (r) => new URL('./?r=' + r.token, location.href).href;
const trouble = (e) => e.status ? 'The app hit an error, not your connection. Tell whoever looks after it that this says ' + e.message + '.' : 'That didn’t go through. Check your connection and try again.';
const ago = (ms) => { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + 'h ago' : many(Math.floor(m / 1440), 'day') + ' ago'; };

function App() {
  const [session, setSession] = useState(() => localStorage.getItem(KEY)), [code, setCode] = useState(() => location.hash.startsWith('#setup=') ? location.hash.slice(7) : '');
  const enter = (x) => { localStorage.setItem(KEY, x); history.replaceState(null, '', location.pathname); setCode(''); setSession(x); };
  const leave = () => { localStorage.removeItem(KEY); setSession(null); };
  return code ? html`<${Door} code=${code} enter=${enter} />` : session ? html`<${Reps} session=${session} leave=${leave} />` : html`<${Door} enter=${enter} />`;
}

function Door({ code, enter }) {
  const [say, setSay] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); hideKeyboard();
    const pass = new FormData(e.target).get('password');
    if (code && pass.length < 10) return setSay('Use at least 10 characters.');
    setBusy(true); setSay('');
    try {
      if (code) { const x = await call('portal_setup', { p_code: code, p_password: pass }); if (x) return enter(x); setSay('This setup link was already used or has expired.'); }
      else { const r = await call('portal_login', { p_password: pass }); if (r.session) return enter(r.session); setSay(r.error === 'wait' ? 'Too many wrong tries. Wait 15 minutes, then try again.' : 'That password isn’t right.'); }
    } catch (e) { setSay(trouble(e)); }
    setBusy(false);
  };
  return html`<main><form class="stack" onSubmit=${submit}>
    <div class="head"><h1>${code ? 'Choose your password' : 'Manager sign in'}</h1></div>
    <label class="card field">Password<input name="password" type="password" maxlength="72" autocomplete=${code ? 'new-password' : 'current-password'} required /></label>
    ${code ? html`<p class="note">At least 10 characters. You’ll use it to open this page from any device.</p>` : null}
    <p class="note" role="alert">${say}</p>
    <button class="main-btn" disabled=${busy}>${code ? 'Save password' : 'Sign in'}</button></form></main>`;
}

function Reps({ session, leave }) {
  const [reps, setReps] = useState(null), [open, setOpen] = useState(''), [say, setSay] = useState('');
  // Runs a change, then loads the list again. True when it worked.
  const send = async (fn, args) => {
    try {
      if (fn && !(await call(fn, { p_session: session, ...args }))) { leave(); return false; }
      const list = await call('portal_reps', { p_session: session });
      if (!list) { leave(); return false; }
      setReps(list); setSay(''); return true;
    } catch (e) { setSay(trouble(e)); return false; }
  };
  useEffect(() => { send(); const f = () => document.visibilityState === 'visible' && send(); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  const save = (r, change) => send('portal_save_rep', { p_id: r.id, p_name: r.name, p_deal_pay: r.dealPay, p_active: r.active, ...change });
  const on = reps?.filter((r) => r.active), off = reps?.filter((r) => !r.active);
  return html`<main class="stack">
    <div class="head"><h1>Your reps</h1></div>
    <p class="note" role="alert">${say || (reps ? 'Each rep only ever sees their own numbers.' : 'Loading')}</p>
    ${on?.map((r) => html`<${Rep} key=${r.id} r=${r} open=${open === r.id} toggle=${() => setOpen(open === r.id ? '' : r.id)} save=${save} back=${(trip, sign) => send('portal_countersign', { p_trip: trip, p_sign: sign })} renew=${() => send('portal_new_link', { p_id: r.id })} />`)}
    ${reps ? html`<${Add} first=${!on.length} add=${(name, pay) => send('portal_save_rep', { p_id: null, p_name: name, p_deal_pay: pay, p_active: true })} />` : null}
    ${off?.length ? html`<h2 class="sect">Removed</h2><section class="card rows">${off.map((r) => html`<div class="row"><span>${r.name}</span><button class="link" onClick=${() => save(r, { p_active: true })}>Bring back</button></div>`)}</section>` : null}
    <button class="plain-btn" onClick=${() => { call('portal_logout', { p_session: session }).catch(() => {}); leave(); }}>Sign out</button>
  </main>`;
}

const hideKeyboard = () => document.activeElement?.blur();
const pay = (form) => { const n = Number(form.get('pay')); return Number.isInteger(n) && n >= 1 && n <= 10000 ? n : 0; };
const Fields = ({ name, dealPay }) => html`<label class="field">Name<input name="name" autocomplete="off" maxlength="40" value=${name} required /></label>
  <label class="field">Commission per deal, in dollars<input name="pay" type="number" inputmode="numeric" min="1" max="10000" step="1" value=${dealPay} required /></label>`;

function Rep({ r, open, toggle, save, renew, back }) {
  const [done, setDone] = useState(''), [sure, setSure] = useState(''), [sign, setSign] = useState(''), t = r.trip;
  const submit = async (e) => {
    e.preventDefault(); hideKeyboard();
    const f = new FormData(e.target), name = f.get('name').trim(), n = pay(f);
    if (name && n && (await save(r, { p_name: name, p_deal_pay: n }))) setDone('Saved');
  };
  const copy = async () => { try { await navigator.clipboard.writeText(linkFor(r)); setDone('Link copied'); } catch { setDone('Copy it from the box below'); } };
  const twice = (what, go) => () => { if (sure !== what) return setSure(what); setSure(''); go(); };
  return html`<section class="card rep">
    <button class="row" aria-expanded=${String(open)} onClick=${toggle}>
      <span><b>${r.name}</b><span class="sand">${t ? `Day ${t.day} of ${Math.max(t.day, t.days)}. ${many(t.todayDeals, 'deal')} and ${many(t.todayKnocks, 'knock')} that day.` : 'No trip going'}</span></span>
      <span class="num">${money(r.dealPay)}<span class="of">a deal</span></span></button>
    ${open ? html`<div class="stack">
      ${t ? html`<p class="note">This trip: ${money(t.deals * r.dealPay)} of ${money(t.goal)}, ${t.deals} of ${many(up(t.goal / r.dealPay), 'deal')}, ${many(t.knocks, 'knock')}.${t.lastTap ? ` Last tap ${ago(t.lastTap)}.` : ''}</p>` : null}
      ${t?.word ? html`<div class="promised stack"><h2>${r.name}’s word</h2><${Word} w=${t.word} /><${Signature} d=${t.word.sign} label="${r.name}’s signature" />
        ${t.countersign ? html`<div class="counter"><p>I’ve got your back.</p><${Signature} d=${t.countersign} label="Your signature" /></div>`
        : html`<p>Sign under it, and ${r.name} will see “I’ve got your back.”</p><${SignBox} label="Your signature" onSign=${setSign} /><button class="plain-btn raised" disabled=${!sign} onClick=${() => back(t.id, sign)}>Sign it</button>`}</div>` : null}
      <button class="main-btn" onClick=${copy}>Copy ${r.name}’s link</button>
      <input class="copybox" readonly aria-label="${r.name}’s link" value=${linkFor(r)} onFocus=${(e) => e.target.select()} />
      <form class="stack" onSubmit=${submit}><${Fields} name=${r.name} dealPay=${r.dealPay} /><button class="plain-btn raised">Save changes</button></form>
      <p class="note" role="status">${done}</p>
      <div class="row"><button class="link" onClick=${twice('link', async () => { if (await renew()) setDone('New link made. The old one is off.'); })}>${sure === 'link' ? 'Tap again to replace the link' : 'Make a new link'}</button>
        <button class="link" onClick=${twice('off', () => save(r, { p_active: false }))}>${sure === 'off' ? 'Tap again to remove' : 'Remove rep'}</button></div>
    </div>` : null}</section>`;
}

function Add({ add, first }) {
  const [open, setOpen] = useState(first);
  const submit = async (e) => { e.preventDefault(); hideKeyboard(); const f = new FormData(e.target), name = f.get('name').trim(), n = pay(f); if (name && n && (await add(name, n))) setOpen(false); };
  return open ? html`<form class="card pad stack" onSubmit=${submit}><h2>Add a rep</h2><${Fields} name="" dealPay=${newState().dealPay} /><button class="main-btn">Add rep</button></form>`
    : html`<button class="main-btn" onClick=${() => setOpen(true)}>Add a rep</button>`;
}

render(html`<${App} />`, document.getElementById('app'));
