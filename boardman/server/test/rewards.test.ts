import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { one, pool, tx } from '../src/db';
import { eraOf, rewardFor, rewardPlay } from '../src/rewards';
import { saveSettings } from '../src/settings';
import { balance, bySeat, books, move, ok, setup, startRoom, teardown, user } from './helpers';

const ROOM = '00000000-0000-0000-0000-000000000001';
const pay = (id: string, moves = 10) => tx((c) => rewardPlay(c, id, ROOM, moves));
beforeAll(async () => { await setup(); await saveSettings(pool, { daily_reward: 20 }); });
afterAll(teardown);
afterEach(async () => { const b = await books(); if (!b.ok) throw new Error(JSON.stringify(b)); });

describe('daily play rewards', () => {
  it('climbs to double on day 7 and halves each era', () => {
    expect([1, 2, 7, 30].map((d) => rewardFor(20, d))).toEqual([20, 23, 40, 40]);
    const s = { daily_reward: 20, era_size: 1000 };
    expect([0, 999, 1000, 2000, 50000].map((n) => eraOf(n, s).base)).toEqual([20, 20, 10, 5, 1]);
    expect(eraOf(0, { ...s, daily_reward: 0 }).base).toBe(0);
  });
  it('pays once a day, even when two games finish together', async () => {
    const u = await user(0);
    await Promise.all([pay(u.id), pay(u.id), pay(u.id)]);
    expect(await balance(u)).toEqual([20, 0]);
    expect(await ok(u, 'GET', '/boardcoin')).toMatchObject({ today: 20, streak: 1, next: 23, rank: { name: 'Pawn', earned: 20 } });
  });
  it('continues yesterday\'s streak and forgets an older one', async () => {
    const [a, b] = [await user(0), await user(0)];
    for (const [u, ago] of [[a, 1], [b, 2]] as const) await pool.query(`insert into play_rewards (user_id, day, amount, streak, era, room_id) values ($1, (now() at time zone 'utc')::date - $2::int, 1, 6, 1, $3)`, [u.id, ago, ROOM]);
    await pay(a.id); await pay(b.id);
    expect((await balance(a))[0]).toBe(40);
    expect((await balance(b))[0]).toBe(20);
  });
  it('pays nothing for a very short game or an unconfirmed account', async () => {
    const [a, b] = [await user(0), await user(0, { verified: false })];
    await pay(a.id, 5); await pay(b.id);
    expect([(await balance(a))[0], (await balance(b))[0]]).toEqual([0, 0]);
  });
  it('pays the player who stays, not the one who resigns', async () => {
    const [a, b] = [await user(0), await user(0)];
    const id = await startRoom([a, b], {});
    const [w, k] = await bySeat([a, b], id);
    for (const [p, from, to] of [[w, 'e2', 'e4'], [k, 'e7', 'e5'], [w, 'g1', 'f3'], [k, 'b8', 'c6'], [w, 'f1', 'c4'], [k, 'g8', 'f6']] as const) await move(p, id, { type: 'move', from, to });
    await ok(w, 'POST', `/rooms/${id}/resign`, {});
    expect([(await balance(k))[0], (await balance(w))[0]]).toEqual([20, 0]);
  });
  it('keeps the news list and hides the teaser when it is off', async () => {
    const u = await user(0);
    await ok(u, 'PUT', '/boardcoin/news', { on: true });
    expect((await ok(u, 'GET', '/boardcoin')).teaser.listed).toBe(true);
    const [owner, other] = [await user(0), await user(0)];
    await pool.query(`insert into admin_users values ($1,'owner')`, [owner.id]);
    await ok(owner, 'POST', '/admin/api/broadcast', { title: 'Boardcoin news', body: '', listOnly: true });
    const got = async (x: typeof u) => (await ok(x, 'GET', '/notifications')).some((m: any) => m.title === 'Boardcoin news');
    expect([await got(u), await got(other)]).toEqual([true, false]);
    await saveSettings(pool, { teaser_enabled: false });
    expect((await ok(u, 'GET', '/boardcoin')).teaser).toBeNull();
    expect((await one(pool, 'select count(*)::int as n from news_list'))!.n).toBe(1);
  });
});
