import { html, api, money, confirmDialog, busy, toast, avatar, fmtDate } from '../lib.js';
import { state, catById } from '../store.js';
import { statusChip } from '../components.js';

export async function render(main) {
  const [{ stats: s }, { gigs }, { orders }] = await Promise.all([
    api('/api/my/stats'),
    api('/api/my/gigs'),
    api('/api/orders?as=printer'),
  ]);
  const u = state.user;
  const todo = orders.filter((o) => ['pending', 'in_progress'].includes(o.status));
  const profileIncomplete = !u.country || !u.bio || !u.business_name;

  main.innerHTML = html`<div class="container">
    <div class="row wrap" style="margin:24px 0 16px">
      ${avatar(u.business_name || u.name, u.avatar_color, 'md')}
      <div><h1 style="margin:0">${u.business_name || u.name}</h1><div class="small muted">Printer dashboard</div></div>
      <span class="spacer"></span>
      <a class="btn secondary" href="#/printer/${u.id}">View public profile</a>
      <a class="btn" href="#/gig-editor/new">＋ New gig</a>
    </div>

    ${profileIncomplete
      ? html`<div class="card pad" style="border-color:var(--warn);margin-bottom:16px">⚠️ <b>Complete your profile</b> — buyers trust printers with a location, bio and equipment list.
          <a class="link" href="#/settings">Edit profile →</a></div>`
      : ''}

    <div class="stats">
      <div class="card stat"><div class="v">${money(s.earned_cents)}</div><div class="l">Earned (completed)</div></div>
      <div class="card stat"><div class="v">${money(s.pipeline_cents)}</div><div class="l">In production / shipping</div></div>
      <div class="card stat"><div class="v">${s.pending}</div><div class="l">New orders to confirm</div></div>
      <div class="card stat"><div class="v">${s.rating ?? '—'} <span class="small muted">(${s.review_count})</span></div><div class="l">Rating</div></div>
    </div>

    <section class="section">
      <div class="section-head"><h2>To do</h2><a class="link" href="#/orders?as=printer">All orders →</a></div>
      ${todo.length
        ? html`<div class="card table-wrap"><table class="table">
            <tr><th>Order</th><th>Buyer</th><th>Status</th><th>Due</th><th>Total</th></tr>
            ${todo.map(
              (o) => html`<tr style="cursor:pointer" data-href="#/order/${o.id}">
                <td><a href="#/order/${o.id}"><b>#${o.id}</b> ${o.title}</a></td><td>${o.buyer_name}<div class="small muted">${o.buyer_country}</div></td>
                <td>${statusChip(o.status)}</td><td class="nowrap">${fmtDate(o.due_at)}</td><td><b>${money(o.price_cents)}</b></td></tr>`
            )}</table></div>`
        : html`<div class="card empty">🎉 Nothing waiting. New orders and offers you send from chats will show here.</div>`}
    </section>

    <section class="section">
      <div class="section-head"><h2>Your gigs (${gigs.length})</h2></div>
      ${gigs.length
        ? html`<div class="card table-wrap"><table class="table">
            <tr><th>Gig</th><th>From</th><th>Rating</th><th>Orders</th><th>Status</th><th></th></tr>
            ${gigs.map((g) => {
              const c = catById(g.category);
              return html`<tr>
                <td><a href="#/gig/${g.id}"><b>${c.icon} ${g.title}</b></a><div class="small muted">${c.name}</div></td>
                <td>${money(g.from_cents)}</td><td>${g.rating ? `★ ${g.rating} (${g.review_count})` : '—'}</td><td>${g.orders_done}</td>
                <td>${g.active ? html`<span class="chip ok">Live</span>` : html`<span class="chip grey">Paused</span>`}</td>
                <td class="nowrap"><a class="btn secondary sm" href="#/gig-editor/${g.id}">Edit</a> <button class="btn ghost sm" data-del="${g.id}">Delete</button></td>
              </tr>`;
            })}
          </table></div>`
        : html`<div class="card empty"><div class="big">🖨️</div><p>You have no gigs yet. Create one to start receiving orders.</p><a class="btn" href="#/gig-editor/new">Create your first gig</a></div>`}
    </section>
  </div>`.s;

  main.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', () => (location.hash = tr.dataset.href)));
  main.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!(await confirmDialog('Delete this gig? Gigs with past orders are archived instead.', { ok: 'Delete', danger: true }))) return;
      busy(b, async () => {
        const r = await api(`/api/gigs/${b.dataset.del}`, { method: 'DELETE' });
        toast(r.archived ? 'Gig archived (it has orders).' : 'Gig deleted.', 'ok');
        render(main);
      });
    })
  );
}
