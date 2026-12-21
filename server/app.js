'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const { db, tx, UPLOAD_DIR } = require('./db');
const categories = require('./categories');
const auth = require('./auth');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

const CATEGORY_IDS = new Set(categories.map((c) => c.id));
const TIERS = ['basic', 'standard', 'premium'];
const AVATAR_COLORS = ['#6d5dfc', '#ff7a59', '#00b39f', '#e84393', '#0984e3', '#d35400', '#16a085', '#8e44ad'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};
const wrap = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res, next);
    if (out && typeof out.catch === 'function') out.catch(next);
  } catch (err) {
    next(err);
  }
};
const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
const int = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};
const toCents = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return null;
  return Math.round(n * 100);
};
const plusDays = (days) => new Date(Date.now() + days * 864e5).toISOString();

// ---------------------------------------------------------------------------
// Real-time events (Server-Sent Events), keyed by user id
// ---------------------------------------------------------------------------
const streams = new Map(); // userId -> Set<res>
function emit(userId, event, data) {
  const set = streams.get(userId);
  if (!set) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of set) res.write(payload);
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production' && !req.secure && req.path !== '/healthz') {
    return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
  }
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});
app.use(express.json({ limit: '200kb' }));
app.use(auth.loadUser);

// Very small CSRF guard: state-changing API calls must be same-origin JSON / fetch.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Requested-With') !== 'PrintBazaar') {
    return res.status(403).json({ error: 'Missing request header.' });
  }
  next();
});

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
function publicUser(id) {
  return db.prepare(`SELECT ${auth.PUBLIC_USER_FIELDS} FROM users WHERE id = ?`).get(id);
}

app.post(
  '/api/auth/register',
  wrap((req, res) => {
    const name = str(req.body.name, 80);
    const email = str(req.body.email, 160).toLowerCase();
    const password = String(req.body.password || '');
    const role = req.body.role === 'printer' ? 'printer' : 'buyer';
    if (name.length < 2) fail(400, 'Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Please enter a valid email.');
    if (password.length < 8) fail(400, 'Password must be at least 8 characters.');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fail(409, 'An account with that email already exists.');

    const color = AVATAR_COLORS[crypto.randomInt(AVATAR_COLORS.length)];
    const info = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, role, country, city, business_name, avatar_color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        name,
        email,
        auth.hashPassword(password),
        role,
        str(req.body.country, 60),
        str(req.body.city, 60),
        role === 'printer' ? str(req.body.business_name, 80) || name : '',
        color
      );
    const id = Number(info.lastInsertRowid);
    auth.setSessionCookie(res, auth.createSession(id));
    res.status(201).json({ user: { ...publicUser(id), email } });
  })
);

app.post(
  '/api/auth/login',
  wrap((req, res) => {
    const email = str(req.body.email, 160).toLowerCase();
    const row = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email);
    if (!row || !auth.verifyPassword(String(req.body.password || ''), row.password_hash)) {
      fail(401, 'Incorrect email or password.');
    }
    auth.setSessionCookie(res, auth.createSession(row.id));
    res.json({ user: { ...publicUser(row.id), email } });
  })
);

app.post('/api/auth/logout', (req, res) => {
  if (req.sessionToken) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  res.clearCookie(auth.COOKIE, { path: '/' });
  res.json({ ok: true });
});

// Health check for hosting platforms.
app.get('/healthz', (_req, res) => {
  db.prepare('SELECT 1').get();
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: req.user, unread: unreadCount(req.user.id) });
});

app.put(
  '/api/me',
  auth.requireAuth,
  wrap((req, res) => {
    const b = req.body;
    const name = str(b.name, 80) || req.user.name;
    db.prepare(
      `UPDATE users SET name = ?, country = ?, city = ?, bio = ?, business_name = ?, tagline = ?,
              equipment = ?, ships_worldwide = ? WHERE id = ?`
    ).run(
      name,
      str(b.country, 60),
      str(b.city, 60),
      str(b.bio, 1500),
      str(b.business_name, 80),
      str(b.tagline, 140),
      str(b.equipment, 600),
      b.ships_worldwide ? 1 : 0,
      req.user.id
    );
    res.json({ user: { ...publicUser(req.user.id), email: req.user.email } });
  })
);

// ---------------------------------------------------------------------------
// Catalogue: categories, gigs, printers
// ---------------------------------------------------------------------------
app.get('/api/categories', (_req, res) => {
  const counts = Object.fromEntries(
    db
      .prepare('SELECT category, COUNT(*) AS n FROM gigs WHERE active = 1 GROUP BY category')
      .all()
      .map((r) => [r.category, r.n])
  );
  res.json({ categories: categories.map((c) => ({ ...c, count: counts[c.id] || 0 })) });
});

