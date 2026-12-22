import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthUser } from './auth';
import { audit, emit, notifyUser, one, pool, rows, tx } from './db';
import { bad, forbidden, notFound } from './errors';
import { CURRENCIES, confirmPayment, providers } from './payments';
import { voidRoom } from './play';
import { getSettings, saveSettings, settingsSchema } from './settings';
import { post, reconcile } from './wallet';

type Permission = 'users.read' | 'users.write' | 'wallet.read' | 'wallet.write' | 'rooms.read' | 'rooms.write' | 'reports' | 'revenue' | 'games' | 'settings' | 'admins';
const ROLES: Record<string, Permission[]> = {
  owner: ['users.read', 'users.write', 'wallet.read', 'wallet.write', 'rooms.read', 'rooms.write', 'reports', 'revenue', 'games', 'settings', 'admins'],
  finance: ['users.read', 'wallet.read', 'wallet.write', 'rooms.read', 'revenue'],
  moderator: ['users.read', 'users.write', 'rooms.read', 'rooms.write', 'reports'],
  support: ['users.read', 'wallet.read', 'rooms.read', 'reports'],
};
const uuid = z.uuid();
const page = z.object({ q: z.string().max(80).default(''), status: z.string().max(20).default(''), before: z.coerce.number().int().optional() });

