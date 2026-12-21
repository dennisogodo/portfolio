import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth';
import { config } from './config';
import { audit, migrate, one, pool, tx } from './db';
import { saveSettings } from './settings';
import { post, reconcile } from './wallet';

const [cmd, ...args] = process.argv.slice(2);

async function makeUser(email: string, username: string, password: string, coins: number) {
  await tx(async (c) => {
    if (await one(c, 'select 1 from users where email = $1', [email])) return;
    const u = (await one(c, `insert into users (email, password_hash, date_of_birth, country, email_verified_at, kyc_status) values ($1,$2,'1995-05-05','NG',now(),'verified') returning id`, [email, await hashPassword(password)]))!;
    await c.query('insert into profiles (user_id, username) values ($1,$2)', [u.id, username]);
    await c.query('insert into wallets (user_id) values ($1)', [u.id]);
    if (coins) await post(c, { userId: u.id, kind: 'bonus', available: coins, locked: 0, key: `seed:${randomUUID()}`, note: 'Demo coins' });
  });
}

try {
  if (cmd === 'migrate') {
    console.log('Applied:', await migrate(fileURLToPath(new URL('../migrations', import.meta.url))));
  } else if (cmd === 'seed') {
    if (config.production) throw new Error('Demo data is for development only');
    for (const name of ['ada', 'bola', 'chidi', 'dayo']) await makeUser(`${name}@demo.boardman`, name, 'password123', 5000);
    await saveSettings(pool, { staking_enabled: true, staking_countries: ['NG'], ...(config.sandboxPayments ? { purchases_enabled: true, payment_providers: ['sandbox' as const] } : {}) });
    console.log('Demo players ada, bola, chidi and dayo (@demo.boardman), password "password123". Staking is on for NG in this database.');
  } else if (cmd === 'admin') {
    const [email, role = 'owner'] = args;
    const u = await one(pool, 'select id from users where lower(email) = lower($1)', [email ?? '']);
    if (!u) throw new Error('Register that account in the app first, then run: npm run admin -w server -- <email> [owner|finance|moderator|support]');
    await pool.query('insert into admin_users (user_id, role) values ($1,$2) on conflict (user_id) do update set role = excluded.role', [u.id, role]);
    await audit(pool, null, 'admin.role', u.id, { role, via: 'cli' });
    console.log(`${email} is now ${role}`);
  } else if (cmd === 'reconcile') {
    const r = await reconcile(pool);
    console.log(JSON.stringify(r, null, 2));
    if (!r.ok) process.exitCode = 1;
  } else throw new Error('Usage: cli <migrate|seed|admin|reconcile>');
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
