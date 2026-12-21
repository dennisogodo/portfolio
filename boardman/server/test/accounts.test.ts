import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { outbox } from '../src/auth';
import { one, pool } from '../src/db';
import { balance, books, call, ok, setup, teardown, user } from './helpers';

beforeAll(setup);
afterAll(teardown);
afterEach(() => vi.unstubAllGlobals());
const lastCode = () => outbox.at(-1)!.text.match(/\d{6}/)![0];

describe('accounts', () => {
  const reg = { email: 'New@Example.com', password: 'longenough', username: 'newbie', dateOfBirth: '1999-02-03', country: 'NG' };
  it('registers, verifies, resets a password and signs other devices out', async () => {
    const r = await ok(null, 'POST', '/auth/register', reg);
    const u = { id: r.userId, name: 'newbie', token: r.token };
    expect(await ok(u, 'GET', '/me')).toMatchObject({ username: 'newbie', verified: false, available: 0 });
    expect((await ok(u, 'GET', '/me')).playerId).toMatch(/^BM-\d{6}$/);
    expect((await call(u, 'POST', '/auth/verify', { code: '000000' })).status).toBe(400);
    await ok(u, 'POST', '/auth/verify', { code: lastCode() });
    expect((await ok(u, 'GET', '/me')).verified).toBe(true);
    await ok(null, 'POST', '/auth/forgot', { email: 'new@example.com' });
    await expect.poll(() => outbox.at(-1)!.subject).toContain('Reset');
    await ok(null, 'POST', '/auth/reset', { email: 'new@example.com', code: lastCode(), password: 'brandnewpass' });
    expect((await call(u, 'GET', '/me')).status).toBe(401);
    expect((await call(null, 'POST', '/auth/login', { email: reg.email, password: reg.password })).status).toBe(401);
    await ok(null, 'POST', '/auth/login', { email: reg.email, password: 'brandnewpass' });
  });
  it('rejects duplicates, bad input and children', async () => {
    expect((await call(null, 'POST', '/auth/register', { ...reg, username: 'other' })).body.error).toBe('email_taken');
    expect((await call(null, 'POST', '/auth/register', { ...reg, email: 'x@y.zz', username: 'NEWBIE' })).body.error).toBe('username_taken');
    expect((await call(null, 'POST', '/auth/register', { ...reg, email: 'x@y.zz', username: 'kid', dateOfBirth: `${new Date().getUTCFullYear() - 10}-01-01` })).body.error).toBe('age');
    expect((await call(null, 'GET', '/me')).status).toBe(401);
  });
  it('locks a code after five wrong guesses', async () => {
    const r = await ok(null, 'POST', '/auth/register', { ...reg, email: 'guess@example.com', username: 'guesser' });
    const u = { id: r.userId, name: '', token: r.token };
    const good = lastCode();
    for (let i = 0; i < 5; i++) await call(u, 'POST', '/auth/verify', { code: good === '111111' ? '222222' : '111111' });
    expect((await call(u, 'POST', '/auth/verify', { code: good })).status).toBe(400);
  });
  it('handles friends and hides private fields', async () => {
    const [a, b] = [await user(), await user()];
    await ok(a, 'POST', `/friends/${b.id}`, {});
    expect((await ok(b, 'GET', '/friends'))[0]).toMatchObject({ username: a.name, friendship: 'pending', requestedByMe: false });
    await ok(b, 'POST', `/friends/${a.id}`, {});
    expect((await ok(a, 'GET', '/friends'))[0].friendship).toBe('accepted');
    expect(JSON.stringify(await ok(a, 'GET', `/players/${b.id}`))).not.toMatch(/email|@test|country|birth/i);
  });
  it('checks avatar contents, not just the header', async () => {
    const a = await user();
    expect((await call(a, 'PUT', '/me/avatar', '<script>', { 'content-type': 'image/png' })).status).toBe(400);
  });
});

describe('rate limits', () => {
  it('count per account, and per address for anyone without a valid session', async () => {
    const limited = await buildApp();
    const [a, b] = [await user(), await user()];
    const hit = (token: string) => limited.inject({ method: 'GET', url: '/api/players?q=zz', headers: { authorization: `Bearer ${token}` } }).then((r) => r.statusCode);
    for (let i = 0; i < 300; i++) await hit(a.token);
    expect(await hit(a.token)).toBe(429);
    expect(await hit(b.token)).toBe(200);
    for (let i = 0; i < 300; i++) await hit(`fake${i}`);
    expect(await hit('another-fake')).toBe(429);
    await limited.close();
  });
});

