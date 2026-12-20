import { html, $, api, avatar, toast } from './lib.js';
import { state, subscribe, loadMe, loadCategories, connectEvents, disconnectEvents, onEvent, set } from './store.js';
import * as home from './views/home.js';
import * as search from './views/search.js';
import * as gig from './views/gig.js';
import * as printer from './views/printer.js';
import * as authView from './views/auth.js';
import * as inbox from './views/inbox.js';
import * as orders from './views/orders.js';
import * as dashboard from './views/dashboard.js';
import * as gigEditor from './views/gig-editor.js';
import * as settings from './views/settings.js';

const routes = [
  [/^\/?$/, home],
  [/^\/search$/, search],
  [/^\/gig\/(\d+)$/, gig],
  [/^\/printer\/(\d+)$/, printer],
  [/^\/printers$/, printer],
  [/^\/(login|register)$/, authView],
  [/^\/inbox(?:\/(\d+))?$/, inbox, { auth: true, flush: true }],
  [/^\/orders$/, orders, { auth: true }],
  [/^\/order\/(\d+)$/, orders, { auth: true }],
  [/^\/dashboard$/, dashboard, { auth: true, printer: true }],
  [/^\/gig-editor\/(new|\d+)$/, gigEditor, { auth: true, printer: true }],
  [/^\/settings$/, settings, { auth: true }],
];

const main = $('#main');
let cleanup = null;

export function navigate(path) {
  location.hash = '#' + path;
}

function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = h.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs)) };
}

async function router() {
  const { path, query } = parseHash();
  cleanup?.();
  cleanup = null;
  $('#menu')?.remove();
  let match = null;
  let view = null;
  let opts = {};
  for (const [re, v, o = {}] of routes) {
    match = path.match(re);
    if (match) {
      view = v;
      opts = o;
      break;
    }
  }
  if (!view) {
    main.innerHTML = html`<div class="container empty"><div class="big">🧭</div><h2>Page not found</h2><a class="btn" href="#/">Go home</a></div>`.s;
    return;
  }
  if (opts.auth && !state.user) {
    sessionStorage.setItem('pb_after_login', location.hash);
    return navigate('/login');
  }
  if (opts.printer && state.user.role !== 'printer') {
    toast('That page is for printer accounts. Switch roles in Settings.', 'error');
    return navigate('/');
  }
  main.className = opts.flush ? 'flush' : '';
  window.scrollTo(0, 0);
  try {
    cleanup = (await view.render(main, match.slice(1), query, path)) || null;
  } catch (err) {
    console.error(err);
    main.innerHTML = html`<div class="container empty"><div class="big">⚠️</div><h2>${err.status === 404 ? 'Not found' : 'Could not load this page'}</h2>
      <p>${err.message}</p><a class="btn" href="#/">Back home</a></div>`.s;
  }
  renderNav();
}

