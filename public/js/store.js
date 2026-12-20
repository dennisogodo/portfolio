import { api } from './lib.js';

// Tiny global store with change notifications.
export const state = { user: null, unread: 0, categories: [] };
const subs = new Set();
export const subscribe = (fn) => (subs.add(fn), () => subs.delete(fn));
export function set(patch) {
  Object.assign(state, patch);
  subs.forEach((fn) => fn(state));
}

export async function loadMe() {
  try {
    const { user, unread } = await api('/api/me');
    set({ user, unread: unread || 0 });
  } catch {
    // Offline: keep whatever we had cached in localStorage.
    const cached = localStorage.getItem('pb_user');
    if (cached) set({ user: JSON.parse(cached) });
  }
  if (state.user) localStorage.setItem('pb_user', JSON.stringify(state.user));
  else localStorage.removeItem('pb_user');
  return state.user;
}

export async function loadCategories() {
  if (state.categories.length) return state.categories;
  const { categories } = await api('/api/categories');
  set({ categories });
  return categories;
}

export const catById = (id) => state.categories.find((c) => c.id === id) || { id, name: id, icon: '🖨️', color: '#6d5dfc' };

// ---- Live events (Server-Sent Events) ----
let source = null;
const listeners = new Set();
export const onEvent = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export function connectEvents() {
  disconnectEvents();
  if (!state.user || !('EventSource' in window)) return;
  source = new EventSource('/api/events');
  const handle = (type) => (e) => {
    const data = JSON.parse(e.data || '{}');
    if (typeof data.unread === 'number') set({ unread: data.unread });
    listeners.forEach((fn) => fn(type, data));
  };
  ['hello', 'message', 'offer', 'order', 'unread'].forEach((t) => source.addEventListener(t, handle(t)));
}
export function disconnectEvents() {
  source?.close();
  source = null;
}
