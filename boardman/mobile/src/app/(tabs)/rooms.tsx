import type { GameId } from '@boardman/engine';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { get, send } from '@/lib/api';
import { useApp, useFetch } from '@/lib/live';
import type { RoomCard } from '@/lib/types';
import { RoomTile } from '@/RoomTile';
import { Button, Choice, Empty, Field, IconButton, Loading, Row, Screen } from '@/ui';

type Tab = 'challenges' | 'public' | 'invites' | 'live';
const STAKES = [{ value: 'any', label: 'Any stake' }, { value: '0-0', label: 'Free' }, { value: '1-500', label: 'Up to 500' }, { value: '501-2000', label: '501 to 2,000' }, { value: '2001-', label: 'Over 2,000' }];

export default function Rooms() {
  const { games, me, listen, refresh, toast } = useApp();
  const [tab, setTab] = useState<Tab>('public');
  const [game, setGame] = useState<GameId | 'all'>('all');
  const [stake, setStake] = useState('any');
  const [code, setCode] = useState('');
  const [min, max] = stake === 'any' ? ['', ''] : stake.split('-');
  const path = tab === 'invites' ? '/invitations' : `/rooms?tab=${tab}${game === 'all' ? '' : `&game=${game}`}${min ? `&minStake=${min}` : ''}${max ? `&maxStake=${max}` : ''}`;
  const { data, error, reload, busy } = useFetch<RoomCard[]>(path);
  useFocusEffect(useCallback(() => { void reload(); const t = setInterval(reload, 6000); return () => clearInterval(t); }, [reload]));
  useEffect(() => listen((m) => { if (m.t === 'notification' && m.kind === 'invitation') void reload(); }), [listen, reload]);
  const empty = {
    challenges: ['No open challenges', me?.stakingBlock ?? 'Create one and set the stake.'], public: ['No rooms waiting for players', 'Create one and others can join it.'],
    invites: ['No invitations', 'Rooms you are invited to appear here.'], live: ['No games in progress', 'Live public games can be watched here.'],
  }[tab];
  const join = async () => { try { const r = await get(`/rooms/code/${encodeURIComponent(code.trim())}`); router.push(`/room/${r.id}?code=${code.trim().toUpperCase()}`); setCode(''); } catch (e) { toast((e as Error).message); } };
  return (
    <Screen title="Boardrooms" right={<IconButton icon="plus" label="Create a room" onPress={() => router.push('/create')} />} onRefresh={reload} busy={busy}>
      <Choice scroll value={tab} onChange={setTab} options={[{ value: 'public', label: 'Open rooms' }, { value: 'challenges', label: 'Challenges' }, { value: 'live', label: 'Watch live' }, { value: 'invites', label: `Invitations${me?.invitations ? ` (${me.invitations})` : ''}` }]} />
      {tab !== 'invites' && <View style={{ gap: 8 }}>
        <Choice scroll value={game} onChange={setGame} options={[{ value: 'all' as const, label: 'All games' }, ...games.map((g) => ({ value: g.id, label: g.name }))]} />
        <Choice scroll value={stake} onChange={setStake} options={tab === 'challenges' ? STAKES.filter((s) => s.value !== '0-0') : STAKES} />
      </View>}
      {!data ? <Loading error={error} onRetry={reload} /> : !data.length ? <Empty title={empty[0]} text={empty[1]} action={tab === 'invites' ? undefined : tab === 'live' ? undefined : 'Create a room'} onAction={() => router.push('/create')} />
        : <View style={{ gap: 12 }}>{data.map((r) => <RoomTile key={r.id} r={r} onDecline={r.invitationId ? async () => { await send(`/invitations/${r.invitationId}/decline`).catch((e) => toast(e.message)); await reload(); await refresh(); } : undefined} />)}</View>}
      <Row style={{ alignItems: 'flex-end' }}><View style={{ flex: 1 }}><Field label="Have a room code?" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={6} placeholder="ABC234" /></View><Button title="Enter" kind="green" disabled={code.trim().length !== 6} onPress={join} /></Row>
    </Screen>
  );
}
