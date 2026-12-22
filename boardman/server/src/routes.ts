import type { FastifyInstance, FastifyRequest } from 'fastify';
import { RULES } from '@boardman/engine';
import { z } from 'zod';
import { checkPassword, endSession, hashPassword, issueCode, newSession, sendCode, useCode, type AuthUser } from './auth';
import { config } from './config';
import { emit, notifyUser, one, ONLINE, pool, rows, tx } from './db';
import { ApiError, bad, conflict, forbidden, notFound } from './errors';
import { activeProviders, confirmPayment, handleWebhook, sandboxPaid, startPayment } from './payments';
import { playMove, resign } from './play';
import { ageOn, blocked, createRoom, invite, joinRoom, leaveRoom, loadRoom, mayView, presentRoom, rematch, setReady, stakingBlock } from './rooms';
import { boardcoinInfo } from './rewards';
import { getSettings } from './settings';
import { post } from './wallet';

const GAME = z.enum(['chess', 'ludo', 'whot', 'scrabble', 'monopoly', 'ayo']);
const password = z.string().min(8, 'Use at least 8 characters').max(128);
const username = z.string().regex(/^[A-Za-z0-9_]{3,20}$/, 'Use 3 to 20 letters, numbers or underscores');
const dob = z.iso.date();
const uuid = z.uuid();
const param = (req: FastifyRequest, k = 'id') => uuid.parse((req.params as any)[k]);

// Never select email, coordinates or status into a public player card.
const CARD = (viewer: string) => `p.user_id as "userId", p.username, p.player_id as "playerId", p.avatar_version as "avatarVersion", (p.show_online and ${ONLINE('p.user_id')}) as online,
  (select f.status from friendships f where least(f.requester,f.addressee) = least(p.user_id, ${viewer}::uuid) and greatest(f.requester,f.addressee) = greatest(p.user_id, ${viewer}::uuid)) as friendship`;
const NOT_BLOCKED = (viewer: string) => `not exists (select 1 from blocks b where (b.blocker = p.user_id and b.blocked = ${viewer}::uuid) or (b.blocked = p.user_id and b.blocker = ${viewer}::uuid))`;

export interface RouteTools {
  auth(req: FastifyRequest): Promise<AuthUser>;
  geo(req: FastifyRequest): string | null;
  limit(max: number): { config: { rateLimit: { max: number; timeWindow: string } } };
}

