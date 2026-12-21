import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { config } from './config';
import { migrate, pool } from './db';
import { reconcilePending } from './payments';
import { startRealtime } from './realtime';
import { startSweeper } from './sweeper';

const app = await buildApp({ logger: true });
const log = (e: unknown, what: string) => app.log.error({ err: e }, what);
const applied = await migrate(fileURLToPath(new URL('../migrations', import.meta.url)));
if (applied.length) app.log.info({ applied }, 'migrations');
await app.listen({ port: config.port, host: '0.0.0.0' });
const stopRealtime = await startRealtime(app.server, log);
const stopSweeper = startSweeper(log);
const payments = setInterval(() => void reconcilePending(log).catch((e) => log(e, 'payments')), 60_000);
if (config.production && !config.smtpUrl) app.log.warn('SMTP_URL is not set: verification and reset emails cannot be sent');

const stop = async () => {
  setTimeout(() => process.exit(1), 10_000).unref();
  clearInterval(payments);
  stopSweeper();
  await stopRealtime();
  await app.close();
  await pool.end();
  process.exit(0);
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
