import { randomInt } from 'node:crypto';
import { ENGINES, type GameId } from '@boardman/engine';
import { emit, notifyUser, one, ONLINE, rows, type Db, type Tx } from './db';
import { bad, conflict, forbidden, notFound } from './errors';
import { closeRoom } from './play';
import { getSettings } from './settings';
import { lockStake, refundStake } from './wallet';

const LIVE = `('open','countdown','active')`;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export function ageOn(dob: string, now = new Date()): number {
  const [y, m, d] = dob.split('-').map(Number);
  const before = now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d);
  return now.getUTCFullYear() - y - (before ? 1 : 0);
}

/** Reasons this user may not stake right now; null when allowed. Used by the API and to explain it in the app. */
export async function stakingBlock(db: Db, userId: string, geo: string | null): Promise<string | null> {
  const s = await getSettings(db);
  const u = await one(db, 'select * from users where id = $1', [userId]);
  if (!s.staking_enabled) return 'Staked challenges are not available yet';
  if (u.status !== 'active') return 'Your account is restricted';
  if (!s.staking_countries.includes(u.country) || (geo && !s.staking_countries.includes(geo))) return 'Staked challenges are not available in your country';
  if (ageOn(u.date_of_birth) < s.staking_min_age) return `You must be ${s.staking_min_age} or older to stake`;
  if (!u.email_verified_at) return 'Verify your email before staking';
  if (s.staking_requires_kyc && u.kyc_status !== 'verified') return 'Verify your identity before staking';
  return null;
}

/** Locks the user's wallet row, which also serialises everything that puts them in a room. */
async function claimUser(c: Tx, userId: string) {
  await c.query('select 1 from wallets where user_id = $1 for update', [userId]);
  const busy = await one(c, `select r.id from boardroom_seats s join boardrooms r on r.id = s.room_id where s.user_id = $1 and r.status in ${LIVE}
    and not exists (select 1 from game_sessions g join game_players p on p.session_id = g.id where g.room_id = r.id and p.user_id = $1 and p.eliminated)`, [userId]);
  if (busy) throw conflict('You are already in a boardroom. Leave it first', 'already_in_room');
  await c.query('delete from matchmaking_queue where user_id = $1', [userId]);
}

export interface NewRoom {
  game: string; visibility: 'public' | 'private'; seats: number; stake: number; allowSpectators: boolean;
  options?: Record<string, unknown>; source?: 'room' | 'match' | 'rematch'; rematchOf?: string;
}

export async function createRoom(c: Tx, userId: string, r: NewRoom, geo: string | null) {
  const game = await one(c, 'select * from games where id = $1', [r.game]);
  if (!game || !game.enabled) throw bad('That game is not available');
  const engine = ENGINES[game.id as GameId];
  if (r.seats < Math.max(game.min_players, engine.minPlayers) || r.seats > Math.min(game.max_players, engine.maxPlayers)) throw bad(`${game.name} does not support ${r.seats} players`);
  const settings = await getSettings(c);
  if (r.stake > 0) {
    const min = Math.max(settings.min_stake, game.min_stake), max = Math.min(settings.max_stake, game.max_stake);
    if (r.stake < min || r.stake > max) throw bad(`Stake must be between ${min} and ${max} Boardcoins`);
    const why = await stakingBlock(c, userId, geo);
    if (why) throw forbidden(why, 'staking_unavailable');
  }
  await claimUser(c, userId);
  const room = (await one(
    c,
    `insert into boardrooms (code, game, host_id, visibility, seats, stake, allow_spectators, options, source, rematch_of, expires_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, now() + make_interval(mins => $11)) returning *`,
    [newCode(), r.game, userId, r.visibility, r.seats, r.stake, r.allowSpectators, r.options ?? {}, r.source ?? 'room', r.rematchOf ?? null, settings.room_expiry_minutes],
  ))!;
  // The commission is fixed when the challenge is created, so later changes never affect open rooms.
  if (r.stake > 0) await c.query('insert into challenges (room_id, stake, commission_bps) values ($1,$2,$3)', [room.id, r.stake, settings.commission_bps]);
  await seat(c, room, userId, 0, true);
  return room;
}

