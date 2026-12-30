// Runs the whole app on this computer with a throwaway database. Prints a manager setup link. npm run try
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { openDb } from './db.js';

const root = new URL('..', import.meta.url).pathname, port = Number(process.env.PORT || 8080);
const { call, allowSetup } = await openDb();
await allowSetup('try');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname, send = (code, type, body) => { r.writeHead(code, { 'Content-Type': type }); r.end(body); };
  if (path.startsWith('/rest/v1/rpc/')) {
    let body = ''; for await (const part of q) body += part;
    try { return send(200, 'application/json', JSON.stringify(await call(path.slice(13).replace(/\W/g, ''), JSON.parse(body)) ?? null)); } catch (e) { return send(400, 'application/json', JSON.stringify({ message: e.message })); }
  }
  if (path === '/js/config.js') return send(200, 'text/javascript', `export const URL_BASE = location.origin, KEY = 'local';`);
  const file = normalize(path.endsWith('/') ? path + 'index.html' : path);
  try { send(200, types[extname(file)] ?? 'text/plain', await readFile(join(root, file))); } catch { send(404, 'text/plain', 'Not found'); }
}).listen(port, () => console.log(`http://localhost:${port}/manager.html#setup=try`));