const GIG_LIST_SQL = `
  SELECT g.id, g.title, g.category, g.cover, g.tags, g.created_at, g.active,
         u.id AS printer_id, u.name AS printer_name, u.business_name, u.country, u.city,
         u.ships_worldwide, u.avatar_color, u.last_seen,
         (SELECT MIN(price_cents) FROM packages p WHERE p.gig_id = g.id) AS from_cents,
         (SELECT MIN(delivery_days) FROM packages p WHERE p.gig_id = g.id) AS fastest_days,
         (SELECT ROUND(AVG(rating), 1) FROM reviews r WHERE r.gig_id = g.id) AS rating,
         (SELECT COUNT(*) FROM reviews r WHERE r.gig_id = g.id) AS review_count,
         (SELECT COUNT(*) FROM orders o WHERE o.gig_id = g.id AND o.status = 'completed') AS orders_done
    FROM gigs g JOIN users u ON u.id = g.printer_id`;

app.get(
  '/api/gigs',
  wrap((req, res) => {
    const where = ['g.active = 1'];
    const params = [];
    const q = str(req.query.q, 100);
    if (q) {
      for (const word of q.split(/\s+/).slice(0, 6)) {
        where.push(
          '(g.title LIKE ? OR g.tags LIKE ? OR g.description LIKE ? OR u.business_name LIKE ? OR u.city LIKE ? OR u.country LIKE ?)'
        );
        const like = `%${word.replace(/[%_]/g, '')}%`;
        params.push(like, like, like, like, like, like);
      }
    }
    if (req.query.category && CATEGORY_IDS.has(req.query.category)) {
      where.push('g.category = ?');
      params.push(req.query.category);
    }
    if (req.query.country) {
      where.push('(u.country = ? OR u.ships_worldwide = 1)');
      params.push(str(req.query.country, 60));
    }
    if (req.query.local) {
      where.push('u.country = ?');
      params.push(str(req.query.local, 60));
    }
    if (req.query.printer) {
      where.push('g.printer_id = ?');
      params.push(int(req.query.printer));
    }
    const having = [];
    const min = toCents(req.query.min);
    const max = toCents(req.query.max);
    const days = int(req.query.days);
    if (min) having.push(`from_cents >= ${min}`);
    if (max) having.push(`from_cents <= ${max}`);
    if (days) having.push(`fastest_days <= ${days}`);

    const sorts = {
      recommended: '(COALESCE(rating,0) * LN(review_count + 2)) DESC, g.id DESC',
      price_asc: 'from_cents ASC',
      price_desc: 'from_cents DESC',
      rating: 'rating DESC NULLS LAST, review_count DESC',
      newest: 'g.id DESC',
      fastest: 'fastest_days ASC, from_cents ASC',
    };
    const order = sorts[req.query.sort] || sorts.recommended;
    const limit = Math.min(int(req.query.limit) || 48, 100);
    const offset = Math.max(int(req.query.offset) || 0, 0);

    const sql = `SELECT * FROM (${GIG_LIST_SQL} WHERE ${where.join(' AND ')}) g
                 ${having.length ? 'WHERE ' + having.join(' AND ') : ''}
                 ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`;
    const gigs = db.prepare(sql).all(...params);
    res.json({ gigs });
  })
);

function loadGig(id) {
  const gig = db.prepare(`${GIG_LIST_SQL} WHERE g.id = ?`).get(id);
  if (!gig) return null;
  const full = db.prepare('SELECT description FROM gigs WHERE id = ?').get(id);
  gig.description = full.description;
  gig.packages = db
    .prepare(
      `SELECT * FROM packages WHERE gig_id = ?
       ORDER BY CASE tier WHEN 'basic' THEN 1 WHEN 'standard' THEN 2 ELSE 3 END`
    )
    .all(id);
  return gig;
}

function printerStats(printerId) {
  return db
    .prepare(
      `SELECT
         (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE printer_id = ?) AS rating,
         (SELECT COUNT(*) FROM reviews WHERE printer_id = ?) AS review_count,
         (SELECT COUNT(*) FROM orders WHERE printer_id = ? AND status = 'completed') AS orders_done,
         (SELECT COUNT(*) FROM orders WHERE printer_id = ? AND status IN ('in_progress','shipped')) AS in_queue`
    )
    .get(printerId, printerId, printerId, printerId);
}

function reviewsFor(column, id, limit = 20) {
  return db
    .prepare(
      `SELECT r.id, r.rating, r.comment, r.created_at, r.gig_id, u.name AS buyer_name, u.country AS buyer_country,
              u.avatar_color AS buyer_color, g.title AS gig_title
         FROM reviews r JOIN users u ON u.id = r.buyer_id LEFT JOIN gigs g ON g.id = r.gig_id
        WHERE r.${column} = ? ORDER BY r.id DESC LIMIT ?`
    )
    .all(id, limit);
}

