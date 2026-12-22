import { one, notifyUser, pool, rows, type Db, type Tx } from './db';
import { getSettings, type Settings } from './settings';
import { post } from './wallet';

/** Games shorter than this many moves earn nothing, so instant resignations cannot be farmed. */
export const MIN_MOVES = 6;
export const STREAK_DAYS = 7;
/** Standing is based only on coins earned by playing, never on coins bought or won from other players. */
export const RANKS = [['Pawn', 0], ['Knight', 100], ['Bishop', 400], ['Rook', 1200], ['Queen', 3000], ['King', 7500]] as const;

/** The daily rate halves each time the community has earned another full era of coins. */
export function eraOf(issued: number, s: Pick<Settings, 'daily_reward' | 'era_size'>) {
  const era = Math.floor(issued / s.era_size) + 1;
  return { era, base: s.daily_reward ? Math.max(1, Math.floor(s.daily_reward / 2 ** (era - 1))) : 0 };
}
/** Day 1 pays the base rate; it climbs evenly to double on day 7 and stays there while the streak lasts. */
export const rewardFor = (base: number, streak: number) => base + Math.floor((base * (Math.min(streak, STREAK_DAYS) - 1)) / (STREAK_DAYS - 1));

const ISSUED = 'select coalesce(sum(amount),0)::bigint as n from play_rewards';
const TODAY = `(now() at time zone 'utc')::date`;

/** Called inside the transaction that finishes a game. Pays each eligible player at most once a day. */
export async function rewardPlay(c: Tx, userId: string, roomId: string, moves: number) {
  if (moves < MIN_MOVES) return;
  const s = await getSettings(c);
  if (!s.daily_reward) return;
  const u = await one(c, `select 1 from users where id = $1 and status = 'active' and email_verified_at is not null`, [userId]);
  if (!u || (await one(c, `select 1 from play_rewards where user_id = $1 and day = ${TODAY}`, [userId]))) return;
  const { era, base } = eraOf((await one(c, ISSUED))!.n, s);
  const y = await one(c, `select streak from play_rewards where user_id = $1 and day = ${TODAY} - 1`, [userId]);
  const streak = (y?.streak ?? 0) + 1, amount = rewardFor(base, streak);
  const r = await one(c, `insert into play_rewards (user_id, day, amount, streak, era, room_id) values ($1, ${TODAY}, $2, $3, $4, $5) on conflict do nothing returning day::text as day`, [userId, amount, streak, era, roomId]);
  if (!r) return;
  await post(c, { userId, kind: 'play_reward', available: amount, locked: 0, roomId, key: `play:${userId}:${r.day}`, note: `Day ${streak} streak` });
  await notifyUser(c, userId, 'play_reward', `+${amount} Boardcoins. Proof of Play accepted`, streak > 1 ? `${streak} days running. Come back tomorrow to keep the streak.` : 'Play again tomorrow and the reward grows.', {});
}

let cached: { at: number; data: Record<string, number> } | null = null;
/** Community totals straight from the ledger, refreshed at most every 30 seconds. */
async function pulse(db: Db) {
  if (cached && Date.now() - cached.at < 30_000) return cached.data;
  const data = (await one(db, `select (${ISSUED}) as issued,
      (select coalesce(sum(available + locked),0)::bigint from wallets) as held,
      (select coalesce(sum(amount),0)::bigint from play_rewards where day = ${TODAY}) as "earnedToday",
      (select count(*)::int from play_rewards where day = ${TODAY}) as "playersToday",
      (select count(*)::int from game_results g join game_sessions s on s.id = g.session_id where s.ended_at > now() - interval '24 hours') as "gamesToday"`)) as Record<string, number>;
  cached = { at: Date.now(), data };
  return data;
}

export async function boardcoinInfo(userId: string) {
  const [s, p, days, me] = await Promise.all([
    getSettings(pool), pulse(pool),
    rows(pool, `select amount, streak, day = ${TODAY} as today from play_rewards where user_id = $1 and day >= ${TODAY} - 1 order by day desc`, [userId]),
    one(pool, `select (select coalesce(sum(amount),0)::bigint from play_rewards where user_id = $1) as earned, exists (select 1 from news_list where user_id = $1) as listed,
      extract(epoch from date_trunc('day', now() at time zone 'utc') + interval '1 day' - (now() at time zone 'utc'))::int as "resetsIn"`, [userId]),
  ]);
  const { era, base } = eraOf(p.issued, s);
  const done = days.find((d) => d.today), streak = days[0]?.streak ?? 0;
  const at = RANKS.findLastIndex(([, min]) => me!.earned >= min);
  return {
    today: done ? done.amount : null, streak, next: base ? rewardFor(base, streak + 1) : 0, resetsIn: me!.resetsIn,
    week: Array.from({ length: STREAK_DAYS }, (_, i) => (base ? rewardFor(base, i + 1) : 0)),
    era: { number: era, base, next: Math.max(1, Math.floor(base / 2)), earned: p.issued - (era - 1) * s.era_size, size: s.era_size },
    pulse: { held: p.held, earnedToday: p.earnedToday, playersToday: p.playersToday, gamesToday: p.gamesToday },
    rank: { name: RANKS[at][0], earned: me!.earned, from: RANKS[at][1], next: RANKS[at + 1]?.[0] ?? null, at: RANKS[at + 1]?.[1] ?? null },
    teaser: s.teaser_enabled ? { title: s.teaser_title, text: s.teaser_text, listed: me!.listed } : null,
  };
}
