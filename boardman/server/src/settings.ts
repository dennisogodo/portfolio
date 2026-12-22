import { z } from 'zod';
import { rows, type Db } from './db';

const country = z.string().regex(/^[A-Z]{2}$/);
/** Every platform setting with its default. Staking is off until an owner turns it on per country. */
export const settingsSchema = z.object({
  commission_bps: z.number().int().min(0).max(5000).default(1000),
  staking_enabled: z.boolean().default(false),
  staking_countries: z.array(country).default([]),
  blocked_countries: z.array(country).default([]),
  staking_min_age: z.number().int().min(18).max(99).default(18),
  staking_requires_kyc: z.boolean().default(true),
  purchases_enabled: z.boolean().default(false),
  min_stake: z.number().int().min(1).default(50),
  max_stake: z.number().int().min(1).default(10000),
  room_expiry_minutes: z.number().int().min(2).max(1440).default(30),
  disconnect_grace_seconds: z.number().int().min(10).max(600).default(60),
  max_missed_turns: z.number().int().min(1).max(10).default(3),
  welcome_bonus: z.number().int().min(0).max(100000).default(0),
  payment_providers: z.array(z.enum(['paystack', 'flutterwave', 'sandbox'])).default([]),
  /** Coins for finishing a game each day, in era 1. 0 turns daily rewards off. */
  daily_reward: z.number().int().min(0).max(1000).default(20),
  /** Coins the community earns by playing before the daily rate halves. */
  era_size: z.number().int().min(1000).max(1_000_000_000).default(1_000_000),
  teaser_enabled: z.boolean().default(true),
  teaser_title: z.string().max(60).default('Next move: on-chain'),
  teaser_text: z.string().max(240).default('Boardcoin is getting ready for life beyond the board. We are not showing our hand yet. Good players never do.'),
  announcement: z.string().max(200).default(''),
});
export type Settings = z.infer<typeof settingsSchema>;

export async function getSettings(db: Db): Promise<Settings> {
  const saved = Object.fromEntries((await rows(db, 'select key, value from settings')).map((r) => [r.key, r.value]));
  return settingsSchema.parse(saved);
}
export async function saveSettings(db: Db, patch: Partial<Settings>): Promise<Settings> {
  const next = settingsSchema.parse({ ...(await getSettings(db)), ...patch });
  if (next.max_stake < next.min_stake) throw new Error('Maximum stake is below the minimum');
  for (const k of Object.keys(patch) as (keyof Settings)[]) {
    await db.query(
      'insert into settings (key, value) values ($1, $2::jsonb) on conflict (key) do update set value = excluded.value, updated_at = now()',
      [k, JSON.stringify(next[k])],
    );
  }
  return next;
}