app.get(
  '/api/gigs/:id',
  wrap((req, res) => {
    const gig = loadGig(int(req.params.id));
    if (!gig || (!gig.active && gig.printer_id !== req.user?.id)) fail(404, 'Gig not found.');
    const printer = publicUser(gig.printer_id);
    res.json({
      gig,
      printer: { ...printer, ...printerStats(gig.printer_id) },
      reviews: reviewsFor('gig_id', gig.id),
      more: db
        .prepare(`${GIG_LIST_SQL} WHERE g.printer_id = ? AND g.id != ? AND g.active = 1 LIMIT 4`)
        .all(gig.printer_id, gig.id),
    });
  })
);

function validateGig(body) {
  const title = str(body.title, 120);
  const category = str(body.category, 40);
  if (title.length < 8) fail(400, 'Title should be at least 8 characters.');
  if (!CATEGORY_IDS.has(category)) fail(400, 'Choose a valid category.');
  const packages = [];
  for (const tier of TIERS) {
    const p = body.packages?.[tier];
    if (!p || p.enabled === false || (p.price === '' && tier !== 'basic')) continue;
    const price_cents = toCents(p.price);
    const delivery_days = int(p.delivery_days);
    if (!price_cents) fail(400, `Enter a valid price for the ${tier} package.`);
    if (!delivery_days || delivery_days < 1 || delivery_days > 120) fail(400, `Enter delivery days (1–120) for the ${tier} package.`);
    packages.push({
      tier,
      name: str(p.name, 60) || tier[0].toUpperCase() + tier.slice(1),
      description: str(p.description, 400),
      quantity: str(p.quantity, 80),
      price_cents,
      delivery_days,
      revisions: Math.max(0, Math.min(int(p.revisions) ?? 1, 99)),
    });
  }
  if (!packages.some((p) => p.tier === 'basic')) fail(400, 'The Basic package is required.');
  const cover = body.cover && /^cover-[a-f0-9]{24}\.(png|jpe?g|webp)$/.test(body.cover) ? body.cover : null;
  return {
    title,
    category,
    description: str(body.description, 6000),
    tags: str(body.tags, 200),
    cover,
    active: body.active === false ? 0 : 1,
    packages,
  };
}

function savePackages(gigId, packages) {
  db.prepare('DELETE FROM packages WHERE gig_id = ? AND tier NOT IN (' + packages.map(() => '?').join(',') + ')').run(
    gigId,
    ...packages.map((p) => p.tier)
  );
  const upsert = db.prepare(
    `INSERT INTO packages (gig_id, tier, name, description, quantity, price_cents, delivery_days, revisions)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (gig_id, tier) DO UPDATE SET name = excluded.name, description = excluded.description,
       quantity = excluded.quantity, price_cents = excluded.price_cents,
       delivery_days = excluded.delivery_days, revisions = excluded.revisions`
  );
  for (const p of packages) {
    upsert.run(gigId, p.tier, p.name, p.description, p.quantity, p.price_cents, p.delivery_days, p.revisions);
  }
}

