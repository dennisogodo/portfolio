import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { adminRoutes } from './admin';
import { userForToken, type AuthUser } from './auth';
import { config } from './config';
import { pool } from './db';
import { ApiError } from './errors';
import { apiRoutes } from './routes';
import { getSettings } from './settings';

/** Looks the session up once per request, however many places ask. */
const sessions = new WeakMap<FastifyRequest, Promise<AuthUser | null>>();
function sessionOf(req: FastifyRequest) {
  let s = sessions.get(req);
  if (!s) sessions.set(req, (s = userForToken(req.headers.authorization?.replace(/^Bearer /, ''))));
  return s;
}

export async function buildApp(opts: { logger?: boolean; rateLimit?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ? { redact: ['req.headers.authorization'] } : false, trustProxy: config.trustProxy ? (_addr: string, hop: number) => hop < config.trustProxy : false, bodyLimit: 64 * 1024 });
  await app.register(helmet, { contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], connectSrc: ["'self'", 'ws:', 'wss:'], scriptSrc: ["'self'"],
    upgradeInsecureRequests: config.production ? [] : null,
  } }, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(cors, { origin: config.production ? config.corsOrigins : true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });
  if (opts.rateLimit !== false) await app.register(rateLimit, {
    max: 300, timeWindow: '1 minute',
    // Many phones share one carrier address, so signed-in players are counted by account.
    // Only a valid session counts: a made-up token falls back to the address.
    allowList: (req) => !/^\/(admin\/)?api\//.test(req.url), // app files are static
    keyGenerator: async (req) => (await sessionOf(req))?.id ?? req.ip,
  });
  const limit = (max: number) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });

  app.setErrorHandler((e: any, req, reply) => {
    if (e instanceof ZodError) return reply.status(400).send({ error: 'invalid', message: e.issues[0].path.length ? `${e.issues[0].path.join('.')}: ${e.issues[0].message}` : e.issues[0].message });
    if (e instanceof ApiError) return reply.status(e.status).send({ error: e.code, message: e.message });
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: 'request', message: e.message });
    if (e.code === '23505') return reply.status(409).send({ error: 'conflict', message: 'That already exists' });
    req.log.error(e);
    if (!opts.logger) console.error(e);
    return reply.status(500).send({ error: 'server', message: 'Something went wrong on our side' });
  });
  // Raw bodies: webhooks need exact bytes for the signature, avatars are images.
  app.addContentTypeParser(['image/jpeg', 'image/png', 'image/webp'], { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_r, b, done) => done(null, b));

  const auth = async (req: FastifyRequest): Promise<AuthUser> => {
    const u = await sessionOf(req);
    if (!u) throw new ApiError(401, 'signed_out', 'Please sign in');
    const s = await getSettings(pool);
    if (s.blocked_countries.includes(u.country) || s.blocked_countries.includes(geo(req) ?? '')) throw new ApiError(451, 'region', 'Boardman is not available in your region');
    return u;
  };
  const geo = (req: FastifyRequest): string | null => {
    if (!config.geoHeader) return null;
    // A configured but missing header means we cannot tell where the visitor is: treat as unknown country.
    return String(req.headers[config.geoHeader] ?? 'XX').toUpperCase().slice(0, 2);
  };

  app.get('/healthz', async () => { await pool.query('select 1'); return { ok: true }; });

  await app.register(async (api) => apiRoutes(api, { auth, geo, limit }), { prefix: '/api' });

  adminRoutes(app, auth);
  await app.register(fastifyStatic, { root: fileURLToPath(new URL('../admin/', import.meta.url)), prefix: '/admin/' });
  app.get('/admin', (_r, reply) => reply.redirect('/admin/'));
  // Optionally serve the exported web app from the same origin (`npm run build:web -w mobile`).
  const web = fileURLToPath(new URL('../../mobile/dist/', import.meta.url));
  if (process.env.SERVE_WEB === 'true' && existsSync(web)) {
    await app.register(fastifyStatic, { root: web, prefix: '/', decorateReply: false });
    app.setNotFoundHandler((req, reply) => {
      const page = ['GET', 'HEAD'].includes(req.method) && !/^\/(api|admin)\//.test(req.url) && !/\.\w+$/.test(req.url.split('?')[0]);
      return page ? reply.sendFile('index.html', web) : reply.status(404).send({ error: 'not_found', message: 'Not found' });
    });
  }
  return app;
}