async function seat(c: Tx, room: any, userId: string, n: number, ready: boolean) {
  await c.query('insert into boardroom_seats (room_id, seat, user_id, ready) values ($1,$2,$3,$4)', [room.id, n, userId, ready]);
  if (room.stake > 0) await lockStake(c, room.id, userId, room.stake);
}

export async function blocked(db: Db, a: string, others: string[]): Promise<boolean> {
  return !!(await one(db, `select 1 from blocks where (blocker = $1 and blocked = any($2)) or (blocked = $1 and blocker = any($2))`, [a, others]));
}

export async function joinRoom(c: Tx, userId: string, roomId: string, code: string | undefined, geo: string | null) {
  const room = await one(c, 'select * from boardrooms where id = $1 for update', [roomId]);
  if (!room) throw notFound('Room not found');
  if (room.status !== 'open') throw conflict('This room is no longer open', 'room_closed');
  const seats = await rows(c, 'select seat, user_id from boardroom_seats where room_id = $1', [roomId]);
  if (seats.some((s) => s.user_id === userId)) return room;
  if (seats.length >= room.seats) throw conflict('This room is full', 'room_full');
  if (room.visibility === 'private' && code?.toUpperCase() !== room.code) {
    const inv = await one(c, `select 1 from boardroom_invitations where room_id = $1 and to_user = $2 and status = 'pending'`, [roomId, userId]);
    if (!inv) throw forbidden('This room is private. Ask for an invitation');
  }
  if (await blocked(c, userId, seats.map((s) => s.user_id))) throw forbidden('You cannot join this room');
  if (room.stake > 0) {
    const why = await stakingBlock(c, userId, geo);
    if (why) throw forbidden(why, 'staking_unavailable');
  }
  await claimUser(c, userId);
  const free = Array.from({ length: room.seats }, (_, i) => i).find((i) => !seats.some((s) => s.seat === i))!;
  // Accepting a head-to-head challenge is the go-ahead; larger tables have a ready button.
  await seat(c, room, userId, free, room.seats === 2 || room.source === 'match');
  if (seats.length + 1 === room.seats) await c.query('update boardrooms set full_at = now() where id = $1', [roomId]);
  await c.query(`update boardroom_invitations set status = 'accepted' where room_id = $1 and to_user = $2`, [roomId, userId]);
  const who = (await one(c, 'select username from profiles where user_id = $1', [userId]))!.username;
  if (room.host_id !== userId) await notifyUser(c, room.host_id, 'room_join', `${who} joined your room`, '', { room: roomId });
  await emit(c, { room: roomId });
  return room;
}

export async function leaveRoom(c: Tx, userId: string, roomId: string, reason = 'You left the room') {
  const room = await one(c, 'select * from boardrooms where id = $1 for update', [roomId]);
  if (!room) throw notFound('Room not found');
  if (!['open', 'countdown'].includes(room.status)) throw conflict('The game has started. Resign instead');
  if (room.host_id === userId) return closeRoom(c, room, 'cancelled', reason === 'You left the room' ? 'The host closed the room' : reason);
  const gone = await one(c, 'delete from boardroom_seats where room_id = $1 and user_id = $2 returning seat', [roomId, userId]);
  if (!gone) return;
  if (room.stake > 0) await refundStake(c, roomId, userId, reason);
  await c.query(`update boardrooms set status = 'open', full_at = null, starts_at = null where id = $1`, [roomId]);
  await emit(c, { room: roomId });
}

