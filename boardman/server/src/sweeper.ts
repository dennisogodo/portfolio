import { emit, one, ONLINE, pool, rows, tx, type Tx } from './db';
import { closeRoom, expireTurn, forfeitAbsent, startGame } from './play';
import { createRoom, joinRoom, leaveRoom } from './rooms';
import { getSettings } from './settings';

export const COUNTDOWN_SECONDS = 5;
const FULL_WAIT_SECONDS = 120;

/**
 * Drives everything that happens because time passes. Each item is handled in
 * its own transaction that re-checks the condition under a row lock, so any
 * number of server instances can run this at once.
 */
export async function sweep(log: (e: unknown, what: string) => void = (e, w) => console.error(w, e)) {
  const each = async (what: string, items: any[], fn: (c: Tx, item: any) => Promise<unknown>) => {
    for (const item of items) {
      try { await tx((c) => fn(c, item)); } catch (e: any) { if (e.code !== 'not_active') log(e, what); }
    }
  };
  await compensateOutage();

  // Mark players who dropped or came back.
  const changed = await rows(pool, `
    update game_players p set disconnected_at = case when ${ONLINE('p.user_id')} then null else now() end
    from game_sessions s where s.id = p.session_id and s.status = 'active' and not p.eliminated
      and (p.disconnected_at is null) <> ${ONLINE('p.user_id')} returning s.room_id`);
  for (const r of new Set(changed.map((x) => x.room_id))) await emit(pool, { room: r });

  const settings = await getSettings(pool);
  await each('turn timeout', await rows(pool, `select room_id from game_sessions where status = 'active' and turn_deadline < now() limit 200`), (c, s) => expireTurn(c, s.room_id));
  await each('forfeit', await rows(pool, `select s.room_id, p.user_id from game_players p join game_sessions s on s.id = p.session_id
      where s.status = 'active' and not p.eliminated and p.disconnected_at < now() - make_interval(secs => $1) order by p.disconnected_at limit 200`, [settings.disconnect_grace_seconds]),
    (c, p) => forfeitAbsent(c, p.room_id, p.user_id, settings.disconnect_grace_seconds));

  await each('room', await rows(pool, `select id from boardrooms where status in ('open','countdown') and
      (expires_at < now() or status = 'countdown' or full_at is not null) limit 200`), (c, r) => progressRoom(c, r.id));
  await matchmake(log);
}

/** After downtime nobody should lose on time: push every clock forward by the gap. */
async function compensateOutage() {
  await tx(async (c) => {
    const h = (await one(c, `select extract(epoch from now() - beat_at)::float as gap from system_heartbeat where id = 1 for update`))!;
    if (h.gap > 10) {
      await c.query(`update game_sessions set turn_deadline = turn_deadline + make_interval(secs => $1), turn_started_at = turn_started_at + make_interval(secs => $1) where status = 'active'`, [h.gap]);
      await c.query(`update game_players p set disconnected_at = now() from game_sessions s where s.id = p.session_id and s.status = 'active' and p.disconnected_at is not null`);
      await c.query(`update boardrooms set full_at = now() where status in ('open','countdown') and full_at is not null`);
    }
    await c.query('update system_heartbeat set beat_at = now() where id = 1');
  });
}

async function progressRoom(c: Tx, id: string) {
  const room = await one(c, 'select *, expires_at < now() as expired, starts_at <= now() as due, full_at < now() - make_interval(secs => $2) as stalled from boardrooms where id = $1 for update', [id, FULL_WAIT_SECONDS]);
  if (!room || !['open', 'countdown'].includes(room.status)) return;
  const seats = await rows(c, `select s.user_id, s.ready, ${ONLINE('s.user_id')} as online from boardroom_seats s where room_id = $1`, [id]);
  const go = seats.length === room.seats && seats.every((s) => s.ready && s.online);
  if (go) {
    if (room.status === 'countdown') { if (room.due) await startGame(c, room); return; }
    await c.query(`update boardrooms set status = 'countdown', starts_at = now() + make_interval(secs => $2) where id = $1`, [id, COUNTDOWN_SECONDS]);
    return emit(c, { room: id });
  }
  if (room.status === 'countdown') {
    await c.query(`update boardrooms set status = 'open', starts_at = null where id = $1`, [id]);
    return emit(c, { room: id });
  }
  if (room.expired) return closeRoom(c, room, 'expired', 'Nobody joined in time');
  if (room.stalled) {
    const away = seats.filter((s) => !s.ready || !s.online);
    if (away.some((s) => s.user_id === room.host_id)) return closeRoom(c, room, 'cancelled', 'The host was not available');
    for (const s of away) await leaveRoom(c, s.user_id, id, 'Removed: not ready in time');
  }
}

/** Pair waiting players. With skill matching the allowed rating gap widens the longer someone waits. */
async function matchmake(log: (e: unknown, what: string) => void) {
  await pool.query(`delete from matchmaking_queue q where not ${ONLINE('q.user_id')} and enqueued_at < now() - interval '15 seconds'`);
  const waiting = await rows(pool, `select q.*, extract(epoch from now() - q.enqueued_at)::float as waited from matchmaking_queue q where ${ONLINE('q.user_id')} order by q.enqueued_at limit 500`);
  if (waiting.length < 2) return;
  const blocks = await rows(pool, 'select blocker, blocked from blocks where blocker = any($1) or blocked = any($1)', [waiting.map((w) => w.user_id)]);
  const avoid = new Set(blocks.flatMap((b) => [`${b.blocker}${b.blocked}`, `${b.blocked}${b.blocker}`]));
  const reach = (w: any) => (w.skill_based ? 100 + w.waited * 15 : Infinity);
  const used = new Set<string>();
  for (const a of waiting) {
    if (used.has(a.user_id)) continue;
    const group = [a];
    for (const b of waiting) {
      if (group.length === a.seats) break;
      if (used.has(b.user_id) || group.includes(b) || b.game !== a.game || b.seats !== a.seats) continue;
      if (group.every((g) => Math.abs(g.rating - b.rating) <= Math.min(reach(g), reach(b)) && !avoid.has(`${g.user_id}${b.user_id}`))) group.push(b);
    }
    if (group.length < a.seats) continue;
    group.forEach((g) => used.add(g.user_id));
    try {
      await tx(async (c) => {
        // Claim the queue rows first. If another instance took any of them, back off.
        const got = await c.query('delete from matchmaking_queue where user_id = any($1)', [group.map((g) => g.user_id)]);
        if (got.rowCount !== group.length) throw Object.assign(new Error('queue changed'), { code: 'not_active' });
        const room = await createRoom(c, a.user_id, { game: a.game, visibility: 'public', seats: a.seats, stake: 0, allowSpectators: true, source: 'match' }, null);
        for (const g of group.slice(1)) await joinRoom(c, g.user_id, room.id, undefined, null);
        for (const g of group) await emit(c, { user: g.user_id, msg: { t: 'matched', room: room.id } });
      });
    } catch (e: any) { if (e.code !== 'not_active') log(e, 'matchmaking'); }
  }
}

export function startSweeper(log: (e: unknown, what: string) => void) {
  let stopped = false;
  let timer: NodeJS.Timeout;
  const run = async () => {
    try { await sweep(log); } catch (e) { log(e, 'sweep'); }
    if (!stopped) timer = setTimeout(run, 1000);
  };
  void run();
  return () => { stopped = true; clearTimeout(timer); };
}