app.post(
  '/api/gigs',
  auth.requirePrinter,
  wrap((req, res) => {
    const g = validateGig(req.body);
    const id = tx(() => {
      const info = db
        .prepare('INSERT INTO gigs (printer_id, title, category, description, tags, cover, active) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(req.user.id, g.title, g.category, g.description, g.tags, g.cover, g.active);
      const gigId = Number(info.lastInsertRowid);
      savePackages(gigId, g.packages);
      return gigId;
    });
    res.status(201).json({ gig: loadGig(id) });
  })
);

function ownGig(req) {
  const gig = db.prepare('SELECT * FROM gigs WHERE id = ?').get(int(req.params.id));
  if (!gig) fail(404, 'Gig not found.');
  if (gig.printer_id !== req.user.id) fail(403, 'This is not your gig.');
  return gig;
}

app.put(
  '/api/gigs/:id',
  auth.requirePrinter,
  wrap((req, res) => {
    const gig = ownGig(req);
    const g = validateGig(req.body);
    tx(() => {
      db.prepare('UPDATE gigs SET title = ?, category = ?, description = ?, tags = ?, cover = ?, active = ? WHERE id = ?').run(
        g.title,
        g.category,
        g.description,
        g.tags,
        g.cover,
        g.active,
        gig.id
      );
      savePackages(gig.id, g.packages);
    });
    res.json({ gig: loadGig(gig.id) });
  })
);

app.delete(
  '/api/gigs/:id',
  auth.requirePrinter,
  wrap((req, res) => {
    const gig = ownGig(req);
    // Keep history intact for orders: soft-delete by deactivating when it has orders.
    const used = db.prepare('SELECT 1 FROM orders WHERE gig_id = ? LIMIT 1').get(gig.id);
    if (used) db.prepare('UPDATE gigs SET active = 0 WHERE id = ?').run(gig.id);
    else db.prepare('DELETE FROM gigs WHERE id = ?').run(gig.id);
    res.json({ ok: true, archived: !!used });
  })
);

app.get(
  '/api/my/gigs',
  auth.requirePrinter,
  wrap((req, res) => {
    const gigs = db.prepare(`${GIG_LIST_SQL} WHERE g.printer_id = ? ORDER BY g.id DESC`).all(req.user.id);
    res.json({ gigs });
  })
);

app.get(
  '/api/printers',
  wrap((req, res) => {
    const printers = db
      .prepare(
        `SELECT ${auth.PUBLIC_USER_FIELDS.split(', ').map((f) => 'u.' + f).join(', ')},
                (SELECT ROUND(AVG(rating),1) FROM reviews r WHERE r.printer_id = u.id) AS rating,
                (SELECT COUNT(*) FROM reviews r WHERE r.printer_id = u.id) AS review_count,
                (SELECT COUNT(*) FROM gigs g WHERE g.printer_id = u.id AND g.active = 1) AS gig_count
           FROM users u WHERE u.role = 'printer'
          ORDER BY review_count DESC, u.id LIMIT 24`
      )
      .all();
    res.json({ printers });
  })
);

app.get(
  '/api/printers/:id',
  wrap((req, res) => {
    const printer = publicUser(int(req.params.id));
    if (!printer || printer.role !== 'printer') fail(404, 'Printer not found.');
    res.json({
      printer: { ...printer, ...printerStats(printer.id) },
      gigs: db.prepare(`${GIG_LIST_SQL} WHERE g.printer_id = ? AND g.active = 1 ORDER BY g.id DESC`).all(printer.id),
      reviews: reviewsFor('printer_id', printer.id, 30),
    });
  })
);

// ---------------------------------------------------------------------------
// Uploads: gig covers (public) and message attachments (private)
// ---------------------------------------------------------------------------
const ATTACH_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', svg: 'image/svg+xml', ai: 'application/postscript', eps: 'application/postscript',
  psd: 'image/vnd.adobe.photoshop', tif: 'image/tiff', tiff: 'image/tiff', zip: 'application/zip',
  stl: 'model/stl', obj: 'model/obj', '3mf': 'model/3mf', txt: 'text/plain', docx:
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const INLINE_SAFE = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const COVER_EXT = new Set(['png', 'jpg', 'jpeg', 'webp']);

app.post(
  '/api/uploads',
  auth.requireAuth,
  express.raw({ type: () => true, limit: '15mb' }),
  wrap((req, res) => {
    const kind = req.query.kind === 'cover' ? 'cover' : 'att';
    const name = str(decodeURIComponent(req.get('X-Filename') || 'file'), 140).replace(/[\\/\0]/g, '_');
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (!ATTACH_TYPES[ext]) fail(415, 'Unsupported file type.');
    if (kind === 'cover' && (!COVER_EXT.has(ext) || req.user.role !== 'printer')) fail(415, 'Covers must be PNG, JPG or WebP.');
    if (!Buffer.isBuffer(req.body) || !req.body.length) fail(400, 'Empty upload.');
    if (kind === 'cover' && req.body.length > 4 * 1024 * 1024) fail(413, 'Cover images must be under 4 MB.');
    const file = `${kind}-${crypto.randomBytes(12).toString('hex')}.${ext === 'jpeg' ? 'jpg' : ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, file), req.body);
    res.status(201).json({ file, name, type: ATTACH_TYPES[ext], size: req.body.length });
  })
);

// Public gig cover images.
app.get('/media/:file', (req, res) => {
  const file = req.params.file;
  if (!/^cover-[a-f0-9]{24}\.(png|jpg|webp)$/.test(file)) return res.status(404).end();
  res.sendFile(path.join(UPLOAD_DIR, file), { maxAge: '30d', immutable: true }, (err) => err && res.status(404).end());
});

// Private message attachments: only conversation participants may download.
app.get(
  '/api/attachments/:file',
  auth.requireAuth,
  wrap((req, res) => {
    const row = db
      .prepare(
        `SELECT m.attachment_name, m.attachment_type FROM messages m JOIN conversations c ON c.id = m.conversation_id
          WHERE m.attachment_file = ? AND (c.buyer_id = ? OR c.printer_id = ?)`
      )
      .get(req.params.file, req.user.id, req.user.id);
    if (!row) fail(404, 'File not found.');
    const disposition = INLINE_SAFE.has(row.attachment_type) && req.query.download !== '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', row.attachment_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(row.attachment_name)}`);
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.sendFile(path.join(UPLOAD_DIR, path.basename(req.params.file)), (err) => err && !res.headersSent && res.status(404).end());
  })
);

