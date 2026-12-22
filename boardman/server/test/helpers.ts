import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../src/app';
import { hashPassword } from '../src/auth';
import { migrate, one, pool, tx } from '../src/db';
import { saveSettings } from '../src/settings';
import { sweep } from '../src/sweeper';
import { post, reconcile } from '../src/wallet';

export let app: FastifyInstance;
export async function setup() {
  const admin = new pg.Client({ connectionString: process.env.TEST_ADMIN_URL });
  await admin.connect();
  const name = new URL(process.env.DATABASE_URL!).pathname.slice(1);
  if (!(await admin.query('select 1 from pg_database where datname = $1', [name])).rowCount) await admin.query(`create database "${name}"`);
  await admin.end();
  await pool.query('drop schema public cascade; create schema public');
  await migrate(fileURLToPath(new URL('../migrations', import.meta.url)));
  app = await buildApp({ rateLimit: false });
  await saveSettings(pool, { staking_enabled: true, staking_countries: ['NG'], purchases_enabled: true, payment_providers: ['paystack', 'flutterwave'], daily_reward: 0 });
}
export async function teardown() { await app.close(); await pool.end(); }

let n = 0;
const pw = hashPassword('password123');
export interface TestUser { id: string; name: string; token: string }
export async function user(coins = 5000, over: Record<string, unknown> = {}): Promise<TestUser> {
  const name = `player${++n}`;
  const u = { country: 'NG', dob: '1990-01-01', kyc: 'verified', verified: true, ...over };
  const id = await tx(async (c) => {
    const r = (await one(c, `insert into users (email, password_hash, date_of_birth, country, kyc_status, email_verified_at) values ($1,$2,$3,$4,$5, case when $6 then now() end) returning id`,
      [`${name}@test.dev`, await pw, u.dob, u.country, u.kyc, u.verified]))!;
    await c.query('insert into profiles (user_id, username) values ($1,$2)', [r.id, name]);
    await c.query('insert into wallets (user_id) values ($1)', [r.id]);
    if (coins) await post(c, { userId: r.id, kind: 'bonus', available: coins, locked: 0, key: randomUUID() });
    return r.id as string;
  });
  const { token } = (await call(null, 'POST', '/auth/login', { email: `${name}@test.dev`, password: 'password123' })).body;
  await online(id);
  return { id, name, token };
}
export const online = (...ids: string[]) =>
  pool.query(`insert into presence (user_id, instance, seen_at) select unnest($1::uuid[]), '00000000-0000-0000-0000-000000000000', now() + interval '1 hour' on conflict (user_id, instance) do update set seen_at = excluded.seen_at`, [ids]);
export const offline = (id: string) => pool.query('delete from presence where user_id = $1', [id]);

export async function call(u: TestUser | null, method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const r = await app.inject({
    method: method as any, url: url.startsWith('/admin') ? url : `/api${url}`,
    headers: { ...(u ? { authorization: `Bearer ${u.token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    payload: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  let j: any;
  try { j = r.json(); } catch { j = r.body; }
  return { status: r.statusCode, body: j };
}
export async function ok(u: TestUser | null, method: string, url: string, body?: unknown) {
  const r = await call(u, method, url, body);
  if (r.status >= 300) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
export const balance = async (u: TestUser) => { const w = (await one(pool, 'select available, locked from wallets where user_id = $1', [u.id]))!; return [w.available, w.locked]; };
export const quietSweep = () => sweep((e, w) => { throw Object.assign(e as Error, { where: w }); });

/** Create, join and start a room without waiting for the countdown. */
export async function startRoom(players: TestUser[], over: Record<string, unknown> = {}) {
  const { id } = await ok(players[0], 'POST', '/rooms', { game: 'chess', visibility: 'public', seats: players.length, stake: 0, ...over });
  for (const p of players.slice(1)) {
    await ok(p, 'POST', `/rooms/${id}/join`, {});
    await ok(p, 'POST', `/rooms/${id}/ready`, { ready: true });
  }
  await quietSweep();
  await pool.query('update boardrooms set starts_at = now() where id = $1', [id]);
  await quietSweep();
  return id as string;
}
export const view = (u: TestUser, id: string) => ok(u, 'GET', `/rooms/${id}`);
export async function move(u: TestUser, id: string, m: unknown) {
  const v = await view(u, id);
  return call(u, 'POST', `/rooms/${id}/move`, { version: v.session.version, move: m });
}
/** Players ordered by game seat. */
export async function bySeat(players: TestUser[], id: string) {
  const v = await view(players[0], id);
  return v.session.players.map((p: any) => players.find((x) => x.id === p.userId)!) as TestUser[];
}
export async function foolsMate(players: TestUser[], id: string) {
  const s = await bySeat(players, id);
  for (const [i, m] of ['f2f3', 'e7e5', 'g2g4', 'd8h4'].entries()) {
    const r = await move(s[i % 2], id, { type: 'move', from: m.slice(0, 2), to: m.slice(2, 4) });
    if (r.status !== 200) throw new Error(JSON.stringify(r));
  }
  return { winner: s[1], loser: s[0] };
}
export const books = () => reconcile(pool);
