import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * EXPO_PUBLIC_API_URL is required for real builds. In development the server is
 * assumed to run on the same machine as Metro. On the web the default is the page's origin.
 */
function findServer(): string {
  const set = process.env.EXPO_PUBLIC_API_URL;
  if (set) return set.replace(/\/$/, '');
  if (Platform.OS === 'web' && !__DEV__) return window.location.origin;
  const host = Platform.OS === 'web' ? window.location.hostname : Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:4000`;
}
export const SERVER = findServer();
export const APP_URL = (process.env.EXPO_PUBLIC_APP_URL ?? (Platform.OS === 'web' ? window.location.origin : SERVER)).replace(/\/$/, '');

const KEY = 'boardman.token';
export const store = {
  get: async (k = KEY) => (Platform.OS === 'web' ? localStorage.getItem(k) : SecureStore.getItemAsync(k)),
  set: async (v: string, k = KEY) => (Platform.OS === 'web' ? localStorage.setItem(k, v) : SecureStore.setItemAsync(k, v)),
  del: async (k = KEY) => (Platform.OS === 'web' ? localStorage.removeItem(k) : SecureStore.deleteItemAsync(k)),
};

let token: string | null = null;
let onSignedOut: () => void = () => {};
export const setToken = (t: string | null) => { token = t; };
export const getToken = () => token;
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

export async function api<T = any>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, contentType?: string): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${SERVER}/api${path}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(method !== 'GET' && method !== 'DELETE' ? { 'content-type': contentType ?? 'application/json' } : {}) },
      body: method === 'GET' || method === 'DELETE' ? undefined : contentType ? (body as BodyInit) : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new HttpError(0, 'offline', 'Cannot reach Boardman. Check your connection and try again');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token && j.error === 'signed_out') onSignedOut();
    throw new HttpError(r.status, j.error ?? 'error', j.message ?? 'Something went wrong');
  }
  return j as T;
}
export const get = <T = any>(p: string) => api<T>('GET', p);
export const send = <T = any>(p: string, body?: unknown) => api<T>('POST', p, body);
export const avatarUrl = (id: string, v: number) => (v > 0 ? `${SERVER}/api/avatars/${id}?v=${v}` : null);