export async function apiRoutes(app: FastifyInstance, { auth, geo, limit }: RouteTools) {
  // Accounts -------------------------------------------------------------------
  app.post('/auth/register', limit(10), async (req) => {
    const b = z.object({ email: z.email().max(200), password, username, dateOfBirth: dob, country: z.string().regex(/^[A-Z]{2}$/) }).parse(req.body);
    const age = ageOn(b.dateOfBirth);
    if (age < 13 || age > 120) throw bad('You must be at least 13 to join Boardman', 'age');
    const s = await getSettings(pool);
    if (s.blocked_countries.includes(b.country)) throw new ApiError(451, 'region', 'Boardman is not available in your region');
    if (await one(pool, 'select 1 from users where lower(email) = lower($1)', [b.email])) throw conflict('An account with that email already exists', 'email_taken');
    if (await one(pool, 'select 1 from profiles where lower(username) = lower($1)', [b.username])) throw conflict('That username is taken', 'username_taken');
    const pw = await hashPassword(b.password);
    const { id, code, token } = await tx(async (c) => {
      const u = (await one(c, 'insert into users (email, password_hash, date_of_birth, country, last_ip) values ($1,$2,$3,$4,$5) returning id', [b.email.toLowerCase(), pw, b.dateOfBirth, b.country, req.ip]))!;
      await c.query('insert into profiles (user_id, username) values ($1,$2)', [u.id, b.username]);
      await c.query('insert into wallets (user_id) values ($1)', [u.id]);
      return { id: u.id as string, code: await issueCode(c, u.id, 'verify'), token: await newSession(c, u.id) };
    });
    // The account exists even if the mail server is down; the code can be sent again.
    if (code) await sendCode(b.email, 'verify', code).catch((e) => req.log.error(e));
    return { token, userId: id };
  });
  app.post('/auth/login', limit(30), async (req) => {
    const b = z.object({ email: z.string().max(200), password: z.string().max(128) }).parse(req.body);
    const u = await one(pool, 'select id, password_hash, status from users where lower(email) = lower($1)', [b.email]);
    if (!(await checkPassword(b.password, u?.password_hash)) || !u) throw new ApiError(401, 'bad_login', 'Wrong email or password');
    if (u.status === 'suspended') throw forbidden('This account is suspended');
    await pool.query('update users set last_ip = $2 where id = $1', [u.id, req.ip]);
    return { token: await newSession(pool, u.id), userId: u.id };
  });
  app.post('/auth/logout', async (req) => { await endSession(req.headers.authorization?.replace(/^Bearer /, '') ?? ''); return { ok: true }; });
  app.post('/auth/verify', limit(10), async (req) => {
    const u = await auth(req);
    const { code } = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the six digits') }).parse(req.body);
    await tx(async (c) => {
      await useCode(c, u.id, 'verify', code);
      const first = await one(c, 'update users set email_verified_at = now() where id = $1 and email_verified_at is null returning id', [u.id]);
      const { welcome_bonus: bonus } = await getSettings(c);
      if (first && bonus) await post(c, { userId: u.id, kind: 'bonus', available: bonus, locked: 0, key: `welcome:${u.id}`, note: 'Welcome bonus' });
    });
    return { ok: true };
  });
  app.post('/auth/resend', limit(5), async (req) => {
    const u = await auth(req);
    if (u.verified) throw bad('Your email is already verified');
    const code = await issueCode(pool, u.id, 'verify');
    if (!code) throw new ApiError(429, 'wait', 'Wait a minute before asking for another code');
    await sendCode(u.email, 'verify', code);
    return { ok: true };
  });
  app.post('/auth/forgot', limit(5), async (req) => {
    const { email } = z.object({ email: z.string().max(200) }).parse(req.body);
    const u = await one(pool, 'select id, email from users where lower(email) = lower($1)', [email]);
    // Same answer either way, so this cannot be used to discover who has an account.
    if (u) void issueCode(pool, u.id, 'reset').then(async (code) => { if (code) await sendCode(u.email, 'reset', code); }).catch((e) => req.log.error(e));
    return { ok: true };
  });
  app.post('/auth/reset', limit(10), async (req) => {
    const b = z.object({ email: z.string().max(200), code: z.string().regex(/^\d{6}$/), password }).parse(req.body);
    const u = await one(pool, 'select id from users where lower(email) = lower($1)', [b.email]);
    if (!u) throw bad('That code is wrong or has expired', 'bad_code');
    const pw = await hashPassword(b.password);
    await tx(async (c) => {
      await useCode(c, u.id, 'reset', b.code);
      await c.query('update users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) where id = $1', [u.id, pw]);
      await c.query('delete from auth_sessions where user_id = $1', [u.id]);
    });
    return { ok: true };
  });

  // Me --------------------------------------------------------------------------
  app.get('/me', async (req) => {
    const u = await auth(req);
    const [me, stats, badges, live, s] = await Promise.all([
      one(pool, `select u.id, u.email, u.country, u.date_of_birth as "dateOfBirth", u.status, u.kyc_status as "kycStatus", u.email_verified_at is not null as verified, p.username, p.player_id as "playerId", p.bio,
          p.avatar_version as "avatarVersion", p.favourite_games as "favouriteGames", p.show_online as "showOnline", p.allow_invites as "allowInvites", p.nearby_visible as "nearbyVisible", w.available, w.locked,
          (select count(*)::int from notifications n where n.user_id = u.id and n.read_at is null) as unread,
          (select count(*)::int from boardroom_invitations i where i.to_user = u.id and i.status = 'pending') as invitations
        from users u join profiles p on p.user_id = u.id join wallets w on w.user_id = u.id where u.id = $1`, [u.id]),
      rows(pool, 'select * from player_stats where user_id = $1', [u.id]),
      rows(pool, 'select badge from achievements where user_id = $1', [u.id]),
      one(pool, `select r.id, r.game, r.status from boardroom_seats s join boardrooms r on r.id = s.room_id where s.user_id = $1 and r.status in ('open','countdown','active')
        and not exists (select 1 from game_sessions g join game_players gp on gp.session_id = g.id where g.room_id = r.id and gp.user_id = $1 and gp.eliminated) limit 1`, [u.id]),
      getSettings(pool),
    ]);
    return { ...me, stats, badges: badges.map((b) => b.badge), currentRoom: live ?? null, stakingBlock: await stakingBlock(pool, u.id, geo(req)), minStake: s.min_stake, maxStake: s.max_stake, commissionBps: s.commission_bps, announcement: s.announcement };
  });
  app.patch('/me', async (req) => {
    const u = await auth(req);
    const b = z.object({
      username: username.optional(), bio: z.string().max(160).optional(), favouriteGames: z.array(GAME).max(6).optional(), showOnline: z.boolean().optional(),
      allowInvites: z.enum(['everyone', 'friends', 'nobody']).optional(), nearbyVisible: z.boolean().optional(),
    }).parse(req.body);
    await pool.query(`update profiles set username = coalesce($2, username), bio = coalesce($3, bio), favourite_games = coalesce($4, favourite_games), show_online = coalesce($5, show_online),
        allow_invites = coalesce($6, allow_invites), nearby_visible = coalesce($7, nearby_visible),
        lat = case when $7 = false then null else lat end, lng = case when $7 = false then null else lng end, located_at = case when $7 = false then null else located_at end where user_id = $1`,
      [u.id, b.username ?? null, b.bio ?? null, b.favouriteGames ?? null, b.showOnline ?? null, b.allowInvites ?? null, b.nearbyVisible ?? null]);
    return { ok: true };
  });
  app.post('/me/password', limit(10), async (req) => {
    const u = await auth(req);
    const b = z.object({ current: z.string().max(128), next: password }).parse(req.body);
    const row = (await one(pool, 'select password_hash from users where id = $1', [u.id]))!;
    if (!(await checkPassword(b.current, row.password_hash))) throw bad('Your current password is wrong');
    await pool.query('update users set password_hash = $2 where id = $1', [u.id, await hashPassword(b.next)]);
    await pool.query('delete from auth_sessions where user_id = $1', [u.id]);
    return { token: await newSession(pool, u.id) };
  });
  app.post('/me/kyc', async (req) => {
    const u = await auth(req);
    // No identity provider is connected: this queues the account for a manual check by an administrator.
    await pool.query(`update users set kyc_status = 'pending' where id = $1 and kyc_status in ('none','rejected')`, [u.id]);
    return { ok: true };
  });
  app.put('/me/avatar', { ...limit(10), bodyLimit: 1024 * 1024 }, async (req) => {
    const u = await auth(req);
    const data = req.body as Buffer;
    if (!Buffer.isBuffer(data)) throw bad('Send a JPEG, PNG or WebP image');
    const mime = data.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg' : data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
      : data.subarray(0, 4).toString() === 'RIFF' && data.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : null;
    if (!mime) throw bad('Send a JPEG, PNG or WebP image');
    await pool.query('insert into avatars (user_id, mime, data) values ($1,$2,$3) on conflict (user_id) do update set mime = excluded.mime, data = excluded.data', [u.id, mime, data]);
    return one(pool, 'update profiles set avatar_version = avatar_version + 1 where user_id = $1 returning avatar_version as "avatarVersion"', [u.id]);
  });
  app.get('/avatars/:id', async (req, reply) => {
    const a = await one(pool, 'select mime, data from avatars where user_id = $1', [param(req)]);
    if (!a) throw notFound();
    return reply.header('content-type', a.mime).header('cache-control', 'public, max-age=31536000, immutable').send(a.data);
  });

  // Players and friends -----------------------------------------------------------
  app.get('/players', async (req) => {
    const u = await auth(req);
    const { q } = z.object({ q: z.string().min(2).max(30) }).parse(req.query);
    return rows(pool, `select ${CARD('$1')} from profiles p join users x on x.id = p.user_id where p.user_id <> $1 and x.status <> 'suspended' and ${NOT_BLOCKED('$1')}
      and (strpos(lower(p.username), lower($2)) = 1 or p.player_id = upper($2)) order by length(p.username), p.username limit 30`, [u.id, q]);
  });
  app.get('/players/online', async (req) => {
    const u = await auth(req);
    return rows(pool, `select ${CARD('$1')} from profiles p join presence n on n.user_id = p.user_id where p.user_id <> $1 and p.show_online and p.allow_invites = 'everyone' and n.seen_at > now() - interval '25 seconds'
      and ${NOT_BLOCKED('$1')} group by p.user_id order by max(n.seen_at) desc limit 50`, [u.id]);
  });
  app.get('/players/:id', async (req) => {
    const u = await auth(req);
    const p = await one(pool, `select ${CARD('$1')}, p.bio, p.favourite_games as "favouriteGames",
        (select f.requester = $1 from friendships f where f.status = 'pending' and least(f.requester,f.addressee) = least(p.user_id,$1) and greatest(f.requester,f.addressee) = greatest(p.user_id,$1)) as "requestedByMe",
        exists (select 1 from blocks b where b.blocker = $1 and b.blocked = p.user_id) as "blockedByMe"
      from profiles p where p.user_id = $2 and not exists (select 1 from blocks b where b.blocker = p.user_id and b.blocked = $1)`, [u.id, param(req)]);
    if (!p) throw notFound('Player not found');
    const [stats, badges] = await Promise.all([
      rows(pool, 'select game, rating, wins, losses, draws, best_streak from player_stats where user_id = $1', [p.userId]),
      rows(pool, 'select badge from achievements where user_id = $1', [p.userId]),
    ]);
    return { ...p, stats, badges: badges.map((b) => b.badge) };
  });
  app.get('/friends', async (req) => {
    const u = await auth(req);
    return rows(pool, `select ${CARD('$1')}, f.requester = $1 as "requestedByMe" from friendships f join profiles p on p.user_id = case when f.requester = $1 then f.addressee else f.requester end
      where $1 in (f.requester, f.addressee) order by f.status desc, p.username`, [u.id]);
  });
  app.post('/friends/:id', limit(30), async (req) => {
    const u = await auth(req);
    const other = param(req);
    if (other === u.id) throw bad('That is you');
    if (await blocked(pool, u.id, [other])) throw forbidden('You cannot add this player');
    return tx(async (c) => {
      const me = (await one(c, 'select username from profiles where user_id = $1', [u.id]))!.username;
      const accepted = await one(c, `update friendships set status = 'accepted' where requester = $1 and addressee = $2 and status = 'pending' returning 1`, [other, u.id]);
      if (accepted) { await notifyUser(c, other, 'friend', `${me} accepted your friend request`, '', { user: u.id }); return { status: 'accepted' }; }
      const made = await one(c, 'insert into friendships (requester, addressee) values ($1,$2) on conflict do nothing returning 1', [u.id, other]);
      if (made) await notifyUser(c, other, 'friend', `${me} wants to be friends`, '', { user: u.id });
      return { status: 'pending' };
    });
  });
  app.delete('/friends/:id', async (req) => {
    const u = await auth(req);
    await pool.query('delete from friendships where (requester = $1 and addressee = $2) or (requester = $2 and addressee = $1)', [u.id, param(req)]);
    return { ok: true };
  });
  app.get('/blocks', async (req) => { const u = await auth(req); return rows(pool, 'select p.user_id as "userId", p.username from blocks b join profiles p on p.user_id = b.blocked where b.blocker = $1', [u.id]); });
  app.post('/blocks/:id', async (req) => {
    const u = await auth(req);
    await tx(async (c) => {
      await c.query('insert into blocks (blocker, blocked) values ($1,$2) on conflict do nothing', [u.id, param(req)]);
      await c.query('delete from friendships where (requester = $1 and addressee = $2) or (requester = $2 and addressee = $1)', [u.id, param(req)]);
    });
    return { ok: true };
  });
  app.delete('/blocks/:id', async (req) => { const u = await auth(req); await pool.query('delete from blocks where blocker = $1 and blocked = $2', [u.id, param(req)]); return { ok: true }; });
  app.post('/reports', limit(10), async (req) => {
    const u = await auth(req);
    const b = z.object({ subject: uuid.optional(), room: uuid.optional(), reason: z.enum(['cheating', 'abuse', 'fraud', 'dispute', 'other']), details: z.string().max(1000).default('') }).parse(req.body);
    if (!b.subject && !b.room) throw bad('Choose a player or a game to report');
    await pool.query('insert into reports (reporter, subject, room_id, reason, details) values ($1,$2,$3,$4,$5)', [u.id, b.subject ?? null, b.room ?? null, b.reason, b.details]);
    return { ok: true };
  });

  // Nearby: coarse coordinates in, coarse distance bands out ------------------------
  app.post('/nearby/location', limit(6), async (req) => {
    const u = await auth(req);
    const b = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).parse(req.body);
    const r = await pool.query('update profiles set lat = round($2::numeric, 2), lng = round($3::numeric, 2), located_at = now() where user_id = $1 and nearby_visible', [u.id, b.lat, b.lng]);
    if (!r.rowCount) throw forbidden('Turn on nearby visibility first', 'nearby_off');
    return { ok: true };
  });
  app.get('/nearby', limit(30), async (req) => {
    const u = await auth(req);
    const { radius } = z.object({ radius: z.coerce.number().min(2).max(200).default(25) }).parse(req.query);
    const me = (await one(pool, 'select nearby_visible, lat, lng from profiles where user_id = $1', [u.id]))!;
    if (!me.nearby_visible || me.lat === null) throw forbidden('Share your approximate location to see players nearby', 'nearby_off');
    const found = await rows(pool, `select * from (select ${CARD('$1')}, 12742 * asin(sqrt(power(sin(radians(p.lat - $2::numeric)::float / 2), 2) + cos(radians($2::numeric)) * cos(radians(p.lat)) * power(sin(radians(p.lng - $3::numeric)::float / 2), 2))) as km
        from profiles p where p.nearby_visible and p.user_id <> $1 and p.located_at > now() - interval '60 minutes' and p.lat between $2::numeric - $4::numeric / 110 and $2::numeric + $4::numeric / 110 and ${NOT_BLOCKED('$1')}) x
      where km <= $4 order by online desc, km limit 100`, [u.id, me.lat, me.lng, radius]);
    // Bands, not distances, so nobody can be located by measuring from several places.
    const bands = [2, 5, 10, 25, 50];
    return found.map(({ km, ...p }) => {
      const b = bands.find((n) => km < n);
      return { ...p, distance: b ? `Under ${b} km` : 'Over 50 km' };
    });
  });

  // Games and rooms ------------------------------------------------------------------
  app.get('/games', async () => (await rows(pool, `select id, name, tagline, min_players as "minPlayers", max_players as "maxPlayers", turn_seconds as "turnSeconds", match_seconds as "matchSeconds", min_stake as "minStake", max_stake as "maxStake",
      (select count(*)::int from boardrooms r where r.game = g.id and r.status = 'active') as live from games g where enabled order by sort`)).map((g) => ({ ...g, rules: RULES[g.id as keyof typeof RULES] })));

  const ROOM_CARD = `r.id, r.code, r.game, g.name as "gameName", r.visibility, r.seats, r.stake, r.status, r.created_at as "createdAt", r.allow_spectators as "allowSpectators", h.username as host, h.user_id as "hostId", h.avatar_version as "avatarVersion",
    (select count(*)::int from boardroom_seats s where s.room_id = r.id) as filled, (select count(*)::int from spectators s where s.room_id = r.id and s.last_seen_at > now() - interval '40 seconds') as watching,
    (select array_agg(pp.username order by s.seat) from boardroom_seats s join profiles pp using (user_id) where s.room_id = r.id) as players,
    case when r.stake > 0 then r.stake * r.seats - (r.stake * r.seats * ch.commission_bps) / 10000 else 0 end as prize`;
  const ROOM_FROM = `from boardrooms r join games g on g.id = r.game join profiles h on h.user_id = r.host_id left join challenges ch on ch.room_id = r.id`;
  app.get('/rooms', async (req) => {
    const u = await auth(req);
    const f = z.object({ tab: z.enum(['challenges', 'public', 'live']).default('public'), game: GAME.optional(), minStake: z.coerce.number().int().min(0).default(0), maxStake: z.coerce.number().int().min(0).optional() }).parse(req.query);
    const where = f.tab === 'live' ? `r.status = 'active' and r.allow_spectators` : `r.status = 'open' and r.stake ${f.tab === 'challenges' ? '> 0' : '>= 0'} and (select count(*) from boardroom_seats s where s.room_id = r.id) < r.seats
      and ${ONLINE('r.host_id')}`;
    return rows(pool, `select ${ROOM_CARD} ${ROOM_FROM} where r.visibility = 'public' and ${where} and ($2::text is null or r.game = $2) and r.stake >= $3 and ($4::bigint is null or r.stake <= $4)
      and not exists (select 1 from blocks b where (b.blocker = r.host_id and b.blocked = $1) or (b.blocked = r.host_id and b.blocker = $1)) order by r.created_at desc limit 60`, [u.id, f.game ?? null, f.minStake, f.maxStake ?? null]);
  });
  app.get('/rooms/recent', async (req) => {
    const u = await auth(req);
    return rows(pool, `select ${ROOM_CARD}, x.winners, x.draw, x.reason, x.created_at as "endedAt" ${ROOM_FROM} join game_sessions gs on gs.room_id = r.id join game_results x on x.session_id = gs.id
      where exists (select 1 from game_players p where p.session_id = gs.id and p.user_id = $1) order by x.created_at desc limit 20`, [u.id]);
  });
  app.get('/rooms/code/:code', limit(20), async (req) => {
    await auth(req);
    const r = await one(pool, `select id from boardrooms where code = upper($1) and status in ('open','countdown','active')`, [String((req.params as any).code).slice(0, 10)]);
    if (!r) throw notFound('No open room has that code');
    return r;
  });
  app.post('/rooms', limit(20), async (req) => {
    const u = await auth(req);
    const b = z.object({ game: GAME, visibility: z.enum(['public', 'private']), seats: z.number().int().min(2).max(4), stake: z.number().int().min(0).max(1e9).default(0), allowSpectators: z.boolean().default(true) }).parse(req.body);
    const r = await tx((c) => createRoom(c, u.id, b, geo(req)));
    return { id: r.id, code: r.code };
  });
  app.get('/rooms/:id', async (req) => {
    const u = await auth(req);
    const b = await loadRoom(pool, param(req));
    if (!b) throw notFound('Room not found');
    if (!mayView(b, u.id, (req.query as any).code)) throw forbidden('This room is private');
    return presentRoom(b, u.id);
  });
  app.post('/rooms/:id/join', limit(30), async (req) => {
    const u = await auth(req);
    const b = z.object({ code: z.string().max(10).optional() }).parse(req.body ?? {});
    await tx((c) => joinRoom(c, u.id, param(req), b.code, geo(req)));
    return { ok: true };
  });
  app.post('/rooms/:id/leave', async (req) => { const u = await auth(req); await tx((c) => leaveRoom(c, u.id, param(req))); return { ok: true }; });
  app.post('/rooms/:id/ready', async (req) => {
    const u = await auth(req);
    const b = z.object({ ready: z.boolean() }).parse(req.body);
    await tx((c) => setReady(c, u.id, param(req), b.ready));
    return { ok: true };
  });
  app.post('/rooms/:id/invite', limit(30), async (req) => {
    const u = await auth(req);
    const b = z.object({ userId: uuid }).parse(req.body);
    await tx((c) => invite(c, u.id, param(req), b.userId));
    return { ok: true };
  });
  app.post('/rooms/:id/move', limit(180), async (req) => {
    const u = await auth(req);
    const b = z.object({ version: z.number().int(), move: z.object({ type: z.string().max(20) }).loose() }).parse(req.body);
    await tx((c) => playMove(c, u.id, param(req), b.move, b.version));
    return { ok: true };
  });
  app.post('/rooms/:id/resign', async (req) => { const u = await auth(req); await tx((c) => resign(c, u.id, param(req))); return { ok: true }; });
  app.post('/rooms/:id/rematch', limit(20), async (req) => { const u = await auth(req); const r = await tx((c) => rematch(c, u.id, param(req), geo(req))); return { id: r.id }; });
  app.post('/rooms/:id/chat', limit(20), async (req) => {
    const u = await auth(req);
    const b = z.object({ body: z.string().trim().min(1).max(200) }).parse(req.body);
    // Only seated players may write, so spectators cannot coach.
    if (!(await one(pool, 'select 1 from boardroom_seats where room_id = $1 and user_id = $2', [param(req), u.id]))) throw forbidden('Only players can chat here');
    await pool.query('insert into room_messages (room_id, user_id, body) values ($1,$2,$3)', [param(req), u.id, b.body]);
    await emit(pool, { room: param(req) });
    return { ok: true };
  });

  app.get('/invitations', async (req) => {
    const u = await auth(req);
    return rows(pool, `select i.id as "invitationId", f.username as "from", ${ROOM_CARD} ${ROOM_FROM} join boardroom_invitations i on i.room_id = r.id join profiles f on f.user_id = i.from_user
      where i.to_user = $1 and i.status = 'pending' and r.status = 'open' order by i.created_at desc limit 30`, [u.id]);
  });
  app.post('/invitations/:id/decline', async (req) => {
    const u = await auth(req);
    await tx(async (c) => {
      const i = await one(c, `update boardroom_invitations set status = 'declined' where id = $1 and to_user = $2 and status = 'pending' returning room_id, from_user`, [param(req), u.id]);
      if (!i) throw notFound('Invitation not found');
      const me = (await one(c, 'select username from profiles where user_id = $1', [u.id]))!.username;
      await notifyUser(c, i.from_user, 'invitation_declined', `${me} declined your invitation`, '', { room: i.room_id });
      await emit(c, { room: i.room_id });
    });
    return { ok: true };
  });

  app.post('/matchmaking', limit(30), async (req) => {
    const u = await auth(req);
    const b = z.object({ game: GAME, seats: z.number().int().min(2).max(4), skillBased: z.boolean().default(true) }).parse(req.body);
    const g = await one(pool, 'select min_players, max_players from games where id = $1 and enabled', [b.game]);
    if (!g || b.seats < g.min_players || b.seats > g.max_players) throw bad('That game does not support this number of players');
    if (await one(pool, `select 1 from boardroom_seats s join boardrooms r on r.id = s.room_id where s.user_id = $1 and r.status in ('open','countdown','active')
      and not exists (select 1 from game_sessions g join game_players p on p.session_id = g.id where g.room_id = r.id and p.user_id = $1 and p.eliminated)`, [u.id])) throw conflict('You are already in a boardroom. Leave it first', 'already_in_room');
    await pool.query(`insert into matchmaking_queue (user_id, game, seats, skill_based, rating) values ($1,$2,$3,$4, coalesce((select rating from player_stats where user_id = $1 and game = $2), 1200))
      on conflict (user_id) do update set game = excluded.game, seats = excluded.seats, skill_based = excluded.skill_based, rating = excluded.rating, enqueued_at = now()`, [u.id, b.game, b.seats, b.skillBased]);
    return { ok: true };
  });
  app.delete('/matchmaking', async (req) => { const u = await auth(req); await pool.query('delete from matchmaking_queue where user_id = $1', [u.id]); return { ok: true }; });

  app.get('/notifications', async (req) => {
    const u = await auth(req);
    return rows(pool, 'select id, kind, title, body, data, read_at as "readAt", created_at as "at" from notifications where user_id = $1 order by id desc limit 50', [u.id]);
  });
  app.post('/notifications/read', async (req) => { const u = await auth(req); await pool.query('update notifications set read_at = now() where user_id = $1 and read_at is null', [u.id]); return { ok: true }; });

  // Wallet ------------------------------------------------------------------------------
  app.get('/wallet', async (req) => {
    const u = await auth(req);
    const [w, totals, stakes] = await Promise.all([
      one(pool, 'select available, locked from wallets where user_id = $1', [u.id]),
      one(pool, `select coalesce(sum(available_delta) filter (where kind = 'winnings'),0)::bigint as winnings, coalesce(-sum(locked_delta) filter (where kind = 'stake_loss'),0)::bigint as staked from wallet_transactions where user_id = $1`, [u.id]),
      rows(pool, `select r.id, g.name as "gameName", s.amount, r.status from challenge_stakes s join boardrooms r on r.id = s.room_id join games g on g.id = r.game where s.user_id = $1 and s.status = 'locked'`, [u.id]),
    ]);
    return { ...w, ...totals, lockedStakes: stakes };
  });
  app.get('/wallet/transactions', async (req) => {
    const u = await auth(req);
    const { before } = z.object({ before: z.coerce.number().int().optional() }).parse(req.query);
    return rows(pool, `select id, kind, available_delta as "available", locked_delta as "locked", available_after as "balance", commission, note, room_id as "room", created_at as "at" from wallet_transactions
      where user_id = $1 and ($2::bigint is null or id < $2) order by id desc limit 40`, [u.id, before ?? null]);
  });
  app.get('/boardcoin', async (req) => boardcoinInfo((await auth(req)).id));
  app.put('/boardcoin/news', async (req) => {
    const u = await auth(req);
    const { on } = z.object({ on: z.boolean() }).parse(req.body);
    await pool.query(on ? 'insert into news_list (user_id) values ($1) on conflict do nothing' : 'delete from news_list where user_id = $1', [u.id]);
    return { ok: true };
  });
  app.get('/packages', async (req) => {
    await auth(req);
    return { providers: await activeProviders(), packages: await rows(pool, `select id, name, coins, price_minor as "priceMinor", currency from boardcoin_packages where active order by sort, coins`) };
  });
  app.post('/payments', limit(10), async (req) => {
    const u = await auth(req);
    const b = z.object({ packageId: uuid, provider: z.enum(['paystack', 'flutterwave', 'sandbox']) }).parse(req.body);
    return startPayment(u, b.packageId, b.provider);
  });
  const RECEIPT = `y.id, y.reference, y.provider, y.provider_ref as "providerRef", y.coins, y.amount_minor as "amountMinor", y.currency, y.status, y.created_at as "createdAt", y.paid_at as "paidAt", k.name as package`;
  app.get('/payments', async (req) => { const u = await auth(req); return rows(pool, `select ${RECEIPT} from payments y join boardcoin_packages k on k.id = y.package_id where y.user_id = $1 order by y.created_at desc limit 50`, [u.id]); });
  app.post('/payments/:reference/check', limit(20), async (req) => {
    const u = await auth(req);
    const ref = String((req.params as any).reference);
    if (!(await one(pool, 'select 1 from payments where reference = $1 and user_id = $2', [ref, u.id]))) throw notFound('Payment not found');
    await confirmPayment(ref);
    return one(pool, `select ${RECEIPT} from payments y join boardcoin_packages k on k.id = y.package_id where y.reference = $1`, [ref]);
  });
  await app.register(async (hooks) => {
    hooks.removeContentTypeParser('application/json');
    hooks.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_r, b, done) => done(null, b));
    for (const p of ['paystack', 'flutterwave'] as const) {
      hooks.post(`/webhooks/${p}`, async (req) => ({ outcome: await handleWebhook(p, req.body as Buffer, req.headers) }));
    }
  });
  if (config.sandboxPayments) {
    app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_r, _b, done) => done(null, {}));
    app.get('/sandbox/checkout/:ref', async (req, reply) => {
      const ref = String((req.params as any).ref).replace(/[^a-z0-9_]/g, '');
      return reply.type('text/html').send(`<!doctype html><meta name=viewport content="width=device-width"><title>Sandbox checkout</title><body style="font:18px system-ui;padding:2rem"><h1>Sandbox checkout</h1><p>Development only. No money moves.</p><form method=post action="/api/sandbox/checkout/${ref}"><button style="font-size:18px;padding:.8rem 1.4rem">Pay ${ref}</button></form>`);
    });
    app.post('/sandbox/checkout/:ref', async (req, reply) => {
      const ref = String((req.params as any).ref);
      sandboxPaid.add(ref);
      await confirmPayment(ref);
      return reply.redirect(`${config.appUrl}/payment?reference=${encodeURIComponent(ref)}`, 303);
    });
  }
}