// ---------------------------------------------------------------------------
// Messaging
// ---------------------------------------------------------------------------
function unreadCount(userId) {
  return db
    .prepare(
      `SELECT COUNT(*) AS n FROM messages m JOIN conversations c ON c.id = m.conversation_id
        WHERE (c.buyer_id = ? OR c.printer_id = ?) AND m.sender_id != ? AND m.read_at IS NULL`
    )
    .get(userId, userId, userId).n;
}

function conversationFor(req, id = req.params.id) {
  const c = db.prepare('SELECT * FROM conversations WHERE id = ?').get(int(id));
  if (!c || (c.buyer_id !== req.user.id && c.printer_id !== req.user.id)) fail(404, 'Conversation not found.');
  return c;
}

const MESSAGE_SQL = `
  SELECT m.*, o.title AS offer_title, o.description AS offer_description, o.price_cents AS offer_price_cents,
         o.delivery_days AS offer_delivery_days, o.status AS offer_status,
         (SELECT id FROM orders WHERE offer_id = o.id) AS offer_order_id
    FROM messages m LEFT JOIN offers o ON o.id = m.offer_id`;

function postMessage(conv, senderId, { body = '', attachment = null, offerId = null }) {
  const info = db
    .prepare(
      `INSERT INTO messages (conversation_id, sender_id, body, attachment_file, attachment_name, attachment_type, offer_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(conv.id, senderId, body, attachment?.file ?? null, attachment?.name ?? null, attachment?.type ?? null, offerId);
  db.prepare("UPDATE conversations SET updated_at = datetime('now') WHERE id = ?").run(conv.id);
  const msg = db.prepare(`${MESSAGE_SQL} WHERE m.id = ?`).get(Number(info.lastInsertRowid));
  for (const uid of [conv.buyer_id, conv.printer_id]) {
    emit(uid, 'message', { conversation_id: conv.id, message: msg, unread: unreadCount(uid) });
  }
  return msg;
}

function getOrCreateConversation(buyerId, printerId, gigId = null) {
  let conv = db.prepare('SELECT * FROM conversations WHERE buyer_id = ? AND printer_id = ?').get(buyerId, printerId);
  if (!conv) {
    const info = db.prepare('INSERT INTO conversations (buyer_id, printer_id, gig_id) VALUES (?, ?, ?)').run(buyerId, printerId, gigId);
    conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(Number(info.lastInsertRowid));
  } else if (gigId && conv.gig_id !== gigId) {
    db.prepare('UPDATE conversations SET gig_id = ? WHERE id = ?').run(gigId, conv.id);
    conv.gig_id = gigId;
  }
  return conv;
}

function validAttachment(a) {
  if (!a || typeof a !== 'object') return null;
  if (!/^att-[a-f0-9]{24}\.[a-z0-9]{1,5}$/.test(a.file) || !fs.existsSync(path.join(UPLOAD_DIR, a.file))) {
    fail(400, 'Attachment upload not found.');
  }
  const ext = a.file.split('.').pop();
  return { file: a.file, name: str(a.name, 140) || a.file, type: ATTACH_TYPES[ext] || 'application/octet-stream' };
}

app.get(
  '/api/conversations',
  auth.requireAuth,
  wrap((req, res) => {
    const me = req.user.id;
    const rows = db
      .prepare(
        `SELECT c.id, c.gig_id, c.updated_at, c.buyer_id, c.printer_id,
                other.id AS other_id, other.name AS other_name, other.business_name AS other_business,
                other.avatar_color AS other_color, other.country AS other_country, other.last_seen AS other_last_seen,
                g.title AS gig_title,
                (SELECT body FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_body,
                (SELECT attachment_name FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_attachment,
                (SELECT offer_id FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_offer,
                (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender_id != ? AND read_at IS NULL) AS unread
           FROM conversations c
           JOIN users other ON other.id = CASE WHEN c.buyer_id = ? THEN c.printer_id ELSE c.buyer_id END
           LEFT JOIN gigs g ON g.id = c.gig_id
          WHERE c.buyer_id = ? OR c.printer_id = ?
          ORDER BY c.updated_at DESC, c.id DESC`
      )
      .all(me, me, me, me);
    res.json({ conversations: rows });
  })
);

// Start (or continue) a conversation with a printer — "Contact printer".
app.post(
  '/api/conversations',
  auth.requireAuth,
  wrap((req, res) => {
    const printerId = int(req.body.printer_id);
    const printer = publicUser(printerId);
    if (!printer || printer.role !== 'printer') fail(404, 'Printer not found.');
    if (printerId === req.user.id) fail(400, 'You cannot message yourself.');
    const body = str(req.body.body, 4000);
    const attachment = validAttachment(req.body.attachment);
    if (!body && !attachment) fail(400, 'Write a message first.');
    let gigId = int(req.body.gig_id);
    if (gigId && !db.prepare('SELECT 1 FROM gigs WHERE id = ? AND printer_id = ?').get(gigId, printerId)) gigId = null;
    const conv = tx(() => {
      const c = getOrCreateConversation(req.user.id, printerId, gigId);
      postMessage(c, req.user.id, { body, attachment });
      return c;
    });
    res.status(201).json({ conversation_id: conv.id });
  })
);

app.get(
  '/api/conversations/:id',
  auth.requireAuth,
  wrap((req, res) => {
    const c = conversationFor(req);
    const otherId = c.buyer_id === req.user.id ? c.printer_id : c.buyer_id;
    const after = int(req.query.after) || 0;
    const messages = db.prepare(`${MESSAGE_SQL} WHERE m.conversation_id = ? AND m.id > ? ORDER BY m.id`).all(c.id, after);
    const marked = db
      .prepare("UPDATE messages SET read_at = datetime('now') WHERE conversation_id = ? AND sender_id != ? AND read_at IS NULL")
      .run(c.id, req.user.id);
    if (marked.changes) emit(req.user.id, 'unread', { unread: unreadCount(req.user.id) });
    res.json({
      conversation: {
        ...c,
        role: c.printer_id === req.user.id ? 'printer' : 'buyer',
        gig: c.gig_id ? db.prepare('SELECT id, title, category, cover FROM gigs WHERE id = ?').get(c.gig_id) : null,
      },
      other: publicUser(otherId),
      messages,
      orders: db
        .prepare(
          `SELECT id, title, status, price_cents, due_at FROM orders WHERE buyer_id = ? AND printer_id = ? ORDER BY id DESC LIMIT 5`
        )
        .all(c.buyer_id, c.printer_id),
    });
  })
);

app.post(
  '/api/conversations/:id/messages',
  auth.requireAuth,
  wrap((req, res) => {
    const c = conversationFor(req);
    const body = str(req.body.body, 4000);
    const attachment = validAttachment(req.body.attachment);
    if (!body && !attachment) fail(400, 'Message is empty.');
    res.status(201).json({ message: postMessage(c, req.user.id, { body, attachment }) });
  })
);

// Custom offers: a printer quotes a specific price for a specific job inside a chat.
app.post(
  '/api/conversations/:id/offers',
  auth.requireAuth,
  wrap((req, res) => {
    const c = conversationFor(req);
    if (c.printer_id !== req.user.id) fail(403, 'Only the printer can send an offer.');
    const title = str(req.body.title, 120);
    const price_cents = toCents(req.body.price);
    const days = int(req.body.delivery_days);
    if (title.length < 3) fail(400, 'Give the offer a title.');
    if (!price_cents) fail(400, 'Enter a valid price.');
    if (!days || days < 1 || days > 180) fail(400, 'Delivery must be 1–180 days.');
    const msg = tx(() => {
      const info = db
        .prepare(
          `INSERT INTO offers (conversation_id, printer_id, buyer_id, gig_id, title, description, price_cents, delivery_days)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(c.id, c.printer_id, c.buyer_id, c.gig_id, title, str(req.body.description, 2000), price_cents, days);
      return postMessage(c, req.user.id, { body: '', offerId: Number(info.lastInsertRowid) });
    });
    res.status(201).json({ message: msg });
  })
);

