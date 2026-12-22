// Plays the real app in two phone-sized browsers. Needs a seeded server with SERVE_WEB=true (see docs/TESTING.md).
//   node e2e/smoke.mjs [baseUrl] [screenshotFolder]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] ?? 'http://localhost:4000', shots = process.argv[3];
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const problems = [];
const shot = (p, name) => (shots ? p.waitForTimeout(500).then(() => p.screenshot({ path: `${shots}/${name}.png` })) : null);
const btn = (p, name) => p.getByRole('button', { name, exact: true }).filter({ visible: true }).last();
async function phone(name) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await c.newPage();
  p.setDefaultTimeout(12000);
  p.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/40[0-9]|422/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
  return p;
}
async function api(p, method, path, body) {
  return p.evaluate(async ([m, u, b]) => {
    const r = await fetch(`/api${u}`, { method: m, headers: { authorization: `Bearer ${localStorage.getItem('boardman.token')}`, ...(m === 'GET' ? {} : { 'content-type': 'application/json' }) }, body: m === 'GET' ? undefined : JSON.stringify(b ?? {}) });
    const j = await r.json(); if (!r.ok) throw new Error(`${u}: ${j.message}`); return j;
  }, [method, path, body]);
}
async function login(p, name) {
  await p.goto(base);
  await btn(p, 'Sign in').click();
  await p.getByLabel('Email', { exact: true }).fill(`${name}@demo.boardman`);
  await p.getByLabel('Password', { exact: true }).fill('password123');
  await btn(p, 'Sign in').click();
  await p.getByText('Welcome back').waitFor();
}
const step = (s) => console.log(`- ${s}`);
try {
  const [a, b] = await Promise.all([phone('ada'), phone('bola')]);
  await a.goto(base); await a.getByText('Six classic board games').waitFor(); await shot(a, '01-welcome');
  await Promise.all([login(a, 'ada'), login(b, 'bola')]);
  await shot(a, '02-home');
  step('two players signed in');
  const before = await Promise.all([a, b].map((p) => api(p, 'GET', '/wallet')));

  await btn(a, 'Create a room').click();
  await a.getByRole('switch', { name: 'Play for Boardcoins' }).click();
  await a.getByLabel('Your stake', { exact: true }).fill('1000');
  await shot(a, '03-create-challenge');
  await btn(a, 'Reserve 1,000 and create').click();
  await a.getByText('Waiting for 1 more').waitFor();
  await shot(a, '04-lobby');
  await b.goto(`${base}/rooms`);
  await b.getByRole('radio', { name: 'Challenges' }).click();
  await b.getByRole('button', { name: 'Chess hosted by ada, stake 1000' }).first().click();
  await b.getByRole('button', { name: 'Accept for 1,000 Boardcoins' }).click();
  await shot(b, '05-accept');
  await btn(b, 'Stake 1,000 and join').click();
  await Promise.all([a, b].map((p) => p.getByTestId('e2').waitFor()));
  step('challenge accepted, stakes locked, game started');
  assert.deepEqual((await api(a, 'GET', '/wallet')).locked, before[0].locked + 1000);
  const id = a.url().match(/room\/([0-9a-f-]+)/)[1];
  const seat = (await api(a, 'GET', `/rooms/${id}`)).session.seat;
  const [white, black] = seat === 0 ? [a, b] : [b, a];
  for (const [i, m] of ['f2f3', 'e7e5', 'g2g4', 'd8h4'].entries()) {
    const p = i % 2 ? black : white;
    await p.getByText('Your turn', { exact: true }).waitFor();
    await p.getByTestId(m.slice(0, 2)).click();
    if (i === 2) await shot(p, '06-chess');
    await p.getByTestId(m.slice(2)).click();
  }
  await black.getByText('You won').waitFor();
  await white.getByText('Checkmate').first().waitFor();
  await shot(black, '07-result');
  const after = await Promise.all([a, b].map((p) => api(p, 'GET', '/wallet')));
  const win = black === a ? 0 : 1;
  assert.equal(after[win].available - before[win].available, 800, 'winner is up 800 (1,800 less the 1,000 stake)');
  assert.equal(after[1 - win].available - before[1 - win].available, -1000);
  step('checkmate on the board paid 1,800 to the winner');
  await btn(black, 'Rematch').click();
  await white.waitForFunction(() => document.body.innerText.includes('Join the rematch'));
  await black.getByText(/Waiting for 1 more/).waitFor();
  await btn(black, 'Close room').click();
  step('rematch room offered and closed');

  await Promise.all([a, b].map(async (p) => { await p.goto(`${base}/match?game=whot`); await p.getByRole('switch', { name: 'Match my skill level' }).click(); await btn(p, 'Find a game').click(); }));
  await Promise.all([a, b].map((p) => p.getByTestId('market').waitFor()));
  step('global matchmaking paired both players for Whot');
  const w = a.url().match(/room\/([0-9a-f-]+)/)[1];
  for (let i = 0; i < 6; i++) {
    const s = (await api(a, 'GET', `/rooms/${w}`)).session;
    if (s.status !== 'active') break;
    const p = s.actors[0] === s.seat ? a : b;
    await p.getByText('Your turn', { exact: true }).waitFor();
    if (i === 3) await shot(p, '08-whot');
    await btn(p, /^(Go to market|Pick \d+ cards)$/).click();
    await p.waitForFunction((v) => fetch(v.u, { headers: { authorization: `Bearer ${localStorage.getItem('boardman.token')}` } }).then((r) => r.json()).then((j) => j.session.version > v.n), { u: `/api/rooms/${w}`, n: s.version });
  }
  await api(b, 'POST', `/rooms/${w}/resign`);
  await a.getByText('You won').waitFor();
  step('Whot played, resignation ends the game for both');

  const c = await phone('chidi'); await login(c, 'chidi');
  for (const [game, seats] of [['ludo', 2], ['ayo', 2], ['scrabble', 2], ['monopoly', 2]]) {
    const { id: r } = await api(a, 'POST', '/rooms', { game, visibility: 'public', seats, stake: 0 });
    await Promise.all([a.goto(`${base}/room/${r}`), b.goto(`${base}/room/${r}`)]);
    await btn(b, 'Join game').click();
    await Promise.all([a, b].map((p) => p.getByText(/^(Your turn|.* to play)$/).first().waitFor()));
    const v = await api(a, 'GET', `/rooms/${r}`);
    const p = v.session.actors[0] === v.session.seat ? a : b, me = (await api(p, 'GET', `/rooms/${r}`)).session;
    if (game === 'ludo') await btn(p, 'Roll').click();
    if (game === 'ayo') await p.getByTestId(`pit-${me.view.legal[1]}`).click();
    if (game === 'monopoly') { await btn(p, 'Roll dice').click(); await p.waitForTimeout(700); const buy = p.getByRole('button', { name: /^Buy for/ }); if (await buy.count()) await buy.click(); }
    if (game === 'scrabble') { for (const i of [0, 1]) { await p.getByTestId(`rack-${i}`).click(); await p.getByTestId(`cell-7-${7 + i}`).click(); if (me.view.rack[i] === '_') await btn(p, 'A').click(); } await shot(p, '09-scrabble-laying'); await btn(p, 'Recall').click(); await btn(p, 'Pass').click(); }
    await p.waitForFunction((x) => fetch(x, { headers: { authorization: `Bearer ${localStorage.getItem('boardman.token')}` } }).then((q) => q.json()).then((j) => j.session.version > 0), `/api/rooms/${r}`);
    await c.goto(`${base}/room/${r}`);
    await c.getByText(/^Watching\./).waitFor();
    await shot(p, `10-${game}`);
    if (game === 'scrabble') { assert.equal(await c.getByTestId('rack-0').count(), 0); await shot(c, '11-spectator'); }
    await api(a, 'POST', `/rooms/${r}/resign`);
    await b.getByText('You won').waitFor();
    step(`${game}: played a turn, watched by a spectator, finished`);
  }

  await a.goto(`${base}/market`);
  await a.getByRole('radio', { name: /Bronze/ }).click(); await shot(a, '12-market');
  // The Whot game above lasted long enough to earn ada the daily reward.
  const coin = await api(a, 'GET', '/boardcoin'); assert.ok(coin.today > 0 && coin.rank.earned >= coin.today);
  const had = (await api(a, 'GET', '/wallet')).available;
  await a.getByRole('button', { name: /^Pay/ }).click();
  await a.getByRole('button', { name: /^Pay bm_/ }).click();
  await a.getByText('Payment confirmed').waitFor(); await shot(a, '13-receipt');
  assert.equal((await api(a, 'GET', '/wallet')).available, had + 1000);
  step('sandbox purchase credited once');
  for (const [path, name] of [['/games', '14-games'], ['/rooms', '15-rooms'], ['/boardcoin', '16-boardcoin'], ['/wallet', '16-wallet'], ['/profile', '17-profile'], ['/friends', '18-friends'], ['/settings', '19-settings'], ['/rules/ayo', '20-rules'], ['/nearby', '21-nearby'], ['/notifications', '22-notifications']]) { await a.goto(base + path); await a.waitForTimeout(700); await shot(a, name); }

  // A new player opens a friend's private invitation link, signs up, and lands in the room.
  const inv = await api(a, 'POST', '/rooms', { game: 'chess', visibility: 'private', seats: 2, stake: 0 });
  const n = await phone('new'); const u = `t${Date.now().toString(36)}`;
  await n.goto(`${base}/join/${inv.code}`); await btn(n, 'Create an account').click();
  await n.getByLabel('Username', { exact: true }).fill(u); await n.getByLabel('Email', { exact: true }).fill(`${u}@example.com`); await n.getByLabel('Password', { exact: true }).fill('password123');
  await n.getByLabel('Day', { exact: true }).fill('5'); await n.getByLabel('Month', { exact: true }).fill('6'); await n.getByLabel('Year', { exact: true }).fill('1998');
  await shot(n, '23-register');
  await btn(n, 'Create account').click(); await btn(n, 'Join game').waitFor();
  assert.ok(n.url().includes(inv.id));
  await api(a, 'POST', `/rooms/${inv.id}/leave`);
  step('invitation link survives registration');

  const d = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  d.on('pageerror', (e) => problems.push(`admin: ${e.message}`));
  await d.goto(`${base}/admin/`); await d.getByLabel('Email', { exact: true }).fill('dayo@demo.boardman'); await d.getByLabel('Password', { exact: true }).fill('password123'); await d.getByRole('button', { name: 'Sign in' }).click();
  for (const page of ['Overview', 'Users', 'Boardrooms', 'Reports', 'Transactions', 'Payments', 'Packages', 'Revenue', 'Games', 'Settings', 'Audit log']) {
    await d.getByRole('button', { name: page, exact: true }).click(); await d.getByRole('heading', { name: page, level: 1 }).waitFor(); await d.getByText('Loading').waitFor({ state: 'detached' });
    assert.equal(await d.locator('main > .bad').count(), 0, page); await shot(d, `admin-${page.toLowerCase().replace(' ', '-')}`);
  }
  step('every admin page loads');
  assert.deepEqual(problems, []);
  console.log('PASS');
} catch (e) {
  console.error('FAIL', e.message, problems);
  if (shots) for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${shots}/fail-${i}.png` }).catch(() => {});
  process.exitCode = 1;
} finally { await browser.close(); }