export async function setReady(c: Tx, userId: string, roomId: string, ready: boolean) {
  const room = await one(c, 'select status from boardrooms where id = $1 for update', [roomId]);
  if (!room || !['open', 'countdown'].includes(room.status)) throw conflict('This room is not waiting for players');
  const r = await c.query('update boardroom_seats set ready = $3 where room_id = $1 and user_id = $2', [roomId, userId, ready]);
  if (!r.rowCount) throw forbidden('You are not in this room');
  await emit(c, { room: roomId });
}

export async function invite(c: Tx, from: string, roomId: string, to: string) {
  const room = await one(c, 'select r.*, g.name as game_name from boardrooms r join games g on g.id = r.game where r.id = $1', [roomId]);
  if (!room) throw notFound('Room not found');
  if (room.status !== 'open') throw conflict('This room is no longer open', 'room_closed');
  if (!(await one(c, 'select 1 from boardroom_seats where room_id = $1 and user_id = $2', [roomId, from]))) throw forbidden('Only players in the room can invite');
  if (from === to) throw bad('You are already here');
  const target = await one(c, `select p.allow_invites, u.status,
      exists (select 1 from friendships f where f.status = 'accepted' and ((f.requester = $1 and f.addressee = $2) or (f.requester = $2 and f.addressee = $1))) as friend
    from profiles p join users u on u.id = p.user_id where p.user_id = $1`, [to, from]);
  if (!target || target.status !== 'active') throw notFound('Player not found');
  if ((await blocked(c, from, [to])) || target.allow_invites === 'nobody' || (target.allow_invites === 'friends' && !target.friend)) throw forbidden('This player is not accepting invitations');
  const fresh = await one(
    c,
    `insert into boardroom_invitations (room_id, from_user, to_user) values ($1,$2,$3)
     on conflict (room_id, to_user) do update set status = 'pending', from_user = excluded.from_user, created_at = now()
       where boardroom_invitations.created_at < now() - interval '30 seconds' returning id`,
    [roomId, from, to],
  );
  if (!fresh) throw conflict('Already invited. Give them a moment');
  const who = (await one(c, 'select username from profiles where user_id = $1', [from]))!.username;
  await notifyUser(c, to, 'invitation', `${who} invited you to ${room.game_name}`, room.stake ? `Stake: ${room.stake} Boardcoins` : 'Free game', { room: roomId, invitation: fresh.id });
  await emit(c, { room: roomId });
}

export async function rematch(c: Tx, userId: string, roomId: string, geo: string | null) {
  const old = await one(c, 'select * from boardrooms where id = $1 for update', [roomId]);
  if (!old || old.status !== 'finished') throw conflict('This game has not finished');
  const players = (await rows(c, 'select user_id from boardroom_seats where room_id = $1', [roomId])).map((p) => p.user_id);
  if (!players.includes(userId)) throw forbidden('You did not play in this game');
  const open = await one(c, `select id from boardrooms where rematch_of = $1 and status = 'open'`, [roomId]);
  if (open) { await joinRoom(c, userId, open.id, undefined, geo); return open; }
  const room = await createRoom(c, userId, {
    game: old.game, visibility: 'private', seats: old.seats, stake: old.stake, allowSpectators: old.allow_spectators, options: old.options, source: 'rematch', rematchOf: old.id,
  }, geo);
  for (const p of players) if (p !== userId) await invite(c, userId, room.id, p).catch((e) => { if (e.status !== 403) throw e; });
  await emit(c, { room: roomId });
  return room;
}

// Reading rooms ---------------------------------------------------------------

