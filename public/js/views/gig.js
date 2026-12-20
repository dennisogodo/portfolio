import { html, api, money, avatar, stars, plural, ago, modal, formData, busy, toast, upload } from '../lib.js';
import { state, catById } from '../store.js';
import { cover, gigGrid, linkify } from '../components.js';

export async function render(main, [id]) {
  const { gig, printer, reviews, more } = await api(`/api/gigs/${id}`);
  const cat = catById(gig.category);
  const seller = printer.business_name || printer.name;
  const mine = state.user?.id === printer.id;
  let tier = gig.packages[Math.min(1, gig.packages.length - 1)]?.tier || 'basic';

  const pkgPanel = () => {
    const p = gig.packages.find((x) => x.tier === tier);
    return html`
      <div class="pkg-tabs" role="tablist">
        ${['basic', 'standard', 'premium'].map((t) => {
          const has = gig.packages.find((x) => x.tier === t);
          return html`<button role="tab" data-tier="${t}" class="${t === tier ? 'active' : ''}" ${has ? '' : 'disabled style="opacity:.35"'}>${t[0].toUpperCase() + t.slice(1)}</button>`;
        })}
      </div>
      <div class="pkg-body">
        <div class="row"><b style="font-size:1.05rem">${p.name}</b><span class="spacer"></span><span class="pkg-price">${money(p.price_cents)}</span></div>
        ${p.quantity ? html`<div class="chip" style="margin-top:8px">📦 ${p.quantity}</div>` : ''}
        <p class="muted" style="margin-top:10px">${p.description}</p>
        <div class="pkg-meta"><span>⏱ ${plural(p.delivery_days, 'day')} delivery</span><span>🔁 ${plural(p.revisions, 'proof revision')}</span></div>
        ${mine
          ? html`<a class="btn block" href="#/gig-editor/${gig.id}">✏️ Edit this gig</a>`
          : html`<button class="btn block lg" id="order">Continue (${money(p.price_cents)})</button>
                 <button class="btn secondary block" id="contact" style="margin-top:10px">💬 Contact printer</button>
                 <p class="small muted" style="margin:10px 0 0;text-align:center">Need a different size or quantity? Ask for a custom offer.</p>`}
      </div>`;
  };

  main.innerHTML = html`<div class="container">
    <div class="breadcrumbs"><a href="#/">Home</a> / <a href="#/search?category=${cat.id}">${cat.name}</a></div>
    <div class="gig-layout">
      <div>
        <h1>${gig.title}</h1>
        <div class="row wrap" style="margin-bottom:18px">
          <a class="row" href="#/printer/${printer.id}" style="gap:8px">${avatar(seller, printer.avatar_color, 'md', printer.last_seen)}<b>${seller}</b></a>
          ${stars(gig.rating, gig.review_count)}
          <span class="muted small">${plural(gig.orders_done, 'order')} completed</span>
          ${!gig.active ? html`<span class="chip danger">Paused</span>` : ''}
        </div>
        ${cover(gig)}

        <section class="section">
          <h2>About this service</h2>
          <div class="prose">${linkify(gig.description)}</div>
          ${gig.tags ? html`<div class="row wrap" style="margin-top:14px;gap:6px">${gig.tags.split(',').map((t) => t.trim()).filter(Boolean).map((t) => html`<a class="chip grey" href="#/search?q=${encodeURIComponent(t)}">${t}</a>`)}</div>` : ''}
        </section>

        <section class="section">
          <h2>Compare packages</h2>
          <div class="table-wrap"><table class="compare">
            <tr><th></th>${gig.packages.map((p) => html`<th>${p.tier.toUpperCase()}<br><span style="font-size:1.1rem">${money(p.price_cents)}</span></th>`)}</tr>
            <tr><td><b>Package</b></td>${gig.packages.map((p) => html`<td><b>${p.name}</b><div class="small muted">${p.description}</div></td>`)}</tr>
            <tr><td><b>Quantity</b></td>${gig.packages.map((p) => html`<td>${p.quantity || '—'}</td>`)}</tr>
            <tr><td><b>Delivery</b></td>${gig.packages.map((p) => html`<td>${plural(p.delivery_days, 'day')}</td>`)}</tr>
            <tr><td><b>Proof revisions</b></td>${gig.packages.map((p) => html`<td>${p.revisions}</td>`)}</tr>
          </table></div>
        </section>

        <section class="section card pad printer-card">
          <h2>About the printer</h2>
          <div class="head">
            ${avatar(seller, printer.avatar_color, 'lg', printer.last_seen)}
            <div><a href="#/printer/${printer.id}"><h3 style="margin:0">${seller}</h3></a>
              <div class="muted">${printer.tagline}</div>
              <div class="row wrap small" style="margin-top:4px">${stars(printer.rating, printer.review_count)}<span class="loc">📍 ${printer.city}, ${printer.country}</span></div></div>
          </div>
          <div class="kv">
            <div>Based in<b>${printer.country || '—'}</b></div>
            <div>Ships<b>${printer.ships_worldwide ? '🌍 Worldwide' : 'Locally / in‑country'}</b></div>
            <div>Member since<b>${new Date(printer.created_at + 'Z').getFullYear()}</b></div>
            <div>Last active<b>${ago(printer.last_seen) || '—'}</b></div>
          </div>
          ${printer.equipment ? html`<p class="small"><b>Equipment:</b> <span class="muted">${printer.equipment}</span></p>` : ''}
          <p class="prose">${printer.bio}</p>
          ${mine ? '' : html`<button class="btn secondary" id="contact2">💬 Contact ${seller}</button>`}
        </section>

        <section class="section">
          <h2>Reviews ${gig.review_count ? html`<span class="stars" style="font-size:1rem">★ ${gig.rating}</span>` : ''}</h2>
          ${reviews.length
            ? html`<div class="card pad">${reviews.map(reviewItem)}</div>`
            : html`<p class="muted">No reviews yet — be the first to order!</p>`}
        </section>

        ${more.length ? html`<section class="section"><h2>More from ${seller}</h2>${gigGrid(more)}</section>` : ''}
      </div>
      <aside class="sticky-side"><div class="card" id="pkg">${pkgPanel()}</div></aside>
    </div>
  </div>`.s;

  const wire = () => {
    main.querySelectorAll('[data-tier]').forEach((b) =>
      b.addEventListener('click', () => {
        tier = b.dataset.tier;
        main.querySelector('#pkg').innerHTML = pkgPanel().s;
        wire();
      })
    );
    main.querySelector('#order')?.addEventListener('click', () => orderModal(gig, gig.packages.find((p) => p.tier === tier), seller));
  };
  wire();
  const contact = () => contactModal(printer, gig);
  main.querySelector('#contact2')?.addEventListener('click', contact);
  main.querySelector('#pkg').addEventListener('click', (e) => e.target.id === 'contact' && contact());
}

