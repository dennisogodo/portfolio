import { randomUUID } from 'node:crypto';

const env = process.env;
export const config = {
  production: env.NODE_ENV === 'production',
  port: Number(env.PORT ?? 4000),
  databaseUrl: env.DATABASE_URL ?? 'postgres://boardman:boardman@localhost:5432/boardman',
  databaseSsl: env.DATABASE_SSL === 'true',
  /** Public address of the app, used in links and payment redirects. */
  appUrl: env.APP_URL ?? 'http://localhost:8081',
  publicUrl: env.PUBLIC_URL ?? `http://localhost:${env.PORT ?? 4000}`,
  corsOrigins: (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  /** Number of proxies in front of the server. Only set when there really is one: it makes X-Forwarded-For trusted. */
  trustProxy: Number(env.TRUST_PROXY ?? 0),
  /** Header set by your CDN with the visitor's country, e.g. cf-ipcountry. */
  geoHeader: (env.GEO_HEADER ?? '').toLowerCase(),
  smtpUrl: env.SMTP_URL ?? '',
  mailFrom: env.MAIL_FROM ?? 'Boardman <no-reply@localhost>',
  paystackSecret: env.PAYSTACK_SECRET_KEY ?? '',
  flutterwaveSecret: env.FLUTTERWAVE_SECRET_KEY ?? '',
  flutterwaveHash: env.FLUTTERWAVE_WEBHOOK_HASH ?? '',
  /** Pretend payment provider for local development. Refused in production. */
  sandboxPayments: env.PAYMENTS_SANDBOX === 'true' && env.NODE_ENV !== 'production',
  instance: randomUUID(),
};
