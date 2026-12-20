'use strict';
const crypto = require('node:crypto');
const { db } = require('./db');

const SESSION_DAYS = 30;
const COOKIE = 'pb_session';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const known = Buffer.from(hash, 'hex');
  return known.length === test.length && crypto.timingSafeEqual(known, test);
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  return token;
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_DAYS * 864e5,
    path: '/',
  });
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const PUBLIC_USER_FIELDS =
  'id, name, role, country, city, bio, business_name, tagline, equipment, ships_worldwide, avatar_color, created_at, last_seen';

/** Express middleware: attaches req.user when a valid session cookie is present. */
function loadUser(req, _res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  req.sessionToken = token;
  if (token) {
    const row = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.country, u.city, u.bio, u.business_name, u.tagline,
                u.equipment, u.ships_worldwide, u.avatar_color, u.created_at
           FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token = ? AND s.expires_at > ?`
      )
      .get(token, new Date().toISOString());
    if (row) {
      req.user = row;
      db.prepare("UPDATE users SET last_seen = datetime('now') WHERE id = ?").run(row.id);
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in first.' });
  next();
}

function requirePrinter(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please sign in first.' });
  if (req.user.role !== 'printer') return res.status(403).json({ error: 'Only printer accounts can do this.' });
  next();
}

module.exports = {
  COOKIE,
  hashPassword,
  verifyPassword,
  createSession,
  setSessionCookie,
  loadUser,
  requireAuth,
  requirePrinter,
  PUBLIC_USER_FIELDS,
};
