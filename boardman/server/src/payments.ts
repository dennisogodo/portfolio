import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from './config';
import { audit, notifyUser, one, pool, rows, tx } from './db';
import { ApiError, bad, forbidden, notFound } from './errors';
import { getSettings } from './settings';
import { post } from './wallet';

export type ProviderId = 'paystack' | 'flutterwave' | 'sandbox';
interface Verified { status: 'paid' | 'failed' | 'pending'; amountMinor: number; currency: string; providerRef: string }
interface Provider {
  configured(): boolean;
  start(p: { reference: string; amountMinor: number; currency: string; email: string; callback: string }): Promise<string>;
  verify(reference: string): Promise<Verified>;
  /** Authenticates a webhook. Returns the payment reference and what happened, or null if the signature is wrong. */
  webhook(raw: Buffer, headers: Record<string, any>): { reference: string | null; event: 'charge' | 'refund' | 'other' } | null;
}

/** All of these have two decimal places, so minor = major x 100. */
export const CURRENCIES = ['NGN', 'GHS', 'KES', 'ZAR', 'USD', 'EUR', 'GBP'];

const same = (a: string, b: string) => {
  const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
};
async function call(url: string, secret: string, body?: unknown) {
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(502, 'provider_error', `Payment provider refused the request (${r.status})`);
  return j;
}

const paystack: Provider = {
  configured: () => !!config.paystackSecret,
  async start(p) {
    const j = await call('https://api.paystack.co/transaction/initialize', config.paystackSecret, {
      email: p.email, amount: p.amountMinor, currency: p.currency, reference: p.reference, callback_url: p.callback,
    });
    return j.data.authorization_url;
  },
  async verify(ref) {
    const { data } = await call(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, config.paystackSecret);
    return {
      status: data.status === 'success' ? 'paid' : ['failed', 'reversed'].includes(data.status) ? 'failed' : 'pending',
      amountMinor: Number(data.amount), currency: String(data.currency), providerRef: String(data.id),
    };
  },
  webhook(raw, headers) {
    const sig = createHmac('sha512', config.paystackSecret).update(raw).digest('hex');
    if (!config.paystackSecret || !same(sig, String(headers['x-paystack-signature'] ?? ''))) return null;
    const j = JSON.parse(raw.toString('utf8'));
    const event = j.event === 'charge.success' ? 'charge' : /^(refund\.processed|charge\.dispute\.create)$/.test(j.event) ? 'refund' : 'other';
    return { reference: j.data?.reference ?? j.data?.transaction_reference ?? j.data?.transaction?.reference ?? null, event };
  },
};

// Flutterwave v3: the webhook carries the shared secret hash in `verif-hash`.
const flutterwave: Provider = {
  configured: () => !!config.flutterwaveSecret && !!config.flutterwaveHash,
  async start(p) {
    const j = await call('https://api.flutterwave.com/v3/payments', config.flutterwaveSecret, {
      tx_ref: p.reference, amount: (p.amountMinor / 100).toFixed(2), currency: p.currency, redirect_url: p.callback, customer: { email: p.email },
    });
    return j.data.link;
  },
  async verify(ref) {
    const { data } = await call(`https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(ref)}`, config.flutterwaveSecret);
    return {
      status: data.status === 'successful' ? 'paid' : data.status === 'failed' ? 'failed' : 'pending',
      amountMinor: Math.round(Number(data.amount) * 100), currency: String(data.currency), providerRef: String(data.id),
    };
  },
  webhook(raw, headers) {
    if (!config.flutterwaveHash || !same(config.flutterwaveHash, String(headers['verif-hash'] ?? ''))) return null;
    const j = JSON.parse(raw.toString('utf8'));
    return { reference: j.data?.tx_ref ?? j.txRef ?? null, event: j.event === 'charge.completed' ? 'charge' : 'other' };
  },
};

/** Local development only. No money moves; the "checkout" page simply marks the reference as paid. */
export const sandboxPaid = new Set<string>();
const sandbox: Provider = {
  configured: () => config.sandboxPayments,
  start: async (p) => `${config.publicUrl}/api/sandbox/checkout/${p.reference}`,
  async verify(ref) {
    const p = await one(pool, 'select * from payments where reference = $1', [ref]);
    return { status: sandboxPaid.has(ref) ? 'paid' : 'pending', amountMinor: p.amount_minor, currency: p.currency, providerRef: `sandbox-${ref}` };
  },
  webhook: () => null,
};
export const providers: Record<ProviderId, Provider> = { paystack, flutterwave, sandbox };

export async function activeProviders(): Promise<ProviderId[]> {
  const s = await getSettings(pool);
  return s.purchases_enabled ? s.payment_providers.filter((p) => providers[p].configured()) : [];
}

