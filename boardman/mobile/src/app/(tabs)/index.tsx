import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BoardcoinCard } from '@/BoardcoinCard';
import { GameArt } from '@/GameArt';
import { useApp, useFetch } from '@/lib/live';
import type { Boardcoin, PlayerCard, RoomCard } from '@/lib/types';
import { RoomTile } from '@/RoomTile';
import { C } from '@/theme';
import { Avatar, Button, Card, Coins, Empty, H, IconButton, Loading, Row, Screen, Section, T } from '@/ui';

export default function Home() {
  const { me, games, refresh } = useApp();
  const challenges = useFetch<RoomCard[]>('/rooms?tab=challenges');
  const rooms = useFetch<RoomCard[]>('/rooms?tab=live');
  const recent = useFetch<RoomCard[]>('/rooms/recent');
  const online = useFetch<PlayerCard[]>(me?.nearbyVisible ? '/nearby?radius=50' : null);
  const coin = useFetch<Boardcoin>('/boardcoin');
  const reload = useCallback(() => { void coin.reload(); void refresh().catch(() => {}); void challenges.reload(); void rooms.reload(); void recent.reload(); void online.reload(); }, [refresh, challenges.reload, rooms.reload, recent.reload, online.reload, coin.reload]);
  useFocusEffect(reload);
  if (!me) return <Screen><Loading /></Screen>;
  return (
    <Screen onRefresh={reload} busy={rooms.busy}>
      <Row>
        <View style={{ flex: 1 }}><T muted size={14}>Welcome back</T><H size={28} lines={1}>{me.username}</H></View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Wallet, ${me.available} Boardcoins`} onPress={() => router.push('/wallet')} style={{ backgroundColor: C.surface, borderRadius: 22, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' }}><Coins n={me.available} size={16} /></Pressable>
        <IconButton icon="bell" label="Notifications" badge={me.unread} onPress={() => router.push('/notifications')} />
      </Row>
      {!!me.announcement && <Card><T>{me.announcement}</T></Card>}
      {!me.verified && <Card onPress={() => router.push('/verify')} label="Confirm your email"><Row><View style={{ flex: 1 }}><T bold>Confirm your email</T><T muted size={14}>Needed before you can buy Boardcoins or stake</T></View><T bold color={C.gold}>Enter code</T></Row></Card>}
      {me.currentRoom ? (
        <Card style={{ backgroundColor: C.gold }}><T bold color={C.ink} size={17}>{me.currentRoom.status === 'active' ? 'Your game is in progress' : 'Your boardroom is waiting'}</T><Button kind="green" title="Return to it" onPress={() => router.push(`/room/${me.currentRoom!.id}`)} /></Card>
      ) : (
        <View style={{ backgroundColor: C.greenLift, borderRadius: 20, padding: 18, gap: 14 }}>
          <View><H size={24}>Quick play</H><T color={C.onGreen}>Pick a game and we find your opponent.</T></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 18 }}>
            {games.map((g) => (
              <Pressable key={g.id} accessibilityRole="button" accessibilityLabel={`Quick play ${g.name}`} onPress={() => router.push(`/match?game=${g.id}`)} style={{ gap: 6, width: 92 }}>
                <View style={{ borderRadius: 14, overflow: 'hidden' }}><GameArt game={g.id} size={92} /></View><T bold size={14}>{g.name}</T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {coin.data && <BoardcoinCard d={coin.data} />}
      <Row>
        <Button style={{ flex: 1 }} icon="plus" kind="quiet" title="Create a room" onPress={() => router.push('/create')} />
        <Button style={{ flex: 1 }} icon="pin" kind="quiet" title="Play nearby" onPress={() => router.push('/nearby')} />
      </Row>
      {me.nearbyVisible && !!online.data?.length && <Section title="Players nearby" action="See all" onAction={() => router.push('/nearby')}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>{online.data.slice(0, 12).map((p) => <Pressable key={p.userId} accessibilityRole="button" accessibilityLabel={p.username} onPress={() => router.push(`/player/${p.userId}`)} style={{ alignItems: 'center', width: 70, gap: 4 }}><Avatar id={p.userId} name={p.username} version={p.avatarVersion} size={54} online={p.online} /><T size={12} lines={1}>{p.username}</T></Pressable>)}</ScrollView>
      </Section>}
      <Section title="Active challenges" action="All boardrooms" onAction={() => router.push('/rooms')}>
        {challenges.data?.length ? challenges.data.slice(0, 3).map((r) => <RoomTile key={r.id} r={r} />) : challenges.data ? <Empty title="No open challenges" text={me.stakingBlock ?? 'Set the stake and be the first.'} action={me.stakingBlock ? undefined : 'Create a challenge'} onAction={() => router.push('/create?stake=1')} /> : <Loading error={challenges.error} onRetry={reload} />}
      </Section>
      {!!rooms.data?.length && <Section title="Live now">{rooms.data.slice(0, 3).map((r) => <RoomTile key={r.id} r={r} />)}</Section>}
      {!!recent.data?.length && <Section title="Recent games">
        <Card style={{ gap: 0, paddingVertical: 4 }}>{recent.data.slice(0, 5).map((r) => {
          const won = r.winners?.includes(me.id);
          return <Pressable key={r.id} accessibilityRole="button" onPress={() => router.push(`/room/${r.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
            <View style={{ borderRadius: 8, overflow: 'hidden' }}><GameArt game={r.game} size={36} /></View>
            <View style={{ flex: 1 }}><T bold size={14}>{r.gameName}</T><T muted size={13} lines={1}>{r.players.filter((p) => p !== me.username).join(', ')}</T></View>
            <T bold size={14} color={r.draw ? C.muted : won ? C.success : C.errorText}>{r.draw ? 'Draw' : won ? 'Won' : 'Lost'}</T>
          </Pressable>;
        })}</Card>
      </Section>}
    </Screen>
  );
}
