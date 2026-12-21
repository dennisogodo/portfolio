import type { Server } from 'node:http';
import pg from 'pg';
import { WebSocketServer, type WebSocket } from 'ws';
import { userForToken } from './auth';
import { config } from './config';
import { pool, tx } from './db';
import { loadRoom, mayView, presentRoom } from './rooms';

interface Client { ws: WebSocket; user: string | null; token: string; room: string | null; code?: string; alive: boolean; budget: number }

/**
 * WebSockets only push: every command goes through the REST API. Events travel
 * between server instances over Postgres LISTEN/NOTIFY.
 */
export async function startRealtime(server: Server, log: (e: unknown, what: string) => void) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const clients = new Set<Client>();
  const send = (c: Client, msg: unknown) => { if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(msg)); };

  server.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  const touch = (user: string) => pool.query(
    `with p as (insert into presence (user_id, instance) values ($1,$2) on conflict (user_id, instance) do update set seen_at = now())
     update profiles set last_seen_at = now() where user_id = $1`, [user, config.instance]);

  const pushRoom = async (roomId: string, only?: Client) => {
    const targets = only ? [only] : [...clients].filter((c) => c.room === roomId);
    if (!targets.length) return;
    const b = await loadRoom(pool, roomId);
    for (const c of targets) {
      if (!b || !c.user || !mayView(b, c.user, c.code)) { send(c, { t: 'denied', room: roomId }); if (c.room === roomId) c.room = null; continue; }
      send(c, { t: 'room', room: presentRoom(b, c.user) });
    }
    return b;
  };

  wss.on('connection', (ws) => {
    const c: Client = { ws, user: null, token: '', room: null, alive: true, budget: 30 };
    clients.add(c);
    const deadline = setTimeout(() => { if (!c.user) ws.close(4001, 'auth timeout'); }, 8000);
    ws.on('pong', () => (c.alive = true));
    ws.on('error', () => ws.terminate());
    ws.on('message', async (raw) => {
      if (--c.budget < 0) return ws.close(4008, 'too many messages');
      try {
        const m = JSON.parse(String(raw));
        if (m.t === 'auth') {
          const u = await userForToken(String(m.token));
          if (!u) return ws.close(4001, 'bad token');
          c.user = u.id;
          c.token = String(m.token);
          await touch(u.id);
          send(c, { t: 'ready' });
        } else if (!c.user) return;
        else if (m.t === 'watch' && /^[0-9a-f-]{36}$/.test(String(m.room))) {
          c.room = m.room;
          c.code = m.code ? String(m.code) : undefined;
          const b = await pushRoom(m.room, c);
          if (b && c.room && !b.seats.some((s) => s.user_id === c.user)) {
            await pool.query('insert into spectators (room_id, user_id) values ($1,$2) on conflict (room_id, user_id) do update set last_seen_at = now()', [m.room, c.user]);
          }
        } else if (m.t === 'unwatch') c.room = null;
      } catch (e) { if (!(e instanceof SyntaxError)) log(e, 'ws message'); }
    });
    ws.on('close', async () => {
      clearTimeout(deadline);
      clients.delete(c);
      if (c.user && ![...clients].some((o) => o.user === c.user)) {
        await pool.query('delete from presence where user_id = $1 and instance = $2', [c.user, config.instance]).catch((e) => log(e, 'presence'));
      }
    });
  });

  // One dedicated connection listens for events and reconnects if it drops.
  let listener: pg.Client | null = null;
  let closed = false;
  const listen = async () => {
    if (closed) return;
    const l = new pg.Client({ connectionString: config.databaseUrl, ssl: config.databaseSsl ? { rejectUnauthorized: true } : undefined });
    const retry = () => { if (listener === l) { listener = null; setTimeout(() => void listen(), 1000); } };
    l.on('error', retry);
    l.on('end', retry);
    l.on('notification', (n) => {
      const e = JSON.parse(n.payload ?? '{}');
      if (e.room) pushRoom(e.room).catch((err) => log(err, 'push'));
      if (e.user) for (const c of clients) if (c.user === e.user) send(c, e.msg);
    });
    try {
      await l.connect();
      await l.query('listen boardman');
      listener = l;
      // Anything missed while disconnected is recovered by resending rooms.
      for (const id of new Set([...clients].map((c) => c.room))) if (id) await pushRoom(id);
    } catch (e) { log(e, 'listen'); if (!closed) setTimeout(() => void listen(), 1000); }
  };
  await listen();

  const beat = setInterval(async () => {
    for (const c of clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.budget = 30;
      c.ws.ping();
    }
    try {
      const on = [...clients].filter((c) => c.user);
      if (on.length) {
        // One statement keeps everybody connected here online; signed-out or suspended users are disconnected.
        const ids = [...new Set(on.map((c) => c.user!))];
        const ok = await tx(async (t) => {
          await t.query(`insert into presence (user_id, instance) select unnest($1::uuid[]), $2 on conflict (user_id, instance) do update set seen_at = now()`, [ids, config.instance]);
          return (await t.query(`select id from users where id = any($1) and status <> 'suspended'`, [ids])).rows.map((r) => r.id);
        });
        for (const c of on) {
          if (!ok.includes(c.user)) c.ws.close(4001, 'signed out');
          else if (c.room) await pool.query('update spectators set last_seen_at = now() where room_id = $1 and user_id = $2', [c.room, c.user]);
        }
      }
      await pool.query(`delete from presence where seen_at < now() - interval '2 minutes'`);
    } catch (e) { log(e, 'heartbeat'); }
  }, 8000);

  return async () => {
    closed = true;
    clearInterval(beat);
    const open = [...clients];
    for (const c of open) c.ws.close(1001, 'server restarting');
    wss.close();
    // A phone that has lost its network never answers the close, so do not wait for it.
    await new Promise((r) => setTimeout(r, open.length ? 500 : 0));
    for (const c of open) c.ws.terminate();
    await listener?.end().catch(() => {});
    await pool.query('delete from presence where instance = $1', [config.instance]).catch(() => {});
  };
}
