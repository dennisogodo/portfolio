import { html, api, avatar, money, fmtDate, ago, plural, modal, formData, busy, toast, confirmDialog } from '../lib.js';
import { state, catById, onEvent } from '../store.js';
import { statusChip } from '../components.js';

export async function render(main, [orderId], query) {
  if (orderId) {
    const id = Number(orderId);
    await renderOrder(main, id);
    return onEvent((type, data) => type === 'order' && data.id === id && renderOrder(main, id));
  }
  await renderList(main, query);
  return onEvent((type) => type === 'order' && renderList(main, query));
}

async function renderList(main, query) {
  const isPrinter = state.user.role === 'printer';
  const as = query.as || (isPrinter ? 'printer' : 'buyer');
  const filter = query.status || 'active';
  const { orders } = await api(`/api/orders?as=${as}`);
  const groups = {
    active: orders.filter((o) => ['pending', 'in_progress', 'shipped'].includes(o.status)),
    completed: orders.filter((o) => o.status === 'completed'),
    cancelled: orders.filter((o) => o.status === 'cancelled'),
  };
  const list = groups[filter] || groups.active;
  const link = (patch) => '#/orders?' + new URLSearchParams({ as, status: filter, ...patch });

  main.innerHTML = html`<div class="container">
    <div class="row wrap" style="margin:24px 0 16px">
      <h1 style="margin:0">Orders</h1><span class="spacer"></span>
      ${isPrinter
        ? html`<div class="segmented"><a href="${link({ as: 'printer' })}" class="${as === 'printer' ? 'active' : ''}">Selling</a><a href="${link({ as: 'buyer' })}" class="${as === 'buyer' ? 'active' : ''}">Buying</a></div>`
        : ''}
    </div>
    <div class="segmented" style="margin-bottom:16px">
      ${Object.entries(groups).map(
        ([k, v]) => html`<a href="${link({ status: k })}" class="${filter === k ? 'active' : ''}">${k[0].toUpperCase() + k.slice(1)} (${v.length})</a>`
      )}
    </div>
    ${list.length
      ? html`<div class="card">${list.map((o) => orderRow(o, as))}</div>`
      : html`<div class="card empty"><div class="big">📦</div><p>No ${filter} orders.</p>
          ${as === 'buyer' ? html`<a class="btn" href="#/search">Find a printer</a>` : html`<a class="btn" href="#/gig-editor/new">Create a gig</a>`}</div>`}
  </div>`.s;
}

function orderRow(o, as) {
  const cat = catById(o.category);
  const who = as === 'printer' ? o.buyer_name : o.business_name || o.printer_name;
  return html`<a class="order-row" href="#/order/${o.id}">
    <div class="order-thumb" style="background:${cat.color}22">${cat.icon}</div>
    <div style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${o.title}</b>
      <div class="small muted">#${o.id} · ${as === 'printer' ? 'from' : 'by'} ${who} · ${ago(o.created_at)}</div></div>
    <div class="row" style="justify-content:flex-end">${statusChip(o.status)}<b>${money(o.price_cents)}</b></div>
  </a>`;
}

const STEPS = [['pending', 'Placed'], ['in_progress', 'In production'], ['shipped', 'Shipped'], ['completed', 'Completed']];

