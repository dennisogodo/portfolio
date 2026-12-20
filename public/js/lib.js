// Shared helpers: safe HTML templating, API client, toasts, modals, formatting.

// --- Safe HTML ---------------------------------------------------------------
class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
export const raw = (s) => new Raw(String(s));
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const val = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : v === null || v === undefined || v === false ? '' : esc(v));
/** Tagged template that escapes every interpolation unless wrapped with raw(). */
export const html = (strings, ...values) => raw(strings.reduce((out, s, i) => out + s + (i < values.length ? val(values[i]) : ''), ''));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// --- API ---------------------------------------------------------------------
export async function api(path, { method = 'GET', body, raw: rawBody, headers = {} } = {}) {
  const opts = { method, headers: { 'X-Requested-With': 'PrintBazaar', ...headers }, credentials: 'same-origin' };
  if (rawBody !== undefined) opts.body = rawBody;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new Error(navigator.onLine ? 'Network error — please try again.' : 'You are offline.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function upload(file, kind = 'att') {
  if (file.size > 15 * 1024 * 1024) throw new Error('Files must be under 15 MB.');
  return api(`/api/uploads?kind=${kind}`, {
    method: 'POST',
    raw: file,
    headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
  });
}

// --- Formatting --------------------------------------------------------------
export const money = (cents) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

const asDate = (s) => (s instanceof Date ? s : new Date(String(s).includes('T') ? s : String(s).replace(' ', 'T') + 'Z'));
export function ago(s) {
  if (!s) return '';
  const d = (Date.now() - asDate(s)) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
  if (d < 86400 * 30) return `${Math.floor(d / 86400)}d ago`;
  return asDate(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
export const fmtDate = (s) => (s ? asDate(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const fmtTime = (s) => asDate(s).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export const isOnline = (s) => s && Date.now() - asDate(s) < 5 * 60 * 1000;
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export const initials = (name = '?') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

export const avatar = (name, color, size = '', lastSeen) =>
  html`<span class="avatar ${size} ${isOnline(lastSeen) ? 'online' : ''}" style="background:${raw(safeColor(color))}" aria-hidden="true">${initials(name)}</span>`;
export const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#6d5dfc');

export const stars = (rating, count) =>
  rating
    ? html`<span class="stars">★ ${Number(rating).toFixed(1)} <span class="n">(${count})</span></span>`
    : html`<span class="chip grey">New</span>`;

// --- Toasts & modals ---------------------------------------------------------
export function toast(msg, type = '') {
  let box = $('.toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    box.setAttribute('role', 'status');
    document.body.append(box);
  }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  box.append(t);
  setTimeout(() => t.remove(), 3800);
}

/**
 * Open a modal. `content` is an html`` value. `onMount(el, close)` wires events.
 * Returns a promise resolved with whatever is passed to close().
 */
export function modal({ title, content, onMount }) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = html`<div class="modal" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="m-head"><h3>${title}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      ${content}
    </div>`.s;
    const close = (v) => {
      back.remove();
      document.removeEventListener('keydown', onKey);
      resolve(v);
    };
    const onKey = (e) => e.key === 'Escape' && close();
    back.addEventListener('click', (e) => {
      if (e.target === back || e.target.closest('[data-close]')) close();
    });
    document.addEventListener('keydown', onKey);
    document.body.append(back);
    onMount?.(back.querySelector('.modal'), close);
    back.querySelector('input, textarea, select, button:not([data-close])')?.focus();
  });
}

export function confirmDialog(message, { ok = 'Confirm', danger = false } = {}) {
  return modal({
    title: 'Please confirm',
    content: html`<div class="m-body"><p>${message}</p></div>
      <div class="m-foot"><button class="btn secondary" data-close>Cancel</button>
      <button class="btn ${danger ? 'danger' : ''}" data-ok>${ok}</button></div>`,
    onMount: (el, close) => el.querySelector('[data-ok]').addEventListener('click', () => close(true)),
  });
}

/** Serialize a form into a plain object (checkboxes become booleans). */
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

/** Disable a button while an async action runs; toast errors. */
export async function busy(btn, fn) {
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = '…'; }
  try {
    return await fn();
  } catch (err) {
    toast(err.message, 'error');
    return undefined;
  } finally {
    if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
  }
}