export const reviewItem = (r) => html`<div class="review">
  <div class="row">${avatar(r.buyer_name, r.buyer_color)}<b>${r.buyer_name}</b><span class="muted small">${r.buyer_country}</span>
  <span class="spacer"></span><span class="stars">${'★'.repeat(r.rating)}<span class="n">${'★'.repeat(5 - r.rating)}</span></span></div>
  <p style="margin:8px 0 2px">${r.comment}</p>
  <div class="small muted">${r.gig_title ? html`${r.gig_title} · ` : ''}${ago(r.created_at)}</div>
</div>`;

function requireLogin() {
  if (state.user) return true;
  sessionStorage.setItem('pb_after_login', location.hash);
  toast('Sign in or create a free account to continue.');
  location.hash = '#/login';
  return false;
}

/** "Contact printer" — first message, optionally with an artwork file. */
export function contactModal(printer, gig = null) {
  if (!requireLogin()) return;
  const seller = printer.business_name || printer.name;
  modal({
    title: `Message ${seller}`,
    content: html`<form id="contact-form">
      <div class="m-body">
        <div class="row" style="margin-bottom:14px">${avatar(seller, printer.avatar_color, 'md', printer.last_seen)}
          <div><b>${seller}</b><div class="small muted">📍 ${printer.city}, ${printer.country} · last active ${ago(printer.last_seen)}</div></div></div>
        <div class="field"><label for="c-body">Describe your print job</label>
          <textarea id="c-body" name="body" rows="6" required>Hi ${printer.name.split(' ')[0]}, ${gig ? `I'm interested in “${gig.title}”.\n\n` : ''}What I need:
• Product / size:
• Quantity:
• Paper / material & finish:
• Deadline & delivery location:</textarea></div>
        <div class="field"><label for="c-file">Attach artwork (optional)</label>
          <input id="c-file" type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.svg,.ai,.eps,.psd,.tif,.tiff,.zip,.stl,.obj,.3mf,.docx,.txt">
          <div class="hint">PDF, AI, PSD, PNG, JPG, SVG, STL, ZIP… up to 15 MB.</div></div>
      </div>
      <div class="m-foot"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="c-send">Send message</button></div>
    </form>`,
    onMount: (el, close) =>
      el.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        busy(el.querySelector('#c-send'), async () => {
          const file = e.target.file.files[0];
          const attachment = file ? await upload(file) : null;
          const { conversation_id } = await api('/api/conversations', {
            method: 'POST',
            body: { printer_id: printer.id, gig_id: gig?.id, body: e.target.body.value, attachment },
          });
          close();
          toast('Message sent! The printer will reply in your inbox.', 'ok');
          location.hash = `#/inbox/${conversation_id}`;
        });
      }),
  });
}

