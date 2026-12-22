import { one, rows, type Db, type Tx } from './db';
import { conflict } from './errors';

export interface Entry {
  userId: string;
  kind: 'purchase' | 'bonus' | 'play_reward' | 'stake_lock' | 'stake_refund' | 'stake_loss' | 'winnings' | 'adjustment' | 'purchase_reversal';
  available: number;
  locked: number;
  /** The same key can only ever be posted once. */
  key: string;
  roomId?: string;
  paymentId?: string;
  commission?: number;
  note?: string;
}

/**
 * The only code that changes a balance. Locks the wallet row, updates it and
 * writes the matching ledger row. Returns false if the key was already posted.
 */
export async function post(c: Tx, e: Entry): Promise<boolean> {
  if (!Number.isSafeInteger(e.available) || !Number.isSafeInteger(e.locked)) throw new Error('Invalid amount');
  const w = await one(c, 'select available, locked from wallets where user_id = $1 for update', [e.userId]);
  if (!w) throw new Error('Wallet missing');
  if (await one(c, 'select 1 from wallet_transactions where idempotency_key = $1', [e.key])) return false;
  const available = w.available + e.available;
  const locked = w.locked + e.locked;
  if (available < 0) throw conflict('You do not have enough Boardcoins', 'insufficient_funds');
  if (locked < 0) throw new Error('Locked balance would become negative');
  await c.query('update wallets set available = $2, locked = $3, updated_at = now() where user_id = $1', [e.userId, available, locked]);
  await c.query(
    `insert into wallet_transactions (user_id, kind, available_delta, locked_delta, available_after, locked_after, commission, room_id, payment_id, note, idempotency_key)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [e.userId, e.kind, e.available, e.locked, available, locked, e.commission ?? null, e.roomId ?? null, e.paymentId ?? null, e.note ?? '', e.key],
  );
  return true;
}

export async function lockStake(c: Tx, roomId: string, userId: string, amount: number) {
  const s = await one(
    c,
    `insert into challenge_stakes (room_id, user_id, amount) values ($1,$2,$3)
     on conflict (room_id, user_id) do update set status = 'locked', attempt = challenge_stakes.attempt + 1
       where challenge_stakes.status = 'refunded'
     returning attempt`,
    [roomId, userId, amount],
  );
  if (!s) throw conflict('Your stake is already locked');
  await post(c, { userId, kind: 'stake_lock', available: -amount, locked: amount, roomId, key: `lock:${roomId}:${userId}:${s.attempt}`, note: 'Stake reserved' });
}

export async function refundStake(c: Tx, roomId: string, userId: string, note: string) {
  const s = await one(
    c,
    `update challenge_stakes set status = 'refunded' where room_id = $1 and user_id = $2 and status = 'locked' returning amount, attempt`,
    [roomId, userId],
  );
  if (s) await post(c, { userId, kind: 'stake_refund', available: s.amount, locked: -s.amount, roomId, key: `refund:${roomId}:${userId}:${s.attempt}`, note });
}

export async function refundAll(c: Tx, roomId: string, note: string) {
  for (const s of await rows(c, `select user_id from challenge_stakes where room_id = $1 and status = 'locked' order by user_id`, [roomId])) {
    await refundStake(c, roomId, s.user_id, note);
  }
  await c.query(`update challenges set status = 'refunded', settled_at = now() where room_id = $1 and status in ('open','locked')`, [roomId]);
}

/** Splits a pool. Odd coins that cannot be shared equally stay with the platform. */
export function splitPool(pool: number, bps: number, winners: number) {
  const share = Math.floor((pool - Math.floor((pool * bps) / 10000)) / winners);
  return { share, commission: pool - share * winners };
}

/**
 * Pays out a finished staked room. `winners` come from the server's own game
 * result. The caller holds the room row lock.
 */
export async function settleChallenge(c: Tx, roomId: string, game: string, winners: string[], draw: boolean) {
  const ch = await one(c, 'select * from challenges where room_id = $1 for update', [roomId]);
  if (!ch) return null;
  if (ch.status !== 'locked') throw new Error(`Challenge ${roomId} is ${ch.status}, cannot settle`);
  if (draw || !winners.length) {
    await refundAll(c, roomId, 'Draw: stake returned');
    return { pool: ch.pool, commission: 0, share: 0, draw: true };
  }
  const stakes = await rows(c, `select user_id, amount, attempt from challenge_stakes where room_id = $1 and status = 'locked' order by user_id`, [roomId]);
  const pool = stakes.reduce((a, s) => a + s.amount, 0);
  if (pool !== ch.pool) throw new Error(`Pool mismatch in ${roomId}: ${pool} vs ${ch.pool}`);
  if (winners.some((w) => !stakes.some((s) => s.user_id === w))) throw new Error('Winner has no stake');
  const { share, commission } = splitPool(pool, ch.commission_bps, winners.length);
  for (const s of stakes) {
    await post(c, { userId: s.user_id, kind: 'stake_loss', available: 0, locked: -s.amount, roomId, key: `settle:${roomId}:${s.user_id}`, note: 'Stake moved to prize pool' });
    if (winners.includes(s.user_id)) {
      await post(c, { userId: s.user_id, kind: 'winnings', available: share, locked: 0, roomId, commission, key: `win:${roomId}:${s.user_id}`, note: `Prize from a pool of ${pool}` });
    }
  }
  await c.query(`update challenge_stakes set status = 'settled' where room_id = $1 and status = 'locked'`, [roomId]);
  await c.query(`update challenges set status = 'settled', settled_at = now() where room_id = $1`, [roomId]);
  await c.query('insert into platform_commissions (room_id, game, pool, amount) values ($1,$2,$3,$4)', [roomId, game, pool, commission]);
  return { pool, commission, share, draw: false };
}

/** Checks every balance against its ledger, and coins issued against coins held plus commission. */
export async function reconcile(db: Db) {
  const mismatched = await rows(
    db,
    `select w.user_id, w.available, w.locked, coalesce(sum(t.available_delta),0)::bigint as ledger_available, coalesce(sum(t.locked_delta),0)::bigint as ledger_locked
     from wallets w left join wallet_transactions t using (user_id) group by w.user_id
     having w.available <> coalesce(sum(t.available_delta),0) or w.locked <> coalesce(sum(t.locked_delta),0)`,
  );
  const stakes = await rows(
    db,
    `select w.user_id, w.locked, coalesce(sum(s.amount) filter (where s.status = 'locked'),0)::bigint as staked
     from wallets w left join challenge_stakes s using (user_id) group by w.user_id having w.locked <> coalesce(sum(s.amount) filter (where s.status = 'locked'),0)`,
  );
  const t = await one(
    db,
    `select (select coalesce(sum(available + locked),0) from wallets)::bigint as held,
            (select coalesce(sum(amount),0) from platform_commissions)::bigint as commission,
            (select coalesce(sum(available_delta),0) from wallet_transactions where kind in ('purchase','bonus','play_reward','adjustment','purchase_reversal'))::bigint as issued`,
  );
  const unpaid = await rows(
    db,
    `select p.id, p.reference from payments p where p.status = 'paid' and not exists (select 1 from wallet_transactions t where t.payment_id = p.id and t.kind = 'purchase')`,
  );
  return { ok: !mismatched.length && !stakes.length && !unpaid.length && t.issued === t.held + t.commission, ...t, mismatched, stakes, paid_without_credit: unpaid };
}