export async function loadRoom(db: Db, id: string) {
  const room = await one(
    db,
    `select r.*, g.name as game_name, ch.commission_bps, ch.status as challenge_status, ch.pool,
       (select id from boardrooms n where n.rematch_of = r.id and n.status in ${LIVE} limit 1) as rematch_room,
       (select count(*)::int from spectators s where s.room_id = r.id and s.last_seen_at > now() - interval '40 seconds') as watching
     from boardrooms r join games g on g.id = r.game left join challenges ch on ch.room_id = r.id where r.id = $1`,
    [id],
  );
  if (!room) return null;
  const [seats, invitations, session, messages] = await Promise.all([
    rows(db, `select s.seat, s.ready, s.user_id, p.username, p.avatar_version, coalesce(st.rating, 1200) as rating, ${ONLINE('s.user_id')} as online
      from boardroom_seats s join profiles p on p.user_id = s.user_id left join player_stats st on st.user_id = s.user_id and st.game = $2 where s.room_id = $1 order by s.seat`, [id, room.game]),
    rows(db, `select i.to_user, i.status, p.username from boardroom_invitations i join profiles p on p.user_id = i.to_user where i.room_id = $1`, [id]),
    one(db, `select s.*, r.winners, r.draw, r.reason, r.scores as final_scores from game_sessions s left join game_results r on r.session_id = s.id where s.room_id = $1`, [id]),
    rows(db, `select m.id, m.user_id, p.username, m.body, m.created_at from room_messages m join profiles p on p.user_id = m.user_id where m.room_id = $1 order by m.id desc limit 30`, [id]),
  ]);
  const players = session ? await rows(db, 'select seat, user_id, clock_ms, timeouts, eliminated, disconnected_at from game_players where session_id = $1 order by seat', [session.id]) : [];
  return { room, seats, invitations, session, players, messages: messages.reverse() };
}
export type RoomBundle = NonNullable<Awaited<ReturnType<typeof loadRoom>>>;

export function mayView(b: RoomBundle, viewer: string, code?: string): boolean {
  if (b.seats.some((s) => s.user_id === viewer)) return true;
  const known = b.room.visibility === 'public' || code?.toUpperCase() === b.room.code || b.invitations.some((i) => i.to_user === viewer);
  return known && (b.room.allow_spectators || b.room.status === 'open');
}

/** What one viewer may see. The full game state never leaves the server. */
export function presentRoom(b: RoomBundle, viewer: string) {
  const { room, session } = b;
  const seated = b.seats.some((s) => s.user_id === viewer);
  const me = b.players.find((p) => p.user_id === viewer);
  const engine = session ? ENGINES[session.game as GameId] : null;
  const total = room.stake * room.seats;
  return {
    id: room.id, code: seated || room.visibility === 'public' ? room.code : null,
    game: room.game, gameName: room.game_name, hostId: room.host_id, visibility: room.visibility, seats: room.seats, status: room.status,
    stake: room.stake, pool: total, commissionBps: room.commission_bps ?? 0,
    prize: room.stake ? total - Math.floor((total * room.commission_bps) / 10000) : 0,
    allowSpectators: room.allow_spectators, startsAt: room.starts_at, expiresAt: room.expires_at, closeReason: room.close_reason,
    rematchRoom: room.rematch_room, watching: room.watching, serverTime: Date.now(),
    players: b.seats.map((s) => ({ seat: s.seat, userId: s.user_id, username: s.username, avatarVersion: s.avatar_version, rating: s.rating, ready: s.ready, online: s.online })),
    invitations: seated ? b.invitations.map((i) => ({ userId: i.to_user, username: i.username, status: i.status })) : [],
    messages: b.messages.map((m) => ({ id: m.id, userId: m.user_id, username: m.username, body: m.body, at: m.created_at })),
    session: session && engine ? {
      version: session.version, status: session.status,
      seat: me ? me.seat : null, eliminated: me?.eliminated ?? false,
      actors: session.status === 'active' ? engine.actors(session.state) : [],
      turnStartedAt: session.turn_started_at, deadline: session.turn_deadline, clock: engine.clock,
      players: b.players.map((p) => ({ seat: p.seat, userId: p.user_id, clockMs: p.clock_ms, eliminated: p.eliminated, disconnectedAt: p.disconnected_at, missed: p.timeouts })),
      scores: engine.scores(session.state),
      view: engine.view(session.state, me ? me.seat : null),
      result: session.reason ? { winners: session.winners, draw: session.draw, reason: session.reason, scores: session.final_scores } : null,
    } : null,
  };
}
