// Boardman administration. Text is always inserted as text nodes, never as HTML.
const $ = (s) => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== null && v !== undefined && v !== false) k in e && k !== 'list' ? (e[k] = v) : e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : String(x))));
  return e;
};
let token = sessionStorage.getItem('boardman.admin');
let me = null;
const num = (n) => Number(n ?? 0).toLocaleString('en-US');
const when = (v) => (v ? new Date(v).toLocaleString() : '');
const day = (v) => new Date(v).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const money = (m, c) => (m === null ? 'Not set' : `${c} ${(m / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}`);
function toast(text, err) { const t = $('#toast'); t.textContent = text; t.className = `on${err ? ' err' : ''}`; clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 4000); }
async function call(method, path, body) {
  const r = await fetch(path.startsWith('/auth') ? `/api${path}` : `/admin/api${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 || j.error === 'reauth') { token = null; sessionStorage.removeItem('boardman.admin'); if (me) { me = null; login(); } } throw new Error(j.message ?? 'Request failed'); }
  return j;
}
const run = (fn, done) => async (e) => { e?.preventDefault?.(); const b = e?.submitter ?? e?.currentTarget; if (b?.tagName === 'BUTTON') b.disabled = true; try { await fn(e); if (done) toast(done); } catch (x) { toast(x.message, true); } finally { if (b?.tagName === 'BUTTON') b.disabled = false; } };
const can = (p) => me.permissions.includes(p);
function table(cols, rows) {
  if (!rows.length) return h('p', { class: 'muted' }, 'Nothing to show');
  return h('div', { class: 'table' }, h('table', {}, h('thead', {}, h('tr', {}, cols.map(([t, , c]) => h('th', { class: c ?? '' }, t)))), h('tbody', {}, rows.map((r) => h('tr', {}, cols.map(([, f, c]) => h('td', { class: c ?? '' }, f(r))))))));
}
function dialog(title, ...body) { const d = $('#dialog'); d.replaceChildren(h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { style: 'margin:0' }, title), h('button', { onclick: () => d.close() }, 'Close')), ...body); if (!d.open) d.showModal(); return d; }
/** Ask for a reason (and optional extra fields) before a consequential action. */
function ask(title, label, action, extra = []) {
  const input = h('textarea', { required: true, minLength: 3, maxLength: 200 });
  const d = dialog(title, h('form', { class: 'grid', onsubmit: run(async () => { await action(input.value.trim()); d.close(); await show(); }, 'Done') }, ...extra, h('label', {}, label, input), h('button', { class: 'main' }, 'Confirm')));
}
function filters(state, statuses, placeholder, reload) {
  const q = h('input', { placeholder, value: state.q ?? '', 'aria-label': 'Search' });
  const s = h('select', { 'aria-label': 'Status' }, h('option', { value: '' }, 'Any status'), statuses.map((x) => h('option', { value: x, selected: x === state.status }, x.replace(/_/g, ' '))));
  return h('form', { class: 'tools', onsubmit: (e) => { e.preventDefault(); state.q = q.value.trim(); state.status = s.value; reload(); } }, q, statuses.length ? s : null, h('button', { class: 'main' }, 'Search'));
}
const query = (s) => `?q=${encodeURIComponent(s.q ?? '')}&status=${encodeURIComponent(s.status ?? '')}`;
const state = {};
const st = (k) => (state[k] ??= {});

const pages = {
  Overview: [null, async () => {
    const o = await call('GET', '/overview');
    const f = (l, n) => h('div', {}, h('strong', {}, num(n)), h('span', {}, l));
    return [h('div', { class: 'facts' }, f('Registered players', o.users), f('Online now', o.online), f('Games in progress', o.active_games), f('Rooms waiting', o.open_rooms), f('Coins held as stakes', o.coins_locked), f('Earned by playing (coins)', o.play_rewards), f('Waiting for Boardcoin news', o.news_list), f('Open reports', o.open_reports), f('Open fraud flags', o.open_flags), f('Payments to review', o.payment_mismatches))];
  }],
  Users: ['users.read', async () => {
    const s = st('u');
    const rows = await call('GET', `/users${query(s)}`);
    return [filters(s, ['active', 'restricted', 'suspended', 'pending', 'verified'], 'Username, email or player ID', show), table([
      ['Player', (u) => h('div', {}, h('b', {}, u.username), h('br'), h('span', { class: 'muted' }, u.player_id))], ['Email', (u) => `${u.email}${u.email_verified_at ? '' : ' (unconfirmed)'}`], ['Country', (u) => u.country], ['Born', (u) => u.date_of_birth], ['Status', (u) => h('span', { class: u.status === 'active' ? 'ok' : 'bad' }, u.status)], ['Identity', (u) => u.kyc_status],
      ['Available', (u) => num(u.available), 'n'], ['Locked', (u) => num(u.locked), 'n'], ['Reports', (u) => u.reports, 'n'], ['Joined', (u) => day(u.created_at)],
      ['', (u) => h('div', { class: 'row' }, can('users.write') && h('button', { onclick: () => editUser(u) }, 'Manage'), can('wallet.write') && h('button', { onclick: () => adjust(u) }, 'Adjust coins'), can('admins') && h('button', { onclick: () => role(u) }, 'Admin role'))],
    ], rows)];
  }],
  Boardrooms: ['rooms.read', async () => {
    const s = st('r');
    const rows = await call('GET', `/rooms${query(s)}`);
    return [filters(s, ['open', 'countdown', 'active', 'finished', 'cancelled', 'expired'], 'Room code, ID or game', show), table([
      ['Code', (r) => r.code], ['Game', (r) => r.game], ['Status', (r) => r.status], ['Players', (r) => (r.players ?? []).join(', ')], ['Stake', (r) => num(r.stake), 'n'], ['Stakes', (r) => r.challenge_status ?? ''], ['Moves', (r) => r.moves ?? '', 'n'], ['Created', (r) => when(r.created_at)],
      ['', (r) => h('div', { class: 'row' }, h('button', { onclick: run(() => inspect(r.id)) }, 'Review'), can('rooms.write') && ['open', 'countdown', 'active'].includes(r.status) && h('button', { class: 'danger', onclick: () => ask(`Cancel room ${r.code}`, 'Reason. Every stake is returned in full.', (reason) => call('POST', `/rooms/${r.id}/void`, { reason })) }, 'Cancel'))],
    ], rows)];
  }],
  Reports: ['reports', async () => {
    const s = st('p');
    const [rows, flags] = await Promise.all([call('GET', `/reports${query(s)}`), call('GET', '/flags')]);
    return [filters(s, ['open', 'resolved', 'dismissed'], 'Not searchable', show), table([
      ['Reason', (r) => r.reason], ['From', (r) => r.reporter_name], ['About', (r) => r.subject_name ?? 'A game'], ['Details', (r) => r.details, 'wrap'], ['Status', (r) => r.status], ['Sent', (r) => when(r.created_at)],
      ['', (r) => h('div', { class: 'row' }, r.room_id && h('button', { onclick: run(() => inspect(r.room_id)) }, 'Review game'), r.status === 'open' && h('button', { onclick: () => ask('Resolve report', 'What was decided? The player who reported sees this.', (resolution) => call('POST', `/reports/${r.id}`, { status: 'resolved', resolution })) }, 'Resolve'), r.status === 'open' && h('button', { onclick: () => ask('Dismiss report', 'Why? The player who reported sees this.', (resolution) => call('POST', `/reports/${r.id}`, { status: 'dismissed', resolution })) }, 'Dismiss'))],
    ], rows), h('h2', {}, 'Fraud flags'), h('p', { class: 'muted' }, 'Raised automatically after staked games. A flag is a prompt to look, not proof.'), table([
      ['Signal', (f) => f.kind.replace(/_/g, ' ')], ['Players', (f) => (f.usernames ?? []).join(', ')], ['Details', (f) => JSON.stringify(f.details), 'wrap'], ['Status', (f) => f.status], ['Raised', (f) => when(f.created_at)],
      ['', (f) => h('div', { class: 'row' }, f.room_id && h('button', { onclick: run(() => inspect(f.room_id)) }, 'Review game'), f.status === 'open' && h('button', { onclick: run(async () => { await call('POST', `/flags/${f.id}/review`, {}); await show(); }) }, 'Mark reviewed'))],
    ], flags)];
  }],
  Transactions: ['wallet.read', async () => {
    const s = st('t');
    const rows = await call('GET', `/transactions${query(s)}`);
    return [filters(s, ['purchase', 'bonus', 'stake_lock', 'stake_refund', 'stake_loss', 'winnings', 'adjustment', 'purchase_reversal'], 'Username or room ID', show), table([
      ['#', (t) => t.id, 'n'], ['Player', (t) => t.username], ['Type', (t) => t.kind.replace(/_/g, ' ')], ['Available', (t) => num(t.available_delta), 'n'], ['Locked', (t) => num(t.locked_delta), 'n'], ['Balance after', (t) => num(t.available_after), 'n'], ['Commission', (t) => (t.commission === null ? '' : num(t.commission)), 'n'], ['Note', (t) => t.note, 'wrap'], ['When', (t) => when(t.created_at)],
    ], rows)];
  }],
  Payments: ['wallet.read', async () => {
    const s = st('y');
    const [rows, r] = await Promise.all([call('GET', `/payments${query(s)}`), call('GET', '/reconcile')]);
    return [h('div', { class: 'box' }, h('b', { class: r.ok ? 'ok' : 'bad' }, r.ok ? 'Books balance' : 'Books do not balance'), h('p', {}, `${num(r.issued)} coins issued = ${num(r.held)} held by players + ${num(r.commission)} commission.`), !r.ok && h('pre', {}, JSON.stringify(r, null, 2))),
      filters(s, ['pending', 'paid', 'failed', 'mismatch', 'reversed'], 'Username or reference', show), table([
        ['Reference', (p) => p.reference], ['Player', (p) => p.username], ['Provider', (p) => p.provider], ['Amount', (p) => money(p.amount_minor, p.currency), 'n'], ['Coins', (p) => num(p.coins), 'n'], ['Status', (p) => h('span', { class: p.status === 'paid' ? 'ok' : p.status === 'mismatch' ? 'bad' : '' }, p.status)], ['Problem', (p) => p.failure ?? ''], ['Started', (p) => when(p.created_at)],
        ['', (p) => p.status === 'pending' && can('wallet.write') && h('button', { onclick: run(async () => { const x = await call('POST', `/payments/${p.id}/recheck`, {}); toast(`Provider says: ${x.status}`); await show(); }) }, 'Check with provider')],
      ], rows)];
  }],
  Packages: ['wallet.read', async () => {
    const rows = await call('GET', '/packages');
    return [h('p', { class: 'muted' }, 'A package without a price is not shown in the app.'), can('wallet.write') && h('p', {}, h('button', { class: 'main', onclick: () => editPackage({ id: 'new', name: '', coins: 100, price_minor: null, currency: null, active: true, sort: rows.length + 1 }) }, 'Add package')), table([
      ['Name', (p) => p.name], ['Boardcoins', (p) => num(p.coins), 'n'], ['Price', (p) => money(p.price_minor, p.currency), 'n'], ['On sale', (p) => (p.active ? 'Yes' : 'No')], ['', (p) => can('wallet.write') && h('button', { onclick: () => editPackage(p) }, 'Edit')],
    ], rows)];
  }],
  Revenue: ['revenue', async () => {
    const r = await call('GET', '/revenue');
    const t = (rows) => table([['Period starting', (x) => day(x.period)], ['Commission', (x) => num(x.commission), 'n'], ['Staked', (x) => num(x.staked), 'n'], ['Games', (x) => num(x.games), 'n']], [...rows].reverse());
    const f = (l, n) => h('div', {}, h('strong', {}, num(n)), h('span', {}, l));
    return [h('div', { class: 'facts' }, f('Commission, all time (coins)', r.totals.commission), f('Total staked (coins)', r.totals.staked), f('Staked games settled', r.totals.games)),
      h('h2', {}, 'Boardcoin sales'), table([['Currency', (x) => x.currency], ['Received', (x) => money(x.amount_minor, x.currency), 'n'], ['Coins sold', (x) => num(x.coins), 'n'], ['Payments', (x) => num(x.payments), 'n']], r.purchases),
      h('h2', {}, 'By game'), table([['Game', (x) => x.name], ['Commission', (x) => num(x.commission), 'n'], ['Staked', (x) => num(x.staked), 'n'], ['Games', (x) => num(x.games), 'n']], r.byGame),
      h('h2', {}, 'Daily, last 30 days'), t(r.daily), h('h2', {}, 'Weekly'), t(r.weekly), h('h2', {}, 'Monthly'), t(r.monthly)];
  }],
  Games: [null, async () => {
    const rows = await call('GET', '/games');
    return [table([['Game', (g) => g.name], ['Available', (g) => h('span', { class: g.enabled ? 'ok' : 'bad' }, g.enabled ? 'Yes' : 'No')], ['Players', (g) => `${g.min_players} to ${g.max_players}`], ['Clock', (g) => (g.match_seconds ? `${g.match_seconds / 60} min each` : `${g.turn_seconds}s a turn`)], ['Stakes', (g) => `${num(g.min_stake)} to ${num(g.max_stake)}`], ['Rules', (g) => JSON.stringify(g.options), 'wrap'], ['', (g) => can('games') && h('button', { onclick: () => editGame(g) }, 'Edit')]], rows)];
  }],
  Settings: [null, async () => {
    const { settings: s, providers } = await call('GET', '/settings');
    const F = [
      ['commission_bps', 'Commission (%)', 'Applies to challenges created from now on.', 'percent'], ['staking_enabled', 'Staked challenges are on', 'Get legal advice for each country before turning this on.', 'bool'], ['staking_countries', 'Countries where staking is allowed', 'Two-letter codes separated by commas, for example NG, GH', 'list'],
      ['staking_min_age', 'Minimum age to stake', '', 'int'], ['staking_requires_kyc', 'Identity check needed to stake', '', 'bool'], ['min_stake', 'Smallest stake', '', 'int'], ['max_stake', 'Largest stake', '', 'int'], ['blocked_countries', 'Countries where Boardman is unavailable', 'Two-letter codes', 'list'],
      ['purchases_enabled', 'Boardcoin sales are on', '', 'bool'], ['payment_providers', 'Payment providers', `Configured on this server: ${Object.entries(providers).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'}`, 'names'], ['welcome_bonus', 'Welcome bonus (coins)', 'Given once, after the email is confirmed.', 'int'],
      ['room_expiry_minutes', 'Open rooms expire after (minutes)', '', 'int'], ['disconnect_grace_seconds', 'Time to reconnect (seconds)', 'After this a player forfeits.', 'int'], ['max_missed_turns', 'Missed turns before forfeit', '', 'int'], ['daily_reward', 'Daily play reward (coins)', 'For finishing a game each day. Climbs to double on day 7 of a streak. 0 turns it off.', 'int'], ['era_size', 'Coins per era', 'The daily reward halves each time players have earned this many coins by playing.', 'int'], ['teaser_enabled', 'Show the Boardcoin teaser', 'Digital-asset advertising may need a regulator\'s approval first. Take advice before launch.', 'bool'], ['teaser_title', 'Teaser title', '', 'text'], ['teaser_text', 'Teaser text', 'Never state a price, a date or a promise to convert.', 'text'],
      ['announcement', 'Announcement on the home screen', '', 'text'],
    ];
    const inputs = {};
    const show1 = (k, t) => (t === 'percent' ? s[k] / 100 : t === 'list' || t === 'names' ? s[k].join(', ') : s[k]);
    const form = h('form', { class: 'grid', onsubmit: run(async () => {
      const patch = {};
      for (const [k, , , t] of F) {
        const i = inputs[k];
        const v = t === 'bool' ? i.checked : t === 'percent' ? Math.round(Number(i.value) * 100) : t === 'int' ? Number(i.value) : t === 'text' ? i.value.trim() : i.value.split(',').map((x) => (t === 'list' ? x.trim().toUpperCase() : x.trim().toLowerCase())).filter(Boolean);
        if (JSON.stringify(v) !== JSON.stringify(s[k])) patch[k] = v;
      }
      if (!Object.keys(patch).length) return toast('Nothing changed');
      await call('PATCH', '/settings', patch); toast('Settings saved'); await show();
    }) }, F.map(([k, l, hint, t]) => { const i = (inputs[k] = h('input', t === 'bool' ? { type: 'checkbox', checked: s[k] } : { type: t === 'int' || t === 'percent' ? 'number' : 'text', step: t === 'percent' ? '0.01' : null, value: show1(k, t) })); i.disabled = !can('settings'); return t === 'bool' ? h('label', { class: 'check' }, i, h('span', {}, l, hint && h('br'), hint && h('small', {}, hint))) : h('label', {}, l, i, hint && h('small', {}, hint)); }), can('settings') && h('button', { class: 'main' }, 'Save settings'));
    const title = h('input', { required: true, minLength: 3, maxLength: 80 }), body = h('textarea', { maxLength: 300 });
    const only = h('input', { type: 'checkbox' });
    return [form, can('settings') && h('h2', {}, 'Send a notification'), can('settings') && h('form', { class: 'grid', onsubmit: run(async () => { if (!confirm(only.checked ? 'Send this to players waiting for Boardcoin news?' : 'Send this to every player?')) return; await call('POST', '/broadcast', { title: title.value, body: body.value, listOnly: only.checked }); title.value = body.value = ''; toast('Sent'); }) }, h('label', {}, 'Title', title), h('label', {}, 'Message', body), h('label', { class: 'check' }, only, 'Only players who tapped "Tell me first" about Boardcoin'), h('button', {}, 'Send'))];
  }],
  'Audit log': ['admins', async () => {
    const s = st('a');
    const [rows, admins] = await Promise.all([call('GET', `/audit${query(s)}`), call('GET', '/admins')]);
    return [h('h2', {}, 'Administrators'), table([['Name', (a) => a.username], ['Email', (a) => a.email], ['Role', (a) => a.role], ['Since', (a) => day(a.created_at)]], admins), h('h2', {}, 'Activity'), filters(s, [], 'Action or target ID', show), table([['When', (l) => when(l.created_at)], ['Who', (l) => l.username ?? 'System'], ['Action', (l) => l.action], ['Target', (l) => l.target ?? ''], ['Details', (l) => JSON.stringify(l.details), 'wrap'], ['Address', (l) => l.ip ?? '']], rows)];
  }],
};

