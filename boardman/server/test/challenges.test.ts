import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { one, pool, rows } from '../src/db';
import { saveSettings } from '../src/settings';
import { splitPool } from '../src/wallet';
import { balance, books, bySeat, call, foolsMate, move, offline, ok, quietSweep, setup, startRoom, teardown, user, view } from './helpers';

beforeAll(setup);
afterAll(teardown);
// Whatever a test does, the ledger must still add up afterwards.
afterEach(async () => { const b = await books(); if (!b.ok) throw new Error(JSON.stringify(b)); });

describe('staked challenges', () => {
  it('pays 1,800 from a 2,000 pool and records 200 commission', async () => {
    const [a, b] = [await user(), await user()];
    const id = await startRoom([a, b], { stake: 1000 });
    expect(await balance(a)).toEqual([4000, 1000]);
    const v = await view(a, id);
    expect([v.pool, v.prize]).toEqual([2000, 1800]);
    const { winner, loser } = await foolsMate([a, b], id);
    expect(await balance(winner)).toEqual([5800, 0]);
    expect(await balance(loser)).toEqual([4000, 0]);
    expect(await one(pool, 'select pool, amount from platform_commissions where room_id = $1', [id])).toEqual({ pool: 2000, amount: 200 });
    const tx = await ok(winner, 'GET', '/wallet/transactions');
    expect(tx[0]).toMatchObject({ kind: 'winnings', available: 1800, commission: 200 });
  });
  it('keeps the commission agreed when the challenge was created', async () => {
    const [a, b] = [await user(), await user()];
    const { id } = await ok(a, 'POST', '/rooms', { game: 'chess', visibility: 'public', seats: 2, stake: 1000 });
    await saveSettings(pool, { commission_bps: 5000 });
    expect((await view(b, id)).prize).toBe(1800);
    await saveSettings(pool, { commission_bps: 1000 });
    await ok(a, 'POST', `/rooms/${id}/leave`, {});
    expect(await balance(a)).toEqual([5000, 0]);
  });
  it('refuses a player who cannot cover the stake, and never double spends', async () => {
    const [a, poor] = [await user(), await user(900)];
    const { id } = await ok(a, 'POST', '/rooms', { game: 'chess', visibility: 'public', seats: 2, stake: 1000 });
    expect((await call(poor, 'POST', `/rooms/${id}/join`, {})).body.error).toBe('insufficient_funds');
    expect(await balance(poor)).toEqual([900, 0]);
    // One player racing to enter many rooms with one stake's worth of coins.
    const c = await user(1000);
    const res = await Promise.all(Array.from({ length: 8 }, () => call(c, 'POST', '/rooms', { game: 'chess', visibility: 'public', seats: 2, stake: 1000 })));
    expect(res.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await balance(c)).toEqual([0, 1000]);
  });
  it('lets only one of many simultaneous challengers in', async () => {
    const a = await user();
    const { id } = await ok(a, 'POST', '/rooms', { game: 'chess', visibility: 'public', seats: 2, stake: 500 });
    const rivals = await Promise.all(Array.from({ length: 6 }, () => user()));
    const res = await Promise.all(rivals.map((r) => call(r, 'POST', `/rooms/${id}/join`, {})));
    expect(res.filter((r) => r.status === 200)).toHaveLength(1);
    const locked = (await Promise.all(rivals.map(balance))).reduce((n, [, l]) => n + l, 0);
    expect(locked).toBe(500);
  });
  it('refunds a draw in full with no commission', async () => {
    const [a, b] = [await user(), await user()];
    const id = await startRoom([a, b], { stake: 1000 });
    const s = await bySeat([a, b], id);
    await move(s[0], id, { type: 'offer_draw' });
    expect((await move(s[1], id, { type: 'accept_draw' })).status).toBe(200);
    expect([await balance(a), await balance(b)]).toEqual([[5000, 0], [5000, 0]]);
    expect(await rows(pool, 'select 1 from platform_commissions where room_id = $1', [id])).toHaveLength(0);
  });
  it('refunds expired, abandoned and voided rooms', async () => {
    const [a, b] = [await user(), await user()];
    const { id } = await ok(a, 'POST', '/rooms', { game: 'ayo', visibility: 'public', seats: 2, stake: 1000 });
    await pool.query(`update boardrooms set expires_at = now() - interval '1 second' where id = $1`, [id]);
    await quietSweep();
    expect((await view(a, id)).status).toBe('expired');
    expect(await balance(a)).toEqual([5000, 0]);
    // Join, leave, rejoin: each reservation is released and taken again.
    const { id: r2 } = await ok(a, 'POST', '/rooms', { game: 'ayo', visibility: 'public', seats: 2, stake: 1000 });
    for (let i = 0; i < 2; i++) { await ok(b, 'POST', `/rooms/${r2}/join`, {}); expect(await balance(b)).toEqual([4000, 1000]); await ok(b, 'POST', `/rooms/${r2}/leave`, {}); }
    expect(await balance(b)).toEqual([5000, 0]);
    await ok(a, 'POST', `/rooms/${r2}/leave`, {});
    const live = await startRoom([a, b], { stake: 1000 });
    const mod = await user(0);
    await pool.query(`insert into admin_users values ($1, 'moderator')`, [mod.id]);
    await ok(mod, 'POST', `/admin/api/rooms/${live}/void`, { reason: 'suspected collusion' });
    expect([await balance(a), await balance(b)]).toEqual([[5000, 0], [5000, 0]]);
    expect((await move(a, live, { type: 'move', from: 'e2', to: 'e4' })).status).toBe(409);
  });
  it('forfeits a player who stays offline past the grace period', async () => {
    const [a, b] = [await user(), await user()];
    const id = await startRoom([a, b], { stake: 1000 });
    await offline(b.id);
    await quietSweep();
    expect((await view(a, id)).session.players.find((p: any) => p.userId === b.id).disconnectedAt).toBeTruthy();
    expect((await view(a, id)).status).toBe('active');
    await pool.query(`update game_players set disconnected_at = now() - interval '61 seconds' where user_id = $1 and disconnected_at is not null`, [b.id]);
    await quietSweep();
    expect(await balance(a)).toEqual([5800, 0]);
  });
  it('does not punish players for a server outage', async () => {
    const [a, b] = [await user(), await user()];
    const id = await startRoom([a, b], { game: 'ayo', stake: 1000 });
    await pool.query(`update game_sessions set turn_deadline = now() - interval '5 minutes' where room_id = $1`, [id]);
    await pool.query(`update system_heartbeat set beat_at = now() - interval '10 minutes'`);
    await quietSweep();
    expect((await view(a, id)).session.version).toBe(0);
    await ok(a, 'POST', `/rooms/${id}/resign`, {});
    expect(await balance(b)).toEqual([5800, 0]);
  });
  it('plays on for absent turns, then forfeits after three', async () => {
    const [a, b, c] = [await user(), await user(), await user()];
    const id = await startRoom([a, b, c], { game: 'whot', stake: 100 });
    for (let i = 0; i < 9 && (await view(a, id)).status === 'active'; i++) {
      await pool.query(`update game_sessions set turn_deadline = now() - interval '1 second' where room_id = $1`, [id]);
      await quietSweep();
    }
    const v = await view(a, id);
    expect(v.status).toBe('finished');
    expect(v.session.result.winners).toHaveLength(1);
    // 300 pool, 10% commission.
    expect((await balance(([a, b, c]).find((u) => u.id === v.session.result.winners[0])!))[0]).toBe(5000 - 100 + 270);
  });
  it('enforces country, age, identity, email, limits and the master switch', async () => {
    const body = { game: 'chess', visibility: 'public', seats: 2, stake: 1000 };
    for (const over of [{ country: 'US' }, { dob: `${new Date().getUTCFullYear() - 16}-01-01` }, { kyc: 'none' }, { verified: false }]) {
      expect((await call(await user(5000, over), 'POST', '/rooms', body)).body.error).toBe('staking_unavailable');
    }
    const a = await user(50000);
    expect((await call(a, 'POST', '/rooms', { ...body, stake: 10 })).status).toBe(400);
    expect((await call(a, 'POST', '/rooms', { ...body, stake: 20000 })).status).toBe(400);
    await saveSettings(pool, { staking_enabled: false });
    expect((await call(a, 'POST', '/rooms', body)).body.error).toBe('staking_unavailable');
    expect((await call(a, 'POST', '/rooms', { ...body, stake: 0 })).status).toBe(200);
    await saveSettings(pool, { staking_enabled: true });
  });
  it('splits shared wins and leaves odd coins with the platform', () => {
    expect(splitPool(2000, 1000, 1)).toEqual({ share: 1800, commission: 200 });
    expect(splitPool(303, 2000, 2)).toEqual({ share: 121, commission: 61 });
  });
  it('keeps the ledger append-only', async () => {
    await expect(pool.query('update wallet_transactions set available_delta = 1')).rejects.toThrow('append-only');
    await expect(pool.query('delete from audit_logs')).rejects.toThrow('append-only');
    await expect(pool.query('update wallets set available = -1')).rejects.toThrow();
  });
});