function refreshOfferMessage(offerId) {
  const msg = db.prepare(`${MESSAGE_SQL} WHERE m.offer_id = ?`).get(offerId);
  const c = db.prepare('SELECT * FROM conversations WHERE id = ?').get(msg.conversation_id);
  for (const uid of [c.buyer_id, c.printer_id]) emit(uid, 'offer', { conversation_id: c.id, message: msg });
  return msg;
}

app.post(
  '/api/offers/:id/:action(accept|decline|withdraw)',
  auth.requireAuth,
  wrap((req, res) => {
    const offer = db.prepare('SELECT * FROM offers WHERE id = ?').get(int(req.params.id));
    if (!offer || (offer.buyer_id !== req.user.id && offer.printer_id !== req.user.id)) fail(404, 'Offer not found.');
    if (offer.status !== 'pending') fail(409, `This offer was already ${offer.status}.`);
    const action = req.params.action;
    if (action === 'withdraw' && offer.printer_id !== req.user.id) fail(403, 'Only the printer can withdraw.');
    if (action !== 'withdraw' && offer.buyer_id !== req.user.id) fail(403, 'Only the buyer can respond.');

    let orderId = null;
    tx(() => {
      const status = { accept: 'accepted', decline: 'declined', withdraw: 'withdrawn' }[action];
      db.prepare('UPDATE offers SET status = ? WHERE id = ?').run(status, offer.id);
      if (action === 'accept') {
        orderId = createOrder({
          buyerId: offer.buyer_id,
          printerId: offer.printer_id,
          gigId: offer.gig_id,
          offerId: offer.id,
          title: offer.title,
          price_cents: offer.price_cents,
          delivery_days: offer.delivery_days,
          requirements: [offer.description, str(req.body.requirements, 4000)].filter(Boolean).join('\n\n'),
          shipping_address: str(req.body.shipping_address, 600),
          status: 'in_progress',
        });
      }
    });
    refreshOfferMessage(offer.id);
    res.json({ ok: true, order_id: orderId });
  })
);

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
const STATUS_LABEL = {
  pending: 'awaiting printer confirmation',
  in_progress: 'in production',
  shipped: 'shipped / ready for pickup',
  completed: 'completed',
  cancelled: 'cancelled',
};