// ---------------------------------------------------------------------------
// Header / navigation
// ---------------------------------------------------------------------------
function renderNav() {
  const u = state.user;
  const { path } = parseHash();
  const active = (p) => (path === p || (p !== '/' && path.startsWith(p)) ? 'active' : '');
  const badge = state.unread ? html`<span class="badge">${state.unread > 99 ? '99+' : state.unread}</span>` : '';

  $('#nav').innerHTML = html`
    <a href="#/search" class="${active('/search')}">Explore</a>
    ${u
      ? html`
        <a href="#/inbox" class="${active('/inbox')}">Inbox ${badge}</a>
        <a href="#/orders" class="${active('/order')}">Orders</a>
        ${u.role === 'printer' ? html`<a href="#/dashboard" class="${active('/dashboard')}">Dashboard</a>` : ''}
        <button class="avatar-btn" id="avatar-btn" aria-label="Account menu">${avatar(u.name, u.avatar_color, 'md')}</button>`
      : html`<a href="#/printers" class="${active('/printers')}">Printers</a>
        <a href="#/login" class="${active('/login')}">Sign in</a>
        <a href="#/register?role=printer" class="btn sm" style="color:#fff">Become a printer</a>`}`.s;

  $('#tabbar').innerHTML = html`
    <a href="#/" class="${path === '/' ? 'active' : ''}"><span class="ico">🏠</span>Home</a>
    <a href="#/search" class="${active('/search')}"><span class="ico">🔍</span>Explore</a>
    <a href="${u ? '#/inbox' : '#/login'}" class="${active('/inbox')}"><span class="ico">💬</span>Inbox ${badge}</a>
    <a href="${u ? (u.role === 'printer' ? '#/dashboard' : '#/orders') : '#/login'}" class="${active('/order') || active('/dashboard')}">
      <span class="ico">${u?.role === 'printer' ? '📊' : '📦'}</span>${u?.role === 'printer' ? 'Dashboard' : 'Orders'}</a>
    <a href="${u ? '#/settings' : '#/login'}" class="${active('/settings') || active('/login')}"><span class="ico">👤</span>${u ? 'Me' : 'Sign in'}</a>`.s;

  $('#avatar-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });
  document.title = state.unread ? `(${state.unread}) PrintBazaar` : 'PrintBazaar — Print anything, from printers everywhere';
  navigator.setAppBadge?.(state.unread || undefined)?.catch?.(() => {});
}

function toggleMenu() {
  if ($('#menu')) return $('#menu').remove();
  const u = state.user;
  const el = document.createElement('div');
  el.id = 'menu';
  el.className = 'menu';
  el.innerHTML = html`
    <div style="padding:8px 12px"><b>${u.name}</b><div class="small muted">${u.email}</div></div><hr>
    ${u.role === 'printer'
      ? html`<a href="#/printer/${u.id}">My public profile</a><a href="#/dashboard">Dashboard</a><a href="#/gig-editor/new">＋ New gig</a>`
      : ''}
    <a href="#/orders">My orders</a><a href="#/inbox">Messages</a><a href="#/settings">Settings</a><hr>
    <button id="logout">Sign out</button>`.s;
  document.body.append(el);
  el.querySelector('#logout').onclick = logout;
  setTimeout(() => document.addEventListener('click', () => el.remove(), { once: true }));
}

export async function logout() {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
  disconnectEvents();
  set({ user: null, unread: 0 });
  localStorage.removeItem('pb_user');
  navigator.serviceWorker?.controller?.postMessage({ type: 'clear-api-cache' });
  navigate('/');
  toast('Signed out.');
}

export async function afterLogin(user) {
  set({ user });
  localStorage.setItem('pb_user', JSON.stringify(user));
  connectEvents();
  const back = sessionStorage.getItem('pb_after_login');
  sessionStorage.removeItem('pb_after_login');
  if (back) location.hash = back;
  else navigate(user.role === 'printer' ? '/dashboard' : '/');
}

// Header search box
$('#header-search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = e.target.q.value.trim();
  navigate(`/search${q ? '?q=' + encodeURIComponent(q) : ''}`);
});

// Live notifications for new messages when the user is elsewhere.
onEvent((type, data) => {
  if (type !== 'message' || data.message.sender_id === state.user?.id) return;
  const inThread = location.hash === `#/inbox/${data.conversation_id}`;
  if (inThread && document.visibilityState === 'visible') return;
  const text = data.message.offer_id ? '💼 New custom offer' : data.message.body || '📎 Sent a file';
  if (document.visibilityState === 'visible') toast(`💬 ${text.slice(0, 80)}`);
  else if ('Notification' in window && Notification.permission === 'granted') {
    navigator.serviceWorker?.ready.then((reg) =>
      reg.showNotification('New message on PrintBazaar', { body: text.slice(0, 140), icon: '/icons/icon-192.png', tag: `conv-${data.conversation_id}`, data: { url: `/#/inbox/${data.conversation_id}` } })
    );
  }
});

subscribe(() => renderNav());

// ---------------------------------------------------------------------------
// PWA: service worker, install prompt, offline indicator
// ---------------------------------------------------------------------------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(console.warn));
}

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  if (localStorage.getItem('pb_install_dismissed')) return;
  const b = document.createElement('div');
  b.className = 'card install-banner';
  b.innerHTML = html`<img src="/icons/icon-192.png" width="40" height="40" alt="" style="border-radius:10px">
    <div class="small"><b>Install PrintBazaar</b><br><span class="muted">Fast access & message alerts.</span></div>
    <button class="btn sm" id="do-install">Install</button><button class="icon-btn" style="width:32px;height:32px" id="no-install" aria-label="Dismiss">✕</button>`.s;
  document.body.append(b);
  b.querySelector('#do-install').onclick = async () => {
    b.remove();
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
  };
  b.querySelector('#no-install').onclick = () => {
    b.remove();
    localStorage.setItem('pb_install_dismissed', '1');
  };
});

function updateOnline() {
  let bar = $('#offline-bar');
  if (navigator.onLine) return bar?.remove();
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'offline-bar';
    bar.className = 'offline-bar';
    bar.textContent = "You're offline — showing saved pages. Messages will send when you reconnect.";
    document.body.append(bar);
  }
}
window.addEventListener('online', () => {
  updateOnline();
  connectEvents();
});
window.addEventListener('offline', updateOnline);

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
(async function boot() {
  updateOnline();
  await Promise.all([loadMe(), loadCategories().catch(() => {})]);
  connectEvents();
  window.addEventListener('hashchange', router);
  router();
})();
