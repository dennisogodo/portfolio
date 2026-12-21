import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from './config';

// Boardcoin amounts are bigint in the database and stay far below 2^53.
pg.types.setTypeParser(20, (v) => {
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error('bigint out of range');
  return n;
});
pg.types.setTypeParser(1082, (v) => v); // dates stay as YYYY-MM-DD

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: Number(process.env.DATABASE_POOL ?? 15),
  ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined,
});
pool.on('error', (e) => console.error('idle database client error', e.message));

export type Db = pg.Pool | pg.PoolClient;
export type Tx = pg.PoolClient;

export async function rows<T = any>(db: Db, sql: string, args: unknown[] = []): Promise<T[]> {
  return (await db.query(sql, args)).rows as T[];
}
export async function one<T = any>(db: Db, sql: string, args: unknown[] = []): Promise<T | undefined> {
  return (await db.query(sql, args)).rows[0] as T | undefined;
}

/** Run in a transaction. Deadlocks and serialisation failures are retried. */
export async function tx<T>(fn: (c: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      const out = await fn(c);
      await c.query('commit');
      return out;
    } catch (e: any) {
      await c.query('rollback').catch(() => {});
      if ((e.code === '40P01' || e.code === '40001') && attempt < 3) continue;
      throw e;
    } finally {
      c.release();
    }
  }
}

export async function migrate(dir: string | URL): Promise<string[]> {
  const applied: string[] = [];
  const c = await pool.connect();
  try {
    await c.query('select pg_advisory_lock(727001)');
    await c.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
    const done = new Set((await rows(c, 'select name from schema_migrations')).map((r) => r.name));
    const base = typeof dir === 'string' ? new URL(`file://${dir}/`) : dir;
    for (const name of (await readdir(base)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      await c.query('begin');
      try {
        await c.query(await readFile(new URL(name, base), 'utf8'));
        await c.query('insert into schema_migrations (name) values ($1)', [name]);
        await c.query('commit');
      } catch (e) {
        await c.query('rollback');
        throw e;
      }
      applied.push(name);
    }
    return applied;
  } finally {
    await c.query('select pg_advisory_unlock(727001)').catch(() => {});
    c.release();
  }
}

/** Queue a real-time event. Postgres delivers it to every server instance when the transaction commits. */
export async function emit(db: Db, event: { room?: string; user?: string; msg?: unknown }): Promise<void> {
  await db.query(`select pg_notify('boardman', $1)`, [JSON.stringify(event)]);
}

export async function notifyUser(db: Db, userId: string, kind: string, title: string, body = '', data: Record<string, unknown> = {}) {
  await db.query('insert into notifications (user_id, kind, title, body, data) values ($1,$2,$3,$4,$5)', [userId, kind, title, body, data]);
  await emit(db, { user: userId, msg: { t: 'notification', kind, title, body, data } });
}

export async function audit(db: Db, actor: string | null, action: string, target: string | null, details: unknown = {}, ip: string | null = null) {
  await db.query('insert into audit_logs (actor, action, target, details, ip) values ($1,$2,$3,$4,$5)', [actor, action, target, details, ip]);
}

export const ONLINE = (userExpr: string) =>
  `exists (select 1 from presence pr where pr.user_id = ${userExpr} and pr.seen_at > now() - interval '25 seconds')`;
