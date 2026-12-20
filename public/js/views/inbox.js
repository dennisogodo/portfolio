import { html, api, avatar, ago, fmtTime, fmtDate, money, plural, modal, formData, busy, toast, upload, isOnline } from '../lib.js';
import { state, onEvent } from '../store.js';
import { linkify, statusChip } from '../components.js';

const isSystem = (m) => m.body.startsWith('📦 Order #');

export async function render(main, [convId]) {
  const id = convId ? Number(convId) : null;
  main.innerHTML = html`<div class="container"><div class="card inbox ${id ? 'has-thread' : ''}">
    <div class="conv-list"><div class="head">Messages</div><div id="convs"><div class="empty">Loading…</div></div></div>
    <div class="thread" id="thread">${id ? html`<div class="empty">Loading…</div>` : html`<div class="empty" style="margin:auto"><div class="big">💬</div>
      <p>Select a conversation.<br>Find a printer on <a class="link" href="#/search">Explore</a> and press “Contact printer”.</p></div>`}</div>
  </div></div>`.s;

  let conversations = [];
  const listEl = main.querySelector('#convs');
  const renderList = () => {
    listEl.innerHTML = (conversations.length
      ? html`${conversations.map((c) => {
          const name = c.other_business || c.other_name;
          const preview = c.last_offer ? '💼 Custom offer' : c.last_body || (c.last_attachment ? `📎 ${c.last_attachment}` : '');
          return html`<a class="conv ${c.id === id ? 'active' : ''} ${c.unread ? 'unread' : ''}" href="#/inbox/${c.id}">
            ${avatar(name, c.other_color, 'md', c.other_last_seen)}
            <div class="meta"><div class="name"><span>${name}</span><span class="small muted nowrap">${ago(c.updated_at)}</span></div>
              ${c.gig_title ? html`<div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.gig_title}</div>` : ''}
              <div class="row" style="gap:6px"><span class="preview" style="flex:1">${preview}</span>${c.unread ? html`<span class="badge">${c.unread}</span>` : ''}</div></div>
          </a>`;
        })}`
      : html`<div class="empty small">No conversations yet.</div>`).s;
  };
  const loadList = async () => {
    ({ conversations } = await api('/api/conversations'));
    renderList();
  };
  await loadList();

  let thread = null;
  if (id) thread = await openThread(main.querySelector('#thread'), id, () => loadList());

  const off = onEvent((type, data) => {
    if (type === 'message' || type === 'offer') {
      if (data.conversation_id === id) thread?.receive(data.message);
      if (type === 'message') loadList();
    }
    if (type === 'order' && thread) thread.refreshOrders();
  });
  return () => off();
}