export function adminRoutes(app: FastifyInstance, authenticate: (req: FastifyRequest) => Promise<AuthUser>) {
  const guard = async (req: FastifyRequest, p?: Permission) => {
    const u = await authenticate(req);
    const a = await one(pool, 'select role from admin_users where user_id = $1', [u.id]);
    if (!a) throw forbidden('Administrators only');
    if (Date.now() - u.sessionCreated.getTime() > 12 * 3600_000) throw forbidden('Sign in again to use the dashboard', 'reauth');
    if (p && !ROLES[a.role].includes(p)) throw forbidden(`Your role (${a.role}) cannot do this`);
    return { id: u.id, role: a.role as string };
  };
  const id = (req: FastifyRequest) => uuid.parse((req.params as any).id);

  app.get('/admin/api/me', async (req) => { const a = await guard(req); return { ...a, permissions: ROLES[a.role] }; });

  app.get('/admin/api/overview', async (req) => {
    await guard(req);
    return one(pool, `select
      (select count(*) from users)::int as users,
      (select count(distinct user_id) from presence where seen_at > now() - interval '25 seconds')::int as online,
      (select count(*) from boardrooms where status = 'active')::int as active_games,
      (select count(*) from boardrooms where status in ('open','countdown'))::int as open_rooms,
      (select coalesce(sum(locked),0) from wallets)::bigint as coins_locked,
      (select count(*) from reports where status = 'open')::int as open_reports,
      (select count(*) from fraud_flags where status = 'open')::int as open_flags,
      (select coalesce(sum(amount),0) from play_rewards)::bigint as play_rewards, (select count(*) from news_list)::int as news_list,
      (select count(*) from payments where status = 'mismatch')::int as payment_mismatches`);
  });

  // Users
  app.get('/admin/api/users', async (req) => {
    await guard(req, 'users.read');
    const f = page.parse(req.query);
    return rows(pool, `select u.id, u.email, u.status, u.kyc_status, u.country, u.date_of_birth, u.email_verified_at, u.created_at, p.username, p.player_id, p.last_seen_at, w.available, w.locked,
        (select count(*)::int from reports r where r.subject = u.id) as reports
      from users u join profiles p on p.user_id = u.id join wallets w on w.user_id = u.id
      where ($1 = '' or strpos(lower(p.username), lower($1)) > 0 or strpos(lower(u.email), lower($1)) > 0 or p.player_id = upper($1)) and ($2 = '' or u.status = $2 or u.kyc_status = $2)
      order by u.created_at desc limit 100`, [f.q, f.status]);
  });
  app.patch('/admin/api/users/:id', async (req) => {
    const a = await guard(req, 'users.write');
    const b = z.object({ status: z.enum(['active', 'restricted', 'suspended']).optional(), kyc_status: z.enum(['none', 'pending', 'verified', 'rejected']).optional(), reason: z.string().min(3).max(300) }).parse(req.body);
    const target = id(req);
    if (target === a.id) throw bad('You cannot change your own account here');
    if (a.role !== 'owner' && (await one(pool, 'select 1 from admin_users where user_id = $1', [target]))) throw forbidden('Only an owner can change an administrator');
    await tx(async (c) => {
      const u = await one(c, 'update users set status = coalesce($2, status), kyc_status = coalesce($3, kyc_status) where id = $1 returning id', [target, b.status ?? null, b.kyc_status ?? null]);
      if (!u) throw notFound();
      if (b.status === 'suspended') await c.query('delete from auth_sessions where user_id = $1', [target]);
      await audit(c, a.id, 'user.update', target, b, req.ip);
    });
    return { ok: true };
  });

  // Boardcoins
  app.get('/admin/api/transactions', async (req) => {
    await guard(req, 'wallet.read');
    const f = page.parse(req.query);
    return rows(pool, `select t.*, p.username from wallet_transactions t join profiles p using (user_id)
      where ($1 = '' or lower(p.username) = lower($1) or t.room_id::text = $1) and ($2 = '' or t.kind = $2) and ($3::bigint is null or t.id < $3) order by t.id desc limit 100`, [f.q, f.status, f.before ?? null]);
  });
  app.post('/admin/api/users/:id/adjust', async (req) => {
    const a = await guard(req, 'wallet.write');
    const b = z.object({ amount: z.number().int().min(-1e6).max(1e6).refine((n) => n !== 0), reason: z.string().min(5).max(200), key: z.uuid() }).parse(req.body);
    if (id(req) === a.id) throw bad('You cannot adjust your own wallet');
    await tx(async (c) => {
      const posted = await post(c, { userId: id(req), kind: 'adjustment', available: b.amount, locked: 0, key: `adjust:${b.key}`, note: b.reason });
      if (posted) await audit(c, a.id, 'wallet.adjust', id(req), b, req.ip);
    });
    return { ok: true };
  });
  app.get('/admin/api/payments', async (req) => {
    await guard(req, 'wallet.read');
    const f = page.parse(req.query);
    return rows(pool, `select y.*, p.username from payments y join profiles p using (user_id) where ($1 = '' or y.reference = $1 or lower(p.username) = lower($1)) and ($2 = '' or y.status = $2) order by y.created_at desc limit 100`, [f.q, f.status]);
  });
  app.post('/admin/api/payments/:id/recheck', async (req) => {
    const a = await guard(req, 'wallet.write');
    const p = await one(pool, 'select reference from payments where id = $1', [id(req)]);
    if (!p) throw notFound();
    const r = await confirmPayment(p.reference);
    await audit(pool, a.id, 'payment.recheck', id(req), r, req.ip);
    return r;
  });
  app.get('/admin/api/reconcile', async (req) => { await guard(req, 'wallet.read'); return reconcile(pool); });
  app.get('/admin/api/packages', async (req) => { await guard(req, 'wallet.read'); return rows(pool, 'select * from boardcoin_packages order by sort, coins'); });
  const pkg = z.object({
    name: z.string().min(1).max(40), coins: z.number().int().min(1).max(1e7), price_minor: z.number().int().min(1).nullable(),
    currency: z.enum(CURRENCIES as [string, ...string[]]).nullable(), active: z.boolean(), sort: z.number().int().default(0),
  }).refine((p) => (p.price_minor === null) === (p.currency === null), 'Set a price and a currency together');
  app.put('/admin/api/packages/:id', async (req) => {
    const a = await guard(req, 'wallet.write');
    const b = pkg.parse(req.body);
    const pid = (req.params as any).id === 'new' ? null : id(req);
    return tx(async (c) => {
      const args = [b.name, b.coins, b.price_minor, b.currency, b.active, b.sort];
      const r = pid
        ? await one(c, 'update boardcoin_packages set name=$1, coins=$2, price_minor=$3, currency=$4, active=$5, sort=$6 where id=$7 returning *', [...args, pid])
        : await one(c, 'insert into boardcoin_packages (name, coins, price_minor, currency, active, sort) values ($1,$2,$3,$4,$5,$6) returning *', args);
      if (!r) throw notFound();
      await audit(c, a.id, 'package.save', r.id, b, req.ip);
      return r;
    });
  });

  // Boardrooms and disputes
  app.get('/admin/api/rooms', async (req) => {
    await guard(req, 'rooms.read');
    const f = page.parse(req.query);
    return rows(pool, `select r.id, r.code, r.game, r.status, r.visibility, r.seats, r.stake, r.created_at, r.close_reason, ch.status as challenge_status, s.version as moves,
        (select array_agg(p.username order by x.seat) from boardroom_seats x join profiles p using (user_id) where x.room_id = r.id) as players
      from boardrooms r left join challenges ch on ch.room_id = r.id left join game_sessions s on s.room_id = r.id
      where ($1 = '' or r.code = upper($1) or r.id::text = $1 or r.game = $1) and ($2 = '' or r.status = $2) order by r.created_at desc limit 100`, [f.q, f.status]);
  });
  app.get('/admin/api/rooms/:id', async (req) => {
    const a = await guard(req, 'rooms.read');
    const room = await one(pool, 'select * from boardrooms where id = $1', [id(req)]);
    if (!room) throw notFound();
    const session = await one(pool, 'select * from game_sessions where room_id = $1', [room.id]);
    // The full state includes hidden cards, so looking at a live game is itself logged.
    if (session?.status === 'active') await audit(pool, a.id, 'room.inspect_live', room.id, {}, req.ip);
    const [players, moves, result, ledger] = await Promise.all([
      session ? rows(pool, 'select g.seat, g.user_id, p.username, g.eliminated, g.timeouts, g.disconnected_at from game_players g join profiles p using (user_id) where session_id = $1 order by seat', [session.id]) : [],
      session ? rows(pool, 'select version, seat, kind, move, state_hash, created_at from game_moves where session_id = $1 order by version', [session.id]) : [],
      session ? one(pool, 'select * from game_results where session_id = $1', [session.id]) : null,
      rows(pool, 'select t.*, p.username from wallet_transactions t join profiles p using (user_id) where room_id = $1 order by id', [room.id]),
    ]);
    return { room, session, players, moves, result: result ?? null, ledger };
  });
  app.post('/admin/api/rooms/:id/void', async (req) => {
    const a = await guard(req, 'rooms.write');
    const b = z.object({ reason: z.string().min(3).max(200) }).parse(req.body);
    await tx((c) => voidRoom(c, id(req), b.reason, a.id));
    return { ok: true };
  });
  app.get('/admin/api/reports', async (req) => {
    await guard(req, 'reports');
    const f = page.parse(req.query);
    return rows(pool, `select r.*, a.username as reporter_name, b.username as subject_name from reports r join profiles a on a.user_id = r.reporter left join profiles b on b.user_id = r.subject
      where ($1 = '' or r.status = $1) order by r.created_at desc limit 100`, [f.status]);
  });
  app.post('/admin/api/reports/:id', async (req) => {
    const a = await guard(req, 'reports');
    const b = z.object({ status: z.enum(['resolved', 'dismissed']), resolution: z.string().min(3).max(500) }).parse(req.body);
    await tx(async (c) => {
      const r = await one(c, `update reports set status=$2, resolution=$3, resolved_by=$4, resolved_at=now() where id=$1 and status='open' returning reporter`, [id(req), b.status, b.resolution, a.id]);
      if (!r) throw notFound('Report not found or already closed');
      await notifyUser(c, r.reporter, 'report', 'Your report was reviewed', b.resolution);
      await audit(c, a.id, 'report.close', id(req), b, req.ip);
    });
    return { ok: true };
  });
  app.get('/admin/api/flags', async (req) => {
    await guard(req, 'reports');
    return rows(pool, `select f.*, (select array_agg(username) from profiles where user_id = any(f.users)) as usernames from fraud_flags f order by (status = 'open') desc, id desc limit 100`);
  });
  app.post('/admin/api/flags/:id/review', async (req) => {
    const a = await guard(req, 'reports');
    const fid = z.coerce.number().int().parse((req.params as any).id);
    await pool.query(`update fraud_flags set status = 'reviewed' where id = $1`, [fid]);
    await audit(pool, a.id, 'flag.review', String(fid), {}, req.ip);
    return { ok: true };
  });

  // Revenue
  app.get('/admin/api/revenue', async (req) => {
    await guard(req, 'revenue');
    const series = (unit: string, back: string) => rows(pool, `select date_trunc('${unit}', created_at) as period, sum(amount)::bigint as commission, sum(pool)::bigint as staked, count(*)::int as games
      from platform_commissions where created_at > now() - interval '${back}' group by 1 order by 1`);
    const [totals, daily, weekly, monthly, byGame, purchases] = await Promise.all([
      one(pool, 'select coalesce(sum(amount),0)::bigint as commission, coalesce(sum(pool),0)::bigint as staked, count(*)::int as games from platform_commissions'),
      series('day', '30 days'), series('week', '26 weeks'), series('month', '24 months'),
      rows(pool, `select g.id, g.name, coalesce(sum(p.amount),0)::bigint as commission, coalesce(sum(p.pool),0)::bigint as staked, count(p.id)::int as games from games g left join platform_commissions p on p.game = g.id group by g.id order by g.sort`),
      rows(pool, `select currency, sum(amount_minor)::bigint as amount_minor, sum(coins)::bigint as coins, count(*)::int as payments from payments where status = 'paid' group by currency`),
    ]);
    return { totals, daily, weekly, monthly, byGame, purchases };
  });

  // Games and settings
  app.get('/admin/api/games', async (req) => { await guard(req); return rows(pool, 'select * from games order by sort'); });
  app.put('/admin/api/games/:game', async (req) => {
    const a = await guard(req, 'games');
    const b = z.object({
      name: z.string().trim().min(2).max(30), enabled: z.boolean(), min_players: z.number().int().min(2).max(4), max_players: z.number().int().min(2).max(4), turn_seconds: z.number().int().min(5).max(3600),
      match_seconds: z.number().int().min(60).max(10800).nullable(), min_stake: z.number().int().min(1), max_stake: z.number().int().min(1), options: z.record(z.string(), z.unknown()),
    }).refine((g) => g.max_stake >= g.min_stake && g.max_players >= g.min_players, 'Maximum is below minimum').parse(req.body);
    const game = String((req.params as any).game);
    const r = await one(pool, `update games set enabled=$2, min_players=$3, max_players=$4, turn_seconds=$5, match_seconds=$6, min_stake=$7, max_stake=$8, options=$9, name=$10 where id=$1 returning *`,
      [game, b.enabled, b.min_players, b.max_players, b.turn_seconds, b.match_seconds, b.min_stake, b.max_stake, b.options, b.name]);
    if (!r) throw notFound();
    await audit(pool, a.id, 'game.update', game, b, req.ip);
    return r;
  });
  app.get('/admin/api/settings', async (req) => {
    await guard(req);
    return { settings: await getSettings(pool), providers: Object.fromEntries(Object.entries(providers).map(([k, p]) => [k, p.configured()])) };
  });
  app.patch('/admin/api/settings', async (req) => {
    const a = await guard(req, 'settings');
    const keys = settingsSchema.keyof().options as string[];
    const b = z.record(z.string(), z.unknown()).parse(req.body);
    if (Object.keys(b).some((k) => !keys.includes(k))) throw bad('Unknown setting');
    return tx(async (c) => {
      const before = await getSettings(c);
      let next;
      try { next = await saveSettings(c, b as any); } catch (e) { if (e instanceof z.ZodError) throw e; throw bad((e as Error).message); }
      await audit(c, a.id, 'settings.update', null, { before: Object.fromEntries(Object.keys(b).map((k) => [k, (before as any)[k]])), after: b }, req.ip);
      return next;
    });
  });
  app.post('/admin/api/broadcast', async (req) => {
    const a = await guard(req, 'settings');
    const { listOnly, ...b } = z.object({ title: z.string().min(3).max(80), body: z.string().max(300), listOnly: z.boolean().default(false) }).parse(req.body);
    await tx(async (c) => {
      const to = await rows(c, `insert into notifications (user_id, kind, title, body) select id, 'news', $1, $2 from users where status <> 'suspended' and (not $3 or id in (select user_id from news_list)) returning user_id`, [b.title, b.body, listOnly]);
      const sent = new Set(to.map((t) => t.user_id));
      for (const u of (await rows(c, `select distinct user_id from presence`)).filter((p) => sent.has(p.user_id))) await emit(c, { user: u.user_id, msg: { t: 'notification', kind: 'news', ...b, data: {} } });
      await audit(c, a.id, 'broadcast', null, { ...b, listOnly, recipients: to.length }, req.ip);
    });
    return { ok: true };
  });
  app.get('/admin/api/admins', async (req) => {
    await guard(req, 'admins');
    return rows(pool, 'select a.user_id, a.role, a.created_at, p.username, u.email from admin_users a join profiles p using (user_id) join users u on u.id = a.user_id order by a.created_at');
  });
  app.put('/admin/api/admins/:id', async (req) => {
    const a = await guard(req, 'admins');
    const b = z.object({ role: z.enum(['owner', 'finance', 'moderator', 'support', 'none']) }).parse(req.body);
    if (id(req) === a.id) throw bad('You cannot change your own role');
    await tx(async (c) => {
      if (b.role === 'none') await c.query('delete from admin_users where user_id = $1', [id(req)]);
      else await c.query('insert into admin_users (user_id, role) values ($1,$2) on conflict (user_id) do update set role = excluded.role', [id(req), b.role]);
      await audit(c, a.id, 'admin.role', id(req), b, req.ip);
    });
    return { ok: true };
  });
  app.get('/admin/api/audit', async (req) => {
    await guard(req, 'admins');
    const f = page.parse(req.query);
    return rows(pool, `select l.*, p.username from audit_logs l left join profiles p on p.user_id = l.actor where ($1 = '' or l.action like $1 || '%' or l.target = $1) and ($2::bigint is null or l.id < $2) order by l.id desc limit 100`, [f.q, f.before ?? null]);
  });
}
