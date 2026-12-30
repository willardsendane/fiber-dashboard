import { URL_BASE, KEY } from './config.js';

export async function call(fn, args) {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(args), signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Object.assign(new Error(`${fn}: ${r.status}`), { status: r.status });
  return r.status === 204 ? null : r.json();
}