const select = (options, value) => h('select', {}, options.map((o) => h('option', { value: o, selected: o === value }, o)));
function editUser(u) {
  const status = select(['active', 'restricted', 'suspended'], u.status), kyc = select(['none', 'pending', 'verified', 'rejected'], u.kyc_status);
  ask(`Manage ${u.username}`, 'Reason', (reason) => call('PATCH', `/users/${u.id}`, { status: status.value, kyc_status: kyc.value, reason }), [h('label', {}, 'Account', status, h('small', {}, 'Restricted players can play free games but not stake or buy. Suspended players are signed out.')), h('label', {}, 'Identity', kyc)]);
}
function adjust(u) {
  const amount = h('input', { type: 'number', required: true, step: 1 }), key = crypto.randomUUID();
  ask(`Adjust ${u.username}'s wallet`, 'Reason, shown to the player', (reason) => call('POST', `/users/${u.id}/adjust`, { amount: Number(amount.value), reason, key }), [h('label', {}, 'Boardcoins to add, or a negative number to remove', amount)]);
}
function role(u) {
  const r = select(['none', 'support', 'moderator', 'finance', 'owner'], 'none');
  const d = dialog(`Admin role for ${u.username}`, h('form', { class: 'grid', onsubmit: run(async () => { await call('PUT', `/admins/${u.id}`, { role: r.value }); d.close(); }, 'Role saved') }, h('label', {}, 'Role', r), h('button', { class: 'main' }, 'Save')));
}
function editPackage(p) {
  const f = { name: h('input', { value: p.name, required: true }), coins: h('input', { type: 'number', min: 1, value: p.coins }), price: h('input', { type: 'number', min: 0, step: '0.01', value: p.price_minor === null ? '' : p.price_minor / 100 }), currency: select(['', 'NGN', 'GHS', 'KES', 'ZAR', 'USD', 'EUR', 'GBP'], p.currency ?? ''), active: h('input', { type: 'checkbox', checked: p.active }), sort: h('input', { type: 'number', value: p.sort }) };
  const d = dialog(p.id === 'new' ? 'Add package' : `Edit ${p.name}`, h('form', { class: 'grid', onsubmit: run(async () => {
    await call('PUT', `/packages/${p.id}`, { name: f.name.value, coins: Number(f.coins.value), price_minor: f.price.value ? Math.round(Number(f.price.value) * 100) : null, currency: f.currency.value || null, active: f.active.checked, sort: Number(f.sort.value) }); d.close(); await show();
  }, 'Package saved') }, h('label', {}, 'Name', f.name), h('label', {}, 'Boardcoins', f.coins), h('label', {}, 'Price', f.price, h('small', {}, 'Leave empty to keep it off sale')), h('label', {}, 'Currency', f.currency), h('label', {}, 'Order', f.sort), h('label', { class: 'check' }, f.active, 'On sale'), h('button', { class: 'main' }, 'Save')));
}
function editGame(g) {
  const n = (v, min = 1) => h('input', { type: 'number', value: v ?? '', min });
  const f = { name: h('input', { value: g.name, required: true, minLength: 2, maxLength: 30 }), enabled: h('input', { type: 'checkbox', checked: g.enabled }), min_players: n(g.min_players, 2), max_players: n(g.max_players, 2), turn_seconds: n(g.turn_seconds, 5), match_seconds: n(g.match_seconds, 60), min_stake: n(g.min_stake), max_stake: n(g.max_stake), options: h('textarea', { value: JSON.stringify(g.options, null, 2) }) };
  const hint = { whot: 'handSize: 3 to 8', ludo: 'tokensToWin: 1 to 4', monopoly: 'maxRounds: 5 to 200', ayo: 'variant: "capture" or "relay"' }[g.id] ?? 'This game has no options';
  const d = dialog(`Edit ${g.name}`, h('form', { class: 'grid', onsubmit: run(async () => {
    let options; try { options = JSON.parse(f.options.value); } catch { throw new Error('Rules must be valid JSON'); }
    await call('PUT', `/games/${g.id}`, { name: f.name.value, enabled: f.enabled.checked, options, ...Object.fromEntries(['min_players', 'max_players', 'turn_seconds', 'min_stake', 'max_stake'].map((k) => [k, Number(f[k].value)])), match_seconds: f.match_seconds.value ? Number(f.match_seconds.value) : null }); d.close(); await show();
  }, 'Game saved') }, h('label', {}, 'Name shown to players', f.name), h('label', { class: 'check' }, f.enabled, 'Available to players'), h('label', {}, 'Fewest players', f.min_players), h('label', {}, 'Most players', f.max_players), h('label', {}, 'Seconds per turn', f.turn_seconds), g.id === 'chess' && h('label', {}, 'Seconds per player for the whole game', f.match_seconds), h('label', {}, 'Smallest stake', f.min_stake), h('label', {}, 'Largest stake', f.max_stake), h('label', {}, 'Rules', f.options, h('small', {}, `${hint}. Applies to games that start from now on.`)), h('button', { class: 'main' }, 'Save')));
}
async function inspect(id) {
  const r = await call('GET', `/rooms/${id}`);
  const name = (seat) => r.players.find((p) => p.seat === seat)?.username ?? '';
  const winners = (r.result?.winners ?? []).map((w) => r.players.find((p) => p.user_id === w)?.username).join(', ');
  dialog(`Room ${r.room.code}`, h('p', {}, `${r.room.game}, ${r.room.status}. ${r.result ? `${r.result.draw ? 'Draw' : `Won by ${winners}`}: ${r.result.reason}` : r.room.close_reason ?? ''}`),
    h('h3', {}, 'Coins'), table([['Player', (t) => t.username], ['Type', (t) => t.kind.replace(/_/g, ' ')], ['Available', (t) => num(t.available_delta), 'n'], ['Locked', (t) => num(t.locked_delta), 'n'], ['When', (t) => when(t.created_at)]], r.ledger),
    h('h3', {}, 'Moves'), table([['#', (m) => m.version, 'n'], ['Player', (m) => (m.seat === null ? '' : name(m.seat))], ['Kind', (m) => m.kind], ['Move', (m) => (m.move ? JSON.stringify(m.move) : ''), 'wrap'], ['When', (m) => when(m.created_at)]], r.moves),
    r.session && h('details', {}, h('summary', {}, 'Full game state'), h('pre', {}, JSON.stringify(r.session.state, null, 1))));
}