async function renderOrder(main, id) {
  const { order: o } = await api(`/api/orders/${id}`);
  const iAmPrinter = o.printer_id === state.user.id;
  const cat = catById(o.category);
  const idx = STEPS.findIndex(([s]) => s === o.status);
  const printerName = o.business_name || o.printer_name;

  const actions = [];
  if (iAmPrinter && o.status === 'pending') actions.push(html`<button class="btn ok" data-act="accept">✓ Accept & start production</button>`, html`<button class="btn secondary" data-act="decline">Decline</button>`);
  if (iAmPrinter && o.status === 'in_progress') actions.push(html`<button class="btn" data-act="ship">🚚 Mark as shipped / ready</button>`);
  if (!iAmPrinter && o.status === 'pending') actions.push(html`<button class="btn secondary" data-act="cancel">Cancel order</button>`);
  if (!iAmPrinter && o.status === 'shipped') actions.push(html`<button class="btn ok" data-act="complete">✓ I received my order</button>`);
  if (!iAmPrinter && o.status === 'completed' && !o.review_rating) actions.push(html`<button class="btn" data-act="review">★ Leave a review</button>`);

  main.innerHTML = html`<div class="container" style="max-width:860px">
    <div class="breadcrumbs"><a href="#/orders">Orders</a> / #${o.id}</div>
    <div class="row wrap" style="margin:8px 0 4px"><h1 style="margin:0">Order #${o.id}</h1>${statusChip(o.status)}</div>
    <p class="muted">Placed ${fmtDate(o.created_at)}${o.due_at && o.status !== 'completed' && o.status !== 'cancelled' ? html` · Due ${fmtDate(o.due_at)}` : ''}</p>

    ${o.status !== 'cancelled'
      ? html`<div class="timeline">${STEPS.map(([, l], i) => html`<div class="s ${i <= idx ? 'done' : ''}">${l}</div>`)}</div>`
      : ''}

    <div class="card pad">
      <div class="row" style="align-items:flex-start">
        <div class="order-thumb" style="background:${cat.color}22">${cat.icon}</div>
        <div style="flex:1"><b>${o.title}</b>
          <div class="small muted">${plural(o.delivery_days, 'day')} delivery${o.gig_id ? html` · <a class="link" href="#/gig/${o.gig_id}">View gig</a>` : ''}${o.offer_id ? ' · Custom offer' : ''}</div></div>
        <b style="font-size:1.3rem">${money(o.price_cents)}</b>
      </div>
      <div class="kv" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        <div>Buyer<b class="row" style="gap:6px">${avatar(o.buyer_name, o.buyer_color)} ${o.buyer_name} <span class="muted small">${o.buyer_country}</span></b></div>
        <div>Printer<b class="row" style="gap:6px">${avatar(printerName, o.printer_color)} <a href="#/printer/${o.printer_id}">${printerName}</a></b></div>
      </div>
      ${o.requirements ? html`<h3>Requirements</h3><p class="prose">${o.requirements}</p>` : ''}
      ${o.shipping_address ? html`<h3>Delivery address</h3><p class="prose">${o.shipping_address}</p>` : ''}
      ${o.tracking ? html`<h3>Tracking</h3><p class="prose">${o.tracking}</p>` : ''}
      ${o.review_rating
        ? html`<h3>Review</h3><p><span class="stars">${'★'.repeat(o.review_rating)}<span class="n">${'★'.repeat(5 - o.review_rating)}</span></span> ${o.review_comment}</p>`
        : ''}
      <div class="row wrap" style="margin-top:16px">
        ${actions}
        <span class="spacer"></span>
        ${o.conversation_id ? html`<a class="btn secondary" href="#/inbox/${o.conversation_id}">💬 Open chat & files</a>` : ''}
      </div>
    </div>
    ${o.status === 'pending' && !iAmPrinter ? html`<p class="small muted" style="margin-top:12px">⏳ Waiting for ${printerName} to confirm. Send your artwork in the chat so they can check it.</p>` : ''}
  </div>`.s;

  main.querySelectorAll('[data-act]').forEach((b) =>
    b.addEventListener('click', async () => {
      const act = b.dataset.act;
      if (act === 'review') return reviewModal(o, () => renderOrder(main, id));
      if (act === 'ship') return shipModal(o, () => renderOrder(main, id));
      if (['decline', 'cancel'].includes(act) && !(await confirmDialog(`${act === 'cancel' ? 'Cancel' : 'Decline'} order #${o.id}?`, { ok: 'Yes', danger: true }))) return;
      await busy(b, async () => {
        await api(`/api/orders/${o.id}/${act}`, { method: 'POST', body: {} });
        toast('Order updated.', 'ok');
        renderOrder(main, id);
      });
    })
  );
}

function shipModal(o, done) {
  modal({
    title: 'Mark as shipped / ready for pickup',
    content: html`<form><div class="m-body">
      <div class="field"><label for="s-track">Tracking number / courier or pickup info</label><input id="s-track" name="tracking" placeholder="e.g. DHL 1234567890 — or “Ready for pickup at our shop”"></div>
      <div class="field"><label for="s-note">Note to buyer (optional)</label><textarea id="s-note" name="note" rows="2"></textarea></div></div>
      <div class="m-foot"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="s-go">Confirm</button></div></form>`,
    onMount: (m, close) =>
      m.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        busy(m.querySelector('#s-go'), async () => {
          await api(`/api/orders/${o.id}/ship`, { method: 'POST', body: formData(e.target) });
          close();
          toast('Buyer notified.', 'ok');
          done();
        });
      }),
  });
}

function reviewModal(o, done) {
  let rating = 5;
  modal({
    title: 'How did it go?',
    content: html`<form><div class="m-body">
      <div class="field"><label>Rating</label><div class="star-input" id="stars">${[1, 2, 3, 4, 5].map((n) => html`<button type="button" data-n="${n}" class="on" aria-label="${n} stars">★</button>`)}</div></div>
      <div class="field"><label for="r-c">Your review</label><textarea id="r-c" name="comment" rows="4" placeholder="Print quality, communication, delivery…"></textarea></div></div>
      <div class="m-foot"><button type="button" class="btn secondary" data-close>Later</button><button class="btn" id="r-go">Submit review</button></div></form>`,
    onMount: (m, close) => {
      const btns = [...m.querySelectorAll('[data-n]')];
      btns.forEach((b) =>
        b.addEventListener('click', () => {
          rating = +b.dataset.n;
          btns.forEach((x) => x.classList.toggle('on', +x.dataset.n <= rating));
        })
      );
      m.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        busy(m.querySelector('#r-go'), async () => {
          await api(`/api/orders/${o.id}/review`, { method: 'POST', body: { rating, comment: e.target.comment.value } });
          close();
          toast('Thanks for your review!', 'ok');
          done();
        });
      });
    },
  });
}