function orderModal(gig, pkg, seller) {
  if (!requireLogin()) return;
  modal({
    title: 'Place your order',
    content: html`<form id="order-form">
      <div class="m-body">
        <div class="card pad" style="margin-bottom:16px;box-shadow:none">
          <div class="row"><b>${pkg.name}</b><span class="spacer"></span><b>${money(pkg.price_cents)}</b></div>
          <div class="small muted">${gig.title} · ${seller}</div>
          <div class="small muted">${pkg.quantity} · ${plural(pkg.delivery_days, 'day')} delivery</div>
        </div>
        <div class="field"><label for="o-qty">How many of this package?</label>
          <input id="o-qty" name="quantity" type="number" min="1" max="50" value="1"></div>
        <div class="field"><label for="o-req">Job requirements</label>
          <textarea id="o-req" name="requirements" rows="4" required placeholder="Sizes, paper/material, colours, finishing, artwork notes…"></textarea>
          <div class="hint">You can send artwork files in the chat right after ordering.</div></div>
        <div class="field"><label for="o-ship">Delivery / pickup address</label>
          <textarea id="o-ship" name="shipping_address" rows="2" placeholder="Name, street, city, postcode, country — or “pickup”"></textarea></div>
        <div class="row" style="justify-content:space-between;font-size:1.1rem"><b>Total</b><b id="o-total">${money(pkg.price_cents)}</b></div>
        <p class="small muted" style="margin-top:8px">The printer confirms the order before production starts. Payment is arranged with the printer (demo build — no card is charged).</p>
      </div>
      <div class="m-foot"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="o-go">Place order</button></div>
    </form>`,
    onMount: (el, close) => {
      const form = el.querySelector('form');
      form.quantity.addEventListener('input', () => {
        el.querySelector('#o-total').textContent = money(pkg.price_cents * Math.max(1, Math.min(50, +form.quantity.value || 1)));
      });
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        busy(el.querySelector('#o-go'), async () => {
          const { order } = await api('/api/orders', { method: 'POST', body: { package_id: pkg.id, ...formData(form) } });
          close();
          toast(`Order #${order.id} placed!`, 'ok');
          location.hash = `#/order/${order.id}`;
        });
      });
    },
  });
}