let current = 'Overview';
async function show(page = current) {
  current = page;
  const names = Object.keys(pages).filter((p) => !pages[p][0] || can(pages[p][0]));
  const main = h('main', {}, h('h1', {}, page), h('p', { class: 'muted' }, 'Loading'));
  $('#app').replaceChildren(h('div', { class: 'shell' }, h('nav', { 'aria-label': 'Sections' }, h('b', {}, 'Boardman'), names.map((n) => h('button', { 'aria-current': n === page ? 'page' : null, onclick: () => show(n) }, n)), h('div', { class: 'who' }, me.role, h('br'), h('button', { onclick: run(async () => { await call('POST', '/auth/logout', {}); token = me = null; sessionStorage.removeItem('boardman.admin'); login(); }) }, 'Sign out'))), main));
  try { const body = await pages[page][1](); if (current === page) main.replaceChildren(h('h1', {}, page), ...body.filter(Boolean)); } catch (e) { main.replaceChildren(h('h1', {}, page), h('p', { class: 'bad' }, e.message)); }
}
function login() {
  const email = h('input', { type: 'email', required: true, autocomplete: 'username' }), pw = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  $('#app').replaceChildren(h('form', { class: 'grid login', onsubmit: run(async () => { token = (await call('POST', '/auth/login', { email: email.value, password: pw.value })).token; await start(); }) }, h('h1', {}, 'Boardman admin'), h('label', {}, 'Email', email), h('label', {}, 'Password', pw), h('button', { class: 'main' }, 'Sign in')));
}
async function start() { try { me = await call('GET', '/me'); sessionStorage.setItem('boardman.admin', token); } catch (e) { token = null; sessionStorage.removeItem('boardman.admin'); throw e; } await show('Overview'); }
if (token) start().catch(login); else login();
