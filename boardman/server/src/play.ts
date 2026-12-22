import { createHash, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ENGINES, RuleError, type Ctx, type Engine, type GameId } from '@boardman/engine';
import wordListPath from 'word-list';
import { audit, emit, notifyUser, one, rows, type Tx } from './db';
import { ApiError, bad, conflict, forbidden, notFound } from './errors';
import { getSettings } from './settings';
import { rewardPlay } from './rewards';
import { refundAll, settleChallenge } from './wallet';

let words: Set<string> | undefined;
const isWord = (w: string) => (words ??= new Set(readFileSync(wordListPath, 'utf8').split('\n').map((x) => x.trim().toUpperCase()))).has(w);
export const ctx: Ctx = { rand: (n) => randomInt(n), isWord };

interface Player { seat: number; user_id: string; clock_ms: number | null; timeouts: number; eliminated: boolean }
interface Session { id: string; room_id: string; game: GameId; state: any; version: number; status: string; turn_started_at: Date; turn_deadline: Date | null }

const hash = (state: unknown) => createHash('sha256').update(JSON.stringify(state)).digest('hex');

/** Starts the game for a full room. The caller holds the room lock. */
export async function startGame(c: Tx, room: any) {
  const seated = await rows(c, 'select user_id from boardroom_seats where room_id = $1 order by seat', [room.id]);
  if (seated.length !== room.seats) throw new Error('Room is not full');
  const game = (await one(c, 'select * from games where id = $1', [room.game]))!;
  const engine = ENGINES[room.game as GameId];
  if (room.stake > 0) {
    const pool = (await one(c, `select coalesce(sum(amount),0)::bigint as n from challenge_stakes where room_id = $1 and status = 'locked'`, [room.id]))!.n;
    if (pool !== room.stake * room.seats) throw new Error(`Stakes incomplete for room ${room.id}`);
    await c.query(`update challenges set status = 'locked', pool = $2 where room_id = $1 and status = 'open'`, [room.id, pool]);
  }
  // Seats (colours, turn order) are drawn at random, not by who joined first.
  const order = seated.map((s) => s.user_id as string);
  for (let i = order.length - 1; i > 0; i--) { const j = randomInt(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const state = engine.init(room.seats, ctx, { ...game.options, ...room.options });
  const seconds = engine.clock === 'match' ? game.match_seconds ?? 600 : game.turn_seconds;
  const s = (await one(
    c,
    `insert into game_sessions (room_id, game, state, turn_deadline) values ($1,$2,$3, now() + make_interval(secs => $4)) returning id`,
    [room.id, room.game, state, seconds],
  ))!;
  for (const [seat, id] of order.entries()) {
    await c.query('insert into game_players (session_id, seat, user_id, clock_ms) values ($1,$2,$3,$4)', [s.id, seat, id, engine.clock === 'match' ? seconds * 1000 : null]);
  }
  await c.query(`insert into game_moves (session_id, version, kind, state_hash) values ($1, 0, 'start', $2)`, [s.id, hash(state)]);
  await c.query(`update boardrooms set status = 'active' where id = $1`, [room.id]);
  await c.query(`update boardroom_invitations set status = 'expired' where room_id = $1 and status = 'pending'`, [room.id]);
  await emit(c, { room: room.id });
}

async function lockSession(c: Tx, roomId: string) {
  const room = await one(c, 'select * from boardrooms where id = $1 for update', [roomId]);
  if (!room) throw notFound('Room not found');
  const session = await one<Session>(c, 'select * from game_sessions where room_id = $1 for update', [roomId]);
  if (!session || session.status !== 'active') throw conflict('This game is not in progress', 'not_active');
  const players = await rows<Player>(c, 'select * from game_players where session_id = $1 order by seat', [session.id]);
  return { room, session, players, engine: ENGINES[session.game] };
}

/** Persist the next state, move the clocks, and finish the game if it is over. */
async function advance(
  c: Tx, l: Awaited<ReturnType<typeof lockSession>>, state: any, kind: 'move' | 'timeout' | 'forfeit' | 'resign', seat: number, move: unknown,
) {
  const { room, session, players, engine } = l;
  const game = (await one(c, 'select turn_seconds from games where id = $1', [session.game]))!;
  const before = engine.actors(session.state)[0];
  const after = engine.actors(state)[0];
  const now = Date.now();
  let started = session.turn_started_at;
  let deadline: Date | null = session.turn_deadline;
  if (engine.clock === 'match') {
    if (before !== after && after !== undefined) {
      const p = players[before];
      p.clock_ms = Math.max(0, p.clock_ms! - (now - session.turn_started_at.getTime()));
      await c.query('update game_players set clock_ms = $3 where session_id = $1 and seat = $2', [session.id, before, p.clock_ms]);
      started = new Date(now);
      deadline = new Date(now + players[after].clock_ms!);
    }
  } else if (kind === 'move' || kind === 'timeout' || before !== after) {
    started = new Date(now);
    deadline = new Date(now + game.turn_seconds * 1000);
  }
  session.version++;
  session.state = state;
  const result = engine.result(state);
  await c.query(
    `update game_sessions set state = $2, version = $3, turn_started_at = $4, turn_deadline = $5 where id = $1`,
    [session.id, state, session.version, started, result ? null : deadline],
  );
  await c.query('insert into game_moves (session_id, version, seat, kind, move, state_hash) values ($1,$2,$3,$4,$5,$6)', [
    session.id, session.version, seat, kind, move === null ? null : JSON.stringify(move), hash(state),
  ]);
  session.turn_started_at = started;
  session.turn_deadline = deadline;
  if (result) await finish(c, room, session, players, engine);
  await emit(c, { room: room.id });
}

export async function playMove(c: Tx, userId: string, roomId: string, move: unknown, version: number) {
  const l = await lockSession(c, roomId);
  const me = l.players.find((p) => p.user_id === userId);
  if (!me) throw forbidden('Spectators cannot play', 'spectator');
  if (me.eliminated) throw forbidden('You are out of this game');
  if (version !== l.session.version) throw conflict('The game has moved on', 'stale');
  const isActor = l.engine.actors(l.session.state).includes(me.seat);
  if (isActor && l.session.turn_deadline && l.session.turn_deadline.getTime() < Date.now()) throw conflict('Your time ran out', 'too_late');
  let next;
  try {
    next = l.engine.apply(l.session.state, me.seat, move, ctx);
  } catch (e) {
    if (e instanceof RuleError) throw new ApiError(422, 'illegal_move', e.message);
    throw e;
  }
  if (me.timeouts) await c.query('update game_players set timeouts = 0 where session_id = $1 and seat = $2', [l.session.id, me.seat]);
  await advance(c, l, next, 'move', me.seat, move);
}

async function drop(c: Tx, l: Awaited<ReturnType<typeof lockSession>>, seat: number, kind: 'resign' | 'forfeit') {
  await c.query('update game_players set eliminated = true where session_id = $1 and seat = $2', [l.session.id, seat]);
  l.players[seat].eliminated = true;
  await advance(c, l, l.engine.eliminate(l.session.state, seat, ctx), kind, seat, null);
}

export async function resign(c: Tx, userId: string, roomId: string) {
  const l = await lockSession(c, roomId);
  const me = l.players.find((p) => p.user_id === userId);
  if (!me || me.eliminated) throw forbidden('You are not playing in this game');
  await drop(c, l, me.seat, 'resign');
}

/** Called by the sweeper when a turn clock has run out. Re-checks everything under the lock. */
export async function expireTurn(c: Tx, roomId: string) {
  const l = await lockSession(c, roomId);
  if (!l.session.turn_deadline || l.session.turn_deadline.getTime() > Date.now()) return;
  const seat = l.engine.actors(l.session.state)[0];
  const p = l.players[seat];
  const settings = await getSettings(c);
  await c.query('update game_players set timeouts = timeouts + 1 where session_id = $1 and seat = $2', [l.session.id, seat]);
  if (l.engine.clock === 'turn' && p.timeouts + 1 >= settings.max_missed_turns) return drop(c, l, seat, 'forfeit');
  await advance(c, l, l.engine.timeout(l.session.state, seat, ctx), 'timeout', seat, null);
}

/** Called by the sweeper for a player who has been offline longer than the grace period. */
export async function forfeitAbsent(c: Tx, roomId: string, userId: string, graceSeconds: number) {
  const l = await lockSession(c, roomId);
  const p = await one(
    c,
    `select seat from game_players where session_id = $1 and user_id = $2 and not eliminated and disconnected_at < now() - make_interval(secs => $3)`,
    [l.session.id, userId, graceSeconds],
  );
  if (p) await drop(c, l, p.seat, 'forfeit');
}

const BADGES: [string, (s: { wins: number; best: number; games: number; staked: boolean }) => boolean][] = [
  ['first_win', (s) => s.wins >= 1],
  ['ten_wins', (s) => s.wins >= 10],
  ['fifty_wins', (s) => s.wins >= 50],
  ['streak_5', (s) => s.best >= 5],
  ['all_rounder', (s) => s.games >= 6],
  ['champion', (s) => s.staked],
];

async function finish(c: Tx, room: any, session: Session, players: Player[], engine: Engine) {
  const r = engine.result(session.state)!;
  const winners = r.winners.map((s) => players[s].user_id);
  const scores = engine.scores(session.state);
  await c.query(`update game_sessions set status = 'finished', ended_at = now(), turn_deadline = null where id = $1`, [session.id]);
  await c.query('insert into game_results (session_id, game, winners, draw, reason, scores) values ($1,$2,$3,$4,$5,$6)', [
    session.id, session.game, winners, r.draw, r.reason, JSON.stringify(scores),
  ]);
  await c.query(`update boardrooms set status = 'finished', closed_at = now(), close_reason = $2 where id = $1`, [room.id, r.reason]);
  const paid = room.stake > 0 ? await settleChallenge(c, room.id, session.game, winners, r.draw) : null;

  // Ratings: pairwise Elo, so it works for any number of players.
  const ids = players.map((p) => p.user_id).sort();
  for (const id of ids) await c.query('insert into player_stats (user_id, game) values ($1,$2) on conflict do nothing', [id, session.game]);
  const stats = await rows(c, 'select * from player_stats where game = $1 and user_id = any($2) order by user_id for update', [session.game, ids]);
  const point = (id: string) => (r.draw ? 0.5 : winners.includes(id) ? 1 : 0);
  for (const me of stats) {
    let delta = 0;
    for (const o of stats) {
      if (o === me) continue;
      const actual = point(me.user_id) === point(o.user_id) ? 0.5 : point(me.user_id) > point(o.user_id) ? 1 : 0;
      delta += (32 / (stats.length - 1)) * (actual - 1 / (1 + 10 ** ((o.rating - me.rating) / 400)));
    }
    const won = !r.draw && winners.includes(me.user_id);
    const streak = won ? me.streak + 1 : 0;
    await c.query(
      `update player_stats set rating = greatest(100, rating + $3), wins = wins + $4, losses = losses + $5, draws = draws + $6, streak = $7, best_streak = greatest(best_streak, $7)
       where user_id = $1 and game = $2`,
      [me.user_id, session.game, Math.round(delta), won ? 1 : 0, !won && !r.draw ? 1 : 0, r.draw ? 1 : 0, streak],
    );
    const t = (await one(c, 'select sum(wins)::int as wins, max(best_streak) as best, count(*)::int as games from player_stats where user_id = $1', [me.user_id]))!;
    for (const [badge, test] of BADGES) {
      if (!test({ ...t, staked: won && room.stake > 0 })) continue;
      await c.query('insert into achievements (user_id, badge) values ($1,$2) on conflict do nothing', [me.user_id, badge]);
    }
    const title = r.draw ? 'Game drawn' : won ? 'You won!' : 'Game over';
    const body = paid && !paid.draw && won ? `${paid.share} Boardcoins added to your wallet` : paid?.draw ? 'Your stake was returned' : r.reason;
    await notifyUser(c, me.user_id, 'result', title, body, { room: room.id });
    if (!players.find((p) => p.user_id === me.user_id)!.eliminated) await rewardPlay(c, me.user_id, room.id, session.version);
  }
  if (paid && !paid.draw) await flagSuspicious(c, room, session, players, winners);
}

/** Cheap collusion signals for an administrator to review. Nothing is blocked automatically. */
async function flagSuspicious(c: Tx, room: any, session: Session, players: Player[], winners: string[]) {
  const users = players.map((p) => p.user_id);
  const flag = (kind: string, details: unknown) =>
    c.query('insert into fraud_flags (kind, room_id, users, details) values ($1,$2,$3,$4)', [kind, room.id, users, details]);
  if (session.version < 4) await flag('very_short_staked_game', { moves: session.version });
  const ips = await rows(c, 'select host(last_ip) as ip from users where id = any($1) and last_ip is not null', [users]);
  if (new Set(ips.map((i) => i.ip)).size < ips.length) await flag('shared_ip', {});
  if (users.length === 2) {
    const loser = users.find((u) => !winners.includes(u));
    const n = (await one(
      c,
      `select count(*)::int as n from game_results g join game_sessions s on s.id = g.session_id join challenges ch on ch.room_id = s.room_id
       where g.winners = array[$1]::uuid[] and ch.settled_at > now() - interval '24 hours'
         and exists (select 1 from game_players p where p.session_id = s.id and p.user_id = $2)`,
      [winners[0], loser],
    ))!.n;
    if (n >= 5) await flag('one_sided_pairing', { games_24h: n, winner: winners[0] });
  }
}

/** Administrator cancels a live game or open room. Stakes go back in full. */
export async function voidRoom(c: Tx, roomId: string, reason: string, actor: string | null) {
  const room = await one(c, 'select * from boardrooms where id = $1 for update', [roomId]);
  if (!room) throw notFound('Room not found');
  if (!['open', 'countdown', 'active'].includes(room.status)) throw bad('This room is already closed');
  await c.query(`update game_sessions set status = 'void', ended_at = now(), turn_deadline = null where room_id = $1 and status = 'active'`, [roomId]);
  await closeRoom(c, room, 'cancelled', reason);
  await audit(c, actor, 'room.void', roomId, { reason });
}

export async function closeRoom(c: Tx, room: any, status: 'cancelled' | 'expired', reason: string) {
  await c.query('update boardrooms set status = $2, closed_at = now(), close_reason = $3 where id = $1', [room.id, status, reason]);
  await c.query(`update boardroom_invitations set status = 'expired' where room_id = $1 and status = 'pending'`, [room.id]);
  if (room.stake > 0) await refundAll(c, room.id, reason);
  for (const s of await rows(c, 'select user_id from boardroom_seats where room_id = $1 order by user_id', [room.id])) {
    await notifyUser(c, s.user_id, 'room_closed', status === 'expired' ? 'Your room expired' : 'Room cancelled', reason, { room: room.id });
  }
  await emit(c, { room: room.id });
}
