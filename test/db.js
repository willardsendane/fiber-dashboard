// A throwaway Postgres in memory with the real migration applied. call() runs as the web role, like the app does.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

export async function openDb() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create role anon; create role authenticated; create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to anon;`);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const as = async (sql, args = []) => { await db.exec('set role anon'); try { return (await db.query(sql, args)).rows; } finally { await db.exec('reset role'); } };
  let line = Promise.resolve();
  const call = (fn, args) => (line = line.catch(() => {}).then(async () => {
    const keys = Object.keys(args);
    return (await as(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as out`, keys.map((k) => args[k])))[0].out;
  }));
  const allowSetup = (code) => db.query(`update private.manager set setup_hash = sha256(convert_to($1, 'UTF8')), setup_until = now() + interval '7 days'`, [code]);
  return { db, as, call, allowSetup };
}
