import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Badges, StatTable } from '@/Badges';
import { api, send } from '@/lib/api';
import { useApp, useFetch } from '@/lib/live';
import type { PlayerCard, Stat } from '@/lib/types';
import { ReportSheet } from '@/ReportSheet';
import { Avatar, Button, H, Loading, Row, Screen, Section, T } from '@/ui';

export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { toast, me } = useApp();
  const { data: p, error, reload } = useFetch<PlayerCard & { bio: string; stats: Stat[]; badges: string[]; blockedByMe: boolean }>(`/players/${id}`);
  const [report, setReport] = useState(false);
  const act = (fn: () => Promise<unknown>) => async () => { try { await fn(); await reload(); } catch (e) { toast((e as Error).message); } };
  if (!p) return <Screen title="Player" back><Loading error={error} onRetry={reload} /></Screen>;
  const friend = p.friendship === 'accepted' ? ['Remove friend', () => api('DELETE', `/friends/${id}`)] as const : p.friendship === 'pending' ? (p.requestedByMe ? ['Cancel request', () => api('DELETE', `/friends/${id}`)] as const : ['Accept request', () => send(`/friends/${id}`)] as const) : ['Add friend', () => send(`/friends/${id}`)] as const;
  return (
    <Screen title="Player" back onRefresh={reload}>
      <Row gap={16}><Avatar id={p.userId} name={p.username} version={p.avatarVersion} size={84} online={p.online} /><View style={{ flex: 1 }}><H size={26} lines={1}>{p.username}</H><T muted>{p.playerId}</T>{!!p.bio && <T size={14}>{p.bio}</T>}</View></Row>
      {me?.id !== id && !p.blockedByMe && <Row><Button style={{ flex: 1 }} title="Invite to play" onPress={() => router.push(`/create?invite=${id}`)} /><Button style={{ flex: 1 }} kind="quiet" title={friend[0]} onPress={act(friend[1])} /></Row>}
      <Section title="Game record"><StatTable stats={p.stats} /></Section>
      <Section title="Achievements"><Badges earned={p.badges} /></Section>
      {me?.id !== id && <Row><Button small kind="quiet" style={{ flex: 1 }} title={p.blockedByMe ? 'Unblock' : 'Block'} onPress={act(() => (p.blockedByMe ? api('DELETE', `/blocks/${id}`) : send(`/blocks/${id}`)))} /><Button small kind="quiet" style={{ flex: 1 }} title="Report" onPress={() => setReport(true)} /></Row>}
      <ReportSheet open={report} onClose={() => setReport(false)} subject={id} />
    </Screen>
  );
}
