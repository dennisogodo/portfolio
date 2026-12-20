'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-test-'));
const { seed } = require('../server/seed');
const app = require('../server/app');

let server, base;
before(async () => {
  seed();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'PrintBazaar', cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}

test('public catalogue: search, filter, gig detail', async () => {
  const c = client();
  const all = await c('GET', '/api/gigs');
  assert.ok(all.data.gigs.length >= 15);
  const cards = await c('GET', '/api/gigs?category=business-cards&sort=price_asc');
  assert.ok(cards.data.gigs.every((g) => g.category === 'business-cards'));
  assert.ok(cards.data.gigs[0].from_cents <= cards.data.gigs.at(-1).from_cents);
  const toKenya = await c('GET', '/api/gigs?country=Kenya');
  assert.ok(toKenya.data.gigs.every((g) => g.ships_worldwide === 1));
  const g = await c('GET', `/api/gigs/${all.data.gigs[0].id}`);
  assert.ok(g.data.gig.packages.length >= 1);
  assert.equal(g.data.printer.email, undefined, 'printer email must not leak');
});

test('auth guards and CSRF header', async () => {
  const c = client();
  assert.equal((await c('GET', '/api/conversations')).status, 401);
  const res = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 403);
  assert.equal((await c('POST', '/api/auth/login', { email: 'buyer@demo.print', password: 'nope' })).status, 401);
});

test('full flow: contact → custom offer → accept → ship → complete → review', async () => {
  const buyer = client();
  const printer = client();
  const stranger = client();
  await buyer('POST', '/api/auth/register', { name: 'Test Buyer', email: 'tb@example.com', password: 'longpassword', country: 'Kenya' });
  const pr = await printer('POST', '/api/auth/login', { email: 'amara@demo.print', password: 'password123' });
  await stranger('POST', '/api/auth/register', { name: 'Stranger', email: 's@example.com', password: 'longpassword' });

  const conv = await buyer('POST', '/api/conversations', { printer_id: pr.data.user.id, body: 'Need 300 cards' });
  assert.equal(conv.status, 201);
  const id = conv.data.conversation_id;
  assert.equal((await stranger('GET', `/api/conversations/${id}`)).status, 404, 'strangers cannot read chats');
  assert.equal((await buyer('POST', `/api/conversations/${id}/offers`, { title: 'x', price: 5, delivery_days: 1 })).status, 403);

  const offer = await printer('POST', `/api/conversations/${id}/offers`, { title: '300 cards', price: '48.50', delivery_days: 4 });
  assert.equal(offer.status, 201);
  const offerId = offer.data.message.offer_id;
  assert.equal((await printer('POST', `/api/offers/${offerId}/accept`, {})).status, 403);
  const acc = await buyer('POST', `/api/offers/${offerId}/accept`, { shipping_address: 'Nairobi' });
  assert.ok(acc.data.order_id);
  assert.equal((await buyer('POST', `/api/offers/${offerId}/accept`, {})).status, 409);

  const oid = acc.data.order_id;
  assert.equal((await buyer('POST', `/api/orders/${oid}/ship`, {})).status, 403);
  assert.equal((await printer('POST', `/api/orders/${oid}/ship`, { tracking: 'DHL 1' })).data.order.status, 'shipped');
  assert.equal((await buyer('POST', `/api/orders/${oid}/review`, { rating: 5 })).status, 409);
  assert.equal((await buyer('POST', `/api/orders/${oid}/complete`, {})).data.order.status, 'completed');
  const rev = await buyer('POST', `/api/orders/${oid}/review`, { rating: 5, comment: 'Great' });
  assert.equal(rev.data.order.review_rating, 5);
  assert.equal(rev.data.order.price_cents, 4850);
});

test('package orders and gig ownership', async () => {
  const buyer = client();
  const printer = client();
  await buyer('POST', '/api/auth/login', { email: 'buyer@demo.print', password: 'password123' });
  await printer('POST', '/api/auth/login', { email: 'jonas@demo.print', password: 'password123' });

  assert.equal((await buyer('POST', '/api/gigs', { title: 'Buyers cannot sell', category: 'apparel' })).status, 403);
  const gig = await printer('POST', '/api/gigs', {
    title: 'Risograph zines, two colours',
    category: 'books-booklets',
    packages: { basic: { price: 40, delivery_days: 5 }, standard: { enabled: false } },
  });
  assert.equal(gig.status, 201);
  assert.equal(gig.data.gig.packages.length, 1);
  const pkg = gig.data.gig.packages[0];
  assert.equal((await printer('POST', '/api/orders', { package_id: pkg.id, requirements: 'my own gig' })).status, 400);
  const order = await buyer('POST', '/api/orders', { package_id: pkg.id, quantity: 3, requirements: 'A5, 24 pages' });
  assert.equal(order.data.order.price_cents, 12000);
  assert.equal(order.data.order.status, 'pending');
  assert.equal((await buyer('POST', `/api/orders/${order.data.order.id}/accept`, {})).status, 403);
  assert.equal((await printer('POST', `/api/orders/${order.data.order.id}/accept`, {})).data.order.status, 'in_progress');
  const del = await printer('DELETE', `/api/gigs/${gig.data.gig.id}`);
  assert.equal(del.data.archived, true);
});