function createOrder(o) {
  const info = db
    .prepare(
      `INSERT INTO orders (buyer_id, printer_id, gig_id, package_id, offer_id, title, price_cents, delivery_days,
                           requirements, shipping_address, status, due_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      o.buyerId,
      o.printerId,
      o.gigId ?? null,
      o.packageId ?? null,
      o.offerId ?? null,
      o.title,
      o.price_cents,
      o.delivery_days,
      o.requirements,
      o.shipping_address,
      o.status,
      o.status === 'in_progress' ? plusDays(o.delivery_days) : null
    );
  const id = Number(info.lastInsertRowid);
  const conv = getOrCreateConversation(o.buyerId, o.printerId, o.gigId ?? null);
  postMessage(conv, o.buyerId, {
    body: `📦 Order #${id} placed — “${o.title}” for $${(o.price_cents / 100).toFixed(2)}. Status: ${STATUS_LABEL[o.status]}.`,
  });
  emit(o.printerId, 'order', { id, status: o.status });
  return id;
}

app.post(
  '/api/orders',
  auth.requireAuth,
  wrap((req, res) => {
    const pkg = db.prepare('SELECT * FROM packages WHERE id = ?').get(int(req.body.package_id));
    if (!pkg) fail(404, 'Package not found.');
    const gig = db.prepare('SELECT * FROM gigs WHERE id = ? AND active = 1').get(pkg.gig_id);
    if (!gig) fail(404, 'This gig is no longer available.');
    if (gig.printer_id === req.user.id) fail(400, 'You cannot order your own gig.');
    const qty = Math.max(1, Math.min(int(req.body.quantity) || 1, 50));
    const requirements = str(req.body.requirements, 4000);
    const shipping = str(req.body.shipping_address, 600);
    if (requirements.length < 5) fail(400, 'Tell the printer what you need (sizes, paper, artwork notes…).');
    const id = tx(() =>
      createOrder({
        buyerId: req.user.id,
        printerId: gig.printer_id,
        gigId: gig.id,
        packageId: pkg.id,
        title: `${gig.title} — ${pkg.name}${qty > 1 ? ` ×${qty}` : ''}`,
        price_cents: pkg.price_cents * qty,
        delivery_days: pkg.delivery_days,
        requirements,
        shipping_address: shipping,
        status: 'pending',
      })
    );
    res.status(201).json({ order: orderById(id) });
  })
);

const ORDER_SQL = `
  SELECT o.*, b.name AS buyer_name, b.avatar_color AS buyer_color, b.country AS buyer_country,
         p.name AS printer_name, p.business_name, p.avatar_color AS printer_color,
         g.category, g.cover,
         (SELECT id FROM conversations c WHERE c.buyer_id = o.buyer_id AND c.printer_id = o.printer_id) AS conversation_id,
         r.rating AS review_rating, r.comment AS review_comment
    FROM orders o JOIN users b ON b.id = o.buyer_id JOIN users p ON p.id = o.printer_id
    LEFT JOIN gigs g ON g.id = o.gig_id LEFT JOIN reviews r ON r.order_id = o.id`;

const orderById = (id) => db.prepare(`${ORDER_SQL} WHERE o.id = ?`).get(id);

app.get(
  '/api/orders',
  auth.requireAuth,
  wrap((req, res) => {
    const as = req.query.as === 'printer' ? 'printer_id' : 'buyer_id';
    const orders = db.prepare(`${ORDER_SQL} WHERE o.${as} = ? ORDER BY o.id DESC`).all(req.user.id);
    res.json({ orders });
  })
);

app.get(
  '/api/orders/:id',
  auth.requireAuth,
  wrap((req, res) => {
    const o = orderById(int(req.params.id));
    if (!o || (o.buyer_id !== req.user.id && o.printer_id !== req.user.id)) fail(404, 'Order not found.');
    res.json({ order: o });
  })
);

// State machine: who may move an order from which status to which.
const TRANSITIONS = {
  accept: { by: 'printer', from: ['pending'], to: 'in_progress' },
  decline: { by: 'printer', from: ['pending'], to: 'cancelled' },
  cancel: { by: 'buyer', from: ['pending'], to: 'cancelled' },
  ship: { by: 'printer', from: ['in_progress'], to: 'shipped' },
  complete: { by: 'buyer', from: ['shipped'], to: 'completed' },
};

