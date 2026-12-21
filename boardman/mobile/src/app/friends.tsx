import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { api, get, send } from '@/lib/api';
import { useApp, useFetch } from '@/lib/live';
import type { PlayerCard } from '@/lib/types';
import { PlayerRow } from '@/PlayerRow';
import { Button, Card, Empty, Field, Loading, Screen, Section } from '@/ui';

export default function Friends() {
  const { toast, listen } = useApp();
  const { data, error, reload } = useFetch<PlayerCard[]>('/friends');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<PlayerCard[] | null>(null);
  useEffect(() => listen((m) => { if (m.t === 'notification' && m.kind === 'friend') void reload(); }), [listen, reload]);
  useEffect(() => {
    if (q.trim().length < 2) return setFound(null);
    let live = true;
    const t = setTimeout(() => get(`/players?q=${encodeURIComponent(q.trim())}`).then((r) => live && setFound(r), (e) => toast(e.message)), 300);
    return () => { live = false; clearTimeout(t); };
  }, [q, toast]);
  const act = (fn: () => Promise<unknown>) => async () => { try { await fn(); await reload(); if (q) setFound(await get(`/players?q=${encodeURIComponent(q.trim())}`)); } catch (e) { toast((e as Error).message); } };
  const add = (p: PlayerCard) => p.friendship ? null : <Button small title="Add" onPress={act(() => send(`/friends/${p.userId}`))} />;
  const waiting = data?.filter((p) => p.friendship === 'pending' && !p.requestedByMe) ?? [];
  const mine = data?.filter((p) => p.friendship === 'accepted') ?? [];
  const sent = data?.filter((p) => p.friendship === 'pending' && p.requestedByMe) ?? [];
  return (
    <Screen title="Friends" back onRefresh={reload}>
      <Field label="Find a player" placeholder="Username or player ID" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} />
      {found && (found.length ? <Card style={{ gap: 2 }}>{found.map((p) => <PlayerRow key={p.userId} p={p} sub={p.friendship === 'accepted' ? 'Friend' : p.friendship ? 'Request pending' : undefined}>{add(p)}</PlayerRow>)}</Card> : <Empty title="No player found" />)}
      {waiting.length > 0 && <Section title="Requests"><Card style={{ gap: 2 }}>{waiting.map((p) => <PlayerRow key={p.userId} p={p}><Button small title="Accept" onPress={act(() => send(`/friends/${p.userId}`))} /><Button small kind="quiet" title="Decline" onPress={act(() => api('DELETE', `/friends/${p.userId}`))} /></PlayerRow>)}</Card></Section>}
      <Section title="Your friends">{!data ? <Loading error={error} onRetry={reload} /> : mine.length ? <Card style={{ gap: 2 }}>{mine.map((p) => <PlayerRow key={p.userId} p={p} sub={p.online ? 'Online' : 'Offline'}><Button small title="Invite" disabled={!p.online} onPress={() => router.push(`/create?invite=${p.userId}`)} /></PlayerRow>)}</Card> : <Empty title="No friends yet" text="Search by username, or add people after a game." />}</Section>
      {sent.length > 0 && <Section title="Sent"><Card style={{ gap: 2 }}>{sent.map((p) => <PlayerRow key={p.userId} p={p}><Button small kind="quiet" title="Cancel" onPress={act(() => api('DELETE', `/friends/${p.userId}`))} /></PlayerRow>)}</Card></Section>}
    </Screen>
  );
}
