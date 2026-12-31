// "My Word": the promise a rep signs, and the box they sign in.
import { html, useRef, useState } from './vendor/preact-htm.js';
import { money, clock } from './logic.js';

const many = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
export const Signature = ({ d, label }) => html`<svg class="sign" viewBox="0 0 320 120" role="img" aria-label=${label}><path pathLength="1" d=${d} /></svg>`;

export const Promise = ({ w, children }) => html`<div class="promise">
  <p>I’m going after <b>${money(w.commission)}</b> this trip.</p>
  <p>That’s <b>${many(w.deals, 'deal')}</b> over <b>${many(w.days, 'day')}</b>, and <b>${many(w.knocks, 'door')}</b> a day.</p>
  ${w.first ? html`<p>My first knock is by <b>${clock(w.first)}</b> every day.</p>` : null}
  ${children ?? (w.reason ? html`<p>I’m doing this for <b>${w.reason}</b>.</p>` : null)}
  <p>I won’t negotiate with myself at door 40.</p></div>`;

// onSign gets the drawing as a line, or '' while there is too little to count as a signature.
export function SignBox({ label, onSign }) {
  const [d, setD] = useState(''), line = useRef(''), down = useRef(false), box = useRef(null), length = useRef(0), at = useRef([0, 0]);
  const point = (e) => { const r = box.current.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * 320), Math.round(((e.clientY - r.top) / r.height) * 120)]; };
  const put = (letter, p) => { if (line.current.length < 19000) { line.current += letter + p.join(' '); at.current = p; setD(line.current); } };
  const start = (e) => { e.preventDefault(); box.current.setPointerCapture?.(e.pointerId); down.current = true; const p = point(e); put('M', p); put('L', p); };
  const move = (e) => { if (!down.current) return; const p = point(e), far = Math.hypot(p[0] - at.current[0], p[1] - at.current[1]); if (far >= 2) { length.current += far; put('L', p); } };
  const stop = () => { if (down.current) { down.current = false; onSign(length.current > 60 ? line.current : ''); } };
  const clear = () => { line.current = ''; length.current = 0; setD(''); onSign(''); };
  return html`<div class="signbox"><svg ref=${box} class="sign" viewBox="0 0 320 120" role="img" aria-label=${label} onPointerDown=${start} onPointerMove=${move} onPointerUp=${stop} onPointerCancel=${stop}>
      <path class="rule" d="M20 96H300" /><path d=${d} /></svg>
    <div class="row"><span class="sand">${label}</span><button type="button" class="link" disabled=${!d} onClick=${clear}>Clear</button></div></div>`;
}