app.post(
  '/api/orders/:id/:action(accept|decline|cancel|ship|complete)',
  auth.requireAuth,
  wrap((req, res) => {
    const o = orderById(int(req.params.id));
    if (!o || (o.buyer_id !== req.user.id && o.printer_id !== req.user.id)) fail(404, 'Order not found.');
    const t = TRANSITIONS[req.params.action];
    const actorIs = o.printer_id === req.user.id ? 'printer' : 'buyer';
    if (t.by !== actorIs) fail(403, `Only the ${t.by} can do that.`);
    if (!t.from.includes(o.status)) fail(409, `Order is ${STATUS_LABEL[o.status]}.`);
    const tracking = req.params.action === 'ship' ? str(req.body.tracking, 200) : o.tracking;
    tx(() => {
      db.prepare(
        `UPDATE orders SET status = ?, tracking = ?, updated_at = datetime('now'),
                due_at = CASE WHEN ? = 'in_progress' THEN ? ELSE due_at END WHERE id = ?`
      ).run(t.to, tracking, t.to, plusDays(o.delivery_days), o.id);
      const conv = getOrCreateConversation(o.buyer_id, o.printer_id);
      const note = str(req.body.note, 500);
      postMessage(conv, req.user.id, {
        body:
          `📦 Order #${o.id} is now ${STATUS_LABEL[t.to]}.` +
          (tracking && t.to === 'shipped' ? ` Tracking: ${tracking}` : '') +
          (note ? `\n${note}` : ''),
      });
    });
    const other = actorIs === 'printer' ? o.buyer_id : o.printer_id;
    emit(other, 'order', { id: o.id, status: t.to });
    res.json({ order: orderById(o.id) });
  })
);

app.post(
  '/api/orders/:id/review',
  auth.requireAuth,
  wrap((req, res) => {
    const o = orderById(int(req.params.id));
    if (!o || o.buyer_id !== req.user.id) fail(404, 'Order not found.');
    if (o.status !== 'completed') fail(409, 'You can review once the order is completed.');
    if (o.review_rating) fail(409, 'You already reviewed this order.');
    const rating = int(req.body.rating);
    if (!rating || rating < 1 || rating > 5) fail(400, 'Rating must be 1–5 stars.');
    db.prepare('INSERT INTO reviews (order_id, gig_id, printer_id, buyer_id, rating, comment) VALUES (?, ?, ?, ?, ?, ?)').run(
      o.id,
      o.gig_id,
      o.printer_id,
      o.buyer_id,
      rating,
      str(req.body.comment, 1500)
    );
    res.status(201).json({ order: orderById(o.id) });
  })
);

// Printer dashboard numbers.
app.get(
  '/api/my/stats',
  auth.requirePrinter,
  wrap((req, res) => {
    const id = req.user.id;
    const s = db
      .prepare(
        `SELECT
          COALESCE((SELECT SUM(price_cents) FROM orders WHERE printer_id = ? AND status = 'completed'), 0) AS earned_cents,
          COALESCE((SELECT SUM(price_cents) FROM orders WHERE printer_id = ? AND status IN ('in_progress','shipped')), 0) AS pipeline_cents,
          (SELECT COUNT(*) FROM orders WHERE printer_id = ? AND status = 'pending') AS pending,
          (SELECT COUNT(*) FROM orders WHERE printer_id = ? AND status = 'in_progress') AS in_progress,
          (SELECT COUNT(*) FROM orders WHERE printer_id = ? AND status = 'completed') AS completed,
          (SELECT COUNT(*) FROM gigs WHERE printer_id = ? AND active = 1) AS active_gigs`
      )
      .get(id, id, id, id, id, id);
    res.json({ stats: { ...s, ...printerStats(id) } });
  })
);

// ---------------------------------------------------------------------------
// Server-Sent Events stream
// ---------------------------------------------------------------------------
app.get('/api/events', auth.requireAuth, (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`retry: 5000\nevent: hello\ndata: ${JSON.stringify({ unread: unreadCount(req.user.id) })}\n\n`);
  const uid = req.user.id;
  if (!streams.has(uid)) streams.set(uid, new Set());
  streams.get(uid).add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    streams.get(uid)?.delete(res);
    if (!streams.get(uid)?.size) streams.delete(uid);
  });
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

// ---------------------------------------------------------------------------
// Static PWA
// ---------------------------------------------------------------------------
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
app.use(
  express.static(PUBLIC_DIR, {
    setHeaders(res, file) {
      if (file.endsWith('sw.js') || file.endsWith('.html') || file.endsWith('.webmanifest')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);
// SPA fallback (hash routing is used, but keep deep links friendly).
app.get('*', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

// Error handler
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'File is too large.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong.' : err.message });
});

module.exports = app;