export async function startPayment(user: { id: string; email: string; status: string; verified: boolean }, packageId: string, provider: ProviderId) {
  if (user.status !== 'active') throw forbidden('Your account is restricted');
  if (!user.verified) throw forbidden('Verify your email before buying Boardcoins');
  if (!(await activeProviders()).includes(provider)) throw bad('This payment method is not available');
  const pkg = await one(pool, 'select * from boardcoin_packages where id = $1 and active', [packageId]);
  if (!pkg) throw notFound('Package not found');
  if (!pkg.price_minor) throw bad('This package has no price yet');
  const reference = `bm_${randomBytes(12).toString('hex')}`;
  const pay = (await one(pool, `insert into payments (user_id, package_id, provider, reference, coins, amount_minor, currency) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [user.id, pkg.id, provider, reference, pkg.coins, pkg.price_minor, pkg.currency]))!;
  try {
    const url = await providers[provider].start({ reference, amountMinor: pkg.price_minor, currency: pkg.currency, email: user.email, callback: `${config.appUrl}/payment?reference=${reference}` });
    await pool.query('update payments set checkout_url = $2 where id = $1', [pay.id, url]);
    return { reference, checkoutUrl: url };
  } catch (e) {
    await pool.query(`update payments set status = 'failed', failure = 'could not start' where id = $1`, [pay.id]);
    throw e;
  }
}

/**
 * The only path that credits purchased coins. It asks the provider directly, so
 * neither the app nor a webhook body is ever trusted. Safe to call repeatedly.
 */
export async function confirmPayment(reference: string): Promise<{ status: string }> {
  const known = await one(pool, 'select provider, status from payments where reference = $1', [reference]);
  if (!known) throw notFound('Payment not found');
  if (known.status !== 'pending') return { status: known.status };
  const v = await providers[known.provider as ProviderId].verify(reference);
  return tx(async (c) => {
    const p = (await one(c, 'select * from payments where reference = $1 for update', [reference]))!;
    if (p.status !== 'pending') return { status: p.status };
    if (v.status === 'pending') return { status: 'pending' };
    if (v.status === 'failed') {
      await c.query(`update payments set status = 'failed', provider_ref = $2 where id = $1`, [p.id, v.providerRef]);
      return { status: 'failed' };
    }
    if (v.amountMinor !== p.amount_minor || v.currency !== p.currency) {
      await c.query(`update payments set status = 'mismatch', provider_ref = $2, failure = $3 where id = $1`, [p.id, v.providerRef, `paid ${v.amountMinor} ${v.currency}`]);
      await audit(c, null, 'payment.mismatch', p.id, { expected: [p.amount_minor, p.currency], got: [v.amountMinor, v.currency] });
      return { status: 'mismatch' };
    }
    await c.query(`update payments set status = 'paid', provider_ref = $2, paid_at = now() where id = $1`, [p.id, v.providerRef]);
    await post(c, { userId: p.user_id, kind: 'purchase', available: p.coins, locked: 0, paymentId: p.id, key: `purchase:${p.id}`, note: `Purchase ${reference}` });
    await notifyUser(c, p.user_id, 'purchase', 'Payment confirmed', `${p.coins} Boardcoins added to your wallet`, { reference });
    return { status: 'paid' };
  });
}

export async function handleWebhook(provider: ProviderId, raw: Buffer, headers: Record<string, any>) {
  const w = providers[provider].webhook(raw, headers);
  if (!w) throw new ApiError(401, 'bad_signature', 'Invalid signature');
  let outcome = 'ignored';
  if (w.event === 'charge' && w.reference) {
    outcome = await confirmPayment(w.reference).then((r) => r.status, (e) => { if (e.status === 404) return 'unknown_reference'; throw e; });
  } else if (w.event === 'refund' && w.reference) {
    // Coins may already be spent or staked, so a person decides what to do.
    const p = await one(pool, 'select id, user_id from payments where reference = $1', [w.reference]);
    if (p) await pool.query(`insert into fraud_flags (kind, users, details) values ('refund_or_dispute', $1, $2)`, [[p.user_id], { payment: p.id, reference: w.reference }]);
    outcome = 'flagged';
  }
  await pool.query('insert into payment_events (provider, reference, payload_hash, payload, outcome) values ($1,$2,$3,$4,$5)', [
    provider, w.reference, createHash('sha256').update(raw).digest('hex'), JSON.parse(raw.toString('utf8')), outcome,
  ]);
  return outcome;
}

/** Picks up payments whose webhook never arrived. */
export async function reconcilePending(log: (e: unknown, what: string) => void) {
  for (const p of await rows(pool, `select reference, provider from payments where status = 'pending' and created_at between now() - interval '24 hours' and now() - interval '3 minutes' limit 50`)) {
    if (!providers[p.provider as ProviderId].configured()) continue;
    await confirmPayment(p.reference).catch((e) => log(e, 'payment reconcile'));
  }
}
