import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { one, pool } from '../src/db';
import { startRealtime } from '../src/realtime';
import { app, bySeat, call, foolsMate, move, offline, ok, online, quietSweep, setup, startRoom, teardown, user, view } from './helpers';

beforeAll(setup);
afterAll(teardown);

describe('authoritative play', () => {
  it('rejects spectators, wrong turns, illegal and stale moves', async () => {
    const [a, b, w] = [await user(), await user(), await user()];
    const id = await startRoom([a, b]);
    const [white, black] = await bySeat([a, b], id);
    const m = { type: 'move', from: 'e2', to: 'e4' };
    expect((await move(w, id, m)).body.error).toBe('spectator');
    expect((await move(black, id, m)).status).toBe(422);
    expect((await move(white, id, { type: 'move', from: 'e2', to: 'e5' })).body.error).toBe('illegal_move');
    expect((await move(white, id, { type: 'win' })).status).toBe(422);
    // The same request sent twice only counts once.
    const twice = await Promise.all([1, 2].map(() => call(white, 'POST', `/rooms/${id}/move`, { version: 0, move: m })));
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it('hides hands from opponents and spectators', async () => {
    const [a, b, w] = [await user(), await user(), await user()];
    const id = await startRoom([a, b], { game: 'whot' });
    const [va, vb, vw] = [await view(a, id), await view(b, id), await view(w, id)];
    expect(va.session.view.hand).toHaveLength(5);
    expect(va.session.view.hand).not.toEqual(vb.session.view.hand);
    expect(vw.session.view.hand).toEqual([]);
    expect(JSON.stringify(vw)).not.toContain('"market":');
    expect(vw.session.seat).toBeNull();
  });
  it('uses the dictionary for Scrabble', async () => {
    const [a, b] = [await user(), await user()];
    const id = await startRoom([a, b], { game: 'scrabble' });
    const s = await one(pool, 'select state from game_sessions where room_id = $1', [id]);
    s.state.racks = [[...'HOUSEXQ'], [...'HOUSEXQ']];
    await pool.query('update game_sessions set state = $2 where room_id = $1', [id, s.state]);
    const seats = await bySeat([a, b], id);
    const me = seats[s.state.turn];
    const put = (w: string) => ({ type: 'place', tiles: [...w].map((letter, i) => ({ r: 7, c: 5 + i, letter })) });
    expect((await move(me, id, put('XQH'))).body.message).toContain('Not in the dictionary');
    expect((await move(me, id, put('HOUSE'))).status).toBe(200);
  });
  it('updates ratings and records, and offers one rematch room', async () => {
    const [a, b] = [await user(), await user()];
    const id = await startRoom([a, b]);
    const { winner, loser } = await foolsMate([a, b], id);
    expect((await ok(winner, 'GET', '/me')).stats[0]).toMatchObject({ wins: 1, rating: 1216 });
    const r1 = await ok(winner, 'POST', `/rooms/${id}/rematch`, {});
    const r2 = await ok(loser, 'POST', `/rooms/${id}/rematch`, {});
    expect(r1.id).toBe(r2.id);
    expect((await view(a, r1.id)).players).toHaveLength(2);
  });
});

describe('rooms', () => {
  it('never starts a four-player game until every seat is filled, ready and online', async () => {
    const p = [await user(), await user(), await user(), await user()];
    const { id } = await ok(p[0], 'POST', '/rooms', { game: 'ludo', visibility: 'public', seats: 4 });
    const force = async () => { await quietSweep(); await pool.query('update boardrooms set starts_at = now() where id = $1 and starts_at is not null', [id]); await quietSweep(); return (await view(p[0], id)).status; };
    await ok(p[0], 'POST', `/rooms/${id}/invite`, { userId: p[1].id });
    expect(await ok(p[1], 'GET', '/invitations')).toHaveLength(1);
    for (const u of [p[1], p[2]]) { await ok(u, 'POST', `/rooms/${id}/join`, {}); await ok(u, 'POST', `/rooms/${id}/ready`, { ready: true }); }
    expect(await force()).toBe('open');
    await ok(p[3], 'POST', `/rooms/${id}/join`, {});
    expect(await force()).toBe('open');
    await offline(p[2].id);
    await ok(p[3], 'POST', `/rooms/${id}/ready`, { ready: true });
    expect(await force()).toBe('open');
    await online(p[2].id);
    expect(await force()).toBe('active');
  });
  it('protects private rooms', async () => {
    const [a, b, c] = [await user(), await user(), await user()];
    const { id, code } = await ok(a, 'POST', '/rooms', { game: 'chess', visibility: 'private', seats: 2 });
    expect((await call(b, 'GET', `/rooms/${id}`)).status).toBe(403);
    expect((await call(b, 'POST', `/rooms/${id}/join`, { code: 'WRONG1' })).status).toBe(403);
    expect((await ok(c, 'GET', '/rooms?tab=public')).some((r: any) => r.id === id)).toBe(false);
    expect((await call(b, 'POST', `/rooms/${id}/join`, { code })).status).toBe(200);
  });
  it('matches waiting players by game and rating', async () => {
    const [a, b, c] = [await user(), await user(), await user()];
    await pool.query(`insert into player_stats (user_id, game, rating) values ($1, 'ayo', 2400)`, [c.id]);
    for (const u of [c, a, b]) await ok(u, 'POST', '/matchmaking', { game: 'ayo', seats: 2 });
    await quietSweep();
    const [ra, rb, rc] = await Promise.all([a, b, c].map(async (u) => (await ok(u, 'GET', '/me')).currentRoom));
    expect(ra.id).toBe(rb.id);
    expect(rc).toBeNull();
  });
  it('keeps blocked players apart', async () => {
    const [a, b] = [await user(), await user()];
    await ok(a, 'POST', `/blocks/${b.id}`, {});
    for (const u of [a, b]) await ok(u, 'POST', '/matchmaking', { game: 'whot', seats: 2 });
    await quietSweep();
    expect((await ok(a, 'GET', '/me')).currentRoom).toBeNull();
    expect((await call(b, 'GET', `/players/${a.id}`)).status).toBe(404);
  });
});

describe('nearby', () => {
  it('is opt-in and only ever returns a distance band', async () => {
    const [a, b, c] = [await user(), await user(), await user()];
    expect((await call(a, 'POST', '/nearby/location', { lat: 6.5244, lng: 3.3792 })).status).toBe(403);
    for (const [u, lat] of [[a, 6.5244], [b, 6.56], [c, 9.05]] as const) {
      await ok(u, 'PATCH', '/me', { nearbyVisible: true });
      await ok(u, 'POST', '/nearby/location', { lat, lng: 3.3792 });
    }
    const found = await ok(a, 'GET', '/nearby?radius=25');
    expect(found.map((p: any) => [p.username, p.distance])).toEqual([[b.name, 'Under 5 km']]);
    expect(JSON.stringify(found)).not.toMatch(/lat|lng|"km"/);
    await ok(b, 'PATCH', '/me', { nearbyVisible: false });
    expect(await ok(a, 'GET', '/nearby?radius=25')).toEqual([]);
    expect(await one(pool, 'select lat from profiles where user_id = $1', [b.id])).toEqual({ lat: null });
  });
});

describe('realtime', () => {
  it('pushes moves to players and spectators over WebSockets', async () => {
    await app.listen({ port: 0 });
    const stop = await startRealtime(app.server, (e) => { throw e; });
    const url = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/ws`;
    const [a, b, w] = [await user(), await user(), await user()];
    const id = await startRoom([a, b]);
    const open = (token: string) => new Promise<{ ws: WebSocket; msgs: any[] }>((done) => {
      const ws = new WebSocket(url), msgs: any[] = [];
      ws.on('open', () => ws.send(JSON.stringify({ t: 'auth', token })));
      ws.on('message', (m) => { const j = JSON.parse(String(m)); msgs.push(j); if (j.t === 'ready') ws.send(JSON.stringify({ t: 'watch', room: id })); if (j.t === 'room' && msgs.length === 2) done({ ws, msgs }); });
    });
    const [ca, cw] = [await open(a.token), await open(w.token)];
    const s = await bySeat([a, b], id);
    await move(s[0], id, { type: 'move', from: 'e2', to: 'e4' });
    await expect.poll(() => [ca, cw].map((c) => c.msgs.at(-1).room.session.version)).toEqual([1, 1]);
    expect(cw.msgs.at(-1).room.session.seat).toBeNull();
    const bad = new WebSocket(url);
    bad.on('open', () => bad.send(JSON.stringify({ t: 'auth', token: 'nope' })));
    expect(await new Promise((r) => bad.on('close', r))).toBe(4001);
    ca.ws.close(); cw.ws.close();
    await stop();
  });
});
