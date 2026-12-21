import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import { config } from './config';
import { one, pool, type Db, type Tx } from './db';
import { ApiError, bad } from './errors';

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, SCRYPT, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(pw, salt)).toString('base64')}`;
}
const DUMMY = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
export async function checkPassword(pw: string, stored = DUMMY) {
  const [, salt, key] = stored.split('$');
  return timingSafeEqual(await derive(pw, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'));
}

const sha = (v: string) => createHash('sha256').update(v).digest();
const SESSION_DAYS = 30;

export async function newSession(db: Db, userId: string) {
  const token = randomBytes(32).toString('base64url');
  await db.query(`insert into auth_sessions (token_hash, user_id, expires_at) values ($1,$2, now() + make_interval(days => $3))`, [sha(token), userId, SESSION_DAYS]);
  return token;
}
export interface AuthUser { id: string; status: string; country: string; email: string; sessionCreated: Date; verified: boolean }
export async function userForToken(token: string | undefined): Promise<AuthUser | null> {
  if (!token || token.length > 100) return null;
  const u = await one(pool, `select u.id, u.status, u.country, u.email, s.created_at as "sessionCreated", u.email_verified_at is not null as verified
    from auth_sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()`, [sha(token)]);
  return u && u.status !== 'suspended' ? u : null;
}
export const endSession = (token: string) => pool.query('delete from auth_sessions where token_hash = $1', [sha(token)]);

/** Creates a six-digit code. Returns null if one was sent within the last minute. */
export async function issueCode(db: Db, userId: string, purpose: 'verify' | 'reset') {
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const r = await one(db, `insert into email_codes (user_id, purpose, code_hash, expires_at) values ($1,$2,$3, now() + interval '15 minutes')
    on conflict (user_id, purpose) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = now()
      where email_codes.sent_at < now() - interval '60 seconds' returning 1 as ok`, [userId, purpose, sha(`${userId}:${purpose}:${code}`)]);
  return r ? code : null;
}
/** Throws on a wrong code. Uses the pool for the attempt counter so a rollback cannot reset it. */
export async function useCode(c: Tx, userId: string, purpose: 'verify' | 'reset', code: string) {
  const r = await one(pool, `update email_codes set attempts = attempts + 1 where user_id = $1 and purpose = $2 and expires_at > now() and attempts < 5 returning code_hash`, [userId, purpose]);
  if (!r || !timingSafeEqual(r.code_hash, sha(`${userId}:${purpose}:${code}`))) throw bad('That code is wrong or has expired', 'bad_code');
  await c.query('delete from email_codes where user_id = $1 and purpose = $2', [userId, purpose]);
}

const mailer = config.smtpUrl ? nodemailer.createTransport(config.smtpUrl) : null;
export const outbox: { to: string; subject: string; text: string }[] = []; // development and tests only
export async function sendMail(to: string, subject: string, text: string) {
  if (mailer) { await mailer.sendMail({ from: config.mailFrom, to, subject, text }); return; }
  if (config.production) throw new ApiError(503, 'mail_unavailable', 'Email is not configured on this server');
  outbox.push({ to, subject, text });
  console.log(`[mail not configured] ${subject}: ${text}`);
}
export const sendCode = (to: string, purpose: 'verify' | 'reset', code: string) =>
  sendMail(to, purpose === 'verify' ? 'Confirm your Boardman email' : 'Reset your Boardman password',
    `Your Boardman code is ${code}. It expires in 15 minutes. If you did not ask for it, ignore this message.`);
