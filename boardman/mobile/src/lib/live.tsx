import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api, get, getToken, SERVER, setToken, store, whenSignedOut } from './api';
import type { GameInfo, Me, Room } from './types';

type Listener = (msg: any) => void;
interface App {
  ready: boolean; signedIn: boolean; me: Me | null; games: GameInfo[]; connected: boolean;
  signIn(token: string): Promise<void>; signOut(): Promise<void>; refresh(): Promise<void>;
  listen(fn: Listener): () => void; watch(room: string | null, code?: string): void;
  toast(text: string, kind?: 'error' | 'info', onPress?: () => void): void; notice: { id: number; text: string; kind: 'error' | 'info'; onPress?: () => void } | null;
}
const Ctx = createContext<App>(null as unknown as App);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [games, setGames] = useState<GameInfo[]>([]);
  const [connected, setConnected] = useState(false);
  const [notice, setNotice] = useState<App['notice']>(null);
  const listeners = useRef(new Set<Listener>());
  const socket = useRef<WebSocket | null>(null);
  const watching = useRef<{ room: string; code?: string } | null>(null);

  const toast = useCallback<App['toast']>((text, kind = 'error', onPress) => {
    const id = Date.now();
    setNotice({ id, text, kind, onPress });
    setTimeout(() => setNotice((n) => (n?.id === id ? null : n)), kind === 'info' ? 6000 : 4000);
  }, []);
  const refresh = useCallback(async () => { if (getToken()) setMe(await get<Me>('/me')); }, []);
  const forget = useCallback(async () => {
    setToken(null);
    await store.del();
    socket.current?.close();
    setMe(null);
    setSignedIn(false);
  }, []);
  const signIn = useCallback(async (t: string) => {
    setToken(t);
    await store.set(t);
    await refresh();
    setSignedIn(true);
  }, [refresh]);
  const signOut = useCallback(async () => { await api('POST', '/auth/logout').catch(() => {}); await forget(); }, [forget]);

  useEffect(() => {
    whenSignedOut(() => void forget());
    (async () => {
      const t = await store.get();
      if (t) {
        setToken(t);
        setSignedIn(true);
        await refresh().catch((e) => { if (e.status === 0) toast(e.message); });
        if (!getToken()) setSignedIn(false);
      }
      setReady(true);
    })();
  }, [forget, refresh, toast]);
  useEffect(() => { get<GameInfo[]>('/games').then(setGames, () => {}); }, [signedIn, connected]);

  // One socket for the whole app. It reconnects with backoff and closes in the background.
  useEffect(() => {
    if (!signedIn) return;
    let stop = false, tries = 0, timer: ReturnType<typeof setTimeout>;
    const open = () => {
      if (stop || socket.current) return;
      const ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/ws`);
      socket.current = ws;
      ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', token: getToken() }));
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data));
        if (m.t === 'ready') {
          tries = 0;
          setConnected(true);
          if (watching.current) ws.send(JSON.stringify({ t: 'watch', ...watching.current }));
          void refresh().catch(() => {});
        }
        if (m.t === 'notification') {
          void refresh().catch(() => {});
          const room = m.data?.room;
          if (room !== watching.current?.room) toast(m.title, 'info', room ? () => router.push(`/room/${room}`) : undefined);
        }
        listeners.current.forEach((fn) => fn(m));
      };
      ws.onclose = () => {
        if (socket.current === ws) socket.current = null;
        setConnected(false);
        if (!stop && AppState.currentState !== 'background') timer = setTimeout(open, Math.min(8000, 500 * 2 ** tries++));
      };
      ws.onerror = () => {};
    };
    open();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { tries = 0; clearTimeout(timer); open(); } });
    return () => { stop = true; clearTimeout(timer); sub.remove(); socket.current?.close(); socket.current = null; };
  }, [signedIn, refresh, toast]);

  const listen = useCallback((fn: Listener) => { listeners.current.add(fn); return () => { listeners.current.delete(fn); }; }, []);
  const watch = useCallback((room: string | null, code?: string) => {
    watching.current = room ? { room, code } : null;
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(room ? { t: 'watch', room, code } : { t: 'unwatch' }));
  }, []);

  const value = useMemo(() => ({ ready, signedIn, me, games, connected, signIn, signOut, refresh, listen, watch, toast, notice }),
    [ready, signedIn, me, games, connected, signIn, signOut, refresh, listen, watch, toast, notice]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Live view of one room. Falls back to polling while the socket is down. */
export function useRoom(id: string, code?: string) {
  const { listen, watch, connected } = useApp();
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Server clock minus device clock, so countdowns are right even if the phone's clock is not. */
  const [skew, setSkew] = useState(0);
  const accept = useCallback((r: Room) => {
    setSkew(r.serverTime - Date.now());
    // Ignore anything older than what is on screen.
    setRoom((old) => (old && old.id === r.id && old.serverTime > r.serverTime ? old : r));
    setError(null);
  }, []);
  const load = useCallback(() => get<Room>(`/rooms/${id}${code ? `?code=${code}` : ''}`).then(accept, (e) => setError(e.message)), [id, code, accept]);
  useEffect(() => {
    void load();
    watch(id, code);
    const off = listen((m) => { if (m.t === 'room' && m.room.id === id) accept(m.room); });
    return () => { off(); watch(null); };
  }, [id, code, load, listen, watch, accept]);
  useEffect(() => {
    if (connected) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [connected, load]);
  return { room, error, reload: load, skew };
}

/** Load on focus-like mounts with manual reload; keeps old data while refreshing. */
export function useFetch<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(path);
  latest.current = path;
  const reload = useCallback(async () => {
    if (!path) return;
    setBusy(true);
    try {
      const d = await get<T>(path);
      if (latest.current === path) { setData(d); setError(null); }
    } catch (e) { if (latest.current === path) setError((e as Error).message); } finally { setBusy(false); }
  }, [path]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, busy, reload };
}