async function openThread(el, id, onRead) {
  const data = await api(`/api/conversations/${id}`);
  onRead();
  const { conversation: conv, other } = data;
  let orders = data.orders;
  const messages = new Map(data.messages.map((m) => [m.id, m]));
  const me = state.user.id;
  const iAmPrinter = conv.printer_id === me;
  const otherName = other.business_name || other.name;
  let pending = null; // pending attachment

  el.innerHTML = html`
    <div class="thread-head">
      <a class="icon-btn back" href="#/inbox" aria-label="Back">←</a>
      ${avatar(otherName, other.avatar_color, 'md', other.last_seen)}
      <div style="flex:1;min-width:0">
        <b>${other.role === 'printer' ? html`<a href="#/printer/${other.id}">${otherName}</a>` : otherName}</b>
        <div class="small muted">${isOnline(other.last_seen) ? '🟢 Online' : `Last seen ${ago(other.last_seen)}`} · 📍 ${other.country || '—'}
        ${conv.gig ? html` · <a class="link" href="#/gig/${conv.gig.id}">${conv.gig.title}</a>` : ''}</div>
      </div>
      ${iAmPrinter ? html`<button class="btn sm" id="offer-btn">💼 Custom offer</button>` : ''}
    </div>
    <div id="order-strip"></div>
    <div class="messages" id="msgs" aria-live="polite"></div>
    <form class="composer" id="composer">
      <label class="icon-btn" title="Attach file" style="display:grid;place-items:center;margin:0;cursor:pointer">📎
        <input type="file" id="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.svg,.ai,.eps,.psd,.tif,.tiff,.zip,.stl,.obj,.3mf,.docx,.txt"></label>
      <div style="flex:1;min-width:0">
        <div id="file-pill" class="file-pill hidden"></div>
        <textarea name="body" rows="1" placeholder="Write a message…  (Enter to send, Shift+Enter for new line)" aria-label="Message"></textarea>
      </div>
      <button class="btn" id="send" style="height:44px">Send</button>
    </form>`.s;

  const msgsEl = el.querySelector('#msgs');
  const form = el.querySelector('#composer');
  const ta = form.body;

  const renderOrders = () => {
    const active = orders.filter((o) => !['completed', 'cancelled'].includes(o.status));
    el.querySelector('#order-strip').innerHTML = active.length
      ? html`<div style="padding:8px 16px;border-bottom:1px solid var(--line);display:flex;gap:8px;overflow-x:auto">${active.map(
          (o) => html`<a class="chip grey nowrap" href="#/order/${o.id}">#${o.id} ${statusChip(o.status)} ${money(o.price_cents)}</a>`
        )}</div>`.s
      : '';
  };

  const offerCard = (m) => {
    const st = m.offer_status;
    const forMe = !iAmPrinter;
    return html`<div class="offer-card">
      <div class="top"><span>💼 Custom offer</span><span>${money(m.offer_price_cents)}</span></div>
      <div class="inner">
        <b>${m.offer_title}</b>
        ${m.offer_description ? html`<p class="small" style="white-space:pre-wrap;margin:6px 0">${m.offer_description}</p>` : ''}
        <div class="small muted">⏱ ${plural(m.offer_delivery_days, 'day')} delivery</div>
        <div style="margin-top:12px">
          ${st === 'pending'
            ? forMe
              ? html`<div class="row"><button class="btn ok sm" data-accept="${m.offer_id}">Accept & order</button><button class="btn secondary sm" data-decline="${m.offer_id}">Decline</button></div>`
              : html`<div class="row"><span class="chip warn">Waiting for buyer</span><span class="spacer"></span><button class="btn ghost sm" data-withdraw="${m.offer_id}">Withdraw</button></div>`
            : st === 'accepted'
              ? html`<span class="chip ok">✓ Accepted</span> ${m.offer_order_id ? html`<a class="link small" href="#/order/${m.offer_order_id}">View order #${m.offer_order_id}</a>` : ''}`
              : html`<span class="chip danger">${st[0].toUpperCase() + st.slice(1)}</span>`}
        </div>
      </div>
    </div>`;
  };

  const attachmentView = (m) => {
    const url = `/api/attachments/${encodeURIComponent(m.attachment_file)}`;
    if (/^image\/(png|jpeg|webp|gif)$/.test(m.attachment_type)) {
      return html`<a class="attachment img" href="${url}" target="_blank" rel="noopener"><img src="${url}" alt="${m.attachment_name}" loading="lazy"></a>`;
    }
    return html`<a class="attachment" href="${url}?download=1"><span style="font-size:1.5rem">📄</span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis">${m.attachment_name}</span><span class="small link">Download</span></a>`;
  };

  let lastDay = '';
  const msgView = (m) => {
    const day = fmtDate(m.created_at);
    const sep = day !== lastDay ? html`<div class="small muted" style="text-align:center;margin:8px 0">${day}</div>` : '';
    lastDay = day;
    if (isSystem(m)) return html`${sep}<div class="msg system" data-id="${m.id}"><div class="bubble">${m.body}</div></div>`;
    const mine = m.sender_id === me;
    return html`${sep}<div class="msg ${mine ? 'mine' : ''}" data-id="${m.id}">
      ${m.offer_id ? offerCard(m) : ''}
      ${m.body ? html`<div class="bubble">${linkify(m.body)}</div>` : ''}
      ${m.attachment_file ? attachmentView(m) : ''}
      <div class="time">${fmtTime(m.created_at)}${mine && m.read_at ? ' · Seen' : ''}</div>
    </div>`;
  };

  const renderAll = () => {
    lastDay = '';
    msgsEl.innerHTML = messages.size
      ? html`${[...messages.values()].map(msgView)}`.s
      : html`<div class="empty">Say hello 👋 and describe your print job.</div>`.s;
    msgsEl.scrollTop = msgsEl.scrollHeight;
  };
  renderOrders();
  renderAll();

  // --- Composer ---
  const autosize = () => {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight + 2, 160) + 'px';
  };
  ta.addEventListener('input', autosize);
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  const pill = el.querySelector('#file-pill');
  el.querySelector('#file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    pill.classList.remove('hidden');
    pill.innerHTML = html`<span class="chip grey">⏳ Uploading ${file.name}…</span>`.s;
    try {
      pending = await upload(file);
      pill.innerHTML = html`<span class="chip">📎 ${file.name} <button type="button" class="link" style="border:0;background:none" id="rm-file" aria-label="Remove">✕</button></span>`.s;
      pill.querySelector('#rm-file').onclick = () => {
        pending = null;
        pill.classList.add('hidden');
      };
    } catch (err) {
      pending = null;
      pill.classList.add('hidden');
      toast(err.message, 'error');
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = ta.value.trim();
    if (!body && !pending) return;
    busy(el.querySelector('#send'), async () => {
      const { message } = await api(`/api/conversations/${id}/messages`, { method: 'POST', body: { body, attachment: pending } });
      ta.value = '';
      autosize();
      pending = null;
      pill.classList.add('hidden');
      receive(message);
      ta.focus();
    });
  });

  // --- Offers ---
  el.querySelector('#offer-btn')?.addEventListener('click', () =>
    modal({
      title: `Custom offer for ${other.name}`,
      content: html`<form><div class="m-body">
        <div class="field"><label for="of-title">What will you print?</label><input id="of-title" name="title" required placeholder="e.g. 300 A5 flyers, 170gsm silk, double-sided"></div>
        <div class="field"><label for="of-desc">Details</label><textarea id="of-desc" name="description" rows="4" placeholder="Paper, finish, sizes, shipping method, what's included…"></textarea></div>
        <div class="form-grid">
          <div class="field"><label for="of-price">Total price (USD)</label><input id="of-price" name="price" type="number" step="0.01" min="1" required></div>
          <div class="field"><label for="of-days">Delivery (days)</label><input id="of-days" name="delivery_days" type="number" min="1" max="180" value="5" required></div>
        </div></div>
        <div class="m-foot"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="of-go">Send offer</button></div></form>`,
      onMount: (m, close) =>
        m.querySelector('form').addEventListener('submit', (e) => {
          e.preventDefault();
          busy(m.querySelector('#of-go'), async () => {
            const { message } = await api(`/api/conversations/${id}/offers`, { method: 'POST', body: formData(e.target) });
            receive(message);
            close();
            toast('Offer sent.', 'ok');
          });
        }),
    })
  );

  msgsEl.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-accept],[data-decline],[data-withdraw]');
    if (!b) return;
    if (b.dataset.accept) {
      return modal({
        title: 'Accept offer & start order',
        content: html`<form><div class="m-body">
          <div class="field"><label for="ac-ship">Delivery / pickup address</label><textarea id="ac-ship" name="shipping_address" rows="3" placeholder="Name, street, city, postcode, country — or “pickup”"></textarea></div>
          <div class="field"><label for="ac-req">Anything else the printer should know?</label><textarea id="ac-req" name="requirements" rows="2"></textarea></div>
          <p class="small muted">Accepting starts production right away. Payment is arranged with the printer (demo build).</p></div>
          <div class="m-foot"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn ok" id="ac-go">Accept offer</button></div></form>`,
        onMount: (m, close) =>
          m.querySelector('form').addEventListener('submit', (ev) => {
            ev.preventDefault();
            busy(m.querySelector('#ac-go'), async () => {
              const r = await api(`/api/offers/${b.dataset.accept}/accept`, { method: 'POST', body: formData(ev.target) });
              close();
              toast(`Offer accepted — order #${r.order_id} is in production.`, 'ok');
              refreshOrders();
            });
          }),
      });
    }
    const action = b.dataset.decline ? 'decline' : 'withdraw';
    busy(b, () => api(`/api/offers/${b.dataset.decline || b.dataset.withdraw}/${action}`, { method: 'POST', body: {} }));
  });

  function receive(m) {
    messages.set(m.id, m);
    renderAll();
    if (m.sender_id !== me && document.visibilityState === 'visible') {
      api(`/api/conversations/${id}?after=${m.id}`).then(onRead).catch(() => {});
    }
  }
  async function refreshOrders() {
    const d = await api(`/api/conversations/${id}?after=${Math.max(0, ...messages.keys())}`);
    orders = d.orders;
    d.messages.forEach((m) => messages.set(m.id, m));
    renderOrders();
    renderAll();
  }
  ta.focus();
  return { receive, refreshOrders };
}