describe('payments', () => {
  const pkg = async () => (await one(pool, `update boardcoin_packages set price_minor = 150000, currency = 'NGN' where name = 'Bronze' returning id`))!.id;
  const provider = (over: Record<string, unknown> = {}) => {
    const f = vi.fn(async (url: string, init: any) => new Response(JSON.stringify({ data: String(url).includes('initialize')
      ? { authorization_url: 'https://checkout.paystack.com/x' } : { status: 'success', amount: 150000, currency: 'NGN', id: 77, ...over } })));
    vi.stubGlobal('fetch', f);
    return f;
  };
  const hook = (reference: string, secret = 'sk_test_unit') => {
    const body = JSON.stringify({ event: 'charge.success', data: { reference } });
    return call(null, 'POST', '/webhooks/paystack', body, { 'x-paystack-signature': createHmac('sha512', secret).update(body).digest('hex') });
  };
  it('credits once, after a signed webhook and a provider check', async () => {
    const u = await user(0);
    provider();
    const p = await ok(u, 'POST', '/payments', { packageId: await pkg(), provider: 'paystack' });
    expect(p.checkoutUrl).toContain('paystack');
    expect(await balance(u)).toEqual([0, 0]);
    expect((await hook(p.reference, 'forged')).status).toBe(401);
    expect(await balance(u)).toEqual([0, 0]);
    const r = await Promise.all([hook(p.reference), hook(p.reference), hook(p.reference), call(u, 'POST', `/payments/${p.reference}/check`, {})]);
    expect(r.every((x) => x.status === 200)).toBe(true);
    expect(await balance(u)).toEqual([1000, 0]);
    expect((await ok(u, 'GET', '/payments'))[0]).toMatchObject({ status: 'paid', amountMinor: 150000 });
    expect((await books()).ok).toBe(true);
  });
  it('does not credit the wrong amount or an unpaid reference', async () => {
    const u = await user(0);
    const id = await pkg();
    provider({ amount: 100 });
    const p = await ok(u, 'POST', '/payments', { packageId: id, provider: 'paystack' });
    expect((await hook(p.reference)).body.outcome).toBe('mismatch');
    provider({ status: 'abandoned' });
    const q = await ok(u, 'POST', '/payments', { packageId: id, provider: 'paystack' });
    expect((await ok(u, 'POST', `/payments/${q.reference}/check`, {})).status).toBe('pending');
    expect(await balance(u)).toEqual([0, 0]);
  });
  it('supports Flutterwave amounts and its secret hash', async () => {
    const u = await user(0);
    vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify({ data: url.endsWith('/payments') ? { link: 'https://flw' } : { status: 'successful', amount: 1500, currency: 'NGN', id: 5 } })));
    const p = await ok(u, 'POST', '/payments', { packageId: await pkg(), provider: 'flutterwave' });
    const body = JSON.stringify({ event: 'charge.completed', data: { tx_ref: p.reference } });
    expect((await call(null, 'POST', '/webhooks/flutterwave', body, { 'verif-hash': 'nope' })).status).toBe(401);
    expect((await call(null, 'POST', '/webhooks/flutterwave', body, { 'verif-hash': 'flw_hash' })).body.outcome).toBe('paid');
    expect(await balance(u)).toEqual([1000, 0]);
  });
  it('will not sell a package without a price', async () => {
    const gold = (await one(pool, `select id from boardcoin_packages where name = 'Gold'`))!.id;
    expect((await call(await user(0), 'POST', '/payments', { packageId: gold, provider: 'paystack' })).body.message).toContain('no price');
  });
});

describe('administration', () => {
  it('separates roles and logs every change', async () => {
    const [plain, support, owner, target] = [await user(), await user(), await user(), await user()];
    await pool.query(`insert into admin_users values ($1,'support'), ($2,'owner')`, [support.id, owner.id]);
    expect((await call(plain, 'GET', '/admin/api/users')).status).toBe(403);
    expect((await call(null, 'GET', '/admin/api/users')).status).toBe(401);
    expect((await call(support, 'GET', '/admin/api/users')).status).toBe(200);
    expect((await call(support, 'PATCH', '/admin/api/settings', { commission_bps: 0 })).status).toBe(403);
    expect((await call(owner, 'PATCH', '/admin/api/settings', { commission_bps: 9999 })).status).toBe(400);
    await ok(owner, 'PATCH', '/admin/api/settings', { commission_bps: 1500 });
    const key = '11111111-1111-4111-8111-111111111111';
    for (let i = 0; i < 2; i++) await ok(owner, 'POST', `/admin/api/users/${target.id}/adjust`, { amount: 250, reason: 'goodwill credit', key });
    expect(await balance(target)).toEqual([5250, 0]);
    await ok(owner, 'PATCH', `/admin/api/users/${target.id}`, { status: 'suspended', reason: 'testing' });
    expect((await call(target, 'GET', '/me')).status).toBe(401);
    const log = await ok(owner, 'GET', '/admin/api/audit');
    expect(log.map((l: any) => l.action)).toEqual(expect.arrayContaining(['settings.update', 'wallet.adjust', 'user.update']));
    for (const p of ['overview', 'transactions', 'payments', 'reconcile', 'packages', 'rooms', 'reports', 'flags', 'revenue', 'games', 'settings', 'admins']) await ok(owner, 'GET', `/admin/api/${p}`);
  });
  it('lets an owner rename a game', async () => {
    const owner = await user();
    await pool.query(`insert into admin_users values ($1,'owner')`, [owner.id]);
    const g = (await ok(owner, 'GET', '/admin/api/games')).find((x: any) => x.id === 'scrabble');
    await ok(owner, 'PUT', '/admin/api/games/scrabble', { ...g, name: 'Word Duel' });
    expect((await ok(owner, 'GET', '/games')).find((x: any) => x.id === 'scrabble').name).toBe('Word Duel');
    await ok(owner, 'PUT', '/admin/api/games/scrabble', g);
  });
});
